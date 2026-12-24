# FICTIONAL SECOND ADAPTER — EduWell-2026 (University Advising & Retention)
ew00_smoke <- function() {
  cat("START ew00_smoke synthetic_fixture=TRUE\n")
  cat("BLOCK COHORT_CHECK status=OK\n")
  cat("CHECKPOINT count=1/1 label=ew_smoke\n")
  cat("COMPLETED_STAGE ew00_smoke\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

ew01_descriptives <- function() {
  stop("Disabled in fictional fixture; requires installed R runtime.")
}

ew02_regression <- function(workers = 2L) {
  stop("Disabled in fictional fixture; requires explicit authorization and R runtime.")
}
