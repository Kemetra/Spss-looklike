"""The comparison must fail when something is wrong, and each of these plants one wrong thing in a result that agrees.

Needs only Python itself:  python -m unittest scripts/compare_with_r/test_gate.py
"""
import csv, json, math, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gate

PLACES = {("reg", "b1"): ("coefficients", 0, "b"), ("reg", "p1"): ("coefficients", 0, "p"), ("reg", "lo1"): ("coefficients", 0, "ci_low"),
    ("wait", "m1"): ("waiting_people", 0, "median"), ("wait", "m2"): ("waiting_people", 1, "median"), ("logit", "b1"): ("logit_coefficients", 0, "b")}
APP = [("reg", "coefficients", 0, "x1", "b", -0.42), ("reg", "coefficients", 0, "x1", "p", 0.031), ("reg", "coefficients", 0, "x1", "ci_low", -0.8),
    ("wait", "waiting_people", 0, "a", "median", 6), ("wait", "waiting_people", 1, "b", "median", ""), ("logit", "_error", 0, "data_error|separated|x1", "value", "")]
# case, key, value, what the package says by its own rule, how far chance may take it
REFERENCE = [("reg", "b1", -0.42, ""), ("reg", "p1", 0.031, ""), ("reg", "lo1", -0.8, ""), ("wait", "m1", 6, 6.5), ("wait", "m2", "NA", "NA"), ("logit", "b1", 31.2, "")]
CASES = {"reg": [{"files": ["1"], "numbers": {"number": 1, "p": 1, "interval": 1}}], "wait": [{"files": ["1"], "numbers": {"number": 1}, "none": ["m2"]}],
    "logit": [{"files": ["1"], "refused": "data_error|separated|x1"}]}


class Gate(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.work = Path(self.folder.name)
        (self.work / "d1.csv").write_text("x1,y\n1,2\n")
        self.app, self.reference = [list(r) for r in APP], [list(r) for r in REFERENCE]
        self.made = {"sha256": gate.digest(self.work / "d1.csv"), "people": 1, "app": "1", "rules": 3}
        self.used = {"file": "1", "md5": gate.digest(self.work / "d1.csv", "md5"), "r": "4.3.3", "packages": {"survival": "3"}}
        self.expected = json.loads(json.dumps({"files": {"1": {"sha256": self.made["sha256"], "people": 1}}, "cases": CASES}))

    def check(self, **more):
        with open(self.work / "app_1.csv", "w", newline="") as h:
            csv.writer(h).writerows([1, *r] for r in self.app)
        with open(self.work / "ref_1.csv", "w", newline="") as h:
            csv.writer(h).writerows([["seed", "case", "key", "value", "plain", "within"]] + [[1, *r, ""][:6] for r in self.reference])
        (self.work / "app_1.json").write_text(json.dumps(self.made))
        (self.work / "ref_1.json").write_text(json.dumps(self.used))
        return gate.check(self.work, lambda c, k: PLACES.get((c, k)), self.expected, **more)

    def fails(self, *why, **more):
        found = self.check(**more)
        self.assertFalse(found["passed"])
        for w in why:
            self.assertIn(w, {p["why"] for p in found["problems"]})
        return found

    def test_results_that_agree_pass_and_are_counted(self):
        found = self.check()
        self.assertEqual(found["problems"], [])
        self.assertTrue(found["passed"])
        self.assertEqual(found["numbers"], 4)
        self.assertEqual(found["refused_as_expected"], {"logit": {"data_error|separated|x1": 1}})
        # A rule of its own is counted beside the numbers, with its reason.
        self.assertEqual(found["follows_another_rule_on_purpose"]["wait"]["numbers"], 1)
        self.assertEqual(found["packages"], {"R": "4.3.3", "survival": "3"})

    def test_a_known_difference_is_counted_by_itself_until_it_is_gone(self):
        self.addCleanup(gate.OPEN.pop, ("reg", "1"))
        gate.OPEN["reg", "1"] = (gate.ANY, "waits")
        self.fails("this difference is gone, take it out of OPEN")
        self.app[0][5] = -0.5
        found = self.check()
        self.assertEqual(found["problems"], [])
        self.assertEqual(found["differences_that_wait_for_a_decision"], {"reg 1": {"numbers": 1, "why": "waits"}})
        self.assertEqual(found["numbers"], 3)
        gate.OPEN["reg", "1"] = (0.1, "waits")
        self.fails("different")

    def test_a_wrong_coefficient(self):
        self.app[0][5] = -0.4201
        self.fails("different")

    def test_a_wrong_p_value_even_when_both_are_small(self):
        self.app[1][5] = 0.0009
        self.reference[1][2] = 0.00095
        self.fails("different")

    def test_a_turned_direction(self):
        self.app[0][5] = 0.42
        self.fails("turned round")

    def test_a_direction_counts_unless_it_is_named_as_free(self):
        self.app[0][5] = 0.42
        gate.FREE_SIGN["reg", "b1"] = "only for this test"
        self.addCleanup(gate.FREE_SIGN.pop, ("reg", "b1"))
        self.assertTrue(self.check()["passed"])

    def test_a_number_that_the_app_lacks(self):
        self.app[0][5] = ""
        self.fails("the app has no number")
        del self.app[0]
        self.fails("the app has no number")

    def test_a_number_that_the_package_lacks(self):
        self.reference[0][2] = "NA"
        self.fails("the package has no number")
        del self.reference[0]
        self.fails("other numbers than expected")

    def test_a_number_that_both_sides_lack_is_not_agreement(self):
        self.app[0][5] = ""
        self.reference[0][2] = "NaN"
        self.fails("no number on both sides")

    def test_infinity_is_not_a_number(self):
        self.app[0][5] = "inf"
        self.reference[0][2] = "Inf"
        self.fails("no number on both sides")

    def test_an_analysis_that_was_not_run_on_either_side(self):
        self.app = [r for r in self.app if r[0] != "reg"]
        self.fails("not run")
        self.reference = [r for r in self.reference if r[0] != "reg"]
        self.fails("not run")

    def test_a_file_that_was_not_run(self):
        self.expected["files"]["2"] = {"sha256": "0", "people": 9}
        self.fails("not run")

    def test_nothing_at_all(self):
        self.fails("no file was asked for", files=[])

    def test_a_file_or_an_analysis_that_nobody_expects(self):
        self.app.append(["new", "t", 0, "a", "b", 1])
        self.fails("nothing is expected here")
        self.fails("nothing is expected of this file", files=["7"])

    def test_a_reference_value_that_has_no_place(self):
        self.reference.append(["reg", "b9", 1.5, ""])
        self.fails("no place for this number")

    def test_a_reference_value_that_is_written_twice(self):
        self.reference.append(["reg", "b1", 7, ""])
        self.fails("written twice")

    def test_a_refusal_for_another_reason_and_one_that_nobody_expects(self):
        self.app[-1][3] = "data_error|too_few_rows|"
        self.fails("the app refused")
        self.app[-1] = ["logit", "logit_coefficients", 0, "x1", "b", 31.2]
        self.fails("the app was expected to refuse")
        self.app = [r for r in self.app if r[0] != "reg"] + [["reg", "_error", 0, "R took too long", "value", ""]]
        self.fails("the app refused")

    def test_a_package_that_stopped(self):
        self.reference.append(["reg", "_failed", "NA", "singular"])
        self.fails("the package failed")
        self.expected["cases"]["reg"][0]["failed"] = "singular"
        self.assertTrue(self.check()["passed"])

    def test_a_reference_from_another_file(self):
        self.used["md5"] = "0"
        self.fails("the packages read another file")

    def test_an_app_that_read_another_file(self):
        self.made["sha256"] = "0"
        self.fails("the app read another file")

    def test_a_made_up_file_that_came_out_differently(self):
        self.expected["files"]["1"]["sha256"] = "0"
        self.fails("another file")

    def test_another_rule_than_the_package_needs_a_reason(self):
        self.reference[0][3] = -0.5
        self.fails("another rule than the package, and nobody says why")

    def test_a_number_that_depends_on_chance_has_its_own_distance(self):
        self.reference[0] = ["reg", "b1", -0.40, "", 0.03]
        self.expected["cases"]["reg"][0]["numbers"] = {"by chance": 1, "p": 1, "interval": 1}
        self.assertEqual(self.check()["same"]["reg"]["by chance"], 1)
        self.reference[0][4] = 0.01
        self.fails("different")

    def test_what_the_app_shows_and_nobody_compares_is_listed(self):
        self.app.append(["reg", "coefficients", 0, "x1", "beta", 0.3])
        found = self.check()
        self.assertTrue(found["passed"])
        self.assertEqual(found["shown_but_not_compared"], {"reg": ["coefficients: beta"]})

    def test_versions_that_changed_between_the_files(self):
        self.expected["files"]["2"] = {"sha256": self.made["sha256"], "people": 1}
        for case in self.expected["cases"].values():
            case[0]["files"].append("2")
        self.check()
        for name in ("app_1.csv", "ref_1.csv", "d1.csv"):
            (self.work / name.replace("1", "2")).write_bytes((self.work / name).read_bytes())
        (self.work / "app_2.json").write_text(json.dumps(self.made | {"rules": 4}))
        (self.work / "ref_2.json").write_text(json.dumps(self.used | {"packages": {"survival": "4", "psych": "2"}}))
        found = self.check()
        self.assertEqual(sorted(p["why"] for p in found["problems"]), ["the app changed between the files: rules", "the packages changed between the files: survival"])

    def test_counts_must_be_the_same(self):
        self.assertEqual(gate.apart(101, 100, gate.allowed("reg", "n", "n")[1]), "different")

    def test_only_what_a_package_searches_for_may_differ_more(self):
        gap = 1 + 3e-6
        self.assertIsNone(gate.apart(gap, 1, gate.allowed("logit", "b1", "b")[1]))
        self.assertEqual(gate.apart(gap, 1, gate.allowed("reg", "b1", "b")[1]), "different")
        # Never looser than the comparison was before it had kinds.
        for absolute, relative in [*gate.TOLERANCE.values(), *gate.SEARCHED.values()]:
            self.assertLessEqual(max(absolute, relative), 1e-4)
        for (_, key), (absolute, relative, why) in gate.LOOSER.items():
            # A percentage is a hundred times the share itself.
            self.assertLessEqual(max(absolute / (100 if "percentages" in why else 1), relative), 1e-4, key)

    def test_what_is_written_as_expected_is_read_back_the_same(self):
        self.check()
        expected, problems = gate.expect(self.work, lambda c, k: PLACES.get((c, k)), ["1"], {"1": 1})
        self.assertEqual(problems, [])
        gate.write_expected(expected, self.work / "e.json")
        read = json.loads((self.work / "e.json").read_text())
        self.assertEqual(read["cases"], json.loads(json.dumps(CASES | {k: sorted(v, key=str) for k, v in CASES.items()})))
        self.assertTrue(gate.check(self.work, lambda c, k: PLACES.get((c, k)), read)["passed"])

    def test_a_difference_is_never_written_as_expected(self):
        self.app[0][5] = 7
        self.check()
        self.assertTrue(gate.expect(self.work, lambda c, k: PLACES.get((c, k)), ["1"], {"1": 1})[1])


if __name__ == "__main__":
    unittest.main()
