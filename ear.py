"""Jarvis Ear: talk to Jarvis from any program on this PC, without the Jarvis window being open.

A small background program that the Jarvis server starts. Settings are in the app under Voice settings.
  * Hold the chosen key (or mouse side button), speak, let go. Jarvis answers aloud and in a small box on screen.
  * Optional double clap wakes him the same way. Off until it is turned on.
  * Optional morning rundown at a chosen time, read from Jarvis's own records with no AI.

Privacy: the microphone is opened only while the key is held, or all the time while the clap switch is on, and then
only the loudness is looked at. Sound is kept in memory, never written to disk, and goes only to the Jarvis server on this
PC (local speech recognition). No keystroke is read except whether the chosen key is down. The helper closes when the
server goes away or nothing is switched on.

Highlighted text (off until turned on): only when the spoken words point at it ("make this shorter"), the helper presses
Ctrl+C once in the program in front, reads what was copied, and puts the clipboard back. Never in a terminal window,
and never when the clipboard holds something other than text. The highlighted text goes only to the Jarvis server on
this PC, and is not saved in the chat history.
"""
import ctypes
import json
import os
import queue
import re
import sys
import threading
import time
import urllib.request
import uuid
from ctypes import wintypes
from datetime import datetime

import numpy as np

import clap
import earconf

PORT = int(os.environ.get("JARVIS_PORT", 8765))
BASE = f"http://127.0.0.1:{PORT}"
RATE = 16000
SHORTEST_HOLD = .3  # a tap is not a question
LONGEST_TURN = 60
GONE_SECONDS = 90  # the server has not answered for this long: close
SPEECH_LEVEL = .02  # loudness that counts as someone talking, after a clap
HANG = 1.3  # silence that ends a spoken turn after a clap


def call(path, body=None, raw=None, timeout=30, stream=False):
    """One request to the Jarvis server. A streamed answer is returned open."""
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    request = urllib.request.Request(BASE + path, data=data, headers={
        "X-Jarvis": "1", "Content-Type": "application/octet-stream" if raw is not None else "application/json"})
    response = urllib.request.urlopen(request, timeout=timeout)
    return response if stream else response.read()


def get_json(path):
    return json.loads(call(path))


# ---------------------------------------------------------------- the microphone (Windows waveIn)

class Header(ctypes.Structure):
    _fields_ = [("data", ctypes.c_void_p), ("length", wintypes.DWORD), ("recorded", wintypes.DWORD),
                ("user", ctypes.c_size_t), ("flags", wintypes.DWORD), ("loops", wintypes.DWORD),
                ("next", ctypes.c_void_p), ("reserved", ctypes.c_size_t)]


class Format(ctypes.Structure):
    _fields_ = [("tag", wintypes.WORD), ("channels", wintypes.WORD), ("rate", wintypes.DWORD),
                ("bytes_per_second", wintypes.DWORD), ("align", wintypes.WORD), ("bits", wintypes.WORD),
                ("extra", wintypes.WORD)]


DONE = 1
BUFFER_MS = 20
BUFFERS = 8


class Mic:
    """16-bit mono at 16 kHz, read by polling so no callback thread is needed."""

    def __init__(self):
        self.winmm = ctypes.WinDLL("winmm")
        self.handle = ctypes.c_void_p()
        self.headers = []
        self.buffers = []
        self.winmm.waveInOpen.argtypes = [ctypes.POINTER(ctypes.c_void_p), wintypes.UINT, ctypes.POINTER(Format),
                                          ctypes.c_size_t, ctypes.c_size_t, wintypes.DWORD]
        for name in ("waveInPrepareHeader", "waveInAddBuffer", "waveInUnprepareHeader"):
            getattr(self.winmm, name).argtypes = [ctypes.c_void_p, ctypes.POINTER(Header), wintypes.UINT]
        for name in ("waveInStart", "waveInStop", "waveInReset", "waveInClose"):
            getattr(self.winmm, name).argtypes = [ctypes.c_void_p]

    def open(self):
        fmt = Format(1, 1, RATE, RATE * 2, 2, 16, 0)
        if self.winmm.waveInOpen(ctypes.byref(self.handle), 0xFFFFFFFF, ctypes.byref(fmt), 0, 0, 0):
            self.handle = ctypes.c_void_p()
            raise OSError("No microphone found.")
        size = RATE * 2 * BUFFER_MS // 1000
        for _ in range(BUFFERS):
            buffer = ctypes.create_string_buffer(size)
            header = Header(ctypes.cast(buffer, ctypes.c_void_p), size, 0, 0, 0, 0, None, 0)
            self.buffers.append(buffer)
            self.headers.append(header)
            self.winmm.waveInPrepareHeader(self.handle, ctypes.byref(header), ctypes.sizeof(Header))
            self.winmm.waveInAddBuffer(self.handle, ctypes.byref(header), ctypes.sizeof(Header))
        self.winmm.waveInStart(self.handle)

    def read(self):
        """The sound that has arrived since the last call."""
        out = bytearray()
        for header, buffer in zip(self.headers, self.buffers):
            if header.flags & DONE:
                out += buffer.raw[:header.recorded]
                self.winmm.waveInAddBuffer(self.handle, ctypes.byref(header), ctypes.sizeof(Header))
        return bytes(out)

    def close(self):
        if not self.handle:
            return
        self.winmm.waveInStop(self.handle)
        self.winmm.waveInReset(self.handle)
        for header in self.headers:
            self.winmm.waveInUnprepareHeader(self.handle, ctypes.byref(header), ctypes.sizeof(Header))
        self.winmm.waveInClose(self.handle)
        self.handle, self.headers, self.buffers = ctypes.c_void_p(), [], []


def is_down(code):
    return bool(ctypes.windll.user32.GetAsyncKeyState(code) & 0x8000)


# Keys that are only held for others, and the mouse buttons: none of these count as "another key".
HELD_FOR_OTHERS = {0x10, 0x11, 0x12, 0x5B, 0x5C, *range(0xA0, 0xA6), *range(1, 7), 0x13, 0x91}


def another_key_down(own):
    """Whether any other key is down: only a yes or no, never which one."""
    others = {0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5} - {own}
    return any(is_down(code) for code in others) or any(
        is_down(code) for code in range(8, 255) if code not in HELD_FOR_OTHERS)


# ---------------------------------------------------------------- highlighted text and the clipboard

CF_UNICODETEXT = 13
user32, kernel32 = ctypes.windll.user32, ctypes.windll.kernel32
user32.GetClipboardData.restype = ctypes.c_void_p
user32.SetClipboardData.argtypes = [ctypes.c_uint, ctypes.c_void_p]
user32.SetClipboardData.restype = ctypes.c_void_p
user32.OpenClipboard.argtypes = [ctypes.c_void_p]
kernel32.GlobalAlloc.argtypes = [ctypes.c_uint, ctypes.c_size_t]
kernel32.GlobalAlloc.restype = ctypes.c_void_p
kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
kernel32.GlobalLock.restype = ctypes.c_void_p
kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]


def _open_clipboard():
    for _ in range(10):
        if user32.OpenClipboard(None):
            return True
        time.sleep(.02)
    return False


def clipboard_text():
    """The text on the clipboard, or None when there is none."""
    if not _open_clipboard():
        return None
    try:
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        pointer = kernel32.GlobalLock(handle) if handle else None
        if not pointer:
            return None
        try:
            return ctypes.wstring_at(pointer)
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()


def set_clipboard(text):
    """Replace the clipboard with this text, or with nothing when it is None."""
    data = None if text is None else text.encode("utf-16-le") + b"\0\0"
    handle = None
    if data:
        handle = kernel32.GlobalAlloc(0x0002, len(data))  # GMEM_MOVEABLE
        pointer = kernel32.GlobalLock(handle) if handle else None
        if not pointer:
            return False
        ctypes.memmove(pointer, data, len(data))
        kernel32.GlobalUnlock(handle)
    if not _open_clipboard():
        return False
    try:
        user32.EmptyClipboard()
        return not handle or bool(user32.SetClipboardData(CF_UNICODETEXT, handle))
    finally:
        user32.CloseClipboard()


def foreground_class():
    buffer = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(user32.GetForegroundWindow(), buffer, 256)
    return buffer.value


def grab_selection():
    """The text highlighted in the program in front, copied the way Ctrl+C does, with the clipboard put back after.

    Returns "" when nothing is highlighted, when the program is a terminal (Ctrl+C would stop what it is running),
    or when the clipboard holds something that is not text (a picture would be lost)."""
    if not earconf.copy_is_safe(foreground_class()):
        return ""
    if user32.CountClipboardFormats() and not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
        return ""
    before, old = user32.GetClipboardSequenceNumber(), clipboard_text()
    for code, flags in ((0x11, 0), (0x43, 0), (0x43, 2), (0x11, 2)):  # Ctrl down, C down, C up, Ctrl up
        user32.keybd_event(code, 0, flags, 0)
    for _ in range(15):
        time.sleep(.03)
        if user32.GetClipboardSequenceNumber() != before:
            break
    else:
        return ""
    got = (clipboard_text() or "").strip()
    set_clipboard(old)
    return got


# ---------------------------------------------------------------- the small box on screen

class Box:
    """A small always-on-top message that never takes the keyboard away from the program in use."""

    COLORS = {"listening": "#7fd6ff", "thinking": "#ded1ff", "speaking": "#ffd9b8", "note": "#9fb6d6"}

    def __init__(self):
        import tkinter
        self.tk = tkinter
        self.root = tkinter.Tk()
        self.root.withdraw()
        self.window = tkinter.Toplevel(self.root)
        self.window.withdraw()
        self.window.overrideredirect(True)
        self.window.attributes("-topmost", True)
        self.window.attributes("-alpha", .95)
        frame = tkinter.Frame(self.window, bg="#0d1626", highlightthickness=1, highlightbackground="#35597f")
        frame.pack()
        top = tkinter.Frame(frame, bg="#0d1626")
        top.pack(fill="x", padx=14, pady=(10, 0))
        self.dot = tkinter.Label(top, text="●", bg="#0d1626", fg="#7fd6ff", font=("Segoe UI", 11))
        self.dot.pack(side="left")
        self.title = tkinter.Label(top, text="", bg="#0d1626", fg="#eaf4ff", font=("Segoe UI Semibold", 11))
        self.title.pack(side="left", padx=6)
        self.close = tkinter.Label(top, text="✕", bg="#0d1626", fg="#9fb6d6", font=("Segoe UI", 10), cursor="hand2")
        self.close.pack(side="right")
        self.close.bind("<Button-1>", lambda _: self.hide())
        self.copy = tkinter.Label(top, text="Copy", bg="#0d1626", fg="#7fd6ff", font=("Segoe UI", 10), cursor="hand2")
        self.copy.bind("<Button-1>", lambda _: self.copy_text())
        self.body = tkinter.Label(frame, text="", bg="#0d1626", fg="#cfe0f5", font=("Segoe UI", 10), justify="left",
                                  wraplength=440, anchor="w")
        self.body.pack(fill="x", padx=14, pady=(4, 12))
        self.level = tkinter.Frame(frame, bg="#7fd6ff", height=2, width=1)
        self.text = ""
        self.hide_at = 0
        self.shown = False
        self.messages = queue.Queue()
        self._no_focus()
        self.root.after(50, self._pump)

    def _no_focus(self):
        """Windows would otherwise make the box the active window when it appears."""
        try:
            self.window.update_idletasks()
            user32 = ctypes.windll.user32
            for handle in {self.window.winfo_id(), user32.GetParent(self.window.winfo_id())}:
                if handle:
                    style = user32.GetWindowLongW(handle, -20)
                    user32.SetWindowLongW(handle, -20, style | 0x08000000 | 0x00000080)  # no-activate, tool window
        except Exception:
            pass

    def say(self, state, title, body="", seconds=0, copyable=False):
        self.messages.put(("show", state, title, body, seconds, copyable))

    def meter(self, level):
        self.messages.put(("level", level))

    def hide(self):
        self.messages.put(("hide",))

    def end(self):
        self.messages.put(("quit",))

    def copy_text(self):
        self.root.clipboard_clear()
        self.root.clipboard_append(self.text)
        self.copy.config(text="Copied")

    def _place(self):
        self.window.update_idletasks()
        width, height = self.window.winfo_reqwidth(), self.window.winfo_reqheight()
        x = (self.window.winfo_screenwidth() - width) // 2
        y = self.window.winfo_screenheight() - height - 96
        self.window.geometry(f"+{x}+{y}")

    def _pump(self):
        try:
            while True:
                message = self.messages.get_nowait()
                if message[0] == "show":
                    _, state, title, body, seconds, copyable = message
                    self.dot.config(fg=self.COLORS.get(state, "#7fd6ff"))
                    self.title.config(text=title)
                    self.body.config(text=body)
                    self.body.pack_configure(pady=(4, 12 if state != "listening" else 6))
                    self.text = body
                    self.copy.config(text="Copy")
                    if copyable and body:
                        self.copy.pack(side="right", padx=10)
                    else:
                        self.copy.pack_forget()
                    if state == "listening":
                        self.level.pack(anchor="w", padx=14, pady=(0, 10))
                    else:
                        self.level.pack_forget()
                    self.hide_at = time.time() + seconds if seconds else 0
                    self._place()
                    if not self.shown:
                        self.window.deiconify()
                        self.shown = True
                        self._no_focus()
                elif message[0] == "level":
                    self.level.config(width=max(2, int(min(1, message[1] * 6) * 300)))
                elif message[0] == "quit":
                    self.root.quit()
                    return
                elif message[0] == "hide" and self.shown:
                    self.window.withdraw()
                    self.shown = False
        except queue.Empty:
            pass
        if self.shown and self.hide_at and time.time() > self.hide_at:
            self.window.withdraw()
            self.shown = False
        self.root.after(50, self._pump)


# ---------------------------------------------------------------- speaking

def wav_of(sound):
    return sound if sound[:4] == b"RIFF" else b""


class Speaker:
    """Reads sentences aloud with the voice on this PC, in order, one at a time."""

    def __init__(self, voice):
        self.voice = voice
        self.lines = queue.Queue()
        self.on = True
        threading.Thread(target=self._run, daemon=True).start()

    def add(self, text):
        self.lines.put(text)

    def cut(self):
        """Stop talking now and forget what was waiting."""
        import winsound
        while not self.lines.empty():
            try:
                self.lines.get_nowait()
            except queue.Empty:
                break
        winsound.PlaySound(None, winsound.SND_PURGE)

    def busy(self):
        return not self.lines.empty() or getattr(self, "playing", False)

    def _run(self):
        import winsound
        before = ""
        while True:
            text = self.lines.get()
            self.playing = True
            try:
                sound = call("/api/speak", {"text": text, "voice": self.voice, "previous": before}, timeout=60)
                before = text
                if wav_of(sound):
                    winsound.PlaySound(sound, winsound.SND_MEMORY)
            except Exception as e:
                print("Could not speak:", e)
            self.playing = False


# ---------------------------------------------------------------- the ear

class Ear:
    def __init__(self):
        self.config = earconf.empty()
        self.box = Box()
        self.speaker = Speaker(self.config["voice"])
        self.stop = threading.Event()
        self.mic = None
        self.mic_failed = False
        self.detector = clap.ClapDetector()
        self.busy = threading.Event()  # a question is being answered

    # ---- settings

    def refresh(self):
        last_seen = time.time()
        while not self.stop.is_set():
            try:
                found = get_json("/api/ear")
                last_seen = time.time()
                self.config = {key: found[key] for key in earconf.empty()}
                self.speaker.voice = self.config["voice"]
                if not earconf.wanted(self.config):
                    return self.quit()
            except Exception:
                if time.time() - last_seen > GONE_SECONDS:
                    return self.quit()
            self.stop.wait(3)

    def quit(self):
        self.stop.set()
        self.box.end()

    # ---- the microphone and the key

    def open_mic(self):
        if self.mic:
            return True
        try:
            mic = Mic()
            mic.open()
            self.mic, self.mic_failed = mic, False
            return True
        except OSError as e:
            if not self.mic_failed:
                self.box.say("note", "No microphone", str(e), 5)
            self.mic_failed = True
            return False

    def close_mic(self):
        if self.mic:
            self.mic.close()
            self.mic = None

    def listen(self):
        pressed_at = None
        held = bytearray()
        chord = False
        after_clap = None  # state while recording a turn started by a clap
        latched = False  # the key is still down after a turn ended: wait for it to be let go
        while not self.stop.is_set():
            config = self.config
            code = earconf.KEYS[config["key"]][1]
            down = config["hold"] and is_down(code) and not self.busy.is_set()
            if not down:
                latched = False
            if down and pressed_at is None and not latched:
                pressed_at, held, chord = time.time(), bytearray(), False
                self.speaker.cut()
                self.open_mic()
                self.box.say("listening", "Listening…", "Hold the key while you talk.")
            if pressed_at is not None:
                data = self.mic.read() if self.mic else b""
                held += data
                if data:
                    self.box.meter(float(np.sqrt(np.mean((np.frombuffer(data, "<i2") / 32768.0) ** 2))))
                if down and config["key"] in earconf.MODIFIERS and another_key_down(code):
                    chord = True  # a shortcut such as Ctrl+C, not a question
                if not down or len(held) > LONGEST_TURN * RATE * 2:
                    seconds = time.time() - pressed_at
                    pressed_at, latched = None, down
                    if not config["clap"]:
                        self.close_mic()
                    if chord or seconds < SHORTEST_HOLD:
                        self.box.hide()
                    else:
                        self.submit(bytes(held))
                    held = bytearray()
            elif after_clap is not None:
                after_clap = self.follow_clap(after_clap)
            elif config["clap"] and not self.busy.is_set() and not self.speaker.busy():
                if self.open_mic():
                    data = self.mic.read()
                    if data and self.detector.feed(data):
                        self.speaker.cut()
                        after_clap = {"audio": bytearray(), "start": time.time(), "heard": 0.0, "spoke": False}
                        threading.Thread(target=lambda: self.chirp(880), daemon=True).start()
                        self.box.say("listening", "Yes, sir?", "Go ahead.")
            elif config["clap"]:
                if self.mic:
                    self.mic.read()  # keep the buffers moving while Jarvis talks
            elif self.mic and pressed_at is None:
                self.close_mic()
            time.sleep(.01)
        self.close_mic()

    def follow_clap(self, turn):
        """After a clap: record until the owner has spoken and then gone quiet. Returns None when finished."""
        data = self.mic.read() if self.mic else b""
        turn["audio"] += data
        if data:
            level = float(np.sqrt(np.mean((np.frombuffer(data, "<i2") / 32768.0) ** 2)))
            self.box.meter(level)
            if level > SPEECH_LEVEL and time.time() - turn["start"] > .5:  # not the clap itself
                turn["spoke"], turn["heard"] = True, time.time()
        now = time.time()
        if turn["spoke"] and now - turn["heard"] > HANG:
            self.submit(bytes(turn["audio"]))
            return None
        if now - turn["start"] > (20 if turn["spoke"] else 7):
            if turn["spoke"]:
                self.submit(bytes(turn["audio"]))
            else:
                self.box.hide()
            return None
        return turn

    def chirp(self, pitch):
        import winsound
        try:
            winsound.Beep(pitch, 70)
        except Exception:
            pass

    # ---- one question

    def submit(self, pcm):
        self.busy.set()
        threading.Thread(target=self.answer, args=(pcm,), daemon=True).start()

    def answer(self, pcm):
        try:
            self.box.say("thinking", "Thinking…", "")
            heard = json.loads(call(f"/api/hear?turn={uuid.uuid4().hex[:10]}&pause=500&done=1", raw=pcm, timeout=120))
            text = heard.get("text", "").strip()
            if not text:
                return self.box.say("note", "Didn't catch that", "Try again, a little closer to the microphone.", 4)
            self.box.say("thinking", "Thinking…", "“" + text + "”")
            selection, edit = "", False
            if self.config.get("selection") and earconf.wants_selection(text):
                selection = grab_selection()
                edit = bool(selection) and earconf.is_edit(text)
                if not selection:
                    self.box.say("note", "Nothing highlighted", "Highlight some text first, then hold the key and ask.", 4)
                    return
            body = {"message": text, **({"selection": selection, "edit": edit} if selection else {})}
            reply, spoken = "", False
            with call("/api/chat", body, timeout=240, stream=True) as stream:
                for line in stream:
                    event = json.loads(line)
                    if event.get("type") == "say":
                        reply += (" " if reply else "") + event["text"]
                        if not edit:  # a rewrite is left on the clipboard, not read out
                            self.speaker.add(event["text"])
                            spoken = True
                            self.box.say("speaking", "Jarvis", reply[:600], copyable=True)
                    elif event.get("type") == "done":
                        final = (event.get("reply") or "").strip()
                        reply = final or reply
                        if reply and not spoken and not edit:
                            for sentence in re.split(r"(?<=[.!?])\s+", reply[:500]):
                                self.speaker.add(sentence)
                    elif event.get("type") == "error":
                        reply = event.get("error", "Something went wrong.")
            if edit and reply and set_clipboard(reply):
                self.speaker.add("Done. Press control V to paste it.")
                self.box.say("speaking", "Copied. Press Ctrl+V to paste", reply[:600], seconds=20, copyable=True)
            else:
                self.box.say("speaking", "Jarvis", reply[:600] or "Done.", seconds=12, copyable=True)
        except Exception as e:
            self.box.say("note", "Jarvis could not answer", str(e)[:160], 6)
        finally:
            self.busy.clear()

    # ---- the morning rundown

    def schedule(self):
        while not self.stop.is_set():
            try:
                if earconf.rundown_due(self.config, datetime.now()) and not self.busy.is_set():
                    self.busy.set()
                    try:
                        text = json.loads(call("/api/rundown"))["text"]
                        self.box.say("speaking", "Your rundown", text, seconds=40, copyable=True)
                        for sentence in re.split(r"(?<=[.!?])\s+", text):
                            self.speaker.add(sentence)
                        call("/api/ear", {"ran": datetime.now().date().isoformat()})
                        self.config["rundown_last"] = datetime.now().date().isoformat()
                    finally:
                        self.busy.clear()
            except Exception as e:
                print("Rundown failed:", e)
            self.stop.wait(20)

    def run(self):
        for work in (self.refresh, self.listen, self.schedule):
            threading.Thread(target=work, daemon=True).start()
        threading.Thread(target=lambda: self._warm(), daemon=True).start()
        self.box.root.mainloop()
        self.stop.set()

    def _warm(self):
        try:  # load the speech model now, so the first question is not slow
            call("/api/ears", {}, timeout=300)
        except Exception:
            pass


def only_one():
    """False when a Jarvis Ear is already running."""
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.restype = ctypes.c_void_p
    kernel.CreateMutexW(None, False, "Local\\JarvisEar")
    return ctypes.get_last_error() != 183  # 183: another copy made it first


def main():
    if sys.platform != "win32" or not only_one():
        return
    Ear().run()


if __name__ == "__main__":
    main()
