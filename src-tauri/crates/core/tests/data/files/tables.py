"""Writes tables.xlsx: made-up answers in every kind of cell that a study can have. LibreOffice makes the other two from it:

  python3 tables.py && soffice --headless --convert-to ods tables.xlsx && soffice --headless --convert-to xls tables.xlsx
"""
import datetime as dt

import openpyxl

book = openpyxl.Workbook()
sheet = book.active
sheet.title = "الردود"
sheet.append(["كود", "phone", "card", "start", "day", "clock", "spent", "share", "paid", "agreed", "group", "country", "rate", "reaction", "late"])
COUNTRY = ["مصر", "NA", "السودان", "مصر", "NA", "ليبيا"]
for i in range(6):
    start = dt.datetime(2024, 3, 25 + i, 10 + i, 30, 15)
    spent = dt.timedelta(hours=30 if i == 1 else 1, minutes=10 + i)
    sheet.append([f"{i + 1:03d}", f"0100123456{i}", f"62100000000000{i:04d}", start, start.date(), start.time(), spent, 0.355 + i / 100, 12.5 + i, i % 2 == 0, None, COUNTRY[i], 0.3 + i, dt.time(0, 0, 1 + i, 234000), dt.timedelta(hours=-2 if i == 0 else 1)])
    row = sheet.max_row
    sheet.cell(row, 7).number_format = "[h]:mm:ss"
    sheet.cell(row, 8).number_format = "0%"
    sheet.cell(row, 9).number_format = '"$"#,##0.00'
    sheet.cell(row, 14).number_format = "mm:ss.000"
    sheet.cell(row, 15).number_format = "[h]:mm:ss"
for name, first, last in [("A", 2, 4), ("B", 5, 7)]:
    sheet.cell(first, 11).value = name
    sheet.merge_cells(start_row=first, end_row=last, start_column=11, end_column=11)
book.save("tables.xlsx")
