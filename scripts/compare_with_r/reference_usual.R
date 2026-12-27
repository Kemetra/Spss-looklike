# Reference values for the tables that nearly every thesis prints: every test, interval and effect size of the usual
# comparisons, relationships and regressions. Read by reference.R after the first values of the same analyses.

ends <- function(b, se, df) b + c(-1, 1) * qt(.975, df) * se
of_groups <- function(case, y, g, ranks = FALSE, wide = !ranks) for (l in levels(g)) { x <- y[g == l]; if (ranks) put(case, "group_ranks", l, n = length(x), median = median(x), mean_rank = mean(rank(y)[g == l]), sum_ranks = sum(rank(y)[g == l])) else put(case, "group_stats", l, n = length(x), mean = mean(x), sd = sd(x), se = sd(x) / sqrt(length(x))) }
two_of_levels <- function(g) lapply(combn(levels(g), 2, simplify = FALSE), function(x) list(row = paste(x, collapse = "|"), a = x[1], b = x[2]))
holm <- function(p) p.adjust(p, "holm"); bonf <- function(p) p.adjust(p, "bonferroni")

usual_t <- function() {
  d <- cc("y", "g2"); of_groups("t", d$y, d$g2); l <- leveneTest(y ~ g2, d, center = mean); put("t", "levene", "levene", f = l[1, 2], df1 = l[1, 1], df2 = l[2, 1], p = l[1, 3])
  for (row in c("welch", "equal")) { w <- t.test(y ~ g2, d, var.equal = row == "equal"); put("t", "t_test", row, t = w$statistic[[1]], df = w$parameter[[1]], p = w$p.value, diff = w$estimate[[1]] - w$estimate[[2]], se_diff = w$stderr, ci_low = w$conf.int[1], ci_high = w$conf.int[2]) }
  z <- effectsize::cohens_d(y ~ g2, data = d, pooled_sd = TRUE); put("t", "effect_size", "cohen_d", value = z$Cohens_d); put_ends("t", "effect_size/cohen_d/ci_", ends_of_d(w$statistic[[1]], w$parameter[[1]], sqrt(sum(1 / table(d$g2)))), z)
}
usual_aov <- function() {
  d <- cc("y", "g3"); of_groups("aov", d$y, d$g3); k <- nlevels(d$g3); m <- aov(y ~ g3, d); a <- summary(m)[[1]]
  put("aov", "anova", "between", ss = a[1, 2], df = a[1, 1], ms = a[1, 3], f = a[1, 4], p = a[1, 5]); put("aov", "anova", "within", ss = a[2, 2], df = a[2, 1], ms = a[2, 3]); put("aov", "anova", "total", ss = sum(a[, 2]), df = sum(a[, 1]))
  z <- effectsize::eta_squared(m, ci = .95, alternative = "two.sided", verbose = FALSE); put("aov", "effect_size", "eta_squared", value = z$Eta2)
  far <- ends_of_f(a[1, 4], a[1, 1], a[2, 1]); put_ends("aov", "effect_size/eta_squared/ci_", far / (far + nrow(d)), z)
  M <- tapply(d$y, d$g3, mean); V <- tapply(d$y, d$g3, var) / table(d$g3); tk <- TukeyHSD(m)$g3
  for (two in two_of_levels(d$g3)) { a1 <- two$a; b1 <- two$b; gap <- M[[a1]] - M[[b1]]; t <- tk[paste(b1, a1, sep = "-"), ]; se <- sqrt(a[2, 3] * (1 / sum(d$g3 == a1) + 1 / sum(d$g3 == b1)))
    put("aov", "tukey", two$row, diff = -t[["diff"]], se_diff = se, p = t[["p adj"]], ci_low = -t[["upr"]], ci_high = -t[["lwr"]])
    f <- sqrt((k - 1) * qf(.95, k - 1, a[2, 1])); put("aov", "scheffe", two$row, diff = gap, p = pf((gap / se)^2 / (k - 1), k - 1, a[2, 1], lower.tail = FALSE), ci_low = gap - f * se, ci_high = gap + f * se)
    if (min(V[[a1]], V[[b1]]) > 0) { se <- sqrt(V[[a1]] + V[[b1]]); df <- se^4 / sum(c(V[[a1]], V[[b1]])^2 / (table(d$g3)[c(a1, b1)] - 1)); q <- qtukey(.95, k, df) / sqrt(2) * se; put("aov", "games_howell", two$row, diff = gap, se_diff = se, p = ptukey(abs(gap) / se * sqrt(2), k, df, lower.tail = FALSE), ci_low = gap - q, ci_high = gap + q) } }
}
usual_mw <- function() {
  d <- cc("i1", "g2"); of_groups("mw", d$i1, d$g2, TRUE); w <- wilcox.test(i1 ~ g2, d, exact = FALSE, correct = FALSE); n <- table(d$g2); test <- function(how) coin::wilcox_test(i1 ~ g2, d, distribution = how)
  put("mw", "mann_whitney", "mann_whitney", u = min(w$statistic, prod(n) - w$statistic), z = -abs(as.numeric(coin::statistic(test("asymptotic")))), p = w$p.value); put("mw", "effect_size", "rank_biserial", value = effectsize::rank_biserial(i1 ~ g2, data = d, ci = NULL)$r_rank_biserial); two <- split(d$i1, d$g2); put_low_high("mw", "effect_size", "rank_biserial", ends_of_two(two[[1]], two[[2]]))
  if (min(n) <= 50 && sum(n) <= 50) put("mw", "mann_whitney", "mann_whitney", p_exact = as.numeric(coin::pvalue(test("exact"))))
}
usual_kw <- function() {
  d <- cc("i1", "g3"); of_groups("kw", d$i1, d$g3, TRUE); w <- kruskal.test(i1 ~ g3, d); put("kw", "kruskal", "kruskal", h = w$statistic[[1]], df = w$parameter[[1]], p = w$p.value); put("kw", "effect_size", "epsilon_squared", value = effectsize::rank_epsilon_squared(i1 ~ g3, data = d, ci = NULL)$rank_epsilon_squared); a <- anova(lm(rank(i1) ~ g3, d)); put_low_high("kw", "effect_size", "epsilon_squared", ends_of_eta(a[1, 4], a[1, 1], a[2, 1]))
  n <- nrow(d); r <- rank(d$i1); s <- table(d$i1); S2 <- n * (n + 1) / 12 - sum(s^3 - s) / (12 * (n - 1)); all <- two_of_levels(d$g3); R <- tapply(r, d$g3, mean); size <- table(d$g3)
  gap <- vapply(all, function(x) R[[x$a]] - R[[x$b]], 0); z <- gap / vapply(all, function(x) sqrt(S2 * (1 / size[[x$a]] + 1 / size[[x$b]])), 0); p <- 2 * pnorm(-abs(z)); for (i in seq_along(all)) put("kw", "dunn", all[[i]]$row, rank_diff = gap[i], z = z[i], p = p[i], p_holm = holm(p)[i], p_bonferroni = bonf(p)[i])
}
usual_chi <- function() for (case in c("chi", "chi2")) {
  d <- if (case == "chi") cc("o", "g3") else cc("b", "g2"); T <- table(d); w <- chisq.test(T, correct = FALSE); n <- sum(T)
  for (i in rownames(T)) { for (j in colnames(T)) put(case, "crosstab", i, setNames(c(T[i, j], 100 * prop.table(T, 1)[i, j]), paste0(c("count|", "percent|"), j))); put(case, "expected_counts", i, w$expected[i, ]); put(case, "crosstab", i, n = sum(T[i, ])); if (case == "chi") put(case, "residuals", i, w$stdres[i, ]) }
  put(case, "chi_square", "pearson_chi2", chi2 = w$statistic[[1]], df = w$parameter[[1]], p = w$p.value); put(case, "effect_size", "cramer_v", value = effectsize::cramers_v(T, adjust = FALSE, ci = NULL)$Cramers_v); z <- effectsize::cramers_v(T, adjust = FALSE, ci = .95, alternative = "two.sided"); far <- pmin(1, sqrt(ends_of_chi(w$statistic[[1]], w$parameter[[1]]) / (n * (min(dim(T)) - 1)))); put_ends(case, "effect_size/cramer_v/ci_", if (far[2] == 0) c(NA, NA) else c(far[1], max(far[2], z$Cramers_v)), z)
  if (all(dim(T) == 2)) { y <- suppressWarnings(chisq.test(T)); put(case, "chi_square", "continuity", chi2 = y$statistic[[1]], df = 1, p = y$p.value); x <- w$statistic[[1]] * (n - 1) / n; put(case, "chi_square", "n_minus_1", chi2 = x, df = 1, p = pchisq(x, 1, lower.tail = FALSE)); put(case, "chi_square", "fisher", p = fisher.test(T)$p.value)
    # Newcombe's interval from the two intervals of Wilson.
    s <- T[, 2]; N <- rowSums(T); ci <- lapply(1:2, function(i) prop.test(s[i], N[i], correct = FALSE)$conf.int); q <- s / N; gap <- q[[1]] - q[[2]]
    put(case, paste0("share_difference@", colnames(T)[2]), paste(rownames(T), collapse = "|"), first_percent = 100 * q[[1]], second_percent = 100 * q[[2]], diff_percent = 100 * gap, ci_low_percent = 100 * (gap - sqrt((q[[1]] - ci[[1]][1])^2 + (ci[[2]][2] - q[[2]])^2)), ci_high_percent = 100 * (gap + sqrt((ci[[1]][2] - q[[1]])^2 + (q[[2]] - ci[[2]][1])^2))) }
}
usual_related <- function() for (case in c("pear", "spear", "kend")) {
  v <- list(pear = c("y", "x1", "x2"), spear = c("i1", "i2", "y"), kend = c("i1", "y", "x2"))[[case]]; d <- if (case == "spear") cc(v) else D[v]; how <- c(pear = "pearson", spear = "spearman", kend = "kendall")[[case]]
  for (x in v) put(case, "correlation_descriptives", x, n = sum(!is.na(d[[x]])), mean = mean(d[[x]], na.rm = TRUE), sd = sd(d[[x]], na.rm = TRUE)); C <- cor(d, use = "pairwise", method = how); for (x in v) put(case, "correlation_matrix", x, C[x, ])
  all <- combn(v, 2, simplify = FALSE); one <- lapply(all, function(x) { e <- d[complete.cases(d[x]), x]; r <- cor(e[[1]], e[[2]], method = how); n <- nrow(e); w <- if (case == "spear") cor.test(rank(e[[1]]), rank(e[[2]])) else cor.test(e[[1]], e[[2]], method = how, exact = FALSE)
    # Bonett and Wright (2000) for the ranks, Fieller and others (1957) for Kendall's tau.
    ci <- if (case == "pear") w$conf.int else tanh(atanh(r) + c(-1, 1) * qnorm(.975) * if (case == "spear") sqrt((1 + r^2 / 2) / (n - 3)) else sqrt(.437 / (n - 4))); c(r = r, n = n, p = w$p.value, ci_low = ci[1], ci_high = ci[2]) }); p <- vapply(one, `[[`, 0, "p")
  for (i in seq_along(all)) put(case, "correlation_pairs", paste(all[[i]], collapse = "|"), one[[i]], p_holm = holm(p)[i])
}

# The rows of a model as the app names them: the constant, a number by its name, a group by its name alone.
plain_name <- function(m) { n <- names(coef(m)); for (v in names(m$xlevels)) n <- sub(paste0("^", v), "", n); sub("\\(Intercept\\)", "constant", n) }
model_rows <- function(case, table, m, V = vcov(m), prefix = "", names = plain_name(m), beta = FALSE, more = TRUE) {
  b <- coef(m); se <- sqrt(diag(V)); df <- m$df.residual; X <- model.matrix(m); y <- model.response(model.frame(m)); W <- if (length(b) > 2) 1 / (1 - vapply(2:length(b), function(j) summary(lm(X[, j] ~ X[, -c(1, j)]))$r.squared, 0)) else 1
  for (i in seq_along(b)) { ci <- ends(b[[i]], se[[i]], df); row <- paste0(prefix, names[i]); put(case, table, row, b = b[[i]], se = se[[i]], t = b[[i]] / se[[i]], p = 2 * pt(-abs(b[[i]] / se[[i]]), df), ci_low = ci[1], ci_high = ci[2])
    if (i > 1 && beta) put(case, table, row, beta = b[[i]] * sd(X[, i]) / sd(y)); if (i > 1 && beta && more) put(case, table, row, vif = W[i - 1]) }
}
model_line <- function(case, table, row, m, V = vcov(m), long = TRUE) { a <- summary(m); h <- linearHypothesis(m, names(coef(m))[-1], vcov. = V); put(case, table, row, f = h$F[2], df1 = h$Df[2], df2 = m$df.residual, p = h$`Pr(>F)`[2]); if (long) put(case, table, row, r2 = a$r.squared) }
shares <- function(case, table, m, V) for (v in attr(terms(m), "term.labels")) {
  own <- names(coef(m))[attr(model.matrix(m), "assign") == match(v, attr(terms(m), "term.labels"))]; h <- linearHypothesis(m, own, vcov. = V); less <- lm(reformulate(c("1", setdiff(attr(terms(m), "term.labels"), v)), "y"), model.frame(m)); alone <- summary(m)$r.squared - summary(less)$r.squared
  put(case, table, v, f = h$F[2], df1 = h$Df[2], df2 = m$df.residual, p = h$`Pr(>F)`[2], r2_alone = alone); g <- if (length(attr(terms(m), "term.labels")) > 1) vif(m); if (!is.null(g)) put(case, table, v, vif = if (is.matrix(g)) g[v, 3]^2 else g[[v]])
  if (length(own) == 1) { t <- coef(m)[[own]] / sqrt(vcov(m)[own, own]); put(case, table, v, r_alone = cor(model.response(model.frame(m)), model.matrix(m)[, own]), r_partial = t / sqrt(t^2 + m$df.residual), r_part = sign(t) * sqrt(alone)) }
}
usual_regression <- function() for (case in c("reg", "hc3")) {
  m <- if (case == "reg") lm(y ~ x1 + x2 + g3, cc("y", "x1", "x2", "g3")) else lm(y ~ x1 + g2 + x3 + g3, cc("y", "x1", "g2", "x3", "g3")); V <- if (case == "reg") vcov(m) else hc3(m); if (anyNA(V) || any(!is.finite(V))) next; a <- summary(m); n <- nobs(m)
  put(case, "model", "model", r = sqrt(a$r.squared), r2 = a$r.squared, adj_r2 = a$adj.r.squared, see = a$sigma, n = n); model_rows(case, "coefficients", m, V, beta = TRUE); shares(case, "factor_shares", m, V)
  e <- anova(lm(y ~ 1, model.frame(m)), m); put(case, "anova", "regression", ss = e[2, 4], df = e[2, 3], ms = e[2, 4] / e[2, 3], f = e[2, 5], p = e[2, 6]); put(case, "anova", "residual", ss = e[2, 2], df = e[2, 1], ms = e[2, 2] / e[2, 1]); put(case, "anova", "total", ss = e[1, 2], df = e[1, 1]); if (case == "hc3") model_line(case, "robust_test", "regression", m, V, FALSE)
}
usual_alpha <- function() {
  d <- cc(I); a <- suppressMessages(psych::alpha(d, warnings = FALSE)); f <- psych::alpha.ci(a$total$raw_alpha, nrow(d), 6, digits = 12); f <- 1 - (1 - a$total$raw_alpha) * qf(c(.975, .025), nrow(d) - 1, (nrow(d) - 1) * 5); put("alpha", "reliability", "scale", ci_low = f[1], ci_high = f[2], items = 6)
  for (v in I) { rest <- rowSums(d[setdiff(I, v)]); put("alpha", "items", v, n = nrow(d), mean = mean(d[[v]]), sd = sd(d[[v]]), scale_mean = mean(rest), scale_var = var(rest)) }
}
usual_known <- function() { p <- vapply(c("y", "x1"), function(v) t.test(D[[v]], mu = 9)$p.value, 0); for (v in names(p)) {
  x <- D[[v]][!is.na(D[[v]])]; w <- t.test(x, mu = 9); z <- effectsize::cohens_d(x, mu = 9); put("known", "known_stats", v, n = length(x), mean = mean(x), sd = sd(x), se_mean = w$stderr)
  put("known", "known_tests", v, diff = mean(x) - 9, ci_high = w$conf.int[2] - 9, df = w$parameter[[1]], p = w$p.value, p_holm = holm(p)[[v]], cohen_d = z$Cohens_d); put_ends("known", paste0("known_tests/", v, "/effect_"), ends_of_d(w$statistic[[1]], length(x) - 1, 1 / sqrt(length(x))), z) } }
usual_outcomes <- function() for (v in c("y", "x1", "x2")) { d <- cc(v, "g2"); w <- t.test(d[[v]] ~ d$g2); z <- effectsize::cohens_d(d[[v]], d$g2, pooled_sd = TRUE); for (l in levels(d$g2)) { x <- d[[v]][d$g2 == l]; put("outc", "outcome_groups", v, setNames(c(length(x), mean(x), sd(x)), paste0(c("n|", "mean|", "sd|"), l))) }
  put("outc", "outcome_tests", v, diff = -diff(w$estimate)[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], df = w$parameter[[1]], p = w$p.value, cohen_d = z$Cohens_d); w <- t.test(d[[v]] ~ d$g2, var.equal = TRUE); put_ends("outc", paste0("outcome_tests/", v, "/effect_"), ends_of_d(w$statistic[[1]], w$parameter[[1]], sqrt(sum(1 / table(d$g2)))), z) }
usual_shape <- function() { x <- D$y[!is.na(D$y)]; n <- length(x); s <- sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3))); put("desc", "descriptives", "y", n = n, missing = sum(is.na(D$y)), median = median(x), min = min(x), max = max(x)); put("desc", "shape", "y", se_skewness = s, se_kurtosis = 2 * s * sqrt((n^2 - 1) / ((n - 3) * (n + 5)))); put("desc", "normality", "y", shapiro_p = shapiro.test(x)$p.value) }

# car::Anova gives the tests, emmeans the adjusted averages and their differences.
usual_factorial <- function() for (case in c("two", "anc")) {
  d <- if (case == "two") cc("y", "g3", "g2") else cc("y", "g3", "x1", "x2"); if (case == "two" && any(table(d$g3, d$g2) == 0)) next
  m <- if (case == "two") lm(y ~ g3 * g2, d, contrasts = list(g3 = contr.sum, g2 = contr.sum)) else lm(y ~ g3 + x1 + x2, d, contrasts = list(g3 = contr.sum)); V <- if (case == "anc" && s %% 2) hc3(m) else vcov(m); a <- Anova(m, type = 3); robust <- Anova(m, type = 3, vcov. = V)
  put(case, "factorial_fit", "model", r2 = summary(m)$r.squared, adj_r2 = summary(m)$adj.r.squared); df <- m$df.residual
  for (v in setdiff(rownames(a), "Residuals")) {
    row <- switch(v, `(Intercept)` = "intercept", `g3:g2` = "g3|g2", v); put(case, "between_effects", row, df = a[v, 2], f = robust[v, "F"], p = robust[v, "Pr(>F)"])
    if (identical(V, vcov(m))) put(case, "between_effects", row, ss = a[v, 1], ms = a[v, 1] / a[v, 2], partial_eta2 = a[v, 1] / (a[v, 1] + deviance(m)), setNames(ends_of_eta(a[v, "F value"], a[v, 2], df), c("effect_low", "effect_high")))
  }
  g <- if (case == "two") interaction(d$g3, d$g2) else d$g3; e <- if (case == "two") d$y else resid(m); l <- if (case == "two") leveneTest(d$y, g, center = mean) else { u <- abs(e); x <- anova(lm(u ~ g)); data.frame(x[, 1], x[, 4], x[, 5]) }; if (all(table(g) > 1)) put(case, "factorial_levene", "levene", f = l[1, 2], df1 = l[1, 1], df2 = l[2, 1], p = l[1, 3])
  of <- function(v) { e <- emmeans::emmeans(m, v, vcov. = V); w <- summary(e, infer = TRUE); for (i in seq_len(nrow(w))) put(case, "adjusted_means", as.character(w[[v]][i]), ci_low = w$lower.CL[i], ci_high = w$upper.CL[i]); x <- summary(pairs(e), infer = TRUE, adjust = "none"); q <- x$p.value
    for (i in seq_len(nrow(x))) put(case, "adjusted_pairs", gsub(" - ", "|", gsub("[()]", "", x$contrast[i])), diff = x$estimate[i], se_diff = x$SE[i], p = q[i], ci_low = x$lower.CL[i], ci_high = x$upper.CL[i], p_holm = holm(q)[i], p_bonferroni = bonf(q)[i]) }
  of("g3"); if (case == "two") of("g2")
}

# Tests of a model that is fitted by its likelihood.
by_wald <- function(case, table, row, b, se, ratio, low, high) { put(case, table, row, b = b, se = se, wald = (b / se)^2, df = 1, p = pchisq((b / se)^2, 1, lower.tail = FALSE), setNames(exp(b), ratio)); if (!grepl("constant", row)) put(case, table, row, setNames(exp(b + c(-1, 1) * qnorm(.975) * se), c(low, high))) }
against <- function(case, table, row, big, small, df) put(case, table, row, chi2 = 2 * (big - small), df = df, p = pchisq(2 * (big - small), df, lower.tail = FALSE))
usual_logit <- function() {
  d <- cc("b", "x1", "x2", "g3"); m <- glm(b ~ x1 + x2 + g3, d, family = binomial, control = list(epsilon = 1e-12, maxit = 100)); a <- coef(summary(m)); if (max(a[, 2]) > 20) return(invisible()); n <- nrow(d); yes <- d$b == "yes"; p <- fitted(m)
  name <- sub("g3", "g3|", sub("\\(Intercept\\)", "constant", rownames(a))); for (i in seq_along(name)) by_wald("logit", "logit_coefficients", name[i], a[i, 1], a[i, 2], "odds", "odds_low", "odds_high")
  against("logit", "omnibus", "model", logLik(m), logLik(update(m, . ~ 1)), length(name) - 1); put("logit", "logit_summary", "model", n = n, cox_snell = performance::r2_coxsnell(m)[[1]], nagelkerke = performance::r2_nagelkerke(m)[[1]])
  h <- linearHypothesis(m, grep("^g3", rownames(a), value = TRUE)); put("logit", "logit_coefficients", "g3", wald = h$Chisq[2], df = h$Df[2], p = h$`Pr(>Chisq)`[2])
  T <- table(yes, p >= .5); G <- function(i, j) sum(yes == i & (p >= .5) == j); put("logit", "classification", "no", guess_no = G(FALSE, FALSE), guess_yes = G(FALSE, TRUE), correct_percent = 100 * G(FALSE, FALSE) / sum(!yes)); put("logit", "classification", "yes", guess_no = G(TRUE, FALSE), guess_yes = G(TRUE, TRUE), correct_percent = 100 * G(TRUE, TRUE) / sum(yes)); put("logit", "classification", "total", correct_percent = 100 * mean(yes == (p >= .5)))
  put("logit", "auc", "auc", value = as.numeric(pROC::auc(pROC::roc(yes, p, quiet = TRUE, direction = "<"))))
}
usual_counts <- function() {
  d <- cc("cnt", "x1", "g2", "expo"); f <- cnt ~ x1 + g2 + offset(log(expo)); p <- glm(f, d, family = poisson, control = list(epsilon = 1e-12)); m <- glm.nb(f, d, control = glm.control(epsilon = 1e-12, maxit = 200)); name <- c("constant", "x1", "g2|bb")
  put("cnt", "count_result", "cnt", n = nrow(d), mean = mean(d$cnt), variance = var(d$cnt), zeros = sum(d$cnt == 0), highest_count = max(d$cnt)); put("cnt", "count_fit", "poisson", minus2ll = -2 * as.numeric(logLik(p)), aic = AIC(p), bic = BIC(p), pearson_df = sum(resid(p, "pearson")^2) / p$df.residual, expected_zeros_percent = 100 * mean(dpois(0, fitted(p))))
  for (i in 1:3) by_wald("cnt", "poisson_coefficients", name[i], coef(p)[[i]], sqrt(diag(vcov(p)))[[i]], "rate_ratio", "ratio_low", "ratio_high")
  put("cnt", "count_fit", "negative_binomial", minus2ll = -2 * as.numeric(logLik(m)), aic = AIC(m), bic = BIC(m), expected_zeros_percent = 100 * mean(dnbinom(0, size = m$theta, mu = fitted(m))))
  spread <- sum(resid(m, "pearson")^2); add("cnt", "count_fit/negative_binomial/pearson_df", spread / (m$df.residual - 1), spread / m$df.residual)
}
# multinom() can stop a little before the top; from there it is started again.
unordered <- function(f, d) { start <- NULL; for (again in 1:4) { u <- do.call(nnet::multinom, c(list(f, d, trace = FALSE, reltol = 1e-14, abstol = 1e-12, maxit = 1000), start)); start <- list(Wts = u$wts) }; u }
usual_answers <- function() {
  d <- cc("o", "x1", "g2"); n <- nrow(d); none <- sum(table(d$o) * log(table(d$o) / n)); m <- ordinal::clm(o ~ x1 + g2, data = d); u <- unordered(o ~ x1 + g2, d)
  for (case in c("ordr", "nom")) { L <- as.numeric(logLik(if (case == "ordr") m else u)); q <- if (case == "ordr") 1 else 2; for (l in levels(d$o)) put(case, "answer_counts", l, n = sum(d$o == l), percent = 100 * mean(d$o == l))
    against(case, "answer_model", "model", L, none, 2 * q); r <- 1 - exp(2 * (none - L) / n); put(case, "answer_fit", "model", n = n, minus2ll = -2 * L, cox_snell = r, nagelkerke = r / (1 - exp(2 * none / n)), mcfadden = 1 - L / none)
    for (v in c("x1", "g2")) { f <- reformulate(setdiff(c("x1", "g2"), v), "o"); less <- if (case == "ordr") ordinal::clm(f, data = d) else unordered(f, d); against(case, "answer_factors", v, L, as.numeric(logLik(less)), q) }
    P <- if (case == "ordr") predict(m, d[c("x1", "g2")])$fit else fitted(u); put(case, "answer_guesses", "model", right_percent = 100 * mean(levels(d$o)[max.col(P, "first")] == d$o), common_percent = 100 * max(table(d$o)) / n) }
  a <- coef(u); e <- summary(u)$standard.errors; for (i in 1:2) for (j in 1:3) by_wald("nom", "unordered_coefficients", paste(rownames(a)[i], c("constant", "x1", "g2|bb")[j], sep = "|"), a[i, j], e[i, j], "odds", "odds_low", "odds_high"); put("ordr", "answer_limits", "o1|o2", b = m$alpha[[1]]); put("ordr", "answer_limits", "o2|o3", b = m$alpha[[2]]); for (i in 1:2) put("ordr", "ordered_coefficients", c("x1", "g2|bb")[i], odds = exp(m$beta[[i]]))
}
usual_waiting <- function() {
  d <- cc("time", "ev", "g2", "x1"); y <- Surv(d$time, d$ev == "seen"); m <- coxph(y ~ g2 + x1, d, ties = "efron", control = coxph.control(eps = 1e-12, iter.max = 50)); for (i in 1:2) by_wald("wait", "cox_coefficients", c("g2|bb", "x1")[i], coef(m)[[i]], sqrt(diag(vcov(m)))[[i]], "hazard_ratio", "hazard_low", "hazard_high")
  against("wait", "cox_model", "model", m$loglik[2], m$loglik[1], 2); put("wait", "cox_model", "model", minus2ll = -2 * m$loglik[2], concordance = summary(m)$concordance[[1]]); l <- survdiff(y ~ g2, d); put("wait", "logrank", "logrank", df = 1, p = pchisq(l$chisq, 1, lower.tail = FALSE))
  for (g in levels(d$g2)) { x <- d$g2 == g; put("wait", "waiting_people", g, n = sum(x), happened = sum(d$ev[x] == "seen"), not_yet = sum(d$ev[x] != "seen"), longest = max(d$time[x])) }
}

usual_paths <- function() {
  d <- cc("y", "x1", "x2", "i1", "x3"); V <- function(m) if (s %% 2) hc3(m) else vcov(m); all <- list(x2 = lm(x2 ~ x1 + x3, d), i1 = lm(i1 ~ x1 + x3, d), y = lm(y ~ x1 + x2 + i1 + x3, d)); total <- lm(y ~ x1 + x3, d); beta <- function(m, v) coef(m)[[v]] * sd(d[[v]]) / sd(model.response(model.frame(m)))
  for (v in names(all)) { model_line("med", "model_fit", v, all[[v]], V(all[[v]])); model_rows("med", paste0("coefficients@", v), all[[v]], V(all[[v]]), beta = TRUE, more = FALSE) }
  for (row in c("total_effect", "direct_effect")) { m <- if (row == "total_effect") total else all$y; b <- coef(m)[["x1"]]; se <- sqrt(V(m)["x1", "x1"]); ci <- ends(b, se, m$df.residual); put("med", "effects", row, t = b / se, p = 2 * pt(-abs(b / se), m$df.residual), ci_low = ci[1], ci_high = ci[2], std_effect = beta(m, "x1")) }
  for (v in c("x2", "i1")) put("med", "indirect", paste("x1", v, "y", sep = "|"), std_effect = beta(all[[v]], "x1") * beta(all$y, v))
}
usual_moderation <- function() {
  d <- cc("y", "x1", "x2", "x3"); at <- mean(d$x2); d$x1 <- d$x1 - mean(d$x1); d$x2 <- d$x2 - at; m <- lm(y ~ x1 * x2 + x3, d); V <- if (s %% 2) hc3(m) else vcov(m); model_line("mod", "model_fit", "y", m, V); model_rows("mod", "coefficients@y", m, V, names = c("constant", "x1", "x2", "x3", "x1|x2"))
  h <- linearHypothesis(m, "x1:x2", vcov. = V); put("mod", "interaction", "x1|x2", f = h$F[2], df1 = 1, df2 = m$df.residual, p = h$`Pr(>F)`[2], r2_change = summary(m)$r.squared - summary(lm(y ~ x1 + x2 + x3, d))$r.squared)
  q <- quantile(d$x2, c(.16, .5, .84), type = 6); for (i in 1:3) { L <- c(0, 1, 0, 0, q[[i]]); b <- sum(L * coef(m)); se <- sqrt(drop(L %*% V %*% L)); ci <- ends(b, se, m$df.residual); put("mod", "conditional", c("p16", "p50", "p84")[i], w_value = q[[i]] + at, t = b / se, p = 2 * pt(-abs(b / se), m$df.residual), ci_low = ci[1], ci_high = ci[2]) }
}
usual_blocks <- function() {
  d <- cc("y", "x1", "g3", "x2"); all <- list(step1 = lm(y ~ x1, d), step2 = lm(y ~ x1 + g3 + x2, d)); V <- function(m) if (s %% 2) hc3(m) else vcov(m)
  for (i in names(all)) { m <- all[[i]]; a <- summary(m); name <- sub("^g3", "g3|", sub("\\(Intercept\\)", "constant", names(coef(m)))); model_line("blocks", "block_models", i, m, V(m), FALSE); model_rows("blocks", "block_coefficients", m, V(m), paste0(i, "|"), name, beta = TRUE); put("blocks", "block_steps", i, model_r = sqrt(a$r.squared), r2 = a$r.squared, adj_r2 = a$adj.r.squared, see = a$sigma) }
  shares("blocks", "block_shares", all$step2, V(all$step2))
}
usual_places <- function() {
  d <- cc("y", "place", "x1", "g2"); close <- lmerControl(optimizer = "bobyqa", optCtrl = list(rhoend = 1e-12)); m <- lmerTest::lmer(y ~ x1 + g2 + (1 | place), d, control = close); a <- coef(summary(m)); n <- table(droplevels(d$place)); put("nested", "places", "people", n = nrow(d), places = length(n), fewest = min(n), mean = mean(n), most = max(n))
  for (i in 1:3) { ci <- ends(a[i, 1], a[i, 2], a[i, 3]); put("nested", "nested_coefficients", c("constant", "x1", "bb")[i], ci_low = ci[1], ci_high = ci[2]) }; o <- coef(summary(lm(y ~ x1 + g2, d))); for (i in 2:3) put("nested", "nested_ordinary", c("constant", "x1", "bb")[i], b_plain = o[i, 1], se_plain = o[i, 2], p_plain = o[i, 4])
  empty <- lmer(y ~ 1 + (1 | place), d, control = close); v <- function(m) as.data.frame(VarCorr(m))$vcov; put("nested", "nested_variance", "places", before = v(empty)[1], after = v(m)[1]); put("nested", "nested_variance", "people", before = v(empty)[2], after = v(m)[2])
}
usual_agreement <- function() { d <- cc("y", "x1", "x2", "x3"); m <- lm(y ~ x1 + x2 + x3, d); model_line("imp", "model_fit", "y", m); d <- cc("i1", "i2"); if (s %% 2 == 0) { l <- sort(unique(unlist(d))); T <- table(factor(d$i1, l), factor(d$i2, l)); k <- vcd::Kappa(T)$Unweighted; put("kap", "kappa", "plain", agree_percent = 100 * sum(diag(T)) / sum(T), ci_low = k[[1]] - qnorm(.975) * k[[2]], ci_high = k[[1]] + qnorm(.975) * k[[2]]) } }
usual_cfa <- function() {
  d <- cc(I); model <- paste0(two_axes(d), "\nB~A"); m <- search(model, d, likelihood = "wishart"); e <- parameterEstimates(m); g <- e[e$op == "=~", ]; put("cfa", "sem_test", "model", df = fitMeasures(m, "df")[[1]], n = nrow(d)); v <- parameterEstimates(m); put("cfa", "sem_r2", "B", r2 = 1 - v$est[v$op == "~~" & v$lhs == "B" & v$rhs == "B"] / lavInspect(m, "cov.lv")["B", "B"]); f <- fitMeasures(m, c("chisq", "df", "rmsea.ci.lower", "rmsea.ci.upper"))
  # The ends of the interval of RMSEA, solved from their definition; lavaan stops its search a little earlier.
  end <- function(q) if (pchisq(f[[1]], f[[2]]) <= q) 0 else sqrt(uniroot(function(l) pchisq(f[[1]], f[[2]], l) - q, c(0, 10 * f[[1]] + 50), tol = 1e-12)$root / (f[[2]] * (nrow(d) - 1)))
  add("cfa", "sem_fit/rmsea/ci_low", end(.95), f[[3]]); add("cfa", "sem_fit/rmsea/ci_high", end(.05), f[[4]])
  for (i in seq_len(nrow(g))) { put("cfa", "sem_loadings", g$rhs[i], b = g$est[i]); if (g$se[i] > 0) put("cfa", "sem_loadings", g$rhs[i], se = g$se[i], z = g$z[i], p = g$pvalue[i]) }; p <- e[e$op == "~", ]; put("cfa", "sem_paths", "A|B", b = p$est, se = p$se, z = p$z, p = p$pvalue)
}
usual <- list(t = usual_t, aov = usual_aov, mw = usual_mw, kw = usual_kw, chi = usual_chi, pear = usual_related, reg = usual_regression, alpha = usual_alpha, known = usual_known, outc = usual_outcomes, desc = usual_shape, two = usual_factorial, logit = usual_logit, cnt = usual_counts, ordr = usual_answers, wait = usual_waiting, med = usual_paths, mod = usual_moderation, blocks = usual_blocks, nested = usual_places, imp = usual_agreement, cfa = usual_cfa)
