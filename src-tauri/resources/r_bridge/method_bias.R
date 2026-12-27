# Thesis Studio: could one way of answering, and not the axes, stand behind the answers? Read by
# analyze_data.R. Common-method bias: everything was asked of the same person, in one questionnaire.
#
# Options: constructs=C1,C2  items_C1=V1,V2
#
# No number can show that there is no such bias. The first two tables are the checks that readers of a
# thesis ask for: the share of one single factor (Harman), and the overlap of each axis with all the
# others (full collinearity, Kock 2015). docs/plans/2026-12-27-method-bias.md counts how often both miss
# a strong bias. The third says how strong it would have to be to explain a relationship away
# (the correction of Lindell and Whitney, 2001, turned round).

method_bias <- function(data) {
  axes <- opts$constructs
  items_of <- lapply(setNames(axes, axes), function(l) opts[[paste0("items_", l)]])
  items <- unlist(items_of, use.names = FALSE)
  k <- length(items)
  m <- length(axes)
  data <- complete_rows(data[items])
  n <- nrow(data)
  if (n < m + 3L) fail("too_few_rows")
  if (n <= k) fail("fewer_people_than_items", "")
  for (v in items) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- as.matrix(data)
  R <- cor(X)
  values <- eigen_of(R)$values
  if (n < 5 * k || n < 100) note("few_for_factors", max(5 * k, 100))

  # One factor behind all the items: as a component, and as what the items share.
  put("one_factor", "one_component", eigenvalue = values[[1L]], percent = 100 * values[[1L]] / k)
  if (k > 2L && values[[k]] > 1e-8) {
    L <- principal_axis(R, 1 - 1 / diag(chol2inv(chol(R))), 1L)
    if (!is.null(L)) put("one_factor", "one_axis", eigenvalue = sum(L^2), percent = 100 * sum(L^2) / k)
  }
  note("kaiser_count", sum(values > 1))

  # An item that points against its own axis would hide in the average of the axis.
  for (l in axes) if (length(items_of[[l]]) > 1L) {
    own <- X[, items_of[[l]], drop = FALSE]
    way <- directions_of(own)
    turned <- sweep(own, 2L, way, "*")
    # Items that hardly belong together point nowhere, so nothing is said about their direction.
    belongs <- vapply(seq_along(way), function(i) {
      rest <- rowSums(turned[, -i, drop = FALSE])
      !is_constant(rest) && cor(turned[, i], rest) >= BELONGS
    }, NA)
    against <- way < 0 & belongs
    # With as many items on one side as on the other, nothing says which side is the reversed one.
    if (any(against) && 2L * sum(way < 0) == length(way)) note("split_axis", l)
    else for (v in items_of[[l]][against]) note("against_axis", v)
  }
  S <- vapply(items_of, function(v) rowMeans(X[, v, drop = FALSE]), numeric(n))
  for (l in axes) if (is_constant(S[, l])) fail("constant_column", l)
  C <- cor(S)
  if (min(eigen_of(C)$values) < 1e-8) fail("same_axes", "")
  vif <- diag(chol2inv(chol(C)))
  for (i in seq_len(m)) put("axis_overlap", axes[[i]], items = length(items_of[[i]]), r2 = 1 - 1 / vif[[i]], vif = vif[[i]])

  # The smallest correlation that is still clear with this many people, one degree of freedom less for
  # the shared way of answering.
  df <- n - 3
  clear <- qt(0.975, df) / sqrt(qt(0.975, df)^2 + df)
  for (j in seq_len(m - 1L)) for (i in seq(j + 1L, m)) {
    r <- C[i, j]
    t <- r * sqrt((n - 2) / max(1 - r^2, 1e-15))
    # The correction takes a shared correlation above zero away. It says nothing about a relationship below zero.
    put("axis_bias", paste(axes[[j]], axes[[i]], sep = "|"), r = r, p = 2 * pt(-abs(t), n - 2), needed = if (r > clear) (r - clear) / (1 - clear) else NA_real_)
  }
}
