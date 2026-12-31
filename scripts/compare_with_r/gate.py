"""Decides whether the app and the packages agree. Needs only Python itself, so that its tests run anywhere.

Silence is never agreement. `expected.json` says for every made-up file what has to be there: how many numbers of
which kind, which analyses refuse and why, and where neither side has a number. Anything else is a failure: a file
or an analysis that was not run, a number that one side or both sides lack, a reference value that nobody gave a
place, another file than the one that was asked for, a sign the wrong way round, and every difference that is
larger than the kind of number allows. Only OPEN names differences that are known and stay, and says so each time.
"""
import csv, fnmatch, hashlib, json, math, re
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXPECTED = HERE / "expected.json"
# Every column that the app showed on the made-up files, and what holds it: a comparison on the files of the quick run
# (`quick`), one that only the whole run makes (`whole`), a value stored in checks.json (`stored`), or nothing (`nowhere`).
# A star stands for the names of the person's own columns, axes, groups and rows.
COLUMNS = HERE / "columns.json"
HELD = ("quick", "whole", "stored", "nowhere")
CHECKS = HERE.parents[1] / "src-tauri/resources/checks/checks.json"
MATRIX = HERE.parents[1] / "docs/VERIFICATION-MATRIX.md"
# Each column that nothing holds needs a reason below. In these analyses a column with a stored value needs one too.
COMPLETE = ("sem", "sem ordered", "sem everyone", "sem groups", "pls", "fairness", "who_missing")
REASONS = {
    ("sem", "sem_rounds/round#/*"): "The way of the app to the solution, round by round. Every program goes its own way; where it ends is compared: every unknown, every implied covariance and chi-square.",
    ("sem", "sem_settings/slowly/value"): "Says only that the app took its slower search, which it needs for some models of few people.",
    ("sem", "sem_settings/*rounds/value"): "How many rounds the app allows and how many it took on its own way.",
    ("sem", "sem_unknowns/*/start"): "The first guess of the app. No result keeps it; the value at the end is compared.",
    ("pls", "pls_settings/most_rounds/value"): "A limit that the app sets itself, printed as it is.",
    ("pls", "pls_settings/tolerance/value"): "The point where the app stops, set by itself and printed as it is; the weights at the end and the number of rounds are compared.",
}

# How far apart two numbers may be: it is enough to be within the absolute or within the relative distance.
# Both sides work these out from the same formula, so only rounding is left between them.
TOLERANCE = {"count": (0, 0), "p": (1e-9, 1e-7), "error": (1e-9, 1e-8), "interval": (1e-9, 1e-8), "number": (1e-9, 1e-8)}
# These are searched for step by step, and the two sides stop at different digits.
SEARCHED = {"count": (0, 0), "p": (1e-6, 1e-4), "error": (1e-6, 1e-5), "interval": (1e-6, 1e-5), "number": (1e-6, 1e-5)}
SEARCHES = {
    "logit": "glm() stops searching earlier than the app",
    "cnt": "glm.nb() searches the spread and the slopes in turn",
    "nested": "lmer() searches the spread between places",
    "nes3": "lmer() searches the spread between places",
    "nesp": "lmer() searches the spread between places",
    "gro[w23]": "lmer() searches the spreads of the lines",
    "ordr": "clm() searches the thresholds and slopes",
    "nom": "multinom() searches with a general method",
    "wait": "coxph() stops searching earlier than the app",
    "omega": "lavaan searches the loadings",
    "cfa*": "lavaan searches the loadings and arrows",
    "kept*": "lavaan searches the loadings and arrows",
    "wls*": "lavaan searches the loadings and arrows",
    "fair": "lavaan searches the loadings of each group",
    "grp*": "lavaan searches the loadings and arrows of each group",
    "p[0-9]*": "metafor searches the spread between studies",
    "efa": "both sides search the shares and the turn of the axes",
    "tables[0-9]*": "metafor searches the spread between studies",
    "pls": "the app stops when no weight moves by a ten-millionth",
    "high": "the app stops when no weight moves by a ten-millionth",
    "highb": "the app stops when no weight moves by a ten-millionth",
    "plsm": "the app stops when no weight moves by a ten-millionth",
    "plsmb": "the app stops when no weight moves by a ten-millionth",
    "plsb": "the app stops when no weight moves by a ten-millionth",
    "plsg": "the app stops when no weight moves by a ten-millionth",
    "prof": "mclust searches the groups step by step",
    "lca": "poLCA searches the groups step by step",
    "period": "gls() searches how strongly the errors remember",
}
# One number that is looser than its kind, and why.
LOOSER = {
    ("the[goa]", "theory_support/*/chance"): (1e-4, 5e-5, "a percentage of the same volumes"),
    ("the[goa]", "theory_support/*"): (1e-5, 5e-5, "the app adds up 100,000 fixed points where mvtnorm has a formula"),
    ("the[goa]", "theory_prior/*/first"): (1e-5, 5e-5, "the same volumes under a wider prior"),
    ("the[goa]", "theory_prior/*"): (1e-4, 5e-5, "a percentage of the same volumes"),
    ("the[goa]", "theory_ratio/*"): (1e-5, 5e-5, "one of the same volumes over the other"),
    ("sh[tw]", "shake/paired|with_gaps/*"): (1e-6, 1e-4, "lmer() searches the spread between people"),
    ("tables[0-9]*", "joint_pooled/*/tau"): (1e-5, 1e-5, "the same as for tau below: near zero the root widens the gap of a search"),
    ("cfa*", "sem_all_*"): (1e-4, 1e-4, "slopes of the fit at the solution, which magnify where the app stopped"),
    ("cfaw", "sem_add_paths/C|Y/mi"): (1e-4, 1e-4, "the same slopes; only file 29 needs it, where this arrow does nearly what the others do and lavaan has no number of its own"),
    ("fair", "fair_*"): (1e-4, 1e-4, "the same search, in two groups at once"),
    ("grp*", "sem_group_*"): (1e-4, 1e-4, "the same search, in several groups at once"),
    ("p[0-9]*", "tau"): (1e-5, 1e-5, "the search is for tau squared, and near zero the root makes a gap of 1e-10 into 1e-5"),
    ("prof", "profile_shares/*"): (2e-3, 1e-4, "the same search; these percentages are worked out by subtracting, which makes its gap ten times as wide"),
    ("prof", "profile_[!f]*"): (1e-4, 1e-4, "the search moves slowly where groups overlap, and the two sides stop at different digits"),
    ("prof", "profile_fit/*/entropy"): (1e-4, 1e-4, "the same search: how sure the groups are hangs on every person"),
    ("lca", "profile_[!f]*"): (1e-4, 1e-4, "the same search, for questions with a few answers"),
}
# Numbers whose sign nobody can fix: turning an axis round is the same answer. Only these are compared without it.
FREE_SIGN = {}
# Where the app follows another rule than the package does by itself. The reference then follows the app's rule, and
# `plain` keeps what the package says by itself, so that the difference is counted and never mistaken for agreement.
CONVENTIONS = {
    ("wait", "m[12]"): "The median is the first time when half or fewer are left (SPSS); survival takes the middle when exactly half are left for a while.",
    ("ordr", "s[xg]"): "Standard errors come from the expected information (SPSS); ordinal uses the observed one.",
    ("cfa*", "sem_all_*"): "Chi-square multiplies by n - 1 and covariances divide by n (AMOS); lavaan uses the same of the two for both.",
    ("cmap", "hidden_cause/*"): "A missing cause takes one more degree of freedom (Cinelli and Hazlett, 2020); the ends of sensemakr leave that out.",
    ("cfa*", "*_seen/*/cvm*"): "The test of the normal shape divides the spread by n, as every spread on these pages (SmartPLS); nortest divides by n - 1.",
    ("cfa*", "sem_fit/rmsea/ci_*"): "The ends of the interval are solved to the last digit; lavaan stops its search a little earlier.",
    ("cfa*", "sem_fit_all/rmsea_*/model_scaled"): "The interval comes from the scaled chi-square with the degrees of freedom of the model, as the robust interval of lavaan does; its scaled one takes the plain chi-square and multiplies the degrees of freedom.",
    ("cfa*", "sem_test/*"): "Chi-square multiplies by n - 1 (AMOS); lavaan multiplies by n unless told otherwise.",
    ("cfa*", "sem_fit/*"): "Follows from this chi-square.",
    ("efa", "h*"): "The search stops when the shares move by less than .001 (SPSS); psych goes on longer.",
    ("aov", "effect_size/eta_squared/ci_*"): "The interval of eta squared divides by the number of people (Steiger, 2004); effectsize divides by the degrees of freedom.",
    ("chi*", "effect_size/cramer_v/ci_*"): "effectsize searches for the ends of the interval and can stop too early; the reference solves the same definition. The app never lets the upper end fall below the value itself, and shows no interval instead of [0, 0].",
    ("known", "known_tests/*/effect_*"): "effectsize searches for the ends of the interval and can stop too early, and R's own non-central t loses its digits for large effects; the reference solves the same definition.",
    ("*pair*", "effect_size/cohen_dz/ci_*"): "effectsize searches for the ends of the interval and can stop too early; the reference solves the same definition.",
    ("t", "effect_size/cohen_d/ci_*"): "effectsize searches for the ends of the interval and can stop too early; the reference solves the same definition.",
    ("outc", "outcome_tests/*/effect_*"): "effectsize searches for the ends of the interval and can stop too early; the reference solves the same definition.",
    ("cnt", "count_fit/negative_binomial/pearson_df"): "The spread counts as one more number that was estimated; glm.nb() leaves it out of the count.",
    ("wgt", "se"): "People without an answer are a part of the sample that is not looked at (Lumley, 2010); a plain svydesign() drops them.",
    ("wgt", "s[0-9]"): "People without an answer are a part of the sample that is not looked at (Lumley, 2010); a plain svydesign() drops them.",
    ("pls", "pls_cvpat*/[tp]"): "The spread is taken over the errors of all ten divisions and the count is the number of people (SmartPLS); a paired test on the average error of each person says a little less or more.",
    ("wls*", "*_seen/*/cvm*"): "The test of the normal shape divides the spread by n, as every spread on these pages (SmartPLS); nortest divides by n - 1.",
    ("kept*", "sem_fit/rmsea/ci_*"): "The ends of the interval are solved to the last digit; lavaan stops its search a little earlier.",
    ("wls*", "sem_fit/rmsea/ci_*"): "The ends of the interval are solved to the last digit; lavaan stops its search a little earlier.",
    ("pls*", "*_seen/*/cvm*"): "The test of the normal shape divides the spread by n, as every spread on these pages (SmartPLS); nortest divides by n - 1.",
    ("high*", "*_seen/*/cvm*"): "The test of the normal shape divides the spread by n, as every spread on these pages (SmartPLS); nortest divides by n - 1.",
    ("the[oa]", "theory_factors/*/se"): "What stays unexplained is divided by the degrees of freedom, as in every regression of the app; bain divides by the number of people.",
    ("the[goa]", "theory_support/*"): "bain draws its volumes at random; the app and mvtnorm work them out.",
    ("prof", "profile_test/*/p"): "mclustBootstrapLRT() searches once and can miss the best groups, in the file and in its clouds; the reference searches 20 times.",
    ("test*", "test_*/kr20*"): "A question that everybody has right stays one of the questions; psych and SPSS take it out.",
    ("test*", "test_scale/*/ci_*"): "Follows from this reliability.",
    ("offer", "choice_*"): "The errors come from the spread between people, so t and F with the number of people behind them (Hotelling); survival uses the normal and the chi-square curve, which say too much with few people.",
    ("clinks", "pair_differences/*/p"): "The degrees of freedom of a difference are those of Satterthwaite, worked out from the same likelihood; gls counts the two people of a pair as strangers and takes twice as many.",
    ("rep", "mp"): "Mauchly's p follows the published formula; mauchly.test() and car put the number of times into one term where the number of differences belongs (a gap below .00001).",
}

# Differences that are found and understood, and that stay: the reason ends with the decision. They are counted by
# themselves, never as agreement. A number can say how large they may be, and patterns after the reason name the only
# numbers it is about. When one of them is gone the comparison fails until it is taken out of this list.
ANY = math.inf
MEASURES = ("sem_measurement/*", "fornell_larcker/*")
OPEN = {
    ("lca", "31"): (ANY, "51 people answer six questions with five answers each: hardly any two starts end at the same split, and the app finds one that is .2 below the best known. It stays: no groups fit best in this file, and the app says so."),
    ("cfaw", "1"): (7, "15 people and a model with 25 unknowns. With only its measures it has several low points, and the app ends in one where chi-square is 1.3 above the lowest known. The correlations of the axes hang on that: B and C go together by 1.62 and not by .21. It stays: the lowest is no answer either, with a negative variance and three correlations above 1, and the page says that a variance is negative, that B and C are not apart and that the people are few.", *MEASURES),
    ("grp", "6"): (ANY, "Four groups of 8 to 19 people, and 13 numbers to find in each. In the group of 8 the model has several low points; the app ends in one where chi-square is 2.3 above the lowest known, from every place it starts. It stays: the lowest is no answer either, with a negative variance, and the page says that the groups are small and that each of them has an impossible solution. With equal loadings, on which the arrows are compared, both give the same.", "sem_group_steps/pattern/*", "sem_group_changes/loadings/*"),
    ("grp", "9"): (ANY, "Five groups of 12 to 18 people, and 13 numbers to find in each. In the group of 12 the search runs away: one variance goes to minus several hundred and never settles, also in lavaan when it looks at that group by itself. With all groups at once lavaan stops on the way and calls it a solution. It stays: the app says that the groups could not be compared, and gives no numbers.", "sem_group_*"),
    ("cfat", "34"): (ANY, "10 people and a model with 20 unknowns. The fit hardly changes near its lowest point, so the slower search of the app stops a hundred-thousandth beside it: sizes agree to four digits, and errors that count the shape of the answers to about two. Some of the numbers are zero, so no limit in parts of the number can be given. It stays: a finer end would move the last digits of saved results, and the page says that a variance is negative and the people are few."),
    ("shm", "14"): (.1, "8 people are left in one way of trying again. A few of its bootstrap samples are regressions with no single answer. The app tells most of them from the others and counts the rest, the comparison counts none. Without them the app gives the same ends as the comparison. It stays: a repair would move saved intervals, and it needs a file this small. No conclusion changes.", "shake/percentile|no_pull|without|g3/ci_*"),
    ("shn", "14"): (.01, "10 people are left in one way of trying again. A few of its bootstrap samples are regressions with no single answer. The app tells most of them from the others and counts the rest, the comparison counts none. Without them the app gives the same ends as the comparison. It stays: a repair would move saved intervals, and it needs a file this small. No conclusion changes.", "shake/percentile|no_pull/ci_*"),
}


def look_up(rules, case, key):
    """The first rule for this number; a rule may hold * and [0-9]."""
    return next((v for (c, k), v in rules.items() if fnmatch.fnmatchcase(case, c) and fnmatch.fnmatchcase(key, k)), None)


def kind_of(column):
    if column in ("n", "used", "shown", "chosen", "unknowns", "items", "parameters", "first_n"):
        return "count"
    if column == "p" or column.startswith("p_") or column.endswith("_p"):
        return "p"
    if column == "se" or column.startswith(("se_", "boot_se")):
        return "error"
    if column.startswith(("ci_", "boot_low", "boot_high")):
        return "interval"
    return "number"


def allowed(case, key, column):
    kind = kind_of(column)
    loose = look_up(LOOSER, case, key)
    if loose:
        return kind, loose[:2]
    return kind, (SEARCHED if any(fnmatch.fnmatchcase(case, c) for c in SEARCHES) else TOLERANCE)[kind]


def apart(app, reference, limit):
    """None when the two agree, or why they do not."""
    near = lambda a, b: abs(a - b) <= max(limit[0], limit[1] * abs(b))
    if near(app, reference):
        return None
    return "turned round" if near(-app, reference) else "different"


def number(text):
    try:
        return float(text)
    except ValueError:
        return math.nan


def share(files, long, part):
    """The files of one machine out of several: "2/6" is the second of six. The long ones are dealt out first."""
    number, count = map(int, part.split("/"))
    if not 1 <= number <= count: raise ValueError(f"There is no part {part}")
    return sorted(files, key=lambda file: file not in long)[number - 1::count]


def digest(path, how="sha256"):
    return hashlib.new(how, Path(path).read_bytes()).hexdigest()


# Rows and columns that only count: the people, the rounds of a search, the bars and points of a drawing, the groups that are
# tried. Without this the lists would hold thousands of names, and other ones for a file with other people.
COUNTED = re.compile(r"(?<![^|])(row|round|bar|period|cell|step|square|time|groups?|region|cluster|function|factor|fraction|level|)[0-9]+(_[0-9]+)?(?![^|])")


def any_name(name):
    """`*|*|*` says no more than `*`, and `bar7` no more than `bar#`."""
    return re.sub(r"\*(\|\*)+", "*", COUNTED.sub(r"\1#", name))


def rows_of(path):
    with open(path, newline="", encoding="utf-8") as h:
        return list(csv.reader(h))


def read_app(path):
    """{case: {(table, row or its place, column): value}}, the reasons for refusing, and by the same places the row that it is and
    the name of its column in columns.json, such as `sem_paths/*/se` or `pls_quality_boot@ave/*/boot_se`."""
    found, refused, names = defaultdict(dict), {}, defaultdict(dict)
    for _, case, table, place, row, column, value, *kind in rows_of(path):
        if table == "_error":
            refused[case] = row
            continue
        table = table.split("@")[0] if case.startswith(("fair", "cfa")) else table
        found[case][table, row, column] = found[case][table, int(place), column] = number(value)
        if not table.startswith("_"):
            name = kind[0] if kind else f"{table}/{row}/{column}"
            names[case][table, row, column] = names[case][table, int(place), column] = (int(place), name)
    return found, refused, names


def read_reference(path):
    """{case: {key: (value, plain, within)}}, the packages that failed, and keys that were written twice."""
    found, failed, twice = defaultdict(dict), {}, []
    for _, case, key, value, plain, within in rows_of(path)[1:]:
        if key == "_failed":
            failed[case] = plain
        elif key in found[case]:
            twice.append((case, key))
        else:
            found[case][key] = (number(value), number(plain), number(within))
    return found, failed, twice


def groups(expected):
    """What is expected of each file: {file: {case: what}}."""
    out = defaultdict(dict)
    for case, ways in expected["cases"].items():
        for way in ways:
            for file in way["files"]:
                out[file][case] = way
    return out


class Comparison:
    """What one or more files gave: the problems, and what agreed."""

    def __init__(self, quick=None):
        self.problems, self.about, self.furthest = [], {}, {}
        # The files of the quick run and the cases that it leaves out.
        self.quick, self.soon = quick or {"files": [], "slow": []}, defaultdict(set)
        self.same, self.refused = defaultdict(Counter), defaultdict(Counter)
        self.conventions, self.nowhere = Counter(), Counter()
        self.open = Counter()
        self.stopped = defaultdict(Counter)
        # {analysis: {column: how many numbers}}, as named in columns.json, and what stood at each place of a table.
        self.shown, self.compared, self.places = defaultdict(Counter), defaultdict(Counter), defaultdict(lambda: defaultdict(set))

    def wrong(self, why, file="", case="", key="", **more):
        self.problems.append({"why": why, "file": file, "case": case, "key": key, **more})

    def file(self, work, file, place, wanted, sha256):
        """Every number of one made-up file."""
        names = [f"{side}_{file}.{end}" for side in ("app", "ref") for end in ("csv", "json")]
        absent = [name for name in [f"d{file}.csv", *names] if not (work / name).exists()]
        if absent:
            return self.wrong("not run", file, missing=absent)
        data = work / f"d{file}.csv"
        made, used = (json.loads((work / f"{side}_{file}.json").read_text(encoding="utf-8")) for side in ("app", "ref"))
        self.about[file] = {"app": made, "reference": used}
        if digest(data) != sha256:
            self.wrong("another file", file, app=digest(data), reference=sha256)
        if made.get("sha256") != digest(data):
            self.wrong("the app read another file", file, app=made.get("sha256"), reference=digest(data))
        if used.get("md5") != digest(data, "md5"):
            self.wrong("the packages read another file", file, app=digest(data, "md5"), reference=used.get("md5"))
        app, refused, names = read_app(work / f"app_{file}.csv")
        reference, failed, twice = read_reference(work / f"ref_{file}.csv")
        for case, key in twice:
            self.wrong("written twice", file, case, key)
        for case in sorted((set(app) | set(refused) | set(reference) | set(failed)) - set(wanted)):
            self.wrong("nothing is expected here", file, case)
        for case, way in wanted.items():
            if self.can_compare(file, case, way, case in app, refused.get(case), failed.get(case)):
                self.case(file, case, way, place, app[case], reference.get(case, {}), names[case], made.get("analyses", {}).get(case, case))

    def can_compare(self, file, case, way, ran, refused, failed):
        """Did both sides do what is expected of them? A case that the app refuses has no numbers to compare."""
        if failed is not None and not failed.startswith(way.get("failed") or "\0"):
            self.wrong("the package failed", file, case, reference=failed)
        if failed is not None:
            self.stopped[case][failed] += 1
        if way.get("failed") and failed is None:
            self.wrong("the package was expected to fail", file, case)
        if refused is None and "refused" not in way:
            if not ran:
                self.wrong("not run", file, case)
            return ran
        if refused == way.get("refused"):
            self.refused[case][refused] += 1
        else:
            self.wrong("the app refused" if refused else "the app was expected to refuse", file, case, app=refused, reference=way.get("refused"))
        return False

    def case(self, file, case, way, place, mine, reference, names, analysis):
        count, empty, seen = Counter(), [], set()
        for (table, row, column), (at, name) in names.items():
            if row == at:
                self.places[analysis][table.split("@")[0], at, column].add(name)
                self.shown[analysis][name] += math.isfinite(mine[table, row, column])
        for key, (value, plain, within) in reference.items():
            where = place(case, key)
            if where is None:
                self.wrong("no place for this number", file, case, key, reference=value)
                continue
            here = mine.get(tuple(where), math.nan)
            at, name = names.get(tuple(where), (None, None))
            if math.isfinite(here) and math.isfinite(value) and name and (where[0], at, where[2]) not in seen:
                seen.add((where[0], at, where[2]))
                self.compared[analysis][name] += 1
                if file in self.quick["files"] and case not in self.quick["slow"]:
                    self.soon[analysis].add(name)
            if not math.isfinite(here) and math.isfinite(value) and self.waits(case, file, key):
                count[allowed(case, key, where[2])[0]] += 1
                self.open[case, file] += 1
            elif math.isfinite(here) != math.isfinite(value):
                self.wrong("the package has no number" if math.isfinite(here) else "the app has no number", file, case, key, app=here, reference=value)
            elif math.isfinite(value):
                kind, limit = allowed(case, key, where[2]) if math.isnan(within) else ("by chance", (within, 0))
                count[kind] += 1
                self.number(file, case, key, kind, limit, here, value, plain)
            else:
                empty.append(key)
        if (case, file) in OPEN and not self.open[case, file]:
            self.wrong("this difference is gone, take it out of OPEN", file, case)
        if sorted(empty) != sorted(way.get("none", [])):
            self.wrong("no number on both sides", file, case, ", ".join(sorted(set(empty) ^ set(way.get("none", [])))))
        if dict(count) != way.get("numbers", {}):
            self.wrong("other numbers than expected", file, case, app=dict(count), reference=way.get("numbers", {}))
        self.nowhere[case] += len(empty)

    def waits(self, case, file, key):
        """Is this one of the numbers that OPEN names?"""
        return (case, file) in OPEN and any(fnmatch.fnmatchcase(key, k) for k in OPEN[case, file][2:] or "*")

    def number(self, file, case, key, kind, limit, mine, value, plain):
        free = look_up(FREE_SIGN, case, key)
        why = apart(abs(mine), abs(value), limit) if free else apart(mine, value, limit)
        if why and self.waits(case, file, key) and abs(mine - value) <= OPEN[case, file][0] * abs(value):
            self.open[case, file] += 1
            return
        if why:
            return self.wrong(why, file, case, key, app=mine, reference=value, allowed=limit)
        self.same[case][kind] += 1
        gap = abs(mine - value) / max(abs(value), limit[0] / limit[1] if limit[1] else 1)
        if kind != "by chance" and gap >= self.furthest.get((case, kind), (0,))[0]:
            self.furthest[case, kind] = (gap, key, file)
        if math.isfinite(plain) and apart(value, plain, limit):
            if look_up(CONVENTIONS, case, key):
                self.conventions[case] += 1
            else:
                self.wrong("another rule than the package, and nobody says why", file, case, key, app=mine, reference=plain)

    def how(self, analysis, name):
        """Which run compares this column, if one does."""
        return "quick" if name in self.soon[analysis] else "whole" if self.compared[analysis][name] else None

    def columns(self, listed, runs, checks):
        """Is every column that the app showed compared, or named in columns.json as one that is not? And is each that is
        listed as compared by one of these `runs` still there and compared? The whole run also knows which columns hold a
        stored value."""
        kept = stored(checks, self.places)
        for analysis in sorted(set(self.shown) | set(listed)):
            names, shown = listed.get(analysis, {}), {k for k, n in self.shown[analysis].items() if n}
            if "whole" in runs:
                for name in sorted({n for how in ("stored", "nowhere") for n in names.get(how, ())} - shown):
                    self.wrong("columns.json names a column that no table shows any more", case=analysis, key=name)
            for name in sorted(shown | {n for run in runs for n in names.get(run, ())}):
                now, held = self.how(analysis, name), next((h for h in HELD if name in names.get(h, ())), None)
                if held is None and not now:
                    self.wrong("a column without a second source that columns.json does not name", case=analysis, key=name)
                elif held in runs and not now:
                    self.wrong("this column was compared before", case=analysis, key=name)
                elif now in runs and now != held:
                    self.wrong("columns.json is out of date", case=analysis, key=name)
                elif "whole" in runs and not now and (held == "stored") != (name in kept[analysis]):
                    self.wrong("columns.json is wrong about a stored value", case=analysis, key=name)
                if (held == "nowhere" or held == "stored" and analysis in COMPLETE) and not look_up(REASONS, analysis, name):
                    self.wrong("a column without a second source, and nobody says why", case=analysis, key=name)

    def versions(self):
        """What made the numbers. It has to be the same for all files."""
        for name in {k for a in self.about.values() for k in a["app"]} - {"sha256", "file", "people", "analyses"}:
            # A file whose only analysis refuses names no version.
            if len({a["app"].get(name) for a in self.about.values()} - {None}) > 1:
                self.wrong(f"the app changed between the files: {name}")
        packages = defaultdict(set)
        for a in self.about.values():
            for name, version in {"R": a["reference"]["r"], **a["reference"]["packages"]}.items():
                packages[name].add(version)
        for name, found in packages.items():
            if len(found) > 1:
                self.wrong(f"the packages changed between the files: {name}")
        first = next(iter(self.about.values()), {"app": {}})["app"]
        return {k: v for k, v in first.items() if k not in ("sha256", "file", "people", "analyses")}, {k: " or ".join(sorted(v)) for k, v in sorted(packages.items())}


def rules_of(case):
    return sorted({w for (c, _), w in CONVENTIONS.items() if fnmatch.fnmatchcase(case, c)})


def stored(checks, places):
    """{analysis: the columns that a value of checks.json stands in}. Those values name a row by its place, which says
    nothing where another file has another row there."""
    out = defaultdict(set)
    for c in checks:
        for v in c["values"]:
            names = places[c["analysis"]].get((v["table"].split(":")[0], v["row"], v["col"]), ())
            if len(names) == 1:
                out[c["analysis"]] |= names
    return out


def columns_of(found, checks):
    """What columns.json has to say after this comparison."""
    held, out = stored(checks, found.places), {}
    for analysis, shown in sorted(found.shown.items()):
        out[analysis] = {how: [] for how in HELD}
        for name in sorted(k for k, n in shown.items() if n):
            out[analysis][found.how(analysis, name) or ("stored" if name in held[analysis] else "nowhere")].append(name)
    return out


def reason_table():
    return ["| Analysis | Column | Why nothing stands beside it |", "|---|---|---|"] + [f"| `{a}` | `{c}` | {why} |" for (a, c), why in REASONS.items()]


def written(text, mark, lines=None):
    """The part of a page between <!-- mark --> and <!-- /mark -->, or the page with other lines in that place."""
    before, rest = text.split(f"<!-- {mark} -->\n")
    now, after = rest.split(f"\n<!-- /{mark} -->")
    return now.split("\n") if lines is None else f"{before}<!-- {mark} -->\n" + "\n".join(lines) + f"\n<!-- /{mark} -->{after}"


def check(work, place, expected, files=None, cases=None, columns=None, quick=None, checks=None):
    """The whole comparison as one dictionary. It passed only when `problems` is empty."""
    return compare(work, place, expected, files, cases, columns, quick, checks)[0]


def compare(work, place, expected, files=None, cases=None, columns=None, quick=None, checks=None):
    wanted, found = groups(expected), Comparison(quick)
    # Some of the files need not show every column.
    runs = ("quick", "whole") if files is None and cases is None else ("quick",) if quick and files == quick["files"] else ()
    files = [str(f) for f in (files if files is not None else expected["files"])]
    if not files:
        found.wrong("no file was asked for")
    for file in files:
        if file not in expected["files"]:
            found.wrong("nothing is expected of this file", file)
            continue
        want = {c: w for c, w in wanted[file].items() if cases is None or c in cases}
        found.file(Path(work), file, place, want, expected["files"][file]["sha256"])
    app, packages = found.versions()
    if columns is not None:
        found.columns(columns, runs, json.loads(CHECKS.read_text(encoding="utf-8")) if checks is None else checks)
    left = {a: sorted(k for k, n in shown.items() if n and not found.compared[a][k]) for a, shown in sorted(found.shown.items())}
    return {
        "passed": not found.problems,
        "files": {f: expected["files"].get(f, {}) for f in files},
        "app": app,
        "packages": packages,
        "numbers": sum(sum(k.values()) for k in found.same.values()),
        "same": {c: dict(k) for c, k in sorted(found.same.items())},
        "refused_as_expected": {c: dict(k) for c, k in sorted(found.refused.items())},
        "the_package_stopped_as_expected": {c: dict(k) for c, k in sorted(found.stopped.items())},
        "no_number_on_both_sides_as_expected": {c: n for c, n in sorted(found.nowhere.items()) if n},
        "follows_another_rule_on_purpose": {c: {"numbers": n, "why": rules_of(c)} for c, n in sorted(found.conventions.items())},
        "differences_that_stay": {f"{c} {f}": {"numbers": n, "why": OPEN[c, f][1]} for (c, f), n in sorted(found.open.items())},
        "furthest_apart": {f"{c} {k}": {"relative": g[0], "key": g[1], "file": g[2]} for (c, k), g in sorted(found.furthest.items())},
        "shown_but_not_compared": {a: names for a, names in left.items() if names},
        "shown_and_compared_only_by_the_whole_run": {a: names for a, k in left.items() if (names := sorted(set(k) & set((columns or {}).get(a, {}).get("whole", ()))))} if "whole" not in runs else {},
        "numbers_shown_and_compared": {a: [sum(shown.values()), sum(found.compared[a].values())] for a, shown in sorted(found.shown.items())},
        "problems": found.problems,
    }, found


def expect(work, place, files, seeds, quick=None):
    """What `work` holds, written as what has to be there from now on, and the comparison with it. A difference is never written
    down as expected."""
    work = Path(work)
    out = {"files": {}, "cases": {}}
    ways = defaultdict(list)
    for file in map(str, files):
        app, refused, _ = read_app(work / f"app_{file}.csv")
        reference, failed, _ = read_reference(work / f"ref_{file}.csv")
        about = json.loads((work / f"app_{file}.json").read_text(encoding="utf-8"))
        out["files"][file] = {"sha256": digest(work / f"d{file}.csv"), "people": about["people"], "seed": seeds.get(file)}
        for case in sorted(set(app) | set(refused) | set(reference) | set(failed)):
            way = {}
            if case in failed:
                way["failed"] = failed[case]
            if case in refused:
                way["refused"] = refused[case]
            else:
                count, none = Counter(), []
                for key, (value, _, within) in reference.get(case, {}).items():
                    where = place(case, key)
                    if where is None:
                        continue
                    if math.isfinite(value):
                        count["by chance" if math.isfinite(within) else kind_of(where[2])] += 1
                    elif not math.isfinite(app[case].get(tuple(where), math.nan)):
                        none.append(key)
                way["numbers"] = dict(count)
                if none:
                    way["none"] = sorted(none)
            old = next((w for w in ways[case] if {k: v for k, v in w.items() if k != "files"} == way), None)
            if old:
                old["files"].append(file)
            else:
                ways[case].append({"files": [file], **way})
    out["cases"] = dict(sorted(ways.items()))
    return out, compare(work, place, out, quick=quick)[1]


def write(what, path=EXPECTED):
    text = json.dumps(what, ensure_ascii=False, indent=1)
    # One line for each file and each way, so that a change can be read in a review.
    text = re.sub(r"\{\n\s+([^{}\[\]]*?)\n\s+\}", lambda m: "{" + re.sub(r"\n\s+", " ", m.group(1)) + "}", text)
    text = re.sub(r"\[\n\s+([^{}\[\]]*?)\n\s+\]", lambda m: "[" + re.sub(r"\n\s+", " ", m.group(1)) + "]", text)
    Path(path).write_text(text + "\n", encoding="utf-8")


def tell(found):
    print("The same:", found["numbers"], {c: sum(k.values()) for c, k in found["same"].items()})
    print("The app refused, as expected:", found["refused_as_expected"])
    print("The package stopped, as expected:", found["the_package_stopped_as_expected"])
    print("No number on both sides, as expected:", found["no_number_on_both_sides_as_expected"])
    for case, rule in found["follows_another_rule_on_purpose"].items():
        print("Another rule on purpose:", case, rule["numbers"], "numbers.", *rule["why"])
    for where, left in found["differences_that_stay"].items():
        print("DIFFERENT, and it stays:", where, left["numbers"], "numbers.", left["why"])
    late = {a: len(names) for a, names in found["shown_and_compared_only_by_the_whole_run"].items()}
    if late:
        print("Columns that columns.json calls compared by the whole run, which this run cannot tell (named in summary.json):", late)
    for p in found["problems"][:200]:
        print("PROBLEM", p["why"], "| file", p["file"], p["case"], p["key"], {k: v for k, v in p.items() if k not in ("why", "file", "case", "key")})
    print("PASSED" if found["passed"] else f"FAILED: {len(found['problems'])} problems")
