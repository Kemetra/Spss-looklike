# "What if the missing results were lower or higher?" The app moves the finished regressions of the filled copies along a line.
# Here the results in the same copies are moved, every regression is worked out again by lm() and mice combines them, so
# chance takes no part and the two have to agree to the last digits. Then the same at every place where the app says that a
# verdict turns: there p has to be .05.
#
#   Rscript moved_answers.R BRIDGE_FOLDER          stops with an error when they are apart
bridge <- commandArgs(TRUE)[[1L]]
# Everything that a file of the app defines by itself, without what it runs.
for (f in c("analyze_data", "models", "missing")) for (e in parse(file.path(bridge, paste0(f, ".R")), keep.source = FALSE)) {
  if (!is.call(e) || !identical(e[[1L]], as.name("<-")) || !is.name(e[[2L]])) next
  if (grepl("^[A-Z_]+$", as.character(e[[2L]])) || (is.call(e[[3L]]) && identical(e[[3L]][[1L]], as.name("function")))) try(eval(e), silent = TRUE)
}
ENDS <- c(.025, .975)
put <- function(.table, .row, ...) got[[paste(.table, .row, sep = "/")]] <<- unlist(list(...))
note <- function(code, ref = "") invisible()
fail <- function(code, ref = "") stop(code)
by_the_app <- what_if_they_differ
what_if_they_differ <- function(copies, fits, empty, data) {
  filled <<- copies
  gap <<- empty
  by_the_app(copies, fits, empty, data)
}

# The slopes after the results of `who` were moved by `amount` in every copy.
again <- function(who, amount) {
  each <- lapply(filled, function(d) {
    d$y <- d$y + amount * who(d)
    m <- lm(y ~ x + factor(g), d)
    cbind(coef(m), diag(vcov(m)))[-1L, ]
  })
  t(vapply(1:3, function(i) {
    a <- mice::pool.scalar(vapply(each, `[`, 0, i, 1L), vapply(each, `[`, 0, i, 2L), n = length(gap), k = 4)
    half <- qt(.975, a$df) * sqrt(a$t)
    c(b = a$qbar, ci_low = a$qbar - half, ci_high = a$qbar + half, p = 2 * pt(-abs(a$qbar / sqrt(a$t)), a$df))
  }, numeric(4)))
}

turned <- character()
for (seed in 1:8) {
  set.seed(seed)
  n <- c(60, 150)[[1L + seed %% 2L]]
  # Three groups; those who are high in x, and those of the last group, leave the result empty more often.
  g <- sample(1:3, n, TRUE)
  x <- rnorm(n)
  y <- .4 * x + c(0, .3, .5)[g] + rnorm(n)
  y[runif(n) < plogis(-1.4 + .5 * x + .8 * (g == 3))] <- NA
  x[runif(n) < .08] <- NA
  opts <- list(outcome = "y", predictors = c("x", "g"), others = NULL, categorical = "g")
  got <- list()
  missing_answers(data.frame(y, x, g))
  rows <- sub("missing_tips/", "", grep("^missing_tips/", names(got), value = TRUE))
  terms <- rows[!grepl("|", rows, fixed = TRUE)]
  everyone <- function(d) gap
  far <- max(vapply(names(SHIFTS), function(k) {
    mine <- again(everyone, SHIFTS[[k]] * got[["missing_shift/shift"]][["sd"]])
    max(abs(t(vapply(terms, function(v) got[[paste0("missing_if/", v, "|", k)]][colnames(mine)], numeric(4))) - mine))
  }, 0))
  away <- 0
  for (row in rows) {
    i <- match(sub("[|].*", "", row), terms)
    side <- sub("^[^|]*", "", row)
    found <- got[[paste0("missing_tips/", row)]]
    found <- found[is.finite(found) & !endsWith(names(found), "_sd")]
    for (where in names(found)) {
      group <- switch(side, "|own" = i, "|ref" = 1L)
      who <- if (is.null(group)) everyone else function(d) gap & d$g == group
      away <- max(away, abs(again(who, found[[where]])[i, "p"] - .05))
    }
    turned <- c(turned, paste0(names(found), side)[seq_along(found)])
  }
  cat(sprintf("%3d people, %2d without a result: apart by %.1e at most; p at the turning points is %.1e away from .05 at most\n", n, sum(gap), far, away))
  if (far > 1e-9 || away > 1e-5) stop("The app and the regressions that were worked out again are apart.")
}
print(table(turned))
