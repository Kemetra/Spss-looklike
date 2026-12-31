# Thesis Studio: planning a study before anyone has answered.
#
# Contract with src-tauri/crates/core/src/planning.rs:
#   - Runs as: Rscript --vanilla planning.R <sample_size|rehearsal> [key=value ...], in a temporary folder.
#   - A rehearsal reads axes.csv, groups.csv and tests.csv: numbers only, no names. With designs.csv it
#     tries each of these ways to collect, and compares them.
#   - Writes result.csv: table,row,col,value, in the form of analyze_data.R.
#   - Invented answers stay inside this script. Only summaries of them are written.

args <- commandArgs(trailingOnly = TRUE)
opts <- list()
for (a in args[-1L]) {
  parts <- strsplit(a, "=", fixed = TRUE)[[1L]]
  opts[[parts[[1L]]]] <- parts[[2L]]
}
num <- function(name, default = NA_real_) if (is.null(opts[[name]])) default else as.numeric(opts[[name]])

out <- list()
put <- function(.table, .row, ...) {
  cells <- list(...)
  for (col in names(cells)) {
    value <- cells[[col]]
    text <- if (length(value) != 1L || is.na(value)) "" else if (is.character(value)) value else sprintf("%.17g", value)
    out[[length(out) + 1L]] <<- c(.table, as.character(.row), col, text)
  }
}
write_result <- function() {
  m <- do.call(rbind, out)
  colnames(m) <- c("table", "row", "col", "value")
  write.csv(m, "result.csv", row.names = FALSE, fileEncoding = "UTF-8")
}
fail <- function(code, ref = "") {
  out <<- list()
  put("_error", code, value = as.character(ref))
  write_result()
  quit(save = "no", status = 0L)
}

# ---- Sample size --------------------------------------------------------------------------------

# Both tails, as every test in the app.
t_power <- function(ncp, df, alpha) {
  crit <- qt(alpha / 2, df, lower.tail = FALSE)
  pt(crit, df, ncp, lower.tail = FALSE) + pt(-crit, df, ncp)
}
f_power <- function(ncp, df1, df2, alpha) pf(qf(alpha, df1, df2, lower.tail = FALSE), df1, df2, ncp, lower.tail = FALSE)

# Exact for two normal columns: given one column, the test of r is a t test whose noncentrality
# depends on the spread of that column, which follows a chi-square distribution.
r_power <- function(r, n, alpha) {
  slope <- abs(r) / sqrt(1 - r^2)
  ends <- qchisq(c(1e-10, 1 - 1e-10), n - 1)
  integrate(function(u) t_power(slope * sqrt(u), n - 2, alpha) * dchisq(u, n - 1), ends[[1L]], ends[[2L]], rel.tol = 1e-8, subdivisions = 500L)$value
}

# For each question: the sizes of the groups for a step m, the power, and how an effect is written.
# `power` takes the effect in Cohen's own unit (d, f, r, f squared, w).
design_of <- function(name, alpha) {
  same <- function(x) x
  share <- num("share", 0.5)
  k <- num("groups", 3)
  p <- num("predictors", 1)
  cells <- c(num("rows", 2), num("cols", 2))
  tested <- if (identical(opts[["single"]], "yes")) 1 else p
  to_share <- function(f) f^2 / (1 + f^2)
  from_share <- function(e) sqrt(e / (1 - e))
  if (name == "groups_twice") {
    # Two groups, each person measured before and after. d is in standard deviations of the scores, and `alike` is the
    # correlation of the two scores of a person. The interaction of the mixed design is a t test of the changes, whose
    # spread is sqrt(2 (1 - r)); with the first score as a covariate the spread left is sqrt(1 - r^2), for one more df.
    design <- design_of("two_groups", alpha)
    r <- num("alike", 0.5)
    after <- identical(opts[["covariate"]], "yes")
    spread <- if (after) sqrt(1 - r^2) else sqrt(2 * (1 - r))
    second <- function(m) design$parts(m)[["larger"]]
    design$power <- function(d, m, n2 = second(m)) t_power(d / spread / sqrt(1 / m + 1 / n2), m + n2 - 2 - after, alpha)
    return(design)
  }
  switch(name,
    two_groups = {
      # m counts the smaller group.
      second <- function(m) ceiling(m * (1 - share) / share - 1e-9)
      list(start = 2, sizes = c(0.2, 0.5, 0.8), read = same, show = same,
        total = function(m) m + second(m), parts = function(m) c(smaller = m, larger = second(m)),
        fit = function(n) floor(n * share + 1e-9), exact = function(n) c(floor(n * share + 1e-9), n - floor(n * share + 1e-9)),
        power = function(d, m, n2 = second(m)) t_power(d / sqrt(1 / m + 1 / n2), m + n2 - 2, alpha))
    },
    paired = list(start = 3, sizes = c(0.2, 0.5, 0.8), read = same, show = same, total = same, parts = NULL, fit = same,
      power = function(d, m) t_power(d * sqrt(m), m - 1, alpha)),
    many_groups = list(start = 2, sizes = c(0.1, 0.25, 0.4), read = from_share, show = to_share,
      total = function(m) m * k, parts = function(m) c(each = m), fit = function(n) floor(n / k),
      power = function(f, m) f_power(f^2 * m * k, k - 1, m * k - k, alpha)),
    relationship = list(start = 4, sizes = c(0.1, 0.3, 0.5), read = same, show = same, total = same, parts = NULL, fit = same,
      power = function(r, m) r_power(r, m, alpha)),
    regression = list(start = p + 3, sizes = c(0.02, 0.15, 0.35), read = function(e) e / (1 - e), show = function(f2) f2 / (1 + f2),
      total = same, parts = NULL, fit = same,
      power = function(f2, m) f_power(f2 * m, tested, m - p - 1, alpha)),
    categories = {
      df <- (cells[[1L]] - 1) * (cells[[2L]] - 1)
      scale <- sqrt(min(cells) - 1)
      list(start = 5, sizes = c(0.1, 0.3, 0.5), read = function(v) v * scale, show = function(w) w / scale, total = same, parts = NULL, fit = same,
        power = function(w, m) pchisq(qchisq(alpha, df, lower.tail = FALSE), df, w^2 * m, lower.tail = FALSE))
    },
    stop("Unknown question: ", name)
  )
}

MOST_PEOPLE <- 1e6

smallest_step <- function(design, effect, power) {
  # The last digits of an effect that was itself calculated must not cost one more person.
  enough <- function(m) design$power(effect, m) >= power - 1e-9
  low <- design$start
  if (enough(low)) return(low)
  high <- low * 2
  while (!enough(high)) {
    low <- high
    high <- high * 2
    if (design$total(high) > 4 * MOST_PEOPLE) return(NA_real_)
  }
  while (high - low > 1) {
    mid <- floor((low + high) / 2)
    if (enough(mid)) high <- mid else low <- mid
  }
  high
}

with_spare <- function(n) ceiling(n / num("usable", 1) - 1e-9)

sample_size <- function() {
  name <- opts[["question"]]
  if (name == "describe") return(describe_population())
  alpha <- num("alpha", 0.05)
  power <- num("power", 0.8)
  design <- design_of(name, alpha)
  effects <- c(small = design$sizes[[1L]], medium = design$sizes[[2L]], large = design$sizes[[3L]])
  if (!is.na(num("effect"))) effects <- c(own = design$read(num("effect")), effects)
  for (row in names(effects)) {
    m <- smallest_step(design, effects[[row]], power)
    if (is.na(m) || design$total(m) > MOST_PEOPLE) {
      put("needed", row, effect = design$show(effects[[row]]), n = NA_real_)
      next
    }
    n <- design$total(m)
    cells <- list("needed", row, effect = design$show(effects[[row]]), n = n, invite = with_spare(n), power = design$power(effects[[row]], m))
    if (!is.null(design$parts)) cells <- c(cells, as.list(design$parts(m)))
    do.call(put, cells)
  }
  n <- num("available")
  if (!is.na(n)) {
    m <- design$fit(n)
    if (m < design$start) fail("too_few_planned")
    reach <- if (is.null(design$exact)) function(e) design$power(e, m) else {
      parts <- design$exact(n)
      function(e) design$power(e, parts[[1L]], parts[[2L]])
    }
    top <- if (name == "relationship") 0.9999 else 50
    seen <- if (reach(top) < power) NA_real_ else uniroot(function(e) reach(e) - power, c(1e-6, top), tol = 1e-10)$root
    put("available", "available", n = n, effect = if (is.na(seen)) NA_real_ else design$show(seen))
    for (row in names(effects)) put("chance", row, effect = design$show(effects[[row]]), power = reach(effects[[row]]))
  }
}

# How many answers put the percentage of a population within the margin, 95 times in 100.
describe_population <- function() {
  z <- qnorm(1 - num("alpha", 0.05) / 2)
  people <- num("population", Inf)
  needed <- function(margin) {
    # A share of one half needs the most people, so it is safe for every question.
    n <- z^2 * 0.25 / margin^2
    # Rounded first, so that a whole number does not become one more through the last digit.
    ceiling(signif(if (is.finite(people)) n / (1 + (n - 1) / people) else n, 12L))
  }
  margins <- c(own = num("margin"), wide = 0.1, usual = 0.05, narrow = 0.03)
  for (row in names(margins)) {
    if (is.na(margins[[row]])) next
    n <- needed(margins[[row]])
    put("needed", row, effect = margins[[row]], n = n, invite = min(people, with_spare(n)))
  }
  n <- num("available")
  if (!is.na(n)) {
    if (n > people) fail("more_than_population")
    left <- if (is.finite(people)) (people - n) / (people - 1) else 1
    put("available", "available", n = n, effect = z * sqrt(0.25 / n * left))
  }
}

# ---- Rehearsal ----------------------------------------------------------------------------------

# Correlations of the axes as the hypotheses suppose them. `complete` says whether they can all hold.
# Axes that nothing connects are unrelated, except the factors of one regression, which real
# questionnaires rarely leave unrelated.
AMONG_FACTORS <- 0.3

supposed_correlations <- function(k, tests) {
  R <- diag(k)
  known <- diag(k) == 1
  set <- function(a, b, r) {
    R[a, b] <<- R[b, a] <<- r
    known[a, b] <<- known[b, a] <<- TRUE
  }
  regressions <- split(tests[tests$kind == "factor", ], tests$test[tests$kind == "factor"])
  results <- vapply(regressions, function(g) g$outcome[[1L]], 0)
  pairs <- tests[tests$kind == "pair", ]
  # A pair with a result of a regression gets its size from that regression.
  for (i in seq_len(nrow(pairs))) {
    if (!any(c(pairs$outcome[[i]], pairs$other[[i]]) %in% results)) set(pairs$outcome[[i]], pairs$other[[i]], pairs$size[[i]])
  }
  # Factors come before their results.
  done <- setdiff(seq_len(k), results)
  factors <- unique(unlist(lapply(regressions, function(g) combn_pairs(g$other))))
  for (id in factors) {
    ab <- as.integer(strsplit(id, "-", fixed = TRUE)[[1L]])
    if (all(ab %in% done) && !known[ab[[1L]], ab[[2L]]]) set(ab[[1L]], ab[[2L]], AMONG_FACTORS)
  }
  waiting <- regressions
  while (length(waiting) > 0L) {
    ready <- which(vapply(waiting, function(g) all(g$other %in% done), TRUE))
    if (length(ready) == 0L) fail("truths_circle")
    g <- waiting[[ready[[1L]]]]
    y <- g$outcome[[1L]]
    if (sum(g$size * (R[g$other, g$other, drop = FALSE] %*% g$size)) > 0.95) fail("truths_too_strong", g$test[[1L]])
    for (x in done) set(y, x, sum(g$size * R[g$other, x]))
    done <- c(done, y)
    waiting <- waiting[-ready[[1L]]]
  }
  R
}
combn_pairs <- function(x) if (length(x) < 2L) character() else apply(utils::combn(sort(x), 2L), 2L, paste, collapse = "-")

# Answers come from equal steps across a normal scale: with 5 options 7, 24, 38, 24 and 7 percent.
cuts_of <- function(points) -2.5 + 5 / points * seq_len(points - 1L)

# A covariance in which the axes of every set go together as given; NULL when there is none. Pairs in no
# set keep their value if that is possible. If not, they go together only through the axes between them,
# which leaves the sets the most room (iterative proportional fitting, one set after the other).
complete <- function(M, sets) {
  spread <- sqrt(diag(M))
  C <- M / outer(spread, spread)
  sound <- function(C) min(eigen(C, symmetric = TRUE, only.values = TRUE)$values) >= 1e-6
  if (sound(C)) return(M)
  if (!all(vapply(sets, function(s) sound(C[s, s]), TRUE))) return(NULL)
  K <- diag(nrow(C))
  for (round in 1:2000) {
    for (s in sets) K[s, s] <- K[s, s] + chol2inv(chol(C[s, s])) - solve(chol2inv(chol(K))[s, s])
    filled <- chol2inv(chol(K))
    if (all(vapply(sets, function(s) max(abs(filled[s, s] - C[s, s])) < 1e-8, TRUE))) {
      return(if (sound(filled)) filled * outer(spread, spread))
    }
  }
  NULL
}

# How strongly an item shows its axis, so that the axis score reaches the wanted alpha.
loading_of <- function(items, points, alpha) {
  if (items < 2L) return(1)
  between <- alpha / (items - (items - 1) * alpha)
  cuts <- cuts_of(points)
  share <- diff(c(0, pnorm(cuts), 1))
  code <- seq_len(points)
  spread <- sqrt(sum(share * code^2) - sum(share * code)^2)
  # Cutting into a few options weakens a correlation by this much for each of the two items.
  kept <- sum(dnorm(cuts)) / spread
  sqrt(min(between / kept^2, 0.98))
}

# A person gets a score with this share of its items, as the app suggests for a new axis.
ENOUGH_ITEMS <- 0.8

# Group sizes from their shares; the largest remainders get the people left over.
sizes_of <- function(n, shares) {
  exact <- n * shares
  size <- floor(exact + 1e-9)
  extra <- order(size - exact)[seq_len(n - sum(size))]
  size[extra] <- size[extra] + 1
  size
}

# What to add to a share found in `times` rehearsals, and to take from it, so that 95 of 100 such ranges
# hold what endless rehearsals would show. Two found and two missed are added first (Agresti and Coull),
# because a share of 0 or 100 is not free of chance either.
chance_error <- function(found, times) {
  q <- (found / 100 * times + 2) / (times + 4)
  100 * qnorm(0.975) * sqrt(q * (1 - q) / (times + 4))
}

rehearsal <- function() {
  set.seed(num("seed"), kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  axes <- utils::read.csv("axes.csv", colClasses = "numeric")
  groups <- utils::read.csv("groups.csv", colClasses = "numeric")
  tests <- utils::read.csv("tests.csv", colClasses = c("numeric", "character", "numeric", "numeric", "numeric"))
  k <- nrow(axes)
  planned <- num("n")
  shares <- split(groups$share, groups$group)
  R <- supposed_correlations(k, tests)

  ids <- unique(tests$test)
  parts <- lapply(ids, function(id) tests[tests$test == id, ])
  # The axes that a test looks at together. All other relationships were never supposed, and change no figure.
  sets <- lapply(parts[vapply(parts, function(p) p$kind[[1L]] != "groups", TRUE)], function(p) unique(c(p$outcome, p$other)))
  asked <- diag(k) == 1
  for (s in sets) asked[s, s] <- TRUE

  # What each group adds to an axis. The whole axis keeps a spread of 1, so sizes keep their meaning.
  shifts <- list()
  for (i in which(tests$kind == "groups")) {
    a <- tests$outcome[[i]]
    g <- tests$other[[i]]
    s <- shares[[as.character(g)]]
    step <- seq(0, 1, length.out = length(s))
    step <- step - sum(s * step)
    v <- sum(s * step^2)
    size <- tests$size[[i]]
    # Two groups: Cohen's d. More: eta squared, with the sign giving the direction.
    reach <- if (length(s) == 2L) size / sqrt(1 + size^2 * v) else sign(size) * sqrt(abs(size) / v)
    shifts[[length(shifts) + 1L]] <- list(axis = a, group = g, add = reach * step)
  }
  # Two axes that differ by the same group go together through it. What is left for the rest of the relationship.
  without_steps <- function(M, of) {
    for (x in shifts) for (y in shifts) {
      if (x$group == y$group && x$group %in% of) M[x$axis, y$axis] <- M[x$axis, y$axis] - sum(shares[[as.character(x$group)]] * x$add * y$add)
    }
    M
  }
  W <- complete(without_steps(R, seq_along(shares)), sets)
  if (is.null(W)) fail("truths_clash")
  cuts <- lapply(axes$points, cuts_of)

  smallest <- function(n) if (length(shares) == 0L) n else min(unlist(lapply(shares, function(s) sizes_of(n, s))))
  most_factors <- max(0, vapply(parts, function(p) if (p$kind[[1L]] == "factor") nrow(p) else 0L, 0L))
  fits <- function(n) n >= 10 && n > most_factors + 5 && smallest(n) >= 3
  # Each design is looked at by itself further down.
  designs <- if (file.exists("designs.csv")) utils::read.csv("designs.csv", colClasses = c(whole = "character"))
  if (is.null(designs) && !fits(planned)) fail("too_few_planned")

  # A way to collect: how many people, in how many places, and what gets lost on the way.
  plain <- function(n) list(n = n, places = NA, leave = 0, missing = 0, whole = integer(), alpha = axes$alpha, root = chol(W))
  # `alike` is the ICC that the scores should show, apart from the groups. Scores hold some error, which
  # no place shares, so the axes themselves are more alike than that.
  among_places <- function(d, alike, i) {
    own <- alike / ifelse(axes$items > 1, d$alpha, 1)
    if (max(own) >= 1) fail("too_alike", i)
    # The step of a group lies between the places when it divides whole places, and inside them otherwise.
    # A relationship has the same size on both sides with these steps in it, and the supposed size over all.
    # Taken out of the whole, the steps would turn the relationship inside the places around.
    moved <- -diag(without_steps(matrix(0, k, k), d$whole))
    places <- diag(W) * own + moved
    part <- sqrt(outer(places, places))
    part <- part / (part + sqrt(outer(1 - places, 1 - places)))
    rest <- function(share, groups, left) complete(ifelse(asked, without_steps(R * share, groups), R * sqrt(outer(left, left))), sets)
    # Without any resemblance the places differ by their groups alone, and there is nothing to take a root of.
    between <- if (alike > 0) rest(part, d$whole, diag(W) * own) else if (all(abs(without_steps(R * part, d$whole)[asked]) < 1e-9)) 0
    if (is.null(between)) fail(if (any(moved > 0)) "clash_in_places" else "clash_inside", i)
    inside <- rest(1 - part, setdiff(seq_along(shares), d$whole), diag(W) * (1 - own))
    if (is.null(inside)) fail("clash_inside", i)
    d$root <- chol(inside)
    d$between <- if (alike > 0) chol(between)
    d
  }

  # One invented study: the estimate, p and number of people of every test, and alpha of every axis.
  study <- function(d) {
    n <- d$n
    place <- if (!is.na(d$places)) rep(seq_len(d$places), each = n / d$places)
    member <- lapply(seq_along(shares), function(g) {
      s <- shares[[g]]
      if (g %in% d$whole) sample(rep.int(seq_along(s), sizes_of(d$places, s)))[place] else sample(rep.int(seq_along(s), sizes_of(n, s)))
    })
    latent <- matrix(rnorm(n * k), n) %*% d$root
    if (!is.null(d$between)) latent <- latent + (matrix(rnorm(d$places * k), d$places) %*% d$between)[place, , drop = FALSE]
    for (x in shifts) latent[, x$axis] <- latent[, x$axis] + x$add[member[[x$group]]]
    if (d$leave > 0) {
      stay <- which(runif(n) >= d$leave)
      n <- length(stay)
      latent <- latent[stay, , drop = FALSE]
      member <- lapply(member, `[`, stay)
      place <- place[stay]
    }
    alpha <- rep(NA_real_, k)
    score <- latent
    lost <- function(m) matrix(runif(n * m) < d$missing, n)
    for (a in seq_len(k)) {
      m <- axes$items[[a]]
      if (m < 2L) {
        if (d$missing > 0) score[lost(1L), a] <- NA
        next
      }
      item <- d$loading[[a]] * latent[, a] + sqrt(1 - d$loading[[a]]^2) * matrix(rnorm(n * m), n)
      item <- matrix(findInterval(item, cuts[[a]]) + 1, n)
      total <- rowSums(item)
      score[, a] <- total / m
      if (d$missing > 0) {
        item[lost(m)] <- NA
        answered <- rowSums(!is.na(item))
        score[, a] <- ifelse(answered >= ceiling(ENOUGH_ITEMS * m - 1e-9), rowMeans(item, na.rm = TRUE), NA)
        # Alpha needs people who answered every item.
        item <- item[answered == m, , drop = FALSE]
        total <- total[answered == m]
      }
      if (length(total) < 2L) next
      center <- colMeans(item)
      spread <- sum((colSums(item^2) - length(total) * center^2) / (length(total) - 1))
      alpha[[a]] <- m / (m - 1) * (1 - spread / var(total))
    }
    found <- lapply(parts, function(p) {
      y <- score[, p$outcome[[1L]]]
      kind <- p$kind[[1L]]
      X <- if (kind != "groups") score[, p$other, drop = FALSE]
      group <- if (kind == "groups") member[[p$other[[1L]]]]
      if (d$missing > 0) {
        # Whoever lacks one of the scores is left out of this test, as in the app.
        here <- which(rowSums(is.na(cbind(y, X))) == 0)
        y <- y[here]
        X <- X[here, , drop = FALSE]
        group <- group[here]
        at <- place[here]
      } else at <- place
      size <- if (kind == "groups") length(shares[[p$other[[1L]]]])
      # So few can be left by chance that there is nothing to test.
      one <- if (length(y) < nrow(p) + 3L || (kind == "groups" && any(tabulate(group, size) < 2L))) {
        matrix(NA_real_, nrow(p), 2L)
      } else if (!is.null(place)) {
        place_tests(y, X, group, size, at)
      } else switch(kind, pair = pair_test(y, X[, 1L]), groups = group_test(y, group, size), factor = factor_tests(y, X))
      cbind(one, length(y))
    })
    list(found = do.call(rbind, found), alpha = alpha)
  }

  repeats_for <- function(n, wish) max(200, min(wish, floor(1.2e7 / (n * sum(axes$items)))))
  run <- function(d, wish) {
    d$loading <- mapply(loading_of, axes$items, axes$points, d$alpha)
    times <- repeats_for(d$n, wish)
    # A model of places takes far longer than a usual test.
    if (!is.na(d$places)) times <- max(200, min(times, floor(6000 / length(parts))))
    all <- array(NA_real_, c(nrow(tests), 3L, times))
    alpha <- matrix(NA_real_, k, times)
    for (i in seq_len(times)) {
      s <- study(d)
      all[, , i] <- s$found
      alpha[, i] <- s$alpha
    }
    list(estimate = matrix(all[, 1L, ], nrow(tests)), p = matrix(all[, 2L, ], nrow(tests)), n = matrix(all[, 3L, ], nrow(tests)), alpha = alpha, times = times)
  }

  # The rows of tests.csv in the order of `parts`.
  rows <- unlist(lapply(ids, function(id) which(tests$test == id)))
  truth <- vapply(rows, function(i) {
    if (tests$kind[[i]] == "pair") R[tests$outcome[[i]], tests$other[[i]]] else tests$size[[i]]
  }, 0)
  share_found <- function(r, j, way) {
    p <- r$p[j, ]
    e <- r$estimate[j, ]
    100 * mean(!is.na(p) & p < 0.05 & (way == 0 | sign(e) == way))
  }

  directions <- ifelse(abs(truth) < 1e-12, 0, sign(truth))
  if (!is.null(designs)) {
    # A start of its own for each design, so that a change in one leaves the numbers of the others as they are.
    starts <- sample.int(.Machine$integer.max, 100L)
    ways <- lapply(seq_len(nrow(designs)), function(i) {
      d <- plain(designs$people[[i]])
      d$leave <- designs$leave[[i]]
      d$missing <- designs$missing[[i]]
      if (!is.na(designs$alpha[[i]])) d$alpha <- rep(designs$alpha[[i]], k)
      whole <- as.integer(strsplit(designs$whole[[i]], " ", fixed = TRUE)[[1L]])
      stays <- round(d$n * (1 - d$leave))
      apart <- setdiff(seq_along(shares), whole)
      enough <- stays >= 10 && stays > most_factors + 5 && all(vapply(shares[apart], function(s) min(sizes_of(stays, s)) >= 3, TRUE))
      if (!is.na(designs$places[[i]])) {
        d$places <- designs$places[[i]]
        d$whole <- whole
        enough <- enough && d$places >= MIN_PLACES && all(vapply(shares[whole], function(s) min(sizes_of(d$places, s)) >= 2, TRUE))
        if (enough) d <- among_places(d, designs$alike[[i]], i)
      }
      if (!enough) fail("few_in_design", i)
      d
    })
    shown <- list()
    # So many differences are looked at together that some pass 1.96 errors by chance alone (Bonferroni).
    strict <- qnorm(1 - 0.025 / max(1, choose(length(ways), 2L) * length(rows))) / qnorm(0.975)
    for (i in seq_along(ways)) {
      set.seed(starts[[i]])
      r <- run(ways[[i]], 1000)
      put("designs", i, n = ways[[i]]$n, times = r$times)
      for (a in which(axes$items > 1)) put(paste0("design_alpha:", i), a, typical = median(r$alpha[a, ], na.rm = TRUE))
      found <- vapply(seq_along(rows), function(j) share_found(r, j, directions[[j]]), 0)
      error <- chance_error(found, r$times)
      for (j in seq_along(rows)) {
        seen <- r$estimate[j, !is.na(r$estimate[j, ])]
        # A few rehearsals say nothing about where most of them end.
        if (length(seen) < 100L) seen <- NA_real_
        middle <- quantile(seen, c(0.1, 0.9), na.rm = TRUE, names = FALSE)
        # Where the two ends would lie in another set of rehearsals.
        off <- qnorm(0.975) * sqrt(0.09 / max(100, length(seen)))
        near <- quantile(seen, c(0.1, 0.1, 0.9, 0.9) + off * c(-1, 1, -1, 1), na.rm = TRUE, names = FALSE)
        put(paste0("design:", i), rows[[j]],
          truth = truth[[j]], found = found[[j]], found_error = error[[j]], low = middle[[1L]], high = middle[[2L]],
          ends_error = max(near[[2L]] - near[[1L]], near[[4L]] - near[[3L]]) / 2, n = mean(r$n[j, ]), failed = 100 * mean(is.na(r$p[j, ]))
        )
      }
      for (from in shown) {
        change <- found - from$found
        change_error <- sqrt(error^2 + from$error^2)
        for (j in seq_along(rows)) {
          put(paste0("design_change:", from$at, ":", i), rows[[j]], change = change[[j]], change_error = change_error[[j]], clear = as.numeric(abs(change[[j]]) > strict * change_error[[j]]))
        }
      }
      shown[[i]] <- list(at = i, found = found, error = error)
    }
    return(invisible())
  }

  main <- run(plain(planned), 1000)
  put("run", "run", n = planned, times = main$times)
  for (a in which(axes$items > 1)) put("alpha", a, typical = median(main$alpha[a, ], na.rm = TRUE), once = main$alpha[a, 1L])
  for (j in seq_along(rows)) {
    way <- directions[[j]]
    middle <- quantile(main$estimate[j, ], c(0.1, 0.9), na.rm = TRUE, names = FALSE)
    found <- share_found(main, j, way)
    put("tests", rows[[j]],
      truth = truth[[j]], found = found, found_error = chance_error(found, main$times), wrong = if (way == 0) 0 else share_found(main, j, -way),
      mean = mean(main$estimate[j, ], na.rm = TRUE), low = middle[[1L]], high = middle[[2L]],
      once = main$estimate[j, 1L], once_p = main$p[j, 1L]
    )
  }
  others <- unique(round(planned * c(0.5, 0.75, 1.5, 2, 3)))
  for (n in sort(others[others <= 5000 & others != planned & vapply(others, fits, TRUE)])) {
    r <- run(plain(n), 400)
    put("sizes", n, times = r$times)
    for (j in seq_along(rows)) {
      found <- share_found(r, j, directions[[j]])
      put(paste0("size:", n), rows[[j]], found = found, found_error = chance_error(found, r$times))
    }
  }
}

# The same tests as in analyze_data.R, without their tables, because they run thousands of times.
pair_test <- function(x, y) {
  n <- length(x)
  r <- cor(x, y)
  matrix(c(r, 2 * pt(-abs(r) * sqrt((n - 2) / (1 - r^2)), n - 2)), 1L)
}

# Welch's test. The estimate is Cohen's d for two groups (last minus first) and eta squared for
# more, with the sign of last minus first.
group_test <- function(y, member, k) {
  n <- tabulate(member, k)
  m <- as.numeric(rowsum(y, member)) / n
  within <- as.numeric(rowsum((y - m[member])^2, member))
  way <- m[[k]] - m[[1L]]
  v <- within / (n - 1)
  if (any(v <= 0)) return(matrix(NA_real_, 1L, 2L))
  w <- n / v
  center <- sum(w * m) / sum(w)
  odd <- sum((1 - w / sum(w))^2 / (n - 1)) / (k^2 - 1)
  f <- sum(w * (m - center)^2) / ((k - 1) * (1 + 2 * (k - 2) * odd))
  p <- pf(f, k - 1, 1 / (3 * odd), lower.tail = FALSE)
  estimate <- if (k == 2L) way / sqrt(sum(within) / (length(y) - 2)) else sign(way) * (1 - sum(within) / sum((y - mean(y))^2))
  matrix(c(estimate, p), 1L)
}

factor_tests <- function(y, X) {
  p <- ncol(X)
  df <- length(y) - p - 1
  R <- cor(cbind(X, y))
  inverse <- tryCatch(solve(R[seq_len(p), seq_len(p)]), error = function(e) NULL)
  if (is.null(inverse)) return(matrix(NA_real_, p, 2L))
  beta <- drop(inverse %*% R[seq_len(p), p + 1L])
  se <- sqrt((1 - sum(beta * R[seq_len(p), p + 1L])) / df * diag(inverse))
  cbind(beta, 2 * pt(-abs(beta / se), df))
}

# "People inside places" of the app (mixed.R, `nested`) refuses fewer places than this.
MIN_PLACES <- 5

# The same tests for people inside places: a mixed model with an average of its own for each place, by
# restricted maximum likelihood, with Satterthwaite's degrees of freedom. It is the model of mixed.R,
# written with exact derivatives, because it runs thousands of times. The estimates are in the
# units of the tests above.
place_tests <- function(y, X, group, k, place) {
  if (!is.null(group)) X <- vapply(seq_len(k)[-1L], function(g) as.numeric(group == g), numeric(length(y)))
  p <- ncol(X)
  no <- matrix(NA_real_, if (is.null(group)) p else 1L, 2L)
  size <- tabulate(place)
  # What is the same for a whole place is judged from the places alone, so it needs more of them.
  whole <- sum(colSums(X != X[match(place, place), , drop = FALSE]) == 0)
  if (sum(size > 0) < max(MIN_PLACES, whole + 2) || max(size) < 2L || length(y) < p + 5) return(no)
  spread <- if (is.null(group)) apply(cbind(X, y), 2L, sd) else c(rep(1, p), sd(y))
  if (any(is.na(spread) | spread <= 0)) return(no)
  fit <- tryCatch(place_model(scale(y, scale = spread[[p + 1L]]), scale(X, scale = spread[seq_len(p)]), place), error = function(e) NULL)
  if (is.null(fit)) return(no)
  b <- fit$b[-1L]
  own <- diag(p + 1L)[-1L, , drop = FALSE]
  if (is.null(group)) return(cbind(b, vapply(seq_len(p), function(i) fit$test(own[i, , drop = FALSE]), 0)))
  left <- fit$people + fit$places
  estimate <- if (k == 2L) b / sqrt(left) else {
    explained <- var(drop(X %*% b))
    sign(b[[p]]) * explained / (explained + left)
  }
  matrix(c(estimate, fit$test(own)), 1L)
}

place_model <- function(y, X, place) {
  n <- length(y)
  Z <- cbind(1, X, y)
  p <- ncol(Z) - 1L
  x <- seq_len(p)
  sums <- rowsum(Z, place, reorder = FALSE)
  size <- sums[, 1L]
  all <- crossprod(Z)
  # `ratio`: the variance between places over the variance inside them.
  at <- function(ratio) all - crossprod(sums * sqrt(ratio / (1 + size * ratio)))
  deviance <- function(share) {
    ratio <- share / (1 - share)
    d <- log(diag(chol(at(ratio))))
    sum(log(1 + size * ratio)) + 2 * sum(d[x]) + 2 * (n - p) * d[[p + 1L]]
  }
  # How the fit and its deviance move with the ratio.
  moves <- function(ratio) {
    w <- 1 / (1 + size * ratio)
    A <- at(ratio)
    C <- chol2inv(chol(A[x, x]))
    b <- drop(C %*% A[x, p + 1L])
    r <- c(-b, 1)
    A1 <- -crossprod(sums * w)
    A2 <- crossprod(sums * sqrt(2 * size * w^3))
    e <- (A1 %*% r)[x]
    turn <- C %*% A1[x, x]
    list(
      C = C, b = b, C1 = -turn %*% C, rss = sum(r * (A %*% r)), rss1 = sum(r * (A1 %*% r)),
      rss2 = sum(r * (A2 %*% r)) - 2 * sum(e * (C %*% e)), log1 = sum(size * w) + sum(diag(turn)),
      log2 = -sum((size * w)^2) + sum(C * A2[x, x]) - sum(turn * t(turn))
    )
  }
  found <- optimize(deviance, c(0, 0.999), tol = 1e-4)
  ratio <- if (deviance(0) <= found$objective + 1e-9) 0 else found$minimum / (1 - found$minimum)
  m <- moves(ratio)
  if (ratio > 0) for (i in 1:3) {
    # A few Newton steps, because a search that watches only the function stops too early.
    down <- m$log1 + (n - p) * m$rss1 / m$rss
    curve <- m$log2 + (n - p) * (m$rss2 / m$rss - (m$rss1 / m$rss)^2)
    if (curve <= 0 || ratio - down / curve <= 0) break
    ratio <- ratio - down / curve
    m <- moves(ratio)
  }
  s2 <- m$rss / (n - p)
  # How uncertain the ratio and the variance inside the places are; without a spread between places only the second counts.
  unsure <- if (ratio == 0) matrix(c(0, 0, 0, 2 * s2^2 / (n - p)), 2L) else {
    2 * solve(matrix(c(m$log2 + m$rss2 / s2, -m$rss1 / s2^2, -m$rss1 / s2^2, (n - p) / s2^2), 2L))
  }
  df_of <- function(l) {
    v <- sum(l * (m$C %*% l))
    g <- c(s2 * sum(l * (m$C1 %*% l)), v)
    max(2 * (s2 * v)^2 / sum(g * (unsure %*% g)), 1)
  }
  # p of the test that all weighted sums in the rows of L are zero (Fai and Cornelius for several).
  test <- function(L) {
    k <- nrow(L)
    if (k == 1L) return(2 * pt(-abs(sum(L * m$b)) / sqrt(s2 * sum(L[1L, ] * (m$C %*% L[1L, ]))), df_of(L[1L, ])))
    e <- eigen(s2 * L %*% m$C %*% t(L), symmetric = TRUE)
    turned <- crossprod(e$vectors, L)
    nu <- apply(turned, 1L, df_of)
    E <- sum(ifelse(nu > 2, nu / (nu - 2), 0))
    pf(sum((turned %*% m$b)^2 / e$values) / k, k, if (E > k) 2 * E / (E - k) else 2, lower.tail = FALSE)
  }
  list(b = m$b, people = s2, places = ratio * s2, test = test)
}

switch(args[[1L]],
  sample_size = sample_size(),
  rehearsal = rehearsal(),
  functions = quit(save = "no"),
  stop("Unknown mode: ", args[[1L]])
)
put("_r", "version", value = as.character(getRversion()))
write_result()
