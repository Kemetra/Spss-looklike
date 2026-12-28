# Thesis Studio: groups measured two or more times, such as a taught group and a control group before
# and after (mixed analysis of variance). Read by analyze_data.R after factorial.R, which defines
# read_groups().
#
# The question is whether the change over the times differs between the groups. Tests are the Type III
# ones, where every group counts the same whatever its size.

mixed_design <- function(data) {
  gv <- opts$group
  vars <- opts$variables
  data <- complete_rows(data[c(gv, vars)])
  k <- length(vars)
  G <- read_groups(data[[gv]], gv)
  a <- length(G$levels)
  n <- tabulate(G$at, a)
  if (any(n < 2L)) fail("group_too_small", G$refs[[which(n < 2L)[[1L]]]])
  if (any(n < 5)) note("tiny_groups") else if (any(n < 10)) note("small_groups")
  Y <- as.matrix(data[vars])
  N <- nrow(Y)
  # One time where everybody has the same value, such as 0 before a course, is still a start to change from.
  if (all(apply(Y, 2L, is_constant))) fail("constant_column", vars[[1L]])

  describe <- function(row, s) for (j in seq_len(k)) {
    y <- Y[s, j]
    half <- qt(ENDS[[2L]], length(y) - 1) * sd(y) / sqrt(length(y))
    put("mixed_stats", paste(c(row, vars[[j]]), collapse = "|"), n = length(y), mean = mean(y), sd = sd(y), ci_low = mean(y) - half, ci_high = mean(y) + half)
  }
  for (i in seq_len(a)) describe(G$refs[[i]], G$at == i)
  describe(NULL, rep(TRUE, N))

  # One column for the average of the times, and k - 1 for how they differ.
  D <- cbind(constant = 1, G$codes[G$at, , drop = FALSE])
  XX <- solve(crossprod(D))
  test <- function(Z) {
    B <- XX %*% crossprod(D, Z)
    E <- crossprod(Z - D %*% B)
    H <- function(rows) {
      b <- B[rows, , drop = FALSE]
      sum(diag(crossprod(b, solve(XX[rows, rows, drop = FALSE], b))))
    }
    list(E = E, intercept = H(1L), group = H(seq(2L, a)))
  }
  df_error <- N - a
  level <- test(matrix(rowMeans(Y) * sqrt(k)))
  ss_people <- level$E[[1L]]
  change <- test(Y %*% stats::contr.helmert(k) %*% diag(1 / sqrt(colSums(stats::contr.helmert(k)^2)), k - 1L))
  ss_error <- sum(diag(change$E))
  small <- 1e-20 * max(1, sum(Y^2))
  if (ss_error <= small) fail("constant_difference")
  S <- change$E / df_error
  d <- k - 1
  gg <- sum(diag(S))^2 / (d * sum(S^2))
  # Lecoutre's correction of Huynh and Feldt's formula; with one group it is their own.
  hf <- ((N - a + 1) * d * gg - 2) / (d * (df_error - d * gg))
  hf <- upper_epsilon(hf, gg)
  epsilon <- c(greenhouse_geisser = gg, huynh_feldt = hf, sphericity = 1)
  # With two times there is one difference, so nothing to correct.
  if (k == 2L) epsilon <- epsilon["sphericity"]
  put_test <- function(row, ss, df, error, df2, e = NULL) {
    f <- (ss / df) / (error / df2)
    size <- if (is.null(e)) 1 else e
    ci <- partial_eta_ci(f, size * df, size * df2)
    cells <- list("mixed_tests", row, ss = ss, df1 = size * df, df2 = size * df2, f = f, p = pf(f, size * df, size * df2, lower.tail = FALSE), partial_eta2 = ss / (ss + error), effect_low = ci[[1L]], effect_high = ci[[2L]])
    do.call(put, if (is.null(e)) cells else c(cells, epsilon = e))
  }
  # With two times the question is whether one difference has the same average in every group. Welch's test
  # does not take that difference to be equally spread in the groups, so it leads.
  moves <- Y - Y[, 1L]
  spread <- function(j) tapply(moves[, j], G$at, sd)
  if (k == 2L && all(spread(2L) > 0)) {
    w <- oneway.test(moves[, 2L] ~ factor(G$at))
    put("mixed_tests", "times_groups_welch", df1 = w$parameter[[1L]], df2 = w$parameter[[2L]], f = w$statistic[[1L]], p = w$p.value)
  }
  for (row in names(epsilon)) put_test(if (k == 2L) "times_groups" else paste0("times_groups_", row), change$group, d * (a - 1), ss_error, df_error * d, if (k > 2L) epsilon[[row]])
  for (row in names(epsilon)) put_test(if (k == 2L) "times" else paste0("times_", row), change$intercept, d, ss_error, df_error * d, if (k > 2L) epsilon[[row]])
  if (ss_people > small) put_test("groups", level$group, a - 1, ss_people, df_error)
  if (k > 2L) put_mauchly(S, df_error, d)

  # What the groups did, one by one: each time across the groups, and each group across the times.
  first <- list()
  for (j in seq_len(k)) for (q in combn(a, 2L, simplify = FALSE)) {
    x <- Y[G$at == q[[1L]], j]
    y <- Y[G$at == q[[2L]], j]
    if (is_constant(x) && is_constant(y)) next
    first[[length(first) + 1L]] <- list(row = paste(c(vars[[j]], G$refs[q]), collapse = "|"), t = t.test(x, y, conf.level = LEVEL), diff = mean(x) - mean(y))
  }
  second <- list()
  for (i in seq_len(a)) for (q in combn(k, 2L, simplify = FALSE)) {
    x <- Y[G$at == i, q[[2L]]]
    y <- Y[G$at == i, q[[1L]]]
    if (no_spread(x - y, x)) next
    # The later time minus the earlier one, so a rise is above zero.
    second[[length(second) + 1L]] <- list(row = paste(c(G$refs[[i]], vars[q]), collapse = "|"), t = t.test(x - y, conf.level = LEVEL), diff = mean(x - y))
  }
  # How much more one group changed than another, from the first time to each later one.
  third <- list()
  for (j in seq(2L, k)) for (q in combn(a, 2L, simplify = FALSE)) {
    x <- moves[G$at == q[[1L]], j]
    y <- moves[G$at == q[[2L]], j]
    if (is_constant(x) && is_constant(y)) next
    pooled <- sqrt((sum((x - mean(x))^2) + sum((y - mean(y))^2)) / (length(x) + length(y) - 2))
    gap <- (mean(x) - mean(y)) / pooled
    third[[length(third) + 1L]] <- list(row = paste(c(vars[c(1L, j)], G$refs[q]), collapse = "|"), t = t.test(x, y, conf.level = LEVEL), diff = mean(x) - mean(y), d = gap,
      ends = cohen_d_ci(gap / sqrt(1 / length(x) + 1 / length(y)), c(length(x), length(y))))
  }
  put_all <- function(table_id, tests) {
    holm <- p.adjust(vapply(tests, function(s) s$t$p.value, 0), "holm")
    for (i in seq_along(tests)) {
      s <- tests[[i]]
      cells <- list(table_id, s$row, diff = s$diff, ci_low = s$t$conf.int[[1L]], ci_high = s$t$conf.int[[2L]], t = s$t$statistic[[1L]], df = s$t$parameter[[1L]], p = s$t$p.value, p_holm = holm[[i]])
      do.call(put, c(cells, d = s[["d"]], effect_low = s[["ends"]][1L], effect_high = s[["ends"]][2L]))
    }
  }
  put_all("mixed_differences", third)
  put_all("mixed_changes", second)
  put_all("mixed_gaps", first)
  for (j in seq_len(k)) {
    away <- suppressWarnings(anova(lm(abs(Y[, j] - ave(Y[, j], G$at)) ~ factor(G$at))))
    if (is.finite(away[["F value"]][[1L]])) put("mixed_levene", vars[[j]], f = away[["F value"]][[1L]], df1 = away$Df[[1L]], df2 = away$Df[[2L]], p = away[["Pr(>F)"]][[1L]])
  }
}
