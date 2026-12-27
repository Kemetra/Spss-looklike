# The parts of five analyses that had no counterpart in reference.R: what a covariance model could gain and its errors for
# answers that are not normal, factors after rotation, who changed in a mixed design, filled answers, and the items and
# averages of a fair comparison. Read by reference.R, whose D, cc(), I, two_axes() and search() it uses.

# --- sem: lavaan. As in AMOS, covariances divide by n and chi-square multiplies by n - 1; lavaan has one of the two for
# both, so what could be added is taken from the model that divides by n, and its chi-square is put on n - 1. The robust
# errors come from estimator MLR.
gaps_cfa <- function() {
  d <- cc(I); model <- paste0(two_axes(d), "\nB~A"); m <- search(model, d); n <- nrow(d)
  g <- suppressWarnings(modindices(m)); g <- g[!is.na(g$mi) & g$mi > 0, ]; std <- function(r) r[["sepc.all"]]
  first <- vapply(strsplit(strsplit(two_axes(d), "\n")[[1]], "=~|\\+"), `[`, "", 2)
  for (r in seq_len(nrow(g))) { x <- g[r, ]; chi <- x$mi * (n - 1) / n
    at <- if (x$op == "~~" && x$lhs %in% I && x$rhs %in% I && x$lhs != x$rhs) paste0("sem_all_errors/", paste(sort(c(x$lhs, x$rhs)), collapse = "|"), "/") else if (x$op == "=~" && !(x$rhs %in% first)) paste0("sem_all_loadings/", x$lhs, "|", x$rhs, "/")
    if (is.null(at)) next
    add("cfa", paste0(at, c("mi", "p", "change", "change_std")), c(chi, pchisq(chi, 1, lower.tail = FALSE), x$epc, std(x)), c(x$mi, pchisq(x$mi, 1, lower.tail = FALSE), NA, NA)) }
  # The same solution, so MLR starts where the search ended.
  r <- suppressWarnings(sem(model, d, estimator = "MLR", start = m)); if (!lavInspect(r, "converged")) return(invisible()); e <- parameterEstimates(r)
  for (i in seq_len(nrow(e))) { x <- e[i, ]; if (is.na(x$se) || x$se <= 0) next; cells <- c(b = x$est, se = x$se, z = x$z, p = x$pvalue)
    if (x$op == "=~") put("cfa", "sem_loadings_robust", paste(x$lhs, x$rhs, sep = "|"), cells)
    if (x$op == "~") put("cfa", "sem_paths_robust", paste(x$rhs, x$lhs, sep = "|"), cells)
    if (x$op == "~~" && x$lhs == x$rhs) put("cfa", if (x$lhs %in% I) "sem_errors_robust" else "sem_axes_robust", x$lhs, cells) }
  f <- fitMeasures(r, c("chisq.scaled", "chisq.scaling.factor", "baseline.chisq.scaling.factor")); put("cfa", "sem_fit_all", "chi2_n", model_scaled = f[[1]]); put("cfa", "sem_fit_all", "scaling", model_scaled = f[[2]], none_scaled = f[[3]])
}

# --- mixed_design: the tests of stats, one by one.
gaps_mixd <- function() {
  v <- c("x1", "x2", "x3"); d <- cc(v, "g3"); l <- levels(d$g3); two <- function(x) combn(x, 2, simplify = FALSE)
  all <- function(table, tests) { h <- p.adjust(vapply(tests, function(t) t$t$p.value, 0), "holm"); for (i in seq_along(tests)) { t <- tests[[i]]$t; put("mixd", table, tests[[i]]$row, diff = if (length(t$estimate) == 2) t$estimate[[1]] - t$estimate[[2]] else t$estimate[[1]], ci_low = t$conf.int[1], ci_high = t$conf.int[2], t = t$statistic[[1]], df = t$parameter[[1]], p = t$p.value, p_holm = h[i]); if (!is.null(tests[[i]]$d)) put("mixd", table, tests[[i]]$row, d = tests[[i]]$d) } }
  at <- function(x, g) x[d$g3 == g]
  all("mixed_gaps", unlist(lapply(v, function(j) lapply(two(l), function(q) list(row = paste(c(j, q), collapse = "|"), t = t.test(at(d[[j]], q[1]), at(d[[j]], q[2]))))), FALSE))
  all("mixed_changes", unlist(lapply(l, function(g) lapply(two(v), function(q) list(row = paste(c(g, q), collapse = "|"), t = t.test(at(d[[q[2]]], g), at(d[[q[1]]], g), paired = TRUE)))), FALSE))
  all("mixed_differences", unlist(lapply(v[-1], function(j) lapply(two(l), function(q) { x <- at(d[[j]] - d$x1, q[1]); y <- at(d[[j]] - d$x1, q[2]); list(row = paste(c("x1", j, q), collapse = "|"), t = t.test(x, y), d = effectsize::cohens_d(x, y)$Cohens_d) })), FALSE))
  for (j in v) { e <- leveneTest(d[[j]], d$g3, center = mean); put("mixd", "mixed_levene", j, f = e[1, 2], df1 = e[1, 1], df2 = e[2, 1], p = e[1, 3]) }
  for (g in l) for (j in v) { x <- at(d[[j]], g); put("mixd", "mixed_stats", paste(g, j, sep = "|"), n = length(x), mean = mean(x), sd = sd(x), ci_low = t.test(x)$conf.int[1], ci_high = t.test(x)$conf.int[2]) }
  m <- lm(cbind(x1, x2, x3) ~ g3, d, contrasts = list(g3 = contr.sum)); a <- summary(Anova(m, idata = data.frame(t = factor(1:3)), idesign = ~t, type = 3), multivariate = FALSE)
  put("mixd", "mixed_mauchly", "mauchly", mauchly_w = a$sphericity.tests["t", 1]); for (r in c(times = "t", times_groups = "g3:t")) { n <- c(t = "times", "g3:t" = "times_groups")[[r]]; put("mixd", "mixed_tests", paste0(n, "_greenhouse_geisser"), epsilon = a$pval.adjustments[r, "GG eps"], p = a$pval.adjustments[r, "Pr(>F[GG])"]); put("mixd", "mixed_tests", paste0(n, "_huynh_feldt"), epsilon = min(1, a$pval.adjustments[r, "HF eps"]), p = a$pval.adjustments[r, "Pr(>F[HF])"]) }
}

# --- fairness: lavaan in four steps. `lead` is the item with a loading of 1.
gaps_fair <- function() {
  d <- cc("g2", I); equal <- list(pattern = "", loadings = "loadings", intercepts = c("loadings", "intercepts"), errors = c("loadings", "intercepts", "residuals"))
  lead <- c(leading(I[1:3], d)[1], leading(I[4:6], d)[1])
  model <- function(a, b) paste0("A=~", paste(c(a, setdiff(I[1:3], a)), collapse = "+"), "\nB=~", paste(c(b, setdiff(I[4:6], b)), collapse = "+"))
  one <- function(step, a = lead[1], b = lead[2]) suppressWarnings(cfa(model(a, b), d, group = "g2", group.label = levels(d$g2), group.equal = equal[[step]]))
  fits <- lapply(setNames(names(equal), names(equal)), one); if (!all(vapply(fits, lavInspect, NA, "converged"))) stop("no solution"); before <- NULL
  for (step in names(fits)) { f <- fitMeasures(fits[[step]], c("chisq", "df", "pvalue", "cfi", "rmsea", "srmr")); put("fair", "fair_steps", step, chi2 = f[[1]], df = f[[2]], p = f[[3]], cfi = f[[4]], rmsea = f[[5]], srmr = f[[6]])
    if (!is.null(before)) { a <- lavTestLRT(fits[[prior]], fits[[step]]); put("fair", "fair_changes", step, chi2 = a[2, "Chisq diff"], df = a[2, "Df diff"], p = a[2, "Pr(>Chisq)"], cfi_change = f[[4]] - before[[4]], rmsea_change = f[[5]] - before[[5]], srmr_change = f[[6]] - before[[6]]) }; before <- f; prior <- step }
  z <- standardizedSolution(fits$pattern); z <- z[z$op == "=~", ]; for (r in seq_len(nrow(z))) put("fair", "fair_loadings", z$rhs[r], setNames(z$est.std[r], levels(d$g2)[z$group[r]]))
  # What frees one item. The item that gives the unit has no equality to free, so the axis then takes its unit from another one.
  for (step in c("loadings", "intercepts")) { found <- vapply(I, function(v) { m <- fits[[step]]; if (step == "loadings" && v %in% lead) { other <- setdiff(if (v %in% I[1:3]) I[1:3] else I[4:6], v)[1]; m <- if (v %in% I[1:3]) one(step, a = other) else one(step, b = other) }
    p <- parTable(m); row <- if (step == "loadings") p$op == "=~" & p$rhs == v else p$op == "~1" & p$lhs == v; label <- p$plabel[row]; eq <- p[p$op == "==", ]; at <- which((eq$lhs %in% label) & (eq$rhs %in% label)); lavTestScore(m, release = at)$uni$X2[1] }, 0)
    p <- pchisq(found, 1, lower.tail = FALSE); h <- p.adjust(p, "holm"); for (v in I) put("fair", paste0("fair_items_", step), v, chi2 = found[[v]], df = 1, p = p[[v]], p_holm = h[[v]]) }
  e <- parameterEstimates(fits$intercepts); a <- e[e$op == "~1" & e$lhs %in% c("A", "B") & e$group == 2, ]; h <- p.adjust(a$pvalue, "holm"); share <- as.numeric(table(d$g2)) / nrow(d)
  for (i in 1:2) { v <- e$est[e$op == "~~" & e$lhs == a$lhs[i] & e$rhs == a$lhs[i]]; put("fair", "fair_means", a$lhs[i], diff = a$est[i], se = a$se[i], z = a$z[i], p = a$pvalue[i], p_holm = h[i], ci_low = a$ci.lower[i], ci_high = a$ci.upper[i], d = a$est[i] / sqrt(sum(share * v))) }
}

# --- find_factors: where GPArotation arrives when it searches to the very top. The app stops oblimin
# when a round gains less than .0001, as SPSS does, so its numbers lie a little beside the top.
gaps_efa <- function() {
  d <- cc(I); R <- cor(d); if (KMO(R)$MSA < .5) return(invisible()); how <- c("varimax", "promax", "oblimin", "none")[s %% 4 + 1]
  h <- 1 - 1 / diag(solve(R)); for (i in 1:250) { Q <- R; diag(Q) <- h; e <- eigen(Q); L <- e$vectors[, 1:2] %*% diag(sqrt(pmax(e$values[1:2], 0))); now <- rowSums(L^2); far <- max(abs(now - h)); h <- now; if (far < .001) break }
  Phi <- diag(2); P <- if (how == "none") L else if (how == "oblimin") { o <- GPArotation::oblimin(L, normalize = TRUE, eps = 1e-10, maxit = 100000); Phi <- o$Phi; unclass(o$loadings) } else { V <- unclass(varimax(L, normalize = TRUE, eps = 1e-15)$loadings); if (how == "varimax") V else { S <- V / sqrt(rowSums(V^2)); Q <- S * abs(S)^3; U <- solve(crossprod(V), crossprod(V, Q)); U <- U %*% diag(1 / sqrt(colSums(U^2))); Z <- solve(crossprod(U)); Phi <- Z / sqrt(tcrossprod(diag(Z))); V %*% U %*% diag(sqrt(diag(Z))) } }
  turn <- ifelse(colSums(P) < 0, -1, 1); P <- P %*% diag(turn); Phi <- Phi * tcrossprod(turn); o <- order(-colSums((P %*% Phi)^2)); P <- P[, o]
  near <- if (how == "oblimin") .005 else NA
  for (i in 1:6) add("efa", paste0("factor_loadings/", I[i], "/factor", 1:2), P[i, ], within = near); if (how %in% c("promax", "oblimin")) add("efa", "factor_correlations/factor1/factor2", Phi[1, 2], within = near)
}

# --- missing_answers: mice fills the gaps with its own draws; Little's test from the averages that lavaan finds.
gaps_miss <- function() {
  v <- c("y", "x1", "x2", "x3"); d <- D[v]; d <- d[rowSums(!is.na(d)) > 0, ]; if (!anyNA(d)) return(invisible()); n <- nrow(d)
  M <- as.data.frame(scale(d)); e <- lavInspect(lavCor(M, missing = "ml", output = "fit", se = "none", em.h1.tol = 1e-12, em.h1.iter.max = 20000), "sampstat"); mu <- e$mean; S <- e$cov * n / (n - 1); kind <- apply(!is.na(d), 1, paste, collapse = " ")
  x <- vapply(split(M, kind), function(g) { o <- !is.na(g[1, ]); q <- colMeans(g[, o, drop = FALSE]) - mu[o]; c(nrow(g) * sum(q * solve(S[o, o, drop = FALSE], q)), sum(o)) }, numeric(2)); put("miss", "little", "little", chi2 = sum(x[1, ]), df = sum(x[2, ]) - 4, p = pchisq(sum(x[1, ]), sum(x[2, ]) - 4, lower.tail = FALSE), patterns = ncol(x))
  k <- 400; q <- mice::mice(d, m = k, method = "norm", maxit = 10, seed = 1, printFlag = FALSE); a <- summary(mice::pool(with(q, lm(y ~ x1 + x2))), conf.int = TRUE); w <- mice::pool(with(q, lm(y ~ x1 + x2)))$pooled
  for (i in 1:3) { r <- c("constant", "x1", "x2")[i]; add("miss", paste("missing_coefficients", r, "b", sep = "/"), a$estimate[i], within = 4 * sqrt(w$b[i] * (1 / 200 + 1 / k))); add("miss", paste("missing_coefficients", r, "se", sep = "/"), a$std.error[i], within = .03 * a$std.error[i]) }
  for (j in v[colSums(is.na(d)) > 0]) { f <- q$imp[[j]]; z <- vapply(f, mean, 0); add("miss", paste("missing_filled", j, "mean_filled", sep = "/"), mean(z), within = 4 * sd(z) * sqrt(1 / 200 + 1 / k)) }
}

gaps <- list(cfa = gaps_cfa, efa = gaps_efa, mixd = gaps_mixd, miss = gaps_miss, fair = gaps_fair)
