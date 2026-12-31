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
# every line for a number stay empty. The settings hold only their names, each with "?", the number of people too: type what the
# approved plan says. A line that you leave as it is, with its "?", is not counted by accept.R.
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
# A box of text stands inside a paragraph: its own paragraphs are read after that one.
boxes <- regmatches(document, gregexpr("(?s)<w:txbxContent>.*?</w:txbxContent>", document, perl = TRUE))[[1]]
for (i in seq_along(boxes)) document <- sub(boxes[i], paste0("<box ", i, "/>"), document, fixed = TRUE)
paragraphs <- unlist(lapply(strsplit(document, "</w:p>", fixed = TRUE)[[1]], function(paragraph) {
  inside <- as.integer(gsub("[^0-9]", "", regmatches(paragraph, gregexpr("<box [0-9]+/>", paragraph))[[1]]))
  c(paragraph, unlist(strsplit(boxes[inside], "</w:p>", fixed = TRUE)))
}))

# One way of writing for spaces, signs and digits, as in accept.R, without the vowel marks of Arabic.
plain <- function(text) {
  text <- gsub("[\u200b\u200c\u200d\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff\u00ad\u061c\u064b-\u0652\u0640]", "", text)
  text <- gsub("[\u2212\u2010\u2011\u2012\u2013\u2014]", "-", text)
  text <- chartr("\u066b\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9", ".01234567890123456789", text)
  trimws(gsub("[[:space:]\u00a0\u202f\u2009]+", " ", text))
}
# "Table 4-7", "Table (4.7)", "Figure A1", "Table IV", "Table 4-3a", "\u062c\u062f\u0648\u0644 \u0631\u0642\u0645 (4-7)", "Appendix Table 1".
WORD <- "^(?:(?:appendix|\u0645\u0644\u062d\u0642) )?(table|figure|fig\\.?|chart|exhibit|(?:\u0627\u0644)?\u062c\u062f\u0648\u0644|(?:\u0627\u0644)?\u0634\u0643\u0644(?: (?:\u0627\u0644\u0628\u064a\u0627\u0646\u064a|\u0627\u0644\u062a\u0648\u0636\u064a\u062d\u064a))?)(?: \u0645\u0644\u062d\u0642)?(?: ?(?:\u0631\u0642\u0645|no\\.|number|#))?"
# A letter goes before digits only: "IV" is a Roman number and no letter I before V.
LETTER <- "(?:([A-Z]|[\u0623\u0627\u0628\u062c\u062f]|\u0647\u0640?) ?[.\\-/]? ?(?=[0-9]))?"
# A dash can have spaces around it, before a short number. A letter can follow at once, as in "4-3a".
NUMBERED <- "((?:[0-9]+(?:(?:[.\\-/]| ?- ?(?=[0-9]{1,3}(?![0-9])))[0-9]+)*(?:[A-Za-z\u0623\u0628\u062c\u062f](?![\\p{L}0-9]))?|[IVXL]+)"
IN_BRACKETS <- paste0(WORD, " ?\\( ?(?-i)", LETTER, NUMBERED, ") ?\\)")
BARE <- paste0(WORD, " ?(?-i)", LETTER, NUMBERED, ")(?![0-9\\p{L}])(?![.\\-/][0-9])")
# "Appendix A, Table 1": the letter of the appendix goes before a number that has none.
APPENDIX <- "^(?:appendix|(?:\u0627\u0644)?\u0645\u0644\u062d\u0642) \\(?([A-Z]|[\u0623\u0627\u0628\u062c\u062f])\\)? ?[,:\\-] ?(.+)$"
# What a sentence says after the name of a table: "Table 4-2 shows", and in Arabic the same.
SENTENCE <- "^(?:[\u0648\u0641])?(?:(?:[\u064a\u062a](?:\u0648\u0636\u062d|\u0628\u064a\u0646|\u0638\u0647\u0631|\u0634\u064a\u0631|\u0639\u0631\u0636|\u0644\u062e\u0635|\u062a\u0636\u062d|\u0643\u0634\u0641|\u0639\u0637\u064a|\u062d\u062a\u0648\u064a))|\u0627\u0646|\u0627\u0644\u0633\u0627\u0628\u0642|\u0627\u0639\u0644\u0627\u0647|\u0627\u062f\u0646\u0627\u0647|\u0627\u0644\u062a\u0627\u0644\u064a|\u0627\u0644\u0627\u062a\u064a|\u0646\u062c\u062f|\u0627\u064a\u0636\u0627|\u0643\u0630\u0644\u0643|\u062d\u064a\u062b)(?!\\p{L})"
# A continued caption says so with a whole word: at its start, at its end, or in brackets.
MORE <- "(?:continued|cont\\.|cont['\u2019]d|\u062a\u0627\u0628\u0639|\u064a\u062a\u0628\u0639)(?!\\p{L})"
CONTINUED <- paste0("^[\\-:.,]? ?", MORE, " ?(?:$|[:.,\\-])|\\( ?", MORE, "[^()]*\\)|[\\-:,] ?", MORE, "\\.?$")
# The caption at the start of a text, if there is one. "shown" is what the numbering fields of its paragraph show.
caption_of <- function(text, shown = character()) {
  # "(Table 4-12)" is the name in brackets.
  bare <- sub("^\\( ?([^()]{1,40}?) ?\\)", "\\1", text, perl = TRUE)
  closed <- if (bare == text) -1 else nchar(regmatches(text, regexpr("^\\( ?([^()]{1,40}?) ?\\)", text, perl = TRUE))) - nchar(text) + nchar(bare)
  appendix <- regmatches(bare, regexec(APPENDIX, bare, perl = TRUE, ignore.case = TRUE))[[1]]
  if (length(appendix) > 0) {
    closed <- closed - nchar(bare) + nchar(appendix[3])
    bare <- appendix[3]
  }
  at <- regmatches(bare, regexec(IN_BRACKETS, bare, perl = TRUE, ignore.case = TRUE))[[1]]
  if (length(at) == 0) at <- regmatches(bare, regexec(BARE, bare, perl = TRUE, ignore.case = TRUE))[[1]]
  if (length(at) == 0) return(NULL)
  letter <- toupper(at[3])
  if (letter == "" && length(appendix) > 0) letter <- toupper(appendix[2])
  number <- at[4]
  rest <- substring(bare, nchar(at[1]) + 1)
  # "4 - 2: Means" is Table 4-2, and "2 - 12 items" is Table 2 and its words. A numbering field tells which digits are the
  # number; without one the second belongs to it only before a colon, a full stop, a bracket, the end or "continued".
  dash <- regmatches(number, regexec("^(.*[^ -])(?: +- *| *- +)([^ -]+)$", number))[[1]]
  if (length(dash) > 0 && !endsWith(at[1], ")")) {
    first <- sub("^.*[ ./-]", "", dash[2])
    whole <- if (xor(first %in% shown, dash[3] %in% shown)) dash[3] %in% shown else
      nchar(at[1]) >= closed && closed >= 0 || grepl(paste0("^ ?($|[:.\\])]|\\(? ?", MORE, ")"), rest, perl = TRUE, ignore.case = TRUE)
    if (!whole) {
      number <- dash[2]
      rest <- substring(bare, nchar(at[1]) - nchar(at[4]) + nchar(number) + 1)
    }
  }
  name <- paste0(letter, if (letter != "") "-", gsub(" ?[.\\-/] ?", "-", number, perl = TRUE))
  kind <- if (grepl("^(table|(\u0627\u0644)?\u062c\u062f\u0648\u0644)", at[2], ignore.case = TRUE)) "table" else "figure"
  list(kind = kind, name = name, rest = trimws(rest))
}

found <- list()
listed <- 0
said <- 0
continued <- 0
unclear <- 0
fields <- character()
for (paragraph in paragraphs) {
  # The fields of Word: a list of contents runs over many paragraphs, and SEQ numbers a caption.
  marks <- regmatches(paragraph, gregexpr("<w:fldChar[^>]*>|<w:instrText(?: [^>]*)?>[^<]*</w:instrText>|<w:fldSimple [^>]*>|</w:fldSimple>|<w:t(?: [^>]*)?>[^<]*</w:t>", paragraph, perl = TRUE))[[1]]
  in_list <- any(grepl("^ *TOC( |$)", fields))
  numbered <- FALSE
  sequences <- character()
  # What the numbering fields show: it stands after the instruction, up to the end of the field.
  shown <- character()
  result <- ""
  separated <- FALSE
  simple <- FALSE
  for (mark in marks) {
    if (startsWith(mark, "<w:instrText")) {
      if (length(fields) > 0) fields[length(fields)] <- paste0(fields[length(fields)], sub("</w:instrText>$", "", sub("^[^>]*>", "", mark)))
    } else if (startsWith(mark, "<w:fldSimple")) {
      instruction <- first_of(mark, "w:instr=\"([^\"]*)\"")
      if (grepl("^ *SEQ ", instruction)) {
        numbered <- TRUE
        sequences <- c(sequences, instruction)
        simple <- !endsWith(mark, "/>")
      }
      if (grepl("^ *TOC( |$)", instruction)) in_list <- TRUE
    } else if (mark == "</w:fldSimple>") {
      shown <- c(shown, plain(result))
      result <- ""
      simple <- FALSE
    } else if (startsWith(mark, "<w:t")) {
      if (simple || separated && any(grepl("^ *SEQ ", fields[length(fields)]))) result <- paste0(result, gsub("<[^>]+>", "", mark))
    } else if (grepl("\"begin\"", mark, fixed = TRUE)) {
      fields <- c(fields, "")
      separated <- FALSE
    } else {
      if (any(grepl("^ *SEQ ", fields[length(fields)]))) {
        numbered <- TRUE
        # Once for each field, at its end: it has a mark in its middle too.
        if (grepl("\"end\"", mark, fixed = TRUE)) sequences <- c(sequences, fields[length(fields)])
      }
      if (any(grepl("^ *TOC( |$)", fields))) in_list <- TRUE
      separated <- grepl("\"separate\"", mark, fixed = TRUE)
      if (grepl("\"end\"", mark, fixed = TRUE)) {
        shown <- c(shown, plain(result))
        result <- ""
        fields <- fields[-length(fields)]
      }
    }
  }
  # Only the text of the paragraph, without hidden runs: a drawing has numbers of its own between its marks.
  runs <- strsplit(paragraph, "</w:r>", fixed = TRUE)[[1]]
  runs <- runs[!grepl("<w:vanish(\\s*/>|\\s+w:val=\"(1|true|on)\")", sub("(?s)^.*(?=<w:r[\\s>])", "", runs, perl = TRUE), perl = TRUE)]
  pieces <- unlist(regmatches(runs, gregexpr("<w:t(?: [^>]*)?>[^<]*</w:t>|<w:tab/>|<w:br(?: [^>]*)?/>|<w:noBreakHyphen/>", runs, perl = TRUE)))
  pieces[pieces == "<w:tab/>"] <- "\t"
  pieces[startsWith(pieces, "<w:br")] <- "\n"
  pieces[pieces == "<w:noBreakHyphen/>"] <- "-"
  text <- paste(gsub("<[^>]+>", "", pieces), collapse = "")
  for (sign in list(c("&lt;", "<"), c("&gt;", ">"), c("&quot;", "\""), c("&apos;", "'"), c("&amp;", "&"))) text <- gsub(sign[1], sign[2], text, fixed = TRUE)
  styled <- names_of(first_of(paragraph, "(?s)^.*<w:pStyle w:val=\"([^\"]*)\""))
  caption <- any(grepl("caption", styled, fixed = TRUE))
  marked <- numbered || caption
  # A list at the front: a field or a style of Word says so.
  in_list <- in_list || any(grepl("^(toc ?[0-9]|table of figures|tableoffigures)", styled))
  # Each line of the paragraph that begins with a caption gives one: two pictures can share a paragraph.
  parts <- strsplit(text, "\n", fixed = TRUE)[[1]]
  from <- function(i, to = length(parts)) paste(parts[i:to], collapse = "\n")
  starts <- which(vapply(seq_along(parts), function(i) plain(parts[i]) != "" && !is.null(caption_of(plain(from(i)), shown)), NA))
  # A later line of an ordinary paragraph is not looked at, unless there is a picture in it.
  if (!marked && !grepl("<w:(drawing|pict|object)[ >/]", paragraph) && !(1 %in% starts)) starts <- integer()
  gave <- 0
  doubt <- FALSE
  for (k in seq_along(starts)) {
    one <- from(starts[k], c(starts[-1] - 1, length(parts))[k])
    at <- caption_of(plain(one), shown)
    if (is.null(at)) next
    # A line that was typed for a list ends with its page. A caption that Word numbers or styles is none.
    if (in_list || !marked && grepl("(\u00a6|\\.{4,}|\u2026{2,}) ?[0-9]+$", plain(gsub("\t", "\u00a6", one, fixed = TRUE)))) {
      listed <- listed + 1
      gave <- gave + 1
      next
    }
    rest <- at$rest
    # Only the same number again can be a continuation: "Continued professional development" is a title.
    before <- any(vapply(found, function(x) x$kind == at$kind && x$name == at$name, NA))
    if (before && grepl(CONTINUED, rest, perl = TRUE, ignore.case = TRUE)) {
      continued <- continued + 1
      gave <- gave + 1
      next
    }
    way <- if (numbered) "field" else if (caption) "style" else "start"
    # Without a field or a style only the words can tell: a sentence goes on in small letters or with a verb, and is long.
    # So it is for a second caption of a paragraph too.
    if ((way == "start" || k > 1) && rest != "" && !grepl("^[:.\\-(|]", rest, perl = TRUE) && (grepl("^[a-z]", rest) || grepl(SENTENCE, chartr("\u0623\u0625\u0622", "\u0627\u0627\u0627", rest), perl = TRUE) || nchar(plain(one)) > 200)) {
      if (marked) doubt <- TRUE else said <- said + 1
      next
    }
    found[[length(found) + 1]] <- list(kind = at$kind, name = at$name, way = way)
    gave <- gave + 1
  }
  # Numbered or styled as a caption, and not every one of them understood. "\h" hides a field that only sets a number, "\c"
  # repeats one, and equations are not asked for.
  sequences <- sequences[!grepl("\\h", sequences, fixed = TRUE)]
  other <- sequences[!grepl("^ *SEQ +\"?(equation|eq |(\u0627\u0644)?\u0645\u0639\u0627\u062f\u0644\u0629)", sequences, ignore.case = TRUE)]
  words <- plain(text)
  none <- gave == 0 && (length(other) > 0 || caption && length(sequences) == 0 && words != "" && !grepl("^\\(?(equation|eq\\.|(\u0627\u0644)?\u0645\u0639\u0627\u062f\u0644\u0629)", words, ignore.case = TRUE))
  if (!in_list && (none || doubt || gave > 0 && sum(!grepl("\\c", other, fixed = TRUE)) > gave)) unclear <- unclear + 1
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
  # How many objects a list has had at each depth.
  objects <- integer()
  for (line in readLines(file, encoding = "UTF-8", warn = FALSE)) {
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
  found
}
number <- function(x) ifelse(grepl("^[-+]?([0-9]+\\.?[0-9]*|\\.[0-9]+)([eE][-+]?[0-9]+)?$", x), suppressWarnings(as.numeric(x)), NA_real_)
# The lists of people who went up or down have only the number of a row, so their title has to say what they are.
BY_ROW <- c("People who clearly went up", "People who clearly went down", "\u0645\u0646 \u0627\u0631\u062a\u0641\u0639\u0648\u0627 \u0628\u0648\u0636\u0648\u062d", "\u0645\u0646 \u0627\u0646\u062e\u0641\u0636\u0648\u0627 \u0628\u0648\u0636\u0648\u062d")
# What a spreadsheet makes of a label: "1.10" and "1.1" are one number to it, and "true" is TRUE. As in accept.R.
like <- function(x) {
  short <- ifelse(grepl("^[-+]?[0-9]{1,3}(,[0-9]{3})+(\\.[0-9]*)?$", x), gsub(",", "", x, fixed = TRUE), x)
  value <- number(short)
  ifelse(!is.na(value), paste0("#", sprintf("%.15g", value)), ifelse(tolower(x) %in% c("true", "false"), toupper(x), x))
}
# A spreadsheet writes such a label back in another way, as a formula, a date, TRUE or FALSE, or another number: "1.10", "007",
# "1E5". A plain number such as "2" or "1.5" stays as it is.
MONTH <- "(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)"
spoiled <- function(x) {
  numeric_like <- grepl("^\\(?[$\u00a3\u20ac]? ?([0-9][0-9, ]*(\\.[0-9]*)?|\\.[0-9]+)([eE][-+]?[0-9]+)? ?[%$\u20ac)]?$", x)
  stays <- grepl("^(0|[1-9][0-9]*)(\\.[0-9]*[1-9])?%?$", x) & nchar(gsub("[^0-9]", "", x)) <= 11
  grepl("^[=+@-]", x) | (numeric_like & !stays) | grepl("^(true|false)$", x, ignore.case = TRUE) |
    grepl("^[0-9]{1,4}[-/][0-9]{1,4}([-/][0-9]{1,4})?$|^[0-9]{1,2}\\.[0-9]{1,2}\\.[0-9]{2,4}$|^[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$|^[0-9]+ [0-9]+/[0-9]+$", x) |
    grepl(paste0("^(", MONTH, "[ ./-]?[0-9]{1,4}|[0-9]{1,4}[ ./-]?", MONTH, "([ ./-]?[0-9]{2,4})?)$"), x, ignore.case = TRUE)
}
# A title can say how many people the app left out. The person types that number, like the settings.
untyped <- function(title) sub("(\\(\u0645\u0646 \u062f\u0648\u0646 \u0623\u0634\u062e\u0627\u0635 \u0639\u062f\u062f\u0647\u0645) [0-9]+\\)$", "\\1 ?)", sub("\\(without [0-9]+ people\\)$", "(without ? people)", title))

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
results <- read(file.path(pack, "results.csv"))
joined <- results$analysis == "joined"
# accept.R finds a result by its kind and title, so two with the same ones cannot be told apart.
named <- data.frame(results$analysis, like(results$title))
twin <- !joined & (duplicated(named) | duplicated(named, fromLast = TRUE))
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
  if (spoiled(results$title[i])) {
    untold <- untold + sum(value)
    next
  }
  said_of <- settings_of(file.path(folder, "settings.json"))
  # How the result was calculated: every choice that settings.json has a value for.
  # Only the names, each with "?": a value of the app, the number of people too, would only be compared with itself.
  how <- asked_keys(said_of, results$analysis[i], results$plan[i])
  settings <- paste(paste0(how, "=?"), collapse = "; ")
  # Always the title: it names the columns and the groups.
  title <- untyped(results$title[i])
  taken <- taken + 1
  # The spellings of a cell, the readable one first. The first that accept.R would find, and only there, is taken.
  spellings <- function(shown, key) {
    both <- unique(c(shown, key)[order(c(shown, key) == "")])
    both[!spoiled(both)]
  }
  # Found as a spreadsheet would read them, so that two labels that it would make one are a doubt here too.
  rows <- like(d$row)
  row_keys <- like(d$row_key)
  columns <- like(d$column)
  column_keys <- like(d$column_key)
  titles <- like(d$title)
  by_row <- split(seq_len(nrow(d)), rows)
  by_key <- split(seq_len(nrow(d)), row_keys)
  for (j in which(value)) {
    at <- NULL
    for (row in spellings(d$row[j], d$row_key[j])) {
      # match() and not [[ ]], which finds no name that is empty.
      near <- union(unlist(by_row[match(like(row), names(by_row), 0)]), unlist(by_key[match(like(row), names(by_key), 0)]))
      for (column in spellings(d$column[j], d$column_key[j])) {
        some <- near[column_keys[near] == like(column) | columns[near] == like(column)]
        for (table in unique(c(d$title[j][!spoiled(d$title[j])], ""))) {
          fits <- if (table == "") some else some[titles[some] == like(table)]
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
# "-2", "-3" for a name that comes again, and never the id of another caption.
taken_ids <- character()
for (i in seq_along(ids)) {
  id <- ids[i]
  again <- 1
  while (id %in% taken_ids || (again > 1 && id %in% ids)) {
    again <- again + 1
    id <- paste0(ids[i], "-", again)
  }
  taken_ids[i] <- id
}
ids <- taken_ids
lines <- c(
  lapply(seq_along(found), function(i) c(id = ids[i], cover = if (found[[i]]$kind == "figure") "person" else "none", kind = found[[i]]$kind, target = targets[i])),
  # How the data were read and prepared changes numbers, and no setting says it: a person holds it against the plan.
  list(c(id = "W-preparation", cover = "person", kind = "workflow", target = "Preparation")),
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
if (unclear > 0) cat("Not understood: ", unclear, " paragraphs that are numbered or styled as a caption. Add each of their tables and figures by hand.\n", sep = "")
if (any(duplicated(targets))) cat("To look at: ", sum(targets %in% targets[duplicated(targets)]), " captions have the same name as another one. All of them are kept.\n", sep = "")
cat("Hold these counts against your own count of the tables and figures. A missing one has to be added by hand.\n\n")
cat("Lines for numbers of the pack: ", length(numbers), ", from ", taken, " of its ", nrow(results), " results.\n", sep = "")
if (people_tables > 0) cat("Left out: ", people_tables, " tables with a line for each person.\n", sep = "")
if (any(twin)) cat("Left out: ", sum(twin), " results with the same kind and title as another one, or titles that a spreadsheet would make the same, which accept.R could not tell apart. Give each a title of its own in the app and save the pack again.\n", sep = "")
if (any(joined)) cat("Left out: ", sum(joined), " results that only join numbers of other results. Use the lines of those.\n", sep = "")
if (untold > 0) cat("Left out: ", untold, " numbers that have no row and column of their own, or only ones that a spreadsheet would write differently.\n", sep = "")
cat("No number of the app is in the file. Where it says \"?\", in settings or a title, type what the approved plan says.\n")
cat("Choices that stand empty in the app, such as no group, no weight or no gaps filled, are not asked for. If the approved plan has one that a line does not name, write it in: the line will then be OTHER SETTINGS.\n")
cat("How the data were read and prepared is no setting. Hold it against the plan, and say what you saw on the line W-preparation.\n")
