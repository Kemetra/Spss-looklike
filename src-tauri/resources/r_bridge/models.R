# Thesis Studio: mediation, moderation and questions about a regression. Read by analyze_data.R, which defines put(), note(),
# fail() and the other helpers, and describes the contract with the app.
#
# The models are ordinary regressions, as described in Hayes, "Introduction to Mediation,
# Moderation, and Conditional Process Analysis". Written from the published formulas.

BOOT_SEED <- if (is.null(opts[["seed"]])) 20251225L else as.integer(opts[["seed"]])
# The share of samples that may lose an interaction before it is refused.
INSEPARABLE <- 0.02
# One percentile interval needs thousands of samples. With tens of thousands of people a thousand
# are plenty, and more would take minutes.
boot_samples <- function(n, heavy = n > 20000L) {
  asked <- if (is.null(opts$samples)) 5000L else as.integer(opts$samples)
  if (!heavy) return(asked)
  if (asked > 5000L) note("fewer_samples")
  1000L
}

# The interval that allows for samples that lie more to one side of the value (Efron, 1987).
bias_corrected <- function(x, value) {
  side <- qnorm(mean(x < value) + mean(x == value) / 2)
  if (!is.finite(side)) return(c(NA_real_, NA_real_))
  quantile(x, pnorm(2 * side + qnorm(ENDS)), type = 6, names = FALSE)
}

# The interval of a value from its samples, of the kind that the person chose.
boot_ends <- function(x, value) {
  if (is.null(opts[["corrected"]])) quantile(x, ENDS, type = 6, names = FALSE) else bias_corrected(x, value)
}

two_values <- function(x) length(unique(x)) == 2L

# A quantity as it is; a category as one 0/1 column for each level after the first.
code_column <- function(x, key) {
  if (is_constant(x)) fail("constant_column", key)
  if (!key %in% opts$categorical) return(matrix(x, dimnames = list(NULL, key)))
  levels <- sort(unique(x))
  if (length(levels) > 20L) fail("too_many_groups", key)
  note("reference_group", level_ref(key, levels[[1L]]))
  m <- vapply(levels[-1L], function(l) as.numeric(x == l), numeric(length(x)))
  matrix(m, nrow = length(x), dimnames = list(NULL, level_ref(key, levels[-1L])))
}

# The focal factor must give one number per model, so a category may have only two levels.
code_focal <- function(data) {
  x <- data[[opts$focal]]
  if (opts$focal %in% opts$categorical && length(unique(x)) > 2L) fail("two_categories_only", opts$focal)
  code_column(x, opts$focal)
}

code_covariates <- function(data) {
  do.call(cbind, c(list(matrix(0, nrow(data), 0L)), lapply(opts$covariates, function(v) code_column(data[[v]], v))))
}

# Ordinary regressions need a result that is a quantity.
check_quantity <- function(x, key) {
  if (is_constant(x)) fail("constant_column", key)
  if (two_values(x)) fail("result_with_two_values", key)
}

# y on X with an intercept. With errors=hc3 the standard errors are HC3.
fit_ols <- function(y, X) {
  n <- length(y)
  p <- ncol(X)
  if (n <= p + 1L) fail("too_few_rows")
  fit <- lm(y ~ X)
  b <- coef(fit)
  names(b) <- c("constant", colnames(X))
  if (anyNA(b)) fail("overlapping_predictors", names(b)[[which(is.na(b))[[1L]]]])
  e <- residuals(fit)
  df <- n - p - 1L
  ss_total <- sum((y - mean(y))^2)
  # What is left is rounding error, so tests on it would be noise.
  if (sum(e^2) <= ROUNDING_ONLY * ss_total) fail("perfect_fit")
  XX <- chol2inv(qr.R(fit$qr))
  if (identical(opts$errors, "hc3")) {
    h <- hatvalues(fit)
    if (any(h > 1 - 1e-8)) fail("robust_unavailable")
    D <- cbind(1, X) * (e / (1 - h))
    V <- XX %*% crossprod(D) %*% XX
    stop_without_errors(V, X, y)
  } else {
    V <- XX * sum(e^2) / df
  }
  dimnames(V) <- list(names(b), names(b))
  r2 <- 1 - sum(e^2) / ss_total
  list(b = b, V = V, df = df, n = n, r2 = r2, y = y, X = X)
}

# Joint test that the named coefficients are all zero.
wald <- function(fit, terms) {
  b <- fit$b[terms]
  f <- sum(b * solve(fit$V[terms, terms, drop = FALSE], b, tol = 1e-30)) / length(terms)
  list(f = f, df1 = length(terms), df2 = fit$df, p = pf(f, length(terms), fit$df, lower.tail = FALSE))
}

# A weighted sum of coefficients with its test and interval.
estimate <- function(fit, weights) {
  terms <- names(weights)
  b <- sum(weights * fit$b[terms])
  se <- sqrt(sum(weights * (fit$V[terms, terms, drop = FALSE] %*% weights)))
  half <- qt(ENDS[[2L]], fit$df) * se
  list(b = b, se = se, t = b / se, p = 2 * pt(-abs(b / se), fit$df), ci_low = b - half, ci_high = b + half)
}

put_model <- function(outcome, fit) {
  all <- wald(fit, colnames(fit$X))
  put("model_fit", outcome, r2 = fit$r2, f = all$f, df1 = all$df1, df2 = all$df2, p = all$p)
}

# Beta is left out where standardising would mislead: products, and models built around them.
put_coefficients <- function(table, fit, beta = TRUE) {
  for (term in names(fit$b)) {
    e <- estimate(fit, setNames(1, term))
    std <- if (!beta) NULL else if (term == "constant") list(beta = NA_real_)
           else list(beta = e$b * sd(fit$X[, term]) / sd(fit$y))
    do.call(put, c(list(table, term, b = e$b, se = e$se), std, list(t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high)))
  }
}

# The same checks for every equation of a mediation. A note names the arrow: the result that it leads to, and what it
# comes from. The indirect relationships need no even spread, because their samples are drawn from the people.
warn_about_arrows <- function(equations) {
  arrow <- function(to, v) paste(to, v, sep = "|")
  # The way from the first factor to the result stands in two equations, with the mediators and without them.
  once <- function(code) {
    told <- character()
    function(key) if (!key %in% told) {
      told <<- c(told, key)
      note(code, key)
    }
  }
  uneven <- once("uneven_arrow")
  bent <- once("bent_arrow")
  group <- once("one_person_group")
  told <- heaviest_first(note)
  tests <- sum(vapply(equations, function(e) if (isTRUE(e$total)) 0L else sum(is_amount(e$X)), 0L))
  ran <- vapply(equations, function(e) {
    # A total runs through the mediators, so its curve is that of its arrows.
    c(spread = attempt(warn_about_spread(e$X, e$y, function(v) uneven(arrow(e$to, v)))),
      bends = if (isTRUE(e$total)) NA else attempt(warn_about_bends(e$X, e$y, function(v) bent(arrow(e$to, v)), tests)),
      person = attempt(warn_about_pull(e$X, e$y, function(code, v) if (code == "one_person_group") group(arrow(e$to, v)) else told$add(code, arrow(e$to, v)))))
  }, c(spread = NA, bends = NA, person = NA))
  told$say()
  every <- apply(ran, 1L, function(x) if (all(is.na(x))) NA else all(x, na.rm = TRUE))
  do.call(looked_at, as.list(every))
}

# Where two factors go together, a curve in one of them looks like an interaction (Lubinski and Humphreys, 1990).
# Does the interaction `gone` stay when each may bend? `bends` holds the squares.
is_only_a_curve <- function(y, design, gone, bends) {
  colnames(bends) <- paste0("bend", seq_len(ncol(bends)))
  wide <- cbind(design, bends)
  if (nrow(wide) <= ncol(wide) + 1L || qr(scale(wide))$rank < ncol(wide)) return(FALSE)
  whole <- lm(y ~ wide)
  p_of <- function(gone) anova(lm(y ~ wide[, setdiff(colnames(wide), gone), drop = FALSE]), whole)[["Pr(>F)"]][[2L]]
  isTRUE(p_of(gone) >= 0.05) && isTRUE(p_of(colnames(bends)) < 0.05)
}

warn_about_sample <- function(fit) {
  p <- ncol(fit$X)
  if (fit$n < 50 + 8 * p) note("few_rows_per_predictor", 50 + 8 * p)
}

# Every route from the factor to the result: X -> M1 -> Y, and with mediators in sequence also
# X -> M1 -> M2 -> Y. A route is the positions of its mediators.
routes <- function(k, serial) {
  if (!serial) return(as.list(seq_len(k)))
  unlist(lapply(seq_len(k), function(size) combn(k, size, simplify = FALSE)), recursive = FALSE)
}

# The slopes that the indirect relationships are made of, from the cross-products of the columns
# (constant, covariates, X, mediators, Y). In a triangular factor each column is regressed on the
# ones before it, so one factor gives every equation.
path_slopes <- function(S, k, serial) {
  q <- ncol(S)
  use <- seq_len(q - 1L)
  x <- q - k - 1L
  # A small group of a held factor can be missing from a sample. Its column then says nothing, and the
  # rest of the equations stand without it.
  held <- seq_len(x - 1L)[-1L]
  empty <- held[(diag(S) - S[1L, ]^2 / S[1L, 1L])[held] <= 1e-10 * diag(S)[held]]
  if (length(empty) > 0L) return(path_slopes(S[-empty, -empty, drop = FALSE], k, serial))
  R <- suppressWarnings(tryCatch(chol(S[use, use, drop = FALSE]), error = function(e) NULL))
  # A predictor that the others explain completely in this sample has no slope of its own. The
  # result may be explained completely: its slopes are still known.
  if (is.null(R) || any(diag(R)^2 < 1e-10 * diag(S)[use])) return(NULL)
  m <- x + seq_len(k)
  before <- function(j) seq_len(if (serial) j - 1L else x)
  slopes <- matrix(0, q, k + 1L)
  for (i in seq_len(k)) {
    use <- before(m[[i]])
    slopes[use, i] <- backsolve(R[use, use, drop = FALSE], R[use, m[[i]]])
  }
  use <- seq_len(q - 1L)
  slopes[use, k + 1L] <- backsolve(R, backsolve(R, S[use, q], transpose = TRUE))
  slopes[c(x, m), , drop = FALSE]
}

# One value per route: the product of the slopes along it.
route_values <- function(slopes, all_routes) {
  k <- ncol(slopes) - 1L
  vapply(all_routes, function(route) {
    from <- c(1L, route + 1L)
    to <- c(route, k + 1L)
    prod(slopes[cbind(from, to)])
  }, 0)
}

# Bootstrap: people are drawn with replacement and every equation is estimated again.
# Only sums of products are needed, so all samples come from one matrix of products. `each` turns the
# cross-products of one sample into its values, or gives NULL for a sample that has none.
boot_products <- function(Z, each) {
  n <- nrow(Z)
  q <- ncol(Z)
  samples <- boot_samples(n)
  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  # Centred columns of equal size keep the sums accurate. The products are turned back at the end.
  Z[, -1L] <- scale(Z[, -1L, drop = FALSE])
  pairs <- which(upper.tri(diag(q), diag = TRUE), arr.ind = TRUE)
  products <- Z[, pairs[, 1L], drop = FALSE] * Z[, pairs[, 2L], drop = FALSE]
  at_once <- max(1L, min(samples, 2000000L %/% n))
  found <- vector("list", samples)
  done <- 0L
  while (done < samples) {
    m <- min(at_once, samples - done)
    drawn <- sample.int(n, n * m, replace = TRUE) + rep(n * (seq_len(m) - 1), each = n)
    counts <- matrix(tabulate(drawn, n * m), n, m)
    sums <- crossprod(products, counts)
    for (i in seq_len(m)) {
      S <- matrix(0, q, q)
      S[pairs] <- sums[, i]
      S[pairs[, 2:1]] <- sums[, i]
      values <- each(S)
      if (!is.null(values)) found[[done + i]] <- values
    }
    done <- done + m
  }
  values <- do.call(rbind, found)
  list(values = values, samples = samples, dropped = samples - NROW(values))
}

boot_routes <- function(Z, k, serial, all_routes) {
  q <- ncol(Z)
  boot <- boot_products(Z, function(S) {
    slopes <- path_slopes(S, k, serial)
    if (!is.null(slopes)) route_values(slopes, all_routes)
  })
  # The spreads of the mediators cancel along a route.
  if (!is.null(boot$values)) boot$values <- boot$values * sd(Z[, q]) / sd(Z[, q - k - 1L])
  boot
}

mediation <- function(data) {
  if (length(opts$moderator) > 0L) return(moderated_mediation(data))
  y <- opts$outcome
  x <- opts$focal
  ms <- opts$mediators
  k <- length(ms)
  serial <- identical(opts$order, "serial") && k > 1L
  data <- complete_rows(data[c(y, x, ms, opts$covariates)])
  if (nrow(data) < 3L) fail("too_few_rows")
  for (v in c(ms, y)) check_quantity(data[[v]], v)
  X <- code_focal(data)
  C <- code_covariates(data)
  M <- as.matrix(data[ms])
  xk <- colnames(X)

  equations <- list()
  for (i in seq_len(k)) {
    earlier <- if (serial) M[, seq_len(i - 1L), drop = FALSE] else M[, 0L, drop = FALSE]
    fit <- fit_ols(M[, i], cbind(X, earlier, C))
    equations[[i]] <- list(to = ms[[i]], X = fit$X, y = fit$y)
    put_model(ms[[i]], fit)
    put_coefficients(paste0("coefficients:", ms[[i]]), fit)
  }
  full <- fit_ols(data[[y]], cbind(X, M, C))
  put_model(y, full)
  put_coefficients(paste0("coefficients:", y), full)
  total <- fit_ols(data[[y]], cbind(X, C))

  # Per standard deviation of the result, and of the factor too unless it has only two values.
  binary <- two_values(X)
  size <- (if (binary) 1 else sd(X)) / sd(data[[y]])
  if (binary) note("partly_standardised", x)
  one <- setNames(1, xk)
  for (row in c("total_effect", "direct_effect")) {
    e <- estimate(if (row == "total_effect") total else full, one)
    put("effects", row, b = e$b, se = e$se, t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high, std_effect = e$b * size)
  }

  all_routes <- routes(k, serial)
  Z <- cbind(1, C, X, M, data[[y]])
  slopes <- path_slopes(crossprod(cbind(1, scale(Z[, -1L]))), k, serial)
  if (is.null(slopes)) fail("overlapping_predictors", ms[[1L]])
  value <- route_values(slopes, all_routes) * sd(data[[y]]) / sd(X)
  boot <- boot_routes(Z, k, serial, all_routes)
  if (NROW(boot$values) < boot$samples / 2) fail("too_few_rows")
  put_route <- function(row, b, sampled) {
    ci <- boot_ends(sampled, b)
    put("indirect", row, b = b, boot_se = sd(sampled), boot_low = ci[[1L]], boot_high = ci[[2L]], std_effect = b * size)
  }
  for (i in seq_along(all_routes)) {
    put_route(paste(c(x, ms[all_routes[[i]]], y), collapse = "|"), value[[i]], boot$values[, i])
  }
  if (length(all_routes) > 1L) put_route("total_indirect", sum(value), rowSums(boot$values))
  if (!is.null(opts$contrasts) && length(all_routes) > 1L) {
    # Is one route larger than another? A row names the two by their place in the table above.
    pairs <- utils::combn(length(all_routes), 2L)
    for (j in seq_len(ncol(pairs))) {
      one <- pairs[[1L, j]]
      other <- pairs[[2L, j]]
      gap <- boot$values[, one] - boot$values[, other]
      ci <- boot_ends(gap, value[[one]] - value[[other]])
      put("route_contrasts", sprintf("route%d-route%d", one, other), b = value[[one]] - value[[other]], boot_se = sd(gap), boot_low = ci[[1L]], boot_high = ci[[2L]])
    }
  }

  note("boot_samples", boot$samples)
  note("boot_seed", BOOT_SEED)
  if (boot$dropped > 0L) note("boot_dropped", boot$dropped)
  warn_about_overlap(full$X)
  warn_about_sample(full)
  warn_about_arrows(c(equations, list(list(to = y, X = full$X, y = full$y), list(to = y, X = total$X, y = total$y, total = TRUE))))
}

# Where to look at the moderator: at each of its groups, or at a low, a middle and a high value.
moderator_places <- function(seen, key, grouped) {
  if (grouped) {
    values <- sort(unique(seen))
    return(list(values = values, rows = level_ref(key, values)))
  }
  values <- quantile(seen, c(0.16, 0.5, 0.84), type = 6, names = FALSE)
  rows <- c("p16", "p50", "p84")
  if (!is.null(opts$around_mean)) {
    # A place that nobody reaches would be a guess, so the lowest or highest person stands for it.
    around <- mean(seen) + c(-1, 0, 1) * sd(seen)
    values <- pmin(pmax(around, min(seen)), max(seen))
    rows <- c("mean_less_sd", "at_mean", "mean_plus_sd")
    if (any(values != around)) note("moderator_end")
  }
  # A moderator with few answers may have the same value at two of them.
  keep <- !duplicated(signif(values, 12L))
  list(values = values[keep], rows = rows[keep])
}

moderation <- function(data) {
  y <- opts$outcome
  x <- opts$focal
  w <- opts$moderator
  data <- complete_rows(data[c(y, x, w, opts$covariates)])
  if (nrow(data) < 3L) fail("too_few_rows")
  check_quantity(data[[y]], y)
  X <- code_focal(data)
  W <- code_column(data[[w]], w)
  C <- code_covariates(data)
  xk <- colnames(X)
  levels_of_w <- sort(unique(data[[w]]))
  grouped <- w %in% opts$categorical || length(levels_of_w) == 2L

  # Measuring a quantity from its mean makes its own coefficient refer to the average person.
  # Two values stay as they are: their coefficient is already the difference between them.
  centre <- function(m, key) {
    if (key %in% opts$categorical || two_values(m)) return(0)
    note("centred", key)
    mean(m)
  }
  x_mid <- centre(X, x)
  w_mid <- centre(W, w)
  X <- X - x_mid
  W <- W - w_mid
  XW <- W * as.vector(X)
  colnames(XW) <- paste(xk, colnames(W), sep = "|")
  design <- cbind(X, W, XW, C)
  fit <- fit_ols(data[[y]], design)
  put_model(y, fit)
  put_coefficients(paste0("coefficients:", y), fit, beta = FALSE)

  test <- wald(fit, colnames(XW))
  without <- lm(data[[y]] ~ cbind(X, W, C))
  r2_without <- 1 - sum(residuals(without)^2) / sum((data[[y]] - mean(data[[y]]))^2)
  put("interaction", paste(x, w, sep = "|"), r2_change = fit$r2 - r2_without, f = test$f, df1 = test$df1, df2 = test$df2, p = test$p)

  # Coordinates of the moderator at one of its values, in the columns of W.
  at_value <- function(v) {
    if (w %in% opts$categorical) as.numeric(levels_of_w[-1L] == v) else v - w_mid
  }
  slope_at <- function(v) estimate(fit, setNames(c(1, at_value(v)), c(xk, colnames(XW))))

  places <- moderator_places(data[[w]], w, grouped)
  values <- places$values
  rows <- places$rows
  # Where the lines of the picture start and end.
  x_ends <- quantile(X, c(0.16, 0.84), type = 6, names = FALSE)
  if (!is.null(opts$around_mean)) x_ends <- pmin(pmax(mean(X) + c(-1, 1) * sd(X), min(X)), max(X))
  if (two_values(X) || is_constant(x_ends)) x_ends <- range(X)
  for (i in seq_along(values)) {
    e <- slope_at(values[[i]])
    put("conditional", rows[[i]], w_value = if (grouped) NA_real_ else values[[i]], b = e$b, se = e$se, t = e$t, p = e$p,
      ci_low = e$ci_low, ci_high = e$ci_high)
  }
  for (i in seq_along(values)) {
    base <- c(1, 0, at_value(values[[i]]), rep(0, ncol(XW)), colMeans(C))
    start <- sum(base * fit$b)
    slope <- slope_at(values[[i]])$b
    put("lines", rows[[i]], x_low = x_ends[[1L]] + x_mid, y_low = start + slope * x_ends[[1L]],
      x_high = x_ends[[2L]] + x_mid, y_high = start + slope * x_ends[[2L]])
  }

  if (!grouped) {
    # Johnson-Neyman: where the relationship between X and Y starts and stops being significant.
    b <- fit$b[c(xk, colnames(XW))]
    V <- fit$V[names(b), names(b)]
    limit <- qt(0.975, fit$df)^2
    c2 <- b[[2L]]^2 - limit * V[2L, 2L]
    c1 <- 2 * (b[[1L]] * b[[2L]] - limit * V[1L, 2L])
    c0 <- b[[1L]]^2 - limit * V[1L, 1L]
    under <- c1^2 - 4 * c2 * c0
    roots <- numeric()
    if (under > 0 && c2 != 0) {
      # The form that does not subtract two nearly equal numbers.
      h <- -(c1 + (if (c1 < 0) -1 else 1) * sqrt(under)) / 2
      roots <- sort(c(h / c2, if (h != 0) c0 / h)) + w_mid
    }
    seen <- range(data[[w]])
    edges <- c(seen[[1L]], roots[roots > seen[[1L]] & roots < seen[[2L]]], seen[[2L]])
    for (i in seq_len(length(edges) - 1L)) {
      middle <- slope_at((edges[[i]] + edges[[i + 1L]]) / 2)
      inside <- data[[w]] >= edges[[i]] & (data[[w]] < edges[[i + 1L]] | i == length(edges) - 1L)
      put("regions", paste0("region", i), from = edges[[i]], to = edges[[i + 1L]], percent = 100 * sum(inside) / nrow(data),
        direction = if (middle$p < 0.05) sign(middle$b) else 0)
    }
  }
  warn_about_sample(fit)
  warn_about_overlap(cbind(X, W, C))
  check_line(design, data[[y]])
  bends <- cbind(if (!two_values(X)) as.vector(X)^2, if (!grouped) as.vector(W)^2)
  if (!is.null(bends) && test$p < 0.05 && is_only_a_curve(data[[y]], design, colnames(XW), bends)) note("curve_or_interaction", paste(x, w, sep = "|"))
  else if (test$p < 0.05 && isTRUE(attempt(only_the_end(data[[y]], design, colnames(XW))))) note("end_of_scale", paste(x, w, sep = "|"))
}

# Nobody can go beyond the end of a scale. Where many people stand there, a factor seems to matter less for whoever has
# much of the other one, and that looks like an interaction. The model of ordered answers asks only which result is higher,
# so neither the end of a scale nor uneven steps can make an interaction in it. Is it gone there?
AT_THE_END <- 0.25
only_the_end <- function(y, design, gone) {
  if (length(unique(y)) < 3L || max(mean(y == max(y)), mean(y == min(y))) < AT_THE_END) return(FALSE)
  # Ten steps are enough to keep the order of many values.
  steps <- if (length(unique(y)) <= 10L) y else findInterval(y, unique(quantile(y, (1:9) / 10, type = 1L)), left.open = TRUE)
  steps <- match(steps, sort(unique(steps)))
  fit <- fit_ordered(steps, max(steps), in_one(design))
  if (is.null(fit)) return(FALSE)
  b <- fit$b[gone]
  pchisq(sum(b * solve(fit$V[gone, gone, drop = FALSE], b)), length(b), lower.tail = FALSE) >= 0.05
}

# How different is the expected result at two values of one factor? The regression is the one the
# person has just read: same people, same factors, same kind of standard errors. The other factors
# stay at their averages, a category at the shares of its groups.
ask <- function(data) {
  y <- opts$outcome
  asked <- opts$factor
  data <- complete_or_means(data[c(y, opts$predictors)], opts$categorical)
  if (nrow(data) < 3L) fail("too_few_rows")
  if (is_constant(data[[y]])) fail("constant_column", y)
  coded <- lapply(opts$predictors, function(v) code_column(data[[v]], v))
  names(coded) <- opts$predictors
  X <- do.call(cbind, unname(coded))
  fit <- fit_ols(data[[y]], X)

  values <- as.numeric(c(opts$from, opts$to))
  seen <- data[[asked]]
  categorical <- asked %in% opts$categorical
  # The model says nothing about values that nobody in the file has.
  known <- if (categorical) values %in% seen else values >= min(seen) & values <= max(seen)
  if (!all(known)) fail("outside_seen", asked)
  own <- colnames(coded[[asked]])
  at_value <- function(v) {
    x <- colMeans(X)
    x[own] <- if (categorical) as.numeric(own == level_ref(asked, v)) else v
    c(constant = 1, x)
  }
  points <- lapply(values, at_value)
  change <- estimate(fit, (points[[2L]] - points[[1L]])[own])
  put("answer", "difference", diff = change$b, se = change$se, t = change$t, p = change$p,
    ci_low = change$ci_low, ci_high = change$ci_high)
  for (i in 1:2) {
    e <- estimate(fit, points[[i]])
    put("expected", c("from", "to")[[i]], expected = e$b, se = e$se, ci_low = e$ci_low, ci_high = e$ci_high)
  }
  warn_about_exact(fit$r2, y)
  warn_about_overlap(fit$X)
  warn_about_sample(fit)
  check_line(fit$X, fit$y)
}
