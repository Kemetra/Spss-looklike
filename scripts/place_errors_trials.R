# How often does "People inside places" report a relationship that is not there? 5 in 100 is right. The table in
# docs/plans/2026-12-29-errors-by-place.md. Base R, with the calculation of the app itself; run it from the root of the
# repository. A few minutes on four cores; a number behind the name of the script asks for so many samples in each line (2,000).
LEVEL <- 0.95
ENDS <- c(0.025, 0.975)
fail <- function(code, ...) stop(code)
for (part in parse("src-tauri/resources/r_bridge/mixed.R")) eval(part)
trials <- c(as.integer(commandArgs(TRUE)), 2000L)[[1L]]

# One sample: a factor without a relationship on average. `what`: it belongs to people, to whole places, or splits the places
# into two groups. `differs`: how far its relationship spreads between places. `uneven`: places of 4 to 38 people, or 15 each.
one <- function(places, what, differs, uneven) {
  size <- if (uneven) round(15 * c(0.3, 0.5, 0.7, 1, 2.5))[rep_len(1:5, places)] else rep(15, places)
  id <- rep(seq_len(places), size)
  n <- length(id)
  x <- switch(what, people = rnorm(n) + rnorm(places, 0, 0.5)[id], places = rnorm(places)[id], groups = rep_len(0:1, places)[id])
  y <- sqrt(0.1) * rnorm(places)[id] + sqrt(0.9) * rnorm(n) + differs * rnorm(places)[id] * x
  fit <- fit_mixed(y, cbind(constant = 1, x = x), matrix(1, n, 1), id)
  usual <- mixed_estimate(fit, c(0, 1))$p
  fit$by_place <- errors_by_place(fit)
  c(usual = usual, by_place = mixed_estimate(fit, c(0, 1))$p) < 0.05
}

lines <- list(list("people", 0, FALSE), list("people", 0.2, FALSE), list("people", 0.4, TRUE), list("places", 0, FALSE), list("places", 0, TRUE), list("groups", 0, TRUE))
all <- unlist(lapply(c(6, 12, 30), function(places) lapply(lines, function(case) c(places, case))), recursive = FALSE)
# Each line begins from its own number, so that it comes out alike whatever runs beside it.
told <- parallel::mclapply(seq_along(all), function(i) {
  set.seed(i)
  paste(paste(unlist(all[[i]]), collapse = " "), "|", paste(sprintf("%.1f", 100 * rowMeans(replicate(trials, do.call(one, all[[i]])))), collapse = " "))
}, mc.cores = max(1L, parallel::detectCores()), mc.preschedule = FALSE)
cat("places factor differs uneven | the model's errors, errors by place", unlist(told), sep = "\n")
