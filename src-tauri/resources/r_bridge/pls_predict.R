# Thesis Studio: how well a PLS-SEM model predicts the answers of people that it has not seen. Read
# by analyze_data.R after pls.R and pls_printout.R, whose pls_solve() and helpers it uses.
#
# Written from the published descriptions:
#   PLSpredict: Shmueli, Ray, Velasquez Estrada & Chatla (2016), Journal of Business Research 69(10), and
#     Shmueli et al. (2019), European Journal of Marketing 53(11), with the linear model as a benchmark;
#   CVPAT, the test of the losses: Liengaard et al. (2021), Decision Sciences 52(2), and
#     Sharma et al. (2023), European Journal of Marketing 57(6).
#
# People are divided at random in ten parts. Each part is hidden once, the model is estimated from
# the others, and the answers of the hidden people are predicted from the axes that no arrow leads to.
# The whole is done ten times, with another division each time.

PREDICT_PARTS <- 10L
PREDICT_TIMES <- 10L
# Fewer people than this in each part give divisions that differ too much.
PREDICT_FEWEST <- 30L

pls_predict <- function(X, s, m) {
  n <- nrow(X)
  if (n < PREDICT_FEWEST) return(note("predict_few", PREDICT_FEWEST))
  start <- setdiff(m$lv, m$explained)
  from <- unlist(m$items[start], use.names = FALSE)
  to <- unlist(m$items[m$explained], use.names = FALSE)
  axis <- rep(m$explained, lengths(m$items[m$explained]))
  center <- colMeans(X)
  size <- apply(X, 2L, sd)
  Z <- (X - rep(center, each = n)) / rep(size, each = n)
  one <- cbind(1, Z)
  p <- ncol(X)
  whole <- crossprod(one)
  known <- c(1L, match(from, colnames(X)) + 1L)
  wanted <- match(to, colnames(X)) + 1L

  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  empty <- array(NA_real_, c(n, length(to), PREDICT_TIMES), list(NULL, to, NULL))
  by_model <- by_average <- by_lines <- empty
  score <- guess <- array(NA_real_, c(n, length(m$explained), PREDICT_TIMES), list(NULL, m$explained, NULL))
  for (time in seq_len(PREDICT_TIMES)) {
    part <- sample(rep_len(seq_len(PREDICT_PARTS), n))
    for (k in seq_len(PREDICT_PARTS)) {
      hidden <- which(part == k)
      H <- one[hidden, , drop = FALSE]
      seen <- whole - crossprod(H)
      rest <- seen[1L, 1L]
      mean_of <- seen[1L, -1L] / rest
      S <- (seen[-1L, -1L] - rest * tcrossprod(mean_of)) / (rest - 1)
      spread <- sqrt(pmax(diag(S), 0))
      if (any(spread < 1e-8)) return(note("predict_failed"))
      model <- pls_solve(S / tcrossprod(spread), m, s$W)
      if (is.null(model)) return(note("predict_failed"))
      standard <- (H[, -1L, drop = FALSE] - rep(mean_of, each = length(hidden))) / rep(spread, each = length(hidden))
      scores <- standard %*% model$W
      reached <- scores[, start, drop = FALSE] %*% model$total[start, m$explained, drop = FALSE]
      # Scores have a standard deviation of 1 over the people themselves, as everywhere in the report.
      as_scores <- sqrt(rest / (rest - 1))
      score[hidden, , time] <- scores[, m$explained] * as_scores
      guess[hidden, , time] <- reached * as_scores
      j <- wanted - 1L
      strength <- model$L[cbind(j, match(axis, m$lv))]
      by_model[hidden, , time] <- reached[, axis, drop = FALSE] * rep(strength * spread[j], each = length(hidden)) + rep(mean_of[j], each = length(hidden))
      by_average[hidden, , time] <- rep(mean_of[j], each = length(hidden))
      if (rest > length(known) + 1L) {
        A <- seen[known, known]
        lines <- if (rcond(A) > 1e-10) solve.default(A, seen[known, wanted, drop = FALSE])
        if (!is.null(lines)) by_lines[hidden, , time] <- H[, known, drop = FALSE] %*% lines
      }
    }
  }
  # Every person ten times, below each other, and back on the scale of the answers.
  long <- function(A) matrix(aperm(A, c(1L, 3L, 2L)), n * PREDICT_TIMES, dimnames = list(NULL, dimnames(A)[[2L]]))
  answers <- Z[rep(seq_len(n), PREDICT_TIMES), to, drop = FALSE]
  off <- function(A) (answers - long(A)) * rep(size[to], each = nrow(answers))
  error <- list(model = off(by_model), average = off(by_average), lines = off(by_lines))
  root <- function(E) sqrt(colMeans(E^2))
  size_of <- function(E) colMeans(abs(E))
  explains <- 1 - colSums(error$model^2) / colSums(error$average^2)
  facts <- list(q2_predict = explains, rmse = root(error$model), rmse_lm = root(error$lines), rmse_ia = root(error$average),
    mae = size_of(error$model), mae_lm = size_of(error$lines), mae_ia = size_of(error$average))
  if (anyNA(error$lines)) facts[c("rmse_lm", "mae_lm")] <- NULL
  for (v in to) do.call(put, c(list("pls_predict", v), lapply(facts, `[[`, v)))
  axis_error <- long(score) - long(guess)
  for (l in m$explained) {
    put("pls_predict_axes", l, q2_predict = 1 - sum(axis_error[, l]^2) / sum(long(score)[, l]^2), rmse = root(axis_error)[[l]], mae = size_of(axis_error)[[l]])
  }

  # The test: is the squared error of the model smaller than that of the other way? The errors of one
  # person in the ten divisions are not ten people, so the number of people is n.
  compare <- function(table, row, items, other) {
    mine <- rowMeans(error$model[, items, drop = FALSE]^2)
    theirs <- rowMeans(error[[other]][, items, drop = FALSE]^2)
    gap <- mine - theirs
    wide <- spread_n(gap)
    t <- if (is.na(wide) || wide < 1e-10 * mean(theirs)) NA_real_ else mean(gap) / (wide / sqrt(n))
    put(table, row, loss = mean(mine), loss_other = mean(theirs), gap = mean(gap), t = t, p = 2 * pt(-abs(t), n - 1))
  }
  for (other in c("average", "lines")) {
    if (anyNA(error[[other]])) {
      note("predict_no_lines")
      next
    }
    for (l in m$explained) compare(paste0("pls_cvpat_", other), l, m$items[[l]], other)
    compare(paste0("pls_cvpat_", other), "overall", to, other)
    for (v in to) compare(paste0("pls_cvpat_items_", other), v, v, other)
  }

  # For the page: what was predicted for each person, as the average of the ten times.
  given <- long(by_model) * rep(size[to], each = nrow(answers)) + rep(center[to], each = nrow(answers))
  describe_columns("pls_predict_items_left_seen", error$model)
  describe_columns("pls_predict_items_seen", given)
  describe_columns("pls_predict_axes_left_seen", axis_error)
  describe_columns("pls_predict_axes_seen", long(guess))
  if (n * p <= MOST_ANSWERS) {
    people <- paste0("row", rownames(X))
    average <- function(M) rowsum(M, rep(seq_len(n), PREDICT_TIMES), reorder = FALSE) / PREDICT_TIMES
    put_grid("pls_predict_items", average(given), rows = people)
    put_grid("pls_predict_items_left", average(error$model), rows = people)
    put_grid("pls_predict_axes_given", average(long(guess)), rows = people)
    put_grid("pls_predict_axes_left", average(axis_error), rows = people)
  }
  for (v in to) pls_spread(error$model[, v], v, "full/pls_predict_items_spread")
  for (l in m$explained) pls_spread(axis_error[, l], l, "full/pls_predict_axes_spread")
  put_full("pls_settings", "predict_parts", value = PREDICT_PARTS)
  put_full("pls_settings", "predict_times", value = PREDICT_TIMES)
}
