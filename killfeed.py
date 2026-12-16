"""Counts the creator's kills in a Rainbow Six Siege recording by reading the screen, all on this PC.

Two frames a second are cut down to three small parts of the HUD (kill feed, round number, magazine count) and read with
the text reader built into Windows. No AI is asked and nothing leaves the computer.
"""
import base64
import json
import os
import re
import subprocess
from difflib import SequenceMatcher
from pathlib import Path

import videostudy

FPS = 2
SLOW_AFTER = 20 * 60  # longer recordings are read once a second
LOW, HIGH = 25, 30    # clip length in seconds
LEAD, TAIL = 4, 2.0   # kept around a kill
QUIET = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)

# Where those parts sit on a 1920x1080 picture, enlarged and stacked into one image: feed 0-400, round 400-580,
# magazine 580-740.
PARTS = ("fps={fps},scale=1920:1080,split=3[a][b][c];"
         "[a]crop=720:200:1100:285,scale=1440:400[feed];"
         "[b]crop=240:90:840:100,scale=480:180,pad=1440:180[round];"
         "[c]crop=270:80:1410:848,scale=540:160,pad=1440:160[ammo];"
         "[feed][round][ammo]vstack=3")

READER = r"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait() | Out-Null; $t.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
foreach ($item in Get-ChildItem -LiteralPath $env:JARVIS_READ -Filter *.jpg | Sort-Object Name) {
  $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($item.FullName)) ([Windows.Storage.StorageFile])
  $stream = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Wait-Op ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Wait-Op ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $words = @(foreach ($line in $result.Lines) { foreach ($word in $line.Words) {
      ,@($word.Text, [int]$word.BoundingRect.X, [int]$word.BoundingRect.Y, [int]$word.BoundingRect.Height) } })
  [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ f = $item.Name; w = $words } -Depth 4))
  $stream.Dispose()
}
"""


def read(path, length, folder):
    """What the screen said: [(seconds, [[text, x, y, height]])]."""
    folder = Path(folder) / "screen"
    folder.mkdir(parents=True, exist_ok=True)
    fps = FPS if length <= SLOW_AFTER else 1
    done = subprocess.run([videostudy._tool("ffmpeg"), "-v", "error", "-hwaccel", "auto", "-i", str(path), "-an",
                           "-filter_complex", PARTS.format(fps=fps), "-q:v", "2", "-y", str(folder / "f%06d.jpg")],
                          capture_output=True, timeout=3600, creationflags=QUIET)
    if done.returncode != 0:
        raise ValueError("That file could not be read as a video.")
    command = base64.b64encode(READER.encode("utf-16-le")).decode()
    done = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", command],
                          capture_output=True, timeout=3600, creationflags=QUIET,
                          env={**os.environ, "JARVIS_READ": str(folder)})
    samples = []
    for line in done.stdout.decode("utf-8", errors="replace").splitlines():
        try:
            row = json.loads(line)
            samples.append(((int(row["f"][1:-4]) - 1) / fps, row["w"] or []))
        except (ValueError, KeyError, TypeError):
            continue
    for picture in folder.glob("*.jpg"):
        picture.unlink(missing_ok=True)
    if not samples:
        raise ValueError("Windows could not read the screen text, so the kills could not be counted.")
    return samples


def _plain(text):
    return re.sub(r"[^a-z0-9]", "", str(text).lower()).replace("0", "o").replace("1", "l").replace("i", "l")


def _like(one, other):
    return SequenceMatcher(None, one, other).ratio()


def _rows(words):
    """The feed's words, one list per line on screen, left to right."""
    rows, last = [], None
    for text, x, y, height in sorted((w for w in words if w[2] < 400), key=lambda w: w[2] + w[3] / 2):
        middle = y + height / 2
        if last is None or middle - last > 24:
            rows.append([])
        rows[-1].append((x, str(text)))
        last = middle
    return [[text for _, text in sorted(row)] for row in rows]


def _victim(row, me):
    """Who the creator killed on this feed line, or None. The killer is written on the left."""
    for size in (1, 2):
        for start in range(len(row) - size + 1):
            if _like(_plain("".join(row[start:start + size])), me) >= 0.75:
                after = [_plain(w) for w in row[start + size:]]
                after = [w for w in after if len(w) >= 3 and _like(w, me) < 0.75]
                return max(after, key=len) if after else None
    return None


def _round(words):
    text = " ".join(str(w[0]) for w in sorted((w for w in words if 400 <= w[2] < 580), key=lambda w: (w[2], w[1])))
    found = re.search(r"R\s*[O0]\s*U\s*N\s*D\s*(\d{1,2})", text, re.I)
    return int(found[1]) if found else None


def _clock(words):
    """Seconds left on the round timer."""
    for text, x, y, height in words:
        found = re.fullmatch(r"([0-3Oo])[:.](\d\d)", str(text))
        if found and 400 <= y < 580:
            return int(found[1].replace("O", "0").replace("o", "0")) * 60 + int(found[2])
    return None


def _magazine(words):
    """Bullets left in the main weapon, or None if it could not be read."""
    for text, x, y, height in sorted(words, key=lambda w: w[1]):
        if 580 <= y + height / 2 < 680 and x < 290 and re.fullmatch(r"\d{1,3}", str(text)):
            return int(text)
    return None


def _one_bullet(ammo, i):
    """True if exactly one bullet left the gun as this kill appeared, with none fired just before it."""
    if i < 3 or ammo[i - 1] is None:
        return False
    before = ammo[i - 1]
    quiet = all(ammo[j] == before for j in (i - 3, i - 2))
    after = ammo[i:i + 2]
    return quiet and len(after) == 2 and all(a == before - 1 for a in after)


def kills(samples, name):
    """The creator's kills in order: [{"at", "victim", "round", "tap", "fresh"}]. fresh: first of a new round."""
    me = _plain(name)
    if len(me) < 3:
        return []
    ammo = [_magazine(words) for _, words in samples]
    clocks = [_clock(words) for _, words in samples]
    rounds, current = [], None
    for _, words in samples:
        current = _round(words) or current
        rounds.append(current)
    first = next((r for r in rounds if r), None)
    rounds = [r or first for r in rounds]
    found = []
    for i, (at, words) in enumerate(samples):
        for row in _rows(words):
            victim = _victim(row, me)
            if not victim:
                continue
            same = next((k for k in found if _like(k["victim"], victim) >= 0.65
                         and (at - k["last"] <= 12 or (k["round"] == rounds[i] and at - k["at"] <= 120))), None)
            if same:
                same.update(last=at, seen=same["seen"] + 1)
            else:
                found.append({"at": at, "last": at, "victim": victim, "round": rounds[i], "seen": 1, "index": i,
                              "tap": _one_bullet(ammo, i)})
    found = [kill for kill in found if kill["seen"] >= 2]
    for before, kill in zip([None, *found], found):
        kill["fresh"] = not before or _new_round(before, kill, clocks[before["index"]:kill["index"] + 1])
    return [{k: kill[k] for k in ("at", "victim", "round", "tap", "fresh")} for kill in found]


def _restarted(clocks):
    """True if the timer went back up, which only a new round does. One odd reading on its own is ignored."""
    low, higher = None, 0
    for clock in clocks:
        if clock is None or clock > 225:
            continue
        if low is not None and clock > low + 5:
            higher += 1
            if higher >= 2:
                return True
        else:
            low, higher = clock if low is None else min(low, clock), 0
    return False


def _new_round(one, two, clocks):
    """`clocks` is every timer reading from the first kill to the second."""
    gap = two["at"] - one["at"]
    if one["round"] and two["round"] and one["round"] != two["round"]:
        return True
    if gap <= 40:  # the next round's preparation alone takes longer than this
        return False
    if _restarted(clocks):
        return True
    if sum(c is not None for c in clocks) >= len(clocks) * 0.25:  # watched it run down the whole way
        return False
    return not (one["round"] and two["round"] and gap <= 150)


def by_round(found):
    """Kills split into the rounds they happened in."""
    groups = []
    for kill in found:
        if groups and not kill["fresh"]:
            groups[-1].append(kill)
        else:
            groups.append([kill])
    return groups


def highlights(found):
    """Rounds with three or more kills (biggest first), then single-bullet kills from other rounds."""
    multi, taps = [], []
    for group in by_round(found):
        group = [k for k in group if k["at"] >= 1]  # a kill from before the recording began cannot be shown
        if len(group) >= 3:
            multi.append({"kind": "multi", "kills": len(group), "times": [k["at"] for k in group]})
        else:
            taps += [{"kind": "tap", "kills": 1, "times": [k["at"]]} for k in group if k["tap"]]
    return sorted(multi, key=lambda m: -m["kills"]) + taps


def name_of(kills_count):
    return "ACE" if kills_count >= 5 else f"{kills_count}K" if kills_count > 1 else "One tap"


def _joined(parts):
    out = []
    for start, end in sorted(parts):
        if out and start - out[-1][1] < 1.5:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return out


def segments(times, length):
    """The pieces of the recording that make a 25 to 30 second clip around these kills."""
    first, last = times[0] - LEAD, times[-1] + TAIL
    if last - first <= HIGH:  # one unbroken piece, with most of the spare time before the first kill
        size = min(float(length), max(float(LOW), last - first))
        # All the spare time goes before the first kill. After the last kill the game only shows the dead
        # camera or a still round-end screen, which played back as a frozen picture at the end of the clip.
        start = max(0.0, min(first - (size - (last - first)), length - size))
        return [(round(start, 2), round(start + size, 2))]
    lead, tail = LEAD, TAIL  # too spread out: cut the waiting out of the middle
    while True:
        parts = _joined((max(0.0, t - lead), min(float(length), t + tail)) for t in times)
        total = sum(end - start for start, end in parts)
        if total > HIGH and lead > 2:
            lead, tail = lead - 0.25, max(1.5, tail - 0.15)
        elif total < LOW and lead < 20:
            lead += 0.25
        else:
            return [(round(start, 2), round(end, 2)) for start, end in parts]
