# Thesis Studio: the items of a test with right and wrong answers. Read by analyze_data.R.
#
# How hard is each item, does it tell strong from weak students, and is the whole test steady?
# opts$right_V3 is the code of the right answer of V3.

STRONG_SHARE <- 0.27  # Kelley (1939): the usual size of the strong and of the weak group.

test_items <- function(data) {
  items <- opts$variables
  data <- data[items]
  if (identical(opts$empty, "left_out")) {
    data <- complete_rows(data)
  } else {
    answered <- rowSums(!is.na(data)) > 0L
    if (!all(answered)) note("excluded_rows", sum(!answered))
    put("_n", "used", value = sum(answered))
    data <- data[answered, , drop = FALSE]
    if (anyNA(data)) note("empty_as_wrong", sum(is.na(data)))
  }
  n <- nrow(data)
  k <- length(items)
  if (n < 5L) fail("too_few_rows")
  X <- sapply(items, function(v) as.numeric(!is.na(data[[v]]) & data[[v]] == as.numeric(opts[[paste0("right_", v)]])))
  total <- rowSums(X)
  if (is_constant(total)) fail("constant_total")

  alpha <- function(X) {
    all <- var(rowSums(X))
    if (ncol(X) < 2L || all == 0) return(NA_real_)
    ncol(X) / (ncol(X) - 1) * (1 - sum(apply(X, 2L, var)) / all)
  }
  kr20 <- alpha(X)
  ci <- 1 - (1 - kr20) * qf(c(0.975, 0.025), n - 1, (n - 1) * (k - 1))
  spread <- var(total) * (n - 1) / n
  m <- mean(total)
  put("test_scale", "all_items", items = k, mean = m, mean_percent = 100 * m / k, sd = sd(total), min = min(total), max = max(total),
    kr20 = kr20, ci_low = ci[[1L]], ci_high = ci[[2L]], kr21 = k / (k - 1) * (1 - m * (k - m) / (k * spread)),
    sem = if (kr20 < 1) sd(total) * sqrt(1 - max(0, kr20)) else 0)

  # Everyone with the same total goes to the same side, so the groups can be larger than 27%.
  size <- max(1L, round(STRONG_SHARE * n))
  sorted <- sort(total)
  weak <- total <= sorted[[size]]
  strong <- total >= sorted[[n - size + 1L]]
  apart <- !any(weak & strong)
  if (apart) {
    note("strong_people", sum(strong))
    note("weak_people", sum(weak))
  } else note("no_two_sides")
  share <- function(x, who) if (apart) 100 * mean(x[who]) else NA_real_

  for (i in seq_len(k)) {
    x <- X[, i]
    rest <- total - x
    put("test_items", items[[i]], right_percent = 100 * mean(x), strong_percent = share(x, strong), weak_percent = share(x, weak),
      discrimination = if (apart) mean(x[strong]) - mean(x[weak]) else NA_real_,
      item_rest_r = if (is_constant(x) || is_constant(rest)) NA_real_ else cor(x, rest),
      kr20_if_deleted = if (k > 2L) alpha(X[, -i, drop = FALSE]) else NA_real_)
  }
  # Which wrong answers attract whom. With two answers there is nothing more to see.
  for (v in items) {
    x <- data[[v]]
    values <- sort(unique(x[!is.na(x)]))
    right <- as.numeric(opts[[paste0("right_", v)]])
    # Names the answer that counted as right, so a repeat on another file can tell when its code means something else.
    if (right %in% values) note("right_answer", level_ref(v, right))
    if (length(union(values, right)) < 3L) next
    for (value in values) {
      chose <- as.numeric(!is.na(x) & x == value)
      put("test_answers", level_ref(v, value), n = sum(chose), chosen_percent = 100 * mean(chose), strong_percent = share(chose, strong), weak_percent = share(chose, weak))
    }
  }
}
