# Thesis Studio: groups that are hidden in the answers. Read by analyze_data.R after models.R, and
# uses the helpers of both and share_work() of share.R.
#
# Latent profile analysis: a mixture of normal distributions in which the columns are unrelated
# inside a group and each column has one spread in all groups, fitted by the EM algorithm. Columns with
# few different answers enter by the share of each answer, as in latent class analysis. The
# comparison with other columns allows for the uncertainty about who belongs where, by the method of
# Bolck, Croon and Hagenaars (2004) with the corrections of Vermunt (2010). The bootstrap test is
# that of McLachlan (1987). The algorithm is slow where groups overlap, so three of its steps are
# drawn out into one longer step (Varadhan and Roland, 2008). Written from the published formulas.

PROFILE_SEED <- 20251225L
MOST_PROFILES <- 6L
# A guideline from simulations, not a law (Nylund, Asparouhov and Muthen, 2007).
ENOUGH_FOR_PROFILES <- 500L
SMALLEST_SHARE <- 0.05

# A column with few different answers, such as one question from 1 to 5, is described by the share of
# each answer in a group. A curve could shrink onto a single answer there, and groups would appear that
# do not exist.
FEW_ANSWERS <- 7L

# The columns as the algorithm needs them. X holds the curves, A one 0/1 column for each answer of the
# others, and all of them as numbers are only used to choose where to start. Every curve keeps at least
# the spread that rounding alone gives to a value: a twelfth of the squared step between two answers.
profile_data <- function(all, few, least = NULL, answers = lapply(which(few), function(j) sort(unique(all[, j])))) {
  X <- all[, !few, drop = FALSE]
  A <- do.call(cbind, c(list(matrix(0, nrow(all), 0L)), Map(function(j, l) outer(all[, j], l, "=="), which(few), answers)))
  if (is.null(least)) least <- apply(X, 2L, function(x) stats::median(diff(sort(unique(x))))^2 / 12)
  list(n = nrow(all), all = all, all2 = all^2, X = X, X2 = X^2, A = A + 0, answers = answers, of = rep(seq_along(answers), lengths(answers)), few = few, least = least, size = nrow(all) * (ncol(X) + ncol(A)))
}

# What the steps have cost so far: people times groups, columns included. The number of samples depends
# on this and not on a clock, so that the same file gives the same numbers on every computer.
profile_cost <- 0
# And how many steps they were: with few people a step costs its calls and not its people.
profile_steps <- 0
# About half a minute, so that a slow computer still ends within the two minutes that the app waits.
MOST_PROFILE_COST <- 6e9

# The highest value of each row, by one call for each column: a call for each row takes far longer.
row_tops <- function(e) {
  top <- e[, 1L]
  for (j in seq_len(ncol(e))[-1L]) top <- pmax.int(top, e[, j])
  top
}
# Shares of answers as logs. One that is zero would have no log.
log_shares <- function(q) {
  q[q < 1e-12] <- 1e-12
  log(q)
}

# Densities of each person in each group, as logs, up to the same constant for everyone.
profile_step <- function(D, fit) {
  profile_cost <<- profile_cost + length(fit$share) * (8 * D$n + D$size)
  profile_steps <<- profile_steps + 1
  w <- 1 / fit$v
  n <- D$n
  e <- D$X %*% (t(fit$m) * w) + rep(log(fit$share) - as.vector(fit$m^2 %*% w) / 2, each = n)
  if (ncol(D$A) > 0L) e <- e + D$A %*% t(log_shares(fit$q))
  top <- row_tops(e)
  P <- exp(e - top)
  sums <- rowSums(P)
  loglik <- sum(top + log(sums)) - sum(colSums(D$X2) * w) / 2 - n / 2 * sum(log(2 * pi * fit$v))
  list(P = P / sums, loglik = loglik)
}

profile_update <- function(D, P) {
  size <- colSums(P)
  m <- crossprod(P, D$X) / size
  list(share = size / D$n, m = m, v = colMeans(D$X2) - as.vector(crossprod(m^2, size)) / D$n, q = crossprod(P, D$A) / size)
}

# A group that vanished, or a curve that shrank onto one answer, is not a solution.
profile_lost <- function(D, fit) any(fit$share * D$n < 1) || any(fit$v < pmax(D$least, 1e-6))

# From the numbers of three steps, further along the same way. Shares and spreads as logs stay above zero.
profile_further <- function(D, a, b, c) {
  flat <- function(f) c(log(f$share), f$m, log(f$v), log_shares(f$q))
  one <- flat(b) - flat(a)
  two <- flat(c) - flat(b) - one
  far <- sqrt(sum(one^2) / sum(two^2))
  if (!is.finite(far) || far <= 1) return(NULL)
  x <- flat(a) + 2 * far * one + far^2 * two
  k <- length(a$share)
  ends <- cumsum(c(k, length(a$m), length(a$v)))
  part <- function(from, size) x[from + seq_len(size)]
  share <- exp(part(0L, k) - max(part(0L, k)))
  q <- a$q
  if (length(q) > 0L) {
    q[] <- part(ends[[3L]], length(q))
    # In every group the shares of the answers to one question add up to one.
    for (j in seq_along(D$answers)) {
      own <- q[, D$of == j, drop = FALSE]
      own <- exp(own - row_tops(own))
      q[, D$of == j] <- own / rowSums(own)
    }
  }
  list(share = share / sum(share), m = matrix(part(ends[[1L]], length(a$m)), k, ncol(a$m)), v = exp(part(ends[[2L]], length(a$v))), q = q)
}

profile_run <- function(D, P, steps, tol) {
  fit <- profile_update(D, P)
  if (profile_lost(D, fit)) return(NULL)
  now <- profile_step(D, fit)
  done <- 1L
  while (done < steps) {
    before <- now$loglik
    first <- profile_update(D, now$P)
    if (profile_lost(D, first)) return(NULL)
    middle <- profile_step(D, first)
    second <- profile_update(D, middle$P)
    if (profile_lost(D, second)) return(NULL)
    new <- profile_further(D, fit, first, second)
    far <- if (!is.null(new) && !profile_lost(D, new)) profile_step(D, new)
    done <- done + 3L
    # The longer step counts only when it is better than the ordinary ones.
    if (is.null(far) || !is.finite(far$loglik) || far$loglik < middle$loglik) {
      new <- second
      far <- profile_step(D, second)
    }
    fit <- new
    now <- far
    if (now$loglik - before < tol) break
  }
  c(fit, now)
}

# The people around whom each random start gathers its groups: all the random numbers that a search needs.
profile_starts <- function(n, k, starts = 60L) if (k > 1L) lapply(seq_len(starts), function(i) sample.int(n, k))

# The best of many random starts: short runs first, then the most promising to the end.
fit_profiles <- function(D, k, starts = 60L, finish = 12L, steps = 3000L, tol = 1e-11) {
  n <- D$n
  if (k == 1L) {
    fit <- profile_update(D, matrix(1, n, 1L))
    return(c(fit, profile_step(D, fit), found = 1L))
  }
  tries <- lapply(profile_starts(n, k, starts), function(around) {
    centres <- D$all[around, , drop = FALSE]
    away <- outer(rowSums(D$all2), rowSums(centres^2), "+") - 2 * tcrossprod(D$all, centres)
    P <- matrix(0, n, k)
    P[cbind(seq_len(n), max.col(-away, ties.method = "first"))] <- 1
    # Shares of answers cannot leave zero, so nobody starts as wholly in or out.
    if (ncol(D$A) > 0L) P <- 0.9 * P + 0.1 / k
    profile_run(D, P, 15L, 0)
  })
  tries <- tries[!vapply(tries, is.null, NA)]
  if (length(tries) == 0L) return(NULL)
  best <- order(-vapply(tries, `[[`, 0, "loglik"))[seq_len(min(finish, length(tries)))]
  # Which starts reach the same solution shows long before the last digits are settled, so only the best
  # one is followed to the very end.
  ends <- lapply(tries[best], function(f) profile_run(D, f$P, steps, max(tol, 1e-6)))
  ends <- ends[!vapply(ends, is.null, NA)]
  if (length(ends) == 0L) return(NULL)
  logs <- vapply(ends, `[[`, 0, "loglik")
  top <- ends[[which.max(logs)]]
  if (tol < 1e-6) {
    last <- profile_run(D, top$P, steps, tol)
    if (!is.null(last)) top <- last
  }
  c(top, found = sum(logs > max(logs) - 1e-3))
}

# Which start is the best one shows late when groups overlap, are very small, or are told apart by questions with a
# few answers: the first steps lead most starts to the same split, and a better one is dropped. So there are further
# rounds, and in every second one all starts are followed to the end. There are at least this many, and more until
# the best split was reached from this many starts, as long as another round fits in this much work for one number of
# groups (some seconds). In a file with many people one round already takes longer, and the first search has to do.
MORE_ROUNDS <- 5L
REACHED_OFTEN <- 3L
MORE_PROFILE_COST <- 6e8
STEP_COST <- 4e4
search_profiles <- function(D, k) {
  best <- fit_profiles(D, k)
  # What comes later draws the same random numbers, and has the same work left, as without the further rounds.
  drawn <- get(".Random.seed", envir = globalenv())
  cost <- profile_cost
  on.exit({
    assign(".Random.seed", drawn, envir = globalenv())
    profile_cost <<- cost
  })
  work <- function() profile_cost + STEP_COST * profile_steps
  start <- before <- work()
  # A first guess at the work of one round: 60 starts with 100 steps each.
  round <- 6000 * (k * (8 * D$n + D$size) + STEP_COST)
  rounds <- 0L
  while ((rounds < MORE_ROUNDS || best$found < REACHED_OFTEN) && work() - start + round < MORE_PROFILE_COST) {
    before <- work()
    new <- fit_profiles(D, k, finish = if (rounds %% 2L == 0L) 60L else 12L)
    round <- work() - before
    rounds <- rounds + 1L
    if (is.null(new)) next
    if (is.null(best) || new$loglik > best$loglik + 1e-3) best <- new
    else if (new$loglik > best$loglik - 1e-3) best$found <- best$found + new$found
  }
  best
}

# In a large file the groups are looked for among some of the people, and settled with everyone.
MANY_FOR_PROFILES <- 5000L
find_profiles <- function(D, k) {
  if (k == 1L) return(fit_profiles(D, k))
  if (D$n <= MANY_FOR_PROFILES) return(search_profiles(D, k))
  some <- sort(sample.int(D$n, MANY_FOR_PROFILES))
  part <- fit_profiles(profile_data(D$all[some, , drop = FALSE], D$few, D$least, D$answers), k, 30L, 8L, tol = 1e-6)
  if (is.null(part)) return(NULL)
  all <- profile_run(D, profile_step(D, part)$P, 3000L, 1e-9 * D$n)
  if (!is.null(all)) c(all, found = part$found)
}

# 1 when everyone clearly belongs to one group, 0 when nobody does.
profile_entropy <- function(P) {
  if (ncol(P) == 1L) return(NA_real_)
  1 + sum(ifelse(P > 0, P * log(P), 0)) / (nrow(P) * log(ncol(P)))
}

# Is one group more than k - 1 better than chance would make it?
profile_bootstrap <- function(D, smaller, larger, k) {
  observed <- 2 * (larger$loglik - smaller$loglik)
  n <- D$n
  # People as they would be without one more group.
  invent <- function() {
    group <- sample.int(k - 1L, n, replace = TRUE, prob = smaller$share)
    Y <- D$all
    Y[, !D$few] <- smaller$m[group, , drop = FALSE] + matrix(rnorm(length(D$X)), n) * rep(sqrt(smaller$v), each = n)
    for (j in seq_along(D$answers)) {
      # The answer where a random height falls among the shares of the person's group.
      up <- t(apply(smaller$q[, D$of == j, drop = FALSE], 1L, cumsum))
      Y[, which(D$few)[[j]]] <- D$answers[[j]][pmin(1L + rowSums(runif(n) > up[group, , drop = FALSE]), ncol(up))]
    }
    Y
  }
  # What the samples cost that this copy of R did, see share.R.
  begun <- profile_cost
  cost <- numeric(99L)
  again <- function(i) {
    if (begun + sum(cost[seq_len(i - 1L)]) > MOST_PROFILE_COST) return(NULL)
    before <- profile_cost
    Y <- profile_data(invent(), D$few, D$least)
    a <- fit_profiles(Y, k - 1L, 8L, 2L, 300L, 1e-3)
    b <- fit_profiles(Y, k, 16L, 3L, 300L, 1e-3)
    cost[[i]] <<- profile_cost - before
    list(gain = if (is.null(a) || is.null(b)) NA_real_ else 2 * (b$loglik - a$loglik), cost = cost[[i]])
  }
  samples <- share_work(length(cost), again, function(i) {
    invent()
    profile_starts(n, k - 1L, 8L)
    profile_starts(n, k, 16L)
  })
  samples <- samples[!vapply(samples, is.null, NA)]
  before <- begun + cumsum(c(0, vapply(samples, `[[`, 0, "cost")))[seq_along(samples)]
  gain <- vapply(samples, `[[`, 0, "gain")[before <= MOST_PROFILE_COST]
  gain <- gain[!is.na(gain)]
  # Fewer cannot show a p below .05 with any certainty.
  if (length(gain) < 39L) return(NULL)
  list(chi2 = observed, samples = length(gain), p = (1 + sum(gain >= observed)) / (1 + length(gain)))
}

# Averages of another column in each hidden group. Y has a column for each category after the first.
profile_averages <- function(Y, P) {
  k <- ncol(P)
  modal <- max.col(P, ties.method = "first")
  assigned <- matrix(0, nrow(P), k)
  assigned[cbind(seq_len(nrow(P)), modal)] <- 1
  # How often a person of one group is put in another.
  D <- crossprod(P, assigned) / colSums(P)
  if (rcond(D) < 1e-6) return(NULL)
  W <- assigned %*% solve(D)
  size <- colSums(W)
  if (any(size <= 1)) return(NULL)
  m <- crossprod(W, Y) / size
  each <- do.call(cbind, lapply(seq_len(ncol(Y)), function(d) sweep(W * outer(Y[, d], m[, d], "-"), 2L, size, "/")))
  V <- crossprod(each)
  # Every group against the first, for every column of Y.
  C <- kronecker(diag(ncol(Y)), cbind(-1, diag(k - 1L)))
  gap <- as.vector(C %*% as.vector(m))
  chi2 <- tryCatch(sum(gap * solve(C %*% V %*% t(C), gap, tol = 1e-30)), error = function(e) NA_real_)
  list(m = m, se = matrix(sqrt(diag(V)), k), V = V, chi2 = chi2, df = length(gap))
}

profiles <- function(data) {
  vars <- opts$variables
  others <- opts$others
  all <- data
  keep <- stats::complete.cases(data[vars])
  data <- complete_rows(data[vars])
  all <- all[keep, , drop = FALSE]
  n <- nrow(data)
  if (n < 50L) fail("too_few_for_profiles")
  for (v in vars) if (is_constant(data[[v]])) fail("constant_column", v)
  if (n < ENOUGH_FOR_PROFILES) note("profiles_small", ENOUGH_FOR_PROFILES)
  raw <- as.matrix(data)
  few <- vapply(vars, function(v) length(unique(raw[, v])) <= FEW_ANSWERS, NA)
  for (v in vars[few]) note("answers_counted", v)
  D <- profile_data(scale(raw) * sqrt(n / (n - 1)), few)
  units <- n * sum(log(apply(raw[, !few, drop = FALSE], 2L, sd) * sqrt((n - 1) / n)))
  curves <- sum(!few)
  free_shares <- sum(lengths(D$answers) - 1L)
  set.seed(PROFILE_SEED)
  wanted <- as.integer(opts$count)
  most <- max(min(MOST_PROFILES, n %/% 25L), wanted)
  fits <- vector("list", most)
  bic <- rep(Inf, most)
  for (k in seq_len(most)) {
    # The search for groups that do not exist takes longest. Twice worse in a row ends it.
    if (k > max(3L, wanted) && bic[[k - 1L]] > bic[[k - 2L]] && bic[[k - 2L]] > bic[[k - 3L]]) {
      note("profiles_stopped", k - 1L)
      break
    }
    f <- find_profiles(D, k)
    if (is.null(f)) next
    fits[[k]] <- f
    loglik <- f$loglik - units
    parameters <- (k - 1L) + k * curves + curves + k * free_shares
    bic[[k]] <- parameters * log(n) - 2 * loglik
    members <- tabulate(max.col(f$P, ties.method = "first"), k)
    put("profile_fit", paste0("groups", k), loglik = loglik, parameters = parameters, aic = 2 * parameters - 2 * loglik, bic = bic[[k]],
      sabic = parameters * log((n + 2) / 24) - 2 * loglik, entropy = profile_entropy(f$P), smallest = min(members), smallest_percent = 100 * min(members) / n)
  }
  lowest <- which.min(bic)
  k <- if (length(wanted) > 0L) wanted else lowest
  note("lowest_bic", lowest)
  note("profile_seed", PROFILE_SEED)
  fit <- fits[[k]]
  if (is.null(fit)) fail("profiles_not_found")
  if (k == 1L) return(invisible())
  if (fit$found < 2L) note("profiles_unsure")
  test <- if (!is.null(fits[[k - 1L]])) profile_bootstrap(D, fits[[k - 1L]], fit, k)
  if (is.null(test)) note("profiles_untested") else do.call(put, c(list("profile_test", "one_fewer"), test))

  o <- order(-fit$share)
  P <- fit$P[, o, drop = FALSE]
  modal <- max.col(P, ties.method = "first")
  names <- paste0("group", seq_len(k))
  for (i in seq_len(k)) {
    put("profile_sizes", names[[i]], n = sum(modal == i), percent = 100 * sum(modal == i) / n, estimated_percent = 100 * fit$share[o][[i]],
      certainty = if (any(modal == i)) 100 * mean(P[modal == i, i]) else NA_real_)
  }
  if (min(tabulate(modal, k)) < SMALLEST_SHARE * n) note("profiles_tiny")
  if (profile_entropy(P) < 0.6) note("profiles_blurred")
  centre <- colMeans(raw)
  spread <- apply(raw, 2L, sd)
  in_units <- crossprod(P, raw) / colSums(P)
  row_of <- function(table, v, values) do.call(put, c(list(table, v), setNames(as.list(values), names)))
  for (v in vars) row_of("profile_means", v, in_units[, v])
  for (v in vars) row_of("profile_z", v, (in_units[, v] - centre[[v]]) / spread[[v]])

  for (j in seq_along(D$answers)) {
    v <- vars[few][[j]]
    q <- fit$q[o, D$of == j, drop = FALSE]
    levels <- sort(unique(raw[, v]))
    for (l in seq_along(levels)) row_of("profile_answers", level_ref(v, levels[[l]]), 100 * q[, l])
  }

  tests <- list()
  for (v in others) {
    x <- all[[v]]
    there <- !is.na(x)
    x <- x[there]
    if (length(x) < 20L || is_constant(x)) { note("other_unusable", v); next }
    category <- v %in% opts$categorical
    levels <- if (category) sort(unique(x))
    if (length(levels) > 20L) fail("too_many_groups", v)
    Y <- if (category) vapply(levels[-1L], function(l) as.numeric(x == l), numeric(length(x))) else matrix(x)
    a <- profile_averages(Y, P[there, , drop = FALSE])
    if (is.null(a)) { note("other_unusable", v); next }
    if (category) {
      shares <- cbind(1 - rowSums(a$m), a$m)
      for (l in seq_along(levels)) row_of("profile_shares", level_ref(v, levels[[l]]), 100 * shares[, l])
    } else {
      row_of("profile_others", paste(v, "mean", sep = "|"), a$m[, 1L])
      row_of("profile_others", paste(v, "se", sep = "|"), a$se[, 1L])
    }
    tests[[v]] <- list(chi2 = a$chi2, df = a$df, p = pchisq(a$chi2, a$df, lower.tail = FALSE))
  }
  holm <- p.adjust(vapply(tests, `[[`, 0, "p"), "holm")
  for (v in names(tests)) {
    cells <- tests[[v]]
    if (length(tests) > 1L) cells$p_holm <- holm[[v]]
    do.call(put, c(list("profile_differences", v), cells))
  }
}
