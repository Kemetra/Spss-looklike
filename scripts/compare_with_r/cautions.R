# How often does a result warn that its model does not hold, where it holds and where it does not? Made-up data whose
# truth is known, and the app's own functions.
#
#   Rscript cautions.R BRIDGE_FOLDER [FILES_PER_CASE [MODELS]]
#   MODELS: regression,mediation,logistic,ordered,unordered,counts,everybody
#
# One line for each case: the share of files with a warning of uneven errors, of a bent relationship and of one person.
# `everybody` leaves out every person of a file in turn, and counts the warnings that the app misses because it tries
# only the three who weigh most by a quick guess. The numbers are in docs/plans/2026-12-27-when-a-model-does-not-hold.md.
args <- commandArgs(TRUE)
bridge <- args[[1L]]
files <- if (length(args) > 1L) as.integer(args[[2L]]) else 400L
models <- if (length(args) > 2L) strsplit(args[[3L]], ",")[[1L]] else c("regression", "mediation", "logistic", "ordered", "unordered", "counts", "everybody")

# Everything that a file of the app defines by itself, without what it runs.
for (f in c("analyze_data", "models", "estimates", "logistic", "answers", "counts")) for (e in parse(file.path(bridge, paste0(f, ".R")), keep.source = FALSE)) {
  if (!is.call(e) || !identical(e[[1L]], as.name("<-")) || !is.name(e[[2L]])) next
  if (grepl("^[A-Z_]+$", as.character(e[[2L]])) || (is.call(e[[3L]]) && identical(e[[3L]][[1L]], as.name("function")))) try(eval(e), silent = TRUE)
}
LEVEL <- 0.95
SIDES <- 2L
ENDS <- c(0.025, 0.975)
put <- function(...) invisible()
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
for (model in setdiff(models, "everybody")) for (now in cases_of(model)) for (n in c(40L, 150L, 400L)) {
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
