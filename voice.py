"""Jarvis's ears and voice.

Ears turn the owner's voice into text on this computer. Audio is held in memory while they talk
and is never written to disk or sent anywhere. The voice is made on this computer too, unless the
owner picks an ElevenLabs one.
"""
import ctypes
import importlib.util
import io
import json
import os
import re
import site
import threading
import time
import urllib.error
import urllib.request
import wave
from ctypes import wintypes
from pathlib import Path

RATE = 16000  # the page sends 16-bit mono at this rate
GPU_MODEL, CPU_MODEL = "large-v3-turbo", "small.en"
LEAD = RATE * 3 // 10  # kept either side of the speech so first and last sounds are not clipped
WINDOW = RATE * 15  # how far back to look for speech; longer than any pause setting
MAX_SECONDS = 180


def _add_gpu_libraries():
    """The NVIDIA libraries installed by pip are not on Windows' search path by themselves."""
    for packages in site.getsitepackages():
        for folder in Path(packages, "nvidia").glob("*/bin"):
            os.environ["PATH"] = f"{folder}{os.pathsep}{os.environ['PATH']}"


class Turn:
    def __init__(self, name, empty):
        self.name = name
        self.audio = empty
        self.start = None  # first sample with speech
        self.end = 0  # last sample with speech
        self.shown = 0  # speech already turned into on-screen words
        self.text = ""


class Ears:
    def __init__(self):
        self.lock = threading.Lock()
        self.model = None
        self.device = None
        self.turn = None

    def load(self):
        """Load the speech model once. Returns "gpu" or "cpu"."""
        with self.lock:
            if self.model:
                return self.device
            os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
            try:
                import numpy
                from faster_whisper import WhisperModel
                from faster_whisper.utils import download_model
            except ImportError:
                raise ValueError("Local speech is not installed. Close Jarvis and open it with "
                                 "“Start Jarvis” (Start Jarvis.bat on Windows, Start Jarvis.command on a Mac).") from None
            _add_gpu_libraries()
            for device, name, kind in (("cuda", GPU_MODEL, "int8_float16"),
                                       ("cpu", CPU_MODEL, "int8")):
                try:
                    try:  # already downloaded: no network use at all
                        files = download_model(name, local_files_only=True)
                    except Exception:
                        print(f"Downloading the speech model ({name}). This happens once.")
                        files = download_model(name)
                    model = WhisperModel(files, device=device, compute_type=kind)
                    # Graphics libraries load on first use, so prove it works now.
                    list(model.transcribe(numpy.zeros(RATE, numpy.float32), language="en")[0])
                except Exception as e:
                    print(f"Speech on the {device} failed: {e}")
                    continue
                self.model, self.device = model, "gpu" if device == "cuda" else "cpu"
                return self.device
            raise ValueError("The speech model could not be loaded. Check your internet for the "
                             "first download, then try again. Typing still works.")

    def spans(self, audio):
        """Where someone is speaking, as [{"start": sample, "end": sample}]."""
        from faster_whisper.vad import VadOptions, get_speech_timestamps
        return get_speech_timestamps(audio, VadOptions(
            min_speech_duration_ms=200, min_silence_duration_ms=300, speech_pad_ms=100))

    def words(self, audio):
        segments, _ = self.model.transcribe(audio, language="en", beam_size=5,
                                            condition_on_previous_text=False, vad_filter=True)
        # Drop what Whisper tends to invent out of background noise.
        text = " ".join(s.text.strip() for s in segments
                        if not (s.no_speech_prob > 0.6 and s.avg_logprob < -1)).strip()
        return re.sub(r"\b(?:Gert|Girt|Guert)\b", "Jarvis", text)  # how the model spells the name

    def hear(self, name, pcm, pause_ms, done=False):
        """Add the next piece of audio to a turn.

        Returns {"text": what has been said so far, "final": the owner has finished}.
        """
        self.load()
        import numpy
        with self.lock:
            if not self.turn or self.turn.name != name:
                self.turn = Turn(name, numpy.zeros(0, numpy.float32))
            turn = self.turn
            new = numpy.frombuffer(pcm[:len(pcm) // 2 * 2], "<i2").astype(numpy.float32) / 32768
            turn.audio = numpy.concatenate([turn.audio, new])
            window = turn.audio[-WINDOW:]
            offset = len(turn.audio) - len(window)
            spans = self.spans(window) if len(window) else []
            if spans:
                if turn.start is None:
                    turn.start = offset + spans[0]["start"]
                turn.end = offset + spans[-1]["end"]
            if turn.start is None:
                turn.audio = turn.audio[-2 * RATE:]  # nothing said yet: do not pile up silence
                return {"text": "", "final": False}
            quiet_ms = (len(turn.audio) - turn.end) * 1000 / RATE
            final = done or quiet_ms >= pause_ms or len(turn.audio) >= MAX_SECONDS * RATE
            # Words appear on screen while talking only when the graphics card can keep up.
            if final or (self.device == "gpu" and turn.end - turn.shown >= RATE):
                turn.text = self.words(turn.audio[max(0, turn.start - LEAD):turn.end + LEAD])
                turn.shown = turn.end
            if final:
                self.turn = None  # if it was only noise, the next piece starts a fresh turn
            return {"text": turn.text, "final": final and bool(turn.text)}


EARS = Ears()


# ---------------------------------------------------------------- the voice

KOKORO_FILES = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1/"
KOKORO_VOICES = {"bm_george": "George", "bm_fable": "Fable", "bm_lewis": "Lewis",
                 "bm_daniel": "Daniel"}  # British male
DEFAULT_VOICE = "kokoro:bm_george"
ELEVEN = "https://api.elevenlabs.io/v1"
ELEVEN_MODEL = "eleven_flash_v2_5"  # the quick one, at half the credits
OWNER_VOICE = ("JBFqnCBsd6RMkjVDRZzb", "George")  # the ElevenLabs voice the owner chose
REFUSED = {}  # (key, voice) -> (when, why), so a refusal is not retried on every sentence
RETRY_SECONDS = 300


def _full_speed():
    """Stop Windows moving Jarvis to power-saving cores when its window is in the background.

    Without this a sentence took five times longer to make after the first couple.
    """
    if os.name != "nt":
        return

    class Throttling(ctypes.Structure):
        _fields_ = [("version", wintypes.ULONG), ("control", wintypes.ULONG),
                    ("state", wintypes.ULONG)]

    kernel = ctypes.WinDLL("kernel32")
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.SetProcessInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p,
                                             wintypes.DWORD]
    off = Throttling(1, 1, 0)  # take control of speed throttling and switch it off
    kernel.SetProcessInformation(kernel.GetCurrentProcess(), 4, ctypes.byref(off),
                                 ctypes.sizeof(off))


class Mouth:
    """The free voice (Kokoro) that runs on this computer's processor."""

    def __init__(self):
        self.lock = threading.Lock()
        self.model = None

    def load(self):
        with self.lock:
            if self.model:
                return
            try:
                from kokoro_onnx import Kokoro
            except ImportError:
                raise ValueError("The voice is not installed. Close Jarvis and open it with "
                                 "“Start Jarvis” (Start Jarvis.bat on Windows, Start Jarvis.command on a Mac).") from None
            store = Path.home() / ".cache" / "jarvis" / "kokoro"
            store.mkdir(parents=True, exist_ok=True)
            files = [store / "kokoro-v1.0.onnx", store / "voices-v1.0.bin"]
            for file in files:
                if not file.exists():
                    print(f"Downloading Jarvis's voice ({file.name}). This happens once.")
                    part = file.with_suffix(".part")
                    try:
                        urllib.request.urlretrieve(KOKORO_FILES + file.name, part)
                    except OSError:
                        raise ValueError("The voice could not be downloaded. Check your "
                                         "internet and try again.") from None
                    part.replace(file)
            _full_speed()
            model = Kokoro(str(files[0]), str(files[1]))
            model.create("Ready.", voice="bm_george", lang="en-gb")  # the first run is slow
            self.model = model

    def wav(self, text, name):
        self.load()
        import numpy
        with self.lock:
            samples, rate = self.model.create(text, voice=name, lang="en-gb")
        out = io.BytesIO()
        with wave.open(out, "wb") as sound:
            sound.setnchannels(1)
            sound.setsampwidth(2)
            sound.setframerate(rate)
            sound.writeframes((numpy.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
        return out.getvalue()


MOUTH = Mouth()


def _eleven(key, path, body=None):
    request = urllib.request.Request(
        ELEVEN + path, None if body is None else json.dumps(body).encode(),
        {"xi-api-key": key, "Content-Type": "application/json", "User-Agent": "jarvis-app"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read()
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read())["detail"]
            detail = detail["message"] if isinstance(detail, dict) else str(detail)
        except (ValueError, KeyError, TypeError):
            detail = e.reason
        raise ValueError(f"ElevenLabs said ({e.code}): {str(detail)[:200]}") from None
    except (OSError, ValueError):
        raise ValueError("ElevenLabs could not be reached.") from None


def eleven_voices(key):
    """The voices on the owner's ElevenLabs account, British male ones first."""
    try:
        found = json.loads(_eleven(key, "/voices"))["voices"]
        def rank(v):
            labels = v.get("labels") or {}
            british = labels.get("accent") == "british"
            return (not british, labels.get("gender") != "male", v["name"])
        return [{"id": f"eleven:{v['voice_id']}", "name": f"{v['name']} (ElevenLabs)"}
                for v in sorted(found, key=rank)]
    except (KeyError, TypeError):
        raise ValueError("ElevenLabs sent back something unreadable.") from None


def voices(key=""):
    """Returns (voices Jarvis can make, what went wrong if anything)."""
    found, problem = [], ""
    if key:
        try:
            found = eleven_voices(key)
        except ValueError as e:
            problem = str(e)
        # The chosen voice goes first, listed even if the account's list does not show it.
        chosen, label = f"eleven:{OWNER_VOICE[0]}", f"{OWNER_VOICE[1]} (ElevenLabs)"
        found = [{"id": chosen, "name": label}] + [v for v in found if v["id"] != chosen]
    if importlib.util.find_spec("kokoro_onnx"):
        found += [{"id": f"kokoro:{name}", "name": f"{label} (on this PC)"}
                  for name, label in KOKORO_VOICES.items()]
    return found, problem


def speak(choice, text, previous="", key=""):
    """Returns (sound, content type, note for the owner)."""
    note = ""
    if choice.startswith("eleven:"):
        name = choice.removeprefix("eleven:")
        try:
            if not key or not re.fullmatch(r"[A-Za-z0-9]{1,64}", name):
                raise ValueError("ElevenLabs is not connected.")
            when, why = REFUSED.get((key, name), (0, ""))
            if time.monotonic() - when < RETRY_SECONDS and why:
                raise ValueError(why)
            body = {"text": text, "model_id": ELEVEN_MODEL}
            if previous:
                body["previous_text"] = previous  # keeps the tone flowing between sentences
            sound = _eleven(key, f"/text-to-speech/{name}?output_format=mp3_44100_128", body)
            return sound, "audio/mpeg", note
        except ValueError as e:
            if re.search(r"\((401|402|403)\)", str(e)):  # wrong key, plan or credits
                REFUSED.setdefault((key, name), (time.monotonic(), str(e)))
                if time.monotonic() - REFUSED[key, name][0] >= RETRY_SECONDS:
                    REFUSED[key, name] = (time.monotonic(), str(e))
            note = f"{e} Using the voice on this PC instead."
            choice = DEFAULT_VOICE
    name = choice.removeprefix("kokoro:")
    return MOUTH.wav(text, name if name in KOKORO_VOICES else "bm_george"), "audio/wav", note


# ---------------------------------------------------------------- pacing

SENTENCE_END = re.compile(r"""[.!?]+["'”’)\]]*(?=\s)|\n""")
ABBREVIATION = re.compile(r"(?:\b(?:mr|mrs|ms|dr|st|vs|e\.g|i\.e)|^\s*\d+)\.$", re.I)


# Written work and prepared actions are shown on screen, never read aloud.
HIDDEN_BLOCKS = (("<draft", "</draft>"), ("<action>", "</action>"), ("<cant>", "</cant>"))


class Sentences:
    """Cut a reply into speakable sentences while it is still arriving.

    Written work inside <draft> tags is left out: it is shown for review, never read aloud.
    """

    def __init__(self):
        self.buffer = ""
        self.drafting = False

    def feed(self, text):
        self.buffer += text
        ready = []
        while True:
            if self.drafting:
                end = self.buffer.find(self.drafting)
                if end < 0:
                    return ready
                self.buffer = self.buffer[end + len(self.drafting):]
                self.drafting = False
                continue
            hidden = [(self.buffer.find(start), end) for start, end in HIDDEN_BLOCKS]
            hidden = [found for found in hidden if found[0] >= 0]
            if hidden:
                tag, self.drafting = min(hidden)
                ready += self._cut(self.buffer[:tag] + "\n")
                self.buffer = self.buffer[tag:]
                continue
            start = 0
            for match in SENTENCE_END.finditer(self.buffer):
                piece = self.buffer[start:match.end()]
                if ABBREVIATION.search(piece.rstrip()):
                    continue
                ready += self._cut(piece)
                start = match.end()
            self.buffer = self.buffer[start:]
            return ready

    def flush(self):
        """Whatever is left once the reply has ended."""
        cut_short = any(start.startswith(self.buffer.strip()) for start, _ in HIDDEN_BLOCKS)
        rest = "" if self.drafting or cut_short else self.buffer
        self.buffer = ""
        return self._cut(rest)

    @staticmethod
    def _cut(text):
        return [text.strip()] if text.strip() else []
