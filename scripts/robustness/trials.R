# How often are the tests and intervals of the app right where the data are difficult? Made-up people whose truth is
# known, and the app's own functions. It finds faults and repairs none.
#
#   Rscript trials.R limits > limits.csv         what is tried, how close is close, and what we expect; before any run
#   Rscript trials.R run FOLDER [CASE,CASE]      the files, in parts of 50; it goes on where it stopped. CORES=4 TIMES=4
#   Rscript trials.R judge FOLDER > results.csv  the counts beside the limits
#   Rscript trials.R warns > warnings.csv        how often the app warns today, in 200 files of each case. CORES=4
#   Rscript trials.R page results.csv warnings.csv  both as tables for the page
#   Rscript trials.R empty                       why PLS sees an arrow that is not there: beside mean scores of the same people
#   Rscript trials.R signs [1,2,...]             PLS with eight ways to settle the sign of an axis, all cases or these. CORES=4
#   Rscript trials.R fit                         the chi-square of the covariance model again, in 5,000 other files. CORES=4
#   Rscript trials.R app [CASE,CASE]             one file of each case here and through analyze_data.R: the same numbers?
#
# The page is docs/plans/2026-12-27-difficult-data.md. Every file has its own seed (1,000,000 times the number of its
# case, plus the number of the file), so any of them can be made again alone.
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1L]))
BRIDGE <- normalizePath(file.path(here, "../../src-tauri/resources/r_bridge"))
asked <- commandArgs(TRUE)

# ---- The app ------------------------------------------------------------------------------------

# analyze_data.R without its last lines, which read a file and write one: its functions, and what it holds fixed (their
# names are in capitals). `opts` is empty here, so these are its defaults. Its parts hold nothing else.
opts <- list()
mode <- ""
for (line in as.list(parse(file.path(BRIDGE, "analyze_data.R"), encoding = "UTF-8"))) {
  if (!is.call(line) || !identical(line[[1L]], as.name("<-"))) next
  if ((is.call(line[[3L]]) && identical(line[[3L]][[1L]], as.name("function"))) || (is.name(line[[2L]]) && grepl("^[A-Z_0-9]+$", line[[2L]]))) eval(line)
}
# "estimates" and "answers" hold what the moderation asks about the end of a scale. Without them it would keep quiet.
for (part in c("models", "moderated_mediation", "estimates", "answers", "mixed", "logistic", "factors", "tests", "share", "pls", "sem", "pls_detail",
  "pls_printout", "sem_printout", "pls_more", "pls_predict", "pls_parts", "pls_moderated")) source(file.path(BRIDGE, paste0(part, ".R")), encoding = "UTF-8")
fail <- function(code, ref = "") stop(code, call. = FALSE)
# Tables of PLS that nothing here counts and that take most of the time. `app` shows that the rest stays the same.
pls_predict <- pls_importance <- pls_item_facts <- pls_printout <- pls_fit_boot <- pls_spread <- pls_power <- function(...) invisible()
# The bar of the page reads how far the samples are from a file. Nobody waits here.
share_tell <- function(...) invisible()
# The app begins its draws at one number, so every made-up file would be drawn from in the same way.
begin <- set.seed
as_the_app <- FALSE
set.seed <- function(...) if (as_the_app) begin(...)
# Both kinds of bootstrap interval from the same samples: the usual one, and the corrected one that a person can choose.
usual_ends <- boot_ends
corrected <- list()
boot_ends <- function(x, value) {
  corrected[[length(corrected) + 1L]] <<- tryCatch(bias_corrected(x, value), error = function(e) c(NA_real_, NA_real_))
  usual_ends(x, value)
}

# The words of caution that take weight from an answer, in the app's own list. That list can take in others by name.
listed <- function(file, name) {
  page <- paste(readLines(file.path(here, "../../src/views", file), encoding = "UTF-8"), collapse = " ")
  inside <- regmatches(page, regexec(paste0("const ", name, " = \\[(.*?)\\s*\\];"), page, perl = TRUE))[[1L]][[2L]]
  all_of <- function(pattern) gsub('["]|^[.]{3}', "", regmatches(inside, gregexpr(pattern, inside))[[1L]])
  taken_in <- all_of("[.]{3}[A-Z_]+")
  stopifnot(taken_in %in% "MODEL_DOUBTS")
  c(all_of('"[a-z_]+"'), unlist(lapply(taken_in, listed, file = "modelChecks.ts")))
}
WEAKENING <- listed("chapterCautions.ts", "WEAKENING")

# One analysis of one file. NULL when the app refuses; `refused` and `told` keep why and what it warned of.
ask <- function(kind, data, ...) {
  mode <<- kind
  opts <<- list(...)
  out <<- list()
  found <- tryCatch({
    suppressWarnings(get(kind)(data))
    about_the_people(data)
    do.call(rbind, out)
  }, error = function(e) {
    refused <<- c(refused, conditionMessage(e))
    NULL
  })
  notes <- found[found[, 1L] == "_note", 2L]
  told <<- c(told, notes)
  # The same people are often asked about twice. What is said of them is kept together.
  i <- Position(function(p) identical(p$data, data), people)
  if (is.na(i)) people[[length(people) + 1L]] <<- list(data = data, told = notes) else people[[i]]$told <<- c(people[[i]]$told, notes)
  if (as_the_app) sent[[length(sent) + 1L]] <<- list(kind = kind, data = data, opts = opts, told = found)
  found
}
at <- function(o, table, row, col) {
  x <- o[o[, 1L] == table & o[, 2L] == row & o[, 3L] == col, 4L]
  if (length(x) == 1L && nzchar(x)) as.numeric(x) else NA_real_
}
found <- function(o, table, row, p = "p") at(o, table, row, p) < 0.05
held <- function(o, table, row, truth, low = "ci_low", high = "ci_high") at(o, table, row, low) <= truth && truth <= at(o, table, row, high)
off <- function(o, table, row, truth, col = "b") at(o, table, row, col) / truth - 1

# ---- Difficult people ---------------------------------------------------------------------------

# Most are a little below the average and a few are far above it. Average 0, spread 1, skewness 2.
leaning <- function(n) rexp(n) - 1
# An answer from 1 to 5 where over half chose the top one: 0, 4, 12, 28 and 56 in 100.
TOP <- c(1, 8, 27, 64, 125) / 225
answered <- function(z) findInterval(z, qnorm(cumsum(TOP)[-5L])) + 1
# The errors are small for people in the middle and large for those far from it. The whole spread stays 1.
uneven <- function(...) sqrt(0.25 + 0.75 * rowMeans(cbind(...)^2))
# 12 places of 15. `alike`: the share of the differences that lies between them.
PLACE <- rep(1:12, each = 15L)
in_places <- function(alike, place = PLACE) sqrt(alike) * rnorm(max(place))[place] + sqrt(1 - alike) * rnorm(length(place))
of_places <- function(place = PLACE) rnorm(max(place))[place]
beside <- function(x, r, n = length(x)) r * x + sqrt(1 - r^2) * rnorm(n)
gaps <- function(x, share) replace(x, runif(length(x)) < share, NA)
# About a third stay silent, mostly people with a low value of `why`.
silent <- function(x, why) replace(x, runif(length(x)) < plogis(-1 - 1.5 * as.vector(scale(why))), NA)
# A scale with alpha .70 in the place of what it measures.
measured <- function(x) sqrt(0.7) * x + sqrt(0.3) * rnorm(length(x))
columns <- function(...) { d <- data.frame(...); names(d) <- paste0("V", seq_along(d)); d }

# A truth without a formula is read from very many people, always the same ones.
of_many <- function(work, n = 1e6) {
  before <- if (exists(".Random.seed", globalenv())) .Random.seed
  on.exit(if (!is.null(before)) assign(".Random.seed", before, globalenv()))
  begin(1, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  work(n)
}

# ---- What is tried ------------------------------------------------------------------------------

cases <- list()
# `one`: makes one file, asks the app and gives a number for each thing that is counted. Its name begins with
#   false    the app says "significant" and nothing is there: right between .025 and .075 (Bradley's liberal criterion, 1978)
#   held     the 95% interval holds the truth: right between .925 and .975, the same distance
#   off      how far the estimate is from the truth, as a share of it: right between -.10 and .10 (Muthen and Muthen, 2002)
#   noticed  a model that is wrong is called wrong: right from .80, the usual aim for the power of a test
#   blamed   guides without a level of their own call a right model wrong: right up to .075, and never is best
# `misses`: what we expect to lie outside, written down before the first run, and why.
try_out <- function(analysis, case, files, one, misses = character(), why = "") cases[[paste0(analysis, length(cases) + 1L)]] <<-
  list(analysis = analysis, case = case, files = files, one = one, misses = misses, why = why)
RIGHT <- list(false = c(0.025, 0.075), held = c(0.925, 0.975), off = c(-0.1, 0.1), noticed = c(0.8, 1), blamed = c(0, 0.075))

# Two groups. `spread` of each, `from` turns a normal value into what is measured, `apart` in its units.
two <- function(case, n, spread = c(1, 1), from = identity, truth = NULL, ...) {
  g <- rep(1:2, n)
  if (is.null(truth)) truth <- c(gap = 0.5, spread)
  d <- truth[[1L]] / sqrt(sum((n - 1) * truth[2:3]^2) / (sum(n) - 2))
  try_out("compare_groups", case, 2000L, function() {
    same <- columns(from(rnorm(sum(n)) * spread[g]), g)
    other <- columns(from(rnorm(sum(n)) * spread[g] + 0.5 * (g == 1)), g)
    none <- ask("compare_groups", same, outcome = "V1", group = "V2")
    ranks <- ask("compare_ranks", same, outcome = "V1", group = "V2")
    real <- ask("compare_groups", other, outcome = "V1", group = "V2")
    c(false_welch = found(none, "t_test", "welch"), false_equal = found(none, "t_test", "equal"), false_ranks = found(ranks, "mann_whitney", "mann_whitney"),
      held_gap = held(real, "t_test", "welch", truth[[1L]]), held_d = held(real, "effect_size", "cohen_d", d, "ci_low", "ci_high"))
  }, ...)
}
of_answers <- function(shift) { p <- diff(c(0, pnorm(qnorm(cumsum(TOP)[-5L]) - shift), 1)); m <- sum(p * 1:5); c(m, sqrt(sum(p * (1:5 - m)^2))) }
some <- rbind(of_answers(0.5), of_answers(0))
ANSWERS <- c(some[1L, 1L] - some[2L, 1L], some[, 2L])
income <- function(z) exp(z)
INCOME <- c((exp(0.5) - 1) * exp(0.5), exp(0.5) * sqrt((exp(1) - 1) * exp(1)), sqrt((exp(1) - 1) * exp(1)))
two("50 and 50 people", c(50, 50))
two("8 and 8 people", c(8, 8))
two("10 and 150 people", c(10, 150))
two("10 and 150, the few twice as widely spread", c(10, 150), c(2, 1), misses = c("false_equal", "false_ranks", "held_d"), why = "the pooled spread is that of the 150")
two("10 and 150, the many twice as widely spread", c(10, 150), c(1, 2), misses = c("false_equal", "false_ranks", "held_d"), why = "the pooled spread is too large for the 10")
two("50 and 50, answers 1 to 5 that lean", c(50, 50), from = answered, truth = ANSWERS)
two("10 and 150, answers 1 to 5 that lean", c(10, 150), from = answered, truth = ANSWERS, misses = c("false_welch", "held_gap"), why = "ten leaning answers do not have an average that follows t")
two("10 and 150, an amount such as income", c(10, 150), from = income, truth = INCOME, misses = c("false_welch", "held_gap", "held_d"), why = "ten incomes rarely hold a large one, so their spread looks small")

three <- function(case, n, spread = c(1, 1, 1), from = identity, ...) {
  g <- rep(1:3, n)
  try_out("compare_three", case, 2000L, function() {
    d <- columns(from(rnorm(sum(n)) * spread[g]), g)
    o <- ask("compare_groups", d, outcome = "V1", group = "V2")
    ranks <- ask("compare_ranks", d, outcome = "V1", group = "V2")
    any_of <- function(table) if (is.null(o)) NA else any(as.numeric(o[o[, 1L] == table & o[, 3L] == "p", 4L]) < 0.05)
    c(false_anova = found(o, "anova", "between"), false_welch = found(o, "welch_anova", "welch"), false_tukey = any_of("tukey"),
      false_games = any_of("games_howell"), false_ranks = found(ranks, "kruskal", "kruskal"))
  }, ...)
}
three("40, 40 and 40 people", c(40, 40, 40))
three("10, 40 and 150, the few twice as widely spread", c(10, 40, 150), c(2, 1, 1), misses = c("false_anova", "false_tukey", "false_ranks"), why = "as with two groups")
three("10, 40 and 150, answers 1 to 5 that lean", c(10, 40, 150), from = answered, misses = c("false_welch", "false_games"), why = "as with two groups")

# Two columns that go together by .5, and two that do not.
pairs_of <- function(case, n, make = function(x, r) beside(x, r), spoil = identity, truth = NULL, ...) {
  if (is.null(truth)) truth <- c(0.5, 6 / pi * asin(0.25))
  else if (is.function(truth)) truth <- of_many(function(many) { d <- truth(rnorm(many)); c(cor(d[[1L]], d[[2L]]), cor(rank(d[[1L]]), rank(d[[2L]]))) })
  try_out("correlation", case, 2000L, function() {
    file <- function(r) { x <- rnorm(n); spoil(columns(x, make(x, r))) }
    none <- file(0)
    real <- file(0.5)
    by <- function(d, method) ask("correlation", d, method = method, variables = c("V1", "V2"))
    usual <- by(real, "pearson")
    c(false_pearson = found(by(none, "pearson"), "correlation_pairs", "V1|V2"), false_ranks = found(by(none, "spearman"), "correlation_pairs", "V1|V2"),
      held_pearson = held(usual, "correlation_pairs", "V1|V2", truth[[1L]]), held_ranks = held(by(real, "spearman"), "correlation_pairs", "V1|V2", truth[[2L]]),
      off_pearson = off(usual, "correlation_pairs", "V1|V2", truth[[1L]], "r"))
  }, ...)
}
both <- function(from) function(d) columns(from(d[[1L]]), from(d[[2L]]))
spreading <- function(x, r) r * x + sqrt(1 - r^2) * rnorm(length(x)) * uneven(x)
pairs_of("100 people", 100)
pairs_of("10 people", 10)
pairs_of("100, answers 1 to 5 that lean", 100, spoil = both(answered), truth = function(x) both(answered)(columns(x, beside(x, 0.5))))
pairs_of("100, amounts such as income", 100, spoil = both(income), truth = function(x) both(income)(columns(x, beside(x, 0.5))), misses = "held_pearson", why = "Fisher's interval is for a normal shape")
pairs_of("100, one spreads where the other is far out", 100, make = spreading, truth = function(x) columns(x, spreading(x, 0.5)),
  misses = c("false_pearson", "false_ranks", "held_pearson", "held_ranks"), why = "the usual error takes the spread to be even")
pairs_of("150, one answer in five missing", 150, spoil = function(d) columns(gaps(d[[1L]], 0.2), gaps(d[[2L]], 0.2)))
pairs_of("150, people with a low second value leave the first empty", 150, spoil = function(d) columns(silent(d[[1L]], d[[2L]]), d[[2L]]),
  misses = c("held_pearson", "held_ranks", "off_pearson"), why = "who is left is more alike")

# The result follows the first factor (.4) and not the second. The two factors go together by .3.
lines_of <- function(case, make, fill = FALSE, ...) try_out("regression", case, 2000L, function() {
  d <- make()
  by <- function(...) if (fill) ask("regression", d, outcome = "V1", predictors = c("V2", "V3"), fill_means = "yes", ...) else ask("regression", d, outcome = "V1", predictors = c("V2", "V3"), ...)
  usual <- by()
  robust <- by(errors = "hc3")
  c(false_usual = found(usual, "coefficients", "V3"), false_hc3 = found(robust, "coefficients", "V3"),
    held_usual = held(usual, "coefficients", "V2", 0.4), held_hc3 = held(robust, "coefficients", "V2", 0.4), off_slope = off(usual, "coefficients", "V2", 0.4))
}, ...)
two_factors <- function(n, errors = rnorm(n), x2 = NULL, spread = function(x1, x2) 1) {
  x1 <- rnorm(n)
  if (is.null(x2)) x2 <- beside(x1, 0.3)
  columns(0.4 * x1 + errors * spread(x1, x2), x1, x2)
}
few_yes <- function() sample(rep(0:1, c(135, 15)))
twice <- function(x, yes) 1 + yes
lines_of("100 people", function() two_factors(100))
lines_of("15 people", function() two_factors(15))
lines_of("100, leaning errors", function() two_factors(100, leaning(100)))
lines_of("15, leaning errors", function() two_factors(15, leaning(15)))
lines_of("100, uneven errors", function() two_factors(100, spread = uneven), misses = c("false_usual", "held_usual"), why = "the usual error takes the spread to be even")
lines_of("20, uneven errors", function() two_factors(20, spread = uneven), misses = c("false_usual", "held_usual"), why = "the same")
lines_of("150, a yes from 15 people who spread twice as widely", function() two_factors(150, x2 = few_yes(), spread = twice), misses = "false_usual", why = "the same")
lines_of("150, one answer in seven missing in each column", function() as.data.frame(lapply(two_factors(150), gaps, 0.15)))
lines_of("150, the same gaps filled with the mean", function() as.data.frame(lapply(two_factors(150), gaps, 0.15)), fill = TRUE,
  misses = c("held_usual", "held_hc3", "off_slope"), why = "a filled result follows nothing")
lines_of("150, people with a low result leave the first factor empty", function() { d <- two_factors(150); d$V2 <- silent(d$V2, d$V1); d },
  misses = c("held_usual", "held_hc3", "off_slope"), why = "who is left differs less in the result")
lines_of("150, a cause that is not in the model", function() { d <- two_factors(150); d$V1 <- d$V1 + 0.4 * beside(d$V3, 0.5); d },
  misses = c("false_usual", "false_hc3", "held_usual", "held_hc3", "off_slope"), why = "the second factor stands in for it")
lines_of("150, the first factor measured with alpha .70", function() { d <- two_factors(150); d$V2 <- measured(d$V2); d },
  misses = c("false_usual", "false_hc3", "held_usual", "held_hc3", "off_slope"), why = "what the scale misses goes to the second factor")
lines_of("12 places of 15, the second factor belongs to the place", function() two_factors(180, in_places(0.2), of_places()),
  misses = c("false_usual", "false_hc3"), why = "12 places are counted as 180 people")

# X leads to M (.39) and M to Y (.39), and X to Y only through M. In the other file the second arrow is not there.
MED <- 1000L
through <- function(case, make, real = TRUE, ...) try_out("mediation", case, 1000L, function() {
  corrected <<- list()
  by <- function(d) ask("mediation", d, outcome = "V1", focal = "V2", mediators = "V3", samples = MED)
  route <- "V2|V3|V1"
  outside <- function(ends) ends[[1L]] > 0 || ends[[2L]] < 0
  none <- by(make(FALSE))
  counts <- c(false_indirect = !held(none, "indirect", route, 0, "boot_low", "boot_high"), false_corrected = if (is.null(none)) NA else outside(corrected[[1L]]))
  if (!real) return(counts)
  corrected <<- list()
  o <- by(make(TRUE))
  c(counts, false_direct = found(o, "effects", "direct_effect"), held_indirect = held(o, "indirect", route, 0.39^2, "boot_low", "boot_high"),
    held_corrected = if (is.null(o)) NA else corrected[[1L]][[1L]] <= 0.39^2 && 0.39^2 <= corrected[[1L]][[2L]], off_indirect = off(o, "indirect", route, 0.39^2))
}, ...)
route_of <- function(n, real, draw = rnorm, x = rnorm(n), spread_m = function(x) 1, spread_y = function(x, m) 1, first = 0.39, second = if (real) 0.39 else 0) {
  m <- first * x + draw(n) * spread_m(x)
  columns(second * m + draw(n) * spread_y(x, m), x, m)
}
through("100 people", function(real) route_of(100, real))
through("100, neither arrow is there", function(real) route_of(100, FALSE, first = 0), real = FALSE, misses = c("false_indirect", "false_corrected"), why = "both arrows have to look real by chance, so it is too careful")
through("50 people", function(real) route_of(50, real), misses = "false_corrected", why = "the correction overdoes it with few people")
through("20 people", function(real) route_of(20, real), misses = c("false_corrected", "held_indirect", "held_corrected"), why = "samples of 20 people vary too little")
through("100, leaning errors", function(real) route_of(100, real, leaning))
through("30, leaning errors", function(real) route_of(30, real, leaning), misses = c("held_indirect", "held_corrected"), why = "few people and a rare far value")
through("100, uneven errors", function(real) route_of(100, real, spread_m = uneven, spread_y = function(x, m) uneven(x)), misses = "false_direct", why = "the samples allow for uneven errors, the usual test of the direct effect does not")
through("150, a yes from 15 people who spread twice as widely", function(real) route_of(150, real, x = few_yes(), spread_m = function(x) 1 + x, spread_y = function(x, m) 1 + x), misses = "false_direct", why = "the same")
through("150, one answer in ten missing in each column", function(real) as.data.frame(lapply(route_of(150, real), gaps, 0.1)))
through("150, people with a low result leave the middle empty", function(real) { d <- route_of(150, real); d$V3 <- silent(d$V3, d$V1); d },
  misses = c("held_indirect", "held_corrected", "off_indirect"), why = "who is left differs less in the result")
through("100, a cause of both the middle and the result is not in the model", function(real) {
  x <- rnorm(100); u <- rnorm(100); m <- 0.39 * x + 0.5 * u + rnorm(100)
  columns((if (real) 0.39 else 0) * m + 0.5 * u + rnorm(100), x, m)
}, misses = c("false_indirect", "false_corrected", "false_direct", "held_indirect", "held_corrected", "off_indirect"), why = "the second arrow takes in the hidden cause")
through("150, the middle measured with alpha .70", function(real) { d <- route_of(150, real); d$V3 <- measured(d$V3 / sqrt(1 + 0.39^2)) * sqrt(1 + 0.39^2); d },
  misses = c("false_direct", "held_indirect", "held_corrected", "off_indirect"), why = "what the scale misses looks like a direct effect")
through("150, the result really comes before the middle", function(real) { x <- rnorm(150); y <- 0.39 * x + rnorm(150); columns(y, x, 0.39 * y + rnorm(150)) }, real = FALSE,
  misses = c("false_indirect", "false_corrected"), why = "correlations do not know which came first")
through("12 places of 15, X belongs to the place", function(real) {
  x <- of_places(); m <- (if (real) 0.39 else 0) * x + in_places(0.2)
  columns(0.39 * m + in_places(0.2), x, m)
}, misses = c("false_indirect", "false_corrected", "false_direct", "held_indirect", "held_corrected"), why = "12 places are counted as 180 people. Here the first arrow is the one that is not there")

# The result follows both factors (.3 each). The interaction is .2, and 0 in the other file.
changed_by <- function(case, make, real = TRUE, ...) try_out("moderation", case, 2000L, function() {
  by <- function(d, ...) ask("moderation", d, outcome = "V1", focal = "V2", moderator = "V3", ...)
  none <- make(0)
  counts <- c(false_usual = found(by(none), "interaction", "V2|V3"), false_hc3 = found(by(none, errors = "hc3"), "interaction", "V2|V3"))
  if (!real) return(counts)
  d <- make(0.2)
  o <- by(d)
  c(counts, held_usual = held(o, "coefficients:V1", "V2|V3", 0.2), held_hc3 = held(by(d, errors = "hc3"), "coefficients:V1", "V2|V3", 0.2), off_change = off(o, "coefficients:V1", "V2|V3", 0.2))
}, ...)
crossed <- function(n, change, errors = rnorm(n), x = rnorm(n), w = beside(x, 0.3), spread = function(x, w) 1) columns(0.3 * x + 0.3 * w + change * x * w + errors * spread(x, w), x, w)
changed_by("100 people", function(change) crossed(100, change))
changed_by("30 people", function(change) crossed(30, change))
changed_by("100, leaning errors", function(change) crossed(100, change, leaning(100)))
changed_by("100, both factors lean", function(change) crossed(100, change, x = leaning(100), w = leaning(100)))
changed_by("100, uneven errors", function(change) crossed(100, change, spread = uneven), misses = c("false_usual", "held_usual"), why = "the usual error takes the spread to be even")
changed_by("150, a yes from 15 people who spread twice as widely", function(change) crossed(150, change, w = few_yes(), spread = twice), misses = c("false_usual", "held_usual"), why = "the same")
changed_by("150, one answer in ten missing in each column", function(change) as.data.frame(lapply(crossed(150, change), gaps, 0.1)))
changed_by("150, both factors measured with alpha .70", function(change) { d <- crossed(150, change); d$V2 <- measured(d$V2); d$V3 <- measured(d$V3); d },
  misses = c("held_usual", "held_hc3", "off_change"), why = "the errors of the two scales multiply")
changed_by("150, a curve instead of an interaction", function(change) { x <- rnorm(150); w <- beside(x, 0.5); columns(0.3 * x + 0.3 * x^2 + 0.3 * w + rnorm(150), x, w) }, real = FALSE,
  misses = c("false_usual", "false_hc3"), why = "where the two go together, their product stands in for the square")
changed_by("150, most people gave the top answer to the result", function(change) { x <- rnorm(150); w <- beside(x, 0.3); columns(answered((0.5 * x + 0.5 * w + rnorm(150)) / sqrt(1.65)), x, w) }, real = FALSE,
  misses = c("false_usual", "false_hc3"), why = "nobody can go above the top, so the second factor seems to weaken the first")
changed_by("12 places of 15, the moderator belongs to the place", function(change) crossed(180, change, in_places(0.2), w = of_places()))

# Axes A and B (.3 together), A leads to C (.4), B does not, C leads to D (.4). Three items each.
AXES <- list(constructs = paste0("L", 1:4), items_L1 = paste0("V", 1:3), items_L2 = paste0("V", 4:6), items_L3 = paste0("V", 7:9), items_L4 = paste0("V", 10:12), paths = c("L1:L3", "L2:L3", "L3:L4"))
GOOD <- c(0.8, 0.75, 0.7)
axes_of <- function(n, load = GOOD, own = function() rnorm(n), across = 0, joined = 0, skipped = 0) {
  A <- own()
  B <- 0.3 * A + sqrt(0.91) * own()
  C <- 0.4 * A + sqrt(0.84) * own()
  D <- 0.4 * C + skipped * A + sqrt(1 - 0.16 - skipped^2 - 2 * 0.16 * skipped) * own()
  E <- matrix(rnorm(12 * n), n)
  # The errors of the last items of B and C go together.
  E[, 9L] <- joined * E[, 6L] + sqrt(1 - joined^2) * E[, 9L]
  X <- cbind(A, B, C, D)[, rep(1:4, each = 3L)] * rep(load, each = n) + E * rep(sqrt(1 - load^2), each = n)
  # The first item of B also belongs to C.
  if (across > 0) X[, 4L] <- load[[1L]] * B + across * C + sqrt(1 - load[[1L]]^2 - across^2 - 2 * load[[1L]] * across * 0.12) * E[, 4L]
  X <- as.data.frame(X)
  names(X) <- paste0("V", 1:12)
  X
}
both_axes <- function(n) as.data.frame(lapply(axes_of(n), answered))
by_mean <- function(d) as.data.frame(lapply(d, function(x) replace(x, is.na(x), mean(x, na.rm = TRUE))))
# What PLS finds with very many people: its own aim, beside the true arrow between the axes.
aim_of <- function(make) of_many(function(n) {
  mode <<- "pls"
  opts <<- AXES
  m <- read_pls_model()
  s <- pls_solve(cor(make(n)), m)
  c(arrow = s$B["L1", "L3"], indirect = s$B["L1", "L3"] * s$B["L3", "L4"])
}, 3e5)
by_scores <- function(case, make, fill = NULL, large = make, ...) {
  aim <- NULL
  try_out("pls", case, 600L, function() {
    if (is.null(aim)) aim <<- aim_of(large)
    o <- do.call(ask, c(list("pls", make()), AXES, samples = 500L, fill_means = fill))
    c(false_arrow = found(o, "pls_paths", "L2|L3"), held_aim = held(o, "pls_paths", "L1|L3", aim[["arrow"]], "boot_low", "boot_high"),
      held_arrow = held(o, "pls_paths", "L1|L3", 0.4, "boot_low", "boot_high"), held_aim_through = held(o, "pls_indirect", "L1|L3|L4", aim[["indirect"]], "boot_low", "boot_high"),
      held_through = held(o, "pls_indirect", "L1|L3|L4", 0.16, "boot_low", "boot_high"),
      off_arrow = off(o, "pls_paths", "L1|L3", 0.4), off_second = off(o, "pls_paths", "L3|L4", 0.4))
  }, ...)
}
LOW <- c("held_arrow", "held_through", "off_arrow", "off_second")
low <- "a sum of items holds their errors, so every arrow comes out too low"
plain <- function(n = 3e5) axes_of(n)
by_scores("150 people", function() axes_of(150), large = plain, misses = LOW, why = low)
by_scores("60 people", function() axes_of(60), large = plain, misses = LOW, why = low)
by_scores("30 people", function() axes_of(30), large = plain, misses = c(LOW, "false_arrow", "held_aim", "held_aim_through"), why = "too few for the weights of the items")
by_scores("150, answers 1 to 5 that lean", function() both_axes(150), large = both_axes, misses = LOW, why = low)
by_scores("150, weak items (.60, .50, .40)", function() axes_of(150, c(0.6, 0.5, 0.4)), large = function(n) axes_of(n, c(0.6, 0.5, 0.4)), misses = LOW, why = low)
by_scores("250, one answer in 25 missing in each item", function() as.data.frame(lapply(axes_of(250), gaps, 0.04)), large = plain, misses = LOW, why = low)
by_scores("250, one in seven missing, filled with the mean", function() as.data.frame(lapply(axes_of(250), gaps, 0.15)), fill = "yes", large = function(n) by_mean(as.data.frame(lapply(axes_of(n), gaps, 0.15))), misses = LOW, why = low)
by_scores("12 places of 15, all axes alike by .30", function() axes_of(180, own = function() in_places(0.3)), large = plain, misses = c(LOW, "false_arrow", "held_aim", "held_aim_through"), why = "people of one place count as separate")
by_scores("150, an item of B belongs to C as well", function() axes_of(150, across = 0.35), large = function(n) axes_of(n, across = 0.35), misses = c(LOW, "false_arrow"), why = "the arrow from B to C stands in for it")
by_scores("150, an arrow from A to D is left out", function() axes_of(150, skipped = 0.3), large = function(n) axes_of(n, skipped = 0.3), misses = c("held_arrow", "held_through", "off_arrow"), why = "the arrow from C to D is too high for one reason and too low for another")

# The same people and arrows in the covariance model. `wrong`: the drawing leaves something out.
by_model <- function(case, make, wrong = FALSE, ...) try_out("sem", case, 400L, function() {
  o <- do.call(ask, c(list("sem", make()), AXES, samples = 200L))
  # Far from a normal shape the page goes by the scaled test (semReport.ts).
  p <- if (any(o[, 1L] == "_note" & o[, 2L] == "not_normal")) at(o, "full/sem_fit_all", "p", "model_scaled") else at(o, "sem_test", "model", "p")
  # "The model does not fit well enough": one of the four guides of the page is missed.
  guide <- function(row) at(o, "sem_fit", row, "value")
  poor <- guide("cfi") < 0.9 || guide("tli") < 0.9 || guide("rmsea") > 0.08 || guide("srmr") > 0.08
  # Between axes the page goes by the interval, and by P only where there is none (findings.ts).
  c(false_arrow = !held(o, "sem_paths", "L2|L3", 0, "boot_low", "boot_high"), false_arrow_p = found(o, "sem_paths", "L2|L3"), held_arrow = held(o, "sem_paths", "L1|L3", 0.4, "boot_low", "boot_high"),
    held_through = held(o, "sem_indirect", "L1|L3|L4", 0.16, "boot_low", "boot_high"),
    off_arrow = off(o, "sem_paths", "L1|L3", 0.4, "beta"), off_second = off(o, "sem_paths", "L3|L4", 0.4, "beta"),
    if (wrong) c(noticed_test = p < 0.05, noticed_fit = poor) else c(false_test = p < 0.05, blamed_fit = poor))
}, ...)
by_model("150 people", function() axes_of(150))
by_model("60 people", function() axes_of(60), misses = c("false_test", "blamed_fit"), why = "chi-square is too large with few people")
by_model("150, answers 1 to 5 that lean", function() both_axes(150), misses = c("false_test", "blamed_fit"), why = "chi-square is too large for answers that lean")
by_model("12 places of 15, all axes alike by .30", function() axes_of(180, own = function() in_places(0.3)), misses = c("false_arrow", "false_arrow_p", "held_arrow", "held_through"), why = "people of one place count as separate")
by_model("150, an item of B belongs to C as well", function() axes_of(150, across = 0.35), wrong = TRUE, misses = c("false_arrow", "false_arrow_p", "noticed_test", "noticed_fit"), why = "the arrow from B to C stands in for it, and the model still fits")
by_model("150, the errors of two items go together by .40", function() axes_of(150, joined = 0.4), wrong = TRUE, misses = c("noticed_test", "noticed_fit"), why = "one pair among 66 is little")
by_model("150, an arrow from A to D is left out", function() axes_of(150, skipped = 0.3), wrong = TRUE, misses = c("held_through", "off_second", "noticed_test", "noticed_fit"), why = "the arrow from C to D takes it in, and the model still fits")

# Yes or no follows the first factor (b = .5) and not the second; the two go together by .3. `rate`: how many say yes.
chance_of_yes <- function(case, n, rate = 0.5, x = function() { x1 <- rnorm(n); cbind(x1, beside(x1, 0.3)) }, more = function(X) 0, spoil = identity, truth = 0.5, ...) {
  level <- qlogis(rate) * sqrt(1 + 0.346 * 0.25)
  file <- function() { X <- x(); y <- as.numeric(runif(nrow(X)) < plogis(level + 0.5 * X[, 1L] + more(X))); spoil(columns(y, X[, 1L], X[, 2L])) }
  try_out("logistic", case, 2000L, function() {
    o <- ask("logistic", file(), outcome = "V1", event = "1", predictors = c("V2", "V3"))
    c(false_wald = found(o, "logit_coefficients", "V3"), held_odds = held(o, "logit_coefficients", "V2", exp(truth), "odds_low", "odds_high"), off_b = off(o, "logit_coefficients", "V2", truth))
  }, ...)
}
# A cause that is left out brings the slope of the others closer to zero, also when it goes together with none of them.
# So the truth is the slope that the smaller model has among very many people. `r`: how the two factors go together.
smaller <- function(r, hidden) of_many(function(n) {
  X <- matrix(rnorm(n), n)
  X <- cbind(1, X, beside(X[, 1L], r))
  glm.fit(X, plogis(0.5 * X[, 2L] + hidden(X)), family = quasibinomial())$coefficients[[2L]]
})
chance_of_yes("300 people, half say yes", 300)
chance_of_yes("40 people, half say yes", 40, misses = "off_b", why = "with few people the estimate lies too far from zero")
chance_of_yes("200, 12 say yes", 200, 0.06, misses = "off_b", why = "the same with few answers of one kind")
chance_of_yes("100, 5 say yes", 100, 0.05, misses = c("false_wald", "off_b"), why = "the same, and Wald's test gets too careful")
chance_of_yes("200, the second factor is a yes from 10 people", 200, x = function() cbind(rnorm(200), sample(rep(0:1, c(190, 10)))), misses = "false_wald", why = "ten people say too little for a normal curve")
chance_of_yes("200, both factors lean", 200, x = function() cbind(leaning(200), leaning(200)))
chance_of_yes("150, one person far out who goes against the rest", 150, spoil = function(d) { d[1L, 1:2] <- c(0, 8); d }, misses = c("held_odds", "off_b"), why = "one person pulls the whole curve")
chance_of_yes("200, people who say no often leave the first factor empty", 200, spoil = function(d) { d$V2[runif(200) < 0.5 * (d$V1 == 0)] <- NA; d })
chance_of_yes("200, a cause that is not in the model", 200, more = function(X) beside(X[, 2L], 0.5), truth = smaller(0.3, function(X) beside(X[, 3L], 0.5)),
  misses = "false_wald", why = "the second factor stands in for it")
chance_of_yes("12 places of 15, the second factor belongs to the place", 180, x = function() cbind(rnorm(180), of_places()), more = function(X) 0.9 * of_places(), truth = smaller(0, function(X) 0.9 * rnorm(nrow(X))),
  misses = "false_wald", why = "12 places are counted as 180 people")

# What the app offers for people inside places. The first factor belongs to the place, the second to each person.
of_the_place <- function(case, place, alike = function(place) of_places(place) * 0.5, differ = 0, ...) try_out("nested", case, 1000L, function() {
  n <- length(place)
  file <- function(b) { w <- of_places(place); x <- rnorm(n); columns(b * w + differ * of_places(place) * x + alike(place) + rnorm(n), place, w, x) }
  by <- function(d) ask("nested", d, outcome = "V1", group = "V2", predictors = c("V3", "V4"))
  none <- by(file(0))
  c(false_place = found(none, "nested_coefficients", "V3"), false_person = found(none, "nested_coefficients", "V4"), held_place = held(by(file(0.5)), "nested_coefficients", "V3", 0.5))
}, ...)
of_the_place("30 places of 15", rep(1:30, each = 15))
of_the_place("12 places of 15", PLACE)
of_the_place("6 places of 15", rep(1:6, each = 15), misses = c("false_place", "held_place"), why = "six places say little about how places differ")
of_the_place("12 places of 5 to 60 people", rep(1:12, rep(c(5, 10, 20, 60), 3)))
of_the_place("12 places of 15 that lean", PLACE, function(place) leaning(max(place))[place] * 0.5)
of_the_place("12 places of 15, the second factor matters differently in each", PLACE, differ = 0.4, misses = "false_person", why = "the model gives every place the same line")

# The interval of alpha (Feldt).
hangs_together <- function(case, n, load, from = identity, own = function() rnorm(n), ...) {
  k <- length(load)
  make <- function(n, f = rnorm(n)) { X <- as.data.frame(lapply(load, function(l) from(l * f + sqrt(1 - l^2) * rnorm(n)))); names(X) <- paste0("V", seq_len(k)); X }
  truth <- of_many(function(many) alpha_of(as.matrix(make(many))))
  try_out("reliability", case, 2000L, function() c(held_alpha = held(ask("reliability", make(n, own()), variables = paste0("V", seq_len(k))), "reliability", "scale", truth)), ...)
}
hangs_together("100 people, five equal items", 100, rep(0.7, 5))
hangs_together("15 people, five equal items", 15, rep(0.7, 5))
hangs_together("100, five unequal items", 100, c(0.9, 0.8, 0.6, 0.5, 0.3))
hangs_together("100, answers 1 to 5 that lean", 100, rep(0.7, 5), answered, misses = "held_alpha", why = "the interval is for a normal shape")
hangs_together("12 places of 15, the axis alike by .30", 180, rep(0.7, 5), own = function() in_places(0.3), misses = "held_alpha", why = "people of one place count as separate")

# ---- The work -----------------------------------------------------------------------------------

chosen <- function(which) {
  if (length(asked) < which) return(names(cases))
  picked <- strsplit(asked[[which]], ",")[[1L]]
  stopifnot(picked %in% names(cases))
  picked
}
one_file <- function(name, file) {
  begin(1000000L * match(name, names(cases)) + file, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  refused <<- told <<- character()
  sent <<- people <<- list()
  counts <- cases[[name]]$one()
  weak <- intersect(unique(told), WEAKENING)
  c(list(file = file), as.list(counts), refused = paste(unique(refused), collapse = " "), warned = paste(weak, collapse = " "))
}
# The limits need the names of what is counted, which only a file shows. It is thrown away.
measures <- function(name) setdiff(names(one_file(name, 0L)), c("file", "refused", "warned"))

if (asked[[1L]] == "limits") {
  for (name in names(cases)) {
    case <- cases[[name]]
    counted <- measures(name)
    stopifnot(case$misses %in% counted)
    write.table(data.frame(name = name, analysis = case$analysis, case = case$case, counted = counted, from = vapply(counted, function(m) RIGHT[[sub("_.*", "", m)]][[1L]], 0),
      to = vapply(counted, function(m) RIGHT[[sub("_.*", "", m)]][[2L]], 0), expected = ifelse(counted %in% case$misses, "outside", "right"),
      why = ifelse(counted %in% case$misses, case$why, ""), files = case$files, first_seed = 1000000L * match(name, names(cases)) + 1L), sep = ",", qmethod = "double", row.names = FALSE, col.names = name == names(cases)[[1L]])
  }
}

if (asked[[1L]] == "run") {
  folder <- asked[[2L]]
  dir.create(folder, showWarnings = FALSE)
  jobs <- do.call(rbind, lapply(chosen(3L), function(name) data.frame(name = name, part = seq_len(cases[[name]]$files / 50 * as.integer(Sys.getenv("TIMES", "1"))))))
  jobs$path <- file.path(folder, sprintf("%s-%03d.csv", jobs$name, jobs$part))
  jobs <- jobs[!file.exists(jobs$path), ]
  invisible(parallel::mclapply(seq_len(nrow(jobs)), function(j) {
    files <- lapply(50L * (jobs$part[[j]] - 1L) + seq_len(50L), function(file) as.data.frame(one_file(jobs$name[[j]], file)))
    # Written whole or not at all, so that a stopped run leaves no half part.
    write.csv(do.call(rbind, files), paste0(jobs$path[[j]], ".new"), row.names = FALSE)
    file.rename(paste0(jobs$path[[j]], ".new"), jobs$path[[j]])
  }, mc.cores = as.integer(Sys.getenv("CORES", "2")), mc.preschedule = FALSE))
  cat(sum(file.exists(jobs$path)), "of", nrow(jobs), "parts done\n")
}

if (asked[[1L]] == "judge") {
  limits <- read.csv(file.path(here, "limits.csv"), encoding = "UTF-8")
  rows <- lapply(unique(limits$name), function(name) {
    parts <- list.files(asked[[2L]], paste0("^", name, "-[0-9]+\\.csv$"), full.names = TRUE)
    if (length(parts) == 0L) return(NULL)
    files <- do.call(rbind, lapply(parts, read.csv, colClasses = c(refused = "character", warned = "character")))
    files[c("refused", "warned")] <- lapply(files[c("refused", "warned")], function(x) ifelse(is.na(x), "", x))
    share_of <- function(x) {
      words <- sort(table(unlist(strsplit(x, " "))), decreasing = TRUE) / nrow(files)
      paste(sprintf("%s %.2f", names(words), words), collapse = "; ")
    }
    each <- limits[limits$name == name, ]
    counts <- do.call(rbind, lapply(seq_len(nrow(each)), function(i) {
      x <- as.numeric(files[[each$counted[[i]]]])
      x <- x[is.finite(x)]
      value <- mean(x)
      # The Monte Carlo error of an average (Morris, White and Crowther, 2019); for a share it is the usual one.
      error <- sd(x) / sqrt(length(x))
      # A share cannot lie below 0 or above 1, so a limit there is never crossed.
      inside <- (each$from[[i]] == 0 || value - 2 * error >= each$from[[i]]) && (each$to[[i]] == 1 || value + 2 * error <= each$to[[i]])
      beyond <- value + 2 * error < each$from[[i]] || value - 2 * error > each$to[[i]]
      data.frame(value = round(value, 4), error = round(error, 4), files = length(x), found = if (length(x) < 2L) "no number" else if (inside) "right" else if (beyond) "outside" else "cannot tell")
    }))
    cbind(each[c("name", "analysis", "case", "counted", "from", "to", "expected", "first_seed")], counts, made = nrow(files), refused = round(mean(files$refused != ""), 3), why_refused = share_of(files$refused),
      warned = round(mean(files$warned != ""), 3), warned_of = share_of(files$warned))
  })
  write.csv(do.call(rbind, rows), row.names = FALSE)
}

if (asked[[1L]] == "page") {
  results <- read.csv(asked[[2L]], encoding = "UTF-8")
  warnings <- read.csv(asked[[3L]], encoding = "UTF-8")
  # Bold lies outside its limits, and a question mark stands where chance leaves it open.
  shown <- function(kind, value, found) {
    number <- if (kind == "off") sub("^[+-]0%", "0%", sprintf("%+.0f%%", 100 * value)) else sub("^0", "", sprintf("%.3f", value))
    switch(found, outside = paste0("**", number, "**"), "cannot tell" = paste0(number, "?"), number)
  }
  for (analysis in unique(results$analysis)) {
    of <- results[results$analysis == analysis, ]
    counted <- unique(of$counted)
    cat("\n### `", analysis, "`\n\n| Case | ", paste0("`", counted, "`", collapse = " | "), " | Files | The app warns |\n|", strrep("---|", length(counted) + 3L), "\n", sep = "")
    for (name in unique(of$name)) {
      each <- of[of$name == name, ]
      cells <- vapply(counted, function(m) { i <- match(m, each$counted); if (is.na(i)) "" else shown(sub("_.*", "", m), each$value[[i]], each$found[[i]]) }, "")
      # What is said of fewer than 5 in 100 sets of people is left out.
      said <- warnings[warnings$name == name, ]
      codes <- regmatches(said$warned_of, gregexpr("[a-z_]+ [0-9.]+", said$warned_of))[[1L]]
      codes <- codes[as.numeric(sub(".* ", "", codes)) >= 0.05]
      warned <- paste(sprintf("`%s` %.0f", sub(" .*", "", codes), 100 * as.numeric(sub(".* ", "", codes))), collapse = ", ")
      cat("| ", each$case[[1L]], " | ", paste(cells, collapse = " | "), " | ", format(each$made[[1L]], big.mark = ","), " | ", warned, " |\n", sep = "")
    }
    share <- !grepl("^off", of$counted)
    cat("\nMonte Carlo error at most ", sub("^0", "", sprintf("%.3f", max(of$error[share]))), if (!all(share)) sprintf(", and %.1f points for `off`", 100 * max(of$error[!share])), ".\n", sep = "")
  }
}

# The numbers of a run stay true while the app learns to warn. This counts the warnings alone, with the app as it is now.
# Many cases make two sets of people for a file, without the effect and with it. A person has one, so each counts alone;
# `warned` in a run holds what was said of either.
if (asked[[1L]] == "warns") {
  # Of the list only `no_intervals` comes from the samples, and it is rare. So a few are enough. But PLS-SEM speaks of clear
  # arrows alone, and with 20 samples an arrow that is not there is clear twice as often as it should be.
  boot_samples <- function(...) if (mode == "pls") 300L else 20L
  rows <- parallel::mclapply(chosen(2L), function(name) {
    said <- unlist(lapply(seq_len(200L), function(file) {
      one_file(name, file)
      vapply(people, function(p) paste(intersect(p$told, WEAKENING), collapse = " "), "")
    }))
    words <- sort(table(unlist(strsplit(said, " "))), decreasing = TRUE) / length(said)
    data.frame(name = name, sets = length(said), warned = round(mean(said != ""), 3), warned_of = paste(sprintf("%s %.2f", names(words), words), collapse = "; "))
  }, mc.cores = as.integer(Sys.getenv("CORES", "2")), mc.preschedule = FALSE)
  write.csv(do.call(rbind, rows), row.names = FALSE)
}

# What follows was looked at because of what the runs had shown, and not declared before them.

# Is the chi-square of the covariance model too high as often in other files? Without the samples, which take the time.
if (asked[[1L]] == "fit") {
  boot_samples <- function(...) 2L
  for (name in c("sem67", "sem68", "sem69", "sem70")) {
    called <- unlist(parallel::mclapply(20000L + seq_len(5000L), function(file) one_file(name, file)[["false_test"]], mc.cores = as.integer(Sys.getenv("CORES", "2"))))
    called <- called[!is.na(called)]
    cat(sprintf("%s  %-40s %.4f, Monte Carlo error %.4f, %d files\n", name, cases[[name]]$case, mean(called), sd(called) / sqrt(length(called)), length(called)))
  }
}

# The sign of an axis is arbitrary, and each sample has to settle it. The app gives every item a side from the whole file,
# settled among the items of its axis. Each sample begins with an axis in which every item counts the same, on its side, and
# is left as it comes. Before ENGINE 11 each sample began with all items on one side, and its axes were turned to agree with
# the weights of the whole file. Here the same samples are settled in eight ways.
# `error_empty` and `error_true` need no rule to compare with: the error that the samples give, beside how far the arrow
# really differs from file to file. 1 is right. Below each case: how the errors of the app differ from those before.
if (asked[[1L]] == "signs") {
  mode <- "pls"
  WEAK <- c(0.6, 0.5, 0.4)
  # Four items for each axis, two of them asked the other way round.
  half_turned <- function(n) {
    A <- rnorm(n)
    C <- 0.4 * A + sqrt(0.84) * rnorm(n)
    axes <- cbind(A, 0.3 * A + sqrt(0.91) * rnorm(n), C, 0.4 * C + sqrt(0.84) * rnorm(n))
    load <- rep(c(0.6, 0.5, -0.6, -0.5), 4L)
    X <- axes[, rep(1:4, each = 4L)] * rep(load, each = n) + matrix(rnorm(16L * n), n) * rep(sqrt(1 - load^2), each = n)
    as.data.frame(`colnames<-`(X, paste0("V", 1:16)))
  }
  FOUR <- list(constructs = paste0("L", 1:4), items_L1 = paste0("V", 1:4), items_L2 = paste0("V", 5:8), items_L3 = paste0("V", 9:12), items_L4 = paste0("V", 13:16), paths = AXES$paths)
  # Items that make up the axes A and B and hardly go together. The third one works against the other two.
  made_up <- function(n) {
    X <- matrix(rnorm(6L * n), n) + 0.3 * rnorm(n)
    of <- function(v) drop(X[, v] %*% c(1, 0.6, -0.8)) / sqrt(1.96 + 0.09 * 0.64 + 0.04)
    C <- 0.4 * of(1:3) + sqrt(0.84) * rnorm(n)
    D <- 0.4 * C + sqrt(0.84) * rnorm(n)
    Y <- cbind(C, D)[, rep(1:2, each = 3L)] * rep(GOOD, each = n) + matrix(rnorm(6L * n), n) * rep(sqrt(1 - GOOD^2), each = n)
    as.data.frame(`colnames<-`(cbind(X, Y), paste0("V", 1:12)))
  }
  # The four items of A ask about two parts of it that have nothing to do with each other.
  in_parts <- function(n, second = 1) {
    parts <- matrix(rnorm(2L * n), n)
    A <- rowSums(parts) / sqrt(2)
    C <- 0.4 * A + sqrt(0.84) * rnorm(n)
    others <- cbind(0.3 * A + sqrt(0.91) * rnorm(n), C, 0.4 * C + sqrt(0.84) * rnorm(n))
    load <- c(0.75, 0.75, 0.75 * second, 0.75 * second, rep(GOOD, 3L))
    X <- cbind(parts[, c(1L, 1L, 2L, 2L)], others[, rep(1:3, each = 3L)]) * rep(load, each = n) + matrix(rnorm(13L * n), n) * rep(sqrt(1 - load^2), each = n)
    as.data.frame(`colnames<-`(X, paste0("V", 1:13)))
  }
  PARTS <- list(constructs = paste0("L", 1:4), items_L1 = paste0("V", 1:4), items_L2 = paste0("V", 5:7), items_L3 = paste0("V", 8:10), items_L4 = paste0("V", 11:13), paths = AXES$paths)
  # One item says what the axis is. The other four go together among themselves and hardly with it.
  led_by_one <- function(n) {
    A <- rnorm(n)
    others <- 0.2 * A + sqrt(0.96) * rnorm(n)
    C <- 0.4 * A + sqrt(0.84) * rnorm(n)
    axes <- cbind(A, others, others, others, others, 0.3 * A + sqrt(0.91) * rnorm(n), C, 0.4 * C + sqrt(0.84) * rnorm(n))
    load <- c(0.85, rep(0.7, 4L), rep(GOOD, 3L))
    X <- axes[, c(1:5, rep(6:8, each = 3L))] * rep(load, each = n) + matrix(rnorm(14L * n), n) * rep(sqrt(1 - load^2), each = n)
    as.data.frame(`colnames<-`(X, paste0("V", 1:14)))
  }
  LED <- list(constructs = paste0("L", 1:4), items_L1 = paste0("V", 1:5), items_L2 = paste0("V", 6:8), items_L3 = paste0("V", 9:11), items_L4 = paste0("V", 12:14), paths = AXES$paths)
  # Two items of A that ask about two parts of it.
  two_items <- function(n) `names<-`(in_parts(n)[-c(2L, 4L)], paste0("V", 1:11))
  TWO <- list(constructs = paste0("L", 1:4), items_L1 = paste0("V", 1:2), items_L2 = paste0("V", 3:5), items_L3 = paste0("V", 6:8), items_L4 = paste0("V", 9:11), paths = AXES$paths)
  # The first principal component of the items of each axis: a rule that was tried and given up.
  component <- function(R, whole) {
    sides <- sign(whole$L) * drawn$member
    for (l in setdiff(drawn$lv, drawn$formative)) {
      own <- sign(eigen(R[drawn$items[[l]], drawn$items[[l]]], symmetric = TRUE)$vectors[, 1L])
      sides[drawn$items[[l]], l] <- if (sum(own * whole$L[drawn$items[[l]], l]) < 0) -own else own
    }
    sides
  }
  as_found <- NULL
  weights <- pls_weights
  pls_weights <- function(...) as_found <<- weights(...)
  turned <- function(x) ifelse(colSums(x) < 0, -1, 1)
  WAYS <- c("begun on the sides, then left (the app)", "the weights of the whole file (before)", "the signs of its loadings", "the sides of the items", "the first component of the items", "the sum of the loadings", "most of the loadings (plspm)", "left as it comes")
  tried <- list(list("150 people", 150L, function(n) axes_of(n), AXES), list("60 people", 60L, function(n) axes_of(n), AXES), list("150, weak items", 150L, function(n) axes_of(n, WEAK), AXES),
    list("150, weak items, half of them asked the other way", 150L, half_turned, FOUR), list("150, items that make up the axes", 150L, made_up, c(AXES, list(formative = c("L1", "L2")))),
    list("150, an axis of two parts", 150L, in_parts, PARTS), list("150, an axis of two parts, the second asked the other way", 150L, function(n) in_parts(n, -1), PARTS),
    list("200, an axis led by one item", 200L, led_by_one, LED), list("150, an axis of two items that do not go together", 150L, two_items, TWO))
  if (length(asked) > 1L) tried <- tried[as.integer(strsplit(asked[[2L]], ",")[[1L]])]
  for (case in tried) {
    opts <- case[[4L]]
    drawn <- read_pls_model()
    n <- case[[2L]]
    known <- pls_solve(cor(case[[3L]](3e5)), drawn)
    aim <- known$B["L1", "L3"]
    counts <- do.call(rbind, parallel::mclapply(seq_len(1000L), function(file) {
      begin(95e6 + file, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
      d <- as.matrix(case[[3L]](n))
      whole <- pls_solve(cor(d), drawn)
      if (is.null(whole)) return(NULL)
      whole$sides <- pls_sides(cor(d), drawn, whole)
      # Both arrows with the sign that the axes have among very many people.
      right <- turned(whole$L * known$L)
      real <- c(whole$B["L2", "L3"] * right[[2L]], whole$B["L1", "L3"] * right[[1L]]) * right[[3L]]
      by_component <- component(cor(d), whole)
      b <- replicate(500L, {
        R <- cor(d[sample.int(n, n, replace = TRUE), ])
        s <- pls_solve(R, drawn, like = whole$W)
        if (is.null(s)) return(rep(NA_real_, 2L * length(WAYS)))
        came <- turned(as_found * s$W)
        app <- pls_solve(R, drawn, sides = whole$sides)
        if (is.null(app)) return(rep(NA_real_, 2L * length(WAYS)))
        L <- R %*% s$W
        ways <- cbind(1, turned(L * sign(whole$L) * drawn$member), turned(L * whole$sides), turned(L * by_component), turned(L * drawn$member), turned(sign(L) * drawn$member), came)
        c(app$B["L2", "L3"], s$B["L2", "L3"] * ways[2L, ] * ways[3L, ], app$B["L1", "L3"], s$B["L1", "L3"] * ways[1L, ] * ways[3L, ])
      })
      b <- b[, !is.na(b[1L, ]), drop = FALSE]
      errors <- apply(b, 1L, sd)
      p <- 2 * pnorm(-abs(rep(real, each = length(WAYS)) / errors))
      # The interval of the whole file's own arrow, turned as the arrow itself.
      ends <- apply(b[length(WAYS) + seq_along(WAYS), ] * right[[1L]] * right[[3L]], 1L, quantile, c(0.025, 0.975), type = 6L)
      c(p < 0.05, ends[1L, ] <= aim & aim <= ends[2L, ], errors, real)
    }, mc.cores = as.integer(Sys.getenv("CORES", "2"))))
    k <- length(WAYS)
    shares <- matrix(colMeans(counts[, seq_len(5L * k)]), k, dimnames = list(WAYS, c("false_arrow", "found_true", "held_aim", "error_empty", "error_true")))
    for (arrow in 1:2) shares[, 3L + arrow] <- shares[, 3L + arrow] / sd(counts[, 5L * k + arrow])
    cat("\n", case[[1L]], ", ", nrow(counts), " files\n", sep = "")
    print(round(shares, 3L))
    errors <- counts[, 3L * k + seq_len(2L * k)]
    change <- t(sapply(c(empty = 0L, true = 1L), function(arrow) {
      ratio <- errors[, arrow * k + 1L] / errors[, arrow * k + 2L]
      c(moved_less_than_1_percent = mean(abs(ratio - 1) < 0.01), median = median(ratio) - 1, one_in_ten_above = quantile(ratio, 0.9, names = FALSE) - 1)
    }))
    print(round(change, 3L))
  }
}

# The arrow from B to C is not there. PLS gives its own weights
# to the items; the other way is the mean of the items of each axis and an ordinary regression.
if (asked[[1L]] == "empty") {
  mode <- "pls"
  opts <- AXES
  drawn <- read_pls_model()
  beside_means <- function(make, files = 2000L) {
    begin(94e6, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
    both <- vapply(seq_len(files), function(file) {
      d <- make()
      B <- pls_solve(cor(d), drawn)$B
      means <- as.data.frame(scale(sapply(1:3, function(axis) rowMeans(scale(d[3L * axis - 2:0])))))
      row <- summary(lm(V3 ~ V1 + V2, means))$coefficients["V2", ]
      c(if (is.null(B)) NA else B["L2", "L3"], row[["Estimate"]], row[["Pr(>|t|)"]] < 0.05)
    }, c(0, 0, 0))
    small <- function(x) mean(abs(x) < 0.04, na.rm = TRUE)
    c(spread_pls = sd(both[1L, ], na.rm = TRUE), spread_means = sd(both[2L, ]), near_zero_pls = small(both[1L, ]), near_zero_means = small(both[2L, ]), false_means = mean(both[3L, ]))
  }
  print(round(rbind("150 people" = beside_means(function() axes_of(150)), "60 people" = beside_means(function() axes_of(60)),
    "150, weak items" = beside_means(function() axes_of(150, c(0.6, 0.5, 0.4))), "150, leaning answers" = beside_means(function() both_axes(150))), 3L))
}

if (asked[[1L]] == "app") {
  as_the_app <- TRUE
  # Every number of `sent` once more from the script of the app, in a folder of its own as the app makes it.
  furthest <- function(s) {
    folder <- tempfile("app")
    dir.create(folder)
    back <- setwd(folder)
    on.exit({ setwd(back); unlink(folder, recursive = TRUE) })
    file.copy(list.files(BRIDGE, full.names = TRUE), folder)
    text <- as.data.frame(lapply(s$data, function(x) ifelse(is.na(x), "NA", sprintf("%.17g", x))))
    write.csv(text, "data.csv", row.names = FALSE, quote = FALSE)
    given <- Filter(Negate(is.null), s$opts)
    system2("Rscript", shQuote(c("--vanilla", "analyze_data.R", s$kind, paste0(names(given), "=", vapply(given, paste, "", collapse = ",")))), stdout = FALSE, stderr = FALSE)
    of <- function(m) setNames(m[, 4L], paste(m[, 1L], m[, 2L], m[, 3L], sep = "/"))
    told <- as.matrix(read.csv("result.csv", colClasses = "character", na.strings = character()))
    # A warning whose check misses a function keeps quiet, here as in the app. So what is said has to be the same as well.
    warned <- function(m) sort(unique(intersect(m[m[, 1L] == "_note", 2L], WEAKENING)))
    if (!identical(warned(s$told), warned(told))) stop(s$kind, ": here ", toString(warned(s$told)), "; the app ", toString(warned(told)))
    app <- of(told)
    ours <- of(s$told)
    ours <- ours[!duplicated(names(ours)) & !grepl("^_", names(ours))]
    stopifnot(length(ours) > 0L, names(ours) %in% names(app))
    x <- suppressWarnings(as.numeric(ours))
    y <- suppressWarnings(as.numeric(app[names(ours)]))
    stopifnot(is.na(x) == is.na(y))
    c(numbers = sum(is.finite(x)), furthest = max(0, (abs(x - y) / pmax(1, abs(x)))[is.finite(x)]))
  }
  for (name in chosen(2L)) {
    one_file(name, 1L)
    same <- vapply(Filter(function(s) !is.null(s$told), sent), furthest, c(numbers = 0, furthest = 0))
    cat(sprintf("%-18s %5d numbers in %d results, the furthest %.1e apart\n", name, sum(same[1L, ]), ncol(same), max(same[2L, ])))
  }
}
