options(digits = 5, width = 110)
tables <- list()
result <- function(id, title, table) {
  table <- as.data.frame(table)
  cat("\n", title, "\n", sep = "")
  print(table)
  tables[[id]] <<- table
}
