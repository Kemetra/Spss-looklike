# Thesis Studio: results for a population when some of its groups are over- or under-represented in
# the sample. Read by analyze_data.R after models.R.
#
# Weights come from a column, or from shares of the population that the person knows (raking, which
# is iterative proportional fitting; Deming and Stephan, 1940). Standard errors follow the
# linearisation of survey statistics (Binder, 1983) with replacement, one stage, no strata, and take
# the weights as given.

MOST_ROUNDS <- 2000L

# Multiplies the weights until every column has the shares of the population at once.
rake <- function(columns, shares) {
  w <- rep(1, length(columns[[1L]]))
  for (i in seq_len(MOST_ROUNDS)) {
    for (j in seq_along(columns)) {
      now <- drop(rowsum(w, columns[[j]])) / sum(w)
      w <- w * (shares[[j]] / now)[columns[[j]]]
    }
    off <- max(vapply(seq_along(columns), function(j) max(abs(drop(rowsum(w, columns[[j]])) / sum(w) - shares[[j]])), 0))
    if (off < 1e-12) return(w / mean(w))
  }
  NULL
}

# The spread of a total of contributions, one from each person of the whole sample.
spread_of <- function(Z) {
  n <- nrow(Z)
  crossprod(sweep(Z, 2L, colMeans(Z))) * n / (n - 1)
}

# People without the answer stay in the sample and contribute nothing.
weighted_mean <- function(x, w) {
  known <- !is.na(x)
  W <- sum(w[known])
  m <- sum(w[known] * x[known]) / W
  z <- ifelse(known, w * (x - m) / W, 0)
  list(mean = m, se = sqrt(drop(spread_of(cbind(z)))), z = z)
}

weighted <- function(data) {
  raked <- opts$rake
  gv <- opts$group
  # The groups are compared on averages only.
  if (!is.null(gv)) for (v in opts$category) note("group_not_used", v)
  if (length(opts$numeric) == 0L) gv <- NULL
  every <- unique(c(raked, opts$weight, gv, opts$numeric, opts$category))
  data <- data[every]
  known <- stats::complete.cases(data[c(raked, opts$weight, gv)])
  if (!all(known)) note("excluded_rows", sum(!known))
  put("_n", "used", value = sum(known))
  data <- data[known, , drop = FALSE]
  n <- nrow(data)
  if (n < 3L) fail("too_few_rows")

  if (length(raked) > 0L) {
    codes <- lapply(raked, function(v) as.numeric(opts[[paste0("codes_", v)]]))
    shares <- lapply(raked, function(v) {
      s <- as.numeric(opts[[paste0("shares_", v)]])
      s / sum(s)
    })
    columns <- list()
    for (j in seq_along(raked)) {
      v <- raked[[j]]
      place <- match(data[[v]], codes[[j]])
      if (anyNA(place)) fail("share_missing", level_ref(v, data[[v]][is.na(place)][[1L]]))
      absent <- setdiff(seq_along(codes[[j]]), place)
      if (length(absent) > 0L) fail("group_not_in_sample", level_ref(v, codes[[j]][[absent[[1L]]]]))
      columns[[j]] <- place
    }
    w <- rake(columns, shares)
    if (is.null(w)) fail("no_weights")
    for (j in seq_along(raked)) for (l in seq_along(codes[[j]])) {
      its <- columns[[j]] == l
      put("weight_shares", paste(raked[[j]], level_ref(raked[[j]], codes[[j]][[l]]), sep = "|"), n = sum(its), sample_percent = 100 * mean(its),
        population_percent = 100 * shares[[j]][[l]], person_weight = mean(w[its]))
    }
  } else {
    w <- data[[opts$weight]]
    if (any(w < 0) || all(w == 0)) fail("weight_not_positive", opts$weight)
    # Survey files give zero to people who should not count.
    if (any(w == 0)) {
      note("zero_weights", sum(w == 0))
      data <- data[w > 0, , drop = FALSE]
      w <- w[w > 0]
      n <- length(w)
      if (n < 3L) fail("too_few_rows")
    }
    w <- w / mean(w)
  }
  effect <- n * sum(w^2) / sum(w)^2
  put("weight_summary", "weights", n = n, lightest = min(w), heaviest = max(w), design_effect = effect, effective_n = n / effect)
  if (max(w) > 5) note("heavy_weights", signif(max(w), 2L))

  enough <- function(v, x) {
    if (sum(!is.na(x)) < 2L) fail("no_values", v)
    if (is_constant(x[!is.na(x)])) fail("constant_column", v)
  }
  smallest <- Inf
  for (v in opts$numeric) {
    x <- data[[v]]
    enough(v, x)
    half <- qt(ENDS[[2L]], sum(!is.na(x)) - 1)
    m <- weighted_mean(x, w)
    put("weighted_means", v, n = sum(!is.na(x)), plain_mean = mean(x, na.rm = TRUE), weighted_mean = m$mean, se = m$se,
      ci_low = m$mean - half * m$se, ci_high = m$mean + half * m$se)
    if (!is.null(gv)) {
      weighted_groups(v, x, data[[gv]], w)
      smallest <- min(smallest, table(data[[gv]][!is.na(x)]))
    }
  }
  if (smallest < 5) note("tiny_groups") else if (smallest < 10) note("small_groups")
  for (v in opts$category) {
    x <- data[[v]]
    enough(v, x)
    levels <- sort(unique(x[!is.na(x)]))
    if (length(levels) > 20L) fail("too_many_groups", v)
    half <- qt(ENDS[[2L]], sum(!is.na(x)) - 1)
    for (l in levels) {
      p <- weighted_mean(as.numeric(x == l), w)
      # On the scale of the logit, so that the interval stays between 0 and 100.
      ends <- plogis(qlogis(p$mean) + c(-1, 1) * half * p$se / (p$mean * (1 - p$mean)))
      put(paste0("weighted_shares:", v), level_ref(v, l), n = sum(x == l, na.rm = TRUE), sample_percent = 100 * mean(x == l, na.rm = TRUE),
        weighted_percent = 100 * p$mean, se_percent = 100 * p$se, low_percent = 100 * ends[[1L]], high_percent = 100 * ends[[2L]])
    }
  }
}

# The weighted averages of the groups of one column, and whether they differ.
weighted_groups <- function(v, x, g, w) {
  n <- length(x)
  levels <- sort(unique(g))
  k <- length(levels)
  if (k < 2L) fail("need_two_groups", opts$group)
  if (k > 20L) fail("too_many_groups", opts$group)
  refs <- vapply(levels, function(l) level_ref(opts$group, l), "")
  each <- lapply(seq_len(k), function(i) {
    its <- ifelse(g == levels[[i]], x, NA_real_)
    if (sum(!is.na(its)) < 2L) fail("group_too_small", refs[[i]])
    weighted_mean(its, w)
  })
  m <- vapply(each, function(e) e$mean, 0)
  V <- spread_of(vapply(each, function(e) e$z, numeric(n)))
  df <- sum(!is.na(x)) - k
  half <- qt(ENDS[[2L]], df)
  for (i in seq_len(k)) {
    here <- g == levels[[i]] & !is.na(x)
    se <- sqrt(V[i, i])
    put("weighted_groups", paste(v, refs[[i]], sep = "|"), n = sum(here), plain_mean = mean(x[here]), weighted_mean = m[[i]], se = se,
      ci_low = m[[i]] - half * se, ci_high = m[[i]] + half * se)
  }
  C <- cbind(1, -diag(k - 1L))
  gap <- drop(C %*% m)
  f <- tryCatch(sum(gap * solve(C %*% V %*% t(C), gap)) / (k - 1), error = function(e) NA_real_)
  put("weighted_tests", v, f = f, df1 = k - 1L, df2 = df, p = pf(f, k - 1L, df, lower.tail = FALSE))
  pairs <- utils::combn(k, 2L)
  diff <- m[pairs[1L, ]] - m[pairs[2L, ]]
  se <- sqrt(apply(pairs, 2L, function(q) V[q[[1L]], q[[1L]]] + V[q[[2L]], q[[2L]]] - 2 * V[q[[1L]], q[[2L]]]))
  p <- 2 * pt(abs(diff / se), df, lower.tail = FALSE)
  holm <- p.adjust(p, "holm")
  for (i in seq_len(ncol(pairs))) {
    cells <- list("weighted_gaps", paste(v, refs[[pairs[1L, i]]], refs[[pairs[2L, i]]], sep = "|"), diff = diff[[i]], se_diff = se[[i]],
      ci_low = diff[[i]] - half * se[[i]], ci_high = diff[[i]] + half * se[[i]], p = p[[i]])
    if (k > 2L) cells$p_holm <- holm[[i]]
    do.call(put, cells)
  }
}
