* Made-up answers with everything that an SPSS file can say about them. PSPP writes study.sav from this: pspp study.sps.
SET DECIMAL=DOT.
DATA LIST LIST (",") /id (A6) idn (F8.0) sex (F1.0) age (F3.0) q1 (F2.0) q2 (F2.0) half (F4.1) region (A3) city (A8) birth (ADATE10) start (DATETIME20) spent (TIME8) paid (DOLLAR10.2) share (PCT6.1) big (F20.0) w (F8.4) mon (MOYR8) wk (WKDAY3) mm (MONTH3) opt1 (F1.0) opt2 (F1.0) empty (F8.0).
BEGIN DATA
007,1,1,34,5,99,1.5,N,Cairo,03/25/1990,25-MAR-2024 10:30:15,1:10:10,12.50,35.5,12345678901234567,1.2345,JAN 2024,MON,JAN,1,0,
07,2,2,41,4,98,2.5,S,Giza,03/26/1990,26-MAR-2024 11:30:15,30:10:10,13.50,36.5,12345678901234568,0.8,FEB 2024,TUE,FEB,0,1,
7,3,1,999,3,3,1.5,E,Cairo,03/27/1990,27-MAR-2024 12:30:15,0:10:10,14.50,37.5,3,1.1,MAR 2024,WED,MAR,1,1,
0010,4,2,55,-1,2,2.5,N,Giza,03/28/1990,28-MAR-2024 13:30:15,0:10:11,15.50,38.5,4,0.9,APR 2024,THU,APR,0,0,
0011,5,1,28,2,1,,W,Aswan,03/29/1990,29-MAR-2024 14:30:15,0:10:12,16.50,39.5,5,1,MAY 2024,FRI,MAY,1,0,
0012,6,2,30,1,97,2.5,X,Cairo,03/30/1990,30-MAR-2024 15:30:15,0:10:13,17.50,40.5,6,1,JUN 2024,SAT,JUN,1,0,
END DATA.
VARIABLE LABELS sex 'النوع' /q1 'أنا راضٍ عن عملي' /city 'المدينة'.
VALUE LABELS sex 1 'ذكر' 2 'أنثى' /q1 -1 'لا ينطبق' 1 'لا أوافق بشدة' 5 'أوافق بشدة' /q2 97 'رفض' 98 'لا أعرف' 99 'لم يجب' 1 'قليل' /half 1.5 'منخفض' 2.5 'مرتفع' /region 'N' 'Other' 'S' 'Other' 'E' 'East' 'W' 'West'.
MISSING VALUES age (999) q1 (-1) q2 (97 THRU HIGHEST) region ('X').
VARIABLE LEVEL sex region (NOMINAL) q1 q2 (ORDINAL) age (SCALE).
VARIABLE ROLE /TARGET q1 /INPUT sex.
VARIABLE ATTRIBUTE VARIABLES=q1 ATTRIBUTE=Source('survey 2024').
MRSETS /MDGROUP NAME=$opts LABEL='Reasons' VARIABLES=opt1 opt2 VALUE=1.
DOCUMENT These notes say how the data were collected.
FILE LABEL A made-up study.
WEIGHT BY w.
SAVE OUTFILE='study.sav'.
