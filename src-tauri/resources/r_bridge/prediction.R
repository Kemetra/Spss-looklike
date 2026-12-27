# Thesis Studio: how well does a regression predict people it has not seen? Read by analyze_data.R
# after models.R, which defines code_column(), fit_ols() and the warnings.
#
# Two ways of hiding people. One at a time (leave-one-out) leads: it needs no random draw, so the
# same people always give the same numbers. A tenth at a time (10-fold) is repeated, because its
# answer depends on who is hidden together. Neither refits the regression: with Q the orthonormal
# basis of its columns, the error for a hidden group S is (I - Q_S Q_S')^-1 e_S, exactly.

PREDICTION_SEED <- 20251225L
FOLDS <- 10L
# The luck of the draw fades as the number of people grows.
fold_repeats <- function(n) if (n > 20000L) 5L else 20L
# Below this a hidden person changes the regression too much for the answer to mean anything.
MIN_PEOPLE <- 20L

# Errors of the regression, and of guessing the average, for the hidden people of each fold.
# NULL when a fold holds everyone who has some value, so the rest cannot say anything about it.
fold_errors <- function(y, e, Q, fold) {
  p <- ncol(Q)
  model <- average <- numeric(length(y))
  for (s in split(seq_along(y), fold)) {
    Qs <- Q[s, , drop = FALSE]
    left <- diag(p) - crossprod(Qs)
    if (rcond(left) < 1e-8) return(NULL)
    model[s] <- e[s] + Qs %*% solve(left, crossprod(Qs, e[s]))
    average[s] <- y[s] - mean(y[-s])
  }
  list(model = model, average = average)
}

# R squared compares the errors with those of guessing the average of the people who were not hidden.
accuracy <- function(model, average) {
  c(r2 = 1 - sum(model^2) / sum(average^2), mae = mean(abs(model)), rmse = sqrt(mean(model^2)))
}

# Groups of about equal size, from the lowest value to the highest. Equal values stay together.
groups_of <- function(x, k) {
  counts <- table(x)
  size <- length(x) / k
  group <- integer(length(counts))
  current <- 1L
  filled <- 0
  for (i in seq_along(counts)) {
    group[[i]] <- current
    filled <- filled + counts[[i]]
    if (filled >= size - 0.5) {
      current <- current + 1L
      filled <- 0
    }
  }
  # What is left at the end is too small to stand alone.
  if (filled > 0 && filled < size / 2 && current > 1L) group[group == current] <- current - 1L
  group[match(x, sort(unique(x)))]
}

prediction <- function(data) {
  yv <- opts$outcome
  given <- data[[yv]]
  data <- complete_or_means(data[c(yv, opts$predictors)], opts$categorical)
  if (nrow(data) < 3L) fail("too_few_rows")
  y <- data[[yv]]
  check_quantity(as_answered(y, given), yv)
  for (v in opts$predictors) note("factor", v)
  X <- do.call(cbind, lapply(opts$predictors, function(v) code_column(data[[v]], v)))
  n <- length(y)
  p <- ncol(X) + 1L
  # Every fold must leave people to spare.
  if (n < MIN_PEOPLE || n - ceiling(n / FOLDS) < p + 2L) fail("too_few_to_hide")
  fit <- fit_ols(y, X)
  # Before anything is drawn, so that the order of the rows in the file changes nothing.
  sorted <- do.call(order, unname(c(list(y), lapply(seq_len(ncol(X)), function(j) X[, j]))))
  y <- y[sorted]
  X <- X[sorted, , drop = FALSE]
  model <- lm(y ~ X)
  e <- unname(residuals(model))
  Q <- qr.Q(model$qr)
  h <- rowSums(Q^2)
  if (any(h > 1 - 1e-8)) fail("cannot_hide_person")

  hidden <- e / (1 - h)
  average <- (y - mean(y)) * n / (n - 1)
  put_accuracy <- function(row, a) put("prediction", row, r2 = a[["r2"]], mae = a[["mae"]], rmse = a[["rmse"]])
  put_accuracy("same_people", accuracy(e, y - mean(y)))
  put_accuracy("new_people", accuracy(hidden, average))

  set.seed(PREDICTION_SEED)
  wanted <- fold_repeats(n)
  repeats <- list()
  # A draw that hides everyone who has some value cannot be used, so another one takes its place.
  for (i in seq_len(10L * wanted)) {
    if (length(repeats) == wanted) break
    errors <- fold_errors(y, e, Q, sample(rep_len(seq_len(FOLDS), n)))
    if (!is.null(errors)) repeats[[length(repeats) + 1L]] <- accuracy(errors$model, errors$average)
  }
  if (length(repeats) == wanted) {
    put_accuracy("new_tenths", colMeans(do.call(rbind, repeats)))
    note("fold_repeats", wanted)
    note("fold_seed", PREDICTION_SEED)
  }
  put_accuracy("average_only", accuracy(average, average))

  # The 95% range for one hidden person, calculated from the others, and how often it was right.
  df <- n - p - 1L
  spread <- sqrt(pmax(0, sum(e^2) - e^2 / (1 - h)) / df)
  half <- qt(0.975, df) * spread / sqrt(1 - h)
  put("prediction_range", "one_person", half_width = mean(half), inside = 100 * mean(abs(hidden) <= half))

  group <- groups_of(signif(y - e, 12L), min(FOLDS, n %/% 10L))
  if (max(group) > 1L) {
    for (g in seq_len(max(group))) {
      s <- group == g
      # The middle 80% of so few people would point at single persons.
      wide <- if (sum(s) >= 10L) quantile(y[s], c(0.1, 0.9), type = 6, names = FALSE) else c(NA_real_, NA_real_)
      put("prediction_groups", sprintf("group%d", g), n = sum(s), predicted = mean(y[s] - hidden[s]), actual = mean(y[s]),
        low80 = wide[[1L]], high80 = wide[[2L]])
    }
  }
  warn_about_sample(fit)
}
