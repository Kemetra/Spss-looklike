* Compares the SPSS file that the app saved with the one it was made from. NOT RUN: nobody who wrote this had SPSS.
* The README in this folder says how to make study_from_app.sav and tables_from_app.sav first.
* Write the place of this folder here.
CD 'C:\files'.

GET FILE='study.sav'.
COMPARE DATASETS
  /COMPDATASET='study_from_app.sav'
  /VARIABLES ALL
  /SAVE FLAGMISMATCHES=NO
  /OUTPUT VARPROPERTIES=ALL CASETABLE=YES.

* What the command above does not compare: the weight, the notes and the sets of answers. Both lists have to be equal.
SHOW WEIGHT.
DISPLAY DOCUMENTS.
MRSETS /DISPLAY NAME=ALL.
GET FILE='study_from_app.sav'.
SHOW WEIGHT.
DISPLAY DOCUMENTS.
MRSETS /DISPLAY NAME=ALL.

* The table from Excel.
GET FILE='tables_from_app.sav'.
DISPLAY DICTIONARY.
LIST.
