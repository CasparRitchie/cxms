import unittest
from app import app


class SolitairePageTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_solitaire_routes_and_assets(self):
        for path in ("/games/solitaire", "/games/solitaire/"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(b'id="solitaire"', response.data)
                self.assertIn(b'id="sol-finish" disabled', response.data)
                self.assertIn(b'js/solitaire-engine.js', response.data)
                self.assertIn(b'id="sol-clock"', response.data)
                self.assertIn(b'id="sol-average"', response.data)
                self.assertIn(b'id="sol-expand"', response.data)
                self.assertNotIn(b'id="sol-holding"', response.data)
                self.assertIn(b'Double-click', response.data)
                self.assertLess(response.data.index(b'js/solitaire-stats.js'), response.data.index(b'js/solitaire.js'))
        for path in ("css/solitaire.css", "js/solitaire-engine.js", "js/solitaire.js", "js/site-nav.js", "js/solitaire-stats.js", "js/solitaire-layout.js"):
            response = self.client.get("/static/" + path)
            self.assertEqual(response.status_code, 200)
            response.close()

    def test_game_tab_and_shared_compact_navigation(self):
        for path in ("/", "/games", "/myschool", "/compound-interest"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(b'class="site-menu"', response.data)
                self.assertIn(b'href="/games/solitaire"', response.data)
        games = self.client.get("/games").data
        self.assertIn(b'data-target="solitaire"', games)
        for game in ("country", "population", "capital", "sudoku", "sudoblocku"):
            self.assertIn(('data-target="' + game + '"').encode(), games)
