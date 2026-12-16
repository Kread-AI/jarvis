# Contributing

Thanks for looking. Jarvis is a one-person project that is now open, so please be patient.

1. **Run the tests.** `python -m unittest` (the voice tests need the packages in `requirements.txt`; the rest need nothing).
2. **Keep it simple.** Logic goes in a small pure module that takes plain data and returns plain data. `jarvis.py` does the
   file and network work. See `docs/ARCHITECTURE.md` and, for adding a page in minutes, `docs/EXTENSIONS.md`.
3. **Safety rules are not optional.** Nothing posts, sends, spends or deletes without a person's tap. Never add telemetry.
   Never put a real key, address or personal detail in the code, tests or the demo data (use `example.com`).
4. **Tell the truth in the interface.** Show sample sizes, call guesses guesses, name sources.
5. Open a pull request with a short description of what changed and how you checked it.
