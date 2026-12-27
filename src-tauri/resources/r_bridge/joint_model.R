# Thesis Studio: the person's own model tested on the correlation tables of published studies
# (two-stage meta-analytic structural equation modelling). Read by analyze_data.R.
#
# data.csv has one row for each study: the correlations below the diagonal, row by row, then the
# number of people. A study may leave correlations out.
#
# First all tables become one, with random effects by maximum likelihood (Cheung and Chan, 2005;
# Cheung, 2014). Then the arrows are fitted to that one table by weighted least squares, so that a
# correlation known from many people counts for more than one known from few.

# Below this many studies, intervals are too narrow when the studies differ: in made-up tables whose true correlations
# differed by .1, those of the arrows held the truth in 80, 86, 90 and 92 of 100 trials with 4, 6, 10 and 20 studies.
ENOUGH_STUDIES <- 20L

published_model <- function(data) {
  p <- as.integer(opts$measures)
  arrows <- do.call(rbind, lapply(strsplit(opts$arrows, "-", fixed = TRUE), as.integer))
  n <- data[[ncol(data)]]
  R <- unname(as.matrix(data[-ncol(data)]))
  k <- nrow(R)
  pairs <- joint_pairs(p)
  pair_ref <- function(i) sprintf("V%d|V%d", pairs[i, 1L], pairs[i, 2L])
  put("_n", "used", value = sum(n))
  known <- colSums(!is.na(R))
  if (any(known == 0L)) fail("pair_in_no_study", pair_ref(which(known == 0L)[[1L]]))
  for (i in which(!apply(R, 1L, joint_possible, p = p, pairs = pairs))) note("impossible_table", paste0("study", i))
  if (any(known == 1L)) note("one_study_pairs", sum(known == 1L))

  one <- joint_table(R, n, p, pairs)
  if (is.null(one)) fail("tables_do_not_fit")
  z <- qnorm(ENDS[[2L]])
  for (i in seq_len(k)) put("joint_studies", paste0("study", i), n = n[[i]], given = sum(!is.na(R[i, ])))
  se <- sqrt(diag(one$V))
  for (i in seq_len(nrow(pairs))) {
    has <- !is.na(R[, i])
    far <- sqrt(one$tau2[[i]] + se[[i]]^2)
    put("joint_pooled", pair_ref(i), studies = sum(has), n = sum(n[has]), r = one$r[[i]], ci_low = one$r[[i]] - z * se[[i]], ci_high = one$r[[i]] + z * se[[i]],
      tau = if (sum(has) > 1L) sqrt(one$tau2[[i]]) else NA_real_,
      new_low = if (sum(has) > 2L) max(-1, one$r[[i]] - z * far) else NA_real_, new_high = if (sum(has) > 2L) min(1, one$r[[i]] + z * far) else NA_real_)
  }
  q_df <- sum(known) - nrow(pairs)
  q_p <- if (q_df > 0L) pchisq(one$q, q_df, lower.tail = FALSE) else 1
  if (q_df > 0L) put("joint_spread", "between", q = one$q, df = q_df, p = q_p)
  if (k < 5L || (k < ENOUGH_STUDIES && q_p < 0.05)) note("few_studies", k)

  m <- joint_layout(p, arrows, pairs)
  fit <- joint_fit(one$r, one$V, m)
  if (is.null(fit)) fail("model_not_found")
  df <- nrow(pairs) - length(fit$theta)
  alone <- sum(one$r * solve(one$V, one$r))
  df_alone <- nrow(pairs)
  if (df == 0L) note("model_always_fits") else {
    over <- max(0, fit$chi - df)
    over_alone <- max(over, alone - df_alone)
    put("joint_fit", "chi_square", value = fit$chi, df = df, p = pchisq(fit$chi, df, lower.tail = FALSE))
    close <- sem_rmsea(fit$chi, df, sum(n))
    put("joint_fit", "rmsea", value = close$rmsea, ci_low = close$low, ci_high = close$high)
    put("joint_fit", "cfi", value = if (over_alone > 0) 1 - over / over_alone else 1)
    put("joint_fit", "srmr", value = sqrt(sum((one$r - fit$rho)^2) / (p * (p + 1) / 2)))
    left <- one$r - fit$rho
    worst <- which.max(abs(left))
    put("joint_left", pair_ref(worst), seen = one$r[[worst]], expected = fit$rho[[worst]], left = left[[worst]])
  }

  C <- solve(fit$information)
  se <- sqrt(diag(C))
  # The same arrows without each study in turn.
  others <- if (k > 2L) lapply(seq_len(k), function(i) {
    if (any(colSums(!is.na(R[-i, , drop = FALSE])) == 0L)) return(NULL)
    rest <- joint_table(R[-i, , drop = FALSE], n[-i], p, pairs)
    if (is.null(rest)) NULL else joint_fit(rest$r, rest$V, m)$theta
  })
  others <- do.call(rbind, others)
  for (a in seq_len(nrow(m$arrows))) {
    at <- m$free + a
    b <- fit$theta[[at]]
    cells <- list("joint_paths", sprintf("V%d|V%d", m$arrows[a, 1L], m$arrows[a, 2L]), beta = b, se = se[[at]], ci_low = b - z * se[[at]], ci_high = b + z * se[[at]],
      z = b / se[[at]], p = 2 * pnorm(-abs(b / se[[at]])))
    if (!is.null(others)) cells <- c(cells, lowest_without = min(others[, at]), highest_without = max(others[, at]))
    do.call(put, cells)
  }
  if (k > 2L) note("studies_left_out", if (is.null(others)) 0 else nrow(others))
  for (j in m$order) {
    b <- fit$theta[m$free + which(m$arrows[, 2L] == j)]
    if (length(b) > 0L) put("joint_explained", paste0("V", j), r2 = joint_implied(fit$theta, m)$explained[[j]])
  }

  routes <- function(theta) {
    B <- matrix(0, p, p)
    B[m$arrows] <- theta[m$free + seq_len(nrow(m$arrows))]
    total <- solve(diag(p) - B) - diag(p)
    list(through = total - B, total = total)
  }
  now <- routes(fit$theta)
  # Pairs with a route through another measure, whatever its size.
  open <- which(routes(replace(rep(1, length(fit$theta)), seq_len(m$free), 0))$through > 0.5, arr.ind = TRUE)
  for (i in seq_len(nrow(open))) {
    at <- open[i, , drop = FALSE]
    cells <- list("joint_through", sprintf("V%d|V%d", at[[1L]], at[[2L]]))
    for (what in c("through", "total")) {
      slope <- vapply(seq_along(fit$theta), function(j) {
        h <- 1e-5
        up <- replace(fit$theta, j, fit$theta[[j]] + h)
        down <- replace(fit$theta, j, fit$theta[[j]] - h)
        (routes(up)[[what]][at] - routes(down)[[what]][at]) / (2 * h)
      }, 0)
      value <- now[[what]][at]
      s <- sqrt(drop(slope %*% C %*% slope))
      found <- list(value, value - z * s, value + z * s, 2 * pnorm(-abs(value / s)))
      names(found) <- if (what == "through") c("indirect", "ci_low", "ci_high", "p") else c("total", "total_low", "total_high", "total_p")
      cells <- c(cells, found)
    }
    do.call(put, cells)
  }
}

# The places below the diagonal, row by row: the later measure second.
joint_pairs <- function(p) do.call(rbind, lapply(2:p, function(i) cbind(seq_len(i - 1L), i)))

joint_square <- function(r, p, pairs) {
  R <- diag(p)
  R[pairs] <- r
  R[pairs[, 2:1, drop = FALSE]] <- r
  R
}

# Can these correlations come from the same people? Looks at the measures that have all their pairs.
joint_possible <- function(r, p, pairs) {
  R <- joint_square(r, p, pairs)
  while (anyNA(R)) {
    worst <- which.max(colSums(is.na(R)))
    R <- R[-worst, -worst, drop = FALSE]
  }
  min(eigen(R, symmetric = TRUE, only.values = TRUE)$values) > 1e-8
}

# How the correlations of one sample move together, for one person (Olkin and Siotani, 1976).
joint_scatter <- function(R, pairs) {
  m <- nrow(pairs)
  V <- matrix(0, m, m)
  for (a in seq_len(m)) for (b in seq_len(a)) {
    i <- pairs[a, 1L]
    j <- pairs[a, 2L]
    g <- pairs[b, 1L]
    h <- pairs[b, 2L]
    V[a, b] <- V[b, a] <- 0.5 * R[i, j] * R[g, h] * (R[i, g]^2 + R[i, h]^2 + R[j, g]^2 + R[j, h]^2) + R[i, g] * R[j, h] + R[i, h] * R[j, g] -
      R[i, j] * (R[i, g] * R[i, h] + R[j, g] * R[j, h]) - R[g, h] * (R[i, g] * R[j, g] + R[i, h] * R[j, h])
  }
  V
}

# One table from all studies: the average correlations, their spread between studies and their errors.
joint_table <- function(R, n, p, pairs) {
  has <- !is.na(R)
  first <- colSums(R * n, na.rm = TRUE) / colSums(has * n)
  start <- joint_square(first, p, pairs)
  if (min(eigen(start, symmetric = TRUE, only.values = TRUE)$values) < 1e-8) return(NULL)
  scatter <- joint_scatter(start, pairs)
  m <- ncol(R)
  look <- function(tau2) {
    A <- matrix(0, m, m)
    b <- numeric(m)
    each <- vector("list", nrow(R))
    size <- 0
    for (i in seq_len(nrow(R))) {
      at <- which(has[i, ])
      if (length(at) == 0L) next
      root <- chol(scatter[at, at, drop = FALSE] / n[[i]] + diag(tau2[at], length(at)))
      W <- chol2inv(root)
      size <- size + 2 * sum(log(diag(root)))
      A[at, at] <- A[at, at] + W
      b[at] <- b[at] + W %*% R[i, at]
      each[[i]] <- list(at = at, W = W)
    }
    V <- chol2inv(chol(A))
    r <- drop(V %*% b)
    q <- 0
    slope <- numeric(m)
    J <- matrix(0, m, m)
    for (i in seq_along(each)) if (!is.null(each[[i]])) {
      at <- each[[i]]$at
      W <- each[[i]]$W
      e <- R[i, at] - r[at]
      We <- drop(W %*% e)
      q <- q + sum(e * We)
      slope[at] <- slope[at] + (We^2 - diag(W)) / 2
      J[at, at] <- J[at, at] + W^2 / 2
    }
    list(r = r, V = V, q = q, cost = (size + q) / 2, slope = slope, J = J)
  }
  common <- look(numeric(m))
  # A correlation from one study says nothing about the spread between studies.
  free <- colSums(has) > 1L
  tau2 <- ifelse(free, pmax(1e-4, apply(R, 2L, var, na.rm = TRUE)), 0)
  now <- look(tau2)
  for (round in seq_len(500L)) {
    # A spread of zero stays there as long as the likelihood would push it below.
    moving <- free & !(tau2 <= 0 & now$slope <= 0)
    if (!any(moving) || max(abs(now$slope[moving] * pmax(tau2[moving], 1e-6))) < 1e-9) break
    step <- numeric(m)
    step[moving] <- solve(now$J[moving, moving, drop = FALSE], now$slope[moving])
    better <- FALSE
    for (half in 0:30) {
      try <- pmax(0, tau2 + step / 2^half)
      then <- look(try)
      if (then$cost < now$cost) {
        better <- TRUE
        break
      }
    }
    if (!better) break
    small <- now$cost - then$cost < 1e-13 * (1 + abs(now$cost))
    tau2 <- try
    now <- then
    if (small) break
  }
  if (common$cost <= now$cost) {
    tau2 <- numeric(m)
    now <- common
  }
  list(r = now$r, V = now$V, tau2 = tau2, q = common$q)
}

# Which numbers the arrows leave free: the correlations among the measures that no arrow reaches,
# then one number for each arrow. `order` puts causes before results.
joint_layout <- function(p, arrows, pairs) {
  order <- integer()
  while (length(order) < p) {
    left <- setdiff(seq_len(p), order)
    waiting <- vapply(left, function(j) any(arrows[arrows[, 2L] == j, 1L] %in% left), NA)
    order <- c(order, left[!waiting])
  }
  outside <- setdiff(seq_len(p), arrows[, 2L])
  loose <- which(pairs[, 1L] %in% outside & pairs[, 2L] %in% outside)
  list(p = p, arrows = arrows, order = c(outside, setdiff(order, outside)), outside = outside, loose = loose, free = length(loose), pairs = pairs)
}

# The correlations that the arrows lead to, and how each one moves with every free number.
joint_implied <- function(theta, m) {
  p <- m$p
  count <- length(theta)
  R <- diag(p)
  D <- array(0, c(p, p, count))
  for (i in seq_len(m$free)) {
    at <- m$pairs[m$loose[[i]], ]
    R[at[[1L]], at[[2L]]] <- R[at[[2L]], at[[1L]]] <- theta[[i]]
    D[at[[1L]], at[[2L]], i] <- D[at[[2L]], at[[1L]], i] <- 1
  }
  explained <- numeric(p)
  done <- m$outside
  for (j in setdiff(m$order, m$outside)) {
    own <- which(m$arrows[, 2L] == j)
    from <- m$arrows[own, 1L]
    b <- theta[m$free + own]
    R[j, done] <- R[done, j] <- drop(b %*% R[from, done, drop = FALSE])
    for (t in seq_len(count)) D[j, done, t] <- D[done, j, t] <- drop(b %*% matrix(D[from, done, t], length(from)))
    for (a in seq_along(own)) {
      t <- m$free + own[[a]]
      D[j, done, t] <- D[done, j, t] <- D[j, done, t] + R[from[[a]], done]
    }
    explained[[j]] <- sum(b * R[j, from])
    done <- c(done, j)
  }
  list(rho = R[m$pairs], slope = apply(D, 3L, function(d) d[m$pairs]), explained = explained)
}

joint_fit <- function(r, V, m) {
  W <- chol2inv(chol(V))
  R <- joint_square(r, m$p, m$pairs)
  theta <- r[m$loose]
  for (a in seq_len(nrow(m$arrows))) {
    from <- m$arrows[m$arrows[, 2L] == m$arrows[a, 2L], 1L]
    slopes <- tryCatch(solve(R[from, from, drop = FALSE], R[from, m$arrows[a, 2L]]), error = function(e) NULL)
    if (is.null(slopes)) return(NULL)
    theta <- c(theta, slopes[[match(m$arrows[a, 1L], from)]])
  }
  look <- function(theta) {
    now <- joint_implied(theta, m)
    now$slope <- matrix(now$slope, length(r))
    e <- r - now$rho
    c(now, list(e = e, chi = if (all(now$explained < 1) && all(abs(now$rho) < 1)) sum(e * (W %*% e)) else Inf))
  }
  now <- look(theta)
  if (!is.finite(now$chi)) return(NULL)
  for (round in seq_len(200L)) {
    information <- crossprod(now$slope, W %*% now$slope)
    step <- tryCatch(drop(solve(information, crossprod(now$slope, W %*% now$e))), error = function(e) NULL)
    if (is.null(step)) return(NULL)
    better <- FALSE
    for (half in 0:30) {
      then <- look(theta + step / 2^half)
      if (then$chi <= now$chi) {
        better <- TRUE
        break
      }
    }
    if (!better) break
    theta <- theta + step / 2^half
    now <- then
    if (max(abs(step)) < 1e-10) break
  }
  list(theta = theta, chi = now$chi, rho = now$rho, information = crossprod(now$slope, W %*% now$slope))
}
