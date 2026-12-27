# Thesis Studio: one comparison, or one relationship, repeated for many results in one table. Read by
# analyze_data.R, which defines cohen_d_ci() and eta_squared_ci().
#
# Each row gives the numbers of the analysis of that result alone, beside a p-value adjusted for the
# number of results (Holm). A result that cannot be calculated is named and left out, not the table.

outcomes <- function(data) {
  ys <- opts$variables
  by <- c(opts$group, opts$factor)
  groups <- !is.null(opts$group)
  data <- data[!is.na(data[[by]]) & rowSums(!is.na(data[ys])) > 0L, , drop = FALSE]
  if (identical(opts$rows, "complete")) data <- complete_rows(data[c(by, ys)]) else put("_n", "used", value = nrow(data))
  if (nrow(data) < 3L) fail("too_few_rows")
  if (is_constant(data[[by]])) fail(if (groups) "need_two_groups" else "constant_column", by)
  levels <- if (groups) sort(unique(data[[by]]))
  if (length(levels) > 20L) fail("too_many_groups", by)
  one <- function(v) {
    ok <- !is.na(data[[v]])
    if (groups) one_comparison(v, data[[v]][ok], factor(data[[by]][ok], levels = levels), by, levels) else one_relationship(v, data[[v]][ok], data[[by]][ok])
  }
  rows <- lapply(ys, one)
  left <- vapply(rows, is.null, TRUE)
  for (v in ys[left]) note("skipped_outcome", v)
  rows <- rows[!left]
  if (length(rows) == 0L) fail("no_outcome_left")
  p <- vapply(rows, function(r) r$p, 0)
  holm <- p.adjust(p, "holm")
  for (i in seq_along(rows)) {
    r <- rows[[i]]
    # The adjusted value stands beside the plain one.
    at <- match("p", names(r))
    do.call(put, c(list(if (groups) "outcome_tests" else "outcome_relations"), r[seq_len(at)], p_holm = holm[[i]], r[-seq_len(at)]))
  }
}

one_comparison <- function(v, y, g, by, levels) {
  k <- length(levels)
  n <- tabulate(g, k)
  if (any(n < 2L)) return(NULL)
  m <- as.numeric(tapply(y, g, mean))
  s <- as.numeric(tapply(y, g, sd))
  if (is_constant(y) || all(s == 0) || (k > 2L && any(s == 0))) return(NULL)
  cells <- list()
  for (i in seq_len(k)) {
    ref <- level_ref(by, levels[[i]])
    cells[paste(c("n", "mean", "sd"), ref, sep = "|")] <- list(n[[i]], m[[i]], s[[i]])
  }
  do.call(put, c(list("outcome_groups", v), cells))
  if (min(n) < 10L) note(if (min(n) < 5L) "tiny_outcome" else "small_outcome", v)
  if (k == 2L) {
    first <- y[as.integer(g) == 1L]
    second <- y[as.integer(g) == 2L]
    tt <- t.test(first, second, conf.level = LEVEL)
    pooled <- sqrt(sum((n - 1) * s^2) / (sum(n) - 2))
    ci <- cohen_d_ci(t.test(first, second, var.equal = TRUE)$statistic[[1L]], n)
    return(list(v, diff = m[[1L]] - m[[2L]], ci_low = tt$conf.int[[1L]], ci_high = tt$conf.int[[2L]], t = tt$statistic[[1L]], df = tt$parameter[[1L]], p = tt$p.value,
      cohen_d = (m[[1L]] - m[[2L]]) / pooled, effect_low = ci[[1L]], effect_high = ci[[2L]]))
  }
  w <- oneway.test(y ~ g, var.equal = FALSE)
  a <- anova(lm(y ~ g))
  ci <- eta_squared_ci(a[["F value"]][[1L]], a$Df[[1L]], a$Df[[2L]], length(y))
  list(v, f = w$statistic[[1L]], df1 = w$parameter[[1L]], df2 = w$parameter[[2L]], p = w$p.value,
    eta_squared = a[["Sum Sq"]][[1L]] / sum(a[["Sum Sq"]]), effect_low = ci[[1L]], effect_high = ci[[2L]])
}

one_relationship <- function(v, y, x) {
  n <- length(y)
  if (n < 4L || is_constant(y) || is_constant(x)) return(NULL)
  ct <- cor.test(x, y, conf.level = LEVEL)
  r <- max(-1, min(1, ct$estimate[[1L]]))
  perfect <- 1 - abs(r) < 1e-12
  ends <- if (perfect) c(NA_real_, NA_real_) else as.numeric(ct$conf.int)
  list(v, n = n, mean = mean(y), sd = sd(y), r = r, ci_low = ends[[1L]], ci_high = ends[[2L]], p = if (perfect) 0 else ct$p.value)
}
