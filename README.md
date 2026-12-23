<img src="assets/icon.svg" width="64" height="64" alt="">

# Jarvis

**A calm, simple assistant that lives on your own computer.** It helps with your emails, your to-dos, your money and your
short videos, and it never sends, posts, pays or deletes anything without your OK. Made by [Kread](https://github.com/Kread-AI).

| | |
|---|---|
| ![The start page](docs/screenshots/start.png) | ![Quick helpers](docs/screenshots/helpers.png) |

## What it does

Open it and you see six big buttons. That is the whole app.

- **Ask Jarvis.** Type or talk. Get help writing, planning and deciding.
- **My to-dos.** The things that need a yes, a no or a look from you.
- **My money.** What came in, what went out, your bills and your goals. It never connects to a bank.
- **My email.** Reads the day's mail in a few lines and drafts replies for you to send.
- **Make short videos.** Turns a long video or a recording into short vertical clips for TikTok, Shorts and Reels.
- **Quick helpers.** Ready-made emails, captions, plans and a "can I afford it?" check. **These need no AI and no internet.**

## Works without an AI

Jarvis is useful the day you install it. The quick helpers, your to-do list, your money tracker and your clip workshop all run
on your own computer with no account and no key. Connect an AI later (Claude, ChatGPT or another) if you want free-form answers,
email replies in your own voice and smarter clip titles.

## Two editions

One app, two ways to run it. Pick the one you need; the other one does not even load.

| | Personal Jarvis | Service Jarvis |
|---|---|---|
| For | Running your own day | Running a small service business |
| Pages | Start, Ask Jarvis, to-dos, money, email, videos, Quick helpers, About me, Library, alerts, Set up | Start, Ask Jarvis, **Services**, Set up. Nothing else |
| Start with | `Start Jarvis.bat` / `.command` | `Start Jarvis Service.bat` / `.command` |
| Try it | `Start Jarvis Demo` | `Start Jarvis Service Demo` |

The edition is the word in the `EDITION` file (`personal` or `service`), or the `JARVIS_EDITION` environment variable.
The service edition refuses every personal feature on the server as well, so nothing personal can be reached by accident.

## Try the demo

```
python demo.py
```

This opens Jarvis at `http://localhost:8765` with a pretend person and made-up data. Nothing is sent anywhere and no AI is
connected. On Windows you can double-click `Start Jarvis Demo.bat`; on a Mac, `Start Jarvis Demo.command`. It needs only
Python 3.13 and no packages.

## Run it for real

1. Install Python 3.13. On Windows double-click `Start Jarvis.bat`; on a Mac, `Start Jarvis.command`. The first run installs a
   few voice packages. Or: `pip install -r requirements.txt` then `python jarvis.py`.
2. Open `http://localhost:8765`. Everything you add stays on your computer, under `data/` and a `JARVIS Memory` folder.
3. Optional: add an AI on the **Set up** page. Paste an API key, or sign in to Claude Code on your PC.

Windows is the main platform. The demo should run anywhere Python does.

## Safety, plainly

- Your data stays on your computer. Nothing is uploaded unless you connect something and tell Jarvis to use it.
- Nothing is sent, posted, paid or deleted without your tap. There is a pause switch and a log of what Jarvis did.
- See [SECURITY.md](SECURITY.md) and [docs/PRODUCT.md](docs/PRODUCT.md) for exactly what Jarvis does and does not do.

## For developers

A Python server using only the standard library, plus plain web pages. No build step. Start with
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); add your own page with [docs/EXTENSIONS.md](docs/EXTENSIONS.md);
older engine notes are in [docs/DEVELOPER_NOTES.md](docs/DEVELOPER_NOTES.md). Run the tests with `python -m unittest`.
Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

MIT license, copyright Kread.
