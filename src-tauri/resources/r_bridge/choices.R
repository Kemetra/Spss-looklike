# Thesis Studio: how do people choose? (choice experiment, conditional logit; McFadden, 1974). Read by
# analyze_data.R.
#
# Every question shows a few options that differ in their parts (price, delivery time ...) and the
# person picks one. The model asks how much each level of a part adds to the chance of being picked.
# One person answers many questions, so errors are clustered by person.

CHOICE_SEED <- 20261225L
CHOICE_SAMPLES <- 2000L

choices <- function(data) {
  # A level alone, such as "one day", would not say which part it belongs to.
  named <- function(part, code) paste0(part, "|", level_ref(part, code))
  d <- if (identical(opts$task, "titles")) choice_titles(data) else choice_rows(data)
  people <- length(unique(d$person))
  sets <- length(unique(d$set))
  put("_n", "used", value = people)
  if (people < 10L) fail("too_few_choosers")
  parts <- colnames(d$levels)
  X <- NULL
  owner <- integer()
  refs <- character()
  first <- character()
  for (a in seq_along(parts)) {
    codes <- sort(unique(d$levels[!is.na(d$levels[, a]), a]))
    if (length(codes) < 2L) fail("same_everywhere", parts[[a]])
    if (length(codes) > 12L) fail("too_many_levels", parts[[a]])
    first[[a]] <- named(parts[[a]], codes[[1L]])
    for (code in codes[-1L]) {
      X <- cbind(X, as.numeric(!is.na(d$levels[, a]) & d$levels[, a] == code))
      owner <- c(owner, a)
      refs <- c(refs, named(parts[[a]], code))
    }
    for (code in codes) {
      at <- which(d$levels[, a] == code)
      put("offer_counts", named(parts[[a]], code), shown = length(at), chosen = sum(d$chosen[at]), percent = 100 * mean(d$chosen[at]))
    }
  }
  if (any(d$none)) {
    X <- cbind(X, as.numeric(d$none))
    owner <- c(owner, 0L)
    refs <- c(refs, "none")
    put("offer_counts", "none", shown = sum(d$none), chosen = sum(d$chosen[d$none]), percent = 100 * mean(d$chosen[d$none]))
  }
  places <- sort(unique(d$place))
  if (length(places) > 1L) {
    for (i in places) put("choice_places", paste0("place", i), shown = sum(d$place == i), chosen = sum(d$chosen[d$place == i]), percent = 100 * mean(d$chosen[d$place == i]))
    # Somebody who always picks the same place may not have read the options.
    picked <- d$chosen == 1
    asked <- tapply(d$place[picked], d$person[picked], length)
    same <- tapply(d$place[picked], d$person[picked], function(p) length(unique(p)) == 1L)
    lazy <- sum(same & asked >= 4L)
    if (lazy > 0L) note("same_place_always", lazy)
  }

  # What differs only between questions cannot be seen; only differences inside a question count.
  inside <- X - rowsum(X, d$set)[d$set, , drop = FALSE] / tabulate(d$set)[d$set]
  if (qr(inside)$rank < ncol(X)) fail("choices_mixed_up")
  if (people < 50L) note("few_choosers", people)
  fit <- choice_fit(X, d)
  if (is.null(fit)) {
    share <- vapply(seq_len(ncol(X)), function(j) mean(d$chosen[X[, j] == 1]), 0)
    fail("level_decides_alone", refs[[which.max(abs(share - 0.5))]])
  }
  V <- people / (people - 1) * fit$bread %*% crossprod(fit$scores) %*% fit$bread
  se <- sqrt(diag(V))
  # The errors come from the spread between people, so the people count and not their answers. With a few of them the
  # normal and the chi-square curve would find an effect that is not there in 7 and 13 of 100 files instead of 5.
  wide <- qt(0.975, people - 1)
  line <- function(j) {
    b <- fit$b[[j]]
    put("choice_effects", refs[[j]], b = b, se = se[[j]], t = b / se[[j]], p = 2 * pt(-abs(b / se[[j]]), people - 1), ratio = exp(b), ci_low = exp(b - wide * se[[j]]), ci_high = exp(b + wide * se[[j]]))
  }
  for (a in seq_along(parts)) {
    put("choice_effects", first[[a]], b = 0, ratio = 1)
    for (j in which(owner == a)) line(j)
  }
  for (j in which(owner == 0L)) line(j)

  weights_of <- function(b) {
    spread <- vapply(seq_along(parts), function(a) diff(range(c(0, b[owner == a]))), 0)
    100 * spread / sum(spread)
  }
  own <- weights_of(fit$b)
  # Whole people are drawn again; one Newton step from the full answer gives the answer of each draw.
  set.seed(CHOICE_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  draws <- vapply(seq_len(CHOICE_SAMPLES), function(i) {
    times <- tabulate(sample.int(people, replace = TRUE), people)
    J <- matrix(drop(times %*% fit$each), ncol(X))
    move <- tryCatch(solve(J, drop(times %*% fit$scores)), error = function(e) rep(NA_real_, ncol(X)))
    weights_of(fit$b + move)
  }, numeric(length(parts)))
  draws <- matrix(draws, length(parts))
  for (a in order(-own)) {
    at <- which(owner == a)
    together <- people_test(fit$b[at], V[at, at, drop = FALSE], people)
    ci <- quantile(draws[a, ], c(0.025, 0.975), names = FALSE, na.rm = TRUE)
    put("choice_importance", parts[[a]], importance = own[[a]], ci_low = ci[[1L]], ci_high = ci[[2L]], f = together$f, df1 = together$df1, df2 = together$df2, p = together$p)
  }
  blind <- -sum(log(tabulate(d$set)))
  best <- fit$chance >= ave(fit$chance, d$set, FUN = max) - 1e-9
  hits <- sum((d$chosen * best) / ave(as.numeric(best), d$set, FUN = sum))
  put("choice_fit", "model", people = people, choices = sets, r2 = 1 - fit$like / blind, hits = 100 * hits / sets, by_chance = 100 * mean(1 / tabulate(d$set)))
  invisible()
}

# The design stands in the options that Rust read from the titles of the questions.
choice_titles <- function(data) {
  rows <- list()
  for (q in seq_along(opts$questions)) {
    v <- opts$questions[[q]]
    design <- lapply(strsplit(opts[[paste0("design_", v)]], ".", fixed = TRUE), as.numeric)
    codes <- suppressWarnings(as.numeric(opts[[paste0("answers_", v)]]))
    picked <- match(data[[v]], codes)
    who <- which(!is.na(picked))
    k <- length(design)
    for (o in seq_len(k)) {
      none <- design[[o]][[1L]] == 0
      rows[[length(rows) + 1L]] <- cbind(who, q, o, as.numeric(picked[who] == o), as.numeric(none),
        matrix(if (none) NA_real_ else design[[o]], length(who), as.integer(opts$parts), byrow = TRUE))
    }
  }
  m <- do.call(rbind, rows)
  if (nrow(m) == 0L) fail("no_full_sets")
  unanswered <- nrow(data) * length(opts$questions) - sum(m[, 4L])
  if (unanswered > 0) note("unanswered_choices", unanswered)
  m <- m[order(m[, 1L], m[, 2L], m[, 3L]), , drop = FALSE]
  levels <- m[, -(1:5), drop = FALSE]
  colnames(levels) <- paste0("A", seq_len(ncol(levels)))
  list(person = match(m[, 1L], unique(m[, 1L])), set = choice_sets(m[, 1L], m[, 2L]), place = m[, 3L], chosen = m[, 4L], none = m[, 5L] == 1, levels = levels)
}

# One row for each option that a person saw.
choice_rows <- function(data) {
  parts <- opts$variables
  data <- data[!is.na(data[[opts$person]]) & !is.na(data[[opts$question]]) & !is.na(data[[opts$chosen]]), , drop = FALSE]
  if (nrow(data) == 0L) fail("no_full_sets")
  note("event", level_ref(opts$chosen, as.numeric(opts$event)))
  chosen <- as.numeric(data[[opts$chosen]] == as.numeric(opts$event))
  levels <- as.matrix(data[parts])
  blank <- rowSums(is.na(levels))
  none <- blank == length(parts)
  set <- paste(data[[opts$person]], data[[opts$question]])
  # A question counts when exactly one of its options was picked and nothing about them is missing.
  good <- ave(chosen, set, FUN = sum) == 1 & ave(chosen, set, FUN = length) > 1 & ave(as.numeric(blank > 0 & !none), set, FUN = sum) == 0
  if (any(!good)) note("broken_sets", length(unique(set[!good])))
  if (!any(good)) fail("no_full_sets")
  o <- which(good)[order(data[[opts$person]][good], data[[opts$question]][good])]
  who <- data[[opts$person]][o]
  list(person = match(who, unique(who)), set = choice_sets(who, data[[opts$question]][o]), place = rep(1L, length(o)), chosen = chosen[o], none = none[o], levels = levels[o, , drop = FALSE])
}

# Rows are sorted, so a new question starts where the person or the question changes.
choice_sets <- function(person, question) {
  n <- length(person)
  cumsum(c(TRUE, person[-1L] != person[-n] | question[-1L] != question[-n]))
}

# Conditional logit by Newton's method. NULL when some level is always or never picked.
choice_fit <- function(X, d) {
  look <- function(b) {
    eta <- drop(X %*% b)
    top <- ave(eta, d$set, FUN = max)
    e <- exp(eta - top)
    chance <- e / rowsum(e, d$set)[d$set]
    list(chance = chance, like = sum(log(chance[d$chosen == 1])))
  }
  b <- numeric(ncol(X))
  now <- look(b)
  for (round in seq_len(50L)) {
    centred <- X - rowsum(X * now$chance, d$set)[d$set, , drop = FALSE]
    J <- crossprod(centred, centred * now$chance)
    slope <- drop(crossprod(X, d$chosen - now$chance))
    step <- tryCatch(solve(J, slope), error = function(e) NULL)
    if (is.null(step) || any(abs(b + step) > 15)) return(NULL)
    if (max(abs(step)) < 1e-10) break
    size <- 1
    while (size > 1e-6 && look(b + size * step)$like < now$like - 1e-10) size <- size / 2
    b <- b + size * step
    now <- look(b)
  }
  k <- ncol(X)
  pairs <- expand.grid(seq_len(k), seq_len(k))
  each <- rowsum(centred[, pairs[[1L]], drop = FALSE] * centred[, pairs[[2L]], drop = FALSE] * now$chance, d$person)
  list(b = b, like = now$like, chance = now$chance, bread = chol2inv(chol(J)), scores = rowsum(X * (d$chosen - now$chance), d$person), each = each)
}
