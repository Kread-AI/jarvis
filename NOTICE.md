# Notices and credits

Jarvis is released under the MIT License (see `LICENSE`).

## roblox-in-this-town

The **Story press** (`kit.py`) drafts a Roblox story-short kit from reference notes of the open-source
*roblox-in-this-town* skill (MIT licence, by the roblox-in-this-town contributors). That skill is not bundled in this
repository. If you have it installed, Jarvis reads its reference files at run time and credits it in every chapter it
writes: "Based on the open-source roblox-in-this-town skill (MIT licence, by the roblox-in-this-town contributors)".

## Packages Jarvis can install

Jarvis's own server uses only the Python standard library. The optional voice features use these packages, each under
its own licence (all are permissive open-source licences at the time of writing; check the packages themselves):

- `faster-whisper`: speech to text on your own PC
- `kokoro-onnx`: a text-to-speech voice made on your own PC
- `av`, `numpy`, `tzdata`

## Tools Jarvis calls if you have them

`yt-dlp` and `ffmpeg` are used by the video features when they are installed on your PC. They are separate programs
with their own licences and are not part of this repository.

## The demo clip

`assets/demo-clip.mp4` is a 4-second abstract gradient generated with ffmpeg for the demo. It contains no third-party footage.

## Made-up people in the demo

Every person, account, creator, email address and number in the demo (`demo.py`) is invented. Any resemblance to a real
person or channel is a coincidence. Addresses use `example.com`, which is reserved for examples.
