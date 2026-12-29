# Thesis Studio: "shake the result". The main analysis again under every other choice that a
# careful researcher could defend. Read by analyze_data.R, which describes the contract.
#
# The choices and their order are fixed here, before any number is seen: each way of testing, with
# each rule for values that are far from the rest and, in a regression, each set of the factors that
# the person called debatable. Every way is put out, also when it could not be calculated. The
# order never depends on a result, and nothing here picks a way.

ALPHA <- 0.05
# Coefficients drawn from their errors cost next to nothing, so chance is kept out of the third digit.
COEFFICIENT_DRAWS <- 100000L

# Outside the box plot's whiskers: `times` lengths of the box beyond its ends. A box without
# length says nothing about what is far.
outside_box <- function(x, times) {
  q <- quantile(x, c(0.25, 0.75), type = 6, names = FALSE)
  if (q[[2L]] - q[[1L]] <= 1e-10 * max(abs(x))) return(rep(FALSE, length(x)))
  reach <- times * (q[[2L]] - q[[1L]]) * (1 + 1e-10)
  x < q[[1L]] - reach | x > q[[2L]] + reach
}

# One way: its number, its interval, p, and the direction (1, -1, or 0 when there is none). `other`: of a
# test to one side, the p of the side that the answers do not lean to.
way <- function(estimate = NA_real_, low = NA_real_, high = NA_real_, p = NA_real_, direction = 0, other = 1 - p) {
  list(estimate = estimate, ci_low = low, ci_high = high, p = p, direction = direction, other = other)
}

# The debated factors left out in every combination, the whole model first.
sets_of <- function(debated) {
  sets <- list(character())
  for (v in debated) sets <- c(sets, lapply(sets, function(s) c(s, v)))
  sets[order(lengths(sets))]
}

# The typical difference between a person of one group and a person of the other (Hodges and
# Lehmann), with the interval that belongs to the rank test.
typical_difference <- function(a, b) {
  # All pairs of very large groups do not fit in memory; evenly spaced people stand for them.
  thin <- function(x) if (length(x) > 4000L) quantile(x, (seq_len(4000L) - 0.5) / 4000, type = 6, names = FALSE) else x
  gaps <- sort(as.vector(outer(thin(a), thin(b), "-")))
  ranks <- rank(on_paper(c(a, b)))
  total <- length(ranks)
  pairs <- length(a) * length(b)
  spread <- pairs / total * (total * (total + 1) / 12 - tie_sum(ranks) / (12 * (total - 1)))
  # The share of all pairs left outside at each end.
  cut <- max(0, (pairs / 2 - qnorm(ENDS[[2L]]) * sqrt(spread)) / pairs)
  at <- max(1L, floor(cut * length(gaps)))
  c(median(gaps), gaps[[at]], gaps[[length(gaps) + 1L - at]])
}

shake_groups <- function(data) {
  yv <- opts$outcome
  gv <- opts$group
  data <- complete_rows(data[c(yv, gv)])
  y <- data[[yv]]
  levels <- sort(unique(data[[gv]]))
  k <- length(levels)
  if (k < 2L) fail("need_two_groups", gv)
  if (k > 20L) fail("too_many_groups", gv)
  if (SIDES == 1L && k > 2L) fail("one_side_needs_two", gv)
  if (is_constant(y)) fail("constant_column", yv)
  g <- factor(data[[gv]], levels = levels)
  if (any(table(g) < 2)) fail("group_too_small", level_ref(gv, levels[[which(table(g) < 2)[[1L]]]]))
  if (k == 2L) note("compared", paste(level_ref(gv, levels[[1L]]), level_ref(gv, levels[[2L]]), sep = "|"))
  far <- function(times) as.logical(ave(as.numeric(y), g, FUN = function(x) outside_box(x, times)))
  tests <- if (identical(opts$ranks, "yes")) c("ranks", "welch", "equal") else c("welch", "equal", "ranks")

  try_way <- function(test, keep, dropped) {
    y <- y[keep]
    g <- g[keep]
    n <- as.numeric(table(g))
    if (any(n < 2) || is_constant(y)) return(way())
    if (test == "ranks") {
      y <- on_paper(y)
      ranks <- rank(y)
      total <- sum(n)
      spread <- total * (total + 1) / 12 - tie_sum(ranks) / (12 * (total - 1))
      sums <- as.numeric(tapply(ranks, g, sum))
      if (k > 2L) {
        h <- sum(n * (sums / n - (total + 1) / 2)^2) / spread
        return(way(h / (total - 1), p = pchisq(h, k - 1, lower.tail = FALSE)))
      }
      pairs <- n[[1L]] * n[[2L]]
      above <- sums[[1L]] - n[[1L]] * (n[[1L]] + 1) / 2 - pairs / 2
      p <- if (total <= EXACT_LIMIT) exact_rank_sum(ranks, n[[1L]], sums[[1L]]) else chance_of(above / sqrt(spread * pairs / total))
      typical <- typical_difference(y[g == levels[[1L]]], y[g == levels[[2L]]])
      # Half a step further leaves out the order that was seen, which counts on both sides.
      other <- 1 - if (total <= EXACT_LIMIT) exact_rank_sum(ranks, n[[1L]], sums[[1L]] + sign(above) / 2) else p
      return(way(typical[[1L]], typical[[2L]], typical[[3L]], p, sign(above), other))
    }
    s <- as.numeric(tapply(y, g, function(x) if (is_constant(x)) 0 else sd(x)))
    if (all(s == 0)) return(way())
    if (k == 2L) {
      tt <- t.test(y[g == levels[[1L]]], y[g == levels[[2L]]], var.equal = test == "equal", conf.level = LEVEL)
      gap <- tt$estimate[[1L]] - tt$estimate[[2L]]
      return(way(gap, tt$conf.int[[1L]], tt$conf.int[[2L]], tt$p.value * SIDES / 2, sign(gap)))
    }
    if (test == "welch" && any(s == 0)) return(way())
    a <- anova(lm(y ~ g))
    p <- if (test == "equal") a[["Pr(>F)"]][[1L]] else oneway.test(y ~ g, var.equal = FALSE)$p.value
    way(a[["Sum Sq"]][[1L]] / sum(a[["Sum Sq"]]), p = p)
  }
  put_ways(tests, list(all = rep(TRUE, length(y)), no_extreme = !far(3), no_far = !far(1.5)), list(character()), try_way)
}

shake_pair <- function(data) {
  vars <- opts$variables
  pair <- opts$focal
  if (identical(opts$rows, "complete")) data <- data[stats::complete.cases(data[vars]), , drop = FALSE]
  data <- complete_rows(data[pair])
  x <- data[[1L]]
  y <- data[[2L]]
  if (length(x) < 3L) fail("too_few_rows", paste(pair, collapse = "|"))
  for (v in pair) if (is_constant(data[[v]])) fail("constant_column", v)
  far <- function(times) outside_box(x, times) | outside_box(y, times)

  try_way <- function(method, keep, dropped) {
    x <- x[keep]
    y <- y[keep]
    n <- length(x)
    if (n < 3L || is_constant(x) || is_constant(y)) return(way())
    found <- relation_of(x, y, method)
    way(found$r, found$ci[[1L]], found$ci[[2L]], found$p, sign(found$r))
  }
  put_ways(unique(c(opts$method, "pearson", "spearman")), list(all = rep(TRUE, length(x)), no_extreme = !far(3), no_far = !far(1.5)), list(character()), try_way)
}

# The middle of the change of a person: of the averages of every two changes (Hodges and Lehmann), with the interval that
# belongs to the signed ranks.
typical_change <- function(d) {
  # All pairs of very many people do not fit in memory; evenly spaced changes stand for them.
  if (length(d) > 4000L) d <- quantile(d, (seq_len(4000L) - 0.5) / 4000, type = 6, names = FALSE)
  n <- length(d)
  halves <- sort(outer(d, d, "+")[lower.tri(diag(n), diag = TRUE)] / 2)
  moved <- d[d != 0]
  spread <- sqrt(n * (n + 1) * (2 * n + 1) / 24 - tie_sum(rank(on_paper(abs(moved)))) / 48)
  at <- max(1L, floor(length(halves) / 2 - qnorm(ENDS[[2L]]) * spread))
  c(median(halves), halves[[at]], halves[[length(halves) + 1L - at]])
}

# Two measurements of the same people. The question is how far the people change, so far values are judged by the change.
shake_twice <- function(data) {
  vars <- opts$variables
  if (length(vars) != 2L) fail("choose_columns")
  data <- data[vars]
  whole <- stats::complete.cases(data)
  pairs <- complete_rows(data)
  a <- pairs[[1L]]
  b <- pairs[[2L]]
  if (length(a) < 2L) fail("too_few_rows")
  d <- differences(a, b)
  if (all(d == 0)) fail("no_differences")
  if (no_spread(d, a)) fail("constant_difference")
  note("compared", paste(vars, collapse = "|"))
  far <- function(times) outside_box(d, times)

  try_way <- function(test, keep, dropped) {
    d <- d[keep]
    n <- length(d)
    if (n < 2L || all(d == 0)) return(way())
    if (test == "paired") {
      if (no_spread(d, a[keep])) return(way())
      tt <- t.test(d, conf.level = LEVEL)
      return(way(mean(d), tt$conf.int[[1L]], tt$conf.int[[2L]], tt$p.value * SIDES / 2, sign(mean(d))))
    }
    moved <- d[d != 0]
    ranks <- rank(on_paper(abs(moved)))
    up <- sum(ranks[moved > 0])
    above <- up - sum(ranks) / 2
    # The page of the main analysis goes by the exact p for as many people as it is worked out for.
    exact <- length(moved) <= EXACT_LIMIT
    p <- if (exact) exact_signed_rank(ranks, up) else signed_ranks(a[keep], b[keep])$p
    # Half a step further leaves out the order that was seen, which counts on both sides.
    other <- 1 - if (exact) exact_signed_rank(ranks, up + sign(above) / 2) else p
    typical <- typical_change(d)
    way(typical[[1L]], typical[[2L]], typical[[3L]], p, sign(above), other)
  }
  # The same average change, from everybody who answered at least once. Errors that take each person as one piece hold also
  # where the two measurements are not equally spread; with nobody missing they are those of the paired test.
  gaps <- xor(is.na(data[[1L]]), is.na(data[[2L]]))
  with_gaps <- function() {
    who <- which(whole | gaps)
    y <- c(rbind(data[[1L]][who], data[[2L]][who]))
    given <- !is.na(y)
    y <- y[given]
    id <- rep(seq_along(who), each = 2L)[given]
    X <- cbind(constant = 1, change = rep(c(0.5, -0.5), length(who))[given])
    fit <- fit_mixed(y, X, matrix(1, length(y), 1L), id)
    fit$by_place <- errors_by_place(fit)
    change <- mixed_estimate(fit, c(0, 1))
    way(change$b, change$ci_low, change$ci_high, change$p * SIDES / 2, sign(change$b))
  }
  note("far_with_gaps", sum(gaps))
  added <- if (any(gaps)) list(list(test = "paired", rule = "with_gaps", n = sum(whole | gaps), try = with_gaps))
  main_side <- put_ways(if (identical(opts$ranks, "yes")) c("signed", "paired") else c("paired", "signed"),
    list(all = rep(TRUE, length(d)), no_extreme = !far(3), no_far = !far(1.5)), list(character()), try_way, added)

  # Another question, which has no place among the ways: whether more people went one way than the other, however far.
  first <- sum(d > 0)
  moved <- sum(d != 0)
  range <- binom.test(first, moved, conf.level = LEVEL)$conf.int
  # To one side it asks about the side of the main analysis, as every way does.
  fewer <- if (SIDES == 2L || main_side == 0) min(first, moved - first) else if (main_side > 0) moved - first else first
  put("shake_beside", "sign", percent = 100 * first / moved, low_percent = 100 * range[[1L]], high_percent = 100 * range[[2L]],
    p = min(1, SIDES * pbinom(fewer, moved, 0.5)), n = moved)
}

shake_regression <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  data <- complete_or_means(data[c(yv, xs)], opts$categorical)
  y <- data[[yv]]
  if (length(y) < 3L) fail("too_few_rows")
  if (is_constant(y)) fail("constant_column", yv)
  # The columns of the model, and the factor that each belongs to.
  X <- list()
  from <- character()
  for (v in xs) {
    x <- data[[v]]
    if (is_constant(x)) fail("constant_column", v)
    if (v %in% opts$categorical) {
      levels <- sort(unique(x))
      if (length(levels) > 20L) fail("too_many_groups", v)
      for (l in levels[-1L]) X[[level_ref(v, l)]] <- as.numeric(x == l)
      if (startsWith(opts$focal, paste0(v, "="))) note("compared", paste(opts$focal, level_ref(v, levels[[1L]]), sep = "|"))
      from <- c(from, rep(v, length(levels) - 1L))
    } else {
      X[[v]] <- x
      from <- c(from, v)
    }
  }
  X <- do.call(cbind, X)
  if (length(y) <= ncol(X) + 1L) fail("too_few_rows")
  focal <- opts$focal
  if (!focal %in% colnames(X)) fail("choose_columns")
  whole <- lm(y ~ X)
  if (anyNA(coef(whole))) fail("overlapping_predictors", colnames(X)[which(is.na(coef(whole)[-1L]))[[1L]]])
  # Judged once, in the main model, so that every set of factors is tried on the same people.
  outer <- unname(rstudent(whole))
  pull <- unname(cooks.distance(whole))
  people <- list(
    all = rep(TRUE, length(y)),
    no_residual = !(is.finite(outer) & abs(outer) > 3),
    no_pull = !(is.finite(pull) & pull > 4 / length(y))
  )
  try_way <- function(errors, keep, dropped) {
    y <- y[keep]
    X <- X[keep, !from %in% dropped, drop = FALSE]
    # A group that nobody is left in has no column.
    X <- X[, colnames(X) == focal | apply(X, 2L, function(x) !is_constant(x)), drop = FALSE]
    df <- length(y) - ncol(X) - 1L
    if (df < 1L || is_constant(y) || is_constant(X[, focal])) return(way())
    fit <- lm(y ~ X)
    if (anyNA(coef(fit))) return(way())
    e <- residuals(fit)
    if (sum(e^2) <= 1e-20 * sum((y - mean(y))^2)) return(way())
    at <- match(focal, colnames(X)) + 1L
    b <- coef(fit)[[at]]
    # The row of (X'X)^-1 X' that gives this coefficient.
    weights <- backsolve(qr.R(fit$qr), t(qr.Q(fit$qr)))[at, ]
    se <- if (errors == "usual") sqrt(sum(weights^2) * sum(e^2) / df) else {
      free <- 1 - hatvalues(fit)
      if (any(free < 1e-8)) return(way())
      sqrt(sum((weights * e / free)^2))
    }
    half <- qt(ENDS[[2L]], df) * se
    way(b, b - half, b + half, 2 * pt(-abs(b / se), df), sign(b))
  }
  put_ways(if (identical(opts$errors, "hc3")) c("hc3", "usual") else c("usual", "hc3"), people, sets_of(opts$debated), try_way)
}

# A calculation that may have no answer in one of the ways: what would stop the main analysis gives NULL here.
if_it_can <- function(calculate) {
  stops <- fail
  on.exit(fail <<- stops)
  fail <<- function(code, ref = "") stop(code)
  tryCatch(calculate(), error = function(e) NULL)
}

# An indirect relationship: one route through the mediators, or all routes together. It has no p. Its interval says
# whether zero is left out, so the ways are kinds of interval, people, and the held factors that the person called debatable.
shake_routes <- function(data) {
  y <- opts$outcome
  ms <- opts$mediators
  k <- length(ms)
  serial <- identical(opts$order, "serial") && k > 1L
  data <- complete_rows(data[c(y, opts$focal, ms, opts$covariates)])
  if (nrow(data) < 3L) fail("too_few_rows")
  for (v in c(ms, y)) check_quantity(data[[v]], v)
  X <- code_focal(data)
  C <- code_covariates(data)
  M <- as.matrix(data[ms])
  Y <- data[[y]]
  held <- sub("=.*$", "", colnames(C))
  every <- routes(k, serial)
  asked <- if (is.null(opts$route)) every else list(match(opts$route, ms))
  at <- match(asked, lapply(every, as.integer))
  if (anyNA(at)) fail("choose_columns")

  # Every equation of the model: the result it leads to, and its columns.
  equations <- function(keep = TRUE, dropped = character()) {
    rows <- if (isTRUE(keep)) seq_along(Y) else which(keep)
    stay <- C[rows, !held %in% dropped, drop = FALSE]
    # A group that nobody is left in has no column. Without the group that the others are held against, the first of those takes its place.
    stay <- stay[, apply(stay, 2L, function(x) !is_constant(x)), drop = FALSE]
    back <- rev(seq_len(ncol(stay)))
    known <- qr(cbind(1, stay[, back, drop = FALSE]))
    stay <- stay[, sort(back[known$pivot[seq_len(known$rank)][-1L] - 1L]), drop = FALSE]
    before <- function(i) if (serial) M[rows, seq_len(i - 1L), drop = FALSE] else M[rows, 0L, drop = FALSE]
    c(lapply(seq_len(k), function(i) list(y = M[rows, i], X = cbind(X[rows, , drop = FALSE], before(i), stay))),
      list(list(y = Y[rows], X = cbind(X[rows, , drop = FALSE], M[rows, , drop = FALSE], stay))))
  }
  whole <- lapply(equations(), function(e) fit_ols(e$y, e$X))
  # Judged once, in every equation of the main model.
  fits <- lapply(whole, function(f) lm(f$y ~ f$X))
  beyond <- function(of, limit) Reduce(`|`, lapply(fits, function(f) {
    x <- unname(of(f))
    is.finite(x) & abs(x) > limit
  }))
  people <- list(all = rep(TRUE, length(Y)), no_residual = !beyond(rstudent, 3), no_pull = !beyond(cooks.distance, 4 / length(Y)))

  # The slopes that a route is made of, drawn from what each equation says of its coefficients and their errors.
  by_draws <- function(all) {
    samples <- COEFFICIENT_DRAWS
    set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
    drawn <- lapply(all, function(e) {
      f <- fit_ols(e$y, e$X)
      own <- intersect(c(colnames(X), ms), names(f$b))
      sweep(matrix(rnorm(samples * length(own)), samples) %*% chol(f$V[own, own, drop = FALSE]), 2L, f$b[own], "+")
    })
    Reduce(`+`, lapply(every[at], function(route) {
      stops <- c(colnames(X), ms[route])
      Reduce(`*`, lapply(seq_along(stops), function(i) drawn[[c(route, k + 1L)[[i]]]][, stops[[i]]]))
    }))
  }
  # Three kinds of interval stand on one drawing of the same people.
  last <- NULL
  drawn_for <- function(keep, dropped) {
    if (!is.null(last) && identical(last$keep, keep) && identical(last$dropped, dropped)) return(last)
    found <- if_it_can(function() {
      all <- equations(keep, dropped)
      if (is_constant(X[keep, ]) || any(vapply(all, function(e) is_constant(e$y) || nrow(e$X) <= ncol(e$X) + 1L, NA))) stop("no model")
      own <- all[[k + 1L]]
      stay <- own$X[, !colnames(own$X) %in% c(colnames(X), ms), drop = FALSE]
      Z <- cbind(1, stay, X[keep, , drop = FALSE], M[keep, , drop = FALSE], own$y)
      slopes <- path_slopes(crossprod(cbind(1, scale(Z[, -1L]))), k, serial)
      value <- sum((route_values(slopes, every) * sd(own$y) / sd(X[keep, ]))[at])
      boot <- boot_routes(Z, k, serial, every)
      if (NROW(boot$values) < boot$samples / 2) stop("too few samples")
      list(value = value, boot = rowSums(boot$values[, at, drop = FALSE]), all = all, dropped_samples = boot$dropped)
    })
    last <<- c(list(keep = keep, dropped = dropped), found)
    last
  }
  try_way <- function(kind, keep, dropped) {
    found <- drawn_for(keep, dropped)
    if (is.null(found$value)) return(c(way(), clear = NA))
    b <- found$value
    ci <- if_it_can(function() switch(kind,
      percentile = quantile(found$boot, ENDS, type = 6, names = FALSE),
      corrected = bias_corrected(found$boot, b),
      monte_carlo = quantile(by_draws(found$all), ENDS, type = 6, names = FALSE)))
    if (is.null(ci) || anyNA(ci)) return(c(way(), clear = NA))
    c(way(b, ci[[1L]], ci[[2L]], direction = sign(b)), clear = ci[[1L]] > 0 || ci[[2L]] < 0, lost = found$dropped_samples)
  }
  kinds <- c("percentile", "corrected", "monte_carlo")
  main <- if (is.null(opts[["corrected"]])) "percentile" else "corrected"
  put_ways(c(main, setdiff(kinds, main)), people, sets_of(opts$debated), try_way)
  note("boot_samples", boot_samples(length(Y)))
  note("boot_seed", BOOT_SEED)
  note("coefficient_draws", COEFFICIENT_DRAWS)

  # Two other questions about the same people, which have no place among the ways.
  one <- setNames(1, colnames(X))
  for (row in c("total_effect", "direct_effect")) {
    e <- estimate(if (row == "total_effect") fit_ols(Y, cbind(X, C)) else whole[[k + 1L]], one)
    put("shake_effects", row, estimate = e$b, ci_low = e$ci_low, ci_high = e$ci_high, p = e$p)
  }
}

# Every way, the main one first, then what they say together and for each choice. `try_way` gets a
# test, the people who stay, and the factors left out. `added`: ways beside this grid, which only one test has.
put_ways <- function(tests, people, sets, try_way, added = NULL) {
  # A rule that leaves nobody out, or the same people as another, is not another way.
  for (rule in names(people)[-1L]) {
    note(paste0("far_", rule), sum(!people[[rule]]))
    others <- people[seq_len(match(rule, names(people)) - 1L)]
    if (any(vapply(others, identical, TRUE, people[[rule]]))) people[[rule]] <- NULL
  }
  ways <- list()
  for (set in sets) for (rule in names(people)) for (test in tests) {
    keep <- people[[rule]]
    found <- try_way(test, keep, set)
    if (!is.finite(found$p)) found$p <- NA_real_
    # Without a p, as for an indirect relationship, the way itself says whether its interval leaves zero out.
    if (is.null(found$clear)) found$clear <- found$p < ALPHA
    ways[[length(ways) + 1L]] <- c(found, list(test = test, rule = rule, set = paste(set, collapse = "|"), n = sum(keep)))
  }
  for (one in added) {
    found <- tryCatch(one$try(), error = function(e) way())
    if (!is.finite(found$p)) found$p <- NA_real_
    found$clear <- found$p < ALPHA
    ways[[length(ways) + 1L]] <- c(found, list(test = one$test, rule = one$rule, set = "", n = one$n))
  }
  # To one side, every way asks about the side of the main one.
  if (SIDES == 1L) for (i in seq_along(ways)) {
    if (ways[[i]]$direction * ways[[1L]]$direction < 0) {
      ways[[i]]$p <- ways[[i]]$other
      ways[[i]]$clear <- ways[[i]]$p < ALPHA
    }
  }
  get <- function(name) unlist(lapply(ways, `[[`, name))
  clear <- get("clear")
  if (is.na(clear[[1L]])) fail("main_not_calculated")
  towards <- get("direction")
  # The same conclusion as the main analysis: a clear result in the same direction, or no clear one.
  same <- if (clear[[1L]]) clear & towards == towards[[1L]] else !clear
  # Without a p a way says nothing. It is not another result either.
  same[is.na(clear)] <- NA
  against <- clear & (towards * towards[[1L]] < 0)
  tested <- !all(is.na(get("p")))
  for (i in seq_along(ways)) {
    w <- ways[[i]]
    # Bootstrap samples without an answer, by the first way (its row) of those that stand on the same samples.
    if (w$test == tests[[1L]] && isTRUE(w$lost > 0)) note(paste0("lost_in_", i), w$lost)
    do.call(put, c(list("shake", paste(c(w$test, w$rule, if (nzchar(w$set)) c("without", w$set)), collapse = "|"),
      estimate = w$estimate, ci_low = w$ci_low, ci_high = w$ci_high), if (tested) list(p = w$p), list(n = w$n, same = as.numeric(same[[i]]))))
  }
  count <- function(row, these) {
    put("shake_choices", row, ways = sum(these), same_result = sum(same[these], na.rm = TRUE),
      other_result = sum(!same[these], na.rm = TRUE), not_calculated = sum(is.na(same[these])))
  }
  count("all_ways", rep(TRUE, length(ways)))
  if (length(tests) > 1L) for (test in tests) count(test, get("test") == test)
  rules <- unique(get("rule"))
  if (length(rules) > 1L) for (rule in rules) count(rule, get("rule") == rule)
  if (length(sets) > 1L) for (set in sets) {
    name <- paste(set, collapse = "|")
    count(if (nzchar(name)) paste0("without|", name) else "all_factors", get("set") == name)
  }
  if (any(against, na.rm = TRUE)) note("opposite_ways", sum(against, na.rm = TRUE))
  invisible(towards[[1L]])
}

shake <- function(data) {
  switch(opts$base, compare_groups = shake_groups(data), correlation = shake_pair(data), repeated = shake_twice(data), mediation = shake_routes(data), regression = shake_regression(data))
}
