> **Developer notes.** These are the engine notes carried over from the first version. Jarvis (this app) no longer includes the
> pitch desk, agent town, roadmap, services, clients or trading pages described below; they belong to its maker's own private
> assistant. The sections on money, clips, inbox, memory, voice, alerts and the inspector still apply.

<img src="assets/icon.svg" width="64" height="64" alt="">

# Jarvis: open edition

A personal AI assistant that runs on your own computer and opens in your browser. It keeps your money, your short
videos, your email and your to-dos in one place, and a small "town" of agents does the routine work while you approve
the results. **Nothing is posted, sent, paid or deleted without your tap.**

This is the full app with none of its first owner's personal data. Try it in one command, with made-up data:

```
python demo.py
```

That opens Jarvis at `http://localhost:8765` with a pretend person called Sam: two accounts, a clip workshop, a pitch
desk with five pretend creators, a wallet, a to-do list, a 12-building agent town and more. Click anything. The demo
needs only Python (3.13 is what it was tested with) and no packages, keeps its files in `demo-data/` (rebuilt each start), turns every outward
action into a practice run, blocks all network access except to your own computer, and has no AI connected, so
buttons that need an AI say so instead of guessing.

On Windows you can double-click `Start Jarvis Demo.bat`; on a Mac, `Start Jarvis Demo.command`.

| | |
|---|---|
| ![The agent town](docs/screenshots/town.png) | ![Pitch desk](docs/screenshots/pitch.png) |
| ![Money](docs/screenshots/money.png) | ![Social accounts](docs/screenshots/accounts.png) |
| ![Crew](docs/screenshots/crew.png) | ![On a phone](docs/screenshots/phone.png) |

## What is in it

- **Talk to it** by typing or by voice, with Claude (on your own Claude plan), ChatGPT or another model through an API key.
- **Money:** accounts, budgets, goals, bills, tips and income, a goal page with a pace line, a crypto-wallet watcher
  (public addresses only) and a weekly Gazette.
- **Videos:** cuts gameplay recordings into short vertical clips, checks them before they go out, keeps a queue, tracks
  your social accounts' numbers, and studies what works.
- **Pitch desk and crew:** find small creators with long videos, draft honest pitches, make sample clips, track replies.
- **Agent town:** a 3D town where every agent has a building, a skill note you can read and edit, and a power lamp
  showing how much AI it used. A brain loop notices things hourly and journals daily. You choose how free it is.
- **Memory:** an Obsidian-compatible vault of plain notes (rules, priorities, jobs, journal). Edit any of it.
- **Safety:** a pause switch, a log of everything Jarvis did on its own, daily backups, and a checker that holds back
  anything risky. See [SECURITY.md](SECURITY.md).

How it is built: a Python server using only the standard library, plus plain web pages. No build step, no framework.
Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); add your own page in minutes with
[docs/EXTENSIONS.md](docs/EXTENSIONS.md).

## Run it for real

1. Install Python 3.13. On Windows, double-click `Start Jarvis.bat`; on a Mac, `Start Jarvis.command`. The first run installs
   the voice packages from `requirements.txt` (a few minutes). Or: `pip install -r requirements.txt` then `python jarvis.py`.
2. Open `http://localhost:8765`. Sign in to Claude Code on your PC, or paste an API key on the **Connections** tab.
3. Everything you add is saved under `data/` and in a `JARVIS Memory` folder in your home folder (the project kept its
   first name in some folder names). Both stay on your PC. Set `JARVIS_DATA` and `JARVIS_VAULT` to put them elsewhere.

Windows is the main platform and the only one this has been tested on. Some parts are Windows-only today (the clap and
wake-word ear, some PC actions, the clip folder defaults). The demo uses only the standard library, so it should run
anywhere Python does; reports and fixes for Mac and Linux are welcome.

## Things to know

- This edition opens in **simple view**: six big buttons on a Start page and nothing else. Press "All features" in the top bar
  to see everything (agent town, pitch desk, research and more).
- The money goal page ships with an example goal ("Road to $10K by the end of 2027") and a Siege kill-feed clip
  detector, because that is what the app was first built for. Both are just defaults you can change.
- It was written quickly with AI help and is tested (`python -m unittest`), but treat it as a personal tool, not a
  product. Read [SECURITY.md](SECURITY.md) before you connect real accounts.
- MIT licensed. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

---

# Feature guide

## What it does

- **Three brains:** Claude (on your Claude plan), ChatGPT or Muse (API keys). Switch at any time; they share
  your debrief, memory and conversation.
- **Voice call:** talk hands-free. Your speech is turned into text on this PC. Jarvis answers sentence by
  sentence; press **Stop**, Esc or the circle to cut it off. Say "goodbye" to hang up.
- **Debrief:** unread email, today's and tomorrow's calendar, weather and your priority alerts, read aloud.
- **Memory bank:** an Obsidian vault in `JARVIS Memory` in your user folder. Say "remember that ..." to save
  something. Jarvis also learns facts from what you say and keeps a daily journal. Edit any note to correct it.
- **Rules and priorities:** correct it once ("keep the debrief short", "from now on skip promo emails") or say
  what matters most. It saves these to `Memory/Rules` and `Memory/Priorities` and reads them every time.

- **Drafts:** ask it to write something (schoolwork included) and it saves a draft to `Drafts` in the memory
  bank for you to review and edit. It never submits or sends anything.
- **Voice:** a free British male voice made on this PC (Kokoro). Optional: ElevenLabs voices with your own
  key on the **Connections** tab or as `ELEVENLABS_API_KEY` in a `.env` file here. The browser's voices are still in the list.

- **Dashboard:** Coral or Hologram glass theme with a side menu. The solar system is the centerpiece and the
  voice button, and it expands as Jarvis learns (learned facts plus journal days). Cards show calendar,
  unread mail, weather, memory and your debrief time. The HUD layout adds a vitals rail,
  a Claude / ChatGPT / Muse switch that tints the page, voice-state chips and a status strip. "Messages today"
  keeps only a count per day (last two weeks, in `data/activity.json`), never the words.
- **Startup intro:** about 10 seconds (swirl, burst, voice-reactive ring, then a greeting), once per browser
  session. It opens on "Click to wake Jarvis" because browsers block sound until a click; the click starts
  the synthesised sound effects and Jarvis then says the greeting in its voice. Esc skips it silently, and
  there is a mute button. Files: `web/intro.js`, `intro-sound.js`, `intro.css`.
- **Needs you:** after each debrief a small, cheap AI pass lists the things only you can do (reply, pay, hand in),
  up to six, kept in `data/needs.json`. **Done** ticks one off and **Later** brings it back tomorrow. The buttons
  only change this list; nothing is ever sent, paid or booked. Code: `needs.py`, `/api/needs`.
- **Saving plan use:** the AI's steady instructions and memory bank stay identical between asks so they can be
  reused; the time, live data and notes related to the question travel with the question instead. Related
  notes are capped at about 12,000 characters per ask.
- **AI usage:** percentages only. Claude as Claude Code reports it (Jarvis may send one tiny request every
  20 minutes while the page is in view), ChatGPT from the Codex app's logs on this PC (as old as your last
  Codex use), and ElevenLabs from your account. Muse reports nothing.

- **Jobs:** one note per repeat task in `Jobs/` (debrief, budget check, trip check, week plan, add a plan,
  study plan, schoolwork draft). Each lists its steps and the notes to read first. A shortcut button, Brief me, or
  asking in your own words runs the matching job. Correct Jarvis right after a job ("leave out promo email") and
  the correction is saved as a dated line under "What I learned" in that job's note. Edit the notes in Obsidian.
- **Shortcuts:** Split paycheck, Log tips, Trip check, My week, Add a plan, Study plan. Budget and plan
  results are recorded in `Logs` in the memory bank; edit them in Obsidian if a number is wrong.

Pages slide in as you switch between them, the planets on Home keep orbiting, and soft click sounds follow what you press. The speaker button in the top bar turns the sounds off, and they stay quiet during a voice call. Windows' reduced-motion setting stops the movement.

## Research

Once a day, while Jarvis is running, it reads the newest transcripts about AI short films and Roblox games and writes
down what is new and one thing to try. Each time it also watches a few trending Roblox videos (AI-made and ordinary),
works out why they are popular and how to make your own. See it all on the **Research** page, or in the `Research`
folder of your memory vault. Amazon FBA is paused.

**It checks its own findings, so there is nothing to review.** Every finding is kept for good. After each study Jarvis
looks each new claim up on the web and a second, stricter pass marks it backed up, not sure yet or wrong. Unsure ones
are checked again a few days later, and facts again after a month. Ways of making videos are then tried one at a time,
once you have said which tracked account those videos go on: the next three you post there are compared with your usual views, and what wins is kept in every
new video idea. While something is being tested, make the videos you post there with it, or the score means little.
Backed up means a check agreed; only your own views show that something works. It is all on the Research page and in
`Research/What Works.md`. Code: `brain.py`, `data/brain.json`.

The research notes written before this (and any added later) are read a few parts at a time and checked the same way.
While there is something left to read or check, Jarvis does more rounds through the day, but only while less than half of
your Claude limit is used; past that it keeps to the one daily study. If your AI videos will go on a YouTube account,
add it on the Social accounts page once the first video is up and it becomes the test account by itself.

## Clips

Put a gameplay recording in `Videos\Jarvis Clips\Drop here`, or press **Make clips** next to any recording on the
**Clips** page. Jarvis finds the loudest stretches, writes down what is said, picks up to three worth posting and cuts
them into tall videos of 25 to 30 seconds. Each has one short title on screen for the whole video and a post caption
ready to go. Subtitles are left off unless the speech is clearly heard and worth reading. Siege videos show a zoomed
kill feed above a large view of the game; other games sit whole over a blurred background.

**Siege is stricter.** Jarvis reads the kill feed on this PC and counts your kills (your in-game name is on the Clips
page). Only a round with three or more kills, or an impressive single-bullet kill, becomes a clip. If the kills are
spread out, the waiting between them is cut. This expects a 16:9 recording with the normal HUD. Code: `killfeed.py`.

Swear words are starred out in subtitles (the sound is left as it is). The voices can be other players
talking, so listen before you post. The finished videos land in `Videos\Jarvis Clips\Ready` and under **Needs you**: nothing is posted until
you check it off. The video work is done on this PC; Claude sees a few small pictures and the words to choose the clips.
Code: `clips.py`.

## Learning from you

Shown at the bottom of the **Research** page.

- **Your hits:** videos that did far better than your usual are compared with the rest, and what was different
  becomes an idea to test. Clip ideas are tried on your gaming account, apart from the AI short ones.
- **Jarvis's guesses:** before a video has views, Jarvis guesses them, then grades itself against what happened.
- **Asked for, not built yet:** what you ask for in chat that Jarvis cannot do is counted, most asked first, so the
  next thing to build is picked from real use. Also in `Research/What Jarvis could not do.md`.

Code: `growth.py`, `data/growth.json`.

## Board

**Sunday board meeting.** Once a week Jarvis writes a two-minute report from its own records: what it learned, what
worked, what it was wrong about, where your money went, your game, and one thing to do next. Press **Read it to me**.
If Jarvis was closed on Sunday it writes it the next time it runs. Also in `Research/Board Meeting.md`. Code: `board.py`.

**Your game.** Add your Roblox game's link, note what you change and Jarvis compares the week before each change with
the week after. Roblox only shows numbers for a public game, and not visit length or returning players, so type those
in from Creator Hub. With few players the numbers jump around; treat a verdict as a hint. Code: `game.py`.

## Jarvis on your iPhone

Jarvis still only listens on this PC. The phone reaches it through [Tailscale](https://tailscale.com/download), a
private network between your own devices.

1. Install Tailscale on the PC and the iPhone and sign in to both with the same account.
2. On **Connections**, set a passcode under **Jarvis on your iPhone** and press **Turn on**. Tailscale may ask you to
   allow HTTPS the first time.
3. In Safari open the address shown, enter the passcode, then Share, **Add to Home Screen**.

Wrong passcodes slow down and then switch phone access off. From the phone you cannot change keys or settings,
approve emails, calendar events or power cards, or run anything on the PC. The PC has to be on. Code: `lock.py`.

## Agent town

At the top of the **Agents** page. Each building is a team of agents and the **library** in the middle is what they all
know. The film team, clip cutter and score guesser read it before a job. It holds what research has backed, what your
own videos proved, the changes you asked for on scripts, and anything you type into **Teach every agent**.

It is a place you can play in. Tap the ground (or use the arrow keys) to walk round as **You**, tap an agent to hear
what it last did, and tap a building to go to it and start its job: study now, pitch film ideas, write the Sunday
report. Drag to turn, pinch or press + to zoom. Code: `town.py`, `web/town.js`, `data/town.json`.

**Eight buildings.** The Pitch office (its agent, the Closer, writes pitches; it reads the library first, so your taught
lessons shape them) and the Brain tower (the Thinker; press Think now to run the daily thought) joined the original six. The
buildings space themselves round the library, so adding another needs only a line in `town.py`, a status in `jarvis.py` and a
look in `web/town.js`.

**What your own progress builds there.** Code: `quest.py`.

- **Trip tower:** one floor for every tenth of your savings goal.
- **Trophy room:** your most watched videos as statues; more views, taller.
- **Boss arena:** a new boss each Monday with 200 health. A video posted takes 40, a task done 10, a clip made 5.
- **Morning walk:** press it, or say "morning walk", and Jarvis takes you door to door and says what each place has to
  report. It reads the app's own records, so nothing is sent to the AI.
- **Walking by voice:** "go to the studio", "take me to the trophy room", "stop".

**Highlight haul** (its own page in the rail, Highlights): every highlight Jarvis cuts becomes a card in a hologram wallet, from
Highlight to Legendary by how Jarvis scored it. Tap one to watch it.

## Agent Town on Roblox

A small tycoon game with the same town: walk into glowing lessons, hire agents to bring them home, and buy the
Observatory, Film studio, Clip workshop, Score tower, Board hall and ten floors of Trip tower. A boss drops by every
few minutes, and a finished town can be started again for more per lesson. A full town takes about 25 minutes.

To play it, open `roblox/agent-town/AgentTown.rbxlx` in Roblox Studio and press **Play**. Edit the scripts in
`roblox/agent-town/src/`, then run `python roblox/agent-town/build.py`; changes made only inside Studio are lost.

It is **not published**. Before publishing: set the server size to 6 (one town for each player), publish from Studio so
saving works, and answer Roblox's content questionnaire.

## Quick answers, reviewing and AI use

- **Instant answers:** "rundown", "what needs me", "how much have I saved", "how's the boss", "how many videos are
  waiting", "how are my videos doing" and "how much Claude usage is left" come from Jarvis's own records, with no AI.
  Only that exact kind of sentence counts; anything longer goes to the AI as usual. Code: `instant.py`.
- **Opening things:** "open clips", "show me my money", "review my videos".
- **Review videos one at a time** (Needs you): watch, swipe to the next, copy the caption, mark it posted or remove it.
  It never sends a video; checking one off for posting stays on the Needs you list. Code: `web/review.js`.
- **Lighter on the plan:** everyday talk uses Claude's low effort setting (writing, planning and anything long still
  get the full effort), and Claude Code no longer spends a second small request titling each one.
- **Where the use went** (AI usage page): each job's share of Jarvis's own Claude use over a week. Only counts are
  kept, in `data/spend.json`. Code: `spend.py`.

## Wallet

**My Money, Wallet** shows your accounts, goals and watched crypto as cards in a hologram wallet. Tap a card to pull it
up and see its details. Pick a colour for the hologram and for each card. Code: `web/wallet.js`.

## Tell Jarvis about money

Say or type it ("I made 50 bucks in tips", "I spent 12 on lunch", "set my food budget to 200", "my checking has
300 in it") and Jarvis writes it into My Money, then tells you the new figures. It can add and correct income and
spending, budgets, account balances, savings goals and bills. With no account named it uses Cash, then Checking,
and makes a Cash account if you have none. "Undo" takes back its last change, and "make that 40" corrects it.
Only your own words are read for changes, never email or calendar text.

**Find bills in email** (My Money, Bills due) reads a year of receipts and statements in the Gmail accounts
connected to Claude, read-only, and lists what looks recurring. Nothing is added until you tick it. Only
monthly bills can be added; yearly and weekly charges are listed.

## Connections and Inbox

**Connections** has one card for each account and source (AI keys, voice, email, calendar, money, weather,
social), with search, filters, setup steps, links to where each key is made, and your own bookmarks. There is no
bank sign-in: money is typed in, imported from a CSV, or read from public crypto addresses.

**Inbox** lists unread mail with the important mail first and the rest folded under "Everything else". A sender
you set to "Always important" or "Not important" wins, then your priority words, then what the mail is (a person,
money, school, work, security). This order is only inside Jarvis; it changes nothing in your mail account.

## Sync Gmail, Calendar and Drive

Turn it on under **Connections**. It uses the Google accounts connected at claude.ai (Settings, Connectors),
read-only: Jarvis can't send, change or delete anything, and stores no passwords. It runs when you press
**Brief me**, press **Refresh** in Inbox, or ask about mail, calendar, Drive or social alerts, takes some seconds, and uses your Claude plan.

**Instagram and Facebook** come through Muse: have it email you a summary with the subject `Muse digest`, and
enter the `@muse.ai` address it sends from on the **Instagram & Facebook** card under Connections. Jarvis reads only that
address's digest, from the last two days.

## Home, the tip jar and posting night

Home is one big number (your savings goal, Trip for now) and one thing to do next, with the rest folded away.
"Do this next" shows the most pressing step: a security item, bills due, videos waiting, tips to put toward the goal,
then the rest of Needs you. "Not now" moves to the next one.

- **Tip jar:** +$5, +$10, +$20, +$50 or any amount logs a tip into your Cash account. It follows your rule that the first
  $100 of tips each week goes toward the goal (week = Monday to Sunday); "Put $X in" earmarks it on the goal. One-step Undo.
  Nothing moves real money, and no AI is used. Paycheck savings do not count against the weekly $100.
- **Posting streak:** days in a row with a post, from videos you checked off here and posts seen on tracked accounts.
- **Post night:** in the video review, the Post night button copies the caption, opens TikTok's upload page and shows
  the file. Tap "I posted it" afterwards so the streak counts.
- **Solar system:** each planet is a shortcut. Hover (or tap once on a phone) to see where it goes and one live fact;
  click (or tap again) to open it. Mercury is Needs you, Venus My Money, Earth About me, Mars Clips, Jupiter Missions,
  Saturn Research, Uranus the Board, Neptune Social accounts. The sun still starts a voice call.
- **Weekly highlight reel:** Clips, "Make this week's reel" joins your best clip cards from the last 7 days (up to 6 clips,
  90 seconds, best first) with ffmpeg and adds it to Needs you. It waits for your check-off like any video.

## Talk from anywhere

`ear.py` is a small background helper that the Jarvis server starts (switches under Voice settings, "Talk from anywhere").
It works with the Jarvis window closed, as long as Jarvis is running on the PC.

- **Hold a key** (default Right Ctrl; or F8, Pause, Scroll Lock, or a mouse side button), speak, let go. A small box
  appears over any program without taking the keyboard, and Jarvis answers aloud in a free voice on this PC. The same
  conversation continues in the app. Right Ctrl held for a shortcut such as Ctrl+C is ignored.
- **Double clap** (off by default) wakes Jarvis hands-free. Only loudness is looked at until a wake. Gunfire or a loud game
  can set it off, so turn it on only when you want it.
- **Morning rundown** (off by default) at a time you pick, read from Jarvis's own records with no AI.
- The microphone opens only while the key is held, or all the time while the clap switch is on. Sound stays in memory,
  goes only to the local speech model on this PC, and is never saved. The only key state read is whether the chosen key
  is down (plus a yes or no for other keys, so shortcuts are not mistaken for talking).
- The helper closes by itself when the server stops or all three switches are off. It does not start with Windows.
- A phone rundown needs the phone link (Tailscale) set up first. `GET /api/rundown` gives the text for a Shortcut.

## Library

The Library page (left bar, book icon) is where you look through everything Jarvis knows. It shows how many notes,
skills, remembered facts and rules there are, searches every note in the memory vault with the same scoring Jarvis
uses to recall, and opens any note to read. "Teach Jarvis something" saves pasted text as a new note in the vault's
`Notes` folder (passwords, card numbers and keys are taken out first); Jarvis finds it next time it fits. Nothing on
the page uses AI, and it is PC only (the phone cannot open it).

## Make a skill

On the Library page, "Make a skill" turns something that worked into reusable steps. Paste notes or a transcript,
use the recent chat, or open a note and choose "Make a skill from this note". Your chosen AI drafts a name, a
"when to use it" line and the steps; you read and edit the draft, then save it to the library (the vault's `Skills`
folder, where Jarvis recalls it) and, only if you choose, install it for Claude Code (`~/.claude/skills`). A draft with
links, commands or words about keys is flagged and needs a second confirmation. Jarvis never overwrites a skill it did
not make.

## The inspector

Every video waiting for your check-off is read before you decide, with no AI. The review deck shows what it found:
**Private** (an email, a phone number, a card number, or a word on your private list), **Check** (income promises,
cheat talk, an over-long title, too many hashtags, an opening greeting or emoji or hashtag when your Rules note says
not to) and **Note**. Put your own private words one per line in the vault note `Memory/Private words.md`. Emails
and phone numbers in your About Me note are added automatically. It only shows flags; posting is still your call.

## Phone alerts

The Phone alerts page (bell icon) lets Jarvis reach you when something happens: a paycheck or other income arrives, a
bill is due tomorrow or overdue, new videos are ready, a new item needs you (urgent ones such as a security alert are
treated as urgent), or Jarvis learns something new. Jarvis looks every five minutes while it is running.

- **Push** (free): install the ntfy app on your phone and subscribe to the private name shown on the page.
- **Texts and calls** (optional): use your own Twilio account. Major alerts text; urgent ones also call. Twilio needs a
  toll-free number and a free verification check before it will text a US number.
- Levels: normal is push only, major adds a text, urgent adds a call. Quiet hours hold everything except urgent
  until morning, and a daily cap stops a runaway.
- The words are "short" by default (the kind of thing, never an amount or a name), because they pass through the
  push service or Twilio. "Full" is your choice.
- The first look only records what already exists, so switching alerts on does not flood your phone.

## Highlighted text

Voice settings, "Work on the text I have highlighted" (off until you turn it on): highlight text in any program, hold
the key and say "make this shorter" or "reply to this". Only when your words point at the text (this, that, it,
selected) does the helper press Ctrl+C once in the program in front, read what was copied and put your clipboard
back. A rewrite is left on the clipboard for you to paste, not read out. It never copies in a terminal window or
when the clipboard holds something other than text. The highlighted text is sent only to Jarvis on this PC and is
not saved in the chat history.

## Start it

1. Double-click **Start Jarvis.bat**. It opens in Microsoft Edge. The first start installs the speech engine,
   and the first call downloads the speech model (about 1.6 GB, once).
2. Claude works right away if Claude Code is installed and signed in. ChatGPT and Muse need an API key on the
   **Connections** tab.
3. **About me** tab: add your debrief.
4. Optional: add email (app password), your calendar's secret iCal link, a city and priority words.

## Limits

- It reports email in one line each, not whole messages. It cannot send email or edit your calendar.
- It cannot see phone or Windows notifications.
- It runs on this computer. A phone can reach it through Tailscale; there is no separate phone app.
- The daily debrief reminder works only while the page is open.

## Privacy

Keys, passwords and recent chat are in the `data` folder (plain text, excluded from git). Memories and the
journal are in the memory bank folder. Do not share either. When you chat, relevant memory notes, your debrief and, for update questions, email subjects and events go to the AI you picked.
What you say into the microphone is processed on this PC and the audio is not saved. The "(on this PC)" voices stay
here too. With an ElevenLabs voice, or a browser voice with "Online" in its name, the words Jarvis reads
aloud go to ElevenLabs or Microsoft.

## Tests

`.venv\Scripts\python -m unittest -v`

## Jump box (Ctrl+K)

Press Ctrl+K, or `/` when you are not typing, and type part of a page name. Enter opens it. If nothing fits,
"Ask Jarvis: …" puts your words in the top Ask box. The rail only shows icons, so this is the quick way to find a page.

## Auto-send Siege clips (Clips page)
Switch it on in the Clips page. Jarvis checks every 15 minutes and puts one Rainbow Six Siege clip at a time in your TikTok
inbox: up to the number you set a day (default 3), about 2.5 hours apart, between 9:00 and 22:00, and never more than 5 in
24 hours (TikTok's limit for an app in test mode). Clips the inspector would stop are held back. Nothing goes public: you
open TikTok, pick the sound and press Post. Clips are also trimmed if their last seconds are a frozen frame.

## Autopilot
One page for everything Jarvis does on its own. **Pause everything** stops clip cutting and auto-send until you resume.
It also shows today's clip goal and your streak, your next follower milestone and the pace to reach it, your week in
numbers, what is working in your own posts (medians, with the sample size said), a health check (disk, ffmpeg, TikTok
sign-in, backup, errors), and a log of what Jarvis did, with a "while you were away" card. A backup of the data files
(secrets left out) is made daily into `data/backups`, keeping 7. If a clip sits in the TikTok inbox for 4 hours, a
reminder lands in Needs you. The jump box (Ctrl+K) also finds videos, notes and open needs by what they say.

## Road to $10K
Your goal of $10,000 earned with Jarvis by 2027-12-31, on one page: a progress ring with milestone ticks, how far ahead or
behind a straight line you are, the monthly amount still needed, a chart against that line, and cards for five ways to
earn, best first, each with the public figures behind it and what is not known. Mark each card Not started, Started,
Earning or Dropped. Only money you log counts: Revenue entries and income (including the tip jar) in My Money.

## Making it your own
Pages are grouped under four rail buttons (Money, Videos, Agent town, You); edit the list at the top of `web/groups.js` to
regroup them. To add your own page or API without touching the app, use an extension: see
[docs/EXTENSIONS.md](docs/EXTENSIONS.md). For how the code is laid out, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Agent town: how busy
On the Autopilot page, pick Gentle, Balanced or Busy. It sets how often extra study rounds run, how much of your Claude plan
the town may use before it stops starting new work (50%, 65% or 80%), and when the Idea scout writes film ideas by itself.
Nothing it makes is posted or spent. The Pause button stops all of it.

## Jarvis's brain and the roadmap
**Brain** (Agent town, second tab): every hour Jarvis runs free reflexes over a snapshot of your world (money against the $10K line,
clips waiting, plan use, roadmap, what it knows). Once a day one small AI call writes a journal entry, lessons and a few
suggested actions. The AI's reply is filtered, and its only possible actions are: add a note to Needs you, teach the town a
lesson, and write its own journal (kept in the vault under Brain/Journal). It can never post, send, spend or change settings.
You choose how free it is: **Watch** (journal only), **Assist** (also fills Needs you and asks you one question at a time,
to learn what it does not know) or **Run** (also teaches the town its own lessons). Needs you only holds a few items, so
the brain only counts what actually fit and tries the rest later. Pause everything on Autopilot stops it too.

**Roadmap** (Agent town, last tab): four tracks (Jarvis's own brain, Make the $10,000, The town runs itself, Simple and
beautiful) with their steps. Mark steps To do, Doing, Done or Parked, and check in on each track weekly; a check-in due
shows up in Needs you. The ideas saved from earlier rounds are the steps.
The top of the page is a map: a progress ring for the whole plan, then one rail per track with a node for each step
(filled = done, dot = doing, empty = to do, dashed = parked). The step you should do next pulses; tap a node to jump to its card.

## Pitch desk (Money tab)
For the "clip for creators" idea on the Road page. Add creators you could clip for (name, where, link, one real detail about
their content) and move each through Found, Pitched, Replied, Trial, Client or Passed. **Write pitch** makes a short draft
with the small model (about 100 words, offers 3 free sample clips, no promises; wording like "guaranteed" or "viral" is rejected).
You read it, copy it and send it yourself: Jarvis never sends anything. After you mark it pitched, a follow-up falls due in 4
days (two at most), and the Brain adds it to Needs you. Mark sample clips 1 to 3 as you make them. The page shows your real
reply rate. When someone pays, log it in Revenue yourself so it counts toward $10K. Code: `pitch.py`, `web/pitch.js`, `data/pitch.json`.

## Second wave (2026-12-12)
- **Sample factory** (Pitch desk): paste one video link from a creator (YouTube, Twitch, Vimeo, TikTok, Rumble only; no logins),
  press Make 3 samples. Jarvis downloads it (under 2 hours and 1.5 GB), runs the clip pipeline and keeps up to 3 clips in
  `Videos/Jarvis Clips/Samples/<creator>`. They are never added to your post queue. If nothing in the video is clip-worthy it says so.
- **Proposal page** (Pitch desk): a one-file HTML page for a creator with your offer and two plans (Plan A / B in Your offer).
  It invents no prices and promises no views. Jarvis never sends it.
- **Status bubbles and power lamps** (Agent town): each building shows a sign (? needs you, stuck, done) and a lamp for how much
  AI use it took today. Tap a sign to open what it is about.
- **Hand-off belt and Day replay** (Agent town): a belt from idea to script to clip to pitch to reply, and a replay of today's work, scene by scene.
- **Gazette** (Money tab): one weekly issue (Friday afternoon, or press Make) with money, pitching, the work, the town meeting and
  the roadmap, plus one move. Saved in the vault under Gazette; the last 12 are kept.
- **Cover studio** (Videos tab): three cover prompts for a story short and a monthly credit cap (default 100) for the OpenArt image
  model. Jarvis does not call OpenArt itself; you paste the prompt, then log the credits used.
- **Skill packs** (You > Library): bundle skills into one file to share or sell, or add a pack. Anything that looks private is refused.
- **Time log** (Road page): log minutes per idea; after an hour is logged it shows what the last 30 days earned per hour.
- **Tap to open from your phone**: when the phone link is on, push alerts carry a button that opens Jarvis at the right page.
Code: `samples.py`, `proposal.py`, `gazette.py`, `covers.py`, `packs.py`, `replay.py`, `web/more.js`, `web/more.css`.

## Crew: four more agents (Agent town > Crew)
The town now has 12 buildings. The four newest each have an agent and a skill (a note in your Library under Skills that you
can read, edit and bundle in a pack). None of them posts, sends, buys or adds anyone to the Pitch desk by itself.
- **Prospector's lodge, the Prospector.** Once a day (8 am to 10 pm) or when you press Look now, it searches public YouTube
  videos for long formats (podcasts, streams, interviews), skips big channels, then checks a dozen channels: 1K to 150K
  followers, posted in the last 60 days, three Shorts or fewer in the latest ten. Finds wait in a list; **Add to Pitch desk**
  or **Not a fit**. It uses yt-dlp and no Claude. Numbers come from public pages, so open the channel before you pitch.
- **Story press, the Kit writer.** One chapter a day from 9 am (small Claude model, only while the plan is under the town's
  ceiling) of an 8-chapter Roblox story-short kit, drafted from the open-source roblox-in-this-town skill (MIT, credited in each
  chapter) and your own Roblox playbook. Chapters are drafts in the vault under Kit. Text with links, commands or income promises is thrown away.
- **Watchtower, the Sentry.** Every hour, free: is yt-dlp installed and under 75 days old, can the vault be reached, can every data
  file be read, did the hourly loop run. A problem goes to Needs you once a day.
- **Concierge desk, the Concierge.** "While you were away": what the town did since you last pressed Mark as read, and what is waiting for you. No AI.
Town layout: the ring widens with the number of buildings (12 now). Code: `prospect.py`, `kit.py`, `sentry.py`, `concierge.py`,
`crew.py`, `web/crew.js`, `web/crew.css`.

## Services and Donate (Money tabs)
- **Services.** Two things you can sell, clips first: *Clips for creators* and *Personal Jarvis setup*. Each card says what
  is included, has a delivery checklist you tick off, a status (Idea, Ready to sell, Selling) and a plain-language terms
  text you can copy, edit and send yourself. The clips price is read from the Pitch desk's Your offer; the setup price is
  saved here. The cards give the asking prices found in public sources and say plainly that they are not what people earn.
  Jarvis never sends, charges or collects anything. Code: `services.py`, `web/services.js`, `data/services.json`.
- **Donate.** One button that opens the donate page you choose (GitHub Sponsors, Ko-fi, Buy Me a Coffee or a payment link).
  You paste the link in the tab; only a plain `https://` address is kept. Jarvis holds and moves no money, and no wallet address
  is stored. Code: `donate.py`, `web/donate.js`, `data/donate.json`.
