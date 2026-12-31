# Thesis Studio: does a questionnaire measure the same in several groups, so that comparing them is
# fair (measurement invariance)? Read by analyze_data.R after models.R, pls.R and sem.R, whose
# model, slopes and information it uses for each group.
#
# Written from the published formulas: Joreskog (1971), "Simultaneous factor analysis in several
# populations", and Sorbom (1974) for the averages of the constructs. Four steps, each with the
# equalities of the one before: the same pattern, equal loadings, equal intercepts, equal errors.
# The averages of the items belong to the model, so covariances divide by n and chi-square
# multiplies by n; sem.R, which has no averages, uses n - 1.
#
# Options: constructs=C1,C2  items_C1=V1,V2  errors=V1:V2  group=V9
#          released=V2 (items whose loading and intercept may differ between the groups)

FAIR_ROUNDS <- 300L
FAIR_STEPS <- c("pattern", "loadings", "intercepts", "errors")

# The names of the numbers of each group at one step. Equal names are one number; "" is fixed.
fair_names <- function(step, u, marks, released, groups) {
  p <- length(released)
  own <- function(names, g, free) ifelse(free, paste(names, g, sep = "@"), names)
  sapply(seq_len(groups), function(g) {
    name <- paste(u$kind, u$i, u$j)
    error <- u$kind == "T" & u$i == u$j
    numbers <- own(name, g, ifelse(u$kind == "L", step < 2L | released[u$i], !(error & step >= 4L & !released[u$i])))
    numbers[marks] <- ""
    averages <- if (step < 3L || g == 1L) rep("", max(u$j[marks])) else paste("A", seq_len(max(u$j[marks])), g, sep = "@")
    c(numbers, own(paste("M", seq_len(p)), g, step < 3L | released), averages)
  })
}

# One group at its own numbers `x`: loadings, (co)variances, then intercepts and averages.
fair_group <- function(x, a, s) {
  q <- nrow(a$u)
  M <- sem_matrices(x[seq_len(q)], a)
  tau <- x[q + seq_len(a$p)]
  alpha <- x[q + a$p + seq_len(a$k)]
  root <- if (all(is.finite(M$S))) tryCatch(chol(M$S), error = function(e) NULL)
  if (is.null(root)) return(NULL)
  gap <- s$mean - tau - drop(M$L %*% alpha)
  S <- s$S + tcrossprod(gap)
  list(M = M, W = chol2inv(root), S = S, gap = gap, alpha = alpha, f = sem_distance(S, root))
}

# How the averages of the items move with each number.
fair_averages <- function(now, a) {
  D <- matrix(0, a$p, nrow(a$u))
  l <- which(a$u$kind == "L")
  D[cbind(a$u$i[l], l)] <- now$alpha[a$u$j[l]]
  cbind(D, diag(a$p), now$M$L)
}
fair_slope <- function(now, a) {
  c(sem_slope(now$M, now$S, now$W, a$columns), numeric(a$p + a$k)) - drop(crossprod(fair_averages(now, a), now$W %*% now$gap))
}
fair_information <- function(now, a) {
  D <- fair_averages(now, a)
  J <- crossprod(D, now$W %*% D)
  q <- seq_len(nrow(a$u))
  J[q, q] <- J[q, q] + sem_information(now$W, sem_directions(now$M, a$columns))
  J
}

# Fisher scoring over all groups. NULL when no solution is found.
# `start`: one column of numbers for each group; equal names start at their average.
fair_fit <- function(a, groups, start, names) {
  labels <- setdiff(unique(c(names)), "")
  place <- matrix(match(names, labels), nrow(names))
  spread <- lapply(seq_along(groups), function(g) {
    Z <- matrix(0, nrow(names), length(labels))
    there <- which(!is.na(place[, g]))
    Z[cbind(there, place[there, g])] <- 1
    Z
  })
  fixed <- matrix(0, nrow(names), length(groups))
  fixed[seq_len(nrow(a$u)), ] <- a$marks
  weight <- vapply(groups, `[[`, 0, "weight")
  try_at <- function(t) {
    each <- lapply(seq_along(groups), function(g) fair_group(drop(spread[[g]] %*% t) + fixed[, g], a, groups[[g]]))
    if (any(lengths(each) == 0L)) return(NULL)
    list(t = t, each = each, f = sum(weight * vapply(each, `[[`, 0, "f")))
  }
  together <- function(now) {
    slopes <- lapply(now$each, fair_slope, a)
    Js <- lapply(now$each, fair_information, a)
    list(
      slopes = slopes, Js = Js,
      g = Reduce(`+`, Map(function(Z, s, w) w * drop(crossprod(Z, s)), spread, slopes, weight)),
      J = Reduce(`+`, Map(function(Z, J, w) w * crossprod(Z, J %*% Z), spread, Js, weight))
    )
  }
  now <- try_at(vapply(labels, function(l) mean(start[names == l]), 0, USE.NAMES = FALSE))
  if (is.null(now)) return(NULL)
  for (round in seq_len(FAIR_ROUNDS)) {
    about <- together(now)
    inverse <- sem_inverse(about$J)
    if (is.null(inverse)) return(NULL)
    move <- drop(inverse %*% about$g)
    gain <- sum(move * about$g)
    done <- abs(gain) < 1e-15
    part <- 1
    while (!done) {
      new <- try_at(now$t - part * move)
      if (!is.null(new) && new$f <= now$f - 1e-4 * part * gain) break
      # At the limit of the computer's precision no step looks better.
      if (part < 1e-5) {
        if (abs(gain) > 1e-10) return(NULL)
        done <- TRUE
      }
      part <- part / 2
    }
    if (done) {
      each <- vapply(seq_along(groups), function(g) drop(spread[[g]] %*% now$t) + fixed[, g], numeric(nrow(names)))
      return(c(now, about[c("slopes", "Js", "J")], list(inverse = inverse, labels = labels, place = place, spread = spread, values = each)))
    }
    now <- new
  }
  NULL
}

# What chi-square would gain if one equal number were free in every group (Lagrange multiplier).
# `row`: its place among the numbers of a group. The number may differ from the first group's.
fair_release <- function(fit, row, weight, n) {
  others <- seq_along(weight)[-1L]
  g <- vapply(others, function(o) weight[[o]] * fit$slopes[[o]][[row]], 0)
  own <- diag(vapply(others, function(o) weight[[o]] * fit$Js[[o]][row, row], 0), length(others))
  across <- vapply(others, function(o) weight[[o]] * drop(crossprod(fit$spread[[o]], fit$Js[[o]][, row])), numeric(length(fit$t)))
  room <- own - crossprod(across, fit$inverse %*% across)
  if (rcond(room) < 1e-10) return(NULL)
  shift <- -solve(room, g)
  list(chi2 = n * max(-sum(shift * g), 0), df = length(others), change = shift)
}

# What one group brings: its averages and covariances, in the units of everybody together. `X`: its answers.
fair_group_of <- function(X, ref, n, table) {
  size <- nrow(X)
  put(table, ref, n = size, percent = 100 * size / n)
  if (size <= ncol(X) + 1L) fail("model_group_too_small", ref)
  for (v in colnames(X)) if (is_constant(X[, v])) fail("constant_in_group", paste(v, ref, sep = "|"))
  if (size < 100L) note("small_fair_group", ref)
  mean <- colMeans(X)
  S <- crossprod(X) / size - tcrossprod(mean)
  root <- tryCatch(chol(cov2cor(S)), error = function(e) NULL)
  if (is.null(root) || min(diag(root)) < 1e-5) fail("overlapping_in_group", ref)
  list(mean = mean, S = S, size = size, weight = size / n, det = as.numeric(determinant(S)$modulus), alone = sum(log(diag(S))))
}

# The best of several searches, each from its own place. NULL when none finds a solution.
fair_best <- function(a, groups, starts, names) {
  tries <- lapply(starts, function(x) fair_fit(a, groups, x, names))
  tries <- tries[lengths(tries) > 0L]
  if (length(tries) > 0L) tries[[which.min(vapply(tries, `[[`, 0, "f"))]]
}

# How well one step fits everybody.
fair_measures <- function(fit, groups, n) {
  G <- length(groups)
  p <- ncol(groups[[1L]]$S)
  weight <- vapply(groups, `[[`, 0, "weight")
  best <- sum(weight * vapply(groups, `[[`, 0, "det")) + p
  # Nothing related at all: what CFI compares with.
  chi0 <- n * sum(weight * vapply(groups, function(s) s$alone - s$det, 0))
  df0 <- G * p * (p - 1) / 2
  df <- G * p * (p + 3) / 2 - length(fit$t)
  chi <- if (df == 0) 0 else n * max(fit$f - best, 0)
  over <- max(chi - df, 0)
  over0 <- max(chi0 - df0, over)
  # Bentler (1995), with the averages; the groups count by their size.
  srmr <- sum(weight * vapply(seq_len(G), function(g) {
    s <- groups[[g]]
    width <- sqrt(diag(s$S))
    gap <- (s$S - fit$each[[g]]$M$S) / tcrossprod(width)
    sqrt((sum(gap[lower.tri(gap, diag = TRUE)]^2) + sum((fit$each[[g]]$gap / width)^2)) / (p * (p + 3) / 2))
  }, 0))
  # Steiger (1998): with several groups RMSEA is multiplied by the root of their number.
  list(chi2 = chi, df = df, p = if (df > 0) pchisq(chi, df, lower.tail = FALSE) else NA_real_,
    cfi = if (over0 > 0) 1 - over / over0 else 1, rmsea = if (df > 0) sqrt(G * over / (df * n)) else NA_real_, srmr = srmr)
}

# What the equalities of a step cost against the step before.
fair_cost <- function(one, before) {
  gain <- max(one$chi2 - before$chi2, 0)
  more <- one$df - before$df
  list(chi2 = gain, df = more, p = pchisq(gain, more, lower.tail = FALSE),
    cfi_change = one$cfi - before$cfi, rmsea_change = one$rmsea - before$rmsea, srmr_change = one$srmr - before$srmr)
}

fairness <- function(data) {
  m <- read_pls_model()
  keys <- rownames(m$member)
  group_key <- opts[["group"]]
  released <- keys %in% opts$released
  for (l in m$lv) {
    kept <- setdiff(m$items[[l]], opts$released)
    if (length(kept) < 2L) fail("too_many_released", l)
    # The unit of a construct comes from an item that is equal in all groups.
    m$items[[l]] <- c(kept, setdiff(m$items[[l]], kept))
  }
  k <- length(m$lv)
  p <- length(keys)
  data <- complete_rows(data[c(keys, group_key)])
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")
  levels <- sort(unique(data[[group_key]]))
  G <- length(levels)
  if (G < 2L) fail("one_group_only", group_key)
  if (G > 6L) fail("too_many_compared", group_key)
  for (v in keys) if (is_constant(data[[v]])) fail("constant_column", v)
  refs <- vapply(levels, function(l) level_ref(group_key, l), "")
  X <- scale(as.matrix(data[keys]))
  middle <- attr(X, "scaled:center")
  spread <- attr(X, "scaled:scale")
  R <- crossprod(X) / (n - 1)

  m <- sem_leading_items(m, R)
  # The unknowns of one group, with the loadings that give the units as extra, fixed ones.
  free <- sem_unknowns(m)
  first <- match(vapply(m$items, function(b) b[[1L]], ""), keys)
  u <- rbind(free, data.frame(kind = "L", i = first, j = seq_len(k)))
  marks <- nrow(free) + seq_len(k)
  a <- sem_layout(m, u)
  a$marks <- as.numeric(seq_len(nrow(u)) %in% marks)
  left <- p * (p + 1) / 2 - nrow(free)
  if (left < 0) fail("too_many_unknowns", paste(nrow(free), p * (p + 1) / 2, sep = "/"))

  simple <- sem_layout(m, free)
  start <- sem_start(R, m, simple)
  from <- function(x, mean) c(x, rep(1, k), mean, numeric(k))
  # Two places to start the first step from: each group's own solution, and the same for all groups.
  own <- same <- matrix(0, nrow(u) + p + k, G)
  groups <- lapply(seq_len(G), function(g) {
    s <- fair_group_of(X[data[[group_key]] == levels[[g]], , drop = FALSE], refs[[g]], n, "fair_groups")
    alone <- sem_fit(s$S, simple, start, 1e-9)
    own[, g] <<- from(if (is.null(alone)) start else alone$x, s$mean)
    same[, g] <<- from(start, s$mean)
    s
  })
  weight <- vapply(groups, `[[`, 0, "weight")
  results <- list()
  told <- FALSE
  for (step in seq_along(FAIR_STEPS)) {
    names <- fair_names(step, u, marks, released, G)
    fit <- fair_best(a, groups, if (step == 1L) list(own, same) else list(results[[step - 1L]]$fit$values, same), names)
    if (is.null(fit)) {
      if (step == 1L) fail("no_solution")
      note("fair_step_missing", FAIR_STEPS[[step]])
      break
    }
    if (step == 1L) {
      size <- sqrt(diag(fit$J))
      if (min(eigen(fit$J / tcrossprod(size), symmetric = TRUE, only.values = TRUE)$values) < 1e-9) fail("not_identified")
    }
    one <- fair_measures(fit, groups, n)
    do.call(put, c(list("fair_steps", FAIR_STEPS[[step]]), one))
    if (step > 1L) do.call(put, c(list("fair_changes", FAIR_STEPS[[step]]), fair_cost(one, results[[step - 1L]]$one)))
    results[[step]] <- list(fit = fit, one = one)
    # Every step has a solution of its own. The averages come from the third, and the judgement from all of them.
    for (g in seq_len(G)) {
      found <- sem_impossible(fit$each[[g]]$M, keys, m$lv)
      if (length(found) == 0L) next
      # Comparing averages does not need the last step, so it only says of itself that it is impossible.
      if (step <= 3L && !told) note_impossible(found[1L])
      told <- TRUE
      note("impossible_step", FAIR_STEPS[[step]])
      break
    }
  }
  if (results[[1L]]$one$df == 0) note("pattern_not_tested")
  if (any(released)) for (v in keys[released]) note("released_item", v)

  # Standardised loadings of each group in the free pattern.
  shown <- vapply(results[[1L]]$fit$each, function(e) sem_standard(e$M)$L[cbind(seq_len(p), max.col(m$member))], numeric(p))
  for (l in m$lv) for (v in names(which(m$member[, l] == 1))) {
    do.call(put, c(list(paste0("fair_loadings:", l), v), setNames(as.list(shown[match(v, keys), ]), refs)))
  }

  # Which items stand out at the steps of the loadings and of the intercepts.
  q <- nrow(u)
  head <- spread[first]
  for (step in 2:3) if (length(results) >= step) {
    fit <- results[[step]]$fit
    found <- lapply(setNames(which(!released), keys[!released]), function(i) {
      fair_release(fit, if (step == 2L) which(u$kind == "L" & u$i == i) else q + i, weight, n)
    })
    found <- found[lengths(found) > 0L]
    ps <- vapply(found, function(f) pchisq(f$chi2, f$df, lower.tail = FALSE), 0)
    holm <- p.adjust(ps, "holm")
    for (v in names(found)) {
      unit <- spread[[v]] / if (step == 2L) head[[max.col(m$member[v, , drop = FALSE])]] else 1
      cells <- list(chi2 = found[[v]]$chi2, df = found[[v]]$df, p = ps[[v]], p_holm = holm[[v]])
      if (G == 2L) cells$change <- found[[v]]$change * unit
      do.call(put, c(list(paste0("fair_items_", FAIR_STEPS[[step]]), v), cells))
    }
  }

  # The averages of the constructs, against the first group.
  if (length(results) >= 3L) {
    fit <- results[[3L]]$fit
    se <- sqrt(diag(fit$inverse) / n)
    pooled <- sqrt(pmax(vapply(seq_len(k), function(j) sum(weight * vapply(fit$each, function(e) e$M$P[j, j], 0)), 0), 0))
    rows <- expand.grid(j = seq_len(k), g = seq_len(G)[-1L])
    at <- fit$place[cbind(q + p + rows$j, rows$g)]
    ps <- 2 * pnorm(-abs(fit$t[at] / se[at]))
    holm <- p.adjust(ps, "holm")
    for (r in seq_len(nrow(rows))) {
      j <- rows$j[[r]]
      b <- fit$t[[at[[r]]]] * head[[j]]
      error <- se[[at[[r]]]] * head[[j]]
      cells <- list(diff = b, se = error, z = b / error, p = ps[[r]])
      if (nrow(rows) > 1L) cells$p_holm <- holm[[r]]
      cells <- c(cells, list(ci_low = b - qnorm(ENDS[[2L]]) * error, ci_high = b + qnorm(ENDS[[2L]]) * error, d = if (pooled[[j]] > 0) fit$t[[at[[r]]]] / pooled[[j]] else NA_real_))
      do.call(put, c(list(paste0("fair_means:", refs[[rows$g[[r]]]]), m$lv[[j]]), cells))
    }
    note("reference_group", refs[[1L]])
  }
}
