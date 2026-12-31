# Thesis Studio: confirmatory factor analysis and structural equation models fitted to the
# covariances of the items by maximum likelihood (CB-SEM, as in AMOS). Read by analyze_data.R after
# models.R and pls.R, whose helpers it uses: BOOT_SEED, boot_samples(), read_pls_model(),
# pls_routes(), pls_htmt(), pls_htmt2(), htmt2_interval() and route_product().
#
# Written from the published formulas: Bollen (1989), "Structural Equations with Latent Variables",
# for the model, the discrepancy and the expected information; the source of each fit measure is
# named where it is used. Like AMOS, covariances divide by n, chi-square multiplies by n - 1, the
# first item of each construct has a loading of 1, and constructs that nothing leads to are correlated.
#
# Options: constructs=C1,C2  items_C1=V1,V2  paths=C1:C2 (none: a confirmatory factor analysis)
#          errors=V1:V2 (pairs of items whose errors may be correlated)
#          rests=C2:C3 (pairs of constructs, such as two mediators side by side: what stays unexplained in
#          the two may be correlated. Neither leads to the other, so the number can always be found)
#          parts_C3=C1,C2 (a construct of the second order: made of other constructs, without items)
#
# A construct of the second order is a cause of its parts (Bollen, 1989, chapter 7), so it needs no
# matrix of its own: its arrows stand in B, and the first of them is 1, which gives it its unit.

# A sample starts at the solution of the whole data, so most need only a few rounds. Some need many
# more, and to stop early would keep only the samples that suit the model.
SEM_ROUNDS <- 300L
# A sample that has a solution is almost always there within 300 points; one without looks at thousands.
SAMPLE_TRIES <- 500
CHANGES_SHOWN <- 8L

# Every number the model has to find, as one row: which matrix it is in, and where.
#   L loading of item i on construct j, B arrow from construct j to construct i,
#   P (co)variance of constructs or of what stays unexplained in them, T (co)variance of errors

# The item that gives each construct its unit: its own first one, or that of its first part.
sem_first_items <- function(m) {
  first <- vapply(m$items, function(b) if (length(b) > 0L) b[[1L]] else NA_character_, "")
  for (l in names(m$parts)) first[[l]] <- first[[m$parts[[l]][[1L]]]]
  first
}
# Every construct of the second order with its parts, one row for each part.
sem_parts <- function(m) {
  data.frame(part = match(unlist(m$parts, use.names = FALSE), m$lv), of = match(rep(names(m$parts), lengths(m$parts)), m$lv),
    first = unlist(lapply(unname(m$parts), seq_along)) == 1L)
}

# Pairs of constructs whose unexplained parts are correlated, one row for each. The model of the measures alone has no
# unexplained parts.
sem_rests <- function(m) {
  if (!any(m$P > 0)) return(matrix(0L, 0L, 2L))
  pairs <- matrix(match(unlist(strsplit(as.character(opts$rests), ":", fixed = TRUE)), m$lv), ncol = 2L, byrow = TRUE)
  cbind(pmin(pairs[, 1L], pairs[, 2L]), pmax(pairs[, 1L], pairs[, 2L]))
}
# Which unknowns are such correlations, and not those of constructs that nothing leads to.
is_rest <- function(m, u) u$kind == "P" & u$i != u$j & colSums(m$P)[u$i] > 0

sem_unknowns <- function(m) {
  items <- rownames(m$member)
  at <- function(kind, i, j) data.frame(kind = rep(kind, length(i)), i = as.integer(i), j = as.integer(j))
  first <- match(sem_first_items(m), items)
  made <- sem_parts(m)
  open <- made[!made$first, ]
  single <- items %in% unlist(m$items[lengths(m$items) == 1L])
  loadings <- which(m$member == 1, arr.ind = TRUE)
  loadings <- loadings[!loadings[, 1L] %in% first, , drop = FALSE]
  arrows <- which(m$P == 1, arr.ind = TRUE)
  free <- which(colSums(m$P) == 0 & !seq_along(m$lv) %in% made$part)
  pairs <- if (length(free) > 1L) t(combn(free, 2L)) else matrix(0L, 0L, 2L)
  rests <- sem_rests(m)
  errors <- matrix(match(unlist(strsplit(as.character(opts$errors), ":", fixed = TRUE)), items), ncol = 2L, byrow = TRUE)
  rbind(
    at("L", loadings[, 1L], loadings[, 2L]), at("B", arrows[, 2L], arrows[, 1L]), at("B", open$part, open$of),
    at("P", seq_along(m$lv), seq_along(m$lv)), at("P", pairs[, 1L], pairs[, 2L]), at("P", rests[, 1L], rests[, 2L]),
    at("T", which(!single), which(!single)), at("T", errors[, 1L], errors[, 2L])
  )
}

# Where the unknowns of each kind sit, worked out once.
sem_layout <- function(m, u) {
  k <- length(m$lv)
  p <- nrow(m$member)
  fixed <- matrix(0, p, k)
  own <- which(lengths(m$items) > 0L)
  fixed[cbind(match(sem_first_items(m)[own], rownames(m$member)), own)] <- 1
  made <- sem_parts(m)
  held <- matrix(0, k, k)
  held[cbind(made$part, made$of)[made$first, , drop = FALSE]] <- 1
  spots <- lapply(c(L = "L", B = "B", P = "P", T = "T"), function(kind) {
    rows <- which(u$kind == kind)
    list(rows = rows, at = cbind(u$i[rows], u$j[rows]), back = cbind(u$j[rows], u$i[rows]))
  })
  list(k = k, p = p, fixed = fixed, held = held, spots = spots, u = u, columns = sem_columns(u, p, k), arrows = any(u$kind == "B") || nrow(made) > 0L)
}

# The matrices of the model at the values x, and the covariances they imply.
sem_matrices <- function(x, a) {
  s <- a$spots
  L <- a$fixed
  L[s$L$at] <- x[s$L$rows]
  B <- a$held
  P <- matrix(0, a$k, a$k)
  B[s$B$at] <- x[s$B$rows]
  P[s$P$at] <- P[s$P$back] <- x[s$P$rows]
  E <- matrix(0, a$p, a$p)
  E[s$T$at] <- E[s$T$back] <- x[s$T$rows]
  I <- if (a$arrows) solve(diag(a$k) - B) else diag(a$k)
  C <- I %*% P %*% t(I)
  LC <- L %*% C
  list(L = L, B = B, P = P, E = E, C = C, LI = L %*% I, LC = LC, S = tcrossprod(LC, L) + E)
}

# How the implied covariances move with each number: always u v' + v u' for two vectors u and v,
# or half of that on a diagonal. Returns the vectors as columns.
sem_directions <- function(M, w) {
  U <- cbind(w$one, M$LI)
  list(U = U[, w$left, drop = FALSE], V = cbind(U, M$LC)[, w$right, drop = FALSE], half = w$half)
}
# Which columns of those matrices each number takes: 1..p for the errors, the next for the constructs.
sem_columns <- function(u, p, k) {
  is_error <- u$kind == "T"
  list(one = diag(p), left = u$i + ifelse(is_error | u$kind == "L", 0L, p),
    right = u$j + ifelse(is_error, 0L, ifelse(u$kind == "P", p, p + k)),
    half = ifelse(u$i == u$j & (is_error | u$kind == "P"), 0.5, 1))
}

# Half the slope of the discrepancy.
sem_slope <- function(M, S, W, w) sem_slope_of(M, W %*% (M$S - S) %*% W, w)
# The same from what is left of each covariance, already weighted.
sem_slope_of <- function(M, gap, w) {
  # The same products for all numbers at once; each number then takes its own cell.
  I <- gap %*% M$LI
  C <- gap %*% M$LC
  all <- rbind(cbind(gap, I, C), cbind(t(I), crossprod(M$LI, I), crossprod(M$LI, C)))
  w$half * all[cbind(w$left, w$right)]
}

# The expected information of one person.
sem_information <- function(W, d) {
  WU <- W %*% d$U
  WV <- W %*% d$V
  across <- crossprod(d$U, WV)
  tcrossprod(d$half) * (crossprod(d$U, WU) * crossprod(d$V, WV) + across * t(across))
}

# Its inverse. NULL when some numbers cannot be told apart at all.
sem_inverse <- function(J) {
  size <- sqrt(diag(J))
  if (!all(is.finite(size)) || any(size < 1e-12)) return(NULL)
  J <- J / tcrossprod(size)
  root <- tryCatch(chol(J), error = function(e) tryCatch(chol(J + diag(1e-6, nrow(J))), error = function(e) NULL))
  if (!is.null(root)) chol2inv(root) / tcrossprod(size)
}

sem_distance <- function(S, root) sum(S * chol2inv(root)) + 2 * sum(log(diag(root)))

# Fisher scoring. NULL when no solution is found. `inverse` is the inverted information at x, when
# it is known; it is worked out again only when the steps stop shrinking quickly. `track` is told
# of each round, with the part of the step that led to it. `tries` is how many points it may look at.
sem_fit <- function(S, a, x, close = 1e-15, inverse = NULL, rounds = SEM_ROUNDS, track = NULL, tries = Inf) {
  tried <- 0
  try_at <- function(x) {
    tried <<- tried + 1
    M <- tryCatch(sem_matrices(x, a), error = function(e) NULL)
    root <- if (!is.null(M) && all(is.finite(M$S))) tryCatch(chol(M$S), error = function(e) NULL)
    if (is.null(root)) return(NULL)
    list(x = x, M = M, W = chol2inv(root), f = sem_distance(S, root))
  }
  now <- try_at(x)
  if (is.null(now)) return(NULL)
  reuse <- !is.null(inverse)
  before <- Inf
  part <- 0
  for (round in seq_len(rounds)) {
    if (tried > tries) return(NULL)
    g <- sem_slope(now$M, S, now$W, a$columns)
    if (!is.null(track)) track(now, part, g)
    if (!reuse) inverse <- sem_inverse(sem_information(now$W, sem_directions(now$M, a$columns)))
    if (is.null(inverse)) return(NULL)
    step <- drop(inverse %*% g)
    gain <- sum(step * g)
    if (reuse && gain > 0.5 * before) {
      inverse <- sem_inverse(sem_information(now$W, sem_directions(now$M, a$columns)))
      if (is.null(inverse)) return(NULL)
      step <- drop(inverse %*% g)
      gain <- sum(step * g)
    }
    before <- gain
    # `gain` is the squared distance to the best point, in standard errors of one person.
    if (abs(gain) < close) return(now)
    part <- 1
    repeat {
      new <- try_at(now$x - part * step)
      if (!is.null(new) && new$f <= now$f - 1e-4 * part * gain) break
      # At the limit of the computer's precision no step looks better.
      if (part < 1e-5) return(if (abs(gain) < 1e-10) now)
      part <- part / 2
    }
    now <- new
  }
  NULL
}

# A first guess from the correlations: how far each item goes with its construct, then
# correlations of the simple sums, corrected for unreliability.
sem_start <- function(R, m, a) {
  k <- a$k
  strength <- numeric(a$p)
  for (l in seq_len(k)) {
    b <- which(m$member[, l] == 1)
    if (length(b) == 0L) next
    if (length(b) == 1L) strength[b] <- 1
    else {
      e <- eigen(R[b, b], symmetric = TRUE)
      v <- e$vectors[, 1L] * sqrt(max(e$values[[1L]] - 0.4, 0.3))
      strength[b] <- pmin(pmax(abs(v), 0.3), 0.95) * ifelse(v * v[[1L]] < 0, -1, 1)
    }
  }
  w <- m$member * strength
  # A construct of the second order goes with everything that its parts go with.
  made <- sem_parts(m)
  # A part that runs the other way counts the other way, or the parts would cancel each other out.
  for (l in unique(made$of)) {
    own <- w[, made$part[made$of == l], drop = FALSE]
    way <- eigen(cov2cor(crossprod(own, R %*% own)), symmetric = TRUE)$vectors[, 1L]
    w[, l] <- own %*% ifelse(way * way[[1L]] < 0, -1, 1)
  }
  sums <- crossprod(w, R %*% w)
  own <- colSums(w^2)
  C <- sums / tcrossprod(own)
  C <- C / sqrt(tcrossprod(pmax(diag(C), 1e-6)))
  C[] <- pmin(pmax(C, -0.8), 0.8)
  diag(C) <- 1
  head <- strength[match(sem_first_items(m), rownames(m$member))]
  head[unique(made$of)] <- 0.8 * head[unique(made$of)]
  x <- numeric(nrow(a$u))
  for (r in seq_along(x)) {
    i <- a$u$i[[r]]
    j <- a$u$j[[r]]
    x[[r]] <- switch(a$u$kind[[r]],
      L = strength[[i]] / head[[j]],
      B = (if (i %in% made$part) 1 else 0.5) * C[i, j] * head[[i]] / head[[j]],
      P = if (i != j) 0.5 * C[i, j] * head[[i]] * head[[j]] else head[[i]]^2 * (if (i %in% made$part) 0.4 else if (any(m$P[, i] == 1)) 0.7 else 1),
      T = if (i == j) 1 - strength[[i]]^2 else 0)
  }
  x
}

# The model fitted to the correlations. An axis takes its unit from its first item, and when that item
# hardly belongs to it, the search is a walk along an edge. The same model with the unit of the
# strongest item is easy to find, and its solution is then written in the unit of the first item.
# `start` in the answer is where the search began, when that was not sem_start().
sem_find <- function(R, m, a) {
  start <- sem_start(R, m, a)
  fit <- sem_fit(R, a, start)
  if (is.null(fit)) fit <- sem_find_led(R, m, a, start)
  if (is.null(fit)) fit <- sem_find_slowly(R, a, start)
  tied <- is_rest(m, a$u)
  if (any(tied)) sem_find_from(R, a, tied, sem_find(R, m, sem_layout(m, a$u[!tied, ])), fit) else fit
}

# The model with links between what is left unexplained. The same model without them lies inside it, so its lowest point is
# never higher. With few people the search from the first guess can end above that model, so it also starts there, and the lower
# point counts. When that search finds no solution either, the first one stays.
sem_find_from <- function(R, a, tied, without, fit) {
  if (is.null(without)) return(fit)
  x <- numeric(length(tied))
  x[!tied] <- without$x
  other <- sem_fit(R, a, x)
  if (is.null(other) && (is.null(fit) || fit$f > without$f + 1e-9)) other <- sem_find_slowly(R, a, x)
  if (is.null(other) || (!is.null(fit) && other$f > fit$f - 1e-9)) return(fit)
  other$start <- x
  other
}

# The same model with the strongest item of every construct in front, where the first one hardly moves with it.
sem_find_led <- function(R, m, a, start) {
  other <- m
  M <- sem_matrices(start, a)
  for (l in seq_along(m$lv)) {
    b <- m$items[[l]]
    if (length(b) == 0L) next
    lead <- which.max(abs(M$L[match(b, rownames(m$member)), l]))
    other$items[[l]] <- c(b[[lead]], b[-lead])
  }
  for (l in names(m$parts)) {
    b <- m$parts[[l]]
    sums <- M$L[, match(b, m$lv)]
    joined <- crossprod(sums, R %*% sums)
    lead <- which.max(rowSums(abs(joined / sqrt(tcrossprod(diag(joined))))))
    other$parts[[l]] <- c(b[[lead]], b[-lead])
  }
  layout <- sem_layout(other, sem_unknowns(other))
  fit <- sem_fit(R, layout, sem_start(R, other, layout))
  if (is.null(fit)) return(NULL)
  unit <- fit$M$L[cbind(match(sem_first_items(m), rownames(m$member)), seq_along(m$lv))]
  for (l in names(m$parts)) {
    at <- match(c(m$parts[[l]][[1L]], l), m$lv)
    unit[[at[[2L]]]] <- unit[[at[[1L]]]] * fit$M$B[at[[1L]], at[[2L]]]
  }
  if (any(abs(unit) < 1e-6)) return(NULL)
  M <- list(L = fit$M$L / rep(unit, each = a$p), B = fit$M$B * outer(unit, 1 / unit), P = fit$M$P * outer(unit, unit), T = fit$M$E)
  x <- start
  for (kind in names(M)) x[a$spots[[kind]]$rows] <- M[[kind]][a$spots[[kind]]$at]
  fit <- sem_fit(R, a, x)
  if (!is.null(fit)) c(fit, list(start = x))
}

# Where the expected information is far from the real curvature, the steps above creep or jump about. This search
# learns the curvature from the slopes on its way. NULL when it does not come to rest either.
SEM_SLOW_ROUNDS <- 1000L
sem_find_slowly <- function(R, a, x) {
  at <- function(x) {
    M <- tryCatch(sem_matrices(x, a), error = function(e) NULL)
    root <- if (!is.null(M) && all(is.finite(M$S))) tryCatch(chol(M$S), error = function(e) NULL)
    if (is.null(root)) NULL else list(x = x, M = M, W = chol2inv(root), f = sem_distance(R, root))
  }
  height <- function(x) if (is.null(now <- at(x))) Inf else now$f
  slope <- function(x) if (is.null(now <- at(x))) rep(0, length(x)) else 2 * sem_slope(now$M, R, now$W, a$columns)
  if (!is.finite(height(x))) return(NULL)
  found <- tryCatch(stats::nlminb(x, height, slope, control = list(iter.max = SEM_SLOW_ROUNDS, eval.max = 2 * SEM_SLOW_ROUNDS, rel.tol = 1e-15, x.tol = 1e-12)), error = function(e) NULL)
  now <- if (!is.null(found)) at(found$par)
  if (is.null(now)) return(NULL)
  inverse <- sem_inverse(sem_information(now$W, sem_directions(now$M, a$columns)))
  if (is.null(inverse)) return(NULL)
  g <- sem_slope(now$M, R, now$W, a$columns)
  # The same measure of "there" as above, as close as the last digits allow.
  if (abs(sum(g * (inverse %*% g))) < 1e-10) c(now, list(start = x, slowly = found$iterations))
}

# The model with only the measures. The model with the arrows lies inside it, so it can never fit worse. With few people
# there can be several low points, and then the search from the first guess can end above that model. So it also starts
# where that model ended, and the lower point counts. NULL without a solution, and where several say the same.
# `own`: the constructs of that model that have items, because this one holds no other.
sem_find_measures <- function(R, m, a, fit, own) {
  found <- sem_find(R, m, a)
  x <- numeric(nrow(a$u))
  M <- list(L = fit$M$L[, own, drop = FALSE], P = fit$M$C[own, own, drop = FALSE], T = fit$M$E)
  for (kind in names(M)) x[a$spots[[kind]]$rows] <- M[[kind]][a$spots[[kind]]$at]
  other <- sem_fit(R, a, x)
  if (is.null(found) || !is.null(other) && other$f < found$f - 1e-9) found <- other
  # The slower search only goes down from where it starts.
  if (!is.null(found) && found$f > fit$f + 1e-9) found <- sem_find_slowly(R, a, x)
  if (!is.null(found) && sem_flat(found, a)) NULL else found
}

# Can the unknowns move together and the model say the same?
sem_flat <- function(fit, a) {
  info <- sem_information(fit$W, sem_directions(fit$M, a$columns))
  size <- sqrt(diag(info))
  min(eigen(info / tcrossprod(size), symmetric = TRUE, only.values = TRUE)$values) < 1e-9
}

# From correlations back to the units of the items: every construct has the unit of its first item.
sem_units <- function(m, a, spread) {
  head <- spread[sem_first_items(m)]
  i <- a$u$i
  j <- a$u$j
  ifelse(a$u$kind == "L", spread[i] / head[j], ifelse(a$u$kind == "B", head[i] / head[j],
    ifelse(a$u$kind == "P", head[i] * head[j], spread[i] * spread[j])))
}

# Values on the standardised scale. NaN where a construct came out with a negative variance.
sem_standard <- function(M) {
  item <- sqrt(diag(M$S))
  lv <- suppressWarnings(sqrt(diag(M$C)))
  list(
    L = M$L * outer(1 / item, lv), B = M$B * outer(1 / lv, lv), C = M$C / tcrossprod(lv), rests = suppressWarnings(M$P / tcrossprod(sqrt(diag(M$P)))),
    left = diag(M$P) / diag(M$C), errors = suppressWarnings(M$E / tcrossprod(sqrt(diag(M$E))))
  )
}

# Browne & Cudeck (1993): 90% interval, and the chance of this chi-square if RMSEA were 0.05.
sem_rmsea <- function(chi, df, n) {
  if (df == 0) return(list(rmsea = NA_real_, low = NA_real_, high = NA_real_, close = NA_real_))
  bound <- function(prob) {
    if (pchisq(chi, df) <= prob) return(0)
    tryCatch(suppressWarnings(uniroot(function(l) pchisq(chi, df, l) - prob, c(0, max(10, 2 * chi)),
      extendInt = "downX", tol = 1e-9)$root), error = function(e) NA_real_)
  }
  size <- df * (n - 1)
  list(rmsea = sqrt(max(chi - df, 0) / size), low = sqrt(bound(0.95) / size), high = sqrt(bound(0.05) / size),
    close = pchisq(chi, df, 0.05^2 * size, lower.tail = FALSE))
}

# What the discrepancy would gain from freeing one more number (Sorbom, 1989), largest first.
# `low` leaves the other numbers where they are, as AMOS does (Joreskog & Sorbom, 1984), so it is
# never above `mi`.
sem_changes <- function(M, S, W, u, more, n, above = 4, most = CHANGES_SHOWN) {
  if (nrow(more) == 0L) return(cbind(more, mi = numeric(), low = numeric(), change = numeric()))
  columns <- sem_columns(rbind(u, more), nrow(M$S), ncol(M$LI))
  J <- sem_information(W, sem_directions(M, columns))
  old <- seq_len(nrow(u))
  size <- sqrt(diag(J))
  J <- J / tcrossprod(size)
  across <- J[old, -old, drop = FALSE]
  room <- 1 - colSums(across * solve(J[old, old], across, tol = 1e-14))
  g <- sem_slope(M, S, W, columns)[-old] / size[-old]
  # Without room the number cannot be told apart from those already in the model.
  ok <- room > 1e-6
  more <- cbind(more, mi = (n - 1) * g^2 / room, low = (n - 1) * g^2, change = -g / room / size[-old])[ok, ]
  more <- more[more$mi > above, ]
  more[order(-more$mi), ][seq_len(min(most, nrow(more))), ]
}

# The first item gives an axis its unit and its direction. When it is worded against most of the others,
# the whole axis would be turned round, so the first item that runs with most of them takes its place.
sem_leading_items <- function(m, S, told = FALSE) {
  for (l in m$lv) {
    b <- m$items[[l]]
    if (length(b) == 0L) next
    lead <- which(directions_in(S[b, b, drop = FALSE]) > 0)[[1L]]
    if (lead == 1L) next
    if (!told) note("other_first_item", paste(l, b[[1L]], b[[lead]], sep = "|"))
    m$items[[l]] <- c(b[[lead]], b[-lead])
  }
  m
}

# Items that run against most of the items of their axis.
against_the_rest <- function(loadings) if (sum(loadings) < 0) loadings > 0 else loadings < 0

# Chi-square and the measures of fit of one solution.
sem_fit_of <- function(fit, R, n, free) {
  p <- ncol(R)
  df <- p * (p + 1) / 2 - free
  # A model with as many unknowns as covariances always fits; what is left is rounding error.
  chi <- if (df == 0) 0 else (n - 1) * max(fit$f - as.numeric(determinant(R)$modulus) - p, 0)
  # The model without any relationship is the one that CFI and the others compare with.
  chi0 <- -(n - 1) * as.numeric(determinant(R)$modulus)
  df0 <- p * (p - 1) / 2
  out <- list(chi = chi, df = df, chi0 = chi0, df0 = df0, p = if (df > 0) pchisq(chi, df, lower.tail = FALSE) else NA_real_)
  if (df == 0) return(out)
  over <- max(chi - df, 0)
  over0 <- max(chi0 - df0, over)
  gap <- (R - fit$M$S)[lower.tri(R, diag = TRUE)]
  c(out, list(cfi = if (over0 > 0) 1 - over / over0 else 1, tli = (chi0 / df0 - chi / df) / (chi0 / df0 - 1),
    rmsea = sem_rmsea(chi, df, n), srmr = sqrt(mean(gap^2))))
}

# Can the numbers of a solution be right together? lavaan asks the same of the axes and of the errors, and takes a smallest
# eigenvalue below -1.8e-12 for impossible, however close its search came. Here the search stops within 3e-8 standard errors of
# the best point (`close` in sem_fit), and within 1e-5 where no step goes further, so the sign of a smaller number means nothing. The matrix is turned into
# correlations first, so that the units of the items do not count.
NO_SIGN <- 1e-7
sem_impossible_together <- function(C) {
  has <- diag(C) > 0
  sum(has) > 1L && min(eigen(cov2cor(C[has, has, drop = FALSE]), symmetric = TRUE, only.values = TRUE)$values) < -NO_SIGN
}
# The two that go together most, for the text.
closest_pair <- function(C) {
  diag(C) <- 0
  sort(which(abs(C) == max(abs(C)), arr.ind = TRUE)[1L, ])
}
# What is impossible in the matrices of one solution: a list of codes with what each is about, empty for a sound one. A variance
# below zero comes first. With one, the matrix that it stands in cannot be right either, so that says nothing new.
# `worst`: the variance to name, where the caller knows which one is the clearest.
sem_impossible <- function(M, keys, lv, worst = NULL) {
  out <- list()
  errors <- diag(M$E)
  axes <- diag(M$P)
  if (min(errors, axes) < 0) out$negative_variance <- if (is.null(worst)) c(keys, lv)[[which.min(c(errors, axes))]] else worst
  if (all(diag(M$C) > 0)) {
    C <- cov2cor(M$C)
    apart <- C
    diag(apart) <- 0
    if (max(abs(apart)) >= 1) out$constructs_not_apart <- paste(lv[closest_pair(C)], collapse = "|")
    else if (all(axes >= 0) && sem_impossible_together(C)) out$axes_impossible_together <- ""
  }
  if (all(errors >= 0) && sem_impossible_together(M$E)) out$errors_impossible_together <- paste(keys[closest_pair(suppressWarnings(M$E / sqrt(tcrossprod(pmax(errors, .Machine$double.xmin)))))], collapse = "|")
  out
}
note_impossible <- function(found) for (code in names(found)) note(code, found[[code]])

sem <- function(data) {
  m <- read_pls_model()
  m$parts <- Filter(length, lapply(setNames(m$lv, m$lv), function(l) opts[[paste0("parts_", l)]]))
  keys <- rownames(m$member)
  k <- length(m$lv)
  p <- length(keys)
  data <- complete_rows(data[keys])
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")
  for (v in keys) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- scale(as.matrix(data))
  spread <- attr(X, "scaled:scale") * sqrt((n - 1) / n)
  R <- crossprod(X) / (n - 1)
  dimnames(R) <- list(keys, keys)
  basis <- qr(R, tol = 1e-9)
  if (basis$rank < p) {
    if (n <= p) fail("too_few_rows")
    fail("overlapping_predictors", keys[[basis$pivot[[basis$rank + 1L]]]])
  }
  m <- sem_leading_items(m, R)
  made <- sem_parts(m)
  # Two parts have one covariance, and with nothing else in the model it cannot give two loadings.
  for (l in names(m$parts)) {
    others <- setdiff(m$lv, c(l, unlist(m$parts, use.names = FALSE)))
    if (length(m$parts[[l]]) == 2L && length(m$parts) == 1L && length(others) == 0L) fail("two_parts_alone", l)
  }
  u <- sem_unknowns(m)
  free <- nrow(u)
  df <- p * (p + 1) / 2 - free
  if (df < 0) fail("too_many_unknowns", paste(free, p * (p + 1) / 2, sep = "/"))
  a <- sem_layout(m, u)
  fit <- sem_find(R, m, a)
  if (is.null(fit)) fail("no_solution")
  # Without a positive variance an axis has no standard deviation, so nothing about it can be said.
  lost <- which(diag(fit$M$C) <= 0)
  if (length(lost) > 0L) fail("axis_without_variance", m$lv[[lost[[1L]]]])
  info <- sem_information(fit$W, sem_directions(fit$M, a$columns))
  size <- sqrt(diag(info))
  ev <- eigen(info / tcrossprod(size), symmetric = TRUE)
  if (ev$values[[free]] < 1e-9) fail("not_identified")
  se <- sqrt(rowSums(ev$vectors^2 %*% diag(1 / ev$values, free))) / size / sqrt(n - 1)
  M <- fit$M
  z <- sem_standard(M)
  units <- sem_units(m, a, spread)
  value <- fit$x * units
  se <- se * units

  # Things that make the rest doubtful come first.
  variances <- which(u$i == u$j & u$kind %in% c("P", "T"))
  below <- variances[fit$x[variances] < 0]
  worst <- if (length(below) > 0L) below[[which.min((fit$x / se * units)[below])]]
  impossible <- sem_impossible(M, keys, m$lv, if (!is.null(worst)) if (u$kind[[worst]] == "T") keys[[u$i[[worst]]]] else m$lv[[u$i[[worst]]]])
  note_impossible(impossible)

  fits <- sem_fit_of(fit, R, n, free)
  chi <- fits$chi
  chi0 <- fits$chi0
  put("sem_test", "model", chi2 = chi, df = df, p = fits$p, chi2_df = if (df > 0) chi / df else NA_real_, unknowns = free, n = n)
  # Whether the axes are apart is a question about the measures alone, where every pair of axes may be
  # correlated. The arrows would only show the correlations that they allow (Anderson and Gerbing, 1988).
  measures <- list(z = z)
  place <- seq_len(k)
  if (any(m$P > 0) || nrow(made) > 0L) {
    loose <- m
    loose$P[] <- 0
    own <- lengths(m$items) > 0L
    # The constructs with items, each correlated with every other: what one of the second order explains.
    if (nrow(made) > 0L) {
      place <- match(m$lv, m$lv[own])
      loose[c("lv", "items", "parts", "member", "P")] <- list(m$lv[own], m$items[own], list(), m$member[, own, drop = FALSE], loose$P[own, own, drop = FALSE])
    }
    free_u <- sem_unknowns(loose)
    layout <- sem_layout(loose, free_u)
    alone <- if (p * (p + 1) / 2 >= nrow(free_u)) sem_find_measures(R, loose, layout, fit, own)
    measures <- NULL
    if (!is.null(alone)) {
      measures <- list(z = sem_standard(alone$M))
      # The arrows do not rest on this solution, but the table of the axes does.
      if (length(impossible) == 0L && length(sem_impossible(alone$M, keys, loose$lv)) > 0L) note("measures_impossible")
      by <- sem_fit_of(alone, R, n, nrow(free_u))
      if (nrow(made) > 0L && by$df == df) note("parts_not_tested")
      # With an arrow or a curve between every two axes it is the same model.
      if (by$df < df && by$df > 0) put("sem_measurement", "measurement", chi2 = by$chi, df = by$df, p = by$p, chi2_df = by$chi / by$df, cfi = by$cfi, tli = by$tli, rmsea = by$rmsea$rmsea, srmr = by$srmr)
    }
  }
  if (df > 0) {
    WR <- fit$W %*% R
    gfi <- 1 - sum((WR - diag(p)) * t(WR - diag(p))) / sum(WR * t(WR))
    rmsea <- fits$rmsea
    index <- function(row, value, low = NA_real_, high = NA_real_) put("sem_fit", row, value = value, ci_low = low, ci_high = high)
    index("cfi", fits$cfi)
    index("tli", fits$tli)
    index("rmsea", rmsea$rmsea, rmsea$low, rmsea$high)
    index("pclose", rmsea$close)
    index("srmr", fits$srmr)
    index("gfi", gfi)
    index("agfi", 1 - p * (p + 1) / (2 * df) * (1 - gfi))
    index("nfi", 1 - chi / chi0)
    index("ifi", (chi0 - chi) / (chi0 - df))
    index("aic", chi + 2 * free)
    index("bic", chi + free * log(n))
  } else {
    note("nothing_to_test")
  }

  arrows <- which(u$kind == "B" & !u$i %in% made$part)
  arrows <- arrows[order(u$i[arrows], u$j[arrows])]
  rests <- which(is_rest(m, u))
  joined <- setdiff(which(u$kind == "P" & u$i != u$j), rests)
  tied <- which(u$kind == "T" & u$i != u$j)
  inside <- which(m$member == 1, arr.ind = TRUE)
  many <- lengths(m$items) > 1L
  inside <- inside[many[inside[, 2L]], , drop = FALSE]
  pairs <- if (sum(many) > 1L) t(combn(which(many), 2L)) else matrix(0L, 0L, 2L)
  routes <- pls_routes(m)
  if (length(routes) > MANY_ROUTES) {
    note("many_routes", MANY_ROUTES)
    routes <- list()
  }
  reach <- step <- m$P
  for (i in seq_len(k)) {
    step <- step %*% m$P
    reach <- reach + step
  }
  reached <- which(reach > 0, arr.ind = TRUE)
  reached <- reached[order(reached[, 1L], reached[, 2L]), , drop = FALSE]
  between <- which(reach - m$P > 0, arr.ind = TRUE)
  between <- between[order(between[, 1L], between[, 2L]), , drop = FALSE]
  # Arrows are stored from cause to result, as in pls.R.
  effects <- function(B) {
    B <- t(B)
    dimnames(B) <- dimnames(m$P)
    list(B = B, total = solve(diag(k) - B) - diag(k))
  }

  # One long vector of standardised values for each sample, in the order of these pieces.
  pieces <- function(M, z, R) {
    e <- effects(z$B)
    list(
      loadings = z$L[inside], parts = z$B[cbind(made$part, made$of)], paths = z$B[cbind(u$i[arrows], u$j[arrows])],
      joined = z$C[cbind(u$i[joined], u$j[joined])], tied = z$errors[cbind(u$i[tied], u$j[tied])],
      r2 = 1 - z$left[match(m$explained, m$lv)],
      routes = vapply(routes, function(r) route_product(e$B, r), 0),
      indirect = e$total[between] - e$B[between], total = e$total[reached], htmt = pls_htmt(R, m)[pairs],
      rests = z$rests[cbind(u$i[rests], u$j[rests])], htmt2 = pls_htmt2(R, m)[pairs]
    )
  }
  # As in pls.R; and with 70 items one sample takes so long that 5,000 pass the limit of the app.
  samples <- boot_samples(n, heavy = n > 20000L || n * p^2 > 1.2e7 || p > 70L)
  inverse <- sem_inverse(info)
  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  # Where only the slower search found the solution, most samples have none, and each search for it is long.
  hard <- !is.null(fit$slowly)
  tries <- if (hard) SAMPLE_TRIES else Inf
  again <- function(i) {
    D <- X[sample.int(n, n, replace = TRUE), , drop = FALSE]
    middle <- colMeans(D)
    S <- crossprod(D) / n - tcrossprod(middle)
    width <- sqrt(pmax(diag(S), 0))
    if (any(width < 1e-8)) return(NULL)
    S <- S / tcrossprod(width)
    b <- sem_fit(S, a, fit$x, 1e-9, inverse, SEM_ROUNDS, tries = tries)
    if (is.null(b)) return(NULL)
    one <- unlist(pieces(b$M, sem_standard(b$M), S), use.names = FALSE)
    # The last two pieces can be missing in a sample that is good for all the rest: HTMT2, and what two axes share
    # beside their arrows when nothing of one of them is left unexplained.
    if (all(is.finite(one[seq_len(length(one) - nrow(pairs) - length(rests))]))) one
  }
  solved <- function(found) sum(lengths(found) > 0L)
  # What the first samples show decides about the others, so they are never shared.
  tried <- first <- min(samples, if (hard) 50L else 200L)
  each_told <- function(count, before) share_work(max(0L, count), again, NULL, alone = Inf, before = before, after = samples - before - max(0L, count))
  found <- each_told(min(tried, 50L), 0L)
  # When more than one in twenty has none, searching each to the end would pass the limit of the app.
  if (solved(found) < 48L) tries <- SAMPLE_TRIES
  found <- c(found, each_told(tried - 50L, 50L))
  # Most of the first ones had no solution: the rest would take minutes and say the same.
  if (tried < samples && solved(found) >= first / 2) {
    found <- c(found, share_work(samples - tried, again, function(i) sample.int(n, n, replace = TRUE), before = tried))
    tried <- samples
  }
  boot <- do.call(rbind, found)
  whole <- pieces(M, z, R)
  piece_of <- rep(names(whole), lengths(whole))
  # Fewer than half of the samples would describe only the convenient ones.
  enough <- NROW(boot) >= samples / 2
  sampled <- if (enough) lapply(setNames(nm = names(whole)), function(s) boot[, piece_of == s, drop = FALSE])
  interval <- function(piece, i) {
    if (!enough) return(list(boot_low = NA_real_, boot_high = NA_real_))
    x <- sampled[[piece]][, i]
    has <- is.finite(x)
    # The samples without this number can all belong at one end. Once they are more than an interval leaves out there,
    # it has no end to give (lostSamples.ts marks the other numbers from the same share on).
    if (!all(has) && sum(has) < (1 - ENDS[[1L]]) * samples) return(list(boot_low = NA_real_, boot_high = NA_real_))
    ci <- boot_ends(x[has], whole[[piece]][[i]])
    list(boot_low = ci[[1L]], boot_high = ci[[2L]])
  }
  # The estimate in the units of the items with its test, then the standardised value.
  row <- function(table, ref, r, standard, piece = NULL, i = NULL, named = "beta") {
    test <- if (is.na(r)) list(b = 1, se = NA_real_, z = NA_real_, p = NA_real_)
      else list(b = value[[r]], se = se[[r]], z = value[[r]] / se[[r]], p = 2 * pnorm(-abs(value[[r]] / se[[r]])))
    do.call(put, c(list(table, ref), test, if (!is.null(piece)) c(setNames(list(standard), named), interval(piece, i))))
  }
  ref <- function(...) paste(m$lv[c(...)], collapse = "|")

  # The measures.
  for (l in which(many)) {
    b <- m$items[[l]]
    loading <- z$L[match(b, keys), l]
    # Errors with a covariance count in full (Raykov, 2001); without one this is the usual formula.
    at <- match(b, keys)
    unexplained <- sum(M$E[at, at] / tcrossprod(sqrt(diag(M$S)[at])))
    put("sem_quality", m$lv[[l]], items = length(b), alpha = alpha_of(as.matrix(data[b])),
      rho_c = sum(loading)^2 / (sum(loading)^2 + unexplained), ave = mean(loading^2))
    for (v in b[against_the_rest(loading)]) note("negative_loading", v)
    for (i in which(inside[, 2L] == l)) {
      r <- which(u$kind == "L" & u$i == inside[i, 1L])
      row(paste0("sem_loadings:", m$lv[[l]]), keys[[inside[i, 1L]]], if (length(r)) r else NA_integer_, whole$loadings[[i]], "loadings", i)
    }
  }
  for (l in unique(made$of)) {
    rows <- which(made$of == l)
    loading <- whole$parts[rows]
    put("sem_made", m$lv[[l]], parts = length(rows), rho_c = sum(loading)^2 / (sum(loading)^2 + sum(1 - loading^2)), ave = mean(loading^2))
    for (i in rows) {
      r <- which(u$kind == "B" & u$i == made$part[[i]])
      row(paste0("sem_parts:", m$lv[[l]]), m$lv[[made$part[[i]]]], if (length(r)) r else NA_integer_, whole$parts[[i]], "parts", i)
    }
    for (i in rows[against_the_rest(loading)]) note("negative_part", m$lv[[made$part[[i]]]])
  }
  if (sum(many) > 1L) {
    # The same axes in the model of the measures.
    apart <- measures$z
    shown <- if (is.null(apart)) integer() else which(many)
    for (i in seq_along(shown)) {
      cells <- lapply(setNames(seq_along(shown), m$lv[shown]), function(j) {
        if (j < i) apart$C[place[shown[[i]]], place[shown[[j]]]]
        else if (j == i) sqrt(mean(apart$L[match(m$items[[shown[[i]]]], keys), place[shown[[i]]]]^2)) else NA_real_
      })
      do.call(put, c(list("fornell_larcker", m$lv[[shown[[i]]]]), cells))
    }
    for (i in seq_len(nrow(pairs))) do.call(put, c(list("htmt", ref(pairs[i, ]), htmt = whole$htmt[[i]]), interval("htmt", i)))
    for (i in seq_len(nrow(pairs))) {
      range <- htmt2_interval(whole$htmt2[[i]], if (enough) sampled$htmt2[, i])
      do.call(put, c(list("htmt2", ref(pairs[i, ]), htmt2 = whole$htmt2[[i]]), range[c("boot_low", "boot_high")]))
    }
  }

  # The model.
  for (i in seq_along(m$explained)) do.call(put, c(list("sem_r2", m$explained[[i]], r2 = whole$r2[[i]]), interval("r2", i)))
  for (i in seq_along(arrows)) row("sem_paths", ref(u$j[[arrows[[i]]]], u$i[[arrows[[i]]]]), arrows[[i]], whole$paths[[i]], "paths", i)
  raw <- effects(M$B * matrix(spread[sem_first_items(m)], k, k) / matrix(spread[sem_first_items(m)], k, k, byrow = TRUE))
  for (i in seq_along(routes)) {
    do.call(put, c(list("sem_indirect", paste(routes[[i]], collapse = "|"), b = route_product(raw$B, routes[[i]]), beta = whole$routes[[i]]), interval("routes", i)))
  }
  for (i in seq_len(nrow(between))) {
    do.call(put, c(list("sem_total_indirect", ref(between[i, ]), b = (raw$total - raw$B)[between][[i]], beta = whole$indirect[[i]]), interval("indirect", i)))
  }
  if (nrow(between) > 0L) for (i in seq_len(nrow(reached))) {
    do.call(put, c(list("sem_total", ref(reached[i, ]), b = raw$total[reached][[i]], beta = whole$total[[i]]), interval("total", i)))
  }
  for (i in seq_along(joined)) row("sem_joined", ref(u$i[[joined[[i]]]], u$j[[joined[[i]]]]), joined[[i]], whole$joined[[i]], "joined", i, "r")
  for (i in seq_along(rests)) row("sem_rests", ref(u$i[[rests[[i]]]], u$j[[rests[[i]]]]), rests[[i]], whole$rests[[i]], "rests", i, "r")
  for (i in seq_along(tied)) row("sem_errors", paste(keys[c(u$i[[tied[[i]]]], u$j[[tied[[i]]]])], collapse = "|"), tied[[i]], whole$tied[[i]], "tied", i, "r")
  for (r in variances) row("sem_variances", if (u$kind[[r]] == "P") m$lv[[u$i[[r]]]] else keys[[u$i[[r]]]], r)

  # What could be added. These are only numbers: a reason has to come from the person.
  open <- list()
  if (df > 0) {
    solo <- keys %in% unlist(m$items[!many])
    grid <- function(kind, rows, cols, keep) {
      g <- expand.grid(i = rows, j = cols)
      g <- g[keep(g$i, g$j), , drop = FALSE]
      data.frame(kind = rep(kind, nrow(g)), g)
    }
    known <- paste(u$kind, u$i, u$j)
    fresh <- function(g) g[!paste(g$kind, g$i, g$j) %in% known & !paste(g$kind, g$j, g$i) %in% known, , drop = FALSE]
    offer <- function(table, g, name) {
      open[[sub("add", "all", table, fixed = TRUE)]] <<- g
      g <- sem_changes(M, R, fit$W, u, g, n)
      if (nrow(g) == 0L) return(invisible())
      shift <- g$change * sem_units(m, list(u = g), spread)
      for (i in seq_len(nrow(g))) put(table, name(g$i[[i]], g$j[[i]]), mi = g$mi[[i]], mi_low = g$low[[i]], change = shift[[i]])
    }
    offer("sem_add_errors", fresh(grid("T", which(!solo), which(!solo), function(i, j) i < j)), function(i, j) paste(keys[c(i, j)], collapse = "|"))
    offer("sem_add_loadings", grid("L", which(!solo), which(many), function(i, j) m$member[cbind(i, j)] == 0), function(i, j) paste(m$lv[[j]], keys[[i]], sep = "|"))
    if (length(arrows) > 0L) {
      # Only arrows into constructs that something already leads to, and never one that closes a circle.
      ends <- match(m$explained, m$lv)
      offer("sem_add_paths", grid("B", ends, setdiff(seq_len(k), made$part), function(i, j) i != j & m$P[cbind(j, i)] == 0 & reach[cbind(i, j)] == 0), function(i, j) ref(j, i))
      # What stays unexplained in two constructs that stand side by side, such as two mediators.
      offer("sem_add_rests", fresh(grid("P", ends, ends, function(i, j) i < j & reach[cbind(i, j)] == 0 & reach[cbind(j, i)] == 0)), function(i, j) ref(i, j))
    }
  }

  # Mardia (1970). Bentler (2005) reads a z above 5 as clearly not normal.
  d2 <- rowSums((X %*% chol2inv(chol(R))) * X) * n / (n - 1)
  kurtosis <- mean(d2^2) - p * (p + 2)
  kurtosis_z <- kurtosis / sqrt(8 * p * (p + 2) / n)
  put("sem_normality", "multivariate", kurtosis = kurtosis, z = kurtosis_z)
  if (kurtosis_z > 5) note("not_normal")
  sem_printout(data, X, R, fit, m, a, u, units, spread, d2, chi, chi0, df, open)

  if (enough) {
    note("boot_samples", samples)
    note("boot_seed", BOOT_SEED)
    if (NROW(boot) < samples) note("boot_dropped", samples - NROW(boot))
  } else {
    note("no_intervals")
    note("samples_tried", tried)
    note("samples_solved", NROW(boot))
  }
  # Bentler & Chou (1987): at least five people for each unknown.
  if (n < max(100, 5 * free)) note("few_people_for_model", max(100, 5 * free))
}
