"""Compares the app with established R packages on made-up files that differ in size, gaps, groups and rounding.

Needs a built bridge (`cargo build -p preview_bridge`), R with car, MASS, sandwich, survival, psych, lavaan, lme4,
lmerTest, emmeans, ordinal, nnet, survey and metafor, and numpy. None of these packages is used by the app.

  python scripts/compare_with_r/compare.py run WORK [FIRST LAST]   makes the files, runs the app and the packages
  python scripts/compare_with_r/compare.py report WORK [TOLERANCE] what agrees and what does not

See docs/VERIFICATION-MATRIX.md for the result and for where the app differs on purpose.
"""
import collections, csv, json, os, re, subprocess, sys, time, urllib.request
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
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
        self.token = s["token"]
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


def label(l):
    return "|".join(l["names"]) if l["names"] else l["key"]


def flat(result):
    """[(table, row, col, value)] with the person's own names, and the notes as table _note."""
    out = []
    for t in result["tables"] + result.get("printout", []):
        for i, r in enumerate(t["rows"]):
            for c, v in zip(t["columns"], r["cells"]):
                out.append((t["id"] + ("@" + label(t["subject"]) if t["subject"] else ""), i, label(r["label"]), label(c) if c["names"] else c["key"], v))
    for n in result["notes"]:
        out.append(("_note", 0, n["code"], "value", n["detail"]["key"] if n.get("detail") else ""))
    out.append(("_n", 0, "rows_used", "value", result["rowsUsed"]))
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
def cases(s):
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
      med=("mediation", dict(outcome="@y", variables=V("x3"), robust=bool(s % 2), model=dict(focal="@x1", mediators=V("x2","i1"), serial=False))),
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
      fair=("fairness", dict(group="@g2", structure=dict(constructs=[dict(name="A", items=I[:3]), dict(name="B", items=I[3:])], paths=[]))),
    )
    return c
def code(d, name, text):
    col = next(c for c in d.cols if c["name"] == name)
    return next(l["value"] for l in col["answers"] if l["text"] == text)


def run(work, first, last):
    work.mkdir(parents=True, exist_ok=True)
    bridge = start(work)
    try:
        for s in range(first, last):
            file = work / f"d{s}.csv"
            make(s, file)
            subprocess.run(["Rscript", HERE / "reference.R", str(s), work], check=True)
            d = Data(file)
            with open(work / f"app_{s}.csv", "w", newline="") as h:
                for name, (analysis, kw) in cases(s).items():
                    try:
                        if isinstance(kw.get("event"), str): kw["event"] = code(d, "b" if analysis == "logistic" else "ev", kw["event"])
                        if kw.get("more", {}).get("order"): kw["more"]["order"] = [code(d, "o", x) for x in ("o1", "o2", "o3")]
                        rows = flat(d.run(analysis, **kw))
                    except (RuntimeError, StopIteration) as e:
                        rows = [("_error", 0, str(e)[:300], "value", None)]
                    csv.writer(h).writerows([s, name, *r[:4], "" if r[4] is None else r[4]] for r in rows)
            print("file", s, "done", flush=True)
        if first == 0: published(work)
    finally:
        bridge.terminate()


def published(work):
    """Four kinds of made-up published studies, compared with metafor."""
    g=np.random.default_rng(5); out=[]; inp=[]
    def one(numbers): return flat(call("analyse_published", request=dict(source="x", numbers=numbers)))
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
            try: rows=one(dict(type="studies",measure="M",kind=kind,studies=[dict(name=f"S{i}",numbers=[float(z) for z in s]) for i,s in enumerate(st)]))
            except RuntimeError as e: print(j,kind,e); rows=[]
            for t,i,l,c,v in rows: out.append([j,t,i,c,v])
            for s in st: inp.append([j,kind]+s+[""]*(6-len(s)))
            j+=1
    csv.writer(open(work / "published_in.csv","w")).writerows([["j","kind","a","b","c","d","e","f"]]+inp)
    csv.writer(open(work / "published_app.csv","w")).writerows([["j","table","i","col","v"]]+out)
    subprocess.run(["Rscript", HERE / "published.R", work], check=True)


# Where each reference value stands in the result of the app.
M = {}
def m(case, **kw):
    for k, v in kw.items(): M[case, k] = v
T = "t_test"
m("t", w_t=(T,"welch","t"), w_df=(T,"welch","df"), w_p=(T,"welch","p"), w_lo=(T,"welch","ci_low"), w_hi=(T,"welch","ci_high"), e_t=(T,"equal","t"), e_p=(T,"equal","p"), d=("effect_size",0,"value"))
m("aov", wf=("welch_anova",0,"f"), wdf2=("welch_anova",0,"df2"), wp=("welch_anova",0,"p"), lf=("levene",0,"f"), lp=("levene",0,"p"), f=("anova",0,"f"))
for i in range(10): M["aov", f"tk{i+1}"] = ("tukey", i, "p")
m("mw", p=("mann_whitney",0,"p")); m("kw", h=("kruskal",0,"h"), p=("kruskal",0,"p"))
m("paired", t=("paired_test",0,"t"), p=("paired_test",0,"p"), lo=("paired_test",0,"ci_low"), hi=("paired_test",0,"ci_high"))
m("wil", p=("wilcoxon",0,"p"))
R="repeated_anova"; m("rep", f=(R,0,"f"), gg=(R,"greenhouse_geisser","epsilon"), p_gg=(R,"greenhouse_geisser","p"), hf=(R,"huynh_feldt","epsilon"), mw=("repeated_mauchly",0,"mauchly_w"), mp=("repeated_mauchly",0,"p"))
m("fried", chi=("friedman",0,"chi2"), p=("friedman",0,"p"))
m("chi", chi=("chi_square","pearson_chi2","chi2"), p=("chi_square","pearson_chi2","p"), v=("effect_size",0,"value"))
m("chi2", chi=("chi_square","pearson_chi2","chi2"), p=("chi_square","pearson_chi2","p"), fisher=("chi_square","fisher","p"))
C="correlation_pairs"; m("pear", r=(C,0,"r"), p=(C,0,"p"), lo=(C,0,"ci_low"), hi=(C,0,"ci_high")); m("spear", r=(C,1,"r"), p=(C,1,"p")); m("kend", r=(C,0,"r"), p=(C,0,"p"))
K="coefficients"
for i in range(9):
    for k,c in dict(b="b",se="se",t="t",p="p",lo="ci_low").items(): M["reg",f"{k}{i+1}"]=(K,i,c)
    M["hc3",f"se{i+1}"]=(K,i,"se")
m("reg", r2=("model",0,"r2"), g3f=("factor_shares","g3","f")); m("hc3", f=("robust_test",0,"f"))
m("alpha", a=("reliability",0,"alpha"), std=("reliability",0,"alpha_std"))
for i in range(6): M["alpha",f"del{i+1}"]=("items",i,"alpha_if_deleted"); M["alpha",f"r{i+1}"]=("items",i,"item_total_r")
m("mod", b=("coefficients@y","x1|x2","b"), se=("coefficients@y","x1|x2","se"), p=("coefficients@y","x1|x2","p"))
for i in range(3): M["mod",f"cb{i+1}"]=("conditional",i,"b"); M["mod",f"cse{i+1}"]=("conditional",i,"se")
m("med", ab1=("indirect",0,"b"), ab2=("indirect",1,"b"), direct=("effects","direct_effect","b"), dse=("effects","direct_effect","se"), total=("effects","total_effect","b"), tse=("effects","total_effect","se"))
L="logit_coefficients"; ORD=["constant","x1","x2"]
m("logit", m2ll=("logit_summary",0,"minus2ll"), nk=("logit_summary",0,"nagelkerke"))
for i,n in enumerate(ORD+[f"g3|k{x}" for x in "bcde"]):
    for k,c in dict(b="b",se="se",p="p").items(): M["logit",f"{k}{i+1}"]=(L,n,c)
B="between_effects"; m("two", fa=(B,"g3","f"), fb=(B,"g2","f"), fab=(B,"g3|g2","f"), pab=(B,"g3|g2","p")); m("anc", fg=(B,"g3","f"), fx1=(B,"x1","f"), fx2=(B,"x2","f"))
for i in range(5):
    for c in ("two","anc"): M[c,f"em{i+1}"]=("adjusted_means",i,"mean"); M[c,f"ese{i+1}"]=("adjusted_means",i,"se")
m("efa", kmo=("kmo",0,"kmo"), bart=("kmo",0,"chi2"))
for i in range(6): M["efa",f"h{i+1}"]=("factor_items",i,"extraction")
for i in range(3):
    for k in ("b","se","df","t","p"): M["nested",f"{k}{i+1}"]=("nested_coefficients",i,k)
m("nested", icc=("place_share",0,"icc"))
X="mixed_tests"; m("mixd", fg=(X,"groups","f"), ft=(X,"times_sphericity","f"), fgt=(X,"times_groups_sphericity","f"))
m("blocks", f=("block_steps",1,"f_change"), p=("block_steps",1,"p_change"), dr2=("block_steps",1,"r2_added")); m("part", r=("partial_pairs",0,"r_partial"), p=("partial_pairs",0,"p"))
O="ordered_coefficients"; m("ordr", bx=(O,0,"b"), sx=(O,0,"se"), bg=(O,1,"b"), sg=(O,1,"se"), ll=("answer_fit",0,"minus2ll"))
U="unordered_coefficients"; m("nom", b12=(U,"o2|x1","b"), b22=(U,"o3|x1","b"), s12=(U,"o2|x1","se"), s22=(U,"o3|x1","se"))
m("cnt", pb=("poisson_coefficients","x1","b"), nb=("count_coefficients","x1","b"), na=("count_fit","negative_binomial","alpha"))
W="cox_coefficients"; m("wait", bg=(W,0,"b"), sg=(W,0,"se"), bx=(W,1,"b"), sx=(W,1,"se"), hbx=(W,1,"hazard_breslow"), lr=("logrank",0,"chi2"), m1=("waiting_people",0,"median"), m2=("waiting_people",1,"median"))
m("wgt", all=("weighted_means",0,"weighted_mean"), se=("weighted_means",0,"se"))
for i in range(5): M["wgt",f"m{i+1}"]=("weighted_groups",i,"weighted_mean"); M["wgt",f"s{i+1}"]=("weighted_groups",i,"se")
m("cfa", chi=("sem_test",0,"chi2"), p=("sem_test",0,"p"), cfi=("sem_fit","cfi","value"), tli=("sem_fit","tli","value"), rmsea=("sem_fit","rmsea","value"), srmr=("sem_fit","srmr","value"), beta=("sem_paths",0,"beta"))
for i in range(6): M["cfa",f"ld{i+1}"]=("sem_loadings",f"i{i+1}","beta")
for i,n in enumerate([None,"exact_single","alike_single",None,"exact_average","alike_average"]):
    if n:
        for k,c in dict(icc="icc",lo="ci_low",hi="ci_high").items(): M["icc",f"{k}{i+1}"]=("icc",n,c)
m("kap", k=("kappa","plain","kappa"), kw=("kappa",2,"kappa"))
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


def report(work, tol):
    A = {}
    for f in work.glob("app_*.csv"):
        for s, c, t, p, r, k, v in csv.reader(open(f)):
            v = float(v) if re.fullmatch(r"-?[0-9.]+(e[-+]?[0-9]+)?", v) else float("nan")
            t = t.split("@")[0] if c in ("fair", "cfa") else t
            A[s, c, t, r, k] = A[s, c, t, int(p), k] = v
            if t == "_error": A[s, c, "ERR"] = r
    asked = {k[:2] for k in A}
    same, refused, bad = collections.Counter(), collections.Counter(), collections.defaultdict(list)
    for f in work.glob("ref_*.csv"):
        for r in csv.DictReader(open(f)):
            s, c, k = r["seed"], r["case"], r["key"]
            if (c, k) not in M or (s, c) not in asked: continue
            if (s, c, "ERR") in A: refused[c, A[s, c, "ERR"]] += 1; continue
            v, ref = A.get((s, c, *M[c, k]), float("nan")), float("nan") if r["value"] in ("NA", "NaN") else float(r["value"])
            # The sign of a mean difference and of an axis is free.
            near = min(abs(v - ref), abs(abs(v) - abs(ref)) if c in ("t", "efa") else float("inf")) <= tol * max(1, abs(ref))
            if near or (v != v and ref != ref): same[c] += 1
            else: bad[c, k].append((int(s), v, ref))
    print("The same:", sum(same.values()), dict(same))
    print("The app gave no result:", dict(refused))
    for k, v in sorted(bad.items()): print("DIFFERENT", *k, "(file, app, package):", v[:5], "of", len(v))


if __name__ == "__main__":
    task, work, *rest = sys.argv[1:]
    if task == "run": run(Path(work).resolve(), *(int(x) for x in rest or (0, 40)))
    else: report(Path(work), float(rest[0]) if rest else 1e-4)
