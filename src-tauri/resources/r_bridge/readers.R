# Two people who judged the same cases: how often they agree, and how much of that is more than
# chance would give (Cohen's kappa, with the large-sample standard error of Fleiss, Cohen and
# Everitt, 1969). Written for this app from the published formulas; base R only.

FEW_SHARED <- 30L

kappa_of_counts <- function(counts) {
  n <- sum(counts)
  p <- counts / n
  first <- rowSums(p)
  second <- colSums(p)
  same <- sum(diag(p))
  chance <- sum(first * second)
  if (1 - chance < 1e-12) return(list(n = n, same = same, kappa = NA_real_, se = NA_real_))
  kappa <- (same - chance) / (1 - chance)
  weight <- outer(second, first, "+")
  agreed <- sum(diag(p) * (1 - (first + second) * (1 - kappa))^2)
  apart <- (1 - kappa)^2 * (sum(p * weight^2) - sum(diag(p) * diag(weight)^2))
  spread <- agreed + apart - (kappa - chance * (1 - kappa))^2
  list(n = n, same = same, kappa = kappa, se = sqrt(max(spread, 0) / n) / (1 - chance))
}

readers <- function(data) {
  put("_n", "used", value = sum(stats::complete.cases(data[c(opts$variables, opts$others)])))
  few <- FALSE
  for (i in seq_along(opts$variables)) {
    a <- opts$variables[[i]]
    b <- opts$others[[i]]
    first <- suppressWarnings(as.numeric(opts[[paste0("first", i)]]))
    second <- suppressWarnings(as.numeric(opts[[paste0("second", i)]]))
    both <- !is.na(data[[a]]) & !is.na(data[[b]])
    if (!any(both)) fail("no_shared_cases", a)
    k <- length(first)
    x <- factor(match(data[[a]][both], first), levels = seq_len(k))
    y <- factor(match(data[[b]][both], second), levels = seq_len(k))
    counts <- unclass(table(x, y))
    r <- kappa_of_counts(counts)
    few <- few || r$n < FEW_SHARED
    # A standard error of zero says nothing about other cases.
    known <- !is.na(r$se) && r$se > 0
    put("readers", a, n = r$n, agreed = 100 * r$same, kappa = r$kappa,
      se = if (known) r$se else NA_real_,
      ci_low = if (known) max(-1, r$kappa - qnorm(ENDS[[2L]]) * r$se) else NA_real_,
      ci_high = if (known) min(1, r$kappa + qnorm(ENDS[[2L]]) * r$se) else NA_real_)
    if (is.na(r$kappa)) note("one_answer_only", a)
    else if (r$same >= 0.8 && r$kappa < 0.6) note("uneven_answers", a)

    if (length(opts$variables) > 3L) next
    ref <- function(j) if (is.na(first[[j]])) level_ref(b, second[[j]]) else level_ref(a, first[[j]])
    for (j in seq_len(k)) {
      cells <- as.list(counts[j, ])
      names(cells) <- paste("count", vapply(seq_len(k), ref, ""), sep = "|")
      do.call(put, c(list(paste0("readers_counts:", a), ref(j)), cells))
    }
  }
  if (few) note("few_shared_cases", FEW_SHARED)
}
