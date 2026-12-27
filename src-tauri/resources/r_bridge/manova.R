# Thesis Studio: groups compared on several results at once (multivariate analysis of variance). Read by
# analyze_data.R after models.R and factorial.R, which define partial tests, read_groups() and products().
#
# The tests of a term are the Type III ones that SPSS prints: groups enter with effect codes, so every
# group counts the same whatever its size. Columns held constant make it an analysis of covariance.

MANOVA_CRITERIA <- c("pillai", "wilks", "hotelling", "roy")
# The test for unequal spreads needs this many people in each group, and the second degrees of freedom of its F this many
# times the first. With less it finds differences that are not there (scripts/manova_trials.R).
WELCH_PEOPLE <- 10
WELCH_DF <- 2
# Unequal spreads do little harm while the largest group is no more than this many times the smallest.
SAME_SIZE <- 1.2
# From here two results say nearly the same thing.
NEARLY_ONE <- 0.9

# The roots of H against E. Both are divided by the triangle of E, so the matrix stays symmetric.
manova_roots <- function(H, E) {
  L <- t(chol(E))
  half <- forwardsolve(L, H)
  eigen(forwardsolve(L, t(half)), symmetric = TRUE)
}

# The four criteria with the approximations to F that SPSS and R print. q is the degrees of freedom of the
# term and v those of the error.
manova_criteria <- function(H, E, q, v) {
  p <- ncol(E)
  roots <- pmax(manova_roots(H, E)$values, 0)
  s <- min(p, q)
  m <- (abs(p - q) - 1) / 2
  n <- (v - p - 1) / 2
  share <- sum(roots / (1 + roots))
  total <- sum(roots)
  wilks <- exp(-sum(log1p(roots)))
  under <- p^2 + q^2 - 5
  r <- if (under > 0) sqrt((p^2 * q^2 - 4) / under) else 1
  df1 <- p * q
  df2 <- (v - (p - q + 1) / 2) * r - (p * q - 2) / 2
  top <- max(p, q)
  row <- function(value, f, df1, df2) {
    if (df2 <= 0) f <- NA_real_
    list(value = value, f = f, df1 = df1, df2 = df2, p = pf(f, df1, df2, lower.tail = FALSE))
  }
  list(
    pillai = row(share, (2 * n + s + 1) / (2 * m + s + 1) * share / (s - share), s * (2 * m + s + 1), s * (2 * n + s + 1)),
    wilks = row(wilks, (wilks^(-1 / r) - 1) * df2 / df1, df1, df2),
    hotelling = row(total, 2 * (s * n + 1) * total / (s^2 * (2 * m + s + 1)), s * (2 * m + s + 1), 2 * (s * n + 1)),
    roy = row(roots[[1L]], roots[[1L]] * (v - top + q) / top, top, v - top + q)
  )
}

# Johansen's test (1980): every group keeps its own spreads and correlations, as in Welch's test of one result.
unequal_manova <- function(Y, at) {
  p <- ncol(Y)
  k <- max(at)
  n <- tabulate(at, k)
  means <- rowsum(Y, at) / n
  weights <- lapply(seq_len(k), function(i) tryCatch(n[[i]] * solve(var(Y[at == i, , drop = FALSE])), error = function(e) NULL))
  if (any(vapply(weights, is.null, TRUE))) return(NULL)
  whole <- Reduce(`+`, weights)
  middle <- solve(whole, Reduce(`+`, lapply(seq_len(k), function(i) weights[[i]] %*% means[i, ])))
  away <- lapply(seq_len(k), function(i) means[i, ] - middle)
  t <- sum(vapply(seq_len(k), function(i) sum(away[[i]] * (weights[[i]] %*% away[[i]])), 0))
  a <- sum(vapply(seq_len(k), function(i) {
    left <- diag(p) - solve(whole, weights[[i]])
    (sum(left * t(left)) + sum(diag(left))^2) / (n[[i]] - 1)
  }, 0)) / 2
  df1 <- p * (k - 1)
  df2 <- df1 * (df1 + 2) / (3 * a)
  f <- t / (df1 + 2 * a - 6 * a / (df1 + 2))
  list(f = f, df1 = df1, df2 = df2, p = pf(f, df1, df2, lower.tail = FALSE))
}

# Box's test that the spreads and correlations are the same in every group, with his approximation to F.
box_test <- function(Y, cell) {
  p <- ncol(Y)
  groups <- split(seq_len(nrow(Y)), cell)
  k <- length(groups)
  v <- lengths(groups) - 1
  if (any(v < p)) return(NULL)
  S <- lapply(groups, function(i) var(Y[i, , drop = FALSE]))
  size <- function(M) {
    d <- determinant(M)
    if (d$sign > 0) as.numeric(d$modulus) else -Inf
  }
  logs <- vapply(S, size, 0)
  if (any(vapply(S, function(M) qr(M, tol = 1e-10)$rank < p, TRUE)) || any(!is.finite(logs))) return(NULL)
  pooled <- Reduce(`+`, Map(`*`, S, v)) / sum(v)
  M <- sum(v) * size(pooled) - sum(v * logs)
  a <- (sum(1 / v) - 1 / sum(v)) * (2 * p^2 + 3 * p - 1) / (6 * (p + 1) * (k - 1))
  b <- (sum(1 / v^2) - 1 / sum(v)^2) * (p - 1) * (p + 2) / (6 * (k - 1))
  df1 <- p * (p + 1) * (k - 1) / 2
  df2 <- (df1 + 2) / abs(b - a^2)
  if (b > a^2) {
    f <- M * (1 - a - df1 / df2) / df1
  } else {
    reach <- df2 / (1 - a + 2 / df2)
    # Beyond the reach of the approximation the spreads differ as clearly as they can.
    f <- if (M < reach) df2 * M / (df1 * (reach - M)) else Inf
  }
  if (!is.finite(f)) return(NULL)
  list(m = M, f = f, df1 = df1, df2 = df2, p = pf(f, df1, df2, lower.tail = FALSE))
}

manova <- function(data) {
  vars <- opts$variables
  groups <- c(opts$group, opts$second)
  held <- opts$covariates
  data <- complete_rows(data[c(vars, groups, held)])
  if (nrow(data) < 3L) fail("too_few_rows")
  for (v in c(vars, held)) if (is_constant(data[[v]])) fail("constant_column", v)
  A <- read_groups(data[[groups[[1L]]]], groups[[1L]])
  B <- if (length(groups) > 1L) read_groups(data[[groups[[2L]]]], groups[[2L]])
  Y <- as.matrix(data[vars])
  N <- nrow(Y)
  p <- ncol(Y)
  # The tests do not depend on the units, and equal units keep them exact.
  Z <- scale(Y)
  dimnames(Z) <- list(NULL, vars)

  terms <- list()
  X <- matrix(1, N, 1L, dimnames = list(NULL, "constant"))
  add <- function(name, M) {
    terms[[name]] <<- ncol(X) + seq_len(ncol(M))
    X <<- cbind(X, M)
  }
  for (v in held) add(v, scale(matrix(data[[v]], dimnames = list(NULL, v))))
  add(A$key, A$codes[A$at, , drop = FALSE])
  cell <- A$at
  refs <- A$refs
  if (!is.null(B)) {
    counts <- table(factor(A$at, seq_along(A$levels)), factor(B$at, seq_along(B$levels)))
    if (any(counts == 0)) {
      gap <- which(counts == 0, arr.ind = TRUE)[1L, ]
      fail("empty_cell", paste(A$refs[[gap[[1L]]]], B$refs[[gap[[2L]]]], sep = "|"))
    }
    add(B$key, B$codes[B$at, , drop = FALSE])
    add(paste(A$key, B$key, sep = "|"), products(A$codes[A$at, , drop = FALSE], B$codes[B$at, , drop = FALSE]))
    cell <- (A$at - 1L) * length(B$levels) + B$at
    refs <- as.vector(t(outer(A$refs, B$refs, paste, sep = "|")))
  }
  people <- tabulate(cell, length(refs))
  if (any(people < 2L)) fail("group_too_small", refs[[which(people < 2L)[[1L]]]])
  if (any(people < 5)) note("tiny_groups") else if (any(people < 10)) note("small_groups")
  if (N - ncol(X) < p) fail("too_few_rows")
  # The groups come first, so that the column to leave out is the first held one that the ones before it already tell.
  own <- cbind(X[, !colnames(X) %in% held, drop = FALSE], X[, held, drop = FALSE])
  shape <- qr(own)
  if (shape$rank < ncol(own)) fail("overlapping_predictors", colnames(own)[[shape$pivot[[shape$rank + 1L]]]])
  XX <- solve(crossprod(X))
  coefficients <- XX %*% crossprod(X, Z)
  rest <- Z - X %*% coefficients
  E <- crossprod(rest)
  v <- N - ncol(X)
  for (j in seq_len(p)) if (E[j, j] <= 1e-20 * (N - 1)) fail("same_inside_groups", vars[[j]])
  alike <- cov2cor(E)
  shape <- qr(alike, tol = 1e-8)
  if (shape$rank < p) fail("results_overlap", vars[[shape$pivot[[shape$rank + 1L]]]])

  for (i in seq_along(refs)) for (j in seq_len(p)) {
    y <- Y[cell == i, j]
    put("manova_stats", paste(refs[[i]], vars[[j]], sep = "|"), n = length(y), mean = mean(y), sd = sd(y))
  }

  tested <- function(at, XX, B) {
    b <- B[at, , drop = FALSE]
    H <- crossprod(b, solve(XX[at, at, drop = FALSE], b))
    (H + t(H)) / 2
  }
  put_tests <- function(table, row, tests) for (name in names(tests)) {
    t <- tests[[name]]
    do.call(put, c(list(table, paste(row, name, sep = "|")), t, partial_eta2 = t$f * t$df1 / (t$f * t$df1 + t$df2)))
  }
  # One column of groups with nothing held constant: here there are tests that let every group have its own spread.
  alone <- is.null(B) && !length(held)
  for (term in names(terms)) {
    at <- terms[[term]]
    H <- tested(at, XX, coefficients)
    put_tests("manova_tests", term, manova_criteria(H, E, length(at), v))
    if (alone && min(people) >= WELCH_PEOPLE) {
      w <- unequal_manova(Z, A$at)
      if (!is.null(w) && w$df2 >= WELCH_DF * w$df1) do.call(put, c(list("manova_tests", paste(term, "welch", sep = "|")), w))
    }
  }
  for (term in names(terms)) {
    at <- terms[[term]]
    f <- diag(tested(at, XX, coefficients)) / length(at) / (diag(E) / v)
    value <- pf(f, length(at), v, lower.tail = FALSE)
    holm <- p.adjust(value, "holm")
    welch <- NULL
    if (alone) {
      own <- lapply(seq_len(p), function(j) {
        # A group without any spread in a result leaves Welch's test nothing to go by.
        if (any(rowsum(rest[, j]^2, cell) <= 1e-20 * N)) return(rep(NA_real_, 3L))
        w <- oneway.test(Z[, j] ~ factor(cell))
        c(w$statistic[[1L]], w$parameter[[2L]], w$p.value)
      })
      own <- do.call(rbind, own)
      # The correction counts every result, those with the usual test only by that one.
      both <- if (all(is.na(own[, 3L]))) rep(NA_real_, p) else p.adjust(ifelse(is.na(own[, 3L]), value, own[, 3L]), "holm")
      welch <- list(f_welch = own[, 1L], df2_welch = own[, 2L], p_welch = own[, 3L], p_welch_holm = both)
    }
    for (j in seq_len(p)) {
      ci <- partial_eta_ci(f[[j]], length(at), v)
      do.call(put, c(list("manova_follow", paste(term, vars[[j]], sep = "|"), f = f[[j]], df1 = length(at), df2 = v, p = value[[j]], p_holm = holm[[j]],
        partial_eta2 = f[[j]] * length(at) / (f[[j]] * length(at) + v), effect_low = ci[[1L]], effect_high = ci[[2L]]), lapply(welch, `[[`, j)))
    }
  }

  # What sets the groups apart: the mixes of the results that separate them best (discriminant functions).
  if (alone) {
    found <- manova_roots(tested(terms[[A$key]], XX, coefficients), E)
    s <- min(p, length(A$levels) - 1L)
    roots <- pmax(found$values[seq_len(s)], 0)
    within <- sqrt(diag(E) / v)
    mix <- backsolve(chol(E), found$vectors[, seq_len(s), drop = FALSE]) * sqrt(v)
    structure <- sweep(E / v, 1L, within, "/") %*% mix
    for (i in seq_len(s)) {
      row <- paste0("function", i)
      left <- sum(log1p(roots[i:s]))
      chi2 <- (N - 1 - (p + length(A$levels)) / 2) * left
      df <- (p - i + 1) * (length(A$levels) - i)
      put("manova_functions", row, eigenvalue = roots[[i]], percent = if (sum(roots) > 0) 100 * roots[[i]] / sum(roots) else NA_real_, canonical_r = sqrt(roots[[i]] / (1 + roots[[i]])),
        wilks = exp(-left), chi2 = chi2, df = df, p = pchisq(chi2, df, lower.tail = FALSE))
    }
    for (i in seq_len(s)) {
      row <- paste0("function", i)
      # The sign of a mix is free: its strongest result points up.
      way <- if (structure[which.max(abs(structure[, i])), i] < 0) -1 else 1
      for (j in seq_len(p)) put("manova_structure", paste(row, vars[[j]], sep = "|"), structure = way * structure[j, i], coefficient = way * mix[j, i] * within[[j]])
      score <- way * drop(Z %*% mix[, i])
      for (g in seq_along(A$levels)) put("manova_centroids", paste(row, A$refs[[g]], sep = "|"), centroid = mean(score[A$at == g]) - mean(score))
    }
  }

  # What the tests take for granted.
  uneven <- FALSE
  levene <- function(away) {
    a <- suppressWarnings(anova(lm(abs(away) ~ factor(cell))))
    c(a[["F value"]][[1L]], a$Df, a[["Pr(>F)"]][[1L]])
  }
  # Two people stand equally far from their middle, so groups of two say nothing about spread.
  if (max(people) > 2) for (j in seq_len(p)) {
    # Around the median the test is not misled by results that lean to one side, so that one decides.
    a <- levene(rest[, j])
    b <- levene(rest[, j] - ave(rest[, j], cell, FUN = median))
    if (!all(is.finite(c(a, b)))) next
    put("manova_levene", vars[[j]], f = a[[1L]], df1 = a[[2L]], df2 = a[[3L]], p = a[[4L]], f_median = b[[1L]], p_median = b[[4L]])
    uneven <- uneven || b[[4L]] < 0.05
  }
  box <- box_test(Z, cell)
  if (!is.null(box)) do.call(put, c(list("manova_box", "box"), box)) else note("box_left_out")
  if (uneven && max(people) > SAME_SIZE * min(people)) note("uneven_groups")
  far <- rowSums((rest %*% solve(E / v)) * rest)
  if (any(far > qchisq(0.999, p))) note("far_people", sum(far > qchisq(0.999, p)))
  close <- which(abs(alike) >= NEARLY_ONE & upper.tri(alike), arr.ind = TRUE)
  for (i in seq_len(nrow(close))) note("results_alike", paste(vars[close[i, ]], collapse = "|"))

  numbers <- setdiff(held, opts$categorical)
  for (h in numbers) if (hardly_shared(data[[h]], cell)) note("groups_apart", h)
  # One slope for everyone is what holding a column constant means. Is it the same in every group?
  G <- X[, unlist(terms[setdiff(names(terms), held)]), drop = FALSE]
  for (h in held) {
    M <- products(X[, h, drop = FALSE], G)
    wide <- cbind(X, M)
    left <- N - ncol(wide)
    if (left < p || qr(wide)$rank < ncol(wide)) next
    WW <- solve(crossprod(wide))
    b <- WW %*% crossprod(wide, Z)
    error <- crossprod(Z - wide %*% b)
    if (any(diag(error) <= 1e-20 * (N - 1)) || qr(cov2cor(error), tol = 1e-8)$rank < p) next
    t <- manova_criteria(tested(ncol(X) + seq_len(ncol(M)), WW, b), error, ncol(M), left)$pillai
    do.call(put, c(list("manova_slopes", h), t))
  }
}
