# Thesis Studio: a regression whose factors enter in steps, and relationships with other columns held
# constant. Read by analyze_data.R after models.R, which defines fit_ols() and wald().

blocks <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  step <- as.integer(opts$steps)
  data <- complete_rows(data[c(yv, xs)])
  if (nrow(data) < 3L) fail("too_few_rows")
  y <- data[[yv]]
  if (is_constant(y)) fail("constant_column", yv)
  if (two_values(y)) note("two_answers_only", yv)
  parts <- lapply(xs, function(v) code_column(data[[v]], v))
  before <- NULL
  X <- matrix(0, nrow(data), 0L)
  for (s in seq_len(max(step))) {
    new <- do.call(cbind, parts[step == s])
    X <- cbind(X, new)
    fit <- fit_ols(y, X)
    p <- ncol(X)
    row <- paste0("step", s)
    all <- wald(fit, colnames(X))
    # The people are the same in every step, so what a step adds is its own joint test.
    add <- wald(fit, colnames(new))
    put("block_steps", row, model_r = sqrt(fit$r2), r2 = fit$r2, adj_r2 = 1 - (1 - fit$r2) * (fit$n - 1) / fit$df,
      see = sqrt((1 - fit$r2) * sum((y - mean(y))^2) / fit$df), r2_added = fit$r2 - (if (is.null(before)) 0 else before),
      f_change = add$f, df1 = add$df1, df2 = add$df2, p_change = add$p)
    put("block_models", row, f = all$f, df1 = all$df1, df2 = all$df2, p = all$p)
    vif <- if (p > 1L) diag(solve(cor(X), tol = 1e-30)) else 1
    for (term in names(fit$b)) {
      e <- estimate(fit, setNames(1, term))
      column <- sub("=.*", "", term)
      put("block_coefficients", paste(c(row, if (column != term) column, term), collapse = "|"), b = e$b, se = e$se,
        beta = if (term == "constant") NA_real_ else e$b * sd(X[, term]) / sd(y),
        t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high, vif = if (term == "constant") NA_real_ else vif[[match(term, colnames(X))]])
    }
    before <- fit$r2
  }
  each_factor("block_shares", X, y, fit$b[-1L], fit$V[-1L, -1L, drop = FALSE], fit$df)
  warn_about_exact(fit$r2, opts$outcome)
  warn_about_sample(fit)
  warn_about_overlap(X)
  warn_about_spread(X, y)
  warn_about_bends(X, y)
}

partial <- function(data) {
  vars <- opts$variables
  held <- opts$covariates
  data <- complete_rows(data[c(vars, held)])
  n <- nrow(data)
  for (v in held) note("kept_alike", v)
  for (v in c(vars, held)) if (is_constant(data[[v]])) fail("constant_column", v)
  C <- code_covariates(data)
  X <- as.matrix(data[vars])
  if (opts$method == "spearman") {
    X <- apply(on_paper(X), 2L, rank)
    for (v in setdiff(held, opts$categorical)) C[, v] <- rank(on_paper(C[, v]))
  }
  q <- ncol(C)
  df <- n - 2 - q
  if (df < 2) fail("too_few_rows")
  D <- qr(cbind(1, scale(C)))
  if (D$rank < q + 1L) fail("overlapping_predictors", colnames(C)[[D$pivot[[D$rank + 1L]] - 1L]])
  E <- qr.resid(D, scale(X))
  gone <- colSums(E^2) <= 1e-12 * (n - 1)
  if (any(gone)) fail("explained_by_held", vars[[which(gone)[[1L]]]])
  pairs <- combn(length(vars), 2L, simplify = FALSE)
  test <- function(r, df) if (1 - abs(r) < 1e-12) 0 else 2 * pt(-abs(r) * sqrt(df / (1 - r^2)), df)
  rows <- lapply(pairs, function(i) {
    plain <- cor(X[, i[[1L]]], X[, i[[2L]]])
    r <- max(-1, min(1, cor(E[, i[[1L]]], E[, i[[2L]]])))
    # Bonett and Wright's standard error for ranks.
    se <- sqrt((if (opts$method == "pearson") 1 else 1 + r^2 / 2) / (df - 1))
    ci <- if (1 - abs(r) < 1e-12) c(NA_real_, NA_real_) else tanh(atanh(r) + c(-1, 1) * qnorm(ENDS[[2L]]) * se)
    list(ref = paste(vars[i], collapse = "|"), plain = plain, p_plain = test(plain, n - 2), r = r, ci = ci, p = test(r, df))
  })
  holm <- p.adjust(vapply(rows, function(s) s$p, 0), "holm")
  for (i in seq_along(rows)) {
    s <- rows[[i]]
    cells <- list("partial_pairs", s$ref, r_plain = s$plain, p_plain = s$p_plain, r_partial = s$r, ci_low = s$ci[[1L]], ci_high = s$ci[[2L]], df = df, p = s$p)
    if (length(rows) > 1L) cells$p_holm <- holm[[i]]
    do.call(put, cells)
  }
}
