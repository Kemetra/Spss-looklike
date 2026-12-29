# Holds the numbers of a study against numbers that were agreed before, line by line, with R alone.
#
#   Rscript accept.R pack expected.csv [thesis.docx] [--sha256=...] [--details=file.csv]
#
# pack          the evidence pack of the app, unpacked. Its own run-all.R calculates every number again first.
# expected.csv  one line for each number that the chapter needs; docs/CHAPTER-REHEARSAL.md says what the columns mean.
# thesis.docx   the written chapter: the text in the column "claim" has to be in it.
# --sha256      the fingerprint that expected.csv had when it was agreed. With another one nothing is compared.
# --details     where to write what came of each line, with its numbers. Without it only counts are said.
#
# What it prints has no number, name or path of the study, so it can be shown to others. It sends nothing anywhere.
# Ends with 0 when every line passed, 1 when something is wrong, 2 when nothing is wrong but not every line could be judged.

if (!l10n_info()[["UTF-8"]]) invisible(suppressWarnings(Sys.setlocale("LC_CTYPE", "C.UTF-8")))
given <- enc2utf8(commandArgs(TRUE))
option <- function(name) sub("^[^=]*=", "", grep(paste0("^--", name, "="), given, value = TRUE))
files <- given[!startsWith(given, "--")]
stop_with <- function(text) {
  cat(text, "\n", sep = "")
  quit(status = 1)
}
if (!length(files) %in% 2:3) stop_with("Give the folder of the unpacked pack, the file with the expected numbers and, if you like, the thesis.")
unknown <- given[startsWith(given, "--") & !grepl("^--(sha256|details)=.", given)]
if (length(unknown) > 0) stop_with("An option is not known. There are --sha256=... and --details=...")
pack <- files[1]
if (!file.exists(file.path(pack, "results.csv")) || !file.exists(file.path(pack, "run-all.R"))) stop_with("This folder is no unpacked evidence pack.")
if (!all(file.exists(files))) stop_with("A file is not there.")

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
read <- function(file) {
  tryCatch({
    text <- readLines(file, encoding = "UTF-8", warn = FALSE)
    text[1] <- sub("^\ufeff", "", text[1])
    d <- read.csv(text = text, colClasses = "character", na.strings = character(), encoding = "UTF-8", check.names = FALSE, blank.lines.skip = TRUE)
    d[] <- lapply(d, function(x) trimws(enc2utf8(x)))
    names(d) <- enc2utf8(names(d))
    d
  }, warning = function(w) stop_with("A table could not be read to its end. It has to be a CSV file in UTF-8."), error = function(e) stop_with("A table could not be read. It has to be a CSV file in UTF-8."))
}
print_of <- sha256(files[2])
agreed <- option("sha256")
if (length(agreed) > 0 && !identical(tolower(agreed), print_of)) stop_with("The file with the expected numbers is not the one that was agreed. Nothing was compared.")

lines <- read(files[2])
NEEDED <- c("id", "label", "cover", "analysis", "title", "settings", "table", "row", "column", "expected", "tolerance", "source", "claim")
if (length(missing <- setdiff(NEEDED, names(lines))) > 0) stop_with(paste("The file with the expected numbers has no column", paste(missing, collapse = ", ")))
if (nrow(lines) == 0) stop_with("The file with the expected numbers has no lines.")
if (anyDuplicated(lines$id) || any(lines$id == "")) stop_with("Every line needs an id of its own.")
LABELS <- c("confirmatory", "exploratory", "supplementary")
COVERS <- c("app", "script", "none")
if (!all(lines$label %in% LABELS)) stop_with(paste("The label of a line is one of:", paste(LABELS, collapse = ", ")))
if (!all(lines$cover %in% COVERS)) stop_with(paste("The cover of a line is one of:", paste(COVERS, collapse = ", ")))

number <- function(x) suppressWarnings(as.numeric(x))

# 1. A clean R calculates every number of the pack again.
here <- setwd(pack)
again <- suppressWarnings(system2(file.path(R.home("bin"), "Rscript"), c("--vanilla", "run-all.R"), stdout = FALSE, stderr = FALSE))
setwd(here)

# 2. What the pack has.
results <- read(file.path(pack, "results.csv"))
tables <- lapply(results$result, function(n) read(file.path(pack, "results", n, "tables.csv")))
# The app writes one key on each line, and the space before it says how deep it stands.
settings <- lapply(results$result, function(n) {
  path <- character()
  found <- character()
  for (line in readLines(file.path(pack, "results", n, "settings.json"), encoding = "UTF-8", warn = FALSE)) {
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
  c(found, people = results$people[results$result == n], plan = results$plan[results$result == n], old = results$old[results$result == n])
})

plain <- function(text) gsub("[[:space:]\u00a0]+", " ", gsub("\u2212", "-", gsub("[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", text)))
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
  part <- gsub("<w:(del|instrText)[ >].*?</w:\\1>", "", part, perl = TRUE)
  part <- gsub("</w:p>|<w:tab/>|<w:br/>", " ", part)
  part <- gsub("<[^>]+>", "", part)
  for (sign in list(c("&lt;", "<"), c("&gt;", ">"), c("&quot;", "\""), c("&apos;", "'"), c("&amp;", "&"))) part <- gsub(sign[1], sign[2], part, fixed = TRUE)
  thesis <- plain(part)
}
# "r = .36" is not in a text that says "r = .363".
in_thesis <- function(claim) {
  claim <- plain(claim)
  at <- gregexpr(claim, thesis, fixed = TRUE)[[1]]
  at[1] > 0 && any(!grepl("^\\.?[0-9]", substring(thesis, at + nchar(claim), at + nchar(claim) + 1)) & !(grepl("^[0-9]", claim) & grepl("[0-9.]$", substring(thesis, at - 1, at - 1))))
}

# 3. Each line by itself. The first thing that is wrong decides what is said of it.
cells_of <- function(line) {
  if (line$cover == "script") {
    file <- file.path(dirname(files[2]), line$title)
    if (!file.exists(file)) return(list(state = "NOT FOUND"))
    d <- read(file)
    if (!line$column %in% names(d)) return(list(state = "NOT FOUND"))
    return(list(values = d[d[[1]] == line$row, line$column]))
  }
  mine <- which(results$analysis == line$analysis & (line$title == "" | results$title == line$title))
  if (length(mine) == 0) return(list(state = "NOT FOUND"))
  if (length(mine) > 1) return(list(state = "AMBIGUOUS"))
  asked <- strsplit(line$settings, ";", fixed = TRUE)[[1]]
  for (one in trimws(asked[nzchar(trimws(asked))])) {
    key <- sub("=.*$", "", one)
    if (!grepl("=", one, fixed = TRUE) || !identical(unname(settings[[mine]][key]), sub("^[^=]*=", "", one))) return(list(state = "OTHER SETTINGS"))
  }
  d <- tables[[mine]]
  d <- d[(d$row_key == line$row | d$row == line$row) & (d$column_key == line$column | d$column == line$column) & (line$table == "" | d$title == line$table), ]
  list(values = d$number)
}
judge <- function(line) {
  said <- function(state, got = NA_real_) list(state = state, got = got)
  if (line$cover == "none") return(said("NOT COVERED"))
  found <- cells_of(line)
  if (!is.null(found$state)) return(said(found$state))
  got <- unique(number(found$values[nzchar(found$values)]))
  got <- got[!is.na(got)]
  if (length(got) == 0) return(said("NOT FOUND"))
  if (length(got) > 1) return(said("AMBIGUOUS"))
  if (line$expected == "" || line$source == "") return(said("NO REFERENCE", got))
  expected <- number(line$expected)
  tolerance <- number(line$tolerance)
  if (is.na(expected) || is.na(tolerance) || tolerance < 0) return(said("NO REFERENCE", got))
  # The computer writes 0.3 + 0.0005 a little lower or higher than it is.
  if (abs(got - expected) > tolerance * (1 + 1e-9) + 1e-14) return(said("DIFFERS", got))
  if (line$claim != "" && is.null(thesis)) return(said("CLAIM NOT CHECKED", got))
  if (line$claim != "" && !in_thesis(line$claim)) return(said("CLAIM NOT IN THESIS", got))
  said("PASS", got)
}
came <- lapply(seq_len(nrow(lines)), function(i) judge(lines[i, ]))
lines$state <- vapply(came, `[[`, "", "state")
lines$got <- vapply(came, `[[`, 0, "got")
if (length(option("details")) > 0) {
  to <- file(option("details"), "w", encoding = "UTF-8")
  write.csv(lines, to, row.names = FALSE, na = "")
  close(to)
}

# 4. What can be shown to others: counts, and the fingerprints that say what was compared.
WRONG <- c("DIFFERS", "OTHER SETTINGS", "AMBIGUOUS", "NOT FOUND", "CLAIM NOT IN THESIS")
OPEN <- c("NO REFERENCE", "NOT COVERED", "CLAIM NOT CHECKED")
cat("Expected numbers: ", nrow(lines), " lines, sha256 ", print_of, if (length(agreed) == 0) " (not held against an agreed one)" else " (as agreed)", "\n", sep = "")
cat("Pack: ", nrow(results), " results, sha256 of its list of files ", sha256(file.path(pack, "manifest-sha256.txt")), "\n", sep = "")
if (length(files) == 3) cat("Thesis: sha256 ", sha256(files[3]), "\n", sep = "")
cat("R: ", as.character(getRversion()), "\n", sep = "")
cat("Calculated again by R alone: ", if (again == 0) "every number is the same" else if (again == 2) "NOT RUN, the pack has no answers or R has no tool for it" else "SOMETHING IS WRONG, see run-all.R", "\n\n", sep = "")
for (cover in COVERS) for (label in LABELS) {
  some <- lines[lines$cover == cover & lines$label == label, ]
  if (nrow(some) == 0) next
  counted <- table(factor(some$state, c("PASS", WRONG, OPEN)))
  counted <- counted[counted > 0]
  cat(switch(cover, app = "In the app", script = "By a script", none = "Not covered"), ", ", label, ": ", paste(names(counted), counted, collapse = ", "), "\n", sep = "")
}
wrong <- again == 1 || !again %in% 0:2 || any(lines$state %in% WRONG)
open <- again == 2 || any(lines$state %in% OPEN)
cat("\n", if (wrong) "NOT ACCEPTED" else if (open) "INCOMPLETE: nothing is wrong, but not every line could be judged" else "ACCEPTED: every line passed", "\n", sep = "")
quit(status = if (wrong) 1 else if (open) 2 else 0)
