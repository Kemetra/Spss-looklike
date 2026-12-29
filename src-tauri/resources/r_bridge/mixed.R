# Thesis Studio: people inside places, and change over time. Read by analyze_data.R after models.R,
# and uses the helpers of both.
#
# Both are linear mixed models with one kind of place (or person) and one or two random effects,
# fitted by restricted maximum likelihood. Written from the published formulas: the profiled
# likelihood of Bates and others (2015), degrees of freedom by Satterthwaite's method as extended to
# joint tests by Fai and Cornelius (1996), and R squared by Nakagawa and Schielzeth (2013).

# With fewer places than this, their spread cannot be told from chance at all.
MIN_PLACES <- 5L
# Conventions: below the first even the relationships are rough, below the second the places' own values are.
FEW_PLACES <- 10L
# Below so many degrees of freedom the p of errors by place is not dependable (Pustejovsky and Tipton, 2018).
FEW_DF <- 4
SOME_PLACES <- 30L

# What the likelihood needs from the data. The columns of X are replaced by orthogonal ones, and
# those of Z after the first are centred and scaled, so that units do not affect the search.
mixed_setup <- function(y, X, Z, id) {
  id <- match(id, unique(id))
  q <- ncol(Z)
  back <- diag(q)
  if (q == 2L) {
    centre <- mean(Z[, 2L])
    size <- sd(Z[, 2L])
    Z[, 2L] <- (Z[, 2L] - centre) / size
    # The effects at the original zero, from the scaled ones.
    back <- matrix(c(1, 0, -centre / size, 1 / size), 2L)
  }
  fit <- qr(X)
  if (fit$rank < ncol(X)) fail("overlapping_predictors", colnames(X)[[fit$pivot[[fit$rank + 1L]]]])
  Q <- qr.Q(fit) * sqrt(length(y))
  y_centre <- mean(y)
  y_size <- sd(y)
  W <- cbind(Q, (y - y_centre) / y_size)
  list(
    n = length(y), p = ncol(X), q = q, id = id, groups = max(id), y = y, X = X, Z = Z, back = back,
    y_centre = y_centre, y_size = y_size, to_b = solve(qr.R(fit)[, order(fit$pivot), drop = FALSE]) * sqrt(length(y)),
    WW = crossprod(W),
    ZW = lapply(seq_len(q), function(k) rowsum(Z[, k] * W, id, reorder = FALSE)),
    ZZ = lapply(seq_len(q), function(k) rowsum(Z[, k] * Z, id, reorder = FALSE))
  )
}

# `theta` holds the lower triangle of the random effects' Cholesky factor, relative to the residual.
mixed_at <- function(s, theta) {
  a <- theta[[1L]]
  first <- a^2 * s$ZZ[[1L]][, 1L] + 1
  root <- sqrt(first)
  if (s$q == 1L) {
    U <- list(a * s$ZW[[1L]] / root)
    logdet <- sum(log(first))
  } else {
    b <- theta[[2L]]
    d <- theta[[3L]]
    one <- a * s$ZW[[1L]] + b * s$ZW[[2L]]
    two <- d * s$ZW[[2L]]
    zz11 <- s$ZZ[[1L]][, 1L]
    zz12 <- s$ZZ[[1L]][, 2L]
    zz22 <- s$ZZ[[2L]][, 2L]
    first <- a^2 * zz11 + 2 * a * b * zz12 + b^2 * zz22 + 1
    root <- sqrt(first)
    cross <- (a * d * zz12 + b * d * zz22) / root
    second <- d^2 * zz22 + 1 - cross^2
    U <- list(one / root)
    U[[2L]] <- (two - cross * U[[1L]]) / sqrt(second)
    logdet <- sum(log(first)) + sum(log(second))
  }
  A <- s$WW - Reduce(`+`, lapply(U, crossprod))
  R <- chol(A)
  inside <- seq_len(s$p)
  list(R = R[inside, inside, drop = FALSE], r = R[inside, s$p + 1L], rss = R[s$p + 1L, s$p + 1L]^2, logdet = logdet)
}

# Minus twice the log likelihood. Without `sigma2` it is at its best value.
mixed_deviance <- function(s, theta, sigma2 = NULL, reml = TRUE) {
  m <- mixed_at(s, theta)
  df <- if (reml) s$n - s$p else s$n
  if (is.null(sigma2)) sigma2 <- m$rss / df
  m$logdet + (if (reml) 2 * sum(log(diag(m$R))) else 0) + df * log(2 * pi * sigma2) + m$rss / sigma2
}

# Central differences with one step of Richardson's extrapolation.
second_differences <- function(f, x, h) {
  k <- length(x)
  one <- function(h) {
    H <- matrix(0, k, k)
    step <- function(i) replace(numeric(k), i, h[[i]])
    centre <- f(x)
    for (i in seq_len(k)) {
      H[i, i] <- (f(x + step(i)) - 2 * centre + f(x - step(i))) / h[[i]]^2
      for (j in seq_len(i - 1L)) {
        H[i, j] <- H[j, i] <- (f(x + step(i) + step(j)) - f(x + step(i) - step(j)) - f(x - step(i) + step(j)) + f(x - step(i) - step(j))) / (4 * h[[i]] * h[[j]])
      }
    }
    H
  }
  (4 * one(h / 2) - one(h)) / 3
}

first_differences <- function(f, x, h) {
  lapply(seq_along(x), function(i) {
    step <- replace(numeric(length(x)), i, h[[i]])
    at <- function(size) (f(x + size * step) - f(x - size * step)) / (2 * size * h[[i]])
    (4 * at(0.5) - at(1)) / 3
  })
}

mixed_search <- function(s, reml = TRUE) {
  dev <- function(theta) mixed_deviance(s, theta, reml = reml)
  if (s$q == 1L) {
    # Over the share of the places, which lies between 0 and 1.
    at <- function(share) dev(sqrt(share / (1 - share)))
    grid <- c(0, 10^seq(-6, -2, length.out = 9L), seq(0.02, 0.98, by = 0.02), 1 - 10^seq(-2, -8, length.out = 13L))
    values <- vapply(grid, at, 0)
    best <- which.min(values)
    around <- grid[c(max(best - 1L, 1L), min(best + 1L, length(grid)))]
    found <- optimize(at, around, tol = 1e-10)
    share <- if (values[[1L]] <= found$objective + 1e-9) 0 else found$minimum
    return(polish(dev, sqrt(share / (1 - share)), 1L))
  }
  starts <- list(c(1, 0, 1), c(0.3, 0, 0.1), c(2, 0, 0.3), c(1, 0.5, 0.5), c(1, -0.5, 0.5))
  tries <- lapply(starts, function(at) nlminb(at, dev, lower = c(0, -Inf, 0), control = list(iter.max = 500, eval.max = 1000, rel.tol = 1e-13)))
  theta <- tries[[which.min(vapply(tries, `[[`, 0, "objective"))]]$par
  polish(dev, theta, c(1L, 3L))
}

# A few Newton steps, because a search that watches only the function stops too early. An effect
# whose spread is zero stays there.
polish <- function(dev, theta, bounded) {
  zero <- seq_along(theta) %in% bounded & theta < 1e-4
  if (any(zero)) {
    flat <- replace(theta, zero, 0)
    if (dev(flat) <= dev(theta) + 1e-7) theta <- flat else zero[] <- FALSE
  }
  free <- which(!zero)
  if (length(theta) == 3L && theta[[1L]] == 0) free <- setdiff(free, 1L)
  for (i in seq_len(4L)) {
    if (length(free) == 0L) break
    f <- function(x) dev(replace(theta, free, x))
    h <- pmax(abs(theta[free]), 0.05) * 1e-2
    g <- unlist(first_differences(f, theta[free], h))
    step <- tryCatch(solve(second_differences(f, theta[free], h), g), error = function(e) NULL)
    if (is.null(step)) break
    new <- replace(theta, free, theta[free] - step)
    if (any(new[bounded] < 0) || dev(new) > dev(theta) + 1e-9) break
    theta <- new
  }
  list(theta = theta, free = free)
}

fit_mixed <- function(y, X, Z, id, reml = TRUE) {
  s <- mixed_setup(y, X, Z, id)
  if (s$n <= s$p + s$q) fail("too_few_rows")
  found <- mixed_search(s, reml)
  theta <- found$theta
  m <- mixed_at(s, theta)
  df <- if (reml) s$n - s$p else s$n
  sigma2 <- m$rss / df
  if (sigma2 < 1e-12) fail("perfect_fit")
  to_b <- s$to_b
  # In the units of the data. The constant takes back the mean of y.
  b <- as.vector(to_b %*% backsolve(m$R, m$r)) * s$y_size
  b[[1L]] <- b[[1L]] + s$y_centre
  names(b) <- colnames(X)
  covariance <- function(theta, sigma2) {
    half <- to_b %*% backsolve(mixed_at(s, theta)$R, diag(s$p))
    tcrossprod(half) * sigma2 * s$y_size^2
  }
  V <- covariance(theta, sigma2)
  dimnames(V) <- list(names(b), names(b))
  L <- if (s$q == 1L) matrix(theta) else matrix(c(theta[1:2], 0, theta[[3L]]), 2L)
  spread <- s$back %*% tcrossprod(L) %*% t(s$back) * sigma2 * s$y_size^2
  # How uncertain the variances are, and how each one moves the covariance of the coefficients.
  free <- found$free
  at <- c(theta[free], sigma2)
  inside <- seq_along(free)
  full <- function(x) replace(theta, free, x[inside])
  h <- c(pmax(abs(theta[free]), 0.05), sigma2) * 1e-2
  dev <- function(x) mixed_deviance(s, full(x), x[[length(x)]], reml)
  # When the places explain everything there is no top to measure the curve at.
  A <- tryCatch(2 * solve(second_differences(dev, at, h), tol = 1e-30), error = function(e) fail(if (s$n < 50L) "too_few_rows" else "perfect_fit"))
  moves <- first_differences(function(x) covariance(full(x), x[[length(x)]]), at, h)
  list(b = b, V = V, n = s$n, p = s$p, s = s, theta = theta, L = L, sigma2 = sigma2 * s$y_size^2, spread = spread,
    # In the units of the data, so that it can be compared with other programs.
    deviance = mixed_deviance(s, theta, reml = reml) + 2 * df * log(s$y_size) + (if (reml) 2 * sum(log(abs(diag(qr.R(qr(X)))))) - s$p * log(s$n) else 0),
    relative = mixed_deviance(s, theta, reml = reml), flat = mixed_deviance(s, 0 * theta, reml = reml),
    A = A, moves = moves)
}

# Errors that take each place as one piece (Bell and McCaffrey, 2002; Pustejovsky and Tipton, 2018, called CR2), for the same
# coefficients. They hold as well where a factor matters more in some places than in others, or where some places are more
# uneven. The model is only what the correction for few places starts from. For each place and each two coefficients are kept:
# what its people add to the coefficients (`adds`), the spread of that by the model (`own`), and how it hangs together with the
# other places through the coefficients (`pull`).
errors_by_place <- function(fit) {
  s <- fit$s
  M <- fit$V
  X <- s$X
  left <- as.vector(s$y - X %*% fit$b)
  between <- fit$spread[[1L]]
  size <- sqrt(colMeans(X^2))
  pieces <- lapply(split(seq_len(s$n), s$id), function(who) {
    x <- X[who, , drop = FALSE]
    # Everything that differs from no correction happens in the few directions of the factors, however large the place is.
    basis <- qr(sweep(x, 2L, size, "/"))
    U <- qr.Q(basis)[, seq_len(basis$rank), drop = FALSE]
    ux <- crossprod(U, x)
    target <- between * tcrossprod(colSums(U)) + diag(fit$sigma2, ncol(U))
    e <- eigen(target, symmetric = TRUE)
    root <- e$vectors %*% (sqrt(e$values) * t(e$vectors))
    # The share of the spread that the coefficients leave in each direction, from 0 to 1. A direction that they take whole stays
    # out. As a share this does not depend on how much larger the differences between places are than those inside them.
    z <- e$vectors %*% (crossprod(e$vectors, ux) / sqrt(e$values))
    rest <- eigen(diag(ncol(U)) - z %*% M %*% t(z), symmetric = TRUE)
    keep <- rest$values > 1e-9
    correct <- 0 * target
    if (any(keep)) {
      v <- svd(target %*% sweep(rest$vectors[, keep, drop = FALSE], 2L, sqrt(rest$values[keep]), "*"), nv = 0L)
      correct <- root %*% v$u %*% (t(v$u) / v$d) %*% root
    }
    E <- correct %*% solve(target, ux, tol = 1e-30) %*% M
    list(adds = as.vector(crossprod(E, crossprod(U, left[who]))), own = crossprod(E, target %*% E), pull = crossprod(ux, E))
  })
  p <- s$p
  stack <- function(what) array(unlist(lapply(pieces, `[[`, what), use.names = FALSE), c(p, p, length(pieces)))
  adds <- vapply(pieces, `[[`, numeric(p), "adds")
  V <- tcrossprod(matrix(adds, p))
  dimnames(V) <- dimnames(M)
  list(V = V, M = M, own = stack("own"), pull = stack("pull"))
}

# How two sums of coefficients hang together in each place, and what each place takes from the others.
place_parts <- function(e, a, b) {
  through <- function(w) matrix(apply(e$pull, 3L, function(R) R %*% w), nrow(e$M))
  ka <- through(a)
  kb <- through(b)
  list(own = apply(e$own, 3L, function(Q) sum(a * (Q %*% b))), a = ka, b = kb, taken = colSums(ka * (e$M %*% kb)))
}
# The variance of one cell of the matrix of errors, in units of what the model expects. For one sum of coefficients that is
# twice the square of its variance over Satterthwaite's degrees of freedom.
place_spread <- function(e, a, b) {
  aa <- place_parts(e, a, a)
  bb <- place_parts(e, b, b)
  ab <- place_parts(e, a, b)
  across <- function(x, y) e$M %*% tcrossprod(x, y)
  one <- sum(aa$own * bb$own - aa$own * bb$taken - bb$own * aa$taken) + sum(across(ab$a, ab$b) * t(across(ab$b, ab$a)))
  two <- sum(ab$own^2 - 2 * ab$own * ab$taken) + sum(across(ab$b, ab$a) * t(across(ab$b, ab$a)))
  one + two
}
# Whether every coefficient has more than one place to learn its error from.
stop_without_places <- function(e) {
  short <- vapply(seq_len(nrow(e$M)), function(k) {
    w <- as.numeric(seq_len(nrow(e$M)) == k)
    at <- place_parts(e, w, w)
    abs(sum(at$own - at$taken) / e$M[k, k] - 1)
  }, 0)
  if (all(short <= 1e-6)) return(invisible())
  # One group in one place disturbs the other coefficients a little too, so the one that lacks most is named.
  # The constant is no column of the person. It hangs on one place whenever the group that the others are compared with does.
  of <- sub("[=|].*", "", rownames(e$M))
  named <- if (any(short > 1e-6 & of != "constant")) of != "constant" else TRUE
  fail("errors_by_place_unavailable", of[named][[which.max(short[named])]])
}

# Satterthwaite's degrees of freedom of one weighted sum of coefficients.
mixed_df <- function(fit, weights) {
  if (!is.null(fit$by_place)) return(2 * sum(weights * (fit$by_place$M %*% weights))^2 / place_spread(fit$by_place, weights, weights))
  v <- sum(weights * (fit$V %*% weights))
  g <- vapply(fit$moves, function(M) sum(weights * (M %*% weights)), 0)
  max(2 * v^2 / sum(g * (fit$A %*% g)), 1)
}

mixed_estimate <- function(fit, weights) {
  b <- sum(weights * fit$b)
  se <- sqrt(sum(weights * ((if (is.null(fit$by_place)) fit$V else fit$by_place$V) %*% weights)))
  df <- mixed_df(fit, weights)
  half <- qt(ENDS[[2L]], df) * se
  list(b = b, se = se, df = df, t = b / se, p = 2 * pt(-abs(b / se), df), ci_low = b - half, ci_high = b + half)
}

# Whether several coefficients are all zero.
mixed_joint <- function(fit, terms) {
  L <- diag(fit$p)[match(terms, names(fit$b)), , drop = FALSE]
  k <- nrow(L)
  if (!is.null(fit$by_place)) return(place_joint(fit, L))
  e <- eigen(L %*% fit$V %*% t(L), symmetric = TRUE)
  rows <- crossprod(e$vectors, L)
  f <- sum((rows %*% fit$b)^2 / e$values) / k
  nu <- apply(rows, 1L, function(w) mixed_df(fit, w))
  df2 <- if (k == 1L) nu else {
    E <- sum(ifelse(nu > 2, nu / (nu - 2), 0))
    if (E > k) 2 * E / (E - k) else 2
  }
  list(f = f, df1 = k, df2 = df2, p = pf(f, k, df2, lower.tail = FALSE))
}

# The same with errors by place: Hotelling's T squared, with the degrees of freedom of Tipton and Pustejovsky (2015).
place_joint <- function(fit, L) {
  k <- nrow(L)
  e <- eigen(L %*% fit$by_place$M %*% t(L), symmetric = TRUE)
  C <- e$vectors %*% (t(e$vectors) / sqrt(e$values)) %*% L
  spread <- sum(outer(seq_len(k), seq_len(k), Vectorize(function(a, b) place_spread(fit$by_place, C[a, ], C[b, ]))))
  eta <- k * (k + 1) / spread
  b <- L %*% fit$b
  q <- sum(b * solve(L %*% fit$by_place$V %*% t(L), b, tol = 1e-30))
  # Too few places for a test of all these groups at once.
  if (eta - k + 1 <= 0) return(list(f = NA_real_, df1 = k, df2 = NA_real_, p = NA_real_))
  f <- (eta - k + 1) / (eta * k) * q
  list(f = f, df1 = k, df2 = eta - k + 1, p = pf(f, k, eta - k + 1, lower.tail = FALSE))
}

put_mixed_coefficients <- function(table, fit) {
  for (term in names(fit$b)) do.call(put, c(list(table, term), mixed_estimate(fit, as.numeric(names(fit$b) == term))))
}

# One line for each category with more than two groups, whose coefficients have no single test.
put_factor_tests <- function(table, fit, parts) {
  for (v in names(parts)) if (length(parts[[v]]) > 1L) do.call(put, c(list(table, v), mixed_joint(fit, parts[[v]])))
}

# Columns for the chosen factors, and which of them came from which factor.
code_factors <- function(data, keys) {
  X <- lapply(keys, function(v) code_column(data[[v]], v))
  names(X) <- keys
  list(X = do.call(cbind, c(list(matrix(0, nrow(data), 0L)), unname(X))), parts = lapply(X, colnames))
}

nested <- function(data) {
  yv <- opts$outcome
  gv <- opts$group
  xs <- opts$predictors
  data <- complete_rows(data[c(yv, gv, xs)])
  if (nrow(data) < 3L) fail("too_few_rows")
  y <- data[[yv]]
  check_quantity(y, yv)
  id <- match(data[[gv]], unique(data[[gv]]))
  size <- tabulate(id)
  places <- length(size)
  if (places < MIN_PLACES) fail("too_few_places", gv)
  if (max(size) < 2L) fail("one_per_place", gv)
  put("places", "people", n = length(y), places = places, fewest = min(size), mean = mean(size), most = max(size))
  if (places < FEW_PLACES) note("few_places", places) else if (places < SOME_PLACES) note("some_places", places)

  one <- matrix(1, length(y), 1L, dimnames = list(NULL, "constant"))
  empty <- fit_mixed(y, one, one, id)
  share <- function(fit) fit$spread[[1L]] / (fit$spread[[1L]] + fit$sigma2)
  icc <- share(empty)
  # The values of the share that the likelihood does not rule out.
  above <- function(x) mixed_deviance(empty$s, sqrt(x / (1 - x))) - empty$relative - qchisq(LEVEL, 1)
  ci <- c(
    if (icc == 0 || above(0) <= 0) 0 else uniroot(above, c(0, icc), tol = 1e-10)$root,
    uniroot(above, c(icc, 1 - 1e-9), tol = 1e-10)$root
  )
  # A variance cannot be negative, so half of the chance distribution sits at zero.
  lr <- max(empty$flat - empty$relative, 0)
  put("place_share", "icc", icc = icc, ci_low = ci[[1L]], ci_high = ci[[2L]], chi2 = lr,
    p = if (lr == 0) 1 else pchisq(lr, 1, lower.tail = FALSE) / 2, design_effect = 1 + (mean(size) - 1) * icc)

  fit <- empty
  if (length(xs) > 0L) {
    coded <- code_factors(data, xs)
    X <- coded$X
    ordinary <- fit_ols(y, X)
    warn_about_overlap(X)
    if (identical(opts$split, "yes")) {
      # Each factor as the place's average, and as the distance of a person from it.
      split <- lapply(colnames(X), function(v) {
        average <- (rowsum(X[, v], id) / size)[id]
        own <- X[, v] - average
        if (max(abs(own)) <= 1e-10 * max(abs(X[, v]))) return(X[, v, drop = FALSE])
        both <- cbind(own, average)
        colnames(both) <- paste(v, c("within", "between"), sep = "|")
        if (is_constant(average)) both[, 1L, drop = FALSE] else both
      })
      names(split) <- colnames(X)
      X <- do.call(cbind, unname(split))
      coded$parts <- list()
    }
    # A place says nothing more about a factor that is the same for everyone in it.
    fixed <- vapply(colnames(coded$X), function(v) all(abs(coded$X[, v] - coded$X[match(id, id), v]) < 1e-12), NA)
    if (sum(fixed) + 1L >= places) fail("too_few_places_for_factors")
    # The error inside places comes from what the factors leave open there. With nothing left the search runs to an error of
    # almost zero, and any chance pattern then looks certain.
    inside <- X - (rowsum(X, id) / size)[id, , drop = FALSE]
    # Rounding leaves a trace of a factor that is the same for a whole place, and no more.
    inside[, apply(abs(inside), 2, max) <= 1e-10 * apply(abs(X), 2, max)] <- 0
    if (qr(inside)$rank >= length(y) - places) fail("nothing_left_inside", gv)
    fit <- fit_mixed(y, cbind(one, X), one, id)
    put_mixed_coefficients("nested_coefficients", fit)
    put_factor_tests("nested_tests", fit, coded$parts)
    # Beside the errors of the model, never in their place: whoever does not know these tables still reads true words.
    if (identical(opts$errors, "places")) {
      cautious <- fit
      cautious$by_place <- errors_by_place(fit)
      stop_without_places(cautious$by_place)
      put_mixed_coefficients("nested_by_place", cautious)
      put_factor_tests("nested_place_tests", cautious, coded$parts)
      # Two groups of three places have 4 degrees of freedom but for rounding.
      few <- function(df) is.na(df) || df < FEW_DF - 1e-6
      unsure <- vapply(colnames(X), function(v) few(mixed_df(cautious, as.numeric(names(fit$b) == v))), NA)
      # A factor in two ways keeps the name of its side: the one inside the places can stand where the other cannot.
      for (v in unique(sub("=[^|]*", "", colnames(X)[unsure]))) note("few_places_behind", v)
      # A test of several groups at once needs more places than each of them alone.
      for (v in names(coded$parts)) if (length(coded$parts[[v]]) > 1L && few(mixed_joint(cautious, coded$parts[[v]])$df2)) note("few_places_whole", v)
    }
    if (!identical(opts$split, "yes")) {
      for (v in colnames(X)) {
        a <- estimate(ordinary, setNames(1, v))
        b <- mixed_estimate(fit, as.numeric(names(fit$b) == v))
        put("nested_ordinary", v, b_plain = a$b, se_plain = a$se, p_plain = a$p, b_nested = b$b, se_nested = b$se, p_nested = b$p)
      }
    }
    explained <- var(as.vector(fit$s$X %*% fit$b))
    all <- explained + fit$spread[[1L]] + fit$sigma2
    put("nested_model", "model", r2_factors = explained / all, r2_all = (explained + fit$spread[[1L]]) / all)
  }
  cells <- function(f) list(places = f$spread[[1L]], people = f$sigma2)
  for (row in c("places", "people")) {
    now <- list("nested_variance", row, before = cells(empty)[[row]])
    if (length(xs) > 0L) now$after <- cells(fit)[[row]]
    do.call(put, now)
  }
  if (fit$spread[[1L]] == 0) note("places_alike")
  if (length(xs) > 0L) attempt(for (v in changes_by_place(y, coded$X[, !fixed, drop = FALSE], id)) note("changes_by_place", v))
}

# The model gives every place the same line. Where a factor matters more in some places than in others, its error counts
# people as if they had one line, and comes out too small. Two things together say so: lines of their own fit clearly
# better, and errors that take each place as one piece are clearly larger. Gives the factors. Places differ in their
# level anyway, so everything is taken from the average of the place.
changes_by_place <- function(y, X, id) {
  size <- tabulate(id)
  inside <- function(x) x - (rowsum(x, id) / size)[id, , drop = FALSE]
  X <- inside(X)
  y <- inside(cbind(y))
  line <- qr(X)
  left <- qr.resid(line, y)
  factors <- unique(sub("=.*", "", colnames(X)))
  Filter(function(v) {
    own <- which(sub("=.*", "", colnames(X)) == v)
    if (length(own) > 1L) return(FALSE)
    x <- X[, own]
    others <- X[, -own, drop = FALSE]
    varies <- as.vector(rowsum(x^2, id))
    lines <- sum(varies > 1e-10 * max(varies))
    df <- length(y) - length(size) - lines - ncol(others)
    if (lines < 3L || df < 10L) return(FALSE)
    # What a line for each place leaves over, of the result and of the other factors.
    beyond <- function(m) m - x * (rowsum(m * x, id) / ifelse(varies > 1e-10 * max(varies), varies, Inf))[id, , drop = FALSE]
    rest <- qr(beyond(others))
    own_lines_fit <- function(left) {
      left <- qr.resid(line, inside(cbind(left)))
      over <- sum(qr.resid(rest, beyond(left))^2)
      p <- pf(max(sum(left^2) - over, 0) / (lines - 1) / (over / df), lines - 1, df, lower.tail = FALSE)
      isTRUE(p < SURE_OF_IT / length(factors))
    }
    # A few people far from the line can look like a place of its own, but not by ranks.
    if (!own_lines_fit(left) || !own_lines_fit(rank(left))) return(FALSE)
    x <- qr.resid(qr(others), x)
    whole <- sqrt(sum(rowsum(x * left, id)^2) * lines / (lines - 1))
    whole >= TOO_SMALL_ERRORS * sqrt(sum(x^2) * sum(left^2) / (df + lines - 1))
  }, factors)
}

# The slope of each person and how sure it is, with the uncertainty of the coefficients included.
person_slopes <- function(fit, slope_of) {
  s <- fit$s
  L <- fit$L
  n <- s$groups
  slope <- se <- numeric(n)
  Zy <- rowsum(s$Z * as.vector(s$y - s$X %*% fit$b), s$id, reorder = FALSE)
  ZX <- lapply(1:2, function(k) rowsum(s$Z[, k] * s$X, s$id, reorder = FALSE))
  for (j in seq_len(n)) {
    ZZ <- rbind(s$ZZ[[1L]][j, ], s$ZZ[[2L]][j, ])
    K <- L %*% solve(diag(2L) + t(L) %*% ZZ %*% L, t(L))
    to <- s$back[2L, , drop = FALSE] %*% K
    w <- slope_of[j, ]
    g <- w - as.vector(to %*% rbind(ZX[[1L]][j, ], ZX[[2L]][j, ]))
    slope[[j]] <- sum(w * fit$b) + sum(to * Zy[j, ])
    se[[j]] <- sqrt(as.vector(to %*% s$back[2L, ]) * fit$sigma2 + sum(g * (fit$V %*% g)))
  }
  list(slope = slope, se = se)
}

growth <- function(data) {
  times <- as.numeric(opts$times)
  waves <- opts$variables
  reasons <- opts$others
  k <- length(waves)
  M <- as.matrix(data[waves])
  # One answer says nothing about change, but it helps to place the start.
  row <- which(rowSums(!is.na(M)) > 0L & rowSums(is.na(data[reasons])) == 0L)
  if (length(row) < nrow(data)) note("excluded_rows", nrow(data) - length(row))
  put("_n", "used", value = length(row))
  M <- M[row, , drop = FALSE]
  if (sum(rowSums(!is.na(M)) >= 2L) < 10L) fail("too_few_followed")
  for (i in seq_len(k)) {
    x <- M[!is.na(M[, i]), i]
    if (length(x) < 2L) fail("no_values", waves[[i]])
    put("growth_means", waves[[i]], time = times[[i]], n = length(x), mean = mean(x), sd = sd(x))
  }
  if (any(rowSums(!is.na(M)) < k)) note("partly_followed", sum(rowSums(!is.na(M)) < k))

  coded <- code_factors(data[row, , drop = FALSE], reasons)
  R <- coded$X
  for (v in reasons) if (!v %in% opts$categorical) {
    R[, v] <- R[, v] - mean(R[, v])
    note("centred", v)
  }
  here <- which(!is.na(M), arr.ind = TRUE)
  here <- here[order(here[, 1L], here[, 2L]), , drop = FALSE]
  person <- here[, 1L]
  # Counted from the first measurement, or the start of everyone would be at time 0, which can lie far
  # before the study: with years as times, two thousand years before it.
  t <- times[here[, 2L]] - times[[1L]]
  y <- M[here]
  if (is_constant(y)) fail("constant_column", waves[[1L]])
  R_long <- R[person, , drop = FALSE]
  X <- cbind(1, t, R_long, R_long * t)
  by_time <- if (ncol(R) > 0L) paste(colnames(R), "time", sep = "|")
  colnames(X) <- c("start", "step", colnames(R), by_time)
  Z <- cbind(1, t)
  fit <- fit_mixed(y, X, Z, person)
  put_mixed_coefficients("growth_coefficients", fit)
  put_factor_tests("growth_tests", fit, lapply(coded$parts, paste, "time", sep = "|"))

  # Do people differ in how much they change? Compared with everyone changing alike.
  alike <- fit_mixed(y, X, Z[, 1L, drop = FALSE], person)
  lr <- max(alike$relative - fit$relative, 0)
  sds <- sqrt(diag(fit$spread))
  put("growth_spread", "start", sd = sds[[1L]])
  put("growth_spread", "step", sd = sds[[2L]], chi2 = lr,
    p = (pchisq(lr, 1, lower.tail = FALSE) + pchisq(lr, 2, lower.tail = FALSE)) / 2)
  put("growth_spread", "leftover", sd = sqrt(fit$sigma2))
  if (all(sds > 0)) put("growth_link", "start_step", r = fit$spread[1L, 2L] / prod(sds))
  if (any(fit$theta[c(1L, 3L)] < 1e-4)) note("growth_edge")

  # Is a straight line enough? The same model with a free average at each time, by full likelihood.
  steps <- vapply(seq_len(k)[-(1:2)], function(i) as.numeric(here[, 2L] == i), numeric(length(y)))
  line <- fit_mixed(y, X, Z, person, reml = FALSE)
  free <- fit_mixed(y, cbind(X, steps), Z, person, reml = FALSE)
  bend <- max(line$relative - free$relative, 0)
  put("growth_line", "line", chi2 = bend, df = k - 2L, p = pchisq(bend, k - 2L, lower.tail = FALSE))

  own <- person_slopes(fit, cbind(0, 1, matrix(0, length(row), ncol(R)), R))
  sure <- qnorm(ENDS[[2L]]) * own$se
  way <- ifelse(own$slope - sure > 0, "up", ifelse(own$slope + sure < 0, "down", "unclear"))
  put_ways <- function(label, who) {
    count <- vapply(c("up", "unclear", "down"), function(w) sum(way[who] == w), 0)
    do.call(put, c(list("growth_people", label, n = sum(who)), as.list(count)))
  }
  put_ways("total", rep(TRUE, length(way)))
  for (v in intersect(reasons, opts$categorical)) {
    x <- data[[v]][row]
    for (l in sort(unique(x))) put_ways(level_ref(v, l), x == l)
  }
  clear <- which(way != "unclear")
  for (w in c("up", "down")) {
    of <- clear[way[clear] == w]
    for (i in of[order(-abs(own$slope[of]))]) {
      put(paste0("growth_", w), as.character(row[[i]]), slope = own$slope[[i]], ci_low = own$slope[[i]] - sure[[i]], ci_high = own$slope[[i]] + sure[[i]])
    }
  }
  # The drawing: one straight line for each group of the first category, or one for everyone.
  first <- intersect(reasons, opts$categorical)
  ends <- range(times)
  draw <- function(label, r) {
    at <- vapply(ends - times[[1L]], function(u) sum(c(1, u, r, r * u) * fit$b), 0)
    put("growth_lines", label, x_low = ends[[1L]], y_low = at[[1L]], x_high = ends[[2L]], y_high = at[[2L]])
  }
  if (length(first) > 0L) {
    x <- data[[first[[1L]]]][row]
    for (l in sort(unique(x))) draw(level_ref(first[[1L]], l), colMeans(R[x == l, , drop = FALSE]))
  } else {
    draw("everyone", rep(0, ncol(R)))
  }
}
