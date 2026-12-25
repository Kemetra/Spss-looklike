# Thesis Studio: planning a study before anyone has answered.
#
# Contract with src-tauri/crates/core/src/planning.rs:
#   - Runs as: Rscript --vanilla planning.R <sample_size|rehearsal> [key=value ...], in a temporary folder.
#   - A rehearsal reads axes.csv, groups.csv and tests.csv: numbers only, no names.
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

# Correlations of the axes as the hypotheses suppose them. Axes that nothing connects are unrelated,
# except the factors of one regression, which real questionnaires rarely leave unrelated.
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
  sound <- function(axes) length(axes) < 2L || min(eigen(R[axes, axes], symmetric = TRUE, only.values = TRUE)$values) > 1e-8
  # Factors come before their results.
  done <- setdiff(seq_len(k), results)
  factors <- unique(unlist(lapply(regressions, function(g) combn_pairs(g$other))))
  for (id in factors) {
    ab <- as.integer(strsplit(id, "-", fixed = TRUE)[[1L]])
    if (all(ab %in% done) && !known[ab[[1L]], ab[[2L]]]) set(ab[[1L]], ab[[2L]], AMONG_FACTORS)
  }
  if (!sound(done)) fail("truths_clash")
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

# Group sizes from their shares; the largest remainders get the people left over.
sizes_of <- function(n, shares) {
  exact <- n * shares
  size <- floor(exact + 1e-9)
  extra <- order(size - exact)[seq_len(n - sum(size))]
  size[extra] <- size[extra] + 1
  size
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

  # What each group adds to an axis. The whole axis keeps a spread of 1, so sizes keep their meaning.
  W <- R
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
  for (x in shifts) for (y in shifts) {
    if (x$group == y$group) W[x$axis, y$axis] <- W[x$axis, y$axis] - sum(shares[[as.character(x$group)]] * x$add * y$add)
  }
  if (min(eigen(W, symmetric = TRUE, only.values = TRUE)$values) < 1e-6) fail("truths_clash")
  root <- chol(W)
  loading <- mapply(loading_of, axes$items, axes$points, axes$alpha)
  cuts <- lapply(axes$points, cuts_of)

  ids <- unique(tests$test)
  parts <- lapply(ids, function(id) tests[tests$test == id, ])

  smallest <- function(n) if (length(shares) == 0L) n else min(unlist(lapply(shares, function(s) sizes_of(n, s))))
  most_factors <- max(0, vapply(parts, function(p) if (p$kind[[1L]] == "factor") nrow(p) else 0L, 0L))
  fits <- function(n) n >= 10 && n > most_factors + 5 && smallest(n) >= 3
  if (!fits(planned)) fail("too_few_planned")

  # One invented study: the estimate and p of every test, and alpha of every axis.
  study <- function(n) {
    member <- lapply(shares, function(s) sample(rep.int(seq_along(s), sizes_of(n, s))))
    latent <- matrix(rnorm(n * k), n) %*% root
    for (x in shifts) latent[, x$axis] <- latent[, x$axis] + x$add[member[[as.character(x$group)]]]
    alpha <- rep(NA_real_, k)
    score <- latent
    for (a in seq_len(k)) {
      m <- axes$items[[a]]
      if (m < 2L) next
      item <- loading[[a]] * latent[, a] + sqrt(1 - loading[[a]]^2) * matrix(rnorm(n * m), n)
      item <- matrix(findInterval(item, cuts[[a]]) + 1, n)
      total <- rowSums(item)
      center <- colMeans(item)
      spread <- sum((colSums(item^2) - n * center^2) / (n - 1))
      alpha[[a]] <- m / (m - 1) * (1 - spread / var(total))
      score[, a] <- total / m
    }
    found <- lapply(parts, function(p) {
      y <- score[, p$outcome[[1L]]]
      switch(p$kind[[1L]],
        pair = pair_test(y, score[, p$other[[1L]]]),
        groups = group_test(y, member[[as.character(p$other[[1L]])]], length(shares[[as.character(p$other[[1L]])]])),
        factor = factor_tests(y, score[, p$other, drop = FALSE])
      )
    })
    list(found = do.call(rbind, found), alpha = alpha)
  }

  repeats_for <- function(n, wish) max(200, min(wish, floor(1.2e7 / (n * sum(axes$items)))))
  run <- function(n, wish) {
    times <- repeats_for(n, wish)
    all <- array(NA_real_, c(nrow(tests), 2L, times))
    alpha <- matrix(NA_real_, k, times)
    for (i in seq_len(times)) {
      s <- study(n)
      all[, , i] <- s$found
      alpha[, i] <- s$alpha
    }
    list(estimate = matrix(all[, 1L, ], nrow(tests)), p = matrix(all[, 2L, ], nrow(tests)), alpha = alpha, times = times)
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

  main <- run(planned, 1000)
  put("run", "run", n = planned, times = main$times)
  for (a in which(axes$items > 1)) put("alpha", a, typical = median(main$alpha[a, ], na.rm = TRUE), once = main$alpha[a, 1L])
  for (j in seq_along(rows)) {
    way <- sign(truth[[j]])
    if (abs(truth[[j]]) < 1e-12) way <- 0
    middle <- quantile(main$estimate[j, ], c(0.1, 0.9), na.rm = TRUE, names = FALSE)
    put("tests", rows[[j]],
      truth = truth[[j]], found = share_found(main, j, way), wrong = if (way == 0) 0 else share_found(main, j, -way),
      mean = mean(main$estimate[j, ], na.rm = TRUE), low = middle[[1L]], high = middle[[2L]],
      once = main$estimate[j, 1L], once_p = main$p[j, 1L]
    )
  }
  others <- unique(round(planned * c(0.5, 0.75, 1.5, 2, 3)))
  for (n in sort(others[others <= 5000 & others != planned & vapply(others, fits, TRUE)])) {
    r <- run(n, 400)
    put("sizes", n, times = r$times)
    for (j in seq_along(rows)) put(paste0("size:", n), rows[[j]], found = share_found(r, j, if (abs(truth[[j]]) < 1e-12) 0 else sign(truth[[j]])))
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

switch(args[[1L]],
  sample_size = sample_size(),
  rehearsal = rehearsal(),
  functions = quit(save = "no"),
  stop("Unknown mode: ", args[[1L]])
)
put("_r", "version", value = as.character(getRversion()))
write_result()
