"""Made-up files of other shapes, for the analyses that cannot read a questionnaire of one row for each person."""
import csv, re

import numpy as np

KINDS = ("test", "scale", "rank", "pair", "offer", "period", "couple", "made")
EACH = 8
FILES = [f"{kind}{i}" for kind in KINDS for i in range(1, EACH + 1)]
# Half of the files have gaps.
LETTERS = "abcd"


def kind_of(name):
    kind, number = re.fullmatch(r"([a-z]+)([0-9]+)", name).groups()
    return kind, int(number)


def seed_of(name):
    kind, i = kind_of(name)
    return 1000 * KINDS.index(kind) + i


def write(path, names, rows):
    with open(path, "w", newline="") as h:
        csv.writer(h).writerows([names] + rows)


def make(name, path):
    kind, i = kind_of(name)
    write(path, *globals()["make_" + kind](np.random.default_rng(seed_of(name)), i))


def gaps(r, rows, share, first=0):
    return [[x if j < first or r.random() >= share else "" for j, x in enumerate(row)] for row in rows]


def right_of(i):
    """The right answer of each question of a test."""
    return [LETTERS[(q * q + i) % 4] for q in range(6 + i)]


def make_test(r, i):
    n = [12, 40, 41, 90, 90, 200, 201, 400][i - 1]
    right, able = right_of(i), r.normal(size=n)
    hard = np.linspace(-1.6, 1.8, len(right))
    rows = []
    for p in range(n):
        known = r.random(len(right)) < 1 / (1 + np.exp(-(1.1 * able[p] - hard)))
        rows.append([c if k else str(r.choice([x for x in LETTERS if x != c], p=[.6, .3, .1])) for c, k in zip(right, known)])
    return [f"q{q + 1}" for q in range(len(right))], gaps(r, rows, .05 * (i % 2 == 0))


# Three axes of questions from 1 to 5 (or 1 to 3); the last question of each says the opposite.
def make_scale(r, i):
    n, top = [25, 60, 61, 120, 121, 250, 251, 500][i - 1], 3 if i % 3 == 0 else 5
    rows = []
    for p in range(n):
        view, row = r.normal(size=3) * .8, []
        for axis in range(3):
            for q in range(4):
                x = (top + 1) / 2 + (view[axis] + r.normal() * .8) * top / 5
                row.append(int(np.clip(round(top + 1 - x if q == 3 else x), 1, top)))
        if p % 17 == 3: row = [int(r.integers(1, top + 1))] * 12
        if p % 23 == 5: row = [int(x) for x in r.choice([1, top], 12)]
        rows.append(row)
    return [f"{a}{q}" for a in "abc" for q in range(1, 5)], gaps(r, rows, .06 * (i % 2 == 0))


def make_rank(r, i):
    n, k = [9, 20, 35, 60, 90, 150, 200, 300][i - 1], 3 + i % 4
    liked, rows = r.normal(size=k) * .7, []
    for _ in range(n):
        order = np.argsort(-(liked + r.normal(size=k) * .4 + r.gumbel(size=k)))
        place = [0] * k
        for at, option in enumerate(order): place[option] = at + 1
        # Some people only name the best ones, and one gives the same place twice.
        if i % 2 == 0 and r.random() < .15: place = [x if x <= 2 else "" for x in place]
        rows.append(place)
    if i % 4 == 0: rows[3] = [1] * k
    return [f"option{j + 1}" for j in range(k)], rows


OPTIONS = ("bus", "car", "train", "walk", "bike")


def make_pair(r, i):
    n, k = [10, 24, 40, 70, 100, 160, 220, 300][i - 1], 3 + i % 3
    pairs = [(a, b) for a in range(k) for b in range(a + 1, k)]
    if i % 4 == 3: pairs = pairs[:-1]
    liked, rows = r.normal(size=k) * .8, []
    for _ in range(n):
        own = liked + r.normal(size=k) * .5
        rows.append([OPTIONS[a] if r.random() < 1 / (1 + np.exp(own[b] - own[a])) else OPTIONS[b] for a, b in pairs])
    return [f"{OPTIONS[a]}_or_{OPTIONS[b]}" for a, b in pairs], gaps(r, rows, .07 * (i % 2 == 0))


# One row for each option that a person saw: two or three options, four to eight questions.
def make_offer(r, i):
    n, k, asked = [15, 30, 45, 60, 80, 120, 160, 200][i - 1], 2 + i % 2, 4 + i % 5
    price, days, seal = [0, -.5, -1.2], [0, .6], [0, .4, .1, .5][: 2 + i % 3]
    rows = []
    for p in range(n):
        own = r.normal(size=3) * .4
        for q in range(asked):
            seen = [(int(r.integers(3)), int(r.integers(2)), int(r.integers(len(seal)))) for _ in range(k)]
            worth = [price[a] * (1 + own[0]) + days[b] * (1 + own[1]) + seal[c] + r.gumbel() for a, b, c in seen]
            if i % 2 == 0:
                seen.append(None); worth.append(-.8 + own[2] + r.gumbel())
            best = int(np.argmax(worth))
            for o, s in enumerate(seen):
                shown = ["", "", ""] if s is None else [f"{(s[0] + 1) * 10} coins", ["slow", "fast"][s[1]], f"seal {s[2] + 1}"]
                # A question without a choice is left out by both sides.
                rows.append([p + 1, q + 1, *shown, "yes" if o == best and not (p == 2 and q == 1) else "no"])
    return ["person", "question", "price", "speed", "seal", "chosen"], rows


def make_period(r, i):
    n, phi = [16, 24, 30, 48, 60, 72, 100, 160][i - 1], [0, .3, .6, -.4, .5, .2, .7, .4][i - 1]
    at, e, rows = int(n * .55), 0.0, []
    for t in range(n):
        e = phi * e + r.normal()
        y = 20 + .1 * t + (3 + .15 * (t - at)) * (t >= at) + e + (1.5 * np.sin(2 * np.pi * t / 12) if i % 3 == 0 else 0)
        when = (2015 + t // 12) * 100 + t % 12 + 1 if i % 3 == 0 else t + 1
        # Every fourth file has periods that nobody measured.
        if i % 4 == 0 and t in (5, 6, at + 4): continue
        rows.append([when, round(float(y), 2)])
    return ["period", "value"], rows


def change_of(rows, i):
    n = [16, 24, 30, 48, 60, 72, 100, 160][i - 1]
    at = int(n * .55)
    return (2015 + at // 12) * 100 + at % 12 + 1 if i % 3 == 0 else at + 1


# The head and the deputy of each branch, one row for each person, in no order. Some branches miss one of them, some
# have two people in one role, and other people of the branch stand between them.
def make_couple(r, i):
    rows = []
    for b in range([8, 12, 20, 35, 60, 61, 150, 400][i - 1]):
        shared = r.normal(size=2)
        for role, chance, twice in (("head", .92, .04), ("deputy", .85, .06), ("clerk", .3, .3)):
            for _ in range(int(r.random() < chance) + int(r.random() < twice)):
                trust, care = (int(np.clip(np.rint(3 + v + r.normal()), 1, 5)) for v in shared)
                rows.append([f"b{b:03d}", role, trust, care, round(20 + 3 * shared[0] + 2 * r.normal() + (role == "head"), 2)])
    r.shuffle(rows)
    return ["branch", "role", "trust", "care", "amount"], gaps(r, rows, .06 * (i % 2 == 0), 2)


# One axis (h) that is made of others (a, b, c, d), what leads to it (x) and what it leads to (y).
def parts_of(i):
    return "abcd"[:[3, 3, 4, 2, 3, 4, 2, 3][i - 1]]


def make_made(r, i):
    n, parts = [80, 150, 200, 250, 300, 400, 500, 800][i - 1], parts_of(i)
    x = r.normal(size=n)
    h = .5 * x + r.normal(size=n) * .87
    y = .6 * h + r.normal(size=n) * .8
    names, columns = [], []
    for name, axis, share, items in [("x", x, 1, 2 + i % 2), *((p, h, .85 - .08 * k, 3 + (i + k) % 2) for k, p in enumerate(parts)), ("y", y, 1, 3)]:
        own = share * axis + np.sqrt(1 - share ** 2) * r.normal(size=n)
        for q in range(items):
            load = .85 - .07 * q
            names.append(f"{name}{q + 1}")
            columns.append(np.round((load * own + np.sqrt(1 - load ** 2) * r.normal(size=n)) * (1 + q) + 5, 2))
    return names, gaps(r, [list(row) for row in zip(*columns)], .01 * (i % 2 == 0))


def made_model(i, names, outside, makes_up=False):
    """The axes in the order of the form; the one that is made of others has no items."""
    items = lambda axis: ["@" + n for n in names if n[0] == axis]
    parts = parts_of(i)
    axes = [dict(name=p.upper(), items=items(p)) for p in parts] + [dict(name="H", items=[], parts=list(range(len(parts))), formative=makes_up)]
    if not outside: return dict(constructs=axes, paths=[])
    k = len(parts)
    return dict(constructs=axes + [dict(name="X", items=items("x")), dict(name="Y", items=items("y"))], paths=[[k + 1, k], [k, k + 2]] + ([[k + 1, k + 2]] if i % 2 else []))


def preparation(name):
    """What is done to the file before the analyses, or None."""
    kind, i = kind_of(name)
    if kind == "couple": return dict(excluded=[], missing=[], codings=[], themes=[], axes=[], joined=dict(unit="V1", role="V2", first="head", second="deputy"))
    if kind != "scale": return None
    top = 3 if i % 3 == 0 else 5
    columns = [f"V{j}" for j in range(1, 13)]
    axes = [dict(key=f"S{a + 1}", name=f"axis {a + 1}", items=columns[4 * a:4 * a + 4], reversed=[columns[4 * a + 3]], min=1, max=top, minAnswered=.5) for a in range(3)]
    axes.append(dict(key="S4", name="all", items=["S1", "S2", "S3"], reversed=[], min=1, max=top, minAnswered=.5))
    return dict(excluded=[], missing=[], codings=[], themes=[], axes=axes)


def cases(name, code, names):
    """The requests for one file. `code(column, text)` is the app's number for an answer."""
    kind, i = kind_of(name)
    V = ["@" + n for n in names]
    if kind == "test":
        return {way: ("test_items", dict(variables=V, more=dict(task=task, right=[code(n, a) for n, a in zip(names, right_of(i))]))) for way, task in (("test", "wrong"), ("testx", "left_out"))}
    if kind == "scale":
        return dict(items=("item_table", dict(variables=["S1", "S2", "S3", "S4"], details=dict(levels=[3, 5][i % 2]))), signs=("answer_signs", dict(variables=V)))
    if kind == "rank":
        return dict(rank=("preferences", dict(variables=V, more=dict(task="rank"))), ranklast=("preferences", dict(variables=V, more=dict(task="rank_last"))))
    if kind == "pair":
        return dict(pair=("preferences", dict(variables=V, more=dict(task="pairs"))))
    if kind == "offer":
        return dict(offer=("choices", dict(outcome="@chosen", event=code("chosen", "yes"), group="@person", categories=["@person", "@question"], variables=V[2:5], further=dict(others=["@question"]), more=dict(task="rows"))))
    if kind == "made":
        # Two parts and nothing else is a question without an answer.
        alone = {} if len(parts_of(i)) == 2 else dict(made=("sem", dict(structure=made_model(i, names, False))))
        # PLS-SEM: H as what its parts have in common, and in every second file as what they make up.
        ways = dict(alone, madeway=("sem", dict(structure=made_model(i, names, True))), madepls=("pls", dict(structure=made_model(i, names, True))))
        if i % 2 == 0: ways["madeplsf"] = ("pls", dict(structure=made_model(i, names, True, True)))
        return ways
    if kind == "couple":
        amounts = dict(variables=["V5a", "V5b"])
        return dict(cpair=("repeated", amounts), cwil=("repeated", dict(variables=["V3a", "V3b"], ranks=True)), cicc=("raters", dict(amounts, rating=dict(task="amounts"))))
    return dict(period=("trend_change", dict(outcome="@value", group="@period", variables=[], more=dict(task=["months", "none", "quarters"][i % 3], number=change_of(None, i)))))
