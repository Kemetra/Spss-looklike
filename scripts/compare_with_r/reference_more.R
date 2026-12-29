# Reference values for the analyses that came after the first round, on the same made-up files. Read by reference.R.
#
# A package gives the number wherever one exists. "By hand" means that the published rule is written out here once
# more, on its own and mostly the slow way (really leaving a person out, trying every place), without a line of the
# app. Where chance is a part of an analysis there are two ways. `same_draws` repeats the random draws with the seed
# that the app writes beside its result, and the numbers have to be equal. Otherwise `within` says how far two runs
# with other draws may lie apart: four standard errors of that difference.

# By hand: the regression really is fitted again without the hidden people.
more_prediction <- function() {
  d <- cc("y", "x1", "x2", "g3"); d <- d[order(d$y, d$x1, d$x2, d$g3 == "kb", d$g3 == "kc", d$g3 == "kd", d$g3 == "ke"), ]; n <- nrow(d); f <- y ~ x1 + x2 + g3; m <- lm(f, d)
  score <- function(row, e, a) put("predict", "prediction", row, r2 = 1 - sum(e^2) / sum(a^2), mae = mean(abs(e)), rmse = sqrt(mean(e^2)))
  score("same_people", resid(m), d$y - mean(d$y))
  away <- function(out) { r <- lm(f, d[!out, ]); if (anyNA(coef(r)) || !all(d$g3[out] %in% d$g3[!out])) NULL else list(e = d$y[out] - predict(r, d[out, ]), a = d$y[out] - mean(d$y[!out])) }
  one <- lapply(seq_len(n), function(i) away(seq_len(n) == i)); e <- vapply(one, `[[`, 0, "e"); a <- vapply(one, `[[`, 0, "a"); score("new_people", e, a); score("average_only", a, a)
  half <- vapply(seq_len(n), function(i) { p <- predict(lm(f, d[-i, ]), d[i, ], interval = "prediction"); (p[3] - p[2]) / 2 }, 0); put("predict", "prediction_range", "one_person", half_width = mean(half), inside = 100 * mean(abs(e) <= half))
  # Up to ten groups by the guess of the whole regression; people with the same guess stay together, and a rest below half a group joins the last one.
  guess <- signif(fitted(m), 12); size <- n / min(10, n %/% 10); part <- integer(n); k <- 1; for (g in sort(unique(guess))) { part[guess == g] <- k; if (sum(part == k) >= size - .5) k <- k + 1 }; if (k > 1 && sum(part == k) < size / 2) part[part == k] <- k - 1
  for (k in unique(sort(part))) { y <- d$y[part == k]; put("predict", "prediction_groups", paste0("group", k), n = length(y), predicted = mean(y - e[part == k]), actual = mean(y), setNames(if (length(y) < 10) c(NA, NA) else quantile(y, c(.1, .9), type = 6), c("low80", "high80"))) }
  set.seed(20251225); rounds <- list()
  while (length(rounds) < 20) { part <- sample(rep_len(1:10, n)); each <- lapply(1:10, function(k) away(part == k)); if (any(vapply(each, is.null, NA))) next; e <- unlist(lapply(each, `[[`, "e")); a <- unlist(lapply(each, `[[`, "a")); rounds[[length(rounds) + 1]] <- c(1 - sum(e^2) / sum(a^2), mean(abs(e)), sqrt(mean(e^2))) }
  r <- colMeans(do.call(rbind, rounds)); put("predict", "prediction", "new_tenths", r2 = r[1], mae = r[2], rmse = r[3])
}

# Which people a rule leaves out, and each way with the package that has it.
beyond <- function(x, times) { q <- quantile(x, c(.25, .75), type = 6); x < q[1] - times * diff(q) | x > q[2] + times * diff(q) }
rules_that_count <- function(rules) rules[!duplicated(lapply(rules, unname))]
# Does a way say the same as the first one: clear on the same side, or not clear either? And how many of each kind do.
same_as_first <- function(case, all, sets = NULL) {
  clear <- all$p < .05; same <- if (clear[1]) clear & all$side == all$side[1] else !clear; for (i in seq_len(nrow(all))) put(case, "shake", all$row[i], same = as.numeric(same[i]))
  count <- function(row, these) put(case, "shake_choices", row, ways = length(these), same_result = length(which(these)), other_result = length(which(!these)), not_calculated = sum(is.na(these)))
  count("all_ways", same); for (by in c("how", "rule", if (!is.null(sets)) "set")) { x <- all[[by]]; if (length(unique(x)) > 1) for (l in unique(x)) count(if (by == "set") sets[[l]] else l, same[x == l]) }
}

more_shake <- list(shk = function() {
  d <- cc("y", "x1", "x2", "g3"); m <- lm(y ~ x1 + x2 + g3, d); far <- rstudent(m); pull <- cooks.distance(m)
  rules <- rules_that_count(list(all = rep(TRUE, nrow(d)), no_residual = abs(far) <= 3, no_pull = pull <= 4 / nrow(d)))
  all <- NULL; for (set in c("", "without|x2")) for (rule in names(rules)) {
    # HC3 has no answer when someone alone has a group; the app then leaves the whole way out. So it does
    # when nobody stays of the group that the others are compared with.
    r <- lm(if (set == "") y ~ x1 + x2 + g3 else y ~ x1 + g3, droplevels(d[rules[[rule]], ]))
    lost <- anyNA(coef(r)) || !levels(d$g3)[1] %in% d$g3[rules[[rule]]]; for (how in c("usual", "hc3")) { V <- if (how == "usual") vcov(r) else sandwich::vcovHC(r, type = "HC3"); w <- lmtest::coeftest(r, vcov. = V)["x1", ]; h <- if (lost) NA else qt(.975, r$df.residual) * w[[2]]; put("shk", "shake", paste(c(how, rule, if (nzchar(set)) set), collapse = "|"), estimate = if (is.finite(h)) w[[1]] else NA, ci_low = w[[1]] - h, ci_high = w[[1]] + h, p = if (lost) NA else w[[4]], n = nobs(r)); all <- rbind(all, data.frame(row = paste(c(how, rule, if (nzchar(set)) set), collapse = "|"), how, rule, set = if (nzchar(set)) set else "all_factors", p = if (is.finite(h)) w[[4]] else NA, side = sign(w[[1]]))) }
  }
  same_as_first("shk", all, c(all_factors = "all_factors", "without|x2" = "without|x2"))
}, shg = function() {
  d <- cc("y", "g2"); rules <- rules_that_count(list(all = rep(TRUE, nrow(d)), no_extreme = !as.logical(ave(d$y, d$g2, FUN = function(x) beyond(x, 3))), no_far = !as.logical(ave(d$y, d$g2, FUN = function(x) beyond(x, 1.5)))))
  all <- NULL; for (rule in names(rules)) {
    k <- d[rules[[rule]], ]; say <- function(how, p, side) all <<- rbind(all, data.frame(row = paste(how, rule, sep = "|"), how, rule, p, side))
    for (how in c("welch", "equal")) { w <- t.test(y ~ g2, k, var.equal = how == "equal"); put("shg", "shake", paste(how, rule, sep = "|"), estimate = -diff(w$estimate)[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], p = w$p.value, n = nrow(k)); say(how, w$p.value, sign(w$statistic[[1]])) }
    # Hodges and Lehmann by hand: the middle of all differences, and the ones that the rank test still allows.
    a <- k$y[k$g2 == "aa"]; b <- k$y[k$g2 == "bb"]; gaps <- sort(round(outer(a, b, "-"), 9)); N <- nrow(k); ties <- table(k$y); spread <- length(a) * length(b) / 12 * (N + 1 - sum(ties^3 - ties) / (N * (N - 1))); at <- max(1, floor(length(gaps) / 2 - qnorm(.975) * sqrt(spread)))
    p <- if (N <= 50) coin::pvalue(coin::wilcox_test(y ~ g2, k, distribution = "exact")) else wilcox.test(y ~ g2, k, exact = FALSE, correct = FALSE)$p.value
    put("shg", "shake", paste("ranks", rule, sep = "|"), estimate = median(gaps), ci_low = gaps[at], ci_high = rev(gaps)[at], p = p, n = N); say("ranks", p, sign(mean(sign(gaps))))
  }
  same_as_first("shg", all)
}, shc = function() {
  d <- cc("y", "x1"); rules <- rules_that_count(list(all = rep(TRUE, nrow(d)), no_extreme = !(beyond(d$y, 3) | beyond(d$x1, 3)), no_far = !(beyond(d$y, 1.5) | beyond(d$x1, 1.5))))
  all <- NULL; for (rule in names(rules)) { k <- d[rules[[rule]], ]; n <- nrow(k); for (how in c("kendall", "pearson", "spearman")) {
    w <- cor.test(k$y, k$x1, method = how, exact = FALSE); r <- w$estimate[[1]]; p <- if (how == "spearman") cor.test(rank(k$y), rank(k$x1))$p.value else w$p.value
    e <- switch(how, pearson = 1 / sqrt(n - 3), spearman = sqrt((1 + r^2 / 2) / (n - 3)), kendall = sqrt(.437 / (n - 4))); put("shc", "shake", paste(how, rule, sep = "|"), estimate = r, ci_low = tanh(atanh(r) - qnorm(.975) * e), ci_high = tanh(atanh(r) + qnorm(.975) * e), p = p, n = n); all <- rbind(all, data.frame(row = paste(how, rule, sep = "|"), how, rule, p, side = sign(r))) } }
  same_as_first("shc", all)
}, sht = function() shaken_twice("sht", c("x1", "x2"), c("paired", "signed")), shw = function() shaken_twice("shw", c("i1", "i2"), c("signed", "paired")), shm = function() shaken_route("shm", "g3", FALSE), shn = function() shaken_route("shn", NULL, TRUE))
# An indirect relationship of x1 with y: through x2 alone beside i1, or by every route of the chain x2 and i1. Every sample of
# people is a regression of its own, by the same draws. What is drawn from the coefficients goes by draws of our own, a
# million of them, so the app may be as far from it as chance takes its 100,000.
shaken_route <- function(case, debated, chain) {
  held <- c("x3", debated); d <- cc("y", "x1", "x2", "i1", held); V <- function(m) if (s %% 2 == 1) hc3(m) else vcov(m)
  into <- function(held) list(x2 = reformulate(c("x1", held), "x2"), i1 = reformulate(c("x1", if (chain) "x2", held), "i1"), y = reformulate(c("x1", "x2", "i1", held), "y"))
  # The product along each route, from the slopes of the three equations.
  product <- function(b) { one <- b$x2[, "x1"] * b$y[, "x2"]; if (!chain) one else one + b$i1[, "x1"] * b$y[, "i1"] + b$x2[, "x1"] * b$i1[, "x2"] * b$y[, "i1"] }
  main <- lapply(into(held), lm, d); far <- Reduce(`|`, lapply(main, function(m) abs(rstudent(m)) > 3)); pull <- Reduce(`|`, lapply(main, function(m) cooks.distance(m) > 4 / nrow(d)))
  rules <- rules_that_count(list(all = rep(TRUE, nrow(d)), no_residual = !far %in% TRUE, no_pull = !pull %in% TRUE)); all <- NULL; close <- FALSE
  for (set in c("", if (!is.null(debated)) paste0("without|", debated))) for (rule in names(rules)) {
    k <- droplevels(d[rules[[rule]], ]); stay <- if (nzchar(set)) "x3" else held; stay <- stay[vapply(stay, function(v) length(unique(k[[v]])) > 1, NA)]; m <- lapply(into(stay), lm, k); n <- nrow(k)
    value <- product(lapply(m, function(m) t(coef(m)))); X <- lapply(into(stay), function(f) model.matrix(f, k)); same_draws(20251225)
    fit <- function(name, r) { x <- X[[name]][r, ]; own <- colnames(x) %in% c("(Intercept)", "x1", "x2", "i1"); x <- x[, own | apply(x, 2, function(v) any(v != v[1])), drop = FALSE]; f <- .lm.fit(x, k[[name]][r]); if (f$rank == ncol(x)) t(setNames(f$coefficients[order(f$pivot)], colnames(x))) }
    drawn <- lapply(1:5000, function(i) sample.int(n, n, TRUE)); boot <- unlist(parallel::mclapply(drawn, function(r) { b <- lapply(setNames(nm = names(X)), fit, r); if (!any(vapply(b, is.null, NA))) product(b) }, mc.cores = 2))
    # Where fewer than half of the samples have a regression, the app says that this way was not calculated.
    # For the main way it then gives no result at all.
    if (length(boot) < 2500 && !nzchar(set) && rule == "all") stop("the main way was not calculated")
    if (length(boot) < 2500) { all <- rbind(all, data.frame(row = paste0(paste(c("percentile", "corrected", "monte_carlo"), rule, sep = "|"), if (nzchar(set)) paste0("|", set)), how = c("percentile", "corrected", "monte_carlo"), rule, set = if (nzchar(set)) set else "all_factors", p = NA, side = NA)); next }
    # In a file of ten people a sample can be the file itself. It is then as large as the value, up to rounding, and may count on either side.
    tie <- abs(boot - value[[1]]) < 1e-9 * max(1, abs(value)); corrected_at <- function(share) quantile(boot, pnorm(2 * qnorm(mean(boot < value[[1]] & !tie) + share * mean(tie)) + qnorm(c(.025, .975))), type = 6); by_tie <- if (any(tie)) max(abs(corrected_at(0) - corrected_at(1))) else NA
    side <- qnorm(mean(boot < value[[1]] & !tie) + mean(tie) / 2); ends <- list(percentile = quantile(boot, c(.025, .975), type = 6), corrected = quantile(boot, pnorm(2 * side + qnorm(c(.025, .975))), type = 6))
    set.seed(99); many <- product(lapply(m, function(m) { v <- V(m); z <- mvtnorm::rmvnorm(1e6, coef(m), (v + t(v)) / 2); colnames(z) <- names(coef(m)); z })); ends$monte_carlo <- quantile(many, c(.025, .975)); density_at <- vapply(ends$monte_carlo, function(q) mean(abs(many - q) < sd(many) / 50) / (sd(many) / 25), 0); chance <- 5 * sqrt(.025 * .975 * (1 / 1e5 + 1 / 1e6)) / density_at
    if (any(abs(ends$monte_carlo) < chance, na.rm = TRUE)) close <- TRUE
    for (how in if (chain) c("corrected", "percentile", "monte_carlo") else c("percentile", "corrected", "monte_carlo")) {
      row <- paste(c(how, rule, if (nzchar(set)) set), collapse = "|"); put(case, "shake", row, estimate = value[[1]], n = n); add(case, paste0("shake/", row, c("/ci_low", "/ci_high")), ends[[how]], within = if (how == "monte_carlo") chance else if (how == "corrected") by_tie else NA)
      out <- ends[[how]][[1]] > 0 || ends[[how]][[2]] < 0; all <- rbind(all, data.frame(row, how, rule, set = if (nzchar(set)) set else "all_factors", p = if (out) 0 else 1, side = sign(value)))
    }
  }
  # Where the end of a drawn interval is as near to zero as chance goes, the two sides may fall on either side of it.
  if (!close) same_as_first(case, all, if (!is.null(debated)) c(all_factors = "all_factors", "without|g3" = "without|g3"))
  total <- lm(reformulate(c("x1", held), "y"), d); for (row in c("total_effect", "direct_effect")) { e <- if (row == "total_effect") total else main$y; w <- lmtest::coeftest(e, vcov. = V(e))["x1", ]; half <- qt(.975, e$df.residual) * w[[2]]; put(case, "shake_effects", row, estimate = w[[1]], ci_low = w[[1]] - half, ci_high = w[[1]] + half, p = w[[4]]) }
}
# Two measurements of the same people, with those who have only one of them in a model of lme4 and the errors of clubSandwich.
shaken_twice <- function(case, v, tests) {
  k <- cc(v[1], v[2]); a <- k[[1]]; b <- k[[2]]; change <- round(a - b, 9); rules <- rules_that_count(list(all = rep(TRUE, length(change)), no_extreme = !beyond(change, 3), no_far = !beyond(change, 1.5)))
  all <- NULL; say <- function(how, rule, p, side) all <<- rbind(all, data.frame(row = paste(how, rule, sep = "|"), how, rule, p, side))
  for (rule in names(rules)) { x <- a[rules[[rule]]]; z <- b[rules[[rule]]]; d <- change[rules[[rule]]]; n <- length(d); for (how in tests) if (how == "paired") {
    w <- t.test(x, z, paired = TRUE); put(case, "shake", paste("paired", rule, sep = "|"), estimate = w$estimate[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], p = w$p.value, n = n); say("paired", rule, w$p.value, sign(w$estimate[[1]]))
  } else {
    # Hodges and Lehmann by hand: the middle of the averages of every two changes, each with itself too. coin gets the rounded
    # changes: 2.49 - 2.9 and .5 - .91 are the same change, and their last digits would take them apart.
    halves <- sort(unlist(lapply(seq_len(n), function(i) (d[i] + d[i:n]) / 2))); w <- moved_ranks(d, 0 * d, sum(d != 0) <= 50); ties <- table(abs(d[d != 0])); at <- max(1, floor(length(halves) / 2 - qnorm(.975) * sqrt(n * (n + 1) * (2 * n + 1) / 24 - sum(ties^3 - ties) / 48)))
    put(case, "shake", paste("signed", rule, sep = "|"), estimate = median(halves), ci_low = halves[at], ci_high = rev(halves)[at], p = w$p, n = n); say("signed", rule, w$p, sign(sum(w$up) - sum(w$down)))
  } }
  once <- xor(is.na(D[[v[1]]]), is.na(D[[v[2]]])); if (any(once)) {
    long <- data.frame(y = c(D[[v[1]]], D[[v[2]]]), first = rep(1:0, each = nrow(D)), id = factor(rep(seq_len(nrow(D)), 2))); long <- droplevels(long[!is.na(long$y), ])
    m <- lmer(y ~ first + (1 | id), long, control = close_search()); w <- clubSandwich::coef_test(m, vcov = "CR2", test = "Satterthwaite"); ends <- w$beta[2] + c(-1, 1) * qt(.975, w$df_Satt[2]) * w$SE[2]
    put(case, "shake", "paired|with_gaps", estimate = w$beta[2], ci_low = ends[1], ci_high = ends[2], p = w$p_Satt[2], n = nlevels(long$id)); say("paired", "with_gaps", w$p_Satt[2], sign(w$beta[2]))
  }
  same_as_first(case, all); moved <- sum(change != 0); w <- binom.test(sum(change > 0), moved); put(case, "shake_beside", "sign", percent = 100 * w$estimate[[1]], low_percent = 100 * w$conf.int[1], high_percent = 100 * w$conf.int[2], p = w$p.value, n = moved)
}

# By hand: a regression for every place where the line may bend.
more_turning <- function() {
  d <- cc("y", "x1", "x2"); n <- nrow(d); x <- d$x1; enough <- max(10, ceiling(.1 * n)); v <- sort(unique(x)); low <- max(sort(x)[enough], v[2]); high <- min(sort(x)[n - enough + 1], v[length(v) - 1]); own <- v[v >= low & v <= high]
  places <- sort(unique(c(own[unique(round(seq(1, length(own), length.out = min(length(own), 100))))], seq(low, high, length.out = 101)))); set.seed(20251225); straight <- lm(y ~ x1 + x2, d); e <- resid(straight)
  flips <- matrix(sample(c(-1, 1), n * 2000, TRUE), n) * e; best <- rep(Inf, 2000); rss <- numeric()
  for (at in places) { X <- cbind(1, x, d$x2, pmax(x - at, 0)); rss <- c(rss, sum(lm.fit(X, d$y)$residuals^2)); best <- pmin(best, colSums(lm.fit(X, flips)$residuals^2)) }
  df <- n - 5; stat <- function(all, bent) (all - bent) / (bent / df); null <- colSums(lm.fit(cbind(1, x, d$x2), flips)$residuals^2); i <- which.min(rss); at <- places[i]; f <- stat(deviance(straight), rss[i]); close <- places[(rss - rss[i]) / (rss[i] / df) <= qf(.95, 1, df)]
  put("turn", "turning_point", "x1", value = at, ci_low = min(close), ci_high = max(close), f = f, p = (sum(stat(null, best) >= f * (1 - 1e-9)) + 1) / 2001)
  slope <- function(row, b, se, df, n) put("turn", "turning_slopes", row, n = n, b = b, se = se, t = b / se, p = 2 * pt(-abs(b / se), df), ci_low = b - qt(.975, df) * se, ci_high = b + qt(.975, df) * se)
  a <- coef(summary(straight))["x1", ]; slope("whole_line", a[[1]], a[[2]], n - 3, n)
  bent <- lm(y ~ x1 + pmax(x1 - at, 0) + x2, d); b <- coef(bent); ends <- c(min(x), at, max(x)); y <- predict(bent, data.frame(x1 = ends, x2 = mean(d$x2))); for (i in 1:2) put("turn", "lines", c("before_turn", "after_turn")[i], x_low = ends[i], y_low = y[[i]], x_high = ends[i + 1], y_high = y[[i + 1]])
  J <- model.matrix(~ x1 + pmax(x1 - at, 0) + I(-b[3] * (x1 > at)) + x2, d)
  if (qr(J)$rank == 5) { V <- solve(crossprod(J)) * deviance(bent) / df; slope("before_turn", b[[2]], sqrt(V[2, 2]), df, sum(x <= at)); slope("after_turn", b[[2]] + b[[3]], sqrt(sum(V[2:3, 2:3])), df, sum(x > at)) }
  put("turn", "turning_fit", "straight", r2 = summary(straight)$r.squared); put("turn", "turning_fit", "bent", r2 = summary(bent)$r.squared)
}

# emmeans: averages of the other factors, categories at the shares of their groups.
more_ask <- function() {
  d <- cc("y", "x1", "x2", "g3"); m <- lm(y ~ x1 + x2 + g3, d); e <- emmeans::emmeans(m, ~x1, at = list(x1 = 0:1), weights = "proportional"); s <- summary(e, infer = TRUE); w <- summary(emmeans::contrast(e, list(d = c(-1, 1))), infer = TRUE)
  put("ask", "answer", "difference", diff = w$estimate, se = w$SE, t = w$t.ratio, p = w$p.value, ci_low = w$lower.CL, ci_high = w$upper.CL); for (i in 1:2) put("ask", "expected", c("from", "to")[i], expected = s$emmean[i], se = s$SE[i], ci_low = s$lower.CL[i], ci_high = s$upper.CL[i])
}

more_readers <- function() {
  d <- cc("i1", "i2"); T <- table(factor(d$i1, 1:5), factor(d$i2, 1:5)); T <- T[rowSums(T) + colSums(T) > 0, rowSums(T) + colSums(T) > 0]; k <- psych::cohen.kappa(T); se <- sqrt(k$var.kappa)
  put("read", "readers", "i1", n = nrow(d), agreed = 100 * mean(d$i1 == d$i2), kappa = k$kappa, se = se, ci_low = k$kappa - qnorm(.975) * se, ci_high = k$kappa + qnorm(.975) * se)
  for (a in rownames(T)) for (b in colnames(T)) put("read", "readers_counts@i1", a, setNames(T[a, b], paste0("count|", b)))
}

more_ticks <- function() {
  v <- I[1:3]; P <- as.data.frame(lapply(D[v], function(x) !is.na(x) & x >= 4)); keep <- rowSums(P) > 0 & !is.na(D$g3); P <- P[keep, ]; g <- droplevels(D$g3[keep]); n <- nrow(P); lead <- c()
  for (i in v) { x <- sum(P[[i]]); w <- prop.test(x, n, correct = FALSE)$conf.int; put("ticks", "choice_counts", i, n = x, answers_percent = 100 * x / sum(P), people_percent = 100 * x / n, low_percent = 100 * w[1], high_percent = 100 * w[2]) }
  for (k in 1:3) if (any(rowSums(P) == k)) put("ticks", "choice_sizes", paste0("chose", k), n = sum(rowSums(P) == k), people_percent = 100 * mean(rowSums(P) == k))
  for (i in v) { T <- table(P[[i]], g); if (nrow(T) < 2) next; w <- suppressWarnings(chisq.test(T, correct = FALSE)); f <- fisher.test(T, workspace = 2e7)$p.value; four <- length(T) == 4; chi <- w$statistic[[1]] * if (four) (n - 1) / n else 1; p <- pchisq(chi, w$parameter, lower.tail = FALSE)
    lead[i] <- if (any(w$expected < 1) || (!four && mean(w$expected < 5) > .2)) f else p; put("ticks", "choice_tests", i, chi2 = chi, df = w$parameter[[1]], p = p, p_exact = f); for (l in levels(g)) put("ticks", "choice_groups", i, setNames(T["TRUE", l], paste0("count|", l)), setNames(100 * T["TRUE", l] / sum(g == l), paste0("percent|", l))) }
  for (i in names(lead)) put("ticks", "choice_tests", i, p_holm = p.adjust(lead, "holm")[[i]])
}

# By hand: the empty corner as many thin columns, each up to the best result with that much of the factor or less.
more_must <- function() {
  d <- cc("y", "x1", "i1"); y <- d$y; same_draws(20261225); shuffles <- if (2 * nrow(d) > 3000) 1999 else 9999; ps <- c(); steps <- list()
  area <- function(x, y) { v <- sort(unique(x)); top <- vapply(v, function(a) max(y[x <= a]), 0); up <- c(TRUE, diff(top) > 0); box <- diff(range(x)) * diff(range(y)); cx <- v[up]; cy <- top[up]; line <- 0
    if (length(cx) > 1) { l <- coef(lm(cy ~ cx)); h <- function(a) max(y) - pmin(max(y), pmax(min(y), l[[1]] + l[[2]] * a)); cuts <- sort(unique(c(range(x), Filter(function(a) a > min(x) && a < max(x), (range(y) - l[[1]]) / l[[2]])))); line <- sum(diff(cuts) * (h(head(cuts, -1)) + h(tail(cuts, -1))) / 2) / box }
    list(steps = sum(diff(v) * (max(y) - head(top, -1))) / box, line = line, x = cx, y = cy) }
  for (v in c("x1", "i1")) {
    x <- d[[v]]; own <- steps[[v]] <- area(x, y); chance <- vapply(seq_len(shuffles), function(i) quick_area(sort(x), y[sample.int(length(y))], y), c(0, 0)); share <- function(i, own) (1 + sum(chance[i, ] >= own - 1e-9)) / (shuffles + 1); ps[v] <- share(1, own$steps)
    gone <- vapply(seq_along(own$x), function(i) { o <- which(x == own$x[i] & y == own$y[i]); if (length(o) == 1 && diff(range(x[-o])) > 0 && diff(range(y[-o])) > 0) area(x[-o], y[-o])$steps else NA }, 0)
    put("must", "must_effects", v, steps_d = own$steps, line_d = own$line, p = ps[[v]], line_p = share(2, own$line), above_line = if (length(own$x) > 1) sum(resid(lm(own$y ~ own$x)) > 1e-9 * diff(range(y))) else NA, without_one = if (all(is.na(gone))) own$steps else gone[which.max(abs(gone - own$steps))])
  }
  for (v in names(ps)) put("must", "must_effects", v, p_holm = p.adjust(ps, "holm")[[v]])
  for (v in names(ps)) {
    x <- d[[v]]; s <- steps[[v]]; for (i in seq_along(s$x)) put("must", paste0("must_steps@", v), paste0("step", i), x = s$x[i], y_value = s$y[i]); if (length(s$x) > 1) put("must", paste0("must_line@", v), "line", setNames(coef(lm(s$y ~ s$x)), c("intercept", "slope"))); put("must", paste0("must_edges@", v), "edges", x_min = min(x), x_max = max(x), y_min = min(y), y_max = max(y))
    # Twelve cells across and ten up. A cell stands where the person nearest its middle does, and its place is told in shares of the picture.
    a <- (x - min(x)) / diff(range(x)); u <- (y - min(y)) / diff(range(y)); in_part <- function(z, k) pmin(floor(k * (z - min(z)) / diff(range(z))), k - 1); across <- in_part(x, 12); up <- in_part(y, 10); i <- 0
    for (here in split(seq_along(x), list(up, across), drop = TRUE)) { i <- i + 1; middle <- c(min(x), min(y)) + (c(across[here[1]], up[here[1]]) + .5) / c(12, 10) * c(diff(range(x)), diff(range(y))); one <- here[which.min(((x[here] - middle[1]) / diff(range(x)))^2 + ((y[here] - middle[2]) / diff(range(y)))^2)]; put("must", paste0("must_cells@", v), paste0("cell", i), x = x[one], y_value = y[one], n = length(here)) }
  }
  for (i in 0:10) { w <- min(y) + i / 10 * diff(range(y)); put("must", "must_levels", paste0("level", 10 * i), y_value = w); for (v in names(ps)) { s <- steps[[v]]; j <- which(s$y >= w - 1e-9)[1]; if (j > 1) put("must", "must_levels", paste0("level", 10 * i), setNames(s$x[j], v)) } }
}
# The same two areas for a shuffled result, for people in the order of their factor.
quick_area <- function(x, y, all) {
  last <- c(diff(x) != 0, TRUE); v <- x[last]; top <- cummax(y)[last]; k <- length(v); lo <- min(all); hi <- max(all); box <- (v[k] - v[1]) * (hi - lo); up <- c(TRUE, diff(top) > 0); a <- v[up]; b <- top[up]; if (length(a) < 2) return(c(0, 0))
  s <- cov(a, b) / var(a); c0 <- mean(b) - s * mean(a); from <- max(v[1], (lo - c0) / s); to <- min(v[k], (hi - c0) / s)
  # Full height left of where the line leaves the floor, then a triangle or trapezium up to where it meets the top.
  c(sum(diff(v) * (hi - top[-k])) / box, ((from - v[1]) * (hi - lo) + if (to > from) (to - from) * ((hi - c0 - s * from) + (hi - c0 - s * to)) / 2 else 0) / box)
}
