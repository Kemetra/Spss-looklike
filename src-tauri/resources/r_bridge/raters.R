# Thesis Studio: do the people who judge the same things agree? Read by analyze_data.R.
#
# Each column is one judge and each row is one thing that was judged, except for the opinions of
# experts on the items of a questionnaire, where each column is an item and each row is an expert.
# opts$task says which: names (kappa), ordered (weighted kappa), amounts (intraclass correlation)
# or experts (content validity).

LISTED_ROWS <- 10L
MAX_ANSWERS <- 20L

raters <- function(data) {
  if (opts$task == "experts") return(content_validity(data))
  judges <- opts$variables
  for (v in judges) note("judge", v)
  place <- which(stats::complete.cases(data[judges]))
  data <- complete_rows(data[judges])
  if (nrow(data) < 3L) fail("too_few_rows")
  X <- if (opts$task == "names") sapply(judges, function(v) same_answers(data[[v]], v)) else as.matrix(data)
  if (is_constant(X)) fail("one_answer_only")
  if (opts$task == "amounts") judge_amounts(X, judges) else judge_answers(X, judges)
  list_disputes(X, place)
}

# The same answer can have another number in another column, so answers are counted by their place in
# opts$levels, a list of references such as "V3:2".
same_answers <- function(x, key) as.numeric(opts[[paste0("place_", key)]])[match(x, as.numeric(opts[[paste0("codes_", key)]]))]

# Cohen's kappa; `w` holds the credit for each pair of answers, 1 on the diagonal. Errors after
# Fleiss, Cohen and Everitt (1969): one for the interval, and one for the test against chance.
kappa_of <- function(a, b, w) {
  n <- length(a)
  k <- nrow(w)
  p <- table(factor(a, seq_len(k)), factor(b, seq_len(k))) / n
  p <- matrix(p, k)
  rows <- rowSums(p)
  cols <- colSums(p)
  met <- sum(w * p)
  chance <- sum(w * outer(rows, cols))
  if (1 - chance < 1e-12) return(NULL)
  kappa <- (met - chance) / (1 - chance)
  around <- outer(drop(w %*% cols), drop(rows %*% w), "+")
  scale <- n * (1 - chance)^2
  se <- sqrt(max(0, sum(p * (w - around * (1 - kappa))^2) - (kappa - chance * (1 - kappa))^2) / scale)
  se0 <- sqrt(max(0, sum(outer(rows, cols) * (w - around)^2) - chance^2) / scale)
  list(met = met, chance = chance, kappa = kappa, se = se, z = kappa / se0)
}

put_kappa <- function(table_id, row, s, same) {
  # With no disagreement at all, the formula gives an interval without a width.
  open <- s$se > 1e-9
  # With credit for near answers, agreement by chance is no longer a share of the rows.
  same <- c(list(table_id, row, agree_percent = 100 * same), if (opts$task == "names") list(luck_percent = 100 * s$chance))
  do.call(put, c(same, kappa = s$kappa, se = if (open) s$se else NA_real_,
    ci_low = if (open) max(-1, s$kappa - qnorm(ENDS[[2L]]) * s$se) else NA_real_, ci_high = if (open) min(1, s$kappa + qnorm(ENDS[[2L]]) * s$se) else NA_real_,
    z = s$z, p = 2 * pnorm(-abs(s$z))))
}

judge_answers <- function(X, judges) {
  named <- opts$task == "names"
  values <- sort(unique(as.vector(X)))
  k <- length(values)
  if (k > MAX_ANSWERS) fail("too_many_ratings", MAX_ANSWERS)
  at <- matrix(match(X, values), nrow(X))
  refs <- if (named) sub(":", "=", opts$levels[values], fixed = TRUE) else vapply(values, function(l) level_ref(judges[[1L]], l), "")
  far <- abs(outer(values, values, "-")) / diff(range(values))
  credit <- if (named) list(plain = diag(k)) else list(linear = 1 - far, quadratic = 1 - far^2)
  n <- nrow(X)
  m <- ncol(X)

  pairs <- combn(m, 2L, simplify = FALSE)
  found <- lapply(credit, function(w) lapply(pairs, function(q) kappa_of(at[, q[[1L]]], at[, q[[2L]]], w)))
  same <- vapply(pairs, function(q) mean(at[, q[[1L]]] == at[, q[[2L]]]), 0)
  if (m == 2L) {
    for (kind in names(credit)) put_kappa("kappa", kind, found[[kind]][[1L]], same[[1L]])
    if (k <= 10L) for (i in seq_len(k)) {
      counts <- as.list(tabulate(at[at[, 1L] == i, 2L], k))
      do.call(put, c(list("judge_table", refs[[i]]), stats::setNames(counts, paste0("count|", refs))))
    }
    return(invisible())
  }

  if (named) fleiss(at, refs) else kendall(X)
  for (i in seq_along(pairs)) {
    row <- paste(judges[pairs[[i]]], collapse = "|")
    cells <- lapply(found, function(f) if (is.null(f[[i]])) NA_real_ else f[[i]]$kappa)
    names(cells) <- c(plain = "kappa", linear = "kappa_linear", quadratic = "kappa_quadratic")[names(credit)]
    do.call(put, c(list("kappa_pairs", row, agree_percent = 100 * same[[i]]), cells))
  }
  # Light's kappa: the average over the pairs.
  mean_of <- function(f) mean(vapply(f, function(s) if (is.null(s)) NA_real_ else s$kappa, 0), na.rm = TRUE)
  cells <- lapply(found, mean_of)
  names(cells) <- c(plain = "kappa", linear = "kappa_linear", quadratic = "kappa_quadratic")[names(credit)]
  do.call(put, c(list("kappa_pairs", "average_pair", agree_percent = 100 * mean(same)), cells))
}

# Fleiss' kappa for three judges or more. The test is against chance (Fleiss, Nee and Landis, 1979);
# the interval uses the spread between the rows (Gwet, 2008), which also holds when judges do agree.
fleiss <- function(at, refs) {
  n <- nrow(at)
  m <- ncol(at)
  k <- length(refs)
  counts <- t(apply(at, 1L, tabulate, nbins = k))
  share <- colSums(counts) / (n * m)
  each <- (rowSums(counts^2) - m) / (m * (m - 1))
  met <- mean(each)
  chance <- sum(share^2)
  kappa <- (met - chance) / (1 - chance)
  other <- share * (1 - share)
  se0 <- sqrt(2 / (n * m * (m - 1))) * sqrt(sum(other)^2 - sum(other * (1 - 2 * share))) / sum(other)
  part <- (each - chance) / (1 - chance) - 2 * (1 - kappa) * (drop(counts %*% share) / m - chance) / (1 - chance)
  se <- sqrt(sum((part - kappa)^2) / (n * (n - 1)))
  half <- qt(ENDS[[2L]], n - 1) * se
  open <- se > 1e-9
  put("fleiss", "all_judges", agree_percent = 100 * met, luck_percent = 100 * chance, kappa = kappa, se = if (open) se else NA_real_,
    ci_low = if (open) max(-1, kappa - half) else NA_real_, ci_high = if (open) min(1, kappa + half) else NA_real_,
    z = kappa / se0, p = 2 * pnorm(-abs(kappa / se0)))
  for (j in seq_len(k)) {
    one <- 1 - sum(counts[, j] * (m - counts[, j])) / (n * m * (m - 1) * other[[j]])
    z <- one / sqrt(2 / (n * m * (m - 1)))
    put("fleiss_answers", refs[[j]], share_percent = 100 * share[[j]], kappa = one, z = z, p = 2 * pnorm(-abs(z)))
  }
}

# Do three judges or more put the things in the same order? With ties, as in SPSS.
kendall <- function(X) {
  n <- nrow(X)
  m <- ncol(X)
  R <- apply(X, 2L, rank)
  ties <- sum(apply(X, 2L, function(x) { t <- table(x); sum(t^3 - t) }))
  w <- 12 * sum((rowSums(R) - m * (n + 1) / 2)^2) / (m^2 * (n^3 - n) - m * ties)
  put("kendall_w", "all_judges", w = w, chi2 = m * (n - 1) * w, df = n - 1L, p = pchisq(m * (n - 1) * w, n - 1, lower.tail = FALSE))
}

# Percentile bootstrap of the two correlations for one judge: whole rows are drawn with replacement and the judges
# stay the same, so it says nothing about other judges; the interval from F for "exact" allows for them. It does not
# suppose that the marks follow the normal curve, as the intervals from F do. Only sums are needed, so all
# samples come from one matrix. Uses BOOT_SEED and boot_samples() of models.R.
icc_again <- function(X) {
  n <- nrow(X)
  k <- ncol(X)
  samples <- boot_samples(n)
  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  X <- (X - mean(X)) / sd(X)
  own <- rowMeans(X)
  parts <- cbind(own, own^2, rowSums(X^2), X)
  at_once <- max(1L, min(samples, 2000000L %/% n))
  found <- list()
  done <- 0L
  while (done < samples) {
    m <- min(at_once, samples - done)
    drawn <- sample.int(n, n * m, replace = TRUE) + rep(n * (seq_len(m) - 1), each = n)
    means <- crossprod(parts, matrix(tabulate(drawn, n * m), n, m)) / n
    total <- means[1L, ]
    rows <- n * k * (means[2L, ] - total^2)
    judges <- n * colSums((means[-(1:3), , drop = FALSE] - rep(total, each = k))^2)
    left <- pmax(0, n * (means[3L, ] - k * total^2) - rows - judges)
    # The same row every time leaves nothing to compare.
    rows[rows + left < 1e-10] <- NA_real_
    between <- rows / (n - 1)
    error <- left / ((n - 1) * (k - 1))
    found[[length(found) + 1L]] <- cbind(exact = (between - error) / (between + (k - 1) * error + k / n * (judges / (k - 1) - error)),
      alike = (between - error) / (between + (k - 1) * error))
    done <- done + m
  }
  found <- do.call(rbind, found)
  found <- found[!is.na(found[, "alike"]), , drop = FALSE]
  if (nrow(found) < samples / 2) return(list(exact = c(NA_real_, NA_real_), alike = c(NA_real_, NA_real_)))
  note("boot_samples", samples)
  note("boot_seed", BOOT_SEED)
  if (nrow(found) < samples) note("boot_dropped", samples - nrow(found))
  lapply(c(exact = "exact", alike = "alike"), function(v) quantile(found[, v], ENDS, type = 6, names = FALSE))
}

# Intraclass correlations with the same judges for every row (McGraw and Wong, 1996).
judge_amounts <- function(X, judges, tables = c("judge_stats", "icc", "judge_gap")) {
  n <- nrow(X)
  k <- ncol(X)
  for (j in seq_len(k)) put(tables[[1L]], judges[[j]], n = n, mean = mean(X[, j]), sd = sd(X[, j]), min = min(X[, j]), max = max(X[, j]))
  total <- mean(X)
  between <- k * sum((rowMeans(X) - total)^2) / (n - 1)
  judge <- n * sum((colMeans(X) - total)^2) / (k - 1)
  df <- (n - 1) * (k - 1)
  left <- sweep(sweep(X, 1L, rowMeans(X)), 2L, colMeans(X)) + total
  error <- sum(left^2) / df
  # Rounding leaves crumbs where the judges differ by a constant only.
  if (error < 1e-20 * max(abs(X))^2) error <- 0
  if (between < 1e-20 * max(abs(X))^2) fail("rows_all_alike")
  f <- between / error
  p <- pf(f, n - 1, df, lower.tail = FALSE)
  drawn <- icc_again(X)
  put_icc <- function(row, value, ends, again) {
    if (value > 1 - 1e-12 || anyNA(ends)) ends <- c(NA_real_, NA_real_)
    if (value > 1 - 1e-12 || anyNA(again)) again <- c(NA_real_, NA_real_)
    put(tables[[2L]], row, icc = value, ci_low = ends[[1L]], ci_high = ends[[2L]], f = f, df1 = n - 1L, df2 = df, p = p,
      boot_low = again[[1L]], boot_high = again[[2L]])
  }
  several <- function(r) k * r / (1 + (k - 1) * r)
  # Below this limit an average of the judges has no meaningful correlation.
  several_again <- function(r) if (anyNA(r) || any(1 + (k - 1) * r < 1e-9)) c(NA_real_, NA_real_) else several(r)

  exact <- (between - error) / (between + (k - 1) * error + k / n * (judge - error))
  a <- k * exact / (n * (1 - exact))
  b <- 1 + k * exact * (n - 1) / (n * (1 - exact))
  v <- (a * judge + b * error)^2 / ((a * judge)^2 / (k - 1) + (b * error)^2 / df)
  low <- suppressWarnings(qf(ENDS[[2L]], n - 1, v))
  high <- suppressWarnings(qf(ENDS[[2L]], v, n - 1))
  rest <- k * judge + (k * n - k - n) * error
  ends <- c(n * (between - low * error) / (low * rest + n * between), n * (high * between - error) / (rest + n * high * between))
  put_icc("exact_single", exact, ends, drawn$exact)
  put_icc("exact_average", (between - error) / (between + (judge - error) / n), several(ends), several_again(drawn$exact))

  alike <- (between - error) / (between + (k - 1) * error)
  fl <- f / qf(ENDS[[2L]], n - 1, df)
  fu <- f * qf(ENDS[[2L]], df, n - 1)
  put_icc("alike_single", alike, c((fl - 1) / (fl + k - 1), (fu - 1) / (fu + k - 1)), drawn$alike)
  put_icc("alike_average", (between - error) / between, c(1 - 1 / fl, 1 - 1 / fu), several_again(drawn$alike))

  if (k == 2L) {
    d <- X[, 1L] - X[, 2L]
    half <- qt(ENDS[[2L]], n - 1) * sd(d) / sqrt(n)
    put(tables[[3L]], paste(judges, collapse = "|"), diff = mean(d), ci_low = mean(d) - half, ci_high = mean(d) + half, sd = sd(d),
      limit_low = mean(d) - qnorm(0.975) * sd(d), limit_high = mean(d) + qnorm(0.975) * sd(d))
  }
}

# The rows to talk about: where the judges are farthest from each other.
list_disputes <- function(X, place) {
  named <- opts$task == "names"
  m <- ncol(X)
  gap <- if (named) apply(X, 1L, function(x) 1 - sum(table(x) * (table(x) - 1)) / (m * (m - 1))) else apply(X, 1L, function(x) diff(range(x)))
  note("rows_all_agree", sum(gap < 1e-12))
  worst <- order(-signif(gap, 12L), place)
  worst <- worst[gap[worst] > 1e-12]
  for (i in worst[seq_len(min(length(worst), LISTED_ROWS))]) {
    row <- paste0("row", place[[i]])
    if (named) put("disputed_rows", row, agree_percent = 100 * (1 - gap[[i]]))
    else put("disputed_rows", row, lowest = min(X[i, ]), highest = max(X[i, ]), gap = gap[[i]])
  }
}

# The opinions of experts on items: how many accept each one, and is that more than guessing gives?
content_validity <- function(data) {
  items <- opts$variables
  data <- data[rowSums(!is.na(data[items])) > 0L, items, drop = FALSE]
  put("_n", "used", value = nrow(data))
  if (nrow(data) < 2L) fail("too_few_rows")
  answers <- numeric()
  shares <- numeric()
  for (v in items) {
    x <- data[[v]][!is.na(data[[v]])]
    n <- length(x)
    if (n == 0L) fail("no_values", v)
    yes <- sum(x %in% as.numeric(opts[[paste0("accept_", v)]]))
    share <- yes / n
    luck <- dbinom(yes, n, 0.5)
    put("content_items", v, experts = n, accepted = yes, accepted_percent = 100 * share, cvr = 2 * share - 1,
      kappa_modified = (share - luck) / (1 - luck), needed = needed_experts(n), p = pbinom(yes - 1, n, 0.5, lower.tail = FALSE))
    answers <- c(answers, n)
    shares <- c(shares, share)
  }
  if (length(unique(answers)) > 1L) note("experts_differ")
  put("content_scale", "items_together", items = length(items), accepted_percent = 100 * mean(shares),
    full_percent = 100 * mean(shares == 1), cvr = mean(2 * shares - 1))
}

# The fewest acceptances that guessing gives in at most 5 of 100 such groups (Ayre and Scally, 2014).
needed_experts <- function(n) {
  enough <- which(pbinom(seq_len(n) - 1, n, 0.5, lower.tail = FALSE) <= 0.05)
  if (length(enough)) enough[[1L]] else NA_real_
}
