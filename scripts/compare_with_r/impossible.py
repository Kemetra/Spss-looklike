"""Does the app call a solution impossible exactly where lavaan does?

    Rscript impossible.R FOLDER [FILES]
    python3 impossible.py FOLDER [k/n]

Asks the app about the files that impossible.R wrote, with the bridge of compare.py, and stops with an error where the two
differ. k/n takes every nth file, to run several beside each other (each needs its own COMPARE_PORT). A solution that
only one of the two finds is counted apart. What was found: docs/VERIFICATION-MATRIX.md.
"""
import csv, sys
from collections import Counter
from pathlib import Path
import compare

AXES = [{"name": a, "items": [f"V{3 * i + k}" for k in (1, 2, 3)]} for i, a in enumerate("ABC")]
TIED = [["V1", "V4"], ["V4", "V7"], ["V1", "V7"]]
MODELS = {"measures": {"paths": []}, "all_arrows": {"paths": [[0, 2], [1, 2]]}, "fewer_arrows": {"paths": [[0, 1], [1, 2]]},
          "tied_errors": {"paths": [], "errors": TIED}, "axis_of_axes": {"paths": [], "constructs": AXES + [{"name": "G", "items": [], "parts": [0, 1, 2]}]}}
STEPS = ["pattern", "loadings", "intercepts", "errors"]
IMPOSSIBLE = {"negative_variance", "constructs_not_apart", "axes_impossible_together", "errors_impossible_together"}


def main(folder, part="0/1"):
    k, n = map(int, part.split("/"))
    with open(folder / "lavaan.csv", newline="") as h: lavaan = {(r["file"], r["case"]): r for r in csv.DictReader(h)}
    counts, codes, bridge = Counter(), Counter(), compare.start(folder)

    def judge(file, case, app, about=""):
        """`app`: whether the app calls it impossible, or None where it has no solution."""
        other = lavaan[file, case]["possible"]
        if app is None or other == "NA": counts["one side only"] += 1
        elif app == (other == "FALSE"): counts["same"] += 1
        else: counts["different"] += 1; print("DIFFERENT", file, case, about, "app:", app, "lavaan:", dict(lavaan[file, case]))

    try:
        for file in [f for f in sorted({f for f, _ in lavaan}, key=int) if int(f) % n == k % n]:
            token = compare.call("open_dataset", path=str(folder / f"m{file}.csv"))["token"]
            ask = lambda **request: compare.call("run_data_analysis", request={"token": token, "variables": [], **request})
            for case, model in MODELS.items():
                try: notes = {x["code"] for x in ask(analysis="sem", structure={"constructs": AXES, **model})["notes"]}
                except RuntimeError: judge(file, case, None); continue
                judge(file, case, bool(notes & IMPOSSIBLE))
                codes.update((case, c) for c in notes & (IMPOSSIBLE | {"measures_impossible"}))
                # Beside a sound model with arrows the app also looks at the one with only the measures.
                if "arrows" in case and not notes & IMPOSSIBLE: judge(file, "measures", "measures_impossible" in notes, f"beside {case}")
            result = ask(analysis="fairness", group="V10", structure={"constructs": AXES, "paths": []})
            steps = {x["detail"]["key"] for x in result["notes"] if x["code"] == "impossible_step"}
            shown = len(next(t for t in result["tables"] if t["id"] == "fair_steps")["rows"])
            for step in STEPS[:shown]: judge(file, step, step in steps)
    finally:
        bridge.terminate()
    print(dict(counts))
    for (case, code), times in sorted(codes.items()): print(f"  {case}: {code} {times}")
    return counts["different"]


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3): sys.exit(__doc__)
    sys.exit(1 if main(Path(sys.argv[1]).resolve(), *sys.argv[2:]) else 0)
