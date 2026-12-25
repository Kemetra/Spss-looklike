# Thesis Studio: two people about one thing, the share of each factor, and turning points.
# Read by analyze_data.R after models.R, whose helpers it uses.
#
# Written from the published formulas:
#   agreement   Edwards (2002); Humberg, Nestler and Back (2019)
#   importance  Lindeman, Merenda and Gold (1980), averaging over every order of the factors
#   turning     Hansen (2017), regression kink with an unknown threshold

seed_here <- function() set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")

# ---- Two people -----------------------------------------------------------------------------

# Does the result go with the first person, the second, or how far apart they are? The second-degree
# model of both replaces a difference score, which would assume the answer in advance.
agreement <- function(data) {
  y <- opts$outcome
  a <- opts$focal
  b <- opts$moderator
  data <- complete_rows(data[c(y, a, b, opts$covariates)])
  if (nrow(data) < 3L) fail("too_few_rows")
  check_quantity(data[[y]], y)
  for (v in c(a, b)) {
    if (is_constant(data[[v]])) fail("constant_column", v)
    if (length(unique(signif(data[[v]], 12L))) < 3L) fail("few_values", v)
  }
  # Both are measured from one shared point. Two separate means would move the line of agreement.
  middle <- mean(c(data[[a]], data[[b]]))
  A <- data[[a]] - middle
  B <- data[[b]] - middle
  C <- code_covariates(data)
  parts <- cbind(A, B, A^2, A * B, B^2)
  colnames(parts) <- c("first", "second", "first_sq", "product", "second_sq")
  full <- fit_ols(data[[y]], cbind(parts, C))
  plain <- fit_ols(data[[y]], cbind(parts[, 1:2], C))

  put_test <- function(row, test, r2) put("agreement_tests", row, r2 = r2, f = test$f, df1 = test$df1, df2 = test$df2, p = test$p)
  without <- if (ncol(C)) fit_ols(data[[y]], C)$r2 else 0
  put_test("both_people", wald(full, colnames(parts)), full$r2 - without)
  put_test("beyond_lines", wald(full, colnames(parts)[3:5]), full$r2 - plain$r2)

  line <- function(fit, row, w) {
    e <- estimate(fit, w)
    put("agreement_lines", row, b = e$b, se = e$se, t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high)
  }
  # Each person with the other held constant, from the model of straight lines.
  line(plain, "first_alone", c(first = 1))
  line(plain, "second_alone", c(second = 1))
  line(plain, "first_minus_second", c(first = 1, second = -1))
  # Along agreement (both equal) and along disagreement (one up, the other down by the same).
  line(full, "agree_slope", c(first = 1, second = 1))
  line(full, "agree_curve", c(first_sq = 1, product = 1, second_sq = 1))
  line(full, "differ_slope", c(first = 1, second = -1))
  line(full, "differ_curve", c(first_sq = 1, product = -1, second_sq = 1))
  line(full, "ridge", c(first_sq = 1, second_sq = -1))
  # Agreement alone needs the top of the surface to lie where both people say the same.
  M <- rbind(c(1, -1, 0, 0, 0), c(0, 0, 1, 0, -1))
  k <- colnames(parts)
  gap <- M %*% full$b[k]
  f <- sum(gap * solve(M %*% full$V[k, k] %*% t(M), gap, tol = 1e-30)) / 2
  put_test("top_on_agreement", list(f = f, df1 = 2, df2 = full$df, p = pf(f, 2, full$df, lower.tail = FALSE)), NA_real_)

  put_coefficients("agreement_model", full, beta = FALSE)

  # Who said more, by half a standard deviation of all the answers.
  spread <- sd(c(A, B))
  apart <- signif(A - B, 12L) / spread
  groups <- list(first_higher = apart > 0.5, about_equal = abs(apart) <= 0.5, second_higher = apart < -0.5)
  for (g in names(groups)) {
    n <- sum(groups[[g]])
    put("agreement_groups", g, n = n, percent = 100 * n / length(A), mean = if (n) mean(data[[y]][groups[[g]]]) else NA_real_)
  }
  if (sum(!groups$about_equal) < 0.1 * length(A)) note("people_mostly_agree")
  warn_about_scales(data[[a]], data[[b]])

  # The expected result on a grid of answers. A square that nobody is near stays empty.
  seen <- range(data[[a]], data[[b]])
  marks <- seq(seen[[1L]], seen[[2L]], length.out = 7L)
  half <- diff(marks)[[1L]]
  others <- colMeans(C)
  for (j in rev(seq_along(marks))) for (i in seq_along(marks)) {
    x1 <- marks[[i]]
    x2 <- marks[[j]]
    near <- any(abs(data[[a]] - x1) <= half & abs(data[[b]] - x2) <= half)
    at <- c(x1, x2) - middle
    w <- c(1, at, at[[1L]]^2, prod(at), at[[2L]]^2, others)
    put("surface", sprintf("square%d_%d", i, j), first_says = x1, second_says = x2, expected = if (near) sum(w * full$b) else NA_real_)
  }
  note("shared_middle", formatC(middle, digits = 4, format = "g"))
  warn_about_sample(full)
}

warn_about_scales <- function(a, b) {
  widths <- c(diff(range(a)), diff(range(b)))
  overlap <- min(max(a), max(b)) - max(min(a), min(b))
  if (max(widths) > 2 * min(widths) || overlap < 0.5 * min(widths)) note("scales_look_different")
}

# ---- The share of each factor ----------------------------------------------------------------

# R squared of every set of blocks of columns, for many cross-product matrices at once.
# `S` holds one matrix per row, column by column, with the result last. Sets are visited so that one
# block enters or leaves at each step; the sweep operator moves it and can undo itself.
r2_of_sets <- function(S, blocks) {
  q <- as.integer(sqrt(ncol(S)))
  cell <- matrix(seq_len(q * q), q)
  p <- length(blocks)
  total <- S[, q * q]
  size <- S[, diag(cell), drop = FALSE]
  bad <- rowSums(size <= 0) > 0
  sweep_in <- function(S, k, back) {
    pivot <- S[, cell[k, k]]
    bad <<- bad | !is.finite(pivot) | abs(pivot) < (if (back) 0 else 1e-10 * size[, k])
    rest <- seq_len(q)[-k]
    column <- S[, cell[rest, k], drop = FALSE]
    row <- S[, cell[k, rest], drop = FALSE]
    S[, cell[rest, rest]] <- S[, cell[rest, rest]] -
      column[, rep(seq_along(rest), length(rest))] * row[, rep(seq_along(rest), each = length(rest))] / pivot
    turn <- if (back) -1 else 1
    S[, cell[rest, k]] <- turn * column / pivot
    S[, cell[k, rest]] <- turn * row / pivot
    S[, cell[k, k]] <- -1 / pivot
    S
  }
  found <- matrix(0, nrow(S), 2^p)
  inside <- rep(FALSE, p)
  for (step in seq_len(2^p - 1L)) {
    flip <- 1L
    while (bitwAnd(step, bitwShiftL(1L, flip - 1L)) == 0L) flip <- flip + 1L
    for (k in blocks[[flip]]) S <- sweep_in(S, k, inside[[flip]])
    inside[[flip]] <- !inside[[flip]]
    found[, 1L + sum(2^(which(inside) - 1L))] <- 1 - S[, q * q] / total
  }
  found[bad, ] <- NA_real_
  found
}

# What each factor adds, averaged over every order in which the factors could enter.
shares_of <- function(r2, p) {
  sets <- seq_len(2^p) - 1L
  sizes <- vapply(sets, function(s) sum(bitwAnd(s, 2^(seq_len(p) - 1L)) > 0), 0)
  vapply(seq_len(p), function(j) {
    bit <- bitwShiftL(1L, j - 1L)
    out <- which(bitwAnd(sets, bit) == 0L)
    k <- sizes[out]
    weight <- factorial(k) * factorial(p - k - 1) / factorial(p)
    drop((r2[, out + bit, drop = FALSE] - r2[, out, drop = FALSE]) %*% weight)
  }, numeric(nrow(r2)))
}

importance <- function(data) {
  y <- opts$outcome
  xs <- opts$predictors
  p <- length(xs)
  data <- complete_rows(data[c(y, xs)])
  if (nrow(data) < 3L) fail("too_few_rows")
  check_quantity(data[[y]], y)
  coded <- lapply(xs, function(v) code_column(data[[v]], v))
  X <- do.call(cbind, coded)
  fit <- fit_ols(data[[y]], X)
  widths <- vapply(coded, ncol, 0L)
  blocks <- split(seq_len(ncol(X)), rep(seq_len(p), widths))
  Z <- scale(cbind(X, data[[y]]))
  n <- nrow(Z)
  q <- ncol(Z)
  one <- shares_of(r2_of_sets(matrix(crossprod(Z), 1L), blocks), p)
  # With one row, vapply gives a plain vector.
  shares <- as.numeric(one)
  if (anyNA(shares)) fail("overlapping_predictors", xs[[1L]])

  seed_here()
  samples <- if (n > 20000L) 500L else 2000L
  pairs <- which(upper.tri(diag(q), diag = TRUE), arr.ind = TRUE)
  products <- Z[, pairs[, 1L], drop = FALSE] * Z[, pairs[, 2L], drop = FALSE]
  found <- list()
  done <- 0L
  while (done < samples) {
    m <- min(max(1L, 2000000L %/% n), samples - done)
    drawn <- sample.int(n, n * m, replace = TRUE) + rep(n * (seq_len(m) - 1), each = n)
    counts <- matrix(tabulate(drawn, n * m), n, m)
    sums <- t(crossprod(products, counts))
    means <- t(crossprod(Z, counts)) / n
    sums <- sums - n * means[, pairs[, 1L], drop = FALSE] * means[, pairs[, 2L], drop = FALSE]
    S <- matrix(0, m, q * q)
    S[, pairs[, 1L] + q * (pairs[, 2L] - 1L)] <- sums
    S[, pairs[, 2L] + q * (pairs[, 1L] - 1L)] <- sums
    found[[length(found) + 1L]] <- matrix(shares_of(r2_of_sets(S, blocks), p), m)
    done <- done + m
  }
  boot <- do.call(rbind, found)
  boot <- boot[!is.na(boot[, 1L]), , drop = FALSE]
  if (nrow(boot) < samples / 2) fail("too_few_rows")
  top <- max.col(boot, ties.method = "first")
  for (j in order(-shares)) {
    ci <- quantile(boot[, j], c(0.025, 0.975), type = 6, names = FALSE)
    put("importance", xs[[j]], share_percent = 100 * shares[[j]], ci_low_percent = 100 * ci[[1L]], ci_high_percent = 100 * ci[[2L]],
      of_explained_percent = 100 * shares[[j]] / sum(shares), leads_percent = 100 * mean(top == j))
  }
  put("importance", "together", share_percent = 100 * fit$r2, of_explained_percent = 100)
  all <- wald(fit, colnames(X))
  put("model_fit", y, r2 = fit$r2, f = all$f, df1 = all$df1, df2 = all$df2, p = all$p)
  # How sure the order of the first two is.
  o <- order(-shares)
  if (p > 1L) {
    gap <- quantile(boot[, o[[1L]]] - boot[, o[[2L]]], c(0.025, 0.975), type = 6, names = FALSE)
    put("importance_gap", paste(xs[o[1:2]], collapse = "|"), difference_percent = 100 * (shares[[o[[1L]]]] - shares[[o[[2L]]]]),
      ci_low_percent = 100 * gap[[1L]], ci_high_percent = 100 * gap[[2L]])
  }
  note("boot_samples", samples)
  note("boot_seed", BOOT_SEED)
  if (nrow(boot) < samples) note("boot_dropped", samples - nrow(boot))
  warn_about_sample(fit)
}

# ---- Turning point --------------------------------------------------------------------------

TURNING_SAMPLES <- 2000L

# Two straight lines that meet. The place where they meet is tried at every sensible value.
turning <- function(data) {
  y <- opts$outcome
  x <- opts$focal
  data <- complete_rows(data[c(y, x, opts$covariates)])
  n <- nrow(data)
  if (n < 20L) fail("too_few_rows")
  check_quantity(data[[y]], y)
  X <- signif(data[[x]], 12L)
  if (is_constant(X)) fail("constant_column", x)
  # A line on each side needs values on each side.
  if (length(unique(X)) < 5L) fail("few_values", x)
  C <- code_covariates(data)
  line <- fit_ols(data[[y]], cbind(matrix(X, dimnames = list(NULL, x)), C))

  enough <- max(10, ceiling(0.1 * n))
  sorted <- sort(X)
  # At least two different values and enough people below and above the point.
  values <- sort(unique(X))
  low <- max(sorted[[enough]], values[[2L]])
  high <- min(sorted[[n - enough + 1L]], values[[length(values) - 1L]])
  if (enough * 2 >= n || low > high) fail("no_room_for_turn", x)
  places <- values[values >= low & values <= high]
  fine <- seq(low, high, length.out = 101L)
  # Between two neighbouring answers the data say little, but the fit may still be better there.
  places <- sort(unique(c(places[unique(round(seq(1, length(places), length.out = min(length(places), 100L))))], fine)))

  q <- qr(cbind(1, X, C))
  hinge <- outer(X, places, function(v, at) pmax(v - at, 0))
  # What the bend adds that a straight line does not have.
  H <- qr.resid(q, hinge)
  size <- colSums(H^2)
  keep <- size > 1e-10 * colSums(scale(hinge, scale = FALSE)^2)
  if (!any(keep)) fail("no_room_for_turn", x)
  H <- H[, keep, drop = FALSE]
  size <- size[keep]
  places <- places[keep]
  e <- qr.resid(q, data[[y]])
  df <- n - q$rank - 2L
  if (df < 1L) fail("too_few_rows")
  gain <- drop(crossprod(H, e))^2 / size
  best <- which.max(gain)
  left <- sum(e^2) - gain[[best]]
  if (left <= 1e-20 * sum(e^2)) fail("perfect_fit")
  statistic <- gain[[best]] / (left / df)

  # Because the place was searched for, the usual tables do not apply. Results are made again under
  # a straight line, with each person's own error kept or turned round, and searched the same way.
  seed_here()
  count <- 0L
  done <- 0L
  while (done < TURNING_SAMPLES) {
    m <- min(max(1L, 2000000L %/% n), TURNING_SAMPLES - done)
    E <- e * matrix(sample(c(-1, 1), n * m, replace = TRUE), n, m)
    gains <- crossprod(H, E)^2 / size
    most <- apply(gains, 2L, max)
    rss <- colSums(qr.resid(q, E)^2)
    count <- count + sum(most / ((rss - most) / df) >= statistic * (1 - 1e-12))
    done <- done + m
  }
  p <- (count + 1) / (TURNING_SAMPLES + 1)

  at <- places[[best]]
  # Places that fit nearly as well as the best one.
  close <- places[(gain[[best]] - gain) / (left / df) <= qf(0.95, 1, df)]
  put("turning_point", x, value = at, ci_low = min(close), ci_high = max(close), f = statistic, p = p)
  if (min(close) <= min(places) || max(close) >= max(places)) note("turn_at_the_edge")

  bent <- cbind(X, pmax(X - at, 0), C)
  colnames(bent)[1:2] <- c(x, "bend")
  fit <- fit_ols(data[[y]], bent)
  # The place was estimated too. Its column lets that doubt reach the two slopes.
  shift <- -fit$b[["bend"]] * (X > at)
  J <- qr(cbind(1, bent[, 1:2], shift, C))
  if (J$rank == ncol(bent) + 2L) {
    wide <- chol2inv(qr.R(J)) * sum((data[[y]] - drop(cbind(1, bent) %*% fit$b))^2) / (n - J$rank)
    keep_terms <- c(x, "bend")
    fit$V[keep_terms, keep_terms] <- wide[2:3, 2:3]
    fit$df <- n - J$rank
  }
  put_slope <- function(row, fit, w, n) {
    s <- estimate(fit, w)
    put("turning_slopes", row, n = n, b = s$b, se = s$se, t = s$t, p = s$p, ci_low = s$ci_low, ci_high = s$ci_high)
    s$b
  }
  put_slope("whole_line", line, setNames(1, x), n)
  before <- put_slope("before_turn", fit, setNames(1, x), sum(X <= at))
  after <- put_slope("after_turn", fit, setNames(c(1, 1), c(x, "bend")), sum(X > at))
  put("turning_fit", "straight", r2 = line$r2)
  put("turning_fit", "bent", r2 = fit$r2)

  mid <- colMeans(C)
  height <- function(v) sum(c(1, v, max(v - at, 0), mid) * fit$b)
  ends <- range(X)
  put("lines", "before_turn", x_low = ends[[1L]], y_low = height(ends[[1L]]), x_high = at, y_high = height(at))
  put("lines", "after_turn", x_low = at, y_low = height(at), x_high = ends[[2L]], y_high = height(ends[[2L]]))
  note("boot_samples", TURNING_SAMPLES)
  note("boot_seed", BOOT_SEED)
  if (n < 100L) note("small_for_turn", 100)
}

# ---- Who really answered ---------------------------------------------------------------------

# Signs of answering without reading. A sign is a reason to look, never proof.
answer_signs <- function(data) {
  items <- opts$variables
  k <- length(items)
  X <- as.matrix(data[items])
  n <- nrow(X)
  answered <- rowSums(!is.na(X))
  # Someone who left most of it empty cannot be judged from the rest.
  judged <- answered >= max(6, ceiling(k / 2))
  put("_n", "used", value = sum(judged))
  if (!any(judged)) fail("too_few_rows")

  # The longest stretch of one answer, in the order of the questionnaire.
  longest <- vapply(seq_len(n), function(i) {
    v <- X[i, !is.na(X[i, ])]
    if (length(v)) max(rle(v)$lengths) else 0L
  }, 0L)
  limit <- max(6L, ceiling(k / 2))
  same <- judged & longest >= limit

  # Agreeing with a sentence and with its opposite.
  against <- rep(FALSE, n)
  asked <- 0L
  for (axis in opts$axes) {
    turned <- opts[[paste0("reversed_", axis)]]
    straight <- opts[[paste0("straight_", axis)]]
    range <- as.numeric(opts[[paste0("range_", axis)]])
    if (is.null(turned) || is.null(straight)) next
    asked <- asked + 1L
    middle <- mean(range)
    far <- diff(range) / 4
    s <- signif(rowMeans(X[, straight, drop = FALSE], na.rm = TRUE), 12L)
    r <- signif(rowMeans(X[, turned, drop = FALSE], na.rm = TRUE), 12L)
    both <- (s >= middle + far & r >= middle + far) | (s <= middle - far & r <= middle - far)
    against <- against | (judged & !is.na(both) & both)
  }

  # Far from everyone else in the combination of answers (Mahalanobis distance).
  odd <- rep(FALSE, n)
  distance <- rep(NA_real_, n)
  whole <- answered == k
  varies <- apply(X[whole, , drop = FALSE], 2L, function(v) length(v) > 1L && !is_constant(v))
  U <- X[whole, varies, drop = FALSE]
  use <- ncol(U)
  can <- use > 1L && nrow(U) > 5L * use
  if (can) {
    S <- cov(U)
    inverse <- tryCatch(chol2inv(chol(cov2cor(S))), error = function(e) NULL)
    can <- !is.null(inverse) && all(is.finite(inverse)) && max(diag(inverse)) < 1e8
    if (can) {
      Z <- scale(U)
      distance[whole] <- rowSums((Z %*% inverse) * Z)
      odd[whole] <- pchisq(distance[whole], use, lower.tail = FALSE) < 0.001
    }
  }
  signs <- same + against + odd
  put("sign_counts", "same_answer", n = sum(same), percent = 100 * sum(same) / sum(judged))
  if (asked) put("sign_counts", "against_itself", n = sum(against), percent = 100 * sum(against) / sum(judged))
  if (can) put("sign_counts", "unusual", n = sum(odd), percent = 100 * sum(odd) / sum(judged))
  put("sign_counts", "any_sign", n = sum(signs > 0), percent = 100 * sum(signs > 0) / sum(judged))
  put("sign_counts", "two_signs", n = sum(signs > 1), percent = 100 * sum(signs > 1) / sum(judged))
  who <- which(signs > 0)
  for (i in who[order(-signs[who], -longest[who])]) {
    put("signed_people", paste0("row", i), signs = signs[[i]], longest = longest[[i]], same = as.numeric(same[[i]]),
      against = if (asked) as.numeric(against[[i]]) else NA_real_, odd = if (can) as.numeric(odd[[i]]) else NA_real_)
  }
  note("run_limit", limit)
  if (!asked) note("no_opposite_items")
  if (!can) note("no_distance")
  if (sum(!judged)) note("not_judged", sum(!judged))
}
