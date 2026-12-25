# Thesis Studio: how long until something happens, when some people were only followed for a while.
# Read by analyze_data.R after estimates.R.
#
# Kaplan-Meier shares with log-log intervals, the log-rank test, and Cox's model of proportional
# hazards with Efron's way for people with the same time. The check of proportional hazards is the
# score test of Grambsch and Therneau (1994). Written from the published formulas.

# Everyone's time once, in order, with how many were still followed just before it.
survival_steps <- function(time, happened) {
  at <- sort(unique(time))
  place <- match(time, at)
  events <- tabulate(place[happened], length(at))
  risk <- rev(cumsum(rev(tabulate(place, length(at)))))
  share <- cumprod(1 - events / risk)
  # Greenwood's variance of the logarithm of the share.
  spread <- cumsum(ifelse(events > 0, events / (risk * (risk - events)), 0))
  se <- sqrt(spread) / abs(log(share))
  known <- share > 0 & share < 1
  half <- qnorm(0.975) * se
  low <- ifelse(known, share^exp(half), NA_real_)
  high <- ifelse(known, share^exp(-half), NA_real_)
  data.frame(at, events, risk, share, low, high)
}

# The first time when no more than half are left.
first_below <- function(at, share) {
  here <- which(!is.na(share) & share <= 0.5 + 1e-9)
  if (length(here) == 0L) NA_real_ else at[[here[[1L]]]]
}

put_people <- function(row, time, happened) {
  s <- survival_steps(time, happened)
  low <- s$low
  # Once nobody is left the lower limit is zero as well.
  low[s$share == 0] <- 0
  put("waiting_people", row, n = length(time), happened = sum(happened), not_yet = sum(!happened),
    median = first_below(s$at, s$share), median_low = first_below(s$at, low), median_high = first_below(s$at, s$high), longest = max(time))
  s
}

# Observed minus expected in each group, and the variance (the hypergeometric one).
logrank <- function(time, happened, g) {
  g <- factor(g)
  k <- nlevels(g)
  U <- numeric(k)
  V <- matrix(0, k, k)
  for (t in sort(unique(time[happened]))) {
    risk <- as.numeric(table(g[time >= t]))
    event <- as.numeric(table(g[time == t & happened]))
    n <- sum(risk)
    d <- sum(event)
    U <- U + event - d * risk / n
    if (n > 1) V <- V + d * (n - d) / (n - 1) * (diag(risk / n, k) - tcrossprod(risk / n))
  }
  keep <- seq_len(k - 1L)
  chi2 <- tryCatch(sum(U[keep] * solve(V[keep, keep, drop = FALSE], U[keep])), error = function(e) NA_real_)
  c(chi2 = chi2, df = k - 1L, p = pchisq(chi2, k - 1L, lower.tail = FALSE))
}

# Cox's partial likelihood at b, with its parts for each time when something happened.
cox_look <- function(time, happened, Z, efron = TRUE, parts = FALSE) {
  q <- ncol(Z)
  at <- sort(unique(time[happened]))
  # The last event time that a person was still followed at.
  reach <- findInterval(time, at)
  here <- reach > 0L
  now <- happened
  m <- length(at)
  place <- factor(reach[here], levels = seq_len(m))
  when <- match(time[now], at)
  pairs <- which(outer(seq_len(q), seq_len(q), ">="), arr.ind = TRUE)
  products <- Z[, pairs[, 1L], drop = FALSE] * Z[, pairs[, 2L], drop = FALSE]
  ties <- tabulate(when, m)
  total <- function(x, by) {
    out <- matrix(0, m, ncol(x))
    s <- rowsum(x, by)
    out[as.integer(rownames(s)), ] <- s
    out
  }
  # Everyone followed for longer counts at every earlier time too.
  back <- function(x) apply(x, 2L, function(v) rev(cumsum(rev(v))))
  own <- total(Z[now, , drop = FALSE], when)
  function(b) {
    eta <- drop(Z %*% b)
    top <- max(eta)
    w <- exp(eta - top)
    all <- cbind(w, w * Z, w * products)
    R <- matrix(back(total(all[here, , drop = FALSE], as.integer(place))), m)
    E <- total(all[now, , drop = FALSE], when)
    value <- sum(eta[now])
    slopes <- own
    bends <- matrix(0, m, nrow(pairs))
    for (l in 0:(max(ties) - 1L)) {
      i <- which(ties > l)
      part <- if (efron) l / ties[i] else 0
      S <- R[i, , drop = FALSE] - part * E[i, , drop = FALSE]
      value <- value - sum(log(S[, 1L]) + top)
      middle <- S[, 1L + seq_len(q), drop = FALSE] / S[, 1L]
      slopes[i, ] <- slopes[i, , drop = FALSE] - middle
      bends[i, ] <- bends[i, , drop = FALSE] + S[, -seq_len(q + 1L), drop = FALSE] / S[, 1L] -
        middle[, pairs[, 1L], drop = FALSE] * middle[, pairs[, 2L], drop = FALSE]
    }
    square <- function(x) {
      M <- matrix(0, q, q)
      M[pairs] <- x
      M[pairs[, 2:1, drop = FALSE]] <- x
      M
    }
    out <- list(value = value, slope = colSums(slopes), information = square(colSums(bends)))
    if (parts) c(out, list(at = at, slopes = slopes, bends = bends, square = square)) else out
  }
}

fit_cox <- function(time, happened, f, efron = TRUE) {
  look <- cox_look(time, happened, f$Z, efron)
  fit <- climb(numeric(ncol(f$Z)), look)
  if (is.null(fit)) return(NULL)
  names <- colnames(f$X)
  V <- fit$V / tcrossprod(f$size)
  dimnames(V) <- list(names, names)
  list(b = setNames(fit$b / f$size, names), V = V, value = fit$value, null = look(numeric(ncol(f$Z)))$value, scaled = fit$b)
}

# Would a coefficient that changes with time fit better? Time is measured by the share of people to
# whom it had happened before.
put_proportional <- function(time, happened, f, fit) {
  look <- cox_look(time, happened, f$Z, parts = TRUE)(fit$scaled)
  s <- survival_steps(time, happened)
  g <- (1 - c(1, s$share))[match(look$at, s$at)]
  q <- ncol(f$Z)
  slope <- colSums(g * look$slopes)
  I11 <- look$information
  I12 <- look$square(colSums(g * look$bends))
  I22 <- look$square(colSums(g^2 * look$bends))
  U <- slope - drop(I12 %*% solve(I11, look$slope))
  # The coefficients themselves are estimated, which takes some of the variance away.
  V <- I22 - I12 %*% solve(I11, I12)
  test <- function(row, i) {
    chi2 <- tryCatch(sum(U[i] * solve(V[i, i, drop = FALSE], U[i])), error = function(e) NA_real_)
    put("same_hazards", row, chi2 = chi2, df = length(i), p = pchisq(chi2, length(i), lower.tail = FALSE))
  }
  test("total", seq_len(q))
  if (length(f$names) > 1L) for (v in f$names) test(v, match(colnames(f$parts[[v]]), colnames(f$X)))
}

# Of the pairs where it is known who came first: how often the model expected that one to be first.
concordance_of <- function(time, happened, eta) {
  eta <- signif(eta, 12L)
  right <- 0
  pairs <- 0
  for (i in which(happened)) {
    later <- time > time[[i]] | (time == time[[i]] & !happened)
    pairs <- pairs + sum(later)
    right <- right + sum(eta[later] < eta[[i]]) + 0.5 * sum(eta[later] == eta[[i]])
  }
  if (pairs == 0) NA_real_ else right / pairs
}

waiting <- function(data) {
  tv <- opts$outcome
  sv <- opts$status
  gv <- opts$group
  xs <- opts$predictors
  data <- complete_rows(data[c(tv, sv, gv, xs)])
  if (nrow(data) < 3L) fail("too_few_rows")
  # Averages of dates and the like can differ in the last digit only.
  time <- signif(data[[tv]], 12L)
  if (any(time < 0)) fail("time_below_zero", tv)
  if (is_constant(time)) fail("constant_column", tv)
  happened <- data[[sv]] == as.numeric(opts$event)
  if (!any(happened)) fail("never_happened", sv)
  note("event", level_ref(sv, as.numeric(opts$event)))
  if (all(happened)) note("happened_to_all")

  steps <- list()
  if (!is.null(gv)) {
    levels <- sort(unique(data[[gv]]))
    if (length(levels) < 2L) fail("need_two_groups", gv)
    if (length(levels) > 20L) fail("too_many_groups", gv)
    refs <- vapply(levels, function(l) level_ref(gv, l), "")
    for (i in seq_along(levels)) {
      its <- data[[gv]] == levels[[i]]
      steps[[refs[[i]]]] <- put_people(refs[[i]], time[its], happened[its])
    }
  }
  steps[["total"]] <- put_people("total", time, happened)

  # A few round times, for a table that can be read.
  round_times <- pretty(c(0, max(time)), 5)
  round_times <- round_times[round_times > 0 & round_times <= max(time)]
  for (row in names(steps)) {
    s <- steps[[row]]
    for (t in round_times) {
      i <- findInterval(t, s$at)
      # Nobody in this group was followed for that long.
      if (t > s$at[[nrow(s)]] && s$share[[nrow(s)]] > 0) next
      still <- if (i < nrow(s)) s$risk[[i + 1L]] else 0
      put("waiting_shares", sprintf("%s|time%s", row, format(t, digits = 15, trim = TRUE)), time = t, followed = still,
        still_percent = 100 * if (i == 0L) 1 else s$share[[i]],
        low_percent = if (i == 0L) NA_real_ else 100 * s$low[[i]], high_percent = if (i == 0L) NA_real_ else 100 * s$high[[i]])
    }
    # Beyond the last person followed in a group there is nothing to say.
    if (row != "total" || length(steps) == 1L) {
      seen <- s[s$events > 0 | seq_len(nrow(s)) == nrow(s), ]
      for (j in seq_len(nrow(seen))) put(paste0("waiting_curve:", row), sprintf("step%d", j), time = seen$at[[j]], still_percent = 100 * seen$share[[j]])
    }
  }

  if (!is.null(gv)) {
    g <- data[[gv]]
    do.call(put, c(list("logrank", "logrank"), as.list(logrank(time, happened, g))))
    if (length(levels) > 2L) {
      each <- combn(length(levels), 2L)
      tests <- apply(each, 2L, function(two) {
        its <- g %in% levels[two]
        if (!any(happened[its])) return(c(chi2 = NA, df = 1, p = NA))
        logrank(time[its], happened[its], g[its])
      })
      holm <- p.adjust(tests["p", ], "holm")
      for (i in seq_len(ncol(each))) {
        put("logrank_pairs", paste(refs[each[, i]], collapse = "|"), chi2 = tests["chi2", i], df = 1, p = tests["p", i], p_holm = holm[[i]])
      }
    }
  }

  xs <- c(gv, xs)
  if (is.null(xs)) return(invisible())
  f <- read_factors(data, xs)
  fit <- fit_cox(time, happened, f)
  if (is.null(fit)) {
    # The shares above still say something, so this is no failure.
    note("no_cox")
    return(invisible())
  }
  k <- ncol(f$X)
  chi2 <- max(0, 2 * (fit$value - fit$null))
  put("cox_model", "model", chi2 = chi2, df = k, p = pchisq(chi2, k, lower.tail = FALSE), minus2ll = -2 * fit$value,
    concordance = concordance_of(time, happened, drop(f$X %*% fit$b)))
  tied <- anyDuplicated(time[happened]) > 0L
  breslow <- if (tied) fit_cox(time, happened, f, efron = FALSE)
  put_estimates("cox_coefficients", f, fit$b, fit$V, c("hazard_ratio", "hazard_low", "hazard_high"),
    function(name) if (is.null(breslow)) list() else list(hazard_breslow = exp(breslow$b[[name]])))
  if (tied) note("tied_times")
  put_proportional(time, happened, f, fit)
  if (sum(happened) < 10 * k) note("few_events", 10 * k)
  warn_about_overlap(f$X)
}
