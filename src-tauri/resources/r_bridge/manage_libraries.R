# Thesis Studio: installs or updates R libraries in the app's own folder, only when the person asks.
#
# Contract with src-tauri/crates/core/src/r_jobs.rs:
#   - Runs as: Rscript --vanilla manage_libraries.R <install|update>, inside a temporary folder.
#   - Reads library.txt (the only folder it writes to), source.txt (the address of CRAN) and packages.txt.
#   - Writes result.csv: status,name,version. Status is installed, failed, unknown, or no_connection.

mode <- commandArgs(trailingOnly = TRUE)[[1L]]
library_dir <- readLines("library.txt", encoding = "UTF-8")
wanted <- readLines("packages.txt", encoding = "UTF-8")
own_r <- .libPaths()
.libPaths(c(library_dir, own_r))
options(
  repos = c(CRAN = readLines("source.txt")), timeout = 600, warn = 1,
  install.packages.compile.from.source = "never"
)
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

available <- tryCatch(utils::available.packages(), error = function(e) NULL)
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
  utils::install.packages(todo, lib = library_dir)
  after <- installed(library_dir)
  changed <- names(after)[!(names(after) %in% names(before)) | after != before[names(after)]]
  for (name in todo) {
    # Asking again for a library that is already the newest is not a failure.
    current <- name %in% names(after) && utils::compareVersion(after[[name]], available[name, "Version"]) >= 0
    if (name %in% changed || current) report("installed", name, after[[name]]) else report("failed", name)
  }
}
finish()
