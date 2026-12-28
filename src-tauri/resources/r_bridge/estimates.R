# Thesis Studio: what the models of answers, counts and waiting times share. Read by analyze_data.R
# after models.R, which defines code_column() and two_values().

MOST_STEPS_UP <- 60L

# The highest point of a likelihood by Newton's method. `look(b)` gives its value, slope and
# information (minus the second derivatives). NULL when there is no highest point: the estimates keep
# growing, because some factor tells the answers apart completely.
climb <- function(b, look) {
  here <- look(b)
  for (i in seq_len(MOST_STEPS_UP)) {
    root <- tryCatch(chol(here$information), error = function(e) NULL)
    if (is.null(root)) return(NULL)
    step <- drop(chol2inv(root) %*% here$slope)
    if (!all(is.finite(step))) return(NULL)
    # The columns are standardised, so a coefficient this large describes a certainty.
    if (max(abs(b)) > 40) return(NULL)
    share <- 1
    repeat {
      there <- look(b + share * step)
      if (is.finite(there$value) && there$value >= here$value - 1e-9 * (1 + abs(here$value))) break
      share <- share / 2
      if (share < 1e-6) return(NULL)
    }
    b <- b + share * step
    here <- there
    if (share == 1 && max(abs(step)) < 1e-9) {
      root <- tryCatch(chol(here$information), error = function(e) NULL)
      if (is.null(root)) return(NULL)
      # Without a highest point the likelihood flattens and the errors explode.
      V <- chol2inv(root)
      if (any(diag(V) > 1e6)) return(NULL)
      return(list(b = b, V = V, value = here$value))
    }
  }
  NULL
}

# The factors as columns of numbers, and the same columns standardised for the search.
read_factors <- function(data, xs) {
  parts <- lapply(xs, function(v) code_column(data[[v]], v))
  names(parts) <- xs
  X <- do.call(cbind, parts)
  if (nrow(X) <= ncol(X) + 1L) fail("too_few_rows")
  rank <- qr(scale(X))
  if (rank$rank < ncol(X)) fail("overlapping_predictors", colnames(X)[[rank$pivot[[rank$rank + 1L]]]])
  standardise(X, parts)
}

standardise <- function(X, parts) {
  middle <- colMeans(X)
  size <- apply(X, 2L, sd)
  list(X = X, parts = parts, names = names(parts), middle = middle, size = size,
    Z = sweep(sweep(X, 2L, middle), 2L, size, "/"))
}

# Columns as they are, without the factors that they come from.
in_one <- function(X) standardise(X, list(all = X))

# Does one person decide a coefficient of such a model? `pull` holds about how far each of them goes without each person,
# `fits(f, rows)` finds the model again and `chance(model, i)` says how likely a model makes the result of person i.
check_people <- function(f, fit, pull, fits, chance) {
  names <- colnames(f$X)
  tests <- function(m) {
    se <- sqrt(diag(m$V))[match(names, colnames(m$V))]
    list(b = m$b[names], se = setNames(se, names), p = setNames(2 * pnorm(-abs(m$b[names] / se)), names))
  }
  now <- tests(fit)
  moves <- pull[, match(names, colnames(fit$V)), drop = FALSE] / rep(now$se, each = nrow(pull))
  colnames(moves) <- names
  warn_about_one_person(f$X, now, moves, function(i) {
    others <- fits(in_one(f$X[-i, , drop = FALSE]), -i)
    if (!is.null(others)) c(tests(others), chance = chance(others, i))
  }, answer = function(i, keep) !is.null(fits(in_one(f$X[-i, keep, drop = FALSE]), -i)))
}

without_factor <- function(f, i) {
  if (length(f$parts) == 1L) return(NULL)
  parts <- f$parts[-i]
  standardise(do.call(cbind, parts), parts)
}

# The first factor that is enough on its own to leave no estimate, if there is one.
name_of_separation <- function(f, fits) {
  stop_at_overlap(f$X)
  alone <- vapply(f$names, function(v) is.null(fits(standardise(f$parts[[v]], f$parts[v]))), NA)
  fail("separated", if (any(alone)) f$names[[which(alone)[[1L]]]] else "")
}

# One line for each column of numbers, and a test for all groups of a category together.
# `more(name)` may add cells to a line.
put_estimates <- function(table, f, b, V, ratio, more = function(name) list()) {
  line <- function(row, name) {
    se <- sqrt(V[name, name])
    w <- (b[[name]] / se)^2
    half <- qnorm(ENDS[[2L]]) * se
    cells <- c(list(table, row, b = b[[name]], se = se, wald = w, df = 1, p = pchisq(w, 1, lower.tail = FALSE)),
      setNames(as.list(if (name == "constant") c(exp(b[[name]]), NA, NA) else exp(b[[name]] + c(0, -half, half))), ratio), more(name))
    do.call(put, cells)
  }
  for (v in f$names) {
    names <- colnames(f$parts[[v]])
    if (length(names) > 1L) {
      w <- sum(b[names] * solve(V[names, names], b[names], tol = 1e-30))
      do.call(put, c(list(table, v, b = NA_real_, se = NA_real_, wald = w, df = length(names), p = pchisq(w, length(names), lower.tail = FALSE)),
        setNames(as.list(rep(NA_real_, 3L)), ratio)))
    }
    for (name in names) line(if (grepl("=", name, fixed = TRUE)) paste(v, name, sep = "|") else name, name)
  }
  if ("constant" %in% names(b)) line("constant", "constant")
}

# Values to imagine for everyone: each group of a category, and a low and a high value of an amount.
scenes <- function(data, f) {
  out <- list()
  for (v in f$names) {
    names <- colnames(f$parts[[v]])
    category <- v %in% opts$categorical
    if (category || two_values(data[[v]])) {
      levels <- sort(unique(data[[v]]))
      for (j in seq_along(levels)) {
        value <- if (category) as.numeric(seq_along(names) == j - 1L) else levels[[j]]
        out[[length(out) + 1L]] <- list(row = paste(v, level_ref(v, levels[[j]]), sep = "|"), columns = names, value = value, at = NA_real_)
      }
    } else {
      for (q in c(0.16, 0.84)) {
        value <- quantile(data[[v]], q, type = 6, names = FALSE)
        out[[length(out) + 1L]] <- list(row = paste0(v, "|", if (q < 0.5) "p16" else "p84"), columns = names, value = value, at = value)
      }
    }
  }
  out
}

imagine <- function(X, scene) {
  X[, scene$columns] <- rep(scene$value, each = nrow(X))
  X
}
