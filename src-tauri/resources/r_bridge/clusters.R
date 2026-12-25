# Thesis Studio: groups of people with alike answers (cluster analysis). Read by analyze_data.R.
#
# Ward's method gives the first centres and k-means finishes. Any such method always finds groups, so
# the result is set beside what the same method finds in one cloud of people without groups, and
# beside what it finds when other people are drawn from the sample.

CLUSTER_SEED <- 20261225L
MOST_CLUSTERS <- 8L
MOST_PEOPLE <- 3000L
CHECKED_PEOPLE <- 600L
CLOUDS <- 99L
REDRAWS <- 50L
FEW_VALUES <- 11L

clusters <- function(data) {
  vars <- opts$variables
  data <- complete_rows(data[vars])
  n <- nrow(data)
  if (n > MOST_PEOPLE) fail("too_many_people", MOST_PEOPLE)
  if (n < 20L) fail("too_few_rows")
  for (v in vars) if (is_constant(data[[v]])) fail("constant_column", v)
  # Equal rows in every order of the file give the same groups when the rows are sorted first.
  X <- as.matrix(data)
  X <- X[do.call(order, as.data.frame(X)), , drop = FALSE]
  if (nrow(unique(X)) < 10L) fail("too_few_kinds")
  Z <- scale(X)
  set.seed(CLUSTER_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  asked <- if (is.null(opts$count)) NULL else as.integer(opts$count)
  tries <- seq(2L, min(MOST_CLUSTERS, n %/% 10L))
  if (!is.null(asked)) tries <- sort(unique(c(tries, asked)))
  found <- cluster_all(Z, tries)
  k <- if (is.null(asked)) tries[[which.max(signif(found$silhouette, 10L))]] else asked
  for (i in seq_along(tries)) put("cluster_counts", paste0("k", tries[[i]]), silhouette = found$silhouette[[i]])
  note(if (is.null(asked)) "clusters_suggested" else "clusters_asked", k)
  own <- found$groups[[match(k, tries)]]
  order_by <- order(-tabulate(own, k), seq_len(k))
  own <- match(own, order_by)
  each <- silhouettes(as.matrix(dist(Z)), own, k)

  # With many people, a part of them is enough for the two checks.
  part <- if (n > CHECKED_PEOPLE) sort(sample.int(n, CHECKED_PEOPLE)) else seq_len(n)
  if (length(part) < n) note("checked_part", length(part))
  base <- if (length(part) < n) cluster_all(Z[part, , drop = FALSE], tries) else found
  score <- function(f) if (is.null(asked)) max(f$silhouette) else f$silhouette[[match(k, tries)]]
  clouds <- vapply(seq_len(CLOUDS), function(i) score(cluster_all(one_cloud(X, length(part)), tries)), 0)
  # Not one-sided by accident: more separation than a cloud gives is the only sign of groups.
  put("cluster_check", "real_groups", silhouette = score(base), cloud_silhouette = mean(clouds), cloud_high = quantile(clouds, 0.95, names = FALSE),
    p = (1 + sum(clouds >= score(base) - 1e-12)) / (CLOUDS + 1), clouds = CLOUDS)

  centres <- cluster_centres(Z, own, k)
  kept <- matrix(NA_real_, REDRAWS, k)
  here <- nearest(Z[part, , drop = FALSE], centres)
  for (b in seq_len(REDRAWS)) {
    draw <- Z[part[sample.int(length(part), replace = TRUE)], , drop = FALSE]
    again <- cluster_one(draw, k)
    if (is.null(again)) next
    there <- nearest(Z[part, , drop = FALSE], cluster_centres(draw, again, k))
    both <- table(factor(here, seq_len(k)), factor(there, seq_len(k)))
    either <- outer(tabulate(here, k), tabulate(there, k), "+") - both
    kept[b, ] <- apply(both / pmax(either, 1), 1L, max)
  }
  for (g in seq_len(k)) {
    put("cluster_sizes", paste0("cluster", g), n = sum(own == g), percent = 100 * mean(own == g), silhouette = mean(each[own == g]), kept_percent = 100 * mean(kept[, g], na.rm = TRUE))
  }
  for (j in seq_along(vars)) {
    # The rows were sorted, and so were the groups.
    cells <- as.list(as.numeric(tapply(X[, j], factor(own, seq_len(k)), mean)))
    names(cells) <- paste0("cluster", seq_len(k))
    do.call(put, c(list("cluster_means", vars[[j]], all_people = mean(X[, j]), sd = sd(X[, j])), cells))
  }
}

cluster_centres <- function(Z, g, k) rowsum(Z, factor(g, seq_len(k))) / tabulate(g, k)

nearest <- function(Z, centres) {
  far <- outer(rowSums(Z^2), rowSums(centres^2), "+") - 2 * tcrossprod(Z, centres)
  max.col(-far, ties.method = "first")
}

cluster_one <- function(Z, k, tree = hclust(dist(Z), "ward.D2")) {
  start <- cutree(tree, k)
  fit <- tryCatch(suppressWarnings(kmeans(Z, cluster_centres(Z, start, k), iter.max = 100L)), error = function(e) NULL)
  if (is.null(fit)) NULL else unname(fit$cluster)
}

cluster_all <- function(Z, tries) {
  far <- dist(Z)
  tree <- hclust(far, "ward.D2")
  far <- as.matrix(far)
  groups <- lapply(tries, function(k) cluster_one(Z, k, tree))
  list(groups = groups, silhouette = vapply(seq_along(tries), function(i) if (is.null(groups[[i]])) -1 else mean(silhouettes(far, groups[[i]], tries[[i]])), 0))
}

# How much closer a person is to the own group than to the next one (Rousseeuw, 1987).
silhouettes <- function(far, g, k) {
  size <- tabulate(g, k)
  total <- t(rowsum(far, factor(g, seq_len(k))))
  own <- cbind(seq_along(g), g)
  inside <- total[own] / pmax(size[g] - 1, 1)
  other <- sweep(total, 2L, size, "/")
  other[own] <- Inf
  outside <- do.call(pmin, as.data.frame(other))
  s <- (outside - inside) / pmax(inside, outside)
  s[size[g] == 1L | !is.finite(s)] <- 0
  s
}

# People without groups: the same correlations, and for columns of few answers the same share of each answer.
one_cloud <- function(X, n) {
  e <- eigen(cor(X), symmetric = TRUE)
  R <- matrix(rnorm(n * ncol(X)), n) %*% (sqrt(pmax(e$values, 0)) * t(e$vectors))
  for (j in seq_len(ncol(X))) {
    values <- sort(unique(X[, j]))
    if (length(values) > FEW_VALUES) next
    up_to <- cumsum(tabulate(match(X[, j], values))) / nrow(X)
    R[, j] <- values[findInterval(pnorm(R[, j]), up_to[-length(up_to)]) + 1L]
  }
  spread <- apply(R, 2L, sd)
  scale(R, scale = ifelse(spread > 0, spread, 1))
}
