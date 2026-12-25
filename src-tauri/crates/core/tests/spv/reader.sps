TITLE "Trial of the reader".
DATA LIST LIST /group (F8.0) answer (F8.0) day (ADATE10) length (F8.2).
BEGIN DATA
1 1 01/15/2025 1.5
1 2 02/20/2025 2.5
2 1 03/25/2025 0.05
2 2 12/31/2024 4
2 9 11/30/2024 5
END DATA.
MISSING VALUES answer (9).
VARIABLE LABELS answer 'إجابة السؤال' length 'Length < 5 & more'.
VALUE LABELS group 1 'أ' 2 'ب' /answer 1 'نعم' 2 'لا'.
FREQUENCIES answer /STATISTICS=NONE.
DESCRIPTIVES length day.
CROSSTABS answer BY group /CELLS=COUNT ROW.
CROSSTABS answer BY group BY day /CELLS=COUNT.
CTABLES /TABLE group BY answer [COUNT] BY day [C] /TITLES CAPTION='Notes for the reader'.
CORRELATIONS length WITH group.
FREQUENCIES answer /FORMAT=NOTABLE /STATISTICS=NONE /BARCHART.
NOSUCHCOMMAND.
