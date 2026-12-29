# Thesis Studio: whether a link is stronger for one of the two people of a pair than for the other. Read by analyze_data.R after
# models.R. Every row is one pair, and the two people have different roles, such as the manager and the deputy of a branch.
#
# One model holds both people at once (the actor-partner model for people who can be told apart; Kenny, Kashy and Cook, 2006):
# the result of each person on what both of them answered. The two errors of a pair may go together, and each role has its own
# spread. As both results have the same factors, the estimates of that model are those of the two regressions (Zellner, 1962), and
# the errors of a difference come from the spreads of both and from how far they go together.

# The difference between a link of the first person and one of the second. `inner` is the part of the inverse of the squares for
# the two factors, and `S` holds the spreads of what is left of both people. A spread that is put together from two others is known
# less well than with many pairs. Its degrees of freedom are those of Satterthwaite (1946), here without a search, because the
# three numbers in S are spread as in every regression.
gap_between <- function(b, inner, S, df) {
  MS <- (inner * c(1, -1, -1, 1)) %*% S
  spread <- sum(diag(MS))
  list(gap = b[[1L]] - b[[2L]], se = sqrt(spread), df = df * spread^2 / sum(MS * t(MS)))
}

# `outcome` is the result of the first person and `partner` the same one of the second. `predictors` holds the factors two by
# two: that of the first person, then that of the second.
pair_links <- function(data) {
  ys <- c(opts$outcome, opts$partner)
  xs <- opts$predictors
  data <- complete_rows(data[c(ys, xs)])
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")
  for (v in c(ys, xs)) if (is_constant(data[[v]])) fail("constant_column", v)
  for (v in ys) if (two_values(data[[v]])) note("two_answers_only", v)
  X <- as.matrix(data[xs])
  # With one degree of freedom what is left of both people lies on one line, whatever they answered.
  if (n <= ncol(X) + 2L) fail("too_few_rows")
  stop_at_overlap(X)
  fits <- lapply(ys, function(v) fit_ols(data[[v]], X))
  df <- fits[[1L]]$df
  left <- vapply(fits, function(f) f$y - drop(cbind(1, X) %*% f$b), numeric(n))
  S <- crossprod(left) / df
  together <- S[1L, 2L] / sqrt(S[1L, 1L] * S[2L, 2L])
  # What is left of one person is what is left of the other: the two results are one column, or one follows from the other.
  if (1 - abs(together) < 1e-10) fail("same_for_both", ys[[2L]])
  # The inverse of the squares of the factors, which both people share.
  inner <- fits[[1L]]$V / S[1L, 1L]

  # The test of each model as a whole goes by its sums of squares, which need no inverse of factors in units far apart.
  for (i in 1:2) {
    explained <- fits[[i]]$y - left[, i]
    f <- sum((explained - mean(explained))^2) / ncol(X) / S[i, i]
    put("model_fit", ys[[i]], r2 = fits[[i]]$r2, f = f, df1 = ncol(X), df2 = df, p = pf(f, ncol(X), df, lower.tail = FALSE))
  }
  # The factor of the person whose result it is, and that of the other one.
  first <- seq(1L, length(xs), 2L)
  sides <- list(own = cbind(first, first + 1L), other = cbind(first + 1L, first))
  rows <- list()
  for (whose in names(sides)) for (k in seq_along(first)) {
    at <- xs[sides[[whose]][k, ]]
    for (i in 1:2) {
      e <- estimate(fits[[i]], setNames(1, at[[i]]))
      put("pair_links", paste(whose, ys[[i]], at[[i]], sep = "|"), b = e$b, se = e$se, t = e$t, df = df, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high)
    }
    b <- c(fits[[1L]]$b[[at[[1L]]]], fits[[2L]]$b[[at[[2L]]]])
    rows[[length(rows) + 1L]] <- c(list(ref = paste(c(whose, at), collapse = "|"), first = b[[1L]], second = b[[2L]]), gap_between(b, inner[at, at], S, df))
  }
  p <- vapply(rows, function(r) 2 * pt(-abs(r$gap / r$se), r$df), 0)
  holm <- p.adjust(p, "holm")
  for (i in seq_along(rows)) {
    r <- rows[[i]]
    half <- qt(ENDS[[2L]], r$df) * r$se
    put("pair_differences", r$ref, b_first = r$first, b_second = r$second, diff = r$gap, se = r$se, t = r$gap / r$se, df = r$df, p = p[[i]], p_holm = holm[[i]],
      ci_low = r$gap - half, ci_high = r$gap + half)
  }
  put("pair_rest", paste(ys, collapse = "|"), sd_first = sqrt(S[1L, 1L]), sd_second = sqrt(S[2L, 2L]), r = together)
  for (i in 1:2) warn_about_exact(fits[[i]]$r2, ys[[i]])
  warn_about_sample(fits[[1L]])
  warn_about_overlap(X)
  warn_about_arrows(lapply(1:2, function(i) list(to = ys[[i]], y = fits[[i]]$y, X = X)))
}
