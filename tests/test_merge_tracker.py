"""Checks how the publisher's daily files are added to the log. Run: npm test"""
import csv, shutil, sys, tempfile, unittest
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))
from merge_tracker import Bad, merge, read, write

DAY = date.today()  # as in the build; a fixed day would refuse incidents reported after it
LOG = ("attacks.csv", "same-incident.csv", "geocode-cache.csv")

class Merge(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, self.tmp)
        self.data, self.new = self.tmp / "data", self.tmp / "tracker"
        self.data.mkdir(); self.new.mkdir()
        for f in LOG: shutil.copy(ROOT / "data" / f, self.data / f)
        self.cols, self.log = read(self.data / "attacks.csv")
        self.row = {**self.log[0], "Victim": "Example Ltd", "Record": "https://example.org/notice", "Reported date": "2026-12-30", "Verification": "Confirmed"}

    def run_with(self, *rows, cols=None):
        write(self.new / "verified.csv", cols or self.cols, rows); merge(self.new, self.data, DAY)
        return read(self.data / "attacks.csv")[1]

    def refused(self, *rows, **kw):
        before = [(self.data / f).read_bytes() for f in LOG]
        with self.assertRaises(Bad): self.run_with(*rows, **kw)
        self.assertEqual(before, [(self.data / f).read_bytes() for f in LOG], "a refused file must change nothing")

    def test_adds_changes_and_takes_out(self):
        changed, gone = {**self.log[1], "Impact": "Corrected"}, {**self.log[2], "Verification": "Withdrawn"}
        out = self.run_with(self.row, changed, gone)
        self.assertEqual(len(out), len(self.log))
        self.assertIn(self.row, out); self.assertIn(changed, out)
        self.assertNotIn((gone["Record"], gone["Victim"]), {(r["Record"], r["Victim"]) for r in out})

    def test_running_twice_changes_nothing_more(self):
        self.assertEqual(self.run_with(self.row), self.run_with(self.row))

    def test_no_files(self):
        merge(self.new, self.data, DAY); self.assertEqual(read(self.data / "attacks.csv")[1], self.log)

    def test_bad_rows_are_refused(self):
        for bad in ({"Verification": "Unverified"}, {"Verification": ""}, {"Reported date": "30/12/2026"}, {"Reported date": "2026-13-40"},
                    {"Reported date": str(DAY + timedelta(days=2))}, {"Record": "javascript:alert(1)"}, {"Primary sources": "https://a.org | data:x"},
                    {"What happened": "<script>x</script>"}, {"Impact": "x" * 500}, {"Country": ""}):
            with self.subTest(bad): self.refused({**self.row, **bad})
        self.refused(self.row, self.row)
        self.refused({c: self.row[c] for c in self.cols[1:]}, cols=self.cols[1:])

    def test_mass_removal_is_refused(self):
        self.refused(*[{**r, "Verification": "Withdrawn"} for r in self.log[:len(self.log) // 5]])

    def test_a_cut_off_file_is_refused(self):
        self.new.joinpath("verified.csv").write_text(",".join(self.cols) + "\n2026-12-30,Example")
        with self.assertRaises(Bad): merge(self.new, self.data, DAY)

    def test_places_and_pairs(self):
        cols, places = read(self.data / "geocode-cache.csv")
        ok = next(r for r in places if r["status"] == "ok")
        write(self.new / "geocode-cache.csv", cols, [{**ok, "key": "https://example.org/notice"}, {**ok, "label": "Moved"}])
        self.run_with(self.row)
        out = {r["key"]: r for r in read(self.data / "geocode-cache.csv")[1]}
        self.assertEqual(len(out), len(places) + 1); self.assertEqual(out[ok["key"]]["label"], "Moved")
        for bad in ({"lat": "123"}, {"lon": "nan"}, {"lat": ""}, {"status": "review"}):
            with self.subTest(bad):
                write(self.new / "geocode-cache.csv", cols, [{**ok, **bad}]); self.refused(self.row)

if __name__ == "__main__": unittest.main()
