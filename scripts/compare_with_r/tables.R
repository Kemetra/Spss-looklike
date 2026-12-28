# Reference values for the made-up correlation tables of several studies: metafor joins the tables into one, and nlminb
# looks for the spreads and for the arrows from the covariance form of the model. Usage: tables.R WORK
work <- commandArgs(TRUE)[1]; file_name <- "tables"; source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(), value = TRUE))), "shared.R"))
suppressPackageStartupMessages({library(metafor); library(numDeriv)})
square <- function(r, p) { R <- diag(p); R[upper.tri(R)] <- r; R[lower.tri(R)] <- t(R)[lower.tri(R)]; R }
# How the correlations of one person move together (Olkin and Siotani, 1976).
moves <- function(R, at) outer(seq_len(nrow(at)), seq_len(nrow(at)), Vectorize(function(a, b) { i <- at[a, 1]; j <- at[a, 2]; k <- at[b, 1]; l <- at[b, 2]
  R[i, j] * R[k, l] * (R[i, k]^2 + R[i, l]^2 + R[j, k]^2 + R[j, l]^2) / 2 + R[i, k] * R[j, l] + R[i, l] * R[j, k] - R[i, j] * (R[i, k] * R[i, l] + R[j, k] * R[j, l]) - R[k, l] * (R[i, k] * R[j, k] + R[i, l] * R[j, l]) }))
tabs <- read.csv(file.path(work, "dtables.csv"), stringsAsFactors = FALSE)
for (j in unique(tabs$j)) { d <- tabs[tabs$j == j, ]; p <- d$p[1]; k <- nrow(d); case <- paste0("tables", j); m <- p * (p - 1) / 2; arrows <- do.call(rbind, lapply(strsplit(strsplit(d$arrows[1], " ")[[1]], "-"), as.integer)) + 1
  at <- which(upper.tri(diag(p)), arr.ind = TRUE); pair <- function(a, b) paste0("m", a, "|m", b); names_of <- pair(at[, 1], at[, 2]); R <- as.matrix(d[paste0("r", seq_len(m))]); has <- !is.na(R)
  # All studies, or all but one: what they say together.
  pooled <- function(R, n) { k <- nrow(R); has <- !is.na(R)
    V <- moves(square(colSums(R * n, na.rm = TRUE) / colSums(has * n), p), at); long <- data.frame(study = rep(seq_len(k), each = m), pair = factor(rep(seq_len(m), k)), r = as.vector(t(R))); there <- !is.na(long$r)
    # metafor's own search for the spreads often gives up where one of them is zero. nlminb looks for them within their bounds,
    # by the same likelihood and from several starts, and metafor works out everything else at the place that was found.
    high <- function(tau) { A <- 0; b <- 0; l <- 0; for (i in seq_len(k)) { o <- has[i, ]; G <- V[o, o] / n[i] + diag(tau[o]^2, sum(o)); M <- diag(m)[o, , drop = FALSE]; A <- A + t(M) %*% solve(G, M); b <- b + t(M) %*% solve(G, R[i, o]); l <- l + determinant(G)$modulus + sum(R[i, o] * solve(G, R[i, o])) }; as.numeric(l - sum(b * solve(A, b))) / 2 }
    found <- lapply(c(.01, .05, .15), function(start) nlminb(rep(start, m), high, lower = 0, upper = ifelse(colSums(has) == 1, 0, 1), control = list(rel.tol = 1e-15, x.tol = 1e-10, iter.max = 2000, eval.max = 4000)))
    tau <- found[[which.min(vapply(found, `[[`, 0, "objective"))]]$par
    one <- rma.mv(r, bldiag(lapply(n, function(one) V / one))[there, there], mods = ~ pair - 1, random = ~ pair | study, struct = "DIAG", data = long[there, ], method = "ML", tau2 = tau^2); if (abs(-as.numeric(logLik(one)) - sum(there) / 2 * log(2 * pi) - high(tau)) > 1e-7) stop("another likelihood than that of metafor")
    list(one = one, long = long, there = there, V = V) }
  all <- pooled(R, d$n); one <- all$one; long <- all$long; there <- all$there; V <- all$V
  r <- as.numeric(coef(one)); se <- one$se; S <- vcov(one); z <- qnorm(.975)
  for (i in seq_len(m)) { put(case, "joint_pooled", names_of[i], studies = sum(has[, i]), n = sum(d$n[has[, i]]), r = r[i], ci_low = r[i] - z * se[i], ci_high = r[i] + z * se[i]); if (sum(has[, i]) > 1) put(case, "joint_pooled", names_of[i], tau = sqrt(one$tau2[i]))
    # Where a new study would fall, and never beyond a correlation of one.
    far <- if (sum(has[, i]) > 2) z * sqrt(one$tau2[i] + se[i]^2) else NA; put(case, "joint_pooled", names_of[i], new_low = max(-1, r[i] - far), new_high = min(1, r[i] + far)) }
  for (i in seq_len(k)) put(case, "joint_studies", paste0("S", i), n = d$n[i], given = sum(has[i, ]))
  same <- rma.mv(r, bldiag(lapply(d$n, function(n) V / n))[there, there], mods = ~ pair - 1, data = long[there, ], method = "ML"); put(case, "joint_spread", "between", q = same$QE, df = sum(has) - m, p = same$QEp)
  # The spreads that make every measure one long follow from the arrows, starting with the measures that no arrow reaches.
  outside <- setdiff(seq_len(p), arrows[, 2]); loose <- which(at[, 1] %in% outside & at[, 2] %in% outside); q <- length(loose) + nrow(arrows); arrow <- length(loose) + seq_len(nrow(arrows))
  implied <- function(t) { B <- matrix(0, p, p); B[arrows[, 2:1, drop = FALSE]] <- t[arrow]; P <- diag(p); P[at[loose, , drop = FALSE]] <- t[seq_along(loose)]; P[at[loose, 2:1, drop = FALSE]] <- t[seq_along(loose)]; A <- solve(diag(p) - B)
    for (round in seq_len(p)) for (v in setdiff(seq_len(p), outside)) P[v, v] <- P[v, v] + 1 - (A %*% P %*% t(A))[v, v]; list(r = (A %*% P %*% t(A))[at], left = diag(P), B = B, A = A) }
  arrows_of <- function(r, S) {
    W <- solve(S); cost <- function(t) { x <- implied(t); if (any(x$left <= 0)) return(1e10); sum((r - x$r) * (W %*% (r - x$r))) }
    best <- nlminb(c(r[loose], rep(.1, nrow(arrows))), cost, control = list(rel.tol = 1e-15, x.tol = 1e-11, iter.max = 3000, eval.max = 6000)); t <- best$par
    # Newton's last steps, because a search by the height alone stops half the digits earlier.
    for (i in 1:4) { J <- jacobian(function(t) implied(t)$r, t); t <- t + drop(solve(t(J) %*% W %*% J, t(J) %*% W %*% (r - implied(t)$r))) }
    list(t = t, J = J, W = W, chi = cost(t)) }
  best <- arrows_of(r, S); t <- best$t; J <- best$J; W <- best$W
  now <- implied(t); C <- solve(t(J) %*% W %*% J); s <- sqrt(diag(C)); chi <- best$chi; df <- m - q; alone <- sum(r * (W %*% r))
  for (a in seq_len(nrow(arrows))) { b <- t[arrow[a]]; e <- s[arrow[a]]; put(case, "joint_paths", pair(arrows[a, 1], arrows[a, 2]), beta = b, se = e, z = b / e, p = 2 * pnorm(-abs(b / e)), ci_low = b - z * e, ci_high = b + z * e) }
  # The same arrows without each study in turn.
  less <- if (k > 2) do.call(rbind, parallel::mclapply(seq_len(k), mc.cores = 4, function(i) if (all(colSums(has[-i, , drop = FALSE]) > 0)) { x <- pooled(R[-i, , drop = FALSE], d$n[-i])$one; arrows_of(as.numeric(coef(x)), vcov(x))$t[arrow] })); if (!is.null(less)) for (a in seq_len(nrow(arrows))) put(case, "joint_paths", pair(arrows[a, 1], arrows[a, 2]), lowest_without = min(less[, a]), highest_without = max(less[, a]))
  for (v in setdiff(seq_len(p), outside)) put(case, "joint_explained", paste0("m", v), r2 = 1 - now$left[v])
  if (df > 0) { over <- max(0, chi - df); put(case, "joint_fit", "chi_square", value = chi, df = df, p = pchisq(chi, df, lower.tail = FALSE)); put(case, "joint_fit", "rmsea", value = sqrt(over / (df * (sum(d$n) - 1)))); put_low_high(case, "joint_fit", "rmsea", sqrt(ends_of_chi(chi, df, c(.95, .05)) / (df * (sum(d$n) - 1)))); worst <- which.max(abs(r - now$r)); put(case, "joint_left", names_of[worst], seen = r[worst], expected = now$r[worst], left = (r - now$r)[worst]); put(case, "joint_fit", "cfi", value = 1 - over / max(over, alone - m)); put(case, "joint_fit", "srmr", value = sqrt(sum((r - now$r)^2) / (m + p))) }
  # Everything on the way from one measure to another, and its error by the delta method.
  way <- function(t, a, b, all) { x <- implied(t); (x$A - diag(p) - (if (all) 0 else x$B))[b, a] }; open <- (solve(diag(p) - (now$B != 0)) - diag(p) - (now$B != 0)) > .5
  for (a in seq_len(p)) for (b in seq_len(p)) if (open[b, a]) for (all in c(FALSE, TRUE)) { g <- grad(way, t, a = a, b = b, all = all); x <- way(t, a, b, all); e <- sqrt(sum(g * (C %*% g))); put(case, "joint_through", pair(a, b), setNames(c(x, x - z * e, x + z * e, 2 * pnorm(-abs(x / e))), if (all) c("total", "total_low", "total_high", "total_p") else c("indirect", "ci_low", "ci_high", "p"))) }
}
finish(work)
