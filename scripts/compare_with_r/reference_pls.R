# Reference values for PLS-SEM. Read by reference.R.
#
# plspm gives the solution of everybody. The samples, the hidden people and the groups need thousands of
# solutions: they come from lohmoeller() below, which works on the answers of the people (the app works on
# correlations only) and has to agree with plspm first. The drawing of people is repeated with the seed that the
# app writes beside its result, so both sides see the same samples.
PLS <- list(case = "pls", blocks = list(A = I[1:3], B = I[4:6], C = c("x1", "x2"), Y = "y"), formative = "C", causes = list(B = "A", Y = c("A", "B", "C")))
# An axis made of axes (reference_axes.R) has a second model, and the functions below work with the one that is in PLS.
with_model <- function(model, e) { kept <- PLS; on.exit(PLS <<- kept); PLS <<- model; e }

# What a model holds: its arrows, the ways with an axis in between, the pairs at the ends of any way, the axes whose
# items measure them and those of these with more than one item. The causes stand in the order in which they follow.
pls_arrows <- function() unlist(lapply(names(PLS$causes), function(l) paste(PLS$causes[[l]], l, sep = "|")))
pls_ends <- function(ways) vapply(strsplit(ways, "|", fixed = TRUE), function(w) paste(w[1], tail(w, 1), sep = "|"), "")
pls_routes <- function() {
  on <- function(way) unlist(lapply(names(Filter(function(from) tail(way, 1) %in% from, PLS$causes)), function(l) c(if (length(way) > 1) paste(c(way, l), collapse = "|"), on(c(way, l)))))
  unlist(lapply(names(PLS$blocks), on))
}
pls_reached <- function() unique(c(pls_arrows(), pls_ends(pls_routes())))
pls_reflective <- function() setdiff(names(PLS$blocks), PLS$formative)
pls_wide <- function() names(Filter(function(b) length(b) > 1, PLS$blocks))
pls_measured <- function() intersect(pls_reflective(), pls_wide())
pls_pairs <- function(axes) if (length(axes) > 1) combn(axes, 2, simplify = FALSE)

# Which way each item runs with its axis, 1 or -1, from the whole file `s`: the side of the loading, but an item that goes
# against the sum of the others changes over, the worst one first. The loadings decide alone where the axis has two items or is
# made up by its items, and where less than five eighths of them (by size) would stand on the sides that were found. The whole
# file has to come out the same from these sides.
pls_sides <- function(Z, s) {
  load <- lapply(setNames(nm = names(PLS$blocks)), function(l) drop(cor(Z[, PLS$blocks[[l]], drop = FALSE], s$S[, l]))); start <- lapply(load, function(x) ifelse(x < -1e-8, -1, 1))
  found <- lapply(setNames(nm = names(PLS$blocks)), function(l) {
    X <- Z[, PLS$blocks[[l]], drop = FALSE]; way <- start[[l]]; if (ncol(X) < 3 || l %in% PLS$formative) return(way)
    repeat { Y <- sweep(X, 2, way, "*"); against <- diag(cov(Y, rowSums(Y) - Y)); if (all(against > -1e-8)) break; at <- order(against)[1]; way[at] <- -way[at] }
    here <- sum(abs(load[[l]])[way * load[[l]] > 0]) / sum(abs(load[[l]])); if (max(here, 1 - here) < .625) start[[l]] else way
  })
  for (way in list(found, start, lapply(start, function(x) x^2))) { again <- lohmoeller(Z, sides = way); if (is.null(again)) next; same <- diag(cor(again$S, s$S)); if (all(abs(same) > 1 - 1e-8)) break }
  Map(`*`, way, sign(same))
}
# Lohmoeller (1989), path weighting. The sign of an axis is arbitrary. Every sample begins with the items on their `sides` and is
# left as it comes. A part of the people that is only described is turned to agree with the weights of the whole file (`like`).
lohmoeller <- function(Z, like = NULL, stop_at = 1e-11, seen = function(w) NULL, sides = NULL) {
  axes <- names(PLS$blocks); n1 <- nrow(Z) - 1
  score <- function(w) { S <- vapply(axes, function(l) drop(Z[, PLS$blocks[[l]], drop = FALSE] %*% w[[l]]), numeric(nrow(Z))); s <- sqrt(colSums(S^2) / n1); list(S = sweep(S, 2, s, "/"), w = Map(`/`, w, s)) }
  now <- score(if (is.null(sides)) lapply(PLS$blocks, function(b) rep(1, length(b))) else sides); seen(now$w)
  for (round in 1:2000) {
    S <- now$S; inner <- S * 0
    for (l in names(PLS$causes)) {
      from <- PLS$causes[[l]]
      inner[, l] <- inner[, l] + S[, from, drop = FALSE] %*% qr.coef(qr(S[, from, drop = FALSE]), S[, l])
      for (f in from) inner[, f] <- inner[, f] + S[, l] * sum(S[, l] * S[, f]) / n1
    }
    new <- score(lapply(setNames(axes, axes), function(l) { X <- Z[, PLS$blocks[[l]], drop = FALSE]; if (l %in% PLS$formative) qr.coef(qr(X), inner[, l]) else drop(crossprod(X, inner[, l])) }))
    gap <- max(abs(unlist(new$w) - unlist(now$w))); now <- new; seen(now$w)
    if (!is.finite(gap)) return(NULL)
    if (gap < stop_at) break
  }
  if (!is.null(sides)) return(now)
  turn <- vapply(axes, function(l) { X <- Z[, PLS$blocks[[l]], drop = FALSE]; sign(if (is.null(like)) sum(crossprod(X, now$S[, l])) else sum(now$S[, l] * X %*% like[[l]])) }, 0)
  list(S = sweep(now$S, 2, turn, "*"), w = Map(`*`, now$w, turn))
}

# Everything that has an interval, by name.
pls_numbers <- function(Z, s) {
  n1 <- nrow(Z) - 1; S <- s$S; C <- crossprod(S) / n1; L <- crossprod(Z, S) / n1; out <- list()
  for (l in names(PLS$causes)) {
    from <- PLS$causes[[l]]; b <- solve(C[from, from, drop = FALSE], C[from, l]); r2 <- sum(b * C[from, l])
    out[paste0("paths ", from, "|", l)] <- b; out[paste("r2", l)] <- r2
    for (f in from) { rest <- setdiff(from, f); less <- if (length(rest)) sum(solve(C[rest, rest, drop = FALSE], C[rest, l]) * C[rest, l]) else 0; out[paste0("f2 ", f, "|", l)] <- (r2 - less) / (1 - r2) }
  }
  for (l in pls_measured()) {
    b <- PLS$blocks[[l]]; R <- crossprod(Z[, b]) / n1; k <- length(b); a <- L[b, l]
    out[paste("alpha_std", l)] <- k / (k - 1) * (1 - k / sum(R)); out[paste("rho_c", l)] <- sum(a)^2 / (sum(a)^2 + sum(1 - a^2)); out[paste("ave", l)] <- mean(a^2)
  }
  for (l in names(PLS$blocks)) for (v in PLS$blocks[[l]]) { out[paste("loadings", v)] <- L[v, l]; out[paste("weights", v)] <- s$w[[l]][match(v, PLS$blocks[[l]])] }
  A <- abs(crossprod(Z)) / n1; within <- function(l) { b <- PLS$blocks[[l]]; if (length(b) < 2) 1 else mean(A[b, b][lower.tri(diag(length(b)))]) }
  for (p in pls_pairs(pls_reflective())) out[paste0("htmt ", p[1], "|", p[2])] <- mean(A[PLS$blocks[[p[1]]], PLS$blocks[[p[2]]]]) / sqrt(within(p[1]) * within(p[2]))
  # HTMT2 (Roemer, Schuberth and Henseler, 2021): geometric means. Without any correlation between two items of one axis there is none.
  middle <- function(x) if (any(x < 1e-12)) 0 else exp(mean(log(x))); inner <- function(l) { b <- PLS$blocks[[l]]; if (length(b) < 2) 1 else middle(A[b, b][lower.tri(diag(length(b)))]) }
  for (p in pls_pairs(pls_reflective())) { under <- inner(p[1]) * inner(p[2]); out[paste0("htmt2 ", p[1], "|", p[2])] <- if (under == 0) NA else middle(A[PLS$blocks[[p[1]]], PLS$blocks[[p[2]]]]) / sqrt(under) }
  for (l in names(PLS$causes)) { from <- PLS$causes[[l]]; out[paste0("vif ", from, "|", l)] <- diag(solve(C[from, from, drop = FALSE])) }
  for (b in Filter(function(b) length(b) > 1, PLS$blocks)) out[paste("item_vif", b)] <- diag(solve(crossprod(Z[, b]) / n1))
  for (p in pls_pairs(names(PLS$blocks))) out[paste0("joined ", p[1], "|", p[2])] <- C[p[1], p[2]]
  routes <- pls_routes(); for (w in routes) { k <- strsplit(w, "|", fixed = TRUE)[[1]]; out[paste("routes", w)] <- prod(unlist(out[paste0("paths ", head(k, -1), "|", k[-1])])) }
  for (e in pls_reached()) { ways <- routes[pls_ends(routes) == e]; between <- sum(unlist(out[paste("routes", ways)])); if (length(ways)) out[paste("between", e)] <- between; out[paste("total", e)] <- between + if (e %in% pls_arrows()) out[[paste("paths", e)]] else 0 }
  unlist(out)
}

by_plspm <- function(d, ...) {
  # plspm wants every axis after its causes.
  axes <- c(setdiff(names(PLS$blocks), names(PLS$causes)), names(PLS$causes)); inner <- t(vapply(axes, function(l) as.numeric(axes %in% PLS$causes[[l]]), numeric(length(axes)))); colnames(inner) <- axes
  suppressWarnings(plspm::plspm(d, inner, unname(PLS$blocks[axes]), modes = ifelse(axes %in% PLS$formative, "B", "A"), scheme = "path", ...))
}
pls_everybody <- function(d) {
  m <- by_plspm(d, tol = 1e-20, maxiter = 2000); axes <- colnames(m$scores)
  Z <- unit(d); s <- lohmoeller(Z); x <- pls_numbers(Z, s)
  of <- function(column) setNames(m$outer_model[[column]], as.character(m$outer_model$name))
  turned <- sign(diag(cor(as.matrix(m$scores), s$S[, axes])))[match(as.character(m$outer_model$block), axes)]
  gaps <- c(of("loading") * turned - x[paste("loadings", names(of("loading")))], abs(of("weight")) - abs(x[paste("weights", names(of("weight")))]), m$inner_summary[names(PLS$causes), "R2"] - x[paste("r2", names(PLS$causes))])
  if (max(abs(gaps)) > 1e-7) stop("plspm and lohmoeller() differ by ", signif(max(abs(gaps)), 3))
  list(Z = Z, s = s, x = x, n = nrow(Z))
}

# How far each of these columns goes along with the others.
overlap <- function(columns, d) vapply(columns, function(v) if (length(columns) < 2) 1 else 1 / (1 - summary(lm(reformulate(setdiff(columns, v), v), d))$r.squared), 0)
pls_reliability <- function(e, d, l) {
  b <- PLS$blocks[[l]]; w <- e$s$w[[l]]; off <- cor(d[b]); diag(off) <- 0; W <- tcrossprod(w); diag(W) <- 0
  c(items = length(b), alpha_std = suppressMessages(suppressWarnings(psych::alpha(d[b], warnings = FALSE)))$total$std.alpha, rho_a = sum(w^2)^2 * sum(w * off %*% w) / sum(w * W %*% w), rho_c = e$x[[paste("rho_c", l)]], ave = e$x[[paste("ave", l)]])
}
# Are these two axes apart? semTools needs two items in both.
pls_apart <- function(e, d, p) for (k in c("htmt", "htmt2")) {
  row <- paste(p, collapse = "|"); items <- vapply(PLS$blocks[p], paste, "", collapse = "+")
  put(PLS$case, k, row, setNames(if (all(p %in% pls_measured())) semTools::htmt(paste(p, items, sep = "=~", collapse = "\n"), d, htmt2 = k == "htmt2")[2, 1] else e$x[[paste(k, row)]], k))
}
pls_quality <- function(e, d) {
  case <- PLS$case; Z <- e$Z; s <- e$s; x <- e$x; n <- e$n; S <- as.data.frame(s$S); L <- cor(d, s$S)
  for (l in pls_measured()) put(case, "pls_quality", l, pls_reliability(e, d, l))
  for (l in pls_wide()) { b <- PLS$blocks[[l]]; vif <- overlap(b, d); for (v in b) { table <- paste0(if (l %in% PLS$formative) "pls_weights@" else "pls_loadings@", l)
    put(case, table, v, loading = L[v, l], vif = vif[[v]]); put(case, sub("loadings", "item_weights", table), v, weight_b = x[[paste("weights", v)]]) } }
  axes <- pls_reflective(); if (length(axes) > 1) for (v in unlist(PLS$blocks)) put(case, "cross_loadings", v, L[v, ])
  if (length(axes) > 1) for (i in seq_along(axes)) { l <- axes[i]; put(case, "fornell_larcker", l, setNames(cor(S)[l, axes[seq_len(i - 1)]], axes[seq_len(i - 1)]), if (l %in% pls_measured()) setNames(sqrt(x[[paste("ave", l)]]), l)) }
  for (p in pls_pairs(axes)) pls_apart(e, d, p)
  for (l in names(PLS$causes)) {
    from <- PLS$causes[[l]]; m <- lm(reformulate(from, l), S); left <- sum(resid(m)^2); vif <- overlap(from, S); put(case, "pls_r2", l, r2 = summary(m)$r.squared, adj_r2 = summary(m)$adj.r.squared, bic = n * log(left / n) + (length(from) + 1) * log(n))
    for (f in from) put(case, "pls_paths", paste(f, l, sep = "|"), b = coef(m)[[f]], vif = vif[[f]], f2 = drop1(m)[f, "Sum of Sq"] / left)
  }
  routes <- pls_routes(); for (w in routes) put(case, "pls_indirect", w, b = x[[paste("routes", w)]])
  for (p in pls_reached()) put(case, "pls_total", p, b = x[[paste("total", p)]])
  for (p in unique(pls_ends(routes))) put(case, "pls_total_indirect", p, b = x[[paste("between", p)]])
}
pls_items_seen <- function(d) for (v in names(d)) { q <- psych::describe(d[[v]], type = 2); put(PLS$case, "pls_items_seen", v, mean = q$mean, median = q$median, min = q$min, max = q$max, sd = q$sd, skewness = q$skew, kurtosis = q$kurtosis) }

# How far the correlations of the model lie from those of the answers.
PLS_FITS <- expand.grid(which = c("saturated", "estimated"), table = c("pls_fit", "pls_fit_factors"), stringsAsFactors = FALSE)
pls_square <- function(R, s, x, table, which) {
  items <- unlist(PLS$blocks, use.names = FALSE); R <- R[items, items]; own <- rep(names(PLS$blocks), lengths(PLS$blocks)); L <- x[paste("loadings", items)]; now <- want <- cor(s$S)
  # What the arrows alone say of the axes: a result goes along with an earlier axis as far as its causes do.
  known <- setdiff(names(PLS$blocks), names(PLS$causes))
  for (l in names(PLS$causes)) { from <- PLS$causes[[l]]; b <- x[paste0("paths ", from, "|", l)]; for (k in known) want[l, k] <- want[k, l] <- sum(b * want[from, k]); known <- c(known, l) }
  C <- if (which == "saturated") now else want; M <- R
  for (i in seq_along(items)) for (j in seq_along(items)) if (i != j && (own[i] != own[j] || (table == "pls_fit_factors" && own[i] %in% pls_measured()))) M[i, j] <- L[[i]] * L[[j]] * C[own[i], own[j]]
  M
}
pls_gaps_of <- function(R, M, sample = FALSE) {
  gaps <- (R - M)[lower.tri(R, TRUE)]
  # Fewer different people than items leave nothing to take a logarithm of. Such a sample lies further away than any other.
  if (min(eigen(M, only.values = TRUE)$values) <= 0) ratio <- NA else if (qr(R, tol = 1e-9)$rank < ncol(R)) ratio <- if (sample) 0 else NA else ratio <- Re(eigen(solve(M) %*% R, only.values = TRUE)$values)
  c(srmr = sqrt(mean(gaps^2)), d_uls = sum(gaps^2), d_g = sum(log10(ratio)^2) / 2)
}
pls_fit <- function(e, d) {
  R <- cor(d); n <- e$n
  for (i in 1:4) {
    table <- PLS_FITS$table[i]; if (table == "pls_fit_factors" && !length(pls_measured())) next; which <- PLS_FITS$which[i]; M <- pls_square(R, e$s, e$x, table, which); values <- pls_gaps_of(R, M)
    chi2 <- if (is.na(values[["d_g"]])) NA else (n - 1) * (sum(diag(solve(M) %*% R)) + log(det(M)) - log(det(R)) - ncol(R)); values <- c(values, chi2 = chi2, nfi = 1 - chi2 / (-(n - 1) * log(det(R))))
    for (k in names(values)) add(PLS$case, paste(table, k, which, sep = "/"), values[[k]])
    if (table == "pls_fit_factors") whole_square(PLS$case, paste0("pls_items_", which), M)
  }
}
# How bad the fit is by chance when the model holds: Bollen and Stine (1992). The answers are turned until their correlations
# are those of the model, and the first 500 samples of people are drawn from those.
pls_fit_samples <- function(e, rows) {
  R <- cor(e$Z); root <- function(M, by) { v <- eigen(M, symmetric = TRUE); if (min(v$values) < 1e-10) NULL else v$vectors %*% diag(v$values^by) %*% t(v$vectors) }; undo <- root(R, -.5); if (is.null(undo)) return()
  for (i in 1:4) {
    table <- PLS_FITS$table[i]; which <- PLS_FITS$which[i]; M <- pls_square(R, e$s, e$x, table, which); turn <- root(M, .5); if (is.null(turn)) next
    X <- e$Z %*% undo %*% turn; colnames(X) <- colnames(e$Z); value <- pls_gaps_of(R, M)
    found <- do.call(rbind, parallel::mclapply(rows[1:500], function(r) { if (any(apply(e$Z[r, ], 2, sd) < 1e-8)) return(NULL); Z <- unit(X[r, ]); s <- lohmoeller(Z, e$s$w, 1e-9); if (!is.null(s)) pls_gaps_of(cor(Z), pls_square(cor(Z), s, pls_numbers(Z, s), table, which), TRUE) }, mc.cores = 2))
    for (k in names(value)) { x <- found[, k]; x <- x[!is.na(x)]; if (length(x) >= 250) put(paste0(PLS$case, "b"), paste0("pls_fit_boot@", k), paste0(which, if (table == "pls_fit_factors") "_factors"), b = value[[k]], boot_mean = mean(x), high_95 = quantile(x, .95, type = 6, names = FALSE), high_99 = quantile(x, .99, type = 6, names = FALSE)) }
  }
}

# What the samples say of one number. An endless value counts among the highest, and a sample without the number is left out.
sample_facts <- function(case, table, row, v, x, test = TRUE, all = TRUE) {
  x <- x[!is.na(x)]; if (isTRUE(sd(x) < 1e-10)) return(); q <- function(p) quantile(x, p, type = 6, names = FALSE)
  put(case, table, row, boot_se = sd(x), boot_low = q(.025), boot_high = q(.975)); if (test) put(case, table, row, t = v / sd(x), p = 2 * pnorm(-abs(v / sd(x))))
  if (all) { z <- qnorm(mean(x < v)); put(case, table, row, b = v, boot_mean = mean(x), bias = mean(x) - v, bc_low = q(pnorm(2 * z + qnorm(.025))), bc_high = q(pnorm(2 * z + qnorm(.975)))) }
}
# Twenty-four bars of equal width. A sample that lies within a millionth of the edge between two bars may stand in either.
bars <- function(case, table, row, x) {
  if (diff(range(x)) < 1e-10) return(); edges <- seq(min(x), max(x), length.out = 25); high <- hist(x, edges, right = FALSE, plot = FALSE)$counts; put(case, table, row, start = edges[1], step = edges[2] - edges[1])
  near <- c(0, vapply(edges[2:24], function(e) sum(abs(x - e) < 1e-6 * diff(range(x))), 0), 0); for (i in 1:24) add(case, paste(table, row, paste0("bar", i), sep = "/"), high[i], within = if (near[i] + near[i + 1]) near[i] + near[i + 1] else NA)
}
# plspm has a rule of its own for the sign of an axis: most of its loadings are positive. Where all of them have one sign in the
# sample, and in the whole file, both rules nearly always end there. So both have to find the same arrows in every sample, and
# with the same signs in all but one of 100 where that holds for both axes. A rule that leaves an axis upside down in some
# samples, as the app and this file had before ENGINE 11, does not pass.
pls_signs_by_plspm <- function(e, rows, sides) {
  gaps <- do.call(rbind, parallel::mclapply(rows, function(r) {
    X <- e$Z[r, ]; if (any(apply(X, 2, sd) < 1e-8)) return(NULL); Z <- unit(X); s <- lohmoeller(Z, NULL, 1e-9, sides = sides); if (is.null(s)) return(NULL)
    m <- NULL; capture.output(m <- tryCatch(by_plspm(as.data.frame(Z), tol = 1e-9, maxiter = 2000), error = function(e) NULL)); if (is.null(m)) return(NULL)
    x <- pls_numbers(Z, s); agreed <- vapply(names(PLS$blocks), function(l) { a <- x[paste("loadings", PLS$blocks[[l]])]; all(e$x[names(a)] > 0) && (all(a > 0) || all(a < 0)) }, NA)
    t(vapply(strsplit(pls_arrows(), "|", fixed = TRUE), function(p) { a <- x[[paste0("paths ", p[1], "|", p[2])]]; b <- m$path_coefs[p[2], p[1]]; c(abs(abs(a) - abs(b)), if (all(agreed[p]) && abs(a) > 1e-3) a * b < 0 else NA) }, c(0, 0)))
  }, mc.cores = 2))
  if (NROW(gaps) < length(rows) || max(gaps[, 1]) > 1e-3) stop("plspm finds other arrows in the samples, by up to ", signif(max(gaps[, 1]), 3))
  if (mean(gaps[, 2], na.rm = TRUE) > .01) stop("plspm finds the other sign in ", signif(100 * mean(gaps[, 2], na.rm = TRUE), 3), " of 100 arrows")
}
pls_samples <- function(e) {
  same_draws(20251225); n <- e$n; rows <- lapply(1:5000, function(i) sample.int(n, n, TRUE)); sides <- pls_sides(e$Z, e$s); pls_signs_by_plspm(e, rows[1:500], sides)
  B <- do.call(rbind, parallel::mclapply(rows, function(r) { X <- e$Z[r, ]; if (any(apply(X, 2, sd) < 1e-8)) return(NULL); Z <- unit(X); s <- lohmoeller(Z, NULL, 1e-9, sides = sides); if (!is.null(s)) pls_numbers(Z, s) }, mc.cores = 2))
  pls_intervals(e, B); pls_fit_samples(e, rows)
}
# Every number with the samples behind it. B has a row for each sample and the names of pls_numbers().
pls_usual <- function(table, row, name, e, B, test = TRUE, ...) { put(paste0(PLS$case, "b"), table, row, ...); sample_facts(paste0(PLS$case, "b"), table, row, e$x[[name]], B[, name], test, FALSE) }
pls_more <- function(table, row, name, e, B, test = FALSE) sample_facts(paste0(PLS$case, "b"), table, row, e$x[[name]], B[, name], test)
pls_intervals <- function(e, B) {
  case <- paste0(PLS$case, "b"); usual <- function(table, row, name, ...) pls_usual(table, row, name, e, B, ...); more <- function(table, row, name, ...) pls_more(table, row, name, e, B, ...)
  for (p in pls_arrows()) { usual("pls_paths", p, paste("paths", p)); more("pls_paths_boot", p, paste("paths", p), TRUE); more("pls_f2_boot", p, paste("f2", p)); more("pls_vif_boot", p, paste("vif", p)); bars(case, "pls_spread", p, B[, paste("paths", p)]) }
  pls_measures(e, B)
  for (l in pls_wide()) for (v in PLS$blocks[[l]]) { more(paste0("pls_loadings_boot@", l), v, paste("loadings", v), TRUE); more(paste0("pls_weights_boot@", l), v, paste("weights", v), TRUE); more(paste0("pls_item_vif_boot@", l), v, paste("item_vif", v)); bars(case, paste0("pls_weights_spread@", l), v, B[, paste("weights", v)]) }
  for (p in pls_pairs(pls_reflective())) { p <- paste(p, collapse = "|"); more("pls_htmt_boot", p, paste("htmt", p)) }
  for (p in pls_pairs(names(PLS$blocks))) { p <- paste(p, collapse = "|"); more("pls_joined_boot", p, paste("joined", p), TRUE) }
  for (l in names(PLS$causes)) more("pls_r2_boot", l, paste("r2", l))
  routes <- pls_routes(); for (w in routes) { usual("pls_indirect", w, paste("routes", w), FALSE, b = e$x[[paste("routes", w)]]); more("pls_indirect_boot", w, paste("routes", w), TRUE) }
  for (p in pls_reached()) { usual("pls_total", p, paste("total", p), FALSE, b = e$x[[paste("total", p)]]); more("pls_total_boot", p, paste("total", p), TRUE) }
  for (p in unique(pls_ends(routes))) { usual("pls_total_indirect", p, paste("between", p), FALSE, b = e$x[[paste("between", p)]]); more("pls_total_indirect_boot", p, paste("between", p), TRUE); bars(case, "pls_total_spread", p, B[, paste("total", p)]) }
  put(case, "pls_settings", "boot_samples", value = 5000); put(case, "pls_settings", "boot_used", value = nrow(B)); put(case, "pls_settings", "boot_seed", value = 20251225)
}
# The part that an axis made of axes prints for its parts too.
pls_measures <- function(e, B, axes = pls_wide(), pairs = pls_pairs(pls_reflective())) {
  usual <- function(table, row, name, ...) pls_usual(table, row, name, e, B, ...)
  for (l in axes) for (v in PLS$blocks[[l]]) if (l %in% PLS$formative) usual(paste0("pls_weights@", l), v, paste("weights", v), weight_b = e$x[[paste("weights", v)]], loading = e$x[[paste("loadings", v)]]) else { usual(paste0("pls_loadings@", l), v, paste("loadings", v), loading = e$x[[paste("loadings", v)]]); usual(paste0("pls_item_weights@", l), v, paste("weights", v)) }
  for (k in c("alpha_std", "rho_c", "ave")) for (l in intersect(axes, pls_measured())) pls_more(paste0("pls_quality_boot@", k), l, paste(k, l), e, B)
  for (p in pairs) for (k in c("htmt", "htmt2")) { p <- paste(p, collapse = "|"); usual(k, p, paste(k, p), FALSE) }
}

# For a path nearer to zero than .003 the number of people only says how small the path is, in the last digits.
pls_people <- function(e) {
  need <- function(b, alpha, power) ceiling(((qnorm(1 - alpha / 2) + qnorm(power)) / abs(b))^2)
  for (p in pls_arrows()) { b <- e$x[[paste("paths", p)]]; put(PLS$case, "pls_power", p, b = b, power_05 = 100 * pnorm(abs(b) * sqrt(e$n) - qnorm(.975)), power_01 = 100 * pnorm(abs(b) * sqrt(e$n) - qnorm(.995)), if (abs(b) > .003) c(need_05_80 = need(b, .05, .8), need_01_80 = need(b, .01, .8), need_05_90 = need(b, .05, .9), need_01_90 = need(b, .01, .9))) }
  # The smallest path that so many people find: the one that has the wanted chance.
  least <- function(alpha, power) uniroot(function(b) pnorm(b * sqrt(e$n) - qnorm(1 - alpha / 2)) - power, c(0, 100), tol = 1e-13)$root
  put(PLS$case, "pls_least", "smallest_path", least_05_80 = least(.05, .8), least_01_80 = least(.01, .8), least_05_90 = least(.05, .9), least_01_90 = least(.01, .9))
}

# Every axis from 0 to 100, as an average of its items, and what one point more of it adds to the result. An axis with a
# negative weight has no such average: it stays a standard score, and nothing of it is shown.
pls_importance <- function(e, d, ends = lapply(PLS$blocks, function(b) range(d[b]))) {
  case <- PLS$case; axes <- names(PLS$blocks); X <- as.matrix(d); P <- as.data.frame(e$s$S); shares <- list(); paths <- c()
  for (l in axes) { b <- PLS$blocks[[l]]; X[, b] <- 100 * (X[, b] - ends[[l]][1]) / diff(ends[[l]]); w <- e$s$w[[l]] / apply(d[b], 2, sd); if (any(w < 0)) next; shares[[l]] <- setNames(w / sum(w), b); P[[l]] <- drop(X[, b, drop = FALSE] %*% shares[[l]]) }
  for (l in names(PLS$causes)) { from <- PLS$causes[[l]]; paths[paste(from, l, sep = "|")] <- coef(lm(reformulate(from, l), P))[from] }
  ways <- c(pls_arrows(), pls_routes()); along <- vapply(strsplit(ways, "|", fixed = TRUE), function(k) prod(paths[paste(head(k, -1), k[-1], sep = "|")]), 0); total <- vapply(split(along, pls_ends(ways)), sum, 0)
  known <- names(shares); both <- function(p) all(strsplit(p, "|", fixed = TRUE)[[1]] %in% known)
  for (p in Filter(both, names(paths))) put(case, "pls_paths_100", p, b = paths[[p]]); for (p in Filter(both, names(total))) put(case, "pls_total_100", p, b = total[[p]])
  some_people(case, "pls_answers_100", X); some_people(case, "pls_scores_100", as.matrix(P[known]))
  for (l in axes) { b <- PLS$blocks[[l]]; way <- paste0(l, "|Y"); level <- if (l %in% known) c(performance = mean(P[[l]])); range <- c(min = ends[[l]][1], max = ends[[l]][2])
    put(case, "pls_axis_levels", l, range, level, if (l %in% known) c(sd = sd(P[[l]]))); put(case, "pls_importance@Y", l, range, level, if (l != "Y" && l %in% known) c(importance = total[[way]]))
    for (v in b) { put(case, "pls_item_levels", v, performance = mean(X[, v]), range, if (l %in% known) c(weight_100 = shares[[l]][[v]]))
      # What one point more of this item alone adds.
      if (l != "Y") put(case, "pls_item_importance@Y", v, importance_std = e$x[[paste("weights", v)]] * e$x[[paste("total", way)]], performance = mean(X[, v]), if (l %in% known) c(importance = shares[[l]][[v]] * total[[way]])) } }
}

# Ten times, every tenth of the people is hidden and predicted from the others alone: nothing of a hidden person
# reaches the averages, spreads, weights or arrows that predict this person.
pls_hidden <- function(e, d) {
  n <- e$n; to <- c(PLS$blocks$B, PLS$blocks$Y); from <- c(PLS$blocks$A, PLS$blocks$C); same_draws(20251225); X <- as.matrix(d)
  empty <- array(NA_real_, c(n, length(to), 10), list(NULL, to, NULL)); model <- lines <- average <- empty; axes <- guess <- array(NA_real_, c(n, 2, 10), list(NULL, c("B", "Y"), NULL))
  for (time in 1:10) { part <- sample(rep_len(1:10, n)); for (k in 1:10) {
    out <- part == k; seen <- X[!out, ]; m <- colMeans(seen); s <- apply(seen, 2, sd); s0 <- lohmoeller(unit(seen), e$s$w); num <- pls_numbers(unit(seen), s0); b <- function(p) num[[paste("paths", p)]]
    H <- sweep(sweep(X[out, , drop = FALSE], 2, m), 2, s, "/"); score <- vapply(names(PLS$blocks), function(l) drop(H[, PLS$blocks[[l]], drop = FALSE] %*% s0$w[[l]]), numeric(sum(out))); score <- matrix(score, sum(out), dimnames = list(NULL, names(PLS$blocks)))
    B <- score[, "A"] * b("A|B"); Y <- score[, "A"] * b("A|Y") + B * b("B|Y") + score[, "C"] * b("C|Y"); as_people <- sqrt(sum(!out) / (sum(!out) - 1)); axes[out, , time] <- score[, c("B", "Y")] * as_people; guess[out, , time] <- cbind(B, Y) * as_people
    for (v in to) { model[out, v, time] <- m[[v]] + s[[v]] * num[[paste("loadings", v)]] * (if (v == "y") Y else B); average[out, v, time] <- m[[v]]; lines[out, v, time] <- predict(lm(reformulate(from, v), d[!out, ]), d[out, ]) }
  } }
  given <- model; off <- function(P) sweep(-P, 1:2, X[, to], "+"); off <- list(model = off(model), average = off(average), lines = off(lines)); root <- function(x) sqrt(mean(x^2))
  for (v in to) put("pls", "pls_predict", v, q2_predict = 1 - sum(off$model[, v, ]^2) / sum(off$average[, v, ]^2), rmse = root(off$model[, v, ]), rmse_lm = root(off$lines[, v, ]), rmse_ia = root(off$average[, v, ]), mae = mean(abs(off$model[, v, ])), mae_lm = mean(abs(off$lines[, v, ])), mae_ia = mean(abs(off$average[, v, ])))
  # An axis has a spread of 1 over the people who were seen, counted by n and not by n - 1.
  for (l in c("B", "Y")) { gap <- axes[, l, ] - guess[, l, ]; put("pls", "pls_predict_axes", l, q2_predict = 1 - sum(gap^2) / sum(axes[, l, ]^2), rmse = root(gap), mae = mean(abs(gap))) }
  # The spread is taken over the errors of all ten divisions, and the count is the number of people. `plain`
  # averages the ten errors of each person first and then compares the people with the usual paired test.
  loss <- function(kind, v) apply(off[[kind]][, v, , drop = FALSE]^2, c(1, 3), mean)
  for (other in c("average", "lines")) { test <- function(table, row, v) { a <- loss("model", v); b <- loss(other, v); x <- a - b; w <- t.test(rowMeans(x)); t <- mean(x) / sqrt(mean((x - mean(x))^2) / n)
      put("pls", table, row, loss = mean(a), loss_other = mean(b), gap = mean(x)); at <- paste(table, row, c("t", "p"), sep = "/"); add("pls", at, c(t, 2 * pt(-abs(t), n - 1)), c(w$statistic, w$p.value)) }
    test(paste0("pls_cvpat_", other), "B", PLS$blocks$B); test(paste0("pls_cvpat_", other), "Y", "y"); test(paste0("pls_cvpat_", other), "overall", to); for (v in to) test(paste0("pls_cvpat_items_", other), v, v) }
  # For each person the average of the ten times, and of all ten together how they are spread.
  long <- function(A) apply(A, 2, as.vector); people <- function(A) { M <- apply(A, 1:2, mean); rownames(M) <- rownames(d); M }
  for (t in list(list("items", given), list("items_left", off$model), list("axes_given", guess), list("axes_left", axes - guess))) { some_people("pls", paste0("pls_predict_", t[[1]]), people(t[[2]])); describe("pls", paste0("pls_predict_", sub("_given", "", t[[1]]), "_seen"), long(t[[2]])) }
  for (v in to) bars("pls", "pls_predict_items_spread", v, as.vector(off$model[, v, ])); for (l in c("B", "Y")) bars("pls", "pls_predict_axes_spread", l, as.vector((axes - guess)[, l, ]))
  put("pls", "pls_settings", "predict_parts", value = 10); put("pls", "pls_settings", "predict_times", value = 10)
}

# The same model in two groups: Henseler, Ringle and Sarstedt (2016). People change places at random with the
# app's seed. Items are standardised inside each group first, which is the app's one change to the paper.
pls_two_groups <- function(d, g) {
  first <- as.integer(g) == 1; n <- length(g); k <- names(PLS$blocks); whole <- lohmoeller(unit(d)); Z <- unit(d); inside <- Z
  for (r in list(first, !first)) inside[r, ] <- unit(d[r, ])
  same_draws(20251225); score <- vapply(k, function(l) drop(Z[, PLS$blocks[[l]], drop = FALSE] %*% whole$w[[l]]), numeric(n))
  beside <- NULL; look <- function(rows) { a <- lohmoeller(unit(inside[rows, ]), whole$w, 1e-9); b <- lohmoeller(unit(inside[-rows, ]), whole$w, 1e-9); if (is.null(a) || is.null(b)) return(rep(NA, 16))
    all <- function(w) vapply(k, function(l) drop(inside[, PLS$blocks[[l]], drop = FALSE] %*% w[[l]]), numeric(n)); path <- function(rows, s) pls_numbers(unit(inside[rows, ]), s)[paste("paths", pls_arrows())]
    A <- all(a$w); B <- all(b$w); pa <- path(rows, a); pb <- path(-rows, b); if (is.null(beside)) beside <<- cbind(pa, pb)
    c(colSums(A * B) / sqrt(colSums(A^2) * colSums(B^2)), colMeans(score[rows, ]) - colMeans(score[-rows, ]), log(apply(score[rows, ], 2, var) / apply(score[-rows, ], 2, var)), pa - pb) }
  real <- look(which(first)); colnames(beside) <- levels(g); for (l in levels(g)) put("plsg", "pls_group_sizes", l, n = sum(g == l)); for (j in 1:4) put("plsg", "pls_group_paths", pls_arrows()[j], beside[j, ]); chance <- t(vapply(1:1000, function(i) look(sample.int(n, sum(first))), real)); share <- function(hit) (sum(hit, na.rm = TRUE) + 1) / (sum(!is.na(hit)) + 1); tiny <- 1e-9
  for (j in 1:4) { put("plsg", "pls_invariance", k[j], same_weights = real[[j]], limit = quantile(chance[, j], .05, names = FALSE, na.rm = TRUE), mean_gap = real[[4 + j]], mean_p = share(abs(chance[, 4 + j]) >= abs(real[[4 + j]]) - tiny), spread_p = share(abs(chance[, 8 + j]) >= abs(real[[8 + j]]) - tiny)); if (k[j] != "Y") put("plsg", "pls_invariance", k[j], same_p = share(chance[, j] <= real[[j]] + tiny)) }
  p <- vapply(13:16, function(j) share(abs(chance[, j]) >= abs(real[[j]]) - tiny), 0); for (j in 1:4) put("plsg", "pls_group_paths", pls_arrows()[j], difference = real[[12 + j]], p = p[j], p_holm = p.adjust(p, "holm")[j])
}

# What the page shows of each person and of every two items, for a model that is set as PLS (see with_model). `X`: the
# answers, or what stands for them. `beside`: what else stands beside the causes of a result, such as a product of two axes.
pls_people_and_squares <- function(case, X, e, beside = list()) {
  Z <- unit(X); n <- nrow(Z); on_n <- sqrt(n / (n - 1)); scores <- e$S * on_n; rownames(scores) <- rownames(Z) <- rownames(X)
  both <- function(table, M) { some_people(case, table, M); describe(case, paste0(table, "_seen"), M); keep <- apply(M, 2, sd) > 1e-10; if (table != "pls_scores" && sum(keep) > 1) whole_square(case, paste0(table, "_joined"), cor(M[, keep])) }
  both("pls_scores", scores); whole_square(case, "pls_joined", cor(scores)); some_people(case, "pls_answers", as.matrix(X)); some_people(case, "pls_answers_standard", Z * on_n); whole_square(case, "pls_items_joined", cor(X)); whole_square(case, "pls_items_covariance", cov(X) * (n - 1) / n)
  # What the axis leaves of an item, and what the causes leave of a result, are what a regression leaves.
  shown <- setdiff(names(Filter(function(b) length(b) > 1, PLS$blocks)), PLS$formative); if (length(shown)) both("pls_item_left", do.call(cbind, unname(lapply(shown, function(l) sapply(PLS$blocks[[l]], function(v) resid(lm(Z[, v] * on_n ~ scores[, l])))))))
  both("pls_result_left", sapply(names(PLS$causes), function(l) resid(lm(scores[, l] ~ cbind(e$S[, PLS$causes[[l]]], beside[[l]])))))
  # The weights of every round, until none moves by a ten-millionth.
  rounds <- list(); lohmoeller(Z, NULL, 1e-7, function(w) rounds[[length(rounds) + 1]] <<- setNames(unlist(w), unlist(PLS$blocks)))
  for (i in unique(pmin(c(1:3, length(rounds)), length(rounds)))) put(case, "pls_rounds", paste0("round", i), rounds[[i]])
  put(case, "pls_settings", "rounds", value = length(rounds) - 1)
}
