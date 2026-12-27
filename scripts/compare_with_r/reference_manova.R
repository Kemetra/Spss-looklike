# Reference values for groups compared on several results at once. Read by reference.R, which holds cc(). The tests of the terms
# come from car::Anova (type 3) with the criteria of the package stats, the mixes from MASS::lda, and each result alone from its
# own lm(). Two tests are in none of these packages and are worked out by hand: Box's (1949), and Johansen's (1980), here in the
# form with contrasts between the groups, where the app goes by the weighted average of all of them.
manova_case <- function(case, results, by, held = NULL) {
  d <- cc(results, by, held); p <- length(results); fixed <- setNames(rep(list(contr.sum), length(by)), by)
  sides <- c(held, paste(by, collapse = "*")); whole <- lm(as.formula(sprintf("cbind(%s)~%s", paste(results, collapse = ","), paste(sides, collapse = "+"))), d, contrasts = fixed)
  cell <- interaction(d[by], drop = TRUE, sep = "|", lex.order = TRUE); n <- table(cell); if (length(by) > 1 && any(table(d[by]) == 0)) stop("empty cell"); if (min(n) < 2) stop("small group"); each <- split(d[results], cell)
  for (l in levels(cell)) for (v in results) put(case, "manova_stats", paste(l, v, sep = "|"), n = n[[l]], mean = mean(each[[l]][[v]]), sd = sd(each[[l]][[v]]))
  criteria <- c(pillai = "Pillai", wilks = "Wilks", hotelling = "HL", roy = "Roy"); eta <- function(f, a, b) f * a / (f * a + b)
  four <- function(H, E, q, v) lapply(criteria, function(k) getFromNamespace(k, "stats")(Re(eigen(solve(E, H), only.values = TRUE)$values), q, v))
  a <- Anova(whole, type = 3); rows <- setdiff(names(a$SSP), "(Intercept)")
  for (t in rows) {
    at <- gsub(":", "|", t); f <- four(a$SSP[[t]], a$SSPE, a$df[[t]], a$error.df)
    for (k in names(f)) { x <- f[[k]]; put(case, "manova_tests", paste(at, k, sep = "|"), value = x[1], f = x[2], df1 = x[3], df2 = x[4], p = pf(x[2], x[3], x[4], lower.tail = FALSE), partial_eta2 = eta(x[2], x[3], x[4])) }
    alone <- lapply(results, function(v) { u <- Anova(lm(reformulate(sides, v), d, contrasts = fixed), type = 3); c(f = u[t, "F value"], df1 = u[t, "Df"], df2 = u["Residuals", "Df"], p = u[t, "Pr(>F)"]) })
    holm <- p.adjust(vapply(alone, `[[`, 0, "p"), "holm")
    for (i in seq_len(p)) { u <- alone[[i]]; put(case, "manova_follow", paste(at, results[i], sep = "|"), u, p_holm = holm[i], partial_eta2 = eta(u[["f"]], u[["df1"]], u[["df2"]]), setNames(ends_of_eta(u[["f"]], u[["df1"]], u[["df2"]]), c("effect_low", "effect_high"))) }
    if (length(sides) == 1 && length(by) == 1) {
      own <- lapply(results, function(v) if (min(tapply(d[[v]], cell, sd)) > 0) oneway.test(reformulate(by, v), d)); holm <- p.adjust(vapply(seq_len(p), function(i) if (is.null(own[[i]])) alone[[i]][["p"]] else own[[i]]$p.value, 0), "holm")
      for (i in seq_len(p)) if (!is.null(own[[i]])) put(case, "manova_follow", paste(at, results[i], sep = "|"), f_welch = own[[i]]$statistic[[1]], df2_welch = own[[i]]$parameter[[2]], p_welch = own[[i]]$p.value)
      if (any(lengths(own) > 0)) for (i in seq_len(p)) put(case, "manova_follow", paste(at, results[i], sep = "|"), p_welch_holm = holm[i])
    }
  }
  left <- residuals(whole); k <- length(n)
  if (max(n) > 2) for (i in seq_len(p)) { l <- anova(lm(abs(left[, i]) ~ cell)); mid <- leveneTest(left[, i], cell, center = median); put(case, "manova_levene", results[i], f = l[1, 4], df1 = l[1, 1], df2 = l[2, 1], p = l[1, 5], f_median = mid[1, 2], p_median = mid[1, 3]) }
  if (min(n) > p) {
    S <- lapply(each, cov); v <- as.vector(n) - 1; pooled <- Reduce(`+`, Map(`*`, S, v)) / sum(v); m <- sum(v) * log(det(pooled)) - sum(v * log(vapply(S, det, 0)))
    c1 <- (sum(1 / v) - 1 / sum(v)) * (2 * p^2 + 3 * p - 1) / (6 * (p + 1) * (k - 1)); c2 <- (sum(1 / v^2) - 1 / sum(v)^2) * (p - 1) * (p + 2) / (6 * (k - 1)); f1 <- p * (p + 1) * (k - 1) / 2; f2 <- (f1 + 2) / abs(c2 - c1^2)
    f <- if (c2 > c1^2) m * (1 - c1 - f1 / f2) / f1 else { b <- f2 / (1 - c1 + 2 / f2); f2 * m / (f1 * (b - m)) }
    if (is.finite(m) && f > 0) put(case, "manova_box", "box", m = m, f = f, df1 = f1, df2 = f2, p = pf(f, f1, f2, lower.tail = FALSE))
  }
  for (h in held) {
    wide <- update(whole, as.formula(paste("~.+", h, ":(", paste(by, collapse = "*"), ")"))); if (wide$df.residual < p || anyNA(coef(wide))) next
    x <- stats:::Pillai(Re(eigen(solve(SSD(wide)$SSD, SSD(whole)$SSD - SSD(wide)$SSD), only.values = TRUE)$values), whole$df.residual - wide$df.residual, wide$df.residual)
    put(case, "manova_slopes", h, value = x[1], f = x[2], df1 = x[3], df2 = x[4], p = pf(x[2], x[3], x[4], lower.tail = FALSE))
  }
  if (length(by) > 1 || length(held)) return(invisible())
  if (min(n) >= 10) {
    M <- unlist(lapply(each, colMeans)); C <- kronecker(cbind(diag(k - 1), -1), diag(p)); S <- matrix(0, k * p, k * p); for (j in 1:k) { i <- (j - 1) * p + 1:p; S[i, i] <- cov(each[[j]]) / n[[j]] }
    inside <- S %*% t(C) %*% solve(C %*% S %*% t(C), C); t2 <- drop(t(C %*% M) %*% solve(C %*% S %*% t(C), C %*% M))
    A <- sum(vapply(1:k, function(j) { Q <- diag(rep(as.numeric(1:k == j), each = p)); X <- inside %*% Q; (sum(diag(X %*% X)) + sum(diag(X))^2) / (n[[j]] - 1) }, 0)) / 2
    f1 <- p * (k - 1); f2 <- f1 * (f1 + 2) / (3 * A); f <- t2 / (f1 + 2 * A - 6 * A / (f1 + 2)); if (f2 >= 2 * f1) put(case, "manova_tests", paste(by, "welch", sep = "|"), f = f, df1 = f1, df2 = f2, p = pf(f, f1, f2, lower.tail = FALSE))
  }
  N <- nrow(d); fit <- lda(as.matrix(d[results]), d[[by]], prior = as.vector(n) / N, tol = 1e-12); s <- ncol(fit$scaling); roots <- fit$svd^2 * (k - 1) / (N - k); score <- predict(fit)$x
  within <- vapply(results, function(v) summary(lm(reformulate(by, v), d))$sigma, 0); r <- cor(residuals(whole), residuals(lm(score ~ d[[by]])))
  for (i in 1:s) {
    rest <- prod(1 / (1 + roots[i:s])); x <- -(N - 1 - (p + k) / 2) * log(rest); df <- (p - i + 1) * (k - i); row <- paste0("function", i); way <- unname(sign(r[which.max(abs(r[, i])), i]))
    put(case, "manova_functions", row, eigenvalue = roots[i], percent = 100 * roots[i] / sum(roots), canonical_r = sqrt(roots[i] / (1 + roots[i])), wilks = rest, chi2 = x, df = df, p = pchisq(x, df, lower.tail = FALSE))
    for (j in seq_len(p)) put(case, "manova_structure", paste(row, results[j], sep = "|"), structure = way * r[[j, i]], coefficient = way * fit$scaling[[j, i]] * within[[j]])
    for (l in levels(cell)) put(case, "manova_centroids", paste(row, l, sep = "|"), centroid = way * mean(score[cell == l, i]))
  }
}
