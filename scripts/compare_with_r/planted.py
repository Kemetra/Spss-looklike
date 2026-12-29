"""Plants one mistake after another in the app's own R scripts and asks whether the comparison sees it.

  python scripts/compare_with_r/planted.py WORK [WORD ...]     all of them, or only those of these cases or with these words in their name

A comparison that agrees with everything proves nothing, so each line of PLANTS is a mistake that people do make in such a
script: a missing `- 1`, one side for two, the wrong degrees of freedom, a dropped correction for ties. WORK is a folder
where `compare.py quick` or `compare.py run WORK 12 1 4` was run: the packages' numbers are taken from there. The app is asked again for
each mistake, and nothing in the repository is changed: a program called `Rscript` stands before the real one and changes
the line in the temporary folder of that one run.

It ends with an error when the unchanged app does not agree, when a line to change is no longer in its script exactly once,
and when the comparison passes with the mistake in it or stops for another analysis or another reason than a wrong number.
"""
import csv, json, os, shutil, stat, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gate

# The file of the quick run, and two more for a mistake that it cannot show: where every p-value after a correction is 1, or
# where p is 0.00000000000000000004 with the mistake and without it.
FILES = ("12", "1", "4")
BRIDGE_R = HERE.parents[1] / "src-tauri/resources/r_bridge"

# (name, case, script, the line as it is, the line with the mistake)
PLANTS = [
    ("equal spread taken for Welch", "t", "analyze_data.R", 'var.equal = kind == "equal"', "var.equal = TRUE"),
    ("one side called two", "t", "analyze_data.R", "p = tt$p.value * SIDES / 2,\n        diff", "p = tt$p.value / 2,\n        diff"),
    ("difference turned round", "t", "analyze_data.R", "diff = m[[1L]] - m[[2L]], se_diff = tt$stderr", "diff = m[[2L]] - m[[1L]], se_diff = tt$stderr"),
    ("pooled spread over all people", "t", "analyze_data.R", "pooled <- sqrt(sum((n - 1) * s^2) / (sum(n) - 2))", "pooled <- sqrt(sum((n - 1) * s^2) / sum(n))"),
    ("Tukey's half width with t", "aov", "analyze_data.R", "half <- qtukey(LEVEL, k, sd[[2L]]) * sd[[1L]]", "half <- qt(ENDS[[2L]], sd[[2L]]) * sd[[1L]] * sqrt(2)"),
    ("total sum that leaves out the groups", "aov", "analyze_data.R", 'put("anova", "total", ss = sum(ss), df = sum(a$Df)', 'put("anova", "total", ss = ss[[2L]], df = sum(a$Df)'),
    ("ties forgotten between groups", "mw", "tests.R", "spread <- total * (total + 1) / 12 - tie_sum(ranks) / (12 * (total - 1))", "spread <- total * (total + 1) / 12"),
    ("ties forgotten, three groups", "kw", "tests.R", "spread <- total * (total + 1) / 12 - tie_sum(ranks) / (12 * (total - 1))", "spread <- total * (total + 1) / 12"),
    ("Holm called Bonferroni", "kw", "tests.R", "bonferroni <- function(p) pmin(1, p * length(p))", 'bonferroni <- function(p) p.adjust(p, "holm")'),
    ("standard error with one person less", "paired", "tests.R", "se = sd(d) / sqrt(n), ci_low", "se = sd(d) / sqrt(n - 1), ci_low"),
    ("ties forgotten in signed ranks", "wil", "tests.R", "(2 * n + 1) / 24 - tie_sum(ranks) / 48)", "(2 * n + 1) / 24)"),
    ("all people for the interval of a correlation", "pear", "analyze_data.R", "pearson = 1 / sqrt(max(n - 3, 0))", "pearson = 1 / sqrt(n)"),
    ("Pearson's error for ranks", "spear", "analyze_data.R", "spearman = sqrt((1 + r^2 / 2) / max(n - 3, 0))", "spearman = 1 / sqrt(max(n - 3, 0))"),
    ("standardised by the wrong spread", "reg", "analyze_data.R", "estimates[i, 1L] * sd(X[, i - 1L]) / sd(y)", "estimates[i, 1L] * sd(y) / sd(X[, i - 1L])"),
    ("the constant not counted", "reg", "analyze_data.R", 'p = pf(f[[1L]], p, n - p - 1L, lower.tail = FALSE))\n  put("anova", "residual"', 'p = pf(f[[1L]], p, n - p, lower.tail = FALSE))\n  put("anova", "residual"'),
    ("HC2 called HC3", "hc3", "analyze_data.R", "rep(residuals(fit) / free, each = p + 1L)", "rep(residuals(fit) / sqrt(free), each = p + 1L)"),
    ("alpha without its correction", "alpha", "analyze_data.R", "k / (k - 1) * (1 - sum(apply(X, 2L, var)) / var(rowSums(X)))", "1 - sum(apply(X, 2L, var)) / var(rowSums(X))"),
    ("an interval of odds that is too narrow", "logit", "logistic.R", "half <- qnorm(ENDS[[2L]]) * se[[name]]", "half <- qnorm(LEVEL) * se[[name]]"),
    ("Wald without the square", "logit", "logistic.R", "w <- (b / se[[name]])^2", "w <- abs(b / se[[name]])"),
    ("eta squared called partial", "two", "factorial.R", "t$f * t$df1 / (t$f * t$df1 + fit$df), effect_low", "t$f * t$df1 * mse / ss_total, effect_low"),
    ("adjusted share over the wrong freedom", "two", "factorial.R", "adj_r2 = 1 - (1 - fit$r2) * (n - 1) / fit$df)", "adj_r2 = 1 - (1 - fit$r2) * n / fit$df)"),
    ("Bartlett's test with n", "efa", "factors.R", "chi2 <- -(n - 1 - (2 * k + 5) / 6) * logdet", "chi2 <- -(n - (2 * k + 5) / 6) * logdet"),
    ("likelihood for restricted likelihood", "nested", "mixed.R", "(if (reml) 2 * sum(log(diag(m$R))) else 0)", "0"),
    ("held factors not taken off the freedom", "part", "blocks.R", "df <- n - 2 - q\n", "df <- n - 2\n"),
    ("a count model without the size", "cnt", "counts.R", "aic = -2 * m$value + 2 * size", "aic = -2 * m$value + size"),
    ("Greenwood's variance without the events", "wait", "waiting.R", "events / (risk * (risk - events))", "events / risk^2"),
    ("log-rank variance of drawing with return", "wait", "waiting.R", "V <- V + d * (n - d) / (n - 1) *", "V <- V + d * (n - d) / n *"),
    ("chi-square of a model with n", "cfa", "sem.R", "chi <- if (df == 0) 0 else (n - 1) * max(", "chi <- if (df == 0) 0 else n * max("),
    ("same judges taken for other judges", "icc", "raters.R", "exact <- (between - error) / (between + (k - 1) * error + k / n * (judge - error))", "exact <- (between - error) / (between + (k - 1) * error)"),
    ("Wilks without its root", "mano", "manova.R", "r <- if (under > 0) sqrt((p^2 * q^2 - 4) / under) else 1", "r <- 1"),
    ("PLS share adjusted by one too few", "pls", "pls.R", "(1 - s$r2[[l]]) * (n - 1) / (n - p - 1),", "(1 - s$r2[[l]]) * (n - 1) / (n - p),"),
    ("even spread with the residual itself", "chk", "checkup.R", "u <- auxiliary(e^2, X)", "u <- auxiliary(abs(e), X)"),
    ("too many groups for the information", "prof", "profiles.R", "bic[[k]] <- parameters * log(n) - 2 * loglik", "bic[[k]] <- parameters * 2 - 2 * loglik"),
]

FRONT = """#!{python}
import json, os, sys
from pathlib import Path
here = Path(__file__).resolve().parent
plant = json.loads((here / "plant.json").read_text(encoding="utf-8"))
if plant and Path("analyze_data.R").exists():
    script = Path(plant["script"])
    text = script.read_text(encoding="utf-8")
    if text.count(plant["old"]) != 1: sys.exit("The line to change is not there once.")
    script.write_text(text.replace(plant["old"], plant["new"]), encoding="utf-8")
    (here / "changed").write_text("yes")
os.execv({rscript!r}, [{rscript!r}, *sys.argv[1:]])
"""


def stale(plant):
    """Why a mistake can no longer be planted, or None."""
    name, case, script, old, new = plant
    found = (BRIDGE_R / script).read_text(encoding="utf-8").count(old)
    if found != 1: return f"{script} holds the line {found} times"
    if old == new: return "nothing changes"


class Side:
    """One made-up file: the numbers of the packages from WORK and the app, asked again."""

    def __init__(self, compare, work, folder, file, expected):
        self.compare, self.work, self.file, self.expected = compare, work, file, expected
        self.folder = folder / f"file{file}"; self.folder.mkdir()
        for name in (f"d{file}.csv", f"ref_{file}.json"): shutil.copy(work / name, self.folder / name)
        self.data = compare.Data(work / f"d{file}.csv")
        self.asked = compare.cases(int(file), self.data)
        with open(work / f"ref_{file}.csv", newline="", encoding="utf-8") as h: self.head, *self.reference = csv.reader(h)

    def problems(self, case):
        """What the gate says of one analysis of the app as it answers now."""
        compare, file, at = self.compare, self.file, self.head.index("case")
        rows, result = compare.ask(self.data, case, *self.asked[case])
        with open(self.folder / f"ref_{file}.csv", "w", newline="", encoding="utf-8") as h:
            csv.writer(h).writerows([self.head, *(l for l in self.reference if l[at] == case)])
        with open(self.folder / f"app_{file}.csv", "w", newline="", encoding="utf-8") as h:
            csv.writer(h).writerows([file, case, *r[:4], "" if r[4] is None else r[4], r[5]] for r in rows)
        compare.write_json(self.folder / f"app_{file}.json", compare.about(file, self.data.sha256, self.data.people, result, {case: compare.name_of(*self.asked[case])}))
        return gate.check(self.folder, compare.place, self.expected, [file], {case})["problems"]


def main(work, words):
    import compare

    wrong = [f"{p[0]}: {why}" for p in PLANTS if (why := stale(p))]
    if wrong: sys.exit("\n".join(wrong))
    meant = lambda w, p: w == p[1] or len(w) > 4 and w in p[0]
    if unknown := [w for w in words if not any(meant(w, p) for p in PLANTS)]: sys.exit(f"No mistake has this case or this word: {', '.join(unknown)}")
    plants = [p for p in PLANTS if not words or any(meant(w, p) for w in words)]
    real, expected, late = shutil.which("Rscript"), json.loads(gate.EXPECTED.read_text(encoding="utf-8")), []
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder); front = folder / "front"; front.mkdir()
        program = front / "Rscript"
        program.write_text(FRONT.format(python=sys.executable, rscript=real), encoding="utf-8")
        program.chmod(program.stat().st_mode | stat.S_IXUSR)

        def plant(what):
            (front / "plant.json").write_text(json.dumps(what), encoding="utf-8")
            (front / "changed").unlink(missing_ok=True)

        os.environ["PATH"] = f"{front}{os.pathsep}{os.environ['PATH']}"
        bridge = compare.start(folder)
        try:
            left = plants
            for file in FILES:
                # The app keeps one file open at a time.
                side, sound, unseen = Side(compare, work, folder, file, expected) if left else None, {}, []
                for name, case, script, old, new in left:
                    if case not in sound:
                        plant(None)
                        sound[case] = side.problems(case)
                    if sound[case]:
                        wrong.append(f"{name}: file {file} does not agree without it, {sound[case][0]}")
                        continue
                    plant(dict(script=script, old=old, new=new))
                    problems = side.problems(case)
                    print(f"{'seen' if problems else 'NOT SEEN':9}file {file:3}{case:7}{name}: {len(problems)} numbers, {', '.join(p['key'] for p in problems[:3])}", flush=True)
                    if not (front / "changed").exists(): wrong.append(f"{name}: it was never planted")
                    elif not problems: unseen.append((name, case, script, old, new))
                    elif other := {p["why"] for p in problems} - {"different", "turned round"}: wrong.append(f"{name}: stopped for another reason, {sorted(other)}")
                late += [p[0] for p in unseen]
                left = unseen
            wrong += [f"{p[0]}: NOT SEEN" for p in left]
        finally:
            bridge.terminate()
    for w in wrong: print("PROBLEM", w)
    print(f"{len(plants)} mistakes planted, {len(wrong)} problems. Not seen by file {FILES[0]} alone: {', '.join(dict.fromkeys(late)) or 'none'}")
    return not wrong


if __name__ == "__main__":
    sys.exit(not main(Path(sys.argv[1]).resolve(), sys.argv[2:]))
