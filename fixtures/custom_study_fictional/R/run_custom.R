# FICTIONAL GENERIC ADAPTER R SCRIPT — Custom Health Survey
custom_smoke <- function() {
  cat("START custom_smoke synthetic_fixture=TRUE\n")
  cat("BLOCK STG-00 status=OK\n")
  cat("CHECKPOINT count=1/1 label=custom_smoke\n")
  cat("COMPLETED_STAGE custom_smoke\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

custom_multilevel <- function(workers = 2L) {
  stop("Disabled in fictional fixture; requires approval_multilevel=TRUE and R runtime.")
}
