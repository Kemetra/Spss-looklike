# Reference values for an axis made of axes in PLS-SEM: the disjoint two-stage approach of Sarstedt and others (2019).
# Read by reference.R after reference_pls.R, whose functions do both steps, each time with another model in PLS. plspm
# has to agree with both. A, B, C and y are the axes of that file; H is made of A and B, and is made up of them
# (formative) in every other file.
HIGH_FIRST <- list(case = "high", blocks = PLS$blocks, formative = "C", causes = list(A = "C", B = "C", Y = c("A", "B", "C")))
HIGH_NEXT <- list(case = "high", blocks = list(C = c("x1", "x2"), Y = "y", H = c("A", "B")), formative = if (s %% 2) c("C", "H") else "C", causes = list(H = "C", Y = c("H", "C")))
HIGH_INNER <- HIGH_NEXT$blocks$H; HIGH_PAIRS <- list(c("A", "B"), c("A", "Y"), c("B", "Y"))

# In the second step an inner axis is an average of its answers, or a score where a weight is negative.
high_everybody <- function(d) {
  one <- with_model(HIGH_FIRST, pls_everybody(d)); X <- d
  for (l in HIGH_INNER) { b <- PLS$blocks[[l]]; w <- one$s$w[[l]] / apply(d[b], 2, sd); X[[l]] <- if (any(w < 0)) one$s$S[, l] else drop(as.matrix(d[b]) %*% (w / sum(w))) }
  X <- X[unlist(HIGH_NEXT$blocks)]; list(one = one, two = with_model(HIGH_NEXT, pls_everybody(X)), d = d, X = X, n = nrow(d))
}
high_all <- function(d) {
  e <- high_everybody(d)
  # The measures of the parts stand apart: how A, B and y go together in the first step.
  L <- cor(d, e$one$s$S); C <- cor(e$one$s$S); x <- e$one$x
  for (l in HIGH_INNER) { b <- PLS$blocks[[l]]; vif <- overlap(b, d); W <- with_model(HIGH_FIRST, pls_reliability(e$one, d, l)); put("high", "pls_quality", l, W)
    for (v in b) { put("high", paste0("pls_loadings@", l), v, loading = L[v, l], vif = vif[[v]]); put("high", paste0("pls_item_weights@", l), v, weight_b = x[[paste("weights", v)]]) } }
  for (p in HIGH_PAIRS) with_model(HIGH_FIRST, pls_apart(e$one, d, p))
  put("high", "fornell_larcker_parts", "A", A = sqrt(x[["ave A"]])); put("high", "fornell_larcker_parts", "B", A = C["A", "B"], B = sqrt(x[["ave B"]])); put("high", "fornell_larcker_parts", "Y", A = C["A", "Y"], B = C["B", "Y"])
  # The lowest and the highest answer of the axis are those of its parts, where these have the same.
  ends <- lapply(HIGH_NEXT$blocks, function(b) range(e$X[b])); parts <- lapply(PLS$blocks[HIGH_INNER], function(b) range(d[b])); whole <- all(vapply(HIGH_INNER, function(l) all(e$one$s$w[[l]] >= 0), NA))
  if (whole && identical(parts[[1]], parts[[2]])) ends$H <- parts[[1]]
  with_model(HIGH_NEXT, { pls_quality(e$two, e$X); pls_items_seen(d); pls_people_and_squares("high", e$X, e$two$s); pls_fit(e$two, e$X); pls_importance(e$two, e$X, ends); pls_people(e$two) })
}

# Every sample repeats both steps.
high_samples <- function(e) {
  same_draws(20251225); rows <- lapply(1:5000, function(i) sample.int(e$n, e$n, TRUE)); Z1 <- e$one$Z; first_sides <- with_model(HIGH_FIRST, pls_sides(Z1, e$one$s)); next_sides <- with_model(HIGH_NEXT, pls_sides(e$two$Z, e$two$s))
  both <- function(r) {
    X <- Z1[r, ]; if (any(apply(X, 2, sd) < 1e-8)) return(NULL); Z <- unit(X); one <- with_model(HIGH_FIRST, lohmoeller(Z, NULL, 1e-9, sides = first_sides)); if (is.null(one)) return(NULL)
    Z2 <- unit(cbind(Z, one$S[, HIGH_INNER])[, unlist(HIGH_NEXT$blocks)]); two <- with_model(HIGH_NEXT, lohmoeller(Z2, NULL, 1e-9, sides = next_sides)); if (is.null(two)) return(NULL)
    c(with_model(HIGH_FIRST, pls_numbers(Z, one)), with_model(HIGH_NEXT, pls_numbers(Z2, two)))
  }
  B <- do.call(rbind, parallel::mclapply(rows, both, mc.cores = 2)); first <- seq_along(e$one$x)
  with_model(HIGH_FIRST, pls_measures(e$one, B[, first], HIGH_INNER, HIGH_PAIRS))
  with_model(HIGH_NEXT, { pls_intervals(e$two, B[, -first]); pls_fit_samples(e$two, rows) })
}
