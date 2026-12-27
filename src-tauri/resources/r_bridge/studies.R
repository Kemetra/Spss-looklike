# Thesis Studio: the results of several published studies together (meta-analysis). Read by
# analyze_data.R. data.csv holds what the person typed, one row for each study.
#
# Random effects by restricted maximum likelihood, with the interval of Knapp and Hartung (2003), which
# is never made narrower than the usual one.

published_studies <- function(data) {
  effects <- study_effects(data)
  y <- effects$y
  v <- effects$v
  k <- length(y)
  back <- effects$back
  z <- qnorm(ENDS[[2L]])
  put("_n", "used", value = k)
  note("study_kind", opts$kind)
  tau2 <- between_studies(y, v)
  all <- pool(y, v, tau2)
  w <- 1 / (v + tau2)
  for (i in seq_len(k)) {
    row <- paste0("study", i)
    put("meta_studies", row, effect = back(y[[i]]), ci_low = back(y[[i]] - z * sqrt(v[[i]])), ci_high = back(y[[i]] + z * sqrt(v[[i]])), weight = 100 * w[[i]] / sum(w))
  }
  crit <- qt(ENDS[[2L]], k - 1)
  # Where the true effect of a new study of this kind would fall.
  far <- if (k > 2L) crit * sqrt(all$se^2 + tau2) else NA_real_
  put("meta_model", "random", effect = back(all$b), ci_low = back(all$b - crit * all$se), ci_high = back(all$b + crit * all$se),
    t = all$b / all$se, df = k - 1L, p = 2 * pt(-abs(all$b / all$se), k - 1), new_low = back(all$b - far), new_high = back(all$b + far))
  one <- sum(y / v) / sum(1 / v)
  se <- sqrt(1 / sum(1 / v))
  put("meta_common", "common", effect = back(one), ci_low = back(one - z * se), ci_high = back(one + z * se), z = one / se, p = 2 * pnorm(-abs(one / se)))
  q <- sum((y - one)^2 / v)
  put("meta_spread", "between", q = q, df = k - 1L, p = pchisq(q, k - 1, lower.tail = FALSE), i2 = 100 * tau2 / (tau2 + usual_error(v)), tau = sqrt(tau2))
  if (k > 2L) for (i in seq_len(k)) {
    t2 <- between_studies(y[-i], v[-i])
    rest <- pool(y[-i], v[-i], t2)
    half <- qt(ENDS[[2L]], k - 2) * rest$se
    put("meta_without", paste0("study", i), effect = back(rest$b), ci_low = back(rest$b - half), ci_high = back(rest$b + half), p = 2 * pt(-abs(rest$b / rest$se), k - 2),
      i2 = 100 * t2 / (t2 + usual_error(v[-i])))
  }
  # Do small studies say something else than large ones? With few studies the question has no answer.
  # The error of a difference in standard deviations, and of an odds ratio, contains the effect itself.
  # The usual test would then find a link in studies of any size, so it takes the sizes instead.
  size <- effects$size
  if (is.null(size)) size <- list(test = "egger", x = sqrt(v), w = 1 / v)
  if (k >= 10L && !is_constant(size$x)) {
    e <- summary(lm(y ~ size$x, weights = size$w))$coefficients
    put("meta_small", size$test, slope = e[2L, 1L], se = e[2L, 2L], t = e[2L, 3L], df = k - 2L, p = e[2L, 4L])
  }
}

# One number and its variance for each study, on a scale where they can be averaged.
study_effects <- function(data) {
  kind <- opts$kind
  d <- unname(as.list(data))
  same <- identity
  if (kind == "means") {
    df <- d[[3L]] + d[[6L]] - 2
    pooled <- sqrt(((d[[3L]] - 1) * d[[2L]]^2 + (d[[6L]] - 1) * d[[5L]]^2) / df)
    if (any(pooled == 0)) fail("no_spread")
    # Hedges' correction for small studies.
    g <- (d[[1L]] - d[[4L]]) / pooled * exp(lgamma(df / 2) - log(sqrt(df / 2)) - lgamma((df - 1) / 2))
    alone <- 1 / d[[3L]] + 1 / d[[6L]]
    # Pustejovsky and Rodgers (2019).
    return(list(y = g, v = alone + g^2 / (2 * (d[[3L]] + d[[6L]])), back = same, size = list(test = "sizes", x = sqrt(alone), w = 1 / alone)))
  }
  if (kind == "correlations") return(list(y = atanh(d[[1L]]), v = 1 / (d[[2L]] - 3), back = tanh))
  if (kind == "events") {
    cells <- cbind(d[[1L]], d[[2L]] - d[[1L]], d[[3L]], d[[4L]] - d[[3L]])
    # Nobody or everybody in both groups says nothing about the difference.
    empty <- (cells[, 1L] == 0 & cells[, 3L] == 0) | (cells[, 2L] == 0 & cells[, 4L] == 0)
    if (any(empty)) fail("study_says_nothing", paste0("study", which(empty)[[1L]]))
    # Peters and others (2006): one over the number of people, weighted by the events and the rest.
    people <- rowSums(cells)
    events <- cells[, 1L] + cells[, 3L]
    size <- list(test = "peters", x = 1 / people, w = events * (people - events) / people)
    zero <- rowSums(cells == 0) > 0
    if (any(zero)) note("half_added", sum(zero))
    cells[zero, ] <- cells[zero, ] + 0.5
    return(list(y = log(cells[, 1L] * cells[, 4L] / (cells[, 2L] * cells[, 3L])), v = rowSums(1 / cells), back = exp, size = size))
  }
  ratio <- kind == "ratios"
  scale <- if (ratio) log else same
  y <- scale(d[[1L]])
  low <- scale(d[[2L]])
  high <- scale(d[[3L]])
  se <- (high - low) / (2 * qnorm(0.975))
  # The effect sits in the middle of its interval, apart from rounding.
  off <- abs(y - (low + high) / 2) > 0.25 * (high - low) / 2
  for (i in which(off)) note("lopsided_study", paste0("study", i))
  list(y = y, v = se^2, back = if (ratio) exp else same)
}

pool <- function(y, v, tau2) {
  w <- 1 / (v + tau2)
  b <- sum(w * y) / sum(w)
  k <- length(y)
  list(b = b, se = sqrt(max(1, sum(w * (y - b)^2) / (k - 1)) / sum(w)))
}

# The variance between the true effects, by restricted maximum likelihood.
between_studies <- function(y, v) {
  cost <- function(t2) {
    w <- 1 / (v + t2)
    b <- sum(w * y) / sum(w)
    0.5 * (sum(log(v + t2)) + log(sum(w)) + sum(w * (y - b)^2))
  }
  top <- 10 * var(y) + 10 * max(v)
  if (var(y) < 1e-20) return(0)
  grid <- c(0, top * 10^seq(-8, 0, length.out = 60L))
  best <- which.min(vapply(grid, cost, 0))
  around <- c(grid[[max(1L, best - 1L)]], grid[[min(length(grid), best + 1L)]])
  found <- optimize(cost, around, tol = 1e-12 * max(1, around[[2L]]))$minimum
  # Fisher scoring polishes what the search could not tell apart.
  for (step in seq_len(100L)) {
    w <- 1 / (v + found)
    P <- diag(w, length(y)) - tcrossprod(w) / sum(w)
    r <- drop(P %*% y)
    move <- (sum(r^2) - sum(diag(P))) / sum(P^2)
    next_one <- max(0, found + move)
    if (cost(next_one) > cost(found) + 1e-9) break
    done <- abs(next_one - found) < 1e-14 * max(1, found)
    found <- next_one
    if (done) break
  }
  if (cost(0) <= cost(found)) 0 else found
}

# The usual size of the sampling variance (Higgins and Thompson, 2002).
usual_error <- function(v) {
  w <- 1 / v
  (length(v) - 1) * sum(w) / (sum(w)^2 - sum(w^2))
}
