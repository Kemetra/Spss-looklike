"""One table of what the app can calculate: method x design x estimator.

  python scripts/method_coverage.py          writes docs/METHOD-COVERAGE.md
  python scripts/method_coverage.py check    fails when the file says something else than the sources

Nothing that stands elsewhere is written a second time:
  names and methods     src/views/catalogueGuide.ts, src/i18n/dataAnalysis.ts
  design                src-tauri/resources/analyses/needs.json (the same register that the engine holds every request to)
  evidence              docs/VERIFICATION-MATRIX.md
  methods it lacks      src/i18n/notHere.ts (the app's own answer when a plan names one)
  libraries of R        scripts/r_runtime.json
Only the estimators and the ways out are written by hand, in scripts/method_coverage.json. An analysis or a missing method without
a line there stops the script, and so does a line that belongs to nothing.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "docs/METHOD-COVERAGE.md"
read = lambda path: (ROOT / path).read_text(encoding="utf-8")

YES, SHOWN, WARNED, OWN = "yes", "no evidence", "warned", "—"
# What the app does with each answer to "How were these answers collected?", by what an analysis takes a row for. The rule itself is
# `told_of_rows` in src-tauri/crates/core/src/design.rs; design_tests.rs holds it.
DESIGNS = ("apart", "pairs", "times", "places")


def designs(needs):
    rows = needs["rows"]
    # The one column that such an analysis is given is the unit that its rows go together by.
    if rows == "own": return [OWN] * 4
    if rows == "shared": return ["needs the column", YES, YES, YES]
    if rows == "counted": return [YES, "counts rows", "counts rows", WARNED if needs["level"] else YES]
    beside = f"{SHOWN}; `{needs['paired']}`" if "paired" in needs else SHOWN
    return [YES, beside, beside, f"{WARNED}; `nested`" if needs.get("nested") else WARNED]


def same(what, found, wanted):
    if missing := sorted(set(wanted) - set(found)): sys.exit(f"{what}: nothing for {', '.join(missing)}")
    if more := sorted(set(found) - set(wanted)): sys.exit(f"{what}: belongs to nothing: {', '.join(more)}")


def evidence():
    """{analysis: (status, compared with)} from the table of the matrix. A second row of an analysis is a part of it."""
    out = {}
    for name, part, status, with_ in re.findall(r"^\| `(\w+)`(, [^|]+)? \| ([A-Z][A-Z ]+) \| [^|]* \| ([^|]*) \|$", read("docs/VERIFICATION-MATRIX.md"), re.M):
        packages = re.sub(r"^[\d,]+ \(((?:[^()]|\([^()]*\))*)\)", r"\1", with_.strip())
        out.setdefault(name, []).append((status.strip(), packages if not part else f"{part[2:].strip()}: {packages}"))
    return out


def page():
    needs, own = json.loads(read("src-tauri/resources/analyses/needs.json")), json.loads(read("scripts/method_coverage.json"))
    # Five analyses start from a result, or from no file at all, and stand outside the list of the menu. The English names come first.
    names = dict(reversed(re.findall(r'^    (\w+): \["([^"]+)", "', read("src/i18n/dataAnalysis.ts"), re.M)))
    methods = dict(re.findall(r'\n  (\w+): \{\n\s+method: \["([^"]+)"', read("src/views/catalogueGuide.ts")))
    said = dict(re.findall(r'^  (\w+): \[\n    "((?:[^"\\]|\\.)+)"', read("src/i18n/notHere.ts"), re.M))
    libraries = {l["name"] for l in json.loads(read("scripts/r_runtime.json"))["libraries"]} | {"stats"}
    proof = evidence()
    same("scripts/method_coverage.json, analyses", own["analyses"], needs)
    same("scripts/method_coverage.json, absent", own["absent"], said)
    if more := set(own["designs"]) - set(needs): sys.exit(f"scripts/method_coverage.json, designs: belongs to nothing: {', '.join(more)}")
    same("docs/VERIFICATION-MATRIX.md", {k for k in proof if k in needs}, needs)
    title = lambda k: methods.get(k) or names.get(k)
    row = lambda *cells: "| " + " | ".join(cells) + " |"
    comes = lambda package: "comes with the app" if package in libraries else "has to be installed"
    lines = [
        "# What the app can calculate, and what not", "",
        "Written by `scripts/method_coverage.py` from the registers that the app itself reads. Do not change it by hand: `test_gate.py` fails when it is out of date.", "",
        f"**{len(needs)} analyses**, each calculated by R alone. Five of them start from a result or from published numbers, and not from the menu: `ask`, `prediction`, `checkup`, `shake` and `published`. Three ways exist for a method:", "",
        "- **Native**: part of the app, compared with packages of R, or with a second calculation written by hand where no package has it. The first table.",
        "- **By an R method of one's own**: a screen for a command of R, with its source and an example ([how](plans/2026-12-28-own-methods.md)). The app checks the example and not the method. The second and third table. Where a command wants a fitted model first, it takes a few lines on the page “R scripts” instead. None of the commands named there was tried in the app: NOT RUN.",
        "- **Not supported**: nothing in the app does it.", "",
        "## Native: method, estimator and design", "",
        "The four columns of the design say what happens after each answer to “How were these answers collected?”:", "",
        f"- **{YES}**: the analysis is made for such rows, or allows for them, or describes them without any test.",
        f"- **{SHOWN}**: it takes every row for another person. The result is shown and says so first, and decides no hypothesis. Beside it stands the analysis that is offered instead, once both people or all times are in one row. Where fewer than 5 in 100 rows go together, it is warned about only.",
        f"- **{WARNED}**: the same, with a warning, and the result still counts. About a column that a whole place shares it is no evidence. Beside it stands the analysis that is offered.",
        "- **no warning**: it describes such rows rightly, but the few tests in it (of the shape, of the correlation of two axes, of Bartlett) take every row for another person and find too much. The app does not say so.",
        "- **counts rows**: it describes, and a line says that somebody stands in several rows. When groups are compared in it, it is treated as an analysis that takes rows for people.",
        "- **needs the column**: it asks for the column that says which rows belong together.",
        f"- **{OWN}**: a row is something else, such as a judged thing, a period or a published study.", "",
        "`repeated`, `mixed_design`, `growth` and `pair_links` want one row for each person or pair, with the times or the two people side by side. The preparation makes such rows.", "",
        row("Analysis", "Method", "Estimator", "Errors, tests and intervals", "Every row another person", "Pairs", "Several times", "People in places", "Compared with"),
        row(*["---"] * 9),
    ]
    for kind, about in needs.items():
        estimator, errors = own["analyses"][kind]
        if bad := [s for s, _ in proof[kind] if s != "PASS"]: errors += f" ({', '.join(bad)})"
        lines.append(row(f"`{kind}`", title(kind), estimator, errors, *own["designs"].get(kind, designs(about)), "; ".join(w for _, w in proof[kind])))
    lines += ["", "“Compared with” is about numbers on made-up files, and “by hand” is a second calculation that uses no package for it. SPSS, AMOS and SmartPLS themselves were not run. What was compared, how closely and what was not: [verification matrix](VERIFICATION-MATRIX.md).", "",
        "## A method that is there, for a design that it does not allow for", "",
        row("What", "Why the menu does not do it", "Command of R", "Library"), row(*["---"] * 4)]
    lines += [row(w["what"], w["why"], f"`{w['command']}`", f"{w['with']}, {comes(w['with'])}") for w in own["with_r"]]
    lines += ["", "## Methods that people ask for by name", "", "The middle column is what the app itself answers when a plan or a request names the method.", "",
        row("Way", "What the app says", "Where, or by which command"), row(*["---"] * 3)]
    for key, (way, where) in sorted(own["absent"].items(), key=lambda a: (["other name", "not offered", "own R method", "not supported"].index(a[1][0]), a[0])):
        if way == "own R method": package = where.split("::")[0]; where = f"`{where}` ({comes(package)})"
        elif where: where = f"`{where}`"
        lines.append(row(f"`{key}`: {way}", said[key], where or OWN))
    return "\n".join(lines) + "\n"


def stale():
    return not PAGE.exists() or PAGE.read_text(encoding="utf-8") != page()


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]: sys.exit("docs/METHOD-COVERAGE.md is out of date: python scripts/method_coverage.py" if stale() else 0)
    PAGE.write_text(page(), encoding="utf-8")
