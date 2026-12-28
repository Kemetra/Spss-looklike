# How often are the answers of the later analyses right? Made-up data whose truth is known, and the app's own functions.
#
#   Rscript later_trials.R BRIDGE_FOLDER [FILES_PER_CASE [KINDS]]     KINDS: choices,preferences,trend,studies,others,hidden,search
#
# One line for each case: how often a test finds something that is not there (.05 is promised), or how often a 95%
# interval holds the truth. The result is in docs/VERIFICATION-MATRIX.md. `hidden` takes seconds for every file.
# `search` counts something else: how often a covariance model gets no answer, or one above the lowest point.
args <- commandArgs(TRUE)
bridge <- args[[1L]]
files <- if (length(args) > 1L) as.integer(args[[2L]]) else 600L
kinds <- if (length(args) > 2L) strsplit(args[[3L]], ",")[[1L]] else c("choices", "preferences", "trend", "studies", "others")

# Everything that a file of the app defines by itself, without what it runs.
for (f in c("analyze_data", "models", "tests", "choices", "preferences", "trend_change", "sem", "joint_model", "share", "profiles")) for (e in parse(file.path(bridge, paste0(f, ".R")), keep.source = FALSE)) {
  if (!is.call(e) || !identical(e[[1L]], as.name("<-")) || !is.name(e[[2L]])) next
  if (grepl("^[A-Z_]+$", as.character(e[[2L]])) || (is.call(e[[3L]]) && identical(e[[3L]][[1L]], as.name("function")))) try(eval(e), silent = TRUE)
}
put <- function(.table, .row, ...) got[[paste(.table, .row, sep = "/")]] <<- unlist(list(...))
note <- function(code, ref = "") invisible()
fail <- function(code, ref = "") stop(code)
answer <- function(analysis, data, asked) {
  opts <<- asked
  got <<- list()
  tryCatch({ analysis(data); got }, error = function(e) NULL)
}
# The analyses begin their own draws anew, which would make every made-up file the same.
begin <- set.seed
set.seed <- function(...) invisible()
begin(2026)
CHOICE_SAMPLES <- 10L
profile_cost <- profile_steps <- 0
tell <- function(case, one) {
  found <- replicate(files, one(), simplify = FALSE)
  found <- do.call(cbind, found)
  shares <- rowMeans(found, na.rm = TRUE)
  cat(sprintf("%-46s %s  files %d\n", case, paste(sprintf("%s %.3f", names(shares), shares), collapse = "  "), sum(!is.na(found[1L, ]))))
}
holds <- function(x, truth) x[["ci_low"]] <= truth && truth <= x[["ci_high"]]

# Eight questions with three offers of two parts. The first part moves nobody on average; tastes may differ.
if ("choices" %in% kinds) for (people in c(10, 15, 25, 50)) for (differ in 0:1) tell(sprintf("choices, %d people, tastes differ %d", people, differ), function() {
  offers <- expand.grid(1:3, 1:2)
  rows <- do.call(rbind, lapply(seq_len(people), function(i) {
    own <- rnorm(3L, 0, differ)
    do.call(rbind, lapply(1:8, function(q) {
      seen <- offers[sample(6L, 3L), ]
      worth <- own[[1L]] * (seen[[1L]] == 2) + own[[2L]] * (seen[[1L]] == 3) + (0.7 + own[[3L]]) * (seen[[2L]] == 2) - log(-log(runif(3L)))
      data.frame(V1 = i, V2 = q, V3 = as.numeric(worth == max(worth)), V4 = seen[[1L]], V5 = seen[[2L]])
    }))
  }))
  a <- answer(choices, rows, list(task = "rows", person = "V1", question = "V2", chosen = "V3", event = "1", variables = c("V4", "V5")))
  if (is.null(a)) return(c(level = NA, part = NA))
  c(level = a[["choice_effects/V4|V4=2"]][["p"]] < 0.05, part = a[["choice_importance/V4"]][["p"]] < 0.05)
})

if ("preferences" %in% kinds) {
  truth <- c(0.6, 0.2, 0, -0.3, -0.5)
  for (people in c(10, 20, 100)) tell(sprintf("preferences, %d people rank five options", people), function() {
    ranks <- as.data.frame(t(replicate(people, rank(-(truth - log(-log(runif(5L))))))))
    names(ranks) <- paste0("V", 1:5)
    a <- answer(preferences, ranks, list(task = "rank", variables = names(ranks)))
    c(held = if (is.null(a[["worths/V1"]])) NA else mean(vapply(1:5, function(i) holds(a[[paste0("worths/V", i)]], truth[[i]]), NA)))
  })
  pairs <- combn(4L, 2L)
  for (people in c(8, 20, 100)) for (differ in 0:1) tell(sprintf("preferences, %d people, pairs, tastes differ %d", people, differ), function() {
    own <- matrix(rnorm(people * 4L, 0, differ), people)
    picked <- as.data.frame(vapply(1:6, function(q) 1 + (runif(people) > plogis(own[, pairs[1L, q]] - own[, pairs[2L, q]])), numeric(people)))
    names(picked) <- paste0("V", 1:6)
    asked <- list(task = "pairs", variables = names(picked), levels = paste0("V9:", 1:4))
    for (q in 1:6) asked[paste0(c("place_V", "codes_V"), q)] <- list(as.character(pairs[, q]), c("1", "2"))
    a <- answer(preferences, picked, asked)[["prefer_test/all_equal"]]
    c(found = if (is.null(a)) NA else a[["p"]] < 0.05)
  })
}

if ("trend" %in% kinds) for (periods_n in c(12, 20, 50)) for (memory in c(0, 0.3, 0.6)) tell(sprintf("trend, %d periods, memory %.1f", periods_n, memory), function() {
  y <- 5 + 0.1 * seq_len(periods_n) + as.numeric(arima.sim(list(ar = memory), periods_n, n.start = 100))
  a <- answer(trend_change, data.frame(V1 = y), list(outcome = "V1", number = periods_n / 2 + 1, task = "none"))
  if (is.null(a)) return(c(jump = NA, slope = NA, last = NA))
  c(jump = a[["trend_coefficients/jump"]][["p"]], slope = a[["trend_coefficients/slope_change"]][["p"]], last = a[["trend_gap/last_period"]][["p"]]) < 0.05
})

# Three arrows between four measures. The true correlations of the studies are the same, or differ by .1.
if ("studies" %in% kinds) {
  pairs <- joint_pairs(4L)
  model <- joint_layout(4L, rbind(c(1L, 3L), c(2L, 3L), c(3L, 4L)), pairs)
  truth <- c(0.3, 0.4, 0.3, 0.5)
  r <- joint_implied(truth, model)$rho
  for (k in c(4, 6, 10, 20)) for (differ in c(0, 0.1)) tell(sprintf("studies, %d that differ by %.1f", k, differ), function() {
    people <- sample(60:400, k, TRUE)
    tables <- t(vapply(seq_len(k), function(i) {
      repeat {
        own <- r + rnorm(6L, 0, differ)
        if (joint_possible(own, 4L, pairs)) break
      }
      cor(matrix(rnorm(people[[i]] * 4L), ncol = 4L) %*% chol(joint_square(own, 4L, pairs)))[pairs]
    }, r))
    one <- joint_table(tables, people, 4L, pairs)
    fit <- if (!is.null(one)) joint_fit(one$r, one$V, model)
    if (is.null(fit)) return(c(held = NA, rejected = NA))
    c(held = mean(abs(fit$theta - truth)[-1L] < qnorm(0.975) * sqrt(diag(solve(fit$information)))[-1L]), rejected = pchisq(fit$chi, 2, lower.tail = FALSE) < 0.05)
  })
}

# Three hidden groups, close to each other or far apart, and another column that has nothing to do with them.
if ("others" %in% kinds) for (people in c(60, 100, 200, 400)) for (apart in c(1.5, 2.5)) tell(sprintf("another column, %d people, groups %.1f apart", people, apart), function() {
  g <- sample(3L, people, TRUE, c(0.5, 0.3, 0.2))
  D <- profile_data(scale(matrix(rnorm(people * 4L), people) + apart * cbind(g == 2, g == 2, g == 3, g == 3)), rep(FALSE, 4L))
  fit <- fit_profiles(D, 3L, 20L, 4L)
  a <- if (!is.null(fit)) profile_averages(matrix(rnorm(people)), fit$P)
  c(found = if (is.null(a)) NA else pchisq(a$chi2, 2, lower.tail = FALSE) < 0.05)
})

# Is a hidden group found that is not there?
if ("hidden" %in% kinds) for (case in c("no groups", "two groups", "answers from 1 to 5, no groups")) tell(paste("one group more:", case), function() {
  X <- switch(case, "no groups" = matrix(rnorm(600L), 150L), "two groups" = matrix(rnorm(800L), 200L) + 2.2 * rbinom(200L, 1L, 0.4),
    matrix(sample(5L, 1000L, TRUE, c(0.1, 0.2, 0.3, 0.25, 0.15)), 200L))
  k <- if (case == "two groups") 3L else 2L
  D <- profile_data(scale(X), rep(startsWith(case, "answers"), ncol(X)))
  profile_cost <<- profile_steps <<- 0
  smaller <- find_profiles(D, k - 1L)
  larger <- find_profiles(D, k)
  test <- if (!is.null(smaller) && !is.null(larger)) profile_bootstrap(D, smaller, larger, k)
  c(found = if (is.null(test)) NA else test$p <= 0.05)
})

# Does the search of a covariance model give up where there is a solution, or end above the lowest point? Three axes,
# answers from 1 to 5. The lowest point is the best of twelve searches of nlminb() from starts that chance moved.
lowest <- function(R, a, x) {
  implied <- function(x) tryCatch(sem_matrices(x, a), error = function(e) NULL)
  root <- function(M) if (!is.null(M) && all(is.finite(M$S))) tryCatch(chol(M$S), error = function(e) NULL)
  height <- function(x) if (is.null(r <- root(implied(x)))) Inf else sem_distance(R, r)
  slope <- function(x) if (is.null(r <- root(M <- implied(x)))) 0 * x else 2 * sem_slope(M, R, chol2inv(r), a$columns)
  found <- if (is.finite(height(x))) tryCatch(nlminb(x, height, slope, control = list(iter.max = 500L, eval.max = 1000L, rel.tol = 1e-13)), error = function(e) NULL)
  if (!is.null(found) && max(abs(slope(found$par))) < 1e-4) list(f = found$objective, M = implied(found$par))
}
possible <- function(fit) all(diag(fit$M$C) > 0) && all(diag(fit$M$E) > 0) && max(abs(cov2cor(fit$M$C)[lower.tri(fit$M$C)])) < 1
if ("search" %in% kinds) for (n in c(28, 55, 100, 200)) for (loading in c(0.5, 0.75)) for (sizes in list(c(3, 3, 3), c(2, 2, 3))) for (arrows in 0:1) {
  tell(sprintf("%d people, loadings %.2f, items %s, arrows %d", n, loading, paste(sizes, collapse = " "), 2 * arrows), function() {
    keys <- paste0("i", seq_len(sum(sizes)))
    lv <- c("A", "B", "C")
    member <- outer(rep(1:3, sizes), 1:3, "==") + 0
    dimnames(member) <- list(keys, lv)
    P <- matrix(0, 3L, 3L, dimnames = list(lv, lv))
    P["A", "B"] <- P["B", "C"] <- arrows
    m <- list(lv = lv, items = split(keys, rep(lv, sizes)), member = member, P = P)
    axes <- matrix(rnorm(3 * n), n) %*% chol(matrix(c(1, 0.4, 0.3, 0.4, 1, 0.5, 0.3, 0.5, 1), 3L))
    X <- loading * axes %*% t(member) + sqrt(1 - loading^2) * rnorm(n * length(keys))
    R <- suppressWarnings(cor(pmin(pmax(round(3 + 1.1 * X), 1), 5)))
    if (anyNA(R) || rcond(R) < 1e-9) return(c(no_answer = NA, though_known = NA, above = NA, above_possible = NA))
    opts <<- list(errors = character())
    u <- sem_unknowns(m)
    a <- sem_layout(m, u)
    app <- sem_find(R, m, a)
    start <- sem_start(R, m, a)
    free <- u$kind == "B" | u$kind == "P" & u$i != u$j
    others <- Filter(Negate(is.null), lapply(1:12, function(i) lowest(R, a, ifelse(free, rnorm(length(start), 0, 0.1), start * exp(rnorm(length(start), 0, 0.3 + 0.3 * (i %% 2)))))))
    best <- if (length(others) > 0L) others[[which.min(vapply(others, `[[`, 0, "f"))]]
    above <- !is.null(app) && !is.null(best) && (n - 1) * (app$f - best$f) > 1e-4
    c(no_answer = is.null(app), though_known = is.null(app) && !is.null(best) && possible(best), above = above, above_possible = above && possible(best))
  })
}
