"""Where a PDF puts the numbers and words of a report, read from the places of its words on the page (pdftotext -bbox).

A row counts as found when all its cells stand on one line, each under the one before it in the direction of the table, below the row before,
and each number is drawn with its own sign in front. The reader gives Arabic letters in the order in which they are drawn, from left to right.
"""
import html
import re
import subprocess
from collections import defaultdict

MARKS = re.compile("[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\u064b-\u065f\u0670]")
WORD = re.compile(r'<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">(.*?)</word>|(<page )', re.S)
MARK = re.compile("[\u064b-\u065f]")
TWICE = re.compile("([\u0620-\u064a]{0,2}[\u064b-\u065f]+[\u0620-\u064a]?)(?:\\s*\\1)+")
ARABIC = re.compile("[\u0620-\u064a]")
# What has to stand in its order: numbers with their signs, English words, and stretches of Arabic letters.
TOKEN = re.compile(r"[-−]?\d+(?:\.\d+)?|[-−]?\.\d+|[A-Za-z]+|ا+")
# A name in Arabic inside an English sentence, with the numbers in it. A list of names follows from the left where the app marked it for that,
# and from the right elsewhere.
NAMES = [
    re.compile("[\u0620-\u064a](?:(?:[\u0620-\u064a\\s\\d.،:/×↔%s-]|\\([^()A-Za-z]*\\))*(?:[\u0620-\u064a]|\\([^()A-Za-z]*\\)))?(?:[\\s\\d:+-]*$)?" % comma)
    for comma in ("", ",")
]
# Points. The cells of a row have the same middle, and two rows are further apart than that.
LINE = 6.0


def plain(text):
    """A text without its marks. The plus sign between the names of a recipe has a mark at each side, for the direction of the line. Another one stands for it here, a wide one in Arabic
    and a small one in English, because each name is a part of its own."""
    return MARKS.sub("", text.replace("\u200f+\u200f", "＋").replace("\u200e+\u200e", "﹢"))


def bare(text):
    """The signs that a person sees, without the spaces. In a part that is read from the left a file writes the English comma."""
    return re.sub(r"\s+", "", MARKS.sub("", str(text))).replace("＋", "+").replace("﹢", "+").replace("،", ",").replace("؛", ";")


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


# More than this share of the height of the letters is a new cell, and not the next word: Arabic letters are higher, and their spaces smaller.
# A second, wider one is for fonts with wide spaces. A smaller one would let the beginning of a longer sentence pass for the whole.
def space(word, wide):
    return (word[3] - word[1]) * (0.6 if wide else 0.36 if ARABIC.search(word[4]) else 0.42)


def words_of(path):
    """The words of a PDF with their places."""
    return subprocess.run(["pdftotext", "-bbox", path, "-"], capture_output=True, check=True, text=True).stdout


def pieces(out):
    """The pieces of every line, those that the usual space makes first, and the height of a page."""
    pages = []
    for x0, y0, x1, y1, text, new in WORD.findall(out):
        if new:
            pages.append([])
        # A small mark over a letter is drawn higher and takes no room. Its text is the whole letter, which is there already.
        elif bare(html.unescape(text)) and not (ARABIC.search(text) and float(x1) - float(x0) < 0.01):
            pages[-1].append((float(x0), float(y0), float(x1), float(y1), html.unescape(text)))
    usual, other = [], []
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
            known = set()
            for wide in (False, True):
                start, end = 0, line[0][2]
                for i, w in enumerate([*line[1:], None], 1):
                    if w is None or w[0] - end > min(space(w, wide), space(line[i - 1], wide)):
                        if (start, i) not in known:
                            known.add((start, i))
                            (other if wide else usual).append(Piece(line[start:i], n))
                        start, end = i, 0
                    end = max(end, w[2]) if w else 0
    return usual, other, float(re.search(r'<page width="[\d.]+" height="([\d.]+)"', out)[1])


def comma(words):
    """Inside a bracket of numbers the files write the English comma, which does not cut it in two."""
    return re.sub("\\([^()\u0620-\u064a]*[<>=][^()\u0620-\u064a]*(?=[()])", lambda m: m[0].replace("،", ","), words)


def drawn_from_right(words):
    """An Arabic line as it is drawn, from left to right: what is not Arabic keeps its own direction, and the parts follow each other from the right."""
    parts = re.findall("[^\u0620-\u064a،؛؟«»←＋\n]+|[\u0620-\u064a،؛؟«»←＋\n]+", words)
    # In "عددها 5 (n = 220)" the number belongs to the words before it.
    parts = [q for part in parts for q in (re.split(r"(?<=[\d%]) (?=\()", part, maxsplit=1) if re.match(r"[^\w.(+−-]*[\d.,%+−-]+ \(", part) else [part])]
    out = []
    for part in parts:
        if ARABIC.search(part) or not re.search("[A-Za-z0-9]", part):
            out.append(part[::-1])
            continue
        # The spaces, dashes and brackets at the sides of a part are not of it.
        first, inner, last = re.fullmatch(r"([^\w.<>=≤≥+−-]*)(.*?)([^\w%*]*)", part, re.S).groups()
        out += [first[::-1], inner, last[::-1]]
    return " ".join(out[::-1])


def tokens(text):
    """Where the numbers, the English words and the Arabic letters stand, in the order of the line. Two letters that are drawn as one come out in either order, so only their number counts here."""
    return TOKEN.findall(re.sub(r"(?<=ا)\s+(?=ا)", "", ARABIC.sub("ا", MARKS.sub("", text))))


def named(text, names, turn=False):
    """An English line as it is drawn. The Arabic names in it are read from the right, each stretch of letters in one order."""

    def name(found):
        shown = drawn_from_right(found[0]) if turn else found[0]
        return re.sub("[\u0620-\u064a][\u0620-\u064a\\s]*", lambda m: "".join(sorted(re.sub(r"\s", "", m[0]))), shown)

    # A colon or a comma may stand at either side of the number that it touches.
    return re.findall(r"[-−]?\d[\d.]*\d|[-−]?\.?\d|[^:,;.]", bare(names.sub(name, MARKS.sub("", text))))


def from_right(piece, words):
    """Whether the piece shows an Arabic line. A sign that slipped behind its number makes another number, and a range, a date or two numbers that changed places are another order."""
    if tokens(piece.drawn) != tokens(drawn_from_right(comma(words))):
        return False
    # The Arabic words, from the right, each as its letters.
    letters = "".join(ARABIC.findall(piece.text))[::-1]
    at = 0
    for word in re.findall("[\u0620-\u064a]+", MARKS.sub("", words)):
        if sorted(letters[at : at + len(word)]) != sorted(word):
            return False
        at += len(word)
    return True


def same(piece, words, whole, rtl):
    """Whether the piece shows these words of a longer text, which are written in the order of reading."""
    want = bare(words)
    if piece.text == want:
        return True
    if piece.letters != "".join(sorted(want)):
        return False
    if rtl:
        return bool(re.search("[\u0620-\u064a،؛←＋]", whole)) and from_right(piece, words)
    # A label that begins with an Arabic word is read from the right in an English file too, but not a recipe: its marks keep it from the left.
    first = re.search(r"[^\W\d_]", whole)
    return bool(ARABIC.search(whole)) and (any(named(piece.drawn, n) == named(words, n, turn=True) for n in NAMES) or "﹢" not in whole and bool(ARABIC.match(first[0])) and from_right(piece, words))


class Place:
    """Where a text stands: its lines are under each other."""

    def __init__(self, lines):
        self.lines = lines
        # A paragraph that goes on to the next page stands where it begins.
        self.at = (lines[0].page, (lines[0].y + (lines[-1].y if lines[-1].page == lines[0].page else lines[0].y)) / 2)
        self.x0, self.x1 = min(p.x0 for p in lines), max(p.x1 for p in lines)


class Paper:
    def __init__(self, words, rtl):
        self.rtl = rtl
        self.all, other, self.high = pieces(words)
        self.by = defaultdict(list)
        for p in [*self.all, *other]:
            self.by[p.letters].append(p)
        self.kept = {}
        # The pieces that belong to a row that was looked for.
        self.used = defaultdict(list)

    def places(self, words):
        """Every place where these words stand, on one line or on lines under each other."""
        words = plain(words).strip()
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
                    if not under and not (p.page == above.page + 1 and p.y < 0.16 * self.high and above.y > 0.8 * self.high):
                        continue
                if same(p, line, whole, self.rtl):
                    rest = words[end:].strip()
                    found += [[p, *more] for more in self.stacks(rest, whole, p)] if rest else [[p]]
        return found

    def span(self, p):
        """From where to where, in the direction of the table."""
        return (-p.x1, -p.x0) if self.rtl else (p.x0, p.x1)

    def heads(self, text, start, end):
        return [self.span(p) for name in names(text) for p in self.cells(name) if start < p.at < end]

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
                level = [(*self.span(p), p) for p in level]
                level = [p for p in level if edge is None or p[0] > edge]
                if not level:
                    break
                nearest = min(level, key=lambda p: p[:2])
                found[c] = nearest[:2]
                edge = found[c][1]
                for line in nearest[2].lines:
                    self.used[line.page].append(line)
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
            further = [p.at for p in self.cells(continued(t, self.rtl)) if start < p.at < end] if bare(t["title"]) else []
            wrong += self.divided(t, [start, *further], end) if further else self.table(t, start, end)
        return wrong

    def divided(self, table, starts, end):
        """What is not right with a table whose columns go on in further parts, each under its own title. The parts hold every column once and in order, but the page alone
        knows where one ends and the next begins. So each way to share them out is tried, and the one that the page shows best is the measure. Nothing is let pass:
        whatever that one lacks is wrong."""
        columns, places = len(table["headers"]), list(zip(starts, [*starts[1:], end]))
        used = self.used
        # How much is not there of the columns from `a` to `b` in one part, and the column without which its rows would be there.
        known = {}

        def lost(n, a, b):
            if (n, a, b) not in known:
                self.used = defaultdict(list)
                there = lambda own: sum(self.found(some(table, own), *places[n]))
                own = list(range(a, b))
                rows, gone = there(own), None
                if not rows and len(own) > 1:
                    gone = next((c for c in own if there([x for x in own if x != c])), None)
                # A column with nothing but empty cells is in the part that has its heading.
                loose = 0 if rows < len(table["rows"]) else min(len(self.table(some(table, own), *places[n])), 40) / 100
                known[n, a, b] = (len(table["rows"]) - rows - (0.5 if gone else 0) + loose, gone)
            return known[n, a, b]

        # The best way to put the first columns into the first parts: what is lost, and where each part begins.
        best = {1: (0, [])}
        for n in range(len(places)):
            best = {
                b: min((best[a][0] + lost(n, a, b)[0], [*best[a][1], (a, b)]) for a in best if a < b)
                for b in range(n + 2, columns + 1)
                if (b == columns or n + 1 < len(places)) and any(a < b for a in best)
            }
        self.used = used
        if columns not in best:
            return [("more parts than columns", table["title"])]
        wrong = []
        for n, (a, b) in enumerate(best[columns][1]):
            own, gone = list(range(a, b)), lost(n, a, b)[1]
            self.used = used
            if gone:
                wrong.append(("a column is missing", table["title"], table["headers"][gone]))
                own.remove(gone)
            wrong += self.table(some(table, own), *places[n])
        return wrong

    def found(self, table, start, end):
        """Which rows are there, one under the other."""
        at, there = start, []
        for cells in table["rows"]:
            here, _ = self.row(cells, at, end)
            there.append(here is not None)
            at = here or at
        return there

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
            if not strips[c]:
                # Nothing under the heading says which of several like it is meant. It stands between the columns beside it.
                low = max((s[1] for strip in strips[:c] for s in strip), default=-(10**6))
                high = min((s[0] for strip in strips[c + 1 :] for s in strip), default=10**6)
                over.sort(key=lambda h: not low < h[0] < h[1] < high)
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
                if not bare(text) and strips[c]:
                    low, high = strips[c]
                    if any(p.page == here[0] and abs(p.y - here[1]) < LINE and self.span(p)[0] < high and low < self.span(p)[1] for p in self.all):
                        wrong.append(("something in an empty cell", table["title"], cells))
        return wrong + self.beside(table, rows) + self.more(table, rows, strips, start, end)

    def beside(self, table, rows):
        """What stands on the lines of the rows and is in no cell of them: a column too many. It is named where another column has the same cells."""
        extra = defaultdict(dict)
        for r, (_, (page, y), _) in enumerate(rows):
            for p in self.all:
                if p.page == page and abs(p.y - y) < LINE and not any(abs(u.y - p.y) < LINE and u.x0 < p.x1 and p.x0 < u.x1 for u in self.used[page]):
                    at = next((x for x in extra if abs(x - (p.x0 + p.x1) / 2) < 12), (p.x0 + p.x1) / 2)
                    extra[at][r] = p.text
        whole = table.get("whole", table)
        name = lambda cells: next((h for c, h in enumerate(whole["headers"]) if all(any(row[0] == rows[r][0][0] and bare(row[c]) == text for row in whole["rows"]) for r, text in cells.items())), "")
        return [("a column too many", table["title"], name(cells), *cells.values()) for cells in extra.values()]

    def more(self, table, rows, strips, start, end):
        """Lines between the rows of the table, or right over or under one, with a number under a heading and something else beside it, that no row of the report has."""
        ys = defaultdict(list)
        for _, (page, y), _ in rows:
            ys[page].append(y)
        apart = max([b - a for on in ys.values() for a, b in zip(sorted(on), sorted(on)[1:])], default=26)
        heads = {bare(w).strip("%") for x in [*table["headers"], *lowest(table)] for w in [x, *x.split()]}
        first = rows[0][1]
        over = [max(at) for text in lowest(table) if (at := [p.at for n in names(text) for p in self.cells(n) if start < p.at < first])]
        under = min((y for page, y in over if page == first[0]), default=first[1])
        lines = defaultdict(set)
        for p in self.all:
            on = ys.get(p.page)
            if not on or not start < (p.page, p.y) < end or any(abs(u.y - p.y) < LINE and u.x0 < p.x1 and p.x0 < u.x1 for u in self.used[p.page]):
                continue
            # Over the first row stand the headings, which may hold a number too.
            top = p.page == first[0] and p.y > under and re.fullmatch(r"[\d.,<>=%\[\]−-]+", p.text) and p.text.strip("%") not in heads
            if (top or min(on) < p.y) and p.y < max(on) + 1.3 * apart:
                low, high = self.span(p)
                within = [c for c, s in enumerate(strips) if s and low < s[1] + 1 and s[0] - 1 < high]
                if len(within) == 1:
                    lines[p.page, round(p.y)].add((within[0], bool(within[0] and re.search(r"\d", p.text))))
        return [("a row too many", table["title"], where) for where, columns in lines.items() if len({c for c, _ in columns}) > 1 and any(number for _, number in columns)]


def continued(table, rtl):
    """The title over a further part of a table, as `table_shape.rs` writes it."""
    title = table["title"].replace(f" ({table.get('term')})", "", 1)
    first, line, rest = title.partition("\n")
    if rtl:
        return f"تابع {title}".replace("\n", " ") if first.startswith("جدول") else f"تابع: {title}".replace("\n", " ")
    return f"{first} (continued){line}{rest}".replace("\n", " ")


def some(table, columns):
    """A part of a table: the names of its rows and these columns, under their own headings."""
    heads, c = [table["heads"][0]], 0
    for head in table["heads"]:
        parts = [(part, c + i) for i, part in enumerate(head["parts"])]
        if own := [part for part, at in parts if at in columns]:
            heads.append({"text": head["text"], "parts": own})
        elif not parts and c in columns:
            heads.append(head)
        c += len(parts) or 1
    pick = lambda row: [row[0], *(row[c] if c < len(row) else "" for c in columns)]
    return {**table, "headers": pick(table["headers"]), "heads": heads, "rows": [pick(row) for row in table["rows"]], "whole": table}


def lowest(table):
    """The headings right above the columns: the parts, where a heading has parts."""
    if not any(h["parts"] for h in table["heads"]):
        return table["headers"]
    return [part for h in table["heads"] for part in (h["parts"] or [h["text"]])]


def names(heading):
    """A heading may have its English name on a line of its own, without the brackets. "2 %" of an answer "2" is read from the right in Arabic."""
    heading = plain(heading)
    found = re.fullmatch(r"(.*) \(([^()]*)\)", heading)
    share = re.fullmatch(r"(\d+) %", heading)
    return [heading, *([f"{found[1]} {found[2]}"] if found else []), *([f"% {share[1]}"] if share else [])]
