# Reference values for mediation whose strength changes with a moderator (Hayes, 2015), worked out with lm() on the answers as
# they are, nothing measured from its mean, except in the table of coefficients. Read by reference.R, which holds cc() and hc3().
# x1 is the factor. `first`, `last` and `direct` say which arrows change with `w`.
mediated <- function(case, d, ms, w, first, last, direct, places, held, rows, robust = FALSE, draws = FALSE) {
  d$w <- if (is.factor(d[[w]])) as.numeric(d[[w]] == levels(d[[w]])[2]) else d[[w]]; group <- is.factor(d[[w]]); V <- function(m) if (robust) hc3(m) else vcov(m)
  into_m <- c("x1", if (first) c("w", "x1:w"), held); into_y <- c("x1", ms, if (last || direct) "w", if (direct) "x1:w", if (last) paste0(ms, ":w"), held)
  of <- function(m, name) { b <- coef(m); hit <- names(b) %in% c(name, paste(rev(strsplit(name, ":")[[1]]), collapse = ":")); if (any(hit)) b[[which(hit)]] else 0 }
  through <- function(d) { b <- lm(reformulate(into_y, "y"), d); unlist(lapply(ms, function(m) { a <- lm(reformulate(into_m, m), d); (of(a, "x1") + of(a, "x1:w") * places) * (of(b, m) + of(b, paste0(m, ":w")) * places) })) }
  k <- length(places); change <- function(v) vapply(seq_along(ms), function(i) { v <- v[(i - 1) * k + 1:k]; if (group || (first && last)) v[k] - v[1] else (v[k] - v[1]) / (places[k] - places[1]) }, 0)
  name <- if (first && last && !group) "indirect_change" else "mediation_index"; keys <- c(outer(rows, ms, function(r, m) sprintf("conditional_indirect@%s/%s", m, r)), sprintf("%s/x1|%s|y", name, ms))
  if (!group) for (m in ms) for (i in seq_len(k)) put(case, paste0("conditional_indirect@", m), rows[i], w_value = places[i])
  if (draws) {
    # Every person drawn again and every regression worked out again, by the same draws.
    same_draws(20251225); n <- nrow(d); X <- lapply(ms, function(m) model.matrix(reformulate(into_m, m), d)); Xy <- model.matrix(reformulate(into_y, "y"), d); drawn <- lapply(1:5000, function(i) sample.int(n, n, TRUE))
    solve_for <- function(X, y) { keep <- !(colnames(X) != "(Intercept)" & !colnames(X) %in% c("x1", ms, "w") & !grepl(":", colnames(X)) & apply(X, 2, function(v) all(v == v[1]))); f <- .lm.fit(X[, keep, drop = FALSE], y); if (f$rank < sum(keep)) NULL else list(coefficients = setNames(f$coefficients[order(f$pivot)], colnames(X)[keep])) }
    B <- do.call(rbind, parallel::mclapply(drawn, function(r) { b <- solve_for(Xy[r, ], d$y[r]); if (is.null(b)) return(NULL); v <- lapply(seq_along(ms), function(i) { a <- solve_for(X[[i]][r, ], d[[ms[i]]][r]); if (is.null(a)) NULL else (of(a, "x1") + of(a, "x1:w") * places) * (of(b, ms[i]) + of(b, paste0(ms[i], ":w")) * places) }); if (any(vapply(v, is.null, NA))) return(NULL); v <- unlist(v); c(v, change(v)) }, mc.cores = 2))
    for (j in seq_along(keys)) add(case, paste0(keys[j], c("/boot_se", "/boot_low", "/boot_high")), c(sd(B[, j]), quantile(B[, j], c(.025, .975), type = 6, names = FALSE))); return(invisible())
  }
  v <- through(d); v <- c(v, change(v)); for (j in seq_along(keys)) add(case, paste0(keys[j], "/b"), v[j])
  # Each equation, with the numbers of its products measured from their means.
  mid <- d; for (c1 in c(if (first || direct) "x1", if (!group) "w", if (last) ms)) mid[[c1]] <- mid[[c1]] - mean(mid[[c1]]); products <- function(m) grepl(":", names(coef(m)))
  for (to in c(ms, "y")) { f <- reformulate(if (to == "y") into_y else into_m); f <- update(f, ".value ~ ."); e <- mid; e$.value <- d[[to]]; m <- lm(f, e); model_line(case, "model_fit", to, m, V(m)); a <- names(coef(m))
    for (p in a[products(m)]) { from <- setdiff(strsplit(p, ":")[[1]], "w"); h <- linearHypothesis(m, p, vcov. = V(m)); less <- lm(reformulate(setdiff(attr(terms(m), "term.labels"), p), ".value"), e); put(case, "interaction", paste(from, w, to, sep = "|"), f = h$F[2], df1 = 1, df2 = m$df.residual, p = h$`Pr(>F)`[2], r2_change = summary(m)$r.squared - summary(less)$r.squared) }
    plain <- a %in% c("(Intercept)", "x1", ms); if (!any(products(m))) model_rows(case, paste0("coefficients@", to), m, V(m), beta = TRUE, more = FALSE) else for (i in which(plain)) { se <- sqrt(V(m)[i, i]); b <- coef(m)[[i]]; ci <- ends(b, se, m$df.residual); put(case, paste0("coefficients@", to), sub("\\(Intercept\\)", "constant", a[i]), b = b, se = se, t = b / se, ci_low = ci[1], ci_high = ci[2]) } }
  m <- lm(reformulate(into_y, "y"), d); at <- function(L) { b <- sum(L * coef(m)); se <- sqrt(drop(L %*% V(m) %*% L)); ci <- ends(b, se, m$df.residual); c(b = b, se = se, t = b / se, p = 2 * pt(-abs(b / se), m$df.residual), ci_low = ci[1], ci_high = ci[2]) }
  one <- as.numeric(names(coef(m)) == "x1"); both <- as.numeric(names(coef(m)) %in% c("x1:w", "w:x1"))
  if (direct) for (i in 1:k) { put(case, "conditional", rows[i], at(one + both * places[i])); if (!group) put(case, "conditional", rows[i], w_value = places[i]) } else put(case, "effects", "direct_effect", at(one), std_effect = coef(m)[["x1"]] * sd(d$x1) / sd(d$y))
}
# medf: two mediators, first arrow, at percentiles. medl: last arrow and a held group. medg: both arrows and the direct one, between
# two groups. meda: the same with an amount, around its mean.
mediated_case <- function(case, draws = FALSE) {
  robust <- s %% 2 == 1; q <- function(v) quantile(v, c(.16, .5, .84), type = 6, names = FALSE); low <- c("p16", "p50", "p84"); as <- if (draws) paste0(case, "b") else case
  d <- switch(case, medf = cc("y", "x1", "x2", "i1", "x3"), medl = cc("y", "x1", "x2", "x3", "g3"), medg = cc("y", "x1", "x2", "g2", "x3"), meda = cc("y", "x1", "x2", "x3"))
  switch(case,
    medf = mediated(as, d, c("x2", "i1"), "x3", TRUE, FALSE, FALSE, q(d$x3), NULL, low, robust, draws),
    medl = mediated(as, d, "x2", "x3", FALSE, TRUE, FALSE, q(d$x3), "g3", low, robust, draws),
    medg = mediated(as, d, "x2", "g2", TRUE, TRUE, TRUE, 0:1, "x3", c("aa", "bb"), robust, draws),
    meda = mediated(as, d, "x2", "x3", TRUE, TRUE, TRUE, pmin(pmax(mean(d$x3) + -1:1 * sd(d$x3), min(d$x3)), max(d$x3)), NULL, c("mean_less_sd", "at_mean", "mean_plus_sd"), robust, draws))
}
