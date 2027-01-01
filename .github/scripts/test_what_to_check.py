"""python3 .github/scripts/test_what_to_check.py"""
import re
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from passed import JOBS, problems  # noqa: E402
from what_to_check import ENGINE, EVERYTHING, RULES, choose, scripts  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github/workflows"
# The names that GitHub asks for before a merge into main. A new name here needs a new rule there.
ANSWERS = {"ci.yml": "CI passed", "numbers-and-pages.yml": "Numbers and pages passed", "windows-installer.yml": "Windows installer passed"}


class Examples(unittest.TestCase):
    def test_words_need_no_check(self):
        self.assertEqual(choose(["docs/UX-SPECIFICATION.md", "docs/pictures/map-ar.png", "README.md", "CLAUDE.md"]), set())

    def test_a_study_beside_the_app_needs_no_check(self):
        for file in ["scripts/ordered_study/ordered.R", "scripts/robustness/trials.R", "scripts/robustness/limits.csv",
                     "scripts/design_comparison.R", "scripts/design_trials.R", "scripts/manova_trials.R", "scripts/method_bias_trials.py"]:
            self.assertEqual(choose([file, "docs/plans/2026-12-26-ordered-answers.md"]), set(), file)
        self.assertEqual(choose(["scripts/compare_with_r/later_trials.R"]), {"numbers"})

    def test_measuring_needs_no_check(self):
        self.assertEqual(choose(["scripts/measure/measure.py", "docs/plans/2026-12-27-speed-baseline.md"]), set())

    def test_pages_do_not_wait_for_windows(self):
        self.assertEqual(choose(["src/views/MapView.tsx", "src/styles/frame.css", "docs/UX-SPECIFICATION.md"]), {"pages", "browser"})

    def test_numbers_are_checked_whenever_rust_or_r_or_the_comparison_changes(self):
        for file in [
            "src-tauri/crates/core/src/service.rs",
            "src-tauri/crates/link/extension/index.js",
            "src-tauri/src/lib.rs",
            "src-tauri/Cargo.lock",
            "src-tauri/resources/r_bridge/pls.R",
            "src-tauri/resources/checks/checks.json",
            "a-new-folder/engine.rs",
            "a-new-folder/engine.R",
        ]:
            self.assertGreaterEqual(choose(["docs/a.md", file]), ENGINE, file)
        for file in ["scripts/compare_with_r/compare.py", "scripts/compare_with_r/expected.json", ".github/scripts/reference_r.sh"]:
            self.assertIn("numbers", choose([file]), file)

    def test_a_page_that_a_test_reads_is_checked(self):
        self.assertEqual(choose(["docs/VERIFICATION-MATRIX.md", "docs/UX-SPECIFICATION.md"]), {"numbers"})
        self.assertEqual(choose(["docs/METHOD-COVERAGE.md"]), {"numbers"})
        self.assertEqual(choose(["src/i18n/notHere.ts", "src/i18n/dataAnalysis.ts", "src/views/catalogueGuide.ts"]), {"pages", "browser", "numbers"})

    def test_the_list_that_is_built_into_the_app_is_checked_with_it(self):
        self.assertEqual(choose(["scripts/r_runtime.json"]), {"pages", "rust", "windows", "installer", "numbers"})
        self.assertEqual(choose(["scripts/r_runtime.py"]), {"pages", "installer"})

    def test_what_installs_on_linux_is_tried_by_every_check_on_linux_that_uses_it(self):
        self.assertEqual(choose([".github/scripts/apt.sh"]), {"rust", "numbers", "browser"})

    def test_a_browser_script_that_changes_runs_itself(self):
        files = ["e2e/viva.py", "e2e/shell.py", "e2e/gone.py", "docs/TRY-IT-YOURSELF.md", "e2e/windows/make_excel.py"]
        self.assertEqual(scripts(files), ["try_it_yourself", "viva"])
        self.assertEqual(choose(["docs/TRY-IT-YOURSELF.md"]), {"browser"})

    def test_an_icon_needs_only_the_installer(self):
        self.assertEqual(choose(["src-tauri/icons/icon.ico", "scripts/make_icons.py"]), {"installer"})

    def test_what_nobody_knows_is_checked_fully(self):
        for files in [[], ["new.toml"], ["docs/a.md", ".gitattributes"], ["old/src/a.ts"], [".github/scripts/what_to_check.py"], [".github/actions/choose/action.yml"], [".github/workflows/new.yml"]]:
            self.assertEqual(choose(files), EVERYTHING, files)


class Passed(unittest.TestCase):
    def needs(self, choice="success", chosen="true", **results):
        return {"choose": {"result": choice, "outputs": dict.fromkeys(EVERYTHING, chosen)}, **{job: {"result": result, "outputs": {}} for job, result in results.items()}}

    def test_success_and_a_check_that_is_not_needed_pass(self):
        self.assertEqual(problems(self.needs(numbers="success", browser="success")), [])
        self.assertEqual(problems(self.needs(chosen="false", numbers="skipped", browser="skipped")), [])

    def test_everything_else_stops_a_merge(self):
        for needs in [
            self.needs(numbers="failure", browser="success"),
            self.needs(numbers="cancelled"),
            self.needs(numbers="skipped"),
            self.needs(chosen="", numbers="skipped"),
            self.needs(chosen="false", numbers="failure"),
            self.needs(chosen="false", unknown="skipped"),
            self.needs(choice="failure", chosen="false", numbers="skipped"),
            self.needs(choice="failure", numbers="success"),
            self.needs(),
            {},
        ]:
            self.assertNotEqual(problems(needs), [], needs)


class Repository(unittest.TestCase):
    def test_the_answer_of_a_workflow_waits_for_all_its_jobs(self):
        seen = set()
        for file, name in ANSWERS.items():
            text = (WORKFLOWS / file).read_text(encoding="utf-8")
            # Every key of two spaces is a job, however it is written.
            jobs = {line.split("#")[0].strip().rstrip(":").strip("\"' ") for line in text.split("\njobs:\n")[1].splitlines() if re.match(r"  [^\s#]", line)}
            jobs -= {"passed", "choose-r"}
            # Word for word: without always(), or with a way around the script, a failure would look like a success.
            answer = f"""
  passed:
    name: {name}
    needs: [NEEDS]
    if: ${{{{ always() }}}}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Every check that this change needs has passed
        env:
          NEEDS: ${{{{ toJSON(needs) }}}}
        run: python3 .github/scripts/passed.py
"""
            asked = re.search(r"  passed:\n    name: .*\n    needs: \[(.*)\]", text)[1]
            self.assertTrue(text.endswith(answer.replace("NEEDS]", f"{asked}]")), file)
            self.assertEqual(set(asked.split(", ")), jobs, file)
            self.assertNotIn("continue-on-error", text, file)
            self.assertNotIn("|| true", text, file)
            # With a filter of its own a workflow would not start, and its answer would never come.
            self.assertRegex(text, r"\n  pull_request:\n(  #.*\n)*  schedule:\n", file)
            for job in jobs - {"choose"}:
                block = re.search(rf"^  {job}:\n((?:    .*\n|\n)+)", text, re.M)[1]
                self.assertTrue(f"needs.choose.outputs.{JOBS[job]} " in block or re.search(r"^    needs: (build|\[build, older\])\n", block, re.M), job)
            seen |= jobs - {"choose"}
        self.assertEqual(seen, set(JOBS))

    def test_every_rule_fits_a_file_that_exists(self):
        files = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.split("\0")
        for rule, _ in RULES:
            self.assertTrue(any(re.match(rule, file) for file in files), rule)

    def test_the_workflows_ask_for_checks_that_exist(self):
        asked = set()
        for file in WORKFLOWS.glob("*.yml"):
            text = file.read_text(encoding="utf-8")
            # A choice that failed must not look like a choice against a check, so only the word "false" skips one.
            uses = [name for name in re.findall(r"needs\.choose\.outputs\.(\w+)", text) if name != "scripts"]
            self.assertEqual(uses, re.findall(r"!cancelled\(\) && needs\.choose\.outputs\.(\w+) != 'false'", text), file.name)
            asked |= set(uses)
        self.assertEqual(asked, EVERYTHING)


if __name__ == "__main__":
    unittest.main()
