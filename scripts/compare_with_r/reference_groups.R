# Reference values for hidden groups, clusters, theories and recipes. Read by reference.R after reference_more.R.

# cluster::agnes gives Ward's tree and cluster::silhouette the fit; kmeans() of R itself finishes, as in the app.
split_people <- function(Z, k) { first <- cutree(as.hclust(cluster::agnes(Z, method = "ward")), k); kmeans(Z, apply(Z, 2, function(x) tapply(x, first, mean)), iter.max = 100)$cluster }
fit_of <- function(Z, g) cluster::silhouette(g, dist(Z))[, "sil_width"]
more_clusters <- function() {
  d <- cc("x1", "x2", "y"); d <- d[order(d$x1, d$x2, d$y), ]; n <- nrow(d); Z <- unit(d); tries <- 2:min(8, n %/% 10); found <- lapply(tries, function(k) split_people(Z, k)); fit <- vapply(found, function(g) mean(fit_of(Z, g)), 0)
  for (i in seq_along(tries)) put("clu", "cluster_counts", paste0("k", tries[i]), silhouette = fit[i])
  k <- tries[which.max(fit)]; g <- found[[which.max(fit)]]; g <- match(g, order(-tabulate(g, k))); s <- fit_of(Z, g); put("clu", "cluster_check", "real_groups", silhouette = max(fit))
  for (j in 1:k) put("clu", "cluster_sizes", paste0("cluster", j), n = sum(g == j), percent = 100 * mean(g == j), silhouette = mean(s[g == j]))
  for (v in names(d)) { put("clu", "cluster_means", v, all_people = mean(d[[v]]), sd = sd(d[[v]])); for (j in 1:k) put("clu", "cluster_means", v, setNames(mean(d[g == j, v]), paste0("cluster", j))) }
  if (n > 160) return()
  # Clouds without groups: normal curves with the same relationships, bent to the shape of each column. The app draws a
  # smooth curve with one top through a column; here it is the column itself, smoothed a little. So the two agree on
  # average and not in every digit, and the room for that is in `within`.
  set.seed(1); R <- chol(cor(apply(d, 2, function(x) qnorm((rank(x) - .5) / n)))); soft <- vapply(d, bw.nrd0, 0) / 2; shaped <- function(z) sapply(1:3, function(j) quantile(d[[j]], pnorm(z[, j]), type = 8, names = FALSE) + rnorm(n, 0, soft[[j]]))
  of_cloud <- vapply(1:200, function(i) { C <- unit(shaped(matrix(rnorm(3 * n), n) %*% R)); max(vapply(tries, function(k) mean(fit_of(C, split_people(C, k))), 0)) }, 0)
  p <- (1 + sum(of_cloud >= max(fit))) / 201; add("clu", "cluster_check/real_groups/cloud_silhouette", mean(of_cloud), within = 4 * sd(of_cloud) * sqrt(1 / 99 + 1 / 200) + .01); put("clu", "cluster_check", "real_groups", clouds = 99)
  # The error of a quantile: the share of clouds below it is off by chance, and the clouds around it say how much that is.
  off <- 4 * sqrt(.95 * .05 * (1 / 99 + 1 / 200)); add("clu", "cluster_check/real_groups/cloud_high", quantile(of_cloud, .95)[[1]], within = max(abs(quantile(of_cloud, c(max(0, .95 - off), min(1, .95 + off))) - quantile(of_cloud, .95))) + .01); add("clu", "cluster_check/real_groups/p", p, within = 4 * sqrt(p * (1 - p) * (1 / 99 + 1 / 200)) + .05)
  # Jaccard: which part of a group comes together again when people are drawn again?
  centre <- function(X, g) apply(X, 2, function(x) tapply(x, factor(g, 1:k), mean)); near <- function(C) apply(Z, 1, function(z) which.min(colSums((t(C) - z)^2))); here <- near(centre(Z, g))
  kept <- t(vapply(1:200, function(i) { X <- Z[sample.int(n, n, TRUE), ]; there <- near(centre(X, split_people(X, k))); vapply(1:k, function(a) max(vapply(1:k, function(b) sum(here == a & there == b) / sum(here == a | there == b), 0)), 0) }, numeric(k)))
  for (j in 1:k) add("clu", paste0("cluster_sizes/cluster", j, "/kept_percent"), 100 * mean(kept[, j]), within = 400 * sd(kept[, j]) * sqrt(1 / 50 + 1 / 200) + 1)
}

# mclust: model EEI, one spread for each column in all groups. The best of 240 starts counts. Starts around people
# drawn at random find small groups that kmeans() never offers.
around_people <- function(X, k) { s <- apply(X, 2, sd); C <- X[sample.int(nrow(X), k), , drop = FALSE]; near <- vapply(seq_len(k), function(j) exp(-colSums(((t(X) - C[j, ]) / s)^2) / 2), numeric(nrow(X))) + 1e-12; near / rowSums(near) }
best_mixture <- function(X, k) { set.seed(1); starts <- c(list(mclust::hclass(mclust::hc(data = X, modelName = "VVV"), k)), lapply(1:100, function(i) kmeans(X, X[sample.int(nrow(X), k), ], iter.max = 1 + i %% 3)$cluster), lapply(1:40, function(i) sample.int(k, nrow(X), TRUE))); starts <- c(lapply(Filter(function(g) length(unique(g)) == k, starts), mclust::unmap), lapply(1:100, function(i) around_people(X, k))); fits <- lapply(starts, function(z) tryCatch(mclust::me(data = X, modelName = "EEI", z = z, control = mclust::emControl(tol = c(1e-13, 1e-13), itmax = 20000)), error = function(e) NULL)); fits <- Filter(function(f) !is.null(f) && is.finite(f$loglik) && min(f$parameters$pro) * nrow(X) >= 1, fits); f <- fits[[which.max(vapply(fits, `[[`, 0, "loglik"))]]
  # Where groups overlap the likelihood stops moving in its last digit while the shares still do. These are steps without that check.
  mclust::me(data = X, modelName = "EEI", z = f$z, control = mclust::emControl(tol = c(0, 0), itmax = 20000)) }
more_profiles <- function() {
  suppressPackageStartupMessages(library(mclust))
  v <- c("x1", "x2", "x3"); keep <- complete.cases(D[v]); d <- D[keep, v]; other <- D[keep, c("g2", "y")]; n <- nrow(d); if (n < 50) return(); X <- as.matrix(d); most <- max(2, min(6, n %/% 25)); logs <- c()
  lines <- function(k, l, P) { q <- (k - 1) + 3 * k + 3; put("prof", "profile_fit", paste0("groups", k), loglik = l, parameters = q, aic = 2 * q - 2 * l, bic = q * log(n) - 2 * l, sabic = q * log((n + 2) / 24) - 2 * l); if (k > 1) put("prof", "profile_fit", paste0("groups", k), entropy = 1 - sum(-P * log(pmax(P, 1e-300))) / (n * log(k)), smallest = (few <- min(tabulate(max.col(P), k))), smallest_percent = 100 * few / n) else put("prof", "profile_fit", "groups1", smallest_percent = 100) }
  lines(1, sum(vapply(v, function(j) sum(dnorm(d[[j]], mean(d[[j]]), sqrt(mean((d[[j]] - mean(d[[j]]))^2)), log = TRUE)), 0))); f <- best_mixture(X, 2); lines(2, f$loglik, f$z); if (most > 2) { h <- best_mixture(X, 3); lines(3, h$loglik, h$z) }
  o <- order(-f$parameters$pro); P <- f$z[, o]; own <- max.col(P)
  for (g in 1:2) { put("prof", "profile_sizes", paste0("group", g), n = sum(own == g), percent = 100 * mean(own == g), estimated_percent = 100 * f$parameters$pro[o][g], certainty = 100 * mean(P[own == g, g])); for (j in v) put("prof", "profile_means", j, setNames(f$parameters$mean[j, o[g]], paste0("group", g))); for (j in v) put("prof", "profile_z", j, setNames((f$parameters$mean[j, o[g]] - mean(d[[j]])) / sd(d[[j]]), paste0("group", g))) }
  put("prof", "profile_test", "one_fewer", samples = 99, chi2 = 2 * (f$loglik - sum(vapply(v, function(j) sum(dnorm(d[[j]], mean(d[[j]]), sqrt(mean((d[[j]] - mean(d[[j]]))^2)), log = TRUE)), 0))))
  # Bolck, Croon and Hagenaars with Vermunt's errors, by hand: people count for the groups they were not put in as well.
  put_apart <- function(y) { there <- !is.na(y); y <- y[there]; Q <- P[there, ]; a <- outer(max.col(Q), 1:2, "=="); W <- a %*% solve(crossprod(Q, a) / colSums(Q)); m <- colSums(W * y) / colSums(W); E <- sweep(W * outer(y, m, "-"), 2, colSums(W), "/"); V <- crossprod(E); gap <- m[2] - m[1]; list(m = m, se = sqrt(diag(V)), chi2 = gap^2 / (V[1, 1] + V[2, 2] - 2 * V[1, 2])) }
  a <- put_apart(as.numeric(other$g2 == "bb")); b <- put_apart(other$y); p <- pchisq(c(a$chi2, b$chi2), 1, lower.tail = FALSE); for (g in 1:2) { put("prof", "profile_shares", "bb", setNames(100 * a$m[g], paste0("group", g))); put("prof", "profile_others", "y|mean", setNames(b$m[g], paste0("group", g))); put("prof", "profile_others", "y|se", setNames(b$se[g], paste0("group", g))) }
  put("prof", "profile_differences", "g2", chi2 = a$chi2, df = 1, p = p[1], p_holm = p.adjust(p, "holm")[1]); put("prof", "profile_differences", "y", chi2 = b$chi2, df = 1, p = p[2], p_holm = p.adjust(p, "holm")[2])
  # mclust searches once for each cloud and for the file, and can miss the best groups. Here every cloud has 20 starts.
  set.seed(2); w <- utils::capture.output(once <- mclust::mclustBootstrapLRT(X, modelName = "EEI", nboot = 199, maxG = 1, verbose = FALSE)$p.value[1]); middle <- colMeans(X); wide <- sqrt(colMeans(sweep(X, 2, middle)^2)); one <- function(Y) sum(apply(Y, 2, function(x) sum(dnorm(x, mean(x), sqrt(mean((x - mean(x))^2)), log = TRUE))))
  gain <- function(Y) { best <- vapply(1:20, function(i) { g <- if (i %% 2) kmeans(Y, Y[sample.int(n, 2), ], iter.max = 1 + i %% 3)$cluster else sample.int(2, n, TRUE); if (length(unique(g)) < 2) -Inf else tryCatch(max(me(Y, "EEI", unmap(g, 1:2))$loglik, -Inf, na.rm = TRUE), error = function(e) -Inf) }, 0); 2 * (max(best) - one(Y)) }
  clouds <- vapply(1:199, function(i) gain(vapply(1:3, function(j) rnorm(n, middle[j], wide[j]), numeric(n))), 0); q <- (1 + sum(clouds >= 2 * (f$loglik - one(X)))) / 200; add("prof", "profile_test/one_fewer/p", q, once, within = 4 * sqrt(q * (1 - q) * (1 / 99 + 1 / 199)) + .04)
}

# poLCA for questions with a few answers.
more_classes <- function() {
  d <- cc(I); n <- nrow(d); if (n < 50) return(); d <- as.data.frame(lapply(d, function(x) match(x, sort(unique(x))))); set.seed(3); f <- as.formula(paste0("cbind(", paste(I, collapse = ","), ")~1")); fit <- function(k) poLCA::poLCA(f, d, nclass = k, nrep = if (k == 1) 1 else 40, maxiter = 50000, tol = 1e-13, verbose = FALSE)
  for (k in 1:2) { m <- fit(k); q <- m$npar; l <- m$llik; put("lca", "profile_fit", paste0("groups", k), loglik = l, parameters = q, aic = 2 * q - 2 * l, bic = q * log(n) - 2 * l) }
  o <- order(-m$P); for (g in 1:2) { put("lca", "profile_sizes", paste0("group", g), estimated_percent = 100 * m$P[o][g], n = sum(m$predclass == o[g])); s <- 0; for (v in I) for (a in seq_len(ncol(m$probs[[v]]))) { put("lca", "profile_answers", paste0("#", s), setNames(100 * m$probs[[v]][o[g], a], paste0("group", g))); s <- s + 1 } }
}

# How much of N(m, V) a theory holds: the density of its equalities E x = 0 and the volume of its inequalities R x > 0
# given these. mvtnorm works both out exactly for the two or three parts that a theory has here.
held <- function(h, m, V) {
  density <- 1; row <- function(x) if (is.null(x)) NULL else rbind(x)
  if (length(h$E)) { e <- drop(h$E %*% m); S <- h$E %*% V %*% t(h$E); density <- mvtnorm::dmvnorm(-e, sigma = S); g <- V %*% t(h$E) %*% solve(S); m <- drop(m - g %*% e); V <- V - g %*% h$E %*% V }
  if (!length(h$R)) return(density)
  S <- h$R %*% V %*% t(h$R); density * mvtnorm::pmvnorm(lower = rep(0, nrow(h$R)), mean = drop(h$R %*% m), sigma = S, algorithm = mvtnorm::TVPACK(1e-12))[1]
}
# Two theories and what neither allows, as Bayes factors against no theory at all. An equality has no volume.
weigh <- function(theories, m, V, prior) {
  both <- list(R = unique(rbind(theories[[1]]$R, theories[[2]]$R))); open <- vapply(theories, function(h) is.null(h$E), NA)
  side <- function(m, V) { x <- vapply(theories, held, 0, m, V); c(x, 1 - sum(x[open]) + if (all(open)) held(both, m, V) else 0) }
  f <- side(m, V); k <- side(0 * m, prior); cbind(chance = 100 * f / k / sum(f / k), fit = f, complexity = k, bf_u = f / k)
}
# bain draws at random. Its draws lean to one side when two parts of a theory move together (it says .080 where the
# exact volume is .085, and .846 where it is .784), so its own numbers stand beside the exact ones. Another theory than
# the one that was asked for would be further away than the .07 that is allowed here.
told <- function(case, x, ...) {
  set.seed(1); f <- bain::bain(...)$fit; k <- match(c("H1", "H2", "Hc"), rownames(f)); own <- cbind(chance = 100 * f$PMPc[k], fit = f$Fit[k], complexity = f$Com[k], bf_u = f$BF.u[k])
  size <- c("fit", "complexity"); if (any(abs(own[, size] - x[, size]) > .07 * pmax(1, x[, size]))) stop("the volumes are not those of bain")
  for (i in 1:3) for (j in colnames(x)) add(case, paste("theory_support", c("theory1", "theory2", "neither")[i], j, sep = "/"), x[i, j], own[i, j])
}
# How much more one theory says than the other, and the same with a part of the people that is one, two and three times as large for the prior.
rather <- function(case, theories, m, V, share, parts) {
  x <- weigh(theories, m, V, V * share / parts); put(case, "theory_ratio", "ratio", first = x[[1, "bf_u"]] / x[[2, "bf_u"]], second = x[[2, "bf_u"]] / x[[1, "bf_u"]]); if (all(vapply(theories, function(h) is.null(h$E), NA))) return(x)
  for (times in 1:3) { wide <- sqrt(pmax(share / (times * parts), 1)); w <- weigh(theories, m, V, V * tcrossprod(rep_len(wide, length(m)))); put(case, "theory_prior", paste0("fraction", times), first = w[[1, "bf_u"]] / w[[2, "bf_u"]], setNames(w[, "chance"], c("theory1", "theory2", "neither"))) }
  x
}
more_theories <- list(theg = function() {
  d <- cc("y", "g3"); n <- table(d$g3); m <- tapply(d$y, d$g3, mean); v <- tapply(d$y, d$g3, var); for (g in names(n)) put("theg", "group_stats", g, n = n[[g]], mean = m[[g]], sd = sqrt(v[[g]]), se = sqrt(v[[g]] / n[[g]]))
  part <- function(...) { x <- numeric(length(n)); at <- c(...); x[match(names(at), names(n))] <- at; x }; k <- length(n)
  # Two independent parts in the two theories, shared by the groups.
  x <- rather("theg", list(list(R = rbind(part(kb = 1, ka = -1))), list(E = rbind(part(ka = 1, kb = -1)), R = rbind(part(kb = 1, kc = -1)))), as.numeric(m), diag(as.numeric(v / n)), as.numeric(n) * k, 2)
  told("theg", x, setNames(as.numeric(m), names(m)), "kb > ka; ka = kb > kc", n = as.numeric(n), Sigma = lapply(names(n), function(g) matrix(v[[g]] / n[[g]])), group_parameters = 1, joint_parameters = 0)
}, theo = function() {
  o <- theory_shares("theo"); x <- rather("theo", list(list(R = rbind(c(1, -1, 0), c(0, 1, 0))), list(E = rbind(c(1, 0, 0)), R = rbind(c(0, 1, 0)))), o$b, o$V, o$n, 2)
  told("theo", x, o$b, "x1 > x2 > 0; x1 = 0 & x2 > 0", n = o$n, Sigma = o$V, group_parameters = 0, joint_parameters = 3)
}, thea = function() {
  o <- theory_shares("thea"); x <- rather("thea", list(list(R = rbind(c(1, 0, 0), c(0, 1, 0))), list(R = rbind(c(0, 1, 0), c(0, 0, 1)))), o$b, o$V, o$n, 3)
  told("thea", x, o$b, "x1 > 0 & x2 > 0; x2 > 0 & x3 > 0", n = o$n, Sigma = o$V, group_parameters = 0, joint_parameters = 3)
})
# Jones and Waller (2015): the errors of standardised coefficients. What stays unexplained gets the degrees of freedom
# of the regression; bain::seBeta divides by the number of people.
theory_shares <- function(case) {
  d <- cc("y", "x1", "x2", "x3"); X <- as.matrix(d[-1]); n <- nrow(d); b <- coef(lm(scale(y) ~ scale(X), d))[-1]; names(b) <- colnames(X); one <- bain::seBeta(d[-1], d$y, Nobs = n, estimator = "Normal")
  left <- 1 - summary(lm(y ~ X, d))$r.squared; left <- c(left, left * (n - 1) / (n - 4)); R <- cor(X); r <- drop(cor(X, d$y)); V <- lapply(left, function(e) (e * solve(R) + tcrossprod(b) * (R^2 / 2 + .5 - outer(r^2, r^2, "+") / 2 - 2 * e)) / n)
  add(case, paste("theory_factors", names(b), "beta", sep = "/"), b, one$CIs$estimate); add(case, paste("theory_factors", names(b), "se", sep = "/"), sqrt(diag(V[[2]])), one$SEs); if (max(abs(sqrt(diag(V[[1]])) / one$SEs - 1)) > .02) stop("the formula for the errors is not that of bain")
  for (v in names(b)) put_low_high(case, "theory_factors", v, b[[v]] + c(-1, 1) * qnorm(.975) * sqrt(V[[2]][v, v])); list(b = b, V = V[[2]], n = n)
}

# By hand: every possible recipe is tried, and every set of them from small to large.
more_recipes <- function() {
  d <- cc("y", "x1", "x2", "g2"); level <- function(x, m) { s <- plogis(qlogis(.95) * ifelse(x > m[2], (x - m[2]) / (m[3] - m[2]), (x - m[2]) / (m[2] - m[1]))); ifelse(abs(s - .5) < 1e-9, .501, s) }
  sets <- list(x1 = c(-1, .03, 1), x2 = c(-1, .03, 1), y = c(8, 10.5, 13)); for (v in names(sets)) { x <- level(d[[v]], sets[[v]]); put("rec", "recipe_sets", v, setNames(sets[[v]], c("mark_out", "mark_middle", "mark_in")), inside_n = sum(x > .5), outside_n = sum(x < .5)) }; put("rec", "recipe_sets", "g2|bb", inside_n = sum(d$g2 == "bb"), outside_n = sum(d$g2 != "bb"))
  X <- cbind(x1 = level(d$x1, c(-1, .03, 1)), x2 = level(d$x2, c(-1, .03, 1)), g2 = as.numeric(d$g2 == "bb")); y <- level(d$y, c(8, 10.5, 13)); n <- nrow(d); s <- function(v) sum(v)
  for (j in 1:3) for (no in 0:1) { x <- if (no) 1 - X[, j] else X[, j]; put("rec", "recipe_needed", paste0(if (no) "~", colnames(X)[j]), consistency = s(pmin(x, y)) / s(y), coverage = s(pmin(x, y)) / s(x), ron = s(1 - x) / s(1 - pmin(x, y))) }
  named <- function(t) paste0(ifelse(t[t != 9] == 1, "", "~"), colnames(X)[t != 9], collapse = "|")
  belongs <- function(t) apply(vapply(which(t != 9), function(j) if (t[j] == 1) X[, j] else 1 - X[, j], numeric(n)), 1, min); fit <- function(m) { both <- s(pmin(m, y)); torn <- s(pmin(m, y, 1 - y)); c(consistency = both / s(m), pri = (both - torn) / (s(m) - torn), coverage = both / s(y)) }
  full <- as.matrix(expand.grid(0:1, 0:1, 0:1))[, 3:1]; dimnames(full) <- NULL; own <- apply(X > .5, 1, function(r) which(colSums(t(full) == r) == 3)); people <- tabulate(own, 8); seen <- which(people > 0); F <- lapply(seen, function(r) fit(belongs(full[r, ]))); good <- vapply(F, function(f) f[[1]] >= .7 && f[[2]] >= .5, NA); by <- order(!good, -people[seen], -vapply(F, `[[`, 0, 1))
  for (i in seq_along(by)) put("rec", "recipe_rows", named(full[seen[by[i]], ]), n = people[seen[by[i]]], consistency = F[[by[i]]][[1]], pri = F[[by[i]]][[2]], leads = as.numeric(good[by[i]])); if (!any(good) || all(good)) return()
  every <- as.matrix(expand.grid(c(0, 1, 9), c(0, 1, 9), c(0, 1, 9))); every <- every[rowSums(every == 9) < 3, ]; holds <- function(t) which(apply(full, 1, function(r) all(t == 9 | t == r))); on <- seen[good]; free <- setdiff(1:8, seen)
  shortest <- function(free) { fine <- Filter(function(t) all(holds(t) %in% c(on, free)) && any(holds(t) %in% on), split(every, row(every))); prime <- Filter(function(t) !any(vapply(fine, function(o) !identical(o, t) && all(holds(t) %in% holds(o)), NA)), fine)
    for (k in seq_along(prime)) { sets <- combn(length(prime), k, simplify = FALSE); ok <- Filter(function(i) all(on %in% unlist(lapply(prime[i], holds))), sets); if (length(ok)) { size <- vapply(ok, function(i) fit(do.call(pmax, lapply(prime[i], belongs)))[["coverage"]], 0); return(prime[ok[[which.max(signif(size, 9))]]]) } } }
  # x1 and x2 are expected to help. Where a long recipe needs one of them to be absent and the short one does not, the
  # rows that nobody has are taken to lead to the result as well (Ragin, 2008).
  long <- shortest(integer()); short <- shortest(free); easy <- unlist(lapply(long, function(a) lapply(short, function(b) if (all(holds(a) %in% holds(b))) { a[a == 0 & b == 9 & 1:3 < 3] <- 9; intersect(holds(a), free) })))
  middle <- shortest(unique(easy)); for (kind in c("short", "long")) { terms <- if (kind == "short") short else long; for (i in seq_along(terms)) put("rec", paste0("recipe_", kind), named(terms[[i]]), fit(belongs(terms[[i]]))) }
  M <- lapply(middle, belongs); all <- do.call(pmax, M)
  for (i in seq_along(M)) { rest <- if (length(M) > 1) do.call(pmax, M[-i]) else 0 * y; f <- fit(M[[i]]); put("rec", "recipes", named(middle[[i]]), f, unique_coverage = (s(pmin(all, y)) - s(pmin(rest, y))) / s(y), n = sum(M[[i]] > .5)) }
  # The recipes stand in the order of how much of the result they cover. A part is at the core when a short recipe inside this one needs it too (Fiss, 2011).
  by <- order(-vapply(M, function(m) fit(m)[["coverage"]], 0)); for (i in seq_along(by)) { t <- middle[[by[i]]]; core <- 1:3 %in% unlist(lapply(Filter(function(b) all(holds(t) %in% holds(b)), short), function(b) which(b != 9))); put("rec", "recipe_parts", paste0("recipe", i), setNames(ifelse(t == 9, NA, ifelse(t == 1, 1, -1) * (1 + core)), colnames(X))) }
  put("rec", "recipe_total", "together", fit(all), n = sum(all > .5))
  rows <- lapply(seen, function(r) belongs(full[r, ])); reached <- function(y) { ok <- vapply(rows, function(m) { both <- s(pmin(m, y)); torn <- s(pmin(m, y, 1 - y)); both / s(m) >= .7 && (both - torn) / (s(m) - torn) >= .5 }, NA); if (any(ok)) s(pmin(do.call(pmax, rows[ok]), y)) / s(y) else 0 }
  same_draws(20261225); real <- reached(y); chance <- vapply(1:999, function(i) reached(y[sample.int(n)]), 0); put("rec", "recipe_chance", "real_rows", coverage = real, chance_mean = mean(chance), chance_high = quantile(chance, .95, names = FALSE), p = (1 + sum(chance >= real - 1e-12)) / 1000)
}
