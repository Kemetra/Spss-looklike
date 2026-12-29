"""Where a PDF puts the numbers and words of a report, read from the places of its words on the page (pdftotext -bbox).

A row counts as found when all its cells stand on one line, each under the one before it in the direction of the table, below the row before,
and each number is drawn with its own sign in front. The reader gives Arabic letters in the order in which they are drawn, from left to right.
"""
import html
import re
import subprocess
from bisect import bisect_left
from collections import Counter, defaultdict

MARKS = re.compile("[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\u064b-\u065f\u0670]")
WORD = re.compile(r'<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">(.*?)</word>|(<page )', re.S)
MARK = re.compile("[\u064b-\u065f]")
TWICE = re.compile("([\u0620-\u064a]{0,2}[\u064b-\u065f]+[\u0620-\u064a]?)(?:\\s*\\1)+")
ARABIC = re.compile("[\u0620-\u064a]")
SIGNED = re.compile(r"[-−]?\d+(?:\.\d+)?|[-−]?\.\d+")
# Numbers with a sign between them, such as a date, a range of a scale or the two ends of an interval.
RANGE = re.compile(r"\d[\d.]*(?:(?:\s*[-–/×]\s*|, )[-−]?[\d.]*\d)+")
# Points. The cells of a row have the same middle, and two rows are further apart than that.
LINE = 6.0


def bare(text):
    """The signs that a person sees, without the spaces. In a part that is read from the left a file writes the English comma."""
    return re.sub(r"\s+", "", MARKS.sub("", str(text))).replace("،", ",").replace("؛", ";")


def once(words):
    """A letter with a small mark is two drawings, and both may carry the text of the whole: "رقمًا" comes out with two م, one over the other."""
    kept = []
    for w in sorted(words, key=lambda w: -len(w[4])):
        if not (MARK.search(w[4]) and any(w[4] in k[4] and k[0] - 3 < w[0] < k[2] + 3 for k in kept)):
            kept.append(w)
    return sorted(kept)


class Piece:
    """Words beside each other on one line."""

    def __init__(self, words, page):
        self.x0, self.x1 = min(w[0] for w in words), max(w[2] for w in words)
        self.y = sum((w[1] + w[3]) / 2 for w in words) / len(words)
        self.high = max(w[3] - w[1] for w in words)
        self.page = page
        self.drawn = " ".join(w[4] for w in once(words))
        while (short := TWICE.sub(r"\1", self.drawn)) != self.drawn:
            self.drawn = short
        self.text = bare(self.drawn)
        self.letters = "".join(sorted(self.text))


def space(word):
    """More than the space between two words of one cell: the letters of an Arabic font are higher, and its spaces are smaller."""
    return (word[3] - word[1]) * (0.36 if ARABIC.search(word[4]) else 0.42)


def pieces(path):
    out = subprocess.run(["pdftotext", "-bbox", path, "-"], capture_output=True, check=True, text=True).stdout
    pages = []
    for x0, y0, x1, y1, text, new in WORD.findall(out):
        if new:
            pages.append([])
        elif bare(html.unescape(text)):
            pages[-1].append((float(x0), float(y0), float(x1), float(y1), html.unescape(text)))
    found = []
    for n, words in enumerate(pages):
        lines = []
        for w in sorted(words, key=lambda w: w[1] + w[3]):
            y = (w[1] + w[3]) / 2
            if lines and y - lines[-1][0] < 3.5:
                lines[-1][1].append(w)
            else:
                lines.append((y, [w]))
        for _, line in lines:
            line.sort()
            cell = [line[0]]
            for w in line[1:]:
                if w[0] - max(c[2] for c in cell) > min(space(w), space(cell[-1])):
                    found.append(Piece(cell, n))
                    cell = []
                cell.append(w)
            found.append(Piece(cell, n))
    return found


def phrases(text):
    return Counter("".join(sorted(re.sub(r"\s", "", p))) for p in re.findall(r"[\u0620-\u064a][\u0620-\u064a\s]*", MARKS.sub("", text)))


def same(piece, words, whole, rtl):
    """Whether the piece shows these words of a longer text, which are written in the order of reading."""
    want = bare(words)
    if piece.text == want:
        return True
    if not ARABIC.search(whole):
        # Numbers and English are drawn as they are written. An arrow from one English name to another is read from the right, in Arabic.
        turned = [sorted(p) for p in piece.text.split("←")][::-1]
        return "←" in want and rtl and turned == [sorted(p) for p in want.split("←")]
    if piece.letters != "".join(sorted(want)):
        return False
    # A sign that slipped behind its number makes another number, and so does a range or a date that is turned round.
    words = MARKS.sub("", words)
    if Counter(SIGNED.findall(MARKS.sub("", piece.drawn))) != Counter(SIGNED.findall(words)) or any(bare(r) not in piece.text for r in RANGE.findall(words)):
        return False
    if not rtl:
        return phrases(piece.drawn) == phrases(words)
    # The Arabic words, from the right. Two letters that are drawn as one come out in either order, so each word is taken as its letters.
    letters = "".join(ARABIC.findall(piece.text))[::-1]
    at = 0
    for word in re.findall("[\u0620-\u064a]+", words):
        if sorted(letters[at : at + len(word)]) != sorted(word):
            return False
        at += len(word)
    return True


class Place:
    """Where a text stands: its lines are under each other."""

    def __init__(self, lines):
        self.lines = lines
        # A paragraph that goes on to the next page stands where it begins.
        self.at = (lines[0].page, (lines[0].y + (lines[-1].y if lines[-1].page == lines[0].page else lines[0].y)) / 2)
        self.x0, self.x1 = min(p.x0 for p in lines), max(p.x1 for p in lines)


class Paper:
    def __init__(self, path, rtl):
        self.rtl = rtl
        self.all = pieces(path)
        self.by = defaultdict(list)
        for p in self.all:
            self.by[p.letters].append(p)
        self.kept = {}

    def places(self, words):
        """Every place where these words stand, on one line or on lines under each other."""
        words = MARKS.sub("", words).strip()
        if words not in self.kept:
            self.kept[words] = sorted((Place(s) for s in self.stacks(words, words, None)), key=lambda p: p.at)
        return self.kept[words]

    def cells(self, words):
        """The places of a cell or a title, which never goes on to the next page."""
        return [p for p in self.places(words) if p.lines[0].page == p.lines[-1].page]

    def stacks(self, words, whole, above):
        # A line ends at a space, or after a sign inside a word.
        ends = {len(bare(words[: m.end()])): m.end() for m in re.finditer(r"\s+|[^\w\s]|$", words)}
        found = []
        for end in ends.values():
            line = words[:end]
            for p in self.by.get("".join(sorted(bare(line))), []):
                if above:
                    under = p.page == above.page and 0 < p.y - above.y < 1.9 * max(p.high, above.high, 11) and any(abs(a - b) < 3 for a, b in ((p.x0, above.x0), (p.x1, above.x1), (p.x0 + p.x1, above.x0 + above.x1)))
                    if not under and not (p.page == above.page + 1 and p.y < 130 and above.y > 680):
                        continue
                if same(p, line, whole, self.rtl):
                    rest = words[end:].strip()
                    found += [[p, *more] for more in self.stacks(rest, whole, p)] if rest else [[p]]
        return found

    def heads(self, text, start, end):
        return [(p.x0, p.x1) if not self.rtl else (-p.x1, -p.x0) for name in names(text) for p in self.cells(name) if start < p.at < end]

    def row(self, cells, after=(-1, 0.0), before=(10**6, 0.0)):
        """The first place of a row between two places: its cells on one line, one after the other in the direction of the table."""
        full = [(c, self.cells(text)) for c, text in enumerate(cells) if bare(text)]
        if not full:
            return after, {}
        for first in min((places for _, places in full), key=len):
            if not after < first.at < before:
                continue
            found = {}
            edge = None
            for c, places in full:
                level = [p for p in places if p.at[0] == first.at[0] and abs(p.at[1] - first.at[1]) < LINE]
                level = [(p.x0, p.x1) if not self.rtl else (-p.x1, -p.x0) for p in level]
                level = [p for p in level if edge is None or p[0] > edge]
                if not level:
                    break
                found[c] = min(level)
                edge = found[c][1]
            else:
                return first.at, found
        return None, {}

    def tables(self, tables):
        """What is not right with the tables of a file, in their order. The rows of each stand between its title and the title of the next one."""
        wrong, starts, at = [], [], (-1, 0.0)
        for t in tables:
            name = t["title"].replace(f" ({t.get('term')})", "", 1).replace("\n", " ")
            here = next((p.at for p in self.cells(name) if p.at > at), None) if bare(name) else at
            if here is None:
                wrong.append(("title of a table", t["title"]))
            else:
                at = here
            starts.append(at)
        for t, start, end in zip(tables, starts, [*starts[1:], (10**6, 0.0)]):
            wrong += self.table(t, start, end)
        return wrong

    def table(self, table, start, end):
        wrong, rows, at = [], [], start
        for cells in table["rows"]:
            here, found = self.row(cells, at, end)
            if here is None:
                wrong.append(("row", table["title"], cells))
                continue
            at = here
            rows.append((cells, here, found))
        if not rows:
            return wrong
        # Each column has its own strip of the page.
        strips = [[f[c] for *_, f in rows if c in f] for c in range(len(table["headers"]))]
        for c, text in enumerate(lowest(table)):
            if not bare(text):
                continue
            over = [h for h in self.heads(text, start, rows[0][1]) if not strips[c] or h[0] < max(s[1] for s in strips[c]) and min(s[0] for s in strips[c]) < h[1]]
            if not over:
                wrong.append(("heading", table["title"], table["headers"][c]))
            strips[c] += over[:1]
        # The upper heading of several columns stands over them.
        c = 0
        for head in table["heads"]:
            under = [s for strip in strips[c : c + len(head["parts"])] for s in strip]
            c += len(head["parts"]) or 1
            if head["parts"] and under and not any(h[0] < max(s[1] for s in under) and min(s[0] for s in under) < h[1] for h in self.heads(head["text"], start, rows[0][1])):
                wrong.append(("heading", table["title"], head["text"]))
        strips = [(min(s[0] for s in strip), max(s[1] for s in strip)) if strip else None for strip in strips]
        told = [(c, s) for c, s in enumerate(strips) if s]
        for (a, one), (b, other) in zip(told, told[1:]):
            if one[1] > other[0]:
                wrong.append(("columns over each other", table["title"], table["headers"][a], table["headers"][b]))
        for cells, here, _ in rows:
            for c, text in enumerate(cells[: len(strips)]):
                if not bare(text) and strips[c] and c:
                    low, high = strips[c]
                    if any(p.page == here[0] and abs(p.y - here[1]) < LINE and (p.x0 < high and low < p.x1 if not self.rtl else -p.x1 < high and low < -p.x0) for p in self.all):
                        wrong.append(("something in an empty cell", table["title"], cells))
        return wrong


def lowest(table):
    """The headings right above the columns: the parts, where a heading has parts."""
    if not any(h["parts"] for h in table["heads"]):
        return table["headers"]
    return [part for h in table["heads"] for part in (h["parts"] or [h["text"]])]


def names(heading):
    """A heading may have its English name on a line of its own, without the brackets. "2 %" of an answer "2" is read from the right in Arabic."""
    heading = MARKS.sub("", heading)
    found = re.fullmatch(r"(.*) \(([^()]*)\)", heading)
    share = re.fullmatch(r"(\d+) %", heading)
    return [heading, *([f"{found[1]} {found[2]}"] if found else []), *([f"% {share[1]}"] if share else [])]
