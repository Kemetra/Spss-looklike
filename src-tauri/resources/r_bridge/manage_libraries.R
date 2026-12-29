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
options(warn = 1, install.packages.compile.from.source = "never")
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
# A list is short, so a site that stays silent does not hold the next one up for long. A library can be large.
options(timeout = 60)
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
  # A ready-made library is unpacked also when one that it needs did not come. What is needed to run is asked of the
  # libraries that are here: the list of CRAN is about its newest versions, and names what only building one takes.
  is_whole <- function(name) {
    here <- utils::installed.packages(c(library_dir, own_r), noCache = TRUE)
    here <- here[!duplicated(here[, "Package"]), , drop = FALSE]
    all(tools::package_dependencies(name, here, c("Depends", "Imports"), recursive = TRUE)[[1L]] %in% rownames(here))
  }
  left <- todo
  for (source in sources) {
    options(repos = c(CRAN = source), timeout = 60)
    offered <- tryCatch(utils::available.packages(), error = function(e) available[0L, , drop = FALSE])
    # A copy can be behind. It never puts an older version in the place of a newer one.
    have <- installed(if (mode == "update") c(library_dir, own_r) else library_dir)
    good <- function(name) {
      if (!(name %in% rownames(offered))) return(FALSE)
      if (!(name %in% names(have))) return(TRUE)
      step <- utils::compareVersion(offered[name, "Version"], have[[name]])
      if (mode == "update" && is_whole(name)) step > 0 else step >= 0
    }
    now <- left[vapply(left, good, NA)]
    options(timeout = 600)
    if (length(now) > 0L) utils::install.packages(now, lib = library_dir)
    after <- installed(library_dir)
    left <- left[!vapply(left, function(name) is_current(name) && is_whole(name), NA)]
    if (length(left) == 0L) break
  }
  changed <- names(after)[!(names(after) %in% names(before)) | after != before[names(after)]]
  for (name in todo) {
    if ((name %in% changed || is_current(name)) && is_whole(name)) report("installed", name, after[[name]]) else report("failed", name)
  }
}
finish()
