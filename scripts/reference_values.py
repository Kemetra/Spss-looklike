#!/usr/bin/env python3
"""Recalculates, without R, the "python" checks of checks.json and compares them.

Usage: pip install numpy scipy && python3 scripts/reference_values.py
Needs SciPy 1.15 or newer (Welch's ANOVA). Exits with 1 if a stored value is wrong.
"""
import csv
import json
import sys
from itertools import combinations
from pathlib import Path

import numpy as np
from scipy import optimize, stats

RESOURCES = Path(__file__).resolve().parent.parent / "src-tauri" / "resources"


def alpha(x):
    k = x.shape[1]
    return k / (k - 1) * (1 - x.var(axis=0, ddof=1).sum() / x.sum(axis=1).var(ddof=1))


def describe(rows, check):
    x = column(rows, check["variables"][0])
    q1, q3 = np.percentile(x, [25, 75], method="weibull")
    cells = dict(n=len(x), mean=x.mean(), sd=x.std(ddof=1), median=np.median(x), q1=q1, q3=q3)
    return {("descriptives", 0, c): v for c, v in cells.items()}


def compare(rows, check):
    names = sorted({r[check["group"]] for r in rows})
    groups = [np.array([float(r[check["outcome"]]) for r in rows if r[check["group"]] == g]) for g in names]
    out = {}
    lev = stats.levene(*groups, center="mean")
    out["levene", 0, "f"], out["levene", 0, "p"] = lev
    if len(groups) == 2:
        a, b = groups
        for row, equal in enumerate((False, True)):
            t = stats.ttest_ind(a, b, equal_var=equal)
            ci = t.confidence_interval()
            for col, v in dict(t=t.statistic, df=t.df, p=t.pvalue, ci_low=ci.low, ci_high=ci.high).items():
                out["t_test", row, col] = v
        pooled = np.sqrt(((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(a) + len(b) - 2))
        out["effect_size", 0, "value"] = (a.mean() - b.mean()) / pooled
        return out
    for table, equal in (("welch_anova", False), ("anova", True)):
        out[table, 0, "f"], out[table, 0, "p"] = stats.f_oneway(*groups, equal_var=equal)
    everyone = np.concatenate(groups)
    between = sum(len(g) * (g.mean() - everyone.mean()) ** 2 for g in groups)
    out["effect_size", 0, "value"] = between / ((everyone - everyone.mean()) ** 2).sum()
    # Games-Howell and Tukey, written out from their formulas with the studentized range.
    k, n = len(groups), len(everyone)
    mse = sum(((g - g.mean()) ** 2).sum() for g in groups) / (n - k)
    for row, (a, b) in enumerate(combinations(groups, 2)):
        va, vb = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b)
        df = (va + vb) ** 2 / (va**2 / (len(a) - 1) + vb**2 / (len(b) - 1))
        gap = abs(a.mean() - b.mean())
        out["games_howell", row, "p"] = stats.studentized_range.sf(gap / np.sqrt((va + vb) / 2), k, df)
        out["tukey", row, "p"] = stats.studentized_range.sf(gap / np.sqrt(mse / 2 * (1 / len(a) + 1 / len(b))), k, n - k)
    return out


def reliability(rows, check):
    x = np.array([[float(r[v]) for v in check["variables"]] for r in rows])
    out = {("reliability", 0, "alpha"): alpha(x)}
    for i in range(x.shape[1]):
        rest = np.delete(x, i, axis=1)
        out["items", i, "item_total_r"] = np.corrcoef(x[:, i], rest.sum(axis=1))[0, 1]
        out["items", i, "alpha_if_deleted"] = alpha(rest)
    return out


def column(rows, name):
    return np.array([float(r[name]) for r in rows])


def correlation(rows, check):
    x, y = (column(rows, v) for v in check["variables"])
    r = stats.pearsonr(x, y)
    ci = r.confidence_interval()
    cells = dict(r=r.statistic, p=r.pvalue, ci_low=ci.low, ci_high=ci.high)
    return {("correlation_pairs", 0, c): v for c, v in cells.items()}


def regression(rows, check):
    y = column(rows, check["outcome"])
    x = np.column_stack([np.ones(len(y))] + [column(rows, v) for v in check["variables"]])
    b, *_ = np.linalg.lstsq(x, y, rcond=None)
    rest, df = y - x @ b, len(y) - x.shape[1]
    inverse = np.linalg.inv(x.T @ x)
    cov = rest @ rest / df * inverse
    if check.get("robust"):  # HC3, MacKinnon and White (1985)
        leverage = np.einsum("ij,jk,ik->i", x, inverse, x)
        cov = inverse @ (x.T * (rest / (1 - leverage)) ** 2) @ x @ inverse
    se = np.sqrt(np.diag(cov))
    out = {("model", 0, "r2"): 1 - rest @ rest / ((y - y.mean()) ** 2).sum()}
    if check.get("robust"):
        k = len(b) - 1
        f = b[1:] @ np.linalg.solve(cov[1:, 1:], b[1:]) / k
        out["robust_test", 0, "f"] = f
        out["robust_test", 0, "p"] = stats.f.sf(f, k, df)
    for i in range(len(b)):
        out["coefficients", i, "b"] = b[i]
        out["coefficients", i, "se"] = se[i]
        out["coefficients", i, "ci_low"] = b[i] - stats.t.ppf(0.975, df) * se[i]
        out["coefficients", i, "p"] = 2 * stats.t.sf(abs(b[i] / se[i]), df)
        out["coefficients", i, "beta"] = b[i] * x[:, i].std(ddof=1) / y.std(ddof=1)
    return out


def ols(y, *columns):
    """Coefficients, their covariance and the residual degrees of freedom."""
    x = np.column_stack([np.ones(len(y)), *columns])
    b = np.linalg.solve(x.T @ x, x.T @ y)
    rest, df = y - x @ b, len(y) - x.shape[1]
    return b, np.linalg.inv(x.T @ x) * (rest @ rest) / df, df, 1 - rest @ rest / ((y - y.mean()) ** 2).sum()


def slope(b, v, df):
    se, half = np.sqrt(v), stats.t.ppf(0.975, df) * np.sqrt(v)
    return dict(b=b, se=se, p=2 * stats.t.sf(abs(b / se), df), ci_low=b - half, ci_high=b + half)


def mediation(rows, check):
    y, x = column(rows, check["outcome"]), column(rows, check["model"]["focal"])
    ms = [column(rows, m) for m in check["model"]["mediators"]]
    size = x.std(ddof=1) / y.std(ddof=1)
    out = {}
    total, direct = ols(y, x), ols(y, x, *ms)
    for row, (b, v, df, _) in enumerate((total, direct)):
        cells = slope(b[1], v[1, 1], df) | {"std_effect": b[1] * size}
        out |= {("effects", row, c): value for c, value in cells.items()}
    routes = [ols(m, x)[0][1] * direct[0][2 + i] for i, m in enumerate(ms)]
    for row, value in enumerate([*routes, sum(routes)]):
        out["indirect", row, "b"], out["indirect", row, "std_effect"] = value, value * size
    out["model_fit", len(ms), "r2"] = direct[3]
    return out


def moderation(rows, check):
    y, x = column(rows, check["outcome"]), column(rows, check["model"]["focal"])
    w = column(rows, check["model"]["moderator"])

    def around(value):
        """The slope of x is its relationship with y where the moderator equals this value."""
        return ols(y, x, w - value, x * (w - value))

    out = {}
    b, v, df, r2 = around(0)
    out["interaction", 0, "r2_change"] = r2 - ols(y, x, w)[3]
    out["interaction", 0, "f"] = b[3] ** 2 / v[3, 3]
    out["interaction", 0, "p"] = stats.f.sf(b[3] ** 2 / v[3, 3], 1, df)
    for row, value in enumerate(np.percentile(w, [16, 50, 84], method="weibull")):
        b, v, df, _ = around(value)
        out |= {("conditional", row, c): cell for c, cell in slope(b[1], v[1, 1], df).items()}
    return out


def cause_map(rows, check):
    """A missing cause is put into the regression as if it had been measured (Cinelli and Hazlett, 2020)."""
    y, x = column(rows, check["outcome"]), column(rows, check["map"]["nodes"][check["map"]["focal"]]["name"])
    held = [column(rows, v) for v in check["variables"]]
    b, v, df, _ = ols(y, x, *held)
    out = {("map_effect", 1, "b"): b[1], ("map_effect", 1, "se"): np.sqrt(v[1, 1])}

    def left(target, *columns):
        design = np.column_stack([np.ones(len(target)), *columns])
        return target - design @ np.linalg.lstsq(design, target, rcond=None)[0]

    rest_y, rest_x = left(y, x, *held), left(x, *held)

    def with_cause(share_x, share_y):
        """The regression after adding a column that explains exactly these shares of what is left."""
        noise = left(np.random.default_rng(1).normal(size=len(y)), x, y, *held)
        unit = lambda a: a / np.sqrt(a @ a)
        z = unit(rest_x) * np.sqrt(share_x) + np.sqrt(1 - share_x) * (unit(rest_y) * np.sqrt(share_y) + unit(noise) * np.sqrt(1 - share_y))
        b, v, df, _ = ols(y, x, *held, z)
        return b[1], b[1] - stats.t.ppf(0.975, df) * np.sqrt(v[1, 1])

    for name, end in (("to_gone", 0), ("to_unclear", 1)):
        out["overturn", 0, name] = 100 * optimize.brentq(lambda s: with_cause(s, s)[end], 1e-9, 0.99, xtol=1e-13)

    # The strength of the held column, and of a missing cause twice as strong.
    share = lambda target, added, *others: 1 - (left(target, added, *others) ** 2).sum() / (left(target, *others) ** 2).sum()
    of_x, of_y = share(x, held[0]), share(y, held[0], x)
    twice_x = 2 * of_x / (1 - of_x)
    overlap = 2 * of_x**2 / ((1 - 2 * of_x) * (1 - of_x))
    twice_y = ((np.sqrt(2) + np.sqrt(overlap)) / np.sqrt(1 - overlap)) ** 2 * of_y / (1 - of_y)
    out["hidden_cause", 1, "b"], out["hidden_cause", 1, "ci_low"] = with_cause(twice_x, twice_y)
    return out


METHODS = {
    "descriptives": describe,
    "compare_groups": compare,
    "correlation": correlation,
    "regression": regression,
    "reliability": reliability,
    "mediation": mediation,
    "moderation": moderation,
    "cause_map": cause_map,
}


def main():
    with (RESOURCES / "sample" / "questionnaire_en.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    wrong = 0
    for check in json.loads((RESOURCES / "checks" / "checks.json").read_text(encoding="utf-8")):
        if check["source"] != "python":
            continue
        values = METHODS[check["analysis"]](rows, check)
        for v in check["values"]:
            digits = len(v["expected"].partition(".")[2])
            got = f"{values[v['table'], v['row'], v['col']]:.{digits}f}"
            same = got == v["expected"]
            wrong += not same
            print("ok   " if same else "WRONG", check["id"], v["table"], v["row"], v["col"], v["expected"], got)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
