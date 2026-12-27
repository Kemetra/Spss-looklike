# Reference values for a model with an axis that is made of other axes. Read by reference_files.R.
#
# CB-SEM: lavaan has it as a factor whose indicators are factors. What the parts say together (rho_C and AVE) is by hand from
# their standardised loadings, and the measures alone are the same axes without H, all of them correlated.
made <- function() {
  suppressPackageStartupMessages(library(lavaan)); has <- function(axis) names(D)[substr(names(D), 1, 1) == axis]
  parts <- unique(substr(names(D), 1, 1)); outer <- c("x", "y"); parts <- setdiff(parts, outer)
  with_items <- function(axes) paste(vapply(axes, function(a) paste(toupper(a), "=~", paste(has(a), collapse = "+")), ""), collapse = "\n"); top <- paste("H =~", paste(toupper(parts), collapse = "+"))
  one <- function(case, axes, arrows) {
    d <- D[complete.cases(D[unlist(lapply(axes, has))]), unlist(lapply(axes, has))]; n <- nrow(d)
    # lavaan's usual search leaves the fifth digit open; this one goes on to the end.
    fit <- function(model) sem(model, d, likelihood = "wishart", optim.method = "BFGS", control = list(reltol = 1e-16, maxit = 5000))
    m <- fit(paste(c(with_items(axes), top, arrows), collapse = "\n")); free <- fit(with_items(axes)); f <- fitMeasures(m); g <- fitMeasures(free); e <- parameterEstimates(m, rsquare = TRUE); s <- standardizedSolution(m)
    put(case, "sem_test", "model", chi2 = f[["chisq"]], df = f[["df"]], p = f[["pvalue"]], n = nrow(d)); for (k in c("cfi", "tli", "rmsea", "srmr", "nfi", "ifi", "gfi", "agfi")) put(case, "sem_fit", k, value = f[[k]])
    if (g[["df"]] < f[["df"]]) put(case, "sem_measurement", "measurement", chi2 = g[["chisq"]], df = g[["df"]], p = g[["pvalue"]], cfi = g[["cfi"]], tli = g[["tli"]], rmsea = g[["rmsea"]], srmr = g[["srmr"]])
    line <- function(table, row, i, name) { put(case, table, row, setNames(s$est.std[i], name), b = e$est[i]); if (e$se[i] > 0) put(case, table, row, se = e$se[i], z = e$z[i], p = e$pvalue[i]) }
    for (i in which(e$op == "=~")) line(if (e$lhs[i] == "H") "sem_parts" else "sem_loadings", e$rhs[i], i, "beta")
    for (i in which(e$op == "~")) line("sem_paths", paste(e$rhs[i], e$lhs[i], sep = "|"), i, "beta")
    for (i in which(e$op == "~~" & e$lhs == e$rhs)) { add(case, paste("sem_variances", e$lhs[i], "b", sep = "/"), e$est[i] * (n - 1) / n, e$est[i]); add(case, paste("sem_variances", e$lhs[i], "se", sep = "/"), e$se[i] * (n - 1) / n, e$se[i]) }
    for (i in which(e$op == "r2" & e$lhs %in% c("H", "Y"))) put(case, "sem_r2", e$lhs[i], r2 = e$est[i])
    l <- s$est.std[s$op == "=~" & s$lhs == "H"]; put(case, "sem_made", "H", parts = length(l), rho_c = sum(l)^2 / (sum(l)^2 + sum(1 - l^2)), ave = mean(l^2))
  }
  if (length(parts) > 2) try1("made", one("made", parts, NULL)); try1("madeway", one("madeway", c(parts, outer), c("H ~ X", if (number %% 2) "Y ~ H + X" else "Y ~ H")))
  try1("madepls", made_pls("madepls", FALSE)); if (number %% 2 == 0) try1("madeplsf", made_pls("madeplsf", TRUE))
}

# PLS-SEM, the disjoint way in two stages: Sarstedt, Hair, Cheah, Becker and Ringle (2019). plspm is run twice. In the
# first model the parts stand in the place of H, and in the second their scores are its items. lohmoeller() has to agree
# with both runs before it goes through the samples. What plspm does not have is written out here for these axes alone.
made_pls <- function(case, makes_up) {
  has <- function(axis) names(D)[substr(names(D), 1, 1) == axis]; parts <- setdiff(unique(substr(names(D), 1, 1)), c("x", "y")); P <- toupper(parts); direct <- if (number %% 2) "X"
  blocks <- setNames(lapply(c(parts, "x", "y"), has), c(P, "X", "Y")); d <- D[complete.cases(D), unlist(blocks)]; n <- nrow(d); n1 <- n - 1; Z <- unit(d)
  one <- list(blocks = blocks, formative = NULL, causes = c(setNames(rep(list("X"), length(P)), P), list(Y = c(P, direct)))); two <- list(blocks = list(X = blocks$X, H = P, Y = blocks$Y), formative = if (makes_up) "H", causes = list(H = "X", Y = c("H", direct)))
  both <- function(Z, like = NULL, stop_at = 1e-11) { a <- lohmoeller(Z, like$a$w, stop_at, one); if (is.null(a)) return(NULL); Z <- cbind(Z, a$S[, P]); b <- lohmoeller(Z, like$b$w, stop_at, two); if (is.null(b)) NULL else list(a = a, b = b, Z = Z, S = cbind(a$S[, P], b$S)) }
  own <- c(blocks[c(P, "X", "Y")], list(H = P)); seen <- if (makes_up) c(P, "X", "Y") else c(P, "H", "X", "Y"); pairs <- Filter(function(p) !("H" %in% p && any(P %in% p)), combn(c(P, "H", "X", "Y"), 2, simplify = FALSE)); shown <- Filter(function(p) all(p %in% seen), pairs)
  numbers <- function(s) {
    C <- crossprod(s$S) / n1; L <- crossprod(s$Z, s$S) / n1; R <- crossprod(s$Z) / n1; out <- list()
    for (l in names(two$causes)) { from <- two$causes[[l]]; b <- solve(C[from, from, drop = FALSE], C[from, l]); r2 <- sum(b * C[from, l]); out[paste0("paths ", from, "|", l)] <- b; out[paste("r2", l)] <- r2
      for (f in from) { rest <- setdiff(from, f); less <- if (length(rest)) sum(solve(C[rest, rest, drop = FALSE], C[rest, l]) * C[rest, l]) else 0; out[paste0("f2 ", f, "|", l)] <- (r2 - less) / (1 - r2) } }
    for (l in seen) { b <- own[[l]]; k <- length(b); a <- L[b, l]; out[paste("alpha_std", l)] <- k / (k - 1) * (1 - k / sum(R[b, b])); out[paste("rho_c", l)] <- sum(a)^2 / (sum(a)^2 + sum(1 - a^2)); out[paste("ave", l)] <- mean(a^2) }
    for (l in names(own)) { b <- own[[l]]; out[paste("loadings", b)] <- L[b, l]; out[paste("weights", b)] <- if (l %in% P) s$a$w[[l]] else s$b$w[[l]] }
    inside <- function(l) mean(abs(R[own[[l]], own[[l]]][lower.tri(diag(length(own[[l]])))])); for (p in shown) out[paste0("htmt ", p[1], "|", p[2])] <- mean(abs(R[own[[p[1]]], own[[p[2]]]])) / sqrt(inside(p[1]) * inside(p[2]))
    out["routes X|H|Y"] <- out[["paths X|H"]] * out[["paths H|Y"]]; out["total X|Y"] <- out[["routes X|H|Y"]] + (if (is.null(direct)) 0 else out[["paths X|Y"]]); unlist(out)
  }
  s <- both(Z); x <- numbers(s)
  # plspm by itself, once for each stage. Its axes may be turned round.
  run <- function(data, model) { axes <- c("X", setdiff(names(model$blocks), c("X", "Y")), "Y"); inner <- sapply(axes, function(from) as.numeric(vapply(axes, function(to) from %in% model$causes[[to]], NA))); dimnames(inner) <- list(axes, axes); suppressWarnings(plspm::plspm(data, inner, unname(model$blocks[axes]), modes = ifelse(axes %in% model$formative, "B", "A"), scheme = "path", tol = 1e-20, maxiter = 2000)) }
  m1 <- run(d, one); m2 <- run(cbind(d, as.data.frame(m1$scores)[P]), two); near <- function(m, own_scores, w) { turned <- sign(diag(cor(as.matrix(m$scores), own_scores[, colnames(m$scores)]))); o <- m$outer_model; at <- turned[match(as.character(o$block), colnames(m$scores))]; v <- as.character(o$name); max(abs(o$loading * at - diag(cor(s$Z[, v], own_scores[, as.character(o$block)]))), abs(abs(o$weight) - abs(unlist(unname(w[unique(as.character(o$block))]))))) }
  gaps <- c(near(m1, s$a$S, s$a$w), near(m2, s$b$S, s$b$w), abs(m2$inner_summary[c("H", "Y"), "R2"] - x[c("r2 H", "r2 Y")])); if (max(gaps) > 1e-7) stop("plspm and lohmoeller() differ by ", signif(max(gaps), 3))

  E <- as.data.frame(s$Z); S <- as.data.frame(s$S); L <- cor(E, S)
  for (l in seen) { b <- own[[l]]; w <- if (l %in% P) s$a$w[[l]] else s$b$w[[l]]; off <- cor(E[b]); diag(off) <- 0; W <- tcrossprod(w); diag(W) <- 0; put(case, "pls_quality", l, alpha_std = if (length(b) > 2) suppressMessages(psych::alpha(E[b], warnings = FALSE))$total$std.alpha else 2 * off[1, 2] / (1 + off[1, 2]), rho_a = sum(w^2)^2 * sum(w * off %*% w) / sum(w * W %*% w), rho_c = x[[paste("rho_c", l)]], ave = x[[paste("ave", l)]]) }
  for (l in names(own)) for (v in own[[l]]) put(case, paste0(if (l %in% seen) "pls_loadings@" else "pls_weights@", l), v, vif = 1 / (1 - summary(lm(reformulate(setdiff(own[[l]], v), v), E))$r.squared))
  # A score is made of its own part, so nobody asks how the two go together.
  home <- function(v) names(own)[vapply(own, function(b) v %in% b, NA)]; for (l in names(own)) for (v in setdiff(names(E), l)) if (!(l == "H" && home(v) %in% P)) put(case, "cross_loadings", v, setNames(L[v, l], l))
  for (l in seen) add(case, paste("fornell_larcker", l, l, sep = "/"), sqrt(x[[paste("ave", l)]])); for (p in shown) add(case, paste("fornell_larcker", p[2], p[1], sep = "/"), cor(S[[p[1]]], S[[p[2]]]))
  for (l in names(two$causes)) { from <- two$causes[[l]]; m <- lm(reformulate(from, l), S); put(case, "pls_r2", l, r2 = summary(m)$r.squared, adj_r2 = summary(m)$adj.r.squared, bic = n * log(sum(resid(m)^2) / n) + (length(from) + 1) * log(n)); for (f in from) put(case, "pls_paths", paste(f, l, sep = "|"), b = coef(m)[[f]], vif = if (length(from) > 1) car::vif(m)[[f]] else 1, f2 = drop1(m)[f, "Sum of Sq"] / sum(resid(m)^2)) }

  # The fit of the second stage: its items are those of X and Y and the scores of the parts.
  items <- unlist(two$blocks, use.names = FALSE); of <- rep(names(two$blocks), lengths(two$blocks)); R <- cor(E[items]); now <- cor(S[names(two$blocks)]); b1 <- x[["paths X|H"]]; b2 <- x[["paths H|Y"]]; b3 <- if (is.null(direct)) 0 else x[["paths X|Y"]]
  want <- now; want["X", "H"] <- want["H", "X"] <- b1; want["H", "Y"] <- want["Y", "H"] <- b2 + b3 * b1; want["X", "Y"] <- want["Y", "X"] <- b3 + b1 * b2; l <- x[paste("loadings", items)]
  for (kind in c("pls_fit", "pls_fit_factors")) for (which in c("saturated", "estimated")) {
    C <- if (which == "saturated") now else want; M <- R; for (i in seq_along(items)) for (j in seq_along(items)) if (i != j && (of[i] != of[j] || (kind == "pls_fit_factors" && of[i] %in% seen))) M[i, j] <- l[[i]] * l[[j]] * C[of[i], of[j]]
    gaps <- (R - M)[lower.tri(R, TRUE)]; ratio <- Re(eigen(solve(M) %*% R, only.values = TRUE)$values); chi2 <- n1 * (sum(diag(solve(M) %*% R)) + log(det(M)) - log(det(R)) - ncol(R)); values <- c(srmr = sqrt(mean(gaps^2)), d_uls = sum(gaps^2), d_g = sum(log10(ratio)^2) / 2, chi2 = chi2, nfi = 1 - chi2 / (-n1 * log(det(R))))
    if (min(eigen(M, only.values = TRUE)$values) <= 0) values[c("d_g", "chi2", "nfi")] <- NA; for (k in names(values)) add(case, paste(kind, k, which, sep = "/"), values[[k]])
  }

  # The same people as the app in every sample, and both stages again for them.
  same_draws(20251225); all <- vector("list", 5000)
  for (i in 1:5000) { rows <- sample.int(n, n, TRUE); X <- Z[rows, ]; if (any(apply(X, 2, sd) < 1e-8)) next; a <- both(unit(X), s, 1e-9); if (!is.null(a)) all[[i]] <- numbers(a) }
  B <- do.call(rbind, all); q <- function(x, p) quantile(x, p, type = 6, names = FALSE)
  usual <- function(table, row, name, test = TRUE) { b <- B[, name]; v <- x[[name]]; put(case, table, row, boot_se = sd(b), boot_low = q(b, .025), boot_high = q(b, .975)); if (test) put(case, table, row, t = v / sd(b), p = 2 * pnorm(-abs(v / sd(b)))) }
  more <- function(table, row, name) { b <- B[, name]; v <- x[[name]]; z <- qnorm(mean(b < v)); usual(table, row, name, FALSE); put(case, table, row, b = v, boot_mean = mean(b), bias = mean(b) - v, bc_low = q(b, pnorm(2 * z + qnorm(.025))), bc_high = q(b, pnorm(2 * z + qnorm(.975)))) }
  for (l in names(two$causes)) { for (f in two$causes[[l]]) { p <- paste(f, l, sep = "|"); usual("pls_paths", p, paste("paths", p)); more("pls_paths_boot", p, paste("paths", p)); more("pls_f2_boot", p, paste("f2", p)) }; more("pls_r2_boot", l, paste("r2", l)) }
  for (l in seen) for (v in own[[l]]) { put(case, paste0("pls_loadings@", l), v, loading = x[[paste("loadings", v)]]); usual(paste0("pls_loadings@", l), v, paste("loadings", v)); put(case, paste0("pls_item_weights@", l), v, weight_b = x[[paste("weights", v)]]); usual(paste0("pls_item_weights@", l), v, paste("weights", v)) }
  if (makes_up) for (v in P) { put(case, "pls_weights@H", v, weight_b = x[[paste("weights", v)]], loading = x[[paste("loadings", v)]]); usual("pls_weights@H", v, paste("weights", v)) }
  for (p in shown) { put(case, "htmt", paste(p, collapse = "|"), htmt = x[[paste0("htmt ", p[1], "|", p[2])]]); usual("htmt", paste(p, collapse = "|"), paste0("htmt ", p[1], "|", p[2]), FALSE) }
  for (k in c("alpha_std", "rho_c", "ave")) for (l in seen) more(paste0("pls_quality_boot@", k), l, paste(k, l))
  usual("pls_indirect", "X|H|Y", "routes X|H|Y", FALSE); put(case, "pls_indirect", "X|H|Y", b = x[["routes X|H|Y"]]); more("pls_indirect_boot", "X|H|Y", "routes X|H|Y"); usual("pls_total", "X|Y", "total X|Y", FALSE); put(case, "pls_total", "X|Y", b = x[["total X|Y"]])
}
