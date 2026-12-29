# Thesis Studio: installs or updates R libraries in the app's own folder, only when the person asks.
#
# Contract with src-tauri/crates/core/src/r_jobs.rs:
#   - Runs as: Rscript --vanilla manage_libraries.R <install|update>, inside a temporary folder.
#   - Reads library.txt (the only folder it writes to), source.txt (CRAN and its
#     copies, the one to ask first on top) and packages.txt.
#   - Writes result.csv: status,name,version. Status is installed, failed, unknown, or no_connection.

mode <- commandArgs(trailingOnly = TRUE)[[1L]]
library_dir <- readLines("library.txt", encoding = "UTF-8")
wanted <- readLines("packages.txt", encoding = "UTF-8")
own_r <- .libPaths()
.libPaths(c(library_dir, own_r))
options(timeout = 600, warn = 1, install.packages.compile.from.source = "never")
# Ready-made copies only: building a library from source needs tools that people do not have.
if (.Platform$OS.type == "windows") options(pkgType = "binary")

results <- list()
report <- function(status, name = "", version = "") {
  results[[length(results) + 1L]] <<- data.frame(status = status, name = name, version = version)
}
finish <- function() {
  if (length(results) == 0L) report("nothing_to_do")
  utils::write.csv(do.call(rbind, results), "result.csv", row.names = FALSE, fileEncoding = "UTF-8")
  quit(save = "no", status = 0L)
}

# A stopped install leaves its lock behind, which would block the next one.
unlink(Sys.glob(file.path(library_dir, "00LOCK*")), recursive = TRUE)

# CRAN refuses a network for a while when many computers there ask at once, so its copies are asked too.
sources <- readLines("source.txt")
repeat {
  options(repos = c(CRAN = sources[[1L]]))
  available <- tryCatch(utils::available.packages(), error = function(e) NULL)
  if (NROW(available) > 0L || length(sources) == 1L) break
  sources <- sources[-1L]
}
if (is.null(available) || nrow(available) == 0L) {
  report("no_connection")
  finish()
}

installed <- function(folders) {
  found <- utils::installed.packages(folders, noCache = TRUE)[, c("Package", "Version"), drop = FALSE]
  found <- found[!duplicated(found[, "Package"]), , drop = FALSE]
  stats::setNames(found[, "Version"], found[, "Package"])
}
before <- installed(library_dir)

if (mode == "update") {
  # Everything in the app's folder, and the listed libraries that the person has in their own R.
  # A newer version of those goes to the app's folder; their own copy stays as it is.
  everything <- installed(c(library_dir, own_r))
  names_here <- union(names(before), intersect(wanted, names(everything)))
  names_here <- intersect(names_here, rownames(available))
  old <- vapply(names_here, function(p) utils::compareVersion(available[p, "Version"], everything[[p]]) > 0, NA)
  todo <- names_here[old]
} else {
  for (name in setdiff(wanted, rownames(available))) report("unknown", name)
  todo <- intersect(wanted, rownames(available))
}

if (length(todo) > 0L) {
  # Asking again for a library that is already the newest is not a failure.
  is_current <- function(name) name %in% names(after) && utils::compareVersion(after[[name]], available[name, "Version"]) >= 0
  left <- todo
  for (source in sources) {
    options(repos = c(CRAN = source))
    utils::install.packages(left, lib = library_dir)
    after <- installed(library_dir)
    left <- left[!vapply(left, is_current, NA)]
    if (length(left) == 0L) break
  }
  changed <- names(after)[!(names(after) %in% names(before)) | after != before[names(after)]]
  for (name in todo) {
    if (name %in% changed || is_current(name)) report("installed", name, after[[name]]) else report("failed", name)
  }
}
finish()
