"""The demo seeds real, loadable data, keeps everything on this PC, and contains nothing personal."""
import json
import os
import re
import socket
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

os.environ.setdefault("JARVIS_DATA", tempfile.mkdtemp())
os.environ.setdefault("JARVIS_VAULT", tempfile.mkdtemp())
os.environ.setdefault("JARVIS_RESEARCH", tempfile.mkdtemp())

import demo  # noqa: E402
import jarvis  # noqa: E402
import providers  # noqa: E402

TODAY = date(2026, 12, 16)


class DemoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = Path(tempfile.mkdtemp())
        cls.data, cls.vault = cls.base / "data", cls.base / "vault"
        demo.build(cls.data, cls.vault, TODAY)

    def setUp(self):
        for patch in (mock.patch.object(jarvis, "DATA", self.data), mock.patch.object(jarvis, "remember_app"),
                      mock.patch.dict(os.environ, {"JARVIS_VAULT": str(self.vault)})):
            patch.start()
            self.addCleanup(patch.stop)

    def test_every_page_loads_from_the_made_up_data(self):
        views = [jarvis.public_state, jarvis.money_view, jarvis.home_view, jarvis.road_view, jarvis.pitch_view,
                 jarvis.gazette_view, jarvis.crew_view, jarvis.covers_view, jarvis.roadmap_view, jarvis.pilot_view,
                 jarvis.research_view, jarvis.clips_view, jarvis.town_view, jarvis.board_view, jarvis.social_view,
                 jarvis.needs_view, jarvis.missions_view, jarvis.actions_view, jarvis.services_view, jarvis.donate_view, jarvis.clients_view, jarvis.trading_view, lambda: jarvis.library_view({})]
        for view in views:
            with self.subTest(view=getattr(view, "__name__", "library")):
                self.assertIsInstance(view(), (dict, list))

    def test_the_pages_have_something_to_show(self):
        self.assertEqual(len(jarvis.pitch_view()["leads"]), 5)
        self.assertEqual(len(jarvis.social_view()["accounts"]), 2)
        self.assertGreaterEqual(len(jarvis.needs_view()["needs"]), 3)
        self.assertTrue(jarvis.public_state()["demo"] is jarvis.DEMO or jarvis.public_state()["demo"] is False)
        self.assertTrue((self.vault / "Kit" / "01 - What makes these shorts work.md").exists())
        self.assertTrue(any((self.vault / "Skills").glob("*.md")))

    def test_it_is_rebuilt_cleanly_into_any_empty_folder(self):
        other = Path(tempfile.mkdtemp())
        demo.build(other / "d", other / "v", TODAY)
        self.assertEqual(sorted(p.name for p in (other / "d").glob("*.json")), sorted(p.name for p in self.data.glob("*.json")))

    def test_no_key_password_or_real_address_is_in_the_data(self):
        text = "\n".join(p.read_text(encoding="utf-8") for p in [*self.data.glob("*.json"), *self.vault.rglob("*.md")])
        text = text.replace(json.dumps(str(demo.ROOT))[1:-1], "<app folder>").replace(str(demo.ROOT), "<app folder>")  # where the demo clip is
        self.assertIn("<app folder>", text)  # the one place a path is stored: the sample video
        text = text.replace("\\\\", "\\")  # JSON writes a backslash twice
        for address in re.findall(r"[\w.+-]+@[\w-]+\.[\w.-]+", text):
            self.assertTrue(address.endswith("@example.com"), address)
        self.assertNotRegex(text, r"[A-Za-z]:\\Users\\")
        self.assertNotRegex(text, r"sk-[A-Za-z0-9]{20}")
        keys = json.loads((self.data / "settings.json").read_text(encoding="utf-8"))["keys"]
        self.assertEqual(keys, {})

    def test_the_network_is_closed_to_everything_but_this_pc(self):
        restore = demo.block_network()
        try:
            with self.assertRaises(OSError):
                socket.create_connection(("example.com", 80), timeout=1)
            with self.assertRaises(OSError):
                socket.getaddrinfo("api.example.org", 443)
            socket.getaddrinfo("localhost", 80)  # this PC still answers
        finally:
            restore()

    def test_the_ai_says_plainly_that_the_demo_has_none(self):
        with mock.patch.object(providers, "DEMO", True):
            with self.assertRaises(providers.ProviderError) as caught:
                providers.chat("claude", "", "sonnet", "system", [{"role": "user", "content": "hi"}])
        self.assertIn("demo", str(caught.exception).lower())


    def test_asking_jarvis_in_the_demo_explains_there_is_no_ai(self):
        with mock.patch.object(jarvis, "DEMO", True), mock.patch.object(providers, "DEMO", True):
            with self.assertRaises(ValueError) as caught:
                jarvis.mission_ai("films")
            self.assertIn("demo", str(caught.exception).lower())
            with self.assertRaises((ValueError, providers.ProviderError)) as asked:
                jarvis.ask("hello")
            self.assertIn("demo", str(asked.exception).lower())


if __name__ == "__main__":
    unittest.main()
