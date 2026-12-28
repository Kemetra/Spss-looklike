# Thesis Studio: who is missing from the data, as far as the data can say it. Read by analyze_data.R after models.R
# and logistic.R.
#
# Three things can be compared, and nothing else: people who left something empty with those who answered it, people who
# answered late with those who answered early, and the groups of those who answered with the groups of those who were
# asked or of the population. What nobody measured in the missing people stays unknown, whatever comes out here.

# Differences are always the missing or late people minus the others.
WANTED_POWER <- 0.8
# Fewer missing people than this for each column, and a test of all the columns together finds too much.
PEOPLE_PER_COLUMN <- 10

who_missing <- function(data) {
  if (opts$task %in% c("asked", "population")) against_the_list(data) else two_sides(data, if (opts$task == "late") late_ones(data) else empty_ones(data))
}

# Whoever answered one of the columns was there, so only people with nothing in all of them count as missing.
empty_ones <- function(data) {
  known <- !is.na(data[opts$empty])
  gone <- rowSums(known) == 0
  if (!any(gone)) fail("nobody_missing")
  if (all(gone)) fail("everybody_missing")
  part <- sum(!gone & rowSums(!known) > 0)
  if (part > 0) note("partly_answered", part)
  gone
}

# By the first value that counts as late, or else the later half. People of one moment stay on one side, so the halves
# can differ in size: with one reminder and most answers after it, those after it are the late ones.
late_ones <- function(data) {
  at <- if (is.null(opts$group)) seq_len(nrow(data)) else data[[opts$group]]
  if (all(is.na(at))) fail("no_values", opts$group)
  middle <- sort(at)[[ceiling(sum(!is.na(at)) / 2)]]
  late <- if (!is.null(opts$number)) at >= as.numeric(opts$number) else if (middle < max(at, na.rm = TRUE)) at > middle else at >= middle
  if (length(unique(late[!is.na(late)])) < 2L) fail("no_late_ones")
  late
}

# The smallest difference, in standard deviations, that Welch's test finds in four studies of five when its p-value is
# corrected for this many columns and both sides spread alike. It hangs on these numbers alone and not on what was found.
least_difference <- function(n, columns) {
  df <- sum(1 / n)^2 / sum(1 / (n^2 * (n - 1)))
  limit <- qf(1 - 0.05 / columns, 1, df)
  # The square of t. With two people on one side pt() only approximates (see analyze_data.R), and pf() does not.
  power <- function(d) pf(limit, 1, df, d^2 / sum(1 / n), lower.tail = FALSE)
  tryCatch(suppressWarnings(uniroot(function(d) power(d) - WANTED_POWER, c(0, 5), extendInt = "upX", tol = 1e-9)$root), error = function(e) NA_real_)
}

two_sides <- function(data, gone) {
  asked <- !is.na(gone)
  if (!all(asked)) note("excluded_rows", sum(!asked))
  data <- data[asked, , drop = FALSE]
  gone <- gone[asked]
  put("_n", "used", value = length(gone))
  put("gone_people", "here", n = sum(!gone), percent = 100 * mean(!gone))
  put("gone_people", "gone", n = sum(gone), percent = 100 * mean(gone))
  # Somebody who joined later stands in the file, and the first measurement knows nothing of them.
  blank <- sum(rowSums(!is.na(data[opts$variables])) == 0)
  if (blank > 0) note("nothing_known", blank)
  tests <- list()
  kept <- character()
  few <- FALSE
  few_people <- FALSE
  seen <- !is.na(data[opts$variables])
  if (!any(seen[gone, ]) || !any(seen[!gone, ])) fail("nothing_known_of_gone")
  for (v in opts$variables) {
    known <- !is.na(data[[v]])
    x <- data[[v]][known]
    side <- gone[known]
    if (!any(side)) {
      note("unknown_of_gone", v)
      next
    }
    if (sum(side) < 2L || sum(!side) < 2L || is_constant(x)) {
      note("skipped_outcome", v)
      few_people <- few_people || !is_constant(x)
      next
    }
    # Where all of one side gave one number and all of the other side another, there is no spread to test the averages
    # with. The two numbers are then compared as groups.
    apart <- length(unique(x[side])) == 1L && length(unique(x[!side])) == 1L
    test <- if (v %in% opts$categorical || apart) compare_shares(v, x, side) else compare_means(v, x, side)
    few <- few || sum(side) < 10L || sum(!side) < 10L
    tests[[length(tests) + 1L]] <- test
    kept <- c(kept, v)
  }
  if (length(kept) == 0L) {
    if (few_people) fail("too_few_to_compare")
    fail("constant_column", opts$variables[[which(colSums(seen[gone, , drop = FALSE]) > 0L)[[1L]]]])
  }
  if (few) note("few_missing")
  # One correction for all the columns, whichever test they had.
  holm <- p.adjust(vapply(tests, function(t) t$cells$p, 0), "holm")
  for (i in seq_along(tests)) {
    cells <- tests[[i]]$cells
    at <- match("p", names(cells))
    least <- if (is.null(tests[[i]]$n)) list() else list(least_d = least_difference(tests[[i]]$n, length(tests)))
    do.call(put, c(list(tests[[i]]$table, kept[[i]]), cells[seq_len(at)], p_holm = holm[[i]], cells[-seq_len(at)], least))
  }
  if (length(kept) > 1L) all_together(data[kept], gone)
}

compare_means <- function(v, x, side) {
  # The missing people first, so that a difference says how they differ.
  a <- x[side]
  b <- x[!side]
  n <- c(length(a), length(b))
  s <- c(sd(a), sd(b))
  put("gone_means", v, n_here = n[[2L]], mean_here = mean(b), sd_here = s[[2L]], n_gone = n[[1L]], mean_gone = mean(a), sd_gone = s[[1L]])
  welch <- t.test(a, b, conf.level = LEVEL)
  ci <- cohen_d_ci(t.test(a, b, var.equal = TRUE)$statistic[[1L]], n)
  list(table = "gone_gaps", n = n, cells = list(
    diff = mean(a) - mean(b), ci_low = welch$conf.int[[1L]], ci_high = welch$conf.int[[2L]], t = welch$statistic[[1L]], df = welch$parameter[[1L]], p = welch$p.value,
    cohen_d = (mean(a) - mean(b)) / sqrt(sum((n - 1) * s^2) / (sum(n) - 2)), effect_low = ci[[1L]], effect_high = ci[[2L]]))
}

# The test of a table of counts by the rule of table_test().
counts_chi2 <- function(found) if (found$square) found$chi2 * (found$n - 1) / found$n else found$chi2

counts_p <- function(found, counts) {
  if (!found$exact_leads) pchisq(counts_chi2(found), found$df, lower.tail = FALSE) else if (found$square) fisher.test(counts, conf.int = FALSE)$p.value else simulated_fisher(counts)
}

counts_test <- function(v, counts) {
  found <- table_test(counts)
  p <- counts_p(found, counts)
  if (found$exact_leads) note("exact_used", v)
  if (found$exact_leads && !found$square) note("simulation_seed", SIMULATION_SEED)
  ci <- cramer_v_ci(found$chi2, found$df, found$n)
  list(chi2 = counts_chi2(found), df = found$df, p = p, cramer_v = sqrt(found$chi2 / found$n), effect_low = ci[[1L]], effect_high = ci[[2L]])
}

compare_shares <- function(v, x, side) {
  levels <- sort(unique(x))
  if (length(levels) > 20L) fail("too_many_groups", v)
  counts <- unclass(table(factor(x, levels), factor(side, c(FALSE, TRUE))))
  whole <- colSums(counts)
  for (i in seq_along(levels)) {
    put("gone_shares", paste(v, level_ref(v, levels[[i]]), sep = "|"), n_here = counts[i, 1L], here_percent = 100 * counts[i, 1L] / whole[[1L]],
      n_gone = counts[i, 2L], gone_percent = 100 * counts[i, 2L] / whole[[2L]], lost_percent = 100 * counts[i, 2L] / sum(counts[i, ]))
  }
  list(table = "gone_tests", cells = counts_test(v, counts))
}

# Whether the columns tell the two sides apart when they are taken together (likelihood ratio, logistic regression).
all_together <- function(data, gone) {
  whole <- stats::complete.cases(data)
  data <- data[whole, , drop = FALSE]
  gone <- gone[whole]
  X <- do.call(cbind, lapply(names(data), function(v) {
    x <- data[[v]]
    if (!v %in% opts$categorical) return(matrix(x))
    levels <- sort(unique(x))
    vapply(levels[-1L], function(l) as.numeric(x == l), numeric(length(x)))
  }))
  n <- length(gone)
  if (n < 3L || ncol(X) == 0L || min(sum(gone), sum(!gone)) < PEOPLE_PER_COLUMN * ncol(X)) return(note("few_for_together", PEOPLE_PER_COLUMN * ncol(X)))
  spread <- apply(X, 2L, function(x) !is_constant(x))
  X <- X[, spread, drop = FALSE]
  # An axis beside its total says the same twice; what is left out adds nothing.
  Q <- qr(scale(X))
  X <- X[, sort(Q$pivot[seq_len(Q$rank)]), drop = FALSE]
  fit <- fit_logit(as.numeric(gone), X)
  # A group that left as a whole has no finite slope, yet the likelihood still comes to its highest value.
  left <- if (!is.null(fit)) -2 * fit$logLik else {
    far <- suppressWarnings(glm.fit(cbind(1, scale(X)), as.numeric(gone), family = binomial(), control = list(epsilon = 1e-14, maxit = 200L)))
    # Nothing is left to explain where the columns tell the two sides apart, however far the slopes still run.
    if (!far$converged && far$deviance >= 1e-6) return(note("together_unsettled"))
    far$deviance
  }
  if (left < 1e-6) note("apart_together")
  chi2 <- -2 * log_likelihood(as.numeric(gone), rep(qlogis(mean(gone)), n)) - left
  put("gone_together", "together", n = n, chi2 = chi2, df = ncol(X), p = pchisq(chi2, ncol(X), lower.tail = FALSE))
}

# The groups of those who answered beside what is known of everybody who was asked, or of the population.
against_the_list <- function(data) {
  n <- nrow(data)
  put("_n", "used", value = n)
  counted <- opts$task == "asked"
  total <- if (!is.null(opts$number)) as.numeric(opts$number)
  whole <- lapply(opts$rake, function(v) as.numeric(opts[[paste0("shares_", v)]]))
  if (counted) {
    sums <- unique(c(total, vapply(whole, sum, 0)))
    for (other in sums[-1L]) note("totals_differ", other)
    if (sums[[1L]] < n) fail("fewer_asked")
    put("asked_people", "asked", asked = sums[[1L]], answered = n, rate_percent = 100 * n / sums[[1L]])
  }
  tests <- list()
  for (j in seq_along(opts$rake)) {
    v <- opts$rake[[j]]
    codes <- as.numeric(opts[[paste0("codes_", v)]])
    x <- data[[v]][!is.na(data[[v]])]
    if (length(x) < n) note("group_unknown", v)
    # Groups of which nobody answered have no code in the file; they come last.
    seen <- c(vapply(codes, function(l) sum(x == l), 0), if (length(whole[[j]]) > length(codes)) 0)
    names <- c(paste(v, level_ref(v, codes), sep = "|"), if (length(whole[[j]]) > length(codes)) paste(v, "nobody", sep = "|"))
    know <- whole[[j]]
    if (counted && any(seen > know)) fail("fewer_asked", if (any((seen > know)[seq_along(codes)])) level_ref(v, codes[[which(seen > know)[[1L]]]]) else v)
    for (i in seq_along(seen)) {
      ends <- 100 * wilson(seen[[i]], length(x))
      share <- list(sample_percent = 100 * seen[[i]] / length(x), low_percent = ends[[1L]], high_percent = ends[[2L]], known_percent = 100 * know[[i]] / sum(know),
        gap_points = 100 * seen[[i]] / length(x) - 100 * know[[i]] / sum(know))
      do.call(put, c(list("asked_groups", names[[i]]), if (counted) list(asked = know[[i]]), n = seen[[i]], if (counted) list(rate_percent = 100 * seen[[i]] / know[[i]]), share))
    }
    tests[[j]] <- if (length(know) < 2L) NULL else if (counted) answered_or_not(v, seen, know, n - length(x)) else like_the_population(v, seen, know / sum(know))
  }
  # A column whose test is not shown was looked at too. Without it the others would get a smaller p for its silence.
  looked <- sum(!vapply(tests, is.null, TRUE))
  found <- vapply(tests, function(t) !is.null(t$p), TRUE)
  if (!any(found)) return(invisible())
  holm <- p.adjust(vapply(tests[found], `[[`, 0, "p"), "holm", n = looked)
  for (i in seq_along(holm)) {
    cells <- tests[found][[i]]
    at <- match("p", names(cells))
    do.call(put, c(list("asked_tests", opts$rake[found][[i]]), cells[seq_len(at)], p_holm = holm[[i]], cells[-seq_len(at)]))
  }
}

# Did some groups answer more often than others? `unknown` people answered and did not say their group. Counted as people who
# never answered they would make a difference by themselves. So each of them goes where chi-square falls the most, which is
# where (seen + 1/2) / asked is lowest. The sum has one part for each group, and each part is a parabola, so this finds the
# smallest chi-square of all divisions: a difference that is still there holds however these people are divided. That is
# not shown for the exact test of small groups, so nothing is said there. A test that is not shown is an empty list.
answered_or_not <- function(v, seen, know, unknown = 0) {
  for (i in seq_len(unknown)) {
    room <- which(seen < know)
    if (length(room) == 0L) break
    lowest <- room[[which.min(((seen + 0.5) / know)[room])]]
    seen[[lowest]] <- seen[[lowest]] + 1
  }
  counts <- unname(cbind(seen, know - seen))
  if (any(colSums(counts) == 0)) return(if (unknown > 0) list())
  if (unknown > 0) {
    found <- table_test(counts)
    if (found$exact_leads || counts_p(found, counts) >= 0.05) {
      note("group_unknown_open", v)
      return(list())
    }
    note("group_unknown_even", v)
  }
  counts_test(v, counts)
}

# Could a sample drawn by chance from this population have these groups? (goodness of fit)
like_the_population <- function(v, seen, share) {
  n <- sum(seen)
  expected <- n * share
  chi2 <- sum((seen - expected)^2 / expected)
  df <- length(seen) - 1
  exact <- any(expected < 1) || 100 * sum(expected < 5) / length(expected) > 20
  if (exact) {
    note("exact_used", v)
    note("simulation_seed", SIMULATION_SEED)
    set.seed(SIMULATION_SEED)
  }
  p <- if (exact) chisq.test(seen, p = share, simulate.p.value = TRUE, B = SIMULATIONS)$p.value else pchisq(chi2, df, lower.tail = FALSE)
  list(chi2 = chi2, df = df, p = p, cohen_w = sqrt(chi2 / n))
}
