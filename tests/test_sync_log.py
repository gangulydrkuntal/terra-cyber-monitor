"""Checks which of the validator's results are taken from the tracker sheet into the log. Run: npm test"""
import contextlib, io, sys, unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from merge_tracker import merge_rows, read
from sync_log import update

class Update(unittest.TestCase):
    def setUp(self):
        self.cols, log = read(ROOT / "data/attacks.csv")
        self.log = [{**r, "Verification": ""} for r in log[:20]]
        self.old = {**self.log[0], "Country": "Not stated", "Region": "Not stated", "Location (as reported)": "Not stated", "Incident start": "Not stated"}
        self.log[0] = self.old

    def run_with(self, **sheet):
        row = {**self.old, "Summary by": "", "Added by": "", **sheet}
        with contextlib.redirect_stdout(io.StringIO()): out, _ = update(self.log, [row], self.cols)
        merge_rows(self.log, [r for r in out if r not in self.log], date(2026, 12, 31))  # must pass the checks of the build
        return {(r["Record"], r["Victim"]): r for r in out}.get((self.old["Record"], self.old["Victim"]))

    def test_corrections_to_the_original_log_are_taken(self):
        fixed = {"Country": "United States", "Region": "North America", "Threat actor": "ShinyHunters", "Incident start": "2026-05-20", "Verification": "Confirmed"}
        got = self.run_with(**fixed)
        self.assertEqual({c: got[c] for c in fixed}, fixed)

    def test_the_original_log_keeps_rows_that_were_not_confirmed(self):
        for status in ("", "Single source", "Disputed", "Unverified"):
            with self.subTest(status): self.assertEqual(self.run_with(Verification=status, Country="France"), self.old)

    def test_a_collector_row_that_lost_its_status_is_taken_out(self):
        self.assertIsNone(self.run_with(**{"Added by": "collector", "Verification": "Disputed"}))

if __name__ == "__main__": unittest.main()
