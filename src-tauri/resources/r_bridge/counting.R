# Thesis Studio: comparing people with a number that is known already, and questions where a person can
# choose several answers. Read by analyze_data.R after tests.R, which defines wilson().

known_number <- function(data) {
  known <- as.numeric(opts$number)
  if (identical(opts$task, "share")) return(known_share(data, known))
  vars <- opts$variables
  put("_n", "used", value = sum(rowSums(!is.na(data[vars])) > 0L))
  rows <- lapply(vars, function(v) {
    x <- data[[v]][!is.na(data[[v]])]
    n <- length(x)
    if (n < 2L) fail("no_values", v)
    if (is_constant(x)) fail("constant_column", v)
    tt <- t.test(x, mu = known, conf.level = LEVEL)
    ci <- t_noncentrality_ci(tt$statistic[[1L]], n - 1) / sqrt(n)
    if (n < 30L) note("small_known", v)
    put("known_stats", v, n = n, mean = mean(x), sd = sd(x), se_mean = sd(x) / sqrt(n))
    list(v = v, diff = mean(x) - known, low = tt$conf.int[[1L]] - known, high = tt$conf.int[[2L]] - known, t = tt$statistic[[1L]], df = n - 1, p = tt$p.value, d = (mean(x) - known) / sd(x), ci = ci)
  })
  holm <- p.adjust(vapply(rows, function(r) r$p, 0), "holm")
  for (i in seq_along(rows)) {
    r <- rows[[i]]
    cells <- list("known_tests", r$v, known = known, diff = r$diff, ci_low = r$low, ci_high = r$high, t = r$t, df = r$df, p = r$p)
    if (length(rows) > 1L) cells$p_holm <- holm[[i]]
    do.call(put, c(cells, cohen_d = r$d, effect_low = r$ci[[1L]], effect_high = r$ci[[2L]]))
  }
}

known_share <- function(data, percent) {
  v <- opts$outcome
  event <- as.numeric(opts$event)
  x <- complete_rows(data[v])[[1L]]
  n <- length(x)
  if (n < 1L) fail("no_values", v)
  count <- sum(x == event)
  ci <- 100 * wilson(count, n)
  # The exact test counts every result that is no more likely than this one.
  put("known_share", level_ref(v, event), n = count, answered = n, share_percent = 100 * count / n, low_percent = ci[[1L]], high_percent = ci[[2L]],
    known_percent = percent, p = binom.test(count, n, percent / 100)$p.value)
}

many_choices <- function(data) {
  # One column for each choice (1: chosen), and the names of the choices.
  picked <- function(keys, codes, x) as.numeric(!is.na(x) & x %in% codes)
  if (identical(opts$task, "list")) {
    x <- data[[opts$outcome]]
    names <- paste0("part", seq_along(grep("^part[0-9]+$", names(opts))))
    P <- vapply(names, function(p) picked(p, as.numeric(opts[[p]]), x), numeric(nrow(data)))
  } else {
    names <- opts$variables
    P <- vapply(names, function(v) picked(v, as.numeric(opts[[paste0("accept_", v)]]), data[[v]]), numeric(nrow(data)))
  }
  P <- matrix(P, nrow(data), dimnames = list(NULL, names))
  some <- rowSums(P) > 0
  gv <- opts$group
  known <- if (is.null(gv)) TRUE else !is.na(data[[gv]])
  if (sum(!some) > 0L) note("chose_nothing", sum(!some))
  if (!is.null(gv) && sum(some & !known) > 0L) note("no_group", sum(some & !known))
  keep <- some & known
  n <- sum(keep)
  put("_n", "used", value = n)
  if (n == 0L) fail("no_choices")
  P <- P[keep, , drop = FALSE]
  count <- colSums(P)
  order <- order(-count)
  for (i in order) {
    ci <- 100 * wilson(count[[i]], n)
    put("choice_counts", names[[i]], n = count[[i]], answers_percent = 100 * count[[i]] / sum(count), people_percent = 100 * count[[i]] / n, low_percent = ci[[1L]], high_percent = ci[[2L]])
  }
  put("choice_counts", "total", n = sum(count), answers_percent = 100, people_percent = 100 * sum(count) / n)
  size <- table(factor(rowSums(P), seq_len(ncol(P))))
  for (i in seq_along(size)) if (size[[i]] > 0) put("choice_sizes", paste0("chose", i), n = size[[i]], people_percent = 100 * size[[i]] / n)
  if (is.null(gv)) return(invisible())

  levels <- sort(unique(data[[gv]][keep]))
  if (length(levels) < 2L) fail("need_two_groups", gv)
  if (length(levels) > 20L) fail("too_many_groups", gv)
  at <- factor(data[[gv]][keep], levels)
  refs <- vapply(levels, function(l) level_ref(gv, l), "")
  people <- tabulate(at)
  tests <- list()
  drawn <- FALSE
  for (i in order) {
    here <- tabulate(at[P[, i] == 1], length(levels))
    cells <- list()
    for (j in seq_along(levels)) cells[paste(c("count", "percent"), refs[[j]], sep = "|")] <- list(here[[j]], 100 * here[[j]] / people[[j]])
    do.call(put, c(list("choice_groups", names[[i]]), cells))
    if (count[[i]] == n) next
    T <- rbind(here, people - here)
    # The rule of association(), so that the same table has the same answer in both.
    found <- table_test(T)
    chi2 <- found$chi2 * if (found$square) (n - 1) / n else 1
    p <- pchisq(chi2, found$df, lower.tail = FALSE)
    # Many groups with many people are too much for the exact count, so tables are drawn instead.
    exact <- tryCatch(fisher.test(T, workspace = 2e7)$p.value, error = function(e) {
      drawn <<- TRUE
      simulated_fisher(T)
    })
    tests[[names[[i]]]] <- c(chi2 = chi2, p = p, exact = exact, lead = if (found$exact_leads) exact else p, small = found$exact_leads)
  }
  if (drawn) note("simulation_seed", SIMULATION_SEED)
  holm <- p.adjust(vapply(tests, function(t) t[["lead"]], 0), "holm")
  for (i in seq_along(tests)) {
    t <- tests[[i]]
    put("choice_tests", names(tests)[[i]], chi2 = t[["chi2"]], df = length(levels) - 1, p = t[["p"]], p_exact = t[["exact"]], p_holm = holm[[i]])
    if (t[["small"]] == 1) note("small_choice", names(tests)[[i]])
  }
}
