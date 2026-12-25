"""Makes the invented people that the app and SPSS are both asked about (resources/checks/trial.csv).

    python3 scripts/make_spss_trial.py

Everything here is made up. The seed is fixed, so the file is the same every time.
"""

import csv
from pathlib import Path

import numpy as np

PEOPLE, PLACES = 160, 16
rng = np.random.default_rng(20261225)
z = lambda: rng.normal(size=PEOPLE)  # noqa: E731


def pick(cuts, x):
    """The step of each value: 1 below the first cut, 2 below the second, and so on."""
    return np.searchsorted(cuts, x) + 1


place = np.arange(PEOPLE) % PLACES + 1
at_place = rng.normal(size=PLACES)[place - 1]
gender = rng.integers(1, 3, PEOPLE)
team = rng.choice([1, 2, 3], PEOPLE, p=[0.4, 0.35, 0.25])
ability, mood = z(), z()
hours = np.round(np.clip(12 + 3.5 * (0.5 * ability + 0.85 * z()), 1, None), 1)
stress = np.round(50 + 9 * (-0.35 * ability + 0.9 * z()), 1)
support = np.round(30 + 5 * (0.3 * mood + 0.9 * z()), 1)
score = np.round(
    60 + 5 * ability + 0.7 * (hours - 12) - 0.12 * (stress - 50) + 2.2 * (gender == 2)
    + 2.0 * (team - 1) * (1 + 0.6 * (team == 3)) + 3.2 * at_place + 5 * z() * (0.8 + 0.25 * team), 1)
before = np.round(48 + 7 * ability + 4 * z(), 0)
gain = 3 * z()
middle = np.round(before + 1.0 + 0.9 * team + gain + 4 * z(), 0)
after = np.round(before + 1.2 + 1.6 * (team - 1) + 2 * gain + 4 * z(), 0)

columns = {
    "person": np.arange(1, PEOPLE + 1), "place": place, "gender": gender, "team": team,
    "hours": hours, "stress": stress, "support": support, "score": score,
    "before": before, "middle": middle, "after": after,
}
for i, (a, m) in enumerate([(0.8, 0), (0.7, 0.1), (0.65, 0), (0.1, 0.75), (0, 0.7), (0.15, 0.65)], 1):
    columns[f"q{i}"] = pick([-1.4, -0.5, 0.4, 1.3], a * ability + m * mood + 0.7 * z())
columns["passed"] = (0.5 * ability + 0.09 * (hours - 12) + 0.35 * (gender == 2) + 0.9 * z() > 0.1).astype(int)
columns["level"] = pick([-0.5, 0.7], 0.45 * ability + 0.06 * (hours - 12) + z())
columns["track"] = 1 + np.argmax([0.3 + z(), 0.25 * ability + z(), 0.45 * mood + z()], axis=0)
columns["absent"] = rng.negative_binomial(2.2, 2.2 / (2.2 + np.exp(0.9 + 0.025 * (stress - 50) + 0.3 * (gender == 2))))
wait = rng.exponential(14 * np.exp(0.35 * (gender == 2) + 0.05 * (hours - 12)))
followed = rng.uniform(6, 30, PEOPLE)
columns["months"] = np.maximum(1, np.ceil(np.minimum(wait, followed)))
columns["left"] = (wait <= followed).astype(int)
columns["yes1"] = (0.4 * mood + z() > 0.35).astype(int)
columns["yes2"] = (0.4 * mood + 0.5 * columns["yes1"] + z() > 0.15).astype(int)
truth = rng.integers(1, 4, PEOPLE)
for i in (1, 2):
    columns[f"coder{i}"] = np.where(rng.random(PEOPLE) < 0.75, truth, rng.integers(1, 4, PEOPLE))
for i, shift in enumerate([0, 0.8, -0.5], 1):
    columns[f"judge{i}"] = np.clip(np.round(6 + 1.5 * ability + shift + 0.9 * z()), 0, 10)
for i, cut in enumerate([-0.3, 0.2, 0.7, -0.6], 1):
    columns[f"tick{i}"] = (0.4 * mood + 0.3 * (gender == 2) + z() > cut).astype(int)
for i, cut in enumerate([-1.0, -0.6, -0.2, 0.1, 0.5, 0.9], 1):
    columns[f"item{i}"] = (0.9 * ability + z() > cut).astype(int)
columns["weight"] = np.round(np.where(gender == 1, 1.3, 0.75) * rng.uniform(0.8, 1.2, PEOPLE), 2)

table = {name: [f"{v:g}" for v in np.asarray(values, float)] for name, values in columns.items()}
# A few people did not answer, as in every real file.
for name, people in {"support": [7, 58, 131], "stress": [22, 131], "q5": [40]}.items():
    for person in people:
        table[name][person - 1] = ""

out = Path(__file__).resolve().parent.parent / "src-tauri/resources/checks/trial.csv"
with out.open("w", newline="\n") as f:
    writer = csv.writer(f, lineterminator="\n")
    writer.writerow(table)
    writer.writerows(zip(*table.values()))
