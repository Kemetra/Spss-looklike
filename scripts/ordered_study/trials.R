# How often each way is right, on made-up people whose model is known. "As numbers" is the app of today: sem.R and
# fairness.R themselves. "As ordered" is sem_ordered.R for one group and ordered.R between groups, which give the numbers of
# lavaan (side_by_side.R).
#
# What was expected before the first run, so that nothing is chosen for its score:
#   a good way refuses 5% of right models (3% to 8% counts as good), covers the true value in 95% of its intervals (92% to
#   97%), and is off by less than 5% of a loading. With 400 files the share of 5% moves by 1.1 points by chance alone, and
#   that of 95% as well; one of 50% by 2.5.
#
# "errors" was added with the build. It counts the intervals of the standardised arrows, of a route over an axis and of the
# links of the axes, and how often an arrow that is not there passes for one, by the classic errors and by those that lavaan
# has since 0.7-3. Written down before its first run: the limits are the same (intervals 92% to 97%, tests 3% to 8%). The app
# takes the classic errors, those of Mplus and of the papers, unless the newer ones meet the limits in at least three more of
# the lines with 200 people or more. They did, in 15 of the 18 lines against 10 (errors.csv), so the app has the newer ones.
#
# "srmr" was added with the page, after the review of it. The page called a model wrong as soon as SRMR stood above .08, and
# chance alone lifts SRMR above that when answers are few. Written down before the first run: a rule for "does not fit" may
# say so of at most 8% of right models in every line with 200 people or more. Of the rules that meet it, the page takes the
# one that finds the badly wrong model most often. The rules: SRMR itself, SRMR and p < .05, SRMR without the part of chance,
# that and p < .05. Added later: "_sure", how often the whole interval stays below .08, and "bad_held", how often the
# interval holds the .0901 that the badly wrong model has in a population.
#
# Run: Rscript trials.R fit|groups|errors|srmr FILES [PART OF]     PART OF: 2 4 takes the second quarter of the rows
source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1L])), "ordered.R"))
source(file.path(dirname(BRIDGE), "../../scripts/ordered_study/made_up.R"))
# The app itself, without its last lines that read a file and write one: every function of analyze_data.R and every number
# that it holds fixed (their names are in capitals), then its parts. `opts` is empty here, so these are its defaults.
for (line in as.list(parse(file.path(BRIDGE, "analyze_data.R"), encoding = "UTF-8"))) {
  if (!is.call(line) || !identical(line[[1L]], as.name("<-"))) next
  if ((is.call(line[[3L]]) && identical(line[[3L]][[1L]], as.name("function"))) || (is.name(line[[2L]]) && grepl("^[A-Z_0-9]+$", line[[2L]]))) eval(line)
}
for (part in c("models.R", "share.R", "pls.R", "sem.R", "pls_detail.R", "pls_printout.R", "sem_printout.R", "sem_ordered.R", "fairness.R")) source(file.path(BRIDGE, part), encoding = "UTF-8")
fail <- function(code, detail = "") stop(paste(code, detail), call. = FALSE)
told <- list()
put <- function(.table, .row, ...) told[[paste(.table, .row)]] <<- list(...)
put_grid <- function(...) invisible()
asked <- commandArgs(TRUE)
files <- as.integer(asked[[2L]])
part <- if (length(asked) > 3L) as.integer(asked[3:4]) else c(1L, 1L)
quiet <- function(run) tryCatch(suppressWarnings(run), error = function(e) NULL)
# One file without a result is a finding. A row without any result of the app means that the app has moved on from this script.
needs_the_app <- function(each) if (all(vapply(each, function(e) is.null(e$a), TRUE))) stop("the app gave no result at all: ", app_said)
# A share of fewer than a tenth of the files says nothing.
percent <- function(x) if (length(x) < files / 10) NA else 100 * mean(x, na.rm = TRUE)

# Three axes with four items each, all pairs of axes .4 together.
LOADS <- c(0.8, 0.7, 0.6, 0.7)
m <- model_for(3L, 4L)

app_said <- ""
# One repeated sample is enough here, because no interval of the app is counted.
ask_the_app <- function(what, m, data, ...) {
  opts <<- list(constructs = m$lv, samples = 1L, ...)
  for (l in m$lv) opts[[paste0("items_", l)]] <<- m$items[[l]]
  told <<- list()
  # The app starts its draws at a number of its own. Without this every made-up file after the first would be the same.
  draws <- .Random.seed
  on.exit(assign(".Random.seed", draws, globalenv()))
  withCallingHandlers(what(data), error = function(e) app_said <<- conditionMessage(e))
  told
}
as_numbers <- function(X) {
  o <- ask_the_app(sem, m, data.frame(X))
  # Far from a normal distribution the page goes by the scaled test (semReport.ts).
  usual <- o[["sem_test model"]]$p
  scaled <- o[["full/sem_fit_all p"]]$model_scaled
  list(loadings = unlist(lapply(o[grep("^sem_loadings:", names(o))], `[[`, "beta")), links = unlist(lapply(o[grep("^sem_joined", names(o))], `[[`, "r")),
    usual = usual, p = if (!is.null(o[["_note not_normal"]]) && !is.na(scaled)) scaled else usual)
}

fit_row <- function(k, form, n) {
  each <- lapply(seq_len(files), function(i) {
    X <- people(n, k, form, 3L, 4L, LOADS)
    Y <- people(n, k, form, 3L, 4L, LOADS, second = 0.35)
    list(a = quiet(as_numbers(X)), b = quiet(ordered_model(X, m)), wrong_a = quiet(as_numbers(Y)), wrong_b = quiet(ordered_model(Y, m)))
  })
  needs_the_app(each)
  get <- function(who, of, ...) unlist(lapply(each, function(e) if (!is.null(e[[who]])) of(e[[who]], ...)))
  # An impossible solution, by the same rule for both: a loading above 1, an axis with a spread below zero, which leaves no
  # link, or links that no three axes can have together.
  odd <- function(o) {
    if (anyNA(c(o$loadings, o$links))) return(TRUE)
    C <- diag(3L)
    C[lower.tri(C)] <- o$links
    any(abs(o$loadings) > 1) || min(eigen(C + t(C) - diag(3L), TRUE, TRUE)$values) < 0
  }
  none <- function(who) percent(vapply(each, function(e) is.null(e[[who]]), TRUE))
  true <- c(rep(LOADS, 3L), rep(0.4, 3L))
  inside <- function(se) function(o) if (!is.null(o[[se]])) abs(c(o$loadings, o$links) - true) < qnorm(0.975) * o[[se]]
  loads <- rep(c(TRUE, FALSE), c(12L, 3L))
  off <- function(who) 100 * (mean(get(who, function(o) o$loadings / LOADS), na.rm = TRUE) - 1)
  data.frame(answers = k, form = form, people = n,
    load_a = off("a"), load_b = off("b"), link_a = mean(get("a", `[[`, "links"), na.rm = TRUE), link_b = mean(get("b", `[[`, "links"), na.rm = TRUE),
    refuse_a_usual = percent(get("a", function(o) o$usual < 0.05)), refuse_a = percent(get("a", function(o) o$p < 0.05)), refuse_b = percent(get("b", function(o) o$test[["p"]] < 0.05)),
    find_a = percent(get("wrong_a", function(o) o$p < 0.05)), find_b = percent(get("wrong_b", function(o) o$test[["p"]] < 0.05)),
    cover_load = percent(get("b", function(o) inside("standard_se")(o)[loads])), cover_link = percent(get("b", function(o) inside("standard_se")(o)[!loads])),
    cover_load_new = percent(get("b", function(o) inside("observed_se")(o)[loads])),
    odd_a = percent(get("a", odd)), odd_b = percent(get("b", odd)),
    none_a = none("a"), none_b = none("b"), none_wrong_a = none("wrong_a"), none_wrong_b = none("wrong_b"))
}

# Two groups of 200. The second stands half a standard deviation higher; "moved": its first item is also harder to agree with.
g <- model_for(2L, 4L)
fair_as_numbers <- function(X, group) ask_the_app(fairness, g, data.frame(X, group = group), group = "group")
group_row <- function(k, form, n = 200L) {
  each <- lapply(seq_len(files), function(i) {
    group <- rep(1:2, each = n)
    X <- rbind(people(n, k, form, 2L, 4L, LOADS), people(n, k, form, 2L, 4L, LOADS, mean = 0.5))
    Y <- rbind(people(n, k, form, 2L, 4L, LOADS), people(n, k, form, 2L, 4L, LOADS, mean = 0.5, moved = 0.4))
    list(a = quiet(fair_as_numbers(X, group)), b = quiet(ordered_groups(X, group, g)), wrong_a = quiet(fair_as_numbers(Y, group)), wrong_b = quiet(ordered_groups(Y, group, g)))
  })
  needs_the_app(each)
  # The page does not go by p (fairReport.ts). A step is not supported when CFI falls by more than .010 and RMSEA rises by
  # more than .015. When only one of them does, the page calls it not clear.
  three <- function(p, cfi, rmsea) {
    past <- (cfi < -0.010) + (rmsea > 0.015)
    c(p = percent(p < 0.05), not = percent(past == 2), open = percent(past == 1))
  }
  a <- function(who, step) {
    of <- lapply(each, function(e) e[[who]][[paste("fair_changes", step)]])
    of <- of[lengths(of) > 0L]
    pick <- function(name) vapply(of, `[[`, 0, name)
    three(pick("p"), pick("cfi_change"), pick("rmsea_change"))
  }
  b <- function(who, step) {
    if (step == "cuts" && k < 4L) return(c(p = NA, not = NA, open = NA))
    of <- lapply(each, `[[`, who)
    of <- of[lengths(of) > 0L]
    before <- ORDERED_STEPS[[match(step, ORDERED_STEPS) - 1L]]
    gap <- function(name) vapply(of, function(o) o[[step]]$fit[[name]] - o[[before]]$fit[[name]], 0)
    three(vapply(of, function(o) o[[step]]$change[["p"]], 0), gap("cfi"), gap("rmsea"))
  }
  none <- function(who) percent(vapply(each, function(e) is.null(e[[who]]), TRUE))
  # The difference of the first axis in standard deviations. In the prototype the unit is the first group's.
  d_b <- function(o) o$intercepts$means$mean[[1L]] / sqrt(o$intercepts$fit_of$x[[match("cov 1@1", o$intercepts$labels)]])
  steps <- c(load_a = a("a", "loadings"), load_b = b("b", "loadings"), cuts_b = b("b", "cuts"), level_a = a("a", "intercepts"), level_b = b("b", "intercepts"),
    find_a = a("wrong_a", "intercepts"), find_b = b("wrong_b", "intercepts"))
  names(steps) <- sub(".", "_", names(steps), fixed = TRUE)
  middle <- function(x) if (length(x) < files / 10) NA else mean(x)
  data.frame(answers = k, form = form, as.list(steps),
    d_a = middle(unlist(lapply(each, function(e) e$a[["fair_means:group=2 C1"]]$d))), d_b = middle(unlist(lapply(each, function(e) if (!is.null(e$b)) d_b(e$b)))),
    none_a = none("a"), none_b = none("b"), none_wrong_a = none("wrong_a"), none_wrong_b = none("wrong_b"))
}

# C1 leads to C2, and both lead to C3. When every two axes go together by .4, the arrows are .4, .4 / 1.4 and .4 / 1.4.
arrowed <- model_for(3L, 4L, c("C1:C2", "C1:C3", "C2:C3"))
error_row <- function(k, form, n) {
  each <- lapply(seq_len(files), function(i) {
    s <- quiet(moments_of(people(n, k, form, 3L, 4L, LOADS)))
    none <- quiet(moments_of(people(n, k, form, 3L, 4L, LOADS, link = 0)))
    list(links = if (!is.null(s)) quiet(ordered_model(NULL, m, s)), arrows = if (!is.null(s)) quiet(ordered_model(NULL, arrowed, s)), none = if (!is.null(none)) quiet(ordered_model(NULL, arrowed, none)))
  })
  row <- data.frame(answers = k, form = form, people = n)
  for (se in c("standard_se", "observed_se")) {
    count <- function(who, part, true) percent(unlist(lapply(each, function(e) {
      o <- e[[who]]
      if (is.null(o) || is.null(o[[se]])) return(NULL)
      at <- rep(c("loadings", "links", "arrows", "routes"), c(12L, 3L, length(o$arrows), length(o$routes))) == part
      abs(o[[part]] - true) < qnorm(0.975) * o[[se]][at]
    })))
    name <- if (se == "standard_se") "" else "_new"
    row[paste0(c("cover_load", "cover_link", "cover_arrow", "cover_route"), name)] <- list(count("links", "loadings", rep(LOADS, 3L)), count("links", "links", 0.4),
      count("arrows", "arrows", c(0.4, 0.4, 0.4) / c(1, 1.4, 1.4)), count("arrows", "routes", 0.16 / 1.4))
    row[paste0(c("false_arrow", "false_route"), name)] <- list(100 - count("none", "arrows", 0), 100 - count("none", "routes", 0))
  }
  row$none <- percent(vapply(each, function(e) is.null(e$arrows), TRUE))
  row
}

# "wrong": one item also belongs to a second axis, as in "fit". "bad": the model takes the items of two axes for one.
merged <- model_of_axes(c("C1", "C3"), list(C1 = paste0("i", 1:8), C3 = paste0("i", 9:12)), character())
srmr_row <- function(k, form, n) {
  look <- function(X, m) quiet({
    s <- moments_of(X)
    f <- ordered_fit_of(ordered_fit(s, m), s)
    c(srmr = f$srmr, fair = f$usrmr[[1L]], low = f$usrmr[[2L]], high = f$usrmr[[3L]], p = f$test$p)
  })
  each <- lapply(seq_len(files), function(i) {
    X <- people(n, k, form, 3L, 4L, LOADS)
    Y <- people(n, k, form, 3L, 4L, LOADS, second = 0.35)
    list(right = look(X, m), wrong = look(Y, m), bad = look(X, merged))
  })
  row <- data.frame(answers = k, form = form, people = n)
  for (who in c("right", "wrong", "bad")) {
    get <- function(what) unlist(lapply(each, function(e) if (!is.null(e[[who]])) e[[who]][[what]]))
    srmr <- get("srmr")
    fair <- get("fair")
    high <- get("high")
    sure <- get("p") < 0.05
    row[paste0(who, c("_mean", "_mean_unbiased", "_srmr", "_srmr_p", "_unbiased", "_unbiased_p", "_sure"))] <- list(mean(srmr), mean(fair), percent(srmr > 0.08), percent(srmr > 0.08 & sure), percent(fair > 0.08), percent(fair > 0.08 & sure),
      percent(fair <= 0.08 & !is.na(high) & high <= 0.08))
  }
  row$bad_held <- percent(unlist(lapply(each, function(e) if (!is.null(e$bad)) e$bad[["low"]] <= 0.0901 & e$bad[["high"]] >= 0.0901)))
  row$none <- percent(vapply(each, function(e) is.null(e$right), TRUE))
  row
}

rows <- expand.grid(n = c(100L, 200L, 400L), form = names(CUTS), k = 2:7, stringsAsFactors = FALSE)
if (asked[[1L]] == "groups") rows <- expand.grid(form = names(CUTS), k = 3:7, stringsAsFactors = FALSE)
if (asked[[1L]] == "errors") rows <- rows[rows$k %in% c(2L, 3L, 5L), ]
for (r in seq_len(nrow(rows))) if ((r - 1L) %% part[[2L]] == part[[1L]] - 1L) {
  set.seed(20261227 + r, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  row <- switch(asked[[1L]], fit = fit_row(rows$k[[r]], rows$form[[r]], rows$n[[r]]), errors = error_row(rows$k[[r]], rows$form[[r]], rows$n[[r]]),
    srmr = srmr_row(rows$k[[r]], rows$form[[r]], rows$n[[r]]),
    groups = group_row(rows$k[[r]], rows$form[[r]]))
  is_number <- vapply(row, is.numeric, TRUE)
  row[is_number] <- round(row[is_number], 3)
  write.table(row, sep = ",", quote = FALSE, row.names = FALSE, col.names = r == part[[1L]])
  flush(stdout())
}
