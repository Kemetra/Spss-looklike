# Thesis Studio: mediation whose strength changes with a moderator (conditional process analysis). Read by analyze_data.R after models.R.
#
# Hayes (2015), "An Index and Test of Linear Moderated Mediation": the equations are ordinary regressions with products,
# an indirect relationship is worked out at chosen values of the moderator, and the index is how much it changes with one
# more point of the moderator. Where both of its arrows change, it is no straight line in a quantity and has no single
# index, so its values at the highest and the lowest place are compared instead. Intervals come from the bootstrap.

# The slopes of one equation from cross-products of all the columns. NULL: this sample cannot tell them apart.
product_slopes <- function(S, use, to, held) {
  # A small group of a held factor can be missing from a sample.
  empty <- held[(diag(S) - S[1L, ]^2 / S[1L, 1L])[held] <= 1e-10 * diag(S)[held]]
  use <- setdiff(use, empty)
  R <- suppressWarnings(tryCatch(chol(S[use, use, drop = FALSE]), error = function(e) NULL))
  if (is.null(R) || any(diag(R)^2 < 1e-10 * diag(S)[use])) return(NULL)
  b <- numeric(ncol(S))
  b[use] <- backsolve(R, backsolve(R, S[use, to], transpose = TRUE))
  b
}

moderated_mediation <- function(data) {
  y <- opts$outcome
  x <- opts$focal
  w <- opts$moderator
  ms <- opts$mediators
  k <- length(ms)
  first <- "first" %in% opts$moderates
  last <- "last" %in% opts$moderates
  direct <- "direct" %in% opts$moderates
  data <- complete_rows(data[c(y, x, w, ms, opts$covariates)])
  if (nrow(data) < 3L) fail("too_few_rows")
  for (v in c(ms, y)) check_quantity(data[[v]], v)
  X <- code_focal(data)
  if (w %in% opts$categorical && length(unique(data[[w]])) > 2L) fail("two_categories_only", w)
  W <- code_column(data[[w]], w)
  C <- code_covariates(data)
  M <- as.matrix(data[ms])
  grouped <- two_values(data[[w]])

  # Only what stands in a product is measured from its mean. The indirect relationships stay the same.
  middle <- function(m, key) {
    if (two_values(m)) return(0)
    note("centred", key)
    mean(m)
  }
  if (first || direct) X <- X - middle(X, x)
  w_mid <- middle(W, w)
  W <- W - w_mid
  if (last) for (i in seq_len(k)) M[, i] <- M[, i] - middle(M[, i], ms[[i]])
  XW <- X * as.vector(W)
  colnames(XW) <- paste(colnames(X), colnames(W), sep = "|")
  MW <- M * as.vector(W)
  colnames(MW) <- paste(ms, colnames(W), sep = "|")
  none <- matrix(0, nrow(data), 0L)

  # Every equation, with a test of each product in it.
  equation <- function(to, value, design, products) {
    fit <- fit_ols(value, design)
    put_model(to, fit)
    put_coefficients(paste0("coefficients:", to), fit, beta = length(products) == 0L)
    for (term in names(products)) {
      test <- wald(fit, term)
      without <- lm(value ~ design[, colnames(design) != term, drop = FALSE])
      r2_without <- 1 - sum(residuals(without)^2) / sum((value - mean(value))^2)
      put("interaction", paste(products[[term]], w, to, sep = "|"), r2_change = fit$r2 - r2_without, f = test$f, df1 = test$df1, df2 = test$df2, p = test$p)
    }
    equations[[length(equations) + 1L]] <<- list(to = to, X = fit$X, y = fit$y)
    # A curve in what stands in a product can look like one.
    parts <- setdiff(colnames(design), c(names(products), colnames(C)))
    bends <- design[, parts[!vapply(parts, function(v) two_values(design[, v]), NA)], drop = FALSE]^2
    clear <- Filter(function(term) isTRUE(wald(fit, term)$p < 0.05), names(products))
    curves <- if (ncol(bends) > 0L) Filter(function(term) isTRUE(attempt(is_only_a_curve(value, design, term, bends))), clear)
    for (term in curves) note("curve_or_interaction", paste(to, products[[term]], w, sep = "|"))
    if (length(clear) > length(curves) && ends_too_soon(value)) note("end_of_scale", to)
    fit
  }
  equations <- list()
  of_x <- setNames(x, colnames(XW))
  for (i in seq_len(k)) equation(ms[[i]], data[[ms[[i]]]], cbind(X, if (first) cbind(W, XW), C), if (first) of_x)
  full <- equation(y, data[[y]], cbind(X, M, if (last || direct) W, if (direct) XW, if (last) MW, C),
    c(if (direct) of_x, if (last) setNames(ms, colnames(MW))))

  at <- moderator_places(data[[w]], w, grouped)
  places <- if (w %in% opts$categorical) as.numeric(at$values == max(at$values)) else at$values - w_mid
  shown <- function(i) if (grouped) NA_real_ else at$values[[i]]
  if (direct) {
    for (i in seq_along(places)) {
      e <- estimate(full, setNames(c(1, places[[i]]), c(colnames(X), colnames(XW))))
      put("conditional", at$rows[[i]], w_value = shown(i), b = e$b, se = e$se, t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high)
    }
  } else {
    e <- estimate(full, setNames(1, colnames(X)))
    size <- (if (two_values(X)) 1 else sd(X)) / sd(data[[y]])
    if (two_values(X)) note("partly_standardised", x)
    put("effects", "direct_effect", b = e$b, se = e$se, t = e$t, p = e$p, ci_low = e$ci_low, ci_high = e$ci_high, std_effect = e$b * size)
  }

  # The indirect relationships, for everybody and for each sample.
  # A product that no equation uses stays out: it can be the same for everybody.
  by_x <- first || direct
  Z <- cbind(1, C, X, W, if (by_x) XW, M, if (last) MW, data[[y]])
  held <- 1L + seq_len(ncol(C))
  xi <- ncol(C) + 2L
  wi <- xi + 1L
  xwi <- if (by_x) xi + 2L
  mi <- wi + by_x + seq_len(k)
  mwi <- if (last) mi + k
  yi <- ncol(Z)
  into_m <- c(1L, held, xi, if (first) c(wi, xwi))
  into_y <- c(1L, held, xi, mi, if (last || direct) wi, if (direct) xwi, if (last) mwi)
  spread <- c(1, apply(Z[, -1L, drop = FALSE], 2L, sd))
  worked_out <- function(S) {
    b <- product_slopes(S, into_y, yi, held)
    if (is.null(b)) return(NULL)
    b <- b * spread[[yi]] / spread
    found <- vector("list", k)
    for (i in seq_len(k)) {
      a <- product_slopes(S, into_m, mi[[i]], held)
      if (is.null(a)) return(NULL)
      a <- a * spread[[mi[[i]]]] / spread
      through <- (a[[xi]] + (if (first) a[[xwi]] else 0) * places) * (b[[mi[[i]]]] + (if (last) b[[mwi[[i]]]] else 0) * places)
      # One more point of the moderator, or one group against the other.
      change <- if (grouped || (first && last)) through[[length(places)]] - through[[1L]]
        else if (first) a[[xwi]] * b[[mi[[i]]]] else a[[xi]] * b[[mwi[[i]]]]
      found[[i]] <- c(through, change)
    }
    unlist(found)
  }
  value <- worked_out(crossprod(cbind(1, scale(Z[, -1L, drop = FALSE]))))
  if (is.null(value)) fail("overlapping_predictors", w)
  boot <- boot_products(Z, worked_out)
  # The samples that are left when others lose the few people of a combination all rest on the same few answers, so their
  # spread is far too small: with three people in a group, 30 of 100 tests find a change that is not there.
  if (boot$dropped > INSEPARABLE * boot$samples) fail(if (nrow(data) < 30L) "too_few_rows" else "no_interaction")
  each <- length(places) + 1L
  put_sampled <- function(table, row, j, ...) {
    ci <- boot_ends(boot$values[, j], value[[j]])
    put(table, row, ..., b = value[[j]], boot_se = sd(boot$values[, j]), boot_low = ci[[1L]], boot_high = ci[[2L]])
  }
  for (i in seq_len(k)) {
    for (j in seq_along(places)) put_sampled(paste0("conditional_indirect:", ms[[i]]), at$rows[[j]], (i - 1L) * each + j, w_value = shown(j))
  }
  # One arrow that changes has an index at any place. Two need a second place to be compared with.
  if (first && last && length(places) == 1L) {
    note("one_place", w)
  } else {
    for (i in seq_len(k)) {
      put_sampled(if (first && last && !grouped) "indirect_change" else "mediation_index", paste(x, ms[[i]], y, sep = "|"), i * each)
    }
  }

  note("boot_samples", boot$samples)
  note("boot_seed", BOOT_SEED)
  if (boot$dropped > 0L) note("boot_dropped", boot$dropped)
  warn_about_overlap(cbind(X, W, M, C))
  warn_about_sample(full)
  warn_about_arrows(equations)
}
