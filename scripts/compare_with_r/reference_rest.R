# Reference values for the columns that the other parts leave open: tests, intervals, errors and counts of the analyses
# beside sem, pls and fairness. Read by reference.R last, whose D, cc(), I, s and hc3() it uses, with ends(), holm(),
# by_wald() and against() of reference_usual.R. Each analysis is worked out on another way than in the app where there is
# one: another package, or the same model written with other columns.

# A person by the line in the file, whose first line holds the names.
line_of <- function(d, i) paste0("row", as.integer(rownames(d)[i]) + 1)
# One number of a model with its test and its interval.
put_estimate <- function(case, table, row, b, se, df, of = c("b", "se", "t", "p", "ci_low", "ci_high")) { ci <- ends(b, se, df); put(case, table, row, c(b = b, se = se, df = df, t = b / se, p = 2 * pt(-abs(b / se), df), ci_low = ci[1], ci_high = ci[2])[of]) }
put_of_lm <- function(case, table, m, names, ...) { a <- coef(summary(m)); for (i in seq_along(names)) if (!is.na(names[i])) put_estimate(case, table, names[i], a[i, 1], a[i, 2], m$df.residual, ...) }

# --- agreement. The lines along agreement and disagreement are the slopes of a model in the average and the half difference.
rest_agreement <- function() {
  d <- cc("y", "x1", "x2"); at <- mean(c(d$x1, d$x2)); d$a <- d$x1 - at; d$b <- d$x2 - at; d$both <- (d$a + d$b) / 2; d$gap <- (d$a - d$b) / 2; n <- nrow(d)
  put_of_lm("agr", "agreement_model", lm(y ~ a + b + I(a^2) + I(a * b) + I(b^2), d), c("constant", "first", "second", "first_sq", "product", "second_sq"))
  m <- lm(y ~ both + gap + I(both^2) + I(gap^2) + I(2 * both * gap), d); put_of_lm("agr", "agreement_lines", m, c(NA, "agree_slope", "differ_slope", NA, NA, "ridge"))
  a <- coef(summary(m)); for (i in 4:5) put_estimate("agr", "agreement_lines", c("agree_curve", "differ_curve")[i - 3], a[i, 1], a[i, 2], m$df.residual, c("t", "p", "ci_low", "ci_high"))
  put_of_lm("agr", "agreement_lines", lm(y ~ a + b, d), c(NA, "first_alone", "second_alone")); put_of_lm("agr", "agreement_lines", lm(y ~ gap + I(a + b), d), c(NA, "first_minus_second"))
  against <- function(row, less, ...) { h <- anova(less, m); put("agr", "agreement_tests", row, f = h$F[2], df1 = h$Df[2], df2 = h$Res.Df[2], ...) ; h$`Pr(>F)`[2] }
  p <- against("both_people", lm(y ~ 1, d), r2 = summary(m)$r.squared); put("agr", "agreement_tests", "both_people", p = p); against("beyond_lines", lm(y ~ a + b, d))
  # The top lies on the line of agreement when neither the half difference nor its product with the average says anything.
  put("agr", "agreement_tests", "top_on_agreement", p = against("top_on_agreement", lm(y ~ both + I(both^2) + I(gap^2), d)))
  half <- sd(c(d$x1, d$x2)) / 2; who <- cut(signif(d$x1 - d$x2, 12), c(-Inf, -half, half, Inf), c("second_higher", "about_equal", "first_higher")); for (g in levels(who)) put("agr", "agreement_groups", g, n = sum(who == g), percent = 100 * mean(who == g), mean = mean(d$y[who == g]))
  marks <- pretty_marks(range(d$x1, d$x2)); step <- marks[2] - marks[1]; raw <- lm(y ~ x1 + x2 + I(x1^2) + I(x1 * x2) + I(x2^2), d)
  for (i in 1:7) for (j in 1:7) { near <- any(abs(d$x1 - marks[i]) <= step & abs(d$x2 - marks[j]) <= step); put("agr", "surface", sprintf("square%d_%d", i, j), first_says = marks[i], second_says = marks[j], expected = if (near) predict(raw, data.frame(x1 = marks[i], x2 = marks[j]))[[1]] else NA) }
}
pretty_marks <- function(r) r[1] + (0:6) * diff(r) / 6

# --- mixed_design: car does both parts at once.
rest_mixed <- function() {
  v <- c("x1", "x2", "x3"); d <- cc(v, "g3"); m <- lm(cbind(x1, x2, x3) ~ g3, d, contrasts = list(g3 = contr.sum)); a <- summary(Anova(m, idata = data.frame(t = factor(1:3)), idesign = ~t, type = 3), multivariate = FALSE); u <- a$univariate.tests; e <- a$pval.adjustments
  say <- function(row, name, size, ...) { x <- u[name, ]; df <- size * x[c("num Df", "den Df")]; put("mixd", "mixed_tests", row, ss = x[["Sum Sq"]], df1 = df[[1]], df2 = df[[2]], partial_eta2 = x[["Sum Sq"]] / (x[["Sum Sq"]] + x[["Error SS"]]), setNames(ends_of_eta(x[["F value"]], df[[1]], df[[2]]), c("effect_low", "effect_high")), ...) }
  say("groups", "g3", 1, p = u["g3", "Pr(>F)"]); f <- function(name) u[name, "F value"]
  for (i in 1:2) { row <- c("times", "times_groups")[i]; name <- c("t", "g3:t")[i]; say(paste0(row, "_sphericity"), name, 1, epsilon = 1, p = u[name, "Pr(>F)"]); say(paste0(row, "_greenhouse_geisser"), name, e[name, "GG eps"]); put("mixd", "mixed_tests", paste0(row, "_greenhouse_geisser"), f = f(name)); say(paste0(row, "_huynh_feldt"), name, min(1, e[name, "HF eps"]), f = f(name)) }
  # Anderson (2003): with three times the correction of the second order is zero.
  W <- a$sphericity.tests["t", 1]; put("mixd", "mixed_mauchly", "mauchly", chi2 = -(m$df.residual - (2 * 2^2 + 2 + 2) / (6 * 2)) * log(W), df = 2, p = a$sphericity.tests["t", 2])
  l <- levels(d$g3); for (j in v[-1]) for (q in combn(l, 2, simplify = FALSE)) { x <- (d[[j]] - d$x1)[d$g3 == q[1]]; y <- (d[[j]] - d$x1)[d$g3 == q[2]]; w <- t.test(x, y, var.equal = TRUE); put_low_high("mixd", "mixed_differences", paste(c("x1", j, q), collapse = "|"), ends_of_d(w$statistic[[1]], w$parameter[[1]], sqrt(1 / length(x) + 1 / length(y))), "effect") }
}

# --- nested: the likelihood of lme4 for the share of the places, and lmerTest for the rest.
close_search <- function(end = 1e-12) lmerControl(optimizer = "bobyqa", optCtrl = list(rhoend = end), check.conv.singular = "ignore")
rest_nested <- function() {
  d <- cc("y", "place", "x1", "g2"); n <- table(droplevels(d$place)); m <- lmerTest::lmer(y ~ x1 + g2 + (1 | place), d, control = close_search()); a <- coef(summary(m)); for (i in 2:3) put("nested", "nested_ordinary", c("constant", "x1", "bb")[i], b_nested = a[i, 1], se_nested = a[i, 2], p_nested = a[i, 5])
  dev <- lmer(y ~ 1 + (1 | place), d, devFunOnly = TRUE); at <- function(share) dev(sqrt(share / (1 - share))); best <- optimize(at, c(0, .99), tol = 1e-12); icc <- if (at(0) <= best$objective + 1e-9) 0 else best$minimum; low <- min(at(0), best$objective)
  above <- function(x) at(x) - low - qchisq(.95, 1); gap <- at(0) - low; put("nested", "place_share", "icc", chi2 = gap, p = if (icc == 0) 1 else pchisq(gap, 1, lower.tail = FALSE) / 2, design_effect = 1 + (mean(n) - 1) * icc, ci_low = if (icc == 0 || above(0) <= 0) 0 else uniroot(above, c(0, icc), tol = 1e-13)$root, ci_high = uniroot(above, c(icc, 1 - 1e-9), tol = 1e-13)$root)
  v <- as.data.frame(VarCorr(m))$vcov; own <- var(predict(m, re.form = NA)); put("nested", "nested_model", "model", r2_factors = own / (own + sum(v)), r2_all = (own + v[1]) / (own + sum(v)))
}

# --- growth. How sure the slope of a person is follows from Henderson's equations, in which the coefficients and what
# is special about each person are estimated together.
# lmer() stops a little before the lowest point. The slope and the bend of the curve there lead to it.
to_the_end <- function(f, l, m) { theta <- getME(m, "theta"); if (any(theta[c(1, 3)] <= 1e-3)) return(m); height <- lmer(f, l, devFunOnly = TRUE); lmerTest::lmer(f, l, start = unname(theta - solve(numDeriv::hessian(height, theta), numDeriv::grad(height, theta))), control = lmerControl(optimizer = NULL, calc.derivs = FALSE)) }
rest_growth <- function(case = "grow", waves = c("x1", "x2", "y"), times = c(0, 1, 3)) {
  d <- D[!is.na(D$g2), c(waves, "g2")]; d$id <- seq_len(nrow(D))[!is.na(D$g2)]; d <- d[rowSums(!is.na(d[waves])) > 0, ]; k <- length(waves)
  for (i in 1:k) { x <- d[[waves[i]]]; x <- x[!is.na(x)]; put(case, "growth_means", waves[i], time = times[i], n = length(x), mean = mean(x), sd = sd(x)) }
  l <- do.call(rbind, lapply(1:k, function(i) data.frame(id = d$id, t = times[i], w = i, v = d[[waves[i]]], g2 = d$g2))); l <- l[!is.na(l$v), ]; l <- l[order(l$id, l$t), ]; how <- close_search(1e-10)
  m <- lmerTest::lmer(v ~ t * g2 + (t | id), l, control = how); alike <- lmer(v ~ t * g2 + (1 | id), l, control = how); a <- coef(summary(m)); theta <- getME(m, "theta"); flat <- all(theta[c(1, 3)] < 1e-4)
  # Without a third spread the lines go together completely, where that is as low.
  height <- update(m, devFunOnly = TRUE); edge <- height(replace(theta, 3, 0)) <= height(theta) + 1e-9; m <- to_the_end(v ~ t * g2 + (t | id), l, m); a <- coef(summary(m))
  # Where people do not differ at all this is the usual regression with its degrees of freedom.
  for (i in 1:4) put_estimate(case, "growth_coefficients", c("start", "step", "bb", "bb|time")[i], a[i, 1], a[i, 2], if (flat) nrow(l) - 4 else a[i, 3], c("t", "p", "ci_low", "ci_high")); for (i in 1:4) put(case, "growth_coefficients", c("start", "step", "bb", "bb|time")[i], df = if (flat) nrow(l) - 4 else a[i, 3])
  gap <- max(0, 2 * as.numeric(logLik(m, REML = TRUE) - logLik(alike, REML = TRUE))); put(case, "growth_spread", "step", chi2 = gap, p = mean(pchisq(gap, 1:2, lower.tail = FALSE)))
  v <- as.data.frame(VarCorr(m)); put(case, "growth_spread", "start", sd = v$sdcor[1]); put(case, "growth_spread", "step", sd = v$sdcor[2]); put(case, "growth_spread", "leftover", sd = v$sdcor[4]); if (!flat) put(case, "growth_link", "start_step", r = if (edge) sign(theta[[2]]) else v$sdcor[3])
  line <- lmer(v ~ t * g2 + (t | id), l, REML = FALSE, control = how); free <- lmer(v ~ factor(w) + g2 + t:g2 + (t | id), l, REML = FALSE, control = how); gap <- max(0, 2 * as.numeric(logLik(free) - logLik(line))); put(case, "growth_line", "line", chi2 = gap, df = k - 2, p = pchisq(gap, k - 2, lower.tail = FALSE))
  X <- getME(m, "X"); Z <- as.matrix(getME(m, "Z")); L <- t(as.matrix(getME(m, "Lambdat"))); W <- cbind(X, Z %*% L); S <- crossprod(W); inner <- 4 + seq_len(ncol(Z)); S[inner, inner] <- S[inner, inner] + diag(ncol(Z)); C <- solve(S); all <- drop(C %*% crossprod(W, l$v)); V <- C * sigma(m)^2
  people <- unique(l$id); own <- t(vapply(seq_along(people), function(j) { w <- c(0, 1, 0, d$g2[d$id == people[j]] == "bb", L[2 * j, ]); b <- sum(w * all); c(b, b + c(-1, 1) * qnorm(.975) * sqrt(sum(w * drop(V %*% w)))) }, numeric(3)))
  way <- ifelse(own[, 2] > 0, "up", ifelse(own[, 3] < 0, "down", "unclear")); g <- d$g2[match(people, d$id)]; say <- function(row, x) put(case, "growth_people", row, n = length(x), up = sum(x == "up"), unclear = sum(x == "unclear"), down = sum(x == "down")); say("total", way); for (x in levels(d$g2)) say(x, way[g == x])
  # Four people of each file, the first two and the last two, by their line in it.
  for (j in intersect(c(1, 2, length(people) - 1:0), which(way != "unclear"))) put(case, paste0("growth_", way[j]), people[j] + 1, slope = own[j, 1], ci_low = own[j, 2], ci_high = own[j, 3])
  for (x in levels(d$g2)) { at <- predict(m, data.frame(t = range(times), g2 = x), re.form = NA); put(case, "growth_lines", x, x_low = min(times), x_high = max(times), y_low = at[[1]], y_high = at[[2]]) }
}

# --- missing_answers: the copies of the app are filled again with the same draws, and mice puts them together.
rest_missing <- function() {
  v <- c("y", "x1", "x2", "x3"); d <- D[v]; d <- d[rowSums(!is.na(d)) > 0, ]; if (!anyNA(d)) return(invisible()); n <- nrow(d); gap <- is.na(d)
  for (j in v) put("miss", "missing_columns", j, answered = sum(!gap[, j]), gone = sum(gap[, j]), gone_percent = 100 * mean(gap[, j])); whole <- complete.cases(d[v[1:3]]); put("miss", "missing_people", "complete", n = sum(whole), percent = 100 * mean(whole)); put("miss", "missing_people", "incomplete", n = sum(!whole), percent = 100 * mean(!whole))
  for (j in v[colSums(gap) > 0]) put("miss", "missing_filled", j, mean_seen = mean(d[[j]], na.rm = TRUE))
  m <- lm(y ~ x1 + x2, d); a <- summary(m); f <- a$fstatistic; put("miss", "missing_model", "left_out", n = nobs(m), r2 = a$r.squared, f = f[[1]], df1 = f[[2]], df2 = f[[3]], p = pf(f[[1]], f[[2]], f[[3]], lower.tail = FALSE)); put_of_lm("miss", "missing_left_out", m, c("constant", NA, NA), of = c("b", "se", "p", "ci_low", "ci_high")); put_of_lm("miss", "missing_left_out", m, c(NA, "x1", "x2"), of = c("p", "ci_low", "ci_high"))
  copies <- filled_again(d); moved_answers("miss", d, copies, ~ x1 + x2, c(x1 = "x1", x2 = "x2"))
  fits <- mice::as.mira(lapply(copies, function(f) lm(y ~ x1 + x2, f))); a <- summary(mice::pool(fits), conf.int = TRUE); p <- mice::pool(fits)$pooled
  for (i in 1:3) put("miss", "missing_coefficients", c("constant", "x1", "x2")[i], t = a$statistic[i], df = a$df[i], p = a$p.value[i], ci_low = a[i, "2.5 %"], ci_high = a[i, "97.5 %"], lost = 100 * p$fmi[i])
  h <- mice::D1(fits, mice::as.mira(lapply(copies, function(f) lm(y ~ 1, f))))$result; put("miss", "missing_model", "filled", n = n, r2 = mice::pool.r.squared(fits)[1], f = h[1], df1 = h[2], df2 = h[3], p = h[4])
}

# --- compare_groups, association, descriptives.
rest_groups <- function() {
  # One dot for each person where few people gave few answers.
  dots <- function(case, y, g) if (length(y) <= 400 && length(unique(y)) <= 30) for (l in levels(g)) { n <- table(y[g == l]); for (j in seq_along(n)) put(case, paste0("group_dots@", l), j, value = as.numeric(names(n)[j]), people = n[[j]]) }
  d <- cc("y", "g2"); for (l in levels(d$g2)) { w <- t.test(d$y[d$g2 == l]); put("t", "group_ranges", l, mean = w$estimate[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2]) }; dots("t", d$y, d$g2)
  d <- cc("y", "g3"); say <- function(row, x) { w <- t.test(x); put("aov", "group_stats", row, ci_low = w$conf.int[1], ci_high = w$conf.int[2], min = min(x), max = max(x)); w }
  for (l in levels(d$g3)) say(l, d$y[d$g3 == l]); w <- say("total", d$y); put("aov", "group_stats", "total", n = nrow(d), mean = mean(d$y), sd = sd(d$y), se = w$stderr); put("aov", "welch_anova", "welch", df1 = nlevels(d$g3) - 1); dots("aov", d$y, d$g3)
}
rest_crosstab <- function() {
  for (case in c("chi", "chi2")) { d <- if (case == "chi") cc("o", "g3") else cc("b", "g2"); n <- table(d[[2]]); put(case, "crosstab", "total", n = nrow(d), setNames(n, paste0("count|", names(n))), setNames(100 * n / nrow(d), paste0("percent|", names(n)))) }
  # The app simulates Fisher's test. With 100,000 tables of its own the reference is off by chance as well.
  T <- table(cc("o", "g3")); e <- suppressWarnings(chisq.test(T))$expected; if (mean(e < 5) <= .2 && min(e) >= 1) return(invisible()); same_draws(1); k <- 1e5; p <- fisher.test(T, simulate.p.value = TRUE, B = k)$p.value; add("chi", "chi_square/fisher_simulated/p", p, within = 5 * sqrt(p * (1 - p) * (1 / 1e4 + 1 / k)) + 1e-4)
}
rest_descriptives <- function() {
  x <- D$y[!is.na(D$y)]; n <- length(x); put("desc", "normality", "y", n = n)
  # Like SPSS the app says .2 for everything above. Between .1 and .2 it reads the table of Lilliefors (1967), made from about 1,000 simulated files for each number of people;
  # these are 20,000. So the two may differ as far as chance moves a share of 1,000: three of its errors. Beyond that everything is .2.
  p <- nortest::lillie.test(x)$p.value; if (p >= .1) { far <- function(z) { z <- sort((z - mean(z)) / sd(z)); max(seq_len(n) / n - pnorm(z), pnorm(z) - (seq_len(n) - 1) / n) }; same_draws(1); seen <- far(x); p <- mean(replicate(20000, far(rnorm(n))) >= seen); room <- 3 * sqrt(p * (1 - p) / 1000); add("desc", "normality/y/ks_p", min(p, .2), within = if (p - room < .2) room else NA) } else put("desc", "normality", "y", ks_p = p)
  if (all(x == round(x))) { f <- table(x); all <- nrow(D); gone <- all - n; for (j in seq_along(f)) put("desc", "frequencies@y", names(f)[j], n = f[[j]], percent = 100 * f[[j]] / all, valid_percent = 100 * prop.table(f)[[j]], cum_percent = 100 * ecdf(x)(as.numeric(names(f)[j])))
    put("desc", "statistics", "valid", y = n); put("desc", "statistics", "missing", y = gone); put("desc", "frequencies@y", "total", n = all, percent = 100, valid_percent = if (gone) NA else 100)
    if (gone) { put("desc", "frequencies@y", "valid_total", n = n, percent = 100 * n / all, valid_percent = 100); put("desc", "frequencies@y", "missing", n = gone, percent = 100 * gone / all) } }
}

# --- factorial.
rest_factorial <- function() for (case in c("two", "anc")) {
  two <- case == "two"; d <- if (two) cc("y", "g3", "g2") else cc("y", "g3", "x1", "x2"); if (two && any(table(d$g3, d$g2) == 0)) next
  m <- if (two) lm(y ~ g3 * g2, d) else lm(y ~ g3 + x1 + x2, d); robust <- !two && s %% 2; V <- function(m) if (robust) hc3(m) else vcov(m); a <- anova(lm(y ~ 1, d), m); h <- linearHypothesis(m, names(coef(m))[-1], vcov. = V(m)); of <- function(...) put(case, "between_effects", ...)
  of("corrected_model", df = h$Df[2], f = h$F[2], p = h$`Pr(>F)`[2]); if (!robust) of("corrected_model", ss = a$`Sum of Sq`[2], ms = a$`Sum of Sq`[2] / a$Df[2], partial_eta2 = summary(m)$r.squared, setNames(ends_of_eta(a$F[2], a$Df[2], a$Res.Df[2]), c("effect_low", "effect_high")))
  of("error", ss = deviance(m), df = m$df.residual, ms = sigma(m)^2); of("raw_total", ss = sum(d$y^2), df = nrow(d)); of("corrected_total", ss = a$RSS[1], df = nrow(d) - 1)
  cells <- c(if (two) split(d$y, interaction(d$g3, d$g2, sep = "|")), split(d$y, d$g3), if (two) split(d$y, d$g2), list(total = d$y)); for (row in names(cells)) { x <- cells[[row]]; put(case, "cell_stats", row, n = length(x), mean = mean(x), sd = sd(x)) }
  # The same model with the groups of one column inside those of the other: its coefficients are the simple effects.
  if (two) { inside <- list(); for (q in list(c("g3", "g2"), c("g2", "g3"))) { n <- lm(reformulate(paste0(q[2], "/", q[1]), "y"), d); for (l in levels(d[[q[2]]])) { h <- linearHypothesis(n, grep(paste0("^", q[2], l, ":"), names(coef(n)), value = TRUE)); inside[[paste(q[1], l, sep = "|")]] <- c(f = h$F[2], df1 = h$Df[2], df2 = h$Res.Df[2], p = h$`Pr(>F)`[2]) } }
    p <- holm(vapply(inside, `[[`, 0, "p")); for (row in names(inside)) put(case, "simple_effects", row, inside[[row]], p_holm = p[[row]])
  } else for (v in c("x1", "x2")) { n <- lm(reformulate(c("g3", "x1", "x2", paste0("g3:", v)), "y"), d); if (anyNA(coef(n))) next; h <- linearHypothesis(n, grep(":", names(coef(n)), value = TRUE), vcov. = V(n)); put(case, "slopes_check", v, f = h$F[2], df1 = h$Df[2], df2 = n$df.residual, p = h$`Pr(>F)`[2]) }
}

# --- waiting.
rest_waiting <- function() {
  d <- cc("time", "ev", "g2", "x1"); d$seen <- d$ev == "seen"; most <- max(d$time); round_times <- pretty(c(0, most), 5); round_times <- round_times[round_times > 0 & round_times <= most]
  for (row in c(levels(d$g2), "total")) {
    x <- if (row == "total") d else d[d$g2 == row, ]; f <- survfit(Surv(time, seen) ~ 1, x, conf.type = "log-log"); ends <- lapply(quantile(f, .5), unname); last <- f$surv[length(f$surv)]
    # Once nobody is left the lower end is zero as well, which survfit() leaves open.
    low <- if (is.na(ends$lower) && last == 0) most_of(x$time[x$seen]) else ends$lower; put("wait", "waiting_people", row, median_low = low, median_high = ends$upper)
    if (row == "total") put("wait", "waiting_people", row, n = nrow(x), happened = sum(x$seen), not_yet = sum(!x$seen), median = f$time[which(f$surv <= .5 + 1e-9)[1]], longest = most)
    for (t in round_times) { if (t > max(x$time) && last > 0) next; a <- summary(f, times = t, extend = TRUE); inner <- a$surv > 0 && a$surv < 1; put("wait", "waiting_shares", paste0(row, "|time", t), time = t, followed = sum(x$time > t), still_percent = 100 * a$surv, low_percent = if (inner) 100 * a$lower else NA, high_percent = if (inner) 100 * a$upper else NA) }
    if (row != "total") { at <- which(f$n.event > 0 | seq_along(f$time) == length(f$time)); for (j in seq_along(at)) put("wait", paste0("waiting_curve@", row), paste0("step", j), time = f$time[at[j]], still_percent = 100 * f$surv[at[j]]) }
  }
  z <- cox.zph(coxph(Surv(time, seen) ~ g2 + x1, d, ties = "efron", control = coxph.control(eps = 1e-12, iter.max = 50)), transform = "km")$table; for (v in rownames(z)) put("wait", "same_hazards", if (v == "GLOBAL") "total" else v, chi2 = z[v, 1], df = z[v, 2], p = z[v, 3])
}
most_of <- function(x) max(x)

# --- counts, logistic, many_answers: the average guess if everyone had one value of a factor, with the slopes of numDeriv.
scenes_of <- function(d, v) if (is.numeric(d[[v]])) lapply(c(p16 = .16, p84 = .84), function(q) quantile(d[[v]], q, type = 6)[[1]]) else setNames(lapply(levels(d[[v]]), factor, levels = levels(d[[v]])), levels(d[[v]]))
by_scene <- function(d, vars, say) for (v in vars) { all <- scenes_of(d, v); for (l in names(all)) { e <- d; e[[v]] <- all[[l]]; say(paste(v, l, sep = "|"), e, if (is.numeric(d[[v]])) all[[l]] else NA) } }
# The likelihood of the negative binomial with every unknown at once, the spread too; glm.nb() leaves out how unsure the spread is.
rest_counts <- function() {
  d <- cc("cnt", "x1", "g2", "expo"); f <- cnt ~ x1 + g2 + offset(log(expo)); X <- model.matrix(~ x1 + g2, d); m <- glm.nb(f, d, control = glm.control(epsilon = 1e-12, maxit = 200)); p <- glm(f, d, family = poisson, control = list(epsilon = 1e-12))
  put("cnt", "count_result", "cnt", zeros_percent = 100 * mean(d$cnt == 0)); put("cnt", "count_fit", "poisson", alpha = 0); put("cnt", "count_model", "model", df = 2); gap <- 2 * as.numeric(logLik(m) - logLik(p)); put("cnt", "count_spread", "spread", chi2 = gap, df = 1, p = pchisq(gap, 1, lower.tail = FALSE) / 2)
  less <- function(q) -sum(dnbinom(d$cnt, size = exp(-q[4]), mu = exp(drop(X %*% q[1:3]) + log(d$expo)), log = TRUE)); V <- solve(numDeriv::hessian(less, c(coef(m), -log(m$theta))))[1:3, 1:3]; b <- coef(m)
  for (i in 1:3) by_wald("cnt", "count_coefficients", c("constant", "x1", "g2|bb")[i], b[[i]], sqrt(V[i, i]), "rate_ratio", "ratio_low", "ratio_high")
  by_scene(d, c("x1", "g2"), function(row, e, at) { Z <- model.matrix(~ x1 + g2, e); g <- function(b) log(mean(exp(drop(Z %*% b) + log(d$expo)))); k <- numDeriv::grad(g, b); half <- qnorm(.975) * sqrt(sum(k * drop(V %*% k))); put("cnt", "count_scenes", row, at_value = at, count = exp(g(b)), count_low = exp(g(b) - half), count_high = exp(g(b) + half)) })
}
rest_logit <- function() {
  d <- cc("b", "x1", "x2", "g3"); m <- glm(b ~ x1 + x2 + g3, d, family = binomial, control = list(epsilon = 1e-12, maxit = 100)); if (max(coef(summary(m))[, 2]) > 20) return(invisible()); n <- nrow(d); yes <- d$b == "yes"; p <- fitted(m); b <- coef(m); V <- vcov(m)
  for (l in levels(d$b)) put("logit", "logit_counts", l, n = sum(d$b == l), percent = 100 * mean(d$b == l)); put("logit", "classification", "total", guess_no = sum(p < .5), guess_yes = sum(p >= .5))
  # Ten groups of the same size as SPSS makes them: people with the same chance stay together, and a last group below 5% joins the one before.
  size <- floor(n / 10 + .5); same <- rle(signif(sort(p), 12))$lengths; group <- integer(0); here <- 0; g <- 1; for (k in same) { if (here > 0 && (here >= size || here + k %/% 2 > size)) { g <- g + 1; here <- 0 }; group <- c(group, rep(g, k)); here <- here + k }; if (here < .05 * n && g > 1) { group[group == g] <- g - 1; g <- g - 1 }
  o <- order(p); seen <- tapply(yes[o], group, sum); guess <- tapply(p[o], group, sum); size <- table(group); x <- sum((seen - guess)^2 / guess + (seen - guess)^2 / (size - guess)); if (g > 2) { put("logit", "hosmer", "model", chi2 = x, df = g - 2, p = pchisq(x, g - 2, lower.tail = FALSE)); for (i in seq_len(g)) put("logit", "hosmer_groups", paste0("group", i), n = size[[i]], observed = seen[[i]], expected_count = guess[[i]]) }
  ci <- as.numeric(pROC::ci.auc(pROC::roc(yes, signif(p, 12), quiet = TRUE, direction = "<"), method = "delong")); put("logit", "auc", "auc", ci_low = ci[1], ci_high = ci[3])
  by_scene(d, c("x1", "x2", "g3"), function(row, e, at) { Z <- model.matrix(~ x1 + x2 + g3, e); g <- function(b) qlogis(mean(plogis(drop(Z %*% b)))); k <- numDeriv::grad(g, b); q <- plogis(g(b) + c(0, -1, 1) * qnorm(.975) * sqrt(sum(k * drop(V %*% k)))); put("logit", "chances", row, at_value = at, chance_percent = 100 * q[1], low_percent = 100 * q[2], high_percent = 100 * q[3]) })
}
rest_answers <- function() {
  d <- cc("o", "x1", "g2"); m <- ordinal::clm(o ~ x1 + g2, data = d); u <- unordered(o ~ x1 + g2, d)
  # Brant (1990): one logistic regression for every cut between the answers, and whether their slopes are the same.
  Z <- cbind(1, X <- cbind(x1 = d$x1, g2 = as.numeric(d$g2 == "bb"))); cuts <- lapply(1:2, function(j) glm(as.numeric(d$o) > j ~ X, family = binomial, control = list(epsilon = 1e-12, maxit = 100))); if (max(vapply(cuts, function(m) max(sqrt(diag(vcov(m)))), 0)) < 20) {
    p <- vapply(cuts, fitted, numeric(nrow(d))); A <- lapply(cuts, function(m) vcov(m)); C <- A[[1]] %*% crossprod(Z, Z * p[, 2] * (1 - p[, 1])) %*% A[[2]]; gap <- (coef(cuts[[1]]) - coef(cuts[[2]]))[-1]; V <- (A[[1]] + A[[2]] - C - t(C))[-1, -1]
    say <- function(row, x, df) put("ordr", "same_slopes", row, chi2 = x, df = df, p = pchisq(x, df, lower.tail = FALSE)); say("total", sum(gap * solve(V, gap)), 2); say("x1", gap[[1]]^2 / V[1, 1], 1); say("g2", gap[[2]]^2 / V[2, 2], 1) }
  for (case in c("ordr", "nom")) by_scene(d, c("x1", "g2"), function(row, e, at) { P <- if (case == "ordr") predict(m, e[c("x1", "g2")])$fit else predict(u, e, type = "probs"); put(case, "answer_chances", row, at_value = at, setNames(100 * colMeans(P), paste0("percent|", levels(d$o)))) })
  # The information that is expected, not the one that is seen (SPSS): the average of the second slopes over what every person could have said.
  chance <- function(q, i) { e <- plogis(q[1:2] - sum(X[i, ] * q[3:4])); diff(c(0, e, 1)) }; q <- coef(m); J <- Reduce(`+`, lapply(seq_len(nrow(d)), function(i) { G <- numDeriv::jacobian(chance, q, i = i); crossprod(G / sqrt(chance(q, i))) })); se <- sqrt(diag(solve(J)))
  put("ordr", "answer_limits", "o1|o2", se = se[1]); put("ordr", "answer_limits", "o2|o3", se = se[2]); for (i in 1:2) put("ordr", "ordered_coefficients", c("x1", "g2|bb")[i], wald = (q[[i + 2]] / se[i + 2])^2, df = 1, p = pchisq((q[[i + 2]] / se[i + 2])^2, 1, lower.tail = FALSE), odds_low = exp(q[[i + 2]] - qnorm(.975) * se[i + 2]), odds_high = exp(q[[i + 2]] + qnorm(.975) * se[i + 2]))
}

# --- checkup: everyone is left out in turn and the regression is worked out again.
rest_checkup <- function() {
  d <- cc("y", "x1", "x2"); m <- lm(y ~ x1 + x2, d); n <- nrow(d); a <- lmtest::bptest(m); r <- lmtest::resettest(m, power = 2:3); put("chk", "assumption_checks", "even_spread", df1 = a$parameter[[1]], p = a$p.value[[1]]); put("chk", "assumption_checks", "straight_line", df1 = r$parameter[[1]], df2 = r$parameter[[2]], p = r$p.value[[1]]); put("chk", "assumption_checks", "bell_shape", p = shapiro.test(resid(m))$p.value)
  put("chk", "error_shape", "errors", skewness = psych::skew(resid(m), type = 2), kurtosis = psych::kurtosi(resid(m), type = 2)); far <- pmin(1, 2 * n * pt(-abs(rstudent(m)), m$df.residual - 1)); k <- cooks.distance(m); put("chk", "people_counts", "far_from_line", n = sum(far < .05)); put("chk", "people_counts", "strong_pull", n = sum(k > 1)); put("chk", "people_counts", "some_pull", n = sum(k > 4 / n))
  all <- coef(summary(m)); less <- lapply(seq_len(n), function(i) coef(summary(lm(y ~ x1 + x2, d[-i, ])))); for (v in c("x1", "x2")) { b <- vapply(less, function(e) e[v, 1], 0); p <- vapply(less, function(e) e[v, 4], 0); now <- all[v, 4] < .05; put("chk", "without_one", v, b = all[v, 1], p = all[v, 4], b_highest = max(b), p_lowest = min(p), p_highest = max(p), turning_people = sum((p < .05) != now | now & sign(b) != sign(all[v, 1]))) }
  shown <- which(k > 4 / n | far < .05); shown <- head(shown[order(-k[shown])], 10); for (i in shown) put("chk", "pulling_people", line_of(d, i), actual = d$y[i], predicted = fitted(m)[[i]], leverage = hatvalues(m)[[i]], studentized = rstudent(m)[[i]], cook = k[[i]])
}

# --- find_factors: psych for the measures of the items; the eigenvalues of random answers from the singular values of the same draws.
rest_factors <- function() {
  d <- cc(I); n <- nrow(d); R <- cor(d); k <- KMO(R); b <- cortest.bartlett(R, n); put("efa", "kmo", "items_together", df = b$df, p = b$p.value, n = n); for (v in I) put("efa", "factor_items", v, mean = mean(d[[v]]), sd = sd(d[[v]]), msa = k$MSAi[[v]]); if (k$MSA < .5) return(invisible())
  e <- eigen(R)$values; same_draws(20251225); drawn <- replicate(500, { A <- matrix(0, 6, 6); A[lower.tri(A)] <- rnorm(15); diag(A) <- sqrt(rchisq(6, n - 1:6)); svd(A / sqrt(rowSums(A^2)), 0, 0)$d^2 }); for (i in 1:6) put("efa", "factor_variance", paste0("factor", i), eigenvalue = e[i], eigen_percent = 100 * e[i] / 6, eigen_cum_percent = 100 * sum(e[1:i]) / 6, random_eigen = quantile(drawn[i, ], .95)[[1]])
  h <- smc(R); put_h <- h; for (i in 1:250) { Q <- R; diag(Q) <- h; L <- eigen(Q); L <- L$vectors[, 1:2] %*% diag(sqrt(pmax(L$values[1:2], 0))); now <- rowSums(L^2); far <- max(abs(now - h)); h <- now; if (far < .001) break }
  for (i in 1:6) { put("efa", "factor_items", I[i], initial = put_h[[i]]); put("efa", "factor_loadings", I[i], extraction = h[[i]]) }; own <- colSums(L^2); for (i in 1:2) put("efa", "factor_variance", paste0("factor", i), extracted = own[i], extracted_percent = 100 * own[i] / 6, extracted_cum_percent = 100 * sum(own[1:i]) / 6)
}

# --- weighted.
rest_weighted <- function() {
  d <- D[!is.na(D$w) & !is.na(D$g3), ]; w <- d$w / mean(d$w); put("wgt", "weight_summary", "weights", n = nrow(d), lightest = min(w), effective_n = sum(w)^2 / sum(w^2)); des <- subset(survey::svydesign(~1, weights = ~w, data = d), !is.na(y)); x <- d[!is.na(d$y), ]; k <- nlevels(droplevels(x$g3)); df <- nrow(x) - k
  put("wgt", "weighted_means", "y", n = nrow(x), plain_mean = mean(x$y)); b <- survey::svyby(~y, ~g3, des, survey::svymean, covmat = TRUE); V <- vcov(b); for (i in seq_along(b$y)) { l <- as.character(b$g3[i]); own <- x$y[x$g3 == l]; put("wgt", "weighted_groups", paste0("y|", l), n = length(own), plain_mean = mean(own)); put_low_high("wgt", "weighted_groups", paste0("y|", l), ends(b$y[i], b$se[i], df)) }
  put("wgt", "weighted_tests", "y", df1 = k - 1, df2 = df); q <- combn(k, 2); gap <- b$y[q[1, ]] - b$y[q[2, ]]; se <- sqrt(diag(V)[q[1, ]] + diag(V)[q[2, ]] - 2 * V[t(q)]); p <- unname(holm(2 * pt(-abs(gap / se), df))); for (i in seq_along(gap)) { row <- paste(c("y", as.character(b$g3)[q[, i]]), collapse = "|"); put_low_high("wgt", "weighted_gaps", row, ends(gap[i], se[i], df)); if (k > 2) put("wgt", "weighted_gaps", row, p_holm = p[i]) }
}

# --- raters. Against chance the error is the one of a table without any agreement: psych gets just that table.
rest_raters <- function() {
  d <- cc("i1", "i2"); n <- nrow(d); l <- sort(unique(unlist(d))); T <- table(factor(d$i1, l), factor(d$i2, l)); q <- length(l) - 1; alone <- outer(rowSums(T), colSums(T)) / n; for (i in as.character(l)) put("kap", "judge_table", i, setNames(T[i, ], paste0("count|", l)))
  for (row in if (s %% 2) c("linear", "quadratic") else "plain") { w <- switch(row, linear = 1 - abs(outer(0:q, 0:q, "-")) / q, quadratic = 1 - outer(0:q, 0:q, "-")^2 / q^2, NULL); far <- diff(range(l)); if (row != "plain") w <- 1 - (abs(outer(l, l, "-")) / far)^(1 + (row == "quadratic")); of <- function(T) { k <- suppressWarnings(psych::cohen.kappa(T, w = w, n.obs = n)); if (is.null(w)) c(k$kappa, k$var.kappa) else c(k$weighted.kappa, k$var.weighted) }
    k <- of(T); z <- k[1] / sqrt(of(alone)[2]); put("kap", "kappa", row, z = z, p = 2 * pnorm(-abs(z))); if (row == "plain") put("kap", "kappa", row, luck_percent = 100 * sum(diag(alone)) / n) else put("kap", "kappa", row, agree_percent = 100 * mean(d$i1 == d$i2), ci_low = k[1] - qnorm(.975) * sqrt(k[2]), ci_high = k[1] + qnorm(.975) * sqrt(k[2])) }
  list_of <- function(case, d) { gap <- apply(d, 1, function(x) diff(range(x))); for (i in head(order(-gap), min(10, sum(gap > 0)))) { x <- unlist(d[i, ]); row <- line_of(d, i); if (case == "kap" && s %% 2 == 0) put(case, "disputed_rows", row, agree_percent = 0) else put(case, "disputed_rows", row, lowest = min(x), highest = max(x), gap = max(x) - min(x)) } }
  if (s %% 2) list_of("kap", d) else { d$i2 <- ifelse(d$i1 == d$i2, d$i1, d$i1 + 1); list_of("kap", d) }; list_of("icc", cc(I[1:4]))
}

# --- steadiness: factanal() in the same samples of people for the interval of omega.
rest_omega <- function() {
  d <- cc(I); n <- nrow(d); X <- as.matrix(d); alpha <- function(v) suppressMessages(psych::alpha(d[v], warnings = FALSE)$total$raw_alpha); a <- alpha(I)
  for (row in c("first_second", "odd_even")) { one <- if (row == "odd_even") c(1, 3, 5) else 1:3; two <- setdiff(1:6, one); A <- rowSums(X[, one]); B <- rowSums(X[, two]); r <- cor(A, B); g <- 4 * cov(A, B) / var(A + B); put("omega", "halves", row, items_first = 3, items_second = 3, alpha_first = alpha(one), alpha_second = alpha(two), r = r, guttman = g); put("omega", "halves", row, spearman_brown = 2 * r / (1 + r), spearman_brown_unequal = if (r > 0) 2 * r / (1 + r) else NA); if (row == "first_second") put("omega", "lambdas", "lambda4", value = g) }
  # As close as the search gets: factanal() says no where the last digits still move. In a sample of few people the axis can have
  # several low points. The lowest of four searches counts, and the app may stand in another one or find none. So an end may lie as
  # far away as the samples with a second low point can move it, all to one side.
  axis <- function(S, start = NULL) { for (near in 10^c(1:4, 6)) { f <- tryCatch(factanal(covmat = S, factors = 1, start = start, control = list(opt = list(factr = near, pgtol = 0, maxit = 1000))), error = function(e) NULL); if (!is.null(f)) return(f) }; NULL }
  same_draws(20251225); drawn <- lapply(1:1000, function(i) sample.int(n, replace = TRUE)); two <- 0; w <- unlist(lapply(drawn, function(i) {
    S <- cov(X[i, ]); if (any(diag(S) == 0)) return(NULL); fits <- Filter(Negate(is.null), lapply(list(NULL, rep(.3, 6), rep(.6, 6), rep(.9, 6)), function(start) axis(S, start))); if (!length(fits)) return(NULL)
    high <- vapply(fits, function(f) f$criteria[["objective"]], 0); if (diff(range(high)) > 1e-6) two <<- two + 1; f <- fits[[which.min(high)]]; e <- sqrt(diag(S)); common <- sum(f$loadings[, 1] * e)^2; common / (common + sum(f$uniquenesses * e^2)) }))
  put("omega", "omega", "scale", alpha = a, items = 6, n = n); if (length(w) < 900) return(put_low_high("omega", "omega", "scale", c(NA, NA)))
  for (side in 1:2) { p <- c(.025, .975)[side]; end <- quantile(w, p, type = 6)[[1]]; far <- quantile(w, pmin(pmax(p + c(-1, 1) * two / length(w), 0), 1), type = 6); add("omega", paste0("omega/scale/", c("ci_low", "ci_high")[side]), end, within = if (two) max(abs(far - end)) + 1e-5 else NA) }
}

# --- cause_map.
rest_causes <- function() {
  d <- cc("y", "x1", "x2"); size <- sd(d$x1) / sd(d$y); for (row in c("alone", "held")) { m <- if (row == "alone") lm(y ~ x1, d) else lm(y ~ x1 + x2, d); a <- coef(summary(m))["x1", ]; ci <- confint(m)["x1", ]; put("cmap", "map_effect", row, b = a[[1]], se = a[[2]], t = a[[3]], p = a[[4]], ci_low = ci[[1]], ci_high = ci[[2]], std_effect = a[[1]] * size) }
  put("cmap", "overturn", "x1", partial_r2 = 100 * sensemakr::partial_r2(m, "x1")[[1]]); like <- function(times) tryCatch(suppressWarnings(sensemakr::ovb_bounds(m, "x1", benchmark_covariates = "x2", kd = times)), error = function(e) NULL); for (i in 1:3) if (!is.null(like(i)) && nrow(like(i))) put("cmap", "hidden_cause", paste0("x2|x", i), times = i)
  # How many times as strong as x2 a missing cause has to be until nothing is left, and until it is no longer clear.
  way <- sign(a[[1]]); if (ci[[1]] * ci[[2]] > 0) { left <- function(times, sure) { x <- like(times); if (is.null(x) || !nrow(x)) return(NA); way * x$adjusted_estimate - sure * qt(.975, m$df.residual - 1) * x$adjusted_se }
    first <- function(sure) { at <- c(seq(.25, 10, .25), 11:100); v <- 1; for (t in at) { now <- left(t, sure); if (is.na(now)) return(NA); if (now <= 0) return(uniroot(left, c(max(1e-9, t - if (t > 10) 1 else .25), t), sure = sure, tol = 1e-12)$root) }; NA }; u <- first(1); if (!is.na(u)) put("cmap", "hidden_limit", "x2", times_unclear = u, times_gone = first(0)) }
}

# --- moderation: the lines of the picture and where the relationship starts to be clear.
rest_moderation <- function() {
  d <- cc("y", "x1", "x2", "x3"); m <- lm(y ~ x1 * x2 + x3, d); V <- if (s %% 2) hc3(m) else vcov(m); q <- quantile(d$x2, c(.16, .5, .84), type = 6); x <- quantile(d$x1, c(.16, .84), type = 6)
  for (i in 1:3) { y <- predict(m, data.frame(x1 = x, x2 = q[[i]], x3 = mean(d$x3))); put("mod", "lines", c("p16", "p50", "p84")[i], x_low = x[[1]], y_low = y[[1]], x_high = x[[2]], y_high = y[[2]]) }
  p <- function(w) { L <- c(0, 1, 0, 0, w); pt(-abs(sum(L * coef(m)) / sqrt(drop(L %*% V %*% L))), m$df.residual) * 2 }; w <- seq(min(d$x2), max(d$x2), length.out = 4001); now <- vapply(w, p, 0) < .05; turn <- vapply(which(diff(now) != 0), function(i) uniroot(function(w) qnorm(p(w)) - qnorm(.05), w[i + 0:1], tol = 1e-13)$root, 0); edge <- c(w[1], turn, w[4001])
  for (i in seq_along(edge[-1])) { at <- mean(edge[i + 0:1]); put("mod", "regions", paste0("region", i), from = edge[i], to = edge[i + 1], percent = 100 * mean(d$x2 >= edge[i] & (d$x2 < edge[i + 1] | i == length(edge) - 1)), direction = if (p(at) < .05) sign(coef(m)[["x1"]] + coef(m)[["x1:x2"]] * at) else 0) }
}

# --- blocks, partial, repeated, known_number, many_choices.
rest_steps <- function() { d <- cc("y", "x1", "g3", "x2"); before <- 1; for (i in 1:2) { m <- lm(if (i == 1) y ~ x1 else y ~ x1 + g3 + x2, d); put("blocks", "block_steps", paste0("step", i), df1 = length(coef(m)) - before, df2 = m$df.residual); before <- length(coef(m)) } }
rest_partial <- function() {
  d <- cc("y", "x1", "i1", "x2", "g3"); how <- if (s %% 2) "spearman" else "pearson"; if (s %% 2) for (v in c("y", "x1", "i1", "x2")) d[[v]] <- rank(d[[v]]); q <- ncol(model.matrix(~ x2 + g3, d)) - 1
  for (p in list(c("y", "x1"), c("y", "i1"), c("x1", "i1"))) { w <- cor.test(d[[p[1]]], d[[p[2]]]); r <- cor(resid(lm(reformulate(c("x2", "g3"), p[1]), d)), resid(lm(reformulate(c("x2", "g3"), p[2]), d))); e <- sqrt((if (how == "spearman") 1 + r^2 / 2 else 1) / (nrow(d) - 3 - q)); put("part", "partial_pairs", paste(p, collapse = "|"), r_plain = w$estimate[[1]], p_plain = w$p.value, ci_high = tanh(atanh(r) + qnorm(.975) * e), df = nrow(d) - 2 - q) }
}
rest_repeated <- function() {
  d <- cc("x1", "x2", "x3", "y"); m <- lm(as.matrix(d) ~ 1); a <- summary(Anova(m, idata = data.frame(t = factor(1:4)), idesign = ~t, type = 3), multivariate = FALSE); e <- c(greenhouse_geisser = a$pval.adjustments["t", 1], huynh_feldt = min(1, a$pval.adjustments["t", 3]))
  for (row in names(e)) put("rep", "repeated_anova", row, f = a$univariate.tests["t", "F value"], df1 = 3 * e[[row]], df2 = 3 * m$df.residual * e[[row]]); put("rep", "repeated_mauchly", "mauchly", df = 4 * 3 / 2 - 1); for (v in c("y", "x1")) put("known", "known_tests", v, known = 9)
}
rest_ticks <- function() { P <- sapply(D[I[1:3]], function(x) !is.na(x) & x >= 4); P <- P[rowSums(P) > 0 & !is.na(D$g3), ]; put("ticks", "choice_counts", "total", n = sum(P), answers_percent = 100, people_percent = 100 * sum(P) / nrow(P)) }

# --- answer_map: MASS::corresp gives the scores of the answers, and the shares follow from them.
map_axes <- function(case, d) { for (i in seq_along(d)) put(case, "crossmap_axes", paste0("axis", i), singular = d[i], inertia = d[i]^2, percent = 100 * d[i]^2 / sum(d^2), cum_percent = 100 * sum(d[1:i]^2) / sum(d^2)); d }
rest_map <- function() {
  T <- table(cc("o", "g3")); T <- T[rowSums(T) > 0, colSums(T) > 0]; k <- min(dim(T)) - 1; w <- suppressWarnings(chisq.test(T, correct = FALSE)); n <- sum(T); put("amap", "crossmap_test", "pearson", df = w$parameter[[1]], p = w$p.value, inertia = w$statistic[[1]] / n)
  m <- MASS::corresp(matrix(T, nrow(T)), nf = k); d <- map_axes("amap", m$cor[1:k]); if (k < 2) return(invisible())
  # A map can be turned over. The answer of the rows with the largest part in an axis stands on its right.
  R <- m$rscore; C <- m$cscore; turn <- vapply(1:2, function(j) { part <- abs(R[, j]) * sqrt(rowSums(T)); sign(R[which(part > max(part) - 1e-8 * sqrt(n))[1], j]) }, 0)
  for (side in c("rows", "columns")) { X <- if (side == "rows") R else C; mass <- if (side == "rows") rowSums(T) / n else colSums(T) / n; from_all <- drop(X[, 1:k]^2 %*% d^2); for (i in seq_along(mass)) { at <- X[i, 1:2] * d[1:2] * turn; part <- ifelse(d[1:2] > 1e-8 * d[1], 100 * mass[[i]] * X[i, 1:2]^2, NA); put("amap", paste0("crossmap_", side), names(mass)[i], n = n * mass[[i]], mass_percent = 100 * mass[[i]], axis1 = at[1], axis2 = at[2], part1 = part[1], part2 = part[2], shown_percent = 100 * sum(at^2) / from_all[[i]]) } }
}

# --- importance and mediation: the same people drawn again, and every regression from the correlations or by lm.fit().
rest_importance <- function() {
  d <- as.matrix(cc("y", "x1", "x2", "x3")); n <- nrow(d); X <- colnames(d)[-1]
  shares_in <- function(d) { R <- cor(d); r2 <- function(v) if (length(v)) sum(R[v, "y"] * solve(R[v, v], R[v, "y"])) else 0; vapply(X, function(v) { o <- setdiff(X, v); r2(v) / 3 + (r2(c(v, o[1])) - r2(o[1]) + r2(c(v, o[2])) - r2(o[2])) / 6 + (r2(X) - r2(o)) / 3 }, 0) }
  own <- shares_in(d); same_draws(20251225); B <- t(vapply(1:2000, function(i) shares_in(d[sample.int(n, n, TRUE), ]), own)); first <- X[apply(B, 1, which.max)]; far <- function(x) quantile(x, c(.025, .975), type = 6, names = FALSE)
  for (v in X) { put("imp", "importance", v, setNames(100 * far(B[, v]), c("ci_low_percent", "ci_high_percent")), leads_percent = 100 * mean(first == v)) }; put("imp", "importance", "together", of_explained_percent = 100)
  o <- X[order(-own)][1:2]; put("imp", "importance_gap", paste(o, collapse = "|"), difference_percent = 100 * (own[[o[1]]] - own[[o[2]]]), setNames(100 * far(B[, o[1]] - B[, o[2]]), c("ci_low_percent", "ci_high_percent")))
}
rest_paths <- function() {
  d <- as.matrix(cc("y", "x1", "x2", "i1", "x3")); n <- nrow(d); route <- function(d) { b <- .lm.fit(cbind(1, d[, c("x1", "x2", "i1", "x3")]), d[, "y"]); if (b$rank < 5) return(rep(NA, 3)); b <- b$coefficients; a <- .lm.fit(cbind(1, d[, c("x1", "x3")]), d[, c("x2", "i1")])$coefficients; x <- a[2, ] * b[3:4]; c(x, sum(x)) }
  own <- route(d); same_draws(20251225); B <- vapply(1:5000, function(i) route(d[sample.int(n, n, TRUE), ]), own); B <- B[, !is.na(B[1, ])]; rows <- c("x1|x2|y", "x1|i1|y", "total_indirect"); for (i in 1:3) { q <- quantile(B[i, ], c(.025, .975), type = 6, names = FALSE); put("med", "indirect", rows[i], boot_se = sd(B[i, ]), boot_low = q[1], boot_high = q[2]) }
  put("med", "indirect", "total_indirect", std_effect = own[3] * sd(d[, "x1"]) / sd(d[, "y"])); gap <- B[1, ] - B[2, ]; q <- quantile(gap, c(.025, .975), type = 6, names = FALSE); put("med", "route_contrasts", "route1-route2", b = own[1] - own[2], boot_se = sd(gap), boot_low = q[1], boot_high = q[2])
}

# --- the other ways of an analysis: three judges, experts, the same people twice, a category of several groups, known shares.
# The kappa of Fleiss from the pairs of judges. Its error is what each row moves when it counts a little more (Gwet, 2008).
rest_judges <- function() {
  d <- cc("i1", "i2", "i3"); n <- nrow(d); m <- 3; l <- sort(unique(unlist(d))); two <- combn(3, 2, simplify = FALSE); same <- vapply(two, function(q) mean(d[[q[1]]] == d[[q[2]]]), 0); name <- vapply(two, function(q) paste(names(d)[q], collapse = "|"), "")
  of <- function(q, kind) { gap <- abs(outer(l, l, "-")) / diff(range(l)); w <- switch(kind, linear = 1 - gap, quadratic = 1 - gap^2, NULL); k <- suppressWarnings(psych::cohen.kappa(table(factor(d[[q[1]]], l), factor(d[[q[2]]], l)), w = w, n.obs = n)); if (is.null(w)) k$kappa else k$weighted.kappa }
  for (kind in if (s %% 2) c("linear", "quadratic") else "plain") { k <- vapply(two, of, 0, kind); column <- if (kind == "plain") "kappa" else paste0("kappa_", kind); for (i in 1:3) put("jud3", "kappa_pairs", name[i], setNames(k[i], column)); put("jud3", "kappa_pairs", "average_pair", setNames(mean(k), column)) }
  for (i in 1:3) put("jud3", "kappa_pairs", name[i], agree_percent = 100 * same[i]); put("jud3", "kappa_pairs", "average_pair", agree_percent = 100 * mean(same))
  # Kendall's W is Friedman's test with the judges as the people and the rows as the times.
  if (s %% 2) { h <- friedman.test(t(as.matrix(d))); chi <- h$statistic[[1]]; return(put("jud3", "kendall_w", "all_judges", w = chi / (m * (n - 1)), chi2 = chi, df = h$parameter[[1]], p = h$p.value)) }
  X <- sapply(l, function(v) rowSums(d == v)); met <- rowMeans(sapply(two, function(q) d[[q[1]]] == d[[q[2]]])); share <- function(w) colSums(X * w) / (m * sum(w)); kappa <- function(w) { luck <- sum(share(w)^2); (sum(met * w) / sum(w) - luck) / (1 - luck) }
  one <- rep(1, n); k <- kappa(one); moved <- n * numDeriv::grad(kappa, one); se <- sqrt(sum(moved^2) / (n * (n - 1))); p <- share(one); v <- p * (1 - p); z <- k / sqrt(2 * (sum(v)^2 - sum(v * (1 - 2 * p))) / (n * m * (m - 1) * sum(v)^2))
  put("jud3", "fleiss", "all_judges", agree_percent = 100 * mean(met), luck_percent = 100 * sum(p^2), kappa = k, se = se, ci_low = max(-1, k - qt(.975, n - 1) * se), ci_high = min(1, k + qt(.975, n - 1) * se), z = z, p = 2 * pnorm(-abs(z)))
  # One answer against all others is the same kappa with two answers.
  for (j in seq_along(l)) { yes <- d == l[j]; apart <- mean(sapply(two, function(q) yes[, q[1]] != yes[, q[2]])); k <- 1 - apart / (2 * v[j]); z <- k * sqrt(n * m * (m - 1) / 2); put("jud3", "fleiss_answers", as.character(l[j]), share_percent = 100 * p[j], kappa = k, z = z, p = 2 * pnorm(-abs(z))) }
}
# Lynn (1986), Lawshe (1975) and Polit, Beck and Owen (2007), who take out the agreement that luck gives.
rest_experts <- function() {
  yes <- sapply(I[1:4], function(v) sum(D[[v]] >= 4, na.rm = TRUE)); n <- sapply(I[1:4], function(v) sum(!is.na(D[[v]]))); part <- yes / n
  for (v in I[1:4]) { luck <- choose(n[[v]], yes[[v]]) / 2^n[[v]]; need <- qbinom(.95, n[[v]], .5) + 1; put("exp", "content_items", v, experts = n[[v]], accepted = yes[[v]], accepted_percent = 100 * part[[v]], cvr = (yes[[v]] - n[[v]] / 2) / (n[[v]] / 2), kappa_modified = (part[[v]] - luck) / (1 - luck), needed = if (need > n[[v]]) NA else need, p = binom.test(yes[[v]], n[[v]], alternative = "greater")$p.value) }
  put("exp", "content_scale", "items_together", items = 4, accepted_percent = 100 * mean(part), full_percent = 100 * mean(yes == n), cvr = mean((yes - n / 2) / (n / 2)))
}
rest_twice <- function() {
  d <- cc("i1", "i2"); w <- cor.test(d$i1, d$i2); left <- summary(aov(v ~ who + time, data.frame(v = c(d$i1, d$i2), who = factor(rep(seq_len(nrow(d)), 2)), time = gl(2, nrow(d)))))[[1]][["Mean Sq"]]; off <- sqrt(max(0, (left[2] - left[3]) / nrow(d)) + left[3])
  put("twi", "twice", "i1|i2", n = nrow(d), r = w$estimate[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], p = w$p.value, sem = off, smallest_change = qnorm(.975) * sqrt(2) * off); raters("twi", d, c("twice_stats", "twice_icc", "twice_gap"))
}
rest_waiting_pairs <- function() {
  d <- cc("time", "ev", "g3", "x1"); d$g3 <- droplevels(d$g3); d$seen <- d$ev == "seen"; test <- function(d) { h <- survdiff(Surv(time, seen) ~ g3, d); q <- length(h$n) - 1; c(h$chisq, q, pchisq(h$chisq, q, lower.tail = FALSE)) }
  put("wai3", "logrank", "logrank", setNames(test(d), c("chi2", "df", "p"))); two <- combn(levels(d$g3), 2, simplify = FALSE); all <- sapply(two, function(q) { x <- d[d$g3 %in% q, ]; x$g3 <- droplevels(x$g3); if (any(x$seen)) test(x) else c(NA, 1, NA) }); p <- p.adjust(all[3, ], "holm")
  for (i in seq_along(two)) put("wai3", "logrank_pairs", paste(two[[i]], collapse = "|"), chi2 = all[1, i], df = 1, p = all[3, i], p_holm = p[i])
}
rest_several <- function() {
  say <- function(case, table, m, name) { h <- anova(m, type = 3)[name, ]; put(case, table, "g3", f = h$`F value`, df1 = h$NumDF, df2 = h$DenDF, p = h$`Pr(>F)`) }
  d <- cc("y", "place", "x1", "g3"); say("nes3", "nested_tests", lmerTest::lmer(y ~ x1 + g3 + (1 | place), d, control = close_search()), "g3")
}
# Errors by place, which clubSandwich works out from the whole matrices of each place.
rest_by_place <- function() {
  d <- cc("y", "place", "x1", "g3"); d$g3 <- droplevels(d$g3); d$place <- droplevels(d$place); m <- lmerTest::lmer(y ~ x1 + g3 + (1 | place), d, control = close_search())
  a <- clubSandwich::coef_test(m, vcov = "CR2", test = "Satterthwaite"); rows <- c("constant", "x1", levels(d$g3)[-1]); for (i in seq_along(rows)) put_estimate("nesp", "nested_by_place", rows[i], a$beta[i], a$SE[i], a$df_Satt[i], c("b", "se", "df", "t", "p", "ci_low", "ci_high"))
  if (nlevels(d$g3) > 2) { h <- clubSandwich::Wald_test(m, clubSandwich::constrain_zero(3:length(rows)), vcov = "CR2", test = "HTZ"); if (h$df_denom > 0) put("nesp", "nested_place_tests", "g3", f = h$Fstat, df1 = h$df_num, df2 = h$df_denom, p = h$p_val) }
}
rest_several_lines <- function() {
  waves <- c("i1", "i2", "i3"); d <- D[!is.na(D$g3) & rowSums(!is.na(D[waves])) > 0, ]; l <- do.call(rbind, lapply(1:3, function(i) data.frame(id = seq_len(nrow(d)), t = c(0, 1, 3)[i], v = d[[waves[i]]], g3 = d$g3))); l <- l[!is.na(l$v), ]
  f <- v ~ t * g3 + (t | id); m <- to_the_end(f, l, lmerTest::lmer(f, l, control = close_search(1e-10))); h <- anova(m, type = 3)["t:g3", ]; put("gro3", "growth_tests", "g3", f = h$`F value`, df1 = h$NumDF, df2 = h$DenDF, p = h$`Pr(>F)`)
}
# Several results in one table: each as if it stood alone, by oneway.test and by cor.test, and Holm over all of them.
rest_outcomes <- function() {
  all <- c("y", "x1", "x2"); p <- c(); for (v in all) {
    d <- cc(v, "g3"); d$g3 <- factor(d$g3, levels(droplevels(D$g3))); n <- table(d$g3); s <- tapply(d[[v]], d$g3, sd); if (any(n < 2) || any(s == 0)) next
    w <- oneway.test(d[[v]] ~ d$g3); a <- anova(lm(d[[v]] ~ d$g3)); p[v] <- w$p.value; for (l in names(n)) put("out3", "outcome_groups", v, setNames(c(n[[l]], mean(d[[v]][d$g3 == l]), s[[l]]), paste0(c("n|", "mean|", "sd|"), l)))
    put("out3", "outcome_tests", v, f = w$statistic[[1]], df1 = w$parameter[[1]], df2 = w$parameter[[2]], p = w$p.value, eta_squared = effectsize::eta_squared(lm(d[[v]] ~ d$g3), ci = NULL, verbose = FALSE)$Eta2); far <- ends_of_f(a[1, 4], a[1, 1], a[2, 1]); put_low_high("out3", "outcome_tests", v, far / (far + nrow(d)), "effect")
  }
  for (v in names(p)) put("out3", "outcome_tests", v, p_holm = holm(p)[[v]])
}
rest_relations <- function() {
  all <- c("y", "x1", "x2", "i1"); h <- lapply(all, function(v) { d <- cc(v, "x3"); w <- cor.test(~ d[[v]] + d$x3); put("outn", "outcome_relations", v, n = nrow(d), mean = mean(d[[v]]), sd = sd(d[[v]]), r = w$estimate[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], p = w$p.value); w$p.value })
  for (i in seq_along(all)) put("outn", "outcome_relations", all[i], p_holm = holm(unlist(h))[[i]])
}
# What a map says about the answers when an arrow is not there: two columns share nothing once others are held, so the
# one adds nothing to a line for the other.
rest_gaps <- function() {
  of <- function(a, b, held) { d <- cc(a, b, held); small <- lm(reformulate(c("1", held), a), d); big <- lm(reformulate(c("1", held, b), a), d); f <- anova(small, big); r <- sqrt(f$`Sum of Sq`[2] / f$RSS[1]); if (f$Df[2] == 1) r <- r * sign(coef(big)[[b]]); c(r = r, n = nrow(d), p = f$`Pr(>F)`[2]) }
  all <- rbind(of("y", "x2", c("x1", "g3")), of("x1", "g3", "x2"), of("x2", "g3", character())); rows <- c("x2|y|x1|g3", "g3|x1|x2", "x2|g3"); for (i in 1:3) put("cgap", "map_checks", rows[i], all[i, 1:3], p_holm = holm(all[, "p"])[[i]])
}
# survey::rake() for the weights of a population in which each group is one part larger than the one before.
rest_rake <- function() {
  d <- D[!is.na(D$g2) & !is.na(D$g3), ]; d$g2 <- droplevels(d$g2); d$g3 <- droplevels(d$g3); known <- list(g2 = 3 + 0:(nlevels(d$g2) - 1), g3 = 2 + 0:(nlevels(d$g3) - 1)); known <- lapply(known, function(x) x / sum(x)); margin <- function(v) setNames(data.frame(factor(levels(d[[v]]), levels(d[[v]])), nrow(d) * known[[v]]), c(v, "Freq"))
  w <- weights(survey::rake(survey::svydesign(~1, weights = ~1, data = d), list(~g2, ~g3), list(margin("g2"), margin("g3")), control = list(maxit = 5000, epsilon = 1e-11, verbose = FALSE))); w <- w / mean(w)
  for (v in names(known)) for (i in seq_along(known[[v]])) { its <- d[[v]] == levels(d[[v]])[i]; put("rake", "weight_shares", paste(v, levels(d[[v]])[i], sep = "|"), n = sum(its), sample_percent = 100 * mean(its), population_percent = 100 * known[[v]][i], person_weight = mean(w[its])) }
  put("rake", "weight_summary", "weights", n = nrow(d), lightest = min(w), heaviest = max(w), design_effect = mean(w^2) / mean(w)^2, effective_n = sum(w)^2 / sum(w^2)); d$w <- w; answered <- d$b[!is.na(d$b)]; for (l in unique(answered)) { d$its <- as.numeric(d$b == l); u <- subset(survey::svydesign(~1, weights = ~w, data = d), !is.na(its)); s <- survey::svyciprop(~its, u, method = "logit", df = length(answered) - 1); put("rake", "weighted_shares@b", l, n = sum(answered == l), sample_percent = 100 * mean(answered == l), weighted_percent = 100 * s[[1]], se_percent = 100 * survey::SE(survey::svymean(~its, u))[[1]], low_percent = 100 * attr(s, "ci")[[1]], high_percent = 100 * attr(s, "ci")[[2]]) }; m <- survey::svymean(~y, subset(survey::svydesign(~1, weights = ~w, data = d), !is.na(y))); put("rake", "weighted_means", "y", weighted_mean = coef(m)[[1]], se = survey::SE(m)[[1]])
}
rest_share <- function() { x <- D$b[!is.na(D$b)]; k <- sum(x == "yes"); n <- length(x); far <- 100 * suppressWarnings(prop.test(k, n, correct = FALSE))$conf.int; put("share", "known_share", "yes", n = k, answered = n, share_percent = 100 * k / n, low_percent = far[1], high_percent = far[2], known_percent = 40, p = binom.test(k, n, .4)$p.value) }
rest_cells <- function() {
  T <- table(cc("i1", "i2")); map_axes("map2", MASS::corresp(matrix(T, nrow(T)), nf = min(dim(T)) - 1)$cor[1:(min(dim(T)) - 1)]); w <- suppressWarnings(chisq.test(T, correct = FALSE)); z <- w$stdres; p <- z; p[] <- p.adjust(2 * pnorm(-abs(z)), "holm"); clear <- which(p < .05, arr.ind = TRUE); clear <- clear[order(-abs(z[clear])), , drop = FALSE]
  for (i in seq_len(nrow(clear))) { at <- clear[i, , drop = FALSE]; put("map2", "crossmap_cells", paste(rownames(T)[at[1]], colnames(T)[at[2]], sep = "|"), n = T[at], expected_n = w$expected[at], residual = z[at], p_holm = p[at]) }
}

rest <- list(agr = rest_agreement, mixd = rest_mixed, nested = rest_nested, grow = rest_growth, gro2 = function() rest_growth("gro2", c("i1", "i2", "i3")), miss = rest_missing,
  t = rest_groups, chi = rest_crosstab, desc = rest_descriptives, two = rest_factorial, wait = rest_waiting, cnt = rest_counts, logit = rest_logit, ordr = rest_answers, chk = rest_checkup, efa = rest_factors, wgt = rest_weighted, kap = rest_raters, omega = rest_omega, cmap = rest_causes, mod = rest_moderation,
  blocks = rest_steps, part = rest_partial, rep = rest_repeated, ticks = rest_ticks, amap = rest_map, imp = rest_importance, med = rest_paths,
  jud3 = rest_judges, exp = rest_experts, twi = rest_twice, wai3 = rest_waiting_pairs, nes3 = rest_several, nesp = rest_by_place, gro3 = rest_several_lines, rake = rest_rake, share = rest_share, map2 = rest_cells, cgap = rest_gaps, out3 = rest_outcomes, outn = rest_relations)
