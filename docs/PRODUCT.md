# What Jarvis does

Jarvis is a personal assistant for people who do not want to learn software. It has one rule: **it prepares, you decide.**

## Two editions

- **Personal Jarvis** is everything below: the six things, the Library, phone alerts and About me.
- **Service Jarvis** is for someone who sells a service. It has Home (talk to Jarvis), **Services** (what you can sell, how to
  deliver it, the terms and the prices) and Set up (connect an AI). Nothing personal is in it: no money tracker, no email,
  no videos, no alerts. The server refuses those requests too.

Choose with the `EDITION` file (`personal` or `service`) or the `JARVIS_EDITION` setting.

## The six things (Personal Jarvis)

| Button | What you get | Needs an AI? |
|---|---|---|
| Ask Jarvis | A chat and voice assistant that knows your notes | Yes (your own key or Claude plan) |
| My to-dos | A list of things waiting on you, with a number badge | No |
| My money | Income, spending, bills, budgets, goals, a month-end review | No |
| My email | A short summary of the day's mail and draft replies | Reading: no. Drafting: yes |
| Make short videos | Long video in, short vertical clips out, with titles | Cutting: no. Smarter titles: optional |
| Quick helpers | 12 fill-in-the-blank helpers: yes/no/follow-up emails, payment reminders, "can I afford it?", video titles, captions, a week plan, a meeting agenda | No |

## Levels

1. **Starter (nothing to connect).** Quick helpers, to-dos, money tracker, clip workshop. All offline.
2. **With an AI.** Add an API key or sign in to Claude Code: free-form chat, drafted replies, smarter clip titles, voice.
3. **Full power.** Connect your email, calendar, accounts and phone alerts. Jarvis then watches for what matters and tells
   you, but still asks before it sends or posts anything.

## What it never does

- Send, post, pay or delete without your tap.
- Connect to your bank or move money.
- Ask for your passwords. You sign in to your own accounts yourself.
- Upload your files. They stay on your computer.

## How the quick helpers work

A helper is a fixed template plus the blanks you fill in (see `presets.py`). "Can I afford it?" is a few lines of arithmetic on
the numbers you type, not advice. Nothing is learned, nothing is sent. Add a helper by adding one entry to `TEMPLATES`.

## What is not in this app

The maker's own selling tools (pitch desk, clients, outreach, trading notes), agent town and roadmap live in a separate private
assistant. This app is the part made for everyone else, in the two editions above.
