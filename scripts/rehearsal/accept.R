# Holds the numbers of a study against numbers that were agreed before, line by line, with R alone.
#
#   Rscript accept.R pack expected.csv [thesis.docx] [--sha256=...] [--pack-sha256=...] [--details=file.csv]
#
# pack          the evidence pack of the app, unpacked. Each of its files is held against its list of files first, and a copy
#               of it calculates every number again. Nothing in the pack itself is changed.
# expected.csv  one line for each number that the chapter needs; docs/CHAPTER-REHEARSAL.md says what the columns mean. It
#               separates its columns with commas, or with semicolons as Excel does on some computers: the headings say which.
#               A line of cover app as blank.R wrote it, with a "?" still in settings and nothing filled in, is counted and not
#               judged. A setting that is "?" is never passed.
# thesis.docx   the written chapter: the text in the column "claim" has to be in it.
# --sha256      the fingerprint that expected.csv had when it was agreed. With another one nothing is compared.
# --pack-sha256 the fingerprint that manifest-sha256.txt had when the pack was saved. Without it nobody can tell whether
#               somebody changed the pack and its list of files together.
# --details     where to write what came of each line, with its numbers. Without it only counts are said.
#
# Open the terminal in the folder of these files and use plain names: on some Windows computers Arabic names do not reach R.
# What it prints has no number, name or path of the study, so it can be shown to others. It sends nothing anywhere.
# Ends with 0 when every line passed, 1 when something is wrong, 2 when nothing is wrong but not every line could be judged.

if (!l10n_info()[["UTF-8"]]) invisible(suppressWarnings(Sys.setlocale("LC_CTYPE", "C.UTF-8")))
# An error of R would write the path of a file on the screen.
options(warn = -1, show.error.messages = FALSE, error = quote({
  cat("A file could not be read or written. Nothing was accepted.\n")
  quit(status = 1)
}))
given <- enc2utf8(commandArgs(TRUE))
option <- function(name) sub("^[^=]*=", "", grep(paste0("^--", name, "="), given, value = TRUE))
files <- given[!startsWith(given, "--")]
stop_with <- function(text) {
  cat(text, "\n", sep = "")
  quit(status = 1)
}
if (!length(files) %in% 2:3) stop_with("Give the folder of the unpacked pack, the file with the expected numbers and, if you like, the thesis.")
unknown <- given[startsWith(given, "--") & !grepl("^--(sha256|pack-sha256|details)=.", given)]
if (length(unknown) > 0) stop_with("An option is not known. There are --sha256=..., --pack-sha256=... and --details=...")
pack <- files[1]
if (!file.exists(file.path(pack, "results.csv")) || !file.exists(file.path(pack, "run-all.R"))) stop_with("This folder is no unpacked evidence pack.")
if (!all(file.exists(files))) stop_with("A file is not there.")
if (any(lengths(lapply(c("sha256", "pack-sha256", "details"), option)) > 1)) stop_with("An option is given twice.")

real <- function(path) normalizePath(path, "/", mustWork = FALSE)
details <- option("details")
if (length(details) > 0) {
  if (!dir.exists(dirname(details)) || dir.exists(details)) stop_with("The place for the details is not there.")
  place <- file.path(real(dirname(details)), basename(details))
  same <- if (.Platform$OS.type == "windows") tolower else identity
  if (same(place) %in% same(real(files)) || startsWith(same(place), paste0(same(real(pack)), "/"))) stop_with("The details would be written over the pack, the expected numbers or the thesis. Name another file.")
  if (file.exists(details) && !grepl("^\"id\",.*\"state\",\"got\"$", readLines(details, 1, warn = FALSE, encoding = "UTF-8"))) stop_with("There is another file at the place for the details. Name a new one.")
}

sha256 <- function(file) {
  if (exists("sha256sum", asNamespace("tools"))) return(unname(getExportedValue("tools", "sha256sum")(file)))
  tool <- c("sha256sum", "shasum", "certutil")
  tool <- tool[nzchar(Sys.which(tool))][1]
  if (is.na(tool)) return(NA_character_)
  name <- shQuote(normalizePath(file))
  said <- suppressWarnings(system2(tool, switch(tool, sha256sum = name, shasum = c("-a", "256", name), certutil = c("-hashfile", name, "SHA256")), stdout = TRUE))
  found <- regmatches(said, regexpr("(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])", said, perl = TRUE))
  if (length(found) > 0) tolower(found[1]) else NA_character_
}
# A file that cannot be read to its end must not look like a shorter one, so a warning stops here too.
read <- function(file, sep = ",", above = FALSE) {
  tryCatch({
    text <- readLines(file, encoding = "UTF-8", warn = FALSE)
    text[1] <- sub("^\ufeff", "", text[1])
    if (above) text <- text[-1]
    d <- read.csv(text = text, sep = sep, colClasses = "character", na.strings = character(), encoding = "UTF-8", check.names = FALSE, blank.lines.skip = TRUE, fill = FALSE)
    if (anyDuplicated(names(d))) stop()
    d[] <- lapply(d, function(x) trimws(enc2utf8(x)))
    names(d) <- enc2utf8(names(d))
    # Excel leaves lines that are only commas.
    kept <- which(rowSums(d != "") > 0)
    structure(d[kept, , drop = FALSE], kept = kept)
  }, warning = function(w) stop_with("A table could not be read to its end. It has to be a CSV file in UTF-8."), error = function(e) stop_with("A table could not be read. It has to be a CSV file in UTF-8, with every column once and in every line."))
}
print_of <- sha256(files[2])
agreed <- option("sha256")
if (length(agreed) > 0 && !identical(tolower(agreed), print_of)) stop_with("The file with the expected numbers is not the one that was agreed. Nothing was compared.")

NEEDED <- c("id", "label", "cover", "analysis", "title", "settings", "table", "row", "column", "expected", "tolerance", "source", "claim")
# Excel on some computers separates with ";" and not with ",". Only the line of headings decides, outside its quotes. And a
# table of Excel can write a line of its own above the headings: "Column1", "Column2" and so on, in Arabic too.
top <- readLines(files[2], 2, warn = FALSE, encoding = "UTF-8")
top[1] <- sub("^\ufeff", "", top[1])
between <- function(line) {
  bare <- gsub("\"[^\"]*\"", "", paste(line, collapse = ""))
  if (grepl(";", bare, fixed = TRUE) && !grepl(",", bare, fixed = TRUE)) ";" else ","
}
cells <- function(line) trimws(scan(text = line, what = "", sep = between(line), quote = "\"", quiet = TRUE, encoding = "UTF-8"))
# Only the numbers that a spreadsheet writes above a table may stand there: one word with 1, 2, 3 and so on. Any other
# line could be a line of numbers that was sorted up, and it must not be dropped.
numbering <- function(line) {
  found <- cells(line)
  found <- found[found != ""]
  if (length(found) == 0 || !all(grepl("^[\\p{L}\\p{M}]+ ?[0-9\u0660-\u0669]+$", found, perl = TRUE))) return(FALSE)
  count <- chartr("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669", "0123456789", sub("^[^0-9\u0660-\u0669]+", "", found))
  length(unique(sub(" ?[0-9\u0660-\u0669]+$", "", found))) == 1 && identical(as.numeric(count), as.numeric(seq_along(found)))
}
below <- length(top) == 2 && !all(NEEDED %in% cells(top[1])) && all(NEEDED %in% cells(top[2]))
above <- length(top) == 2 && numbering(top[1])
if (below && !above) stop_with("The headings are on the second line of the file, and the first line is not the numbering of a spreadsheet. A line of numbers may have been sorted above the headings: put the headings on the first line. Nothing was compared.")
lines <- read(files[2], between(top[if (above) 2 else 1]), above)
# The row of each line as a spreadsheet numbers it: a cell over two lines is one row, and an empty line is a row too.
rows_of <- function(file, sep, above, kept) {
  text <- readLines(file, warn = FALSE)
  text <- gsub("[^\\x01-\\x7f]", "x", sub("^\xef\xbb\xbf", "", text, useBytes = TRUE), perl = TRUE, useBytes = TRUE)
  if (above) text <- text[-1]
  cells <- count.fields(textConnection(text), sep = sep, quote = "\"", comment.char = "", blank.lines.skip = FALSE)
  # One count for each row, at its last line. The first row with cells has the headings.
  cells <- cells[!is.na(cells)]
  which(cells > 0)[-1][kept] + above
}
row_no <- rows_of(files[2], between(top[if (above) 2 else 1]), above, attr(lines, "kept"))
# The ids that blank.R writes say nothing of the study, and can be shown.
WRITTEN_ID <- "^(?:r[0-9]+-[0-9]+|W-preparation|[TF]-(?:(?:[A-Z]|[\u0623\u0627\u0628\u062c\u062f]|\u0647\u0640?)-)?(?:[0-9]+(?:-[0-9]+)*[A-Za-z\u0623\u0628\u062c\u062f]?|[IVXL]+)(?:-[0-9]+)?)$"
if (length(missing <- setdiff(NEEDED, names(lines))) > 0) stop_with(paste("The file with the expected numbers has no column", paste(missing, collapse = ", ")))
if (nrow(lines) == 0) stop_with("The file with the expected numbers has no lines.")
# "Kind" for "kind" would be passed over without a word, and its targets with it.
if (any(tolower(gsub("[[:space:]]", "", names(lines))) %in% c("seen", "kind", "target") & !names(lines) %in% c("seen", "kind", "target"))) stop_with("A column heading is seen, kind or target in other letters. Write these three in small letters, without spaces.")
if (anyDuplicated(lines$id) || any(lines$id == "")) stop_with("Every line needs an id of its own.")
LABELS <- c("confirmatory", "exploratory", "supplementary")
COVERS <- c("app", "script", "none", "person")
KINDS <- c("analysis", "table", "figure", "claim", "appendix", "workflow")
# The columns "seen", "kind" and "target" can be left out, which is the same as leaving them empty.
optional <- function(name) paste0(lines[[name]], character(nrow(lines)))
# A line of blank.R for a number that was not needed still asks with "?" and has nothing of the person in it. It is counted
# and not judged. Another line with nothing in it was written by hand, and is judged like every line.
filled <- paste0(lines$label, lines$expected, lines$tolerance, lines$source, lines$claim, optional("seen"), optional("kind"), optional("target"))
empty <- lines$cover == "app" & filled == ""
left <- empty & grepl("=[[:space:]]*\\?[[:space:]]*(;|$)", lines$settings)
unused <- sum(left)
bare <- empty[!left]
lines <- lines[!left, , drop = FALSE]
row_no <- row_no[!left]
if (nrow(lines) == 0) stop_with("No line of the file is filled in. Nothing was compared.")
unlabelled <- !(lines$label %in% LABELS | bare)
if (any(unlabelled)) {
  own <- unlabelled & grepl(WRITTEN_ID, lines$id, perl = TRUE)
  other <- unlabelled & !own
  stop_with(paste0("The label of a line is one of: ", paste(LABELS, collapse = ", "), ". Lines that have none of these: ", sum(unlabelled), ".",
    if (any(own)) paste0(" With the id ", paste(lines$id[own], collapse = ", "), "."),
    if (any(other)) paste0(" In these rows of the file: ", paste(row_no[other], collapse = ", "), "."), " Nothing was compared."))
}
if (!all(lines$cover %in% COVERS)) stop_with(paste("The cover of a line is one of:", paste(COVERS, collapse = ", ")))
seen <- tolower(optional("seen"))
kind <- optional("kind")
target <- optional("target")
if (!all(seen %in% c("", "yes", "no"))) stop_with("The column seen holds yes, no or nothing.")
# A "no" that nobody reads would pass for agreement.
if (any(seen != "" & lines$cover != "person")) stop_with("Only a line of cover person has something in the column seen.")
# What a person looks at has no number: a number on such a line would look as if it had been held against the app.
if (any(lines$cover == "person" & paste0(lines$analysis, lines$table, lines$row, lines$column, lines$expected, lines$tolerance, lines$claim) != "")) stop_with("A line of cover person has nothing under analysis, table, row, column, expected, tolerance and claim.")
if (!all(kind %in% c("", KINDS))) stop_with(paste("The kind of a line is one of:", paste(KINDS, collapse = ", ")))
if (any((kind == "") != (target == ""))) stop_with("A line names both a kind and a target, or neither.")

# "1,5", "0x1" and "Inf" are no numbers here.
number <- function(x) ifelse(grepl("^[-+]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][-+]?[0-9]+)?$", x), suppressWarnings(as.numeric(x)), NA_real_)
# What a spreadsheet makes of a label: "1.10" and "1.1" are one number to it, and "true" is TRUE. As in blank.R.
like <- function(x) {
  short <- ifelse(grepl("^[-+]?[0-9]{1,3}(,[0-9]{3})+(\\.[0-9]*)?$", x), gsub(",", "", x, fixed = TRUE), x)
  value <- number(short)
  ifelse(!is.na(value), paste0("#", sprintf("%.15g", value)), ifelse(tolower(x) %in% c("true", "false"), toupper(x), x))
}

# 1. The pack is as the app saved it, before any code of it runs, and a clean R calculates its numbers again.
manifest <- file.path(pack, "manifest-sha256.txt")
if (!file.exists(manifest)) stop_with("The pack has no list of its files, so nothing was run or compared.")
pack_print <- sha256(manifest)
if (is.na(pack_print)) {
  cat("INCOMPLETE: this computer has no tool for SHA-256, so nothing was run or compared.\n")
  quit(status = 2)
}
kept <- option("pack-sha256")
if (length(kept) > 0 && !identical(tolower(kept), pack_print)) stop_with("The pack is not the one that was saved. Nothing was run or compared.")
listed <- sub("\r$", "", readLines(manifest, encoding = "UTF-8", warn = FALSE))
listed[1] <- sub("^\ufeff", "", listed[1])
paths <- substring(listed, 67)
if (!all(grepl("^[0-9A-Fa-f]{64} [ *][^/]", listed)) || any(grepl("(^|[/\\\\])\\.\\.([/\\\\]|$)|^[A-Za-z]:", paths)) || !all(c("run-all.R", "results.csv") %in% paths)) stop_with("The list of files in the pack is damaged. Nothing was run or compared.")
there <- enc2utf8(list.files(pack, recursive = TRUE, all.files = TRUE))
# What the computer itself puts into a folder that somebody opens.
there <- there[!tolower(basename(there)) %in% c(".ds_store", "desktop.ini", "thumbs.db")]
# "again" is what run-all.R wrote before. Answers that were added have their fingerprint in results.csv, and run-all.R looks at it.
others <- setdiff(there, c(paths, "manifest-sha256.txt"))
others <- others[!grepl("^again/|^results/[^/]+/data\\.csv$", others)]
if (length(others) > 0 || !all(paths %in% there) || !identical(unname(vapply(file.path(pack, paths), sha256, "")), tolower(substr(listed, 1, 64)))) stop_with("NOT ACCEPTED: the files of the pack are not as the app saved them. Nothing was run or compared.")

# In a copy, because run-all.R writes what it calculated beside the pack's own files.
copy <- tempfile("pack")
dir.create(copy)
finish <- function(status) {
  unlink(copy, recursive = TRUE)
  quit(status = status)
}
for (file in setdiff(there[!startsWith(there, "again/")], "")) {
  dir.create(dirname(file.path(copy, file)), recursive = TRUE, showWarnings = FALSE)
  if (!file.copy(file.path(pack, file), file.path(copy, file))) stop()
}
here <- setwd(copy)
again <- system2(file.path(R.home("bin"), "Rscript"), c("--vanilla", "run-all.R"), stdout = FALSE, stderr = FALSE)
setwd(here)

# 2. What the pack has.
results <- read(file.path(pack, "results.csv"))
# The numbers that the clean R gave again.
sure <- lapply(results$result, function(n) {
  file <- file.path(copy, "again", paste0(n, ".csv"))
  if (!file.exists(file)) return(NULL)
  d <- read(file)
  d[d$same == "TRUE", ]
})
unlink(copy, recursive = TRUE)
tables <- lapply(results$result, function(n) read(file.path(pack, "results", n, "tables.csv")))
# The app writes one key on each line, and the space before it says how deep it stands.
settings <- lapply(results$result, function(n) {
  path <- character()
  found <- character()
  # How many objects a list has had at each depth.
  objects <- integer()
  for (line in readLines(file.path(pack, "results", n, "settings.json"), encoding = "UTF-8", warn = FALSE)) {
    depth <- nchar(sub("^( *).*$", "\\1", line))
    text <- sub(",$", "", trimws(line))
    path <- path[seq_len(max(0, min(length(path), depth - 1)))]
    named <- grepl("^\"[^\"]+\": ", text)
    if (named) {
      path[depth] <- sub("^\"([^\"]+)\": .*$", "\\1", text)
      text <- sub("^\"[^\"]+\": ", "", text)
    }
    if (named && text == "[") objects[depth + 1] <- 0L
    # An object of a list has its number in the key, so that what belongs together stays together: "constructs.2.items".
    if (!named && depth > 0 && text %in% c("{", "{}")) {
      objects[depth] <- sum(objects[depth], 1L, na.rm = TRUE)
      path[depth] <- objects[depth]
    }
    # An empty list or object is a setting too: nothing was chosen.
    if (grepl("^[][{}]+$", text) && !(named && text %in% c("[]", "{}"))) next
    key <- paste(path[!is.na(path)], collapse = ".")
    value <- gsub("^\"|\"$", "", text)
    found[key] <- if (is.na(found[key])) value else paste(found[key], value, sep = "+")
  }
  mine <- results[results$result == n, ]
  c(people = mine$people, plan = mine$plan, old = mine$old, found)
})

# One way of writing for spaces, minus signs and digits. "٠٫٣٧", "0,37" and "0.37" are the same.
plain <- function(text) {
  text <- gsub("[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff\u00ad]", "", text)
  text <- gsub("[\u2212\u2010\u2011\u2013\u2014]", "-", text)
  text <- chartr("\u066b\u066c\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9\u066a", ".,01234567890123456789%", text)
  text <- gsub("(?<![0-9.,])0,(?=[0-9])", "0.", text, perl = TRUE)
  text <- trimws(gsub("[[:space:]\u00a0\u202f\u2009]+", " ", text))
  # "= - 0.254" is "= -0.254".
  gsub("(^|[=:(<>\u2264\u2265]) ?- (?=[.0-9])", "\\1 -", text, perl = TRUE)
}
thesis <- NULL
if (length(files) == 3) {
  part <- tryCatch({
    # As bytes: read as text, a letter that the computer does not know would end the thesis there without a word.
    from <- unz(files[3], "word/document.xml", "rb")
    bytes <- raw()
    while (length(more <- readBin(from, "raw", 1e6)) > 0) bytes <- c(bytes, more)
    close(from)
    text <- rawToChar(bytes)
    Encoding(text) <- "UTF-8"
    if (!validUTF8(text) || !grepl("</w:document>", text, fixed = TRUE)) stop()
    text
  }, error = function(e) stop_with("The thesis could not be read as a Word file."))
  # What was deleted or moved away is no text of the thesis any more. A mark such as <w:del/> holds nothing.
  part <- gsub("(?s)<w:(del|moveFrom|instrText)(\\s[^>]*)?/>", "", part, perl = TRUE)
  part <- gsub("(?s)<w:(del|moveFrom|instrText)(\\s[^>]*)?>.*?</w:\\1>", "", part, perl = TRUE)
  runs <- strsplit(part, "</w:r>", fixed = TRUE)[[1]]
  hidden <- grepl("<w:vanish(\\s*/>|\\s+w:val=\"(1|true|on)\")", sub("(?s)^.*(?=<w:r[\\s>])", "", runs, perl = TRUE), perl = TRUE)
  runs[hidden] <- sub("(?s)<w:r(\\s[^>]*)?>(?:(?!<w:r[\\s>]).)*$", "", runs[hidden], perl = TRUE)
  part <- gsub("<w:noBreakHyphen\\s*/>", "-", runs, perl = TRUE)
  part <- gsub("</w:p>|<w:tab\\s*/>|<w:br[^>]*/>|<w:cr\\s*/>", " ", part, perl = TRUE)
  part <- paste(gsub("<[^>]+>", "", part), collapse = "")
  for (sign in list(c("&lt;", "<"), c("&gt;", ">"), c("&quot;", "\""), c("&apos;", "'"), c("&amp;", "&"))) part <- gsub(sign[1], sign[2], part, fixed = TRUE)
  thesis <- plain(part)
}
NUMBER <- "(?<![0-9.,])(?:(?<![0-9] )(?<![0-9)%])[-+])?(?:[0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)(?:[eE][-+]?[0-9]+)?(?![0-9])"
# The words of the thesis stand there as a whole: "r = .36" is not in "r = .363", "0.37" not in "-0.37", "186" not in "1,186".
in_thesis <- function(claim) {
  at <- gregexpr(claim, thesis, fixed = TRUE)[[1]]
  if (at[1] < 0) return(FALSE)
  before <- substring(thesis, pmax(1, at - 4), at - 1)
  after <- substring(thesis, at + nchar(claim), at + nchar(claim) + 3)
  cut <- grepl("[0-9]$", claim) & grepl("^([0-9%]|[.,][0-9]|[eE][-+]?[0-9]|\\)?-([^0-9]|$))", after)
  cut <- cut | (grepl("^[.0-9]", claim) & grepl("[0-9.,]$", before))
  # A minus before the words, also with a space or a bracket between: "0.12-0.45" and "0.12 - 0.45" are ranges.
  cut <- cut | (grepl("^\\(?[.0-9]", claim) & grepl("- ?\\(?$", before) & !grepl("[0-9)%]( - |-)$", before))
  cut <- cut | (grepl("^[-+]", claim) & grepl("[0-9]$", before)) | (grepl("^[A-Za-z]", claim) & grepl("[A-Za-z]$", before))
  # "significant at .05" is not what "was not significant at .05" says.
  if (grepl("^\\(?(\u062f\u0627\u0644|(statistically )?significant)", claim, ignore.case = TRUE)) {
    clause <- sub("^.*[.\u061b;](?![0-9])", "", letters_of(substring(thesis, pmax(1, at - 400), at - 1)), perl = TRUE)
    cut <- cut | grepl(DENIED, clause, perl = TRUE, ignore.case = TRUE)
  }
  any(!cut)
}
# What the one number of a claim says of the expected one. The whole claim has to have one of the forms below: the name of a
# statistic and its number, or a limit of a p. Any other word makes it "unclear", which is never passed, because a word can turn
# the sentence round ("not", "negative"). With two numbers nobody could say which one is meant: a "p < .001" fits every estimate
# below zero, and the 1 of "H1" fits 1.2.
NAME <- paste0("(x|(partial |adjusted |adj\\.? |\u03b7|\u0394)x|partial r|(cronbach['\u2019]s )?alpha|b|beta|\u03b2|r|t|f|z|u|h|w|v|q|g|d|cohen['\u2019]s d|hedges['\u2019] g|n|m|mean|sd|s\\.d\\.|se|s\\.e\\.|or|hr|df|omega|\u03b1|\u03c9|\u03c1|\u03c4|\u03ba|\u03bb|\u03c6|\u03b7|\u03c7|icc|cfi|tli|rmsea|srmr|aic|bic|cr|ave|vif|htmt|",
  "\u062a|\u0641|\u0631|\u0628|\u0646|\u0645|\u0639|\u0628\u064a\u062a\u0627|\u0627\u0644\u0641\u0627( \u0643\u0631\u0648\u0646\u0628\u0627\u062e)?|(\u0645\u0639\u0627\u0645\u0644 )?\u0627\u0631\u062a\u0628\u0627\u0637( \u0628\u064a\u0631\u0633\u0648\u0646)?|\u0645\u0639\u0627\u0645\u0644 \u0627\u0644\u0627\u0631\u062a\u0628\u0627\u0637|\u0645\u0631\u0628\u0639 \u0643\u0627\u064a|\u0627\u0648\u0645\u064a\u063a\u0627|(\u0627\u0644)?\u0645\u062a\u0648\u0633\u0637( \u0627\u0644\u062d\u0633\u0627\u0628\u064a)?|\u0627\u0644\u0627\u0646\u062d\u0631\u0627\u0641 \u0627\u0644\u0645\u0639\u064a\u0627\u0631\u064a|\u0642\u064a\u0645\u0629 (\u062a|\u0641|\u0631|\u0628|z|t|f|r|b))")
P_NAME <- "(p([ -]?value)?|sig\\.?|(\u0627\u0644)?\u0642\u064a\u0645\u0629 (\u0627\u0644)?\u0627\u062d\u062a\u0645\u0627\u0644\u064a\u0629|\u0642\u064a\u0645\u0629 (\u0627\u0644\u062f\u0644\u0627\u0644\u0629|p)|\u0645\u0633\u062a\u0648\u0649 \u0627\u0644\u062f\u0644\u0627\u0644\u0629|\u0627\u0644\u062f\u0644\u0627\u0644\u0629|\u062d)"
BELOW <- "(<=?|\u2264|( is| was)? ?(less|smaller|lower) than|( is| was)? ?below| ?(\u0627\u0642\u0644|\u0627\u0635\u063a\u0631) \u0645\u0646)"
ABOVE <- "(>=?|\u2265|( is| was)? ?(greater|larger|higher|more) than|( is| was)? ?above| ?(\u0627\u0643\u0628\u0631|\u0627\u0639\u0644\u0649|\u0627\u0643\u062b\u0631) \u0645\u0646)"
LEVEL <- "^\\(?(((statistically )?significant at( the)?) \\(?#\\)?( level)?|\u062f\u0627\u0644\u0647?( \u0627\u062d\u0635\u0627\u0626\u064a\u0627)? \u0639\u0646\u062f( \u0645\u0633\u062a\u0648\u0649)?( (\u0627\u0644)?(\u062f\u0644\u0627\u0644\u0647|\u0645\u0639\u0646\u0648\u064a\u0647))? ?\\(?#\\)?)\\)?\\.?$"
DENIED <- "(?<!\\p{L})(no|not|non|none|never|neither|nor|without|cannot|\\p{L}+n['\u2019]t|[\u0648\u0641]?(\u0644\u0627|\u0644\u0645|\u0644\u0646|\u0645\u0627|\u063a\u064a\u0631|\u0644\u064a\u0633\\p{L}*|\u0639\u062f\u0645|\u0628\u062f\u0648\u0646|\u062f\u0648\u0646))(?!\\p{L})|(?<!\\p{L})[\u0648\u0641]?\u0644\u0627\u062a\u0648\u062c\u062f"
PERCENT <- " ?(%|per ?cent|(\u0628\u0627\u0644|\u0641\u064a \u0627\u0644)\u0645(\u0627)?\u0626[\u0647\u0629])"
# The names of numbers that hold a digit, and degrees of freedom behind the letter of a test: "R2", "t(184)", "F(1, 184)".
NAMES <- "(?<![\\p{L}])(?:[\u0394\u03b7](?=[R\u03b7]?p?\u00b2|R))?(R|Q|f|X|\u03c7|\u03b7p?|\u0643\u0627)[2\u00b2](?= ?[=(])"
FREEDOM <- "(?<!\\p{L})(t|F|r|x|z|H|W|\u062a|\u0641|\u0631) ?\\( ?[1-9][0-9]*(\\.[0-9]+)?( ?, ?(N ?= ?)?[1-9][0-9]*(\\.[0-9]+)?)? ?\\)(?= ?[=<>\u2264\u2265])"
# One spelling of Arabic letters, without vowel marks.
letters_of <- function(text) chartr("\u0623\u0625\u0622\u0629", "\u0627\u0627\u0627\u0647", gsub("[\u064b-\u0652\u0640]", "", text))
# A column of p-values, as the app, the usual tables of R and other programs name it: "p", "p.value", "Pr(>|t|)" and what
# read.csv makes of it ("Pr...t.."), "P>|t|", "Prob>F", "padj", "p_boot", "pclose", "holm", "fdr", "BH", "Asymp. Sig.".
# Small letters, and one point for whatever stands between them.
is_p <- function(column) {
  name <- gsub("^\\.|\\.$", "", gsub("[^\\p{L}\\p{N}]+", ".", tolower(column), perl = TRUE))
  # Effect sizes (with eta or omega), a variance ("sig^2"), a prediction interval ("P.I.") and the protein p-tau are no p.
  # A variance, an effect size whose name starts with its Greek letter or its word, a prediction interval and p-tau are
  # none. "Sig. 2" and "p" with an effect in brackets stay p values.
  no_p <- grepl("^[\u03b7\u03c9]|^(partial\\.)?(eta|omega)(sq|2)?\\.p(2|sq)?$|^sigma|^p\\.i($|\\.)", name, perl = TRUE) |
    grepl("^sig(\\^2|\u00b2|[._ ]?sq)|^p-tau", tolower(column))
  !no_p & (grepl(paste0("(^|\\.)p($|\\.|value|val|adj|boot|close|holm)|^(pr|prob)\\.(t|f|z|chi|chisq|chi2)($|\\.)|^(holm|sig)($|\\.|[0-9])|",
    "(^|\\.)(fdr|bh)($|\\.)|(^|\\.)(asymp|exact|monte\\.carlo)\\.?sig($|\\.)"), name, perl = TRUE) | grepl("^pr ?\\(>", column, ignore.case = TRUE))
}
# A number agreed as .050 is the limit .05 in rounded form, and says nothing about the side it was on.
at_limit <- function(expected, limit) {
  step <- 0.5 * 10^-nchar(sub("^[^.]*\\.?", "", format(expected, digits = 15, scientific = FALSE)))
  abs(expected - limit) <= step + 1e-14
}
# Near enough, and yet another conclusion: a p on the other side of a usual limit, or an estimate in the other direction.
# Zero has no direction, and a p agreed as 0 is no limit in rounded form.
turns <- function(expected, got, column) {
  if (!is_p(column)) return(expected * got < 0)
  limits <- c(0.05, 0.01, 0.001)
  any((expected < limits) != (got < limits) & !(expected > 0 & at_limit(expected, limits)))
}
# "least": 1 divided by the number of random draws, where p is 0. A limit below it cannot be said; the limit itself can.
says <- function(claim, expected, column, got, least = 0) {
  has <- function(pattern, text) grepl(pattern, text, perl = TRUE, ignore.case = TRUE)
  claim <- letters_of(gsub(FREEDOM, "x", gsub(NAMES, "x", claim, perl = TRUE), perl = TRUE))
  at <- gregexpr(NUMBER, claim, perl = TRUE)[[1]]
  if (length(at) != 1 || at < 0) return("unclear")
  text <- substring(claim, at, at + attr(at, "match.length") - 1)
  before <- substring(claim, 1, at - 1)
  after <- substring(claim, at + attr(at, "match.length"))
  value <- as.numeric(gsub(",", "", text, fixed = TRUE))
  # In an Arabic file the minus can stand behind the number.
  if (value > 0 && has("^\\)?-($|[ ).])", after)) {
    value <- -value
    after <- sub("-", "", after, fixed = TRUE)
  }
  form <- paste0(before, "#", after)
  p_name <- letters_of(P_NAME)
  whole <- function(...) has(paste0("^\\(?", ..., "\\)?\\.?$"), form)
  is_below <- whole("(", p_name, " ?)?", BELOW, " ?\\(?#\\)?\\*{0,3}") || whole("# ?(>=?|\u2265) ?", p_name, "?") || has(LEVEL, form)
  is_above <- whole("(", p_name, " ?)?", ABOVE, " ?\\(?#\\)?\\*{0,3}") || whole("# ?(<=?|\u2264) ?", p_name, "?")
  if (is_below || is_above) {
    if (!is_p(column) || value < 0) return("unclear")
    # A limit is held against the number of the result itself: .0504 is not below .05, although it is agreed as .050.
    # The agreed number has to keep it too, unless it is the limit itself in rounded form.
    can_equal <- grepl("=|\u2264|\u2265", form)
    keeps <- function(x) (can_equal && x == value) || (if (is_above) x > value else x < value)
    too_low <- is_below && value < least * (1 - 1e-9)
    return(if (!too_low && keeps(got) && (keeps(expected) || at_limit(expected, value))) "same" else "other")
  }
  percent <- whole("(", letters_of(NAME), " ?[=:]? ?)?\\(?(#\\)?", PERCENT, "|% ?#)")
  if (!percent && !whole("((", letters_of(NAME), "|", p_name, ") ?[=:]? ?)?\\(?#\\)? ?\\*{0,3}")) return("unclear")
  digits <- nchar(sub("^[^.]*\\.?", "", sub("[eE].*$", "", text)))
  power <- if (grepl("[eE]", text)) as.numeric(sub("^.*[eE]", "", text)) else 0
  if (percent) {
    # 27.1% is .271 of R squared, and 27.1 of a column of percentages. Of another number below 1 nobody could say.
    if (has("(^|_)r_?(2|sq)", column)) {
      expected <- 100 * expected
    } else if (abs(expected) <= 1 && !has("percent|%", column)) {
      return("unclear")
    }
  } else if (digits == 0 && power == 0 && abs(expected - round(expected)) > 1e-9) {
    return("unclear")
  }
  if (abs(value - expected) <= 0.5 * 10^(power - digits) * (1 + 1e-9) + 1e-14) "same" else "other"
}

# 3. Each line by itself. The first thing that is wrong decides what is said of it.
# "people=186; seed=1" as values with their keys. A piece without "=" has no value, and fits nothing.
asked_of <- function(text) {
  one <- trimws(strsplit(text, ";", fixed = TRUE)[[1]])
  one <- one[nzchar(one)]
  value <- trimws(sub("^[^=]*=", "", one))
  value[!grepl("=", one, fixed = TRUE)] <- NA
  names(value) <- trimws(sub("=.*$", "", one))
  value
}
# The settings whose names are the app's and not the study's: capitals do not matter in them.
FIXED <- c("people", "plan", "old", "file.sha256", "request.method", "request.ranks", "request.robust", "request.completeRows", "request.paired", "request.scheffe", "weights", "enumerated", "null", "statistic")
# --- What is asked for. The same lines stand in blank.R and in accept.R, and a test holds them together. ---
# The settings of a result that are not asked for, each checked in the code of the app: the kind of analysis stands in its
# own column; what only changes what is shown or where it is drawn; and what says how the R code of the pack was checked.
# A key that is not listed here is asked for.
NOT_ASKED <- c("request.analysis", "request.matters", "request.factoring.hideBelow", "request.map.nodes.x", "request.map.nodes.y",
  "request.only.groups", "request.shake.reason", "code.file", "code.why", "code.numbers", "code.same", "code.checked_with_r",
  "code.only_r", "code.data_sha256")
# Choices that the app writes as "false" for every analysis, and the only kinds that can have them as "true", as its
# request is made. Elsewhere "false" says nothing.
CAN_BE_TRUE <- list(
  request.completeRows = c("correlation", "outcomes"),
  request.ranks = c("compare_groups", "repeated"),
  request.scheffe = "compare_groups",
  request.paired = "association",
  request.further.split = "nested",
  request.robust = c("regression", "blocks", "factorial", "nested", "ask", "checkup", "mediation", "moderation"))
# The settings that a line of a result names, from what its settings.json has.
asked_keys <- function(found, analysis, plan) {
  keys <- names(found)[grepl("^(request|code)\\.", names(found))]
  # Without the numbers of the objects of a list.
  keys <- keys[!gsub("\\.[0-9]+(?=\\.|$)", "", keys, perl = TRUE) %in% NOT_ASKED]
  # A way of being tried again has the choices of the analysis that it is about.
  kind <- if (analysis == "shake" && "request.shake.base" %in% names(found)) found[["request.shake.base"]] else analysis
  has_model <- any(startsWith(names(found), "request.model."))
  says <- vapply(keys, function(key) {
    # The app writes a method for every analysis, left over from an earlier one. Only these read it.
    if (key == "request.method" && !kind %in% c("correlation", "partial")) return(FALSE)
    value <- found[[key]]
    # Null, an empty list or an empty object: nothing was chosen.
    if (grepl("^(null|\\[\\]|\\{\\})(\\+(null|\\[\\]|\\{\\}))*$", value)) return(FALSE)
    if (value != "false" || is.null(CAN_BE_TRUE[[key]])) return(TRUE)
    kind %in% CAN_BE_TRUE[[key]] || key == "request.robust" && has_model && kind != "turning"
  }, NA)
  c("people", if (!is.na(plan) && nzchar(plan)) "plan", keys[says])
}
# --- The end of what is asked for. ---
# Words that the app or a script chooses from. Capitals do not matter in them, and do in every other value.
WORDS <- c("pearson", "spearman", "kendall", "planned", "late", "changed", "exploratory", "outside", "before", "unknown", "broken",
  "true", "false", "yes", "no", "none", "rademacher", "webb", "cr1", "cr2", "parallel", "eigenvalue", "axis", "components",
  "promax", "oblimin", "varimax")
# What the app leaves out of settings.json when it is as it does by itself. Each value is taken only where the code of the app
# shows that this kind of analysis then has it.
BY_OMISSION <- paste0("request.details.", c("aroundMean", "contrasts", "shape", "corrected", "oneSided", "factorScheme", "fillMeans", "ordered", "everyone"))
# The kinds whose intervals can have another level, as needs.json of the app says, and those that draw the people again.
LEVEL_KINDS <- c("compare_groups", "repeated", "mixed_design", "known_number", "association", "many_choices", "weighted", "who_missing",
  "preferences", "choices", "correlation", "partial", "outcomes", "manova", "pair_links", "regression", "blocks", "mediation", "moderation",
  "pls", "sem", "fairness", "nested", "growth", "trend_change", "missing_answers", "readers", "agreement", "importance", "turning",
  "logistic", "many_answers", "counts", "waiting", "factorial", "reliability", "steadiness", "test_items", "raters", "ask")
DRAWN_KINDS <- c("mediation", "pls", "sem")
# NA where nothing shows it, and then a key that is not there fits no value.
left_out_value <- function(key, found, analysis) {
  if (!any(startsWith(names(found), "request."))) return(NA_character_)
  says <- function(name, value) name %in% names(found) && found[[name]] == value
  kind <- if (analysis == "shake" && "request.shake.base" %in% names(found)) found[["request.shake.base"]] else analysis
  drawn <- kind %in% DRAWN_KINDS && !says("request.details.ordered", "true") && !says("request.details.everyone", "true")
  if (key %in% BY_OMISSION) return("false")
  if (key == "request.details.level" && kind %in% LEVEL_KINDS && !says("request.rating.task", "experts")) return("95")
  if (key == "request.details.seed" && drawn) return("20251225")
  if (key == "request.details.samples" && drawn) return("5000")
  if (key == "request.factoring.rule" && kind == "find_factors" && says("request.factoring.count", "null")) return("parallel")
  NA_character_
}
# The name as it is written, and else a name of the app in other capitals.
key_of <- function(key, there) {
  if (key %in% there) return(key)
  alike <- there[tolower(there) == tolower(key)]
  if (length(alike) == 1 && tolower(key) %in% tolower(FIXED)) alike else key
}
# A title with a count of the app, as blank.R writes it until the person has typed the number.
UNTYPED <- "\\((without \\? people|\u0645\u0646 \u062f\u0648\u0646 \u0623\u0634\u062e\u0627\u0635 \u0639\u062f\u062f\u0647\u0645 \\?)\\)$"
# The value as it is written first. Then "a + b" is "a+b" on both sides, "TRUE" is "true", "none" is what settings.json
# has as null or empty, and "100000" and "1e+05" are one number.
same_value <- function(said, asked) {
  if (identical(said, asked)) return(TRUE)
  joined <- function(x) gsub("[[:space:]]*\\+[[:space:]]*", "+", x)
  identical(joined(said), joined(asked)) ||
    tolower(said) %in% WORDS && identical(tolower(said), tolower(asked)) ||
    said %in% c("null", "[]", "{}") && tolower(asked) %in% c("none", "null", "[]", "{}") ||
    isTRUE(number(said) == number(asked))
}
cells_of <- function(line) {
  asked <- asked_of(line$settings)
  other <- list(state = "OTHER SETTINGS")
  if (line$cover == "script") {
    file <- file.path(dirname(files[2]), line$title)
    if (!file.exists(file) || identical(real(file), real(files[2]))) return(list(state = "NOT FOUND"))
    d <- read(file)
    row <- which(d[[1]] == line$row)
    # A spreadsheet can have written "1.10" as 1.1, and then nobody knows which of the two was meant.
    if (length(row) > 0 && sum(like(d[[1]]) == like(line$row)) > length(row) || line$column %in% names(d) && sum(like(names(d)) == like(line$column)) > 1) return(list(state = "AMBIGUOUS"))
    # A setting is a column of this CSV, held against the same row as the number, or the fingerprint of the whole file.
    for (i in seq_along(asked)) {
      if (is.na(asked[i])) return(other)
      if (asked[i] == "?") next
      key <- key_of(names(asked)[i], names(d))
      if (tolower(key) == "file.sha256") {
        if (!identical(tolower(asked[[i]]), sha256(file))) return(other)
      } else if (!key %in% names(d) || length(row) == 1 && !same_value(d[row, key], asked[[i]])) {
        return(other)
      }
    }
    if (!line$column %in% names(d)) return(list(state = "NOT FOUND"))
    draws <- if ("draws" %in% names(d) && length(row) == 1) number(d[row, "draws"]) else NA_real_
    return(list(values = d[row, line$column], name = line$column, asked = asked, draws = draws))
  }
  if (grepl(UNTYPED, line$title, perl = TRUE)) return(list(state = "SETTINGS NOT CHECKED"))
  mine <- which(results$analysis == line$analysis & (line$title == "" | results$title == line$title))
  if (length(mine) == 0) return(list(state = "NOT FOUND"))
  if (length(mine) > 1 || line$title != "" && sum(results$analysis == line$analysis & like(results$title) == like(line$title)) > 1) return(list(state = "AMBIGUOUS"))
  there <- names(settings[[mine]])
  for (i in seq_along(asked)) {
    if (is.na(asked[i])) return(other)
    if (asked[i] == "?") next
    key <- key_of(names(asked)[i], there)
    said <- if (key %in% there) unname(settings[[mine]][key]) else left_out_value(key, settings[[mine]], line$analysis)
    if (is.na(said) || !same_value(said, asked[[i]])) return(other)
  }
  d <- tables[[mine]]
  # The rows that fit the labels as they are written, and as a spreadsheet would read them: more of the second is a doubt.
  fits <- function(as) which((as(d$row_key) == as(line$row) | as(d$row) == as(line$row)) & (as(d$column_key) == as(line$column) | as(d$column) == as(line$column)) & (line$table == "" | as(d$title) == as(line$table)))
  if (length(fits(identity)) > 0 && length(fits(like)) > length(fits(identity))) return(list(state = "AMBIGUOUS"))
  d <- d[fits(identity), ]
  # The number of this cell came out again, and not only others of the same result.
  again <- sure[[mine]]
  value <- number(d$number)
  known <- nrow(d) == 1 && !is.na(value) && !is.null(again) && any((again$column == d$column_key | grepl("^[0-9]+$", again$column)) & abs(number(again$value) - value) <= 1e-9 * max(1e-300, abs(value)))
  list(values = d$number, known = known, asked = asked, name = d$column_key[1], evidence = if (is.null(results$evidence)) "" else results$evidence[mine])
}
DESCRIBES <- "^(n|count|((valid|cum)_)?percent|df[12]?|mean|sd|median|min|max|alpha)$"
judge <- function(line) {
  said <- function(state, got = NA_real_) list(state = state, got = got)
  if (line$cover == "none") return(said("NOT COVERED"))
  # What only a person can judge, such as a figure: "seen" says what came of it, and "source" who looked at what.
  if (line$cover == "person") {
    seen <- tolower(paste0(line[["seen"]], ""))
    if (seen == "no") return(said("REFUSED BY A PERSON"))
    if (seen == "") return(said("NOT COVERED"))
    return(said(if (line$source == "") "NO REFERENCE" else "SEEN BY A PERSON"))
  }
  found <- cells_of(line)
  if (!is.null(found$state)) return(said(found$state))
  if (length(found$values) > 1) return(said("AMBIGUOUS"))
  got <- number(found$values)
  if (length(got) == 0 || is.na(got)) return(said("NOT FOUND"))
  if (line$expected == "" || line$source == "") return(said("NO REFERENCE", got))
  expected <- number(line$expected)
  tolerance <- number(line$tolerance)
  if (is.na(expected) || is.na(tolerance) || tolerance < 0) return(said("NO REFERENCE", got))
  # The computer writes 0.3 + 0.0005 a little lower or higher than it is.
  if (abs(got - expected) > tolerance * (1 + 1e-9) + 1e-14) return(said("DIFFERS", got))
  if (line$claim != "") {
    claim <- plain(line$claim)
    # Only a line of a script, whose row says how many draws there were: a p of 0 there is "none of the draws".
    least <- if (got == 0 && isTRUE(found$draws > 0)) 1 / found$draws else 0
    told <- says(claim, expected, found$name, got, least)
    if (told == "other") return(said("CLAIM HAS ANOTHER NUMBER", got))
    if (told == "unclear") return(said("CLAIM NOT UNDERSTOOD", got))
    if (is.null(thesis)) return(said("CLAIM NOT CHECKED", got))
    if (!in_thesis(claim)) return(said("CLAIM NOT IN THESIS", got))
  }
  if (turns(expected, got, found$name)) return(said("DECISION DIFFERS", got))
  if (identical(found$known, FALSE)) return(said("NOT CALCULATED AGAIN", got))
  # What decides on a hypothesis cannot rest on such a result. Averages describe the answers, whatever a test makes of them.
  if (line$label == "confirmatory" && line$cover == "app" && found$evidence %in% c("impossible", "rows", "unsettled") && !grepl(DESCRIBES, found$name)) return(said("RESULT IS NO EVIDENCE", got))
  # Without the number of people nobody knows that the number is about the same sample.
  people <- number(found$asked[tolower(names(found$asked)) == "people"])
  if (!any(!is.na(people) & people >= 1 & people == round(people)) || "?" %in% found$asked) return(said("SETTINGS NOT CHECKED", got))
  # What the app calculated and what a script of the researcher wrote are never counted together.
  said(if (line$cover == "script") "PASS (R SCRIPT)" else "PASS", got)
}
came <- lapply(seq_len(nrow(lines)), function(i) judge(lines[i, ]))
lines$state <- vapply(came, `[[`, "", "state")
lines$got <- vapply(came, `[[`, 0, "got")
if (length(details) > 0) {
  to <- file(details, "w", encoding = "UTF-8")
  write.csv(lines, to, row.names = FALSE, na = "")
  close(to)
}

# 4. What can be shown to others: counts, and the fingerprints that say what was compared.
PASSED <- c("PASS", "PASS (R SCRIPT)", "SEEN BY A PERSON")
WRONG <- c("REFUSED BY A PERSON", "DIFFERS", "OTHER SETTINGS", "AMBIGUOUS", "NOT FOUND", "CLAIM HAS ANOTHER NUMBER", "CLAIM NOT IN THESIS")
OPEN <- c("DECISION DIFFERS", "NO REFERENCE", "NOT COVERED", "CLAIM NOT UNDERSTOOD", "CLAIM NOT CHECKED", "SETTINGS NOT CHECKED", "NOT CALCULATED AGAIN", "RESULT IS NO EVIDENCE")
cat("Expected numbers: ", nrow(lines), " lines, sha256 ", print_of, if (length(agreed) == 0) " (not held against an agreed one)" else " (as agreed)", "\n", sep = "")
if (unused > 0) cat(unused, " lines of the blank list were not used\n", sep = "")
cat("Pack: ", nrow(results), " results, sha256 of its list of files ", pack_print, if (length(kept) == 0) " (not held against an agreed one)" else " (as agreed)", "\n", sep = "")
if (length(files) == 3) cat("Thesis: sha256 ", sha256(files[3]), "\n", sep = "")
cat("R: ", as.character(getRversion()), "\n", sep = "")
cat("Calculated again by R alone: ", if (again == 0) "every number that the pack has code for is the same" else if (again == 2) "NOT RUN, the pack has no answers or R has no tool for it" else "SOMETHING IS WRONG, see run-all.R", "\n\n", sep = "")
for (cover in COVERS) for (label in c(LABELS, "")) {
  some <- lines[lines$cover == cover & lines$label == label, ]
  if (nrow(some) == 0) next
  counted <- table(factor(some$state, c(PASSED, WRONG, OPEN)))
  counted <- counted[counted > 0]
  cat(switch(cover, app = "In the app", script = "By a script", none = "Not covered", person = "Looked at by a person"), ", ", if (label == "") "without a label" else label, ": ", paste(names(counted), counted, collapse = ", "), "\n", sep = "")
}
# A table or a figure passes only when each of its lines does, and one that is not covered is still counted.
# "Table 4-1", "table 4 - 1" and the same in Arabic digits are one target.
one_name <- gsub("[ ()]", "", tolower(letters_of(vapply(target, plain, "", USE.NAMES = FALSE))))
# "4.7" and "4/7" are "4-7", and "A-1" is "A1", as blank.R or a person can write them.
one_name <- gsub("(?<=\\p{L})[-.](?=[0-9])", "", gsub("(?<=[0-9])[./](?=[0-9])", "-", one_name, perl = TRUE), perl = TRUE)
for (k in KINDS[KINDS %in% kind]) {
  whole <- tapply(lines$state[kind == k] %in% PASSED, one_name[kind == k], all)
  cat("Targets, ", k, ": ", sum(whole), " of ", length(whole), " passed\n", sep = "")
}
# Reversed items, codes of no answer and the like change numbers and stand in no setting: nothing is accepted before a
# person has seen to them.
looked <- lines$cover == "person" & kind == "workflow" & one_name == "preparation"
unprepared <- !any(looked) || !all(lines$state[looked] == "SEEN BY A PERSON")
if (unprepared) cat("To look at: no passed line says how the data were read and prepared. It takes a line of cover person, kind workflow and target Preparation, with seen yes and a source. blank.R writes it with the id W-preparation.\n")
used <- vapply(seq_len(nrow(lines)), function(i) {
  mine <- which(lines$cover[i] == "app" & results$analysis == lines$analysis[i] & (lines$title[i] == "" | results$title == lines$title[i]))
  if (length(mine) == 1) mine else NA_integer_
}, 0L)
notice <- function(count, text) if (count > 0) cat("To look at: ", count, " ", text, "\n", sep = "")
notice(sum(results$old[used] != "", na.rm = TRUE), "lines rest on a result that the app marks as old")
notice(sum(results$evidence[used] %in% c("impossible", "rows", "unsettled"), na.rm = TRUE), "lines rest on a result that is no evidence, as the app says: the text has to say so")
notice(sum(results$evidence[used] %in% "part", na.rm = TRUE), "lines rest on a result of which a part is no evidence")
notice(sum(results$evidence[used] %in% "unsettled_part", na.rm = TRUE), "lines rest on a result that leaves some of its relationships not settled")
if (is.null(results$evidence) && nrow(results) > 0) cat("To look at: this older pack does not say which results are no evidence\n")
notice(sum(results$plan[used] %in% c("changed", "late", "before", "broken")), "lines rest on a result that is not as planned")
notice(sum(number(lines$tolerance) > abs(number(lines$expected)) / 10, na.rm = TRUE), "lines have a tolerance of more than a tenth of their number")
notice(sum(lines$claim == "" & lines$cover %in% c("app", "script")), "lines name no words of the thesis")
# A "?" is what blank.R leaves for the person to type: in settings, or for a count in a title.
asks <- vapply(seq_len(nrow(lines)), function(i) lines$cover[i] %in% c("app", "script") && ("?" %in% asked_of(lines$settings[i]) || grepl(UNTYPED, lines$title[i], perl = TRUE)), NA)
notice(sum(asks), "lines still have a ? in settings or title and cannot pass: type what the approved plan says, or delete a setting that the plan says nothing about, never people")
comma <- lines$cover %in% c("app", "script") & (grepl(",", lines$expected, fixed = TRUE) | grepl(",", lines$tolerance, fixed = TRUE))
notice(sum(comma), "lines have a comma in expected or tolerance, which is not guessed at: write these numbers with a point, such as 0.5, save, and take the fingerprint of the file again")
# The sample alone does not say how a number was calculated: another method can give one within the tolerance.
sample_only <- vapply(seq_len(nrow(lines)), function(i) {
  asked <- asked_of(lines$settings[i])
  keys <- tolower(names(asked[!asked %in% "?"]))
  lines$cover[i] %in% c("app", "script") && "people" %in% keys && all(keys %in% c("people", "plan", "old", "file.sha256"))
}, NA)
notice(sum(sample_only), "lines name the sample and nothing of the method")
# A setting that blank.R asks for and that was deleted is held against nothing, so such lines are counted.
short <- vapply(seq_len(nrow(lines)), function(i) {
  if (lines$cover[i] != "app") return(FALSE)
  mine <- which(results$analysis == lines$analysis[i] & (lines$title[i] == "" | results$title == lines$title[i]))
  if (length(mine) != 1) return(FALSE)
  there <- names(settings[[mine]])
  named <- vapply(names(asked_of(lines$settings[i])), key_of, "", there = there)
  length(setdiff(asked_keys(settings[[mine]], lines$analysis[i], unname(settings[[mine]]["plan"])), named)) > 0
}, NA)
notice(sum(short), "lines leave out a setting that has a value in the pack and that blank.R asks for: what a line does not name is not compared")
# The line of the preparation alone makes nobody count by target.
if (any(kind != "" & !looked)) notice(sum(kind == ""), "lines belong to no target")
wrong <- again == 1 || !again %in% 0:2 || any(lines$state %in% WRONG)
# A list with no number at all accepts nothing, however well the preparation was looked at.
uncompared <- !any(lines$cover %in% c("app", "script"))
if (uncompared) cat("No number was compared: the list has no line of cover app or script that is filled in\n")
open <- again == 2 || unprepared || uncompared || any(lines$state %in% OPEN)
cat("\n", if (wrong) "NOT ACCEPTED" else if (open) "INCOMPLETE: nothing is wrong, but not every line could be judged" else "ACCEPTED: every line passed", "\n", sep = "")
quit(status = if (wrong) 1 else if (open) 2 else 0)
