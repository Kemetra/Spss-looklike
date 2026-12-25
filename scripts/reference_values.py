#!/usr/bin/env python3
"""Recalculates, without R, the "python" checks of checks.json and compares them.

Usage: pip install numpy scipy && python3 scripts/reference_values.py
Needs SciPy 1.15 or newer (Welch's ANOVA). Exits with 1 if a stored value is wrong.
"""
import csv
import json
import sys
from itertools import combinations, permutations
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
    return {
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


METHODS = {
    "descriptives": describe,
    "compare_groups": compare,
    "repeated": repeated,
    "association": association,
    "correlation": correlation,
    "regression": regression,
    "reliability": reliability,
    "mediation": mediation,
    "moderation": moderation,
    "prediction": prediction,
    "pls": pls,
    "sem": sem,
    "theories": theories,
    "cause_map": cause_map,
    "agreement": agreement,
    "importance": importance,
    "turning": turning,
    "shake": shake,
}


def main():
    with (RESOURCES / "sample" / "questionnaire_en.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    wrong = 0
    for check in json.loads((RESOURCES / "checks" / "checks.json").read_text(encoding="utf-8")):
        if check["source"] != "python":
            continue
        methods = RANK_METHODS if check.get("ranks") and check["analysis"] != "shake" else METHODS
        method = pls_more if check["analysis"] == "pls" and check.get("group") else methods[check["analysis"]]
        values = method(rows, check)
        for v in check["values"]:
            digits = len(v["expected"].partition(".")[2])
            got = f"{values[v['table'], v['row'], v['col']]:.{digits}f}"
            same = got == v["expected"]
            wrong += not same
            print("ok   " if same else "WRONG", check["id"], v["table"], v["row"], v["col"], v["expected"], got)
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
