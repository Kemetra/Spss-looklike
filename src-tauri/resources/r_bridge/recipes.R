# Thesis Studio: which things together lead to a result? (fuzzy-set qualitative comparative analysis).
# Read by analyze_data.R.
#
# Every column becomes a set: how far does this person belong to "high satisfaction"? The person gives
# the three marks of each set (Ragin's direct method). Combinations that people really have form the
# rows of a truth table; those that lead to the result often enough are joined into shorter recipes.
# The leading answer is the intermediate solution, which only assumes what the person expects.

RECIPE_SEED <- 20261225L
RECIPE_SHUFFLES <- 999L
# A row must also tell the result from its absence.
RECIPE_PRI <- 0.5

recipes <- function(data) {
  yv <- opts$outcome
  xs <- opts$variables
  data <- complete_rows(data[c(yv, xs)])
  n <- nrow(data)
  if (n < 10L) fail("too_few_rows")
  X <- vapply(xs, function(v) recipe_set(data[[v]], v), numeric(n))
  y <- recipe_set(data[[yv]], yv)
  if (identical(opts$task, "low")) y <- 1 - y
  cut <- as.numeric(opts$cut)
  least <- as.integer(opts$least)
  k <- length(xs)

  for (j in seq_len(k)) for (absent in c(FALSE, TRUE)) {
    x <- if (absent) 1 - X[, j] else X[, j]
    both <- pmin(x, y)
    put("recipe_needed", paste0(if (absent) "~", xs[[j]]), consistency = sum(both) / sum(y), coverage = sum(both) / sum(x), ron = sum(1 - x) / sum(1 - both))
  }

  corners <- as.matrix(expand.grid(rep(list(0:1), k))[, k:1, drop = FALSE])
  dimnames(corners) <- NULL
  own <- 1L + drop((X > 0.5) %*% 2^((k - 1L):0))
  people <- tabulate(own, nrow(corners))
  seen <- which(people >= least)
  few <- sum(people[people > 0L & people < least])
  if (few > 0L) note("rare_rows", few)
  if (length(seen) == 0L) fail("no_full_rows")
  M <- vapply(seen, function(r) recipe_member(X, corners[r, ]), numeric(n))
  fits <- apply(M, 2L, recipe_fit, y = y)
  good <- fits["consistency", ] >= cut - 1e-12 & fits["pri", ] >= RECIPE_PRI - 1e-12
  for (i in order(-good, -people[seen], -fits["consistency", ])) {
    r <- seen[[i]]
    put("recipe_rows", recipe_name(xs, corners[r, ]), n = people[[r]], consistency = fits["consistency", i], pri = fits["pri", i], leads = as.numeric(good[[i]]))
  }
  note("empty_rows", sum(people < least))
  if (!any(good)) {
    note("no_recipe")
    return(invisible())
  }
  if (all(good)) {
    note("every_row_leads")
    return(invisible())
  }

  terms <- recipe_terms(k, corners)
  on <- seen[good]
  free <- which(people < least)
  size <- function(found) recipe_fit(recipe_union(X, found), y)[["coverage"]]
  long <- recipe_shortest(terms, on, integer(), size)
  short <- recipe_shortest(terms, on, free, size)
  expected <- xs %in% opts$expected
  easy <- recipe_easy(long$found, short$found, expected, free, corners)
  middle <- recipe_shortest(terms, on, easy, size)
  if (middle$ways > 1L) note("several_solutions", middle$ways)
  if (long$greedy || short$greedy || middle$greedy) note("solution_searched")

  found <- middle$found
  each <- lapply(seq_len(nrow(found)), function(i) recipe_member(X, found[i, ]))
  by <- order(-vapply(each, function(m) recipe_fit(m, y)[["coverage"]], 0))
  found <- found[by, , drop = FALSE]
  each <- each[by]
  for (i in seq_along(each)) {
    f <- recipe_fit(each[[i]], y)
    others <- if (length(each) > 1L) do.call(pmax, each[-i]) else 0 * y
    put("recipes", recipe_name(xs, found[i, ]), consistency = f[["consistency"]], pri = f[["pri"]], coverage = f[["coverage"]],
      unique_coverage = (sum(pmin(do.call(pmax, each), y)) - sum(pmin(others, y))) / sum(y), n = sum(each[[i]] > 0.5))
    # A part that the shortest answer needs as well is at the core of the recipe (Fiss, 2011).
    inside <- apply(short$found, 1L, function(s) all(is.na(s) | (!is.na(found[i, ]) & s == found[i, ])))
    core <- colSums(!is.na(short$found[inside, , drop = FALSE])) > 0
    marks <- ifelse(is.na(found[i, ]), NA_real_, ifelse(found[i, ] == 1, 1, -1) * ifelse(core, 2, 1))
    do.call(put, c(list("recipe_parts", paste0("recipe", i)), stats::setNames(as.list(marks), xs)))
  }
  total <- recipe_fit(do.call(pmax, each), y)
  put("recipe_total", "together", consistency = total[["consistency"]], pri = total[["pri"]], coverage = total[["coverage"]], n = sum(do.call(pmax, each) > 0.5))
  for (kind in c("short", "long")) {
    s <- if (kind == "short") short$found else long$found
    for (i in seq_len(nrow(s))) {
      f <- recipe_fit(recipe_member(X, s[i, ]), y)
      put(paste0("recipe_", kind), recipe_name(xs, s[i, ]), consistency = f[["consistency"]], pri = f[["pri"]], coverage = f[["coverage"]])
    }
  }

  # Rows that lead to the result also turn up when the result has nothing to do with the columns.
  set.seed(RECIPE_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  explained <- function(y) {
    f <- recipe_fits(M, y)
    ok <- f$consistency >= cut - 1e-12 & f$pri >= RECIPE_PRI - 1e-12
    if (!any(ok)) return(0)
    sum(pmin(do.call(pmax, lapply(which(ok), function(i) M[, i])), y)) / sum(y)
  }
  real <- explained(y)
  chance <- vapply(seq_len(RECIPE_SHUFFLES), function(i) explained(y[sample.int(n)]), 0)
  put("recipe_chance", "real_rows", coverage = real, chance_mean = mean(chance), chance_high = quantile(chance, 0.95, names = FALSE), p = (1 + sum(chance >= real - 1e-12)) / (RECIPE_SHUFFLES + 1))
}

# How far each person belongs to the set, from 0 to 1. Fully out, in the middle and fully in are .05, .5 and .95.
recipe_set <- function(x, v) {
  code <- opts[[paste0("is_", v)]]
  if (!is.null(code)) {
    s <- as.numeric(x == as.numeric(code))
    note("set_member", level_ref(v, as.numeric(code)))
    if (is_constant(s)) fail("constant_column", v)
    put("recipe_sets", paste0(v, "|", level_ref(v, as.numeric(code))), inside_n = sum(s), outside_n = sum(1 - s))
    return(s)
  }
  marks <- as.numeric(opts[[paste0("marks_", v)]])
  above <- (x - marks[[2L]]) * sign(marks[[3L]] - marks[[2L]]) > 0
  s <- stats::plogis(log(19) * ifelse(above, (x - marks[[2L]]) / (marks[[3L]] - marks[[2L]]), (x - marks[[2L]]) / (marks[[2L]] - marks[[1L]])))
  # Exactly in the middle belongs nowhere, so such a person is moved a little inside.
  half <- abs(s - 0.5) < 1e-9
  if (any(half)) note("in_the_middle", v)
  s[half] <- 0.501
  if (all(s > 0.5) || all(s < 0.5)) fail("one_sided_set", v)
  put("recipe_sets", v, mark_out = marks[[1L]], mark_middle = marks[[2L]], mark_in = marks[[3L]], inside_n = sum(s > 0.5), outside_n = sum(s < 0.5))
  s
}

# `term` holds 1 for present, 0 for absent and NA for a part that does not matter.
recipe_member <- function(X, term) {
  parts <- which(!is.na(term))
  do.call(pmin, lapply(parts, function(j) if (term[[j]] == 1) X[, j] else 1 - X[, j]))
}
recipe_union <- function(X, terms) do.call(pmax, lapply(seq_len(nrow(terms)), function(i) recipe_member(X, terms[i, ])))
recipe_name <- function(xs, term) paste0(ifelse(term[!is.na(term)] == 1, "", "~"), xs[!is.na(term)], collapse = "|")

recipe_fits <- function(M, y) {
  both <- colSums(pmin(M, y))
  # What belongs to the result and to its absence at once says nothing for either.
  neither <- colSums(pmin(M, y, 1 - y))
  size <- colSums(M)
  list(consistency = both / size, pri = (both - neither) / pmax(size - neither, 1e-12), coverage = both / sum(y))
}
recipe_fit <- function(m, y) unlist(recipe_fits(unname(cbind(m)), y))

# Every possible recipe, from single parts to full rows, and the rows that each one covers.
recipe_terms <- function(k, corners) {
  all <- as.matrix(expand.grid(rep(list(c(NA, 0, 1)), k)))
  dimnames(all) <- NULL
  covers <- matrix(TRUE, nrow(all), nrow(corners))
  for (j in seq_len(k)) covers <- covers & (is.na(all[, j]) | outer(all[, j], corners[, j], "=="))
  covers[is.na(covers)] <- TRUE
  list(all = all, covers = covers)
}

# The fewest recipes that cover every row in `on` and no row outside `on` and `free`.
recipe_shortest <- function(terms, on, free, size) {
  k <- ncol(terms$all)
  banned <- setdiff(seq_len(ncol(terms$covers)), c(on, free))
  fine <- rowSums(terms$covers[, banned, drop = FALSE]) == 0L
  # A recipe is as short as can be when no part of it can be left out.
  place <- 3^(seq_len(k) - 1L)
  digit <- ifelse(is.na(terms$all), 0, terms$all + 1)
  shortest <- fine
  for (j in seq_len(k)) {
    has <- digit[, j] > 0
    shorter <- seq_len(nrow(terms$all)) - digit[, j] * place[[j]]
    shortest <- shortest & !(has & fine[shorter])
  }
  prime <- which(shortest & rowSums(terms$covers[, on, drop = FALSE]) > 0L)
  chart <- terms$covers[prime, on, drop = FALSE]
  must <- unique(unlist(lapply(which(colSums(chart) == 1L), function(r) which(chart[, r]))))
  left <- which(if (length(must) > 0L) colSums(chart[must, , drop = FALSE]) == 0L else rep(TRUE, length(on)))
  ways <- list(must)
  greedy <- FALSE
  if (length(left) > 0L) {
    rest <- setdiff(which(rowSums(chart[, left, drop = FALSE]) > 0L), must)
    ways <- NULL
    for (m in seq_along(rest)) {
      if (choose(length(rest), m) > 50000) {
        greedy <- TRUE
        break
      }
      sets <- utils::combn(length(rest), m, simplify = FALSE)
      ok <- vapply(sets, function(s) all(colSums(chart[rest[s], left, drop = FALSE]) > 0L), NA)
      if (any(ok)) {
        ways <- lapply(sets[ok], function(s) c(must, rest[s]))
        break
      }
    }
    if (greedy) {
      pick <- must
      while (length(left) > 0L) {
        best <- rest[[which.max(rowSums(chart[rest, left, drop = FALSE]))]]
        pick <- c(pick, best)
        left <- left[!chart[best, left]]
      }
      ways <- list(pick)
    }
  }
  found <- lapply(ways, function(w) terms$all[prime[sort(w)], , drop = FALSE])
  best <- if (length(found) > 1L) which.max(signif(vapply(found, size, 0), 10L)) else 1L
  list(found = found[[best]], ways = length(found), greedy = greedy)
}

# Rows that nobody has, but that the person's expectations say would lead to the result as well: a
# recipe with an absence that is expected to hurt works at least as well without that absence.
recipe_easy <- function(long, short, expected, free, corners) {
  out <- integer()
  for (i in seq_len(nrow(long))) for (j in seq_len(nrow(short))) {
    a <- long[i, ]
    s <- short[j, ]
    if (!all(is.na(s) | (!is.na(a) & a == s))) next
    a[is.na(s) & !is.na(a) & a == 0 & expected] <- NA
    inside <- vapply(free, function(r) all(is.na(a) | a == corners[r, ]), NA)
    out <- union(out, free[inside])
  }
  out
}
