# Reference values for the covariance model of ordered answers. Read by reference_files.R, whose D and try1() it uses.
#
# lavaan with its estimator WLSMV gives the solution, its errors, its tests and everything that follows from both. The line
# that repeats a result of the app is the one in ordered_at() below, without its last three arguments. semTools gives HTMT.
ORDERED_AXES <- split(names(D), substr(names(D), 1, 1))
ORDERED_WAYS <- list(wlsm = list(arrows = character(), errors = character(), level = .95),
  wlsa = list(arrows = c("B~ab*A", "C~ac*A+bc*B", "through:=ab*bc", "all:=ac+ab*bc"), errors = "a1~~b1", level = .9),
  wlsc = list(arrows = c("B~ab*A", "C~bc*B", "through:=ab*bc", "all:=ab*bc"), errors = character(), level = .95),
  # Two results that no arrow connects. sem() of lavaan joins what is left over of them unless auto.cov.y says no.
  wlsf = list(arrows = c("B~A", "C~A"), errors = c("a2~~a3", "b1~~c1"), level = .95),
  # The same two results with what is left over of them going together.
  wlsr = list(arrows = c("B~A", "C~A", "B~~C"), errors = character(), level = .95))

# lavaan stops its search a little early. So its own slopes and weights lead on to the point where nothing changes any more,
# and everything is read there.
ordered_at <- function(words, d, x = NULL) {
  m <- suppressWarnings(do.call("sem", c(list(words, d, ordered = TRUE, estimator = "WLSMV", auto.cov.lv.x = TRUE, auto.cov.y = FALSE),
    if (!is.null(x)) list(start = x, optim.method = "none", optim.force.converged = TRUE))))
  if (!lavInspect(m, "converged")) stop("no solution"); m
}
# From 0.7-3 on lavaan also counts how its slopes themselves move, and so does the app. An older one is given these errors
# here, from its own slopes, weights and table of second slopes, and works out by itself what follows from them.
ordered_newer <- function(m) {
  if ("information.bread" %in% names(lavOptions())) return(m)
  J <- lavInspect(m, "delta"); W <- lavInspect(m, "wls.v"); W <- if (is.matrix(W)) diag(W) else W; n <- nobs(m)
  bend <- solve(unclass(lavInspect(m, "hessian"))); V <- bend %*% crossprod(J, W * lavInspect(m, "gamma") %*% (W * J)) %*% bend / (n - 1)
  m@vcov$vcov <- V; m@ParTable$se <- lavaan:::lav_model_vcov_se(m@Model, lavpartable = m@ParTable, VCOV = V)
  m
}
ordered_settled <- function(words, d) {
  m <- ordered_at(words, d)
  for (round in 1:30) {
    J <- lavInspect(m, "delta"); W <- lavInspect(m, "wls.v"); W <- if (is.matrix(W)) diag(W) else W
    step <- drop(solve(crossprod(J, W * J), crossprod(J, W * (lavInspect(m, "wls.obs") - lavInspect(m, "wls.est"))))); x <- coef(m) + step
    start <- parTable(m); start$est[start$free > 0] <- x[start$free[start$free > 0]]; m <- ordered_at(words, d, start)
    if (max(abs(coef(m) - x)) > 1e-10) stop("lavaan left the solution"); if (max(abs(step)) < 1e-11) return(ordered_newer(m))
  }
  stop("the solution of lavaan does not settle")
}

ordered <- function(case) {
  way <- ORDERED_WAYS[[case]]; d <- D[complete.cases(D), ]; n <- nrow(d); items <- names(d); axes <- c("A", "B", "C"); names(ORDERED_AXES) <- axes
  words <- function(arrows) paste(c(paste0(axes, "=~", vapply(ORDERED_AXES, function(b) paste(leading(b, d), collapse = "+"), "")), if (arrows) way$arrows, way$errors), collapse = "\n")
  m <- ordered_settled(words(TRUE), d); e <- parameterEstimates(m); s <- standardizedSolution(m, level = way$level); f <- fitMeasures(m); z <- lavInspect(m, "std"); est <- lavInspect(m, "est")

  put(case, "sem_test", "model", chi2 = f[["chisq.scaled"]], df = f[["df.scaled"]], p = f[["pvalue.scaled"]], chi2_df = f[["chisq.scaled"]] / f[["df.scaled"]], unknowns = f[["npar"]], n = n)
  for (k in c("cfi", "tli", "rmsea")) put(case, "sem_fit", k, value = f[[paste0(k, ".scaled")]]); put(case, "sem_fit", "srmr", value = f[["srmr"]]); put(case, "sem_fit", "pclose", value = f[["rmsea.pvalue.scaled"]])
  # Maydeu-Olivares (2017). lavaan lets the interval go below zero. The app gives none where it would mean
  # nothing, in models with a few degrees of freedom. The models here have more, so every file has one.
  left <- lavResiduals(m)$summary; put(case, "sem_fit", "usrmr", value = left["usrmr", "cor"], ci_low = max(left["usrmr.ci.lower", "cor"], 0), ci_high = left["usrmr.ci.upper", "cor"])
  # The ends of RMSEA, solved to the last digit; lavaan stops a little earlier.
  end <- function(q) if (pchisq(f[["chisq.scaled"]], f[["df.scaled"]]) <= q) 0 else sqrt(uniroot(function(l) pchisq(f[["chisq.scaled"]], f[["df.scaled"]], l) - q, c(0, 10 + 10 * f[["chisq.scaled"]]), extendInt = "downX", tol = 1e-12)$root / f[["df.scaled"]] / (n - 1))
  add(case, paste0("sem_fit/rmsea/", c("ci_low", "ci_high")), c(end(.95), end(.05)), f[c("rmsea.ci.lower.scaled", "rmsea.ci.upper.scaled")])
  whole_fit <- function(name, ...) put(case, "sem_fit_all", name, ...)
  whole_fit("chi2", model = f[["chisq"]], model_scaled = f[["chisq.scaled"]], none = f[["baseline.chisq"]], none_scaled = f[["baseline.chisq.scaled"]]); whole_fit("df", model = f[["df"]], model_scaled = f[["df.scaled"]], none = f[["baseline.df"]], none_scaled = f[["baseline.df.scaled"]])
  whole_fit("p", model_scaled = f[["pvalue.scaled"]], none_scaled = f[["baseline.pvalue.scaled"]]); by <- f[["chisq.scaling.factor"]]; by0 <- f[["baseline.chisq.scaling.factor"]]; whole_fit("scaling", model_scaled = by, none_scaled = by0); whole_fit("shift", model_scaled = f[["chisq.scaled"]] - f[["chisq"]] / by, none_scaled = f[["baseline.chisq.scaled"]] - f[["baseline.chisq"]] / by0)

  # Every number of the model, as it is and standardised, with its error and its interval.
  one <- function(table, row, x, y, named = "beta") put(case, table, row, b = x$est, if (x$se > 0) c(se = x$se, z = x$z, p = x$pvalue), setNames(y$est.std, named), std_se = y$se, ci_low = y$ci.lower, ci_high = y$ci.upper)
  for (i in seq_len(nrow(e))) {
    x <- e[i, ]; y <- s[s$lhs == x$lhs & s$op == x$op & s$rhs == x$rhs, ]; pair <- paste(x$lhs, x$rhs, sep = "|")
    if (x$op == "=~") one(paste0("sem_loadings@", x$lhs), x$rhs, x, y)
    if (x$op == "~") { one("sem_paths", paste(x$rhs, x$lhs, sep = "|"), x, y); if ("through" %in% e$lhs && pair != "C|A") one("sem_total", paste(x$rhs, x$lhs, sep = "|"), x, y) }
    if (x$op == "~~" && x$lhs %in% axes) if (x$lhs == x$rhs) put(case, "sem_variances", x$lhs, b = x$est, se = x$se, z = x$z, p = x$pvalue) else one(if (length(way$arrows)) "sem_rests" else "sem_joined", pair, x, y, "r")
    if (x$op == "~~" && x$lhs %in% items && x$lhs != x$rhs) one("sem_errors", pair, x, y, "r")
    if (x$lhs == "through") { one("sem_indirect", "A|B|C", x, y); one("sem_total_indirect", "A|C", x, y) }
    if (x$lhs == "all") one("sem_total", "A|C", x, y)
  }
  if (length(way$arrows)) for (l in c("B", "C")) put(case, "sem_r2", l, r2 = lavInspect(m, "rsquare")[[l]])

  # The measures. Whether the axes are apart rests on the measures alone, without the arrows. With an arrow between every two
  # axes that is the same model; without one of them it has a fit of its own.
  loose <- if (length(way$arrows)) ordered_settled(words(FALSE), d) else m; f <- fitMeasures(loose)
  if (f[["df"]] < fitMeasures(m, "df")) put(case, "sem_measurement", "measurement", chi2 = f[["chisq.scaled"]], df = f[["df.scaled"]], p = f[["pvalue.scaled"]], chi2_df = f[["chisq.scaled"]] / f[["df.scaled"]], cfi = f[["cfi.scaled"]], tli = f[["tli.scaled"]], rmsea = f[["rmsea.scaled"]], srmr = f[["srmr"]])
  between <- lavInspect(loose, "cor.lv"); y <- lavInspect(loose, "std")
  behind <- unclass(lavInspect(m, "sampstat")$cov)[items, items]; given <- unclass(lavInspect(m, "implied")$cov)[items, items]; cuts <- split(e$est[e$op == "|"], factor(e$lhs[e$op == "|"], items))
  # Green & Yang (2009), written out with the two-dimensional normal curve of pbivnorm, for the answers as they are.
  # semTools has the same where the answers go up by one, for axes that no arrow leads to.
  goes <- function(i, j, r) { u <- expand.grid(a = cuts[[i]], b = cuts[[j]]); w <- expand.grid(a = diff(sort(unique(d[[i]]))), b = diff(sort(unique(d[[j]])))); sum(w$a * w$b * ((if (r > 1 - 1e-12) pnorm(pmin(u$a, u$b)) else pbivnorm::pbivnorm(u$a, u$b, r)) - pnorm(u$a) * pnorm(u$b))) }
  its <- if (!length(way$arrows)) tryCatch(suppressMessages(semTools::compRelSEM(m, obs.var = FALSE, ord.scale = TRUE)), error = function(e) NULL)
  for (l in axes) {
    b <- ORDERED_AXES[[l]]; w <- z$lambda[b, l]; q <- expand.grid(i = b, j = b, stringsAsFactors = FALSE); own <- sum(mapply(function(i, j) goes(i, j, z$lambda[i, l] * z$lambda[j, l]), q$i, q$j)); whole <- sum(mapply(function(i, j) goes(i, j, if (i == j) 1 else given[i, j]), q$i, q$j))
    steps <- unlist(lapply(d[b], function(x) diff(sort(unique(x))))); if (!is.null(its) && all(steps == 1) && abs(own / whole - its[[l]]) > 1e-6) stop("this reliability is not that of semTools")
    put(case, "sem_quality", l, items = length(b), alpha = suppressMessages(suppressWarnings(psych::alpha(d[b], warnings = FALSE)))$total$raw_alpha, rho_c = sum(w)^2 / (sum(w)^2 + sum(est$theta[b, b])), rho_sum = own / whole, ave = mean(w^2))
    put(case, "fornell_larcker", l, setNames(c(between[l, axes[seq_len(match(l, axes) - 1)]], sqrt(mean(y$lambda[b, l]^2))), axes[seq_len(match(l, axes))]))
  }
  for (second in c(FALSE, TRUE)) { h <- semTools::htmt(paste(paste0(axes, "=~", vapply(ORDERED_AXES, paste, "", collapse = "+")), collapse = "\n"), d, ordered = items, htmt2 = second); for (q in combn(axes, 2, simplify = FALSE)) add(case, paste0(if (second) "htmt2/" else "htmt/", paste(q, collapse = "|"), if (second) "/htmt2" else "/htmt"), h[q[2], q[1]]) }

  # What stands behind it.
  for (v in items) { at <- e[e$op == "|" & e$lhs == v, ]; seen <- sort(unique(d[[v]])); for (i in seq_len(nrow(at))) put(case, paste0("sem_cuts@", v), seen[i], share = 100 * mean(d[[v]] <= seen[i]), cut = at$est[i], se = at$se[i]) }
  whole_square(case, "sem_axes_covariance", lavInspect(m, "cov.lv")[axes, axes]); whole_square(case, "sem_axes_joined", lavInspect(m, "cor.lv")[axes, axes]); whole_square(case, "sem_behind", behind)
  whole_square(case, "sem_errors_covariance", est$theta[items, items]); whole_square(case, "sem_items_given_joined", given); whole_square(case, "sem_left_joined", behind - given)
  describe(case, "sem_items_seen", as.matrix(d)); some_people(case, "sem_answers", as.matrix(d))
}
