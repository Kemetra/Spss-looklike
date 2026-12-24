# FICTIONAL FIXTURE ONLY — Stub R entrypoints matching V38 adapter contract
parallel_preflight <- function() {
  cat("START parallel_preflight synthetic_fixture=TRUE\n")
  cat("BLOCK JOINT6 status=OK\n")
  cat("BLOCK LSQ5 status=OK\n")
  cat("BLOCK OP1 status=OK\n")
  cat("CHECKPOINT count=1/1 label=preflight_smoke\n")
  cat("COMPLETED_STAGE parallel_preflight\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

run_parallel_mi01 <- function(previous, workers = 3L) {
  stop("Disabled in fictional fixture; real MI01 runs require owner approval and R runtime.")
}

run_parallel_stage <- function(stage, workers = 4L, resume_from = NULL) {
  stop("Disabled in fictional fixture; inferential stages never run during development.")
}
