#!/usr/bin/env python3
"""Holds scripts/rehearsal/places.R against two sources that share none of its code, with invented gardens.

  python3 scripts/rehearsal/check_places.py              everything, a few minutes
  python3 scripts/rehearsal/check_places.py --expected   the values that places_script_tests.rs stores

Needs Rscript, numpy and, for CR2, the R package clubSandwich (apt: r-cran-clubsandwich).
The bootstrap is held against the functions below, written from the formulas: each draw makes new data,
fits them again and takes their cluster variance, with none of the shortcuts of places.R.
Ends with 1 when a comparison fails or a planted fault goes unnoticed.
"""
import csv
import itertools
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SCRIPT = (HERE / "places.R").read_text(encoding="utf-8")
FIXTURE = HERE.parents[1] / "src-tauri/crates/core/tests/data/places_gardens.csv"
NAMES = dict(y="المحصول", water="الماء", soil="التربة", age="العمر", place="الحديقة", region="المنطقة", day="اليوم")
SOILS = ["رملية", "طينية", "مختلطة"]  # in the order of their letters: the first is the one compared with
WEBB = [-np.sqrt(1.5), -1, -np.sqrt(0.5), np.sqrt(0.5), 1, np.sqrt(1.5)]


# -- Invented files ----------------------------------------------------------
def invent(seed, sizes, effect=0.3):
    rng = np.random.default_rng(seed)
    rows = []
    for g, size in enumerate(sizes):
        wet, own = rng.normal(), rng.normal()
        for _ in range(size):
            water = 0.7 * wet + rng.normal()
            soil = int(rng.integers(3))
            age = int(rng.integers(1, 20))
            y = 10 + effect * water + 0.4 * (soil == 1) + 0.05 * age + own + rng.normal() * (1 + 0.5 * abs(water))
            rows.append(dict(y=float(y), water=float(water), soil=SOILS[soil], age=age, place=f"g{g + 1:02d}",
                             region=f"r{g % 3}", day=f"d{int(rng.integers(len(sizes)))}"))
    return rows


def write(rows, path):
    with open(path, "w", encoding="utf-8", newline="") as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(NAMES.values())
        for row in rows:
            w.writerow(["" if row[k] is None else row[k] for k in NAMES])


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        back = {v: k for k, v in NAMES.items()}
        rows = [{back[k]: v for k, v in row.items()} for row in csv.DictReader(f)]
    for row in rows:
        for k in ("y", "water", "age"):
            row[k] = float(row[k]) if row[k] else None
        for k in ("soil", "place", "region", "day"):
            row[k] = row[k] or None
    return rows


# -- places.R ------------------------------------------------------------------
def r(value):
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, str):
        return f'"{value}"'
    if isinstance(value, (list, tuple)):
        return "c(" + ", ".join(map(r, value)) + ")"
    return repr(value)


def settings(fixed=(), **other):
    s = dict(result=NAMES["y"], factors=[NAMES["water"], NAMES["soil"]], controls=[NAMES["age"]],
             fixed=[NAMES[f] for f in fixed], place=NAMES["place"])
    s.update(other)
    return s


def with_settings(script, chosen):
    start = script.index("\n", script.index("# ---- Settings")) + 1
    end = script.index("# ---- End of settings")
    given = dict(categories=[], test=[], level=0.95, weights="rademacher", draws=9999, seed=1,
                 statistic="CR1", restricted=True, no_answer=[])
    given.update(chosen)
    return script[:start] + "".join(f"{k} <- {r(v)}\n" for k, v in given.items()) + script[end:]


def rscript(code, folder, *args):
    (folder / "run.R").write_text(code, encoding="utf-8")
    done = subprocess.run(["Rscript", "--vanilla", "run.R", *args], cwd=folder, capture_output=True, text=True,
                          env={"LC_ALL": "C.UTF-8", "PATH": "/usr/local/bin:/usr/bin:/bin"})
    if done.returncode:
        raise RuntimeError(done.stderr)
    return done.stdout


READ = 'data <- read.csv("data.csv", check.names = FALSE, encoding = "UTF-8", na.strings = c("NA", ""))\n'


def places(rows, chosen, script=SCRIPT):
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        write(rows, folder / "data.csv")
        (folder / "places.R").write_text(with_settings(script, chosen), encoding="utf-8")
        # Read as the app's runner reads it, which leaves the letters of the texts unmarked.
        app = READ.replace('encoding = "UTF-8"', 'fileEncoding = "UTF-8"')
        said = rscript(app + 'source("places.R", encoding = "UTF-8")\n', folder)
        with open(folder / "places.csv", encoding="utf-8", newline="") as f:
            found = {row["coefficient"]: row for row in csv.DictReader(f)}
    return found, said


def arms():
    """Six gardens, three of each arm, whose means are +1 or -1: under some sign patterns every arm is
    all alike, so the draw has no variance, with a numerator of zero (0/0) or without (infinite t)."""
    out = []
    for g, (arm, mean) in enumerate([(1, 1), (1, 1), (1, -1), (0, -1), (0, -1), (0, 1)]):
        for part in (-0.5, -0.25, 0.25, 0.5):
            out.append(dict(y=10.0 + mean + part, water=float(arm), soil=SOILS[0], age=1.0, place=f"g{g + 1:02d}",
                            region="r0", day="d0"))
    return out


# -- clubSandwich --------------------------------------------------------------
CLUB = READ + """
suppressMessages(library(clubSandwich))
a <- commandArgs(TRUE)
names(data) <- c("y", "water", "soil", "age", "place", "region", "day")
data$soil <- factor(data$soil, levels = sort(unique(data$soil), method = "radix"))
m <- lm(as.formula(a[[1]]), data)
keep <- !is.na(coef(m))
t <- coef_test(m, vcov = vcovCR(m, cluster = data$place, type = "CR2"), test = "Satterthwaite")
for (i in seq_len(nrow(t))) {
  name <- rownames(t); if (is.null(name)) name <- as.character(t$Coef)
  cat(name[[i]], sprintf("%.17g", c(t$beta[[i]], t$SE[[i]], t$df_Satt[[i]], t$p_Satt[[i]])), sep = "\\t"); cat("\\n")
}
"""


def club(rows, fixed=()):
    formula = "y ~ water + soil + age" + "".join(f" + factor({f})" for f in fixed)
    with tempfile.TemporaryDirectory() as folder:
        write(rows, Path(folder) / "data.csv")
        said = rscript(CLUB, Path(folder), formula)
    out = {}
    for line in said.splitlines():
        name, *numbers = line.split("\t")
        if name == "water":
            name = NAMES["water"]
        elif name.startswith("soil"):
            name = f"{NAMES['soil']}={name[4:]}"
        else:
            continue
        out[name] = dict(zip(["b", "se_cr2", "df_cr2", "p_cr2"], map(float, numbers)))
    return out


# -- numpy, from the formulas ----------------------------------------------------
def design(rows, fixed, plain=False):
    """`plain`: the column of water alone, without soil and age."""
    used = ["water"] if plain else ["water", "soil", "age"]
    full = [row for row in rows if all(row[k] is not None for k in ["y", "place", *used, *fixed])]
    columns = [np.ones(len(full))]
    for f in fixed:
        for level in sorted({row[f] for row in full})[1:]:
            column = np.array([float(row[f] == level) for row in full])
            if np.linalg.matrix_rank(np.column_stack([*columns, column])) > len(columns):
                columns.append(column)
    names = [NAMES["water"]]
    columns.append(np.array([row["water"] for row in full]))
    for level in [] if plain else sorted({row["soil"] for row in full})[1:]:
        names.append(f"{NAMES['soil']}={level}")
        columns.append(np.array([float(row["soil"] == level) for row in full]))
    first = len(columns) - len(names)
    if not plain:
        columns.append(np.array([row["age"] for row in full]))
    X = np.column_stack(columns)
    places_ = sorted({row["place"] for row in full})
    groups = [np.array([i for i, row in enumerate(full) if row["place"] == p]) for p in places_]
    return X, np.array([row["y"] for row in full]), groups, {n: first + i for i, n in enumerate(names)}


def inverse_root(S):
    values, vectors = np.linalg.eigh(S)
    root = np.array([1 / np.sqrt(v) if v > 1e-10 else 0 for v in values])
    return (vectors * root) @ vectors.T


def reference(rows, fixed=(), signs=None, weights="rademacher", draws=None, seed=0, statistic="CR1", restricted=True, plain=False):
    """CR2 and the bootstrap. Without `draws`, every one of the 2^G sign patterns.

    A draw with no variance has an infinite t and is a hit; with a numerator of zero too it is 0/0,
    no statistic, and is left out. Zero is meant up to rounding."""
    X, y, groups, tested = design(rows, fixed, plain)
    n, k, G = len(y), X.shape[1], len(groups)
    M = np.linalg.inv(X.T @ X)
    P = M @ X.T
    beta = P @ y
    e = y - X @ beta
    IH = np.eye(n) - X @ P
    A = [inverse_root(IH[np.ix_(g, g)]) for g in groups]
    out = {}
    for name, j in tested.items():
        rows_of = [M[j] @ X[g].T @ a for g, a in zip(groups, A)]  # c' M X_g' A_g
        se = np.sqrt(sum((v @ e[g]) ** 2 for v, g in zip(rows_of, groups)))
        p_g = np.column_stack([IH[:, g] @ v for g, v in zip(groups, rows_of)])
        omega = p_g.T @ p_g
        df = np.trace(omega) ** 2 / (omega**2).sum()
        if statistic == "CR2":
            of = rows_of
            factor = 1
        else:
            of = [M[j] @ X[g].T for g in groups]
            factor = G / (G - 1) * (n - 1) / (n - k)
        t_obs = beta[j] / np.sqrt(factor * sum((v @ e[g]) ** 2 for v, g in zip(of, groups)))
        if restricted:
            others = np.delete(X, j, axis=1)
            fit = others @ np.linalg.lstsq(others, y, rcond=None)[0]
            null = 0
        else:
            fit, null = X @ beta, beta[j]
        er = y - fit
        if draws is None:
            W = np.array(list(itertools.product([-1.0, 1.0], repeat=G))).T
        else:
            W = np.random.default_rng(seed).choice(WEBB if weights == "webb" else [-1.0, 1.0], size=(G, draws))
        where = np.empty(n, dtype=int)
        for index, g in enumerate(groups):
            where[g] = index
        hits = failed = 0
        unit = factor * sum((v @ er[g]) ** 2 for v, g in zip(of, groups))  # a variance of the usual size
        for start in range(0, W.shape[1], 5000):
            new = fit[:, None] + er[:, None] * W[where, start : start + 5000]
            again = P @ new
            left = new - X @ again
            variance = factor * sum((v @ left[g]) ** 2 for v, g in zip(of, groups))
            above = again[j] - null
            flat = variance <= 1e-20 * unit
            nothing = flat & (np.abs(above) <= 1e-10 * np.sqrt(unit))
            with np.errstate(divide="ignore", invalid="ignore"):
                t = np.where(flat, np.inf, above / np.sqrt(variance))[~nothing]
            failed += int(nothing.sum())
            hits += int((np.abs(t) >= abs(t_obs) * (1 - 1e-9)).sum())
        out[name] = dict(b=beta[j], se_cr2=se, df_cr2=df, t_boot=t_obs, p_boot=hits / (W.shape[1] - failed), failed=failed)
    return out


# -- The comparisons -----------------------------------------------------------
def gap(found, expected, keys):
    """The largest difference, relative for numbers above 1."""
    worst = dict.fromkeys(keys, 0.0)
    assert set(found) == set(expected), (sorted(found), sorted(expected))
    for name, row in expected.items():
        for key in keys:
            worst[key] = max(worst[key], abs(float(found[name][key]) - row[key]) / max(1, abs(row[key])))
    return worst


def add(total, worst):
    for key, value in worst.items():
        total[key] = max(total.get(key, 0), value)


SMALL = [  # seed, places, fixed effects; all of them few enough for every sign pattern
    (1, [8] * 6, ()), (2, [8] * 9, ()), (3, [3, 4, 6, 9, 14, 22], ()), (4, [2, 5, 5, 7, 9, 12, 15, 20, 40], ()),
    (5, [10] * 8, ("region",)), (6, [4, 6, 8, 11, 13, 17, 30], ("region",)), (7, [6] * 10, ("day",)),
    (8, [3, 5, 8, 9, 12, 16, 21], ("day",)), (9, [7] * 7, ("place",)), (10, [3, 4, 7, 9, 12, 18, 33], ("place",)),
    (11, [5, 9, 9, 11, 15, 16, 19, 23, 28, 45], ("place", "day")), (12, [12] * 5, ("region", "day")),
    (13, [30, 4, 4, 5, 6], ()), (14, [9, 10, 11], ()),
]
LARGE = [(21, [6] * 16, (), "rademacher"), (22, [3, 4, 5, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 17, 20, 24, 30], ("region",), "rademacher"),
         (23, [3, 4, 6, 9, 14, 22], (), "webb"), (24, [5, 8, 8, 11, 17, 25, 9], ("place",), "webb")]


def compare():
    failures = []
    club_worst, numpy_worst = {}, {}
    for seed, sizes, fixed in SMALL:
        rows = invent(seed, sizes)
        for statistic in ("CR1", "CR2"):
            found, _ = places(rows, settings(fixed, statistic=statistic))
            assert found[NAMES["water"]]["enumerated"] == "yes"
            add(numpy_worst, gap(found, reference(rows, fixed, statistic=statistic), ["b", "se_cr2", "df_cr2", "t_boot", "p_boot"]))
        add(club_worst, gap(found, club(rows, fixed), ["b", "se_cr2", "df_cr2", "p_cr2"]))
    # Unrestricted on its own.
    rows = invent(4, SMALL[3][1])
    found, _ = places(rows, settings(restricted=False))
    add(numpy_worst, gap(found, reference(rows, restricted=False), ["t_boot", "p_boot"]))
    for statistic in ("CR1", "CR2"):
        rows = arms()
        found, _ = places(rows, settings(factors=[NAMES["water"]], controls=[], statistic=statistic))
        other = reference(rows, plain=True, statistic=statistic)
        add(numpy_worst, gap(found, other, ["t_boot", "p_boot", "failed"]))
        row = found[NAMES["water"]]
        print(f"draws with no variance, {statistic}: failed {row['failed']} of {row['draws']}, p {float(row['p_boot']):.6f}")
        assert other[NAMES["water"]]["failed"] > 0
    print(f"{len(SMALL)} files, largest differences from clubSandwich: {club_worst}")
    print(f"{len(SMALL)} files, largest differences from numpy, every sign pattern: {numpy_worst}")
    if max(*club_worst.values()) > 1e-8 or max(*numpy_worst.values()) > 1e-9:
        failures.append("a difference above the bound")

    worst_z = 0
    for seed, sizes, fixed, weights in LARGE:
        rows = invent(seed, sizes, effect=0.15)
        found, _ = places(rows, settings(fixed, weights=weights, draws=9999, seed=seed))
        other = reference(rows, fixed, weights=weights, draws=99999, seed=1000 + seed)
        for name, row in other.items():
            assert found[name]["enumerated"] == "no"
            p = float(found[name]["p_boot"])
            pooled = max((p * 9999 + row["p_boot"] * 99999) / 109998, 1 / 9999)
            error = np.sqrt(pooled * (1 - pooled) * (1 / 9999 + 1 / 99999))
            z = abs(p - row["p_boot"]) / error
            worst_z = max(worst_z, z)
            print(f"  random draws, {weights}, {len(sizes)} places: p {p:.4f} and {row['p_boot']:.4f}, {z:.1f} errors apart")
    print(f"random draws: the furthest is {worst_z:.2f} Monte Carlo errors apart (bound 4)")
    if worst_z > 4:
        failures.append("random draws are too far apart")
    return failures


def planted():
    """Each fault must be seen by the same comparisons that pass above."""
    rows = invent(4, SMALL[3][1])
    keys = ["se_cr2", "df_cr2", "t_boot", "p_boot"]
    truth = reference(rows)
    swapped, _ = places(rows, settings(place=NAMES["day"]))
    unrestricted, _ = places(rows, settings(restricted=False))
    adjust = "adjust <- function(g, x) x + as.vector"
    assert adjust in SCRIPT
    broken = SCRIPT.replace(adjust, "adjust <- function(g, x) x * sqrt(cr1_factor); unused <- function(g, x) x + as.vector")
    cr1, _ = places(rows, settings(), broken)
    cr1_boot = reference(rows, statistic="CR2")
    scaled, _ = places(rows, settings())
    failures = []
    for label, found, expected, of in [
        ("cluster column swapped", swapped, truth, keys),
        ("unrestricted instead of restricted", unrestricted, truth, ["p_boot"]),
        ("CR1 for CR2 in the errors", cr1, club(rows), ["se_cr2", "df_cr2", "p_cr2"]),
        ("CR1 for CR2 in the bootstrap statistic", scaled, cr1_boot, ["t_boot", "p_boot"]),
    ]:
        worst = gap(found, expected, of)
        print(f"planted, {label}: " + ", ".join(f"{k} {v:.3g}" for k, v in worst.items()))
        if max(worst.values()) < 1e-3:
            failures.append(f"not seen: {label}")
    return failures


SIMULATE = """
sink(nullfile <- file("said.txt", "w"))
set.seed(20261231)
sizes <- c(4, 6, 8, 10, 14, 18, 25, 35, 60)
p <- matrix(NA, 500, 2)
for (i in 1:500) {
  g <- rep(seq_along(sizes), sizes)
  x <- 0.7 * rnorm(9)[g] + rnorm(length(g))
  data <- data.frame(y = rnorm(9)[g] * 0.7 + rnorm(length(g)), x = x, place = g)
  source("places.R")
  found <- read.csv("places.csv")
  p[i, ] <- c(found$p_cr2, found$p_boot)
}
sink()
cat(colMeans(p < 0.05))
"""


def simulate():
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        (folder / "places.R").write_text(with_settings(SCRIPT, dict(result="y", factors=["x"], controls=[], fixed=[], place="place")), encoding="utf-8")
        rates = [float(v) for v in rscript(SIMULATE, folder).split()]
    for label, rate in zip(["CR2 with Satterthwaite df", "restricted wild cluster bootstrap, all 512 patterns"], rates):
        print(f"true null, 9 unbalanced places, 500 files, {label}: rejected {rate:.3f} at 0.05 (Monte Carlo error {np.sqrt(rate * (1 - rate) / 500):.3f})")
    return [] if all(0.01 <= rate <= 0.10 for rate in rates) else ["the error rate is far from its level"]


# -- For the Rust test ---------------------------------------------------------
def expected():
    other = reference(arms(), plain=True)[NAMES["water"]]
    print(f"// two arms: t_boot {float(other['t_boot'])!r}, p_boot {float(other['p_boot'])!r}, failed {other['failed']}")
    rows = read(FIXTURE)
    for fixed in [("region",), ("place",)]:
        second = club(rows, fixed)
        boot = reference(rows, fixed)
        print(f"// fixed: {fixed[0]}; b, se_cr2, df_cr2, p_cr2 from clubSandwich, t_boot and p_boot from numpy")
        for name, row in second.items():
            values = [row[k] for k in ["b", "se_cr2", "df_cr2", "p_cr2"]] + [boot[name][k] for k in ["t_boot", "p_boot"]]
            print(f'("{name}", [{", ".join(repr(float(v)) for v in values)}]),')


def main():
    if "--expected" in sys.argv:
        return expected()
    failures = compare() + planted() + simulate()
    print("\n".join(["FAILED:"] + failures) if failures else "All checks passed.")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
