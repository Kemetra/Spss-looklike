# What the study of ordered answers (docs/plans/2026-12-26-ordered-answers.md) tried beyond the app. The calculation for one
# group is in the app now (sem_ordered.R) and is read from there. Here stand the classic errors, which lavaan had before 0.7-3, and
# the comparison of groups, which was tried and not built.
#
# Written from the published formulas:
#   which numbers may be equal between groups        Wu & Estabrook (2016)
#   test of one group model against the next         Satorra (2000), corrected as the test of fit

BRIDGE <- file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1L])), "../../src-tauri/resources/r_bridge")
opts <- list()
mode <- "sem_ordered"
note <- function(...) invisible()
put <- function(...) invisible()
fail <- function(code, detail = "") stop(paste(code, detail), call. = FALSE)
for (part in c("models.R", "pls.R", "sem.R", "sem_ordered.R")) source(file.path(BRIDGE, part), encoding = "UTF-8")

closed_up <- ordered_codes

# What follows from the numbers of the model: the standardised loadings and links of the axes, the arrows, and the routes
# over one axis or more.
follows <- function(x, a, m) {
  z <- sem_standard(ordered_first(ordered_matrices(x, a), m))
  B <- t(z$B)
  dimnames(B) <- dimnames(m$P)
  list(loadings = z$L[m$member == 1], links = z$C[lower.tri(z$C)], arrows = B[m$P == 1], routes = vapply(pls_routes(m), function(r) route_product(B, r), 0))
}

moments_of <- function(X) {
  X <- ordered_codes(X[complete.cases(X), , drop = FALSE])
  for (v in colnames(X)) if (max(X[, v]) < 2L) fail("constant_column", v)
  ordered_moments(X)
}

# One group. `m`: the model as the app reads it (model_of_axes). As in the app, only people without an empty answer count.
ordered_model <- function(X, m, s = moments_of(X)) {
  if (any(lengths(m$items) < 2L)) fail("axis_of_one_item", m$lv[lengths(m$items) < 2L][[1L]])
  if (nrow(ordered_unknowns(m)) > nrow(s$pairs)) fail("too_many_unknowns")
  fit <- ordered_fit(s, m)
  if (is.null(fit)) fail("no_solution")
  info <- crossprod(fit$slope, fit$weight * fit$slope)
  if (min(eigen(info / tcrossprod(sqrt(diag(info))), TRUE, TRUE)$values) < 1e-9) fail("not_identified")
  WD <- fit$weight * fit$slope
  middle <- crossprod(WD, s$doubt %*% WD)
  spread <- fit$inverse %*% middle %*% fit$inverse / (s$n - 1)
  # The errors of the app and of lavaan since 0.7-3 ("observed" in place of "expected").
  observed <- ordered_spread(fit, s)
  # The numbers of the model as they are, in the unit of the first item of each axis.
  u <- ordered_unknowns(m)
  plain <- function(x) {
    M <- ordered_first(ordered_matrices(x, fit$a), m)
    vapply(seq_len(nrow(u)), function(r) M[[c(L = "L", B = "B", P = "P", T = "E")[[u$kind[[r]]]]]][u$i[[r]], u$j[[r]]], 0)
  }
  J <- ordered_slopes(fit$x, function(x) unlist(follows(x, fit$a, m)))
  J_plain <- ordered_slopes(fit$x, plain)
  se <- function(spread, by = J) sqrt(rowSums((by %*% spread) * by))
  fits <- ordered_fit_of(fit, s)
  M <- fit$M
  c(follows(fit$x, fit$a, m), list(moments = s, u = u, x = plain(fit$x), se = se(spread, J_plain),
    test = c(chi2 = fits$test$chi, df = fits$test$df, p = fits$test$p), fit = if (fits$test$df > 0) c(cfi = fits$cfi, tli = fits$tli, rmsea = fits$rmsea$rmsea, srmr = fits$srmr),
    standard_se = se(spread), observed_se = if (!is.null(observed)) se(observed),
    impossible = any(diag(M$E) < 0) || any(eigen(M$C, TRUE, TRUE)$values < 0)))
}

# What is left of the weights when the model has taken its part, times the covariances of what was seen.
rest_of <- function(weight, slope, inverse, gamma) {
  WD <- weight * slope
  weight * gamma - WD %*% inverse %*% crossprod(WD, gamma)
}
# Satorra (2000): the same for what a narrower model takes away from a wider one.
change_of <- function(weight, wide, narrow, gamma) {
  WD <- weight * wide$slope
  H <- wide$inverse %*% crossprod(WD, narrow$slope)
  WD %*% (wide$inverse - H %*% solve(crossprod(H, solve(wide$inverse, H)), t(H))) %*% crossprod(WD, gamma)
}
corrected <- function(chi, df, UG) {
  test <- ordered_test(chi, df, UG)
  c(chi2 = test$chi, df = test$df, p = test$p)
}
fit_measures <- function(model, base, n, groups) {
  over <- max(model[["chi2"]] - model[["df"]], 0)
  over0 <- max(base[["chi2"]] - base[["df"]], over)
  c(cfi = if (over0 > 0) 1 - over / over0 else 1, rmsea = if (model[["df"]] > 0) sqrt(groups * over / (model[["df"]] * n)) else NA)
}
# Between groups the cut points count as well, so their covariances with the correlations are needed.
group_moments <- function(X) {
  if (any(apply(X, 2L, max) < 2L)) fail("answer_nobody_chose")
  s <- ordered_moments(X)
  n <- s$n
  if (!all(is.finite(unlist(s$cuts))) || any(unlist(lapply(s$cuts, diff)) <= 0)) fail("answer_nobody_chose")
  cut <- do.call(cbind, lapply(seq_len(s$p), function(i) (outer(X[, i], seq_along(s$cuts[[i]]), `<=`) - rep(pnorm(s$cuts[[i]]), each = n)) / rep(dnorm(s$cuts[[i]]), each = n)))
  joined <- vapply(seq_len(nrow(s$pairs)), function(q) {
    i <- s$pairs[q, 1L]
    j <- s$pairs[q, 2L]
    ordered_pull(table(X[, i], X[, j]), s$cuts[[i]], s$cuts[[j]], s$R[i, j])[cbind(X[, i], X[, j])]
  }, numeric(n))
  c(s, list(gamma = crossprod(cbind(cut, joined)) / n))
}

# Several groups, for items with three answers or more. Each step keeps the equalities of the one before. Only for axes that
# all go together, without arrows and without errors that go together.
ORDERED_STEPS <- c("pattern", "cuts", "loadings", "intercepts")
ordered_groups <- function(X, group, m, steps = ORDERED_STEPS) {
  if (length(opts$errors) > 0L) fail("joined_errors_in_groups")
  each <- lapply(split(seq_len(nrow(X)), group), function(rows) group_moments(X[rows, , drop = FALSE]))
  G <- length(each)
  p <- each[[1L]]$p
  k <- length(m$lv)
  cuts <- lengths(each[[1L]]$cuts)
  if (any(vapply(each, function(s) !identical(lengths(s$cuts), cuts), TRUE))) fail("other_answers_in_group")
  if (any(cuts < 2L)) fail("two_answers_only")
  n <- vapply(each, `[[`, 0, "n") - 1
  of_item <- rep(seq_len(p), cuts)
  first <- match(vapply(m$items, function(b) b[[1L]], ""), rownames(m$member))
  axis <- max.col(m$member)
  loose <- setdiff(seq_len(p), first)
  joined <- which(lower.tri(diag(k), diag = TRUE), arr.ind = TRUE)
  pairs <- each[[1L]]$pairs
  seen <- unlist(lapply(each, function(s) c(unlist(s$cuts), s$R[pairs])))
  weight <- unlist(lapply(each, function(s) (s$n - 1) / diag(s$gamma)))
  size <- length(seen) / G
  gamma <- matrix(0, length(seen), length(seen))
  for (g in seq_len(G)) gamma[(g - 1L) * size + seq_len(size), (g - 1L) * size + seq_len(size)] <- each[[g]]$gamma / n[[g]]

  alone <- lapply(each, function(s) sem_start(s$R, m, sem_layout(m, sem_unknowns(m))))
  u <- sem_unknowns(m)
  results <- list()
  for (step in steps) {
    at <- match(step, ORDERED_STEPS)
    # The names of the numbers of each group: cut points, loadings, covariances of the axes, scales, intercepts, averages.
    own <- function(name, g, free) if (free) paste(name, g, sep = "@") else name
    names <- lapply(seq_len(G), function(g) list(
      cut = own(paste("cut", seq_along(of_item)), g, at < 2L), load = own(paste("load", loose), g, at < 3L),
      cov = own(paste("cov", seq_len(nrow(joined))), g, TRUE), scale = if (at > 1L && g > 1L) own(paste("scale", seq_len(p)), g, TRUE),
      shift = if (at %in% 2:3 && g > 1L) own(paste("shift", seq_len(p)), g, TRUE), mean = if (at > 3L && g > 1L) own(paste("mean", seq_len(k)), g, TRUE)))
    labels <- unique(unlist(names))
    of <- function(x) {
      parts <- lapply(seq_len(G), function(g) {
        here <- lapply(names[[g]], match, labels)
        get <- function(part, else_) if (is.null(names[[g]][[part]])) else_ else x[here[[part]]]
        L <- m$member
        L[cbind(loose, axis[loose])] <- get("load")
        l <- L[cbind(seq_len(p), axis)]
        C <- matrix(0, k, k)
        C[joined] <- C[joined[, 2:1]] <- get("cov")
        scale <- get("scale", rep(1, p))
        shift <- get("shift", numeric(p))
        mean <- get("mean", numeric(k))
        cut <- get("cut")
        apart <- cut - shift[of_item] - (l * mean[axis])[of_item]
        i <- pairs[, 1L]
        j <- pairs[, 2L]
        between <- C[cbind(axis[i], axis[j])]
        D <- matrix(0, size, length(x))
        top <- seq_along(of_item)
        low <- length(top) + seq_along(i)
        add <- function(rows, columns, by) {
          ok <- !is.na(columns)
          D[cbind(rows, columns)[ok, , drop = FALSE]] <<- D[cbind(rows, columns)[ok, , drop = FALSE]] + by[ok]
        }
        load <- match(seq_len(p), loose)
        load <- here$load[load]
        D[cbind(top, here$cut)] <- scale[of_item]
        if (!is.null(here$shift)) add(top, here$shift[of_item], -scale[of_item])
        if (!is.null(here$mean)) add(top, here$mean[axis[of_item]], -(scale * l)[of_item])
        add(top, load[of_item], -(scale * mean[axis])[of_item])
        implied <- scale[i] * scale[j] * l[i] * l[j] * between
        add(low, load[i], scale[i] * scale[j] * l[j] * between)
        add(low, load[j], scale[i] * scale[j] * l[i] * between)
        cell <- matrix(0L, k, k)
        cell[joined] <- cell[joined[, 2:1]] <- seq_len(nrow(joined))
        add(low, here$cov[cell[cbind(axis[i], axis[j])]], scale[i] * scale[j] * l[i] * l[j])
        if (!is.null(here$scale)) {
          add(top, here$scale[of_item], apart)
          add(low, here$scale[i], scale[j] * l[i] * l[j] * between)
          add(low, here$scale[j], scale[i] * l[i] * l[j] * between)
        }
        list(is = c(scale[of_item] * apart, implied), slope = D)
      })
      list(is = unlist(lapply(parts, `[[`, "is")), slope = do.call(rbind, lapply(parts, `[[`, "slope")))
    }
    start <- unlist(lapply(seq_len(G), function(g) {
      from <- alone[[g]]
      cov <- vapply(seq_len(nrow(joined)), function(r) from[u$kind == "P" & ((u$i == joined[r, 1L] & u$j == joined[r, 2L]) | (u$i == joined[r, 2L] & u$j == joined[r, 1L]))], 0)
      setNames(c(unlist(each[[g]]$cuts), from[u$kind == "L"][match(loose, u$i[u$kind == "L"])], cov, if (at > 1L && g > 1L) rep(1, p),
        if (at %in% 2:3 && g > 1L) numeric(p), if (at > 3L && g > 1L) numeric(k)), unlist(names[[g]]))
    }))
    fit <- ordered_search(seen, weight, vapply(labels, function(l) mean(start[names(start) == l]), 0), of)
    if (is.null(fit)) fail("no_solution", step)
    df <- length(seen) - length(labels)
    UG <- rest_of(weight, fit$slope, fit$inverse, gamma)
    test <- corrected(fit$f, df, UG)
    one <- list(test = test, chi2 = fit$f, fit_of = fit, labels = labels)
    links <- rep(rep(c(FALSE, TRUE), c(length(of_item), nrow(pairs))), G)
    base <- corrected(sum((weight * seen^2)[links]), sum(links), (weight * gamma)[links, links])
    one$fit <- fit_measures(test, base, sum(n), G)
    if (at > 3L) {
      spread <- fit$inverse %*% crossprod(weight * fit$slope, gamma %*% (weight * fit$slope)) %*% fit$inverse
      means <- grep("^mean", labels)
      one$means <- data.frame(name = labels[means], mean = fit$x[means], se = sqrt(diag(spread))[means])
    }
    if (length(results) > 0L) {
      before <- results[[length(results)]]
      more <- df - before$test[["df"]]
      if (more > 0) one$change <- corrected(fit$f - before$chi2, more, change_of(weight, before$fit_of, fit, gamma))
    }
    results[[step]] <- one
  }
  results
}
