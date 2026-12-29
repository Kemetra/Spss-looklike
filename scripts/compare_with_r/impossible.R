# Which solutions are impossible? Made-up answers near that border, and what lavaan says of each solution.
#
#   Rscript impossible.R FOLDER [FILES]
#
# Three axes with three items each. Two of the axes go together strongly with the third and weakly with each other, so
# that many solutions end just inside or just outside what is possible. Writes the files and lavaan.csv; impossible.py
# then asks the app about the same files.
suppressMessages(library(lavaan))
args <- commandArgs(TRUE)
folder <- args[[1L]]
files <- if (length(args) > 1L) as.integer(args[[2L]]) else 150L
dir.create(folder, FALSE, TRUE)

smallest <- function(M) {
  has <- diag(M) > 0
  if (sum(has) < 2L) 1 else min(eigen(cov2cor(M[has, has, drop = FALSE]), TRUE, TRUE)$values)
}
ask <- function(file, case, model, d, group = NULL, equal = "") {
  f <- tryCatch(suppressWarnings(cfa(model, d, group = group, group.equal = equal, meanstructure = !is.null(group),
    control = list(rel.tol = 1e-10, iter.max = 5000))), error = function(e) NULL)
  if (is.null(f) || !lavInspect(f, "converged")) return(data.frame(file, case, possible = NA, variance = NA, axes = NA, errors = NA))
  of <- function(what) { x <- lavInspect(f, what); if (is.null(group)) list(x) else x }
  E <- of("theta")
  data.frame(file, case, possible = suppressWarnings(lavaan:::lav_object_post_check(f)),
    variance = min(sapply(of("est"), function(x) min(diag(x$psi))), sapply(E, function(x) min(diag(x)))),
    axes = min(sapply(of("cov.lv"), smallest)), errors = min(sapply(E, smallest)))
}

axes <- "A=~V1+V2+V3\nB=~V4+V5+V6\nC=~V7+V8+V9"
models <- list(measures = axes, all_arrows = paste0(axes, "\nC~A+B"), fewer_arrows = paste0(axes, "\nB~A\nC~B"),
  tied_errors = paste0(axes, "\nV1~~V4\nV4~~V7\nV1~~V7"), axis_of_axes = paste0(axes, "\nG=~A+B+C"))
equal <- list(pattern = "", loadings = "loadings", intercepts = c("loadings", "intercepts"), errors = c("loadings", "intercepts", "residuals"))
all <- NULL
for (s in seq_len(files)) {
  set.seed(s)
  n <- c(60, 90, 150)[s %% 3 + 1]
  r <- c(.85, .7, .9)[(s %/% 3) %% 3 + 1]
  R <- matrix(c(1, r, r, r, 1, 2 * r^2 - .88, r, 2 * r^2 - .88, 1), 3)
  f <- matrix(rnorm(n * 3), n) %*% chol(R + diag(1e-6, 3))
  d <- data.frame(sapply(1:9, function(j) .65 * f[, (j - 1) %/% 3 + 1] + .6 * rnorm(n)))
  if (s %% 2 == 1) {
    z <- rnorm(n)
    for (j in c(1, 4, 7)) d[[j]] <- d[[j]] + .7 * z * c(1, .2, 1)[(j + 2) / 3]
  }
  if (s %% 5 == 0) d[[1]] <- f[, 1] + .15 * rnorm(n)
  d <- round(3 + d, 3)
  names(d) <- paste0("V", 1:9)
  d$V10 <- rep(0:1, length.out = n)
  write.csv(d, file.path(folder, paste0("m", s, ".csv")), row.names = FALSE)
  for (case in names(models)) all <- rbind(all, ask(s, case, models[[case]], d))
  for (step in names(equal)) all <- rbind(all, ask(s, step, axes, d, "V10", equal[[step]]))
}
write.csv(all, file.path(folder, "lavaan.csv"), row.names = FALSE)
print(aggregate(possible ~ case, all, function(x) c(solutions = length(x), impossible = sum(!x))))
