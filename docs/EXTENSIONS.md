# Extensions: add your own page without touching Jarvis

Drop files in the `extensions/` folder, restart Jarvis, and your page appears as a tab. Four optional files share one name
(lowercase letters, digits, `-` and `_`):

| File | What it does |
| --- | --- |
| `name.json` | `{"label": "My page", "group": "money"}`. The tab's name, and which group of tabs it joins: `money`, `videos`, `town` or `you`. |
| `name.py` | Your back end. `def get(query)` and `def post(body)`, each returning a dict. `DATA` is a folder you may save files in. |
| `name.js` | Your front end. It runs in the page. |
| `name.css` | Your styles. |

## The smallest page
`extensions/hi.js`:
```js
const box = jarvis.addPage({ id: "x-hi", label: "Hi", title: "Hi there", intro: "My first page." });
box.append(element("p", { textContent: "It works." }));
```
Restart Jarvis and look under **You**. Handy helpers already on the page: `element(tag, props, ...children)`, `$(id)`,
`api(path, body)`, `openPage(id)`. Use plain classes from the app's CSS, or your own in `name.css`.

## Talking to your Python
`extensions/hi.py`:
```python
def get(query):
    return {"count": 3}
def post(body):
    return {"saved": body.get("text", "")}
```
In `hi.js`: `await jarvis.api("hi")` calls `get`, and `await jarvis.api("hi", {text: "x"})` calls `post`.
`extensions/hello.*` is a full working example that saves a note.

## Rules
- Extensions run on this PC with Jarvis's rights. Only add ones you wrote or have read.
- They cannot be reached from a phone, even with the phone passcode.
- A broken extension is skipped and shows its error in the browser console. The others still load.
- Only `.js` and `.css` files of known extensions are served. Your `.py` and `.json` files never leave the PC.
- Keep to the app's habits: no inline `style=""` (the page's security policy blocks it), touch targets at least 44 px,
  and nothing that posts, spends or sends without the owner's tap.
