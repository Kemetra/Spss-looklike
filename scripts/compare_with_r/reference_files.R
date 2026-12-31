# Reference values for the made-up files of more_files.py. Usage: reference_files.R NAME WORK
#
# "By hand" means that the published rule is written out here once more, without a line of the app.
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(), value = TRUE))); file_name <- commandArgs(TRUE)[1]; work <- commandArgs(TRUE)[2]
source(file.path(here, "shared.R")); source(file.path(here, "reference_pairs.R")); suppressPackageStartupMessages({library(survival); library(nlme); library(psych)}); options(warn = -1)
D <- read.csv(file.path(work, paste0("d", file_name, ".csv")), na.strings = "", check.names = FALSE); kind <- sub("[0-9]+$", "", file_name); number <- as.integer(sub("^[a-z]+", "", file_name))

# psych::alpha is KR-20 when the answers are 0 and 1. A question that everybody has right stays one of the k questions;
# by itself psych takes it out, as SPSS does (`plain`). The two sides of the class and KR-21 are by hand.
of_test <- function(case, d, right) {
  X <- as.data.frame(Map(function(x, r) as.numeric(!is.na(x) & x == r), d, right)); n <- nrow(X); k <- ncol(X); total <- rowSums(X); a <- suppressMessages(psych::alpha(X, warnings = FALSE, check.keys = FALSE)); whole <- function(X) { v <- apply(X, 2, var); u <- a$total$raw_alpha; if (min(v) > 0 && ncol(X) == k) u else ncol(X) / (ncol(X) - 1) * (1 - sum(v) / var(rowSums(X))) }; m <- mean(total)
  low <- total <= sort(total)[max(1, round(.27 * n))]; high <- total >= sort(total, decreasing = TRUE)[max(1, round(.27 * n))]; side <- !any(low & high); share <- function(x, s) if (side) 100 * mean(x[s]) else NA
  kr <- whole(X); add(case, paste("test_scale/all_items", c("kr20", "ci_low", "ci_high"), sep = "/"), c(kr, 1 - (1 - kr) * qf(c(.975, .025), n - 1, (n - 1) * (k - 1))), c(a$total$raw_alpha, a$feldt$lower.ci[[1]], a$feldt$upper.ci[[1]])); put(case, "test_scale", "all_items", items = k, mean = m, mean_percent = 100 * m / k, sd = sd(total), min = min(total), max = max(total), kr21 = k / (k - 1) * (1 - m * (k - m) / (k * mean((total - m)^2))), sem = sd(total) * sqrt(1 - max(0, kr)))
  for (v in names(X)) { put(case, "test_items", v, right_percent = 100 * mean(X[[v]]), strong_percent = share(X[[v]], high), weak_percent = share(X[[v]], low), discrimination = (share(X[[v]], high) - share(X[[v]], low)) / 100, item_rest_r = if (sd(X[[v]]) > 0) a$item.stats[v, "r.drop"] else NA); add(case, paste("test_items", v, "kr20_if_deleted", sep = "/"), whole(X[names(X) != v]), a$alpha.drop[v, "raw_alpha"])
    at <- if (v == names(X)[1]) 0 else at; if (length(union(right[[match(v, names(X))]], na.omit(d[[v]]))) > 2) for (l in sort(unique(d[[v]]))) { x <- !is.na(d[[v]]) & d[[v]] == l; put(case, "test_answers", paste0("#", at), n = sum(x), chosen_percent = 100 * mean(x), strong_percent = share(x, high), weak_percent = share(x, low)); at <- at + 1 } }
}
test <- function() {
  right <- letters[1:4][((seq_along(D) - 1)^2 + number) %% 4 + 1]; try1("test", of_test("test", D[rowSums(!is.na(D)) > 0, ], right)); try1("testx", of_test("testx", D[complete.cases(D), ], right))
}

# By hand: counts, averages, ranks and the words for them. The last question of each axis is turned round.
items <- function() try1("items", {
  top <- if (number %% 3 == 0) 3 else 5; levels <- c(3, 5)[number %% 2 + 1]; T <- D; back <- c(4, 8, 12); T[back] <- top + 1 - D[back]
  word <- function(m) findInterval(m, 1 + seq_len(levels - 1) * (top - 1) / levels, left.open = TRUE) + 1; line <- function(table, row, x, rank) put("items", table, row, n = sum(!is.na(x)), mean = mean(x, na.rm = TRUE), sd = sd(x, na.rm = TRUE), weight = 100 * mean(x, na.rm = TRUE) / top, rank = rank, level = word(signif(mean(x, na.rm = TRUE), 12)))
  axes <- lapply(0:2, function(a) { X <- T[4 * a + 1:4]; ifelse(rowSums(!is.na(X)) >= 2, rowMeans(X, na.rm = TRUE), NA) }); A <- do.call(cbind, axes); axes[[4]] <- ifelse(rowSums(!is.na(A)) >= 2, rowMeans(A, na.rm = TRUE), NA)
  for (a in 0:2) { X <- T[4 * a + 1:4]; place <- rank(-signif(colMeans(X, na.rm = TRUE), 12), ties.method = "min"); for (q in 1:4) { name <- paste0(names(X)[q], if (q == 4) " (reversed)"); id <- paste0("@axis ", a + 1); line(paste0("item_scores", id), name, X[[q]], place[[q]]); x <- na.omit(D[[4 * a + q]]); for (o in 1:top) put("items", paste0("item_counts", id), name, setNames(c(sum(x == o), 100 * mean(x == o)), paste0(c("count|", "percent|"), o))) } }
  m <- vapply(axes, mean, 0, na.rm = TRUE); place <- rank(-signif(m[1:3], 12), ties.method = "min"); for (a in 1:4) line("axis_scores", c("axis 1", "axis 2", "axis 3", "all")[a], axes[[a]], if (a < 4) place[[a]] else NA)
})
signs <- function() try1("signs", {
  top <- if (number %% 3 == 0) 3 else 5; k <- 12; judged <- rowSums(!is.na(D)) >= 6; M <- as.matrix(D); run <- apply(M, 1, function(x) max(rle(as.numeric(x[!is.na(x)]))$lengths)); same <- judged & run >= 6
  whole <- complete.cases(D); far <- rep(FALSE, nrow(D)); if (sum(whole) > 60) far[whole] <- pchisq(mahalanobis(M[whole, ], colMeans(M[whole, ]), cov(M[whole, ])), k, lower.tail = FALSE) < .001
  mid <- (top + 1) / 2; step <- (top - 1) / 4; both <- rep(FALSE, nrow(D)); for (a in 0:2) { s <- rowMeans(M[, 4 * a + 1:3], na.rm = TRUE); r <- M[, 4 * a + 4]; hit <- (s >= mid + step - 1e-9 & r >= mid + step) | (s <= mid - step + 1e-9 & r <= mid - step); both <- both | (judged & !is.na(hit) & hit) }
  count <- function(row, x) put("signs", "sign_counts", row, n = sum(x), percent = 100 * sum(x) / sum(judged)); count("same_answer", same); count("against_itself", both); if (sum(whole) > 60) count("unusual", far); signs <- same + far + both; count("any_sign", signs > 0); count("two_signs", signs > 1)
  for (i in which(signs > 0)) put("signs", "signed_people", paste0("row", i + 1), signs = signs[[i]], longest = run[[i]], same = as.numeric(same[[i]]), against = as.numeric(both[[i]]), odd = if (sum(whole) > 60) as.numeric(far[[i]]) else NA)
})

# survival gives the strengths: every choice is a stratum with one event. Errors go by person, times people / (people - 1).
worths <- function(case, L, options, people, test) {
  k <- length(options); X <- contr.sum(k)[match(L$option, options), ]; m <- coxph(Surv(rep(1, nrow(L)), L$chosen) ~ X + strata(L$set) + cluster(L$person), ties = "breslow", control = coxph.control(eps = 1e-13, iter.max = 60)); V <- vcov(m) * people / (people - 1); K <- rbind(diag(k - 1), -1); b <- drop(K %*% coef(m)); se <- sqrt(diag(K %*% V %*% t(K))); h <- qt(.975, people - 1) * se
  for (i in 1:k) put(case, "worths", options[i], worth_percent = 100 * exp(b[i]) / sum(exp(b)), strength = b[i], se = se[i], ci_low = b[i] - h[i], ci_high = b[i] + h[i])
  if (test && people > k) { f <- sum(coef(m) * solve(V, coef(m))) * (people - k + 1) / ((k - 1) * (people - 1)); put(case, "prefer_test", "all_equal", f = f, df1 = k - 1, df2 = people - k + 1, p = pf(f, k - 1, people - k + 1, lower.tail = FALSE)) }
}
duels <- function(case, options, wins) { p <- c(); at <- combn(length(options), 2); at <- at[, apply(at, 2, function(i) wins[i[1], i[2]] + wins[i[2], i[1]] > 0), drop = FALSE]; for (j in seq_len(ncol(at))) { a <- wins[at[1, j], at[2, j]]; n <- a + wins[at[2, j], at[1, j]]; p[j] <- binom.test(a, n)$p.value; put(case, "prefer_pairs", paste(options[at[, j]], collapse = "|"), n = n, first_n = a, first_percent = 100 * a / n, p = p[j]) }; for (j in seq_along(p)) put(case, "prefer_pairs", paste(options[at[, j]], collapse = "|"), p_holm = p.adjust(p, "holm")[j]) }
ranks <- function(case, X) try1(case, {
  k <- ncol(X); X <- X[rowSums(!is.na(X)) > 0 & !apply(X, 1, function(x) anyDuplicated(na.omit(x)) > 0), ]; n <- nrow(X); wins <- matrix(0, k, k); L <- list(); set <- 0
  for (i in seq_len(n)) { left <- 1:k; for (o in order(X[i, ], na.last = NA)) { if (length(left) < 2) break; set <- set + 1; L[[set]] <- data.frame(person = i, set = set, option = colnames(X)[left], chosen = as.numeric(left == o)); left <- setdiff(left, o); wins[o, left] <- wins[o, left] + 1 } }
  for (o in 1:k) { x <- na.omit(X[, o]); first <- sum(apply(X, 1, which.min) == o); put(case, "rank_summary", colnames(X)[o], n = length(x), mean_rank = mean(x), sd = sd(x), first_n = first, first_percent = 100 * first / n) }
  if (!anyNA(X)) { w <- friedman.test(X); put(case, "prefer_test", "friedman", chi2 = w$statistic[[1]], df = w$parameter[[1]], p = w$p.value, w = w$statistic[[1]] / (n * (k - 1))) }
  duels(case, colnames(X), wins); worths(case, do.call(rbind, L), colnames(X), n, FALSE)
})
rank_files <- function() { ranks("rank", as.matrix(D)); ranks("ranklast", ncol(D) + 1 - as.matrix(D)) }
pair_files <- function() try1("pair", {
  d <- D[rowSums(!is.na(D)) > 0, ]; options <- intersect(c("bus", "car", "train", "walk", "bike"), unlist(strsplit(names(D), "_or_"))); k <- length(options); wins <- matrix(0, k, k); L <- list()
  for (q in names(d)) { two <- strsplit(q, "_or_")[[1]]; for (i in which(!is.na(d[[q]]))) { L[[length(L) + 1]] <- data.frame(person = i, set = length(L) + 1, option = two, chosen = as.numeric(two == d[i, q])); a <- match(d[i, q], options); b <- match(setdiff(two, d[i, q]), options); wins[a, b] <- wins[a, b] + 1 } }
  duels("pair", options, wins); worths("pair", do.call(rbind, L), options, nrow(d), TRUE)
})

# survival again: McFadden's conditional logit with errors by person.
offer <- function(D, parts) try1("offer", {
  d <- D; d$y <- as.numeric(d$chosen == "yes"); d$set <- paste(d$person, d$question); d <- d[ave(d$y, d$set, FUN = sum) == 1, ]; n <- length(unique(d$person)); d$none <- as.numeric(is.na(d$price)); X <- NULL; owner <- names_of <- c()
  for (p in parts) for (l in sort(unique(na.omit(d[[p]])))) { at <- !is.na(d[[p]]) & d[[p]] == l; put("offer", "offer_counts", paste(p, l, sep = "|"), shown = sum(at), chosen = sum(d$y[at]), percent = 100 * mean(d$y[at])); if (l != min(d[[p]], na.rm = TRUE)) { X <- cbind(X, as.numeric(at)); owner <- c(owner, p); names_of <- c(names_of, paste(p, l, sep = "|")) } }
  if (any(d$none == 1)) { X <- cbind(X, d$none); owner <- c(owner, "none"); names_of <- c(names_of, "none"); put("offer", "offer_counts", "none", shown = sum(d$none), chosen = sum(d$y[d$none == 1]), percent = 100 * mean(d$y[d$none == 1])) }
  fit <- function(w = rep(1, nrow(d))) coxph(Surv(rep(1, nrow(d)), d$y) ~ X + strata(d$set) + cluster(d$person), weights = w, subset = w > 0, ties = "breslow", control = coxph.control(eps = 1e-12, iter.max = 50)); m <- fit(); b <- unname(coef(m)); V <- vcov(m) * n / (n - 1); se <- unname(sqrt(diag(V)))
  for (j in seq_along(b)) { at <- paste0("choice_effects/", names_of[j], "/"); put("offer", "choice_effects", names_of[j], b = b[j], se = se[j], t = b[j] / se[j], ratio = exp(b[j])); add("offer", paste0(at, "p"), 2 * pt(-abs(b[j] / se[j]), n - 1), 2 * pnorm(-abs(b[j] / se[j]))); add("offer", paste0(at, c("ci_low", "ci_high")), exp(b[j] + c(-1, 1) * qt(.975, n - 1) * se[j]), exp(b[j] + c(-1, 1) * qnorm(.975) * se[j])) }
  weigh <- function(b) { r <- vapply(parts, function(p) diff(range(0, b[owner == p])), 0); 100 * r / sum(r) }; own <- weigh(b)
  # The app takes one step from the full answer for each drawn sample; here every sample is fitted to the end.
  same_draws(20261225); id <- match(d$person, unique(d$person)); draws <- vapply(1:2000, function(i) { times <- tabulate(sample.int(n, replace = TRUE), n); weigh(tryCatch(coxph.fit(X[times[id] > 0, , drop = FALSE], cbind(1, d$y)[times[id] > 0, ], as.integer(factor(d$set[times[id] > 0])), NULL, NULL, coxph.control(), times[id][times[id] > 0], "breslow", NULL)$coefficients, error = function(e) rep(NA, length(b)))) }, own)
  for (p in parts) { at <- which(owner == p); w <- sum(b[at] * solve(V[at, at], b[at])); q <- length(at); f <- w * (n - q) / (q * (n - 1)); put("offer", "choice_importance", p, importance = own[[p]], f = f, df1 = q, df2 = n - q); add("offer", paste0("choice_importance/", p, "/p"), pf(f, q, n - q, lower.tail = FALSE), pchisq(w, q, lower.tail = FALSE)); x <- draws[p, ]; q <- quantile(x, c(.025, .975), na.rm = TRUE, names = FALSE)
    for (e in 1:2) { near <- quantile(x, list(c(.011, .039), c(.961, .989))[[e]], na.rm = TRUE, names = FALSE); add("offer", paste("choice_importance", p, c("ci_low", "ci_high")[e], sep = "/"), q[e], within = diff(near)) } }
  score <- drop(X %*% b); chance <- exp(score) / ave(exp(score), d$set, FUN = sum); best <- chance > ave(chance, d$set, FUN = max) - 1e-9; sets <- length(unique(d$set)); size <- ave(d$y, d$set, FUN = length)
  put("offer", "choice_fit", "model", people = n, choices = sets, r2 = 1 - sum(log(chance[d$y == 1])) / sum(log(1 / size[d$y == 1])), hits = 100 * sum(d$y * best / ave(as.numeric(best), d$set, FUN = sum)) / sets, by_chance = 100 * sum(1 / size[d$y == 1]) / sets)
})

# The titles say what the options were. Written out as one row for each option they are such a file as well.
titles <- function() {
  all <- NULL; for (q in seq_along(D)) { options <- strsplit(names(D)[q], " | ", fixed = TRUE)[[1]]; of <- function(part) ifelse(grepl("=", options), sub(paste0(".*", part, " = ([^;]*).*"), "\\1", options), NA); for (i in which(!is.na(D[[q]]))) all <- rbind(all, data.frame(person = i, question = q, price = of("price"), speed = of("speed"), place = seq_along(options), chosen = ifelse(substr(options, 1, 1) == D[i, q], "yes", "no"))) }
  offer(all, c("price", "speed")); try1("offer", for (p in unique(all$place)) { x <- all$chosen[all$place == p] == "yes"; put("offer", "choice_places", paste0("place", p), shown = length(x), chosen = sum(x), percent = 100 * mean(x)) })
}

# The same question twice: mcnemar.test, and binom.test on those who changed. The interval of Bonett and Price (2012) by
# hand. What people wrote about is counted by looking for the words.
again <- function() {
  try1("twoq", { d <- D[complete.cases(D[1:2]), ]; T <- table(factor(d$before, c("no", "yes")), factor(d$after, c("no", "yes"))); n <- nrow(d); up <- T[1, 2]; down <- T[2, 1]
    for (l in c("no", "yes")) put("twoq", "crosstab", l, setNames(T[l, ], paste0("count|", colnames(T))), setNames(100 * T[l, ] / sum(T[l, ]), paste0("percent|", colnames(T))), n = sum(T[l, ])); put("twoq", "crosstab", "total", setNames(colSums(T), paste0("count|", colnames(T))), setNames(100 * colSums(T) / n, paste0("percent|", colnames(T))), n = n)
    of <- function(row, correct) { m <- mcnemar.test(T, correct = correct); put("twoq", "mcnemar", row, chi2 = m$statistic[[1]], df = m$parameter[[1]], p = m$p.value) }; of("mcnemar", FALSE); if (up + down > 25) of("mcnemar_corrected", TRUE); put("twoq", "mcnemar", "mcnemar_exact", p = binom.test(up, up + down)$p.value)
    # Every person is a step down, a step up or none; two people are added, one of each step. The spread of the steps gives the error.
    steps <- c(rep(1, down + 1), rep(-1, up + 1), rep(0, n - up - down)); far <- qnorm(.975) * spread_n(steps) / sqrt(n + 2)
    put("twoq", "share_change@yes", "before|after", first_percent = 100 * mean(d$before == "yes"), second_percent = 100 * mean(d$after == "yes"), diff_percent = 100 * (mean(d$before == "yes") - mean(d$after == "yes")), ci_low_percent = 100 * (mean(steps) - far), ci_high_percent = 100 * (mean(steps) + far)) })
  try1("said", { x <- D$remark[!is.na(D$remark) & D$remark != "I will write more"]; line <- function(row, its) put("said", "theme_counts@remark", row, n = sum(its), percent = 100 * mean(its)); for (w in c("late", "costly", "friendly")) line(w, grepl(w, x)); line("no_theme", !grepl("late|costly|friendly", x)); line("answers_read", !is.na(x)) })
}

# nlme::gls: one line before and one after, errors that remember the period before, restricted likelihood. The degrees
# of freedom (Satterthwaite) come from numDeriv on the same likelihood, written out with whole matrices.
period <- function() try1("period", {
  n <- c(16, 24, 30, 48, 60, 72, 100, 160)[number]; at <- floor(n * .55); w <- D$period; if (number %% 3 == 0) w <- 12 * (w %/% 100 - 2015) + w %% 100; t <- w - (at + 1); d <- data.frame(y = D$value, t = t, after = as.numeric(t >= 0), place = as.integer(w)); wave <- function(per, f) list(sin(2 * pi * (w - 1) / per), cos(2 * pi * (w - 1) / per))[f]
  S <- switch(number %% 3 + 1, c(wave(12, 1:2), wave(6, 1:2)), list(), c(wave(4, 1:2), wave(2, 2))); X <- d$X <- unname(do.call(cbind, c(list(1, d$t, d$after, d$after * d$t), S))); g <- gls(y ~ X - 1, d, correlation = corAR1(form = ~place), method = "REML", control = glsControl(tolerance = 1e-12, msTol = 1e-14, maxIter = 500, msMaxIter = 500))
  gap <- abs(outer(w, w, "-")); p <- ncol(X); cost <- function(v) { C <- exp(v[2]) * sign(v[1])^gap * abs(v[1])^gap; W <- solve(C); A <- t(X) %*% W %*% X; b <- solve(A, t(X) %*% W %*% d$y); e <- d$y - X %*% b; .5 * (determinant(C)$modulus + determinant(A)$modulus + sum(e * W %*% e)) }; size <- function(v, L) { C <- exp(v[2]) * sign(v[1])^gap * abs(v[1])^gap; sum(L * solve(t(X) %*% solve(C) %*% X, L)) }
  from <- c(coef(g$modelStruct$corStruct, unconstrained = FALSE)[[1]], 2 * log(g$sigma)); v <- optim(from, cost, control = list(reltol = 1e-15, maxit = 5000, parscale = c(.1, .1)))$par; H <- numDeriv::hessian(cost, v); C <- solve(t(X) %*% solve(exp(v[2]) * sign(v[1])^gap * abs(v[1])^gap) %*% X); b <- unname(coef(g))
  put("period", "trend_model", "model", before_n = sum(t < 0), after_n = sum(t >= 0), phi = from[1], see = g$sigma)
  line <- function(table, row, L) { s <- numDeriv::grad(size, v, L = L); V <- sum(L * vcov(g) %*% L); df <- min(max(2 * V^2 / sum(s * solve(H, s)), 1), nrow(X) - p); x <- sum(L * b); h <- qt(.975, df) * sqrt(V); put("period", table, row, b = x, se = sqrt(V), t = x / sqrt(V), df_real = df, p = 2 * pt(-abs(x / sqrt(V)), df), ci_low = x - h, ci_high = x + h) }
  L <- function(...) replace(numeric(p), c(...), 1); line("trend_coefficients", "slope_before", L(2)); line("trend_coefficients", "jump", L(3)); line("trend_coefficients", "slope_change", L(4)); line("trend_coefficients", "slope_after", L(2, 4)); end <- replace(numeric(p), 3:4, X[nrow(X), 3:4]); line("trend_gap", "last_period", end); put("period", "trend_gap", "last_period", with_change = sum(X[nrow(X), ] * b), without_change = sum((X[nrow(X), ] - end) * b))
  first <- X; first[, 3:4] <- 0; for (i in seq_len(nrow(X))) put("period", "trend_points", paste0("period", i), time = D$period[i], value = d$y[i], fitted = sum(X[i, ] * b), expected = if (t[i] >= 0) sum(first[i, ] * b) else NA)
})

# R's merge puts the two people of a family in one row. A family with nobody or with two people in one role stays out.
couple <- function() {
  one <- function(role) { d <- D[D$role == role, ]; d[!(d$family %in% d$family[duplicated(d$family)]), ] }; both <- merge(one("mother"), one("father"), by = "family", suffixes = c("a", "b"))
  # merge() sorts; the app keeps the order of the file, and the samples of the ICC are drawn from the rows in that order.
  both <- both[order(match(both$family, D$family[D$role %in% c("mother", "father")])), ]
  two <- function(v) { X <- both[paste0(v, c("a", "b"))]; X <- X[complete.cases(X), ]; names(X) <- paste0(v, c(" (mother)", " (father)")); X }
  try1("cpair", two_times("cpair", two("amount"))); try1("cwil", two_times_by_ranks("cwil", two("trust"))); try1("cicc", raters("cicc", two("amount"))); try1("clinks", links(both))
}
# nlme::gls holds both people of a pair in one model: one line for every person, errors that go together inside a pair, a spread
# for each role, restricted likelihood. The degrees of freedom of a difference (Satterthwaite) come from numDeriv on the same
# likelihood, written out here. What gls says by itself is 2n - 2q, which counts the two people of a pair as strangers.
links <- function(both) {
  asked <- c("trust", if (number > 3) "care"); xs <- c(outer(c("a", "b"), asked, function(s, v) paste0(v, s))); role <- c(a = " (mother)", b = " (father)"); named <- function(v) paste0(sub("[ab]$", "", v), role[sub(".*(?=[ab]$)", "", v, perl = TRUE)])
  d <- both[c("amounta", "amountb", xs)]; d <- d[complete.cases(d), ]; n <- nrow(d); q <- length(xs) + 1; X <- cbind(1, as.matrix(d[xs])); L <- data.frame(y = c(d$amounta, d$amountb), pair = rep(seq_len(n), 2), who = rep(c("a", "b"), each = n)); L$X <- unname(kronecker(diag(2), X))
  g <- gls(y ~ X - 1, L, correlation = corSymm(form = ~1 | pair), weights = varIdent(form = ~1 | who), method = "REML", control = glsControl(tolerance = 1e-12, msTol = 1e-14, maxIter = 500, msMaxIter = 500)); b <- unname(coef(g))
  # The parameters are the two spreads as logarithms and the correlation.
  together <- coef(g$modelStruct$corStruct, unconstrained = FALSE)[[1]]; wide <- g$sigma * coef(g$modelStruct$varStruct, unconstrained = FALSE, allCoef = TRUE)[c("a", "b")]; from <- c(log(wide), together)
  within <- function(v) { s <- exp(v[1:2]); outer(s, s) * matrix(c(1, v[3], v[3], 1), 2) }; Y <- as.matrix(d[1:2]); XX <- crossprod(X)
  cost <- function(v) { S <- within(v); W <- solve(S); A <- kronecker(W, XX); at <- solve(A, c(crossprod(X, Y %*% W))); E <- Y - X %*% matrix(at, ncol = 2); .5 * (n * log(det(S)) + determinant(A)$modulus[[1]] + sum((E %*% W) * E)) }
  v <- unname(optim(from, cost, control = list(reltol = 1e-15, maxit = 5000, parscale = c(.1, .1, .1)))$par)
  # The search stops where the height no longer changes, at eight digits of the parameters. Two steps of Newton settle the rest.
  for (i in 1:2) v <- v - drop(solve(numDeriv::hessian(cost, v), numDeriv::grad(cost, v)))
  H <- numDeriv::hessian(cost, v); size <- function(v, K) sum(K * drop(kronecker(within(v), solve(XX)) %*% K)); line <- function(...) { K <- numeric(2 * q); for (e in list(...)) K[e[[1]]] <- e[[2]]; K }
  test <- function(K, df = NULL) { V <- size(v, K); if (is.null(df)) { s <- numDeriv::grad(size, v, K = K); df <- 2 * V^2 / sum(s * solve(H, s)) }; x <- sum(K * b); h <- qt(.975, df) * sqrt(V); c(b = x, se = sqrt(V), t = x / sqrt(V), df = df, p = 2 * pt(-abs(x / sqrt(V)), df), ci_low = x - h, ci_high = x + h) }
  ps <- c(); rows <- c()
  for (whose in c("own", "other")) for (k in seq_along(asked)) {
    of <- 2 * k - 2 + if (whose == "own") 1:2 else 2:1; at <- c(1 + of[1], q + 1 + of[2]); for (i in 1:2) put("clinks", "pair_links", paste(whose, named(c("amounta", "amountb")[i]), named(xs[of[i]]), sep = "|"), test(line(c(at[i], 1)), n - q))
    r <- test(line(c(at[1], 1), c(at[2], -1))); row <- paste(whose, named(xs[of[1]]), named(xs[of[2]]), sep = "|"); names(r)[1] <- "diff"; put("clinks", "pair_differences", row, b_first = b[at[1]], b_second = b[at[2]], r[names(r) != "p"]); add("clinks", paste("pair_differences", row, "p", sep = "/"), r[["p"]], 2 * pt(-abs(r[["t"]]), 2 * (n - q))); ps <- c(ps, r[["p"]]); rows <- c(rows, row)
  }
  for (i in seq_along(rows)) put("clinks", "pair_differences", rows[i], p_holm = p.adjust(ps, "holm")[i])
  put("clinks", "pair_rest", paste(named(c("amounta", "amountb")), collapse = "|"), sd_first = exp(v[1]), sd_second = exp(v[2]), r = v[3])
  for (i in 1:2) { f <- summary(lm(d[[i]] ~ X[, -1])); put("clinks", "model_fit", named(names(d)[i]), r2 = f$r.squared, f = f$fstatistic[[1]], df1 = q - 1, df2 = n - q, p = pf(f$fstatistic[[1]], q - 1, n - q, lower.tail = FALSE)) }
}

# An axis made of axes in the covariance model. Its parts and their items are what the names of the questions say.
made <- function() {
  suppressPackageStartupMessages({library(lavaan)}); source(file.path(here, "reference_sem.R")); blocks <- split(names(D), toupper(substr(names(D), 1, 1))); parts <- setdiff(names(blocks), c("X", "Y")); direct <- if (number %% 2) "X"
  SEM_MODELS$cfah <<- list(blocks = blocks[parts], parts = list(H = parts), causes = list(), errors = list())
  SEM_MODELS$cfahw <<- list(blocks = blocks, parts = list(H = parts), causes = list(H = "X", Y = c("H", direct)), errors = list(), routes = list(c("X", "H", "Y")), none = if (is.null(direct)) list(c("X", "Y")))
  if (length(parts) > 2) try1("cfah", sem_whole("cfah")); try1("cfahw", sem_whole("cfahw")); if (number == 3) try1("cfahwb", sem_samples("cfahw"))
  source(file.path(here, "reference_everyone.R")); try1("kepth", kept_case("kepth", SEM_MODELS$cfahw))
}

switch(kind, made = made(), couple = couple(), test = test(), scale = {items(); signs()}, rank = rank_files(), pair = pair_files(), offer = offer(D, c("price", "speed", "seal")), title = titles(), period = period(), again = again(), order = {suppressPackageStartupMessages(library(lavaan)); source(file.path(here, "reference_ordered.R")); for (case in names(ORDERED_WAYS)) try1(case, ordered(case))})
finish(work)
