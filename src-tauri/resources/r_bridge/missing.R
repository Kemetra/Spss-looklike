# Thesis Studio: a regression with missing answers. Read by analyze_data.R after models.R, and uses
# the helpers of both.
#
# Multiple imputation by chained equations: every gap is filled many times, each time from the other
# columns and with the right amount of chance, every filled copy is analysed, and the answers are
# combined. Nothing is written back to the person's data. Written from the published formulas:
# regressions with drawn coefficients (Rubin 1987; van Buuren 2018), Rubin's rules with the degrees of
# freedom of Barnard and Rubin (1999), the joint test of Li, Raghunathan and Rubin (1991) with those of
# Reiter (2007), pooled R squared by Harel (2009), and the test of Little (1988).
#
# Amounts are filled from the regression itself and not with the answers of similar people: in our
# simulations that was closer to the truth when the gaps depend strongly on the result.

IMPUTE_SEED <- 20251225L
ROUNDS <- 10L
# The usual advice, as many copies as the percentage of incomplete people (White and others, 2011), is
# the least number. In a test with 40 copies p was between .025 and .101 from one seed to another, and
# with 200 between .043 and .066. More people need more time and have smaller errors to begin with.
copies_for <- function(share, n) {
  if (n > 20000L) return(20L)
  max(ceiling(100 * share), if (n <= 2000L) 200L else if (n <= 10000L) 100L else 50L)
}
MIN_ANSWERED <- 20L

# X has a constant and standardised columns, so one small ridge fits all of them.
impute_amount <- function(y, X, gap) {
  Xo <- X[!gap, , drop = FALSE]
  S <- crossprod(Xo)
  R <- chol(S + diag(1e-6 * nrow(Xo), ncol(X)))
  b <- backsolve(R, backsolve(R, crossprod(Xo, y[!gap]), transpose = TRUE))
  df <- max(nrow(Xo) - ncol(X), 1)
  sigma <- sqrt(sum((y[!gap] - Xo %*% b)^2) / rchisq(1L, df))
  drawn <- b + backsolve(R, rnorm(ncol(X))) * sigma
  as.vector(X[gap, , drop = FALSE] %*% drawn) + rnorm(sum(gap)) * sigma
}

# Logistic regression for two or more categories. A weak pull towards zero keeps the numbers finite
# when a column separates the categories completely.
impute_category <- function(y, X, gap) {
  levels <- sort(unique(y[!gap]))
  k <- length(levels) - 1L
  Xo <- X[!gap, , drop = FALSE]
  Y <- vapply(levels[-1L], function(l) as.numeric(y[!gap] == l), numeric(nrow(Xo)))
  p <- ncol(X)
  pull <- rep(c(1e-4, rep(1 / 6.25, p - 1L)), k)
  chances <- function(X, B) {
    e <- cbind(0, X %*% B)
    e <- exp(e - do.call(pmax, as.data.frame(e)))
    e / rowSums(e)
  }
  B <- matrix(0, p, k)
  for (step in seq_len(50L)) {
    P <- chances(Xo, B)[, -1L, drop = FALSE]
    g <- as.vector(crossprod(Xo, Y - P)) - pull * as.vector(B)
    H <- matrix(0, p * k, p * k)
    for (i in seq_len(k)) for (j in seq_len(i)) {
      w <- P[, i] * ((i == j) - P[, j])
      at <- list((i - 1L) * p + seq_len(p), (j - 1L) * p + seq_len(p))
      H[at[[1L]], at[[2L]]] <- crossprod(Xo, Xo * w)
      H[at[[2L]], at[[1L]]] <- t(H[at[[1L]], at[[2L]]])
    }
    R <- chol(H + diag(pull, p * k))
    move <- backsolve(R, backsolve(R, g, transpose = TRUE))
    B <- B + move / max(1, max(abs(move)) / 2)
    if (max(abs(move)) < 1e-6) break
  }
  B <- B + backsolve(R, rnorm(p * k))
  P <- chances(X[gap, , drop = FALSE], B)
  u <- runif(sum(gap))
  below <- t(apply(P, 1L, cumsum))[, seq_len(k), drop = FALSE]
  levels[1L + rowSums(u > below)]
}

# One filled copy of the data.
fill_once <- function(data, gaps, categories) {
  keys <- names(data)
  todo <- keys[colSums(gaps) > 0L]
  todo <- todo[order(colSums(gaps)[todo])]
  for (v in todo) {
    seen <- data[[v]][!gaps[, v]]
    data[[v]][gaps[, v]] <- seen[sample.int(length(seen), sum(gaps[, v]), replace = TRUE)]
  }
  coded <- function(v) {
    x <- data[[v]]
    X <- if (v %in% categories) vapply(category_levels[[v]][-1L], function(l) as.numeric(x == l), numeric(length(x))) else matrix(x)
    X <- sweep(X, 2L, colMeans(X))
    size <- sqrt(colMeans(X^2))
    sweep(X, 2L, ifelse(size > 1e-12, size, 1), "/")
  }
  category_levels <- lapply(setNames(intersect(categories, keys), intersect(categories, keys)), function(v) sort(unique(data[[v]])))
  parts <- lapply(setNames(keys, keys), coded)
  for (round in seq_len(ROUNDS)) {
    for (v in todo) {
      X <- cbind(1, do.call(cbind, unname(parts[keys != v])))
      gap <- gaps[, v]
      data[[v]][gap] <- if (v %in% categories) impute_category(data[[v]], X, gap) else impute_amount(data[[v]], X, gap)
      parts[[v]] <- coded(v)
    }
  }
  data
}

# Rubin's rules. `b` has one row for each copy; `V` is a list of covariances.
combine <- function(b, V, df_full) {
  m <- nrow(b)
  mean_b <- colMeans(b)
  within <- Reduce(`+`, V) / m
  between <- var(b)
  total <- within + (1 + 1 / m) * between
  extra <- (1 + 1 / m) * diag(between)
  lambda <- extra / diag(total)
  from_copies <- (m - 1) / pmax(lambda, 1e-12)^2
  from_people <- (df_full + 1) / (df_full + 3) * df_full * (1 - lambda)
  df <- from_copies * from_people / (from_copies + from_people)
  r <- extra / diag(within)
  list(b = mean_b, V = total, within = within, between = between, df = df, df_full = df_full, m = m, lost = (r + 2 / (df + 3)) / (r + 1))
}

# Whether all the named coefficients are zero, over all the copies.
combined_test <- function(pool, terms) {
  k <- length(terms)
  m <- pool$m
  W <- pool$within[terms, terms, drop = FALSE]
  r <- (1 + 1 / m) * sum(diag(solve(W, pool$between[terms, terms, drop = FALSE], tol = 1e-30))) / k
  b <- pool$b[terms]
  f <- sum(b * solve(W, b, tol = 1e-30)) / (k * (1 + r))
  t <- k * (m - 1)
  full <- pool$df_full * (pool$df_full + 1) / (pool$df_full + 3)
  a <- r * t / (t - 2)
  z <- full - 4 * (1 + a)
  w <- full - 2 * (1 + a)
  # Undefined for very few people with many gaps; the smallest degrees of freedom are then kept.
  df2 <- if (z <= 0 || t <= 4) min(pool$df) else 4 + 1 / (1 / z + a^2 / (t - 4) * (
    w / ((1 + a)^2 * z) + 8 * w / ((1 + a) * z^2) + 4 / ((1 + a) * z) + 4 / (z * w) + 16 * w / z^3 + 8 / z^2))
  list(f = f, df1 = k, df2 = df2, p = pf(f, k, df2, lower.tail = FALSE))
}

# Means and covariances of incomplete columns by maximum likelihood (the EM algorithm).
estimate_moments <- function(M, patterns) {
  n <- nrow(M)
  mu <- colMeans(M, na.rm = TRUE)
  S <- diag(apply(M, 2L, var, na.rm = TRUE), ncol(M))
  for (step in seq_len(5000L)) {
    filled <- M
    left <- matrix(0, ncol(M), ncol(M))
    for (g in patterns) {
      o <- g$seen
      if (all(o)) next
      B <- solve(S[o, o, drop = FALSE], S[o, !o, drop = FALSE], tol = 1e-30)
      filled[g$rows, !o] <- rep(mu[!o], each = length(g$rows)) + sweep(M[g$rows, o, drop = FALSE], 2L, mu[o]) %*% B
      left[!o, !o] <- left[!o, !o] + length(g$rows) * (S[!o, !o] - crossprod(S[o, !o, drop = FALSE], B))
    }
    new_mu <- colMeans(filled)
    new_S <- (crossprod(sweep(filled, 2L, new_mu)) + left) / n
    moved <- max(abs(new_mu - mu) / sqrt(diag(new_S)), abs(new_S - S) / sqrt(tcrossprod(diag(new_S))))
    mu <- new_mu
    S <- new_S
    if (moved < 1e-9) break
  }
  list(mean = mu, S = S)
}

# Little's test: do the averages differ between people with different gaps?
little_test <- function(M) {
  M <- M[rowSums(!is.na(M)) > 0L, , drop = FALSE]
  M <- scale(M)
  seen <- !is.na(M)
  rows <- split(seq_len(nrow(M)), apply(seen, 1L, function(s) paste(which(s), collapse = " ")))
  patterns <- lapply(unname(rows), function(r) list(rows = r, seen = seen[r[[1L]], ]))
  if (length(patterns) < 2L) return(NULL)
  tryCatch({
    m <- estimate_moments(M, patterns)
    S <- m$S * nrow(M) / (nrow(M) - 1)
    chi2 <- sum(vapply(patterns, function(g) {
      o <- g$seen
      d <- colMeans(M[g$rows, o, drop = FALSE]) - m$mean[o]
      length(g$rows) * sum(d * solve(S[o, o, drop = FALSE], d, tol = 1e-30))
    }, 0))
    df <- sum(vapply(patterns, function(g) sum(g$seen), 0)) - ncol(M)
    if (df < 1) NULL else list(chi2 = chi2, df = df, p = pchisq(chi2, df, lower.tail = FALSE), patterns = length(patterns))
  }, error = function(e) NULL)
}

missing_answers <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  helpers <- opts$others
  keys <- c(yv, xs, helpers)
  data <- data[keys]
  asked <- rowSums(!is.na(data)) > 0L
  if (!all(asked)) note("excluded_rows", sum(!asked))
  data <- data[asked, , drop = FALSE]
  n <- nrow(data)
  put("_n", "used", value = n)
  gaps <- is.na(as.matrix(data))
  if (!any(gaps)) fail("nothing_missing")
  complete <- !apply(gaps, 1L, any)
  in_model <- !apply(gaps[, c(yv, xs), drop = FALSE], 1L, any)
  for (v in keys) {
    seen <- data[[v]][!gaps[, v]]
    if (length(seen) < MIN_ANSWERED) fail("too_few_answers", v)
    if (is_constant(seen)) fail("constant_column", v)
    if (v %in% opts$categorical && length(unique(seen)) > 20L) fail("too_many_groups", v)
    if (mean(gaps[, v]) > 0.5) note("mostly_missing", v)
  }
  for (v in keys) put("missing_columns", v, answered = sum(!gaps[, v]), gone = sum(gaps[, v]), gone_percent = 100 * mean(gaps[, v]))
  put("missing_people", "complete", n = sum(in_model), percent = 100 * mean(in_model))
  put("missing_people", "incomplete", n = sum(!in_model), percent = 100 * mean(!in_model))

  amounts <- setdiff(keys, opts$categorical)
  if (length(amounts) > 1L && any(gaps[, amounts])) {
    little <- little_test(as.matrix(data[amounts]))
    if (!is.null(little)) do.call(put, c(list("little", "little"), little))
  }

  model <- function(d) fit_ols(d[[yv]], do.call(cbind, lapply(xs, function(v) code_silently(d[[v]], v, all_levels[[v]]))))
  all_levels <- lapply(setNames(xs, xs), function(v) sort(unique(data[[v]][!gaps[, v]])))
  for (v in intersect(xs, opts$categorical)) note("reference_group", level_ref(v, all_levels[[v]][[1L]]))
  if (length(unique(data[[yv]][!gaps[, yv]])) == 2L) fail("result_with_two_values", yv)

  m <- copies_for(mean(!complete), n)
  set.seed(IMPUTE_SEED)
  copies <- lapply(seq_len(m), function(i) fill_once(data, gaps, opts$categorical))
  note("copies", m)
  note("impute_seed", IMPUTE_SEED)
  fits <- lapply(copies, model)
  b <- do.call(rbind, lapply(fits, `[[`, "b"))
  pool <- combine(b, lapply(fits, `[[`, "V"), fits[[1L]]$df)

  r <- mean(atanh(sqrt(vapply(fits, `[[`, 0, "r2"))))
  slopes <- colnames(b)[-1L]
  do.call(put, c(list("missing_model", "filled", n = n, r2 = tanh(r)^2), combined_test(pool, slopes)))
  # What leaving the incomplete people out would have said. It can be impossible with few of them.
  whole <- data[in_model, , drop = FALSE]
  usable <- nrow(whole) > length(slopes) + 1L && all(vapply(xs, function(v) length(unique(whole[[v]])) == length(all_levels[[v]]) || !v %in% opts$categorical && !is_constant(whole[[v]]), NA))
  plain <- if (usable) model(whole)
  if (is.null(plain)) {
    note("no_complete_model")
  } else {
    all <- wald(plain, slopes)
    put("missing_model", "left_out", n = plain$n, r2 = plain$r2, f = all$f, df1 = all$df1, df2 = all$df2, p = all$p)
  }
  se <- sqrt(diag(pool$V))
  for (i in seq_along(pool$b)) {
    term <- names(pool$b)[[i]]
    t <- pool$b[[i]] / se[[i]]
    half <- qt(ENDS[[2L]], pool$df[[i]]) * se[[i]]
    put("missing_coefficients", term, b = pool$b[[i]], se = se[[i]], t = t, df = pool$df[[i]], p = 2 * pt(-abs(t), pool$df[[i]]),
      ci_low = pool$b[[i]] - half, ci_high = pool$b[[i]] + half, lost = 100 * pool$lost[[i]])
  }
  if (!is.null(plain)) for (term in names(plain$b)) {
    e <- estimate(plain, setNames(1, term))
    put("missing_left_out", term, b = e$b, se = e$se, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high)
  }
  for (v in intersect(amounts, keys[colSums(gaps) > 0L])) {
    put("missing_filled", v, mean_seen = mean(data[[v]], na.rm = TRUE), mean_filled = mean(vapply(copies, function(d) mean(d[[v]][gaps[, v]]), 0)))
  }
  if (n < 50 + 8 * length(slopes)) note("few_rows_per_predictor", 50 + 8 * length(slopes))
}

# As code_column() in models.R, with the groups of all the copies and without a note for each copy.
code_silently <- function(x, key, levels) {
  if (!key %in% opts$categorical) return(matrix(x, dimnames = list(NULL, key)))
  matrix(vapply(levels[-1L], function(l) as.numeric(x == l), numeric(length(x))), nrow = length(x), dimnames = list(NULL, level_ref(key, levels[-1L])))
}
