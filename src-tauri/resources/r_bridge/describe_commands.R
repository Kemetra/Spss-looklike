# Thesis Studio: reads what R itself knows about its commands, so the app can draw a screen for one.
#
# Contract with src-tauri/crates/core/src/r_commands.rs:
#   - Runs as: Rscript --vanilla describe_commands.R <list|form>, inside a temporary folder.
#   - Reads library.txt (the app's library folder) and, for a form, command.txt (library, command).
#   - list writes list.csv: library,name,title for every documented command. It loads no library.
#   - form writes form.csv: form,name,kind,default,about,choices, one row for each option. It loads
#     the command's library, as a script that uses the command would, and never calls the command.

mode <- commandArgs(trailingOnly = TRUE)[[1L]]
.libPaths(c(readLines("library.txt", encoding = "UTF-8"), .libPaths()))
save_csv <- function(x, name) utils::write.csv(x, name, row.names = FALSE, fileEncoding = "UTF-8")
one_line <- function(x) trimws(gsub("[[:space:]]+", " ", enc2utf8(x)))

# ---- Every command ----

exported <- function(package, folder) {
  if (package == "base") return(ls(baseenv()))
  space <- parseNamespaceFile(package, dirname(folder))
  if (length(space$exportPatterns) == 0L) return(space$exports)
  objects <- names(readRDS(file.path(folder, "R", paste0(package, ".rdx")))$variables)
  matching <- lapply(space$exportPatterns, function(p) grep(p, objects, value = TRUE))
  unique(c(space$exports, unlist(matching)))
}

commands_of <- function(folder) {
  package <- basename(folder)
  pages <- readRDS(file.path(folder, "Meta", "Rd.rds"))
  internal <- vapply(pages$Keywords, function(k) "internal" %in% k, NA)
  pages <- pages[!internal & pages$Type == "", ]
  if (nrow(pages) == 0L) return(NULL)
  found <- data.frame(
    library = package, name = unlist(pages$Aliases),
    title = rep(one_line(pages$Title), lengths(pages$Aliases))
  )
  # Only what a person would type: no operators, no replacement functions, no hidden helpers.
  found <- found[grepl("^[[:alpha:]][[:alnum:]._]*$", found$name) & !duplicated(found$name), ]
  found[found$name %in% exported(package, folder), ]
}

if (mode == "list") {
  folders <- unlist(lapply(.libPaths(), list.dirs, recursive = FALSE))
  folders <- folders[file.exists(file.path(folders, "Meta", "Rd.rds"))]
  # The first copy of a library is the one that R would load. tcltk needs a desktop to load at all.
  folders <- folders[!duplicated(basename(folders)) & basename(folders) != "tcltk"]
  # One damaged library must not hide the others.
  all <- lapply(folders, function(f) tryCatch(commands_of(f), error = function(e) NULL))
  save_csv(do.call(rbind, all), "list.csv")
  quit()
}

# ---- One command ----

wanted <- readLines("command.txt", encoding = "UTF-8")
package <- wanted[[1L]]
name <- wanted[[2L]]
command <- tryCatch(getExportedValue(package, name), error = function(e) NULL)
if (!is.function(command)) quit()

# The help page as plain text.
flatten <- function(node) {
  tag <- attr(node, "Rd_tag")
  if (is.null(tag)) tag <- ""
  if (tag %in% c("COMMENT", "\\if", "\\ifelse", "\\Sexpr", "\\figure")) return("")
  if (tag %in% c("\\dots", "\\ldots")) return("...")
  if (tag == "\\R") return("R")
  if (tag == "\\item") return(paste0(" ", paste(vapply(node, flatten, ""), collapse = ": "), " "))
  # A formula has a version for paper and often one for text; a link can name its page in an option.
  if (tag %in% c("\\eqn", "\\deqn", "\\href")) return(flatten(node[[length(node)]]))
  if (is.list(node)) return(paste(vapply(node, flatten, ""), collapse = ""))
  paste(as.character(node), collapse = "")
}

help_of_options <- function() {
  folder <- find.package(package)
  pages <- readRDS(file.path(folder, "Meta", "Rd.rds"))
  at <- which(vapply(pages$Aliases, function(a) name %in% a, NA))
  if (length(at) == 0L) return(list())
  key <- sub("\\.[Rr]d$", "", basename(pages$File[[at[[1L]]]]))
  store <- new.env()
  lazyLoad(file.path(folder, "help", package), envir = store, filter = function(n) n == key)
  page <- store[[key]]
  tags <- vapply(page, function(n) paste(attr(n, "Rd_tag"), ""), "")
  found <- list()
  for (section in page[tags == "\\arguments "]) {
    for (item in section) {
      if (!identical(attr(item, "Rd_tag"), "\\item") || length(item) < 2L) next
      about <- one_line(flatten(item[[2L]]))
      for (option in trimws(strsplit(flatten(item[[1L]]), ",")[[1L]])) found[[option]] <- about
    }
  }
  found
}
about <- tryCatch(help_of_options(), error = function(e) list())

quoted <- function(text) {
  found <- regmatches(text, gregexpr("[\"\u201c][[:alnum:]][[:alnum:]._ /-]{0,40}[\"\u201d]", text))[[1L]]
  unique(gsub("[\"\u201c\u201d]", "", found))
}

describe <- function(option, value) {
  # An option without a usual value is an empty symbol, which R refuses to pass around.
  none <- is.symbol(value) && !nzchar(as.character(value))
  text <- if (none) "" else paste(deparse(value, width.cutoff = 500L), collapse = " ")
  strings <- is.call(value) && identical(value[[1L]], quote(c)) && length(value) > 1L &&
    all(vapply(as.list(value)[-1L], is.character, NA))
  negative <- is.call(value) && identical(value[[1L]], quote(`-`)) && length(value) == 2L && is.numeric(value[[2L]])
  kind <- if (none) {
    "none"
  } else if (is.null(value)) {
    "null"
  } else if (is.logical(value) && length(value) == 1L && !is.na(value)) {
    "yes_no"
  } else if ((is.numeric(value) && length(value) == 1L) || negative) {
    "number"
  } else if (is.character(value) && length(value) == 1L) {
    "text"
  } else if (strings) {
    "choice"
  } else {
    "code"
  }
  help <- about[[option]]
  if (is.null(help)) help <- ""
  choices <- if (strings) as.character(as.list(value)[-1L]) else quoted(help)
  if (kind == "text") text <- value
  if (nchar(help) > 700L) help <- paste0(substr(help, 1L, 700L), "...")
  data.frame(name = option, kind = kind, default = text, about = help, choices = paste(choices, collapse = "\n"))
}

options_of <- function(f) {
  if (is.primitive(f)) f <- args(f)
  all <- if (is.null(f)) list() else as.list(formals(f))
  rows <- lapply(names(all), function(n) describe(n, all[[n]]))
  if (length(rows) == 0L) NULL else do.call(rbind, rows)
}

is_generic <- function(f) !is.primitive(f) && "UseMethod" %in% all.names(body(f))
forms <- list()
if (is_generic(command)) {
  # t.test(x, ...) says nothing of use: its options belong to the versions for columns and for formulas.
  method <- function(kind) utils::getS3method(name, kind, optional = TRUE, envir = asNamespace(package))
  columns <- method("default")
  if (is.null(columns)) columns <- method("data.frame")
  if (!is.null(columns)) forms$columns <- options_of(columns)
  if (!is.null(method("formula"))) {
    formula <- options_of(method("formula"))
    # A formula version hands its remaining options on to the version for columns.
    # Pairs cannot be told from a formula, and newer R refuses to try.
    if ("..." %in% formula$name && !is.null(forms$columns)) {
      more <- forms$columns
      more <- more[!(more$name %in% c(formula$name, "paired")) & !(more$kind %in% c("none", "null")), ]
      dots <- formula$name == "..."
      formula <- rbind(formula[!dots, ], more, formula[dots, ])
    }
    forms$formula <- formula
  }
}
if (length(forms) == 0L) forms$only <- options_of(command)
rows <- lapply(names(forms), function(f) if (!is.null(forms[[f]])) cbind(form = f, forms[[f]]))
rows <- do.call(rbind, rows)
if (is.null(rows)) {
  rows <- data.frame(form = "only", name = "", kind = "", default = "", about = "", choices = "")
}
save_csv(rows, "form.csv")
