# Thesis Studio: runs a script from "R code" as it was given to the person, and counts the numbers
# that it repeats. Contract with src-tauri/crates/core/src/r_code.rs: reads code.R in this folder,
# writes checked.txt with two lines: numbers compared, numbers that are the same.
# Arabic words need a system language that knows them. Windows and macOS always have one.
if (!l10n_info()[["UTF-8"]]) suppressWarnings(Sys.setlocale("LC_CTYPE", "C.UTF-8"))
code <- readLines("code.R", encoding = "UTF-8")
eval(parse(text = code, encoding = "UTF-8", keep.source = FALSE), globalenv())
writeLines(as.character(c(nrow(app), sum(app$same))), "checked.txt")
