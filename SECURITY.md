# Privacy and security

**The demo is safe to try.** `python demo.py` uses made-up data in a throwaway folder, turns every outward action
into a practice run, and blocks all network access except to your own computer. There are no keys in it.

## When you run Jarvis for real

- **Everything stays on your PC.** Jarvis is a small server that listens on `127.0.0.1` only, so other computers on your
  network cannot reach it. Your data lives in the `data/` folder (git-ignored) and in your memory vault folder.
- **It only talks to services you connect.** For example your AI (Claude Code on your own plan, or an API key you
  paste in), your email account if you add one, or a social account you link. Nothing is sent anywhere else, and there is no
  telemetry.
- **Keys are saved in plain text** in `data/settings.json` and `data/social_keys.json`, the same way a `.env` file
  would be. Keep those files private, never commit them, and use keys with the least access you can.
- **Nothing is sent, posted, paid or deleted without your tap.** Outward actions appear as cards you approve; the
  Autopilot page has a pause switch. Read `docs/ARCHITECTURE.md` ("Nothing happens without the owner").
- **Phone access is off by default.** If you turn it on (through Tailscale), a passcode is required and the pages that touch
  your files and accounts stay PC-only.
- **The web page is locked down:** every `/api` call needs a custom header and the page's content security policy only
  allows its own files and images.

## Reporting a problem

Please open an issue that describes the problem without including keys, passwords or personal data. If the problem
is a vulnerability, say so in the issue title without the details and the maintainers will reply with a private way to send them.

## Before you publish your own fork

Never commit `data/`, `.env`, your vault, or recordings. Search your history for your name, email addresses and file
paths. The `.gitignore` here already excludes `data/`, `.env` and `.venv/`.
