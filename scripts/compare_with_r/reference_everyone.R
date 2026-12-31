# Reference values for the covariance model that keeps everybody who answered at least one item (FIML). Read by reference.R,
# and by reference_files.R for the files with an axis that is made of axes, both after reference_sem.R, whose models it uses.
#
# lavaan with missing = "fiml" gives the solution, its errors, its tests and everything that follows from both.
# The line that repeats a result of the app is the first one in kept_settled() below.
KEPT_MODELS <- list(kept = SEM_MODELS$cfa, keptw = SEM_MODELS$cfaw, keptt = SEM_MODELS$cfat)

# The means and covariances that fit all answers best come from steps that shrink slowly, so they go on until nothing moves.
kept_steps <- if ("em.h1.tol" %in% names(lavOptions())) list(em.h1.tol = 1e-13, em.h1.iter.max = 20000L) else list(em.h1.args = list(tol = 1e-13, max_iter = 20000L))
# lavaan stops its search a little early. Its own slopes and curvature lead on to the point where nothing changes any more.
kept_settled <- function(words, d) {
  m <- suppressWarnings(do.call("sem", c(list(words, d, missing = "fiml"), kept_steps)))
  if (!lavInspect(m, "converged")) stop("no solution"); x <- as.numeric(coef(m))
  still <- suppressWarnings(do.call("sem", c(list(words, d, missing = "fiml", optim.method = "none", optim.force.converged = TRUE), kept_steps)))
  at <- function(x) suppressWarnings(lavaan(slotOptions = still@Options, slotParTable = still@ParTable, slotSampleStats = still@SampleStats, slotData = still@Data, slotModel = lav_model_set_parameters(still@Model, x)))
  for (round in 1:30) {
    m <- at(x); if (max(abs(coef(m) - x)) > 1e-12) stop("lavaan left the solution")
    step <- -drop(solve(unclass(lavInspect(m, "hessian")), lavInspect(m, "gradient"))); if (max(abs(step)) < 1e-10) return(m); x <- x + step
  }
  stop("the solution of lavaan does not settle")
}
# The measures of fit, beside the model without relationships.
kept_measures <- function(m, d) fitMeasures(m, baseline.model = suppressWarnings(do.call("sem", c(list(paste0(names(d), "~~", names(d), collapse = "\n"), d, missing = "fiml"), kept_steps))))

# `d` the answers of everybody who gave at least one.
kept_case <- function(case, model = KEPT_MODELS[[case]], d = { x <- D[unlist(model$blocks, use.names = FALSE)]; x[rowSums(!is.na(x)) > 0, ] }) {
  items <- names(d); n <- nrow(d); axes <- c(names(model$blocks), names(model$parts)); many <- names(Filter(function(b) length(b) > 1, model$blocks))
  # The arrows get a name, so that lavaan works out the routes and totals with their errors.
  routes <- model$routes; at <- function(from, to) paste(from, to, sep = "_")
  arrows <- unlist(lapply(names(model$causes), function(l) paste0(l, "~", paste0(at(model$causes[[l]], l), "*", model$causes[[l]], collapse = "+"))))
  between <- if (length(routes)) routes[[1]][c(1, 3)]; ways <- vapply(routes, function(r) paste0(at(r[1], r[2]), "*", at(r[2], r[3])), "")
  # Which way round the items of an axis go is seen in the covariances that fit all answers best. These numbers have just those.
  best <- unclass(suppressWarnings(do.call(inspectSampleCov, list(paste0(items, "~~", items, collapse = "\n"), d, missing = "fiml")))$cov)[items, items]
  like <- as.data.frame(MASS::mvrnorm(n, rep(0, length(items)), best, empirical = TRUE))
  direct <- length(routes) > 0 && between[1] %in% model$causes[[between[2]]]
  made <- if (length(routes)) c(paste0("way", seq_along(ways), ":=", ways), paste0("through:=", paste(ways, collapse = "+")), paste0("all:=", paste(c(ways, if (direct) at(between[1], between[2])), collapse = "+")))
  lines <- strsplit(sem_words(model, like), "\n", fixed = TRUE)[[1]]; words <- paste(c(lines[!grepl("^[A-Z]~[^~]", lines)], arrows, made), collapse = "\n")
  m <- kept_settled(words, d); e <- parameterEstimates(m); s <- standardizedSolution(m); f <- kept_measures(m, d); z <- lavInspect(m, "std"); est <- lavInspect(m, "est"); df <- f[["df"]]

  put(case, "sem_test", "model", chi2 = f[["chisq"]], df = df, p = f[["pvalue"]], chi2_df = f[["chisq"]] / df, unknowns = f[["npar"]], n = n)
  for (k in c("cfi", "tli", "rmsea", "srmr", "nfi", "ifi")) put(case, "sem_fit", k, value = f[[k]]); put(case, "sem_fit", "pclose", value = f[["rmsea.pvalue"]])
  put(case, "sem_fit", "aic", value = f[["chisq"]] + 2 * f[["npar"]]); put(case, "sem_fit", "bic", value = f[["chisq"]] + f[["npar"]] * log(n))
  end <- function(q) if (pchisq(f[["chisq"]], df) <= q) 0 else sqrt(uniroot(function(l) pchisq(f[["chisq"]], df, l) - q, c(0, 10 + 10 * f[["chisq"]]), extendInt = "downX", tol = 1e-12)$root / df / n)
  add(case, paste0("sem_fit/rmsea/", c("ci_low", "ci_high")), c(end(.95), end(.05)), f[c("rmsea.ci.lower", "rmsea.ci.upper")])
  put(case, "sem_fit_all", "chi2", model = f[["chisq"]], none = f[["baseline.chisq"]]); put(case, "sem_fit_all", "df", model = df, none = f[["baseline.df"]]); put(case, "sem_fit_all", "p", model = f[["pvalue"]], none = f[["baseline.pvalue"]])
  whole <- sum(complete.cases(d)); for (k in list(list("everyone", n), list("nothing_missing", whole), list("some_missing", n - whole))) put(case, "sem_people", k[[1]], n = k[[2]], percent = 100 * k[[2]] / n)

  one <- function(table, row, x, y, named = "beta") put(case, table, row, b = x$est, if (!is.na(x$se) && x$se > 0) c(se = x$se, z = x$z, p = x$pvalue), setNames(y$est.std, named), std_se = y$se, ci_low = y$ci.lower, ci_high = y$ci.upper)
  for (i in seq_len(nrow(e))) {
    x <- e[i, ]; y <- s[s$lhs == x$lhs & s$op == x$op & s$rhs == x$rhs, ]; pair <- paste(x$lhs, x$rhs, sep = "|"); own <- x$lhs == x$rhs
    if (x$op == "=~" && x$lhs %in% many) one(paste0("sem_loadings@", x$lhs), x$rhs, x, y)
    if (x$op == "=~" && x$lhs %in% names(model$parts)) one(paste0("sem_parts@", x$lhs), x$rhs, x, y)
    if (x$op == "~") { way <- paste(x$rhs, x$lhs, sep = "|"); one("sem_paths", way, x, y); if (length(routes) && !identical(c(x$rhs, x$lhs), between)) one("sem_total", way, x, y) }
    if (x$op == "~~" && own && !is.na(x$se) && x$se > 0) put(case, "sem_variances", x$lhs, b = x$est, se = x$se, z = x$z, p = x$pvalue)
    if (x$op == "~~" && !own) one(if (!x$lhs %in% axes) "sem_errors" else if (x$lhs %in% names(model$causes)) "sem_rests" else "sem_joined", pair, x, y, "r")
    if (grepl("^way", x$lhs)) one("sem_indirect", paste(routes[[as.integer(sub("way", "", x$lhs))]], collapse = "|"), x, y)
    if (x$lhs == "through") one("sem_total_indirect", paste(between, collapse = "|"), x, y)
    if (x$lhs == "all") one("sem_total", paste(between, collapse = "|"), x, y)
  }
  for (l in names(model$causes)) put(case, "sem_r2", l, r2 = 1 - z$psi[l, l])
  for (l in names(model$parts)) { w <- z$beta[model$parts[[l]], l]; if (is.null(w)) w <- z$lambda[model$parts[[l]], l]; put(case, "sem_made", l, parts = length(w), rho_c = sum(w)^2 / (sum(w)^2 + sum(1 - w^2)), ave = mean(w^2)) }

  # The measures. Whether the axes are apart rests on the measures alone, without the arrows.
  loose <- kept_settled(sem_words(model, like, FALSE), d); f <- kept_measures(loose, d); y <- lavInspect(loose, "std"); joined <- lavInspect(loose, "cor.lv")
  if (f[["df"]] < df) put(case, "sem_measurement", "measurement", chi2 = f[["chisq"]], df = f[["df"]], p = f[["pvalue"]], chi2_df = f[["chisq"]] / f[["df"]], cfi = f[["cfi"]], tli = f[["tli"]], rmsea = f[["rmsea"]], srmr = f[["srmr"]])
  # The means and covariances that fit all answers best. semTools takes them for the measures that need no model.
  S <- unclass(lavInspect(m, "sampstat")$cov)[items, items]; G <- unclass(lavInspect(m, "implied")$cov)[items, items]; E <- unclass(est$theta)[items, items]
  for (i in seq_along(many)) {
    l <- many[i]; b <- model$blocks[[l]]; w <- z$lambda[b, l]
    put(case, "sem_quality", l, items = length(b), alpha = suppressMessages(suppressWarnings(psych::alpha(S[b, b], warnings = FALSE)))$total$raw_alpha, rho_c = sum(w)^2 / (sum(w)^2 + sum(z$theta[b, b])), ave = mean(w^2))
    put(case, "fornell_larcker", l, setNames(c(joined[l, many[seq_len(i - 1)]], sqrt(mean(y$lambda[b, l]^2))), many[seq_len(i)]))
  }
  if (length(many) > 1) for (second in c(FALSE, TRUE)) { h <- semTools::htmt(paste(paste0(many, "=~", vapply(model$blocks[many], paste, "", collapse = "+")), collapse = "\n"), sample.cov = S, htmt2 = second); for (q in combn(many, 2, simplify = FALSE)) add(case, paste0(if (second) "htmt2/" else "htmt/", paste(q, collapse = "|"), if (second) "/htmt2" else "/htmt"), h[q[2], q[1]]) }

  # What stands behind it.
  for (v in items) { x <- d[[v]][!is.na(d[[v]])]; put(case, "sem_items_answered", v, n = length(x), missing = n - length(x), percent = 100 * (n - length(x)) / n, mean = mean(x), sd_n = spread_n(x)) }
  whole_square(case, "sem_axes_covariance", lavInspect(m, "cov.lv")[axes, axes]); whole_square(case, "sem_axes_joined", lavInspect(m, "cor.lv")[axes, axes])
  for (t in list(list("sem_errors_covariance", E), list("sem_items_covariance", S), list("sem_items_joined", cov2cor(S)), list("sem_items_given", G), list("sem_items_given_joined", cov2cor(G)), list("sem_left", S - G))) whole_square(case, t[[1]], t[[2]])
  some_people(case, "sem_answers", as.matrix(d))
}
