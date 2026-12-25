"""An invented Excel file like the one a student has, and what the Word file must say about it.

make_excel.py write FILE.xlsx
make_excel.py read FILE.docx     prints every cell of its tables, one row in a line
"""
import statistics
import sys

ROWS = [("أنثى" if i % 2 else "ذكر", 20 + i % 15, 3 + (i % 5) * 0.25 + (0.5 if i % 2 else 0)) for i in range(60)]

if sys.argv[1] == "write":
    import openpyxl

    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = "الردود"
    sheet.append(["النوع", "العمر", "الرضا"])
    for row in ROWS:
        sheet.append(row)
    book.save(sys.argv[2])
    for group in ("أنثى", "ذكر"):
        print(f"{statistics.mean(r[2] for r in ROWS if r[0] == group):.2f}")
else:
    import docx

    sys.stdout.reconfigure(encoding="utf-8")
    for table in docx.Document(sys.argv[2]).tables:
        for row in table.rows:
            print(" | ".join(c.text for c in row.cells))
