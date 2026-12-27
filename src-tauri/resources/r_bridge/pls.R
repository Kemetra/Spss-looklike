# Thesis Studio: structural models of constructs measured by several items (PLS-SEM). Read by
# analyze_data.R, which defines put(), note(), fail() and the other helpers, and describes the
# contract with the app. Uses BOOT_SEED, boot_samples() and warn_about_sample() of models.R.
#
# Written from the published algorithm: Lohmoeller (1989), "Latent Variable Path Modeling with
# Partial Least Squares", with the path weighting scheme and standardised columns, and from the
# published formulas of each quality measure (named where they are used).
#
# Options: constructs=C1,C2  items_C1=V1,V2  formative=C1  paths=C1:C2,C1:C3
#          parts_C4=C1,C2 (a construct that is made of other constructs, without items)

PLS_TOLERANCE <- 1e-7
PLS_ROUNDS <- 3000L
MANY_ROUTES <- 40L

# The parts of the model that never change between samples. `P`: 1 for each arrow, from the row to the column.
pls_model <- function(lv, items, P, formative) {
  all_items <- unlist(items, use.names = FALSE)
  k <- length(lv)
  member <- matrix(0, length(all_items), k, dimnames = list(all_items, lv))
  for (l in lv) member[items[[l]], l] <- 1
  # Causes come before their results; a circle has no such order.
  order <- character()
  while (length(order) < k) {
    left <- setdiff(lv, order)
    free <- left[colSums(P[left, left, drop = FALSE]) == 0]
    if (length(free) == 0L) fail("model_circle", left[[1L]])
    order <- c(order, free)
  }
  list(lv = lv, items = items, member = member, P = P, order = order,
    formative = intersect(lv, formative), causes = lapply(setNames(lv, lv), function(l) which(P[, l] == 1)),
    explained = lv[colSums(P) > 0])
}

read_pls_model <- function() {
  lv <- opts$constructs
  named <- function(what) lapply(setNames(lv, lv), function(l) opts[[paste0(what, l)]])
  P <- matrix(0, length(lv), length(lv), dimnames = list(lv, lv))
  for (a in strsplit(as.character(opts$paths), ":", fixed = TRUE)) P[a[[1L]], a[[2L]]] <- 1
  m <- pls_model(lv, named("items_"), P, opts$formative)
  # A construct that is made of other constructs has these in the place of items.
  m$parts <- Filter(Negate(is.null), named("parts_"))
  # Without arrows the constructs of sem.R are only correlated. A part has those of its construct.
  alone <- setdiff(lv[rowSums(P) + colSums(P) == 0], unlist(m$parts))
  if (mode == "pls" && length(alone) > 0L) fail("construct_alone", alone[[1L]])
  m
}

# A construct that is made of others is estimated in two stages, the disjoint way of Sarstedt, Hair,
# Cheah, Becker & Ringle (2019), Australasian Marketing Journal, 27, 197-211. In the first its parts
# stand in its place, with all of its arrows. In the second the scores of the parts are its items, and
# every other construct keeps its own. `whole` holds both: the parts with their items, and the rest.
pls_stages <- function(m) {
  made <- names(m$parts)
  stands <- function(l) if (l %in% made) m$parts[[l]] else l
  first <- setdiff(m$lv, made)
  second <- setdiff(m$lv, unlist(m$parts))
  P <- 0 * m$P
  for (from in m$lv) for (to in m$lv[m$P[from, ] == 1]) P[stands(from), stands(to)] <- 1
  items <- m$items
  items[made] <- m$parts
  list(first = pls_model(first, m$items[first], P[first, first], m$formative),
    second = pls_model(second, items[second], m$P[second, second], m$formative),
    whole = pls_model(m$lv, items, m$P, m$formative))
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
# for every bootstrap sample, so each round multiplies by the correlations only once.
pls_weights <- function(R, m, seen = NULL) {
  tryCatch({
    inverse <- lapply(m$items[m$formative], function(b) chol2inv(chol(R[b, b, drop = FALSE])))
    p <- nrow(R)
    W <- m$member
    RW <- R %*% W
    size <- rep(sqrt(colSums(W * RW)), each = p)
    W <- W / size
    RW <- RW / size
    if (!is.null(seen)) seen(W)
    results <- t(m$P)
    for (round in seq_len(PLS_ROUNDS)) {
      C <- crossprod(W, RW)
      # Path weighting: results count by their correlation, causes by their regression slopes.
      E <- results * C
      for (l in m$explained) {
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

# Everything that follows from the correlations of the items. `like` gives the weights of the
# whole sample: the sign of a construct is arbitrary, so each sample is turned to agree with it.
pls_solve <- function(R, m, like = NULL) {
  W <- pls_weights(R, m)
  if (is.null(W)) return(NULL)
  RW <- R %*% W
  signs <- if (is.null(like)) colSums(RW * m$member) else colSums(RW * like)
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
  list(W = W, L = L, C = C, B = B, r2 = r2, vif = vif, total = total, htmt = pls_htmt(R, m))
}

# Both stages from the correlations of the answers. A score is a sum of items, so its correlations follow
# from theirs. What comes back looks like the solution of one model: `R` holds the correlations of the
# items and of the scores that serve as items, and `inner` is the second stage by itself.
pls_solve_stages <- function(R, stages, like = NULL) {
  first <- pls_solve(R, stages$first, like$first)
  if (is.null(first)) return(NULL)
  m <- stages$whole
  answers <- rownames(R)
  keys <- rownames(m$member)
  parts <- setdiff(keys, answers)
  to <- matrix(0, length(answers), length(keys), dimnames = list(answers, keys))
  to[cbind(answers, answers)] <- 1
  to[, parts] <- first$W[, parts]
  R <- crossprod(to, R %*% to)
  items <- rownames(stages$second$member)
  second <- pls_solve(R[items, items], stages$second, like$second)
  if (is.null(second)) return(NULL)
  lv <- stages$second$lv
  W <- 0 * m$member
  W[answers, parts] <- first$W[, parts]
  W[items, lv] <- second$W
  L <- R %*% W
  widen <- function(M) {
    all <- 0 * m$P
    all[lv, lv] <- M
    all
  }
  list(W = W, L = L, C = crossprod(W, L), B = widen(second$B), r2 = second$r2, vif = widen(second$vif), total = widen(second$total),
    htmt = pls_htmt(R, m), R = R, first = first$W, second = second$W, inner = second, to = to)
}

# HTMT: Henseler, Ringle & Sarstedt (2015), with absolute correlations. A single item is its own
# construct, so its correlation with itself counts as 1.
pls_htmt <- function(R, m) {
  A <- abs(R)
  sums <- crossprod(m$member, A %*% m$member)
  size <- colSums(m$member)
  within <- ifelse(size > 1, (diag(sums) - size) / (size * pmax(size - 1, 1)), 1)
  sums / outer(size, size) / sqrt(outer(within, within))
}

route_product <- function(B, route) prod(B[cbind(route[-length(route)], route[-1L])])

pls <- function(data) {
  m <- read_pls_model()
  keys <- rownames(m$member)
  data <- complete_rows(data[c(keys, opts[["group"]])])
  group <- if (!is.null(opts[["group"]])) data[[opts[["group"]]]]
  data <- data[keys]
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")
  for (v in keys) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- scale(as.matrix(data))
  R <- crossprod(X) / (n - 1)
  dimnames(R) <- list(keys, keys)
  for (l in setdiff(m$formative, names(m$parts))) {
    b <- m$items[[l]]
    if (n <= length(b) + 1L) fail("too_few_rows")
    fit <- qr(R[b, b, drop = FALSE], tol = 1e-9)
    if (fit$rank < length(b)) fail("overlapping_predictors", b[[fit$pivot[[fit$rank + 1L]]]])
  }
  stages <- if (length(m$parts) > 0L) pls_stages(m)
  # The most arrows that one construct gets, and the most items that make one up.
  most <- if (is.null(stages)) max(colSums(m$P), lengths(m$items[m$formative])) else {
    max(vapply(stages[c("first", "second")], function(x) max(colSums(x$P), lengths(x$items[x$formative])), 0))
  }
  if (n <= max(colSums(m$P)) + 1L || (!is.null(stages) && n <= most + 1L)) fail("too_few_rows")
  solve_whole <- function(R, like = NULL) {
    if (!is.null(stages)) return(pls_solve_stages(R, stages, like))
    s <- pls_solve(R, m, like$W)
    if (is.null(s)) NULL else c(s, list(R = R))
  }
  s <- solve_whole(R)
  if (is.null(s)) fail("no_solution")
  if (any(1 - s$r2 < 1e-10)) fail("perfect_fit")
  asked <- keys
  parts <- m$parts
  if (!is.null(stages)) {
    m <- stages$whole
    R <- s$R
    keys <- rownames(m$member)
  }
  # A construct and a part of it: its score is made of the part, so nobody asks whether they differ.
  within <- function(a, b) a %in% parts[[b]] || b %in% parts[[a]]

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
  if (!is.null(stages)) {
    apart <- function(pairs) pairs[!apply(pairs, 1L, function(p) within(m$lv[[p[[1L]]]], m$lv[[p[[2L]]]])), , drop = FALSE]
    pairs <- apart(pairs)
    all_pairs <- apart(all_pairs)
  }

  measured <- Filter(function(l) length(m$items[[l]]) > 1L, reflective)
  # Not rho_a: in samples with weak paths it leaves any sensible range, in other programs too.
  QUALITY <- c("alpha_std", "rho_c", "ave")
  # Each measure of all constructs, then the next measure.
  by_measure <- cbind(rep(seq_along(QUALITY), each = length(measured)), rep(seq_along(measured), length(QUALITY)))
  results <- m$lv[arrows[, 2L]]

  # One long vector for each sample, in the order of these pieces.
  pieces <- function(s, R) {
    list(
      paths = s$B[arrows], loadings = s$L[inside], weights = s$W[inside],
      routes = vapply(all_routes, function(r) route_product(s$B, r), 0),
      indirect = s$total[between] - s$B[between], total = s$total[reached], htmt = s$htmt[pairs],
      r2 = unname(s$r2),
      # Cohen's f2: the R2 that is lost without an arrow, over what stays unexplained.
      f2 = s$B[arrows]^2 / s$vif[arrows] / (1 - unname(s$r2[results])),
      quality = pls_qualities(R, s, m)[, measured, drop = FALSE][by_measure],
      joined = s$C[all_pairs], vif = s$vif[arrows], item_vif = pls_item_vif(R, m, inside)
    )
  }
  # The time grows with the people and with the square of the items: 20,000 people and 40 items
  # with 5,000 samples took longer than the two minutes that the app waits.
  samples <- boot_samples(n, heavy = n > 20000L || n * length(asked)^2 > 1.2e7)
  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  found <- vector("list", samples)
  drawn <- vector("list", FIT_SAMPLES)
  for (i in seq_len(samples)) {
    D <- X[sample.int(n, n, replace = TRUE), , drop = FALSE]
    middle <- colMeans(D)
    S <- crossprod(D) / n - tcrossprod(middle)
    spread <- sqrt(pmax(diag(S), 0))
    if (any(spread < 1e-8)) next
    if (i <= FIT_SAMPLES) drawn[[i]] <- S
    S <- S / tcrossprod(spread)
    b <- solve_whole(S, s)
    if (!is.null(b)) found[[i]] <- unlist(pieces(b, b$R), use.names = FALSE)
  }
  boot <- do.call(rbind, found)
  if (NROW(boot) < samples / 2) fail("too_few_rows")
  whole <- pieces(s, R)
  piece_of <- rep(names(whole), lengths(whole))
  sampled <- lapply(setNames(nm = names(whole)), function(p) boot[, piece_of == p, drop = FALSE])
  interval <- function(piece, i) {
    x <- sampled[[piece]][, i]
    ci <- quantile(x, c(0.025, 0.975), type = 6, names = FALSE)
    list(boot_se = sd(x), boot_low = ci[[1L]], boot_high = ci[[2L]])
  }
  # t and p of the usual kind: the value over its standard error, read from the normal curve.
  tested <- function(piece, i) {
    b <- whole[[piece]][[i]]
    ci <- interval(piece, i)
    t <- b / ci$boot_se
    # Something fixed at 1, such as the loading of a single item, has nothing to test.
    if (ci$boot_se < 1e-10) return(list(boot_se = NA_real_, t = NA_real_, p = NA_real_, boot_low = NA_real_, boot_high = NA_real_))
    list(boot_se = ci$boot_se, t = t, p = 2 * pnorm(-abs(t)), boot_low = ci$boot_low, boot_high = ci$boot_high)
  }
  ref <- function(...) paste(m$lv[c(...)], collapse = "|")

  # The measures: does each construct hang together, and is it different from the others?
  for (l in reflective) {
    b <- m$items[[l]]
    p <- length(b)
    if (p < 2L) next
    loading <- s$L[b, l]
    do.call(put, c(list("pls_quality", l, items = p), as.list(pls_reliability(R, s, m, l))))
    for (v in b[if (sum(loading) < 0) loading > 0 else loading < 0]) note(if (is.null(parts[[l]])) "negative_loading" else "negative_part", v)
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
        if (j < i && !within(shown[[i]], shown[[j]])) s$C[shown[[i]], shown[[j]]] else if (j != i) NA_real_
        else if (length(m$items[[shown[[i]]]]) > 1L) sqrt(mean(s$L[m$items[[shown[[i]]]], shown[[i]]]^2)) else NA_real_
      })
      do.call(put, c(list("fornell_larcker", shown[[i]]), row))
    }
    for (i in seq_len(nrow(pairs))) {
      do.call(put, c(list("htmt", ref(pairs[i, ]), htmt = whole$htmt[[i]]), interval("htmt", i)))
    }
    crossed <- s$L
    for (l in names(parts)) for (part in parts[[l]]) crossed[cbind(c(m$items[[part]], part), rep(c(l, part), c(length(m$items[[part]]), 1L)))] <- NA_real_
    for (v in keys) do.call(put, c(list("cross_loadings", v), as.list(crossed[v, ])))
  }

  # The model itself.
  for (l in m$explained) {
    p <- length(m$causes[[l]])
    put("pls_r2", l, r2 = s$r2[[l]], adj_r2 = 1 - (1 - s$r2[[l]]) * (n - 1) / (n - p - 1),
      bic = n * log((1 - s$r2[[l]]) * (n - 1) / n) + (p + 1) * log(n))
  }
  worst <- 0
  for (i in seq_len(nrow(arrows))) {
    to <- arrows[i, 2L]
    vif <- whole$vif[[i]]
    b <- whole$paths[[i]]
    do.call(put, c(list("pls_paths", ref(arrows[i, ]), b = b), tested("paths", i),
      list(f2 = whole$f2[[i]], vif = vif)))
    if (isTRUE(vif > max(5, worst))) {
      worst <- vif
      overlapping <- m$lv[[arrows[i, 1L]]]
    }
  }
  if (worst > 5) note(if (worst > 10) "high_vif" else "raised_vif", overlapping)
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
  if (is.null(stages)) pls_fit(R, s, m, n)
  else pls_fit(R[rownames(s$second), rownames(s$second)], s$inner, stages$second, n)
  details <- function(table, piece, names, at = seq_along(names), test = FALSE, into = put) {
    for (i in seq_along(names)) {
      value <- whole[[piece]][[at[[i]]]]
      found <- boot_facts(sampled[[piece]][, at[[i]]], value)
      if (found$boot_se < 1e-10) next
      if (test) found <- append(found, tested(piece, at[[i]])[c("t", "p")], after = 3L)
      do.call(into, c(list(table, names[[i]], b = value), found))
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
  if (is.null(stages)) {
    pls_fit_boot(drawn, n, R, s, m)
    pls_printout(X, data, R, s, m)
  }
  put_full("pls_settings", "boot_samples", value = samples)
  put_full("pls_settings", "boot_used", value = NROW(boot))
  put_full("pls_settings", "boot_seed", value = BOOT_SEED)
  pls_item_facts(data)
  pls_power(whole$paths, arrow_refs, n)
  for (i in seq_along(arrow_refs)) pls_spread(sampled$paths[, i], arrow_refs[[i]])

  if (is.null(stages)) {
    pls_importance(as.matrix(data), s, m)
    pls_predict(as.matrix(data), s, m)
    if (!is.null(group)) pls_groups(as.matrix(data), group, opts[["group"]], s, m)
  }

  note("boot_samples", samples)
  note("boot_seed", BOOT_SEED)
  if (NROW(boot) < samples) note("boot_dropped", samples - NROW(boot))
  if (n < 50 + 8 * most) note("few_rows_per_predictor", 50 + 8 * most)
}
