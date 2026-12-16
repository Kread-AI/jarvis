"""Extensions: a folder where anyone can add their own page or API to Jarvis without editing the app itself.

An extension is up to four files in the extensions folder, all sharing a name (lowercase letters, digits, - and _):

  hello.json  optional  {"label": "Hello", "group": "you"}   what the tab says and which group of tabs it joins
  hello.py    optional  def get(query): ...   def post(body): ...   each returns a dict; DATA is a folder it may save in
  hello.js    optional  runs in the page; call jarvis.addPage(...) to make a screen and jarvis.api("hello") to reach hello.py
  hello.css   optional  styles for it

Extensions run on this PC with the same rights as Jarvis, so only add ones you wrote or have read. They are loaded once
when Jarvis starts, and they are never reachable from a phone. See docs/EXTENSIONS.md.
"""
import importlib.util
import json
import re
from pathlib import Path

NAME = re.compile(r"^[a-z][a-z0-9_-]{0,30}$")
GROUPS = ("money", "videos", "town", "you")
TYPES = {".js": "text/javascript", ".css": "text/css"}


def load(folder, data_dir):
    """Find every extension and import its .py file. A broken one is listed with its error and does not stop the others."""
    found = {}
    folder = Path(folder)
    names = {p.stem for p in folder.glob("*") if p.suffix in (".py", ".js", ".css", ".json") and NAME.match(p.stem)} \
        if folder.is_dir() else set()
    for name in sorted(names):
        entry = {"label": name.replace("-", " ").replace("_", " ").title(), "group": "you", "module": None,
                 "js": (folder / f"{name}.js").is_file(), "css": (folder / f"{name}.css").is_file(), "error": ""}
        try:
            manifest = json.loads((folder / f"{name}.json").read_text(encoding="utf-8")) if (folder / f"{name}.json").is_file() else {}
            entry["label"] = str(manifest.get("label", entry["label"]))[:40]
            entry["group"] = manifest["group"] if manifest.get("group") in GROUPS else "you"
            if (folder / f"{name}.py").is_file():
                spec = importlib.util.spec_from_file_location(f"jarvis_ext_{name}", folder / f"{name}.py")
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                module.DATA = Path(data_dir) / name   # set after loading, so the file's own placeholder does not replace it
                entry["module"] = module
        except Exception as e:  # someone else's code: report it, keep going
            entry["error"] = f"{type(e).__name__}: {e}"[:200]
        found[name] = entry
    return found


def listing(registry):
    return {"extensions": [{"name": n, "label": e["label"], "group": e["group"], "js": e["js"], "css": e["css"],
                            "api": e["module"] is not None, "error": e["error"]} for n, e in registry.items()]}


def call(registry, name, method, arg):
    entry = registry.get(name)
    if not entry or not entry["module"]:
        raise ValueError("There is no extension API with that name.")
    fn = getattr(entry["module"], method, None)
    if not callable(fn):
        raise ValueError(f"That extension does not answer {method.upper()}.")
    try:
        out = fn(arg)
    except ValueError:
        raise
    except Exception as e:
        raise ValueError(f"The {name} extension failed: {type(e).__name__}.") from e
    if not isinstance(out, dict):
        raise ValueError(f"The {name} extension must return a dict.")
    return out


def static(registry, folder, filename):
    """(bytes, type) for name.js or name.css of a known extension, else None. Nothing else in the folder is served."""
    path = Path(filename)
    name, kind = path.stem, TYPES.get(path.suffix)
    entry = registry.get(name)
    if not kind or not entry or path.name != filename or not entry["js" if path.suffix == ".js" else "css"]:
        return None
    return (Path(folder) / filename).read_bytes(), kind
