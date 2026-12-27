# Reference values for PLS-SEM. Read by reference.R.
#
# plspm gives the solution of everybody. The samples, the hidden people and the groups need thousands of
# solutions: they come from lohmoeller() below, which works on the answers of the people (the app works on
# correlations only) and has to agree with plspm first. The drawing of people is repeated with the seed that the
# app writes beside its result, so both sides see the same samples.
PLS <- list(blocks = list(A = I[1:3], B = I[4:6], C = c("x1", "x2"), Y = "y"), formative = "C", causes = list(B = "A", Y = c("A", "B", "C")))
PLS_ARROWS <- list(c("A", "B"), c("A", "Y"), c("B", "Y"), c("C", "Y"))

# Lohmoeller (1989), path weighting. `like` holds weights that decide the arbitrary sign of each axis.
lohmoeller <- function(Z, like = NULL, stop_at = 1e-11) {
  axes <- names(PLS$blocks); n1 <- nrow(Z) - 1
  score <- function(w) { S <- vapply(axes, function(l) drop(Z[, PLS$blocks[[l]], drop = FALSE] %*% w[[l]]), numeric(nrow(Z))); s <- sqrt(colSums(S^2) / n1); list(S = sweep(S, 2, s, "/"), w = Map(`/`, w, s)) }
  now <- score(lapply(PLS$blocks, function(b) rep(1, length(b))))
  for (round in 1:2000) {
    S <- now$S; inner <- S * 0
    for (l in names(PLS$causes)) {
      from <- PLS$causes[[l]]
      inner[, l] <- inner[, l] + S[, from, drop = FALSE] %*% qr.coef(qr(S[, from, drop = FALSE]), S[, l])
      for (f in from) inner[, f] <- inner[, f] + S[, l] * sum(S[, l] * S[, f]) / n1
    }
    new <- score(lapply(setNames(axes, axes), function(l) { X <- Z[, PLS$blocks[[l]], drop = FALSE]; if (l %in% PLS$formative) qr.coef(qr(X), inner[, l]) else drop(crossprod(X, inner[, l])) }))
    gap <- max(abs(unlist(new$w) - unlist(now$w))); now <- new
    if (!is.finite(gap)) return(NULL)
    if (gap < stop_at) break
  }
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
  for (l in c("A", "B")) {
    b <- PLS$blocks[[l]]; R <- crossprod(Z[, b]) / n1; k <- length(b); a <- L[b, l]
    out[paste("alpha_std", l)] <- k / (k - 1) * (1 - k / sum(R)); out[paste("rho_c", l)] <- sum(a)^2 / (sum(a)^2 + sum(1 - a^2)); out[paste("ave", l)] <- mean(a^2)
  }
  for (l in names(PLS$blocks)) for (v in PLS$blocks[[l]]) { out[paste("loadings", v)] <- L[v, l]; out[paste("weights", v)] <- s$w[[l]][match(v, PLS$blocks[[l]])] }
  A <- abs(crossprod(Z)) / n1; within <- function(l) { b <- PLS$blocks[[l]]; if (length(b) < 2) 1 else mean(A[b, b][lower.tri(diag(length(b)))]) }
  for (p in list(c("A", "B"), c("A", "Y"), c("B", "Y"))) out[paste0("htmt ", p[1], "|", p[2])] <- mean(A[PLS$blocks[[p[1]]], PLS$blocks[[p[2]]]]) / sqrt(within(p[1]) * within(p[2]))
  # HTMT2 (Roemer, Schuberth and Henseler, 2021): geometric means. Without any correlation between two items of one axis there is none.
  middle <- function(x) if (any(x < 1e-12)) 0 else exp(mean(log(x))); inner <- function(l) { b <- PLS$blocks[[l]]; if (length(b) < 2) 1 else middle(A[b, b][lower.tri(diag(length(b)))]) }
  for (p in list(c("A", "B"), c("A", "Y"), c("B", "Y"))) { under <- inner(p[1]) * inner(p[2]); out[paste0("htmt2 ", p[1], "|", p[2])] <- if (under == 0) NA else middle(A[PLS$blocks[[p[1]]], PLS$blocks[[p[2]]]]) / sqrt(under) }
  out["routes A|B|Y"] <- out[["paths A|B"]] * out[["paths B|Y"]]
  out["total A|Y"] <- out[["paths A|Y"]] + out[["routes A|B|Y"]]
  unlist(out)
}

pls_everybody <- function(d) {
  inner <- rbind(A = c(0, 0, 0, 0), B = c(1, 0, 0, 0), C = c(0, 0, 0, 0), Y = c(1, 1, 1, 0)); colnames(inner) <- rownames(inner)
  m <- suppressWarnings(plspm::plspm(d, inner, unname(PLS$blocks), modes = c("A", "A", "B", "A"), scheme = "path", tol = 1e-20, maxiter = 2000))
  Z <- unit(d); s <- lohmoeller(Z); x <- pls_numbers(Z, s)
  of <- function(column) setNames(m$outer_model[[column]], as.character(m$outer_model$name))
  turned <- sign(diag(cor(as.matrix(m$scores), s$S)))[match(as.character(m$outer_model$block), names(PLS$blocks))]
  gaps <- c(of("loading") * turned - x[paste("loadings", names(of("loading")))], abs(of("weight")) - abs(x[paste("weights", names(of("weight")))]), m$inner_summary[c("B", "Y"), "R2"] - x[c("r2 B", "r2 Y")])
  if (max(abs(gaps)) > 1e-7) stop("plspm and lohmoeller() differ by ", signif(max(abs(gaps)), 3))
  list(Z = Z, s = s, x = x, n = nrow(Z))
}

pls_quality <- function(e, d) {
  Z <- e$Z; s <- e$s; x <- e$x; n <- e$n; S <- as.data.frame(s$S); R <- cor(d); L <- cor(d, s$S)
  for (l in c("A", "B")) {
    b <- PLS$blocks[[l]]; w <- s$w[[l]]; off <- R[b, b]; diag(off) <- 0; W <- tcrossprod(w); diag(W) <- 0
    put("pls", "pls_quality", l, alpha_std = suppressMessages(psych::alpha(d[b], warnings = FALSE))$total$std.alpha, rho_a = sum(w^2)^2 * sum(w * off %*% w) / sum(w * W %*% w), rho_c = x[[paste("rho_c", l)]], ave = x[[paste("ave", l)]])
    for (v in b) put("pls", paste0("pls_loadings@", l), v, vif = 1 / (1 - summary(lm(reformulate(setdiff(b, v), v), d))$r.squared))
  }
  for (v in unlist(PLS$blocks)) put("pls", "cross_loadings", v, A = L[v, "A"], B = L[v, "B"], C = L[v, "C"], Y = L[v, "Y"])
  put("pls", "fornell_larcker", "A", A = sqrt(x[["ave A"]])); put("pls", "fornell_larcker", "B", A = cor(S$A, S$B), B = sqrt(x[["ave B"]])); put("pls", "fornell_larcker", "Y", A = cor(S$A, S$Y), B = cor(S$B, S$Y))
  put("pls", "htmt", "A|B", htmt = semTools::htmt("A =~ i1 + i2 + i3\nB =~ i4 + i5 + i6", d, htmt2 = FALSE)[2, 1])
  for (p in c("A|Y", "B|Y")) put("pls", "htmt", p, htmt = x[[paste("htmt", p)]])
  put("pls", "htmt2", "A|B", htmt2 = semTools::htmt("A =~ i1 + i2 + i3\nB =~ i4 + i5 + i6", d, htmt2 = TRUE)[2, 1])
  for (p in c("A|Y", "B|Y")) put("pls", "htmt2", p, htmt2 = x[[paste("htmt2", p)]])
  for (l in c("B", "Y")) { m <- lm(reformulate(PLS$causes[[l]], l), S); k <- length(PLS$causes[[l]]); put("pls", "pls_r2", l, r2 = summary(m)$r.squared, adj_r2 = summary(m)$adj.r.squared, bic = n * log(sum(resid(m)^2) / n) + (k + 1) * log(n)) }
  m <- lm(Y ~ A + B + C, S); v <- car::vif(m); for (f in c("A", "B", "C")) put("pls", "pls_paths", paste0(f, "|Y"), b = coef(m)[[f]], vif = v[[f]], f2 = drop1(m)[f, "Sum of Sq"] / sum(resid(m)^2))
  m <- lm(B ~ A, S); put("pls", "pls_paths", "A|B", b = coef(m)[["A"]], vif = 1, f2 = drop1(m)["A", "Sum of Sq"] / sum(resid(m)^2))
  for (v in unlist(PLS$blocks[1:3])) { q <- psych::describe(d[[v]], type = 2); put("pls", "pls_items_seen", v, mean = q$mean, median = q$median, min = q$min, max = q$max, sd = q$sd) }
}

# How far the correlations of the model lie from those of the answers. Written out for this model alone.
pls_fit <- function(e, d) {
  R <- cor(d); n <- e$n; items <- colnames(e$Z); own <- rep(names(PLS$blocks), lengths(PLS$blocks)); L <- e$x[paste("loadings", items)]; now <- cor(e$s$S)
  b <- function(p) e$x[[paste("paths", p)]]; ac <- now["A", "C"]; bc <- b("A|B") * ac
  want <- now; put_in <- function(i, j, v) want[i, j] <<- want[j, i] <<- v
  put_in("B", "C", bc); put_in("A", "Y", b("A|Y") + b("B|Y") * b("A|B") + b("C|Y") * ac); put_in("B", "Y", b("A|Y") * b("A|B") + b("B|Y") + b("C|Y") * bc); put_in("C", "Y", b("A|Y") * ac + b("B|Y") * bc + b("C|Y"))
  for (kind in c("pls_fit", "pls_fit_factors")) for (which in c("saturated", "estimated")) {
    C <- if (which == "saturated") now else want; M <- R
    for (i in seq_along(items)) for (j in seq_along(items)) if (i != j && (own[i] != own[j] || (kind == "pls_fit_factors" && own[i] %in% c("A", "B")))) M[i, j] <- L[[i]] * L[[j]] * C[own[i], own[j]]
    gaps <- (R - M)[lower.tri(R, TRUE)]; ratio <- Re(eigen(solve(M) %*% R, only.values = TRUE)$values)
    chi2 <- (n - 1) * (sum(diag(solve(M) %*% R)) + log(det(M)) - log(det(R)) - ncol(R)); values <- c(srmr = sqrt(mean(gaps^2)), d_uls = sum(gaps^2), d_g = sum(log10(ratio)^2) / 2, chi2 = chi2, nfi = 1 - chi2 / (-(n - 1) * log(det(R))))
    # Fewer people than items leave nothing to take a logarithm of.
    if (min(eigen(M, only.values = TRUE)$values) <= 0 || qr(R, tol = 1e-9)$rank < ncol(R)) values[c("d_g", "chi2", "nfi")] <- NA
    for (k in names(values)) add("pls", paste(kind, k, which, sep = "/"), values[[k]])
  }
}

pls_samples <- function(e) {
  same_draws(20251225); n <- e$n; all <- vector("list", 5000)
  for (i in 1:5000) { rows <- sample.int(n, n, TRUE); X <- e$Z[rows, ]; if (any(apply(X, 2, sd) < 1e-8)) next; Z <- unit(X); s <- lohmoeller(Z, e$s$w, 1e-9); if (!is.null(s)) all[[i]] <- pls_numbers(Z, s) }
  B <- do.call(rbind, all); q <- function(x, p) quantile(x, p, type = 6, names = FALSE)
  usual <- function(table, row, name, test = TRUE) { x <- B[, name]; if (startsWith(name, "htmt2")) x <- x[!is.na(x)]; # some samples have none
    v <- e$x[[name]]; if (sd(x) < 1e-10) return(); put("plsb", table, row, boot_se = sd(x), boot_low = q(x, .025), boot_high = q(x, .975)); if (test) put("plsb", table, row, t = v / sd(x), p = 2 * pnorm(-abs(v / sd(x)))) }
  more <- function(table, row, name) { x <- B[, name]; v <- e$x[[name]]; z <- qnorm(mean(x < v)); usual(table, row, name, FALSE); put("plsb", table, row, b = v, boot_mean = mean(x), bias = mean(x) - v, bc_low = q(x, pnorm(2 * z + qnorm(.025))), bc_high = q(x, pnorm(2 * z + qnorm(.975)))) }
  for (p in vapply(PLS_ARROWS, paste, "", collapse = "|")) { usual("pls_paths", p, paste("paths", p)); more("pls_paths_boot", p, paste("paths", p)); more("pls_f2_boot", p, paste("f2", p)) }
  for (l in c("A", "B")) for (v in PLS$blocks[[l]]) { usual(paste0("pls_loadings@", l), v, paste("loadings", v)); usual(paste0("pls_item_weights@", l), v, paste("weights", v)); put("plsb", paste0("pls_loadings@", l), v, loading = e$x[[paste("loadings", v)]]) }
  for (v in PLS$blocks$C) { usual("pls_weights@C", v, paste("weights", v)); put("plsb", "pls_weights@C", v, weight_b = e$x[[paste("weights", v)]], loading = e$x[[paste("loadings", v)]]) }
  for (p in c("A|B", "A|Y", "B|Y")) usual("htmt", p, paste("htmt", p), FALSE)
  for (p in c("A|B", "A|Y", "B|Y")) usual("htmt2", p, paste("htmt2", p), FALSE)
  for (l in c("B", "Y")) more("pls_r2_boot", l, paste("r2", l))
  for (k in c("alpha_std", "rho_c", "ave")) for (l in c("A", "B")) more(paste0("pls_quality_boot@", k), l, paste(k, l))
  usual("pls_indirect", "A|B|Y", "routes A|B|Y", FALSE); put("plsb", "pls_indirect", "A|B|Y", b = e$x[["routes A|B|Y"]]); usual("pls_total", "A|Y", "total A|Y", FALSE); put("plsb", "pls_total", "A|Y", b = e$x[["total A|Y"]])
}

# For a path nearer to zero than .003 the number of people only says how small the path is, in the last digits.
pls_people <- function(e) {
  need <- function(b, alpha, power) ceiling(((qnorm(1 - alpha / 2) + qnorm(power)) / abs(b))^2)
  for (p in vapply(PLS_ARROWS, paste, "", collapse = "|")) { b <- e$x[[paste("paths", p)]]; put("pls", "pls_power", p, b = b, power_05 = 100 * pnorm(abs(b) * sqrt(e$n) - qnorm(.975)), power_01 = 100 * pnorm(abs(b) * sqrt(e$n) - qnorm(.995)), if (abs(b) > .003) c(need_05_80 = need(b, .05, .8), need_01_80 = need(b, .01, .8), need_05_90 = need(b, .05, .9), need_01_90 = need(b, .01, .9))) }
}

# Every axis from 0 to 100, as an average of its items, and what one point more of it adds to the result.
pls_importance <- function(e, d) {
  X <- as.data.frame(lapply(d, function(x) 100 * (x - min(x)) / diff(range(x)))); ends <- function(b) range(d[b])
  P <- lapply(names(PLS$blocks), function(l) { b <- PLS$blocks[[l]]; w <- e$s$w[[l]] / apply(d[b], 2, sd); if (any(w < 0)) NULL else 100 * (as.matrix(d[b]) %*% (w / sum(w)) - ends(b)[1]) / diff(ends(b)) }); names(P) <- names(PLS$blocks)
  if (any(vapply(P, is.null, NA))) return()
  P <- as.data.frame(lapply(P, drop)); y <- coef(lm(Y ~ A + B + C, P)); a <- coef(lm(B ~ A, P))[["A"]]; adds <- c(A = y[["A"]] + a * y[["B"]], B = y[["B"]], C = y[["C"]])
  for (l in names(adds)) put("pls", "pls_importance@Y", l, importance = adds[[l]], performance = mean(P[[l]]), min = ends(PLS$blocks[[l]])[1], max = ends(PLS$blocks[[l]])[2])
  put("pls", "pls_importance@Y", "Y", performance = mean(P$Y))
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
  off <- function(P) sweep(-P, 1:2, X[, to], "+"); off <- list(model = off(model), average = off(average), lines = off(lines)); root <- function(x) sqrt(mean(x^2))
  for (v in to) put("pls", "pls_predict", v, q2_predict = 1 - sum(off$model[, v, ]^2) / sum(off$average[, v, ]^2), rmse = root(off$model[, v, ]), rmse_lm = root(off$lines[, v, ]), rmse_ia = root(off$average[, v, ]), mae = mean(abs(off$model[, v, ])), mae_lm = mean(abs(off$lines[, v, ])), mae_ia = mean(abs(off$average[, v, ])))
  # An axis has a spread of 1 over the people who were seen, counted by n and not by n - 1.
  for (l in c("B", "Y")) { gap <- axes[, l, ] - guess[, l, ]; put("pls", "pls_predict_axes", l, q2_predict = 1 - sum(gap^2) / sum(axes[, l, ]^2), rmse = root(gap), mae = mean(abs(gap))) }
  # The spread is taken over the errors of all ten divisions, and the count is the number of people. `plain`
  # averages the ten errors of each person first and then compares the people with the usual paired test.
  loss <- function(kind, v) apply(off[[kind]][, v, , drop = FALSE]^2, c(1, 3), mean)
  for (other in c("average", "lines")) { test <- function(table, row, v) { a <- loss("model", v); b <- loss(other, v); x <- a - b; w <- t.test(rowMeans(x)); t <- mean(x) / sqrt(mean((x - mean(x))^2) / n)
      put("pls", table, row, loss = mean(a), loss_other = mean(b), gap = mean(x)); at <- paste(table, row, c("t", "p"), sep = "/"); add("pls", at, c(t, 2 * pt(-abs(t), n - 1)), c(w$statistic, w$p.value)) }
    test(paste0("pls_cvpat_", other), "B", PLS$blocks$B); test(paste0("pls_cvpat_", other), "Y", "y"); test(paste0("pls_cvpat_", other), "overall", to); for (v in to) test(paste0("pls_cvpat_items_", other), v, v) }
}

# The same model in two groups: Henseler, Ringle and Sarstedt (2016). People change places at random with the
# app's seed. Items are standardised inside each group first, which is the app's one change to the paper.
pls_two_groups <- function(d, g) {
  first <- as.integer(g) == 1; n <- length(g); k <- names(PLS$blocks); whole <- lohmoeller(unit(d)); Z <- unit(d); inside <- Z
  for (r in list(first, !first)) inside[r, ] <- unit(d[r, ])
  same_draws(20251225); score <- vapply(k, function(l) drop(Z[, PLS$blocks[[l]], drop = FALSE] %*% whole$w[[l]]), numeric(n))
  look <- function(rows) { a <- lohmoeller(unit(inside[rows, ]), whole$w, 1e-9); b <- lohmoeller(unit(inside[-rows, ]), whole$w, 1e-9); if (is.null(a) || is.null(b)) return(rep(NA, 16))
    all <- function(w) vapply(k, function(l) drop(inside[, PLS$blocks[[l]], drop = FALSE] %*% w[[l]]), numeric(n)); path <- function(rows, s) pls_numbers(unit(inside[rows, ]), s)[paste("paths", vapply(PLS_ARROWS, paste, "", collapse = "|"))]
    A <- all(a$w); B <- all(b$w); pa <- path(rows, a); pb <- path(-rows, b)
    c(colSums(A * B) / sqrt(colSums(A^2) * colSums(B^2)), colMeans(score[rows, ]) - colMeans(score[-rows, ]), log(apply(score[rows, ], 2, var) / apply(score[-rows, ], 2, var)), pa - pb) }
  real <- look(which(first)); chance <- t(vapply(1:1000, function(i) look(sample.int(n, sum(first))), real)); share <- function(hit) (sum(hit, na.rm = TRUE) + 1) / (sum(!is.na(hit)) + 1); tiny <- 1e-9
  for (j in 1:4) { put("plsg", "pls_invariance", k[j], same_weights = real[[j]], limit = quantile(chance[, j], .05, names = FALSE, na.rm = TRUE), mean_gap = real[[4 + j]], mean_p = share(abs(chance[, 4 + j]) >= abs(real[[4 + j]]) - tiny), spread_p = share(abs(chance[, 8 + j]) >= abs(real[[8 + j]]) - tiny)); if (k[j] != "Y") put("plsg", "pls_invariance", k[j], same_p = share(chance[, j] <= real[[j]] + tiny)) }
  p <- vapply(13:16, function(j) share(abs(chance[, j]) >= abs(real[[j]]) - tiny), 0); for (j in 1:4) put("plsg", "pls_group_paths", paste(PLS_ARROWS[[j]], collapse = "|"), difference = real[[12 + j]], p = p[j], p_holm = p.adjust(p, "holm")[j])
}
