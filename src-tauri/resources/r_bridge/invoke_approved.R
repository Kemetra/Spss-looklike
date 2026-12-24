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
  "parallel_preflight",
  "run_parallel_mi01",
  "run_parallel_stage",
  "ew00_smoke",
  "ew01_descriptives",
  "ew02_regression"
)
if (!(entrypoint %in% allowed_entrypoints)) {
  stop(paste("Disallowed entrypoint:", entrypoint), call. = FALSE)
}

# Execute strictly allowlisted entrypoint without eval/parse.
if (entrypoint == "parallel_preflight") {
  source("R/run_parallel.R", local = FALSE)
  res <- parallel_preflight()
  cat("COMPLETED_STAGE parallel_preflight\n")
} else if (entrypoint == "run_parallel_mi01") {
  prev <- opts[["previous"]]
  if (is.null(prev) || !nzchar(prev)) {
    stop("Missing --previous checkpoint directory for run_parallel_mi01", call. = FALSE)
  }
  prev_norm <- normalizePath(prev, winslash = "/", mustWork = TRUE)
  source("R/run_parallel.R", local = FALSE)
  res <- run_parallel_mi01(previous = prev_norm, workers = workers)
  cat("ADMISSIBLE_REVIEW_REQUIRED run_parallel_mi01\n")
} else if (entrypoint == "run_parallel_stage") {
  stage <- opts[["stage"]]
  allowed_stages <- c("06", "07", "08", "09")
  if (is.null(stage) || !(stage %in% allowed_stages)) {
    stop(paste("Disallowed stage:", stage), call. = FALSE)
  }
  source("R/run_parallel.R", local = FALSE)
  resume_from <- opts[["resume-from"]]
  if (!is.null(resume_from) && nzchar(resume_from)) {
    if (stage != "06") {
      stop("Resume is only supported for stage 06 in this bridge.", call. = FALSE)
    }
    resume_norm <- normalizePath(resume_from, winslash = "/", mustWork = TRUE)
    res <- run_parallel_stage(stage, workers = workers, resume_from = resume_norm)
  } else {
    res <- run_parallel_stage(stage, workers = workers)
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
}

flush.console()
