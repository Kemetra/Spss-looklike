# How often each way is right, on made-up people whose model is known. "As numbers" is the app of today: sem.R and
# fairness.R themselves. "As ordered" is the prototype (ordered.R), which gives the numbers of lavaan (side_by_side.R).
#
# What was expected before the first run, so that nothing is chosen for its score:
#   a good way refuses 5% of right models (3% to 8% counts as good), covers the true value in 95% of its intervals (92% to
#   97%), and is off by less than 5% of a loading. With 400 files the share of 5% moves by 1.1 points by chance alone, and
#   that of 95% as well; one of 50% by 2.5.
#
# Run: Rscript trials.R fit|groups FILES [PART OF]     PART OF: 2 4 takes the second quarter of the rows
source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1L])), "ordered.R"))
source(file.path(dirname(BRIDGE), "../../scripts/ordered_study/made_up.R"))
# The app itself, without its last lines that read a file and write one: every function of analyze_data.R and every number
# that it holds fixed (their names are in capitals), then its parts. `opts` is empty here, so these are its defaults.
for (line in as.list(parse(file.path(BRIDGE, "analyze_data.R"), encoding = "UTF-8"))) {
  if (!is.call(line) || !identical(line[[1L]], as.name("<-"))) next
  if ((is.call(line[[3L]]) && identical(line[[3L]][[1L]], as.name("function"))) || (is.name(line[[2L]]) && grepl("^[A-Z_0-9]+$", line[[2L]]))) eval(line)
}
for (part in c("models.R", "pls.R", "sem.R", "pls_detail.R", "pls_printout.R", "sem_printout.R", "fairness.R")) source(file.path(BRIDGE, part), encoding = "UTF-8")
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

rows <- expand.grid(n = c(100L, 200L, 400L), form = names(CUTS), k = 2:7, stringsAsFactors = FALSE)
if (asked[[1L]] == "groups") rows <- expand.grid(form = names(CUTS), k = 3:7, stringsAsFactors = FALSE)
for (r in seq_len(nrow(rows))) if ((r - 1L) %% part[[2L]] == part[[1L]] - 1L) {
  set.seed(20261227 + r, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  row <- if (asked[[1L]] == "fit") fit_row(rows$k[[r]], rows$form[[r]], rows$n[[r]]) else group_row(rows$k[[r]], rows$form[[r]])
  is_number <- vapply(row, is.numeric, TRUE)
  row[is_number] <- round(row[is_number], 3)
  write.table(row, sep = ",", quote = FALSE, row.names = FALSE, col.names = r == part[[1L]])
  flush(stdout())
}
