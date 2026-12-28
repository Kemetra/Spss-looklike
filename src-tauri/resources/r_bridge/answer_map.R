# Thesis Studio: a map of two columns of categories (correspondence analysis). Read by analyze_data.R.
#
# Coordinates are "principal" for both columns: the distance between two answers of the same column
# says how different they are. Distances between an answer of one column and one of the other do not.

MOST_CELLS_SHOWN <- 12L

answer_map <- function(data) {
  rv <- opts$outcome
  cv <- opts$group
  data <- complete_rows(data[c(rv, cv)])
  if (nrow(data) < 5L) fail("too_few_rows")
  rows <- sort(unique(data[[rv]]))
  cols <- sort(unique(data[[cv]]))
  if (length(rows) < 3L) fail("three_answers_needed", rv)
  if (length(cols) < 3L) fail("three_answers_needed", cv)
  N <- unclass(table(factor(data[[rv]], rows), factor(data[[cv]], cols)))
  N <- matrix(as.numeric(N), length(rows))
  row_refs <- vapply(rows, function(l) level_ref(rv, l), "")
  col_refs <- vapply(cols, function(l) level_ref(cv, l), "")
  n <- sum(N)
  P <- N / n
  r <- rowSums(P)
  c <- colSums(P)
  S <- (P - outer(r, c)) / sqrt(outer(r, c))
  chi2 <- n * sum(S^2)
  df <- (length(rows) - 1) * (length(cols) - 1)
  expected <- n * outer(r, c)
  put("crossmap_test", "pearson", chi2 = chi2, df = df, p = pchisq(chi2, df, lower.tail = FALSE), inertia = chi2 / n)
  if (mean(expected < 5) > 0.2 || min(expected) < 1) note("small_expected", 100 * mean(expected < 5))
  if (chi2 / n < 1e-12) fail("nothing_to_map")

  s <- svd(S)
  k <- min(length(rows), length(cols)) - 1L
  d <- s$d[seq_len(k)]
  share <- d^2 / sum(d^2)
  for (i in seq_len(k)) put("crossmap_axes", paste0("axis", i), singular = d[[i]], inertia = d[[i]]^2, percent = 100 * share[[i]], cum_percent = 100 * sum(share[seq_len(i)]))
  U <- s$u[, 1:2, drop = FALSE]
  V <- s$v[, 1:2, drop = FALSE]
  # A map can be turned round freely; this fixes one way, the same on every computer.
  for (j in 1:2) {
    big <- which(abs(U[, j]) > max(abs(U[, j])) - 1e-8)[[1L]]
    if (U[big, j] < 0) {
      U[, j] <- -U[, j]
      V[, j] <- -V[, j]
    }
  }
  # An axis that holds nothing (two answers with the same shares) has no parts: they would be made of rounding.
  held <- ifelse(d[1:2] > 1e-8 * d[[1L]], 100, NA_real_)
  place <- function(id, refs, W, mass, all) {
    X <- sweep(W, 2L, d[1:2], "*") / sqrt(mass)
    for (i in seq_along(refs)) {
      put(id, refs[[i]], n = round(n * mass[[i]]), mass_percent = 100 * mass[[i]], axis1 = X[i, 1L], axis2 = X[i, 2L],
        part1 = held[[1L]] * W[i, 1L]^2, part2 = held[[2L]] * W[i, 2L]^2, shown_percent = if (all[[i]] < 1e-20) NA_real_ else 100 * sum(X[i, ]^2) * mass[[i]] / all[[i]])
    }
  }
  place("crossmap_rows", row_refs, U, r, rowSums(S^2))
  place("crossmap_columns", col_refs, V, c, colSums(S^2))

  # Which answers go together more, or less, than chance would give: read from the table, not from the map.
  z <- S * sqrt(n) / sqrt(outer(1 - r, 1 - c))
  holm <- matrix(p.adjust(2 * pnorm(-abs(z)), "holm"), nrow(z))
  clear <- which(holm < 0.05)
  clear <- clear[order(-signif(abs(z[clear]), 12L))]
  note("clear_cells", length(clear))
  for (at in clear[seq_len(min(length(clear), MOST_CELLS_SHOWN))]) {
    i <- row(z)[[at]]
    j <- col(z)[[at]]
    put("crossmap_cells", paste(row_refs[[i]], col_refs[[j]], sep = "|"), n = N[i, j], expected_n = expected[i, j], residual = z[i, j], p_holm = holm[i, j])
  }
}
