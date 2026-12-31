"""Compares the app with established R packages on made-up files that differ in size, gaps, groups and rounding.

Needs a built bridge (`cargo build -p preview_bridge`), numpy and R with packages that the app itself never uses.
From the system (apt, r-cran-...): car, MASS, sandwich, survival, psych, lavaan, semTools, lme4, lmerTest, emmeans,
ordinal, nnet, survey, metafor, mclust, cluster, coin, lmtest, nlme, numDeriv, effectsize, performance, pROC, vcd,
mvtnorm, GPArotation, mice, nortest, jsonlite. From conda-forge (r-...): plspm, poLCA, bain, sensemakr; put their folder into R_LIBS.

  python scripts/compare_with_r/compare.py quick WORK   one file of each shape, about three minutes; use it after any change to the numbers
  python scripts/compare_with_r/compare.py all WORK     every file, more than an hour with two jobs
  python scripts/compare_with_r/compare.py run WORK [FILE ...]     only makes the files and runs both sides
  python scripts/compare_with_r/compare.py run WORK --part 2/6     the same for one share of the files; `check` then needs all shares in one folder
  python scripts/compare_with_r/compare.py check WORK [quick]      only compares what is there
  python scripts/compare_with_r/compare.py expect WORK             writes expected.json, columns.json and the lists in the matrix again,
                                                                   after a change on purpose

`check` ends with an error unless every number that `expected.json` asks for is there and agrees, and writes
WORK/summary.json for other programs. The rules of the comparison are in gate.py, its tests in test_gate.py
(`python -m unittest scripts/compare_with_r/test_gate.py`). COMPARE_JOBS is how many programs run at once (2).

See docs/VERIFICATION-MATRIX.md for the result and for where the app differs on purpose.
"""
import csv, json, os, platform, re, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gate, more_files

JOBS = int(os.environ.get("COMPARE_JOBS", "2"))
# Questionnaires by their seed, files of other shapes by their name, published studies, and their correlation tables.
FILES = [str(s) for s in range(40)] + more_files.FILES + ["published", "tables"]
# One questionnaire without what takes longest, and one file of every other shape.
QUICK = {"files": ["12", "test1", "scale1", "rank1", "pair1", "offer1", "period1", "couple1", "published", "tables", "order1", "title1", "again1", "made1"], "slow": ["miss", "missg"]}
# The questionnaires whose samples of people are drawn as well. They take many times as long as the others.
LONG = [str(s) for s in range(40) if s % 8 == 1 or s == 20]
BRIDGE = HERE.parents[1] / "src-tauri/target/debug/preview_bridge"
PORT = int(os.environ.get("COMPARE_PORT", "14900"))


def call(cmd, **args):
    body = json.dumps({"cmd": cmd, "args": args}).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}/rpc", body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=900) as r:
        reply = json.load(r)
    if not reply["ok"]:
        raise RuntimeError(reply["error"] if isinstance(reply["error"], str) else json.dumps(reply["error"], ensure_ascii=False))
    return reply["data"]


def start(work):
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(PORT), "THESIS_STUDIO_DB_PATH": str(work / f"app{PORT}.sqlite")}
    bridge = subprocess.Popen([BRIDGE], env=env, stdout=subprocess.DEVNULL)
    for _ in range(100):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=1)
            return bridge
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("The bridge did not start.")


class Data:
    def __init__(self, path):
        d = call("open_dataset", path=str(path))
        self.raw = d
        s = d.get("summary", d)
        self.token, self.sha256, self.people = s["token"], s["sha256"], s["rows"]
        self.cols = s["columns"]
        self.key = {c["name"]: c["key"] for c in self.cols}

    def request(self, analysis, **kw):
        """Column names are written as @name anywhere in the request; @name=2 keeps the =2."""
        def fix(x):
            if isinstance(x, str) and x.startswith("@"):
                if x[1:] in self.key:
                    return self.key[x[1:]]
                name, eq, rest = x[1:].partition("=")
                return self.key[name] + eq + rest
            if isinstance(x, list):
                return [fix(i) for i in x]
            if isinstance(x, dict):
                return {k: fix(v) for k, v in x.items()}
            return x
        return {"token": self.token, "analysis": analysis, **fix(kw)}

    def run(self, analysis, **kw):
        return call("run_data_analysis", request=self.request(analysis, **kw))


ID = re.compile(r"[A-Z][0-9]+[a-z]?(=.*)?$")


def label(l, names=None):
    """The person's own names in place of the short ids: `usual|all|without|V5` becomes `usual|all|without|x2`."""
    names, parts = list(names or l["names"]), l["key"].split("|")
    ids = [bool(ID.match(p.lstrip("~"))) for p in parts]
    if sum(ids) != len(names): return "|".join(names) or l["key"]
    return "|".join("~" * p.startswith("~") + names.pop(0) if own else p for p, own in zip(parts, ids))


def flat(result, made=()):
    """[(table, row, col, value, name)] with the person's own names, and the notes as table _note. The last one names the
    column of the page for columns.json: a star stands for every name that belongs to the file, so that it is the same in
    all files. The axes in `made` are made of axes, which the app works out in another way, so they are told apart."""
    out = []
    any_name = lambda l: gate.any_name(label(l, ["made" if n in made else "*" for n in l["names"]]))
    for t in result["tables"] + result.get("printout", []):
        columns, about = [(label(c), any_name(c)) for c in t["columns"]], any_name(t["subject"]) if t["subject"] else "*"
        table = t["id"] + (f"@{about}" if about != "*" else "")
        for i, r in enumerate(t["rows"]):
            row, any_row = label(r["label"]), any_name(r["label"])
            for (c, any_column), v in zip(columns, r["cells"]):
                out.append((t["id"] + ("@" + label(t["subject"]) if t["subject"] else ""), i, row, c, v, f"{table}/{any_row}/{any_column}"))
    for n in result["notes"]:
        out.append(("_note", 0, n["code"], "value", n["detail"]["key"] if n.get("detail") else "", ""))
    out.append(("_n", 0, "rows_used", "value", result["rowsUsed"], ""))
    return out



def make(seed, path):
    r = np.random.default_rng(seed); n = int(r.choice([24, 40, 75, 150, 320]))
    kg = int(r.integers(3, 6)); pr = r.dirichlet(np.ones(kg) * 4)
    g3 = np.concatenate([np.repeat(np.arange(kg), 4), r.choice(kg, n, p=pr)])[:max(n, 4 * kg)]; n = len(g3); r.shuffle(g3)
    g2 = (r.random(n) < r.uniform(.25, .6)).astype(int); g2[:5] = 0; g2[5:10] = 1
    f = r.normal(size=n)
    x1 = f * .6 + r.normal(size=n); x2 = f * .5 + r.normal(size=n) * 1.3; x3 = r.normal(size=n)
    het = .6 + .5 * g3 / kg + .4 * g2
    y = 10 + .5 * x1 + .4 * x2 + .5 * g2 + .3 * g3 + r.normal(size=n) * het
    dp = int(r.integers(0, 3))
    it = [np.clip(np.round(3 + .8 * f + r.normal(size=n) * r.uniform(.7, 1.3)), 1, 5).astype(int) for _ in range(6)]
    b = (r.random(n) < 1 / (1 + np.exp(-(.8 * x1 + .4 * g2 - .3)))).astype(int)
    cnt = r.negative_binomial(2, 2 / (2 + np.exp(.6 + .3 * x1 + .2 * g2)))
    exposure = np.round(r.uniform(1, 10, n), 1)
    t = np.maximum(1, np.round(r.exponential(np.exp(2.3 - .5 * x1 - .3 * g2)) )).astype(int)
    ev = (r.random(n) < .7).astype(int)
    z = .7 * x1 + .4 * x2 + r.logistic(size=n); o = np.digitize(z, np.quantile(z, [.35, .7]))
    cols = dict(g2=np.array(["aa", "bb"])[g2], g3=np.array(["ka", "kb", "kc", "kd", "ke"])[g3], y=np.round(y, dp), x1=np.round(x1, 2), x2=np.round(x2, 1), x3=np.round(x3, 3),
        **{f"i{k+1}": it[k] for k in range(6)}, b=np.array(["no", "yes"])[b], cnt=cnt, expo=exposure, time=t, ev=np.array(["left", "seen"])[ev], o=np.array(["o1", "o2", "o3"])[o],
        w=np.round(r.uniform(.4, 3, n), 2), place=np.array([f"p{i:02d}" for i in range(12)])[r.integers(0, 12, n)])
    miss = r.choice([0, .04, .12])
    names = list(cols); rows = []
    for i in range(n):
        rows.append(["" if (r.random() < miss) else str(cols[c][i]) for c in names])
    with open(path, "w", newline="") as h: csv.writer(h).writerows([names] + rows)


def V(*a): return ["@" + x for x in a]
def cases(s, d):
    I = V("i1","i2","i3","i4","i5","i6")
    c = dict(
      t=("compare_groups", dict(outcome="@y", group="@g2")),
      aov=("compare_groups", dict(outcome="@y", group="@g3", scheffe=True)),
      mw=("compare_groups", dict(outcome="@i1", group="@g2", ranks=True)),
      kw=("compare_groups", dict(outcome="@i1", group="@g3", ranks=True)),
      paired=("repeated", dict(variables=V("x1","x2"))),
      wil=("repeated", dict(variables=V("i1","i2"), ranks=True)),
      rep=("repeated", dict(variables=V("x1","x2","x3","y"))),
      fried=("repeated", dict(variables=V("i1","i2","i3","i4"), ranks=True)),
      chi=("association", dict(outcome="@o", group="@g3")),
      chi2=("association", dict(outcome="@b", group="@g2")),
      pear=("correlation", dict(variables=V("y","x1","x2"))),
      spear=("correlation", dict(variables=V("i1","i2","y"), method="spearman", completeRows=True)),
      kend=("correlation", dict(variables=V("i1","y","x2"), method="kendall")),
      reg=("regression", dict(outcome="@y", variables=V("x1","x2","g3"))),
      hc3=("regression", dict(outcome="@y", variables=V("x1","g2","x3","g3"), robust=True)),
      alpha=("reliability", dict(variables=I)),
      mod=("moderation", dict(outcome="@y", variables=V("x3"), robust=bool(s % 2), model=dict(focal="@x1", moderator="@x2", mediators=[]))),
      med=("mediation", dict(outcome="@y", variables=V("x3"), robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2","i1"), serial=False), details=dict(contrasts=True))),
      logit=("logistic", dict(outcome="@b", event="yes", variables=V("x1","x2","g3"))),
      two=("factorial", dict(outcome="@y", group="@g3", second="@g2")),
      anc=("factorial", dict(outcome="@y", group="@g3", variables=V("x1","x2"), robust=bool(s % 2))),
      efa=("find_factors", dict(variables=I, factoring=dict(count=2, extraction="axis", rotation=["varimax","promax","oblimin","none"][s % 4]))),
      nested=("nested", dict(outcome="@y", group="@place", variables=V("x1","g2"))),
      mixd=("mixed_design", dict(group="@g3", variables=V("x1","x2","x3"))),
      blocks=("blocks", dict(outcome="@y", variables=V("x1","g3","x2"), robust=bool(s % 2), more=dict(steps=[1,2,2]))),
      part=("partial", dict(variables=V("y","x1","i1"), method=["pearson","spearman"][s % 2], further=dict(others=V("x2","g3")))),
      ordr=("many_answers", dict(outcome="@o", variables=V("x1","g2"), more=dict(task="ordered", order="ORDER"))),
      nom=("many_answers", dict(outcome="@o", variables=V("x1","g2"), more=dict(task="unordered", order="ORDER"))),
      cnt=("counts", dict(outcome="@cnt", variables=V("x1","g2"), further=dict(others=V("expo")))),
      wait=("waiting", dict(outcome="@time", group="@g2", event="seen", variables=V("x1"), further=dict(others=V("ev")))),
      wgt=("weighted", dict(variables=V("y"), group="@g3", more=dict(task="column"), further=dict(others=V("w")))),
      cfa=("sem", dict(structure=dict(constructs=[dict(name="A", items=I[:3]), dict(name="B", items=I[3:])], paths=[[0,1]]))),
      icc=("raters", dict(variables=I[:4], rating=dict(task="amounts"))),
      kap=("raters", dict(variables=I[:2], rating=dict(task=["names","ordered"][s % 2]))),
      grow=("growth", dict(variables=V("x1","x2","y"), further=dict(times=[0,1,3], others=V("g2")))),
      outc=("outcomes", dict(group="@g2", variables=V("y","x1","x2"))),
      omega=("steadiness", dict(variables=I, more=dict(task="once"))),
      imp=("importance", dict(outcome="@y", variables=V("x1","x2","x3"))),
      known=("known_number", dict(variables=V("y","x1"), more=dict(task="mean", number=9))),
      desc=("descriptives", dict(variables=V("y"), details=dict(shape=True))),
      chk=("checkup", dict(outcome="@y", variables=V("x1","x2"))),
      cmap=("cause_map", dict(outcome="@y", variables=V("x2"), map=dict(nodes=[dict(name="@x1"), dict(name="@y"), dict(name="@x2")], arrows=[[0,1],[2,0],[2,1]], focal=0, outcome=1, held=[2]))),
      agr=("agreement", dict(outcome="@y", model=dict(focal="@x1", moderator="@x2"))),
      amap=("answer_map", dict(outcome="@o", group="@g3")),
      miss=("missing_answers", dict(outcome="@y", variables=V("x1","x2"), further=dict(others=V("x3")))),
      missg=("missing_answers", dict(outcome="@y", variables=V("x1","g2"), further=dict(others=V("x2")))),
      wleft=("who_missing", dict(variables=V("x1","y","i1","g3","g2"), more=dict(task="left"), further=dict(others=V("cnt")))),
      wlate=("who_missing", dict(variables=V("y","i2","g3","b"), group="@time", more=dict(task="late"))),
      wask=("who_missing", dict(more=dict(task="asked", shares=known(s, d, "g3", 340, 40, 30) + known(s, d, "g2", 700, 90, 50)), further=dict(others=V("g3","g2")))),
      wpop=("who_missing", dict(more=dict(task="population", shares=known(s, d, "g3", 10, 5, 4, True)), further=dict(others=V("g3")))),
      mano=("manova", dict(group="@g3", variables=V("y","x1","x2"))),
      manl=("manova", dict(group="@g2", variables=I[:4])),
      manc=("manova", dict(group="@g3", variables=V("i5","y","i6"), further=dict(others=V("g2","x1","x3")))),
      bias=("method_bias", dict(variables=[], structure=dict(constructs=[dict(name="A", items=I[:3]), dict(name="B", items=I[3:])] + ([dict(name="X", items=V("x1","x2")), dict(name="Y", items=V("y"))] if s % 2 else []), paths=[]))),
      fair=("fairness", dict(group="@g2", structure=dict(constructs=[dict(name="A", items=I[:3]), dict(name="B", items=I[3:])], paths=[]))),
    )
    return c | later_cases(s, d)


def known(s, d, column, first, step, nobody, share=False):
    """How many people of each group were asked, or their share of a population. In every other file there is a group with
    nobody in the file. The same numbers as known_of() in reference_missing.R."""
    codes = [a["value"] for _, a in sorted((a["text"], a) for a in next(c for c in d.cols if c["name"] == column)["answers"])]
    rows = [dict(value=c, percent=first + step * i) for i, c in enumerate(codes)] + ([dict(nobody=True, percent=nobody)] if s % 2 else [])
    whole = sum(r["percent"] for r in rows) if share else 100
    return [dict(column="@" + column, **r | dict(percent=100 * r["percent"] / whole)) for r in rows]


def later_cases(s, d):
    """The analyses that were compared later, mostly by their own table, row and column (see `place`)."""
    I = V("i1","i2","i3","i4","i5","i6")
    ka, kb, kc = ("@g3=%g" % code(d, "g3", x) for x in ("ka", "kb", "kc"))
    S = dict(constructs=[dict(name="A", items=I[:3]), dict(name="B", items=I[3:]), dict(name="C", items=V("x1","x2"), formative=True), dict(name="Y", items=V("y"))], paths=[[0,1],[0,3],[1,3],[2,3]])
    # An axis made of A and B, which make it up in every other file.
    H = dict(constructs=S["constructs"] + [dict(name="H", items=[], parts=[0,1], formative=s % 2 == 1)], paths=[[2,4],[4,3],[2,3]])
    # In the covariance model an axis has two items, two have a single one, one has no arrow, and two errors go together.
    W = dict(constructs=[dict(name="A", items=I[:3]), dict(name="B", items=I[3:]), dict(name="C", items=V("x1","x2")), dict(name="D", items=V("x3")), dict(name="Y", items=V("y"))], paths=[[0,1],[1,4],[3,4]], errors=[["@i1", "@i4"]])
    # Two axes side by side between a cause and a result, without and with what is left unexplained in both going together.
    T = dict(constructs=[*W["constructs"][:2], dict(name="C", items=V("x1")), dict(name="D", items=V("x2"))], paths=[[0,2],[0,3],[0,1],[2,1],[3,1]])
    high = lambda c, *marks: dict(column=c, marks=list(marks))
    claim = lambda t, place=None, sign=None: dict(target=t, **({"place": place} if place else {}), **({} if sign is None else {"sign": sign}))
    c = dict(
      cfaw=("sem", dict(structure=W)),
      cfau=("sem", dict(structure=T)),
      cfat=("sem", dict(structure=T | dict(rests=[[2,3]]))),
      # The same three models with everybody who answered at least one item.
      kept=("sem", dict(structure=dict(constructs=S["constructs"][:2], paths=[[0,1]]), details=dict(everyone=True))),
      keptw=("sem", dict(structure=W, details=dict(everyone=True))),
      keptt=("sem", dict(structure=T | dict(rests=[[2,3]]), details=dict(everyone=True))),
      # Whether an arrow differs between up to five groups, and between two.
      grp=("sem", dict(group="@g3", structure=dict(constructs=S["constructs"][:2], paths=[[0,1]]))),
      grpt=("sem", dict(group="@g2", structure=T | dict(rests=[[2,3]]))),
      pls=("pls", dict(variables=[], structure=S)),
      high=("pls", dict(variables=[], structure=H)),
      medf=("mediation", dict(outcome="@y", robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2","i1"), moderator="@x3", moderates=["first"]))),
      medl=("mediation", dict(outcome="@y", variables=V("g3"), robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2"), moderator="@x3", moderates=["last"]))),
      medg=("mediation", dict(outcome="@y", variables=V("x3"), robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2"), moderator="@g2", moderates=["first","last","direct"]))),
      meda=("mediation", dict(outcome="@y", robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2"), moderator="@x3", moderates=["first","last","direct"]), details=dict(aroundMean=True))),
      plsm=("pls", dict(variables=[], structure=S | dict(moderations=[[0,1,3],[0,2,3]]))),
      predict=("prediction", dict(outcome="@y", variables=V("x1","x2","g3"))),
      shk=("shake", dict(outcome="@y", variables=V("x1","x2","g3"), shake=dict(base="regression", focal=V("x1"), debated=V("x2"), reason="r"))),
      shg=("shake", dict(outcome="@y", group="@g2", shake=dict(base="compare_groups", reason="r"))),
      shc=("shake", dict(variables=V("y","x1"), method="kendall", shake=dict(base="correlation", focal=V("y","x1"), reason="r"))),
      sht=("shake", dict(variables=V("x1","x2"), shake=dict(base="repeated", reason="r"))),
      shw=("shake", dict(variables=V("i1","i2"), ranks=True, shake=dict(base="repeated", reason="r"))),
      shm=("shake", dict(outcome="@y", variables=V("x3","g3"), robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2","i1"), serial=False), shake=dict(base="mediation", focal=V("x1","x2","y"), debated=V("g3"), reason="r"))),
      shn=("shake", dict(outcome="@y", variables=V("x3"), robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2","i1"), serial=True), details=dict(corrected=True), shake=dict(base="mediation", focal=[], reason="r"))),
      turn=("turning", dict(outcome="@y", variables=V("x2"), model=dict(focal="@x1"))),
      # In x1, x2 and y people do not differ in their lines. In the items they do.
      gro2=("growth", dict(variables=V("i1","i2","i3"), further=dict(times=[0,1,3], others=V("g2")))),
      ask=("ask", dict(outcome="@y", variables=V("x1","x2","g3"), question=dict(factor="@x1", **{"from": 0, "to": 1}))),
      read=("readers", dict(variables=V("i1"), further=dict(others=V("i2")))),
      ticks=("many_choices", dict(group="@g3", variables=V("i1","i2","i3"), more=dict(task="ticks", accepted=["4","5"]))),
      must=("must_have", dict(outcome="@y", variables=V("x1","i1"))),
      clu=("clusters", dict(variables=V("x1","x2","y"))),
      prof=("profiles", dict(variables=V("x1","x2","x3"), further=dict(count=2, others=V("g2","y")))),
      lca=("profiles", dict(variables=I, further=dict(count=2))),
      rec=("recipes", dict(outcome="@y", variables=V("x1","x2","g2"), more=dict(task="high", expected=V("x1","x2"), cut=0.7, least=1,
        sets=[high("@y", 8, 10.5, 13), high("@x1", -1, .03, 1), high("@x2", -1, .03, 1), dict(column="@g2", member=code(d, "g2", "bb"))]))),
      theo=("theories", dict(outcome="@y", variables=V("x1","x2","x3"), theories=[
        dict(name="a", tiedEqual=True, claims=[claim("@x1", 1, 1), claim("@x2", 2, 1)]), dict(name="b", tiedEqual=True, claims=[claim("@x1", sign=0), claim("@x2", sign=1)])])),
      thea=("theories", dict(outcome="@y", variables=V("x1","x2","x3"), theories=[
        dict(name="a", tiedEqual=True, claims=[claim("@x1", sign=1), claim("@x2", sign=1)]), dict(name="b", tiedEqual=True, claims=[claim("@x2", sign=1), claim("@x3", sign=1)])])),
      theg=("theories", dict(outcome="@y", group="@g3", theories=[
        dict(name="a", tiedEqual=True, claims=[claim(ka, 2), claim(kb, 1)]), dict(name="b", tiedEqual=True, claims=[claim(ka, 1), claim(kb, 1), claim(kc, 2)])])),
    )
    c |= other_ways(s, d)
    # The same request again, for what the samples of people say. It takes the packages long, so only some files have it.
    if str(s) in LONG: c |= {k + "b": c[k] for k in ("medf", "medl", "medg", "meda")} | dict(cfab=("sem", dict(structure=dict(constructs=S["constructs"][:2], paths=[[0,1]]))), cfawb=c["cfaw"], cfatb=c["cfat"], plsb=c["pls"], highb=c["high"], plsmb=c["plsm"], plsg=("pls", dict(variables=[], structure=S, group="@g2")))
    return c


def other_ways(s, d):
    """Analyses that were compared already, asked in the way that brings up their other tables."""
    shares = []
    for name, first in (("g2", 3), ("g3", 2)):
        there = sorted(l["text"] for l in next(c for c in d.cols if c["name"] == name)["answers"]); parts = [first + i for i in range(len(there))]
        shares += [dict(column="@" + name, value=code(d, name, x), percent=100 * p / sum(parts)) for x, p in zip(there, parts)]
    return dict(
      # Three judges and not two; experts; the same people twice.
      jud3=("raters", dict(variables=V("i1","i2","i3"), rating=dict(task=["names","ordered"][s % 2]))),
      exp=("raters", dict(variables=V("i1","i2","i3","i4"), rating=dict(task="experts", accepted=["4","5"]))),
      twi=("steadiness", dict(variables=V("i1","i2"), more=dict(task="twice"))),
      # A category of several groups, whose groups are tested together and in pairs.
      wai3=("waiting", dict(outcome="@time", group="@g3", event="seen", variables=V("x1"), further=dict(others=V("ev")))),
      # Several results beside three to five groups, and beside a number.
      out3=("outcomes", dict(group="@g3", variables=V("y","x1","x2"))),
      outn=("outcomes", dict(group="@x3", variables=V("y","x1","x2","i1"))),
      nes3=("nested", dict(outcome="@y", group="@place", variables=V("x1","g3"))),
      # The same places with errors that take each of them as one piece.
      nesp=("nested", dict(outcome="@y", group="@place", variables=V("x1","g3"), robust=True)),
      gro3=("growth", dict(variables=V("i1","i2","i3"), further=dict(times=[0,1,3], others=V("g3")))),
      # Weights from what is known about the population; a share beside a known one; two columns that go together.
      rake=("weighted", dict(variables=V("y","b"), more=dict(task="shares", shares=shares), further=dict(others=V("g2","g3")))),
      share=("known_number", dict(outcome="@b", event=code(d, "b", "yes"), variables=[], more=dict(task="share", number=40))),
      map2=("answer_map", dict(outcome="@i1", group="@i2")),
      # A map without some arrows says what the answers should not show.
      cgap=("cause_map", dict(outcome="@y", variables=V("g3"), map=dict(nodes=[dict(name="@x1"), dict(name="@y"), dict(name="@x2"), dict(name="@g3")], arrows=[[0,1],[2,0],[3,1]], focal=0, outcome=1, held=[3], claims=[[2,1,0,3],[3,0,2],[2,3]]))),
    )


def code(d, name, text):
    col = next(c for c in d.cols if c["name"] == name)
    return next(l["value"] for l in col["answers"] if l["text"] == text)


def about(file, sha256, people, result, analyses):
    """What made the numbers of a file, for the summary, and the analysis that each case is."""
    return dict(file=file, sha256=sha256, people=people, analyses=analyses, app=result.get("appVersion"), rules=result.get("engine"), r=result.get("rVersion"), python=platform.python_version(), numpy=np.__version__)


def name_of(analysis, kw):
    """The analysis under whose name columns.json keeps the columns. The model of ordered answers is another calculation
    with tables of the same names, and the comparison of groups has tables of its own beside the model of everybody."""
    if analysis == "sem" and kw.get("group"): return "sem groups"
    return next((f"{analysis} {way}" for way in ("ordered", "everyone") if kw.get("details", {}).get(way)), analysis)


def ask(d, name, analysis, kw):
    """The rows of one analysis, or its reason for refusing."""
    if isinstance(kw.get("event"), str): kw["event"] = code(d, "b" if analysis == "logistic" else "ev", kw["event"])
    if kw.get("more", {}).get("order"): kw["more"]["order"] = [code(d, "o", x) for x in ("o1", "o2", "o3")]
    try:
        result = d.run(analysis, **kw)
    except RuntimeError as e:
        return [("_error", 0, str(e)[:300], "value", None, "")], {}
    rows = flat(result, {c["name"] for c in (kw.get("structure") or {}).get("constructs", []) if c.get("parts")})
    # The model of everybody that stands before the groups is the one of the cases `cfa` and `cfat`
    # (paths_between_groups_tests.rs holds that no number of it changes), so only the comparison itself is written.
    if name_of(analysis, kw) == "sem groups": rows = [row for row in rows if row[0].startswith(("sem_group_", "_"))]
    return rows, result


def prepare(work, file):
    """Makes one file, and gives back its data, its requests and the script of the packages."""
    path = work / f"d{file}.csv"
    if file not in more_files.FILES:
        make(int(file), path)
        d = Data(path)
        return d, cases(int(file), d), "reference.R"
    more_files.make(file, path)
    d = Data(path)
    how = more_files.preparation(file)
    if how: d.token = call("prepare_dataset", token=d.token, preparation=how)["token"]
    return d, more_files.cases(file, lambda column, text: code(d, column, text), list(d.key)), "reference_files.R"


def run(work, files, slow=()):
    work.mkdir(parents=True, exist_ok=True)
    unknown = set(files) - set(FILES)
    if unknown: sys.exit(f"No such file: {', '.join(sorted(unknown))}")
    bridge = start(work)
    try:
        for file in files:
            if file in ("published", "tables"):
                (published if file == "published" else tables)(work)
                continue
            d, asked, script = prepare(work, file)
            with ThreadPoolExecutor(JOBS) as jobs:
                reference = jobs.submit(subprocess.run, ["Rscript", HERE / script, file, work, *slow], check=True)
                answers = {n: jobs.submit(ask, d, n, *c) for n, c in asked.items() if n not in slow}
                got = {n: f.result() for n, f in answers.items()}
                reference.result()
            with open(work / f"app_{file}.csv", "w", newline="", encoding="utf-8") as h:
                for name, (rows, _) in got.items():
                    csv.writer(h).writerows([file, name, *r[:4], "" if r[4] is None else r[4], r[5]] for r in rows)
            # A file whose only analysis refuses names no version.
            write_json(work / f"app_{file}.json", about(file, d.sha256, d.people, next((r for _, r in got.values() if r), {}), {n: name_of(*asked[n]) for n in got}))
            print("file", file, "done", flush=True)
    finally:
        bridge.terminate()


def write_json(path, what):
    path.write_text(json.dumps(what, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def printed(g):
    """What other papers printed: tables of correlations with the regression that they hold, and tests with their p-values."""
    round_to = lambda x, digits: dict(value=round(float(x), digits), half=.5 * 10**-digits)
    for j in range(6):
        k = 3 + j % 3; x = g.normal(size=(60, 1)) * g.uniform(.4, .9, k) + g.normal(size=(60, k)); r = np.corrcoef(x.T)
        yield f"regr{j}", dict(type="matrix", names=[f"m{i + 1}" for i in range(k)], correlations=[[round(float(r[a, b]), 2) for b in range(a)] for a in range(1, k)],
            sds=[round(float(s), 2) for s in g.uniform(.5, 9, k)] if j % 2 else [], people=int(g.integers(12, 300)))
    for j in range(4):
        checks = []
        for i in range(15):
            kind = ("t", "f", "r", "chi_square", "z")[i % 5]; df1, df2 = int(g.integers(5, 200)), int(g.integers(8, 200))
            if kind in ("f", "chi_square"): df1 = int(g.integers(1, 6))
            value = {"t": g.normal(1.2, 1.2), "f": g.uniform(.5, 6), "r": g.uniform(-.5, .5), "chi_square": g.uniform(.5, 14), "z": g.normal(1.2, 1.2)}[kind]
            said = dict(type="test", text=f"{kind} {i}", statistic=kind, value=round_to(value, 2), p=round_to(g.choice([.001, .01, .03, .05, .2, .5]), 3), relation=int([0, 0, -1, 1][int(g.integers(4))]))
            checks.append(said | (dict(df1=df1) if kind != "z" else {}) | (dict(df2=df2) if kind == "f" else {}))
        for i in range(5):
            checks.append(dict(type="mean", text=f"mean {i}", value=round_to(g.uniform(1, 5), 2), people=int([12, 25, 40, 60, 150][i]), items=int(g.integers(1, 4))))
        yield f"print{j}", dict(type="checks", checks=checks)


def published(work):
    """Four kinds of made-up published studies, compared with metafor, and what other papers printed."""
    g=np.random.default_rng(5); out=[]; inp=[]; last={}
    def one(numbers): return call("analyse_published", request=dict(source="x", numbers=numbers))
    j=0
    for kind in ["means","correlations","events","ratios"]:
        for rep in range(7):
            k=int(g.choice([2,3,5,9,14])); mu=g.normal(0,.4); tau=g.choice([0,.1,.4]); st=[]
            for i in range(k):
                th=mu+tau*g.normal()
                if kind=="means":
                    n1,n2=(int(x) for x in g.integers(4,120,2)); s=g.uniform(.5,9); st.append([round(20+th*s+g.normal()*s*(1/n1+1/n2)**.5,2),round(s*g.uniform(.8,1.2),2),n1,20,round(s*g.uniform(.8,1.2),2),n2])
                elif kind=="correlations":
                    n=int(g.integers(5,400)); st.append([round(float(np.tanh(th+g.normal()/(n-3)**.5)),3),n])
                elif kind=="events":
                    n1,n2=(int(x) for x in g.integers(8,150,2)); p=.15; o=p/(1-p)*np.exp(2*th); st.append([int(g.binomial(n1,o/(1+o))),n1,int(g.binomial(n2,p)),n2])
                    if st[-1][0]==st[-1][2]==0: st[-1][0]=1
                else:
                    se=g.uniform(.08,.5); m=th+g.normal()*se; st.append([round(float(np.exp(m)),3),round(float(np.exp(m-1.96*se)),3),round(float(np.exp(m+1.96*se)),3)])
            last=one(dict(type="studies",measure="M",kind=kind,studies=[dict(name=f"S{i}",numbers=[float(z) for z in s]) for i,s in enumerate(st)]))
            for t,i,l,c,v,k in flat(last): out.append(["published",f"p{j}",t,i,l,c,"" if v is None else v,k])
            for s in st: inp.append([j,kind]+s+[""]*(6-len(s)))
            j+=1
    others = dict(printed(np.random.default_rng(11)))
    for case, numbers in others.items(): out += [["published", case, t, i, l, c, "" if v is None else v, k] for t, i, l, c, v, k in flat(one(numbers))]
    file = work / "dpublished.csv"
    with open(file, "w", newline="") as h:
        csv.writer(h).writerows([["j","kind","a","b","c","d","e","f"]]+inp)
        h.write("# " + json.dumps(others) + "\n")
    with open(work / "app_published.csv", "w", newline="", encoding="utf-8") as h: csv.writer(h).writerows(out)
    write_json(work / "app_published.json", about("published", gate.digest(file), len(inp), last, {case: "published" for case in [f"p{i}" for i in range(j)] + list(others)}))
    subprocess.run(["Rscript", HERE / "published.R", work], check=True)


def tables(work):
    """Models of three to five measures on the made-up correlation tables of several studies, compared with metafor."""
    g = np.random.default_rng(7); out, inp, last = [], [], {}
    models = [(3, [[0, 1], [1, 2]]), (4, [[0, 2], [1, 2], [2, 3]]), (4, [[0, 1], [0, 2], [1, 3], [2, 3]]), (5, [[0, 2], [1, 2], [2, 3], [3, 4], [0, 4]])]
    for j in range(12):
        p, arrows = models[j % 4]
        pairs = [(a, b) for b in range(p) for a in range(b)]
        k, spread, rows = int([4, 7, 12, 20][j // 3]), float([0, .06, .15][j % 3]), []
        load = g.uniform(.4, .8, p)
        for i in range(k):
            n = int(g.integers(40, 500))
            # What two measures share differs from study to study, so the true correlations do too.
            own = np.clip(load + g.normal(size=p) * spread, .1, .95)
            x = g.normal(size=(n, 1)) * own + g.normal(size=(n, p)) * np.sqrt(1 - own**2)
            r = np.corrcoef(x.T)
            # Every third study leaves a correlation out.
            gone = int(g.integers(len(pairs))) if i % 3 == 2 else -1
            rows.append((n, [None if q == gone else round(float(r[a, b]), 3) for q, (a, b) in enumerate(pairs)]))
        below = lambda r: [[r[pairs.index((a, b))] for a in range(b)] for b in range(1, p)]
        last = call("analyse_published", request=dict(source="x", numbers=dict(type="model", names=[f"m{i + 1}" for i in range(p)], arrows=arrows,
            tables=[dict(name=f"S{i + 1}", people=n, correlations=below(r)) for i, (n, r) in enumerate(rows)])))
        for t, i, l, c, v, k in flat(last): out.append(["tables", f"tables{j}", t, i, l, c, "" if v is None else v, k])
        for n, r in rows: inp.append([j, p, " ".join(f"{a}-{b}" for a, b in arrows), n] + ["" if x is None else x for x in r] + [""] * (10 - len(r)))
    file = work / "dtables.csv"
    with open(file, "w", newline="") as h: csv.writer(h).writerows([["j", "p", "arrows", "n"] + [f"r{i + 1}" for i in range(10)]] + inp)
    with open(work / "app_tables.csv", "w", newline="", encoding="utf-8") as h: csv.writer(h).writerows(out)
    write_json(work / "app_tables.json", about("tables", gate.digest(file), len(inp), last, {f"tables{i}": "published" for i in range(12)}))
    subprocess.run(["Rscript", HERE / "tables.R", work], check=True)


# Where each reference value stands in the result of the app.
M = {}
def m(case, **kw):
    for k, v in kw.items(): M[case, k] = v
m("aov", wf=("welch_anova",0,"f"), wdf2=("welch_anova",0,"df2"), wp=("welch_anova",0,"p"))
R="repeated_anova"; m("rep", f=(R,0,"f"), gg=(R,"greenhouse_geisser","epsilon"), p_gg=(R,"greenhouse_geisser","p"), hf=(R,"huynh_feldt","epsilon"), mw=("repeated_mauchly",0,"mauchly_w"), mp=("repeated_mauchly",0,"p"))
m("alpha", a=("reliability",0,"alpha"), std=("reliability",0,"alpha_std"))
for i in range(6): M["alpha",f"del{i+1}"]=("items",i,"alpha_if_deleted"); M["alpha",f"r{i+1}"]=("items",i,"item_total_r")
for i in range(3): M["mod",f"cb{i+1}"]=("conditional",i,"b"); M["mod",f"cse{i+1}"]=("conditional",i,"se")
m("med", ab1=("indirect",0,"b"), ab2=("indirect",1,"b"), direct=("effects","direct_effect","b"), dse=("effects","direct_effect","se"), total=("effects","total_effect","b"), tse=("effects","total_effect","se"))
m("logit", m2ll=("logit_summary",0,"minus2ll"))
for i in range(5):
    for c in ("two","anc"): M[c,f"em{i+1}"]=("adjusted_means",i,"mean"); M[c,f"ese{i+1}"]=("adjusted_means",i,"se")
m("efa", kmo=("kmo",0,"kmo"), bart=("kmo",0,"chi2"))
for i in range(6): M["efa",f"h{i+1}"]=("factor_items",i,"extraction")
for i in range(3):
    for k in ("b","se","df","t","p"): M["nested",f"{k}{i+1}"]=("nested_coefficients",i,k)
m("nested", icc=("place_share",0,"icc"))
X="mixed_tests"; m("mixd", fg=(X,"groups","f"), ft=(X,"times_sphericity","f"), fgt=(X,"times_groups_sphericity","f"))
m("blocks", f=("block_steps",1,"f_change"), p=("block_steps",1,"p_change"), dr2=("block_steps",1,"r2_added")); m("part", r=("partial_pairs",0,"r_partial"), p=("partial_pairs",0,"p"))
O="ordered_coefficients"; m("ordr", bx=(O,0,"b"), sx=(O,0,"se"), bg=(O,1,"b"), sg=(O,1,"se"))
m("cnt", nb=("count_coefficients","x1","b"), na=("count_fit","negative_binomial","alpha"))
W="cox_coefficients"; m("wait", hbx=(W,1,"hazard_breslow"), lr=("logrank",0,"chi2"), m1=("waiting_people",0,"median"), m2=("waiting_people",1,"median"))
m("wgt", all=("weighted_means",0,"weighted_mean"), se=("weighted_means",0,"se"))
for i in range(5): M["wgt",f"m{i+1}"]=("weighted_groups",i,"weighted_mean"); M["wgt",f"s{i+1}"]=("weighted_groups",i,"se")
for i,v in enumerate(("y","x1","x2")): M["outc",f"t_{v}"]=("outcome_tests",i,"t"); M["outc",f"holm{i+1}"]=("outcome_tests",i,"p_holm")
for v in ("x1","x2","x3"): M["imp",v]=("importance",v,"share_percent")
for i,v in enumerate(("y","x1")): M["known",f"t_{v}"]=("known_tests",i,"t"); M["known",f"lo_{v}"]=("known_tests",i,"ci_low")
m("desc", mean=("descriptives",0,"mean"), sd=("descriptives",0,"sd"), q1=("descriptives",0,"q1"), q3=("descriptives",0,"q3"), skew=("shape",0,"skewness"), kurt=("shape",0,"kurtosis"), sw=("normality",0,"shapiro"), ks=("normality",0,"ks"))
m("chk", bp=("assumption_checks",0,"statistic"), reset=("assumption_checks",1,"statistic"), sw=("assumption_checks",2,"statistic"), dw=("error_shape",0,"durbin_watson"), low=("without_one",0,"b_lowest"), cook=("pulling_people",0,"cook"), stud=("pulling_people",0,"studentized"))
m("cmap", b=("map_effect",1,"b"), se=("map_effect",1,"se"), gone=("overturn",0,"to_gone"), unclear=("overturn",0,"to_unclear"))
m("agr", dr2=("agreement_tests",1,"r2"), p=("agreement_tests",1,"p")); m("amap", chi=("crossmap_test",0,"chi2"), first=("crossmap_axes",0,"percent"))
for i in range(2): M["agr",f"c{i+1}"]=("agreement_lines",[4,6][i],"b"); M["agr",f"s{i+1}"]=("agreement_lines",[4,6][i],"se")
for i in range(2): M["miss",f"b{i+1}"]=("missing_left_out",i+1,"b"); M["miss",f"se{i+1}"]=("missing_left_out",i+1,"se")
for i in range(4): M["omega",f"g{i+1}"]=("lambdas",[0,1,2,5][i],"value")
m("omega", w=("omega",0,"omega"))
for i in range(3): M["fair",f"c{i+1}"]=("fair_steps",i,"chi2")
for i in range(4):
    for k in ("b","se"): M["grow",f"{k}{i+1}"]=("growth_coefficients",i,k)


PUBLISHED = {k: ("meta_model", 0, c) for k, c in dict(b="effect", lo="ci_low", p="p", new="new_low").items()}
PUBLISHED |= {k: ("meta_spread", 0, c) for k, c in dict(tau="tau", q="q", qp="p", i2="i2").items()}
PUBLISHED |= {k: ("meta_common", 0, c) for k, c in dict(fe="effect", fehi="ci_high").items()}


def place(case, key):
    """Where a reference value stands in the result of the app, or None when nobody said so.

    A key such as `shake/usual|all/p` says it itself: table, row and column. `#2` is the third row of the table.
    """
    if key.count("/") == 2:
        table, row, column = key.split("/")
        return table, int(row[1:]) if row.startswith("#") else row, column
    if not re.fullmatch(r"p[0-9]+", case): return M.get((case, key))
    of = re.fullmatch(r"(study|wo|wop)([0-9]+)", key)
    if not of: return PUBLISHED.get(key)
    return dict(study=("meta_studies", "effect"), wo=("meta_without", "effect"), wop=("meta_without", "p"))[of[1]][0], int(of[2]) - 1, "p" if of[1] == "wop" else "effect"


def check(work, quick=False):
    expected = json.loads(gate.EXPECTED.read_text(encoding="utf-8"))
    names = None
    if quick: names = {c for c in expected["cases"] if c not in QUICK["slow"]}
    found = gate.check(work, place, expected, QUICK["files"] if quick else None, names, json.loads(gate.COLUMNS.read_text(encoding="utf-8")), QUICK)
    if not quick:
        # A place that no package ever filled says nothing about the app.
        used = {(c, k) for f in expected["files"] for c, keys in gate.read_reference(work / f"ref_{f}.csv")[0].items() for k in keys} if found["packages"] else set()
        found["problems"] += [{"why": "no package gives this number", "file": "", "case": c, "key": k} for c, k in sorted(set(M) - used)]
        found["passed"] = not found["problems"]
    write_json(work / "summary.json", {"asked": "quick" if quick else "all", **found})
    gate.tell(found)
    return found["passed"]


def expect(work):
    seeds = {**{f: int(f) for f in FILES if f.isdigit()}, **{f: more_files.seed_of(f) for f in more_files.FILES}, "published": 5, "tables": 7}
    expected, found = gate.expect(work, place, FILES, seeds, QUICK)
    for p in found.problems: print("PROBLEM", p)
    if found.problems: return False
    gate.write(expected)
    columns = gate.columns_of(found, json.loads(gate.CHECKS.read_text(encoding="utf-8")))
    gate.write(columns, gate.COLUMNS)
    gate.MATRIX.write_text(gate.written(gate.MATRIX.read_text(encoding="utf-8"), "reasons", gate.reason_table()), encoding="utf-8")
    print("Written. Read the change with git diff before it is kept.")
    return True


if __name__ == "__main__":
    task, work, *rest = sys.argv[1:]
    work = Path(work).resolve()
    if task == "run":
        run(work, gate.share(FILES, LONG, rest[1]) if rest[:1] == ["--part"] else rest or FILES)
    elif task == "quick":
        run(work, QUICK["files"], QUICK["slow"])
        sys.exit(not check(work, True))
    elif task == "all":
        run(work, FILES)
        sys.exit(not check(work))
    elif task == "check":
        sys.exit(not check(work, rest == ["quick"]))
    elif task == "expect":
        sys.exit(not expect(work))
    else:
        sys.exit(__doc__)
