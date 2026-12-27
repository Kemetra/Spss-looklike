# Reference values for an axis made of axes in PLS-SEM: the disjoint two-stage approach of Sarstedt and others (2019),
# worked out on the answers of the people with lohmoeller() of reference_pls.R. Read by reference.R.
# A, B, C and y are the axes of that file; H is made of A and B, and is made up of them (formative) in every other file.
HIGH_FIRST <- list(blocks = PLS$blocks, formative = "C", causes = list(A = "C", B = "C", Y = c("A", "B", "C")))
HIGH_NEXT <- list(blocks = list(H = c("A", "B"), C = c("x1", "x2"), Y = "y"), formative = if (s %% 2) c("C", "H") else "C", causes = list(H = "C", Y = c("H", "C")))
with_model <- function(model, e) { kept <- PLS; on.exit(PLS <<- kept); PLS <<- model; e }

high_steps <- function(Z, like = NULL, stop_at = 1e-11) {
  one <- with_model(HIGH_FIRST, lohmoeller(Z, like$one, stop_at)); if (is.null(one)) return(NULL)
  Z2 <- unit(cbind(one$S[, c("A", "B")], Z[, c("x1", "x2", "y")])); two <- with_model(HIGH_NEXT, lohmoeller(Z2, like$two, stop_at)); if (is.null(two)) return(NULL)
  list(one = one, two = two, Z2 = Z2)
}
high_numbers <- function(Z, e) {
  n1 <- nrow(Z) - 1; S <- e$two$S; L <- crossprod(e$Z2, S) / n1; L1 <- crossprod(Z, e$one$S) / n1; out <- list()
  y <- qr.coef(qr(S[, c("H", "C")]), S[, "Y"]); h <- sum(S[, "C"] * S[, "H"]) / n1
  out[c("pls_paths/H|Y/b", "pls_paths/C|Y/b", "pls_paths/C|H/b")] <- c(y, h); out["pls_indirect/C|H|Y/b"] <- h * y[["H"]]
  out[c("pls_r2/H/r2", "pls_r2/Y/r2")] <- c(h^2, sum((S[, c("H", "C")] %*% y)^2) / n1)
  for (l in c("A", "B")) {
    b <- PLS$blocks[[l]]; a <- L1[b, l]; out[paste0("pls_quality/", l, "/", c("rho_c", "ave"))] <- c(sum(a)^2 / (sum(a)^2 + sum(1 - a^2)), mean(a^2))
    out[paste0("pls_loadings@", l, "/", b, "/loading")] <- a; out[paste0("pls_item_weights@", l, "/", b, "/weight_b")] <- e$one$w[[l]]
    if (s %% 2) { out[paste0("pls_weights@H/", l, "/weight_b")] <- e$two$w$H[[match(l, c("A", "B"))]]; out[paste0("pls_weights@H/", l, "/loading")] <- L[l, "H"] } else out[paste0("pls_loadings@H/", l, "/loading")] <- L[l, "H"]
  }
  # The measures of the first step stand apart: how A, B and y go together there.
  J <- crossprod(e$one$S) / n1; out[paste0("fornell_larcker_parts/", c("B/A", "Y/A", "Y/B"))] <- c(J["A", "B"], J["A", "Y"], J["B", "Y"]); for (l in c("A", "B")) out[paste0("fornell_larcker_parts/", l, "/", l)] <- sqrt(out[[paste0("pls_quality/", l, "/ave")]])
  unlist(out)
}
high_everybody <- function(d) { Z <- unit(d); e <- high_steps(Z); list(Z = Z, like = list(one = e$one$w, two = e$two$w), x = high_numbers(Z, e), n = nrow(Z)) }
# What the page shows of the second step. An inner axis stands there as an average of its answers, or as a score where a weight is negative.
high_people <- function(d) {
  Z <- unit(d); e <- high_steps(Z); X <- d; for (l in c("A", "B")) { b <- PLS$blocks[[l]]; w <- e$one$w[[l]] / apply(d[b], 2, sd); X[[l]] <- if (any(w < 0)) e$one$S[, l] else drop(as.matrix(d[b]) %*% (w / sum(w))) }
  with_model(HIGH_NEXT, pls_people_and_squares("high", X[unlist(HIGH_NEXT$blocks)], e$two))
}
high_put <- function(case, x) for (k in names(x)) add(case, k, x[[k]])

# Every sample repeats both steps.
high_samples <- function(e) {
  same_draws(20251225)
  rows <- lapply(1:5000, function(i) sample.int(e$n, e$n, TRUE))
  B <- do.call(rbind, parallel::mclapply(rows, function(r) { X <- e$Z[r, ]; if (any(apply(X, 2, sd) < 1e-8)) return(NULL); Z <- unit(X); f <- high_steps(Z, e$like, 1e-9); if (!is.null(f)) high_numbers(Z, f) }, mc.cores = 2))
  for (k in grep("^pls_(paths|indirect|loadings|item_weights|weights)", setdiff(names(e$x), grep("^pls_weights.*loading$", names(e$x), value = TRUE)), value = TRUE)) {
    at <- strsplit(k, "/")[[1]]; sample_facts("highb", at[1], at[2], e$x[[k]], B[, k], at[1] != "pls_indirect", FALSE)
  }
}
