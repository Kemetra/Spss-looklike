# Thesis Studio: the model of sem.R for answers that are an order and not numbers with equal steps (WLSMV).
# Read by analyze_data.R after models.R, pls.R, sem.R, pls_detail.R and pls_printout.R, whose helpers it uses:
# the unknowns of a model, its covariances and their slopes, the routes, HTMT and the tables of the printout.
#
# Behind each answer stands a feeling that is normally distributed, and cut points say where it turns into the next
# answer. The model is fitted to the correlations of these feelings. Written from the published formulas:
#   cut points and correlations behind the answers   Olsson (1979), in two steps
#   how sure they are, together                      Muthen (1984)
#   the two-dimensional normal distribution          Drezner & Wesolowsky (1990)
#   an empty cell in a table of two by two           Brown & Benedetti (1977): half a person, margins kept
#   diagonal weights and robust standard errors      Muthen, du Toit & Spisic (1997)
#   test of fit with corrected average and spread    Asparouhov & Muthen (2010)
#   reliability of the sum of the answers            Green & Yang (2009)
# docs/plans/2026-12-26-ordered-answers.md has how often it is right and why it is a choice.
#
# Options: those of sem.R. As there, the first item of an axis has a loading of 1 before the numbers are standardised.

# More different answers than this are hardly an order any more, and a cut point needs people on both of its sides.
ORDERED_ANSWERS <- 10L
# Fewer people make the errors too small, and the test of fit refuses too many right models.
ORDERED_PEOPLE <- 200L
# When answers lean, the links between axes need more. The skewness of the middle item says whether they do.
ORDERED_PEOPLE_LEANING <- 400L
ORDERED_LEANING <- 0.75
ORDERED_ROUNDS <- 500L
# So many numbers at once when the people are gone through.
ORDERED_AT_ONCE <- 2e6

# Points and weights of Gauss and Legendre between 0 and 1.
ordered_legendre <- function(points) {
  i <- seq_len(points - 1)
  J <- matrix(0, points, points)
  J[cbind(i, i + 1)] <- J[cbind(i + 1, i)] <- i / sqrt(4 * i^2 - 1)
  e <- eigen(J, symmetric = TRUE)
  list(at = (e$values + 1) / 2, weight = e$vectors[1L, ]^2)
}
ORDERED_RULE <- ordered_legendre(24L)

# The share of people below both of two cut points, for every pair of `a` and `b`, as one long vector.
ordered_below <- function(a, b, r) {
  h <- rep(a, length(b))
  k <- rep(b, each = length(a))
  turn <- asin(r)
  s <- sin(turn * ORDERED_RULE$at)
  under <- exp((outer(h * k, s) - (h^2 + k^2) / 2) / rep(1 - s^2, each = length(h)))
  pnorm(h) * pnorm(k) + drop(under %*% ORDERED_RULE$weight) * turn / (2 * pi)
}

# The shares of a table of answers of two items, and how they move with the correlation r.
# `a`, `b`: the cut points of the two items.
ordered_table <- function(a, b, r) {
  # From what lies below each corner to what lies in each cell.
  cells <- function(inside, right, bottom, corner) {
    G <- matrix(0, length(a) + 2L, length(b) + 2L)
    G[seq_along(a) + 1L, ] <- c(numeric(length(a)), inside, right)
    G[length(a) + 2L, ] <- c(0, bottom, corner)
    top <- seq_len(length(a) + 1L)
    left <- seq_len(length(b) + 1L)
    G[top + 1L, left + 1L] - G[top, left + 1L] - G[top + 1L, left] + G[top, left]
  }
  h <- rep(a, length(b))
  k <- rep(b, each = length(a))
  height <- exp(-(h^2 - 2 * r * h * k + k^2) / (2 * (1 - r^2))) / (2 * pi * sqrt(1 - r^2))
  share <- cells(ordered_below(a, b, r), pnorm(a), pnorm(b), 1)
  share[share < 1e-12] <- 1e-12
  list(share = share, slope = cells(height, numeric(length(a)), numeric(length(b)), 0))
}

# The correlation behind two items, by maximum likelihood with the cut points held. NA when it still gets better at .99
# or -.99, as when everybody who chose a rare answer to one item chose the lowest answer to the other. lavaan then gives
# the place where its search stopped, such as -.95, and says nothing.
ordered_correlation <- function(counts, a, b) {
  if (length(counts) == 4L && any(counts == 0)) counts <- counts + (if (counts[1L] == 0 || counts[4L] == 0) 0.5 else -0.5) * c(1, -1, -1, 1)
  n <- sum(counts)
  look <- function(r) {
    t <- ordered_table(a, b, r)
    list(r = r, value = sum(counts * log(t$share)), step = sum(counts * t$slope / t$share) / (n * sum(t$slope^2 / t$share)))
  }
  # A first guess with equal steps between the answers.
  x <- seq_len(nrow(counts))
  y <- seq_len(ncol(counts))
  mx <- sum(counts * x) / n
  my <- sum(t(counts) * y) / n
  r <- sum(counts * outer(x - mx, y - my)) / sqrt(sum(counts * (x - mx)^2) * sum(t(counts) * (y - my)^2))
  now <- look(min(max(r, -0.9), 0.9))
  for (round in 1:60) {
    step <- now$step
    repeat {
      if (!is.finite(step) || (abs(now$r) > 0.9899 && step * now$r > 0)) return(NA_real_)
      if (abs(step) < 1e-11) return(now$r)
      if (abs(now$r + step) < 0.99) {
        new <- look(now$r + step)
        if (new$value >= now$value - 1e-9) break
      }
      step <- step / 2
    }
    now <- new
  }
  NA_real_
}

# How far a person with each pair of answers pulls at the correlation, times the number of people. The cut points come
# from the same people, so the correlation inherits their doubt.
ordered_pull <- function(counts, a, b, r) {
  n <- sum(counts)
  t <- ordered_table(a, b, r)
  s <- t$slope / t$share
  # What one person moves at each cut point, for each answer, and what the cut points move at the correlation.
  through <- function(counts, s, share, mine, other) {
    inner <- pnorm(outer(-r * mine, c(-Inf, other, Inf), `+`) / sqrt(1 - r^2))
    side <- dnorm(mine) * (inner[, -1L, drop = FALSE] - inner[, -ncol(inner), drop = FALSE])
    pulled <- counts * s / share
    last <- nrow(counts)
    across <- rowSums(side * (pulled[-last, , drop = FALSE] - pulled[-1L, , drop = FALSE]))
    moved <- (outer(seq_len(last), seq_along(mine), `<=`) - rep(pnorm(mine), each = last)) / rep(n * dnorm(mine), each = last)
    drop(moved %*% across)
  }
  n * (s - outer(through(counts, s, t$share, a, b), through(t(counts), t(s), t(t$share), b, a), `+`)) / sum(counts * s^2)
}

# The answers as whole numbers from 1 on, without those that nobody chose.
ordered_codes <- function(X) {
  X[] <- apply(X, 2L, function(x) match(x, sort(unique(x))))
  X
}

# Cut points, the correlations behind the answers, and the covariances of these correlations times the number of people.
ordered_moments <- function(X) {
  n <- nrow(X)
  p <- ncol(X)
  many <- apply(X, 2L, max)
  cuts <- lapply(seq_len(p), function(i) qnorm(cumsum(tabulate(X[, i], many[[i]]))[-many[[i]]] / n))
  names(cuts) <- colnames(X)
  pairs <- which(lower.tri(diag(p)), arr.ind = TRUE)
  R <- diag(p)
  dimnames(R) <- list(colnames(X), colnames(X))
  pulls <- vector("list", nrow(pairs))
  cell <- function(i, j, rows = TRUE) X[rows, i] + (X[rows, j] - 1L) * many[[i]]
  for (q in seq_len(nrow(pairs))) {
    i <- pairs[q, 1L]
    j <- pairs[q, 2L]
    counts <- matrix(tabulate(cell(i, j), many[[i]] * many[[j]]), many[[i]])
    r <- ordered_correlation(counts, cuts[[i]], cuts[[j]])
    if (is.na(r)) fail("no_correlation", paste(colnames(X)[c(j, i)], collapse = "|"))
    R[i, j] <- R[j, i] <- r
    pulls[[q]] <- ordered_pull(counts, cuts[[i]], cuts[[j]], r)
  }
  doubt <- matrix(0, nrow(pairs), nrow(pairs))
  for (rows in split(seq_len(n), (seq_len(n) - 1L) %/% ceiling(ORDERED_AT_ONCE / max(nrow(pairs), 1L)))) {
    doubt <- doubt + crossprod(matrix(vapply(seq_along(pulls), function(q) pulls[[q]][cell(pairs[q, 1L], pairs[q, 2L], rows)], numeric(length(rows))), length(rows)))
  }
  list(n = n, p = p, cuts = cuts, R = R, pairs = pairs, doubt = doubt / n)
}

# Least squares with weights by Gauss and Newton. `of(x)` gives what the model implies and its slopes. NULL when no
# solution is found.
ordered_search <- function(seen, weight, x, of) {
  value <- function(now) sum(weight * (seen - now$is)^2)
  now <- of(x)
  if (is.null(now)) return(NULL)
  for (round in seq_len(ORDERED_ROUNDS)) {
    WD <- weight * now$slope
    inverse <- sem_inverse(crossprod(now$slope, WD))
    if (is.null(inverse)) return(NULL)
    slope <- drop(crossprod(WD, seen - now$is))
    step <- drop(inverse %*% slope)
    gain <- sum(step * slope)
    if (gain < 1e-14) return(c(list(x = x, inverse = inverse, f = value(now)), now))
    part <- 1
    repeat {
      new <- of(x + part * step)
      if (!is.null(new) && value(new) <= value(now) - 1e-4 * part * gain) break
      part <- part / 2
      # At the limit of the computer's precision no step looks better.
      if (part < 1e-7) return(if (gain < 1e-9) c(list(x = x, inverse = inverse, f = value(now)), now))
    }
    x <- x + part * step
    now <- new
  }
  NULL
}

# The numbers of the model: those of sem.R without the variances of the errors, which follow from the rest because every
# feeling has a variance of 1.
ordered_unknowns <- function(m) {
  u <- sem_unknowns(m)
  u[!(u$kind == "T" & u$i == u$j), ]
}

# The matrices of the model at the values x, where the errors fill up what the axes leave of a variance of 1.
ordered_matrices <- function(x, a) {
  M <- sem_matrices(x, a)
  diag(M$E) <- 1 - diag(M$S)
  diag(M$S) <- 1
  M
}

# The correlations that the model implies at the values x, and how they move with x. NULL where the model has none.
ordered_implied <- function(x, a, pairs) {
  M <- tryCatch(sem_matrices(x, a), error = function(e) NULL)
  if (is.null(M) || !all(is.finite(M$S))) return(NULL)
  d <- sem_directions(M, a$columns)
  i <- pairs[, 1L]
  j <- pairs[, 2L]
  slope <- (d$U[i, , drop = FALSE] * d$V[j, , drop = FALSE] + d$V[i, , drop = FALSE] * d$U[j, , drop = FALSE]) * rep(d$half, each = length(i))
  list(is = M$S[pairs], slope = slope)
}

# The model fitted to the correlations behind the answers. NULL when no solution is found.
# The item that goes best with the others gives an axis its unit here, for the search and for the errors. When the first item
# hardly belongs to its axis, numbers in its unit differ by many orders of magnitude, and the search walks along an edge.
# Of two items neither goes better with the other, and the weaker one can stand first. So the next item gets a try as well.
ordered_fit <- function(s, m) {
  seen <- s$R[s$pairs]
  weight <- 1 / diag(s$doubt)
  for (place in 1:2) {
    for (l in seq_along(m$lv)) {
      b <- m$items[[l]]
      lead <- order(-rowSums(abs(s$R[b, b])))[[place]]
      m$items[[l]] <- c(b[[lead]], b[-lead])
    }
    u <- ordered_unknowns(m)
    a <- sem_layout(m, u)
    fit <- ordered_search(seen, weight, sem_start(s$R, m, a), function(x) ordered_implied(x, a, s$pairs))
    if (!is.null(fit)) return(c(fit, list(u = u, a = a, weight = weight, seen = seen, M = ordered_matrices(fit$x, a))))
  }
  NULL
}

# The matrices of the same solution when the first item of each axis gives the unit, as the result shows them.
ordered_first <- function(M, m) {
  unit <- M$L[cbind(match(vapply(m$items, `[[`, "", 1L), rownames(m$member)), seq_along(m$lv))]
  M$L <- M$L / rep(unit, each = nrow(M$L))
  M$B <- M$B * outer(unit, 1 / unit)
  M$P <- M$P * outer(unit, unit)
  M$C <- M$C * outer(unit, unit)
  M
}

# Asparouhov & Muthen (2010): a chi-square with the average and the spread that its degrees of freedom ask for. `UG`: what
# is left of the weights, times the covariances of what was seen.
ordered_test <- function(chi, df, UG) {
  if (df == 0) return(list(chi = 0, df = 0, p = NA_real_, plain = 0, scale = NA_real_, shift = NA_real_))
  a <- sqrt(df / sum(UG * t(UG)))
  shift <- df - a * sum(diag(UG))
  value <- a * chi + shift
  list(chi = value, df = df, p = pchisq(value, df, lower.tail = FALSE), plain = chi, scale = 1 / a, shift = shift)
}

# Maydeu-Olivares (2017): SRMR without the part that chance alone puts into it, with its 90% interval. Correlations behind
# few answers move a lot from one sample to the next, so SRMR itself stands above 0.08 for most right models of two answers
# and 200 people. `left`: what the model leaves of each correlation, `doubt`: the covariances of these.
# The interval rests on an approximation in which `bend` stays near 1. With one or two degrees of freedom `bend` can come near
# zero, and the interval would end at 17 or have no width at all. So below a half there is none.
ordered_usrmr <- function(left, doubt, p) {
  size <- sum(left^2)
  if (size == 0) return(c(0, NA_real_, NA_real_))
  pairs <- p * (p + 1) / 2
  moves <- sum(doubt^2) + 2 * sum(left * (doubt %*% left))
  bend <- 1 - moves / (4 * size^2)
  # Chance alone leaves as much as this, or more: nothing is left for the model.
  value <- if (size > sum(diag(doubt))) sqrt((size - sum(diag(doubt))) / pairs) / bend else 0
  if (bend < 0.5) return(c(value, NA_real_, NA_real_))
  half <- qnorm(0.95) * sqrt(moves / (2 * pairs * size)) / bend
  c(value, max(value - half, 0), value + half)
}

# Chi-square and the measures of fit of one solution. As lavaan does, one person less counts.
ordered_fit_of <- function(fit, s) {
  n <- s$n - 1
  WD <- fit$weight * fit$slope
  left <- fit$weight * s$doubt - WD %*% fit$inverse %*% crossprod(WD, s$doubt)
  test <- ordered_test(n * fit$f, length(fit$seen) - length(fit$x), left)
  # The model without any relationship is the one that CFI and TLI compare with.
  none <- ordered_test(n * sum(fit$weight * fit$seen^2), length(fit$seen), fit$weight * s$doubt)
  out <- list(test = test, none = none)
  if (test$df == 0) return(out)
  over <- max(test$chi - test$df, 0)
  over0 <- max(none$chi - none$df, over)
  rest <- fit$seen - fit$is
  turn <- diag(length(rest)) - tcrossprod(fit$slope %*% fit$inverse, WD)
  c(out, list(cfi = if (over0 > 0) 1 - over / over0 else 1, tli = (none$chi / none$df - test$chi / test$df) / (none$chi / none$df - 1),
    rmsea = sem_rmsea(test$chi, test$df, s$n), srmr = sqrt(sum(rest^2) / (s$p * (s$p + 1) / 2)),
    usrmr = ordered_usrmr(rest, turn %*% tcrossprod(s$doubt, turn) / s$n, s$p)))
}

# Green & Yang (2009): how much of the spread of the sum of the answers, as they were given, comes from the axis. The
# composite reliability is about the feelings behind the answers and is higher. `common`: the correlations that the axis
# gives the items, `whole`: those of the model. `values`: the different answers of each item.
ordered_reliability <- function(common, whole, cuts, values) {
  spread <- function(R, same) {
    total <- 0
    for (i in seq_along(cuts)) for (j in seq_along(cuts)) {
      apart <- outer(pnorm(cuts[[i]]), pnorm(cuts[[j]]))
      # An item goes with itself completely.
      below <- if (same && i == j) pnorm(outer(cuts[[i]], cuts[[j]], pmin)) else ordered_below(cuts[[i]], cuts[[j]], R[i, j])
      total <- total + sum(tcrossprod(diff(values[[i]]), diff(values[[j]])) * (below - apart))
    }
    total
  }
  if (any(abs(common) > 1)) return(NA_real_)
  spread(common, FALSE) / spread(whole, TRUE)
}

# The covariances of the numbers of the model by Muthen, du Toit & Spisic (1997). `bend` says how hard the solution can be
# moved. They took what the model expects there. lavaan since 0.7-3 counts as well how the slopes themselves move, and so
# does the app: its intervals hold the true value more often (docs/plans/2026-12-26-ordered-answers.md). lavaan counts
# everybody there and one person less in the rest, which `ordered_count` repeats. NULL when the solution can be moved for nothing.
ordered_count <- function(s) s$n / (s$n - 1)
ordered_spread <- function(fit, s) {
  bend <- ordered_slopes(fit$x, function(x) {
    now <- ordered_implied(x, fit$a, s$pairs)
    drop(crossprod(now$slope, fit$weight * (now$is - fit$seen)))
  })
  bend <- (bend + t(bend)) / 2
  size <- diag(bend)
  if (any(size <= 0) || min(eigen(bend / tcrossprod(sqrt(size)), TRUE, TRUE)$values) < 1e-9) return(NULL)
  WD <- fit$weight * fit$slope
  inverse <- solve(bend / tcrossprod(sqrt(size))) / tcrossprod(sqrt(size))
  inverse %*% crossprod(WD, s$doubt %*% WD) %*% inverse / (s$n - 1) * ordered_count(s)^2
}

# How a list of numbers that follow from the model moves with the numbers of the model, by small steps to both sides.
ordered_slopes <- function(x, of) {
  step <- 1e-5 * pmax(abs(x), 0.01)
  matrix(vapply(seq_along(x), function(r) (of(replace(x, r, x[[r]] + step[[r]])) - of(replace(x, r, x[[r]] - step[[r]]))) / (2 * step[[r]]), of(x)), ncol = length(x))
}

sem_ordered <- function(data) {
  m <- read_pls_model()
  keys <- rownames(m$member)
  k <- length(m$lv)
  data <- complete_rows(data[keys])
  n <- nrow(data)
  p <- length(keys)
  # As in sem.R.
  if (n < 3L) fail("too_few_rows")
  for (v in keys) if (is_constant(data[[v]])) fail("constant_column", v)
  if (n <= p) fail("too_few_rows")
  values <- lapply(data, function(x) sort(unique(x)))
  long <- keys[lengths(values) > ORDERED_ANSWERS]
  if (length(long) > 0L) fail("not_ordered_answers", long[[1L]])
  # The spread of the only item of an axis is not in the correlations, so such an axis cannot be placed.
  lonely <- m$lv[lengths(m$items) < 2L]
  if (length(lonely) > 0L) fail("axis_of_one_item", lonely[[1L]])
  u <- ordered_unknowns(m)
  free <- nrow(u)
  if (free > p * (p - 1) / 2) fail("too_many_unknowns", paste(free, p * (p - 1) / 2, sep = "/"))
  codes <- ordered_codes(as.matrix(data))
  s <- ordered_moments(codes)
  fit <- ordered_fit(s, m)
  if (is.null(fit)) fail("no_solution")
  # A first item that goes against the rest of its axis does not turn the axis round, as in sem.R. The solution decides
  # here and not the answers, because the two can differ when an item hardly belongs to its axis. An item that has nothing
  # to do with it gives no unit at all.
  for (l in seq_len(k)) {
    b <- m$items[[l]]
    loading <- fit$M$L[match(b, keys), l]
    lead <- which(!against_the_rest(loading) & abs(loading) > 1e-6)[[1L]]
    if (lead == 1L) next
    note("other_first_item", paste(m$lv[[l]], b[[1L]], b[[lead]], sep = "|"))
    m$items[[l]] <- c(b[[lead]], b[-lead])
  }
  M <- ordered_first(fit$M, m)
  lost <- which(diag(M$C) <= 0)
  if (length(lost) > 0L) fail("axis_without_variance", m$lv[[lost[[1L]]]])
  # Two numbers that only count together give a table of slopes with nothing left in one direction.
  info <- crossprod(fit$slope, fit$weight * fit$slope)
  if (min(eigen(info / tcrossprod(sqrt(diag(info))), TRUE, TRUE)$values) < 1e-9) fail("not_identified")
  spread <- ordered_spread(fit, s)
  if (is.null(spread)) fail("not_identified")
  z <- sem_standard(M)

  # Things that make the rest doubtful come first.
  below <- c(setNames(diag(M$E), keys), setNames(z$left, m$lv))
  impossible <- sem_impossible(M, keys, m$lv, names(below)[[which.min(below)]])
  note_impossible(impossible)

  fits <- ordered_fit_of(fit, s)
  put("sem_test", "model", chi2 = fits$test$chi, df = fits$test$df, p = fits$test$p, chi2_df = if (fits$test$df > 0) fits$test$chi / fits$test$df else NA_real_,
    unknowns = free + length(unlist(s$cuts)), n = n)
  # Whether the axes are apart is a question about the measures alone; see sem.R.
  measures <- z
  if (any(m$P > 0)) {
    loose <- m
    loose$P[] <- 0
    alone <- if (nrow(ordered_unknowns(loose)) <= p * (p - 1) / 2) ordered_fit(s, loose)
    measures <- NULL
    if (!is.null(alone)) {
      # Its axes point the same way as those of the model. An item that hardly belongs to its axis can change sides here.
      measures <- sem_standard(alone$M)
      same <- sign(colSums(measures$L * z$L))
      measures$C <- measures$C * outer(same, same)
      if (length(impossible) == 0L && length(sem_impossible(alone$M, keys, m$lv)) > 0L) note("measures_impossible")
      by <- ordered_fit_of(alone, s)
      if (by$test$df < fits$test$df && by$test$df > 0) put("sem_measurement", "measurement", chi2 = by$test$chi, df = by$test$df, p = by$test$p,
        chi2_df = by$test$chi / by$test$df, cfi = by$cfi, tli = by$tli, rmsea = by$rmsea$rmsea, srmr = by$srmr)
    }
  }
  if (fits$test$df > 0) {
    index <- function(row, value, low = NA_real_, high = NA_real_) put("sem_fit", row, value = value, ci_low = low, ci_high = high)
    index("cfi", fits$cfi)
    index("tli", fits$tli)
    index("rmsea", fits$rmsea$rmsea, fits$rmsea$low, fits$rmsea$high)
    index("pclose", fits$rmsea$close)
    index("srmr", fits$srmr)
    index("usrmr", fits$usrmr[[1L]], fits$usrmr[[2L]], fits$usrmr[[3L]])
  } else {
    note("nothing_to_test")
  }

  arrows <- which(u$kind == "B")
  arrows <- arrows[order(u$i[arrows], u$j[arrows])]
  rests <- which(is_rest(m, u))
  joined <- setdiff(which(u$kind == "P" & u$i != u$j), rests)
  tied <- which(u$kind == "T")
  inside <- which(m$member == 1, arr.ind = TRUE)
  pairs <- if (k > 1L) t(combn(k, 2L)) else matrix(0L, 0L, 2L)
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
  along <- function(e) c(vapply(routes, function(r) route_product(e$B, r), 0), e$total[between] - e$B[between], e$total[reached])
  # Every number of the result that has an error, in the units of the first items and standardised, with the numbers that
  # follow from several others.
  own <- which(u$kind == "P" & u$i == u$j)
  of <- function(x) {
    M <- ordered_first(ordered_matrices(x, fit$a), m)
    z <- sem_standard(M)
    e <- list(L = M$L, B = M$B, P = M$C, T = M$E, own = M$P, rests = M$P)
    f <- list(L = z$L, B = z$B, P = z$C, T = z$errors, own = M$P, rests = z$rests)
    pick <- function(from) c(from$L[inside], from$B[cbind(u$i, u$j)[arrows, , drop = FALSE]], from$P[cbind(u$i, u$j)[joined, , drop = FALSE]],
      from$rests[cbind(u$i, u$j)[rests, , drop = FALSE]],
      from$T[cbind(u$i, u$j)[tied, , drop = FALSE]], along(effects(from$B)), diag(from$own)[u$i[own]])
    c(pick(e), pick(f))
  }
  value <- matrix(of(fit$x), ncol = 2L)
  J <- ordered_slopes(fit$x, of)
  error <- matrix(sqrt(pmax(rowSums((J %*% spread) * J), 0)), ncol = 2L)
  place <- rep(c("loading", "arrow", "joined", "rest", "tied", "route", "indirect", "total", "own"),
    c(nrow(inside), length(arrows), length(joined), length(rests), length(tied), length(routes), nrow(between), nrow(reached), length(own)))
  # The estimate with its test, then the standardised value with its error and its interval. The first item of an axis has
  # no test, because its loading is 1 by choice.
  row <- function(table, ref, part, i, named = "beta") {
    r <- which(place == part)[[i]]
    given <- part == "loading" && keys[[inside[i, 1L]]] == m$items[[inside[i, 2L]]][[1L]]
    b <- value[r, 1L]
    se <- if (given) NA_real_ else error[r, 1L]
    half <- qnorm(ENDS[[2L]]) * error[r, 2L]
    do.call(put, c(list(table, ref, b = b, se = se, z = b / se, p = 2 * pnorm(-abs(b / se))), setNames(list(value[r, 2L]), named),
      std_se = error[r, 2L], ci_low = value[r, 2L] - half, ci_high = value[r, 2L] + half))
  }
  ref <- function(...) paste(m$lv[c(...)], collapse = "|")

  # The measures. Alpha is that of the answers as they were given.
  communal <- M$S - M$E
  for (l in seq_len(k)) {
    b <- m$items[[l]]
    at <- match(b, keys)
    loading <- z$L[at, l]
    put("sem_quality", m$lv[[l]], items = length(b), alpha = alpha_of(as.matrix(data[b])), rho_c = sum(loading)^2 / (sum(loading)^2 + sum(M$E[at, at])),
      rho_sum = ordered_reliability(communal[at, at], M$S[at, at], s$cuts[b], values[b]), ave = mean(loading^2))
    for (v in b[against_the_rest(loading)]) note("negative_loading", v)
    for (i in which(inside[, 2L] == l)) row(paste0("sem_loadings:", m$lv[[l]]), keys[[inside[i, 1L]]], "loading", i)
  }
  if (k > 1L) {
    if (!is.null(measures)) for (i in seq_len(k)) {
      cells <- lapply(setNames(seq_len(k), m$lv), function(j) {
        if (j < i) measures$C[i, j] else if (j == i) sqrt(mean(measures$L[match(m$items[[i]], keys), i]^2)) else NA_real_
      })
      do.call(put, c(list("fornell_larcker", m$lv[[i]]), cells))
    }
    ratio <- pls_htmt(s$R, m)[pairs]
    ratio2 <- pls_htmt2(s$R, m)[pairs]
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
  for (i in seq_along(own)) {
    r <- which(place == "own")[[i]]
    put("sem_variances", m$lv[[u$i[[own[[i]]]]]], b = value[r, 1L], se = error[r, 1L], z = value[r, 1L] / error[r, 1L], p = 2 * pnorm(-abs(value[r, 1L] / error[r, 1L])))
  }
  ordered_printout(data, s, M, fits, m, values)

  # An interval as wide as the whole room of a loading, from -1 to 1, says nothing about it.
  open <- error[place == "loading", 2L]
  if (isTRUE(max(open) * qnorm(0.975) >= 1)) note("loading_unknown", keys[[inside[which.max(open), 1L]]])

  if (n < max(ORDERED_PEOPLE, 5 * free)) note("few_people_for_model", max(ORDERED_PEOPLE, 5 * free))
  else if (n < ORDERED_PEOPLE_LEANING && k > 1L && median(abs(apply(codes, 2L, skewness_of))) >= ORDERED_LEANING) note("narrow_links", ORDERED_PEOPLE_LEANING)
}

# What stands behind the result, for the report page only; see pls_printout.R.
ordered_printout <- function(data, s, M, fits, m, values) {
  keys <- names(s$cuts)
  people <- paste0("row", rownames(data))
  grid <- function(table, A, rows, cols = rows) put_grid(table, A, rows = rows, cols = cols)
  # Between which answers each cut point lies: the share of people up to this answer, and where the curve has it.
  for (v in keys) {
    share <- pnorm(s$cuts[[v]])
    for (i in seq_along(share)) put_full(paste0("sem_cuts:", v), level_ref(v, values[[v]][[i]]), share = 100 * share[[i]], cut = s$cuts[[v]][[i]],
      se = sqrt(share[[i]] * (1 - share[[i]]) / (s$n - 1)) / dnorm(s$cuts[[v]][[i]]) * ordered_count(s))
  }
  grid("sem_axes_covariance", M$C, m$lv)
  grid("sem_axes_joined", sem_standard(M)$C, m$lv)
  if (s$n * s$p <= MOST_ANSWERS) grid("sem_answers", as.matrix(data), people, keys)
  else put_full("sem_settings", "people_left_out", value = s$n)
  describe_columns("sem_items_seen", as.matrix(data))
  if (s$p <= MOST_SQUARE) {
    grid("sem_behind", s$R, keys)
    grid("sem_errors_covariance", M$E, keys)
    grid("sem_items_given_joined", M$S, keys)
    grid("sem_left_joined", s$R - M$S, keys)
  }
  if (fits$test$df > 0) {
    row <- function(name, ...) put_full("sem_fit_all", name, ...)
    test <- fits$test
    none <- fits$none
    row("chi2", model = test$plain, model_scaled = test$chi, none = none$plain, none_scaled = none$chi)
    row("df", model = test$df, model_scaled = test$df, none = none$df, none_scaled = none$df)
    row("p", model = NA_real_, model_scaled = test$p, none = NA_real_, none_scaled = none$p)
    row("scaling", model = NA_real_, model_scaled = test$scale, none = NA_real_, none_scaled = none$scale)
    row("shift", model = NA_real_, model_scaled = test$shift, none = NA_real_, none_scaled = none$shift)
  }
}
