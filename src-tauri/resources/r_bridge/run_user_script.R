# Thesis Studio: runs the person's own script (script.R) on their data.
#
# Contract with src-tauri/crates/core/src/r_jobs.rs:
#   - Runs as: Rscript --vanilla run_user_script.R <token>, inside a temporary folder.
#   - Reads library.txt (the app's library folder) and, if a file is open, data.csv (numbers, V1..Vn),
#     columns.csv and labels.csv (names and texts, as data and never as code).
#   - Console output goes to the log as it is. Tables, plots and errors are announced in it by
#     marker lines that carry the token, so the screen can show everything in order.
#   - The script runs in the global environment, inside the folder "files".

local({
  token <- commandArgs(trailingOnly = TRUE)[[1L]]
  root <- normalizePath(getwd(), winslash = "/")
  mark <- function(...) {
    cat("\n\001", token, ":", paste(..., sep = ":"), "\001\n", sep = "")
    flush(stdout())
  }
  utf8 <- function(name) {
    utils::read.csv(name, colClasses = "character", na.strings = character(0), fileEncoding = "UTF-8")
  }

  .libPaths(c(readLines("library.txt", encoding = "UTF-8"), .libPaths()))

  if (file.exists("data.csv")) {
    data <- utils::read.csv("data.csv", colClasses = "numeric", na.strings = "NA")
    columns <- utf8("columns.csv")
    labels <- utf8("labels.csv")
    for (i in seq_along(data)) {
      own <- labels[labels$column == as.character(i), ]
      if (columns$kind[[i]] == "text") {
        data[[i]] <- own$text[match(data[[i]], as.numeric(own$code))]
      } else if (nrow(own) > 0L) {
        attr(data[[i]], "labels") <- stats::setNames(as.numeric(own$code), own$text)
      }
      if (nzchar(columns$description[[i]])) attr(data[[i]], "label") <- columns$description[[i]]
    }
    names(data) <- columns$name
    # Attached rather than assigned, because many scripts begin with rm(list = ls()).
    attach(list(data = data), name = "thesis_studio_data", warn.conflicts = FALSE)
    unlink(c("data.csv", "columns.csv", "labels.csv"))
  }

  # Every device gets its own number, so a script that closes one never overwrites its plots.
  device <- 0L
  page <- 0L
  plot_pattern <- function() file.path(root, "plots", sprintf("plot-%03d-%%03d.png", device))
  open_device <- function(...) {
    device <<- device + 1L
    page <<- 0L
    grDevices::png(plot_pattern(), width = 1600, height = 1100, res = 200)
  }
  new_page <- function() {
    if (grDevices::dev.cur() == 1L) grDevices::dev.new()
    # A script may open a file device of its own.
    if (!identical(attr(.Devices[[grDevices::dev.cur()]], "filepath"), plot_pattern())) return(invisible())
    page <<- page + 1L
    mark("plot", sprintf("plot-%03d-%03d.png", device, page))
  }
  setHook("before.plot.new", function(...) {
    if (grDevices::dev.cur() == 1L) grDevices::dev.new()
    if (graphics::par("page") && !graphics::par("new")) new_page()
  })
  setHook("before.grid.newpage", function(...) new_page())

  options(
    device = open_device, warn = 1, width = 100, repos = c(CRAN = "https://cloud.r-project.org"),
    install.packages.compile.from.source = "never", timeout = 600
  )

  tables <- 0L
  show_value <- function(value) {
    plain <- identical(class(value), "data.frame") || inherits(value, "tbl_df") ||
      (is.matrix(value) && !is.object(value) && !is.list(value))
    if (!plain || nrow(value) == 0L || ncol(value) == 0L) {
      # Objects of newer systems (S4) are shown, not printed.
      if (isS4(value)) methods::show(value) else print(value)
      return(invisible())
    }
    size <- dim(value)
    rows <- seq_len(min(size[[1L]], 200L))
    numbered <- if (is.data.frame(value)) .row_names_info(value) < 0L else is.null(rownames(value))
    row_names <- if (numbered) as.character(rows) else rownames(value)[rows]
    value <- value[rows, seq_len(min(size[[2L]], 50L)), drop = FALSE]
    headings <- colnames(value)
    if (is.null(headings)) headings <- paste0("[,", seq_len(ncol(value)), "]")
    cells <- lapply(seq_len(ncol(value)), function(j) {
      column <- if (is.data.frame(value)) value[[j]] else value[, j]
      if (is.character(column) || is.factor(column)) return(ifelse(is.na(column), "NA", as.character(column)))
      if (is.numeric(column) && !is.object(column)) {
        return(vapply(as.vector(column), function(x) format(x, digits = 7L), ""))
      }
      text <- format(column)
      if (is.null(dim(text))) as.character(text) else apply(text, 1L, paste, collapse = " ")
    })
    out <- as.data.frame(c(list(row_names), cells), stringsAsFactors = FALSE)
    names(out) <- c("", headings)
    tables <<- tables + 1L
    name <- sprintf("table-%d.csv", tables)
    utils::write.csv(out, file.path(root, name), row.names = FALSE, fileEncoding = "UTF-8")
    mark("table", name, size[[1L]], size[[2L]])
  }

  fail <- function(line, e) {
    package <- if (inherits(e, "packageNotFoundError")) e$package else ""
    mark("error", line, package)
    cat(conditionMessage(e), "\n", sep = "")
  }

  finish <- function() {
    while (grDevices::dev.cur() > 1L) grDevices::dev.off()
    ships_with_r <- c("base", "compiler", "datasets", "graphics", "grDevices", "grid", "methods", "parallel",
      "splines", "stats", "stats4", "tcltk", "tools", "utils")
    used <- sort(setdiff(loadedNamespaces(), ships_with_r))
    versions <- vapply(used, function(p) as.character(utils::packageVersion(p)), "")
    writeLines(c(as.character(getRversion()), sprintf("%s %s", used, versions)), file.path(root, "versions.txt"), useBytes = TRUE)
  }
  # Also runs when the script itself calls quit().
  reg.finalizer(environment(), function(e) try(finish(), silent = TRUE), onexit = TRUE)

  code <- readLines("script.R", encoding = "UTF-8", warn = FALSE)
  setwd("files")
  expressions <- tryCatch(parse(text = code, keep.source = TRUE, encoding = "UTF-8"), error = function(e) {
    message <- conditionMessage(e)
    line <- regmatches(message, regexec("^<text>:([0-9]+):", message))[[1L]]
    fail(if (length(line) == 2L) line[[2L]] else "", e)
    NULL
  })
  sources <- attr(expressions, "srcref")
  for (i in seq_along(expressions)) {
    ok <- tryCatch({
      result <- withVisible(eval(expressions[[i]], globalenv()))
      if (result$visible) show_value(result$value)
      TRUE
    }, error = function(e) {
      fail(as.integer(sources[[i]])[[1L]], e)
      FALSE
    })
    if (!ok) break
  }
})
