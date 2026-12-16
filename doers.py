"""Carry out what actions.py allows: PC controls and sending an email. jarvis.py decides when."""
import ctypes
import os
import smtplib
import subprocess
import sys
import webbrowser
from email.message import EmailMessage
from pathlib import Path

# Windows media keys: (key, presses). Five volume presses are ten steps on the slider.
KEYS = {"volume_up": (0xAF, 5), "volume_down": (0xAE, 5), "mute": (0xAD, 1),
        "play_pause": (0xB3, 1), "next": (0xB0, 1), "previous": (0xB1, 1)}
SAID = {"volume_up": "Volume up.", "volume_down": "Volume down.", "mute": "Mute switched.",
        "play_pause": "Done.", "next": "Next one.", "previous": "Going back one.", "lock": "Locking now.",
        "cancel_shutdown": "The shutdown is cancelled."}
SITES = {"youtube": "https://www.youtube.com", "gmail": "https://mail.google.com", "google": "https://www.google.com",
         "calendar": "https://calendar.google.com", "drive": "https://drive.google.com", "tiktok": "https://www.tiktok.com",
         "instagram": "https://www.instagram.com", "twitch": "https://www.twitch.tv", "netflix": "https://www.netflix.com",
         "github": "https://github.com", "chatgpt": "https://chatgpt.com", "claude": "https://claude.ai",
         "roblox": "https://www.roblox.com", "amazon": "https://www.amazon.com"}
PROGRAMS = {"spotify": "spotify:", "settings": "ms-settings:"}
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _windows():
    if sys.platform != "win32":
        raise ValueError("PC controls only work on the Windows PC so far.")


def shortcuts():
    """Installed programs, by the name the Start menu shows."""
    found = {}
    for base in (os.environ.get("PROGRAMDATA"), os.environ.get("APPDATA")):
        if base:
            for link in (Path(base) / "Microsoft/Windows/Start Menu").rglob("*.lnk"):
                if "uninstall" not in link.stem.lower():
                    found[link.stem.lower()] = link
    return found


def find_app(name, installed=None):
    """What "open <name>" means: a program or a well-known site. None if it is neither."""
    name = name.lower().strip()
    installed = shortcuts() if installed is None else installed
    if name in installed:
        return str(installed[name])
    if name in PROGRAMS:
        return PROGRAMS[name]
    if name in SITES:
        return SITES[name]
    close = sorted((k for k in installed if len(name) >= 4 and (k.startswith(name) or k.endswith(" " + name))), key=len)
    return str(installed[close[0]]) if close else None


def device(command, name=""):
    """Do a harmless PC control at once. Returns what to say, or None if "open x" names nothing here."""
    if command == "open":
        target = find_app(name) if sys.platform == "win32" else SITES.get(name.lower())
        if not target:
            return None
        if target.startswith("https://"):
            webbrowser.open(target)
        else:
            os.startfile(target)
        return f"Opening {name}."
    _windows()
    if command in KEYS:
        key, presses = KEYS[command]
        for _ in range(presses):
            ctypes.windll.user32.keybd_event(key, 0, 0, 0)
            ctypes.windll.user32.keybd_event(key, 0, 2, 0)
    elif command == "lock":
        ctypes.windll.user32.LockWorkStation()
    elif command == "cancel_shutdown":
        if subprocess.run(["shutdown", "/a"], capture_output=True, creationflags=NO_WINDOW).returncode:
            return "There was no shutdown to cancel."
    else:
        raise ValueError("That is not a control I have.")
    return SAID[command]


def power(op):
    """After the owner's tap. Shutting down waits a minute, so it can still be cancelled."""
    _windows()
    command = {"shutdown": ["shutdown", "/s", "/t", "60"], "restart": ["shutdown", "/r", "/t", "60"],
               "sleep": ["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"]}[op]
    if subprocess.run(command, capture_output=True, creationflags=NO_WINDOW).returncode:
        raise ValueError("Windows would not do it.")


def smtp_host(imap_host):
    host = (imap_host or "imap.gmail.com").lower()
    if "office365" in host or "outlook" in host:
        return "smtp.office365.com", 587
    return "smtp." + host.removeprefix("imap."), 465


def send_mail(account, fields):
    """Send exactly what the card showed, from the owner's account."""
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = fields["from"], fields["to"], fields["subject"]
    message.set_content(fields["body"])
    host, port = smtp_host(account.get("host"))
    try:
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=30)
        else:
            server = smtplib.SMTP(host, port, timeout=30)
        with server:
            if port != 465:
                server.starttls()
            server.login(account["address"], account["password"].replace(" ", ""))
            server.send_message(message)
    except smtplib.SMTPAuthenticationError:
        raise ValueError("The email password was turned down. Make a new app password on the Connections page.") from None
    except smtplib.SMTPRecipientsRefused:
        raise ValueError("That address was refused.") from None
    except (smtplib.SMTPException, OSError):
        raise ValueError("The email did not go out. Check your Sent folder before trying again.") from None
