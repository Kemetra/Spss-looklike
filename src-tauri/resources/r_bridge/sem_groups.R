# Thesis Studio: does an arrow of the covariance model differ between groups? Read by analyze_data.R after sem.R and
# fairness.R, whose search over several groups it uses.
#
# Written from the published formulas: Joreskog (1971), "Simultaneous factor analysis in several populations". Three
# models of all groups at once: the same pattern, then equal loadings, so that an axis has the same unit everywhere, and
# then one arrow at a time made equal. What chi-square rises by is the test of that arrow. As in fairness.R, covariances
# divide by n and chi-square multiplies by n. The averages of the items are free in every group and cost nothing.
#
# The model of everybody together stands before it (sem.R) and does not change.
#
# Options: those of sem.R, and group=V9

# Whether the groups can be compared at all, asked before the long part of the model of everybody.
sem_groups_ready <- function(data) {
  m <- read_pls_model()
  # The app does not send an axis made of axes together with groups.
  m$parts <- list()
  keys <- rownames(m$member)
  key <- opts[["group"]]
  whole <- stats::complete.cases(data[keys])
  there <- whole & !is.na(data[[key]])
  if (sum(whole & !there) > 0L) note("without_group", sum(whole & !there))
  answers <- as.matrix(data[there, keys, drop = FALSE])
  of <- data[[key]][there]
  # A group in which nobody answered every item would drop out of the comparison without a word.
  levels <- sort(unique(data[[key]][!is.na(data[[key]])]))
  if (length(levels) < 2L) fail("one_group_only", key)
  if (length(levels) > 6L) fail("too_many_compared", key)
  refs <- vapply(levels, function(l) level_ref(key, l), "")
  for (l in seq_along(levels)) if (!any(of == levels[[l]])) fail("nobody_whole_in_group", refs[[l]])
  for (v in keys) if (is_constant(answers[, v])) fail("constant_column", v)
  X <- scale(answers)
  groups <- lapply(seq_along(levels), function(g) fair_group_of(X[of == levels[[g]], , drop = FALSE], refs[[g]], nrow(X), "sem_group_sizes"))
  all <- as.matrix(data[whole, keys, drop = FALSE])
  list(m = m, keys = keys, refs = refs, groups = groups, n = nrow(X), spread = attr(X, "scaled:scale"), R = crossprod(X) / (nrow(X) - 1), all = cor(all))
}

# Does an item run one way in one group and the other way in another, for example because it was coded in reverse for one of
# them? No equal loading can say both. The lowest point then has an axis with a variance below zero in that group, so the
# tests of the arrows would stand on numbers that cannot be, and in a long axis or a small group the guides for equal
# loadings can miss it. So it is looked for first, in the answers themselves and not in a solution.
#
# How each item goes with the sum of the others of its axis, after those that run the other way are turned: Fisher's z in
# standard errors, with the direction of the item. The direction of a whole column says nothing by itself: an axis may hold
# items worded both ways, and which half counts as positive differs from group to group. So only two groups are compared,
# and in them only which items keep their direction to each other.
SEM_WAY <- 0.05
SEM_WAY_CLEAR <- 0.01
sem_ways <- function(b, groups) {
  z <- vapply(groups, function(s) {
    C <- cov2cor(s$S[b, b])
    way <- directions_in(C)
    C <- C * tcrossprod(way)
    rest <- rowSums(C) - 1
    way * atanh(pmin(rest / sqrt(sum(C) - 2 * rest - 1), 1 - 1e-9)) * sqrt(s$size - 3)
  }, numeric(length(b)))
  matrix(z, length(b), dimnames = list(b, NULL))
}

# Names such items with their groups. TRUE when the groups cannot be compared because of them.
#   item_turned_in_group  against all the others in this group, and with them in another
#   item_two_ways         turned between two groups, in an axis whose other items run both ways: no group is blamed
#   axis_two_ways         as many items changed as stayed, so no item is blamed
#   item_unclear_in_group the direction differs, and the answers are too few to be sure of it. Both groups where none can be blamed
# With three or more groups, what is known of one pair can explain another: where one item is reversed in the first group and
# another in the second, these two groups alone would blame the innocent rest. So a pair that blames no group is told only
# when its items still clash after the items that are known to run the other way are turned (in the numbers looked at here,
# never in the answers).
sem_items_turned <- function(m, groups, refs) {
  size <- vapply(groups, `[[`, 0, "size")
  pairs <- combn(length(groups), 2L)
  some <- qnorm(1 - SEM_WAY / 2 / (length(groups) - 1))
  clear <- qnorm(1 - SEM_WAY_CLEAR / 2)
  found <- list(stop = character(), unclear = character())
  say <- function(kind, code, ...) found[[kind]] <<- union(found[[kind]], paste(code, paste(..., sep = "|")))
  # The one of two groups in which an item runs against the others, where these all run one way in both. 0: neither can be blamed.
  against <- function(v, others, x, y) {
    if (length(unique(sign(x[others]))) != 1L || length(unique(sign(y[others]))) != 1L) return(0L)
    if (sign(x[[v]]) == sign(x[others][[1L]])) 2L else 1L
  }
  for (l in m$lv) {
    b <- m$items[[l]]
    if (length(b) < 2L) next
    z <- sem_ways(b, groups)
    turned <- z
    doubts <- list()
    for (pair in seq_len(ncol(pairs))) {
      two <- pairs[, pair]
      x <- z[, two[[1L]]]
      y <- z[, two[[2L]]]
      # Sure of its direction in both groups, and quite sure in one of them.
      sure <- pmin(abs(x), abs(y)) > some & pmax(abs(x), abs(y)) > clear
      same <- sure & x * y > 0
      other <- sure & x * y < 0
      if (any(same) && any(other)) {
        # The fewer are the ones that changed.
        if (sum(other) > sum(same)) {
          swap <- same
          same <- other
          other <- swap
        }
        doubt <- list(two = two, sure = sure, items = if (sum(same) == sum(other)) integer() else which(other))
        g <- if (length(doubt$items) > 0L) against(doubt$items[[1L]], same, x, y) else 0L
        if (g == 0L) doubts <- c(doubts, list(doubt))
        else for (v in doubt$items) {
          g <- two[[against(v, same, x, y)]]
          say("stop", "item_turned_in_group", l, b[[v]], refs[[g]])
          turned[v, g] <- -z[v, g]
        }
        next
      }
      # Opposite beside the others, by more than chance alone would part the two groups.
      root <- sqrt(size[two] - 3)
      for (v in seq_along(b)) {
        way <- sign(sum(x[-v] * y[-v]))
        apart <- abs(x[[v]] / root[[1L]] - way * y[[v]] / root[[2L]]) / sqrt(sum(1 / root^2))
        if (way * x[[v]] * y[[v]] < 0 && apart > some) {
          # Of two items nobody can say which one it is.
          g <- if (length(b) > 2L) against(v, -v, x, y) else 0L
          say("unclear", "item_unclear_in_group", l, b[[v]], paste(refs[if (g == 0L) two else two[[g]]], collapse = "|"))
        }
      }
    }
    for (doubt in doubts) {
      way <- sign(turned[doubt$sure, doubt$two[[1L]]] * turned[doubt$sure, doubt$two[[2L]]])
      if (length(unique(way)) == 1L) next
      where <- paste(refs[doubt$two], collapse = "|")
      if (length(doubt$items) == 0L) say("stop", "axis_two_ways", l, where)
      else for (v in doubt$items) say("stop", "item_two_ways", l, b[[v]], where)
    }
  }
  # Where the comparison stops, only its reasons are told.
  for (one in if (length(found$stop) > 0L) found$stop else found$unclear) note(sub(" .*", "", one), sub("^[^ ]* ", "", one))
  length(found$stop) > 0L
}

# The names of the numbers of each group. Equal names are one number (fair_fit). `alike`: numbers that all groups share.
sem_group_names <- function(u, p, k, groups, alike) {
  sapply(seq_len(groups), function(g) {
    name <- paste(u$kind, u$i, u$j)
    c(ifelse(alike, name, paste(name, g, sep = "@")), paste("M", seq_len(p), g, sep = "@"), rep("", k))
  })
}

# From how many people in every group one start is enough.
SEM_LARGE_GROUP <- 200L

sem_groups <- function(ready) {
  groups <- ready$groups
  refs <- ready$refs
  if (sem_items_turned(ready$m, groups, refs)) return(invisible())
  n <- ready$n
  G <- length(groups)
  # The same item gives the unit as in the model of everybody.
  m <- sem_leading_items(ready$m, ready$all, told = TRUE)
  k <- length(m$lv)
  p <- length(ready$keys)
  u <- sem_unknowns(m)
  a <- sem_layout(m, u)
  a$marks <- numeric(nrow(u))
  arrow <- u$kind == "B"
  measure <- u$kind == "L"
  arrows <- which(arrow)
  arrows <- arrows[order(u$i[arrows], u$j[arrows])]

  together <- sem_find(ready$R, m, a)
  start <- if (is.null(together)) sem_start(ready$R, m, a) else together$x
  from <- function(x, s) c(x, s$mean, numeric(k))
  same <- vapply(groups, function(s) from(start, s), numeric(nrow(u) + p + k))
  # A group can be far from everybody, for example with a whole axis that runs the other way in it: then its own numbers start it.
  alone <- lapply(groups, function(s) {
    fit <- sem_fit(s$S, a, start, 1e-9)
    if (is.null(fit)) sem_find(s$S, m, a) else fit
  })
  own <- mapply(function(one, s) from(if (is.null(one)) start else one$x, s), alone, groups)
  # With few people there can be several low points, so the search starts at two places and the lower point counts. In large
  # groups the second place only costs time, and serves where the first leads nowhere.
  large <- min(vapply(groups, `[[`, 0, "size")) >= SEM_LARGE_GROUP
  solve_with <- function(alike, starts, both = !large) {
    names <- sem_group_names(u, p, k, G, alike)
    first <- if (!both) fair_best(a, groups, starts[1L], names)
    if (is.null(first)) fair_best(a, groups, if (both) starts else starts[-1L], names) else first
  }
  # Where all groups at once have no clear solution, the groups that have none by themselves are named.
  no_pattern <- function() {
    for (g in seq_len(G)) if (is.null(alone[[g]]) || sem_flat(alone[[g]], a)) note("group_alone_unsolved", refs[[g]])
    note("groups_unsolved", "pattern")
  }
  # A solution with a variance below zero, or with axes that go together by more than 1, is said once for each group.
  told <- character()
  look <- function(fit) for (g in seq_len(G)) if (!refs[[g]] %in% told && length(sem_impossible(fit$each[[g]]$M, ready$keys, m$lv)) > 0L) {
    told <<- c(told, refs[[g]])
    note("impossible_group", refs[[g]])
  }

  pattern <- solve_with(logical(nrow(u)), list(own, same))
  if (is.null(pattern)) return(no_pattern())
  size <- sqrt(diag(pattern$J))
  if (min(eigen(pattern$J / tcrossprod(size), symmetric = TRUE, only.values = TRUE)$values) < 1e-9) return(no_pattern())
  look(pattern)
  first <- fair_measures(pattern, groups, n)
  do.call(put, c(list("sem_group_steps", "pattern"), first))
  # With one item for each axis there is no loading to make equal, and both steps are one model.
  base <- if (any(measure)) solve_with(measure, list(pattern$values, same)) else pattern
  if (is.null(base)) return(note("groups_unsolved", "loadings"))
  look(base)
  equal <- fair_measures(base, groups, n)
  if (any(measure)) {
    do.call(put, c(list("sem_group_steps", "loadings"), equal))
    do.call(put, c(list("sem_group_changes", "loadings"), fair_cost(equal, first)))
  }
  if (length(arrows) > 1L) {
    # This one is far from the model before it when the groups differ much, so it always starts at both.
    every <- solve_with(measure | arrow, list(base$values, same), both = TRUE)
    if (is.null(every)) note("groups_unsolved", "paths")
    else {
      look(every)
      one <- fair_measures(every, groups, n)
      do.call(put, c(list("sem_group_steps", "paths"), one))
      do.call(put, c(list("sem_group_changes", "paths"), fair_cost(one, equal)))
    }
  }

  # Each arrow by itself, in the units of the items, as the model with equal loadings gives it.
  head <- ready$spread[sem_first_items(m)]
  ref <- vapply(arrows, function(r) paste(m$lv[c(u$j[[r]], u$i[[r]])], collapse = "|"), "")
  unit <- head[u$i[arrows]] / head[u$j[arrows]]
  V <- base$inverse / n
  at <- base$place[arrows, , drop = FALSE]
  b <- base$values[arrows, , drop = FALSE] * unit
  tests <- lapply(arrows, function(r) {
    fit <- solve_with(measure | seq_len(nrow(u)) == r, list(base$values, same))
    if (!is.null(fit)) {
      look(fit)
      fair_cost(fair_measures(fit, groups, n), equal)
    }
  })
  for (i in which(lengths(tests) == 0L)) note("group_arrow_unsolved", ref[[i]])
  ps <- vapply(tests, function(t) if (is.null(t)) NA_real_ else t$p, 0)
  # As many tests as arrows, also where one has no answer.
  holm <- p.adjust(ps, "holm", n = length(ps))
  for (i in seq_along(arrows)) {
    cells <- setNames(as.list(b[i, ]), refs)
    if (G == 2L) {
      gap <- b[i, 2L] - b[i, 1L]
      half <- qnorm(ENDS[[2L]]) * unit[[i]] * sqrt(V[at[i, 1L], at[i, 1L]] + V[at[i, 2L], at[i, 2L]] - 2 * V[at[i, 1L], at[i, 2L]])
      cells <- c(cells, list(diff = gap, ci_low = gap - half, ci_high = gap + half))
    }
    t <- tests[[i]]
    cells <- c(cells, list(chi2 = if (is.null(t)) NA_real_ else t$chi2, df = G - 1, p = ps[[i]]))
    if (length(arrows) > 1L) cells$p_holm <- holm[[i]]
    do.call(put, c(list("sem_group_paths", ref[[i]]), cells))
  }
  for (g in seq_len(G)) {
    z <- sem_standard(base$each[[g]]$M)
    for (i in seq_along(arrows)) {
      se <- unit[[i]] * sqrt(V[at[i, g], at[i, g]])
      put(paste0("sem_group_arrows:", refs[[g]]), ref[[i]], b = b[i, g], se = se, z = b[i, g] / se, p = 2 * pnorm(-abs(b[i, g] / se)), beta = z$B[u$i[[arrows[[i]]]], u$j[[arrows[[i]]]]])
    }
  }
}

# The model of everybody, and after it the comparison. Whether the groups can be compared is asked first.
sem_with_groups <- function(data) {
  ready <- sem_groups_ready(data)
  sem(data)
  sem_groups(ready)
}
