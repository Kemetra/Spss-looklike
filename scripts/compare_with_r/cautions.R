# How often does a result warn that its model does not hold, where it holds and where it does not? Made-up data whose
# truth is known, and the app's own functions.
#
#   Rscript cautions.R BRIDGE_FOLDER [FILES_PER_CASE [MODELS]]
#   MODELS: regression,mediation,logistic,ordered,unordered,counts,everybody,groups,pairs,places,ends
#
# One line for each case: the share of files with a warning of uneven errors, of a bent relationship and of one person.
# `everybody` leaves out every person of a file in turn, and counts the warnings that the app misses because it tries
# only the three who weigh most by a quick guess. `groups` (comparisons), `pairs` (correlations), `places` (people inside
# places) and `ends` (an interaction at the end of a scale) also count how often p is below .05. The numbers are in docs/plans/2026-12-27-when-a-model-does-not-hold.md.
args <- commandArgs(TRUE)
bridge <- args[[1L]]
files <- if (length(args) > 1L) as.integer(args[[2L]]) else 400L
models <- if (length(args) > 2L) strsplit(args[[3L]], ",")[[1L]] else c("regression", "mediation", "logistic", "ordered", "unordered", "counts", "everybody", "groups", "pairs", "places", "ends")

# Everything that a file of the app defines by itself, without what it runs.
for (f in c("analyze_data", "models", "estimates", "logistic", "answers", "counts", "tests", "mixed")) for (e in parse(file.path(bridge, paste0(f, ".R")), keep.source = FALSE)) {
  if (!is.call(e) || !identical(e[[1L]], as.name("<-")) || !is.name(e[[2L]])) next
  if (grepl("^[A-Z_]+$", as.character(e[[2L]])) || (is.call(e[[3L]]) && identical(e[[3L]][[1L]], as.name("function")))) try(eval(e), silent = TRUE)
}
LEVEL <- 0.95
SIDES <- 2L
ENDS <- c(0.025, 0.975)
put <- function(.table, .row, ...) told[[paste(.table, .row)]] <<- list(...)
note <- function(code, ref = "") said <<- c(said, code)
# What the app refuses with a word of its own is no file to count. Any other error is a fault, and stops this script: the
# app itself would only say that a check was not made.
fail <- function(code, ref = "") stop(structure(list(message = code, call = NULL), class = c("refused", "error", "condition")))
attempt <- function(check) check

each <- function(jobs, one) if (.Platform$OS.type == "windows") lapply(jobs, one) else parallel::mclapply(jobs, one, mc.cores = parallel::detectCores())

SHAPES <- list(
  bell = rnorm,
  "five answers" = function(n) sample(5, n, TRUE, c(0.05, 0.15, 0.3, 0.35, 0.15)),
  "very skewed" = rlnorm,
  # Five groups, the smallest with 4 of 100 people.
  "small groups" = function(n) sample(5, n, TRUE, c(0.4, 0.3, 0.16, 0.1, 0.04)))

# What the factors leave over, where the results are amounts. All have the same spread.
ERRORS <- list(
  even = rnorm,
  "skewed errors" = function(n) (rlnorm(n) - exp(0.5)) / sqrt((exp(1) - 1) * exp(1)),
  "heavy tails" = function(n) rt(n, 3) / sqrt(3))

# Two factors, of which the first matters. `fault`: "", "uneven" errors, a "bent" relationship, or one person who stands
# so many standard deviations out, on the wrong side.
made_up <- function(model, n, shape, fault, errors = "even") {
  X <- cbind(V2 = SHAPES[[shape]](n), V3 = SHAPES[[if (shape == "small groups") "bell" else shape]](n))
  far <- suppressWarnings(as.numeric(fault))
  if (!is.na(far)) X[1L, 1L] <- mean(X[-1L, 1L]) + far * sd(X[-1L, 1L])
  z <- as.vector(scale(X[, 1L]))
  if (!is.na(far)) z <- (X[, 1L] - mean(X[-1L, 1L])) / sd(X[-1L, 1L])
  at <- if (fault == "bent") 0.9 * (z^2 - 1) else 0.6 * z
  over <- ERRORS[[errors]](n) * if (fault == "uneven") abs(z) else 1
  chance <- function(e) sample(ncol(e), 1L, prob = e)
  y <- switch(model,
    regression = , mediation = at + over,
    logistic = rbinom(n, 1L, plogis(at)),
    ordered = findInterval(at + rlogis(n), c(-1.5, 0, 1.5)) + 1,
    unordered = max.col(cbind(0, at, at / 2) - log(-log(matrix(runif(3L * n), n)))),
    counts = rnbinom(n, size = 2, mu = exp(1 + at / 2)))
  if (!is.na(far)) y[[1L]] <- if (model %in% c("regression", "mediation")) -0.6 * far else min(y)
  # A mediation has a second result, with errors of its own.
  data.frame(V1 = y, X, left = ERRORS[[errors]](n))
}

# The warnings of one file, or NULL when the app refuses the model.
warnings_of <- function(model, d, groups = FALSE, hc3 = FALSE) {
  said <<- character()
  told <<- list()
  steps <- as.character(sort(unique(d$V1)))
  opts <<- c(list(outcome = "V1", predictors = c("V2", "V3"), categorical = if (groups) "V2", errors = if (hc3) "HC3"), switch(model,
    logistic = list(event = "1"), ordered = list(task = "ordered", order = steps), unordered = list(task = "names", order = steps)))
  tryCatch({
    X <- do.call(cbind, lapply(opts$predictors, function(v) code_column(d[[v]], v)))
    switch(model,
      regression = check_line(X, d$V1),
      # The result of the first line is the mediator of the second.
      mediation = {
        m <- d$V1
        y <- 0.5 * m + 0.3 * d$V2 + d$left
        warn_about_arrows(list(list(to = "V4", X = X, y = m), list(to = "V1", X = cbind(X, V4 = m), y = y), list(to = "V1", X = X, y = y, total = TRUE)))
      },
      logistic = logistic(d), counts = counts(d), many_answers(d))
    said
  }, refused = function(e) NULL)
}

kinds <- c(uneven = "^uneven_", bent = "^bent_", person = "^one_person_(turns|pulls)", turns = "^one_person_turns", holds = "^one_person_holds", alone = "^one_person_group")
case <- function(fault = "", shape = "bell", errors = "even", hc3 = FALSE) list(fault = fault, shape = shape, errors = errors, hc3 = hc3)
cases_of <- function(model) {
  lines <- model %in% c("regression", "mediation")
  c(lapply(names(SHAPES), function(s) case(shape = s)),
    if (lines) c(lapply(names(ERRORS)[-1L], function(e) case(errors = e)), lapply(c("bell", "very skewed", "small groups"), function(s) case(shape = s, hc3 = TRUE)), list(case(errors = "skewed errors", hc3 = TRUE), case("uneven"))),
    lapply(c("bent", "8", "14"), case))
}
OTHERS <- c("everybody", "groups", "pairs", "places", "ends")
for (model in setdiff(models, OTHERS)) for (now in cases_of(model)) for (n in c(40L, 150L, 400L)) {
  found <- do.call(rbind, each(seq_len(files), function(i) {
    set.seed(i)
    said <- warnings_of(model, made_up(model, n, now$shape, now$fault, now$errors), now$shape == "small groups", now$hc3)
    if (!is.null(said)) vapply(kinds, function(k) any(grepl(k, said)), NA)
  }))
  if (is.character(found)) stop(found[[1L]])
  what <- if (now$fault == "") "nothing wrong" else if (now$fault %in% c("uneven", "bent")) now$fault else paste("one person", now$fault, "out")
  which <- paste0(now$shape, if (now$errors != "even") paste(",", now$errors), if (now$hc3) ", HC3")
  cat(sprintf("%-10s %3d people  %-17s %-20s %s  files %d\n", model, n, what, which, paste(sprintf("%s %.3f", names(kinds), colMeans(found)), collapse = "  "), nrow(found)))
}

if ("everybody" %in% models) for (model in c("regression", "logistic", "ordered", "unordered", "counts")) {
  found <- do.call(rbind, each(seq_len(min(files, 100L)), function(i) {
    set.seed(i)
    d <- made_up(model, 50L, if (i %% 2L == 0L) "bell" else "very skewed", if (i %% 3L == 0L) "8" else "")
    told <- function(most, from) {
      MOST_TRIED <<- most
      WORTH_TRYING <<- from
      any(grepl(kinds[["person"]], warnings_of(model, d)))
    }
    c(app = told(3L, 0.5), everybody = told(nrow(d), 0))
  }))
  cat(sprintf("%-10s  50 people  warned %d, missed %d of %d files\n", model, sum(found[, "app"]), sum(found[, "everybody"] & !found[, "app"]), nrow(found)))
}

# The other checks: one line for each case, with the share of files whose p is below .05 and of those with each note. Welch's
# test is not there where everybody in a group gave the same answer.
count <- function(what, analysis, make, choices, p_of, codes) {
  found <- do.call(rbind, each(seq_len(files), function(i) {
    set.seed(i)
    said <<- character()
    told <<- list()
    d <- as.data.frame(make())
    names(d) <- paste0("V", seq_along(d))
    opts <<- choices
    get(analysis)(d)
    c(vapply(p_of, function(row) if (is.null(told[[row]]$p)) NA else told[[row]]$p < 0.05, NA), vapply(codes, function(k) k %in% said, NA))
  }))
  if (is.character(found)) stop(found[[1L]])
  cat(sprintf("%-14s %-66s %s\n", analysis, what, paste(sprintf("%s %.3f", c(paste0("p<.05", if (length(p_of) > 1L) names(p_of)), codes), colMeans(found, na.rm = TRUE)), collapse = "  ")))
}

# Answers from 1 to 5 of which half are the highest.
satisfied <- function(z) findInterval(z, qnorm(c(0.03, 0.08, 0.2, 0.5))) + 1

# Nothing differs between the groups in any of these files.
if ("groups" %in% models) for (sizes in list(c(10L, 150L), c(20L, 60L), c(80L, 80L), c(10L, 40L, 150L))) {
  g <- rep(seq_along(sizes), sizes)
  answers <- list(
    "bell" = function() rnorm(length(g)),
    "seven answers" = function() sample(7, length(g), TRUE, c(1, 2, 3, 4, 4, 3, 2)),
    "the first group twice as wide" = function() rnorm(length(g)) * ifelse(g == 1L, 2, 1),
    "the last group twice as wide" = function() rnorm(length(g)) * ifelse(g == max(g), 2, 1),
    "like income" = function() rlnorm(length(g)),
    "very satisfied" = function() satisfied(rnorm(length(g))))
  for (kind in names(answers)) {
    what <- paste(paste(sizes, collapse = " and "), kind, sep = ", ")
    two <- length(sizes) == 2L
    make <- function() cbind(answers[[kind]](), g)
    choices <- list(outcome = "V1", group = "V2")
    count(what, "compare_groups", make, choices, c(" usual" = if (two) "t_test equal" else "anova between", " Welch" = if (two) "t_test welch" else "welch_anova welch"), c("uneven_by_group", "leaning_small_group"))
    count(what, "compare_ranks", make, choices, if (two) "mann_whitney mann_whitney" else "kruskal kruskal", "uneven_by_group")
  }
}

if ("pairs" %in% models) for (n in c(40L, 100L, 300L)) {
  x <- list(
    "nothing between them" = function() cbind(rnorm(n), rnorm(n)),
    "a line" = function() { x <- rnorm(n); cbind(x, 0.5 * x + rnorm(n)) },
    "a line between five answers" = function() { x <- rnorm(n); round(pmin(pmax(3.4 + cbind(x, 0.5 * x + 0.9 * rnorm(n)), 1), 5)) },
    "a line between two of satisfaction" = function() { x <- rnorm(n); cbind(satisfied(x), satisfied(0.5 * x + 0.87 * rnorm(n))) },
    "a line between two like income" = function() { x <- rnorm(n); exp(cbind(x, 0.5 * x + 0.87 * rnorm(n))) },
    "nothing, uneven spread" = function() { x <- rnorm(n); cbind(x, rnorm(n) * sqrt(0.25 + 0.75 * x^2)) },
    "a curve" = function() { x <- rnorm(n); cbind(x, 0.9 * x^2 + rnorm(n)) })
  for (kind in names(x)) for (method in c("pearson", "spearman"))
    count(paste0(n, " people, ", method, ": ", kind), "correlation", x[[kind]], list(method = method, variables = c("V1", "V2")), "correlation_pairs V1|V2", c("uneven_pair", "bent_pair"))
}

# A factor that matters on average nothing, and differs by so much between the places.
if ("places" %in% models) for (places in c(12L, 30L)) for (differ in c(0, 0.2, 0.4)) for (errors in c("even", "skewed errors")) {
  make <- function() {
    id <- rep(seq_len(places), each = 15L)
    x <- rnorm(length(id)) + 0.5 * rnorm(places)[id]
    cbind(0.5 * rnorm(places)[id] + differ * rnorm(places)[id] * x + ERRORS[[errors]](length(id)), id, x)
  }
  count(sprintf("%d places of 15, differs by %.1f, %s", places, differ, errors), "nested", make, list(outcome = "V1", group = "V2", predictors = "V3"), "nested_coefficients V3", "changes_by_place")
}

# Two factors that add up, or whose interaction is real. Answers from 1 to 5 of what they and chance make.
if ("ends" %in% models) for (both in c(0, -0.35, 0.35)) for (n in c(150L, 400L)) for (top in c(0.15, 0.3, 0.4, 0.55)) {
  make <- function() {
    x <- rnorm(n)
    w <- 0.3 * x + sqrt(1 - 0.09) * rnorm(n)
    z <- 0.5 * x + 0.5 * w + both * (x * w - 0.3) + rnorm(n)
    cbind(5 - findInterval(-z / sd(z), qnorm(cumsum(c(top, (1 - top) * c(0.4, 0.3, 0.2))))), x, w)
  }
  kind <- if (both == 0) "they add up" else if (both < 0) "they weaken each other" else "they strengthen each other"
  count(sprintf("%d people, %.0f%% at the highest answer, %s", n, 100 * top, kind), "moderation", make, list(outcome = "V1", focal = "V2", moderator = "V3"), "interaction V2|V3", c("end_of_scale", "curve_or_interaction"))
}
