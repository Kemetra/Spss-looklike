# Thesis Studio: a result with two values, such as passed or did not pass. Read by analyze_data.R
# after models.R, which defines code_column() and the warnings.
#
# Ordinary binary logistic regression by maximum likelihood (Newton's method), written from the
# published formulas. Odds ratios are what a thesis reports; the chances are what people understand,
# so both are given.

LOGIT_STEPS <- 25L
HL_GROUPS <- 10L

# NULL when the estimates keep growing: some factor tells the two answers apart completely, and then
# no finite estimate exists. With an answer to find, the steps get small long before the limit.
fit_logit <- function(y, X) {
  D <- cbind(constant = 1, X)
  # Columns can differ in size by many orders, which would spoil the matrix below.
  size <- pmax(sqrt(colMeans(D^2)), 1e-300)
  Z <- sweep(D, 2L, size, "/")
  b <- numeric(ncol(Z))
  for (i in seq_len(LOGIT_STEPS)) {
    p <- plogis(drop(Z %*% b))
    root <- tryCatch(chol(crossprod(Z * sqrt(p * (1 - p)))), error = function(e) NULL)
    if (is.null(root)) return(NULL)
    inverse <- chol2inv(root)
    step <- drop(inverse %*% crossprod(Z, y - p))
    if (!all(is.finite(step))) return(NULL)
    # A long first step can overshoot; the likelihood may never fall.
    now <- log_likelihood(y, drop(Z %*% b))
    share <- 1
    while (share > 1e-4 && log_likelihood(y, drop(Z %*% (b + share * step))) < now - 1e-9) share <- share / 2
    b <- b + share * step
    if (share == 1 && max(abs(step)) < 1e-9 * max(1, abs(b))) {
      p <- plogis(drop(Z %*% b))
      V <- chol2inv(chol(crossprod(Z * sqrt(p * (1 - p)))))
      V <- V / tcrossprod(size)
      b <- b / size
      dimnames(V) <- list(colnames(D), colnames(D))
      return(list(b = setNames(b, colnames(D)), V = V, p = p, D = D, X = X, n = length(y),
        logLik = log_likelihood(y, drop(D %*% b))))
    }
  }
  NULL
}

log_likelihood <- function(y, eta) sum(y * plogis(eta, log.p = TRUE) + (1 - y) * plogis(-eta, log.p = TRUE))

# Ten groups of about equal size from the lowest chance to the highest. People with the same values
# stay together, so there can be fewer groups.
hl_groups <- function(p) {
  p <- signif(p, 12L)
  blocks <- table(p)
  size <- floor(length(p) / HL_GROUPS + 0.5)
  group <- integer(length(blocks))
  current <- 1L
  filled <- 0
  for (i in seq_along(blocks)) {
    fits <- filled == 0 || (filled < size && filled + floor(0.5 * blocks[[i]]) <= size)
    if (!fits) {
      current <- current + 1L
      filled <- 0
    }
    group[[i]] <- current
    filled <- filled + blocks[[i]]
  }
  # A last group that is too small joins the one before it.
  if (filled < 0.05 * length(p) && current > 1L) group[group == current] <- current - 1L
  group[match(p, sort(unique(p)))]
}

# How often someone with the event has a higher chance than someone without it, ties counting half.
# The standard error follows DeLong, DeLong and Clarke-Pearson (1988).
put_auc <- function(p, y) {
  p <- signif(p, 12L)
  with <- p[y == 1]
  without <- p[y == 0]
  m <- length(with)
  n <- length(without)
  all <- rank(c(with, without))
  above <- (all[seq_len(m)] - rank(with)) / n
  below <- 1 - (all[m + seq_len(n)] - rank(without)) / m
  auc <- mean(above)
  se <- if (m > 1L && n > 1L) sqrt(var(above) / m + var(below) / n) else NA_real_
  ci <- if (is.finite(se) && auc < 1 && auc > 0) pmin(1, pmax(0, auc + c(-1, 1) * qnorm(ENDS[[2L]]) * se)) else c(NA_real_, NA_real_)
  put("auc", "auc", value = auc, se = se, ci_low = ci[[1L]], ci_high = ci[[2L]])
}

logistic <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  data <- complete_rows(data[c(yv, xs)])
  if (nrow(data) < 3L) fail("too_few_rows")
  values <- sort(unique(data[[yv]]))
  if (length(values) == 1L) fail("constant_column", yv)
  if (length(values) > 2L) fail("two_answers_needed", yv)
  event <- as.numeric(opts$event)
  if (!event %in% values) fail("constant_column", yv)
  y <- as.numeric(data[[yv]] == event)
  other <- values[values != event]
  note("event", level_ref(yv, event))
  note("no_event", level_ref(yv, other))
  parts <- lapply(xs, function(v) code_column(data[[v]], v))
  X <- do.call(cbind, parts)
  n <- length(y)
  k <- ncol(X)
  if (n <= k + 1L) fail("too_few_rows")
  rank <- qr(scale(X))
  if (rank$rank < k) fail("overlapping_predictors", colnames(X)[[rank$pivot[[rank$rank + 1L]]]])
  fit <- fit_logit(y, X)
  if (is.null(fit)) {
    stop_at_overlap(X)
    # The first factor that is enough on its own, if there is one.
    alone <- vapply(parts, function(part) is.null(fit_logit(y, part)), NA)
    fail("separated", if (any(alone)) xs[[which(alone)[[1L]]]] else "")
  }

  events <- sum(y)
  null <- log_likelihood(y, rep(qlogis(mean(y)), n))
  chi2 <- 2 * (fit$logLik - null)
  cox <- 1 - exp(-chi2 / n)
  put("logit_counts", level_ref(yv, event), n = events, percent = 100 * events / n)
  put("logit_counts", level_ref(yv, other), n = n - events, percent = 100 * (n - events) / n)
  put("omnibus", "model", chi2 = chi2, df = k, p = pchisq(chi2, k, lower.tail = FALSE))
  put("logit_summary", "model", minus2ll = -2 * fit$logLik, cox_snell = cox, nagelkerke = cox / (1 - exp(2 * null / n)), n = n)

  group <- hl_groups(fit$p)
  g <- max(group)
  if (g > 2L) {
    size <- tabulate(group)
    seen <- drop(rowsum(y, group))
    guessed <- drop(rowsum(fit$p, group))
    hl <- sum((seen - guessed)^2 / (guessed * (1 - guessed / size)))
    put("hosmer", "model", chi2 = hl, df = g - 2L, p = pchisq(hl, g - 2L, lower.tail = FALSE))
    for (i in seq_len(g)) put("hosmer_groups", sprintf("group%d", i), n = size[[i]], observed = seen[[i]], expected_count = guessed[[i]])
  }

  guess <- as.numeric(fit$p >= 0.5)
  row <- function(v, name) {
    hit <- sum(guess == v & y == v)
    put("classification", name, guess_no = sum(guess == 0 & y == v), guess_yes = sum(guess == 1 & y == v), correct_percent = 100 * hit / sum(y == v))
  }
  row(0, level_ref(yv, other))
  row(1, level_ref(yv, event))
  put("classification", "total", guess_no = sum(guess == 0), guess_yes = sum(guess == 1), correct_percent = 100 * mean(guess == y))
  put_auc(fit$p, y)

  se <- sqrt(diag(fit$V))
  put_line <- function(name, column = "") {
    b <- fit$b[[name]]
    half <- qnorm(ENDS[[2L]]) * se[[name]]
    w <- (b / se[[name]])^2
    put("logit_coefficients", if (grepl("=", name, fixed = TRUE)) paste(column, name, sep = "|") else name, b = b, se = se[[name]], wald = w, df = 1, p = pchisq(w, 1, lower.tail = FALSE),
      odds = exp(b), odds_low = if (name == "constant") NA_real_ else exp(b - half), odds_high = if (name == "constant") NA_real_ else exp(b + half))
  }
  for (i in seq_along(xs)) {
    names <- colnames(parts[[i]])
    if (length(names) > 1L) {
      b <- fit$b[names]
      w <- sum(b * solve(fit$V[names, names], b, tol = 1e-30))
      put("logit_coefficients", xs[[i]], b = NA_real_, se = NA_real_, wald = w, df = length(names), p = pchisq(w, length(names), lower.tail = FALSE), odds = NA_real_, odds_low = NA_real_, odds_high = NA_real_)
    }
    for (name in names) put_line(name, xs[[i]])
  }
  put_line("constant")

  # The average chance if everyone had this value of one factor and kept the rest as it is.
  chance <- function(name, columns, value) {
    D <- fit$D
    D[, columns] <- rep(value, each = n)
    p <- plogis(drop(D %*% fit$b))
    slope <- drop(crossprod(D, p * (1 - p))) / n
    spread <- sqrt(sum(slope * drop(fit$V %*% slope)))
    m <- mean(p)
    ci <- plogis(qlogis(m) + c(-1, 1) * qnorm(ENDS[[2L]]) * spread / (m * (1 - m)))
    put("chances", name, at_value = if (length(columns) == 1L && !xs[[i]] %in% opts$categorical) value else NA_real_,
      chance_percent = 100 * m, low_percent = 100 * ci[[1L]], high_percent = 100 * ci[[2L]])
  }
  for (i in seq_along(xs)) {
    v <- xs[[i]]
    names <- colnames(parts[[i]])
    if (v %in% opts$categorical || two_values(data[[v]])) {
      levels <- sort(unique(data[[v]]))
      for (j in seq_along(levels)) {
        value <- if (v %in% opts$categorical) as.numeric(seq_along(names) == j - 1L) else levels[[j]]
        chance(paste(v, level_ref(v, levels[[j]]), sep = "|"), names, value)
      }
    } else {
      for (q in c(0.16, 0.84)) chance(paste0(v, "|", if (q < 0.5) "p16" else "p84"), names, quantile(data[[v]], q, type = 6, names = FALSE))
    }
  }

  # About ten people with the rarer answer for each factor, a common rule of thumb.
  if (min(events, n - events) < 10 * k) note("few_events", 10 * k)
  warn_about_overlap(X)
  errors <- se[-1L]
  leverage <- fit$p * (1 - fit$p) * rowSums((fit$D %*% fit$V) * fit$D)
  moves <- (fit$D %*% fit$V * ((y - fit$p) / pmax(1 - leverage, 1e-8)))[, -1L, drop = FALSE] / rep(errors, each = n)
  now <- list(b = fit$b[-1L], p = 2 * pnorm(-abs(fit$b[-1L] / errors)))
  person <- function() warn_about_one_person(X, now, moves, function(i) {
    others <- fit_logit(y[-i], X[-i, , drop = FALSE])
    if (is.null(others)) return(NULL)
    e <- sqrt(diag(others$V))[-1L]
    list(b = others$b[-1L], se = e, p = 2 * pnorm(-abs(others$b[-1L] / e)), chance = plogis((2 * y[[i]] - 1) * sum(fit$D[i, ] * others$b)))
  }, answer = function(i, keep) !is.null(fit_logit(y[-i], X[-i, keep, drop = FALSE])))
  looked_at(person = person(), bends = warn_about_curves(X, function(X, rows) fit_logit(y[rows], X)$logLik))
}
