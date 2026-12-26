"""Writes a small SPSS file (.sav) as SPSS lays it out, so that the scripts need neither SPSS nor a library for it."""
import struct
import sys

EMPTY = -sys.float_info.max


def _record(kind, size, count, data):
    return struct.pack("<4i", 7, kind, size, count) + data


def write(path, columns, rows, letters="utf-8", says=65001):
    """columns: (name, label, {value: text}, values that mean no answer); every column holds numbers, and None is an empty cell.

    letters: how the texts are stored. says: what the file itself says about that; an old Arabic SPSS said nothing useful (2).
    """
    def fixed(text, size):
        return text.encode(letters)[:size].ljust(size)

    def whole(data, step):
        return data + b" " * (-len(data) % step)

    out = b"$FL2" + b"@(#) SPSS DATA FILE an invented study".ljust(60)
    out += struct.pack("<5id", 2, len(columns), 0, 0, len(rows), 100.0)
    out += b"01 Jan 1210:00:00" + b" " * 64 + b"\0" * 3
    number = 5 << 16 | 8 << 8
    for i, (name, label, _, missing) in enumerate(columns):
        text = label.encode(letters)[:250]
        out += struct.pack("<6i", 2, 0, 1, len(missing), number, number) + f"V{i + 1}".encode().ljust(8)
        out += struct.pack("<i", len(text)) + whole(text, 4) + struct.pack(f"<{len(missing)}d", *missing)
    for i, (_, _, texts, _) in enumerate(columns):
        if not texts:
            continue
        out += struct.pack("<2i", 3, len(texts))
        for value, said in texts.items():
            said = said.encode(letters)[:120]
            out += struct.pack("<d", value) + whole(bytes([len(said)]) + said, 8)
        out += struct.pack("<3i", 4, 1, i + 1)
    out += _record(3, 4, 8, struct.pack("<8i", 15, 0, 0, -1, 1, 1, 2, says))
    out += _record(4, 8, 3, struct.pack("<3d", EMPTY, sys.float_info.max, struct.unpack("<d", b"\xfe\xff\xff\xff\xff\xff\xef\xff")[0]))
    names = "\t".join(f"V{i + 1}={c[0]}" for i, c in enumerate(columns)).encode(letters)
    out += _record(13, 1, len(names), names)
    if says == 65001:
        out += _record(20, 1, 5, b"UTF-8")
    out += struct.pack("<2i", 999, 0)
    for row in rows:
        out += struct.pack(f"<{len(row)}d", *[EMPTY if v is None else v for v in row])
    path.write_bytes(out)
