import unittest
from app import app


class MinesweeperPageTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_setup_and_game_assets_load_on_both_routes(self):
        for path in ("/games/minesweeper", "/games/minesweeper/"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                for fragment in (b'id="ms-settings" open', b'id="ms-rows"', b'id="ms-cols"', b'id="ms-mines"', b'value="expert"', b'value="custom"', b'id="ms-flag-mode"', b'role="grid"'):
                    self.assertIn(fragment, response.data)
                self.assertLess(response.data.index(b'js/minesweeper-engine.js'), response.data.index(b'js/minesweeper.js'))
        for path in ("css/minesweeper.css", "js/minesweeper-engine.js", "js/minesweeper.js"):
            response = self.client.get("/static/" + path)
            self.assertEqual(response.status_code, 200)
            response.close()

    def test_games_tab_and_menu_link_preserve_other_games(self):
        response = self.client.get("/games")
        self.assertIn(b'href="/games/minesweeper"', response.data)
        for game in ("minesweeper", "solitaire", "country", "population", "capital", "sudoku", "sudoblocku"):
            self.assertIn(('data-target="' + game + '"').encode(), response.data)
        self.assertEqual(response.data.count(b'id="minesweeper"'), 1)
