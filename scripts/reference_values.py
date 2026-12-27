#!/usr/bin/env python3
"""Recalculates, without R, the "python" checks of checks.json and compares them.

Usage: pip install numpy scipy && python3 scripts/reference_values.py
Needs SciPy 1.15 or newer (Welch's ANOVA). Exits with 1 if a stored value is wrong.
"""
import csv
import json
import sys
from itertools import combinations, permutations, product
from pathlib import Path

import numpy as np
from scipy import cluster, optimize, spatial, special, stats

RESOURCES = Path(__file__).resolve().parent.parent / "src-tauri" / "resources"


def alpha(x):
    k = x.shape[1]
    return k / (k - 1) * (1 - x.var(axis=0, ddof=1).sum() / x.sum(axis=1).var(ddof=1))


def describe(rows, check):
    x = column(rows, check["variables"][0])
    q1, q3 = np.percentile(x, [25, 75], method="weibull")
    cells = dict(n=len(x), mean=x.mean(), sd=x.std(ddof=1), median=np.median(x), q1=q1, q3=q3)
    out = {("descriptives", 0, c): v for c, v in cells.items()}
    out["shape", 0, "skewness"], out["shape", 0, "kurtosis"] = stats.skew(x, bias=False), stats.kurtosis(x, bias=False)
    z, n = stats.norm.cdf(np.sort((x - x.mean()) / x.std(ddof=1))), len(x)
    out["normality", 0, "ks"] = max((np.arange(1, n + 1) / n - z).max(), (z - np.arange(n) / n).max())
    out["normality", 0, "shapiro"], out["normality", 0, "shapiro_p"] = stats.shapiro(x)
    return out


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
    if check.get("method") == "kendall":
        tau = stats.kendalltau(x, y, method="asymptotic")
        return {("correlation_pairs", 0, "r"): tau.statistic, ("correlation_pairs", 0, "p"): tau.pvalue}
    r = stats.pearsonr(x, y)
    ci = r.confidence_interval()
    cells = dict(r=r.statistic, p=r.pvalue, ci_low=ci.low, ci_high=ci.high)
    return {("correlation_pairs", 0, c): v for c, v in cells.items()}


def regression(rows, check):
    y = column(rows, check["outcome"])
    columns = [coded(rows, v) for v in check["variables"]]
    x = np.hstack([np.ones((len(y), 1)), *columns])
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
    if any(c.shape[1] > 1 for c in columns):  # Each factor as a whole, by leaving its columns out.
        left = lambda parts: 1 - ols(y, *(p[:, i] for p in parts for i in range(p.shape[1])))[3]
        size = lambda parts: np.linalg.det(np.atleast_2d(np.corrcoef(np.hstack(parts), rowvar=False)))
        for row, own in enumerate(columns):
            others, k = [c for c in columns if c is not own], own.shape[1]
            alone, rest = left(others) - left(columns), left(columns)
            f = alone / k / (rest / df)
            cells = dict(f=f, df1=k, p=stats.f.sf(f, k, df), r2_alone=alone)
            # Fox and Monette (1992), per column.
            cells["vif"] = (size([own]) * size(others) / size(columns)) ** (1 / k)
            if k == 1:
                cells["r_partial"] = np.sign(b[1 + sum(c.shape[1] for c in columns[:row])]) * np.sqrt(alone / (alone + rest))
            out |= {("factor_shares", row, c): v for c, v in cells.items()}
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
    around_mean = check.get("details", {}).get("aroundMean")
    for row, value in enumerate(w.mean() + np.array([-1, 0, 1]) * w.std(ddof=1) if around_mean else np.percentile(w, [16, 50, 84], method="weibull")):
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


def pls_scores(rows, check):
    """Scores of the people, one construct at a time (the app works from correlations)."""
    parts, arrows = check["structure"]["constructs"], check["structure"]["paths"]
    k = range(len(parts))
    unit = lambda a: (a - a.mean(axis=0)) / a.std(axis=0, ddof=1)
    blocks = [unit(np.column_stack([column(rows, i) for i in c["items"]])) for c in parts]
    n = len(rows)
    causes = [[f for f, t in arrows if t == j] for j in k]
    results = [[t for f, t in arrows if f == j] for j in k]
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
    return blocks, scores, loads


def fit(y, x):
    return np.linalg.lstsq(x, y, rcond=None)[0]


def pls(rows, check):
    """A PLS-SEM model of everybody."""
    parts, arrows = check["structure"]["constructs"], check["structure"]["paths"]
    k, n = range(len(parts)), len(rows)
    causes = [[f for f, t in arrows if t == j] for j in k]
    blocks, scores, loads = pls_scores(rows, check)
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
    # The same with geometric means (Roemer, Schuberth and Henseler, 2021).
    middle = lambda x: stats.gmean(np.abs(x), axis=None)
    inside = lambda m: middle(np.corrcoef(m.T)[np.triu_indices(m.shape[1], 1)])
    out["htmt2", 0, "htmt2"] = middle(a.T @ b / (n - 1)) / np.sqrt(inside(a) * inside(b))
    return out


def theories(rows, check):
    """Bayes factors from the published formulas, with SciPy's own multivariate normal probabilities."""
    group, targets = check.get("group"), sorted({c["target"] for t in check["theories"] for c in t["claims"]})
    if group:
        # The app numbers the words of a column in alphabetical order.
        words = sorted({r[group] for r in rows})
        groups = [np.array([float(r[check["outcome"]]) for r in rows if r[group] == w]) for w in words]
        n = np.array([len(g) for g in groups])
        mean, v = np.array([g.mean() for g in groups]), np.diag([g.var(ddof=1) / len(g) for g in groups])
        assert len(targets) == len(words)
        share = len(groups) * n
    else:
        y = column(rows, check["outcome"])
        x = np.column_stack([column(rows, name) for name in check["variables"]])
        n, k = x.shape
        c = np.corrcoef(np.column_stack([x, y]).T)
        inverse = np.linalg.inv(c[:k, :k])
        mean = inverse @ c[:k, k]
        s2 = (1 - c[k, :k] @ mean) * (n - 1) / (n - k - 1)
        # Delta method, one variance of z at a time: cov(z_a z_b, z_c z_d) = r_ac r_bd + r_ad r_bc.
        # b_i moves by (inverse x)_i e + b_i (x_i^2 - 1)/2 - b_i (y^2 - 1)/2.
        r = c[k, :k]
        v = np.array([[s2 * inverse[i, j] + mean[i] * mean[j] * ((c[i, j] ** 2 + 1 - r[i] ** 2 - r[j] ** 2) / 2 - 2 * s2)
                       for j in range(k)] for i in range(k)]) / n
        share = np.full(k, n)

    def parts(theory):
        equal, above = [], []
        unit = np.eye(len(targets))
        claims = {c["target"]: c for c in theory["claims"]}
        signed = {t: unit[i] * (claims[t].get("sign") or 1) for i, t in enumerate(targets) if t in claims}
        above += [signed[t] for t in signed if claims[t].get("sign")]
        placed = sorted((t for t in signed if claims[t].get("place")), key=lambda t: claims[t]["place"])
        for a, b in zip(placed, placed[1:]):
            tied = claims[a]["place"] == claims[b]["place"]
            (equal if tied else above).append(signed[a] - signed[b])
        return np.array(equal).reshape(-1, len(targets)), np.array(above).reshape(-1, len(targets))

    def weight(theory, m, s):
        equal, above = parts(theory)
        out = 1.0
        if len(equal):
            e, se = equal @ m, equal @ s @ equal.T
            out *= stats.multivariate_normal(np.zeros(len(e)), se).pdf(e)
            gain = s @ equal.T @ np.linalg.inv(se)
            m, s = m - gain @ e, s - gain @ equal @ s
        if len(above):
            # A sign that follows from the others would make the matrix singular.
            keep = [i for i, a in enumerate(above) if not any(np.allclose(a, p + q) for p in above for q in above if p is not a and q is not a)]
            above = above[keep]
            limits = above @ m
            out *= stats.multivariate_normal(np.zeros(len(limits)), above @ s @ above.T, abseps=1e-10, releps=1e-10, maxpts=10**7).cdf(limits)
        return out

    both = check["theories"]
    rank = np.linalg.matrix_rank(np.vstack([p for t in both for p in parts(t)]))
    prior = v / np.sqrt(np.outer(rank / share, rank / share))
    fit = [weight(t, mean, v) for t in both]
    room = [weight(t, np.zeros(len(mean)), prior) for t in both]
    # The examples order everything in each theory, so two orders never overlap; an equality has no volume.
    full = [i for i, t in enumerate(both) if not len(parts(t)[0])]
    support = [f / c for f, c in zip(fit, room)]
    support.append((1 - sum(fit[i] for i in full)) / (1 - sum(room[i] for i in full)))
    out = {("theory_ratio", 0, "first"): support[0] / support[1]}
    for i, s in enumerate(support):
        out["theory_support", i, "chance"] = 100 * s / sum(support)
        out["theory_support", i, "bf_u"] = s
    if not group:
        for i in range(len(mean)):
            out["theory_factors", i, "beta"], out["theory_factors", i, "se"] = mean[i], np.sqrt(v[i, i])
    return out


def by_group(rows, check):
    names = sorted({r[check["group"]] for r in rows})
    return [np.array([float(r[check["outcome"]]) for r in rows if r[check["group"]] == g]) for g in names]


def compare_ranks(rows, check):
    groups = by_group(rows, check)
    if len(groups) == 2:
        test = stats.mannwhitneyu(*groups, use_continuity=False, method="asymptotic")
        pairs = len(groups[0]) * len(groups[1])
        return {
            ("mann_whitney", 0, "u"): min(test.statistic, pairs - test.statistic),
            ("mann_whitney", 0, "p"): test.pvalue,
            ("effect_size", 0, "value"): 2 * test.statistic / pairs - 1,
        }
    h, p = stats.kruskal(*groups)
    everyone = np.concatenate(groups)
    n = len(everyone)
    out = {("kruskal", 0, "h"): h, ("kruskal", 0, "p"): p, ("effect_size", 0, "value"): h / (n - 1)}
    # Dunn's comparisons, from the formula.
    ranks = np.split(stats.rankdata(everyone), np.cumsum([len(g) for g in groups])[:-1])
    ties = np.unique(everyone, return_counts=True)[1]
    spread = n * (n + 1) / 12 - (ties**3 - ties).sum() / (12 * (n - 1))
    for row, (a, b) in enumerate(combinations(ranks, 2)):
        z = (a.mean() - b.mean()) / np.sqrt(spread * (1 / len(a) + 1 / len(b)))
        out["dunn", row, "p"] = 2 * stats.norm.sf(abs(z))
    return out


def repeated(rows, check):
    x = np.column_stack([column(rows, v) for v in check["variables"]])
    n, k = x.shape
    if k == 2:
        t = stats.ttest_rel(x[:, 0], x[:, 1])
        ci = t.confidence_interval()
        d = x[:, 0] - x[:, 1]
        cells = dict(t=t.statistic, p=t.pvalue, ci_low=ci.low, ci_high=ci.high)
        out = {("paired_test", 0, c): v for c, v in cells.items()}
        out["effect_size", 0, "value"] = d.mean() / d.std(ddof=1)
        return out
    rest = x - x.mean(axis=1, keepdims=True) - x.mean(axis=0) + x.mean()
    f = n * ((x.mean(axis=0) - x.mean()) ** 2).sum() / (rest**2).sum() * (n - 1)
    centre = np.eye(k) - 1 / k
    spread = np.linalg.eigvalsh(centre @ np.cov(x.T) @ centre)
    epsilon = spread.sum() ** 2 / ((k - 1) * (spread**2).sum())
    # Mauchly: how far the spreads of the contrasts are from being equal.
    equal = np.prod(spread[1:]) / spread[1:].mean() ** (k - 1)
    chi2 = -(n - 1 - (2 * (k - 1) ** 2 + k + 1) / (6 * (k - 1))) * np.log(equal)
    return {
        ("repeated_mauchly", 0, "mauchly_w"): equal,
        ("repeated_mauchly", 0, "chi2"): chi2,
        ("repeated_anova", 0, "f"): f,
        ("repeated_anova", 0, "epsilon"): epsilon,
        ("repeated_anova", 0, "p"): stats.f.sf(f, epsilon * (k - 1), epsilon * (k - 1) * (n - 1)),
        ("effect_size", 0, "value"): f / (f + n - 1),
    }


def repeated_ranks(rows, check):
    # Averages that are equal on paper must tie.
    x = np.column_stack([column(rows, v) for v in check["variables"]]).round(9)
    if x.shape[1] > 2:
        test = stats.friedmanchisquare(*x.T)
        w = test.statistic / (len(x) * (x.shape[1] - 1))
        return {("friedman", 0, "chi2"): test.statistic, ("friedman", 0, "p"): test.pvalue, ("effect_size", 0, "value"): w}
    d = (x[:, 0] - x[:, 1]).round(9)
    d = d[d != 0]
    ranks = stats.rankdata(abs(d))
    test = stats.wilcoxon(d, correction=False, method="asymptotic")
    return {
        ("wilcoxon", 0, "z"): -stats.norm.isf(test.pvalue / 2),
        ("wilcoxon", 0, "p"): test.pvalue,
        ("effect_size", 0, "value"): (ranks[d > 0].sum() - ranks[d < 0].sum()) / ranks.sum(),
    }


def association(rows, check):
    pairs = [(r[check["outcome"]], r[check["group"]]) for r in rows]
    first, second = (sorted(set(x)) for x in zip(*pairs))
    counts = np.array([[pairs.count((a, b)) for b in second] for a in first])
    test = stats.chi2_contingency(counts, correction=False)
    row = 1 if counts.shape == (2, 2) else 0
    return {
        ("chi_square", row, "chi2"): test.statistic,
        ("chi_square", row, "p"): test.pvalue,
        ("effect_size", 0, "value"): stats.contingency.association(counts),
    }


RANK_METHODS = {"compare_groups": compare_ranks, "repeated": repeated_ranks}
def readers(rows, check):
    first, second = ([r[name] for r in rows] for name in (check["variables"][0], check["further"]["others"][0]))
    names = sorted({*first, *second})
    counts = np.array([[sum(a == x and b == y for a, b in zip(first, second)) for y in names] for x in names], float)
    n = counts.sum()

    def kappa(p):
        chance = p.sum(1) @ p.sum(0)
        return (np.trace(p) - chance) / (1 - chance)

    # The standard error from the slopes of kappa in each cell, not from the printed formula.
    p, step = counts / n, 1e-6
    slopes = np.zeros_like(p)
    for cell in np.ndindex(p.shape):
        move = np.zeros_like(p)
        move[cell] = step
        slopes[cell] = (kappa(p + move) - kappa(p - move)) / (2 * step)
    se = np.sqrt(((p * slopes**2).sum() - (p * slopes).sum() ** 2) / n)
    k, z = kappa(p), stats.norm.ppf(0.975)
    values = {"n": n, "agreed": 100 * np.trace(p), "kappa": k, "se": se, "ci_low": k - z * se, "ci_high": k + z * se}
    return {("readers", 0, col): v for col, v in values.items()}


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

def fairness(rows, check):
    """Multi-group factor analysis with averages. The slopes are taken numerically, and the weight is the full one of normal theory."""
    axes = check["structure"]["constructs"]
    items = [i for a in axes for i in a["items"]]
    released = [items.index(i) for i in check["structure"].get("released", [])]
    owner = np.array([j for j, a in enumerate(axes) for _ in a["items"]])
    names = sorted({r[check["group"]] for r in rows})
    x = [np.array([[float(r[i]) for i in items] for r in rows if r[check["group"]] == g]) for g in names]
    n, p, k, groups = np.array([len(b) for b in x]), len(items), len(axes), len(names)
    means, covs = [b.mean(0) for b in x], [np.cov(b.T, bias=True) for b in x]
    # The item that gives each axis its unit: the first that is equal in all groups.
    heads = [next(i for i in range(p) if owner[i] == j and i not in released) for j in range(k)]
    low = np.tril_indices(p)
    pairs = np.tril_indices(k)

    def model(step, extra=()):
        """The place of every number of every group in one vector; -1 is fixed. `extra`: numbers that one item has of its own."""
        place = {}
        def at(kind, i, g, equal):
            return place.setdefault((kind, i) if equal else (kind, i, g), len(place))
        out = []
        for g in range(groups):
            free = lambda kind, i, s: step < s or i in released or (kind, i) in extra
            own = lambda i: i in heads and not (("L", i) in extra and g > 0)
            loads = [-1 if own(i) else at("L", i, g, not free("L", i, 1) or (("L", i) in extra and g == 0)) for i in range(p)]
            starts = [at("M", i, g, not free("M", i, 2)) for i in range(p)]
            errors = [at("T", i, g, not free("T", i, 3)) for i in range(p)]
            spread = [at("P", q, g, False) for q in range(len(pairs[0]))]
            average = [at("A", j, g, False) if step >= 2 and g > 0 else -1 for j in range(k)]
            out.append((loads, starts, errors, spread, average))
        return out, len(place)

    def implied(t, spots):
        loads, starts, errors, spread, average = (np.array(s) for s in spots)
        load = np.zeros((p, k))
        load[np.arange(p), owner] = np.where(loads < 0, 1.0, t[loads])
        phi = np.zeros((k, k))
        phi[pairs] = t[spread]
        phi = phi + phi.T - np.diag(np.diag(phi))
        mu = t[starts] + load @ np.where(average < 0, 0.0, t[average])
        return mu, load @ phi @ load.T + np.diag(t[errors]), phi

    def together(t, spots):
        """Slope and information of one person, from the difference between each number a little up and a little down."""
        slope, info = np.zeros(len(t)), np.zeros((len(t), len(t)))
        for g in range(groups):
            mu, sigma, _ = implied(t, spots[g])
            w = np.linalg.inv(sigma)
            columns = []
            for i in range(len(t)):
                step = np.zeros(len(t))
                step[i] = 1e-4
                (m1, s1, _), (m0, s0, _) = implied(t + step, spots[g]), implied(t - step, spots[g])
                columns.append(((m1 - m0) / 2e-4, (s1 - s0) / 2e-4))
            gap = means[g] - mu
            off = covs[g] + np.outer(gap, gap) - sigma
            share = n[g] / n.sum()
            a = np.array([(w @ s) for _, s in columns])
            m = np.array([m for m, _ in columns])
            slope += share * (m @ w @ gap + 0.5 * np.einsum("aij,ji->a", a, w @ off))
            info += share * (m @ w @ m.T + 0.5 * np.einsum("aij,bji->ab", a, a))
        return slope, info

    def misfit(t, spots):
        total = 0
        for g in range(groups):
            mu, sigma, _ = implied(t, spots[g])
            sign, size = np.linalg.slogdet(sigma)
            if sign <= 0 or np.linalg.eigvalsh(sigma)[0] <= 0:
                return np.inf
            gap = means[g] - mu
            total += n[g] * (np.trace(np.linalg.solve(sigma, covs[g] + np.outer(gap, gap))) + size - np.linalg.slogdet(covs[g])[1] - p)
        return total

    def solve(step):
        spots, size = model(step)
        t = np.zeros(size)
        for g, (loads, starts, errors, spread, _) in enumerate(spots):
            for i in range(p):
                if loads[i] >= 0:
                    t[loads[i]] = 1
                t[starts[i]], t[errors[i]] = means[g][i], covs[g][i, i] / 2
            for q, (a, b) in enumerate(zip(*pairs)):
                t[spread[q]] = 0.5 * covs[g][heads[a], heads[a]] if a == b else 0
        for _ in range(500):
            slope, info = together(t, spots)
            move, part = np.linalg.solve(info, slope), 1.0
            if slope @ move < 1e-18:
                return t, spots, info
            while misfit(t + part * move, spots) > misfit(t, spots) + 1e-9 and part > 1e-6:
                part /= 2
            t = t + part * move
        raise SystemExit("fairness: no solution")

    out, before = {}, None
    total = n.sum()
    zero = sum(n[g] * (np.log(np.diag(covs[g])).sum() - np.linalg.slogdet(covs[g])[1]) for g in range(groups))
    zero_df = groups * p * (p - 1) / 2
    for step in range(4):
        t, spots, info = solve(step)
        chi, df = misfit(t, spots), groups * p * (p + 3) / 2 - len(t)
        fit = dict(chi2=chi, df=df, p=stats.chi2.sf(chi, df), cfi=1 - max(chi - df, 0) / max(zero - zero_df, chi - df, 0),
                   rmsea=np.sqrt(groups * max(chi - df, 0) / df / total), srmr=0)
        for g in range(groups):
            mu, sigma, _ = implied(t, spots[g])
            sd = np.sqrt(np.diag(covs[g]))
            left = ((covs[g] - sigma) / np.outer(sd, sd))[low]
            fit["srmr"] += n[g] / total * np.sqrt(((left**2).sum() + (((means[g] - mu) / sd) ** 2).sum()) / (p * (p + 3) / 2))
        out.update({("fair_steps", step, c): v for c, v in fit.items()})
        if before:
            rise, more = chi - before["chi2"], df - before["df"]
            out.update({("fair_changes", step - 1, "chi2"): rise, ("fair_changes", step - 1, "df"): more, ("fair_changes", step - 1, "p"): stats.chi2.sf(rise, more)})
            out.update({("fair_changes", step - 1, f"{c}_change"): fit[c] - before[c] for c in ("cfi", "rmsea", "srmr")})
        before = fit
        if step in (1, 2):
            kind = " LM"[step]
            for row, i in enumerate(i for i in range(p) if i not in released):
                wide, size = model(step, {(kind, i)})
                # The same numbers, with this item's own one beside them.
                s = np.zeros(size)
                for old, new in zip(spots, wide):
                    for a, b in zip(old, new):
                        for u, v in zip(a, b):
                            if v >= 0:
                                s[v] = 1.0 if u < 0 else t[u]
                slope, more = together(s, wide)
                out[f"fair_items_{['', 'loadings', 'intercepts'][step]}", row, "chi2"] = total * slope @ np.linalg.solve(more, slope)
        if step == 2:
            se = np.sqrt(np.diag(np.linalg.inv(info)) / total)
            for j in range(k):
                own = spots[1][4][j]
                pooled = np.sqrt(sum(n[g] / total * implied(t, spots[g])[2][j, j] for g in range(groups)))
                out["fair_means", j, "diff"], out["fair_means", j, "se"], out["fair_means", j, "d"] = t[own], se[own], t[own] / pooled
    return out


def sem(rows, check):
    """CB-SEM with a general minimiser. Slopes come from complex steps (the app uses written-out derivatives and Fisher scoring)."""
    parts, arrows = check["structure"]["constructs"], sorted(check["structure"]["paths"], key=lambda a: (a[1], a[0]))
    items = [i for c in parts for i in c["items"]]
    pairs = [[items.index(i) for i in e] for e in check["structure"].get("errors", [])]
    x = np.column_stack([column(rows, i) for i in items])
    n, p, k = len(x), len(items), len(parts)
    s = np.cov(x.T, ddof=0)  # as AMOS does with answers of people; chi-square then takes n - 1
    owner = [j for j, c in enumerate(parts) for _ in c["items"]]
    free = [i for i in range(p) if i and owner[i] == owner[i - 1]]
    outer = [j for j in range(k) if j not in {t for _, t in arrows}]
    joined = list(combinations(outer, 2))
    sizes = [len(free), len(arrows), k, len(joined), p, len(pairs)]
    cuts = np.cumsum(sizes)[:-1]

    def model(q):
        load, slope, spread, both, error, shared = np.split(q, cuts)
        lam, beta = np.zeros((p, k), q.dtype), np.zeros((k, k), q.dtype)
        lam[range(p), owner] = 1
        lam[free, [owner[i] for i in free]] = load
        for (f, t), v in zip(arrows, slope):
            beta[t, f] = v
        psi, theta = np.diag(spread), np.diag(error)
        for (a, b), v in zip(joined, both):
            psi[a, b] = psi[b, a] = v
        for (a, b), v in zip(pairs, shared):
            theta[a, b] = theta[b, a] = v
        way = np.linalg.inv(np.eye(k) - beta)
        phi = way @ psi @ way.T
        return lam @ phi @ lam.T + theta, phi, lam

    def distance(q):
        sigma = model(q)[0]
        return np.log(np.linalg.det(sigma)) + np.trace(np.linalg.solve(sigma, s)) - np.linalg.slogdet(s)[1] - p

    steps = 1e-30j * np.eye(sum(sizes))
    slope_of = lambda q: np.array([distance(q + h).imag for h in steps]) / 1e-30

    def information(q):
        inverse = np.linalg.inv(model(q)[0])
        turns = [inverse @ (model(q + h)[0].imag / 1e-30) for h in steps]
        return np.array([[np.trace(a @ b) for b in turns] for a in turns]) / 2

    var = np.diag(s)
    q = np.concatenate([np.ones(len(free)), np.zeros(len(arrows)), [var[owner.index(j)] / 2 for j in range(k)], np.zeros(len(joined)), var / 2, np.zeros(len(pairs))])
    q = optimize.minimize(distance, q, jac=slope_of, method="BFGS", options={"gtol": 1e-6}).x
    # The minimiser stops a little early where the scales of the items are far apart: finish with Newton's steps.
    for _ in range(20):
        width = 1e-5 * np.maximum(np.abs(q), 1e-2)
        bend = np.array([(slope_of(q + h) - slope_of(q - h)) / (2 * w) for w, h in zip(width, np.diag(width))])
        step = np.linalg.solve(bend, slope_of(q))
        q = q - step
        if np.abs(step / width).max() < 1e-4:
            break
    else:
        raise SystemExit("sem: no solution")
    se = np.sqrt(np.diag(np.linalg.inv(information(q) * (n - 1))))
    load, slope, spread, both, error, shared = np.split(q, cuts)
    _, slope_se, _, both_se, _, shared_se = np.split(se, cuts)
    sigma, phi, lam = model(q)
    chi2, df = distance(q) * (n - 1), p * (p + 1) // 2 - len(q)
    chi0, df0 = -np.linalg.slogdet(np.corrcoef(x.T))[1] * (n - 1), p * (p - 1) // 2
    ratio = np.linalg.solve(sigma, s)
    gfi = 1 - np.trace((ratio - np.eye(p)) @ (ratio - np.eye(p))) / np.trace(ratio @ ratio)
    d = np.sqrt(var)
    gap = ((s - sigma) / np.outer(d, d))[np.tril_indices(p)]
    out = {("sem_test", 0, "chi2"): chi2, ("sem_test", 0, "df"): df, ("sem_test", 0, "p"): stats.chi2.sf(chi2, df)}
    out["cfi"] = 1 - max(chi2 - df, 0) / max(chi2 - df, chi0 - df0, 0)
    out["tli"] = (chi0 / df0 - chi2 / df) / (chi0 / df0 - 1)
    out["rmsea"] = np.sqrt(max(chi2 - df, 0) / df / (n - 1))
    out["srmr"], out["gfi"] = np.sqrt((gap**2).mean()), gfi
    out["upper"] = np.sqrt(optimize.brentq(lambda c: stats.ncx2.cdf(chi2, df, c) - 0.05, 1e-9, 500) / df / (n - 1))
    for row, (name, col) in {0: ("cfi", "value"), 1: ("tli", "value"), 2: ("rmsea", "value"), 4: ("srmr", "value"), 5: ("gfi", "value")}.items():
        out["sem_fit", row, col] = out[name]
    out["sem_fit", 2, "ci_high"] = out["upper"]
    spread_of = np.sqrt(np.diag(phi))
    unit = lam * spread_of / np.sqrt(np.diag(sigma))[:, None]
    for j in range(k):
        own = [i for i in range(p) if owner[i] == j]
        apart = (sigma - lam @ phi @ lam.T) / np.sqrt(np.outer(np.diag(sigma), np.diag(sigma)))
        out["sem_quality", j, "alpha"] = alpha(x[:, own])
        out["sem_quality", j, "ave"] = (unit[own, j] ** 2).mean()
        out["sem_quality", j, "rho_c"] = unit[own, j].sum() ** 2 / (unit[own, j].sum() ** 2 + apart[np.ix_(own, own)].sum())
    for row, (f, t) in enumerate(arrows):
        out["sem_paths", row, "b"], out["sem_paths", row, "se"] = slope[row], slope_se[row]
        out["sem_paths", row, "z"], out["sem_paths", row, "beta"] = slope[row] / slope_se[row], slope[row] * spread_of[f] / spread_of[t]
    for row, t in enumerate(j for j in range(k) if j not in outer):
        out["sem_r2", row, "r2"] = 1 - spread[t] / phi[t, t]
    for row, (a, b) in enumerate(joined):
        out["sem_joined", row, "b"], out["sem_joined", row, "se"], out["sem_joined", row, "r"] = both[row], both_se[row], both[row] / spread_of[a] / spread_of[b]
    for row, (a, b) in enumerate(pairs):
        out["sem_errors", row, "b"], out["sem_errors", row, "se"], out["sem_errors", row, "r"] = shared[row], shared_se[row], shared[row] / np.sqrt(error[a] * error[b])
    return out


def agreement(rows, check):
    """Second-degree regression on two people, read by rotating the axes instead of adding coefficients."""
    y, a, b = (column(rows, n) for n in (check["outcome"], check["model"]["focal"], check["model"]["moderator"]))
    middle = np.concatenate([a, b]).mean()
    # Along u both people move together, along v they move apart.
    u, v = (a + b) / 2 - middle, (a - b) / 2
    beta, cov, df, r2 = ols(y, u, v, u**2, u * v, v**2)
    out = {}
    for row, place in ((3, 1), (4, 3), (5, 2), (6, 5)):
        out |= {("agreement_lines", row, c): cell for c, cell in slope(beta[place], cov[place, place], df).items()}
    straight = ols(y, a, b)
    gain = (r2 - straight[3]) / 3 / ((1 - r2) / df)
    out["agreement_tests", 1, "r2"], out["agreement_tests", 1, "p"] = r2 - straight[3], stats.f.sf(gain, 3, df)
    return out


def importance(rows, check):
    """What each factor adds, averaged over every order of entering."""
    y, xs = column(rows, check["outcome"]), [column(rows, v) for v in check["variables"]]
    orders = list(permutations(range(len(xs))))
    share = np.zeros(len(xs))
    for order in orders:
        before = 0.0
        for i, j in enumerate(order):
            now = ols(y, *[xs[k] for k in order[: i + 1]])[3]
            share[j] += (now - before) / len(orders)
            before = now
    out = {}
    for row, value in enumerate([*sorted(share, reverse=True), share.sum()]):
        out["importance", row, "share_percent"] = 100 * value
        out["importance", row, "of_explained_percent"] = 100 * value / share.sum()
    return out


def turning(rows, check):
    """The place that leaves the smallest squared error, by fitting two lines at each one."""
    y, x = column(rows, check["outcome"]), column(rows, check["model"]["focal"])
    enough = max(10, int(np.ceil(0.1 * len(y))))
    values, ordered = np.unique(x), np.sort(x)
    low, high = max(ordered[enough - 1], values[1]), min(ordered[len(y) - enough], values[-2])
    places = np.union1d(values[(values >= low) & (values <= high)], np.linspace(low, high, 101))
    fits = [ols(y, x, np.maximum(x - at, 0))[3] for at in places]
    at = places[int(np.argmax(fits))]
    b = ols(y, x, np.maximum(x - at, 0))[0]
    return {
        ("turning_point", 0, "value"): at,
        ("turning_slopes", 1, "b"): b[1],
        ("turning_slopes", 2, "b"): b[1] + b[2],
        ("turning_fit", 0, "r2"): ols(y, x)[3],
        ("turning_fit", 1, "r2"): max(fits),
    }


def shake(rows, check):
    """Every way of each main analysis, in the order of the choices: factors, people, test."""
    groups = check["shake"]["base"] == "compare_groups"
    if groups:
        parts = by_group(rows, check)
        far = lambda times: [~outside(g, times) for g in parts]
        tests = ["ranks", "welch", "equal"] if check.get("ranks") else ["welch", "equal", "ranks"]
        people = [[np.ones(len(g), bool) for g in parts], far(3), far(1.5)]
        way = lambda test, keep, left_out: compare_once([g[k] for g, k in zip(parts, keep)], test)
        size = lambda keep: sum(k.sum() for k in keep)
        same = lambda a, b: all((p == q).all() for p, q in zip(a, b))
        sets = [()]
    elif check["shake"]["base"] == "correlation":
        pair = [column(rows, v) for v in check["shake"]["focal"]]
        far = lambda times: ~(outside(pair[0], times) | outside(pair[1], times))
        tests = ["spearman", "pearson"] if check.get("method") == "spearman" else ["pearson", "spearman"]
        people = [np.ones(len(rows), bool), far(3), far(1.5)]
        way = lambda test, keep, left_out: correlate_once(*(x[keep] for x in pair), test)
        size, same, sets = np.sum, np.array_equal, [()]
    else:
        y, names = column(rows, check["outcome"]), check["variables"]
        X = np.column_stack([np.ones(len(y))] + [column(rows, v) for v in names])
        # Everyone left out in turn, which is what the studentized residual and Cook's distance describe.
        whole = np.linalg.lstsq(X, y, rcond=None)[0]
        mse = ((y - X @ whole) ** 2).sum() / (len(y) - X.shape[1])
        outer, pull = np.zeros(len(y)), np.zeros(len(y))
        for i in range(len(y)):
            rest = np.arange(len(y)) != i
            b = np.linalg.lstsq(X[rest], y[rest], rcond=None)[0]
            s2 = ((y[rest] - X[rest] @ b) ** 2).sum() / (rest.sum() - X.shape[1])
            outer[i] = (y[i] - X[i] @ b) / np.sqrt(s2 * (1 + X[i] @ np.linalg.solve(X[rest].T @ X[rest], X[i])))
            pull[i] = ((X @ (whole - b)) ** 2).sum() / (X.shape[1] * mse)
        people = [np.ones(len(y), bool), abs(outer) <= 3, pull <= 4 / len(y)]
        tests = ["hc3", "usual"] if check.get("robust") else ["usual", "hc3"]
        size, same = np.sum, np.array_equal
        debated = check["shake"].get("debated", [])
        sets = [s for size_of in range(len(debated) + 1) for s in combinations(debated, size_of)]

        def way(errors, keep, left_out):
            inside = [v for v in names if v not in left_out]
            Z = np.column_stack([X[keep, 0]] + [X[keep, 1 + names.index(v)] for v in inside])
            at, bread, df = 1 + inside.index(check["shake"]["focal"][0]), np.linalg.inv(Z.T @ Z), keep.sum() - Z.shape[1]
            b = bread @ Z.T @ y[keep]
            e = y[keep] - Z @ b
            spread = np.diag(np.full(len(e), e @ e / df)) if errors == "usual" else np.diag((e / (1 - np.diag(Z @ bread @ Z.T))) ** 2)
            se = np.sqrt((bread @ Z.T @ spread @ Z @ bread)[at, at])
            half = stats.t.ppf(0.975, df) * se
            return b[at], b[at] - half, b[at] + half, 2 * stats.t.sf(abs(b[at] / se), df), np.sign(b[at])

    kept = [k for i, k in enumerate(people) if not any(same(k, other) for other in people[:i])]
    out, ways = {}, []
    for left_out in sets:
        for keep in kept:
            for test in tests:
                found = way(test, keep, left_out)
                for col, v in zip(("estimate", "ci_low", "ci_high", "p"), found):
                    out["shake", len(ways), col] = v
                out["shake", len(ways), "n"] = size(keep)
                ways.append(found)
    main = ways[0]
    agree = sum((w[3] < 0.05 and w[4] == main[4]) if main[3] < 0.05 else w[3] >= 0.05 for w in ways)
    out["shake_choices", 0, "ways"], out["shake_choices", 0, "same_result"] = len(ways), agree
    return out


def outside(x, times):
    q1, q3 = np.percentile(x, [25, 75], method="weibull")
    reach = times * (q3 - q1)
    return ((x < q1 - reach - 1e-9) | (x > q3 + reach + 1e-9)) & (q3 > q1)


def compare_once(parts, test):
    """The difference (or, with more than two groups, the share of the spread) with its interval, p and direction."""
    if len(parts) > 2:
        if test == "ranks":
            h, p = stats.kruskal(*parts)
            return h / (sum(map(len, parts)) - 1), None, None, p, 0
        everyone = np.concatenate(parts)
        between = sum(len(g) * (g.mean() - everyone.mean()) ** 2 for g in parts)
        return between / ((everyone - everyone.mean()) ** 2).sum(), None, None, stats.f_oneway(*parts, equal_var=test == "equal")[1], 0
    a, b = parts
    if test != "ranks":
        t = stats.ttest_ind(a, b, equal_var=test == "equal")
        ci = t.confidence_interval()
        return a.mean() - b.mean(), ci.low, ci.high, t.pvalue, np.sign(t.statistic)
    u = stats.mannwhitneyu(a, b, use_continuity=False, method="asymptotic")
    gaps, pairs, n = np.sort([p - q for p in a for q in b]), len(a) * len(b), len(a) + len(b)
    ties = np.unique(np.concatenate([a, b]), return_counts=True)[1]
    reach = stats.norm.ppf(0.975) * np.sqrt(pairs / 12 * (n + 1 - (ties**3 - ties).sum() / (n * (n - 1))))
    cut = max(int(np.floor(pairs / 2 - reach)), 1)
    return np.median(gaps), gaps[cut - 1], gaps[pairs - cut], u.pvalue, np.sign(u.statistic - pairs / 2)


def correlate_once(x, y, test):
    n = len(x)
    if test == "spearman":
        x, y = stats.rankdata(x), stats.rankdata(y)
    r = np.corrcoef(x, y)[0, 1]
    se = np.sqrt((1 + r**2 / 2 if test == "spearman" else 1) / (n - 3))
    low, high = (np.tanh(np.arctanh(r) + side * stats.norm.ppf(0.975) * se) for side in (-1, 1))
    return r, low, high, 2 * stats.t.sf(abs(r) * np.sqrt((n - 2) / (1 - r**2)), n - 2), np.sign(r)


def pls_more(rows, check):
    """What matters most for the last construct, and the model in each of two groups."""
    parts, arrows = check["structure"]["constructs"], check["structure"]["paths"]
    k = range(len(parts))
    causes = [[f for f, t in arrows if t == j] for j in k]
    unit = lambda a: (a - a.mean(axis=0)) / a.std(axis=0, ddof=1)
    raw = [np.column_stack([column(rows, i) for i in c["items"]]) for c in parts]
    _, scores, _ = pls_scores(rows, check)
    weights = lambda blocks, s: [fit(s[:, j], unit(b)) for j, b in enumerate(blocks)]
    out = {}

    # Ordinary regression on scores from 0 to 100, with the routes added up one by one.
    points = []
    for b, w, c in zip(raw, weights(raw, scores), parts):
        w = w / b.std(axis=0, ddof=1)
        low, high = c["range"]
        points.append((b - low) / (high - low) * 100 @ (w / w.sum()))
    points = np.column_stack(points)
    slopes = {}
    for j in k:
        if causes[j]:
            b = fit(points[:, j], np.column_stack([np.ones(len(rows)), points[:, causes[j]]]))
            slopes |= {(f, j): v for f, v in zip(causes[j], b[1:])}
    reach = lambda a, z: 1 if a == z else sum(v * reach(t, z) for (f, t), v in slopes.items() if f == a)
    last = len(parts) - 1
    for j in k:
        out["pls_importance", j, "performance"] = points[:, j].mean()
        if j != last:
            out["pls_importance", j, "importance"] = reach(j, last)

    names = [r[check["group"]] for r in rows]
    # The app numbers the texts of a column in the order of the alphabet.
    first, second = sorted(set(names))
    split = [np.array([x == g for x in names]) for g in (first, second)]
    solved = []
    for g in split:
        part = [r for r, keep in zip(rows, g) if keep]
        _, s, _ = pls_scores(part, check)
        solved.append((weights([b[g] for b in raw], s), {(f, j): v for j in k if causes[j] for f, v in zip(causes[j], fit(s[:, j], s[:, causes[j]]))}))
    for row, (f, t) in enumerate(sorted(arrows, key=lambda a: (a[1], a[0]))):
        a, b = solved[0][1][f, t], solved[1][1][f, t]
        out["pls_group_paths", row, "group_1"], out["pls_group_paths", row, "difference"] = a, a - b
    for j in k:
        own = np.zeros_like(raw[j])
        for g in split:
            own[g] = unit(raw[j][g])
        out["pls_invariance", j, "same_weights"] = np.corrcoef(own @ solved[0][0][j], own @ solved[1][0][j])[0, 1]
        out["pls_invariance", j, "mean_gap"] = scores[split[0], j].mean() - scores[split[1], j].mean()
    return out


def logistic(rows, check):
    y = np.array([r[check["outcome"]] for r in rows])
    # The app numbers the texts of a column in the order of the alphabet.
    y = (y == sorted(set(y))[int(check["event"]) - 1]).astype(float)
    x = np.column_stack([np.ones(len(y)), *(column(rows, v) for v in check["variables"])])
    n, k = x.shape
    chance = lambda b, x=x: 1 / (1 + np.exp(-x @ b))
    loss = lambda b: np.logaddexp(0, np.where(y == 1, -1, 1) * (x @ b)).sum()
    b = optimize.minimize(loss, np.zeros(k), jac=lambda b: x.T @ (chance(b) - y), hess=lambda b: (x.T * (chance(b) * (1 - chance(b)))) @ x, method="trust-exact", options=dict(gtol=1e-11)).x
    p = chance(b)
    v = np.linalg.inv((x.T * (p * (1 - p))) @ x)
    out = {("logit_summary", 0, "minus2ll"): 2 * loss(b)}
    for row, j in enumerate([*range(1, k), 0]):
        out["logit_coefficients", row, "b"], out["logit_coefficients", row, "se"] = b[j], np.sqrt(v[j, j])
        out["logit_coefficients", row, "odds"] = np.exp(b[j])
    # Each pair of one person with the answer and one without it.
    wins = np.array([[(a > z) + 0.5 * (a == z) for z in p[y == 0]] for a in p[y == 1]])
    out["auc", 0, "value"] = wins.mean()
    out["auc", 0, "se"] = np.sqrt(wins.mean(axis=1).var(ddof=1) / len(wins) + wins.mean(axis=0).var(ddof=1) / wins.shape[1])
    # Ten groups by the expected chance; people with the same chance stay together.
    order, size = np.argsort(p, kind="stable"), int(n / 10 + 0.5)
    groups, start = [], 0
    while start < n:
        end = min(start + size, n)
        while end < n and p[order[end]] - p[order[end - 1]] < 1e-12:
            end += 1
        if len(groups) == 9:
            end = n
        groups.append(order[start:end])
        start = end
    out["hosmer", 0, "chi2"] = sum((y[g].sum() - p[g].sum()) ** 2 / (p[g].sum() * (1 - p[g].mean())) for g in groups)
    row = 0
    for j in range(1, k):
        for q in (16, 84):
            z = x.copy()
            z[:, j] = np.percentile(x[:, j], q, method="weibull")
            each = chance(b, z)
            slope = z.T @ (each * (1 - each)) / n
            mean, se = each.mean(), np.sqrt(slope @ v @ slope)
            end = np.log(mean / (1 - mean)) + stats.norm.ppf(0.975) * se / (mean * (1 - mean))
            out["chances", row, "chance_percent"], out["chances", row, "high_percent"] = 100 * mean, 100 / (1 + np.exp(-end))
            row += 1
    return out


def factorial(rows, check):
    """One average for each pair of groups and one slope for each column; every test compares averages."""
    y = column(rows, check["outcome"])
    a, b = ([r[check[g]] for r in rows] for g in ("group", "second"))
    first, second = sorted(set(a)), sorted(set(b))
    cells = [(i, j) for i in first for j in second]
    dummies = np.column_stack([[float((u, w) == c) for u, w in zip(a, b)] for c in cells])
    held = np.column_stack([column(rows, v) - column(rows, v).mean() for v in check["variables"]])

    def fit(x):
        inverse = np.linalg.inv(x.T @ x)
        beta = inverse @ x.T @ y
        e = y - x @ beta
        df = len(y) - x.shape[1]
        if not check.get("robust"):
            return beta, inverse * (e @ e) / df, df
        h = np.einsum("ij,jk,ik->i", x, inverse, x)
        return beta, inverse @ ((x.T * (e / (1 - h)) ** 2) @ x) @ inverse, df

    beta, v, df = fit(np.column_stack([dummies, held]))
    spare = held.shape[1]
    average = lambda keep: np.array([float(keep(*c)) for c in cells]) / sum(keep(*c) for c in cells)
    pad = lambda w: np.concatenate([w, np.zeros(spare)])

    def test(w):
        w = np.atleast_2d(w)
        d = w @ beta
        return d @ np.linalg.solve(w @ v @ w.T, d) / len(w)

    of_first = [pad(average(lambda u, w, i=i: u == i)) for i in first]
    single = lambda i, j: pad(average(lambda u, w: (u, w) == (i, j)))
    row = 2 + spare
    out = {("between_effects", row, "f"): test(np.array([w - of_first[-1] for w in of_first[:-1]]))}
    cross = [single(i, j) - single(first[-1], j) - single(i, second[-1]) + single(first[-1], second[-1]) for i in first[:-1] for j in second[:-1]]
    out["between_effects", row + 2, "f"] = test(np.array(cross))
    out["adjusted_means", 0, "mean"] = of_first[0] @ beta
    out["adjusted_means", 0, "se"] = np.sqrt(of_first[0] @ v @ of_first[0])
    gap = of_first[0] - of_first[1]
    out["adjusted_pairs", 0, "p"] = 2 * stats.t.sf(abs(gap @ beta) / np.sqrt(gap @ v @ gap), df)
    out["simple_effects", 0, "f"] = test(np.array([single(i, second[0]) - single(first[-1], second[0]) for i in first[:-1]]))
    # A slope for each pair of groups, against one slope for everyone.
    beta, v, df = fit(np.column_stack([dummies, dummies * held[:, [0]], held[:, 1:]]))
    k = len(cells)
    slopes = np.zeros((k - 1, len(beta)))
    slopes[:, k], slopes[range(k - 1), range(k + 1, 2 * k)] = -1, 1
    out["slopes_check", 0, "f"] = test(slopes)
    return out


def direct_oblimin(z, h, m):
    """Axes that may be related, where the squares of the loadings on two axes overlap least; searched with SciPy."""

    def axes(t):
        t = t.reshape(m, m)
        return t / np.sqrt((t**2).sum(axis=0))

    def overlap(t):
        squares = (z @ np.linalg.inv(axes(t)).T) ** 2
        return sum(squares[:, i] @ squares[:, j] for i, j in combinations(range(m), 2))

    tries = [np.linalg.qr(np.random.default_rng(i).normal(size=(m, m)))[0].ravel() for i in range(5)]
    t = axes(min((optimize.minimize(overlap, t, tol=1e-12) for t in tries), key=lambda s: s.fun).x)
    pattern, phi = z @ np.linalg.inv(t).T * np.sqrt(h)[:, None], t.T @ t
    sign = np.where(pattern.sum(axis=0) < 0, -1, 1)
    pattern, phi = pattern * sign, phi * np.outer(sign, sign)
    order = np.argsort(-((pattern @ phi) ** 2).sum(axis=0))
    pattern, phi = pattern[:, order], phi[np.ix_(order, order)]
    top = max((i for i in range(len(z)) if abs(pattern[i]).argmax() == 0), key=lambda i: abs(pattern[i, 0]))
    return {("factor_loadings", 0, "factor1"): pattern[top, 0], ("factor_structure", 0, "factor2"): (pattern @ phi)[top, 1], ("factor_correlations", 0, "factor2"): phi[0, 1]}


def find_factors(rows, check):
    x = np.column_stack([column(rows, v) for v in check["variables"]])
    n, k = x.shape
    r, m = np.corrcoef(x.T), check["factoring"]["count"]
    inverse = np.linalg.inv(r)
    partial = -inverse / np.sqrt(np.outer(np.diag(inverse), np.diag(inverse)))
    off = ~np.eye(k, dtype=bool)
    shared, left = (r[off] ** 2).sum(), (partial[off] ** 2).sum()
    out = {("kmo", 0, "kmo"): shared / (shared + left), ("kmo", 0, "chi2"): -(n - 1 - (2 * k + 5) / 6) * np.linalg.slogdet(r)[1]}
    out["factor_variance", 0, "eigenvalue"] = np.linalg.eigvalsh(r)[-1]
    h = 1 - 1 / np.diag(inverse)
    for _ in range(1000):
        values, vectors = np.linalg.eigh(np.where(off, r, h))
        loads = vectors[:, ::-1][:, :m] * np.sqrt(values[::-1][:m])
        last, h = h, (loads**2).sum(axis=1)
        if abs(h - last).max() < 0.001:
            break
    out["factor_variance", 0, "extracted"] = (loads**2).sum(axis=0)[0]
    # Varimax by rotating every two axes, on rows of length one.
    z = loads / np.sqrt(h)[:, None]
    if check["factoring"]["rotation"] == "oblimin":
        return out | direct_oblimin(z, h, m)
    simple = lambda z: (k * (z**4).sum(axis=0) - (z**2).sum(axis=0) ** 2).sum()
    reached, last = simple(z), -np.inf
    # SPSS takes no further round once a round gains less than .0001.
    while reached - last >= 1e-4:
        for i, j in combinations(range(m), 2):
            u, w = z[:, i] ** 2 - z[:, j] ** 2, 2 * z[:, i] * z[:, j]
            angle = np.arctan2(2 * (u @ w) - 2 * u.sum() * w.sum() / k, u @ u - w @ w - (u.sum() ** 2 - w.sum() ** 2) / k) / 4
            z[:, [i, j]] = z[:, [i, j]] @ np.array([[np.cos(angle), -np.sin(angle)], [np.sin(angle), np.cos(angle)]])
        reached, last = simple(z), reached
    # Promax: towards the fourth power of the loadings. SPSS divides them by the length of their row first.
    varimax = z * np.sqrt(h)[:, None]
    q = np.linalg.lstsq(varimax, np.sign(z) * z**4, rcond=None)[0]
    q /= np.sqrt((q**2).sum(axis=0))
    c = np.linalg.inv(q.T @ q)
    d = np.sqrt(np.diag(c))
    pattern, phi = varimax @ q * d, c / np.outer(d, d)
    sign = np.where(pattern.sum(axis=0) < 0, -1, 1)
    pattern, phi = pattern * sign, phi * np.outer(sign, sign)
    order = np.argsort(-((pattern @ phi) ** 2).sum(axis=0))
    pattern, phi = pattern[:, order], phi[np.ix_(order, order)]
    top = max((i for i in range(k) if abs(pattern[i]).argmax() == 0), key=lambda i: abs(pattern[i, 0]))
    out["factor_loadings", 0, "factor1"] = pattern[top, 0]
    out["factor_structure", 0, "factor2"] = (pattern @ phi)[top, 1]
    out["factor_correlations", 0, "factor2"] = phi[0, 1]
    return out


def checkup(rows, check):
    y = column(rows, check["outcome"])
    x = np.column_stack([np.ones(len(y)), *(column(rows, v) for v in check["variables"])])
    n, k = x.shape

    def fit(x, y):
        b = np.linalg.lstsq(x, y, rcond=None)[0]
        e = y - x @ b
        s2 = e @ e / (len(y) - x.shape[1])
        return b, e, s2, np.sqrt(s2 * np.diag(np.linalg.inv(x.T @ x)))

    b, e, s2, _ = fit(x, y)
    _, u, _, _ = fit(x, e**2)
    out = {("assumption_checks", 0, "statistic"): n * (1 - u @ u / ((e**2 - (e**2).mean()) ** 2).sum())}
    guess = x @ b
    _, w, _, _ = fit(np.column_stack([x, guess**2, guess**3]), y)
    out["assumption_checks", 1, "statistic"] = (e @ e - w @ w) / 2 / (w @ w / (n - k - 2))
    out["assumption_checks", 2, "statistic"] = stats.shapiro(e).statistic
    out["error_shape", 0, "durbin_watson"] = (np.diff(e) ** 2).sum() / (e @ e)
    # Everybody is really taken away, one at a time.
    without, cooks, outside = [], [], []
    for i in range(n):
        keep = np.arange(n) != i
        b_i, _, s2_i, se = fit(x[keep], y[keep])
        without.append((b_i, 2 * stats.t.sf(abs(b_i / se), n - 1 - k)))
        cooks.append(((x @ (b - b_i)) ** 2).sum() / (k * s2))
        spread = 1 + x[i] @ np.linalg.inv(x[keep].T @ x[keep]) @ x[i]
        outside.append((y[i] - x[i] @ b_i) / np.sqrt(s2_i * spread))
    for j in range(1, k):
        out["without_one", j - 1, "b_lowest"] = min(q[0][j] for q in without)
        out["without_one", j - 1, "p_highest"] = max(q[1][j] for q in without)
    top = int(np.argmax(cooks))
    out["pulling_people", 0, "cook"], out["pulling_people", 0, "studentized"] = cooks[top], outside[top]
    return out


def raters(rows, check):
    names, task = check["variables"], check["rating"]["task"]
    out = {}
    if task == "experts":
        for i, v in enumerate(names):
            n, yes = len(rows), sum(r[v] in check["rating"]["accepted"] for r in rows)
            luck = stats.binom.pmf(yes, n, 0.5)
            out["content_items", i, "cvr"] = (yes - n / 2) / (n / 2)
            out["content_items", i, "kappa_modified"] = (yes / n - luck) / (1 - luck)
            out["content_items", i, "p"] = stats.binomtest(yes, n, 0.5, alternative="greater").pvalue
        return out
    if task == "amounts":
        # The parts of the spread by projecting on the rows and on the judges.
        x = np.column_stack([column(rows, v) for v in names])
        n, k = x.shape
        everyone = np.full(n * k, x.mean())
        of_row, of_judge = np.repeat(x.mean(axis=1), k), np.tile(x.mean(axis=0), n)
        row, judge = ((of_row - everyone) ** 2).sum() / (n - 1), ((of_judge - everyone) ** 2).sum() / (k - 1)
        error = ((x.ravel() - of_row - of_judge + everyone) ** 2).sum() / ((n - 1) * (k - 1))
        # Shares of variance, from the expected mean squares.
        v_row, v_judge = (row - error) / k, (judge - error) / n
        exact, alike = v_row / (v_row + v_judge + error), v_row / (v_row + error)
        out["icc", 0, "icc"], out["icc", 1, "icc"] = exact, v_row / (v_row + (v_judge + error) / k)
        out["icc", 2, "icc"], out["icc", 3, "icc"] = alike, v_row / (v_row + error / k)
        out["icc", 2, "f"] = row / error
        low = row / error / stats.f.ppf(0.975, n - 1, (n - 1) * (k - 1))
        out["icc", 2, "ci_low"] = (low - 1) / (low + k - 1)
        # Satterthwaite's degrees of freedom for a mixture of two mean squares.
        ratio = exact / (1 - exact)
        parts = np.array([ratio * k / n * judge, (1 + ratio * k * (n - 1) / n) * error])
        v = parts.sum() ** 2 / (parts[0] ** 2 / (k - 1) + parts[1] ** 2 / ((n - 1) * (k - 1)))
        f = stats.f.ppf(0.975, n - 1, v)
        out["icc", 0, "ci_low"] = n * (row - f * error) / (f * (k * judge + (k * n - k - n) * error) + n * row)
        return out
    answers = [[r[v] for r in rows] for v in names]
    values = sorted({a for x in answers for a in x})
    n, m = len(rows), len(names)
    if m > 2:
        share = {a: sum(x.count(a) for x in answers) / (n * m) for a in values}
        met = np.mean([np.mean([a == b for a, b in combinations(r, 2)]) for r in zip(*answers)])
        chance = sum(s * s for s in share.values())
        kappa = (met - chance) / (1 - chance)
        out["fleiss", 0, "kappa"] = kappa
        # The interval's error, by moving the weight of each row a little.
        table = np.array([[r.count(a) for a in values] for r in zip(*answers)])

        def weighted(w):
            p = w @ table / m
            each = (table * (table - 1)).sum(axis=1) / (m * (m - 1))
            return (w @ each - p @ p) / (1 - p @ p)

        pull = []
        for i in range(n):
            step = np.full(n, 1 / n) * (1 - 1e-6)
            step[i] += 1e-6
            back = np.full(n, 1 / n) * (1 + 1e-6)
            back[i] -= 1e-6
            pull.append((weighted(step) - weighted(back)) / 2e-6)
        out["fleiss", 0, "se"] = np.sqrt(np.square(pull).sum() / (n * (n - 1)))
        return out
    for row, power in enumerate([0] if task == "names" else [1, 2]):
        score = {a: float(a) for a in values} if power else {}
        top = max(score.values()) - min(score.values()) if power else 1
        cost = np.array([[abs(score[a] - score[b]) ** power / top**power if power else float(a != b) for b in values] for a in values])
        t = np.array([[sum(p == (a, b) for p in zip(*answers)) for b in values] for a in values]) / n
        kappa = lambda t: 1 - (t * cost).sum() / (np.outer(t.sum(axis=1), t.sum(axis=0)) * cost).sum()
        out["kappa", row, "kappa"] = kappa(t)
        # The delta method with slopes taken by small steps.
        slope = np.zeros_like(t)
        for at in np.ndindex(t.shape):
            step = np.zeros_like(t)
            step[at] = 1e-6
            slope[at] = (kappa(t + step) - kappa(t - step)) / 2e-6
        out["kappa", row, "se"] = np.sqrt(((t * slope**2).sum() - (t * slope).sum() ** 2) / n)
    return out


def outcomes(rows, check):
    out, ps = {}, []
    by = [r[check["group"]] for r in rows]
    groups = sorted(set(by))
    for i, v in enumerate(check["variables"]):
        y = column(rows, v)
        parts = [y[[b == g for b in by]] for g in groups]
        a, b = parts[0], parts[1]
        if len(groups) == 2:
            t = stats.ttest_ind(a, b, equal_var=False)
            out["outcome_tests", i, "t"] = t.statistic
            pooled = np.sqrt((a.var(ddof=1) * (len(a) - 1) + b.var(ddof=1) * (len(b) - 1)) / (len(y) - 2))
            out["outcome_tests", i, "cohen_d"] = (a.mean() - b.mean()) / pooled
            ps.append(t.pvalue)
        else:
            f = stats.f_oneway(*parts, equal_var=False)
            out["outcome_tests", i, "f"] = f.statistic
            ps.append(f.pvalue)
    for i, p in enumerate(holm(ps)):
        out["outcome_tests", i, "p_holm"] = p
    return out


def holm(ps):
    """Each p-value times the number of results that are not smaller, and never below an earlier one."""
    out, last = [0.0] * len(ps), 0.0
    for place, i in enumerate(np.argsort(ps)):
        last = max(last, min(1.0, ps[i] * (len(ps) - place)))
        out[i] = last
    return np.array(out)


def mixed(y, x, z, person):
    """REML for a mixed model: the whole covariance matrix of each group is written out and searched with SciPy."""
    groups = [np.flatnonzero(person == g) for g in dict.fromkeys(person)]
    q, tri = z.shape[1], np.tril_indices(z.shape[1])

    def solve(theta):
        root = np.zeros((q, q))
        root[tri] = theta[:-1]
        spread, noise = root @ root.T, theta[-1] ** 2
        xx, xy, yy, log = 0, 0, 0, 0
        for g in groups:
            v = z[g] @ spread @ z[g].T + noise * np.eye(len(g))
            w = np.linalg.inv(v)
            xx, xy, yy = xx + x[g].T @ w @ x[g], xy + x[g].T @ w @ y[g], yy + y[g] @ w @ y[g]
            log += np.linalg.slogdet(v)[1]
        b = np.linalg.solve(xx, xy)
        return log + np.linalg.slogdet(xx)[1] + yy - b @ xy, b, np.sqrt(np.diag(np.linalg.inv(xx))), spread, noise

    start = np.append(np.eye(q)[tri], 1.0) * y.std()
    best = min(
        (optimize.minimize(lambda t: solve(t)[0], start * k, method="Nelder-Mead", options=dict(maxiter=8000, maxfev=8000, xatol=1e-9, fatol=1e-12)) for k in (1, 0.5)),
        key=lambda r: r.fun,
    )
    return solve(best.x)


def nested(rows, check):
    y, person = column(rows, check["outcome"]), np.array([r[check["group"]] for r in rows])
    one = np.ones((len(y), 1))
    _, _, _, spread, noise = mixed(y, one, one, person)
    out = {("place_share", 0, "icc"): spread[0, 0] / (spread[0, 0] + noise)}
    _, b, se, spread, noise = mixed(y, np.hstack([one, *(coded(rows, v) for v in check["variables"])]), one, person)
    for i in range(len(b)):
        out["nested_coefficients", i, "b"], out["nested_coefficients", i, "se"] = b[i], se[i]
    out["nested_variance", 0, "after"], out["nested_variance", 1, "after"] = spread[0, 0], noise
    return out


def coded(rows, name):
    """Numbers as they are; words as 0 and 1 for each after the first of the alphabet."""
    try:
        return column(rows, name)[:, None]
    except ValueError:
        words = [r[name] for r in rows]
        return np.array([[float(w == level) for level in sorted(set(words))[1:]] for w in words])


def growth(rows, check):
    times, waves = np.array(check["further"]["times"], float), check["variables"]
    y = np.column_stack([column(rows, v) for v in waves]).ravel()
    reasons = np.repeat(np.hstack([coded(rows, v) for v in check["further"]["others"]]), len(times), axis=0)
    # The start is the first measurement, not the time that is called 0.
    t = np.tile(times - times[0], len(rows))[:, None]
    z = np.hstack([np.ones_like(t), t])
    _, b, se, spread, noise = mixed(y, np.hstack([z, reasons, reasons * t]), z, np.repeat(np.arange(len(rows)), len(times)))
    out = {("growth_spread", i, "sd"): v for i, v in enumerate([*np.sqrt(np.diag(spread)), np.sqrt(noise)])}
    for i in range(len(b)):
        out["growth_coefficients", i, "b"], out["growth_coefficients", i, "se"] = b[i], se[i]
    return out


def missing_answers(rows, check):
    """The parts without chance: Little's test, and the regression that leaves incomplete people out."""
    names = [check["outcome"], *check["variables"], *check["further"]["others"]]
    x = np.array([[float(r[v]) if r[v] else np.nan for v in names] for r in rows])
    seen = ~np.isnan(x)
    mean, cov = np.nanmean(x, axis=0), np.diag(np.nanvar(x, axis=0))
    for _ in range(3000):
        total, square = 0, 0
        for row, o in zip(x, seen):
            full, extra = row.copy(), np.zeros_like(cov)
            if not o.all():
                slope = np.linalg.solve(cov[np.ix_(o, o)], cov[np.ix_(o, ~o)]).T
                full[~o] = mean[~o] + slope @ (row[o] - mean[o])
                extra[np.ix_(~o, ~o)] = cov[np.ix_(~o, ~o)] - slope @ cov[np.ix_(o, ~o)]
            total, square = total + full, square + np.outer(full, full) + extra
        mean = total / len(x)
        cov = square / len(x) - np.outer(mean, mean)
    cov = cov * len(x) / (len(x) - 1)
    chi2, df = 0, -x.shape[1]
    for pattern in np.unique(seen, axis=0):
        some = x[(seen == pattern).all(axis=1)][:, pattern]
        gap = some.mean(axis=0) - mean[pattern]
        chi2 += len(some) * gap @ np.linalg.solve(cov[np.ix_(pattern, pattern)], gap)
        df += pattern.sum()
    out = {("little", 0, "chi2"): chi2, ("little", 0, "df"): df, ("little", 0, "p"): stats.chi2.sf(chi2, df)}
    k = 1 + len(check["variables"])
    whole = x[seen[:, :k].all(axis=1)][:, :k]
    design = np.column_stack([np.ones(len(whole)), whole[:, 1:]])
    b = fit(whole[:, 0], design)
    noise = ((whole[:, 0] - design @ b) ** 2).sum() / (len(whole) - k)
    se = np.sqrt(noise * np.diag(np.linalg.inv(design.T @ design)))
    for i in range(k):
        out["missing_left_out", i, "b"], out["missing_left_out", i, "se"] = b[i], se[i]
    return out


def profiles(rows, check):
    """A mixture of normal groups with one spread for each column, from 40 random starts."""
    x = np.column_stack([column(rows, v) for v in check["variables"]])
    n, d = x.shape
    draw = np.random.default_rng(1)
    out = {}
    for k in (1, 2, 3):
        best = (-np.inf, None, None)
        for _ in range(1 if k == 1 else 40):
            centre, spread, share, last = x[draw.choice(n, k, replace=False)], x.var(axis=0), np.full(k, 1 / k), -np.inf
            for _ in range(5000):
                each = np.log(share) - 0.5 * (((x[:, None] - centre) ** 2 / spread).sum(axis=2) + np.log(2 * np.pi * spread).sum())
                top = np.logaddexp.reduce(each, axis=1)
                p = np.exp(each - top[:, None])
                share = p.mean(axis=0)
                centre = p.T @ x / p.sum(axis=0)[:, None]
                spread = (p[:, :, None] * (x[:, None] - centre) ** 2).sum(axis=(0, 1)) / n
                if top.sum() - last < 1e-11:
                    break
                last = top.sum()
            best = max(best, (top.sum(), share, centre), key=lambda b: b[0])
        out["profile_fit", k - 1, "loglik"] = best[0]
        out["profile_fit", k - 1, "bic"] = (k - 1 + k * d + d) * np.log(n) - 2 * best[0]
        if k == check["further"]["count"]:
            order = np.argsort(-best[1])
            for i in range(k):
                out["profile_sizes", i, "estimated_percent"] = 100 * best[1][order[i]]
                for j in range(d):
                    out["profile_means", j, f"group{i + 1}"] = best[2][order[i], j]
    return out


def steadiness(rows, check):
    x = np.column_stack([column(rows, v) for v in check["variables"]])
    n, k = x.shape
    out = {}
    if check["more"]["task"] == "twice":
        r = stats.pearsonr(x[:, 0], x[:, 1])
        out["twice", 0, "r"], out["twice", 0, "ci_low"] = r.statistic, r.confidence_interval().low
        # The error is the root of the variance that is not between people, from the expected mean squares.
        d = x[:, 0] - x[:, 1]
        left = d.var(ddof=1) / 2
        time = max(0, d.mean() ** 2 / 2 - left / n)
        out["twice", 0, "sem"] = np.sqrt(left + time)
        return out
    halves = {0: (x[:, : (k + 1) // 2], x[:, (k + 1) // 2 :]), 1: (x[:, ::2], x[:, 1::2])}
    for row, (a, b) in halves.items():
        r = np.corrcoef(a.sum(axis=1), b.sum(axis=1))[0, 1]
        out["halves", row, "r"], out["halves", row, "spearman_brown"] = r, 2 * r / (1 + r)
        # Horst: the reliability r* for which halves of these lengths would correlate by r.
        share = a.shape[1] / k
        half = lambda whole, part: part * whole / (1 - whole + part * whole)
        out["halves", row, "spearman_brown_unequal"] = optimize.brentq(lambda w: half(w, share) * half(w, 1 - share) - r**2, 1e-9, 1 - 1e-9, xtol=1e-14)
        out["halves", row, "guttman"] = 4 * np.cov(a.sum(axis=1), b.sum(axis=1))[0, 1] / x.sum(axis=1).var(ddof=1)
    # The largest share of true variance below which each coefficient cannot fall.
    s = np.cov(x.T)
    off = s - np.diag(np.diag(s))
    out["lambdas", 0, "value"] = off.sum() / s.sum()
    out["lambdas", 1, "value"] = (off.sum() + np.sqrt(k / (k - 1) * (off**2).sum())) / s.sum()
    out["lambdas", 2, "value"] = alpha(x)
    out["lambdas", 4, "value"] = (off.sum() + 2 * np.sqrt((off**2).sum(axis=0).max())) / s.sum()
    miss = sum(ols(x[:, i], *np.delete(x, i, axis=1).T)[3] * -s[i, i] + s[i, i] for i in range(k))
    out["lambdas", 5, "value"] = 1 - miss / s.sum()
    # One axis by maximum likelihood, on the covariances themselves.
    def misfit(p):
        model = np.outer(p[:k], p[:k]) + np.diag(np.exp(p[k:]))
        return np.linalg.slogdet(model)[1] + np.trace(np.linalg.solve(model, s))

    fit = optimize.minimize(misfit, np.r_[np.sqrt(np.diag(s) / 2), np.log(np.diag(s) / 2)], method="BFGS", options=dict(gtol=1e-9))
    load, own = fit.x[:k], np.exp(fit.x[k:])
    out["omega", 0, "omega"] = load.sum() ** 2 / (load.sum() ** 2 + own.sum())
    out["omega_items", 0, "loading"] = load[0] / np.sqrt(s[0, 0])
    return out


def mixed_design(rows, check):
    """From the averages of the groups and one contrast of the times after another."""
    by = np.array([r[check["group"]] for r in rows])
    y = np.column_stack([column(rows, v) for v in check["variables"]])
    groups = sorted(set(by))
    n, k, a = len(y), y.shape[1], len(groups)
    # Any set of directions at right angles to the average will do.
    turn = np.linalg.qr(np.column_stack([np.ones(k), np.eye(k)[:, 1:]]))[0][:, 1:]
    z = y @ turn
    inside = np.concatenate([z[by == g] - z[by == g].mean(axis=0) for g in groups])
    s = inside.T @ inside / (n - a)
    roots = np.linalg.eigvalsh(s)
    d = k - 1
    epsilon = roots.sum() ** 2 / (d * (roots**2).sum())
    size = np.array([(by == g).sum() for g in groups])
    means = np.array([z[by == g].mean(axis=0) for g in groups])
    error = np.trace(s) * (n - a)
    out = {}

    def unweighted(c):
        """The sum of squares of one comparison of the group averages, over all directions."""
        return ((c @ means) ** 2).sum() / (c**2 / size).sum()

    middle = (size[:, None] * means).sum(axis=0) / n
    ss = {0: (size[:, None] * (means - middle) ** 2).sum(), 3: unweighted(np.full(a, 1 / a))}
    # With two times there is one row for each test instead of three.
    for row, value in (ss.items() if k > 2 else {0: ss[0], 1: ss[3]}.items()):
        df = d * (a - 1) if row == 0 else d
        shrink = epsilon if k > 2 else 1
        f = value / df / (error / ((n - a) * d))
        out["mixed_tests", row, "f"] = f
        out["mixed_tests", row, "df1"] = df * shrink
        out["mixed_tests", row, "p"] = stats.f.sf(f, df * shrink, (n - a) * d * shrink)
        out["mixed_tests", row, "partial_eta2"] = value / (value + error)
    out["mixed_tests", 6 if k > 2 else 2, "f"] = stats.f_oneway(*[y[by == g].mean(axis=1) for g in groups]).statistic
    out["mixed_mauchly", 0, "mauchly_w"] = np.prod(roots) / roots.mean() ** d
    changes = [stats.ttest_rel(y[by == g][:, j], y[by == g][:, i]) for g in groups for i, j in combinations(range(k), 2)]
    for row, (t, p) in enumerate(zip(changes, holm([c.pvalue for c in changes]))):
        out["mixed_changes", row, "t"], out["mixed_changes", row, "p_holm"] = t.statistic, p
    # Did one group change more than another since the first time?
    apart = [stats.ttest_ind(y[by == g][:, j] - y[by == g][:, 0], y[by == h][:, j] - y[by == h][:, 0], equal_var=False) for j in range(1, k) for g, h in combinations(groups, 2)]
    for row, (t, p) in enumerate(zip(apart, holm([c.pvalue for c in apart]))):
        out["mixed_differences", row, "t"], out["mixed_differences", row, "p_holm"] = t.statistic, p
    return out


def blocks(rows, check):
    y, steps = column(rows, check["outcome"]), check["more"]["steps"]
    out, before, params = {}, 0.0, 1
    for step in range(1, max(steps) + 1):
        x = [column(rows, v) for v, s in zip(check["variables"], steps) if s <= step]
        r2 = ols(y, *x)[3]
        df, more = len(y) - len(x) - 1, len(x) + 1 - params
        f = (r2 - before) / more / ((1 - r2) / df)
        out["block_steps", step - 1, "r2"], out["block_steps", step - 1, "r2_added"] = r2, r2 - before
        out["block_steps", step - 1, "f_change"], out["block_steps", step - 1, "p_change"] = f, stats.f.sf(f, more, df)
        before, params = r2, len(x) + 1
    return out


def partial(rows, check):
    """From the inverse of the correlations of all the columns."""
    x = np.column_stack([column(rows, v) for v in check["variables"] + check["further"]["others"]])
    if check.get("method") == "spearman":
        x = stats.rankdata(x, axis=0)
    out, ps = {}, []
    held = list(range(len(check["variables"]), x.shape[1]))
    df = len(x) - 2 - len(held)
    for row, (i, j) in enumerate(combinations(range(len(check["variables"])), 2)):
        inverse = np.linalg.inv(np.corrcoef(x[:, [i, j, *held]].T))
        r = -inverse[0, 1] / np.sqrt(inverse[0, 0] * inverse[1, 1])
        out["partial_pairs", row, "r_partial"] = r
        ps.append(2 * stats.t.sf(abs(r) * np.sqrt(df / (1 - r * r)), df))
        out["partial_pairs", row, "p"] = ps[-1]
        out["partial_pairs", row, "ci_low"] = np.tanh(np.arctanh(r) - stats.norm.ppf(0.975) / np.sqrt(df - 1))
    for row, p in enumerate(holm(ps)):
        out["partial_pairs", row, "p_holm"] = p
    return out


def known_number(rows, check):
    known, out = check["more"]["number"], {}
    if check["more"]["task"] == "share":
        answers = [r[check["outcome"]] for r in rows]
        yes = answers.count(sorted(set(answers))[int(check["event"]) - 1])
        test = stats.binomtest(yes, len(rows), known / 100)
        out["known_share", 0, "share_percent"], out["known_share", 0, "p"] = 100 * yes / len(rows), test.pvalue
        out["known_share", 0, "low_percent"] = 100 * test.proportion_ci(method="wilson").low
        return out
    ps = []
    for row, v in enumerate(check["variables"]):
        x = column(rows, v)
        t = stats.ttest_1samp(x, known)
        ps.append(t.pvalue)
        out["known_tests", row, "t"], out["known_tests", row, "ci_low"] = t.statistic, t.confidence_interval().low - known
        out["known_tests", row, "cohen_d"] = (x.mean() - known) / x.std(ddof=1)
        # The effect whose t would be this large only once in 40 studies.
        out["known_tests", row, "effect_low"] = optimize.brentq(lambda e: stats.nct.sf(t.statistic, len(x) - 1, e) - 0.025, t.statistic - 8, t.statistic) / np.sqrt(len(x))
    for row, p in enumerate(holm(ps)):
        out["known_tests", row, "p_holm"] = p
    return out


def many_choices(rows, check):
    picked = np.array([[r[v] in check["more"]["accepted"] for v in check["variables"]] for r in rows])
    by = np.array([r[check["group"]] for r in rows])[picked.any(axis=1)]
    picked = picked[picked.any(axis=1)]
    out, ps = {}, []
    order = np.argsort(-picked.sum(axis=0), kind="stable")
    for row, i in enumerate(order):
        yes = picked[:, i]
        out["choice_counts", row, "n"] = yes.sum()
        out["choice_counts", row, "people_percent"] = 100 * yes.mean()
        out["choice_counts", row, "answers_percent"] = 100 * yes.sum() / picked.sum()
        t = [[(yes[by == g] == v).sum() for g in sorted(set(by))] for v in (True, False)]
        # Two answers in two groups: the correction n - 1 (Campbell, 2007), as in the table of two columns.
        chi2 = stats.chi2_contingency(t, correction=False).statistic * (len(yes) - 1) / len(yes)
        out["choice_tests", row, "chi2"], out["choice_tests", row, "p_exact"] = chi2, stats.fisher_exact(t).pvalue
        ps.append(stats.chi2.sf(chi2, 1))
    for row, p in enumerate(holm(ps)):
        out["choice_tests", row, "p_holm"] = p
    return out


def coefficients(b, v):
    """Coefficient, error, Wald's test and the ratio with its interval, one row for each."""
    se = np.sqrt(np.diag(v))
    half = stats.norm.ppf(0.975) * se
    return [dict(b=b[i], se=se[i], wald=(b[i] / se[i]) ** 2, p=2 * stats.norm.sf(abs(b[i] / se[i])), ratio=np.exp(b[i]), low=np.exp(b[i] - half[i]), high=np.exp(b[i] + half[i])) for i in range(len(b))]


def bend_of(f, x):
    """Second derivatives of a function whose first ones are known, by differences of four points."""
    out = []
    for i in range(len(x)):
        step = np.zeros(len(x))
        step[i] = 1e-4 * max(1, abs(x[i]))
        out.append((8 * (f(x + step) - f(x - step)) - f(x + 2 * step) + f(x - 2 * step)) / (12 * step[i]))
    return np.array(out)


def many_answers(rows, check):
    """Does one slope fit every limit? Brant's test, from what each person adds to the slopes."""
    names = sorted({r[check["outcome"]] for r in rows})
    place = {names[int(code) - 1]: i for i, code in enumerate(check["more"]["order"])}
    y = np.array([place[r[check["outcome"]]] for r in rows])
    x = np.column_stack([column(rows, v) for v in check["variables"]])
    D = np.column_stack([np.ones(len(y)), (x - x.mean(axis=0)) / x.std(axis=0)])
    b, inverse, p = [], [], []
    for limit in range(1, len(names)):
        above = (y >= limit).astype(float)
        fit = optimize.root(lambda c: D.T @ (above - special.expit(D @ c)), np.zeros(D.shape[1]), tol=1e-13)
        p.append(special.expit(D @ fit.x))
        b.append(fit.x[1:])
        inverse.append(np.linalg.inv(D.T @ (D * (p[-1] * (1 - p[-1]))[:, None])))
    m, q = len(b), x.shape[1]
    v = np.zeros((m * q, m * q))
    for i in range(m):
        for j in range(m):
            both = p[max(i, j)] - p[i] * p[j]
            v[i * q : (i + 1) * q, j * q : (j + 1) * q] = (inverse[i] @ (D.T @ (D * both[:, None])) @ inverse[j])[1:, 1:]
    b, out = np.concatenate(b), {}
    for row, which in enumerate([list(range(q))] + [[i] for i in range(q)]):
        c = np.array([[(k == i) - (k == j * q + i) for k in range(m * q)] for j in range(1, m) for i in which], dtype=float)
        chi2 = (c @ b) @ np.linalg.solve(c @ v @ c.T, c @ b)
        out["same_slopes", row, "chi2"], out["same_slopes", row, "p"] = chi2, stats.chi2.sf(chi2, len(c))
    return out


def counts(rows, check):
    """The spread and the coefficients in one search, with the errors that the coefficients then have."""
    y = column(rows, check["outcome"])
    by = np.array([r[check["variables"][0]] for r in rows])
    x = column(rows, check["variables"][1])
    size = np.log(column(rows, check["further"]["others"][0]))
    D = np.column_stack([by == sorted(set(by))[1], (x - x.mean()) / x.std(), np.ones(len(y))]).astype(float)

    def negative(p, X):
        mu, k = np.exp(X @ p[:-1] + size), np.exp(-p[-1])
        return -(special.gammaln(y + k) - special.gammaln(k) - special.gammaln(y + 1) + k * np.log(k / (k + mu)) + y * np.log(mu / (k + mu))).sum()

    def slope(p, X):
        mu, k = np.exp(X @ p[:-1] + size), np.exp(-p[-1])
        spread = -k * (special.digamma(y + k) - special.digamma(k) + np.log(k / (k + mu)) + 1 - (y + k) / (k + mu)).sum()
        return -np.r_[X.T @ ((y - mu) * k / (k + mu)), spread]

    def best(X):
        start = optimize.minimize(negative, np.r_[np.zeros(X.shape[1] - 1), np.log(y.sum() / np.exp(size).sum()), 0], args=(X,), jac=slope, method="BFGS").x
        return optimize.root(slope, start, args=(X,), tol=1e-13).x

    full, none = best(D), best(D[:, 2:])
    mu, alpha = np.exp(D @ full[:-1] + size), np.exp(full[-1])
    # The curve of the likelihood at its top, from its slope a little to both sides.
    step = 1e-5 * np.eye(len(full))
    curve = np.array([(slope(full - 2 * d, D) - 8 * slope(full - d, D) + 8 * slope(full + d, D) - slope(full + 2 * d, D)) / 12e-5 for d in step])
    v = np.linalg.inv((curve + curve.T) / 2)[:-1, :-1]
    back = np.array([[1, 0, 0], [0, 1 / x.std(), 0], [0, -x.mean() / x.std(), 1]])
    out = {}
    for row, c in enumerate(coefficients(back @ full[:-1], back @ v @ back.T)):
        out.update({("count_coefficients", row, k): c[k] for k in ("b", "se", "wald", "p")})
        out.update({("count_coefficients", row, k): c[j] for k, j in dict(rate_ratio="ratio", ratio_low="low", ratio_high="high").items()})
    chi2 = 2 * (negative(none, D[:, 2:]) - negative(full, D))
    out["count_model", 0, "chi2"], out["count_model", 0, "p"] = chi2, stats.chi2.sf(chi2, 2)
    out["count_fit", 0, "minus2ll"], out["count_fit", 0, "alpha"] = 2 * negative(full, D), alpha
    out["count_fit", 0, "aic"] = 2 * negative(full, D) + 2 * 4
    out["count_fit", 0, "expected_zeros_percent"] = 100 * ((1 + alpha * mu) ** (-1 / alpha)).mean()
    slim = optimize.root(lambda b: D.T @ (y - np.exp(D @ b + size)), full[:-1], tol=1e-13).x
    level = np.exp(D @ slim + size)
    out["count_fit", 1, "minus2ll"] = -2 * stats.poisson.logpmf(y, level).sum()
    out["count_fit", 1, "pearson_df"] = ((y - level) ** 2 / level).sum() / (len(y) - 3)
    for row in (0, 1):
        same = D.copy()
        same[:, 0] = row
        out["count_scenes", row, "count"] = np.exp(same @ full[:-1] + size).mean()
    return out


def waiting(rows, check):
    time = column(rows, check["outcome"])
    status = [r[check["further"]["others"][0]] for r in rows]
    happened = np.array([s == sorted(set(status))[int(check["event"]) - 1] for s in status])
    by = np.array([r[check["group"]] for r in rows])
    groups = sorted(set(by))
    out = {}
    for row, g in enumerate(groups):
        curve = stats.ecdf(stats.CensoredData(uncensored=time[(by == g) & happened], right=time[(by == g) & ~happened])).sf
        out["waiting_people", row, "median"] = curve.quantiles[curve.probabilities <= 0.5 + 1e-12][0]
        limits = curve.confidence_interval(method="log-log")
        if row == 0:
            for place, t in ((1, 10), (3, 20)):
                for name, c in (("still_percent", curve), ("low_percent", limits.low), ("high_percent", limits.high)):
                    out["waiting_shares", place, name] = 100 * float(c.evaluate(t))
    a, b = [stats.CensoredData(uncensored=time[(by == g) & happened], right=time[(by == g) & ~happened]) for g in groups]
    test = stats.logrank(a, b)
    out["logrank", 0, "chi2"], out["logrank", 0, "p"] = test.statistic**2, test.pvalue
    x = (by == groups[1]).astype(float)

    def cox(b, efron):
        """The logarithm of the partial likelihood, person by person."""
        total = 0
        for t in sorted(set(time[happened])):
            now = happened & (time == t)
            total += b * x[now].sum()
            for l in range(now.sum()):
                part = l / now.sum() if efron else 0
                total -= np.log(np.exp(b * x[time >= t]).sum() - part * np.exp(b * x[now]).sum())
        return total

    def slope(b, efron):
        return (cox(b - 2e-3, efron) - 8 * cox(b - 1e-3, efron) + 8 * cox(b + 1e-3, efron) - cox(b + 2e-3, efron)) / 12e-3

    b = optimize.brentq(slope, -5, 5, args=(True,), xtol=1e-14)
    v = -12e-3 / (slope(b - 2e-3, True) - 8 * slope(b - 1e-3, True) + 8 * slope(b + 1e-3, True) - slope(b + 2e-3, True))
    c = coefficients(np.array([b]), np.array([[v]]))[0]
    out.update({("cox_coefficients", 0, k): c[k] for k in ("b", "se", "p")})
    out.update({("cox_coefficients", 0, k): c[j] for k, j in dict(hazard_ratio="ratio", hazard_low="low", hazard_high="high").items()})
    out["cox_coefficients", 0, "hazard_breslow"] = np.exp(optimize.brentq(slope, -5, 5, args=(False,), xtol=1e-14))
    out["cox_model", 0, "chi2"] = 2 * (cox(b, True) - cox(0, True))
    return out


def weighted(rows, check):
    """Averages and differences as weighted regressions, with the errors of a survey."""
    shares = check["more"]["shares"]
    columns = check["further"]["others"]
    codes = {c: np.array([sorted({r[c] for r in rows}).index(r[c]) + 1 for r in rows]) for c in columns}
    # The weights are products of one number for each group: solved at once instead of round after round.
    use = [(s["column"], s["value"], s["percent"] / 100) for s in shares]
    first = {c: next(u for u in use if u[0] == c) for c in columns}
    free = [u for u in use if u != first[u[0]]]
    A = np.column_stack([np.ones(len(rows))] + [codes[c] == v for c, v, _ in free]).astype(float)
    goal = len(rows) * np.array([1] + [p for *_, p in free])
    w = np.exp(A @ optimize.root(lambda b: A.T @ np.exp(A @ b) - goal, np.zeros(A.shape[1]), tol=1e-13).x)
    n, y = len(rows), column(rows, check["variables"][0])
    out = {("weight_summary", 0, "heaviest"): w.max(), ("weight_summary", 0, "design_effect"): 1 + w.var() / w.mean() ** 2}
    by = np.array([r[check["group"]] for r in rows])
    groups = sorted(set(by))

    def regression(D, y):
        """Weighted least squares with the errors of a survey."""
        inverse = np.linalg.inv(D.T @ (D * w[:, None]))
        b = inverse @ (D.T @ (w * y))
        pull = (D * (w * (y - D @ b))[:, None]) @ inverse
        return b, np.cov(pull.T).reshape(len(b), len(b)) * n

    b, v = regression(np.ones((n, 1)), y)
    half = stats.t.ppf(0.975, n - 1) * np.sqrt(v[0, 0])
    out.update({("weighted_means", 0, k): x for k, x in dict(weighted_mean=b[0], se=np.sqrt(v[0, 0]), ci_low=b[0] - half, ci_high=b[0] + half).items()})
    b, v = regression(np.column_stack([np.ones(n)] + [by == g for g in groups[1:]]).astype(float), y)
    df = n - len(groups)
    f = b[1:] @ np.linalg.solve(v[1:, 1:], b[1:]) / (len(groups) - 1)
    out["weighted_tests", 0, "f"], out["weighted_tests", 0, "p"] = f, stats.f.sf(f, len(groups) - 1, df)
    out["weighted_gaps", 0, "diff"], out["weighted_gaps", 0, "se_diff"] = -b[1], np.sqrt(v[1, 1])
    out["weighted_gaps", 0, "p"] = 2 * stats.t.sf(abs(b[1]) / np.sqrt(v[1, 1]), df)
    return out


def test_items(rows, check):
    right = check["more"]["right"]
    x = []
    for v, code in zip(check["variables"], right):
        answers = sorted({r[v] for r in rows} - {""})
        x.append([r[v] == answers[int(code) - 1] for r in rows])
    x = np.array(x, float).T
    n, k = x.shape
    total = x.sum(axis=1)
    share = x.mean(axis=0)
    # KR-20 from the shares of right answers, and its interval by Feldt.
    kr20 = k / (k - 1) * (1 - (share * (1 - share)).sum() / total.var())
    m = total.mean()
    out = {("test_scale", 0, "kr20"): kr20, ("test_scale", 0, "kr21"): k / (k - 1) * (1 - m * (k - m) / (k * total.var()))}
    out["test_scale", 0, "ci_low"] = 1 - (1 - kr20) * stats.f.ppf(0.975, n - 1, (n - 1) * (k - 1))
    out["test_scale", 0, "sem"] = total.std(ddof=1) * np.sqrt(1 - kr20)
    side = round(0.27 * n)
    low, high = total <= sorted(total)[side - 1], total >= sorted(total)[-side]
    for i in range(k):
        out["test_items", i, "right_percent"] = 100 * share[i]
        out["test_items", i, "discrimination"] = x[high, i].mean() - x[low, i].mean()
        out["test_items", i, "item_rest_r"] = np.corrcoef(x[:, i], total - x[:, i])[0, 1]
    return out


def preferences(rows, check):
    """The likelihood is written out for each person and searched with SciPy; its slopes are taken by differences."""
    names, out = check["variables"], {}
    if check["more"]["task"] == "pairs":
        # The program lists the options as they come: by the questions, and in each by the alphabet.
        options = list(dict.fromkeys(o for v in names for o in sorted({r[v] for r in rows})))
        asked = [sorted({options.index(r[v]) for r in rows}) for v in names]
        choices = [[(options.index(r[v]), two) for v, two in zip(names, asked)] for r in rows]
    else:
        x = np.array([[int(r[v]) for v in names] for r in rows])
        options = names
        choices = [[(np.argsort(p)[i], np.argsort(p)[i:]) for i in range(len(p) - 1)] for p in x]
        test = stats.friedmanchisquare(*x.T)
        out["prefer_test", 0, "chi2"], out["prefer_test", 0, "p"] = test
        ps = []
        for row, (i, j) in enumerate(combinations(range(len(names)), 2)):
            first = (x[:, i] < x[:, j]).sum()
            out["prefer_pairs", row, "first_percent"] = 100 * first / len(x)
            ps.append(stats.binomtest(first, len(x)).pvalue)
        for row, p in enumerate(holm(ps)):
            out["prefer_pairs", row, "p_holm"] = p
    k, n = len(options), len(rows)

    def each(free):
        b = np.append(free, -free.sum())
        return np.array([sum(b[won] - np.log(np.exp(b[list(among)]).sum()) for won, among in person) for person in choices])

    def slopes(f, at, h=1e-5):
        return np.array([(f(at + h * e) - f(at - h * e)) / (2 * h) for e in np.eye(len(at))])

    free = optimize.minimize(lambda b: -each(b).sum(), np.zeros(k - 1), method="BFGS", options=dict(gtol=1e-9)).x
    pull = slopes(each, free)
    bread = np.linalg.inv(slopes(lambda b: slopes(lambda c: each(c).sum(), b, 1e-4), free, 1e-4))
    v = bread @ (pull @ pull.T * n / (n - 1)) @ bread
    b = np.append(free, -free.sum())
    turn = np.vstack([np.eye(k - 1), -np.ones(k - 1)])
    se = np.sqrt(np.diag(turn @ v @ turn.T))
    for row, i in enumerate(np.argsort(-b)):
        out["worths", row, "worth_percent"], out["worths", row, "se"] = 100 * np.exp(b[i]) / np.exp(b).sum(), se[i]
    if check["more"]["task"] == "pairs":
        d = k - 1
        out["prefer_test", 0, "f"] = f = free @ np.linalg.inv(v) @ free * (n - d) / (d * (n - 1))
        out["prefer_test", 0, "p"] = stats.f.sf(f, d, n - d)
    return out


def answer_map(rows, check):
    """From the eigenvalues of the row profiles instead of a singular value decomposition."""
    a, b = ([r[check[k]] for r in rows] for k in ("outcome", "group"))
    x, y = sorted(set(a)), sorted(set(b))
    t = np.array([[sum(p == i and q == j for p, q in zip(a, b)) for j in y] for i in x], float)
    test = stats.chi2_contingency(t, correction=False)
    out = {("crossmap_test", 0, "chi2"): test.statistic, ("crossmap_test", 0, "p"): test.pvalue}
    n, r, c = t.sum(), t.sum(axis=1), t.sum(axis=0)
    profiles = t / r[:, None] - c / n
    values, vectors = np.linalg.eigh((profiles / np.sqrt(c / n)).T * (r / n) @ (profiles / np.sqrt(c / n)))
    values, vectors = values[::-1], vectors[:, ::-1]
    for i in range(min(t.shape) - 1):
        out["crossmap_axes", i, "percent"] = 100 * values[i] / values.sum()
    places = profiles / np.sqrt(c / n) @ vectors[:, :2]
    for j in range(2):
        w = places[:, j] * np.sqrt(r)
        places[:, j] *= np.sign(w[np.argmax(abs(w))])
    for i in range(len(x)):
        out["crossmap_rows", i, "axis1"], out["crossmap_rows", i, "axis2"] = places[i]
    z = (t - test.expected_freq) / np.sqrt(test.expected_freq * np.outer(1 - r / n, 1 - c / n))
    p = np.array(holm(2 * stats.norm.sf(abs(z.T.ravel()))))
    z = z.T.ravel()
    clear = [i for i in np.argsort(-abs(z)) if p[i] < 0.05]
    for row, i in enumerate(clear):
        out["crossmap_cells", row, "residual"], out["crossmap_cells", row, "p_holm"] = z[i], p[i]
    return out


def trend_change(rows, check):
    """The whole covariance matrix of the periods is written out and its restricted likelihood searched."""
    y, when = column(rows, check["outcome"]), column(rows, check["group"])
    t = np.arange(len(y)) - np.argmax(when >= check["more"]["number"])
    after = (t >= 0).astype(float)
    x = np.column_stack([np.ones(len(y)), t, after, after * t])
    df = len(y) - x.shape[1]

    def solve(phi):
        v = phi ** abs(np.subtract.outer(np.arange(len(y)), np.arange(len(y))))
        w = np.linalg.inv(v)
        xx = np.linalg.inv(x.T @ w @ x)
        b = xx @ x.T @ w @ y
        s2 = (y - x @ b) @ w @ (y - x @ b) / df
        cost = df * np.log(s2) + np.linalg.slogdet(v)[1] - np.linalg.slogdet(xx)[1]
        return cost, b, np.sqrt(s2 * np.diag(xx)), s2

    phi = optimize.minimize_scalar(lambda p: solve(p)[0], bounds=(0.01, 0.95), method="bounded", options=dict(xatol=1e-10)).x
    _, b, se, s2 = solve(phi)
    out = {("trend_model", 0, "phi"): phi, ("trend_model", 0, "see"): np.sqrt(s2)}
    for row in range(3):
        out["trend_coefficients", row, "b"], out["trend_coefficients", row, "se"] = b[row + 1], se[row + 1]
    out["trend_gap", 0, "b"] = b[2] + b[3] * t[-1]
    return out


def clusters(rows, check):
    """Ward's tree from SciPy; then people move one at a time, as long as a move brings the groups closer together."""
    x = np.column_stack([column(rows, v) for v in check["variables"]])
    z = (x - x.mean(axis=0)) / x.std(axis=0, ddof=1)
    k = check["further"]["count"]
    g = cluster.hierarchy.fcluster(cluster.hierarchy.linkage(z, "ward"), k, "maxclust") - 1
    moved = True
    while moved:
        centres = np.array([z[g == j].mean(axis=0) for j in range(k)])
        near = spatial.distance.cdist(z, centres).argmin(axis=1)
        moved, g = (near != g).any(), near
    moved = True
    while moved:
        moved = False
        for i in range(len(z)):
            size = np.bincount(g, minlength=k)
            far = np.array([((z[i] - z[g == j].mean(axis=0)) ** 2).sum() for j in range(k)])
            gain = np.where(np.arange(k) == g[i], size / np.maximum(size - 1, 1), size / (size + 1)) * far
            if gain.argmin() != g[i]:
                g[i], moved = gain.argmin(), True
    order = np.argsort(-np.bincount(g))
    far = spatial.distance.cdist(z, z)
    s = np.zeros(len(z))
    for i in range(len(z)):
        mean = [far[i, g == j].sum() / ((g == j).sum() - (j == g[i])) for j in range(k)]
        other = min(m for j, m in enumerate(mean) if j != g[i])
        s[i] = (other - mean[g[i]]) / max(other, mean[g[i]])
    out = {("cluster_check", 0, "silhouette"): s.mean()}
    for row, j in enumerate(order):
        out["cluster_sizes", row, "n"], out["cluster_sizes", row, "silhouette"] = (g == j).sum(), s[g == j].mean()
        for v in range(x.shape[1]):
            out["cluster_means", v, f"cluster{row + 1}"] = x[g == j, v].mean()
    return out


def must_have(rows, check):
    y = np.array([float(r[check["outcome"]]) for r in rows])
    out = {}
    for i, name in enumerate(check["variables"]):
        x = np.array([float(r[name]) for r in rows])
        low, top = y.min(), y.max()
        whole = (x.max() - x.min()) * (top - low)
        # Whole-number factors: the staircase changes at whole numbers only.
        steps = [y[x <= t].max() for t in range(int(x.min()), int(x.max()))]
        out["must_effects", i, "steps_d"] = sum(top - s for s in steps) / whole
        corners = [(a, b) for a, b in sorted(zip(x, y)) if b == y[x <= a].max() and not (y[x < a] >= b).any()]
        corners = sorted(set(corners))
        slope, start = np.polyfit(*zip(*corners), 1)
        t = np.linspace(x.min(), x.max(), 4_000_001)
        out["must_effects", i, "line_d"] = np.trapezoid(top - np.clip(start + slope * t, low, top), t) / whole
        for row, level in enumerate(range(0, 101, 10)):
            enough = y >= low + level / 100 * (top - low) - 1e-9
            out["must_levels", row, f"V{list(rows[0]).index(name) + 1}"] = x[enough].min()
    return out


def recipes(rows, check):
    sets = {s["column"]: s for s in check["more"]["sets"]}

    def member(name):
        s = sets[name]
        if "member" in s:
            return np.array([1.0 if r[name] == "yes" else 0.0 for r in rows])
        x = np.array([float(r[name]) for r in rows])
        # Interpolated log odds: -ln 19, 0 and ln 19 at the marks, straight on beyond them.
        a, b, c = s["marks"]
        odds = np.where(x > b, (x - b) * np.log(19) / (c - b), (x - b) * np.log(19) / (b - a))
        m = 1 / (1 + np.exp(-odds))
        return np.where(np.isclose(m, 0.5), 0.501, m)

    names, y, more = check["variables"], member(check["outcome"]), check["more"]
    X = np.column_stack([member(n) for n in names])
    k = len(names)

    def of(term):
        return np.min([X[:, j] if t else 1 - X[:, j] for j, t in enumerate(term) if t is not None], axis=0)

    def fit(m):
        both, neither = np.minimum(m, y), np.minimum(np.minimum(m, y), 1 - y)
        return {"consistency": both.sum() / m.sum(), "pri": (both.sum() - neither.sum()) / (m.sum() - neither.sum()), "coverage": both.sum() / y.sum()}

    corners = list(product([0, 1], repeat=k))
    size = {c: int((of(c) > 0.5).sum()) for c in corners}
    seen = [c for c in corners if size[c] >= more["least"]]
    good = [c for c in seen if fit(of(c))["consistency"] >= more["cut"] and fit(of(c))["pri"] >= 0.5]
    empty = [c for c in corners if c not in seen]

    def covers(term, corner):
        return all(t is None or t == c for t, c in zip(term, corner))

    def shortest(free):
        # Every pattern that covers no row against it, then the largest of them, then the smallest cover.
        allowed = set(good) | set(free)
        fine = [t for t in product([None, 0, 1], repeat=k) if any(t_ is not None for t_ in t) and all(c in allowed for c in corners if covers(t, c))]
        area = {t: {c for c in corners if covers(t, c)} for t in fine}
        prime = [t for t in fine if not any(area[t] < area[s] for s in fine)]
        for count in range(1, len(prime) + 1):
            found = [s for s in combinations(prime, count) if all(any(covers(t, c) for t in s) for c in good)]
            if found:
                return max(found, key=lambda s: fit(np.max([of(t) for t in s], axis=0))["coverage"])

    long, short = shortest([]), shortest(empty)
    expected = [n in more["expected"] for n in names]
    easy = set()
    for a in long:
        for s in short:
            if all(q is None or q == p for p, q in zip(a, s)):
                loose = tuple(None if p == 0 and q is None and e else p for p, q, e in zip(a, s, expected))
                easy |= {c for c in empty if covers(loose, c)}
    middle = sorted(shortest(easy), key=lambda t: -fit(of(t))["coverage"])
    out = {}
    for i, t in enumerate(middle):
        rest = [of(o) for o in middle if o != t]
        joined = np.max([of(o) for o in middle], axis=0)
        others = np.max(rest, axis=0) if rest else np.zeros(len(y))
        for col, value in {**fit(of(t)), "unique_coverage": (np.minimum(joined, y).sum() - np.minimum(others, y).sum()) / y.sum()}.items():
            out["recipes", i, col] = value
    for col, value in fit(joined).items():
        out["recipe_total", 0, col] = value
    order = sorted(seen, key=lambda c: (c not in good, -size[c], -fit(of(c))["consistency"]))
    for i, c in enumerate(order):
        out["recipe_rows", i, "n"] = size[c]
        for col, value in fit(of(c)).items():
            out["recipe_rows", i, col] = value
    return out


def choices(rows, check):
    questions = check["variables"]
    design = []
    for q in questions:
        options = []
        for text in q.split("|"):
            name, _, rest = text.partition(":")
            options.append((name.strip(), dict((p.strip() for p in piece.split("=")) for piece in rest.split(";")) if "=" in rest else None))
        design.append(options)
    parts = list(design[0][0][1])
    levels = {p: list(dict.fromkeys(o[1][p] for options in design for o in options if o[1])) for p in parts}
    for p in parts:
        if all(l.isdigit() for l in levels[p]):
            levels[p].sort(key=float)
    columns = [(p, l) for p in parts for l in levels[p][1:]] + [None]
    code = [np.array([[float(o[1] is None) if c is None else float(o[1] is not None and o[1][c[0]] == c[1]) for c in columns] for o in options]) for options in design]
    picks = [[[n for n, _ in design[i]].index(r[q]) for i, q in enumerate(questions)] for r in rows]

    picks = np.array(picks)

    def like(b):
        """The log likelihood of each person."""
        return sum((c @ b - special.logsumexp(c @ b))[picks[:, i]] for i, c in enumerate(code))

    b = optimize.minimize(lambda b: -like(b).sum(), np.zeros(len(columns)), method="BFGS", options={"gtol": 1e-7}).x

    # Slopes by small steps, so that no formula is shared with the app.
    def slopes(at, h=1e-4):
        return np.array([(like(at + h * e) - like(at - h * e)) / (2 * h) for e in np.eye(len(b))]).T

    scores = slopes(b)
    H = np.linalg.inv(-np.array([(slopes(b + 1e-3 * e) - slopes(b - 1e-3 * e)).sum(axis=0) / 2e-3 for e in np.eye(len(b))]))
    n = len(rows)
    V = H @ scores.T @ scores @ H * n / (n - 1)
    out, row = {}, 0
    reach = {}
    for p in parts:
        row += 1
        at = [i for i, c in enumerate(columns) if c and c[0] == p]
        for i in at:
            out["choice_effects", row, "b"], out["choice_effects", row, "se"] = b[i], np.sqrt(V[i, i])
            out["choice_effects", row, "ratio"] = np.exp(b[i])
            row += 1
        reach[p] = np.ptp([0, *b[at]])
        out["wald", p] = b[at] @ np.linalg.solve(V[np.ix_(at, at)], b[at])
    out["choice_effects", row, "b"], out["choice_effects", row, "se"] = b[-1], np.sqrt(V[-1, -1])
    for i, p in enumerate(sorted(parts, key=lambda p: -reach[p])):
        out["choice_importance", i, "importance"] = 100 * reach[p] / sum(reach.values())
        # Hotelling's test, because the errors come from the spread between n people.
        k = sum(c is not None and c[0] == p for c in columns)
        f = out["wald", p] * (n - k) / (k * (n - 1))
        out["choice_importance", i, "f"], out["choice_importance", i, "p"] = f, stats.f.sf(f, k, n - k)
    blind = -n * sum(np.log(len(d)) for d in design)
    out["choice_fit", 0, "r2"] = 1 - like(b).sum() / blind
    return out


METHODS = {
    "must_have": must_have,
    "recipes": recipes,
    "choices": choices,
    "many_answers": many_answers,
    "counts": counts,
    "waiting": waiting,
    "weighted": weighted,
    "test_items": test_items,
    "preferences": preferences,
    "answer_map": answer_map,
    "trend_change": trend_change,
    "clusters": clusters,
    "steadiness": steadiness,
    "mixed_design": mixed_design,
    "blocks": blocks,
    "partial": partial,
    "known_number": known_number,
    "many_choices": many_choices,
    "raters": raters,
    "outcomes": outcomes,
    "descriptives": describe,
    "compare_groups": compare,
    "repeated": repeated,
    "association": association,
    "readers": readers,
    "correlation": correlation,
    "regression": regression,
    "reliability": reliability,
    "mediation": mediation,
    "moderation": moderation,
    "prediction": prediction,
    "pls": pls,
    "sem": sem,
    "fairness": fairness,
    "theories": theories,
    "cause_map": cause_map,
    "nested": nested,
    "growth": growth,
    "missing_answers": missing_answers,
    "profiles": profiles,
    "agreement": agreement,
    "importance": importance,
    "turning": turning,
    "shake": shake,
    "logistic": logistic,
    "factorial": factorial,
    "find_factors": find_factors,
    "checkup": checkup,
}


def main():
    def read(name):
        path = RESOURCES / "sample" / "questionnaire_en.csv" if name == "sample" else RESOURCES / "checks" / f"{name}.csv"
        with path.open(encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))

    wrong = 0
    for check in json.loads((RESOURCES / "checks" / "checks.json").read_text(encoding="utf-8")):
        if check["source"] != "python":
            continue
        methods = RANK_METHODS if check.get("ranks") and check["analysis"] != "shake" else METHODS
        method = pls_more if check["analysis"] == "pls" and check.get("group") else methods[check["analysis"]]
        values = method(read(check["file"]), check)
        for v in check["values"]:
            digits = len(v["expected"].partition(".")[2])
            got = f"{values[v['table'], v['row'], v['col']]:.{digits}f}"
            same = got == v["expected"]
            wrong += not same
            print("ok   " if same else "WRONG", check["id"], v["table"], v["row"], v["col"], v["expected"], got)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
