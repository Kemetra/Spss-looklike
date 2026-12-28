# Thesis Studio: the averages of groups made by two columns, or of one column while other columns are
# held constant (two-way ANOVA and ANCOVA). Read by analyze_data.R after models.R, which defines
# fit_ols(), wald() and estimate().
#
# One regression with effect-coded groups (each group against the average of the groups), so the test
# of a term is the Type III test that SPSS prints, also when the groups have different sizes.

MAX_CELL_GROUPS <- 10L

# One row for each group: 1 for its own column, -1 for the last group in every column.
effect_codes <- function(k) rbind(diag(k - 1L), -1)

read_groups <- function(x, key) {
  if (is_constant(x)) fail("need_two_groups", key)
  levels <- sort(unique(x))
  if (length(levels) > MAX_CELL_GROUPS) fail("too_many_cell_groups", key)
  codes <- effect_codes(length(levels))
  colnames(codes) <- sprintf("%s#%d", key, seq_len(ncol(codes)))
  list(key = key, levels = levels, at = match(x, levels), codes = codes, refs = vapply(levels, function(l) level_ref(key, l), ""))
}

# The products of the columns of two matrices, row by row.
products <- function(A, B) {
  out <- do.call(cbind, lapply(seq_len(ncol(A)), function(i) A[, i] * B))
  colnames(out) <- as.vector(t(outer(colnames(A), colnames(B), paste, sep = "*")))
  out
}

# Do two groups hardly share any values of x? Of the people in both, the share between the two middle parts (5% to
# 95%). It is .4 where the averages lie about 1.75 standard deviations apart.
HARDLY_ANYONE <- 0.4
hardly_shared <- function(x, group) {
  parts <- Filter(function(g) length(g) >= 5L, split(x, group))
  if (length(parts) < 2L) return(FALSE)
  any(combn(length(parts), 2L, function(two) {
    ends <- vapply(parts[two], quantile, c(0, 0), c(0.05, 0.95), type = 6, names = FALSE)
    both <- unlist(parts[two])
    mean(both >= max(ends[1L, ]) & both <= min(ends[2L, ])) < HARDLY_ANYONE
  }))
}

factorial_groups <- function(data) {
  yv <- opts$outcome
  groups <- c(opts$group, opts$second)
  held <- opts$covariates
  data <- complete_rows(data[c(yv, groups, held)])
  if (nrow(data) < 3L) fail("too_few_rows")
  y <- data[[yv]]
  if (is_constant(y)) fail("constant_column", yv)
  for (v in held) if (is_constant(data[[v]])) fail("constant_column", v)
  A <- read_groups(data[[groups[[1L]]]], groups[[1L]])
  B <- if (length(groups) > 1L) read_groups(data[[groups[[2L]]]], groups[[2L]])
  n <- length(y)
  terms <- list()
  X <- matrix(0, n, 0L)
  add <- function(name, M) {
    terms[[name]] <<- colnames(M)
    X <<- cbind(X, M)
  }
  for (v in held) add(v, matrix(data[[v]], dimnames = list(NULL, v)))
  add(A$key, A$codes[A$at, , drop = FALSE])
  both <- NULL
  if (!is.null(B)) {
    counts <- table(factor(A$at, seq_along(A$levels)), factor(B$at, seq_along(B$levels)))
    if (any(counts == 0)) {
      gap <- which(counts == 0, arr.ind = TRUE)[1L, ]
      fail("empty_cell", paste(A$refs[[gap[[1L]]]], B$refs[[gap[[2L]]]], sep = "|"))
    }
    add(B$key, B$codes[B$at, , drop = FALSE])
    both <- paste(A$key, B$key, sep = "|")
    add(both, products(A$codes[A$at, , drop = FALSE], B$codes[B$at, , drop = FALSE]))
  }

  describe <- function(row, s) put("cell_stats", row, n = sum(s), mean = mean(y[s]), sd = if (sum(s) > 1L) sd(y[s]) else NA_real_)
  if (is.null(B)) {
    for (i in seq_along(A$levels)) describe(A$refs[[i]], A$at == i)
    cell <- A$at
  } else {
    for (i in seq_along(A$levels)) for (j in seq_along(B$levels)) describe(paste(A$refs[[i]], B$refs[[j]], sep = "|"), A$at == i & B$at == j)
    for (i in seq_along(A$levels)) describe(A$refs[[i]], A$at == i)
    for (j in seq_along(B$levels)) describe(B$refs[[j]], B$at == j)
    cell <- (A$at - 1L) * length(B$levels) + B$at
  }
  describe("total", rep(TRUE, n))
  smallest <- min(tabulate(cell)[unique(cell)])
  if (smallest < 5) note("tiny_groups") else if (smallest < 10) note("small_groups")

  fit <- fit_ols(y, X)
  robust <- identical(opts$errors, "hc3")
  e <- y - drop(cbind(1, X) %*% fit$b)
  mse <- sum(e^2) / fit$df
  ss_total <- sum((y - mean(y))^2)
  put_test <- function(row, t) {
    ss <- if (robust) NA_real_ else t$f * t$df1 * mse
    ci <- if (robust) c(NA_real_, NA_real_) else partial_eta_ci(t$f, t$df1, fit$df)
    put("between_effects", row, ss = ss, df = t$df1, ms = ss / t$df1, f = t$f, p = t$p,
      partial_eta2 = if (robust) NA_real_ else t$f * t$df1 / (t$f * t$df1 + fit$df), effect_low = ci[[1L]], effect_high = ci[[2L]])
  }
  put_test("corrected_model", wald(fit, colnames(X)))
  put_test("intercept", wald(fit, "constant"))
  for (term in names(terms)) put_test(term, wald(fit, terms[[term]]))
  blank <- function(row, ss, df, ms) put("between_effects", row, ss = ss, df = df, ms = ms, f = NA_real_, p = NA_real_, partial_eta2 = NA_real_, effect_low = NA_real_, effect_high = NA_real_)
  blank("error", sum(e^2), fit$df, mse)
  blank("raw_total", sum(y^2), n, NA_real_)
  blank("corrected_total", ss_total, n - 1L, NA_real_)
  put("factorial_fit", "model", r2 = fit$r2, adj_r2 = 1 - (1 - fit$r2) * (n - 1) / fit$df)

  spread <- suppressWarnings(anova(lm(abs(e) ~ factor(cell))))
  if (min(tabulate(cell)[unique(cell)]) > 1L && is.finite(spread[["F value"]][[1L]])) {
    put("factorial_levene", "levene", f = spread[["F value"]][[1L]], df1 = spread$Df[[1L]], df2 = spread$Df[[2L]], p = spread[["Pr(>F)"]][[1L]])
  }

  # A mean of the model: the columns held constant stay at their average, and a group that is not
  # named counts as the plain average of its groups.
  middle <- c(constant = 1, if (length(held)) colMeans(data[held]))
  mean_of <- function(i = NULL, j = NULL) {
    w <- middle
    a <- if (!is.null(i)) A$codes[i, ]
    b <- if (!is.null(j)) B$codes[j, ]
    if (!is.null(a)) w <- c(w, setNames(a, colnames(A$codes)))
    if (!is.null(b)) w <- c(w, setNames(b, colnames(B$codes)))
    if (!is.null(a) && !is.null(b)) w <- c(w, setNames(as.vector(outer(b, a)), terms[[both]]))
    out <- setNames(numeric(length(fit$b)), names(fit$b))
    out[names(w)] <- w
    out
  }
  put_mean <- function(row, w) {
    s <- estimate(fit, w)
    put("adjusted_means", row, mean = s$b, se = s$se, ci_low = s$ci_low, ci_high = s$ci_high)
  }
  # SPSS writes this under its table: the adjusted averages belong to these values.
  for (v in setdiff(held, opts$categorical)) note("held_at", paste(v, level_ref(v, mean(data[[v]])), sep = "|"))
  for (i in seq_along(A$levels)) put_mean(A$refs[[i]], mean_of(i))
  for (j in seq_along(B$levels)) put_mean(B$refs[[j]], mean_of(NULL, j))
  if (!is.null(B)) for (i in seq_along(A$levels)) for (j in seq_along(B$levels)) put_mean(paste(A$refs[[i]], B$refs[[j]], sep = "|"), mean_of(i, j))

  put_pairs <- function(G, w) {
    pairs <- combn(length(G$levels), 2L, simplify = FALSE)
    tests <- lapply(pairs, function(q) estimate(fit, w(q[[1L]]) - w(q[[2L]])))
    p <- vapply(tests, function(s) s$p, 0)
    holm <- p.adjust(p, "holm")
    bonferroni <- p.adjust(p, "bonferroni")
    for (i in seq_along(pairs)) {
      s <- tests[[i]]
      cells <- list("adjusted_pairs", paste(G$refs[[pairs[[i]][[1L]]]], G$refs[[pairs[[i]][[2L]]]], sep = "|"), diff = s$b, se_diff = s$se, p = s$p)
      if (length(A$levels) > 2L || length(B$levels) > 2L) cells <- c(cells, p_holm = holm[[i]], p_bonferroni = bonferroni[[i]])
      do.call(put, c(cells, ci_low = s$ci_low, ci_high = s$ci_high))
    }
  }
  put_pairs(A, function(i) mean_of(i))
  if (!is.null(B)) {
    put_pairs(B, function(j) mean_of(NULL, j))
    # Does one column matter inside each group of the other? This reads an interaction.
    simple <- list()
    inside <- function(row, W) {
      b <- drop(W %*% fit$b)
      f <- sum(b * solve(W %*% fit$V %*% t(W), b, tol = 1e-30)) / nrow(W)
      simple[[length(simple) + 1L]] <<- list("simple_effects", row, f = f, df1 = nrow(W), df2 = fit$df, p = pf(f, nrow(W), fit$df, lower.tail = FALSE))
    }
    last_a <- length(A$levels)
    last_b <- length(B$levels)
    for (j in seq_len(last_b)) inside(paste(A$key, B$refs[[j]], sep = "|"), do.call(rbind, lapply(seq_len(last_a - 1L), function(i) mean_of(i, j) - mean_of(last_a, j))))
    for (i in seq_len(last_a)) inside(paste(B$key, A$refs[[i]], sep = "|"), do.call(rbind, lapply(seq_len(last_b - 1L), function(j) mean_of(i, j) - mean_of(i, last_b))))
    holm <- p.adjust(vapply(simple, function(s) s$p, 0), "holm")
    for (i in seq_along(simple)) do.call(put, c(simple[[i]], p_holm = holm[[i]]))
  }

  # Averages at the same value of a held column are a guess where hardly anyone of both groups has such a value.
  for (v in setdiff(held, opts$categorical)) if (hardly_shared(data[[v]], cell)) note("groups_apart", v)

  # Holding a column constant means one slope for everyone. Is it the same in every group?
  if (length(held)) {
    G <- X[, setdiff(colnames(X), held), drop = FALSE]
    if (n > ncol(X) + ncol(G) + 1L) {
      for (v in held) {
        M <- products(matrix(data[[v]] - mean(data[[v]]), dimnames = list(NULL, v)), G)
        wide <- cbind(X, M)
        if (qr(scale(wide))$rank < ncol(wide)) next
        t <- wald(fit_ols(y, wide), colnames(M))
        put("slopes_check", v, f = t$f, df1 = t$df1, df2 = t$df2, p = t$p)
      }
    }
  }
}
