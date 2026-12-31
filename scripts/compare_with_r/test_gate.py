"""The comparison must fail when something is wrong, and each of these plants one wrong thing in a result that agrees.

Needs only Python itself:  python -m unittest scripts/compare_with_r/test_gate.py
"""
import csv, json, math, re, sys, tempfile, unittest
from pathlib import Path

sys.path[:0] = map(str, Path(__file__).resolve().parents[:2])
import gate, method_coverage, planted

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
        self.made = {"sha256": gate.digest(self.work / "d1.csv"), "people": 1, "app": "1", "rules": 3, "analyses": {"reg": "regression", "wait": "waiting", "logit": "logistic"}}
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
        self.assertEqual(found["differences_that_stay"], {"reg 1": {"numbers": 1, "why": "waits"}})
        self.assertEqual(found["numbers"], 3)
        gate.OPEN["reg", "1"] = (0.1, "waits")
        self.fails("different")

    def test_a_known_difference_can_be_about_some_numbers_only(self):
        self.addCleanup(gate.OPEN.pop, ("reg", "1"))
        self.app[0][5] = -0.5
        gate.OPEN["reg", "1"] = (gate.ANY, "waits", "another_table/*")
        self.fails("different")
        # A number that the app leaves out is an open difference too, but only where it is named.
        self.app[0][5] = ""
        self.fails("the app has no number")
        gate.OPEN["reg", "1"] = (gate.ANY, "waits", "b[0-9]")
        found = self.check()
        self.assertEqual(found["problems"], [])
        self.assertEqual(found["differences_that_stay"]["reg 1"]["numbers"], 1)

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

    # What the app shows and nothing compares. `nowhere` names the columns that columns.json says so of.
    def listed(self, *nowhere, analysis="regression"):
        columns = {"regression": {"whole": ["coefficients/*/b", "coefficients/*/ci_low", "coefficients/*/p"], "nowhere": []}, "waiting": {"whole": ["waiting_people/*/median"], "nowhere": []}}
        columns[analysis]["nowhere"] = list(nowhere)
        return columns

    def show(self, column="beta", table="coefficients"):
        self.app = [[*r, f"{r[1]}/*/{r[4]}"] for r in self.app if len(r) == 6] + [["reg", table, 0, "x1", column, 0.3, f"{table}/*/{column}"]]

    def test_what_the_app_shows_and_nobody_compares_is_listed(self):
        self.show()
        found = self.check()
        self.assertTrue(found["passed"])
        self.assertEqual(found["shown_but_not_compared"], {"regression": ["coefficients/*/beta"]})
        self.assertEqual(found["numbers_shown_and_compared"]["regression"], [4, 3])

    def test_a_new_column_without_a_second_source_fails_until_somebody_says_why(self):
        self.show()
        self.fails("a column without a second source that columns.json does not name", columns=self.listed())
        self.fails("a column without a second source, and nobody says why", columns=self.listed("coefficients/*/beta"))
        gate.REASONS["regression", "coefficients/*/beta"] = "only for this test"
        self.addCleanup(gate.REASONS.pop, ("regression", "coefficients/*/beta"))
        self.assertEqual(self.check(columns=self.listed("coefficients/*/beta"))["problems"], [])

    def test_a_column_that_is_only_called_stored(self):
        self.show()
        columns, check = self.listed(), {"analysis": "regression", "values": [{"table": "coefficients", "row": 0, "col": "beta"}]}
        columns["regression"]["stored"] = ["coefficients/*/beta"]
        self.fails("columns.json is wrong about a stored value", columns=columns, checks=[])
        self.assertEqual(self.check(columns=columns, checks=[check])["problems"], [])
        self.fails("columns.json is wrong about a stored value", columns=self.listed("coefficients/*/beta"), checks=[check])
        # A stored value is no comparison: a complete analysis needs a reason beside it, in the quick run too.
        self.made["analyses"]["reg"] = check["analysis"] = "sem"
        columns["sem"] = columns.pop("regression")
        self.fails("a column without a second source, and nobody says why", columns=columns, checks=[check])
        self.fails("a column without a second source, and nobody says why", columns=columns, checks=[check], files=["1"], quick={"files": ["1"], "slow": []})

    def test_a_column_that_was_compared_before_and_is_no_longer(self):
        self.show("b2")
        columns = self.listed()
        columns["regression"]["whole"].append("coefficients/*/b2")
        self.fails("this column was compared before", columns=columns)
        # One file of many need not show every column.
        self.assertTrue(self.check(columns=columns, files=["1"])["passed"])

    def test_a_column_that_is_gone(self):
        columns = self.listed()
        columns["regression"]["whole"].append("coefficients/*/b2")
        self.fails("this column was compared before", columns=columns)

    def test_a_column_that_is_gone_and_was_never_compared(self):
        self.fails("columns.json names a column that no table shows any more", columns=self.listed("coefficients/*/beta"))
        # One file of many need not show every column.
        self.assertTrue(self.check(columns=self.listed("coefficients/*/beta"), files=["1"])["passed"])

    def test_a_measure_after_the_table_is_a_column_of_its_own(self):
        self.show("high_95", "pls_fit_boot@d_new")
        self.fails("a column without a second source that columns.json does not name", columns=self.listed("pls_fit_boot@d_g/*/high_95"))

    def test_the_quick_run_holds_what_is_listed_for_it(self):
        self.show()
        quick, columns = {"files": ["1"], "slow": ["wait"]}, self.listed()
        columns["regression"] = {"quick": columns["regression"]["whole"], "whole": ["coefficients/*/beta"]}
        found = self.check(columns=columns, files=["1"], quick=quick)
        self.assertEqual((found["problems"], found["shown_and_compared_only_by_the_whole_run"]), ([], {"regression": ["coefficients/*/beta"]}))
        # Whoever writes a new column into the list by hand has to compare it too.
        columns["regression"]["quick"].append(columns["regression"]["whole"].pop())
        self.fails("this column was compared before", columns=columns, files=["1"], quick=quick)

    def test_a_list_that_calls_a_compared_column_unheld(self):
        self.show()
        columns = self.listed("coefficients/*/beta", "coefficients/*/b")
        columns["regression"]["whole"].remove("coefficients/*/b")
        self.fails("columns.json is out of date", columns=columns)

    def test_the_names_of_the_person_make_no_new_column(self):
        self.assertEqual([gate.any_name(n) for n in ("*|*|*", "~*|*", "row12", "round3", "bar24", "usual|*", "arrow1", "rmsea", "*|time12", "square1_2", "7", "chi2", "p16", "df1")], ["*", "~*", "row#", "round#", "bar#", "usual|*", "arrow1", "rmsea", "*|time#", "square#", "#", "chi2", "p16", "df1"])

    def test_a_stored_value_holds_the_column_that_it_stands_in(self):
        self.show()
        self.check()
        found = gate.expect(self.work, lambda c, k: PLACES.get((c, k)), ["1"], {"1": 1})[1]
        check = {"analysis": "regression", "values": [{"table": "coefficients", "row": 0, "col": "beta"}, {"table": "coefficients", "row": 0, "col": "b"}]}
        self.assertEqual(gate.columns_of(found, [])["regression"]["nowhere"], ["coefficients/*/beta"])
        held = gate.columns_of(found, [check])["regression"]
        self.assertEqual((held["stored"], held["nowhere"], len(held["whole"])), (["coefficients/*/beta"], [], 3))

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
        expected, found = gate.expect(self.work, lambda c, k: PLACES.get((c, k)), ["1"], {"1": 1})
        self.assertEqual(found.problems, [])
        gate.write(expected, self.work / "e.json")
        read = json.loads((self.work / "e.json").read_text())
        self.assertEqual(read["cases"], json.loads(json.dumps(CASES | {k: sorted(v, key=str) for k, v in CASES.items()})))
        self.assertTrue(gate.check(self.work, lambda c, k: PLACES.get((c, k)), read)["passed"])

    def test_a_difference_is_never_written_as_expected(self):
        self.app[0][5] = 7
        self.check()
        self.assertTrue(gate.expect(self.work, lambda c, k: PLACES.get((c, k)), ["1"], {"1": 1})[1].problems)


class Columns(unittest.TestCase):
    """What the matrix says of the columns that no second source holds."""

    def setUp(self):
        self.listed = json.loads(gate.COLUMNS.read_text(encoding="utf-8"))

    def test_every_column_stands_in_one_list(self):
        for analysis, held in self.listed.items():
            names = [n for how in gate.HELD for n in held[how]]
            self.assertEqual(len(names), len(set(names)), analysis)
            self.assertEqual([k for k, v in held.items() if v != sorted(v)], [], analysis)

    def test_each_column_is_compared_or_has_a_reason(self):
        used = set()
        for analysis, held in self.listed.items():
            self.assertGreater(len(held["quick"]) + len(held["whole"]), 0, analysis)
            for name in held["nowhere"] + (held["stored"] if analysis in gate.COMPLETE else []):
                self.assertTrue(gate.look_up(gate.REASONS, analysis, name), f"{analysis} {name}")
                used |= {rule for rule in gate.REASONS if gate.look_up({rule: 1}, analysis, name)}
        self.assertEqual(set(gate.REASONS) - used, set(), "a reason for a column that is compared, or that is gone")

    def test_each_table_that_the_models_can_write_was_shown(self):
        # A table that no made-up file brings up would never be missed.
        bridge = gate.HERE.parents[1] / "src-tauri/resources/r_bridge"
        # Only a file with more than 30,000 answers brings up these: they say that the page leaves the people out.
        large = {("sem ordered", "sem_settings"), ("sem everyone", "sem_settings")}
        for analysis, start, files in (("sem", "sem", "sem.R sem_printout.R"), ("sem ordered", "sem", "sem_ordered.R"), ("sem everyone", "sem", "sem_everyone.R"), ("sem groups", "sem_group", "sem_groups.R"), ("pls", "pls", "pls*.R"), ("fairness", "fair", "fairness.R")):
            shown = {re.split("[/@]", name)[0] for how in self.listed[analysis].values() for name in how}
            text = "\n".join(re.sub(r"(?m)^\s*#.*", "", f.read_text(encoding="utf-8")) for f in sorted(f for g in files.split() for f in bridge.glob(g)))
            written = set(re.findall(rf'(?<!note\()"(?:full/)?({start}_[a-z0-9_]+|fornell_larcker\w*|htmt2?|cross_loadings)[:"]', text))
            self.assertGreaterEqual(len(written), 5)
            for table in sorted(written - {t for a, t in large if a == analysis}):
                self.assertTrue(any(t == table or table.endswith("_") and t.startswith(table) for t in shown), f"{analysis}: {table}")

    def test_each_table_that_any_script_can_write_was_shown(self):
        shown = {re.split("[/@]", name)[0] for held in self.listed.values() for how in held.values() for name in how}
        bridge = gate.HERE.parents[1] / "src-tauri/resources/r_bridge"
        # How many people to ask is worked out before there is a file (planning_tests.rs holds it against published numbers).
        code = {f.name: re.sub(r"(?m)^\s*#.*", "", f.read_text(encoding="utf-8")) for f in bridge.glob("*.R") if f.name != "planning.R"}
        # Everything that takes the name of a table first writes one.
        writers = "|".join({"put"} | set(re.findall(r"((?:put|grid)\w*) <- function\(\.?table(?:_id)?\b", "\n".join(code.values()))))
        written = set()
        for script, text in code.items():
            for call in re.finditer(rf"\b(?:{writers})(?:\(|, c\(list\(|, list\()", text):
                # The first argument, which can be a choice between two names.
                deep, end = 0, call.end()
                while deep or text[end] not in ",)": deep += (text[end] in "([{") - (text[end] in ")]}"); end += 1
                written |= {(name, script) for name in re.findall(r'"([a-z][a-z0-9_]*)[:@]?"', text[call.end():end])}
        self.assertGreater(len(written), 200)
        self.assertEqual([], sorted((name, script) for name, script in written if not any(t == name or name.endswith("_") and t.startswith(name) for t in shown)))

    def test_the_matrix_names_the_same_reasons(self):
        page = gate.MATRIX.read_text(encoding="utf-8")
        self.assertEqual(gate.written(page, "reasons"), gate.reason_table())
        self.assertEqual(gate.written(gate.written(page, "reasons", ["a", "b"]), "reasons"), ["a", "b"])

    def test_the_shares_hold_every_file_once_and_the_long_ones_apart(self):
        files, long = [str(i) for i in range(20)] + ["published"], ["3", "7", "11"]
        shares = [gate.share(files, long, f"{part}/3") for part in (1, 2, 3)]
        self.assertEqual(sorted(sum(shares, [])), sorted(files))
        self.assertEqual([[f for f in share if f in long] for share in shares], [["3"], ["7"], ["11"]])
        for part in ("0/3", "4/3"):
            with self.assertRaises(ValueError): gate.share(files, long, part)


class Coverage(unittest.TestCase):
    def test_the_table_of_methods_says_what_the_registers_say(self):
        self.assertFalse(method_coverage.stale(), "run scripts/method_coverage.py")


class Planted(unittest.TestCase):
    def test_each_mistake_can_still_be_planted(self):
        """planted.py takes minutes and R; that its lines are still in the scripts takes neither."""
        self.assertEqual([], [f"{p[0]}: {why}" for p in planted.PLANTS if (why := planted.stale(p))])
        self.assertEqual(len(planted.PLANTS), len({p[0] for p in planted.PLANTS}))


if __name__ == "__main__":
    unittest.main()
