# Thesis Studio: everything behind a PLS-SEM model, for the report page and the workbook. Read by
# analyze_data.R after pls_detail.R. Nothing here is shown on the screen or put in a thesis: the
# tables named "full/..." are kept apart from the others.
#
# Written from published formulas: the Cramer-von Mises test of normality from Stephens (1986) in
# D'Agostino & Stephens, "Goodness-of-Fit Techniques", and the bootstrap of the fit measures from
# Bollen & Stine (1992) and Dijkstra & Henseler (2015).
#
# Scores, residuals and standardised answers divide by the number of people, not by one less, so
# that a score has a standard deviation of exactly 1, as PLS-SEM defines it.

# Rows of people are printed up to this many cells of answers, and squares up to this many items.
MOST_ANSWERS <- 30000L
MOST_SQUARE <- 60L
FIT_SAMPLES <- 500L

# The dots stop t = ... from matching `table`, as in put().
put_full <- function(.table, .row, ...) put(paste0("full/", .table), .row, ...)

# A whole matrix at once: put() for each number would be slow.
put_grid <- function(table, M, rows = rownames(M), cols = colnames(M)) {
  # No axis has a score from 0 to 100 where each has an item with a negative weight.
  if (length(M) == 0L) return(invisible())
  text <- sprintf("%.7g", t(M))
  text[is.na(t(M))] <- ""
  out[[length(out) + 1L]] <<- cbind(paste0("full/", table), rep(rows, each = ncol(M)), rep(cols, nrow(M)), text)
}

spread_n <- function(x) sqrt(mean((x - mean(x))^2))

# Is a column shaped like the normal curve? Statistic and p-value.
normal_shape <- function(x) {
  n <- length(x)
  if (is_constant(x) || n < 8L) return(c(NA_real_, NA_real_))
  below <- pnorm(sort((x - mean(x)) / spread_n(x)))
  size <- 1 / (12 * n) + sum(((2 * seq_len(n) - 1) / (2 * n) - below)^2)
  a <- size * (1 + 0.5 / n)
  p <- if (a < 0.0275) 1 - exp(-13.953 + 775.5 * a - 12542.61 * a^2)
    else if (a < 0.051) 1 - exp(-5.903 + 179.546 * a - 1515.29 * a^2)
    else if (a < 0.092) exp(0.886 - 31.62 * a + 10.897 * a^2)
    else if (a < 1.1) exp(1.111 - 34.242 * a + 12.832 * a^2)
    else 0
  c(size, p)
}

# Mean, median, range and shape of each column. Skewness and kurtosis as SPSS prints them.
describe_columns <- function(table, M) {
  for (v in colnames(M)) {
    x <- M[, v]
    shape <- normal_shape(x)
    put_full(table, v, mean = mean(x), median = median(x), min = min(x), max = max(x), sd_n = spread_n(x),
      skewness = skewness_of(x), kurtosis = kurtosis_of(x), cvm = shape[[1L]], cvm_p = shape[[2L]])
  }
}

correlate <- function(M) {
  M <- M[, apply(M, 2L, function(x) !is_constant(x)), drop = FALSE]
  if (ncol(M) < 2L) return(NULL)
  cor(M)
}

pls_printout <- function(X, data, R, s, m) {
  n <- nrow(X)
  keys <- rownames(m$member)
  Z <- X * sqrt(n / (n - 1))
  colnames(Z) <- keys
  people <- paste0("row", rownames(X))
  small <- n * length(keys) <= MOST_ANSWERS
  if (!small) put_full("pls_settings", "people_left_out", value = n)
  rows <- function(table, M) if (small) put_grid(table, M, rows = people)

  scores <- Z %*% s$W
  colnames(scores) <- m$lv
  rows("pls_scores", scores)
  put_grid("pls_joined", s$C)
  describe_columns("pls_scores_seen", scores)

  # What the axis leaves of each item, and what the arrows leave of each result.
  owner <- m$lv[max.col(m$member, ties.method = "first")]
  shown <- keys[!(owner %in% m$formative) & owner %in% m$lv[colSums(m$member) > 1]]
  if (length(shown) > 0L) {
    from <- owner[match(shown, keys)]
    left <- Z[, shown, drop = FALSE] - scores[, from, drop = FALSE] * rep(s$L[cbind(shown, from)], each = n)
    colnames(left) <- shown
    rows("pls_item_left", left)
    if (length(shown) <= MOST_SQUARE && !is.null(square <- correlate(left))) put_grid("pls_item_left_joined", square)
    describe_columns("pls_item_left_seen", left)
  }
  left <- scores[, m$explained, drop = FALSE] - scores %*% s$B[, m$explained, drop = FALSE]
  if (!is.null(s$beyond)) left <- left - s$beyond * sqrt(n / (n - 1))
  colnames(left) <- m$explained
  rows("pls_result_left", left)
  if (!is.null(square <- correlate(left))) put_grid("pls_result_left_joined", square)
  describe_columns("pls_result_left_seen", left)

  answers <- as.matrix(data)
  rows("pls_answers", answers)
  rows("pls_answers_standard", Z)
  if (length(keys) <= MOST_SQUARE) {
    put_grid("pls_items_joined", R)
    put_grid("pls_items_covariance", cov(answers) * (n - 1) / n)
    for (model in c("saturated", "estimated")) {
      put_grid(paste0("pls_items_", model), pls_model_square(R, s, m, if (model == "saturated") s$C else pls_implied(s, m), TRUE))
    }
  }

  # The rounds of the weights until they stopped changing.
  rounds <- pls_rounds(R, m)
  put_grid("pls_rounds", do.call(rbind, lapply(rounds, function(W) rowSums(W))), rows = paste0("round", seq_along(rounds)), cols = keys)
  put_full("pls_settings", "most_rounds", value = PLS_ROUNDS)
  put_full("pls_settings", "tolerance", value = PLS_TOLERANCE)
  put_full("pls_settings", "rounds", value = length(rounds) - 1L)
}

# How often does a model that is exactly true give a fit this bad? The answers are turned so that
# the model holds in them, and samples are drawn from those. `drawn` holds the covariances of the
# samples that the bootstrap has drawn already: turning the answers turns these in the same way.
pls_fit_boot <- function(drawn, n, R, s, m) {
  root <- function(M, power) {
    e <- eigen(M, symmetric = TRUE)
    if (min(e$values) < 1e-10) return(NULL)
    e$vectors %*% (e$values^power * t(e$vectors))
  }
  undo <- root(R, -0.5)
  if (is.null(undo)) return(invisible())
  estimated <- pls_implied(s, m)
  one_model <- max(abs(estimated - s$C)) < 1e-8
  MEASURES <- c("srmr", "d_uls", "d_g")
  for (factors in if (length(setdiff(m$lv, m$formative)) > 0L) c(FALSE, TRUE) else FALSE) {
    for (model in if (one_model) "saturated" else c("saturated", "estimated")) {
      inner <- function(s) if (model == "saturated") s$C else pls_implied(s, m)
      implied <- pls_model_square(R, s, m, inner(s), factors)
      turn <- root(implied, 0.5)
      if (is.null(turn)) next
      to <- undo %*% turn
      found <- matrix(NA_real_, FIT_SAMPLES, length(MEASURES), dimnames = list(NULL, MEASURES))
      for (i in seq_len(FIT_SAMPLES)) {
        if (is.null(drawn[[i]])) next
        S <- crossprod(to, drawn[[i]] %*% to)
        if (any(diag(S) < 1e-16)) next
        S <- S / tcrossprod(sqrt(diag(S)))
        dimnames(S) <- dimnames(R)
        b <- pls_solve(S, m, s$W)
        if (!is.null(b)) found[i, ] <- pls_gaps(S, pls_model_square(S, b, m, inner(b), factors))
      }
      value <- pls_distance(R, implied, n)[MEASURES]
      for (k in MEASURES) {
        # A distance without an end counts among the highest, as an endless HTMT does.
        x <- found[!is.na(found[, k]), k]
        if (length(x) < FIT_SAMPLES / 2) next
        ends <- quantile(x, c(0.95, 0.99), type = 6, names = FALSE)
        for (as in if (one_model) c("saturated", "estimated") else model) {
          put_full(paste0("pls_fit_boot:", k), paste0(as, if (factors) "_factors" else ""), b = value[[k]], boot_mean = finite_or_na(mean(x)), high_95 = finite_or_na(ends[[1L]]), high_99 = finite_or_na(ends[[2L]]))
        }
      }
    }
  }
}
