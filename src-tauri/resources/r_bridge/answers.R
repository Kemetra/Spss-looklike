# Thesis Studio: a result with three answers or more. Read by analyze_data.R after estimates.R.
#
# Ordered answers (low, middle, high): the cumulative logit model with proportional odds
# (McCullagh, 1980), and Brant's (1990) test of its main assumption. Answers without an order: the
# multinomial logit model, each answer against one of them. Both by maximum likelihood, written from
# the published formulas.

MOST_ANSWERS <- 10L

# y holds the places of the answers from the lowest, 1 to k. b first holds the k - 1 limits.
fit_ordered <- function(y, k, f) {
  n <- length(y)
  q <- ncol(f$Z)
  limits <- seq_len(k - 1L)
  above <- matrix(0, n, k - 1L + q)
  below <- above
  above[, k - 1L + seq_len(q)] <- below[, k - 1L + seq_len(q)] <- -f$Z
  has_above <- y < k
  has_below <- y > 1L
  above[cbind(which(has_above), y[has_above])] <- 1
  below[cbind(which(has_below), y[has_below] - 1L)] <- 1
  look <- function(b) {
    if (is.unsorted(b[limits], strictly = TRUE)) return(list(value = -Inf))
    u <- ifelse(has_above, drop(above %*% b), Inf)
    l <- ifelse(has_below, drop(below %*% b), -Inf)
    # From the side where the numbers are small, or the difference loses its digits.
    p <- ifelse(l > 0, plogis(l, lower.tail = FALSE) - plogis(u, lower.tail = FALSE), plogis(u) - plogis(l))
    if (any(p <= 0)) return(list(value = -Inf))
    du <- dlogis(u)
    dl <- dlogis(l)
    each <- (du / p) * above - (dl / p) * below
    bend <- function(x, d) ifelse(is.finite(x), d * (1 - 2 * plogis(x)), 0) / p
    list(value = sum(log(p)), slope = colSums(each),
      information = crossprod(each) - crossprod(above, bend(u, du) * above) + crossprod(below, bend(l, dl) * below))
  }
  counts <- tabulate(y, k)
  # Without somebody, an answer can be gone. Then it is no model of these answers.
  if (any(counts == 0L)) return(NULL)
  fit <- climb(c(qlogis(cumsum(counts)[limits] / n), numeric(q)), look)
  if (is.null(fit)) return(NULL)
  # Back from the standardised columns.
  A <- diag(k - 1L + q)
  A[limits, k - 1L + seq_len(q)] <- rep(f$middle / f$size, each = k - 1L)
  diag(A)[k - 1L + seq_len(q)] <- 1 / f$size
  names <- c(paste0("limit", limits), colnames(f$X))
  # Errors from the expected information, as in SPSS. R's polr uses the observed one.
  information <- matrix(0, k - 1L + q, k - 1L + q)
  eta <- drop(f$Z %*% fit$b[-limits])
  for (j in seq_len(k)) {
    u <- if (j < k) fit$b[[j]] - eta else rep(Inf, n)
    l <- if (j > 1L) fit$b[[j - 1L]] - eta else rep(-Inf, n)
    p <- ifelse(l > 0, plogis(l, lower.tail = FALSE) - plogis(u, lower.tail = FALSE), plogis(u) - plogis(l))
    each <- cbind(matrix(0, n, k - 1L), (dlogis(l) - dlogis(u)) * f$Z)
    if (j < k) each[, j] <- dlogis(u)
    if (j > 1L) each[, j - 1L] <- -dlogis(l)
    # An answer that is all but impossible for someone says nothing.
    information <- information + crossprod(each / sqrt(pmax(p, 1e-300)))
  }
  root <- tryCatch(chol(information), error = function(e) NULL)
  if (is.null(root)) return(NULL)
  V <- A %*% chol2inv(root) %*% t(A)
  dimnames(V) <- list(names, names)
  list(b = setNames(drop(A %*% fit$b), names), V = V, value = fit$value)
}

# What each person adds to the slope of the likelihood, for the limits and the coefficients.
slopes_ordered <- function(y, k, X, b) {
  eta <- drop(X %*% b[colnames(X)])
  u <- ifelse(y < k, b[pmin(y, k - 1L)] - eta, Inf)
  l <- ifelse(y > 1L, b[pmax(y - 1L, 1L)] - eta, -Inf)
  p <- pmax(ifelse(l > 0, plogis(l, lower.tail = FALSE) - plogis(u, lower.tail = FALSE), plogis(u) - plogis(l)), 1e-300)
  limits <- outer(y, seq_len(k - 1L), "==") * dlogis(u) - outer(y - 1L, seq_len(k - 1L), "==") * dlogis(l)
  cbind(limits, X * (dlogis(l) - dlogis(u))) / p
}

chances_ordered <- function(fit, X, k) {
  reach <- cbind(0, matrix(vapply(seq_len(k - 1L), function(j) plogis(fit$b[[j]] - drop(X %*% fit$b[colnames(X)])), numeric(nrow(X))), nrow(X)), 1)
  reach[, -1L, drop = FALSE] - reach[, -(k + 1L), drop = FALSE]
}

# b holds, for each answer but the first, a constant and the coefficients.
fit_unordered <- function(y, k, f) {
  D <- cbind(1, f$Z)
  q <- ncol(D)
  Y <- outer(y, 2:k, "==") + 0
  at <- function(j) (j - 1L) * q + seq_len(q)
  look <- function(b) {
    eta <- D %*% matrix(b, q)
    top <- pmax(0, do.call(pmax, as.data.frame(eta)))
    whole <- top + log(exp(-top) + rowSums(exp(eta - top)))
    P <- exp(eta - whole)
    information <- matrix(0, length(b), length(b))
    for (i in seq_len(k - 1L)) for (j in seq_len(i)) {
      block <- crossprod(D, D * (P[, i] * ((i == j) - P[, j])))
      information[at(i), at(j)] <- block
      information[at(j), at(i)] <- t(block)
    }
    list(value = sum(Y * eta) - sum(whole), slope = c(crossprod(D, Y - P)), information = information)
  }
  counts <- tabulate(y, k)
  if (any(counts == 0L)) return(NULL)
  start <- numeric(q * (k - 1L))
  start[(seq_len(k - 1L) - 1L) * q + 1L] <- log(counts[-1L] / counts[[1L]])
  fit <- climb(start, look)
  if (is.null(fit)) return(NULL)
  one <- diag(c(1, 1 / f$size))
  one[1L, -1L] <- -f$middle / f$size
  A <- kronecker(diag(k - 1L), one)
  list(b = matrix(drop(A %*% fit$b), q, dimnames = list(c("constant", colnames(f$X)), NULL)), V = A %*% fit$V %*% t(A), value = fit$value, at = at)
}

chances_unordered <- function(fit, X) {
  eta <- cbind(0, cbind(1, X) %*% fit$b)
  eta <- exp(eta - do.call(pmax, as.data.frame(eta)))
  eta / rowSums(eta)
}

# Is one slope enough for every limit between the answers? Each limit gets a two-answer model of its
# own, and the slopes are compared (Brant, 1990). NULL when some limit has no such model.
brant <- function(y, k, f) {
  D <- cbind(1, f$Z)
  q <- ncol(D)
  fits <- lapply(seq_len(k - 1L), function(j) {
    above <- as.numeric(y > j)
    fit <- climb(c(qlogis(mean(above)), numeric(q - 1L)), function(b) {
      eta <- drop(D %*% b)
      p <- plogis(eta)
      list(value = sum(above * plogis(eta, log.p = TRUE) + (1 - above) * plogis(-eta, log.p = TRUE)),
        slope = drop(crossprod(D, above - p)), information = crossprod(D * sqrt(p * (1 - p))))
    })
    if (is.null(fit)) NULL else c(fit, list(p = plogis(drop(D %*% fit$b))))
  })
  if (any(vapply(fits, is.null, NA))) return(NULL)
  b <- unlist(lapply(fits, function(m) m$b[-1L]))
  V <- matrix(0, length(b), length(b))
  at <- function(j) (j - 1L) * (q - 1L) + seq_len(q - 1L)
  for (i in seq_len(k - 1L)) for (j in seq_len(i)) {
    # Whoever is above the higher limit (i) is also above the lower one (j).
    both <- crossprod(D, D * (fits[[i]]$p * (1 - fits[[j]]$p)))
    block <- (fits[[i]]$V %*% both %*% fits[[j]]$V)[-1L, -1L, drop = FALSE]
    V[at(i), at(j)] <- block
    V[at(j), at(i)] <- t(block)
  }
  function(columns) {
    m <- length(columns)
    C <- matrix(0, (k - 2L) * m, length(b))
    for (j in seq_len(k - 2L)) for (c in seq_len(m)) {
      C[(j - 1L) * m + c, at(1L)[[columns[[c]]]]] <- 1
      C[(j - 1L) * m + c, at(j + 1L)[[columns[[c]]]]] <- -1
    }
    gap <- drop(C %*% b)
    chi2 <- tryCatch(sum(gap * solve(C %*% V %*% t(C), gap, tol = 1e-30)), error = function(e) NA_real_)
    # The sum can fall below zero when the limits are estimated from very few people.
    if (is.finite(chi2) && chi2 < 0) chi2 <- NA_real_
    c(chi2 = chi2, df = nrow(C), p = pchisq(chi2, nrow(C), lower.tail = FALSE))
  }
}

many_answers <- function(data) {
  yv <- opts$outcome
  data <- complete_rows(data[c(yv, opts$predictors)])
  if (nrow(data) < 3L) fail("too_few_rows")
  ordered <- opts$task == "ordered"
  # From the lowest to the highest; without an order, the answer to compare with comes first.
  levels <- as.numeric(opts$order)
  levels <- levels[levels %in% data[[yv]]]
  k <- length(levels)
  if (k < 3L) fail("few_answers_left", yv)
  if (k > MOST_ANSWERS) fail("too_many_answers", yv)
  if (!as.numeric(opts$order[[1L]]) %in% levels) fail("nobody_to_compare", yv)
  refs <- vapply(levels, function(l) level_ref(yv, l), "")
  y <- match(data[[yv]], levels)
  f <- read_factors(data, opts$predictors)
  n <- length(y)
  counts <- tabulate(y, k)
  fits <- function(g) if (ordered) fit_ordered(y, k, g) else fit_unordered(y, k, g)
  fit <- fits(f)
  if (is.null(fit)) name_of_separation(f, fits)

  for (j in seq_len(k)) put("answer_counts", refs[[j]], n = counts[[j]], percent = 100 * counts[[j]] / n)
  null <- sum(counts * log(counts / n))
  chi2 <- 2 * (fit$value - null)
  df <- ncol(f$X) * if (ordered) 1L else k - 1L
  put("answer_model", "model", chi2 = chi2, df = df, p = pchisq(chi2, df, lower.tail = FALSE))
  cox <- 1 - exp(-chi2 / n)
  put("answer_fit", "model", minus2ll = -2 * fit$value, cox_snell = cox, nagelkerke = cox / (1 - exp(2 * null / n)), mcfadden = 1 - fit$value / null, n = n)

  # What is lost when one factor is left out.
  for (i in seq_along(f$names)) {
    rest <- without_factor(f, i)
    without <- if (is.null(rest)) null else fits(rest)$value
    if (is.null(without)) next
    lost <- max(0, 2 * (fit$value - without))
    d <- ncol(f$parts[[i]]) * if (ordered) 1L else k - 1L
    put("answer_factors", f$names[[i]], chi2 = lost, df = d, p = pchisq(lost, d, lower.tail = FALSE))
  }

  if (ordered) {
    put_estimates("ordered_coefficients", f, fit$b, fit$V, c("odds", "odds_low", "odds_high"))
    for (j in seq_len(k - 1L)) {
      name <- paste0("limit", j)
      put("answer_limits", paste(refs[[j]], refs[[j + 1L]], sep = "|"), b = fit$b[[name]], se = sqrt(fit$V[name, name]))
    }
    same <- brant(y, k, f)
    if (is.null(same)) {
      note("no_brant")
    } else {
      put_same <- function(row, columns) do.call(put, c(list("same_slopes", row), as.list(same(columns))))
      put_same("total", seq_len(ncol(f$X)))
      if (length(f$names) > 1L) for (v in f$names) put_same(v, match(colnames(f$parts[[v]]), colnames(f$X)))
    }
  } else {
    note("compared_with", refs[[1L]])
    for (j in seq_len(k - 1L)) {
      names <- rownames(fit$b)
      V <- fit$V[fit$at(j), fit$at(j)]
      for (v in c(f$names, "constant")) for (name in if (v == "constant") v else colnames(f$parts[[v]])) {
        i <- match(name, names)
        b <- fit$b[[i, j]]
        se <- sqrt(V[i, i])
        w <- (b / se)^2
        half <- if (v == "constant") NA_real_ else qnorm(ENDS[[2L]]) * se
        row <- if (grepl("=", name, fixed = TRUE)) paste(v, name, sep = "|") else name
        put("unordered_coefficients", paste(refs[[j + 1L]], row, sep = "|"), b = b, se = se, wald = w, df = 1, p = pchisq(w, 1, lower.tail = FALSE),
          odds = exp(b), odds_low = exp(b - half), odds_high = exp(b + half))
      }
    }
  }

  # The average chance of each answer if everyone had this value and kept the rest as it is.
  chances <- function(X) if (ordered) chances_ordered(fit, X, k) else chances_unordered(fit, X)
  for (s in scenes(data, f)) {
    each <- 100 * colMeans(chances(imagine(f$X, s)))
    do.call(put, c(list("answer_chances", s$row, at_value = s$at), setNames(as.list(each), paste("percent", refs, sep = "|"))))
  }
  guess <- max.col(signif(chances(f$X), 12L), ties.method = "first")
  put("answer_guesses", "model", right_percent = 100 * mean(guess == y), common_percent = 100 * max(counts) / n)

  if (min(counts) < 10 * ncol(f$X)) note("few_in_answer", refs[[which.min(counts)]])
  warn_about_overlap(f$X)

  again <- function(g, rows) if (ordered) fit_ordered(y[rows], k, g) else fit_unordered(y[rows], k, g)
  # The only one with some answer: without them it would be another model.
  only <- function(i) counts[[y[[i]]]] == 1L
  person <- function() if (ordered) {
    check_people(f, fit, slopes_ordered(y, k, f$X, fit$b) %*% fit$V, function(g, rows) if (only(-rows)) list(b = fit$b * NA, V = fit$V * NA) else again(g, rows), function(m, i) {
      each <- cumsum(chances_ordered(m, f$X[i, , drop = FALSE], k))
      2 * min(each[[y[[i]]]], 1 - (if (y[[i]] > 1L) each[[y[[i]] - 1L]] else 0))
    })
  } else {
    names <- colnames(f$X)
    tests <- function(m) {
      b <- t(m$b[names, , drop = FALSE])
      se <- t(matrix(sqrt(diag(m$V)), nrow(m$b))[-1L, , drop = FALSE])
      dimnames(se) <- dimnames(b)
      list(b = b, se = se, p = 2 * pnorm(-abs(b / se)))
    }
    now <- tests(fit)
    missed <- outer(y, 2:k, "==") - chances_unordered(fit, f$X)[, -1L]
    pull <- do.call(cbind, lapply(seq_len(k - 1L), function(j) cbind(1, f$X) * missed[, j])) %*% fit$V
    # Of the several numbers of a factor, the one that moves most.
    moves <- vapply(names, function(v) {
      each <- lapply(seq_len(k - 1L), function(j) abs(pull[, fit$at(j)[[match(v, names) + 1L]]]) / now$se[[j, v]])
      do.call(pmax, each)
    }, numeric(n))
    warn_about_one_person(f$X, now, moves, function(i) {
      if (only(i)) return(list(b = now$b * NA, se = now$se, p = now$p))
      others <- again(in_one(f$X[-i, , drop = FALSE]), -i)
      if (!is.null(others)) c(tests(others), chance = chances_unordered(others, f$X[i, , drop = FALSE])[[y[[i]]]])
    }, answer = function(i, keep) !is.null(again(in_one(f$X[-i, keep, drop = FALSE]), -i)))
  }
  looked_at(person = person(), bends = warn_about_curves(f$X, function(X, rows) again(in_one(X), rows)$value, if (ordered) 1L else k - 1L))
}
