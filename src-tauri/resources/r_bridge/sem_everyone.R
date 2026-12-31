# Thesis Studio: the covariance model of sem.R for everybody who answered at least one item, also where items were
# skipped (full information maximum likelihood, FIML). Read by analyze_data.R after pls.R, sem.R and pls_printout.R.
#
# Written from the published formulas: Arbuckle (1996) for the likelihood, in which each person counts with the items that
# they answered, Dempster, Laird & Rubin (1977) for the covariances without a model, Varadhan & Roland (2008) for longer
# steps on that way, and Kenward & Molenberghs (1998) for the errors: with skipped answers they have to come from the
# curvature that is really there, not from the expected one. Nothing is filled in.
#
# It holds when the chance to skip an item depends only on answers that are in the model. Here covariances and chi-square
# go by n, because the likelihood is that of the people themselves (AMOS and lavaan do the same with skipped answers).

# The people sorted by which items they answered. For each kind: the items, the share of the people, their average and
# their covariances.
everyone_kinds <- function(X) {
  seen <- !is.na(X)
  # The same kinds in the same order on every computer.
  kind <- apply(seen, 1L, function(r) paste(as.integer(r), collapse = ""))
  lapply(split(seq_len(nrow(X)), factor(kind, unique(kind))), function(rows) {
    o <- which(seen[rows[[1L]], ])
    D <- X[rows, o, drop = FALSE]
    middle <- colMeans(D)
    list(o = o, share = length(rows) / nrow(X), middle = middle, S = crossprod(D) / length(rows) - tcrossprod(middle))
  })
}

# Minus twice the likelihood of one person, without the part that is the same for every model. Inf where it has no value.
everyone_far <- function(kinds, mu, S) {
  far <- 0
  for (g in kinds) {
    root <- tryCatch(chol(S[g$o, g$o, drop = FALSE]), error = function(e) NULL)
    if (is.null(root)) return(Inf)
    r <- g$middle - mu[g$o]
    far <- far + g$share * (2 * sum(log(diag(root))) + sum(chol2inv(root) * (g$S + tcrossprod(r))))
  }
  far
}

# The averages and covariances behind the answers without any model. NULL when they do not settle, which means that some
# items were hardly ever answered by the same people.
EVERYONE_ROUNDS <- 3000L
everyone_free <- function(kinds, p) {
  low <- lower.tri(diag(p), TRUE)
  open <- function(x) {
    S <- matrix(0, p, p)
    S[low] <- x[-seq_len(p)]
    list(mu = x[seq_len(p)], S = S + t(S) - diag(diag(S), p))
  }
  # What each kind of people says about all the items, when these averages and covariances were right.
  step <- function(x) {
    now <- open(x)
    T <- matrix(0, p, p)
    move <- numeric(p)
    for (g in kinds) {
      o <- g$o
      A <- matrix(0, p, length(o))
      A[cbind(o, seq_along(o))] <- 1
      u <- setdiff(seq_len(p), o)
      if (length(u) > 0L) {
        A[u, ] <- t(solve(now$S[o, o, drop = FALSE], now$S[o, u, drop = FALSE]))
        T[u, u] <- T[u, u] + g$share * (now$S[u, u] - A[u, , drop = FALSE] %*% now$S[o, u, drop = FALSE])
      }
      r <- g$middle - now$mu[o]
      T <- T + g$share * A %*% (g$S + tcrossprod(r)) %*% t(A)
      move <- move + g$share * drop(A %*% r)
    }
    c(now$mu + move, (T - tcrossprod(move))[low])
  }
  far <- function(x) with(open(x), everyone_far(kinds, mu, S))
  x <- c(numeric(p), diag(p)[low])
  for (round in seq_len(EVERYONE_ROUNDS)) {
    one <- tryCatch(step(x), error = function(e) NULL)
    if (is.null(one)) return(NULL)
    if (max(abs(one - x)) < 1e-11) break
    two <- tryCatch(step(one), error = function(e) NULL)
    if (is.null(two)) return(NULL)
    r <- one - x
    v <- two - one - r
    size <- sqrt(sum(v^2))
    # A longer step along the same way, taken only where it is no worse.
    long <- if (size > 0) max(1, sqrt(sum(r^2)) / size) else 1
    jump <- x + 2 * long * r + long^2 * v
    x <- if (long > 1 && far(jump) <= far(two)) jump else two
  }
  if (round == EVERYONE_ROUNDS) return(NULL)
  found <- open(one)
  c(found, list(far = everyone_far(kinds, found$mu, found$S)))
}

# At one point of the model: its matrices, how far it is from the answers, the slopes, and what the people know.
everyone_at <- function(kinds, mu, x, a) {
  M <- tryCatch(sem_matrices(x, a), error = function(e) NULL)
  if (is.null(M) || !all(is.finite(M$S))) return(NULL)
  p <- a$p
  gap <- known <- matrix(0, p, p)
  pull <- numeric(p)
  far <- 0
  parts <- vector("list", length(kinds))
  for (i in seq_along(kinds)) {
    g <- kinds[[i]]
    root <- tryCatch(chol(M$S[g$o, g$o, drop = FALSE]), error = function(e) NULL)
    if (is.null(root)) return(NULL)
    W <- chol2inv(root)
    r <- g$middle - mu[g$o]
    T <- g$S + tcrossprod(r)
    far <- far + g$share * (2 * sum(log(diag(root))) + sum(W * T))
    K <- W %*% T %*% W
    gap[g$o, g$o] <- gap[g$o, g$o] + g$share * (W - K)
    known[g$o, g$o] <- known[g$o, g$o] + g$share * W
    pull[g$o] <- pull[g$o] - g$share * drop(W %*% r)
    parts[[i]] <- list(o = g$o, share = g$share, W = W, K = K, r = drop(W %*% r))
  }
  list(mu = mu, x = x, M = M, f = far, gap = gap, known = known, slope = c(pull, sem_slope_of(M, gap, a$columns)), parts = parts)
}

# Half the curvature that the model expects (`real` = FALSE), or the one that is there: first the averages of the items,
# then the numbers of the model.
everyone_curve <- function(now, a, real) {
  d <- sem_directions(now$M, a$columns)
  p <- a$p
  q <- length(now$x)
  J <- matrix(0, p + q, p + q)
  J[seq_len(p), seq_len(p)] <- now$known
  own <- p + seq_len(q)
  for (g in now$parts) {
    U <- d$U[g$o, , drop = FALSE]
    V <- d$V[g$o, , drop = FALSE]
    WU <- g$W %*% U
    WV <- g$W %*% V
    UU <- crossprod(U, WU)
    VV <- crossprod(V, WV)
    UV <- crossprod(U, WV)
    if (!real) {
      J[own, own] <- J[own, own] + g$share * (UU * VV + UV * t(UV))
      next
    }
    KU <- g$K %*% U
    KV <- g$K %*% V
    both <- crossprod(U, KU) * VV + UU * crossprod(V, KV) + crossprod(U, KV) * t(UV) + UV * crossprod(V, KU)
    J[own, own] <- J[own, own] + g$share * (both - UU * VV - UV * t(UV))
    side <- WU * rep(drop(crossprod(V, g$r)), each = length(g$o)) + WV * rep(drop(crossprod(U, g$r)), each = length(g$o))
    J[g$o, own] <- J[g$o, own] + g$share * side
  }
  J[own, own] <- J[own, own] * tcrossprod(d$half)
  if (!real) return(J)
  J[seq_len(p), own] <- J[seq_len(p), own] * rep(d$half, each = p)
  J[own, seq_len(p)] <- t(J[seq_len(p), own])
  # The covariances themselves bend with the numbers of the model.
  bend <- ordered_slopes(now$x, function(x) sem_slope_of(sem_matrices(x, a), now$gap, a$columns))
  J[own, own] <- J[own, own] + (bend + t(bend)) / 2
  J
}

# Steps with the expected curvature, and with the real one where that points down and leads further. NULL without a solution.
everyone_fit <- function(kinds, a, mu, x) {
  now <- everyone_at(kinds, mu, x, a)
  if (is.null(now)) return(NULL)
  for (round in seq_len(SEM_ROUNDS)) {
    p <- a$p
    inverse <- if (round > 3L) {
      J <- everyone_curve(now, a, TRUE)
      size <- sqrt(pmax(diag(J), 0))
      root <- if (all(size > 0)) tryCatch(chol(J / tcrossprod(size)), error = function(e) NULL)
      if (!is.null(root)) chol2inv(root) / tcrossprod(size)
    }
    if (is.null(inverse)) inverse <- sem_inverse(everyone_curve(now, a, FALSE))
    if (is.null(inverse)) return(NULL)
    step <- drop(inverse %*% now$slope)
    gain <- sum(step * now$slope)
    # As in sem.R: the squared distance to the best point, in standard errors of one person.
    if (abs(gain) < 1e-16) return(now)
    part <- 1
    repeat {
      new <- everyone_at(kinds, now$mu - part * step[seq_len(p)], now$x - part * step[-seq_len(p)], a)
      if (!is.null(new) && new$f <= now$f - 1e-4 * part * gain) break
      if (part < 1e-5) return(if (abs(gain) < 1e-10) now)
      part <- part / 2
    }
    now <- new
  }
  NULL
}

# Chi-square and the measures of fit of one solution. `free` counts the averages of the items too.
everyone_fit_of <- function(fit, all, kinds, X, free) {
  n <- nrow(X)
  p <- ncol(X)
  df <- p * (p + 3) / 2 - free
  chi <- if (df == 0) 0 else n * max(fit$f - all$far, 0)
  # The model without any relationship: every item by itself, from those who answered it.
  middle <- colMeans(X, na.rm = TRUE)
  wide <- colMeans(sweep(X, 2L, middle)^2, na.rm = TRUE)
  chi0 <- n * max(everyone_far(kinds, middle, diag(wide, p)) - all$far, 0)
  df0 <- p * (p - 1) / 2
  out <- list(chi = chi, df = df, chi0 = chi0, df0 = df0, p = if (df > 0) pchisq(chi, df, lower.tail = FALSE) else NA_real_)
  if (df == 0) return(out)
  over <- max(chi - df, 0)
  over0 <- max(chi0 - df0, over)
  size <- sqrt(diag(all$S))
  left <- ((all$S - fit$M$S) / tcrossprod(size))[lower.tri(all$S, TRUE)]
  c(out, list(cfi = if (over0 > 0) 1 - over / over0 else 1, tli = (chi0 / df0 - chi / df) / (chi0 / df0 - 1),
    # Everybody counts here, and that function takes one away.
    rmsea = sem_rmsea(chi, df, n + 1), srmr = sqrt((sum(left^2) + sum(((all$mu - fit$mu) / size)^2)) / (p * (p + 3) / 2))))
}

# Two items that fewer than this share of the people answered together say little about each other.
EVERYONE_TOGETHER <- 0.1

# Whether an item really repeats others: then the people who answered all of these show it too. With many gaps the best
# covariances can say so although nobody's answers do.
everyone_repeats <- function(X, known, others, again) {
  share <- qr.coef(qr(known[others, others, drop = FALSE], tol = 1e-12), known[others, again])
  by <- others[!is.na(share) & abs(share) > 1e-6]
  both <- X[stats::complete.cases(X[, c(by, again)]), c(by, again), drop = FALSE]
  if (nrow(both) <= length(by) + 2L) return(FALSE)
  left <- lm.fit(cbind(1, both[, seq_along(by), drop = FALSE]), both[, length(by) + 1L])$residuals
  sqrt(mean(left^2)) < 1e-6
}

sem_everyone <- function(data) {
  m <- read_pls_model()
  m$parts <- Filter(length, lapply(setNames(m$lv, m$lv), function(l) opts[[paste0("parts_", l)]]))
  keys <- rownames(m$member)
  k <- length(m$lv)
  p <- length(keys)
  data <- data[keys]
  some <- rowSums(!is.na(data)) > 0L
  whole <- sum(stats::complete.cases(data))
  if (!all(some)) note("nothing_answered", sum(!some))
  data <- data[some, , drop = FALSE]
  n <- nrow(data)
  put("_n", "used", value = n)
  if (n <= p || n < 3L) fail("too_few_rows")
  for (v in keys) {
    x <- data[[v]][!is.na(data[[v]])]
    if (length(x) < 3L) fail("too_few_rows")
    if (is_constant(x)) fail("constant_column", v)
  }
  together <- crossprod(!is.na(as.matrix(data))) / n
  least <- which(together == min(together), arr.ind = TRUE)[1L, ]
  if (min(together) == 0) fail("never_together", paste(keys[sort(least)], collapse = "|"))
  # Every item with a mean of 0 and a variance of 1 behind the answers, so that the search is the same for every unit.
  middle <- colMeans(data, na.rm = TRUE)
  width <- vapply(data, function(x) sd(x, na.rm = TRUE), 0)
  X <- sweep(sweep(as.matrix(data), 2L, middle), 2L, width, "/")
  first <- everyone_free(everyone_kinds(X), p)
  # As in sem.R: an item that the others already give. It can also be the reason why there are no such covariances.
  full <- X[stats::complete.cases(X), , drop = FALSE]
  known <- if (!is.null(first)) cov2cor(first$S) else if (nrow(full) > p + 1L) crossprod(scale(full, scale = FALSE))
  basis <- if (!is.null(known)) qr(known, tol = 1e-9)
  if (!is.null(basis) && basis$rank < p) {
    again <- basis$pivot[[basis$rank + 1L]]
    if (everyone_repeats(X, known, basis$pivot[seq_len(basis$rank)], again)) fail("overlapping_predictors", keys[[again]])
    first <- NULL
  }
  # The same for two items by themselves, which many gaps can hide from the look at all of them.
  if (is.null(first)) for (j in seq_len(p)[-1L]) for (i in seq_len(j - 1L)) {
    both <- X[!is.na(X[, i]) & !is.na(X[, j]), c(i, j), drop = FALSE]
    if (nrow(both) > 3L && isTRUE(abs(suppressWarnings(cor(both))[[2L]]) > 1 - 1e-9)) fail("overlapping_predictors", keys[[j]])
  }
  if (is.null(first) && min(together) < EVERYONE_TOGETHER) fail("overlap_too_small", paste(keys[sort(least)], collapse = "|"))
  if (is.null(first)) fail("too_many_gaps")
  size <- sqrt(diag(first$S))
  spread <- setNames(width * size, keys)
  X <- sweep(sweep(X, 2L, first$mu), 2L, size, "/")
  kinds <- everyone_kinds(X)
  R <- cov2cor(first$S)
  dimnames(R) <- list(keys, keys)
  all <- list(mu = numeric(p), S = R, far = everyone_far(kinds, numeric(p), R))

  m <- sem_leading_items(m, R)
  made <- sem_parts(m)
  # As in sem.R.
  for (l in names(m$parts)) {
    others <- setdiff(m$lv, c(l, unlist(m$parts, use.names = FALSE)))
    if (length(m$parts[[l]]) == 2L && length(m$parts) == 1L && length(others) == 0L) fail("two_parts_alone", l)
  }
  u <- sem_unknowns(m)
  free <- nrow(u)
  if (free > p * (p + 1) / 2) fail("too_many_unknowns", paste(free, p * (p + 1) / 2, sep = "/"))
  a <- sem_layout(m, u)
  begin <- sem_find(R, m, a)
  # The answers themselves can have a solution where the covariances behind them have none.
  fit <- everyone_fit(kinds, a, numeric(p), if (is.null(begin)) sem_start(R, m, a) else begin$x)
  if (is.null(fit)) fail("no_solution")
  if (is.null(begin)) begin <- fit
  M <- fit$M
  lost <- which(diag(M$C) <= 0)
  if (length(lost) > 0L) fail("axis_without_variance", m$lv[[lost[[1L]]]])
  flat <- function(J) {
    size <- sqrt(pmax(diag(J), 0))
    any(size == 0) || min(eigen(J / tcrossprod(size), TRUE, TRUE)$values) < 1e-9
  }
  J <- everyone_curve(fit, a, TRUE)
  if (flat(everyone_curve(fit, a, FALSE)) || flat(J)) fail("not_identified")
  size <- sqrt(diag(J))
  own <- p + seq_len(free)
  # The covariances of the numbers of the model, whose errors know that the averages were estimated too.
  doubt <- (solve(J / tcrossprod(size)) / tcrossprod(size))[own, own, drop = FALSE] / n

  z <- sem_standard(M)
  units <- sem_units(m, a, spread)
  error <- sqrt(diag(doubt))
  # Things that make the rest doubtful come first.
  variances <- which(u$i == u$j & u$kind %in% c("P", "T"))
  below <- variances[fit$x[variances] < 0]
  worst <- if (length(below) > 0L) below[[which.min((fit$x / error)[below])]]
  impossible <- sem_impossible(M, keys, m$lv, if (!is.null(worst)) if (u$kind[[worst]] == "T") keys[[u$i[[worst]]]] else m$lv[[u$i[[worst]]]])
  note_impossible(impossible)

  fits <- everyone_fit_of(fit, all, kinds, X, free + p)
  df <- fits$df
  put("sem_test", "model", chi2 = fits$chi, df = df, p = fits$p, chi2_df = if (df > 0) fits$chi / df else NA_real_, unknowns = free + p, n = n)
  # Whether the axes are apart is a question about the measures alone; see sem.R.
  measures <- z
  place <- seq_len(k)
  if (any(m$P > 0) || nrow(made) > 0L) {
    loose <- m
    loose$P[] <- 0
    has <- lengths(m$items) > 0L
    if (nrow(made) > 0L) {
      place <- match(m$lv, m$lv[has])
      loose[c("lv", "items", "parts", "member", "P")] <- list(m$lv[has], m$items[has], list(), m$member[, has, drop = FALSE], loose$P[has, has, drop = FALSE])
    }
    layout <- sem_layout(loose, sem_unknowns(loose))
    start <- if (p * (p + 1) / 2 >= nrow(layout$u)) sem_find_measures(R, loose, layout, begin, has)
    alone <- if (!is.null(start)) everyone_fit(kinds, layout, numeric(p), start$x)
    measures <- NULL
    if (!is.null(alone) && !flat(everyone_curve(alone, layout, FALSE))) {
      measures <- sem_standard(alone$M)
      if (length(impossible) == 0L && length(sem_impossible(alone$M, keys, loose$lv)) > 0L) note("measures_impossible")
      by <- everyone_fit_of(alone, all, kinds, X, nrow(layout$u) + p)
      if (nrow(made) > 0L && by$df == df) note("parts_not_tested")
      if (by$df < df && by$df > 0) put("sem_measurement", "measurement", chi2 = by$chi, df = by$df, p = by$p, chi2_df = by$chi / by$df, cfi = by$cfi, tli = by$tli, rmsea = by$rmsea$rmsea, srmr = by$srmr)
    }
  }
  if (df > 0) {
    index <- function(row, value, low = NA_real_, high = NA_real_) put("sem_fit", row, value = value, ci_low = low, ci_high = high)
    index("cfi", fits$cfi)
    index("tli", fits$tli)
    index("rmsea", fits$rmsea$rmsea, fits$rmsea$low, fits$rmsea$high)
    index("pclose", fits$rmsea$close)
    index("srmr", fits$srmr)
    index("nfi", 1 - fits$chi / fits$chi0)
    index("ifi", (fits$chi0 - fits$chi) / (fits$chi0 - df))
    index("aic", fits$chi + 2 * (free + p))
    index("bic", fits$chi + (free + p) * log(n))
  } else {
    note("nothing_to_test")
  }

  arrows <- which(u$kind == "B" & !u$i %in% made$part)
  arrows <- arrows[order(u$i[arrows], u$j[arrows])]
  rests <- which(is_rest(m, u))
  joined <- setdiff(which(u$kind == "P" & u$i != u$j), rests)
  tied <- which(u$kind == "T" & u$i != u$j)
  many <- lengths(m$items) > 1L
  inside <- which(m$member == 1, arr.ind = TRUE)
  inside <- inside[many[inside[, 2L]], , drop = FALSE]
  pairs <- if (sum(many) > 1L) t(combn(which(many), 2L)) else matrix(0L, 0L, 2L)
  routes <- pls_routes(m)
  if (length(routes) > MANY_ROUTES) {
    note("many_routes", MANY_ROUTES)
    routes <- list()
  }
  # Arrows are stored from cause to result, as in pls.R.
  effects <- function(B) {
    B <- t(B)
    dimnames(B) <- dimnames(m$P)
    list(B = B, total = solve(diag(k) - B) - diag(k))
  }
  reach <- effects(t(m$P))$total
  reached <- which(reach > 0.5, arr.ind = TRUE)
  reached <- reached[order(reached[, 1L], reached[, 2L]), , drop = FALSE]
  between <- which(reach - m$P > 0.5, arr.ind = TRUE)
  between <- between[order(between[, 1L], between[, 2L]), , drop = FALSE]
  head <- spread[sem_first_items(m)]
  cell <- function(rows) cbind(u$i, u$j)[rows, , drop = FALSE]
  # Every number that has an error, in the units of the items and standardised, with those that follow from several others.
  of <- function(x) {
    M <- sem_matrices(x, a)
    z <- sem_standard(M)
    pick <- function(L, B, C, P, T) {
      e <- effects(B)
      c(L[inside], B[cbind(made$part, made$of)], B[cell(arrows)], C[cell(joined)], P[cell(rests)], T[cell(tied)],
        vapply(routes, function(r) route_product(e$B, r), 0), e$total[between] - e$B[between], e$total[reached])
    }
    c(pick(M$L * outer(spread, 1 / head), M$B * outer(head, 1 / head), M$C * tcrossprod(head), M$P * tcrossprod(head), M$E * tcrossprod(spread)),
      pick(z$L, z$B, z$C, z$rests, z$errors))
  }
  value <- matrix(of(fit$x), ncol = 2L)
  G <- ordered_slopes(fit$x, of)
  moves <- matrix(sqrt(pmax(rowSums((G %*% doubt) * G), 0)), ncol = 2L)
  kind <- rep(c("loading", "part", "arrow", "joined", "rest", "tied", "route", "indirect", "total"),
    c(nrow(inside), nrow(made), length(arrows), length(joined), length(rests), length(tied), length(routes), nrow(between), nrow(reached)))
  # The estimate with its test, then the standardised value with its error and its interval. `given`: 1 by choice, no test.
  row <- function(table, ref, part, i, named = "beta", given = FALSE) {
    r <- which(kind == part)[[i]]
    b <- value[r, 1L]
    se <- if (given) NA_real_ else moves[r, 1L]
    half <- qnorm(ENDS[[2L]]) * moves[r, 2L]
    do.call(put, c(list(table, ref, b = b, se = se, z = b / se, p = 2 * pnorm(-abs(b / se))), setNames(list(value[r, 2L]), named),
      std_se = moves[r, 2L], ci_low = value[r, 2L] - half, ci_high = value[r, 2L] + half))
  }
  ref <- function(...) paste(m$lv[c(...)], collapse = "|")

  # Who counts, and where the answers are missing.
  put("sem_people", "everyone", n = n, percent = 100)
  put("sem_people", "nothing_missing", n = whole, percent = 100 * whole / n)
  put("sem_people", "some_missing", n = n - whole, percent = 100 * (n - whole) / n)

  # The measures. Alpha comes from the covariances behind the answers, without a model.
  behind <- R * tcrossprod(spread)
  for (l in which(many)) {
    b <- m$items[[l]]
    at <- match(b, keys)
    loading <- z$L[at, l]
    unexplained <- sum(M$E[at, at] / tcrossprod(sqrt(diag(M$S)[at])))
    put("sem_quality", m$lv[[l]], items = length(b), alpha = length(b) / (length(b) - 1) * (1 - sum(diag(behind)[at]) / sum(behind[at, at])),
      rho_c = sum(loading)^2 / (sum(loading)^2 + unexplained), ave = mean(loading^2))
    for (v in b[against_the_rest(loading)]) note("negative_loading", v)
    for (i in which(inside[, 2L] == l)) row(paste0("sem_loadings:", m$lv[[l]]), keys[[inside[i, 1L]]], "loading", i, given = keys[[inside[i, 1L]]] == b[[1L]])
  }
  for (l in unique(made$of)) {
    rows <- which(made$of == l)
    loading <- z$B[cbind(made$part, made$of)][rows]
    put("sem_made", m$lv[[l]], parts = length(rows), rho_c = sum(loading)^2 / (sum(loading)^2 + sum(1 - loading^2)), ave = mean(loading^2))
    for (i in rows) row(paste0("sem_parts:", m$lv[[l]]), m$lv[[made$part[[i]]]], "part", i, given = made$first[[i]])
    for (i in rows[against_the_rest(loading)]) note("negative_part", m$lv[[made$part[[i]]]])
  }
  if (sum(many) > 1L) {
    shown <- if (is.null(measures)) integer() else which(many)
    for (i in seq_along(shown)) {
      cells <- lapply(setNames(seq_along(shown), m$lv[shown]), function(j) {
        if (j < i) measures$C[place[shown[[i]]], place[shown[[j]]]]
        else if (j == i) sqrt(mean(measures$L[match(m$items[[shown[[i]]]], keys), place[shown[[i]]]]^2)) else NA_real_
      })
      do.call(put, c(list("fornell_larcker", m$lv[[shown[[i]]]]), cells))
    }
    ratio <- pls_htmt(R, m)[pairs]
    ratio2 <- pls_htmt2(R, m)[pairs]
    for (i in seq_len(nrow(pairs))) put("htmt", ref(pairs[i, ]), htmt = ratio[[i]])
    for (i in seq_len(nrow(pairs))) put("htmt2", ref(pairs[i, ]), htmt2 = ratio2[[i]])
  }

  # The model.
  for (l in m$explained) put("sem_r2", l, r2 = 1 - z$left[[match(l, m$lv)]])
  for (i in seq_along(arrows)) row("sem_paths", ref(u$j[[arrows[[i]]]], u$i[[arrows[[i]]]]), "arrow", i)
  for (i in seq_along(routes)) row("sem_indirect", paste(routes[[i]], collapse = "|"), "route", i)
  for (i in seq_len(nrow(between))) row("sem_total_indirect", ref(between[i, ]), "indirect", i)
  if (nrow(between) > 0L) for (i in seq_len(nrow(reached))) row("sem_total", ref(reached[i, ]), "total", i)
  for (i in seq_along(joined)) row("sem_joined", ref(u$i[[joined[[i]]]], u$j[[joined[[i]]]]), "joined", i, "r")
  for (i in seq_along(rests)) row("sem_rests", ref(u$i[[rests[[i]]]], u$j[[rests[[i]]]]), "rest", i, "r")
  for (i in seq_along(tied)) row("sem_errors", paste(keys[c(u$i[[tied[[i]]]], u$j[[tied[[i]]]])], collapse = "|"), "tied", i, "r")
  for (r in variances) put("sem_variances", if (u$kind[[r]] == "P") m$lv[[u$i[[r]]]] else keys[[u$i[[r]]]], b = (fit$x * units)[[r]],
    se = (error * units)[[r]], z = fit$x[[r]] / error[[r]], p = 2 * pnorm(-abs(fit$x[[r]] / error[[r]])))
  everyone_printout(data, M, z, m, keys, behind, spread, head, fits)

  # As in sem.R, from those who answered every item: the errors above take a normal shape for granted.
  full <- as.matrix(data[stats::complete.cases(data), ])
  if (nrow(full) <= max(50, 2 * p)) note("shape_unseen")
  else {
    root <- tryCatch(chol(cov(full) * (nrow(full) - 1) / nrow(full)), error = function(e) NULL)
    if (!is.null(root)) {
      apart <- colSums(backsolve(root, t(full) - colMeans(full), transpose = TRUE)^2)
      if ((mean(apart^2) - p * (p + 2)) / sqrt(8 * p * (p + 2) / nrow(full)) > 5) note("not_normal")
    }
  }
  if (min(together) < EVERYONE_TOGETHER) note("few_together", paste(c(keys[sort(least)], round(100 * min(together))), collapse = "|"))
  # As in sem.R.
  if (n < max(100, 5 * free)) note("few_people_for_model", max(100, 5 * free))
}

# What stands behind the result, for the report page only; see pls_printout.R.
everyone_printout <- function(data, M, z, m, keys, behind, spread, head, fits) {
  n <- nrow(data)
  p <- length(keys)
  grid <- function(table, A, rows, cols = rows) put_grid(table, A, rows = rows, cols = cols)
  for (v in keys) {
    x <- data[[v]][!is.na(data[[v]])]
    put_full("sem_items_answered", v, n = length(x), missing = n - length(x), percent = 100 * (n - length(x)) / n, mean = mean(x), sd_n = spread_n(x))
  }
  grid("sem_axes_covariance", M$C * tcrossprod(head), m$lv)
  grid("sem_axes_joined", z$C, m$lv)
  if (n * p <= MOST_ANSWERS) grid("sem_answers", as.matrix(data), paste0("row", rownames(data)), keys)
  else put_full("sem_settings", "people_left_out", value = n)
  if (p <= MOST_SQUARE) {
    given <- M$S * tcrossprod(spread)
    grid("sem_errors_covariance", M$E * tcrossprod(spread), keys)
    grid("sem_items_covariance", behind, keys)
    grid("sem_items_joined", cov2cor(behind), keys)
    grid("sem_items_given", given, keys)
    grid("sem_items_given_joined", cov2cor(given), keys)
    grid("sem_left", behind - given, keys)
  }
  if (fits$df > 0) {
    row <- function(name, ...) put_full("sem_fit_all", name, ...)
    row("chi2", model = fits$chi, none = fits$chi0)
    row("df", model = fits$df, none = fits$df0)
    row("p", model = fits$p, none = pchisq(fits$chi0, fits$df0, lower.tail = FALSE))
  }
}
