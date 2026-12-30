# FICTIONAL FIXTURE ONLY - stub R entrypoints of the home gardening example
garden_ready <- function() {
  cat("START garden_ready synthetic_fixture=TRUE\n")
  cat("BLOCK KNOWHOW status=OK\n")
  cat("BLOCK SHARING status=OK\n")
  cat("BLOCK CALM status=OK\n")
  cat("CHECKPOINT count=1/1 label=garden_smoke\n")
  cat("COMPLETED_STAGE garden_ready\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

garden_resample <- function(previous, workers = 3L) {
  stop("Disabled in fictional fixture; the repeated samples need a recorded approval and R runtime.")
}

garden_stage <- function(stage, workers = 4L, resume_from = NULL) {
  stop("Disabled in fictional fixture; inferential stages never run during development.")
}
