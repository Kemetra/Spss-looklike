# Thesis Studio — Static Audited R Bridge (V1)
# Security contract:
#   - Zero eval(parse(...)), zero system()/shell(), zero package install/update.
#   - Dispatches strictly allowlisted entrypoints validated by the Rust core.
#   - Never modifies R/config.R, raw data, frozen manifests, or prior outputs.
#   - Always called via: Rscript --vanilla invoke_approved.R --workspace <dir> --entrypoint <id> --workers <n> [--previous <dir>] [--resume-from <dir>] [--stage <id>]

args <- commandArgs(trailingOnly = TRUE)

parse_kv <- function(argv) {
  out <- list()
  i <- 1L
  while (i <= length(argv)) {
    key <- argv[[i]]
    if (startsWith(key, "--") && i < length(argv)) {
      out[[substring(key, 3L)]] <- argv[[i + 1L]]
      i <- i + 2L
    } else {
      stop(paste("Unexpected argument token:", key), call. = FALSE)
    }
  }
  out
}

opts <- parse_kv(args)
required_keys <- c("workspace", "entrypoint", "workers")
missing_keys <- setdiff(required_keys, names(opts))
if (length(missing_keys) > 0L) {
  stop(paste("Missing required bridge arguments:", paste(missing_keys, collapse = ", ")), call. = FALSE)
}

ws_dir <- normalizePath(opts[["workspace"]], winslash = "/", mustWork = TRUE)
entrypoint <- opts[["entrypoint"]]
workers <- suppressWarnings(as.integer(opts[["workers"]]))
if (is.na(workers) || workers < 1L || workers > 16L) {
  stop("Invalid workers value; must be an integer between 1 and 16.", call. = FALSE)
}

setwd(ws_dir)
cat(sprintf("START entrypoint=%s workers=%d workspace=%s\n", entrypoint, workers, basename(ws_dir)))
flush.console()

allowed_entrypoints <- c(
  "garden_ready",
  "garden_resample",
  "garden_stage",
  "ew00_smoke",
  "ew01_descriptives",
  "ew02_regression",
  "custom_r_entrypoint"
)
if (!(entrypoint %in% allowed_entrypoints)) {
  stop(paste("Disallowed entrypoint:", entrypoint), call. = FALSE)
}

# Execute strictly allowlisted entrypoint without eval/parse.
if (entrypoint == "garden_ready") {
  source("R/run_garden.R", local = FALSE)
  res <- garden_ready()
  cat("COMPLETED_STAGE garden_ready\n")
} else if (entrypoint == "garden_resample") {
  prev <- opts[["previous"]]
  if (is.null(prev) || !nzchar(prev)) {
    stop("Missing --previous checkpoint directory for garden_resample", call. = FALSE)
  }
  prev_norm <- normalizePath(prev, winslash = "/", mustWork = TRUE)
  source("R/run_garden.R", local = FALSE)
  res <- garden_resample(previous = prev_norm, workers = workers)
  cat("ADMISSIBLE_REVIEW_REQUIRED garden_resample\n")
} else if (entrypoint == "garden_stage") {
  stage <- opts[["stage"]]
  allowed_stages <- c("main", "season", "inventory")
  if (is.null(stage) || !(stage %in% allowed_stages)) {
    stop(paste("Disallowed stage:", stage), call. = FALSE)
  }
  source("R/run_garden.R", local = FALSE)
  resume_from <- opts[["resume-from"]]
  if (!is.null(resume_from) && nzchar(resume_from)) {
    if (stage != "main") {
      stop("Resume is only supported for the main stage in this bridge.", call. = FALSE)
    }
    resume_norm <- normalizePath(resume_from, winslash = "/", mustWork = TRUE)
    res <- garden_stage(stage, workers = workers, resume_from = resume_norm)
  } else {
    res <- garden_stage(stage, workers = workers)
  }
  cat(sprintf("ADMISSIBLE_REVIEW_REQUIRED stage_%s\n", stage))
} else if (entrypoint == "ew00_smoke") {
  source("R/run_eduwell.R", local = FALSE)
  res <- ew00_smoke()
  cat("COMPLETED_STAGE ew00_smoke\n")
} else if (entrypoint == "ew01_descriptives") {
  source("R/run_eduwell.R", local = FALSE)
  res <- ew01_descriptives()
  cat("ADMISSIBLE_REVIEW_REQUIRED ew01_descriptives\n")
} else if (entrypoint == "ew02_regression") {
  source("R/run_eduwell.R", local = FALSE)
  res <- ew02_regression(workers = workers)
  cat("ADMISSIBLE_REVIEW_REQUIRED ew02_regression\n")
} else if (entrypoint == "custom_r_entrypoint") {
  script_rel <- opts[["script"]]
  fn_name <- opts[["fn"]]
  if (is.null(script_rel) || !nzchar(script_rel)) {
    stop("Missing --script for custom_r_entrypoint", call. = FALSE)
  }
  script_rel <- gsub("\\\\", "/", script_rel)
  if (!startsWith(script_rel, "R/") || !endsWith(script_rel, ".R") || grepl("\\.\\.", script_rel)) {
    stop(paste("Disallowed custom script path:", script_rel), call. = FALSE)
  }
  if (is.null(fn_name) || !grepl("^[A-Za-z][A-Za-z0-9_]{0,63}$", fn_name)) {
    stop(paste("Disallowed custom function name:", fn_name), call. = FALSE)
  }
  script_norm <- normalizePath(script_rel, winslash = "/", mustWork = TRUE)
  ws_prefix <- paste0(sub("/+$", "", ws_dir), "/")
  if (!startsWith(script_norm, ws_prefix)) {
    stop("Custom script escapes workspace root.", call. = FALSE)
  }
  source(script_norm, local = FALSE)
  fn_obj <- get(fn_name, envir = .GlobalEnv, mode = "function")
  fn_formals <- names(formals(fn_obj))
  if (!is.null(fn_formals) && "workers" %in% fn_formals) {
    res <- do.call(fn_obj, list(workers = workers))
  } else {
    res <- do.call(fn_obj, list())
  }
  cat("ADMISSIBLE_REVIEW_REQUIRED custom_r_entrypoint\n")
}

flush.console()
