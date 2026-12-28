# Thesis Studio: two questions about a model of constructs that pls.R has estimated. Read by
# analyze_data.R; pls.R calls both functions, and its pls_solve() makes every estimate here too.
#
# Written from the published descriptions:
#   importance and performance: Ringle & Sarstedt (2016), Industrial Management & Data Systems 116(9);
#   measurement invariance (MICOM): Henseler, Ringle & Sarstedt (2016), International Marketing Review 33(3),
#     with one change that is explained in pls_groups();
#   permutation test of paths: Chin & Dibbern (2010), Handbook of Partial Least Squares.
#
# Options: range_L1=1,5 (lowest and highest possible answer), group=V3

PERMUTATIONS <- 1000L

# Which construct matters most for each final result, and how high it already is, from 0 to 100.
pls_importance <- function(X, s, m) {
  k <- length(m$lv)
  spread <- setNames(numeric(k), m$lv)
  level <- low <- high <- spread
  scores <- matrix(NA_real_, nrow(X), k, dimnames = list(rownames(X), m$lv))
  rescaled <- X
  share <- setNames(rep(NA_real_, ncol(X)), colnames(X))
  for (l in m$lv) {
    b <- m$items[[l]]
    answers <- X[, b, drop = FALSE]
    ends <- as.numeric(opts[[paste0("range_", l)]])
    if (length(ends) == 0L) {
      ends <- range(answers)
      note("seen_range", l)
    } else if (min(answers) < ends[[1L]] || max(answers) > ends[[2L]]) fail("outside_range", l)
    low[[l]] <- ends[[1L]]
    high[[l]] <- ends[[2L]]
    rescaled[, b] <- (answers - ends[[1L]]) * 100 / (ends[[2L]] - ends[[1L]])
    # The weights of pls.R belong to standardised items. Divided by the spread of each item they
    # belong to the answers themselves, so this is the same construct on another scale.
    w <- s$W[b, l] / apply(answers, 2L, sd)
    if (any(w < 0)) {
      note("negative_weight", l)
      spread[[l]] <- level[[l]] <- NA_real_
      next
    }
    share[b] <- w / sum(w)
    scores[, l] <- drop(rescaled[, b, drop = FALSE] %*% share[b])
    level[[l]] <- mean(scores[, l])
    spread[[l]] <- sd(scores[, l])
  }
  # For the report page: the same model with every score from 0 to 100, and what each item adds.
  to_100 <- function(M) M * rep(spread, each = k) / spread
  total <- to_100(s$total)
  put_lines <- function(table, M, there) for (i in which(there)) put_full(table, paste(m$lv[[row(M)[[i]]]], m$lv[[col(M)[[i]]]], sep = "|"), b = M[[i]])
  put_lines("pls_paths_100", to_100(s$B), m$P == 1)
  put_lines("pls_total_100", total, s$total != 0)
  item_level <- colMeans(rescaled)
  for (l in m$lv) for (v in m$items[[l]]) {
    put_full("pls_item_levels", v, weight_100 = share[[v]], performance = item_level[[v]], min = low[[l]], max = high[[l]])
  }
  for (l in m$lv) put_full("pls_axis_levels", l, performance = level[[l]], sd = spread[[l]], min = low[[l]], max = high[[l]])
  if (length(X) <= MOST_ANSWERS) {
    people <- paste0("row", rownames(X))
    put_grid("pls_scores_100", scores[, !is.na(level), drop = FALSE], rows = people)
    put_grid("pls_answers_100", rescaled, rows = people)
  }
  for (target in m$explained[rowSums(m$P[m$explained, , drop = FALSE]) == 0]) {
    if (is.na(level[[target]])) next
    table_id <- paste0("pls_importance:", target)
    for (l in m$lv[s$total[, target] != 0]) {
      put(table_id, l, importance = total[l, target], performance = level[[l]], min = low[[l]], max = high[[l]])
      for (v in m$items[[l]]) put_full(paste0("pls_item_importance:", target), v, importance = share[[v]] * total[l, target],
        importance_std = s$W[v, l] * s$total[l, target], performance = item_level[[v]])
    }
    put(table_id, target, importance = NA_real_, performance = level[[target]], min = low[[target]], max = high[[target]])
  }
}

# Is the model the same in two groups? First whether the constructs mean the same in both.
pls_groups <- function(X, group, key, s, m) {
  levels <- sort(unique(group))
  if (length(levels) != 2L) fail("exactly_two_groups", key)
  refs <- level_ref(key, levels[1:2])
  n <- length(group)
  first <- group == levels[[1L]]
  sizes <- c(sum(first), sum(!first))
  largest <- max(colSums(m$P), lengths(m$items[m$formative]))
  for (i in 1:2) {
    put("pls_group_sizes", refs[[i]], n = sizes[[i]])
    if (sizes[[i]] <= largest + 2L) fail("model_group_too_small", refs[[i]])
    if (sizes[[i]] < 50 + 8 * largest) note("small_model_group", refs[[i]])
    for (v in colnames(X)) if (is_constant(X[group == levels[[i]], v])) fail("constant_in_group", paste(v, refs[[i]], sep = "|"))
  }

  # Everything a sample needs is a sum over its people, so the second group is what is left of the
  # total. With many people that takes half the time.
  sums <- function(D) list(n = nrow(D), one = colSums(D), two = crossprod(D))
  rest <- function(all, part) Map(`-`, all, part)
  solve_sums <- function(a) {
    S <- a$two / a$n - tcrossprod(a$one / a$n)
    v <- sqrt(pmax(diag(S), 0))
    if (!any(v < 1e-8)) pls_solve(S / tcrossprod(v), m, s$W)
  }
  arrows <- which(m$P == 1, arr.ind = TRUE)
  arrows <- arrows[order(arrows[, 2L], arrows[, 1L]), , drop = FALSE]

  Z <- scale(X)
  # Each item standardised inside its own group. Otherwise groups that only differ in their
  # averages would create relationships as soon as people change places, and the weights and paths
  # of the mixed groups would agree more than they should. The published MICOM leaves that in: with
  # averages 1.2 standard deviations apart it called equal weights different in 26 to 42 of 100
  # simulated samples instead of 5. Without a gap between the groups both ways agree.
  within <- Z
  for (r in list(first, !first)) within[r, ] <- scale(X[r, , drop = FALSE])
  R <- crossprod(within) / (n - 2)
  # The scores that the weights of each group give to everybody: 1 when they agree completely.
  agreement <- function(a, b) {
    colSums(a$W * (R %*% b$W)) / sqrt(colSums(a$W * (R %*% a$W)) * colSums(b$W * (R %*% b$W)))
  }
  scores <- Z %*% s$W
  squares <- scores^2
  all_scores <- list(n = n, one = colSums(scores), two = colSums(squares))
  all_items <- sums(within)
  # `rows`: the places of the people in the first group.
  moments <- function(rows) {
    a <- list(n = length(rows), one = colSums(scores[rows, , drop = FALSE]), two = colSums(squares[rows, , drop = FALSE]))
    b <- rest(all_scores, a)
    spread <- function(x) (x$two - x$one^2 / x$n) / (x$n - 1)
    c(a$one / a$n - b$one / b$n, log(spread(a) / spread(b)))
  }
  solve_both <- function(rows) {
    a <- sums(within[rows, , drop = FALSE])
    list(solve_sums(a), solve_sums(rest(all_items, a)))
  }
  both <- solve_both(which(first))
  if (any(vapply(both, is.null, NA))) fail("no_solution")
  change <- function(pair) pair[[1L]]$B[arrows] - pair[[2L]]$B[arrows]
  same <- agreement(both[[1L]], both[[2L]])
  moved <- moments(which(first))
  gaps <- change(both)

  # Under chance the groups are only labels, so people change places at random.
  set.seed(BOOT_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  k <- length(m$lv)
  mix <- function(i) sample.int(n, sizes[[1L]])
  found <- share_work(PERMUTATIONS, function(i) {
    rows <- mix(i)
    pair <- solve_both(rows)
    solved <- !any(vapply(pair, is.null, NA))
    list(moved = moments(rows), same = if (solved) agreement(pair[[1L]], pair[[2L]]) else rep(NA_real_, k),
      gaps = if (solved) change(pair) else rep(NA_real_, nrow(arrows)))
  }, mix)
  by_chance <- function(what) do.call(rbind, lapply(found, `[[`, what))
  same_by_chance <- by_chance("same")
  moved_by_chance <- by_chance("moved")
  gaps_by_chance <- by_chance("gaps")
  kept <- sum(!is.na(gaps_by_chance[, 1L]))
  if (kept < PERMUTATIONS / 2) fail("too_few_rows")
  # The groups as they are count as one of the arrangements, so p is never zero.
  share <- function(hits) (sum(hits, na.rm = TRUE) + 1) / (sum(!is.na(hits)) + 1)
  tolerance <- 1e-12
  far <- function(x, by_chance) share(abs(by_chance) >= abs(x) - tolerance)

  for (j in seq_len(k)) {
    single <- length(m$items[[j]]) == 1L
    put("pls_invariance", m$lv[[j]],
      same_weights = same[[j]],
      limit = quantile(same_by_chance[, j], 0.05, names = FALSE, na.rm = TRUE),
      same_p = if (single) NA_real_ else share(same_by_chance[, j] <= same[[j]] + tolerance),
      mean_gap = moved[[j]], mean_p = far(moved[[j]], moved_by_chance[, j]),
      spread_p = far(moved[[k + j]], moved_by_chance[, k + j]))
  }
  p <- vapply(seq_along(gaps), function(j) far(gaps[[j]], gaps_by_chance[, j]), 0)
  adjusted <- p.adjust(p, "holm")
  for (j in seq_along(gaps)) {
    cells <- setNames(list(both[[1L]]$B[arrows][[j]], both[[2L]]$B[arrows][[j]]), refs)
    do.call(put, c(list("pls_group_paths", paste(m$lv[arrows[j, ]], collapse = "|")), cells,
      list(difference = gaps[[j]], p = p[[j]], p_holm = adjusted[[j]])))
  }
  note("permutations", PERMUTATIONS)
  if (kept < PERMUTATIONS) note("permutations_dropped", PERMUTATIONS - kept)
}
