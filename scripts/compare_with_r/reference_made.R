# Reference values for a model with an axis that is made of other axes. Read by reference_files.R.
#
# lavaan has it as a factor whose indicators are factors. What the parts say together (rho_C and AVE) is by hand from
# their standardised loadings, and the measures alone are the same axes without H, all of them correlated.
made <- function() {
  suppressPackageStartupMessages(library(lavaan)); has <- function(axis) names(D)[substr(names(D), 1, 1) == axis]
  parts <- unique(substr(names(D), 1, 1)); outer <- c("x", "y"); parts <- setdiff(parts, outer)
  with_items <- function(axes) paste(vapply(axes, function(a) paste(toupper(a), "=~", paste(has(a), collapse = "+")), ""), collapse = "\n"); top <- paste("H =~", paste(toupper(parts), collapse = "+"))
  one <- function(case, axes, arrows) {
    d <- D[complete.cases(D[unlist(lapply(axes, has))]), unlist(lapply(axes, has))]; n <- nrow(d)
    # lavaan's usual search leaves the fifth digit open; this one goes on to the end.
    fit <- function(model) sem(model, d, likelihood = "wishart", optim.method = "BFGS", control = list(reltol = 1e-16, maxit = 5000))
    m <- fit(paste(c(with_items(axes), top, arrows), collapse = "\n")); free <- fit(with_items(axes)); f <- fitMeasures(m); g <- fitMeasures(free); e <- parameterEstimates(m, rsquare = TRUE); s <- standardizedSolution(m)
    put(case, "sem_test", "model", chi2 = f[["chisq"]], df = f[["df"]], p = f[["pvalue"]], n = nrow(d)); for (k in c("cfi", "tli", "rmsea", "srmr", "nfi", "ifi", "gfi", "agfi")) put(case, "sem_fit", k, value = f[[k]])
    if (g[["df"]] < f[["df"]]) put(case, "sem_measurement", "measurement", chi2 = g[["chisq"]], df = g[["df"]], p = g[["pvalue"]], cfi = g[["cfi"]], tli = g[["tli"]], rmsea = g[["rmsea"]], srmr = g[["srmr"]])
    line <- function(table, row, i, name) { put(case, table, row, setNames(s$est.std[i], name), b = e$est[i]); if (e$se[i] > 0) put(case, table, row, se = e$se[i], z = e$z[i], p = e$pvalue[i]) }
    for (i in which(e$op == "=~")) line(if (e$lhs[i] == "H") "sem_parts" else "sem_loadings", e$rhs[i], i, "beta")
    for (i in which(e$op == "~")) line("sem_paths", paste(e$rhs[i], e$lhs[i], sep = "|"), i, "beta")
    for (i in which(e$op == "~~" & e$lhs == e$rhs)) { add(case, paste("sem_variances", e$lhs[i], "b", sep = "/"), e$est[i] * (n - 1) / n, e$est[i]); add(case, paste("sem_variances", e$lhs[i], "se", sep = "/"), e$se[i] * (n - 1) / n, e$se[i]) }
    for (i in which(e$op == "r2" & e$lhs %in% c("H", "Y"))) put(case, "sem_r2", e$lhs[i], r2 = e$est[i])
    l <- s$est.std[s$op == "=~" & s$lhs == "H"]; put(case, "sem_made", "H", parts = length(l), rho_c = sum(l)^2 / (sum(l)^2 + sum(1 - l^2)), ave = mean(l^2))
  }
  if (length(parts) > 2) try1("made", one("made", parts, NULL)); try1("madeway", one("madeway", c(parts, outer), c("H ~ X", if (number %% 2) "Y ~ H + X" else "Y ~ H")))
}
