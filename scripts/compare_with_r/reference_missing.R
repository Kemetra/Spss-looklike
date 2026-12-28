# Reference values for who is missing from the data: people who left something empty or answered late beside the others, the
# groups of those who answered beside everybody who was asked or beside a population, and a result with filled answers when
# the missing people differ from the others. Read by reference.R before the part that fills the answers (reference_gaps.R).

# A test that draws tables by chance, beside the exact chance: how far apart the two may be. `own` is for a reference that
# draws as well.
DRAWN <- 100000
by_chance <- function(p, own = Inf) 4 * sqrt(max(p * (1 - p), 1 / DRAWN) * (1 / DRAWN + 1 / own)) + 1 / DRAWN
# The smallest difference that is found in four studies of five, with the degrees of freedom that Welch's test has where
# both sides spread alike. Its p-value has to stay below .05 after a correction for all the columns. The chance of that
# is worked out from what t is, a normal number divided by a spread, and with no non-central distribution of R.
least_seen <- function(n, columns) {
  v <- 1 / n; df <- sum(v)^2 / sum(v^2 / (n - 1)); limit <- qt(1 - .025 / columns, df)
  found <- function(d) { m <- d / sqrt(sum(v)); integrate(function(p) { s <- limit * sqrt(qchisq(p, df) / df); pnorm(m - s) + pnorm(-m - s) }, 0, 1, rel.tol = 1e-12, subdivisions = 5000L)$value }
  uniroot(function(d) found(d) - .8, c(1e-6, 400), tol = 1e-12)$root
}
# A table of counts by the rule of the app: the usual test, for four cells in the form with N - 1, and the exact one when
# many cells expect few people (Cochran, 1954; Campbell, 2007).
of_counts <- function(T) {
  w <- suppressWarnings(chisq.test(T, correct = FALSE)); n <- sum(T); four <- length(T) == 4; few <- mean(w$expected < 5); chi <- w$statistic[[1]] * if (four) (n - 1) / n else 1; drawn <- NA
  p <- pchisq(chi, w$parameter[[1]], lower.tail = FALSE)
  if (any(w$expected < 1) || !four && few > .2) { p <- fisher.test(T, workspace = 2e8)$p.value; if (!four) drawn <- by_chance(p) }
  v <- vcd::assocstats(T)$cramer; far <- ends_of_chi(w$statistic[[1]], w$parameter[[1]]); far <- if (far[2] == 0) c(NA, NA) else { r <- pmin(1, sqrt(far / n)); c(r[1], max(r[2], sqrt(w$statistic[[1]] / n))) }
  list(cells = c(chi2 = chi, df = w$parameter[[1]], cramer_v = if (four) v else sqrt(w$statistic[[1]] / n), effect_low = far[1], effect_high = far[2]), p = p, drawn = drawn)
}
# The chances of several columns, corrected together. A chance that was drawn takes its distance along. `silent` columns were
# looked at and say nothing: they take part in the correction with a chance of 1.
put_chances <- function(case, tests, silent = 0) {
  p <- vapply(tests, `[[`, 0, "p"); drawn <- vapply(tests, function(t) if (is.null(t$drawn)) NA_real_ else t$drawn, 0); h <- p.adjust(c(p, rep(1, silent)), "holm")
  for (i in seq_along(tests)) {
    at <- paste(tests[[i]]$table, tests[[i]]$row, sep = "/"); put(case, tests[[i]]$table, tests[[i]]$row, tests[[i]]$cells); if (!is.null(tests[[i]]$sides)) put(case, tests[[i]]$table, tests[[i]]$row, least_d = least_seen(tests[[i]]$sides, length(p)))
    add(case, paste0(at, "/p"), p[i], within = drawn[i]); add(case, paste0(at, "/p_holm"), h[i], within = if (all(is.na(drawn))) NA else length(h) * max(drawn, na.rm = TRUE))
  }
}

# Two sides of the people: `gone` is TRUE for the missing or the late ones and NA for whoever is on neither side.
two_sides_of <- function(case, gone, columns) {
  d <- droplevels(D[!is.na(gone), columns]); gone <- gone[!is.na(gone)]; tests <- list()
  if (!any(gone)) stop("nobody is missing"); if (!any(vapply(d, function(x) any(gone & !is.na(x)), NA))) stop("nothing is known of them")
  put(case, "gone_people", "here", n = sum(!gone), percent = 100 * mean(!gone)); put(case, "gone_people", "gone", n = sum(gone), percent = 100 * mean(gone))
  for (v in columns) {
    x <- d[[v]]; g <- factor(gone, c(FALSE, TRUE), c("here", "gone"))[!is.na(x)]; x <- x[!is.na(x)]; n <- table(g); if (min(n) < 2 || length(unique(x)) < 2) next
    # Numbers without any spread in both sides are compared as groups.
    if (is.factor(x) || all(tapply(x, g, function(a) length(unique(a))) == 1)) {
      x <- factor(x); T <- table(x, g); S <- 100 * prop.table(T, 2); L <- 100 * prop.table(T, 1)
      for (l in levels(x)) put(case, "gone_shares", paste(v, l, sep = "|"), n_here = T[l, "here"], here_percent = S[l, "here"], n_gone = T[l, "gone"], gone_percent = S[l, "gone"], lost_percent = L[l, "gone"])
      tests[[v]] <- c(list(table = "gone_tests", row = v), of_counts(T))
    } else {
      M <- tapply(x, g, mean); S <- tapply(x, g, sd)
      put(case, "gone_means", v, n_here = n[["here"]], mean_here = M[["here"]], sd_here = S[["here"]], n_gone = n[["gone"]], mean_gone = M[["gone"]], sd_gone = S[["gone"]])
      back <- factor(g, c("gone", "here")); w <- t.test(x ~ back); e <- t.test(x ~ back, var.equal = TRUE); far <- ends_of_d(e$statistic[[1]], e$parameter[[1]], sqrt(sum(1 / n)))
      tests[[v]] <- list(table = "gone_gaps", row = v, p = w$p.value, sides = as.vector(n), cells = c(diff = w$estimate[[1]] - w$estimate[[2]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], t = w$statistic[[1]], df = w$parameter[[1]],
        cohen_d = effectsize::cohens_d(x ~ back)$Cohens_d, effect_low = far[1], effect_high = far[2]))
    }
  }
  put_chances(case, tests)
  # All columns together: the likelihood ratio of a logistic regression, with enough people for each of its columns.
  if (length(tests) < 2) return(invisible()); whole <- complete.cases(d[names(tests)]); d <- droplevels(d[whole, names(tests)]); d <- d[vapply(d, function(x) length(unique(x)) > 1, NA)]; d$gone <- gone[whole]
  full <- suppressWarnings(glm(gone ~ ., binomial, d, control = list(epsilon = 1e-14, maxit = 200))); asked <- length(coef(full)) - 1
  if (min(table(factor(d$gone, c(FALSE, TRUE)))) < 10 * asked) return(invisible())
  a <- anova(update(full, . ~ 1), full, test = "LRT"); put(case, "gone_together", "together", n = nrow(d), chi2 = a$Deviance[2], df = a$Df[2], p = a$`Pr(>Chi)`[2])
}

# Did some groups answer more often? People who answered without saying their group could be of any group with room. Of all
# ways to divide them this takes the one with the smallest chi-square, and only a difference that is still there counts.
# The app sends one person after the other to a group. Here every way is weighed: `best[t + 1]` is the least that the groups
# so far add when they take t of these people, and each group is tried with every number that it has room for.
where_answered <- function(v, seen, know, unknown) {
  seen <- as.vector(seen); know <- as.vector(know)
  if (unknown > 0) {
    rate <- (sum(seen) + unknown) / sum(know); best <- c(0, rep(Inf, unknown)); ways <- list()
    for (i in seq_along(know)) {
      more <- 0:min(unknown, know[i] - seen[i]); cost <- (seen[i] + more - know[i] * rate)^2 / (know[i] * rate * (1 - rate))
      all <- vapply(0:unknown, function(t) { k <- more[more <= t]; w <- cost[k + 1] + best[t - k + 1]; c(min(w), k[which.min(w)]) }, numeric(2)); best <- all[1, ]; ways[[i]] <- all[2, ]
    }
    t <- unknown; for (i in rev(seq_along(know))) { k <- ways[[i]][t + 1]; seen[i] <- seen[i] + k; t <- t - k }
    T <- as.table(cbind(seen, know - seen)); w <- suppressWarnings(chisq.test(T, correct = FALSE)); stopifnot(all.equal(best[unknown + 1], w$statistic[[1]]))
    # The exact test of small groups is not shown to be least there, so nothing is said.
    if (any(w$expected < 1) || length(T) != 4 && mean(w$expected < 5) > .2) return(NULL)
  }
  found <- of_counts(as.table(cbind(seen, know - seen))); if (unknown > 0 && found$p >= .05) return(NULL)
  c(list(table = "asked_tests", row = v), found)
}

# The groups of a column beside numbers of people who were asked, or beside percentages of a population. The last one is a
# group that nobody of the file belongs to.
beside_known <- function(case, known, counted) {
  if (counted) { asked <- sum(known[[1]]); put(case, "asked_people", "asked", asked = asked, answered = nrow(D), rate_percent = 100 * nrow(D) / asked) }
  # Where everybody answered there is nothing to compare, so such a column takes no part.
  tests <- list(); silent <- 0
  for (v in names(known)) {
    know <- known[[v]]; x <- factor(D[[v]], names(know)); seen <- table(x); n <- sum(seen)
    for (l in names(know)) { w <- suppressWarnings(prop.test(seen[[l]], n, correct = FALSE)); put(case, "asked_groups", paste(v, l, sep = "|"), if (counted) c(asked = know[[l]], rate_percent = 100 * seen[[l]] / know[[l]]), n = seen[[l]], sample_percent = 100 * w$estimate[[1]],
      low_percent = 100 * w$conf.int[1], high_percent = 100 * w$conf.int[2], known_percent = 100 * know[[l]] / sum(know), gap_points = 100 * (w$estimate[[1]] - know[[l]] / sum(know))) }
    if (counted) { if (nrow(D) < sum(know)) { tests[[v]] <- where_answered(v, seen, know, nrow(D) - n); silent <- silent + is.null(tests[[v]]) }; next }
    w <- suppressWarnings(chisq.test(seen, p = know / sum(know))); p <- w$p.value; drawn <- NA
    if (any(w$expected < 1) || mean(w$expected < 5) > .2) { same_draws(77); p <- chisq.test(seen, p = know / sum(know), simulate.p.value = TRUE, B = 200000)$p.value; drawn <- by_chance(p, 200000) }
    tests[[v]] <- list(table = "asked_tests", row = v, p = p, drawn = drawn, cells = c(chi2 = w$statistic[[1]], df = length(know) - 1, cohen_w = sqrt(w$statistic[[1]] / n)))
  }
  put_chances(case, tests, silent)
}
# The same numbers as in compare.py.
known_of <- function(v, first, step, nobody) { l <- levels(D[[v]]); k <- setNames(first + step * (seq_along(l) - 1), l); if (s %% 2 == 1) c(k, nobody = nobody) else k }

# The filled copies of the app, written out again with its draws: ten rounds, each gap from all the other columns, an amount
# by a regression with drawn slopes and a group of two by a logistic one. Both have a small ridge, so that they always end.
filled_again <- function(d) {
  gap <- is.na(d); n <- nrow(d); todo <- names(d)[order(colSums(gap))]; todo <- todo[colSums(gap)[todo] > 0]; same_draws(20251225)
  one <- function(x) { x <- as.numeric(x); (x - mean(x)) / sqrt(mean((x - mean(x))^2)) }; near <- function(H, b) b + solve(chol(H), rnorm(length(b)))
  amount <- function(y, X, g) { seen <- X[!g, ]; H <- crossprod(seen) + diag(1e-6 * sum(!g), ncol(X)); b <- solve(H, crossprod(seen, y[!g])); size <- sqrt(sum((y[!g] - seen %*% b)^2) / rchisq(1, sum(!g) - ncol(X))); X[g, ] %*% near(H / size^2, b) + rnorm(sum(g)) * size }
  group <- function(y, X, g) {
    seen <- X[!g, ]; is <- y[!g] == levels(y)[2]; ridge <- c(1e-4, rep(1 / 6.25, ncol(X) - 1)); b <- numeric(ncol(X))
    repeat { e <- drop(plogis(seen %*% b)); H <- crossprod(seen, seen * e * (1 - e)) + diag(ridge); step <- drop(solve(H, crossprod(seen, is - e) - ridge * b)); b <- b + step / max(1, abs(step) / 2); if (max(abs(step)) < 1e-10) break }
    chance <- plogis(X[g, ] %*% near(H, b)); factor(levels(y)[1 + (runif(sum(g)) > 1 - chance)], levels(y))
  }
  lapply(1:max(200, ceiling(100 * mean(rowSums(gap) > 0))), function(i) {
    f <- d; for (j in todo) f[gap[, j], j] <- d[!gap[, j], j][sample.int(sum(!gap[, j]), sum(gap[, j]), TRUE)]
    for (round in 1:10) for (j in todo) { g <- gap[, j]; f[g, j] <- (if (is.factor(d[[j]])) group else amount)(f[[j]], cbind(1, vapply(f[setdiff(names(d), j)], one, numeric(n))), g) }
    f
  })
}

# What would change if the missing results were lower or higher? In each filled copy they are moved by the same amount, every
# regression is worked out again and mice combines them. The app moves the finished regressions instead. `terms` holds the
# column of each slope by the name that the app gives the slope, which is the group where the column has groups.
moved_answers <- function(case, d, copies, model, terms) {
  gap <- is.na(d$y); if (!any(gap)) return(invisible()); size <- sd(d$y, na.rm = TRUE); k <- length(terms); put(case, "missing_shift", "shift", people = sum(gap), sd = size)
  all <- lapply(copies, function(x) list(X = model.matrix(model, x), y = x$y, d = x)); everyone <- function(x) gap
  at <- function(by, who = everyone) {
    each <- vapply(all, function(x) { f <- lm.fit(x$X, x$y + by * size * who(x$d)); c(f$coefficients[-1], sum(f$residuals^2) / f$df.residual * diag(chol2inv(f$qr$qr[1:(k + 1), 1:(k + 1)]))[-1]) }, numeric(2 * k))
    do.call(rbind, lapply(1:k, function(i) { a <- mice::pool.scalar(each[i, ], each[i + k, ], n = nrow(d), k = k + 1); half <- qt(.975, a$df) * sqrt(a$t); data.frame(b = a$qbar, half = half, p = 2 * pt(-abs(a$qbar) / sqrt(a$t), a$df)) }))
  }
  amounts <- c(lower_1 = -1, lower_half = -.5, as_filled = 0, higher_half = .5, higher_1 = 1)
  for (name in names(amounts)) { a <- at(amounts[[name]]); for (i in 1:k) put(case, "missing_if", paste0(names(terms)[i], "|", name), shift = amounts[[name]] * size, b = a$b[i], ci_low = a$b[i] - a$half[i], ci_high = a$b[i] + a$half[i], p = a$p[i]) }
  # The first step of a twentieth of a standard deviation after which the verdict is another one, and the place inside it.
  turns <- function(i, who, whose) for (way in c("low", "high")) {
    over <- function(by) { a <- at(by, who)[i, ]; abs(a$b) - a$half }; verdict <- function(by) { a <- at(by, who)[i, ]; if (abs(a$b) > a$half) sign(a$b) else 0 }
    first <- verdict(0); steps <- (0:40) / 20 * if (way == "low") -1 else 1; turned <- 2; while (turned <= 41 && verdict(steps[turned]) == first) turned <- turned + 1; if (turned > 41) next
    place <- uniroot(over, sort(steps[turned - 1:0]), tol = 1e-10)$root; put(case, "missing_tips", paste0(names(terms)[i], whose), setNames(place * c(size, 1), paste0("turn_", way, c("", "_sd"))))
  }
  # For a group also where only its own missing people differ, and only those of the group that it is compared with.
  for (i in 1:k) { turns(i, everyone, ""); if (is.factor(d[[terms[i]]])) { turns(i, function(x) gap & x[[terms[i]]] == names(terms)[i], "|own"); turns(i, function(x) gap & x[[terms[i]]] == levels(d[[terms[i]]])[1], "|ref") } }
}
# The same regression with a group among the reasons.
grouped_answers <- function() {
  v <- c("y", "x1", "g2", "x2"); d <- D[v]; d <- droplevels(d[rowSums(!is.na(d)) > 0, ]); if (!anyNA(d)) return(invisible())
  moved_answers("missg", d, filled_again(d), ~ x1 + g2, c(x1 = "x1", bb = "g2"))
}

absent <- list(
  wleft = function() two_sides_of("wleft", is.na(D$cnt), c("x1", "y", "i1", "g3", "g2")),
  wlate = function() two_sides_of("wlate", D$time > sort(D$time)[ceiling(sum(!is.na(D$time)) / 2)], c("y", "i2", "g3", "b")),
  wask = function() beside_known("wask", list(g3 = known_of("g3", 340, 40, 30), g2 = known_of("g2", 700, 90, 50)), TRUE),
  wpop = function() beside_known("wpop", list(g3 = known_of("g3", 10, 5, 4)), FALSE),
  missg = grouped_answers)
