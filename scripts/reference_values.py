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
from scipy import stats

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


def prediction(rows, check):
    """Hides each person in turn and refits, where the app uses a formula instead."""
    y = column(rows, check["outcome"])
    x = np.column_stack([np.ones(len(y))] + [column(rows, v) for v in check["variables"]])
    miss, plain, half = np.empty((3, len(y)))
    for i in range(len(y)):
        rest = np.arange(len(y)) != i
        b, *_ = np.linalg.lstsq(x[rest], y[rest], rcond=None)
        e, df = y[rest] - x[rest] @ b, rest.sum() - x.shape[1]
        spread = np.sqrt(e @ e / df * (1 + x[i] @ np.linalg.inv(x[rest].T @ x[rest]) @ x[i]))
        miss[i], plain[i], half[i] = y[i] - x[i] @ b, y[i] - y[rest].mean(), stats.t.ppf(0.975, df) * spread
    return {
        ("prediction", 1, "r2"): 1 - (miss**2).sum() / (plain**2).sum(),
        ("prediction", 1, "mae"): abs(miss).mean(),
        ("prediction", 1, "rmse"): np.sqrt((miss**2).mean()),
        ("prediction", 3, "mae"): abs(plain).mean(),
        ("prediction_range", 0, "half_width"): half.mean(),
        ("prediction_range", 0, "inside"): 100 * (abs(miss) <= half).mean(),
    }


def pls(rows, check):
    """PLS-SEM on the scores of the people, one construct at a time (the app works from correlations)."""
    parts, arrows = check["structure"]["constructs"], check["structure"]["paths"]
    k = range(len(parts))
    unit = lambda a: (a - a.mean(axis=0)) / a.std(axis=0, ddof=1)
    blocks = [unit(np.column_stack([column(rows, i) for i in c["items"]])) for c in parts]
    n = len(rows)
    causes = [[f for f, t in arrows if t == j] for j in k]
    results = [[t for f, t in arrows if f == j] for j in k]
    fit = lambda y, x: np.linalg.lstsq(x, y, rcond=None)[0]
    scores = np.column_stack([unit(b.sum(axis=1)) for b in blocks])
    for _ in range(500):
        new = scores.copy()
        for j in k:
            around = sum((scores[:, t] * (scores[:, j] @ scores[:, t] / (n - 1)) for t in results[j]), np.zeros(n))
            if causes[j]:
                around = around + scores[:, causes[j]] @ fit(scores[:, j], scores[:, causes[j]])
            w = fit(around, blocks[j]) if parts[j].get("formative") else blocks[j].T @ around
            new[:, j] = unit(blocks[j] @ w)
        done = np.abs(new - scores).max() < 1e-13
        scores = new
        if done:
            break
    loads = [b.T @ scores[:, j] / (n - 1) for j, b in enumerate(blocks)]
    scores = scores * [np.sign(x.sum()) for x in loads]
    loads = [x * np.sign(x.sum()) for x in loads]
    out = {}
    arrows = sorted(arrows, key=lambda a: (a[1], a[0]))
    slopes = {}
    for row, j in enumerate(j for j in k if causes[j]):
        b = fit(scores[:, j], scores[:, causes[j]])
        r2 = 1 - ((scores[:, j] - scores[:, causes[j]] @ b) ** 2).sum() / (n - 1)
        out["pls_r2", row, "r2"], out["pls_r2", row, "adj_r2"] = r2, 1 - (1 - r2) * (n - 1) / (n - len(b) - 1)
        for i, f in enumerate(causes[j]):
            rest = [c for c in causes[j] if c != f]
            less = scores[:, rest] @ fit(scores[:, j], scores[:, rest]) if rest else 0
            r2_less = 1 - ((scores[:, j] - less) ** 2).sum() / (n - 1)
            slopes[f, j] = dict(b=b[i], f2=(r2 - r2_less) / (1 - r2))
    for row, a in enumerate(arrows):
        out |= {("pls_paths", row, c): v for c, v in slopes[tuple(a)].items()}
    out["pls_indirect", 0, "b"] = slopes[0, 1]["b"] * slopes[1, 2]["b"]
    row = 0
    for j in k:
        if parts[j].get("formative"):
            continue
        x, p, w = loads[j], len(loads[j]), fit(scores[:, j], blocks[j])
        r = np.corrcoef(blocks[j].T)
        off = 1 - np.eye(p)
        out["pls_quality", row, "alpha_std"] = p / (p - 1) * (1 - p / r.sum())
        out["pls_quality", row, "rho_a"] = (w @ w) ** 2 * (w @ (r * off) @ w) / (w @ (np.outer(w, w) * off) @ w)
        out["pls_quality", row, "rho_c"] = x.sum() ** 2 / (x.sum() ** 2 + (1 - x**2).sum())
        out["pls_quality", row, "ave"] = (x**2).mean()
        row += 1
    a, b = (blocks[j] for j in k if not parts[j].get("formative"))
    inside = lambda m: np.abs(np.corrcoef(m.T))[np.triu_indices(m.shape[1], 1)].mean()
    out["htmt", 0, "htmt"] = np.abs(a.T @ b / (n - 1)).mean() / np.sqrt(inside(a) * inside(b))
    return out


METHODS = {
    "descriptives": describe,
    "compare_groups": compare,
    "correlation": correlation,
    "regression": regression,
    "reliability": reliability,
    "mediation": mediation,
    "moderation": moderation,
    "prediction": prediction,
    "pls": pls,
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
