matches <- function(table, row, column, value) {
  here <- tables[[table]]
  column <- if (grepl("^[0-9]+$", column)) as.integer(column) else match(column, names(here))
  if (is.null(here) || row > nrow(here) || is.na(column) || column > ncol(here)) return(FALSE)
  found <- as.numeric(here[row, column])
  is.finite(found) && abs(found - value) <= max(1e-10, 1e-7 * abs(value))
}
app$same <- mapply(matches, app$table, app$row, app$column, app$value)
cat("\n<<الأرقام التي قارنّاها بالبرنامج: |Numbers compared with the app: >>", nrow(app), "\n", sep = "")
cat("<<منها متطابق: |The same: >>", sum(app$same), "\n", sep = "")
