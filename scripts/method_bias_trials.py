#!/usr/bin/env python3
"""How often do the usual checks for common-method bias see it? The table in docs/plans/2026-12-27-method-bias.md.

People differ on each axis and in their way of answering, which adds to every item. Needs numpy; about ten seconds.
"""
from statistics import NormalDist

import numpy as np

PEOPLE, TRIALS, LOADING, TRUE_R = 300, 300, 0.7, 0.3


def trial(rng, axes, items, share, choices):
    """The largest component's share, the largest VIF, and the average correlation of the axes."""
    between = np.full((axes, axes), TRUE_R)
    np.fill_diagonal(between, 1)
    axis = np.repeat(rng.multivariate_normal(np.zeros(axes), between, PEOPLE), items, axis=1)
    own = np.sqrt(1 - LOADING**2 - share)
    answers = LOADING * axis + np.sqrt(share) * rng.normal(size=(PEOPLE, 1)) + own * rng.normal(size=axis.shape)
    answers = np.digitize(answers, [NormalDist().inv_cdf(i / choices) for i in range(1, choices)])
    first = np.linalg.eigvalsh(np.corrcoef(answers.T))[-1] / (axes * items)
    r = np.corrcoef(answers.reshape(PEOPLE, axes, items).mean(axis=2).T)
    return first, np.diag(np.linalg.inv(r)).max(), r[np.triu_indices(axes, 1)].mean()


def main():
    rng = np.random.default_rng(1)
    print("axes x items, choices, share of the way of answering: Harman above 50%, VIF above 3.3, average correlation")
    for axes, items in ((4, 4), (3, 5), (6, 4)):
        for choices in (2, 3, 4, 5, 7):
            for share in (0, 0.25, 0.36):
                first, vif, r = np.array([trial(rng, axes, items, share, choices) for _ in range(TRIALS)]).T
                print(f"{axes} x {items}, {choices}, {share:.0%}: {(first > 0.5).mean():.0%}, {(vif > 3.3).mean():.0%}, {r.mean():.2f}")


if __name__ == "__main__":
    main()
