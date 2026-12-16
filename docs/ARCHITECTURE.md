# How Jarvis is put together

Jarvis is a Python server (standard library only) plus a plain web page. No build step, no framework.

```
jarvis.py        the server: routes, background threads, glue. The only file that reads and writes data/.
*.py             one small module per idea (clips, social, money, pilot, road, townpilot...). Pure functions where
                 possible: they take plain data and return plain data, so they are easy to test.
web/index.html   every page is a <section> inside <main>; every rail button has data-tab="<section id>"
web/*.js         one script per page, loaded deferred. They share app.js's helpers: $, api, element, openPage.
web/groups.js    which pages share one rail button (edit the GROUPS list at the top)
extensions/      add your own page or API without editing any of the above (see EXTENSIONS.md)
data/            your private files. Never committed. Backed up nightly into data/backups.
test_jarvis.py   the tests. Run:  python -m unittest
```

## The ideas that keep it simple
1. **Pure module + thin glue.** Put the logic in a module that never touches files or the network. `jarvis.py` loads
   the data, calls the module, saves the result.
2. **Nothing happens without the owner.** Jarvis can prepare, cut, draft and suggest. It never posts publicly, spends or sends
   without the owner's tap. Automatic work is visible on the Autopilot page and can be paused with one button.
3. **Be honest about numbers.** Show the sample size, say what is a guess, name the source of every public figure.
4. **Small, readable pages.** Plain sentences, big touch targets, one main thing per card.

## Add a page (the long way, for changes that belong in the app)
1. Write `mything.py` with pure functions, and tests in `test_jarvis.py`.
2. In `jarvis.py`: `import mything`, add `mything_view()` and (if it changes anything) `mything_act(body)`, then the
   routes: a `GET /api/mything` branch in `do_GET`, a `POST` branch in `do_POST`, and add the path to `PC_ONLY` if a phone
   must not reach it.
3. Add `web/mything.js` and `web/mything.css`, and list both in the `STATIC` map in `jarvis.py`.
4. In `web/index.html`: a `<section id="mything" class="utility-screen" hidden>`, the two `<script>`/`<link>` tags, and add
   `["mything", "My thing"]` to a group in `web/groups.js`.
5. Run the tests, restart, and open the page.

## Add one in minutes instead
Use an extension. See `docs/EXTENSIONS.md`.

## Where the pieces live
- Clips: `clips.py`, `killfeed.py`, `autopost.py`. Social accounts and sending: `social.py`, `publish.py`.
- Money: `money.py`, `funds.py`, `road.py`. The agent town: `town.py`, `missions.py`, `learning.py`, `townpilot.py`.
- Safety and visibility: `guard.py` (plan use), `inspector.py` (checks before sending), `pilot.py` (pause, log, backup, health).
