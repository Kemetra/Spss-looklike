# Thesis Studio: structural models of constructs measured by several items (PLS-SEM). Read by
# analyze_data.R, which defines put(), note(), fail() and the other helpers, and describes the
# contract with the app. Uses BOOT_SEED, INSEPARABLE, boot_samples() and warn_about_sample() of models.R,
# and share_work() of share.R.
#
# Written from the published algorithm: Lohmoeller (1989), "Latent Variable Path Modeling with
# Partial Least Squares", with the path weighting scheme (or the factor scheme) and standardised columns, and from the
# published formulas of each quality measure (named where they are used).
#
# Options: constructs=C1,C2  items_C1=V1,V2  formative=C1  paths=C1:C2,C1:C3  scheme=factor
#          parts_C3=C1,C2 (an axis made of axes; see pls_parts.R)
#          moderations=C1:C2:C3 (C2 changes the arrow from C1 to C3; see pls_moderated.R)

PLS_TOLERANCE <- 1e-7
PLS_ROUNDS <- 3000L
MANY_ROUTES <- 40L

# The parts of the model that never change between samples.
read_pls_model <- function() {
  lv <- opts$constructs
  model_of_axes(lv, lapply(setNames(lv, lv), function(l) opts[[paste0("items_", l)]]), as.character(opts$paths))
}

# `items`: the columns of each axis in `lv`. `paths`: arrows such as C1:C2.
model_of_axes <- function(lv, items, paths) {
  all_items <- unlist(items, use.names = FALSE)
  k <- length(lv)
  member <- matrix(0, length(all_items), k, dimnames = list(all_items, lv))
  for (l in lv) member[items[[l]], l] <- 1
  arrows <- strsplit(paths, ":", fixed = TRUE)
  P <- matrix(0, k, k, dimnames = list(lv, lv))
  for (a in arrows) P[a[[1L]], a[[2L]]] <- 1
  # Causes come before their results; a circle has no such order.
  order <- character()
  while (length(order) < k) {
    left <- setdiff(lv, order)
    free <- left[colSums(P[left, left, drop = FALSE]) == 0]
    if (length(free) == 0L) fail("model_circle", left[[1L]])
    order <- c(order, free)
  }
  # Without arrows the constructs of sem.R are only correlated.
  if (mode == "pls" && any(rowSums(P) + colSums(P) == 0)) fail("construct_alone", lv[[which(rowSums(P) + colSums(P) == 0)[[1L]]]])
  list(lv = lv, items = items, member = member, P = P, order = order,
    formative = intersect(lv, opts$formative), causes = lapply(setNames(lv, lv), function(l) which(P[, l] == 1)),
    explained = lv[colSums(P) > 0])
}

# Every route with at least one construct in between, as vectors of names.
pls_routes <- function(m) {
  found <- list()
  walk <- function(route) {
    for (nxt in m$lv[m$P[route[[length(route)]], ] == 1]) {
      longer <- c(route, nxt)
      if (length(longer) > 2L) found[[length(found) + 1L]] <<- longer
      # One more than can be shown is enough to know that there are too many.
      if (length(found) > MANY_ROUTES) return(invisible())
      walk(longer)
    }
  }
  for (l in m$lv) walk(l)
  found
}

# Outer weights from the correlations of the items. NULL when the sample has no solution. This runs
# for every bootstrap sample, so each round multiplies by the correlations only once. The first round begins with
# `start`: every item counts the same, with its side where these are known.
pls_weights <- function(R, m, seen = NULL, start = m$member) {
  tryCatch({
    inverse <- lapply(m$items[m$formative], function(b) chol2inv(chol(R[b, b, drop = FALSE])))
    p <- nrow(R)
    W <- start
    RW <- R %*% W
    size <- rep(sqrt(colSums(W * RW)), each = p)
    W <- W / size
    RW <- RW / size
    if (!is.null(seen)) seen(W)
    results <- t(m$P)
    by_factor <- identical(opts[["scheme"]], "factor")
    for (round in seq_len(PLS_ROUNDS)) {
      C <- crossprod(W, RW)
      # Path weighting: results count by their correlation, causes by their regression slopes. In the factor
      # scheme both count by their correlation.
      E <- results * C
      if (by_factor) E <- E + m$P * C
      else for (l in m$explained) {
        from <- m$causes[[l]]
        E[from, l] <- if (length(from) == 1L) C[from, l] / C[from, from] else solve.default(C[from, from], C[from, l])
      }
      V <- (RW %*% E) * m$member
      for (l in m$formative) V[m$items[[l]], l] <- inverse[[l]] %*% V[m$items[[l]], l]
      RW <- R %*% V
      size <- rep(sqrt(colSums(V * RW)), each = p)
      V <- V / size
      if (anyNA(V)) return(NULL)
      RW <- RW / size
      done <- max(abs(V - W)) < PLS_TOLERANCE
      W <- V
      if (!is.null(seen)) seen(W)
      if (done) return(W)
    }
    NULL
  }, error = function(e) NULL)
}

# The weights after each round, from the first guess to the answer.
pls_rounds <- function(R, m) {
  rounds <- list()
  pls_weights(R, m, function(W) rounds[[length(rounds) + 1L]] <<- W)
  rounds
}

# The items of an axis settle among themselves on which side each stands, 1 or -1. They begin on `own`. An item changes over
# when the others contradict it: its correlations with them, each times both sides, add up to less than zero.
settle_sides <- function(R, b, own) {
  others <- R[b, b]
  diag(others) <- 0
  repeat {
    support <- own * drop(others %*% own)
    if (min(support) > -1e-8) return(own)
    worst <- which.min(support)
    own[[worst]] <- -own[[worst]]
  }
}

# The side of each item, 1 or -1: whether it goes along with its axis or against it. The sign of an axis is arbitrary, and
# every sample of the bootstrap has to settle it again. Samples turned to agree with the weights of the whole file keep an
# arrow on one side of zero. PLS chooses these weights so that the axes go together well, and where two axes do not, they
# are chance. So the error came out too small, and with weak items 14 of 100 arrows that are not there were called clear
# instead of 10 (docs/plans/2026-12-25-pls-sem.md). Now no sample is turned. Each begins with an axis in which every item
# counts the same, on its own side, and is left as it comes. Without the sides, items asked the other way round would cancel
# out in this first step, and the sign would be a matter of luck.
# An item starts on the side of its loading in the whole file `s`, and changes over when the other items of its axis
# contradict it. The sides of the loadings stay where the items cannot settle it: two items cannot outvote each other, items
# that make up their axis need not go together, and where the turned loadings nearly cancel out, the items fall into parts.
pls_sides <- function(R, m, s) {
  settled <- by_loads <- m$member
  for (l in m$lv) {
    b <- m$items[[l]]
    loads <- s$L[b, l]
    own <- ifelse(loads < -1e-8, -1, 1)
    by_loads[b, l] <- own
    if (length(b) > 2L && !l %in% m$formative) {
      own <- settle_sides(R, b, own)
      if (abs(sum(own * loads)) < sum(abs(loads)) / 4) own <- by_loads[b, l]
    }
    settled[b, l] <- own
  }
  # A sample has to be able to find what the whole file found. So the whole file is solved again from these sides. Where that
  # ends in another solution, the samples begin on the sides of the loadings, or else as the whole file did.
  for (sides in list(settled, by_loads, m$member)) {
    W <- pls_weights(R, m, start = sides)
    if (is.null(W)) next
    turn <- rep(ifelse(colSums(W * s$L) < 0, -1, 1), each = nrow(W))
    if (max(abs(W * turn - s$W)) < 1e-4) break
  }
  sides * turn
}

# Everything that follows from the correlations of the items. The sign of each axis: for a sample, `sides` of the whole
# file say where it begins. For a part of the people that is only described, `like` gives the weights of the whole file, and
# each axis is turned to agree with them. The whole file has neither: the loadings of each axis add up to more than zero.
pls_solve <- function(R, m, like = NULL, sides = NULL) {
  W <- pls_weights(R, m, start = if (is.null(sides)) m$member else sides)
  if (is.null(W)) return(NULL)
  RW <- R %*% W
  signs <- if (!is.null(sides)) rep(1, ncol(W)) else colSums(RW * if (is.null(like)) m$member else like)
  turn <- rep(ifelse(signs < 0, -1, 1), each = nrow(W))
  W <- W * turn
  L <- RW * turn
  C <- crossprod(W, L)
  B <- vif <- 0 * m$P
  r2 <- setNames(numeric(length(m$explained)), m$explained)
  for (l in m$explained) {
    from <- m$causes[[l]]
    inverse <- tryCatch(solve.default(C[from, from, drop = FALSE]), error = function(e) NULL)
    if (is.null(inverse)) return(NULL)
    B[from, l] <- inverse %*% C[from, l]
    # How much of each cause the other causes of the same result repeat.
    vif[from, l] <- diag(inverse)
    r2[[l]] <- sum(B[from, l] * C[from, l])
  }
  if (anyNA(B)) return(NULL)
  one <- diag(length(m$lv))
  total <- solve.default(one - B) - one
  dimnames(total) <- dimnames(B)
  list(W = W, L = L, C = C, B = B, r2 = r2, vif = vif, total = total, htmt = pls_htmt(R, m), htmt2 = pls_htmt2(R, m))
}

# HTMT: Henseler, Ringle & Sarstedt (2015), with absolute correlations. A single item is its own
# construct, so its correlation with itself counts as 1.
pls_htmt <- function(R, m) {
  A <- abs(R)
  sums <- crossprod(m$member, A %*% m$member)
  size <- colSums(m$member)
  within <- ifelse(size > 1, (diag(sums) - size) / (size * pmax(size - 1, 1)), 1)
  # Items without any correlation leave nothing to divide by, and what rounding makes of it is nothing too.
  within[within < 1e-12] <- 0
  sums / outer(size, size) / sqrt(outer(within, within))
}

# HTMT2: Roemer, Schuberth & Henseler (2021). Geometric means take the place of the averages, so the
# items of an axis need not all load equally. One correlation of zero makes a geometric mean zero:
# between two axes the ratio is then 0, and inside an axis there is nothing to divide by.
pls_htmt2 <- function(R, m) {
  A <- abs(R)
  # What rounding leaves of a zero would otherwise count as a tiny correlation.
  gone <- A < 1e-12
  A[gone] <- 1
  size <- colSums(m$member)
  pairs <- outer(size, size)
  # The logarithm of 1 is 0, so an item with itself adds nothing.
  sums <- crossprod(m$member, log(A) %*% m$member)
  zeros <- crossprod(m$member, gone %*% m$member) > 0
  within <- diag(sums) / pmax(size * (size - 1), 1)
  within[diag(zeros)] <- NA
  ratio <- exp(sums / pairs - outer(within, within, "+") / 2)
  ratio[zeros & !is.na(ratio)] <- 0
  ratio
}

# The interval of an HTMT. A sample whose items do not hang together at all has an endless one, which counts among the
# highest; only a sample with nothing to divide either way lacks it.
finite_or_na <- function(x) if (is.finite(x)) x else NA_real_
htmt_interval <- function(value, x) {
  x <- x[!is.na(x)]
  if (!is.finite(value) || length(x) < 2L) return(list(boot_se = NA_real_, boot_low = NA_real_, boot_high = NA_real_))
  ends <- boot_ends(x, value)
  list(boot_se = finite_or_na(sd(x)), boot_low = finite_or_na(ends[[1L]]), boot_high = finite_or_na(ends[[2L]]))
}

# The interval of an HTMT2. Some samples can lack it, see above; when more than half do, there is none.
htmt2_interval <- function(value, x) {
  drawn <- length(x)
  x <- x[is.finite(x)]
  if (is.na(value) || length(x) < max(2, drawn / 2)) return(list(boot_se = NA_real_, boot_low = NA_real_, boot_high = NA_real_))
  ci <- boot_ends(x, value)
  list(boot_se = sd(x), boot_low = ci[[1L]], boot_high = ci[[2L]])
}

route_product <- function(B, route) prod(B[cbind(route[-length(route)], route[-1L])])

# The items that make up an axis must not repeat one another, and need more people than items.
check_made_up <- function(R, m, n) {
  for (l in m$formative) {
    b <- m$items[[l]]
    if (n <= length(b) + 1L) fail("too_few_rows")
    fit <- qr(R[b, b, drop = FALSE], tol = 1e-9)
    if (fit$rank < length(b)) fail("overlapping_predictors", b[[fit$pivot[[fit$rank + 1L]]]])
  }
  if (n <= max(colSums(m$P)) + 1L) fail("too_few_rows")
}

pls <- function(data) {
  made <- pls_made_of_axes()
  m <- if (is.null(made)) read_pls_model() else made$above
  keys <- rownames((if (is.null(made)) m else made$below)$member)
  data <- complete_or_means(data[c(keys, opts[["group"]])], opts[["group"]])
  group <- if (!is.null(opts[["group"]])) data[[opts[["group"]]]]
  data <- data[keys]
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")
  for (v in keys) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- scale(as.matrix(data))
  R <- crossprod(X) / (n - 1)
  dimnames(R) <- list(keys, keys)
  # The people are drawn from their answers, also when some axes are made of axes: `X` and `data` then
  # go on with the scores of the inner axes in the place of their items.
  given <- X
  answers <- data
  up <- NULL
  if (!is.null(made)) {
    up <- pls_raise(data, R, made)
    data <- up$data
    X <- scale(as.matrix(data))
    R <- up$R
    keys <- names(data)
  }
  check_made_up(R, m, n)
  s <- pls_solve(R, m)
  if (is.null(s)) fail("no_solution")
  s$sides <- pls_sides(R, m, s)
  moderated <- pls_moderations(m)
  if (!is.null(moderated)) {
    if (n <= max(colSums(m$P) + tabulate(moderated[, 3L], length(m$lv))) + 1L) fail("too_few_rows")
    scores <- X %*% s$W
    places <- pls_places(m, scores, data, moderated)
    s <- pls_moderate(s, m, scores, moderated)
    if (is.null(s)) fail("no_interaction")
    slopes <- pls_slopes(s, m, moderated, places, scores)
    # The samples need the scores of these axes only.
    needed <- unique(c(m$lv[moderated], m$lv[unlist(m$causes[m$lv[moderated[, 3L]]])]))
  }
  if (any(1 - s$r2 < 1e-10)) fail("perfect_fit")

  arrows <- which(m$P == 1, arr.ind = TRUE)
  arrows <- arrows[order(arrows[, 2L], arrows[, 1L]), , drop = FALSE]
  all_routes <- pls_routes(m)
  if (length(all_routes) > MANY_ROUTES) {
    note("many_routes", MANY_ROUTES)
    all_routes <- list()
  }
  # Pairs with a route between them that is not a single arrow.
  reach <- s$total * 0
  step <- m$P
  for (i in seq_along(m$lv)) {
    reach <- reach + step
    step <- step %*% m$P
  }
  between <- which(reach - m$P > 0, arr.ind = TRUE)
  between <- between[order(between[, 1L], between[, 2L]), , drop = FALSE]
  reached <- which(reach > 0, arr.ind = TRUE)
  reached <- reached[order(reached[, 1L], reached[, 2L]), , drop = FALSE]
  inside <- which(m$member == 1, arr.ind = TRUE)
  reflective <- setdiff(m$lv, m$formative)
  pairs <- if (length(reflective) > 1L) t(combn(match(reflective, m$lv), 2L)) else matrix(0L, 0L, 2L)
  all_pairs <- t(combn(seq_along(m$lv), 2L))

  measured <- Filter(function(l) length(m$items[[l]]) > 1L, reflective)
  # Not rho_a: in samples with weak paths it leaves any sensible range, in other programs too.
  QUALITY <- c("alpha_std", "rho_c", "ave")
  # Each measure of all constructs, then the next measure.
  by_measure <- cbind(rep(seq_along(QUALITY), each = length(measured)), rep(seq_along(measured), length(QUALITY)))
  results <- m$lv[arrows[, 2L]]

  # One long vector for each sample, in the order of these pieces.
  pieces <- function(s, R, slopes) {
    list(
      paths = s$B[arrows], loadings = s$L[inside], weights = s$W[inside],
      routes = vapply(all_routes, function(r) route_product(s$B, r), 0),
      indirect = s$total[between] - s$B[between], total = s$total[reached], htmt = s$htmt[pairs], htmt2 = s$htmt2[pairs],
      r2 = unname(s$r2),
      # Cohen's f2: the R2 that is lost without an arrow, over what stays unexplained.
      f2 = s$B[arrows]^2 / s$vif[arrows] / (1 - unname(s$r2[results])),
      quality = pls_qualities(R, s, m)[, measured, drop = FALSE][by_measure],
      joined = s$C[all_pairs], vif = s$vif[arrows], item_vif = pls_item_vif(R, m, inside),
      products = s$products$b, slopes = slopes
    )
  }
  # The time grows with the people and with the square of the items: 20,000 people and 40 items
  # with 5,000 samples took longer than the two minutes that the app waits.
  samples <- boot_samples(n, heavy = n > 20000L || n * ncol(given)^2 > 1.2e7)
  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  # What one sample finds: `row` holds the pieces and is missing when the sample has no solution.
  one_sample <- function(i) {
    D <- given[sample.int(n, n, replace = TRUE), , drop = FALSE]
    middle <- colMeans(D)
    S <- crossprod(D) / n - tcrossprod(middle)
    spread <- sqrt(pmax(diag(S), 0))
    if (any(spread < 1e-8)) return(NULL)
    drawn <- if (i <= FIT_SAMPLES) if (is.null(up)) S else crossprod(up$to, S %*% up$to)
    S <- S / tcrossprod(spread)
    if (!is.null(up)) {
      # Every sample finds the scores of the inner axes again, so the intervals hold both steps.
      raised <- up$again(S)
      if (is.null(raised)) return(list(drawn = drawn))
      S <- raised$R
    }
    b <- pls_solve(S, m, sides = s$sides)
    if (is.null(b)) return(list(drawn = drawn))
    turned <- NULL
    if (!is.null(moderated)) {
      to <- b$W[, needed, drop = FALSE]
      if (!is.null(up)) to <- raised$to %*% to
      to <- to / (spread * sqrt(n / (n - 1)))
      Z <- D %*% to
      Z <- Z - rep(colSums(middle * to), each = n)
      b <- pls_moderate(b, m, Z, moderated)
      if (is.null(b)) return(list(drawn = drawn, inseparable = TRUE))
      turned <- pls_slopes(b, m, moderated, places, Z)
    }
    list(row = unlist(pieces(b, S, turned), use.names = FALSE), drawn = drawn, inner = if (!is.null(up)) raised$pieces)
  }
  found <- share_work(samples, one_sample, function(i) sample.int(n, n, replace = TRUE))
  drawn <- lapply(seq_len(FIT_SAMPLES), function(i) if (i <= samples) found[[i]]$drawn)
  inseparable <- sum(vapply(found, function(f) isTRUE(f$inseparable), NA))
  boot <- do.call(rbind, lapply(found, `[[`, "row"))
  # Samples without an interaction are those that lost the few people who show it. The samples that are left all rest on
  # the same few answers, so their spread is far too small: with three such people, 16 of 100 tests find what is not there.
  if (inseparable > INSEPARABLE * samples) fail("no_interaction")
  if (NROW(boot) < samples / 2) fail("too_few_rows")
  whole <- pieces(s, R, if (!is.null(moderated)) slopes)
  piece_of <- rep(names(whole), lengths(whole))
  sampled <- lapply(setNames(nm = names(whole)), function(p) boot[, piece_of == p, drop = FALSE])
  interval <- function(piece, i) {
    x <- sampled[[piece]][, i]
    ci <- boot_ends(x, whole[[piece]][[i]])
    list(boot_se = sd(x), boot_low = ci[[1L]], boot_high = ci[[2L]])
  }
  # t and p of the usual kind: the value over its standard error, read from the normal curve.
  tested <- function(piece, i) {
    b <- whole[[piece]][[i]]
    ci <- interval(piece, i)
    t <- b / ci$boot_se
    # Something fixed at 1, such as the loading of a single item, has nothing to test.
    if (ci$boot_se < 1e-10) return(list(boot_se = NA_real_, t = NA_real_, p = NA_real_, boot_low = NA_real_, boot_high = NA_real_))
    list(boot_se = ci$boot_se, t = t, p = SIDES * pnorm(-abs(t)), boot_low = ci$boot_low, boot_high = ci$boot_high)
  }
  ref <- function(...) paste(m$lv[c(...)], collapse = "|")

  if (!is.null(up)) pls_inner_measures(up, do.call(rbind, lapply(found, `[[`, "inner")))
  # The measures: does each construct hang together, and is it different from the others?
  for (l in reflective) {
    b <- m$items[[l]]
    p <- length(b)
    if (p < 2L) next
    loading <- s$L[b, l]
    do.call(put, c(list("pls_quality", l, items = p), as.list(pls_reliability(R, s, m, l))))
    note_items(R, b, loading)
  }
  for (l in m$lv) {
    b <- m$items[[l]]
    if (length(b) < 2L) next
    formative <- l %in% m$formative
    # Items that repeat one another have no VIF; that stops only a formative construct.
    vif <- tryCatch(diag(solve(R[b, b], tol = 1e-15)), error = function(e) rep(NA_real_, length(b)))
    for (v in b) {
      i <- which(inside[, 1L] == match(v, keys) & inside[, 2L] == match(l, m$lv))
      if (formative) {
        do.call(put, c(list(paste0("pls_weights:", l), v, weight_b = s$W[v, l]), tested("weights", i),
          list(loading = s$L[v, l], vif = vif[[match(v, b)]])))
      } else {
        do.call(put, c(list(paste0("pls_loadings:", l), v, loading = s$L[v, l]), tested("loadings", i), list(vif = vif[[match(v, b)]])))
      }
    }
  }

  shown <- reflective
  if (length(shown) > 1L) {
    for (i in seq_along(shown)) {
      row <- lapply(setNames(seq_along(shown), shown), function(j) {
        if (j < i) s$C[shown[[i]], shown[[j]]] else if (j > i) NA_real_
        else if (length(m$items[[shown[[i]]]]) > 1L) sqrt(mean(s$L[m$items[[shown[[i]]]], shown[[i]]]^2)) else NA_real_
      })
      do.call(put, c(list("fornell_larcker", shown[[i]]), row))
    }
    for (i in seq_len(nrow(pairs))) {
      do.call(put, c(list("htmt", ref(pairs[i, ]), htmt = finite_or_na(whole$htmt[[i]])), htmt_interval(whole$htmt[[i]], sampled$htmt[, i])))
    }
    for (i in seq_len(nrow(pairs))) {
      do.call(put, c(list("htmt2", ref(pairs[i, ]), htmt2 = whole$htmt2[[i]]), htmt2_interval(whole$htmt2[[i]], sampled$htmt2[, i])))
    }
    for (v in keys) do.call(put, c(list("cross_loadings", v), as.list(s$L[v, ])))
  }

  # The model itself.
  for (l in m$explained) {
    p <- length(m$causes[[l]]) + sum(moderated[, 3L] == match(l, m$lv))
    put("pls_r2", l, r2 = s$r2[[l]], adj_r2 = 1 - (1 - s$r2[[l]]) * (n - 1) / (n - p - 1),
      bic = n * log((1 - s$r2[[l]]) * (n - 1) / n) + (p + 1) * log(n))
  }
  worst <- 0
  clear <- logical(nrow(arrows))
  for (i in seq_len(nrow(arrows))) {
    to <- arrows[i, 2L]
    vif <- whole$vif[[i]]
    b <- whole$paths[[i]]
    test <- tested("paths", i)
    clear[[i]] <- isTRUE(test$p < 0.05)
    do.call(put, c(list("pls_paths", ref(arrows[i, ]), b = b), test, list(f2 = whole$f2[[i]], vif = vif)))
    if (isTRUE(vif > max(5, worst))) {
      worst <- vif
      overlapping <- m$lv[[arrows[i, 1L]]]
    }
  }
  if (worst > 5) note(if (worst > 10) "high_vif" else "raised_vif", overlapping)
  if (any(chosen_weights(m))) {
    doubts <- attempt(doubt_arrows(plain_averages(given, X, s, m, up), m, moderated, arrows, clear))
    note(if (is.list(doubts)) "looked_at" else "not_looked_at", "weights")
    for (code in names(doubts)) for (i in which(doubts[[code]])) note(code, ref(arrows[i, 2:1]))
  }
  if (!is.null(moderated)) {
    pls_put_moderations(s, m, moderated, places, scores, slopes, tested, function(piece, i, value) boot_facts(sampled[[piece]][, i], value))
  }
  for (i in seq_along(all_routes)) {
    do.call(put, c(list("pls_indirect", paste(all_routes[[i]], collapse = "|"), b = whole$routes[[i]]), interval("routes", i)))
  }
  for (i in seq_len(nrow(between))) {
    do.call(put, c(list("pls_total_indirect", ref(between[i, ]), b = whole$indirect[[i]]), interval("indirect", i)))
  }
  for (i in seq_len(nrow(reached))) {
    do.call(put, c(list("pls_total", ref(reached[i, ]), b = whole$total[[i]]), interval("total", i)))
  }

  # The details: what else other programs print, for whoever asks.
  arrow_refs <- apply(arrows, 1L, ref)
  pls_fit(R, s, m, n)
  details <- function(table, piece, names, at = seq_along(names), test = FALSE, into = put) {
    for (i in seq_along(names)) {
      value <- whole[[piece]][[at[[i]]]]
      found <- boot_facts(sampled[[piece]][, at[[i]]], value, endless = piece == "htmt")
      if (isTRUE(found$boot_se < 1e-10)) next
      if (test) found <- append(found, tested(piece, at[[i]])[c("t", "p")], after = 3L)
      do.call(into, c(list(table, names[[i]], b = finite_or_na(value)), found))
    }
  }
  details("pls_paths_boot", "paths", arrow_refs, test = TRUE)
  if (length(all_routes) > 0L) details("pls_indirect_boot", "routes", vapply(all_routes, paste, "", collapse = "|"), test = TRUE)
  details("pls_r2_boot", "r2", m$explained)
  details("pls_f2_boot", "f2", arrow_refs)
  for (k in seq_along(QUALITY)) {
    details(paste0("pls_quality_boot:", QUALITY[[k]]), "quality", measured, (k - 1L) * length(measured) + seq_along(measured))
  }
  for (l in measured) for (v in m$items[[l]]) {
    i <- which(inside[, 1L] == match(v, keys) & inside[, 2L] == match(l, m$lv))
    do.call(put, c(list(paste0("pls_item_weights:", l), v, weight_b = s$W[v, l]), tested("weights", i)))
  }
  # For the report page only: the same facts of the samples for all the rest.
  every <- function(...) details(..., into = put_full)
  every("pls_total_boot", "total", apply(reached, 1L, ref), test = TRUE)
  if (nrow(between) > 0L) every("pls_total_indirect_boot", "indirect", apply(between, 1L, ref), test = TRUE)
  # An axis made up of its items too: whether an item with a small weight stays depends on its loading.
  for (l in m$lv[lengths(m$items) > 1L]) {
    i <- match(m$items[[l]], keys)
    at <- match(paste(i, match(l, m$lv)), paste(inside[, 1L], inside[, 2L]))
    every(paste0("pls_loadings_boot:", l), "loadings", m$items[[l]], at, test = TRUE)
    every(paste0("pls_weights_boot:", l), "weights", m$items[[l]], at, test = TRUE)
    every(paste0("pls_item_vif_boot:", l), "item_vif", m$items[[l]], at)
    for (j in seq_along(at)) pls_spread(sampled$weights[, at[[j]]], m$items[[l]][[j]], paste0("full/pls_weights_spread:", l))
  }
  if (nrow(pairs) > 0L) every("pls_htmt_boot", "htmt", apply(pairs, 1L, ref))
  every("pls_joined_boot", "joined", apply(all_pairs, 1L, ref), test = TRUE)
  every("pls_vif_boot", "vif", arrow_refs)
  for (i in seq_len(nrow(between))) {
    pls_spread(sampled$total[, match(ref(between[i, ]), apply(reached, 1L, ref))], ref(between[i, ]), "full/pls_total_spread")
  }
  pls_fit_boot(drawn, n, R, s, m)
  pls_printout(X, data, R, s, m)
  put_full("pls_settings", "boot_samples", value = samples)
  put_full("pls_settings", "boot_used", value = NROW(boot))
  put_full("pls_settings", "boot_seed", value = BOOT_SEED)
  pls_item_facts(answers)
  pls_power(whole$paths, arrow_refs, n)
  for (i in seq_along(arrow_refs)) pls_spread(sampled$paths[, i], arrow_refs[[i]])

  pls_importance(as.matrix(data), s, m)
  if (!is.null(up)) note("predict_axes_of_axes")
  else if (!is.null(moderated)) note("predict_moderated")
  else pls_predict(as.matrix(data), s, m)
  if (!is.null(group)) pls_groups(as.matrix(data), group, opts[["group"]], s, m)

  note("boot_samples", samples)
  note("boot_seed", BOOT_SEED)
  if (NROW(boot) < samples) note("boot_dropped", samples - NROW(boot))
  most <- max(colSums(m$P) + if (is.null(moderated)) 0 else tabulate(moderated[, 3L], length(m$lv)), lengths(m$items[m$formative]))
  if (n < 50 + 8 * most) note("few_rows_per_predictor", 50 + 8 * most)
}

# Items of an axis that need a word: which code for which items? It takes the loadings, which add up to more than zero
# (pls_solve()), and what the items settle among themselves (settle_sides()). The smaller part of them stands against the
# axis. The loadings only decide between two equal parts, because one odd item can lead the whole axis.
# - negative_loading: the loading runs against the axis, and so does the item. It was probably asked the other way round.
# - loading_unclear: the loading runs against the axis, but the item goes along with the others. So it was not asked the
#   other way round. Either the axis leads to nothing, so that its weights are chance, or the item hardly measures it.
# - item_against: the loading runs along the axis, but the item does not go along with the others. It has its loading only
#   because it goes along with the other axes. The samples then do not agree which way the axis runs (pls_sides()), so the
#   errors of its arrows can be far too large.
doubt_items <- function(R, b, loading) {
  sides <- settle_sides(R, b, ifelse(loading < -1e-8, -1, 1))
  if (sum(sides) < 0 || (sum(sides) == 0 && sum(sides * loading) < 0)) sides <- -sides
  against <- sides < 0
  turned <- loading < 0
  list(negative_loading = b[turned & against], loading_unclear = b[turned & !against], item_against = b[!turned & against])
}
note_items <- function(R, b, loading) {
  doubts <- attempt(doubt_items(R, b, loading))
  if (!is.list(doubts)) return(invisible())
  for (code in names(doubts)) for (v in doubts[[code]]) note(code, v)
}

# PLS chooses the weights of the items so that the axes go together well. Where nothing is there, it finds what chance left.
# So the model is worked out once more with plain averages, in which every item of an axis counts the same, each on its own
# side (pls_sides()). An axis that its items make up keeps its weights, as its items need not agree.
# Gives a row for each person and a column for each axis, with average 0 and spread 1, and the alpha of these averages. An
# axis of one item, or made up by its items, has none.
plain_averages <- function(given, X, s, m, up = NULL) {
  if (!is.null(up)) {
    inner <- intersect(colnames(X), up$m$lv)
    X[, inner] <- plain_averages(given, given, up$s, up$m)$scores[, inner]
  }
  alpha <- setNames(rep(1, length(m$lv)), m$lv)
  for (l in m$lv[chosen_weights(m)]) {
    b <- m$items[[l]]
    side <- s$sides[b, l]
    s$W[b, l] <- side
    p <- length(b)
    alpha[[l]] <- max(0, p / (p - 1) * (1 - sum(apply(X[, b], 2L, var)) / var(drop(X[, b] %*% side))))
  }
  list(scores = scale(X %*% s$W), alpha = alpha)
}
chosen_weights <- function(m) lengths(m$items) > 1L & !m$lv %in% m$formative

# Which clear arrows need a word of caution? `plain`: from plain_averages(). Only arrows with chosen weights at one end can.
# - arrow_from_weights: it is not clear any more with plain averages. Their errors allow for an uneven spread (HC3), as the
#   samples of PLS do.
# - arrow_size_unsure: a score holds the errors of its items, so an arrow comes out as much smaller as the reliability of
#   both ends says. Named where less than .70 of it is left, the usual guide for one axis. Beside other causes a
#   weaker one often comes out too large. That cannot be told from one file (cautions.R counts it), so the page says both.
ENOUGH_LEFT <- 0.7
doubt_arrows <- function(plain, m, moderated, arrows, clear) {
  Z <- plain$scores
  alpha <- plain$alpha
  chosen <- chosen_weights(m)
  clear <- clear & (chosen[arrows[, 1L]] | chosen[arrows[, 2L]])
  plain_p <- m$P * NA
  for (l in seq_along(m$lv)) {
    from <- m$causes[[l]]
    if (length(from) == 0L) next
    mine <- if (!is.null(moderated)) moderated[moderated[, 3L] == l, , drop = FALSE] else matrix(0L, 0L, 3L)
    D <- cbind(1, Z[, from], Z[, mine[, 1L]] * Z[, mine[, 2L]])
    fit <- qr(D)
    if (fit$rank < ncol(D)) next
    left <- qr.resid(fit, Z[, l]) / pmax(1 - rowSums(qr.Q(fit)^2), 1e-8)
    t <- qr.coef(fit, Z[, l]) / sqrt(rowSums((chol2inv(qr.R(fit)) %*% t(D * left))^2))
    plain_p[from, l] <- (SIDES * pt(-abs(t), nrow(D) - ncol(D)))[1L + seq_along(from)]
  }
  by_weights <- clear & plain_p[arrows] >= 0.05 & !is.na(plain_p[arrows])
  kept <- sqrt(alpha[arrows[, 1L]] * alpha[arrows[, 2L]])
  list(arrow_from_weights = by_weights, arrow_size_unsure = clear & !by_weights & kept < ENOUGH_LEFT)
}
