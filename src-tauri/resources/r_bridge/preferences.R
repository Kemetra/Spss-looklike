# Thesis Studio: which of several options do people prefer? Read by analyze_data.R.
#
# opts$task is "rank" (each column is an option and holds its place, such as 1 to 5) or "pairs"
# (each column is a question that puts two options against each other and holds the one chosen).
# Both become choices of one option out of a set, so one model serves both: the Plackett-Luce model,
# which is the Bradley-Terry model when every set holds two.

preferences <- function(data) {
  stages <- if (opts$task == "rank") ranked(data) else paired_choices(data)
  refs <- stages$refs
  k <- length(refs)
  head_to_head(stages)
  if (!all_comparable(stages$beats)) {
    note("no_worth")
    return(invisible())
  }
  fit <- worth_fit(stages)
  worth <- exp(fit$b) / sum(exp(fit$b))
  half <- qt(0.975, stages$people - 1) * fit$se
  for (i in order(-signif(worth, 12L))) {
    put("worths", refs[[i]], worth_percent = 100 * worth[[i]], strength = fit$b[[i]], se = fit$se[[i]], ci_low = fit$b[[i]] - half[[i]], ci_high = fit$b[[i]] + half[[i]])
  }
  # People who answer several questions are not independent rows, so the test uses the spread between people.
  if (opts$task == "pairs") {
    df <- k - 1L
    n <- stages$people
    if (n > df + 1L) {
      size <- sum(fit$b[-k] * solve(fit$V[-k, -k, drop = FALSE], fit$b[-k]))
      f <- size * (n - df) / (df * (n - 1))
      put("prefer_test", "all_equal", f = f, df1 = df, df2 = n - df, p = pf(f, df, n - df, lower.tail = FALSE))
    }
  }
}

# One entry for each choice: who chose (person), out of what (sets) and which (winner).
ranked <- function(data) {
  refs <- opts$variables
  k <- length(refs)
  X <- as.matrix(data[refs])
  X <- X[rowSums(!is.na(X)) > 0L, , drop = FALSE]
  for (j in seq_len(k)) {
    x <- X[!is.na(X[, j]), j]
    if (length(x) == 0L) fail("no_values", refs[[j]])
    if (any(x < 1 | x > k | x != round(x))) fail("not_ranks", refs[[j]])
  }
  same <- apply(X, 1L, function(x) anyDuplicated(x[!is.na(x)]) > 0L)
  if (any(same)) note("same_rank_twice", sum(same))
  if (mean(same) > 0.5) fail("mostly_same_rank")
  X <- X[!same, , drop = FALSE]
  if (identical(opts$best, "last")) X <- k + 1 - X
  if (nrow(X) < 3L) fail("too_few_rows")
  put("_n", "used", value = nrow(X))
  whole <- !anyNA(X)
  if (!whole) note("ranked_some", sum(rowSums(is.na(X)) > 0L))
  for (j in seq_len(k)) {
    x <- X[!is.na(X[, j]), j]
    firsts <- sum(apply(X, 1L, function(r) isTRUE(which.min(r) == j)))
    put("rank_summary", refs[[j]], n = length(x), mean_rank = mean(x), sd = if (length(x) > 1L) sd(x) else NA_real_, first_n = firsts, first_percent = 100 * firsts / nrow(X))
  }
  if (whole) {
    ft <- friedman.test(X)
    put("prefer_test", "friedman", chi2 = ft$statistic[[1L]], df = ft$parameter[[1L]], p = ft$p.value, w = ft$statistic[[1L]] / (nrow(X) * (k - 1)))
  }
  sets <- list()
  winner <- integer()
  person <- integer()
  beats <- matrix(0, k, k)
  for (i in seq_len(nrow(X))) {
    # An option left without a place comes after those that have one.
    left <- rep(TRUE, k)
    for (j in order(X[i, ], na.last = NA)) {
      if (sum(left) < 2L) break
      sets[[length(sets) + 1L]] <- left
      winner <- c(winner, j)
      person <- c(person, i)
      left[[j]] <- FALSE
      beats[j, left] <- beats[j, left] + 1
    }
  }
  list(refs = refs, sets = do.call(rbind, sets), winner = winner, person = person, people = nrow(X), beats = beats)
}

paired_choices <- function(data) {
  questions <- opts$variables
  refs <- sub(":", "=", opts$levels, fixed = TRUE)
  k <- length(refs)
  X <- data[questions]
  X <- X[rowSums(!is.na(X)) > 0L, , drop = FALSE]
  if (nrow(X) < 3L) fail("too_few_rows")
  put("_n", "used", value = nrow(X))
  sets <- winner <- person <- NULL
  beats <- matrix(0, k, k)
  for (q in questions) {
    two <- as.numeric(opts[[paste0("place_", q)]])
    chose <- two[match(X[[q]], as.numeric(opts[[paste0("codes_", q)]]))]
    who <- which(!is.na(chose))
    set <- matrix(seq_len(k) %in% two, length(who), k, byrow = TRUE)
    sets <- rbind(sets, set)
    winner <- c(winner, chose[who])
    person <- c(person, who)
    for (j in 1:2) beats[two[[j]], two[[3L - j]]] <- beats[two[[j]], two[[3L - j]]] + sum(chose[who] == two[[j]])
  }
  list(refs = refs, sets = sets, winner = winner, person = person, people = nrow(X), beats = beats)
}

# Each two options alone, without a model: how many people put the first above the second?
head_to_head <- function(stages) {
  refs <- stages$refs
  pairs <- combn(length(refs), 2L, simplify = FALSE)
  both <- vapply(pairs, function(q) c(stages$beats[q[[1L]], q[[2L]]], stages$beats[q[[2L]], q[[1L]]]), c(0, 0))
  asked <- colSums(both) > 0
  both <- both[, asked, drop = FALSE]
  pairs <- pairs[asked]
  p <- apply(both, 2L, function(b) binom.test(b[[1L]], sum(b))$p.value)
  holm <- p.adjust(p, "holm")
  for (i in seq_along(pairs)) {
    n <- sum(both[, i])
    put("prefer_pairs", paste(refs[pairs[[i]]], collapse = "|"), n = n, first_n = both[1L, i], first_percent = 100 * both[1L, i] / n, p = p[[i]], p_holm = holm[[i]])
  }
}

# The strengths exist only when no group of options always wins against all the others (Ford, 1957):
# every option must reach every other one along a chain of wins.
all_comparable <- function(beats) {
  reach <- beats > 0
  for (via in seq_len(nrow(reach))) reach <- reach | outer(reach[, via], reach[via, ], "&")
  all(reach[row(reach) != col(reach)])
}

# Strengths that add up to zero, by Newton's method, with errors from the spread between people.
worth_fit <- function(stages) {
  M <- stages$sets * 1
  k <- ncol(M)
  won <- matrix(0, nrow(M), k)
  won[cbind(seq_along(stages$winner), stages$winner)] <- 1
  chances <- function(b) {
    P <- sweep(M, 2L, exp(b - max(b)), "*")
    P / rowSums(P)
  }
  size <- function(b) sum(log(rowSums(chances(b) * won)))
  b <- numeric(k)
  for (step in seq_len(200L)) {
    P <- chances(b)
    pull <- colSums(won - P)
    # One added to every cell fixes the free level without changing the differences.
    H <- diag(colSums(P), k) - crossprod(P) + 1
    move <- solve(H, pull)
    move <- move - mean(move)
    now <- size(b)
    while (max(abs(move)) > 1e-12 && size(b + move) < now - 1e-9 * abs(now)) move <- move / 2
    b <- b + move
    if (max(abs(move)) < 1e-11) break
  }
  P <- chances(b)
  bread <- solve(diag(colSums(P), k) - crossprod(P) + 1) - 1 / k^2
  each <- rowsum(won - P, stages$person)
  n <- stages$people
  V <- bread %*% (crossprod(each) * n / (n - 1)) %*% bread
  # Exactly average is zero, not the last digit of a search.
  b[abs(b) < 1e-10] <- 0
  list(b = b, V = V, se = sqrt(diag(V)))
}
