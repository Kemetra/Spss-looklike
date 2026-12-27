# Reference values for PLS-SEM. Read by reference.R.
#
# plspm gives the solution of everybody. The samples, the hidden people and the groups need thousands of
# solutions: they come from lohmoeller() below, which works on the answers of the people (the app works on
# correlations only) and has to agree with plspm first. The drawing of people is repeated with the seed that the
# app writes beside its result, so both sides see the same samples.
PLS <- list(blocks = list(A = I[1:3], B = I[4:6], C = c("x1", "x2"), Y = "y"), formative = "C", causes = list(B = "A", Y = c("A", "B", "C")))
PLS_ARROWS <- list(c("A", "B"), c("A", "Y"), c("B", "Y"), c("C", "Y"))

# Lohmoeller (1989), path weighting. `like` holds weights that decide the arbitrary sign of each axis.
lohmoeller <- function(Z, like = NULL, stop_at = 1e-11, seen = function(w) NULL) {
  axes <- names(PLS$blocks); n1 <- nrow(Z) - 1
  score <- function(w) { S <- vapply(axes, function(l) drop(Z[, PLS$blocks[[l]], drop = FALSE] %*% w[[l]]), numeric(nrow(Z))); s <- sqrt(colSums(S^2) / n1); list(S = sweep(S, 2, s, "/"), w = Map(`/`, w, s)) }
  now <- score(lapply(PLS$blocks, function(b) rep(1, length(b)))); seen(now$w)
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
  for (l in names(PLS$causes)) { from <- PLS$causes[[l]]; out[paste0("vif ", from, "|", l)] <- diag(solve(C[from, from, drop = FALSE])) }
  for (b in Filter(function(b) length(b) > 1, PLS$blocks)) out[paste("item_vif", b)] <- diag(solve(crossprod(Z[, b]) / n1))
  for (p in combn(names(PLS$blocks), 2, simplify = FALSE)) out[paste0("joined ", p[1], "|", p[2])] <- C[p[1], p[2]]
  out["routes A|B|Y"] <- out[["paths A|B"]] * out[["paths B|Y"]]
  for (p in c("A|B", "B|Y", "C|Y")) out[paste("total", p)] <- out[[paste("paths", p)]]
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
    put("pls", "pls_quality", l, items = length(b), alpha_std = suppressMessages(psych::alpha(d[b], warnings = FALSE))$total$std.alpha, rho_a = sum(w^2)^2 * sum(w * off %*% w) / sum(w * W %*% w), rho_c = x[[paste("rho_c", l)]], ave = x[[paste("ave", l)]])
    for (v in b) put("pls", paste0("pls_loadings@", l), v, vif = 1 / (1 - summary(lm(reformulate(setdiff(b, v), v), d))$r.squared))
  }
  for (v in PLS$blocks$C) put("pls", "pls_weights@C", v, weight_b = x[[paste("weights", v)]], loading = L[v, "C"], vif = 1 / (1 - cor(d$x1, d$x2)^2))
  for (v in unlist(PLS$blocks)) put("pls", "cross_loadings", v, A = L[v, "A"], B = L[v, "B"], C = L[v, "C"], Y = L[v, "Y"])
  put("pls", "fornell_larcker", "A", A = sqrt(x[["ave A"]])); put("pls", "fornell_larcker", "B", A = cor(S$A, S$B), B = sqrt(x[["ave B"]])); put("pls", "fornell_larcker", "Y", A = cor(S$A, S$Y), B = cor(S$B, S$Y))
  put("pls", "htmt", "A|B", htmt = semTools::htmt("A =~ i1 + i2 + i3\nB =~ i4 + i5 + i6", d, htmt2 = FALSE)[2, 1])
  for (p in c("A|Y", "B|Y")) put("pls", "htmt", p, htmt = x[[paste("htmt", p)]])
  put("pls", "htmt2", "A|B", htmt2 = semTools::htmt("A =~ i1 + i2 + i3\nB =~ i4 + i5 + i6", d, htmt2 = TRUE)[2, 1])
  for (p in c("A|Y", "B|Y")) put("pls", "htmt2", p, htmt2 = x[[paste("htmt2", p)]])
  for (l in c("B", "Y")) { m <- lm(reformulate(PLS$causes[[l]], l), S); k <- length(PLS$causes[[l]]); put("pls", "pls_r2", l, r2 = summary(m)$r.squared, adj_r2 = summary(m)$adj.r.squared, bic = n * log(sum(resid(m)^2) / n) + (k + 1) * log(n)) }
  m <- lm(Y ~ A + B + C, S); v <- car::vif(m); for (f in c("A", "B", "C")) put("pls", "pls_paths", paste0(f, "|Y"), b = coef(m)[[f]], vif = v[[f]], f2 = drop1(m)[f, "Sum of Sq"] / sum(resid(m)^2))
  m <- lm(B ~ A, S); put("pls", "pls_paths", "A|B", b = coef(m)[["A"]], vif = 1, f2 = drop1(m)["A", "Sum of Sq"] / sum(resid(m)^2))
  for (v in unlist(PLS$blocks)) { q <- psych::describe(d[[v]], type = 2); put("pls", "pls_items_seen", v, mean = q$mean, median = q$median, min = q$min, max = q$max, sd = q$sd, skewness = q$skew, kurtosis = q$kurtosis) }
}

# How far the correlations of the model lie from those of the answers. Written out for this model alone.
PLS_FITS <- expand.grid(which = c("saturated", "estimated"), table = c("pls_fit", "pls_fit_factors"), stringsAsFactors = FALSE)
pls_square <- function(R, s, x, table, which) {
  items <- colnames(R); own <- rep(names(PLS$blocks), lengths(PLS$blocks)); L <- x[paste("loadings", items)]; now <- cor(s$S)
  b <- function(p) x[[paste("paths", p)]]; ac <- now["A", "C"]; bc <- b("A|B") * ac
  want <- now; put_in <- function(i, j, v) want[i, j] <<- want[j, i] <<- v
  put_in("B", "C", bc); put_in("A", "Y", b("A|Y") + b("B|Y") * b("A|B") + b("C|Y") * ac); put_in("B", "Y", b("A|Y") * b("A|B") + b("B|Y") + b("C|Y") * bc); put_in("C", "Y", b("A|Y") * ac + b("B|Y") * bc + b("C|Y"))
  C <- if (which == "saturated") now else want; M <- R
  for (i in seq_along(items)) for (j in seq_along(items)) if (i != j && (own[i] != own[j] || (table == "pls_fit_factors" && own[i] %in% c("A", "B")))) M[i, j] <- L[[i]] * L[[j]] * C[own[i], own[j]]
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
    table <- PLS_FITS$table[i]; which <- PLS_FITS$which[i]; M <- pls_square(R, e$s, e$x, table, which); values <- pls_gaps_of(R, M)
    chi2 <- if (is.na(values[["d_g"]])) NA else (n - 1) * (sum(diag(solve(M) %*% R)) + log(det(M)) - log(det(R)) - ncol(R)); values <- c(values, chi2 = chi2, nfi = 1 - chi2 / (-(n - 1) * log(det(R))))
    for (k in names(values)) add("pls", paste(table, k, which, sep = "/"), values[[k]])
    if (table == "pls_fit_factors") whole_square("pls", paste0("pls_items_", which), M)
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
    for (k in names(value)) { x <- found[, k]; x <- x[!is.na(x)]; if (length(x) >= 250) put("plsb", paste0("pls_fit_boot@", k), paste0(which, if (table == "pls_fit_factors") "_factors"), b = value[[k]], boot_mean = mean(x), high_95 = quantile(x, .95, type = 6, names = FALSE), high_99 = quantile(x, .99, type = 6, names = FALSE)) }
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
pls_samples <- function(e) {
  same_draws(20251225); n <- e$n; rows <- lapply(1:5000, function(i) sample.int(n, n, TRUE))
  B <- do.call(rbind, parallel::mclapply(rows, function(r) { X <- e$Z[r, ]; if (any(apply(X, 2, sd) < 1e-8)) return(NULL); Z <- unit(X); s <- lohmoeller(Z, e$s$w, 1e-9); if (!is.null(s)) pls_numbers(Z, s) }, mc.cores = 2))
  usual <- function(table, row, name, test = TRUE) sample_facts("plsb", table, row, e$x[[name]], B[, name], test, FALSE)
  more <- function(table, row, name, test = FALSE) sample_facts("plsb", table, row, e$x[[name]], B[, name], test)
  arrows <- vapply(PLS_ARROWS, paste, "", collapse = "|"); wide <- names(Filter(function(b) length(b) > 1, PLS$blocks))
  for (p in arrows) { usual("pls_paths", p, paste("paths", p)); more("pls_paths_boot", p, paste("paths", p), TRUE); more("pls_f2_boot", p, paste("f2", p)); more("pls_vif_boot", p, paste("vif", p)); more("pls_total_boot", p, paste("total", p), TRUE); usual("pls_total", p, paste("total", p), FALSE); bars("plsb", "pls_spread", p, B[, paste("paths", p)]) }
  for (l in c("A", "B")) for (v in PLS$blocks[[l]]) { usual(paste0("pls_loadings@", l), v, paste("loadings", v)); usual(paste0("pls_item_weights@", l), v, paste("weights", v)); put("plsb", paste0("pls_loadings@", l), v, loading = e$x[[paste("loadings", v)]]) }
  for (l in wide) for (v in PLS$blocks[[l]]) { more(paste0("pls_loadings_boot@", l), v, paste("loadings", v), TRUE); more(paste0("pls_weights_boot@", l), v, paste("weights", v), TRUE); more(paste0("pls_item_vif_boot@", l), v, paste("item_vif", v)); bars("plsb", paste0("pls_weights_spread@", l), v, B[, paste("weights", v)]) }
  for (v in PLS$blocks$C) { usual("pls_weights@C", v, paste("weights", v)); put("plsb", "pls_weights@C", v, weight_b = e$x[[paste("weights", v)]], loading = e$x[[paste("loadings", v)]]) }
  for (p in c("A|B", "A|Y", "B|Y")) { usual("htmt", p, paste("htmt", p), FALSE); usual("htmt2", p, paste("htmt2", p), FALSE); more("pls_htmt_boot", p, paste("htmt", p)) }
  for (p in combn(names(PLS$blocks), 2, paste, collapse = "|")) more("pls_joined_boot", p, paste("joined", p), TRUE)
  for (l in c("B", "Y")) more("pls_r2_boot", l, paste("r2", l))
  for (k in c("alpha_std", "rho_c", "ave")) for (l in c("A", "B")) more(paste0("pls_quality_boot@", k), l, paste(k, l))
  usual("pls_indirect", "A|B|Y", "routes A|B|Y", FALSE); put("plsb", "pls_indirect", "A|B|Y", b = e$x[["routes A|B|Y"]]); more("pls_indirect_boot", "A|B|Y", "routes A|B|Y", TRUE); put("plsb", "pls_total", "A|Y", b = e$x[["total A|Y"]])
  # Only one route leads from A to Y with something in between.
  usual("pls_total_indirect", "A|Y", "routes A|B|Y", FALSE); put("plsb", "pls_total_indirect", "A|Y", b = e$x[["routes A|B|Y"]]); more("pls_total_indirect_boot", "A|Y", "routes A|B|Y", TRUE); bars("plsb", "pls_total_spread", "A|Y", B[, "total A|Y"])
  put("plsb", "pls_settings", "boot_samples", value = 5000); put("plsb", "pls_settings", "boot_used", value = nrow(B)); put("plsb", "pls_settings", "boot_seed", value = 20251225)
  pls_fit_samples(e, rows)
}

# For a path nearer to zero than .003 the number of people only says how small the path is, in the last digits.
pls_people <- function(e) {
  need <- function(b, alpha, power) ceiling(((qnorm(1 - alpha / 2) + qnorm(power)) / abs(b))^2)
  for (p in vapply(PLS_ARROWS, paste, "", collapse = "|")) { b <- e$x[[paste("paths", p)]]; put("pls", "pls_power", p, b = b, power_05 = 100 * pnorm(abs(b) * sqrt(e$n) - qnorm(.975)), power_01 = 100 * pnorm(abs(b) * sqrt(e$n) - qnorm(.995)), if (abs(b) > .003) c(need_05_80 = need(b, .05, .8), need_01_80 = need(b, .01, .8), need_05_90 = need(b, .05, .9), need_01_90 = need(b, .01, .9))) }
  # The smallest path that so many people find: the one that has the wanted chance.
  least <- function(alpha, power) uniroot(function(b) pnorm(b * sqrt(e$n) - qnorm(1 - alpha / 2)) - power, c(0, 100), tol = 1e-13)$root
  put("pls", "pls_least", "smallest_path", least_05_80 = least(.05, .8), least_01_80 = least(.01, .8), least_05_90 = least(.05, .9), least_01_90 = least(.01, .9))
}

# Every axis from 0 to 100, as an average of its items, and what one point more of it adds to the result. An axis with a
# negative weight has no such average: it stays a standard score, and nothing of it is shown.
pls_importance <- function(e, d) {
  axes <- names(PLS$blocks); X <- as.matrix(d); P <- as.data.frame(e$s$S); own <- shares <- list()
  for (l in axes) { b <- PLS$blocks[[l]]; ends <- range(d[b]); X[, b] <- 100 * (X[, b] - ends[1]) / diff(ends); w <- e$s$w[[l]] / apply(d[b], 2, sd); if (any(w < 0)) next; shares[[l]] <- setNames(w / sum(w), b); P[[l]] <- drop(X[, b, drop = FALSE] %*% shares[[l]]) }
  y <- coef(lm(Y ~ A + B + C, P)); a <- coef(lm(B ~ A, P))[["A"]]; adds <- c(A = y[["A"]] + a * y[["B"]], B = y[["B"]], C = y[["C"]]); known <- names(shares); both <- function(p) all(strsplit(p, "|", fixed = TRUE)[[1]] %in% known)
  paths <- c("A|B" = a, "A|Y" = y[["A"]], "B|Y" = y[["B"]], "C|Y" = y[["C"]]); total <- replace(paths, "A|Y", adds[["A"]]); for (p in Filter(both, names(paths))) { put("pls", "pls_paths_100", p, b = paths[[p]]); put("pls", "pls_total_100", p, b = total[[p]]) }
  straight <- c(A = e$x[["total A|Y"]], B = e$x[["total B|Y"]], C = e$x[["total C|Y"]]); some_people("pls", "pls_answers_100", X); some_people("pls", "pls_scores_100", as.matrix(P[known]))
  for (l in axes) { b <- PLS$blocks[[l]]; ends <- range(d[b]); put("pls", "pls_axis_levels", l, min = ends[1], max = ends[2], if (l %in% known) c(performance = mean(P[[l]]), sd = sd(P[[l]])))
    put("pls", "pls_importance@Y", l, if (l != "Y" && l %in% known) c(importance = adds[[l]]), if (l %in% known) c(performance = mean(P[[l]])), min = ends[1], max = ends[2])
    for (v in b) { put("pls", "pls_item_levels", v, performance = mean(X[, v]), min = ends[1], max = ends[2], if (l %in% known) c(weight_100 = shares[[l]][[v]]))
      # What one point more of this item alone adds.
      if (l != "Y") put("pls", "pls_item_importance@Y", v, importance_std = e$x[[paste("weights", v)]] * straight[[l]], performance = mean(X[, v]), if (l %in% known) c(importance = shares[[l]][[v]] * adds[[l]])) } }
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
    all <- function(w) vapply(k, function(l) drop(inside[, PLS$blocks[[l]], drop = FALSE] %*% w[[l]]), numeric(n)); path <- function(rows, s) pls_numbers(unit(inside[rows, ]), s)[paste("paths", vapply(PLS_ARROWS, paste, "", collapse = "|"))]
    A <- all(a$w); B <- all(b$w); pa <- path(rows, a); pb <- path(-rows, b); if (is.null(beside)) beside <<- cbind(pa, pb)
    c(colSums(A * B) / sqrt(colSums(A^2) * colSums(B^2)), colMeans(score[rows, ]) - colMeans(score[-rows, ]), log(apply(score[rows, ], 2, var) / apply(score[-rows, ], 2, var)), pa - pb) }
  real <- look(which(first)); colnames(beside) <- levels(g); for (l in levels(g)) put("plsg", "pls_group_sizes", l, n = sum(g == l)); for (j in 1:4) put("plsg", "pls_group_paths", paste(PLS_ARROWS[[j]], collapse = "|"), beside[j, ]); chance <- t(vapply(1:1000, function(i) look(sample.int(n, sum(first))), real)); share <- function(hit) (sum(hit, na.rm = TRUE) + 1) / (sum(!is.na(hit)) + 1); tiny <- 1e-9
  for (j in 1:4) { put("plsg", "pls_invariance", k[j], same_weights = real[[j]], limit = quantile(chance[, j], .05, names = FALSE, na.rm = TRUE), mean_gap = real[[4 + j]], mean_p = share(abs(chance[, 4 + j]) >= abs(real[[4 + j]]) - tiny), spread_p = share(abs(chance[, 8 + j]) >= abs(real[[8 + j]]) - tiny)); if (k[j] != "Y") put("plsg", "pls_invariance", k[j], same_p = share(chance[, j] <= real[[j]] + tiny)) }
  p <- vapply(13:16, function(j) share(abs(chance[, j]) >= abs(real[[j]]) - tiny), 0); for (j in 1:4) put("plsg", "pls_group_paths", paste(PLS_ARROWS[[j]], collapse = "|"), difference = real[[12 + j]], p = p[j], p_holm = p.adjust(p, "holm")[j])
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
