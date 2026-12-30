#!/usr/bin/env python3
"""Measures how long the app takes, how much memory it needs, and what it does when something goes wrong.

  cargo build --release --manifest-path src-tauri/Cargo.toml -p preview_bridge
  pnpm build                                                      only for `page`
  python3 scripts/measure/measure.py WORK                         every part
  python3 scripts/measure/measure.py WORK start files             only these parts
  python3 scripts/measure/measure.py WORK samples --cores 1       the app and R on one core

The parts: start, files, analyses, samples, stop, trouble and page. Each prints its numbers as it goes and
puts them in WORK/<part>.json. Only made-up data. Needs Linux, R, and for `page` Playwright for Python (CHROMIUM is the
browser, when it is not the one of Playwright). `trouble` needs root, for a disk that is really full.

No check runs this: a time depends on the computer. Compare only numbers of one computer with nothing else running,
as in docs/plans/2026-12-27-speed-baseline.md.
"""
import argparse
import csv
import json
import os
import random
import shutil
import signal
import socket
import sqlite3
import statistics
import subprocess
import sys
import threading
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "e2e"))
APP = ROOT / "src-tauri/target/release/preview_bridge"
PORT, WEB = 14991, 14992
# The studies of `samples`.
PEOPLE = [300, 1000]
# How the page asks for a file that is new to it: NEW_FILE in src/views/analysisChoices.ts.
NEW_FILE = dict(header=None, decimalComma=False, shortNames=True, labelNames=True, answerOrder=2, propose=True)
SIZES = {"small": (300, 40), "middle": (5_000, 100), "large": (33_000, 150)}


# ---------------------------------------------------------------- The app and its processes


def memory(pid, which="VmRSS"):
    """The memory of a process in MB, or 0 when it is gone. "VmHWM": the most it ever had."""
    try:
        text = Path(f"/proc/{pid}/status").read_text()
        return next((int(line.split()[1]) / 1024 for line in text.splitlines() if line.startswith(which)), 0)
    except OSError:
        return 0


def children(pid):
    """Every process below this one."""
    parents = {}
    for stat in Path("/proc").glob("[0-9]*/stat"):
        try:
            state, parent = stat.read_text().rsplit(")", 1)[1].split()[:2]
        except OSError:
            continue
        if state != "Z":
            parents.setdefault(int(parent), []).append(int(stat.parent.name))
    found, look = [], [pid]
    while look:
        below = parents.get(look.pop(), [])
        found += below
        look += below
    return found


def answers_on(port):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


class App:
    """The app without its window. Each has a store and a temporary folder of its own."""

    def __init__(self, folder, fresh=True, **env):
        self.folder, self.port = Path(folder), PORT
        if fresh:
            shutil.rmtree(self.folder, ignore_errors=True)
        self.temporary = Path(env.pop("TMPDIR", self.folder / "tmp"))
        self.temporary.mkdir(parents=True, exist_ok=True)
        self.store = Path(env.pop("STORE", self.folder / "store.sqlite"))
        env = {**os.environ, **env, "THESIS_STUDIO_BRIDGE_PORT": str(PORT), "THESIS_STUDIO_DB_PATH": str(self.store), "TMPDIR": str(self.temporary)}
        if answers_on(PORT):
            raise RuntimeError(f"Another app answers on port {PORT}. Its numbers would be taken for those of this one.")
        begin = time.perf_counter()
        self.process = subprocess.Popen([APP], env=env, stderr=subprocess.DEVNULL)
        while True:
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=1).close()
                break
            except OSError:
                if self.process.poll() is not None or time.perf_counter() - begin > 30:
                    raise RuntimeError("The app did not start") from None
                time.sleep(0.002)
        self.started = time.perf_counter() - begin
        if self.process.poll() is not None:
            raise RuntimeError("The app ended, and another one answered")

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.process.terminate()
        self.process.wait()

    def call(self, cmd, **args):
        body = json.dumps({"cmd": cmd, "args": args}).encode()
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}/rpc", body, {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=900) as r:
            self.answered = r.read()
        reply = json.loads(self.answered)
        if not reply["ok"]:
            raise RuntimeError(str(reply["error"]))
        return reply["data"]

    def timed(self, cmd, **args):
        begin = time.perf_counter()
        answer = self.call(cmd, **args)
        return time.perf_counter() - begin, answer

    def refusal(self, cmd, **args):
        """What the app says instead of an answer, or None when it worked."""
        try:
            self.call(cmd, **args)
        except RuntimeError as e:
            return str(e)

    def open(self, path):
        summary = self.call("open_dataset", path=str(path))
        self.token = summary["token"]
        self.key = {c["name"]: c["key"] for c in summary["columns"]}
        return summary

    def request(self, analysis, **choices):
        """Column names are written as @name."""
        def fix(x):
            if isinstance(x, str) and x.startswith("@"):
                return self.key[x[1:]]
            if isinstance(x, list):
                return [fix(i) for i in x]
            return {k: fix(v) for k, v in x.items()} if isinstance(x, dict) else x
        return {"token": self.token, "analysis": analysis, **fix(choices)}

    def analyse(self, analysis, **choices):
        """Seconds, the most memory of R and all that it started, in MB, and the answer."""
        most, over = [0], threading.Event()

        def watch():
            while not over.wait(0.02):
                most[0] = max(most[0], sum(map(memory, children(self.process.pid))))
        watcher = threading.Thread(target=watch)
        watcher.start()
        try:
            seconds, answer = self.timed("run_data_analysis", request=self.request(analysis, **choices))
        finally:
            over.set()
            watcher.join()
        return seconds, most[0], answer


# ---------------------------------------------------------------- Made-up data


def answers(people, columns, seed=1):
    """A questionnaire: groups, a branch, some amounts, then answers of 1 to 5 that go together in fours."""
    r = random.Random(seed)
    names = ["gender", "job", "branch", "age", "score", "x1", "x2", "x3", "passed"]
    names += [f"q{i + 1}" for i in range(columns - len(names))]
    rows = []
    for _ in range(people):
        f = r.gauss(0, 1)
        axes = [0.5 * f + r.gauss(0, 0.9) for _ in range((columns - 9) // 4 + 1)]
        g, x1, x2 = r.randrange(2), f * 0.6 + r.gauss(0, 1), f * 0.5 + r.gauss(0, 1)
        score = 50 + 3 * x1 + 2 * x2 + 2 * g + r.gauss(0, 6)
        row = [["female", "male"][g], ["nurse", "doctor", "clerk"][r.randrange(3)], f"b{r.randrange(20):02d}", r.randint(20, 60),
               round(score, 1), round(x1, 2), round(x2, 2), round(r.gauss(0, 1), 2), ["no", "yes"][score > 51]]
        rows.append(row + [min(5, max(1, round(3 + 0.8 * axes[i // 4] + r.gauss(0, 0.7)))) for i in range(columns - 9)])
    return names, rows


def write_csv(path, names, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows([names, *rows])


def write_xlsx(path, names, rows):
    """As Excel writes it: numbers in the sheet, and each different text once in a list beside it."""
    texts, letters = {}, []
    for i in range(len(names)):
        letters.append((chr(64 + i // 26) if i >= 26 else "") + chr(65 + i % 26))

    def cell(place, value):
        if isinstance(value, str):
            return f'<c r="{place}" t="s"><v>{texts.setdefault(value, len(texts))}</v></c>'
        return f'<c r="{place}"><v>{value}</v></c>'
    space = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    kinds = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=3) as z:
        with z.open("xl/worksheets/sheet1.xml", "w", force_zip64=True) as f:
            f.write(f"<worksheet {space}><sheetData>".encode())
            for n, row in enumerate([names, *rows], 1):
                f.write(f'<row r="{n}">{"".join(cell(f"{c}{n}", v) for c, v in zip(letters, row))}</row>'.encode())
            f.write(b"</sheetData></worksheet>")
        z.writestr("xl/sharedStrings.xml", f"<sst {space}>{''.join(f'<si><t>{t}</t></si>' for t in texts)}</sst>")
        z.writestr("xl/workbook.xml", f'<workbook {space} xmlns:r="{office}"><sheets><sheet name="Answers" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   f'<Relationship Id="rId1" Type="{office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{office}/sharedStrings" Target="sharedStrings.xml"/></Relationships>')
        z.writestr("_rels/.rels", f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{office}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   f'<Override PartName="/xl/workbook.xml" ContentType="{kinds}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{kinds}.worksheet+xml"/>'
                   f'<Override PartName="/xl/sharedStrings.xml" ContentType="{kinds}.sharedStrings+xml"/></Types>')


def write_sav(path, names, rows):
    import sav
    codes = [sorted({row[i] for row in rows}) if isinstance(rows[0][i], str) else [] for i in range(len(names))]
    columns = [(name, "", {n: text for n, text in enumerate(codes[i], 1)}, []) for i, name in enumerate(names)]
    numbers = [[codes[i].index(v) + 1 if codes[i] else v for i, v in enumerate(row)] for row in rows]
    sav.write(path, columns, numbers)


def data_file(work, size, kind="csv"):
    """Makes the file once. 'small' is one of SIZES, and (people, columns) any other."""
    people, columns = SIZES.get(size, size)
    path = work / "data" / f"{people}x{columns}.{kind}"
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        {"csv": write_csv, "xlsx": write_xlsx, "sav": write_sav}[kind](path, *answers(people, columns))
    return path


def model(axes, items=4, arrows=None):
    """Axes of four questions each; every one leads to the last."""
    constructs = [dict(name=f"A{a + 1}", items=[f"@q{a * items + i + 1}" for i in range(items)]) for a in range(axes)]
    return dict(constructs=constructs, paths=arrows or [[a, axes - 1] for a in range(axes - 1)])


# ---------------------------------------------------------------- The parts


def middle(times):
    return round(statistics.median(times), 3)


def start(work):
    """The app itself, R, and the work of the last time."""
    found = {}
    times = []
    for _ in range(5):
        with App(work / "app") as app:
            times.append(app.started)
    found["the app without its window"] = middle(times)
    with App(work / "app") as app:
        found["first question to R (version and libraries)"] = round(app.timed("get_runtime_snapshot")[0], 3)
        found["the same question again"] = round(app.timed("get_runtime_snapshot")[0], 3)
    found["R alone, doing nothing"] = middle([seconds_of(["Rscript", "--vanilla", "-e", "1"]) for _ in range(5)])
    # Reading all the scripts of the app, each of them once.
    scripts = ROOT / "src-tauri/resources/r_bridge"
    found["R reads every script of the app"] = middle([seconds_of(["Rscript", "--vanilla", "-e", f"for (f in list.files('{scripts}', full.names = TRUE)) parse(f, encoding = 'UTF-8')"]) for _ in range(3)])
    return found


def seconds_of(command):
    begin = time.perf_counter()
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return time.perf_counter() - begin


def files(work):
    """The first look at a file, opening it, and what the page asks right after. Each in an app of its own, for the memory."""
    found = {}
    for size in SIZES:
        for kind in ("csv", "xlsx", "sav"):
            path = data_file(work, size, kind)
            looks, opens, most, again, sent = [], [], [], [], 0
            for _ in range(3):
                with App(work / "app") as app:
                    looks.append(app.timed("preview_dataset", path=str(path), reading=NEW_FILE)[0])
                    sent = len(app.answered) / 1e6
                    most.append(memory(app.process.pid, "VmHWM"))
                    opens.append(app.timed("open_dataset", path=str(path))[0])
                    # The open file stays in memory while the person looks at another one.
                    app.call("preview_dataset", path=str(path), reading=NEW_FILE)
                    again.append(memory(app.process.pid, "VmHWM"))
            line = found[f"{size} {kind}"] = {"file MB": round(path.stat().st_size / 1e6, 1), "first look s": middle(looks), "open s": middle(opens), "most memory MB": round(max(most)), "with a second look while it is open MB": round(max(again)), "sent to the page MB": round(sent, 2)}
            print(f"  {size} {kind}: {line}", flush=True)
        with App(work / "app") as app:
            app.open(data_file(work, size))
            quiet = memory(app.process.pid)
            after = found[f"{size} afterwards"] = {}
            after["check the data s"] = round(app.timed("check_dataset", token=app.token)[0], 3)
            after["look at two columns s"] = round(app.timed("look_at_columns", token=app.token, columns=[app.key["score"], app.key["gender"]])[0], 3)
            axes = [dict(key=f"S{a + 1}", name=f"Axis {a + 1}", items=[app.key[f"q{a * 4 + i + 1}"] for i in range(4)], reversed=[], min=1, max=5, minAnswered=0.5) for a in range(5)]
            seconds, done = app.timed("prepare_dataset", token=app.token, preparation=dict(axes=axes))
            after["make five scores s"], app.token = round(seconds, 3), done["token"]
            after["save for SPSS s"] = round(app.timed("save_dataset", token=app.token, destPath=str(work / "copy.sav"))[0], 3)
            after["groups s"], after["groups, R MB"] = (round(x, 2) for x in app.analyse("compare_groups", outcome="@score", group="@gender")[:2])
            after["memory after opening MB"], after["memory at the end MB"] = round(quiet), round(memory(app.process.pid))
            print(f"  {size} afterwards: {after}", flush=True)
    return found


Q = [f"@q{i + 1}" for i in range(12)]
USUAL = {
    "averages": ("descriptives", dict(variables=["@score", "@age"])),
    "two groups": ("compare_groups", dict(outcome="@score", group="@gender")),
    "three groups": ("compare_groups", dict(outcome="@score", group="@job")),
    "ranks": ("compare_groups", dict(outcome="@q1", group="@gender", ranks=True)),
    "chi-square": ("association", dict(outcome="@passed", group="@job")),
    "correlation of 12": ("correlation", dict(variables=Q)),
    "regression": ("regression", dict(outcome="@score", variables=["@x1", "@x2", "@job"])),
    "alpha": ("reliability", dict(variables=Q)),
    "factors": ("find_factors", dict(variables=Q, factoring=dict(count=3, extraction="axis", rotation="oblimin"))),
    "logistic": ("logistic", dict(outcome="@passed", event=2, variables=["@x1", "@x2"])),
    "two-way": ("factorial", dict(outcome="@score", group="@job", second="@gender")),
    "repeated": ("repeated", dict(variables=["@x1", "@x2", "@x3"])),
    "manova": ("manova", dict(group="@job", variables=["@score", "@x1", "@x2"])),
    "people in places": ("nested", dict(outcome="@score", group="@branch", variables=["@x1"])),
    "icc": ("raters", dict(variables=Q[:4], rating=dict(task="amounts"))),
    "omega": ("steadiness", dict(variables=Q, more=dict(task="once"))),
    "importance": ("importance", dict(outcome="@score", variables=["@x1", "@x2", "@x3"])),
    "prediction": ("prediction", dict(outcome="@score", variables=["@x1", "@x2", "@job"])),
    "shake": ("shake", dict(outcome="@score", variables=["@x1", "@x2", "@job"], shake=dict(base="regression", focal=["@x1"], debated=["@x2"], reason="r"))),
    "clusters": ("clusters", dict(variables=["@x1", "@x2", "@score"])),
    "hidden groups": ("profiles", dict(variables=["@x1", "@x2", "@x3"], further=dict(count=2))),
    "moderation": ("moderation", dict(outcome="@score", model=dict(focal="@x1", moderator="@x2", mediators=[]))),
    "mediation": ("mediation", dict(outcome="@score", model=dict(focal="@x1", mediators=["@x2"], serial=False))),
    "pls, 3 axes": ("pls", dict(structure=model(3))),
    "cfa/sem, 3 axes": ("sem", dict(structure=model(3))),
    "fairness, 2 axes": ("fairness", dict(group="@gender", structure=dict(model(2), paths=[]))),
    "method bias": ("method_bias", dict(structure=dict(model(3), paths=[]))),
}


def analyses(work):
    """The usual analyses with 300 people, R's start included."""
    found = {}
    with App(work / "app") as app:
        app.open(data_file(work, "small"))
        app.call("get_runtime_snapshot")
        for name, (analysis, choices) in USUAL.items():
            try:
                runs = [app.analyse(analysis, **choices) for _ in range(3)]
                found[name] = {"s": middle([r[0] for r in runs]), "R MB": round(max(r[1] for r in runs))}
            except RuntimeError as e:
                found[name] = {"refused": str(e)[:200]}
            print(f"  {name}: {found[name]}", flush=True)
    return found


def samples(work):
    """The analyses that draw people again thousands of times, from a small study to the largest that is likely."""
    many = dict(details=dict(samples=10_000))
    cases = []
    for people in PEOPLE:
        cases += [(people, "mediation", "mediation", USUAL["mediation"][1]), (people, "mediation, 10,000", "mediation", USUAL["mediation"][1] | many)]
        for axes in (3, 6, 12):
            for kind in ("pls", "sem"):
                cases.append((people, f"{kind}, {axes} axes", kind, dict(structure=model(axes))))
        cases += [(people, f"{kind}, 6 axes, 10,000", kind, dict(structure=model(6)) | many) for kind in ("pls", "sem")]
        cases.append((people, "pls, 6 axes, a moderator", "pls", dict(structure=dict(model(6), moderations=[[0, 1, 5]]))))
        cases.append((people, "pls, 6 axes, two groups", "pls", dict(structure=model(6), group="@gender")))
        cases.append((people, "sem, 15 axes of 60 questions", "sem", dict(structure=model(15))))
    # Near the limit of five minutes, so only once.
    cases += [(people, "sem, 15 axes of 60 questions, 10,000", "sem", dict(structure=model(15)) | many) for people in PEOPLE[:1]]
    found = {}
    with App(work / "app") as app:
        last = None
        for people, name, analysis, choices in cases:
            if people != last:
                app.open(data_file(work, (people, 70)))
                last = people
            try:
                seconds, most, answer = app.analyse(analysis, **choices)
                drawn = next((int(float(n["detail"]["key"])) for n in answer["notes"] if n["code"] == "boot_samples"), None)
                line = {"s": round(seconds, 1), "R MB": round(most), "samples": drawn, "samples in a second": drawn and round(drawn / seconds)}
            except RuntimeError as e:
                line = {"refused": str(e)[:200]}
            found[f"{people} people: {name}"] = line
            print(f"  {people} people: {name}: {line}", flush=True)
    return found


def stop(work):
    """From the press on Stop to the answer, and until nothing of the run is left. Then an app that ends in the middle."""
    found = {}
    long = ("sem", dict(structure=model(12)))

    def running(app, name):
        over = {}

        def ask():
            try:
                over["said"] = app.refusal("run_data_analysis", request=app.request(long[0], **long[1]), run=name)
            except OSError:  # The app was killed, on purpose.
                pass
            over["at"] = time.perf_counter()
        thread = threading.Thread(target=ask)
        thread.start()
        return thread, over

    with App(work / "app") as app:
        app.open(data_file(work, (1000, 70)))
        app.call("get_runtime_snapshot")
        for when in (0.05, 0.5, 3):
            answered, gone = [], []
            for n in range(5):
                thread, over = running(app, f"{when}-{n}")
                time.sleep(when)
                pressed = time.perf_counter()
                app.call("stop_analysis", run=f"{when}-{n}")
                while children(app.process.pid) or list(app.temporary.iterdir()):
                    time.sleep(0.005)
                gone.append(time.perf_counter() - pressed)
                thread.join()
                answered.append(over["at"] - pressed)
            found[f"stopped after {when} s"] = {"answer s": middle(answered), "nothing left s": middle(gone), "said": over["said"]}
        thread, _ = running(app, "cut off")
        time.sleep(2)
        below = children(app.process.pid)
        app.process.kill()
        app.process.wait()
        time.sleep(1)
        alive = [pid for pid in below if Path(f"/proc/{pid}/stat").exists()]
        found["the app is killed while R works"] = {"R still works after 1 s": len(alive), "folders left": len(list(app.temporary.iterdir()))}
        for pid in alive:
            os.kill(pid, signal.SIGKILL)
        thread.join()
    return found


class Disk:
    """A real disk of a few MB, in memory. `fill` leaves room for so many bytes."""

    def __init__(self, place, megabytes):
        self.place = place
        subprocess.run(["umount", place], stderr=subprocess.DEVNULL)
        place.mkdir(parents=True, exist_ok=True)
        subprocess.run(["mount", "-t", "tmpfs", "-o", f"size={megabytes}m", "tmpfs", place], check=True)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        subprocess.run(["umount", "-l", self.place], check=True)

    def fill(self, room=0):
        free = os.statvfs(self.place)
        (self.place / "filler").write_bytes(b"x" * max(0, free.f_bavail * free.f_frsize - room))

    def empty(self):
        (self.place / "filler").unlink()


def trouble(work):
    """A full disk, a store that another program holds, and an app that is killed while it writes."""
    found = {}
    data = data_file(work, "small")
    groups = ("compare_groups", dict(outcome="@score", group="@gender"))

    def draft(size, mark):
        return {"mark": mark, "items": ["x" * 1000] * (size // 1000)}
    # What the page writes for a thesis, as little of it as the app asks for.
    thesis = {"format": "thesis-studio-output", "v": 1, "savedAt": "2026-01-01T00:00:00Z", "items": ["x" * 1000] * 300}
    doc = dict(locale="en", title="Made up", paragraphs=["words " * 200] * 60, tables=[], footnotes=[])
    look = dict(style="app")

    with Disk(work / "disk-temporary", 8) as disk, App(work / "app", TMPDIR=disk.place) as app:
        app.open(data)
        for room in (0, 200_000, 700_000, 800_000, 900_000):
            disk.fill(room)
            found[f"analysis, room for {room // 1000} KB for its files"] = app.refusal("run_data_analysis", request=app.request(groups[0], **groups[1])) or "it worked"
            disk.empty()
        found["analysis, once there is room again"] = app.refusal("run_data_analysis", request=app.request(groups[0], **groups[1])) or "it worked"
        found["left in the temporary folder"] = len(list(disk.place.iterdir()))

    with Disk(work / "disk-results", 8) as disk, App(work / "app") as app:
        app.open(data)
        place = disk.place / "thesis.tsout"
        app.call("save_output_file", path=str(place), doc=thesis)
        whole = place.read_bytes()
        # A backup of a study, and the same study with more in it.
        study = work / "study"
        shutil.rmtree(study, ignore_errors=True)
        shutil.copytree(ROOT / "fixtures/garden_fictional", study)
        workspace = app.call("register_workspace", rootPath=str(study))["workspace"]["id"]
        backup = disk.place / "backup.zip"
        app.call("export_archive", workspaceId=workspace, destZip=str(backup))
        older = backup.read_bytes()
        for table in study.rglob("*.csv"):
            with table.open("a") as f:
                f.write(random.Random(1).randbytes(100_000).hex() + "\n")
        disk.fill(20_000)
        later = {**thesis, "items": ["y" * 1000] * 300}
        for name, cmd, args in (
            ("thesis", "save_output_file", dict(path=str(place), doc=later)),
            ("backup of a study", "export_archive", dict(workspaceId=workspace, destZip=str(backup))),
            ("SPSS file", "save_dataset", dict(token=app.token, destPath=str(disk.place / "copy.sav"))),
            *((ending, "export_reports", dict(destPath=str(disk.place / f"out.{ending}"), docs=[{**doc, "paragraphs": [random.Random(i).randbytes(3000).hex() for i in range(60)]}], look=look)) for ending in ("docx", "xlsx", "pdf", "html")),
        ):
            found[f"{name} on a full disk"] = app.refusal(cmd, **args) or "it worked"
        found["the thesis that was there"] = "whole" if place.read_bytes() == whole else "CHANGED"
        found["the backup that was there"] = "whole" if backup.read_bytes() == older else "CHANGED"
        found["files left by the attempts"] = sorted(p.name for p in disk.place.iterdir() if p.name not in ("thesis.tsout", "backup.zip", "filler"))

    with Disk(work / "disk-store", 8) as disk:
        with App(work / "app", STORE=disk.place / "store.sqlite") as app:
            app.call("save_outputs_draft", draft=draft(500_000, "first"))
            disk.fill(100_000)
            found["work kept on a full disk"] = app.refusal("save_outputs_draft", draft=draft(2_000_000, "second")) or "it worked"
            found["the work that was kept before"] = (app.call("load_outputs_draft") or {}).get("mark")
        try:
            with App(work / "app", fresh=False, STORE=disk.place / "store.sqlite") as app:
                found["the app starts on a full disk, with the work"] = (app.call("load_outputs_draft") or {}).get("mark")
        except RuntimeError as e:
            found["the app starts on a full disk"] = str(e)
        disk.empty()
        with App(work / "app", fresh=False, STORE=disk.place / "store.sqlite") as app:
            found["work kept once there is room again"] = app.refusal("save_outputs_draft", draft=draft(2_000_000, "second")) or "it worked"

    with App(work / "app") as app:
        app.call("save_outputs_draft", draft=draft(500_000, "first"))
        for held in (2, 8):
            other = sqlite3.connect(app.store, isolation_level=None, check_same_thread=False)
            other.execute("BEGIN IMMEDIATE")
            release = threading.Timer(held, lambda: other.execute("ROLLBACK"))
            release.start()
            begin = time.perf_counter()
            said = app.refusal("save_outputs_draft", draft=draft(1000, "held")) or "it worked"
            found[f"the store is held for {held} s"] = {"s": round(time.perf_counter() - begin, 1), "said": said}
            release.join()
            other.close()

    # Killed at twenty moments, spread over the time that a write of 10 MB takes. One that had ended already does not count.
    states, ended = {}, 0
    with App(work / "app") as app:
        whole = statistics.median(app.timed("save_outputs_draft", draft=draft(10_000_000, "first"))[0] for _ in range(5))
    for n in range(20):
        answered = threading.Event()

        def write():
            ignore(lambda: (app.call("save_outputs_draft", draft=draft(10_000_000, "second")), answered.set()))
        with App(work / "app") as app:
            app.call("save_outputs_draft", draft=draft(10_000_000, "first"))
            writer = threading.Thread(target=write)
            writer.start()
            time.sleep(whole * (n + 0.5) / 20)
            app.process.kill()
            writer.join()
        with App(work / "app", fresh=False) as app:
            mark = (app.call("load_outputs_draft") or {}).get("mark", "LOST")
        if answered.is_set():
            ended += 1
        else:
            states[mark] = states.get(mark, 0) + 1
    found["killed in the middle of a write, then opened"] = {**states, "had ended before, not counted": ended}
    return found


def ignore(what, *args, **kw):
    try:
        what(*args, **kw)
    except Exception:  # The app is gone, on purpose.
        pass


def page(work):
    """The built pages in a browser: the first page, with a small and a large thesis, on this processor and on one four times slower."""
    import shell
    from playwright.sync_api import sync_playwright
    from two_languages import WINDOW
    found = {}
    parts = ROOT / "dist/assets"
    found["scripts and styles, MB"] = {kind: round(sum(f.stat().st_size for f in parts.glob(f"*.{kind}")) / 1e6, 2) for kind in ("js", "css")}
    web = subprocess.Popen([sys.executable, "-m", "http.server", str(WEB), "--bind", "127.0.0.1", "--directory", ROOT / "dist"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        with App(work / "app") as app, sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))

            def new(slower=1):
                context = browser.new_context(viewport={"width": 1366, "height": 768})
                context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{PORT}'])")
                context.add_init_script("window.blocked = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.blocked.push(e.duration))).observe({ type: 'longtask', buffered: true })")
                tab = context.new_page()
                tab.set_default_timeout(120_000)
                devtools = context.new_cdp_session(tab)
                devtools.send("Performance.enable")
                devtools.send("Emulation.setCPUThrottlingRate", {"rate": slower})
                return context, tab, devtools

            def first_page(slower):
                times = []
                for _ in range(3):
                    context, tab, devtools = new(slower)
                    begin = time.perf_counter()
                    tab.goto(f"http://127.0.0.1:{WEB}/", wait_until="commit")
                    tab.locator(".home").wait_for()
                    ready = time.perf_counter() - begin
                    tab.wait_for_timeout(1500)
                    numbers = {m["name"]: m["value"] for m in devtools.send("Performance.getMetrics")["metrics"]}
                    times.append((ready, numbers["ScriptDuration"], max(tab.evaluate("window.blocked") or [0]) / 1000, numbers["JSHeapUsedSize"] / 1e6))
                    context.close()
                return dict(zip(("page is there s", "scripts s", "longest block s", "page memory MB"), (round(statistics.median(x), 2) for x in zip(*times))))

            for slower in (1, 4):
                found[f"first page, processor {slower} times slower"] = first_page(slower)
                print(f"  first page, {slower}: {found[f'first page, processor {slower} times slower']}", flush=True)

            # A data file, from the moment it is dropped on the window until the page shows its first rows.
            for size in SIZES:
                for slower in (1, 4):
                    context, tab, _ = new(slower)
                    tab.goto(f"http://127.0.0.1:{WEB}/")
                    tab.locator(".home").wait_for()
                    tab.wait_for_timeout(1500)
                    tab.evaluate("window.blocked = []")
                    begin = time.perf_counter()
                    tab.evaluate("(f) => window.dropped('drop', [f])", str(data_file(work, size)))
                    tab.locator(".da-look table").wait_for()
                    line = {"until it is shown s": round(time.perf_counter() - begin, 2), "longest block s": round(max(tab.evaluate("window.blocked") or [0]) / 1000, 2)}
                    found[f"{size} file, processor {slower} times slower"] = line
                    print(f"  {size} file, {slower}: {line}", flush=True)
                    context.close()

            # Twenty models with everything behind them, as a thesis can hold. One entry made in the page shows how the page keeps it.
            context, tab, _ = new()
            tab.goto(f"http://127.0.0.1:{WEB}/")
            tab.locator(".home").wait_for()
            shell.go(tab, shell.ANALYSIS)
            tab.get_by_role("button", name="جرّب استبيانًا جاهزًا").click()
            shell.example(tab, "هل يختلف الرضا بين الذكور والإناث؟")
            tab.locator(".an-result-title").wait_for()
            tab.wait_for_timeout(2500)
            context.close()
            draft = app.call("load_outputs_draft")
            app.open(data_file(work, (300, 70)))
            small, large = (app.analyse(*ask[:1], **ask[1])[2] for ask in (USUAL["two groups"], ("pls", dict(structure=model(6)))))
            for name, result in (("small results", small), ("PLS models of 6 axes", large)):
                items = [{**draft["items"][0], "id": f"00000000-0000-4000-8000-{i:012d}", "made": None, "result": {**result, "ranAt": f"2026-01-01T00:00:{i:02d}Z"}} for i in range(20)]
                big = {**draft, "items": items, "liveId": None}
                seconds = [app.timed("save_outputs_draft", draft=big)[0] for _ in range(3)]
                line = found[f"a thesis with 20 {name}"] = {"MB": round(len(json.dumps(big)) / 1e6, 1), "keep s": middle(seconds)}
                for slower in (1, 4):
                    line[f"first page, {slower} times slower"] = first_page(slower)
                    context, tab, _ = new(slower)
                    tab.goto(f"http://127.0.0.1:{WEB}/")
                    tab.locator(".home").wait_for()
                    tab.wait_for_timeout(2000)
                    begin = time.perf_counter()
                    shell.go(tab, shell.OUTPUT)
                    tab.locator(".sidepanel .outline-item").nth(19).wait_for()
                    line[f"open Output, {slower} times slower s"] = round(time.perf_counter() - begin, 2)
                    context.close()
                print(f"  20 {name}: {line}", flush=True)
            browser.close()
    finally:
        web.terminate()
    return found


PARTS = {f.__name__: f for f in (start, files, analyses, samples, stop, trouble, page)}


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("work", type=Path)
    ask.add_argument("parts", nargs="*", choices=[*PARTS, []], default=[])
    ask.add_argument("--cores", type=int, help="how many cores the app, R and the browser may use")
    ask.add_argument("--people", type=int, nargs="*", help="the sizes of the studies of `samples`")
    ask.add_argument("--port", type=int, help="another port, for two at once in two folders")
    given = ask.parse_args()
    global PORT, WEB, PEOPLE
    PORT, PEOPLE = given.port or PORT, given.people or PEOPLE
    WEB = PORT + 1
    if given.cores:
        os.sched_setaffinity(0, set(sorted(os.sched_getaffinity(0))[: given.cores]))
    if not APP.exists():
        sys.exit(f"{APP} is missing. Build it first, see the top of this file.")
    work = given.work.resolve()
    work.mkdir(parents=True, exist_ok=True)
    for name in given.parts or PARTS:
        print(name, flush=True)
        found = PARTS[name](work)
        marked = f"{name}-{given.cores}-cores" if given.cores else name
        (work / f"{marked}.json").write_text(json.dumps(found, indent=1, ensure_ascii=False), encoding="utf-8")
        print(json.dumps(found, indent=1, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
