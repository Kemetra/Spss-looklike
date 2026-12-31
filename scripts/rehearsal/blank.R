# Writes a blank list for accept.R: the columns of expected.csv, spelled as the pack spells them, and every table and figure of
# the chapter. docs/CHAPTER-REHEARSAL.md says what to do with it.
#
#   Rscript blank.R pack chapter.docx blank.csv
#
# pack          the evidence pack of the app, unpacked. It is only read.
# chapter.docx  the written chapter. Its captions become one line each, so that no table or figure is forgotten.
# blank.csv     the new file, for Excel. A file that is there already is never written over.
#
# No number of the app is written into the file or shown. An agreed number has to come from the approved outputs: a number that
# is copied from the app would only be compared with itself. So label, expected, tolerance, source, claim, kind and target of
# every line for a number stay empty, and a line that you leave wholly empty is not counted by accept.R.
# Open the terminal in the folder of these files and use plain names: on some Windows computers Arabic names do not reach R.
# What it prints has no number, name or path of the study, only counts. It sends nothing anywhere. It needs R from 4.0 on.

if (!l10n_info()[["UTF-8"]]) invisible(suppressWarnings(Sys.setlocale("LC_CTYPE", "C.UTF-8")))
# An error of R would write the path of a file on the screen.
options(warn = -1, show.error.messages = FALSE, error = quote({
  cat("A file could not be read or written. Nothing was written.\n")
  quit(status = 1)
}))
given <- enc2utf8(commandArgs(TRUE))
stop_with <- function(text) {
  cat(text, "\n", sep = "")
  quit(status = 1)
}
if (length(given) != 3) stop_with("Give the folder of the unpacked pack, the chapter as a Word file and the name of the new CSV file.")
pack <- given[1]
chapter <- given[2]
out <- given[3]
if (!file.exists(file.path(pack, "results.csv")) || !file.exists(file.path(pack, "run-all.R"))) stop_with("This folder is no unpacked evidence pack.")
if (!file.exists(chapter)) stop_with("The chapter is not there.")
if (file.exists(out)) stop_with("There is a file at the place for the new list already. Nothing was written over it. Name a new one.")
if (!dir.exists(dirname(out))) stop_with("The place for the new list is not there.")
real <- function(path) normalizePath(path, "/", mustWork = FALSE)
same <- if (.Platform$OS.type == "windows") tolower else identity
# A file more in the pack, and accept.R would not run it any more.
if (startsWith(same(paste0(real(dirname(out)), "/")), paste0(same(real(pack)), "/"))) stop_with("The new list would be written into the pack. Name a place outside it.")

# 1. The captions of the chapter. A part of the Word file is read as bytes: read as text, a letter that the computer does not
# know would end it there without a word.
part_of <- function(name) {
  from <- unz(chapter, name, "rb")
  bytes <- raw()
  while (length(more <- readBin(from, "raw", 1e6)) > 0) bytes <- c(bytes, more)
  close(from)
  text <- rawToChar(bytes)
  Encoding(text) <- "UTF-8"
  if (!validUTF8(text)) stop()
  text
}
document <- tryCatch({
  text <- part_of("word/document.xml")
  if (!grepl("</w:document>", text, fixed = TRUE)) stop()
  text
}, error = function(e) stop_with("The chapter could not be read as a Word file."))
# The names of the styles, because a Word of another language gives them other ids.
styles <- tryCatch(part_of("word/styles.xml"), error = function(e) "")
first_of <- function(text, pattern) {
  at <- regexec(pattern, text, perl = TRUE)[[1]]
  if (at[1] < 0) "" else substring(text, at[2], at[2] + attr(at, "match.length")[2] - 1)
}
style <- regmatches(styles, gregexpr("(?s)<w:style[ >].*?</w:style>", styles, perl = TRUE))[[1]]
style_id <- vapply(style, first_of, "", "w:styleId=\"([^\"]*)\"", USE.NAMES = FALSE)
style_name <- tolower(vapply(style, first_of, "", "<w:name w:val=\"([^\"]*)\"", USE.NAMES = FALSE))
style_base <- vapply(style, first_of, "", "<w:basedOn w:val=\"([^\"]*)\"", USE.NAMES = FALSE)
# The name of a style and of those that it is made from.
names_of <- function(id) {
  found <- tolower(id)
  for (step in 1:10) {
    at <- match(id, style_id)
    if (is.na(at)) break
    found <- c(found, style_name[at])
    id <- style_base[at]
  }
  found
}

# What was deleted or moved away is no text any more, and a box of text stands twice in the file.
document <- gsub("(?s)<mc:Fallback>.*?</mc:Fallback>", "", document, perl = TRUE)
document <- gsub("(?s)<w:(del|moveFrom)(\\s[^>]*)?/>", "", document, perl = TRUE)
document <- gsub("(?s)<w:(del|moveFrom)(\\s[^>]*)?>.*?</w:\\1>", "", document, perl = TRUE)
paragraphs <- strsplit(document, "</w:p>", fixed = TRUE)[[1]]

# One way of writing for spaces, signs and digits, as in accept.R, without the vowel marks of Arabic.
plain <- function(text) {
  text <- gsub("[\u200b\u200c\u200d\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff\u00ad\u061c\u064b-\u0652\u0640]", "", text)
  text <- gsub("[\u2212\u2010\u2011\u2012\u2013\u2014]", "-", text)
  text <- chartr("\u066b\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9", ".01234567890123456789", text)
  trimws(gsub("[[:space:]\u00a0\u202f\u2009]+", " ", text))
}
# "Table 4-7", "Table (4.7)", "Figure A1", "\u062c\u062f\u0648\u0644 \u0631\u0642\u0645 (4-7)", "Appendix Table 1".
WORD <- "^(?:(?:appendix|\u0645\u0644\u062d\u0642) )?(table|figure|fig\\.?|(?:\u0627\u0644)?\u062c\u062f\u0648\u0644|(?:\u0627\u0644)?\u0634\u0643\u0644)(?: \u0645\u0644\u062d\u0642)?(?: ?(?:\u0631\u0642\u0645|no\\.|number))?"
LETTER <- "(?:([A-Z]|[\u0623\u0627\u0628\u062c\u062f]|\u0647\u0640?) ?[.\\-/]? ?)?"
IN_BRACKETS <- paste0(WORD, " ?\\( ?(?-i)", LETTER, "([0-9]+(?: ?[.\\-/] ?[0-9]+)*) ?\\)")
BARE <- paste0(WORD, " (?-i)", LETTER, "([0-9]+(?:[.\\-/][0-9]+)*)(?![0-9\\p{L}])")
# What a sentence says after the name of a table: "Table 4-2 shows", and in Arabic the same.
SENTENCE <- "^(?:[\u0648\u0641])?(?:(?:[\u064a\u062a](?:\u0648\u0636\u062d|\u0628\u064a\u0646|\u0638\u0647\u0631|\u0634\u064a\u0631|\u0639\u0631\u0636|\u0644\u062e\u0635|\u062a\u0636\u062d|\u0643\u0634\u0641|\u0639\u0637\u064a|\u062d\u062a\u0648\u064a))|\u0627\u0646|\u0627\u0644\u0633\u0627\u0628\u0642|\u0627\u0639\u0644\u0627\u0647|\u0627\u062f\u0646\u0627\u0647|\u0627\u0644\u062a\u0627\u0644\u064a|\u0627\u0644\u0627\u062a\u064a|\u0646\u062c\u062f|\u0627\u064a\u0636\u0627|\u0643\u0630\u0644\u0643|\u062d\u064a\u062b)(?!\\p{L})"
CONTINUED <- "^[\\-:.,]? ?\\(? ?(continued|cont\\.|\u062a\u0627\u0628\u0639|\u064a\u062a\u0628\u0639)"

found <- list()
listed <- 0
said <- 0
continued <- 0
fields <- character()
for (paragraph in paragraphs) {
  # The fields of Word: a list of contents runs over many paragraphs, and SEQ numbers a caption.
  marks <- regmatches(paragraph, gregexpr("<w:fldChar[^>]*>|<w:instrText(?: [^>]*)?>[^<]*</w:instrText>|<w:fldSimple [^>]*>", paragraph, perl = TRUE))[[1]]
  in_list <- any(grepl("^ *TOC( |$)", fields))
  numbered <- FALSE
  for (mark in marks) {
    if (startsWith(mark, "<w:instrText")) {
      if (length(fields) > 0) fields[length(fields)] <- paste0(fields[length(fields)], sub("</w:instrText>$", "", sub("^[^>]*>", "", mark)))
    } else if (startsWith(mark, "<w:fldSimple")) {
      instruction <- first_of(mark, "w:instr=\"([^\"]*)\"")
      if (grepl("^ *SEQ ", instruction)) numbered <- TRUE
      if (grepl("^ *TOC( |$)", instruction)) in_list <- TRUE
    } else if (grepl("\"begin\"", mark, fixed = TRUE)) {
      fields <- c(fields, "")
    } else {
      if (any(grepl("^ *SEQ ", fields[length(fields)]))) numbered <- TRUE
      if (any(grepl("^ *TOC( |$)", fields))) in_list <- TRUE
      if (grepl("\"end\"", mark, fixed = TRUE)) fields <- fields[-length(fields)]
    }
  }
  # Only the text of the paragraph, without hidden runs: a drawing has numbers of its own between its marks.
  runs <- strsplit(paragraph, "</w:r>", fixed = TRUE)[[1]]
  runs <- runs[!grepl("<w:vanish(\\s*/>|\\s+w:val=\"(1|true|on)\")", sub("(?s)^.*(?=<w:r[\\s>])", "", runs, perl = TRUE), perl = TRUE)]
  pieces <- unlist(regmatches(runs, gregexpr("<w:t(?: [^>]*)?>[^<]*</w:t>|<w:tab/>|<w:br(?: [^>]*)?/>|<w:noBreakHyphen/>", runs, perl = TRUE)))
  pieces[pieces == "<w:tab/>"] <- "\t"
  pieces[startsWith(pieces, "<w:br")] <- " "
  pieces[pieces == "<w:noBreakHyphen/>"] <- "-"
  text <- paste(gsub("<[^>]+>", "", pieces), collapse = "")
  for (sign in list(c("&lt;", "<"), c("&gt;", ">"), c("&quot;", "\""), c("&apos;", "'"), c("&amp;", "&"))) text <- gsub(sign[1], sign[2], text, fixed = TRUE)
  tabbed <- plain(gsub("\t", "\u00a6", text, fixed = TRUE))
  text <- plain(text)
  at <- regmatches(text, regexec(IN_BRACKETS, text, perl = TRUE, ignore.case = TRUE))[[1]]
  if (length(at) == 0) at <- regmatches(text, regexec(BARE, text, perl = TRUE, ignore.case = TRUE))[[1]]
  if (length(at) == 0) next
  styled <- names_of(first_of(paragraph, "(?s)^.*<w:pStyle w:val=\"([^\"]*)\""))
  # A list at the front: a field or a style of Word says so, or a line that was typed ends with its page.
  if (in_list || any(grepl("^(toc ?[0-9]|table of figures|tableoffigures)", styled)) || grepl("(\u00a6|\\.{4,}|\u2026{2,}) ?[0-9]+$", tabbed)) {
    listed <- listed + 1
    next
  }
  rest <- trimws(substring(text, nchar(at[1]) + 1))
  if (grepl(CONTINUED, rest, perl = TRUE, ignore.case = TRUE)) {
    continued <- continued + 1
    next
  }
  way <- if (numbered) "field" else if (any(grepl("caption", styled, fixed = TRUE))) "style" else "start"
  # Without a field or a style only the words can tell: a sentence goes on in small letters or with a verb, and is long.
  if (way == "start" && rest != "" && !grepl("^[:.\\-(|]", rest, perl = TRUE) && (grepl("^[a-z]", rest) || grepl(SENTENCE, chartr("\u0623\u0625\u0622", "\u0627\u0627\u0627", rest), perl = TRUE) || nchar(text) > 200)) {
    said <- said + 1
    next
  }
  kind <- if (grepl("^(table|(\u0627\u0644)?\u062c\u062f\u0648\u0644)", at[2], ignore.case = TRUE)) "table" else "figure"
  at[3] <- toupper(at[3])
  name <- paste0(at[3], if (at[3] != "") "-", gsub(" ?[.\\-/] ?", "-", at[4], perl = TRUE))
  found[[length(found) + 1]] <- list(kind = kind, name = name, way = way)
}

# 2. What the pack has.
# A file that cannot be read to its end must not look like a shorter one, so a warning stops here too.
read <- function(file) {
  tryCatch({
    text <- readLines(file, encoding = "UTF-8", warn = FALSE)
    text[1] <- sub("^\ufeff", "", text[1])
    d <- read.csv(text = text, colClasses = "character", na.strings = character(), encoding = "UTF-8", check.names = FALSE, blank.lines.skip = TRUE, fill = FALSE)
    d[] <- lapply(d, function(x) trimws(enc2utf8(x)))
    names(d) <- enc2utf8(names(d))
    d[rowSums(d != "") > 0, , drop = FALSE]
  }, warning = function(w) stop_with("A table of the pack could not be read to its end."), error = function(e) stop_with("A table of the pack could not be read."))
}
# The app writes one key on each line, and the space before it says how deep it stands. As accept.R reads it.
settings_of <- function(file) {
  path <- character()
  found <- character()
  for (line in readLines(file, encoding = "UTF-8", warn = FALSE)) {
    depth <- nchar(sub("^( *).*$", "\\1", line))
    text <- sub(",$", "", trimws(line))
    path <- path[seq_len(max(0, min(length(path), depth - 1)))]
    if (grepl("^\"[^\"]+\": ", text)) {
      path[depth] <- sub("^\"([^\"]+)\": .*$", "\\1", text)
      text <- sub("^\"[^\"]+\": ", "", text)
    }
    if (grepl("^[][{}]+$", text)) next
    key <- paste(path[!is.na(path)], collapse = ".")
    value <- gsub("^\"|\"$", "", text)
    found[key] <- if (is.na(found[key])) value else paste(found[key], value, sep = "+")
  }
  found
}
number <- function(x) ifelse(grepl("^[-+]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][-+]?[0-9]+)?$", x), suppressWarnings(as.numeric(x)), NA_real_)
# The lists of people who went up or down have only the number of a row, so their title has to say what they are.
BY_ROW <- c("People who clearly went up", "People who clearly went down", "\u0645\u0646 \u0627\u0631\u062a\u0641\u0639\u0648\u0627 \u0628\u0648\u0636\u0648\u062d", "\u0645\u0646 \u0627\u0646\u062e\u0641\u0636\u0648\u0627 \u0628\u0648\u0636\u0648\u062d")
# Excel takes such a cell as a formula or a date, and writes something else back.
spoiled <- function(x) grepl("^[=+@-]|^0[0-9]|^[0-9]+[-/][0-9]+([-/][0-9]+)?$", x)

results <- read(file.path(pack, "results.csv"))
joined <- results$analysis == "joined"
# accept.R finds a result by its kind and title, so two with the same ones cannot be told apart.
twin <- !joined & (duplicated(results[c("analysis", "title")]) | duplicated(results[c("analysis", "title")], fromLast = TRUE))
people_tables <- 0
untold <- 0
taken <- 0
numbers <- list()
for (i in which(!joined & !twin)) {
  folder <- file.path(pack, "results", results$result[i])
  d <- read(file.path(folder, "tables.csv"))
  value <- !is.na(number(d$number))
  # Lists with a line for each person. A chapter does not need them, and they would name rows of the file.
  one <- grepl("^row[0-9]+$", d$row_key) | (d$row_key == "" & grepl("^[0-9]+$", d$row)) |
    (grepl("^[0-9]+$", d$row_key) & vapply(d$title, function(t) any(startsWith(t, BY_ROW)), NA))
  people_tables <- people_tables + length(unique(d$table[one & value]))
  value <- value & !d$table %in% d$table[one]
  if (!any(value)) next
  said_of <- settings_of(file.path(folder, "settings.json"))
  # How the result was calculated: what settings.json has of the method, a "false" too.
  method <- c("request.method", "request.ranks", "request.robust", "request.completeRows", "request.paired", "request.scheffe")
  how <- c(people = results$people[i], plan = results$plan[i], said_of[intersect(method, names(said_of))])
  how <- how[nzchar(how) & !grepl(";", how, fixed = TRUE)]
  settings <- paste(paste(names(how), how, sep = "="), collapse = "; ")
  title <- if (sum(results$analysis == results$analysis[i]) > 1) results$title[i] else ""
  taken <- taken + 1
  # The spellings of a cell, the readable one first. The first that accept.R would find, and only there, is taken.
  spellings <- function(shown, key) unique(c(shown, key)[order(spoiled(c(shown, key)), c(shown, key) == "")])
  by_row <- split(seq_len(nrow(d)), d$row)
  by_key <- split(seq_len(nrow(d)), d$row_key)
  for (j in which(value)) {
    at <- NULL
    for (row in spellings(d$row[j], d$row_key[j])) {
      # match() and not [[ ]], which finds no name that is empty.
      near <- union(unlist(by_row[match(row, names(by_row), 0)]), unlist(by_key[match(row, names(by_key), 0)]))
      for (column in spellings(d$column[j], d$column_key[j])) {
        some <- near[d$column_key[near] == column | d$column[near] == column]
        for (table in unique(c(d$title[j], ""))) {
          fits <- if (table == "") some else some[d$title[some] == table]
          if (length(fits) == 1) {
            at <- c(table, row, column)
            break
          }
        }
        if (!is.null(at)) break
      }
      if (!is.null(at)) break
    }
    if (is.null(at)) {
      untold <- untold + 1
      next
    }
    numbers[[length(numbers) + 1]] <- c(id = paste0("r", results$result[i], "-", j), cover = "app", analysis = results$analysis[i], title = title, settings = settings, table = at[1], row = at[2], column = at[3])
  }
}

# 3. The file: the chapter first, then the numbers.
HEAD <- c("id", "label", "cover", "analysis", "title", "settings", "table", "row", "column", "expected", "tolerance", "source", "claim", "kind", "target", "seen")
targets <- vapply(found, function(x) paste(if (x$kind == "table") "Table" else "Figure", x$name), "")
ids <- vapply(found, function(x) paste0(if (x$kind == "table") "T-" else "F-", x$name), "")
again <- ave(seq_along(ids), ids, FUN = seq_along)
ids <- paste0(ids, ifelse(again > 1, paste0("-", again), ""))
lines <- c(
  lapply(seq_along(found), function(i) c(id = ids[i], cover = if (found[[i]]$kind == "figure") "person" else "none", kind = found[[i]]$kind, target = targets[i])),
  numbers
)
quoted <- function(values) paste(paste0("\"", gsub("\"", "\"\"", values, fixed = TRUE), "\""), collapse = ",")
text <- c(quoted(HEAD), vapply(lines, function(line) {
  values <- line[HEAD]
  values[is.na(values)] <- ""
  quoted(values)
}, ""))
# The mark at the start tells Excel that the file is UTF-8.
to <- file(out, "wb")
writeBin(charToRaw(paste0(paste(c(paste0("\ufeff", text[1]), text[-1]), collapse = "\r\n"), "\r\n")), to)
close(to)

# 4. Counts only.
kinds <- vapply(found, `[[`, "", "kind")
ways <- vapply(found, `[[`, "", "way")
cat("Captions found in the chapter: ", sum(kinds == "table"), " tables, ", sum(kinds == "figure"), " figures.\n", sep = "")
cat("Found by a numbering field (SEQ): ", sum(ways == "field"), ", by the caption style: ", sum(ways == "style"), ", by the words at the start of a paragraph: ", sum(ways == "start"), ".\n", sep = "")
cat("Not taken: ", listed, " lines of a list of contents, tables or figures, ", said, " paragraphs that begin with such a name and read as a sentence, ", continued, " captions of a continued table.\n", sep = "")
if (any(duplicated(targets))) cat("To look at: ", sum(targets %in% targets[duplicated(targets)]), " captions have the same name as another one. All of them are kept.\n", sep = "")
cat("Hold these counts against your own count of the tables and figures. A missing one has to be added by hand.\n\n")
cat("Lines for numbers of the pack: ", length(numbers), ", from ", taken, " of its ", nrow(results), " results.\n", sep = "")
if (people_tables > 0) cat("Left out: ", people_tables, " tables with a line for each person.\n", sep = "")
if (any(twin)) cat("Left out: ", sum(twin), " results with the same kind and title as another one, which accept.R could not tell apart. Give each a title of its own in the app and save the pack again.\n", sep = "")
if (any(joined)) cat("Left out: ", sum(joined), " results that only join numbers of other results. Use the lines of those.\n", sep = "")
if (untold > 0) cat("Left out: ", untold, " numbers that have no row and column of their own.\n", sep = "")
cat("No number of the app is in the file.\n")
