# Thesis Studio: axes that are made of other axes (higher-order constructs) in a PLS-SEM model. Read by
# analyze_data.R after pls.R, whose pls_solve() makes both estimates.
#
# Written from the published description of the disjoint two-stage approach: Becker, Klein & Wetzels
# (2012), Long Range Planning 45(5-6), and Sarstedt, Hair, Cheah, Becker & Ringle (2019), Australasian
# Marketing Journal 27(3).
#   Step 1: the inner axes stand in the model themselves, each with every arrow of the axis they belong to.
#   Step 2: their scores are the items of that axis. The other axes keep their own items.
#
# Options: parts_C3=C1,C2. An axis with parts has no items, and its parts have no arrows of their own.

INNER_QUALITY <- c("alpha_std", "rho_c", "ave")

# The models of both steps. NULL when no axis is made of axes.
pls_made_of_axes <- function() {
  lv <- opts$constructs
  parts <- Filter(length, lapply(setNames(lv, lv), function(l) opts[[paste0("parts_", l)]]))
  if (length(parts) == 0L) return(NULL)
  items <- lapply(setNames(lv, lv), function(l) opts[[paste0("items_", l)]])
  paths <- as.character(opts$paths)
  shown <- setdiff(lv, unlist(parts))
  above <- model_of_axes(shown, replace(items, names(parts), parts)[shown], paths)
  ends <- strsplit(paths, ":", fixed = TRUE)
  inside <- function(l) if (is.null(parts[[l]])) l else parts[[l]]
  spread <- unlist(lapply(ends, function(a) outer(inside(a[[1L]]), inside(a[[2L]]), paste, sep = ":")))
  first <- setdiff(lv, names(parts))
  list(parts = parts, above = above, below = model_of_axes(first, items[first], spread))
}

# From the answers to the scores of the inner axes. `again` does the same for a sample, from its correlations.
pls_raise <- function(data, R, made) {
  m <- made$below
  n <- nrow(data)
  inner <- unlist(made$parts, use.names = FALSE)
  check_made_up(R, m, n)
  s <- pls_solve(R, m)
  if (is.null(s)) fail("no_solution")
  s$sides <- pls_sides(R, m, s)
  keys <- rownames(made$above$member)
  plain <- setdiff(keys, inner)
  to_scores <- function(s) {
    to <- matrix(0, nrow(m$member), length(keys), dimnames = list(rownames(m$member), keys))
    to[cbind(plain, plain)] <- 1
    to[, inner] <- s$W[, inner]
    to
  }
  raise <- function(R, s) {
    to <- to_scores(s)
    up <- crossprod(to, R %*% to)
    diag(up) <- 1
    list(to = to, R = up)
  }

  # Which numbers of the inner axes have an interval.
  shown <- which(m$member == 1 & m$lv[col(m$member)] %in% inner, arr.ind = TRUE)
  measured <- Filter(function(l) length(m$items[[l]]) > 1L, setdiff(inner, m$formative))
  reflective <- setdiff(m$lv, m$formative)
  pairs <- if (length(reflective) > 1L) t(combn(match(reflective, m$lv), 2L)) else matrix(0L, 0L, 2L)
  # Two axes that both stand in the second step are compared there.
  pairs <- pairs[m$lv[pairs[, 1L]] %in% inner | m$lv[pairs[, 2L]] %in% inner, , drop = FALSE]
  pieces <- function(s, R) {
    list(loadings = s$L[shown], weights = s$W[shown], htmt = s$htmt[pairs], htmt2 = s$htmt2[pairs],
      quality = pls_qualities(R, s, m)[INNER_QUALITY, measured, drop = FALSE])
  }

  now <- pieces(s, R)

  # The scores in the unit of the answers: an average in which each item has its weight. Only a score with
  # a negative weight has no such unit and stays a standard score.
  Z <- scale(as.matrix(data))
  whole <- raise(R, s)
  scores <- Z %*% whole$to
  for (l in inner) {
    b <- m$items[[l]]
    w <- s$W[b, l] / vapply(data[b], sd, 0)
    if (any(w < 0)) next
    # Rounding must not carry an average past the answers that it is made of.
    ends <- range(data[b])
    scores[, l] <- pmin(pmax(as.matrix(data[b]) %*% (w / sum(w)), ends[[1L]]), ends[[2L]])
  }
  scores[, plain] <- as.matrix(data[plain])
  set_ranges(data, s, made)
  list(m = m, s = s, given = R, R = whole$R, to = whole$to, made = made, shown = shown, measured = measured, pairs = pairs,
    data = as.data.frame(scores), whole = unlist(now, use.names = FALSE), kind = rep(names(now), lengths(now)),
    again = function(R) {
      b <- pls_solve(R, m, sides = s$sides)
      if (!is.null(b)) c(raise(R, b), list(pieces = unlist(pieces(b, R), use.names = FALSE)))
    })
}

# The lowest and highest possible answer of an axis are those of its parts, when all of them share the same.
set_ranges <- function(data, s, made) {
  m <- made$below
  for (high in names(made$parts)) {
    ends <- lapply(made$parts[[high]], function(l) {
      answers <- range(data[m$items[[l]]])
      typed <- as.numeric(opts[[paste0("range_", l)]])
      if (any(s$W[m$items[[l]], l] < 0)) return(NULL)
      if (length(typed) == 0L) {
        note("seen_range", l)
        return(answers)
      }
      if (answers[[1L]] < typed[[1L]] || answers[[2L]] > typed[[2L]]) fail("outside_range", l)
      typed
    })
    if (!any(vapply(ends, is.null, NA)) && length(unique(ends)) == 1L) opts[[paste0("range_", high)]] <<- ends[[1L]]
  }
}

# The measures of the inner axes, in the same tables as those of the others. `samples`: a row for each sample.
pls_inner_measures <- function(up, samples) {
  m <- up$m
  s <- up$s
  R <- up$given
  inner <- unlist(up$made$parts, use.names = FALSE)
  at <- function(piece) which(up$kind == piece)
  interval <- function(x, value) {
    ci <- boot_ends(x, value)
    list(boot_se = sd(x), boot_low = ci[[1L]], boot_high = ci[[2L]])
  }
  tested <- function(x, value) {
    ci <- interval(x, value)
    # The loading of a single item is 1 and has nothing to test.
    if (ci$boot_se < 1e-10) return(list(boot_se = NA_real_, t = NA_real_, p = NA_real_, boot_low = NA_real_, boot_high = NA_real_))
    t <- value / ci$boot_se
    append(ci, list(t = t, p = SIDES * pnorm(-abs(t))), after = 1L)
  }
  for (l in up$measured) {
    b <- m$items[[l]]
    do.call(put, c(list("pls_quality", l, items = length(b)), as.list(pls_reliability(R, s, m, l))))
    loading <- s$L[b, l]
    for (v in b[if (sum(loading) < 0) loading > 0 else loading < 0]) note("negative_loading", v)
  }
  loadings <- samples[, at("loadings"), drop = FALSE]
  weights <- samples[, at("weights"), drop = FALSE]
  for (l in inner) {
    b <- m$items[[l]]
    if (length(b) < 2L) next
    vif <- tryCatch(diag(solve(R[b, b], tol = 1e-15)), error = function(e) rep(NA_real_, length(b)))
    for (j in seq_along(b)) {
      i <- which(up$shown[, 1L] == match(b[[j]], rownames(m$member)))
      loading <- s$L[b[[j]], l]
      weight <- s$W[b[[j]], l]
      if (l %in% m$formative) {
        do.call(put, c(list(paste0("pls_weights:", l), b[[j]], weight_b = weight), tested(weights[, i], weight), list(loading = loading, vif = vif[[j]])))
      } else {
        do.call(put, c(list(paste0("pls_loadings:", l), b[[j]], loading = loading), tested(loadings[, i], loading), list(vif = vif[[j]])))
        do.call(put, c(list(paste0("pls_item_weights:", l), b[[j]], weight_b = weight), tested(weights[, i], weight)))
      }
    }
  }
  for (k in 1:3) for (j in seq_along(up$measured)) {
    i <- at("quality")[[(j - 1L) * 3L + k]]
    do.call(put, c(list(paste0("pls_quality_boot:", INNER_QUALITY[[k]]), up$measured[[j]], b = up$whole[[i]]), boot_facts(samples[, i], up$whole[[i]])))
  }
  names_of <- apply(up$pairs, 1L, function(p) paste(m$lv[p], collapse = "|"))
  for (kind in c("htmt", "htmt2")) for (j in seq_along(names_of)) {
    i <- at(kind)[[j]]
    value <- up$whole[[i]]
    do.call(put, c(list(kind, names_of[[j]]), setNames(list(finite_or_na(value)), kind), (if (kind == "htmt") htmt_interval else htmt2_interval)(value, samples[, i])))
  }
  shown <- setdiff(m$lv, m$formative)
  for (i in seq_along(shown)) {
    row <- lapply(setNames(seq_along(shown), shown), function(j) {
      if (j < i) s$C[shown[[i]], shown[[j]]] else if (j > i) NA_real_
      else if (length(m$items[[shown[[i]]]]) > 1L) sqrt(mean(s$L[m$items[[shown[[i]]]], shown[[i]]]^2)) else NA_real_
    })
    do.call(put, c(list("fornell_larcker_parts", shown[[i]]), row))
  }
}
