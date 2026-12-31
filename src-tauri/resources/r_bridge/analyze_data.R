# Thesis Studio: the analyses behind "Analyse my data".
#
# Contract with src-tauri/crates/core/src/data_analysis.rs:
#   - Runs as: Rscript --vanilla analyze_data.R <mode> [key=value ...], inside a temporary folder.
#   - Reads data.csv: numbers only, columns named V1..Vn. Real names and texts never reach R.
#   - Writes result.csv: table,row,col,value. Row and column names are either words that the
#     screen translates, or references to the data: "V3", "V3=2", "V3=2|V3=1".
#   - A problem the person can fix is reported as fail(code, reference), never as an R message.
#   - Uses only packages that ship with R. No eval(parse()), no installs. The only program it
#     starts is R itself, to share long work (share.R).

args <- commandArgs(trailingOnly = TRUE)
mode <- args[[1L]]
opts <- list()
for (a in args[-1L]) {
  # The value may hold an equals sign of its own, as in focal=V3=2.
  opts[[sub("=.*", "", a)]] <- strsplit(sub("^[^=]*=", "", a), ",", fixed = TRUE)[[1L]]
}

# How sure an interval is meant to be, and to how many sides a test looks. A test to one side goes with
# the interval that leaves its 5% on each side, as in SmartPLS: 90% instead of 95%.
SIDES <- if (is.null(opts[["one_sided"]])) 2L else 1L
ENDS <- if (is.null(opts[["ci_level"]]) && SIDES == 2L) c(0.025, 0.975) else {
  outside <- 1 - if (is.null(opts[["ci_level"]])) 0.95 else as.numeric(opts[["ci_level"]])
  c(outside / SIDES, 1 - outside / SIDES)
}
LEVEL <- if (is.null(opts[["ci_level"]]) && SIDES == 2L) 0.95 else ENDS[[2L]] - ENDS[[1L]]

out <- list()
# The dots stop a statistic such as t = ... from partially matching an argument name.
put <- function(.table, .row, ...) {
  cells <- list(...)
  for (col in names(cells)) {
    value <- cells[[col]]
    text <- if (length(value) != 1L || is.na(value)) "" else if (is.character(value)) value
            else if (is.infinite(value)) (if (value > 0) "Inf" else "-Inf")
            else sprintf("%.17g", value)
    out[[length(out) + 1L]] <<- c(.table, .row, col, text)
  }
}
note <- function(code, ref = "") put("_note", code, value = as.character(ref))
write_result <- function() {
  m <- do.call(rbind, out)
  colnames(m) <- c("table", "row", "col", "value")
  write.csv(m, "result.csv", row.names = FALSE, fileEncoding = "UTF-8")
}
fail <- function(code, ref = "") {
  out <<- list()
  put("_error", code, value = as.character(ref))
  write_result()
  quit(save = "no", status = 0L)
}

# Also true for differences beyond the 10th digit, where results would silently lose accuracy
# (NIST SmLs07 to SmLs09).
is_constant <- function(x) length(x) == 0L || diff(range(x)) <= 1e-10 * max(abs(x))
# The share of the differences below which only rounding error is left.
ROUNDING_ONLY <- 1e-20
# One at a time and never as 1e+05, so that a code is always written in the same way.
level_text <- function(levels) vapply(levels, format, "", digits = 15, scientific = FALSE, USE.NAMES = FALSE)
level_ref <- function(key, level) sprintf("%s=%s", key, level_text(level))

# Skewness and kurtosis as SPSS and Excel print them.
skewness_of <- function(x) {
  n <- length(x)
  if (n > 2L) n / ((n - 1) * (n - 2)) * sum(((x - mean(x)) / sd(x))^3) else NA_real_
}
kurtosis_of <- function(x) {
  n <- length(x)
  if (n < 4L) return(NA_real_)
  n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * sum(((x - mean(x)) / sd(x))^4) - 3 * (n - 1)^2 / ((n - 2) * (n - 3))
}

# Mauchly's test that the differences between the times are spread equally.
put_mauchly <- function(S, df, d, table = "mixed_mauchly") {
  w <- det(S) / (sum(diag(S)) / d)^d
  if (!is.finite(w) || w <= 0 || df < d) return(invisible())
  f <- 1 - (2 * d^2 + d + 2) / (6 * d * df)
  chi2 <- -df * f * log(w)
  dfs <- d * (d + 1) / 2 - 1
  w2 <- (d + 2) * (d - 1) * (d - 2) * (2 * d^3 + 6 * d^2 + 3 * d + 2) / (288 * (df * d * f)^2)
  p <- pchisq(chi2, dfs, lower.tail = FALSE)
  put(table, "mauchly", mauchly_w = w, chi2 = chi2, df = dfs, p = min(1, p + w2 * (pchisq(chi2, dfs + 4, lower.tail = FALSE) - p)))
}

# Rows with a missing value in any chosen column are left out, as SPSS does by default.
complete_rows <- function(data) {
  keep <- stats::complete.cases(data)
  if (!all(keep)) note("excluded_rows", sum(!keep))
  put("_n", "used", value = sum(keep))
  data[keep, , drop = FALSE]
}

# More missing answers than this in one column, and their mean says little: SmartPLS advises against it from 5%.
MANY_FILLED <- 0.05
# The same, unless the person asked for the mean of a column in the place of its missing answers, as SPSS
# and SmartPLS offer. Groups and categories have no mean, and who answered nothing stays out.
complete_or_means <- function(data, held = character()) {
  if (is.null(opts$fill_means)) return(complete_rows(data))
  asked <- setdiff(names(data), held)
  keep <- rowSums(!is.na(data[asked])) > 0 & stats::complete.cases(data[held])
  data[!keep, ] <- NA
  gaps <- colSums(is.na(data[keep, asked, drop = FALSE]))
  if (sum(gaps) > 0) {
    note("means_filled", sum(gaps))
    if (max(gaps) > MANY_FILLED * sum(keep)) note("many_filled", asked[[which.max(gaps)]])
  }
  for (v in asked) data[[v]][keep & is.na(data[[v]])] <- mean(data[[v]], na.rm = TRUE)
  complete_rows(data)
}

# The answers as people gave them: a mean among them would hide that there are only two.
as_answered <- function(y, given) if (is.null(opts$fill_means)) y else given[!is.na(given)]

# How many people mention each thing in their written answers. One person can mention several.
theme_counts <- function(data) {
  question <- sub("^T([0-9]+)x[0-9]+", "V\\1", opts$themes)
  for (q in unique(question)) {
    keys <- opts$themes[question == q]
    X <- as.matrix(data[keys])
    X <- X[stats::complete.cases(X), , drop = FALSE]
    if (nrow(X) == 0L) fail("no_values", keys[[1L]])
    said <- colSums(X)
    for (i in order(-said)) {
      put(paste0("theme_counts:", q), keys[[i]], n = said[[i]], percent = 100 * said[[i]] / nrow(X))
    }
    none <- sum(rowSums(X) == 0)
    put(paste0("theme_counts:", q), "no_theme", n = none, percent = 100 * none / nrow(X))
    put(paste0("theme_counts:", q), "answers_read", n = nrow(X), percent = 100)
  }
}

# The significance of Kolmogorov and Smirnov's distance when the mean and the spread come from the same
# people: the formula of Dallal and Wilkinson (1986) up to .1. Above that SPSS reads it between the
# published limits of Lilliefors (1967) and prints .200 for everything larger, and so does this.
LILLIEFORS_PEOPLE <- c(5:20, 25, 30, 40, 100, 400, 900)
LILLIEFORS_20 <- c(289, 269, 252, 239, 227, 217, 208, 200, 193, 187, 181, 176, 171, 167, 163, 159, 143, 131, 115, 74, 37, 25) / 1000
LILLIEFORS_15 <- c(303, 281, 264, 250, 238, 228, 218, 210, 202, 196, 190, 184, 179, 175, 170, 166, 150, 138, 120, 77, 39, 26) / 1000
lilliefors_p <- function(d, n) {
  if (n < 5L) return(NA_real_)
  if (n > 100) d <- d * (n / 100)^0.49
  m <- min(n, 100)
  a <- -7.01256 * (m + 2.78019)
  b <- 2.99587 * sqrt(m + 2.78019)
  c <- -0.122119 + 0.974598 / sqrt(m) + 1.67997 / m
  at_10 <- (-b - sqrt(b^2 - 4 * a * (c + log(10)))) / (2 * a)
  if (d >= at_10) return(exp(a * d^2 + b * d + c))
  limit <- function(values, beyond) if (n > 900) beyond / sqrt(n) else approx(LILLIEFORS_PEOPLE, values, n)$y
  back <- if (n > 100) (n / 100)^0.49 else 1
  approx(c(limit(LILLIEFORS_20, 0.736), limit(LILLIEFORS_15, 0.768), at_10 / back), c(0.2, 0.15, 0.1), d / back, yleft = 0.2, yright = 0.1)$y
}

# How far the answers are from the shape of a normal curve: skewness and excess kurtosis with their
# standard errors, and the two tests that SPSS prints beside them.
shape_of <- function(x, v) {
  n <- length(x)
  if (n < 4L || is_constant(x)) return(note("no_shape", v))
  se_skew <- sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3)))
  put("shape", v, skewness = skewness_of(x), se_skewness = se_skew, kurtosis = kurtosis_of(x),
    se_kurtosis = 2 * se_skew * sqrt((n^2 - 1) / ((n - 3) * (n + 5))))
  z <- sort((x - mean(x)) / sd(x))
  d <- max(seq_len(n) / n - pnorm(z), pnorm(z) - (seq_len(n) - 1) / n)
  # R has the second test up to 5,000 people.
  w <- if (n <= 5000L) shapiro.test(x) else NULL
  put("normality", v, ks = d, ks_p = lilliefors_p(d, n), shapiro = if (is.null(w)) NA_real_ else w$statistic[[1L]],
    shapiro_p = if (is.null(w)) NA_real_ else w$p.value, n = n)
}

descriptives <- function(data) {
  put("_n", "used", value = nrow(data))
  if (length(opts$themes) > 0L) theme_counts(data)
  # Their table above already has the counts.
  opts$categorical <- setdiff(opts$categorical, opts$themes)
  for (v in opts$numeric) {
    x <- data[[v]][!is.na(data[[v]])]
    if (length(x) == 0L) fail("no_values", v)
    put("descriptives", v,
      n = length(x), missing = nrow(data) - length(x), mean = mean(x), sd = sd(x),
      min = min(x), q1 = quantile(x, 0.25, type = 6)[[1L]], median = median(x),
      q3 = quantile(x, 0.75, type = 6)[[1L]], max = max(x)
    )
  }
  if (!is.null(opts$shape)) for (v in opts$numeric) shape_of(data[[v]][!is.na(data[[v]])], v)
  for (v in opts$categorical) {
    x <- data[[v]]
    if (all(is.na(x))) fail("no_values", v)
    table_id <- paste0("frequencies:", v)
    valid <- sum(!is.na(x))
    do.call(put, c(list("statistics", "valid"), stats::setNames(list(valid), v)))
    do.call(put, c(list("statistics", "missing"), stats::setNames(list(length(x) - valid), v)))
    seen <- 0
    for (level in sort(unique(x[!is.na(x)]))) {
      n <- sum(x == level, na.rm = TRUE)
      seen <- seen + n
      put(table_id, level_ref(v, level),
        n = n, percent = 100 * n / length(x), valid_percent = 100 * n / valid,
        cum_percent = 100 * seen / valid
      )
    }
    if (anyNA(x)) {
      put(table_id, "valid_total", n = valid, percent = 100 * valid / length(x), valid_percent = 100)
      put(table_id, "missing", n = sum(is.na(x)), percent = 100 * sum(is.na(x)) / length(x), valid_percent = NA_real_)
    }
    put(table_id, "total", n = length(x), percent = 100, valid_percent = if (anyNA(x)) NA_real_ else 100)
  }
}

compare_groups <- function(data) {
  yv <- opts$outcome
  gv <- opts$group
  data <- complete_rows(data[c(yv, gv)])
  y <- data[[yv]]
  levels <- sort(unique(data[[gv]]))
  k <- length(levels)
  if (k < 2L) fail("need_two_groups", gv)
  if (k > 20L) fail("too_many_groups", gv)
  if (SIDES == 1L && k > 2L) fail("one_side_needs_two", gv)
  g <- factor(data[[gv]], levels = levels)
  refs <- vapply(levels, function(l) level_ref(gv, l), "")
  n <- as.numeric(tapply(y, g, length))
  if (any(n < 2)) fail("group_too_small", refs[[which(n < 2)[[1L]]]])
  m <- as.numeric(tapply(y, g, mean))
  s <- as.numeric(tapply(y, g, sd))
  if (is_constant(y)) fail("constant_column", yv)
  if (all(s == 0)) fail("groups_without_spread", yv)
  describe <- function(row, x) {
    cells <- list("group_stats", row, n = length(x), mean = mean(x), sd = sd(x), se = sd(x) / sqrt(length(x)))
    if (k > 2L) {
      half <- qt(ENDS[[2L]], length(x) - 1) * cells$se
      cells <- c(cells, ci_low = cells$mean - half, ci_high = cells$mean + half, min = min(x), max = max(x))
    }
    do.call(put, cells)
  }
  for (i in seq_len(k)) describe(refs[[i]], y[g == levels[[i]]])
  if (k > 2L) describe("total", y)
  if (any(n < 5)) note("tiny_groups") else if (any(n < 10)) note("small_groups")

  # Levene's test around the group means, as in the SPSS t-test table. It is reported only:
  # choosing the main test by its p-value would distort that test's error rate.
  dev <- abs(y - m[as.integer(g)])
  lev <- suppressWarnings(anova(lm(dev ~ g)))

  if (k == 2L) {
    for (kind in c("welch", "equal")) {
      tt <- t.test(y[g == levels[[1L]]], y[g == levels[[2L]]], var.equal = kind == "equal", conf.level = LEVEL)
      put("t_test", kind,
        t = tt$statistic[[1L]], df = tt$parameter[[1L]], p = tt$p.value * SIDES / 2,
        diff = m[[1L]] - m[[2L]], se_diff = tt$stderr, ci_low = tt$conf.int[[1L]], ci_high = tt$conf.int[[2L]]
      )
    }
    # First group minus second, divided by the pooled standard deviation.
    pooled <- sqrt(sum((n - 1) * s^2) / (sum(n) - 2))
    ci <- cohen_d_ci(tt$statistic[[1L]], n)
    put("effect_size", "cohen_d", value = (m[[1L]] - m[[2L]]) / pooled, ci_low = ci[[1L]], ci_high = ci[[2L]])
  } else {
    se2 <- s^2 / n
    if (all(s > 0)) {
      w <- oneway.test(y ~ g, var.equal = FALSE)
      put("welch_anova", "welch", f = w$statistic[[1L]], df1 = w$parameter[[1L]], df2 = w$parameter[[2L]], p = w$p.value)
    } else {
      note("group_without_spread", refs[[which(s == 0)[[1L]]]])
    }
    pairwise("games_howell", refs, m, function(i, j) {
      c(sqrt((se2[[i]] + se2[[j]]) / 2),
        (se2[[i]] + se2[[j]])^2 / (se2[[i]]^2 / (n[[i]] - 1) + se2[[j]]^2 / (n[[j]] - 1)))
    })
    a <- anova(lm(y ~ g))
    ss <- a[["Sum Sq"]]
    ms <- a[["Mean Sq"]]
    put("anova", "between", ss = ss[[1L]], df = a$Df[[1L]], ms = ms[[1L]], f = a[["F value"]][[1L]], p = a[["Pr(>F)"]][[1L]])
    put("anova", "within", ss = ss[[2L]], df = a$Df[[2L]], ms = ms[[2L]], f = NA_real_, p = NA_real_)
    put("anova", "total", ss = sum(ss), df = sum(a$Df), ms = NA_real_, f = NA_real_, p = NA_real_)
    pairwise("tukey", refs, m, function(i, j) c(sqrt(ms[[2L]] / 2 * (1 / n[[i]] + 1 / n[[j]])), a$Df[[2L]]))
    if (identical(opts$scheffe, "yes")) scheffe(refs, n, m, ms[[2L]], a$Df[[2L]])
    ci <- eta_squared_ci(a[["F value"]][[1L]], a$Df[[1L]], a$Df[[2L]], length(y))
    put("effect_size", "eta_squared", value = ss[[1L]] / sum(ss), ci_low = ci[[1L]], ci_high = ci[[2L]])
  }
  put("levene", "levene", f = lev[["F value"]][[1L]], df1 = lev$Df[[1L]], df2 = lev$Df[[2L]], p = lev[["Pr(>F)"]][[1L]])
  if (isTRUE(attempt(uneven_by_group(y, as.integer(g))))) note("uneven_by_group", yv)
  if (isTRUE(attempt(leans_in_small_group(y, as.integer(g))))) note("leaning_small_group", yv)
  # SPSS prints no interval for each of two groups. The app only draws these, so they come last.
  if (k == 2L) for (i in 1:2) {
    half <- qt(ENDS[[2L]], n[[i]] - 1) * s[[i]] / sqrt(n[[i]])
    put("group_ranges", refs[[i]], mean = m[[i]], ci_low = m[[i]] - half, ci_high = m[[i]] + half)
  }
  # How many people of each group gave each value, for one dot for each person on the screen. A count of 1 points at
  # one person, so no saved file, script or picture has it.
  if (length(y) <= 400L && length(unique(y)) <= 30L) for (i in seq_len(k)) {
    own <- y[g == levels[[i]]]
    values <- sort(unique(own))
    for (j in seq_along(values)) put(paste0("group_dots:", refs[[i]]), as.character(j), value = values[[j]], people = sum(own == values[[j]]))
  }
}

# 95% interval of Cohen's d from the noncentral t distribution.
cohen_d_ci <- function(t, n) t_noncentrality_ci(t, sum(n) - 2) * sqrt(sum(1 / n))

t_noncentrality_ci <- function(t, df) {
  if (!is.finite(t)) return(c(NA_real_, NA_real_))
  if (t < 0) return(-rev(t_noncentrality_ci(-t, df)))
  below <- function(ncp) pt(t, df, ncp)
  # R only approximates this distribution when ncp is above 37.6, which a t of 17 can already need. There it is
  # added up over the spreads that a sample could have.
  if (abs(t) > 15) {
    ends <- sqrt(c(qchisq(1e-14, df), qchisq(1e-14, df, lower.tail = FALSE)))
    below <- function(ncp) integrate(function(s) pnorm(t * s / sqrt(df) - ncp) * 2 * s * dchisq(s^2, df), ends[[1L]], ends[[2L]], rel.tol = 1e-10, subdivisions = 1000L)$value
  }
  bound <- function(prob) {
    tryCatch(
      suppressWarnings(uniroot(function(ncp) below(ncp) - prob, t + c(-1, 1) * (5 + abs(t)), extendInt = "downX", tol = 1e-9)$root),
      error = function(e) NA_real_
    )
  }
  c(bound(ENDS[[2L]]), bound(ENDS[[1L]]))
}


# 95% interval of eta squared from the noncentral F distribution.
eta_squared_ci <- function(f, df1, df2, n) {
  if (!is.finite(f)) return(c(NA_real_, NA_real_))
  bound <- function(prob) {
    if (pf(f, df1, df2) <= prob) return(0)
    tryCatch(
      suppressWarnings({
        ncp <- uniroot(function(l) pf(f, df1, df2, l) - prob, c(0, 10 + 4 * f * df1), extendInt = "downX", tol = 1e-9)$root
        ncp / (ncp + n)
      }),
      error = function(e) NA_real_
    )
  }
  c(bound(ENDS[[2L]]), bound(ENDS[[1L]]))
}

# Every pair of groups; se_df(i, j) gives the standard error for ptukey and its df.
pairwise <- function(table_id, refs, m, se_df) {
  k <- length(m)
  for (i in seq_len(k - 1L)) {
    for (j in seq(i + 1L, k)) {
      sd <- se_df(i, j)
      if (!is.finite(sd[[2L]]) || sd[[1L]] == 0) next
      d <- m[[i]] - m[[j]]
      half <- qtukey(LEVEL, k, sd[[2L]]) * sd[[1L]]
      put(table_id, paste(refs[[i]], refs[[j]], sep = "|"),
        # ptukey works with the standard error divided by the square root of 2.
        diff = d, se_diff = sd[[1L]] * sqrt(2), p = ptukey(abs(d) / sd[[1L]], k, sd[[2L]], lower.tail = FALSE), ci_low = d - half, ci_high = d + half
      )
    }
  }
}

# Kendall's tau-b and its normal approximation, which allows for ties. The pairs of people that stand in
# the same order and in the opposite one are counted from the table of the two columns when it is small.
tau_b <- function(x, y) {
  x <- match(signif(x, 12L), sort(unique(signif(x, 12L))))
  y <- match(signif(y, 12L), sort(unique(signif(y, 12L))))
  n <- as.numeric(length(x))
  t <- as.numeric(tabulate(x))
  u <- as.numeric(tabulate(y))
  pairs <- n * (n - 1) / 2
  size <- sqrt(pairs - sum(t * (t - 1)) / 2) * sqrt(pairs - sum(u * (u - 1)) / 2)
  if (length(t) * length(u) <= 4e6) {
    N <- matrix(as.numeric(tabulate(x + length(t) * (y - 1L), length(t) * length(u))), length(t))
    # Below and to the right of each cell, and below and to the left of it.
    below <- apply(N[rev(seq_along(t)), , drop = FALSE], 2L, cumsum)
    below <- rbind(matrix(below, length(t))[rev(seq_along(t)), , drop = FALSE][-1L, , drop = FALSE], 0)
    left <- t(apply(below, 1L, cumsum))
    left <- matrix(left, length(t))
    same <- sum(N * (rowSums(below) - left))
    opposite <- sum(N * (left - below))
    s <- same - opposite
  } else {
    s <- cor(x, y, method = "kendall") * size
  }
  v <- (n * (n - 1) * (2 * n + 5) - sum(t * (t - 1) * (2 * t + 5)) - sum(u * (u - 1) * (2 * u + 5))) / 18 +
    sum(t * (t - 1) * (t - 2)) * sum(u * (u - 1) * (u - 2)) / (9 * n * (n - 1) * (n - 2)) +
    sum(t * (t - 1)) * sum(u * (u - 1)) / (2 * n * (n - 1))
  list(r = s / size, p = SIDES * pnorm(-abs(s) / sqrt(v)))
}

# One correlation of at least three people, its p-value and its 95% interval on Fisher's scale. The
# standard error there is Bonett and Wright's for Spearman and Fieller, Hartley and Pearson's for Kendall.
relation_of <- function(x, y, method) {
  n <- length(x)
  if (method == "kendall") {
    found <- tau_b(x, y)
  } else {
    if (method == "spearman") {
      # Averages that are equal on paper differ in the 16th digit and would lose their tie.
      x <- rank(signif(x, 12L))
      y <- rank(signif(y, 12L))
    }
    ct <- suppressWarnings(cor.test(x, y, method = method, exact = FALSE))
    found <- list(r = ct$estimate[[1L]], p = ct$p.value * SIDES / 2)
  }
  r <- max(-1, min(1, found$r))
  if (1 - abs(r) < 1e-12) return(list(r = r, p = if (method == "pearson") 0 else perfect_order(x), ci = c(NA_real_, NA_real_)))
  se <- switch(method, pearson = 1 / sqrt(max(n - 3, 0)), spearman = sqrt((1 + r^2 / 2) / max(n - 3, 0)), kendall = sqrt(0.437 / max(n - 4, 0)))
  list(r = r, p = found$p, ci = if (is.finite(se)) tanh(atanh(r) + c(-1, 1) * qnorm(ENDS[[2L]]) * se) else c(NA_real_, NA_real_))
}

# The chance that two columns without a relationship stand in the same order, or in exactly the opposite
# one (to one side only the order that was seen): 2 of the n! orders there are, and more when people share a place.
perfect_order <- function(x) {
  shared <- tabulate(match(x, unique(x)))
  min(1, exp(log(SIDES) + sum(lgamma(shared + 1)) - lgamma(length(x) + 1)))
}

correlation <- function(data) {
  vars <- opts$variables
  if (identical(opts$rows, "complete")) {
    data <- complete_rows(data[vars])
  } else {
    put("_n", "used", value = sum(rowSums(!is.na(data[vars])) >= 2L))
  }
  for (v in vars) {
    x <- data[[v]][!is.na(data[[v]])]
    put("correlation_descriptives", v, mean = mean(x), sd = sd(x), n = length(x))
  }
  r <- diag(length(vars))
  tests <- length(vars) * (length(vars) - 1)
  bent <- function(x, y) is_bent(bend_of(x, y, wary = TRUE), tests)
  spread <- function(x, y, p) {
    if (length(x) < 20L || length(unique(y)) < 3L) return(NULL)
    if (isFALSE(matters_to_a_pair(larger_error(x, y), p, length(x)))) return(character())
    uneven_for_all(matrix(x, dimnames = list(NULL, "x")), y, SURE_OF_IT / tests)
  }
  looked <- c(spread = FALSE, bends = FALSE, person = FALSE)
  pairs <- alone <- list()
  for (i in seq_len(length(vars) - 1L)) {
    for (j in seq(i + 1L, length(vars))) {
      ok <- !is.na(data[[vars[[i]]]]) & !is.na(data[[vars[[j]]]])
      x <- data[[vars[[i]]]][ok]
      y <- data[[vars[[j]]]][ok]
      n <- length(x)
      if (n < 3L) fail("too_few_rows", paste(vars[[i]], vars[[j]], sep = "|"))
      if (is_constant(x)) fail("constant_column", vars[[i]])
      if (is_constant(y)) fail("constant_column", vars[[j]])
      found <- relation_of(x, y, opts$method)
      # Ranks turn every rise into a line, so by ranks only a relationship that turns round is bent.
      if (opts$method != "pearson") {
        x <- rank(signif(x, 12L))
        y <- rank(signif(y, 12L))
      }
      ref <- paste(vars[[i]], vars[[j]], sep = "|")
      # Neither column is the result here, so each of them is taken for it once.
      is_curve <- isTRUE(attempt(bent(x, y) || bent(y, x)))
      wider <- attempt(list(spread(x, y, found$p), spread(y, x, found$p)))
      # A far value has no more weight than any other by ranks.
      person <- if (opts$method == "pearson") attempt(one_person_in_pair(x, y))
      if (is.list(person)) person$row <- which(ok)[person$who]
      looked <- looked | c(is.list(wider) && !all(vapply(wider, is.null, NA)), room_for_curve(x, y) || room_for_curve(y, x), is.list(person))
      if (is_curve) note("bent_pair", ref) else if (is.list(wider) && any(lengths(wider) > 0L)) note("uneven_pair", ref)
      if (length(vars) > 2L && n < (1 - MANY_LEFT_OUT) * nrow(data)) note("pair_left_out", ref)
      r[i, j] <- r[j, i] <- found$r
      pairs[[length(pairs) + 1L]] <- list(ref = paste(vars[[i]], vars[[j]], sep = "|"), r = found$r, ci = found$ci, p = found$p, n = n)
      alone[length(pairs)] <- list(if (is.list(person)) person)
    }
  }
  if (length(vars) > 2L) {
    for (i in seq_along(vars)) {
      do.call(put, c(list("correlation_matrix", vars[[i]]), stats::setNames(as.list(r[i, ]), vars)))
    }
  }
  if (looked[["person"]] && !isTRUE(attempt({ warn_about_one_in_pairs(data, pairs, alone); TRUE }))) looked[["person"]] <- FALSE
  looked_at(spread = looked[["spread"]], bends = looked[["bends"]], person = if (opts$method == "pearson") looked[["person"]] else NA)
  if (length(vars) == 2L && pairs[[1L]]$n < nrow(data)) note("excluded_rows", nrow(data) - pairs[[1L]]$n)
  holm <- p.adjust(vapply(pairs, function(q) q$p, 0), "holm")
  for (i in seq_along(pairs)) {
    q <- pairs[[i]]
    cells <- list("correlation_pairs", q$ref, r = q$r, ci_low = q$ci[[1L]], ci_high = q$ci[[2L]], p = q$p)
    if (length(pairs) > 1L) cells$p_holm <- holm[[i]]
    do.call(put, c(cells, n = q$n))
  }
}

# One spread for all groups is too small for the small ones when these are the widely spread ones. The usual error of
# the averages is then smaller than Welch's, and Cohen's d, the usual tests and tests on ranks find too much. Around the
# median the spreads are compared without being misled by answers that lean to one side.
uneven_by_group <- function(y, g) {
  n <- tabulate(g)
  v <- as.numeric(tapply(y, g, var))
  k <- length(n)
  pooled <- sum((n - 1) * v) / (sum(n) - k) * sum(1 / n)
  if (pooled == 0 || sqrt(sum(v / n) / pooled) < TOO_SMALL_ERRORS) return(FALSE)
  away <- abs(y - ave(y, g, FUN = median))
  p <- suppressWarnings(anova(lm(away ~ factor(g))))[["Pr(>F)"]][[1L]]
  isTRUE(p < 0.05)
}

# How far the difference of two averages leans, from how far the answers lean in all groups together. With groups of the
# same size it cancels out. A small group rarely holds one of the few high answers, so its average and its spread come out
# too low, and Welch's test finds too much.
LEANS <- 0.3
leans_in_small_group <- function(y, g) {
  s <- as.numeric(tapply(y, g, sd))
  there <- s[g] > 0
  if (!any(there)) return(FALSE)
  z <- ((y - ave(y, g)) / s[g])[there]
  n <- range(tabulate(g))
  size <- (1 / n[[1L]]^2 - 1 / n[[2L]]^2) / sum(1 / n)^1.5
  leans <- function(z) isTRUE(abs(mean((z - mean(z))^3)) / mean((z - mean(z))^2)^1.5 * size > LEANS)
  # One person far out does not make the answers of everybody lean.
  leans(z) && leans(z[-which.max(abs(z))])
}

# How many times as large the error of the slope of y on x is when the errors need not be alike (HC3).
larger_error <- function(x, y) {
  x <- x - mean(x)
  s <- sum(x^2)
  e <- y - mean(y) - x * sum(x * y) / s
  free <- 1 - 1 / length(x) - x^2 / s
  sqrt(sum((x * e / free)^2) * (length(x) - 2) / (s * sum(e^2)))
}
# A table of correlations holds many pairs, and answers near the end of a scale are always a little uneven. So a pair is
# named only where that matters: with the larger error p is no longer below .05, or the error is half as large again.
HALF_AS_LARGE_AGAIN <- 1.5
matters_to_a_pair <- function(larger, p, n) {
  larger >= HALF_AS_LARGE_AGAIN || (larger >= TOO_SMALL_ERRORS && p < 0.05 && 2 * pt(qt(p / 2, n - 2) / larger, n - 2) >= 0.05)
}

# The factor that a column of a model belongs to: a category has a column for each group after the first, and an
# interaction with it a column for each of these.
factor_of <- function(X) without_groups(colnames(X))
without_groups <- function(names) gsub("=[^|]*", "", names)

# HC3 takes the errors from the people themselves. Where everyone in a group has the same result, some
# of them come out as zero, and every test on them would be rounding error.
stop_without_errors <- function(V, X, y) {
  V <- V[-1L, -1L, drop = FALSE]
  size <- sqrt(pmax(diag(V), 0))
  # As a slope between standardised columns: 1e-8 of a standard deviation is no error at all.
  if (any(size * apply(X, 2L, sd) < 1e-8 * sd(y)) || rcond(V / tcrossprod(size)) < 1e-12) fail("robust_unavailable")
}

# The result is nearly always calculated from the factors when they explain it this well.
warn_about_exact <- function(r2, y) if (1 - r2 < 1e-6) note("nearly_exact", y)

# How much each factor overlaps with the others. The columns of one category overlap with each other
# only because of the group that they are compared with, so a category counts as one factor (Fox and
# Monette, 1992). Given per column, so that it is read like the usual VIF.
overlap_of <- function(X) {
  of <- factor_of(X)
  R <- cor(X)
  size <- function(i) if (length(i) == 0L) 0 else as.numeric(determinant(R[i, i, drop = FALSE])$modulus)
  whole <- size(seq_along(of))
  vapply(split(seq_along(of), factor(of, unique(of))), function(i) exp((size(i) + size(seq_along(of)[-i]) - whole) / length(i)), 0)
}

warn_about_overlap <- function(X) {
  vif <- overlap_of(X)
  if (any(vif > 5)) note(if (any(vif > 10)) "high_vif" else "raised_vif", names(vif)[[which.max(vif)]])
}

# The checks below look at what a test takes for granted. They change no number. A small p alone is not enough for
# them, because in a large file everything is significant: what is wrong also has to be large enough to matter.
SURE_OF_IT <- 0.01

# The columns with a shape: groups have none, and a product of two factors has a question of its own.
is_amount <- function(X) !grepl("[=|]", colnames(X))

# Who is far from the others in these: such a place would hardly come up in a file of this size (a chance below .01,
# counted over everybody, against a bell shape). A column of groups or of two values has no such shape, and nobody is
# far in it.
far_in <- function(X) {
  n <- nrow(X)
  q <- qr(cbind(1, scale(X[, is_amount(X) & apply(X, 2L, function(x) length(unique(x)) > 2L), drop = FALSE])))
  k <- q$rank - 1L
  if (k < 1L || n < k + 2L) return(logical(n))
  own <- rowSums(qr.Q(q)[, seq_len(q$rank)]^2) - 1 / n
  n * pbeta(pmin(own * n / (n - 1), 1), k / 2, (n - k - 1) / 2, lower.tail = FALSE) < SURE_OF_IT
}

# The chance of so large a distance from the line that the others make, from what is left over (e) and how free it is.
chance_beside <- function(e, free, df) {
  spread <- pmax(sum(e^2) - e^2 / free, 0) / (df - 1L)
  2 * pt(-abs(e) / sqrt(free * spread), df - 1L)
}

# The usual errors take the results to be spread alike around the line for everyone. Two things together say that
# they are not safe: the squared residuals follow the factors or their squares (Breusch and Pagan; Koenker, 1981),
# and errors without that assumption (HC3) are clearly larger for a factor. At 1.15 times the size, a test at 5%
# is wrong in about 9 of 100 cases.
TOO_SMALL_ERRORS <- 1.15
warn_about_spread <- function(X, y, say = function(v) note("uneven_spread", v)) {
  # Robust errors allow for it, and a result with two values has another word of caution.
  if (!is.null(opts$errors) || length(unique(y)) < 3L) return(NA)
  uneven <- uneven_for_all(X, y)
  for (v in uneven) say(v)
  !is.null(uneven)
}

# The factors with too small errors, NULL when it cannot be looked at. One person far out is no uneven spread of
# everybody, so it also has to be there without them.
uneven_for_all <- function(X, y, sure = SURE_OF_IT) {
  all <- uneven_in(X, y, sure)
  if (is.null(all) || length(all$factors) == 0L || !all$far) return(all$factors)
  others <- uneven_in(X[-all$heaviest, , drop = FALSE], y[-all$heaviest], sure)
  if (!is.null(others)) intersect(all$factors, others$factors)
}

# The factors whose errors are too small, who weighs most (Cook) and whether that person is far from the others. NULL when
# it cannot be looked at.
uneven_in <- function(X, y, sure = SURE_OF_IT) {
  n <- length(y)
  if (any(apply(X, 2L, is_constant))) return(NULL)
  out <- far_in(X)
  X <- scale(X)
  quantity <- apply(X, 2L, function(x) length(unique(x)) > 2L)
  squares <- X[, quantity, drop = FALSE]^2
  if (n < 20L || n < 3L * (ncol(X) + ncol(squares) + 1L)) return(NULL)
  D <- cbind(1, X)
  q <- qr(D)
  if (q$rank < ncol(D)) return(NULL)
  e <- qr.resid(q, y)
  free <- 1 - rowSums(qr.Q(q)^2)
  if (any(free < 1e-8) || is_constant(e^2)) return(NULL)
  i <- which.max(e^2 * (1 - free) / free^2)
  far <- out[[i]] || isTRUE(n * chance_beside(e, free, n - ncol(D))[[i]] < SURE_OF_IT)
  found <- function(factors) list(factors = factors, heaviest = i, far = far)
  spread <- lm.fit(cbind(D, squares), e^2)
  chi2 <- n * (1 - sum(spread$residuals^2) / sum((e^2 - mean(e^2))^2))
  if (pchisq(chi2, spread$rank - 1, lower.tail = FALSE) >= sure) return(found(character()))
  B <- chol2inv(qr.R(q))
  usual <- sqrt(diag(B) * sum(e^2) / (n - ncol(D)))
  own <- sqrt(rowSums((B %*% t(D * (e / free)))^2))
  larger <- (own / usual)[-1L]
  found(unique(factor_of(X)[larger >= TOO_SMALL_ERRORS]))
}

# Does the result bend with x, where a straight line is drawn? How much more a curve explains, and its p-value. Where the
# errors are uneven the usual test finds curves that are not there, because whoever is far out decides the curve and is
# guessed worst. `wary` asks for the larger of the usual p-value and that with HC3 errors.
room_for_curve <- function(x, y, others = 0L) length(unique(x)) >= 5L && length(unique(y)) >= 3L && length(x) >= 20L + others
bend_of <- function(x, y, Z = NULL, wary = FALSE) {
  if (!room_for_curve(x, y, NCOL(Z))) return(c(more = 0, p = 1))
  x <- as.vector(scale(x))
  D <- qr(cbind(1, Z, x))
  line <- qr.resid(D, y)
  curve <- qr.resid(D, x^2)
  if (sum(curve^2) < 1e-8 * length(x) || is_constant(line)) return(c(more = 0, p = 1))
  bent <- sum(curve * line)^2 / sum(curve^2)
  df <- length(x) - D$rank - 1L
  left <- max(sum(line^2) - bent, 0)
  p <- pf(bent / (left / df), 1, df, lower.tail = FALSE)
  if (wary && p < SURE_OF_IT) {
    rest <- line - curve * sum(curve * line) / sum(curve^2)
    free <- pmax(1 - rowSums(qr.Q(D)[, seq_len(D$rank), drop = FALSE]^2) - curve^2 / sum(curve^2), 1e-8)
    robust <- sum(curve * line) / sqrt(sum((curve * rest / free)^2))
    p <- max(p, 2 * pt(-abs(robust), df))
  }
  c(more = bent / sum((y - mean(y))^2), p = p)
}
BENDS_ENOUGH <- 0.05
is_bent <- function(bend, tests = 1L) bend[["p"]] < SURE_OF_IT / tests && bend[["more"]] >= BENDS_ENOUGH

# One person far out can look like a curve of everybody, so it also has to be there without the one who stands where it
# bends most.
end_of_curve <- function(X, i) which.max(abs(qr.resid(qr(cbind(1, X)), X[, i]^2)))

# Four answers or fewer say little of a curve.
can_bend <- function(X) which(is_amount(X) & apply(X, 2L, function(x) length(unique(x)) > 4L))

warn_about_bends <- function(X, y, say = function(v) note("bent_relation", v), tests = NULL) {
  if (length(can_bend(X)) == 0L || length(unique(y)) < 3L) return(NA)
  n <- length(y)
  # As many people as `bend_of` asks for.
  enough <- 19L + ncol(X)
  if (n < enough) return(FALSE)
  far <- far_in(X)
  X <- scale(X)
  quantity <- which(is_amount(X))
  if (is.null(tests)) tests <- length(quantity)
  bent <- function(i, rows, wary) is_bent(bend_of(X[rows, i], y[rows], X[rows, -i, drop = FALSE], wary), tests)
  line <- qr(cbind(1, X))
  chance <- chance_beside(qr.resid(line, y), pmax(1 - rowSums(qr.Q(line)^2), 1e-8), n - line$rank)
  ran <- TRUE
  for (i in quantity) if (bent(i, seq_len(n), FALSE)) {
    end <- end_of_curve(X, i)
    alone <- far[[end]] || isTRUE(n * chance[[end]] < SURE_OF_IT)
    if (alone && n == enough) ran <- FALSE else if (bent(i, if (alone) -end else seq_len(n), TRUE)) say(colnames(X)[[i]])
  }
  ran
}

# One person can decide a number alone. Two things together say so. The person is far from the others: their values, or
# their result, would hardly come up in a file of this size (a chance below .01, counted over everybody). And without
# them a coefficient moves by a whole error of the others (DFBETAS; Belsley, Kuh and Welsch, 1980) and that matters: the
# answer turns, a clear relationship changes by a third of its size, or it moves by two errors. In a small file somebody
# always moves a number that much, so the second alone would warn of the size of the file and not of a person.
ONE_ERROR <- 1
TWO_ERRORS <- 2
OTHER_SIZE <- 1 / 3
# Who is left out in earnest: the three who weigh most by the quick guess, if it comes to half an error.
MOST_TRIED <- 3L
WORTH_TRYING <- 0.5
# The factors in which one of these people is the only one of their group. The columns of a factor are the same for
# everybody in a group.
alone_in_group <- function(X, people) {
  of <- factor_of(X)
  groups <- unique(of[grepl("=", colnames(X), fixed = TRUE) & !grepl("|", colnames(X), fixed = TRUE)])
  groups[vapply(groups, function(v) {
    own <- t(X[, of == v, drop = FALSE])
    any(vapply(people, function(i) sum(colSums(own != own[, i]) == 0) == 1L, NA))
  }, NA)]
}

# From what weighs most to what weighs least. A number gets one of them.
ONE_PERSON <- c("one_person_holds", "one_person_turns", "one_person_pulls")
heaviest_first <- function(say) {
  found <- integer()
  list(
    add = function(code, v) found[[v]] <<- min(match(code, ONE_PERSON), if (v %in% names(found)) found[[v]]),
    say = function() for (v in names(found)) say(ONE_PERSON[[found[[v]]]], v))
}

# `moves` has a row for each person and a column for each coefficient: about how many errors it moves without them. Whoever
# may matter is then left out in earnest: `again(i)` gives b, se and p of the others, and the chance that they leave to
# this person's result, or NULL when they have no answer. Where they need other errors than `now` has, it brings `now` too.
# A factor with several numbers has a column of them. `answer(i, keep)` says whether the others have one with these columns
# alone. The notes name the factor and never its group, which would be an answer of this person.
warn_about_one_person <- function(X, now, moves, again, say = note, answer = NULL) {
  of <- function(x, v) if (is.matrix(x)) x[, v] else x[[v]]
  names <- colnames(X)
  n <- nrow(X)
  q <- qr(cbind(1, scale(X)))
  if (q$rank < ncol(X) + 1L) return(FALSE)
  own <- rowSums(qr.Q(q)^2)
  far <- far_in(X)
  told <- heaviest_first(say)
  # Without some people there is no number for a column at all: whoever is alone in a group, the only one who has some
  # amount, and one of two in a group that gets a line of its own.
  gone <- character()
  needed <- which(own > 1 - 1e-8)
  for (i in needed) gone <- c(gone, names[abs(qr.coef(q, as.numeric(seq_len(n) == i))[-1L]) > 1e-6])
  groups <- alone_in_group(X, needed)
  for (v in groups) say("one_person_group", v)
  for (v in setdiff(without_groups(gone), groups)) told$add("one_person_holds", v)
  moves[needed, ] <- NA
  # The factor without which the others do have an answer, beginning with the one that this person moves most.
  reason <- function(i) {
    of <- unique(without_groups(names[order(-abs(moves[i, ]))]))
    for (v in of) if (length(of) == 1L || isTRUE(answer(i, without_groups(names) != v))) return(v)
    of[[1L]]
  }
  left <- reasons <- list()
  for (v in setdiff(names, gone)) {
    size <- abs(moves[, v])
    tried <- head(order(-size), MOST_TRIED)
    for (i in tried[which(size[tried] >= WORTH_TRYING)]) {
      key <- as.character(i)
      if (is.null(left[[key]])) left[[key]] <- list(again(i))
      others <- left[[key]][[1L]]
      # Only this person stands between the model and a complete separation, wherever they stand.
      if (is.null(others)) {
        if (is.null(reasons[[key]])) reasons[[key]] <- reason(i)
        told$add("one_person_holds", reasons[[key]])
        next
      }
      if (!far[[i]] && !isTRUE(n * others$chance < SURE_OF_IT)) next
      all <- if (is.null(others$now)) now else others$now
      by <- abs(of(all$b, v) - of(others$b, v))
      moved <- by / of(others$se, v)
      clear <- list(all = of(all$p, v) < 0.05, others = of(others$p, v) < 0.05)
      other_way <- clear$all != clear$others | (clear$all & sign(of(all$b, v)) != sign(of(others$b, v)))
      other_size <- clear$others & by >= OTHER_SIZE * abs(of(others$b, v))
      if (any(moved >= ONE_ERROR & other_way, na.rm = TRUE)) told$add("one_person_turns", without_groups(v))
      else if (any(moved >= TWO_ERRORS | (moved >= ONE_ERROR & other_size), na.rm = TRUE)) told$add("one_person_pulls", without_groups(v))
    }
  }
  told$say()
  TRUE
}

# The same for a line through a quantity, where what one person moves is known exactly.
warn_about_pull <- function(X, y, say = note) {
  n <- length(y)
  k <- ncol(X)
  if (n < k + 5L) return(FALSE)
  robust <- !is.null(opts$errors)
  fit <- function(rows) {
    D <- cbind(1, X[rows, , drop = FALSE])
    q <- qr(D)
    if (q$rank < k + 1L) return(NULL)
    e <- qr.resid(q, y[rows])
    free <- 1 - rowSums(qr.Q(q)^2)
    inverse <- chol2inv(qr.R(q))
    df <- length(rows) - k - 1L
    b <- qr.coef(q, y[rows])
    tests <- function(se) lapply(list(b = b, se = se, p = 2 * pt(-abs(b / se), df)), function(x) setNames(x[-1L], colnames(X)))
    usual <- sqrt(diag(inverse) * sum(e^2) / df)
    # Without this person somebody else can be alone in a group, and then there are no such errors.
    hc3 <- if (robust && all(free > 1e-8)) sqrt(rowSums((inverse %*% t(D * (e / free)))^2))
    c(tests(if (is.null(hc3)) usual else hc3), list(usual = tests(usual), same = robust == !is.null(hc3), D = D, e = e, free = free, inverse = inverse, df = df))
  }
  all <- fit(seq_len(n))
  if (is.null(all) || !all$same) return(FALSE)
  can <- all$free > 1e-8
  free <- ifelse(can, all$free, NA_real_)
  rows <- all$D %*% all$inverse
  # The spread and the errors of the others, without a new regression for each person (as in the check-up).
  spread <- pmax(sum(all$e^2) - all$e^2 / free, 0) / (all$df - 1L)
  grown <- sweep(rows^2 / free, 2L, diag(all$inverse), "+")
  moves <- (rows * (all$e / free) / sqrt(grown * spread))[, -1L, drop = FALSE]
  colnames(moves) <- colnames(X)
  chance <- chance_beside(all$e, free, all$df)
  again <- function(i) {
    others <- fit(seq_len(n)[-i])
    if (is.null(others)) return(list(b = all$b * NA, se = all$se, p = all$p, chance = 1))
    if (!others$same) others$now <- all$usual
    # HC3 errors of two or three people can come out near zero by chance.
    others$se <- pmax(others$se, others$usual$se)
    c(others, chance = chance[[i]])
  }
  warn_about_one_person(X, all, moves, again, say)
}

# The same for a correlation, which has no result and no slope: what moves is r itself. The person is far from the others in
# one of the columns or from the line of one on the other, and without them r moves by an error on Fisher's scale. Its size is
# another one only from CLEAR_MOVE on. A pair can be a small part of a table, where p is adjusted for all of its pairs, so
# whether the answer turns is only known when all of them are calculated (`warn_about_one_in_pairs`).
CLEAR_MOVE <- 0.1
one_person_in_pair <- function(x, y) {
  n <- length(x)
  if (n < 6L) return(NULL)
  middle <- function(v) { v <- v - mean(v); v / max(abs(v)) }
  a <- middle(x)
  b <- middle(y)
  alone <- pmax(a^2 / sum(a^2), b^2 / sum(b^2)) + 1 / n > 1 - 1e-6
  # All the others gave one answer.
  if (any(vapply(which(alone), function(i) is_constant(x[-i]) || is_constant(y[-i]), NA))) return(list(holds = TRUE))
  r <- cor(a, b)
  part <- n / (n - 1)
  others <- (sum(a * b) - part * a * b) / sqrt(pmax(sum(a^2) - part * a^2, 0) * pmax(sum(b^2) - part * b^2, 0))
  fisher <- function(r) atanh(pmax(-1, pmin(1, r)) * (1 - 1e-12))
  moves <- function(others, by = ONE_ERROR) abs(fisher(others) - fisher(r)) * sqrt(n - 4) >= by
  # The quick way loses its digits where somebody is extremely far out.
  if (!any(alone) && !any(moves(others, 0.9 * ONE_ERROR))) return(list(holds = FALSE, who = integer()))
  tried <- order(-ifelse(alone, Inf, abs(others - r)))[seq_len(MOST_TRIED)]
  exact <- vapply(tried, function(i) cor(a[-i], b[-i]), 0)
  tried <- tried[moves(exact)]
  exact <- exact[moves(exact)]
  if (length(tried) == 0L) return(list(holds = FALSE, who = integer()))
  beside <- function(x, y) {
    free <- 1 - 1 / n - x^2 / sum(x^2)
    chance_beside(y - x * sum(x * y) / sum(x^2), pmax(free, 1e-12), n - 2L)
  }
  far <- far_in(cbind(x = a)) | far_in(cbind(y = b)) | n * pmin(beside(a, b), beside(b, a)) < SURE_OF_IT
  keep <- far[tried] %in% TRUE
  list(holds = FALSE, who = tried[keep], r = exact[keep], from = r)
}

# Without a person every pair of the table is another one, and so is the adjustment of each p. `pairs` holds what each
# pair has, and `found` who is far out in it. The answer is the one that the table shows: p, or Holm's p of several pairs.
warn_about_one_in_pairs <- function(data, pairs, found) {
  p_of <- function(r, n) ifelse(n < 3L, 1, pt(-abs(r) * sqrt(pmax(n - 2, 0) / pmax(1 - r^2, 1e-300)), pmax(n - 2, 1)) * SIDES)
  shown <- p.adjust(vapply(pairs, function(q) q$p, 0), "holm")
  sides <- vapply(pairs, function(q) strsplit(q$ref, "|", fixed = TRUE)[[1L]], c("", ""))
  m <- length(pairs)
  # The columns around their middle, and for each pair the sums from which r follows without one person.
  D <- vapply(data[opts$variables], function(v) { v <- v - mean(v, na.rm = TRUE); v / max(abs(v), na.rm = TRUE) }, numeric(nrow(data)))
  sums <- NULL
  without <- list()
  # Every p of the table without this row.
  others <- function(row) {
    key <- as.character(row)
    if (!is.null(without[[key]])) return(without[[key]])
    if (is.null(sums)) sums <<- vapply(seq_len(m), function(k) {
      a <- D[, sides[1L, k]]
      b <- D[, sides[2L, k]]
      ok <- !is.na(a) & !is.na(b)
      a <- a[ok]
      b <- b[ok]
      c(length(a), sum(a), sum(b), sum(a^2), sum(b^2), sum(a * b))
    }, numeric(6L))
    a <- D[row, sides[1L, ]]
    b <- D[row, sides[2L, ]]
    out <- !is.na(a) & !is.na(b)
    a[!out] <- b[!out] <- 0
    s <- sums - rbind(as.numeric(out), a, b, a^2, b^2, a * b)
    n <- s[1L, ]
    size <- (s[4L, ] - s[2L, ]^2 / n) * (s[5L, ] - s[3L, ]^2 / n)
    r <- ifelse(size > 1e-20, (s[6L, ] - s[2L, ] * s[3L, ] / n) / sqrt(pmax(size, 1e-300)), 0)
    # Where this row held nearly all of a column, the difference of the sums has lost its digits.
    lost <- pmin((s[4L, ] - s[2L, ]^2 / n) / sums[4L, ], (s[5L, ] - s[3L, ]^2 / n) / sums[5L, ]) < 1e-8
    for (k in which(lost & out)) {
      x <- data[[sides[1L, k]]][-row]
      y <- data[[sides[2L, k]]][-row]
      ok <- !is.na(x) & !is.na(y)
      r[[k]] <- if (n[[k]] < 3L || is_constant(x[ok]) || is_constant(y[ok])) 0 else cor(x[ok], y[ok])
    }
    p <- p_of(pmax(-1, pmin(1, r)), n)
    p[!out] <- vapply(pairs[!out], function(q) q$p, 0)
    without[[key]] <<- p
    p
  }
  for (k in seq_len(m)) {
    one <- found[[k]]
    if (is.null(one)) next
    if (one$holds) {
      note("one_person_holds", pairs[[k]]$ref)
      next
    }
    clear <- shown[[k]] < 0.05
    turns <- pulls <- FALSE
    for (i in seq_along(one$who)) {
      r <- one$r[[i]]
      p <- p_of(r, pairs[[k]]$n - 1L)
      # Holm's p is never smaller than p itself and never larger than m times as much, so most need no table of their own.
      other_way <- if (clear) sign(r) != sign(one$from) || p * m >= 0.05 else p < 0.05
      if (other_way && m > 1L && !(clear && sign(r) != sign(one$from))) {
        all <- others(one$row[[i]])
        all[[k]] <- p
        other_way <- (p.adjust(all, "holm")[[k]] < 0.05) != clear
      }
      by <- abs(r - one$from)
      errors <- abs(atanh(r * (1 - 1e-12)) - atanh(one$from * (1 - 1e-12))) * sqrt(pairs[[k]]$n - 4)
      turns <- turns || other_way
      pulls <- pulls || (by >= CLEAR_MOVE && (errors >= TWO_ERRORS || by >= OTHER_SIZE * abs(r)))
    }
    if (turns) note("one_person_turns", pairs[[k]]$ref) else if (pulls) note("one_person_pulls", pairs[[k]]$ref)
  }
}

# Does a relationship bend in a model that is found by its likelihood? `highest(X, rows)` gives the likelihood at its top
# for these columns and people, and `answers` is how many numbers a column gets there.
warn_about_curves <- function(X, highest, answers = 1L) {
  quantity <- can_bend(X)
  if (length(quantity) == 0L) return(NA)
  everybody <- seq_len(nrow(X))
  if (nrow(X) < 20L + ncol(X)) return(FALSE)
  far <- far_in(X)
  X <- scale(X)
  ran <- TRUE
  straight <- highest(X, everybody)
  bent <- function(i, rows) {
    line <- X[rows, , drop = FALSE]
    wide <- cbind(line, bend = line[, i]^2)
    # With few different values, or without the one person at the end, nothing may be left that could bend.
    if (any(apply(wide, 2L, is_constant)) || qr(scale(wide))$rank < ncol(wide)) return(FALSE)
    values <- list(if (length(rows) == nrow(X)) straight else highest(line, rows), highest(wide, rows))
    if (any(vapply(values, is.null, NA))) return(NA)
    gain <- max(0, 2 * (values[[2L]] - values[[1L]]))
    is_bent(c(more = 1 - exp(-gain / nrow(wide)), p = pchisq(gain, answers, lower.tail = FALSE)), length(quantity))
  }
  for (i in quantity) {
    all <- bent(i, everybody)
    end <- end_of_curve(X, i)
    others <- if (isTRUE(all)) bent(i, everybody[-end])
    # Without that person an answer can be gone, and with it the model. Then it counts unless they are far out.
    if (is.na(all) || (isTRUE(all) && is.na(others) && far[[end]])) ran <- FALSE
    else if (all && !isFALSE(others)) note("bent_relation", colnames(X)[[i]])
  }
  ran
}

# A check may never take the result away: where one stops, nothing was looked at.
attempt <- function(check) tryCatch(check, error = function(e) FALSE)

# What was looked at and what could not be. A result that warns of nothing should not look like one that passed.
looked_at <- function(spread = NA, bends = NA, person = NA) {
  found <- c(spread = attempt(spread), bends = attempt(bends), person = attempt(person))
  for (what in names(found)) if (!is.na(found[[what]])) note(if (found[[what]]) "looked_at" else "not_looked_at", what)
}

# All three for one regression.
check_line <- function(X, y) {
  looked_at(spread = warn_about_spread(X, y), bends = warn_about_bends(X, y), person = warn_about_pull(X, y))
}

# Two factors that say nearly the same can look like a complete separation: their coefficients grow
# large in opposite directions.
MOST_OVERLAP <- 1e4
stop_at_overlap <- function(X) {
  if (ncol(X) < 2L) return(invisible())
  vif <- overlap_of(X)
  if (any(vif > MOST_OVERLAP)) fail("overlapping_predictors", names(vif)[[which.max(vif)]])
}

# Each factor as a whole, whatever number of columns it has: its test, and the share of the differences
# in the result that only this factor explains.
each_factor <- function(table, X, y, b, V, df) {
  of <- factor_of(X)
  if (length(unique(of)) < 2L) return(invisible())
  vif <- overlap_of(X)
  y <- as.vector(scale(y))
  Z <- scale(X)
  left <- function(columns) sum(qr.resid(qr(Z[, columns, drop = FALSE]), y)^2) / sum(y^2)
  full <- left(seq_along(of))
  for (v in unique(of)) {
    i <- which(of == v)
    lost <- max(left(seq_along(of)[-i]) - full, 0)
    f <- sum(b[i] * solve(V[i, i, drop = FALSE], b[i], tol = 1e-30)) / length(i)
    one <- function(x) if (length(i) == 1L) x else NA_real_
    put(table, v, f = f, df1 = length(i), df2 = df, p = pf(f, length(i), df, lower.tail = FALSE), r2_alone = lost,
      r_alone = one(cor(X[, i[[1L]]], y)), r_partial = one(sign(b[[i[[1L]]]]) * sqrt(lost / (lost + full))), r_part = one(sign(b[[i[[1L]]]]) * sqrt(lost)),
      vif = vif[[v]])
  }
}

regression <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  given <- data[[yv]]
  data <- complete_or_means(data[c(yv, xs)], opts$categorical)
  if (nrow(data) < 3L) fail("too_few_rows")
  if (is_constant(data[[yv]])) fail("constant_column", yv)
  y <- data[[yv]]
  if (length(unique(as_answered(y, given))) == 2L) note("two_answers_only", yv)
  X <- list()
  for (v in xs) {
    x <- data[[v]]
    if (is_constant(x)) fail("constant_column", v)
    if (v %in% opts$categorical) {
      levels <- sort(unique(x))
      if (length(levels) > 20L) fail("too_many_groups", v)
      for (l in levels[-1L]) X[[level_ref(v, l)]] <- as.numeric(x == l)
      note("reference_group", level_ref(v, levels[[1L]]))
      for (l in levels) put("_seen", v, level = l)
    } else {
      X[[v]] <- x
      q <- quantile(x, c(0, 0.25, 0.75, 1), type = 6, names = FALSE)
      put("_seen", v, min = q[[1L]], q1 = q[[2L]], q3 = q[[3L]], max = q[[4L]])
    }
  }
  X <- do.call(cbind, X)
  p <- ncol(X)
  n <- length(y)
  if (n <= p + 1L) fail("too_few_rows")
  fit <- lm(y ~ X)
  if (anyNA(coef(fit))) fail("overlapping_predictors", colnames(X)[which(is.na(coef(fit)[-1L]))[[1L]]])
  # A total on its own parts: what is left is rounding error, so tests on it would be noise.
  if (sum(residuals(fit)^2) <= ROUNDING_ONLY * sum((y - mean(y))^2)) fail("perfect_fit")
  sm <- suppressWarnings(summary(fit))
  estimates <- sm$coefficients
  V <- vcov(fit)
  ci <- confint(fit, level = LEVEL)
  if (!is.null(opts$errors)) {
    # HC3: each residual is divided by one minus its leverage before the usual sandwich.
    # Leverage of one means that a single row fixes a coefficient, so its error is unknown.
    free <- 1 - hatvalues(fit)
    if (any(free < 1e-8)) fail("robust_unavailable")
    # The rows of (X'X)^-1 X', each times its residual. lm keeps the column order at full rank.
    parts <- backsolve(qr.R(fit$qr), t(qr.Q(fit$qr))) * rep(residuals(fit) / free, each = p + 1L)
    V <- tcrossprod(parts)
    stop_without_errors(V, X, y)
    se <- sqrt(diag(V))
    estimates[, 2L] <- se
    estimates[, 3L] <- estimates[, 1L] / se
    estimates[, 4L] <- 2 * pt(abs(estimates[, 3L]), n - p - 1L, lower.tail = FALSE)
    ci <- estimates[, 1L] + outer(se * qt(ENDS[[2L]], n - p - 1L), c(-1, 1))
  }
  put("model", "model", r = sqrt(sm$r.squared), r2 = sm$r.squared, adj_r2 = sm$adj.r.squared, see = sm$sigma, n = n)
  ss_total <- sum((y - mean(y))^2)
  ss_res <- sum(residuals(fit)^2)
  f <- sm$fstatistic
  put("anova", "regression", ss = ss_total - ss_res, df = p, ms = (ss_total - ss_res) / p,
    f = f[[1L]], p = pf(f[[1L]], p, n - p - 1L, lower.tail = FALSE))
  put("anova", "residual", ss = ss_res, df = n - p - 1L, ms = ss_res / (n - p - 1L), f = NA_real_, p = NA_real_)
  put("anova", "total", ss = ss_total, df = n - 1L, ms = NA_real_, f = NA_real_, p = NA_real_)
  if (!is.null(opts$errors)) {
    slopes <- estimates[-1L, 1L]
    # Scaled to correlations first, because predictors can differ in size by many orders.
    scaled <- parts[-1L, , drop = FALSE] / se[-1L]
    wald <- tryCatch(sum(slopes / se[-1L] * solve(tcrossprod(scaled), slopes / se[-1L])) / p, error = function(e) NA_real_)
    put("robust_test", "regression", f = wald, df1 = p, df2 = n - p - 1L, p = pf(wald, p, n - p - 1L, lower.tail = FALSE))
  }
  vif <- if (p > 1L) diag(solve(cor(X))) else 1
  for (i in seq_len(p + 1L)) {
    row <- if (i == 1L) "constant" else colnames(X)[[i - 1L]]
    put("coefficients", row,
      b = estimates[i, 1L], se = estimates[i, 2L],
      beta = if (i == 1L) NA_real_ else estimates[i, 1L] * sd(X[, i - 1L]) / sd(y),
      t = estimates[i, 3L], p = estimates[i, 4L],
      ci_low = ci[i, 1L], ci_high = ci[i, 2L], vif = if (i == 1L) NA_real_ else vif[[i - 1L]],
      tolerance = if (i == 1L) NA_real_ else 1 / vif[[i - 1L]]
    )
  }
  each_factor("factor_shares", X, y, estimates[-1L, 1L], V[-1L, -1L, drop = FALSE], n - p - 1L)
  warn_about_exact(sm$r.squared, yv)
  warn_about_overlap(X)
  check_line(X, y)
  if (n < 50 + 8 * p) note("few_rows_per_predictor", 50 + 8 * p)
}

alpha_of <- function(X) {
  k <- ncol(X)
  k / (k - 1) * (1 - sum(apply(X, 2L, var)) / var(rowSums(X)))
}

# The items that run the other way have -1. Their correlation with the rest cannot tell, because the
# rest is mixed itself: with five of ten items reversed it is negative for all ten. So one item after
# another is turned round, always the one that gains most, until the sum of the items varies as much as
# it can. The smaller group is then the one that runs the other way.
directions_of <- function(X) directions_in(cov(X))
directions_in <- function(S) {
  way <- rep(1, ncol(S))
  for (step in seq_len(20L * ncol(S))) {
    turned <- S * tcrossprod(way)
    rest <- rowSums(turned) - diag(S)
    if (min(rest) >= -1e-10 * sum(diag(S))) break
    way[[which.min(rest)]] <- -way[[which.min(rest)]]
  }
  others <- sum(way < 0)
  if (2 * others > length(way) || (2 * others == length(way) && way[[1L]] < 0)) -way else way
}

# An item belongs to the others from a correlation of .30 with them.
BELONGS <- 0.3
about_the_items <- function(X) {
  items <- colnames(X)
  axes <- fewest_axes(cor(X), nrow(X))
  if (axes > 1L) note("several_axes", axes)
  way <- directions_of(X)
  turned <- sweep(X, 2L, way, "*")
  for (i in seq_along(items)) {
    rest <- rowSums(turned[, -i, drop = FALSE])
    r <- if (is_constant(rest)) 0 else cor(turned[, i], rest)
    if (r >= BELONGS && way[[i]] < 0) note("reversed_item", items[[i]])
    # An item of another axis is weakly linked to the rest and still a good item.
    if (r < BELONGS && axes == 1L) note("weak_item", items[[i]])
  }
}

reliability <- function(data) {
  items <- opts$variables
  data <- complete_rows(data[items])
  if (nrow(data) < 3L) fail("too_few_rows")
  for (v in items) if (is_constant(data[[v]])) fail("constant_column", v)
  X <- as.matrix(data)
  k <- ncol(X)
  if (var(rowSums(X)) == 0) fail("constant_total")
  r <- cor(X)
  mean_r <- mean(r[lower.tri(r)])
  alpha <- alpha_of(X)
  n <- nrow(X)
  # Feldt's interval.
  ci <- 1 - (1 - alpha) * qf(rev(ENDS), n - 1, (n - 1) * (k - 1))
  put("reliability", "scale", alpha = alpha, ci_low = ci[[1L]], ci_high = ci[[2L]], alpha_std = k * mean_r / (1 + (k - 1) * mean_r), items = k)
  for (i in seq_len(k)) {
    rest <- rowSums(X[, -i, drop = FALSE])
    item_r <- if (is_constant(rest)) NA_real_ else cor(X[, i], rest)
    put("items", items[[i]],
      mean = mean(X[, i]), sd = sd(X[, i]), item_total_r = item_r,
      alpha_if_deleted = if (k > 2L) alpha_of(X[, -i, drop = FALSE]) else NA_real_,
      n = n, scale_mean = mean(rest), scale_var = var(rest)
    )
  }
  about_the_items(X)
}

# The items of each axis, then the axes themselves. Items arrive as they enter the axis score, so a
# reverse-worded item is already turned round; its counts are turned back to what people answered.
item_table <- function(data) {
  axes <- opts[["axes"]]
  # A total averages the scores of axes. It has no items of its own to count.
  is_total <- axes %in% opts[["totals"]]
  option <- function(name, a) opts[[paste0(name, "_", a)]]
  ranges <- lapply(axes, function(a) as.numeric(option("range", a)))
  # Averages that are equal on paper must share a rank and a level.
  on_paper <- function(x) signif(x, 12L)
  # Bands of equal width, one for each option of a scale of 3 to 7: with five, 1 to 1.80, up to 2.60 ...
  # The person can ask for 3, 5 or 7 levels on any scale, or for none.
  level_of <- function(m, lo, hi) {
    k <- if (is.null(opts$levels)) hi - lo + 1 else as.numeric(opts$levels)
    if (!k %in% 3:7) return(rep(NA_real_, length(m)))
    edges <- on_paper(lo + seq_len(k - 1) * (hi - lo) / k)
    vapply(on_paper(m), function(v) 1 + sum(v > edges), 0)
  }
  # The share of the highest possible mean has a meaning only when answers start at 1.
  weight_of <- function(m, lo, hi) if (lo == 1) 100 * m / hi else rep(NA_real_, length(m))
  used <- unique(c(axes[is_total], unlist(lapply(axes[!is_total], function(a) option("items", a)))))
  put("_n", "used", value = sum(rowSums(!is.na(data[used])) > 0L))
  for (i in which(!is_total)) {
    a <- axes[[i]]
    items <- option("items", a)
    reversed <- items %in% option("reversed", a)
    lo <- ranges[[i]][[1L]]
    hi <- ranges[[i]][[2L]]
    x <- lapply(items, function(v) data[[v]][!is.na(data[[v]])])
    empty <- lengths(x) == 0L
    if (any(empty)) fail("no_values", items[[which(empty)[[1L]]]])
    for (j in seq_along(items)) {
      answered <- if (reversed[[j]]) lo + hi - x[[j]] else x[[j]]
      for (o in seq(hi, lo)) {
        # The first item lends the words of its answers to the headings.
        ref <- level_ref(items[[1L]], if (reversed[[1L]]) lo + hi - o else o)
        cells <- list(sum(answered == o), 100 * sum(answered == o) / length(answered))
        names(cells) <- paste(c("count", "percent"), ref, sep = "|")
        do.call(put, c(list(paste0("item_counts:", a), items[[j]]), cells))
      }
    }
    m <- vapply(x, mean, 0)
    weight <- weight_of(m, lo, hi)
    rank <- rank(-on_paper(m), ties.method = "min")
    level <- level_of(m, lo, hi)
    for (j in seq_along(items)) {
      put(paste0("item_scores:", a), items[[j]], n = length(x[[j]]), mean = m[[j]], sd = sd(x[[j]]),
        weight = weight[[j]], rank = rank[[j]], level = level[[j]])
    }
  }
  scores <- lapply(axes, function(a) data[[a]][!is.na(data[[a]])])
  m <- vapply(scores, mean, 0)
  same_scale <- sum(!is_total) > 1L && length(unique(ranges[!is_total])) == 1L
  rank <- rep(NA_real_, length(m))
  if (same_scale) rank[!is_total] <- rank(-on_paper(m[!is_total]), ties.method = "min")
  for (i in seq_along(axes)) {
    r <- ranges[[i]]
    put("axis_scores", axes[[i]], n = length(scores[[i]]), mean = m[[i]], sd = sd(scores[[i]]),
      weight = weight_of(m[[i]], r[[1L]], r[[2L]]), rank = rank[[i]], level = level_of(m[[i]], r[[1L]], r[[2L]]))
  }
}

# What to know about the people behind a result, whatever the analysis: very few of them, many left out
# because an answer is missing, or one value so far from the rest that it may be a typing mistake.
# Nothing here changes a number.
FEW_USED <- 10
MANY_LEFT_OUT <- 0.2
FAR_BOXES <- 10
# Analyses whose rows are not people, or that say this themselves.
NO_WORD_ON_FEW <- c("descriptives", "item_table", "answer_signs", "trend_change", "recipes", "choices", if (identical(opts$task, "experts")) "raters")
SAID_ALREADY <- c("tiny_groups", "small_groups", "small_sample", "few_rows_per_predictor", "few_for_factors", "few_people", "few_events",
  "small_known", "tiny_outcome", "small_outcome", "few_shared_cases", "few_twice", "few_places", "people_per_factor", "theory_small_groups",
  "few_in_answer", "small_choice")
# Analyses that use distances between values, so that one far value can decide them.
USES_DISTANCES <- c("descriptives", "compare_groups", "repeated", "correlation", "regression", "reliability", "mediation", "moderation", "pls", "sem", "sem_with_groups", "sem_ordered", "sem_everyone",
  "theories", "cause_map", "ask", "prediction", "nested", "growth", "missing_answers", "profiles", "fairness", "agreement", "importance",
  "turning", "logistic", "factorial", "find_factors", "outcomes", "steadiness", "mixed_design", "manova", "pair_links", "blocks", "partial", "known_number",
  "many_answers", "counts", "waiting", "weighted", "who_missing", "clusters", "must_have", "method_bias")
# The one value that is further from the next one than three times the width of all the others.
FAR_ALONE <- 3
alone_of <- function(x) {
  values <- sort(unique(x))
  k <- length(values)
  if (length(x) < 20L || k < 3L) return(NULL)
  steps <- diff(values)
  above <- steps[[k - 1L]] > FAR_ALONE * (values[[k - 1L]] - values[[1L]])
  below <- steps[[1L]] > FAR_ALONE * (values[[k]] - values[[2L]])
  end <- if (above) values[[k]] else if (below) values[[1L]] else return(NULL)
  # Many people with the same far answer are no typing mistake.
  if (sum(x == end) <= max(1, 0.02 * length(x))) end
}
about_the_people <- function(data) {
  written <- do.call(rbind, out)
  said <- function(code) written[written[, 1L] == "_note" & written[, 2L] == code, 4L]
  used <- as.numeric(written[written[, 1L] == "_n", 4L])
  if (length(used) > 0L && used[[length(used)]] < FEW_USED && !mode %in% NO_WORD_ON_FEW && !any(written[written[, 1L] == "_note", 2L] %in% SAID_ALREADY)) {
    note("few_people_used", used[[length(used)]])
  }
  lost <- as.numeric(said("excluded_rows"))
  if (length(lost) > 0L && lost[[1L]] > MANY_LEFT_OUT * nrow(data)) {
    note("many_left_out", round(100 * lost[[1L]] / nrow(data)))
    note("most_missing", names(data)[[which.max(colSums(is.na(data)))]])
  }
  if (mode %in% USES_DISTANCES && !any(c("spearman", "kendall") == opts$method)) for (v in names(data)) {
    # Of the times until something happens only the order counts, so a very late one weighs no more than any other late one.
    if (mode == "waiting" && v == opts$outcome) next
    x <- data[[v]][!is.na(data[[v]])]
    if (!v %in% c(opts$group, opts$second, opts$categorical)) {
      # Where most answers are equal the middle half has no width. Then 44 for 4 shows by its distance to all the others.
      far <- alone_of(x)
      if (!is.null(far)) {
        note("far_value", paste(v, level_ref(v, far), sep = "|"))
        next
      }
    }
    if (length(unique(x)) < 5L) next
    box <- quantile(x, c(0.25, 0.75), type = 6, names = FALSE)
    beyond <- pmax(box[[1L]] - x, x - box[[2L]])
    if (box[[2L]] > box[[1L]] && max(beyond) > FAR_BOXES * (box[[2L]] - box[[1L]])) note("far_value", paste(v, level_ref(v, x[[which.max(beyond)]]), sep = "|"))
  }
}

if (mode %in% c("mediation", "moderation", "theories", "cause_map", "ask", "prediction", "pls", "sem", "sem_with_groups", "sem_ordered", "sem_everyone", "nested", "growth", "missing_answers", "profiles", "fairness")) source("models.R", encoding = "UTF-8")
if (mode == "mediation") source("moderated_mediation.R", encoding = "UTF-8")
if (mode %in% c("mediation", "moderation")) for (part in c("estimates.R", "answers.R")) source(part, encoding = "UTF-8")
if (mode %in% c("nested", "growth") || identical(opts$base, "repeated")) source("mixed.R", encoding = "UTF-8")
if (identical(opts$base, "mediation")) source("models.R", encoding = "UTF-8")
if (mode == "missing_answers") source("missing.R", encoding = "UTF-8")
if (mode == "profiles") for (part in c("share.R", "profiles.R")) source(part, encoding = "UTF-8")
if (mode == "readers") source("readers.R", encoding = "UTF-8")
if (mode == "prediction") source("prediction.R", encoding = "UTF-8")
if (mode == "pls") for (part in c("share.R", "pls.R", "pls_detail.R", "pls_printout.R", "pls_more.R", "pls_predict.R", "pls_parts.R", "pls_moderated.R")) source(part, encoding = "UTF-8")
if (mode == "sem") for (part in c("share.R", "pls.R", "sem.R", "pls_detail.R", "pls_printout.R", "sem_printout.R")) source(part, encoding = "UTF-8")
if (mode == "sem_with_groups") for (part in c("share.R", "pls.R", "sem.R", "pls_detail.R", "pls_printout.R", "sem_printout.R", "fairness.R", "sem_groups.R")) source(part, encoding = "UTF-8")
if (mode == "sem_ordered") for (part in c("pls.R", "sem.R", "pls_detail.R", "pls_printout.R", "sem_ordered.R")) source(part, encoding = "UTF-8")
if (mode == "sem_everyone") for (part in c("pls.R", "sem.R", "pls_detail.R", "pls_printout.R", "sem_ordered.R", "sem_everyone.R")) source(part, encoding = "UTF-8")
if (mode == "fairness") for (part in c("pls.R", "sem.R", "fairness.R")) source(part, encoding = "UTF-8")
if (mode == "method_bias") for (part in c("factors.R", "method_bias.R")) source(part, encoding = "UTF-8")
if (mode == "theories") source("theories.R", encoding = "UTF-8")
if (mode == "cause_map") source("cause_map.R", encoding = "UTF-8")
source("tests.R", encoding = "UTF-8")
extras <- c("agreement", "importance", "turning", "answer_signs")
if (mode %in% extras) source("models.R", encoding = "UTF-8")
if (mode %in% extras) source("extras.R", encoding = "UTF-8")
if (mode == "shake") source("shake.R", encoding = "UTF-8")
if (startsWith(mode, "published_")) source("published.R", encoding = "UTF-8")
if (mode %in% c("logistic", "factorial", "checkup")) for (part in c("models.R", paste0(mode, ".R"))) source(part, encoding = "UTF-8")
if (mode %in% c("find_factors", "reliability", "steadiness")) source("factors.R", encoding = "UTF-8")
if (mode %in% c("raters", "steadiness")) source("models.R", encoding = "UTF-8")
if (mode %in% c("raters", "outcomes")) source(paste0(mode, ".R"), encoding = "UTF-8")
if (mode == "steadiness") for (part in c("raters.R", "steady.R")) source(part, encoding = "UTF-8")
if (mode %in% c("mixed_design", "manova")) for (part in c("models.R", "factorial.R", paste0(mode, ".R"))) source(part, encoding = "UTF-8")
if (mode == "pair_links") for (part in c("models.R", "pair_links.R")) source(part, encoding = "UTF-8")
if (mode %in% c("blocks", "partial")) for (part in c("models.R", "blocks.R")) source(part, encoding = "UTF-8")
if (mode %in% c("known_number", "many_choices")) source("counting.R", encoding = "UTF-8")
later <- c("many_answers", "counts", "waiting")
if (mode %in% later) for (part in c("models.R", "estimates.R", paste0(sub("many_", "", mode), ".R"))) source(part, encoding = "UTF-8")
if (mode == "weighted") source("weighted.R", encoding = "UTF-8")
if (mode == "who_missing") for (part in c("models.R", "logistic.R", "who_missing.R")) source(part, encoding = "UTF-8")
if (mode %in% c("test_items", "preferences", "answer_map", "trend_change", "clusters")) source(paste0(mode, ".R"), encoding = "UTF-8")
if (mode == "published_studies") source("studies.R", encoding = "UTF-8")
if (mode %in% c("must_have", "recipes", "choices")) source(paste0(mode, ".R"), encoding = "UTF-8")
if (mode == "published_model") for (part in c("sem.R", "joint_model.R")) source(part, encoding = "UTF-8")
data <- utils::read.csv("data.csv", colClasses = "numeric", na.strings = "NA")
switch(mode,
  descriptives = descriptives(data),
  compare_groups = compare_groups(data),
  compare_ranks = compare_ranks(data),
  repeated = repeated(data),
  repeated_ranks = repeated_ranks(data),
  association = association(data),
  mcnemar = mcnemar(data),
  correlation = correlation(data),
  shake = shake(data),
  regression = regression(data),
  reliability = reliability(data),
  item_table = item_table(data),
  mediation = mediation(data),
  moderation = moderation(data),
  pls = pls(data),
  sem = sem(data),
  sem_with_groups = sem_with_groups(data),
  sem_ordered = sem_ordered(data),
  sem_everyone = sem_everyone(data),
  theories = theories(data),
  cause_map = cause_map(data),
  ask = ask(data),
  prediction = prediction(data),
  nested = nested(data),
  growth = growth(data),
  missing_answers = missing_answers(data),
  profiles = profiles(data),
  readers = readers(data),
  fairness = fairness(data),
  method_bias = method_bias(data),
  agreement = agreement(data),
  importance = importance(data),
  turning = turning(data),
  answer_signs = answer_signs(data),
  published_groups = published_groups(data),
  published_matrix = published_matrix(data),
  published_check = published_check(data),
  logistic = logistic(data),
  factorial = factorial_groups(data),
  checkup = checkup(data),
  find_factors = find_factors(data),
  raters = raters(data),
  outcomes = outcomes(data),
  steadiness = steadiness(data),
  mixed_design = mixed_design(data),
  manova = manova(data),
  pair_links = pair_links(data),
  blocks = blocks(data),
  partial = partial(data),
  known_number = known_number(data),
  many_choices = many_choices(data),
  many_answers = many_answers(data),
  counts = counts(data),
  waiting = waiting(data),
  weighted = weighted(data),
  who_missing = who_missing(data),
  test_items = test_items(data),
  preferences = preferences(data),
  answer_map = answer_map(data),
  trend_change = trend_change(data),
  clusters = clusters(data),
  published_studies = published_studies(data),
  must_have = must_have(data),
  recipes = recipes(data),
  choices = choices(data),
  published_model = published_model(data),
  stop("Unknown mode: ", mode)
)
if (!startsWith(mode, "published_")) about_the_people(data)
put("_r", "version", value = as.character(getRversion()))
write_result()
