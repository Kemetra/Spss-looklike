# Thesis Studio: a construct that changes the strength of an arrow in a PLS-SEM model. Read by analyze_data.R
# after pls.R, whose pls_solve() makes the first estimate.
#
# Written from the published description of the two-stage approach: Chin, Marcolin & Newsted (2003), Information
# Systems Research 14(2); Henseler & Chin (2010), Structural Equation Modeling 17(1); and Becker, Ringle & Sarstedt
# (2018), Journal of Applied Structural Equation Modeling 2(2).
#   Step 1: the model with its arrows only. The arrow of the moderator to the result is one of them.
#   Step 2: the scores of the cause and of the moderator, both standardised, are multiplied. The product joins the
#           causes of the result in a regression on the scores. It is not standardised again, so its coefficient is
#           how much the arrow changes for one standard deviation of the moderator.
#
# Options: moderations=C1:C2:C3 (C2 changes the arrow from C1 to C3)

# NULL when nothing is moderated. `at`: the places of cause, moderator and result.
pls_moderations <- function(m) {
  asked <- strsplit(as.character(opts$moderations), ":", fixed = TRUE)
  if (length(asked) == 0L) return(NULL)
  at <- t(vapply(asked, match, integer(3), m$lv))
  at[order(at[, 3L], at[, 1L], at[, 2L]), , drop = FALSE]
}

# The second step. `scores`: standardised, a row for each person and a column for each construct that takes part.
# Gives `s` with the new arrows, and what belongs to each product. NULL when a product says nothing that the axes do
# not say already, as when nobody stands in one of the four corners of two questions with two answers.
pls_moderate <- function(s, m, scores, at) {
  out <- s
  k <- nrow(at)
  product <- r2_change <- f2 <- vif <- middle <- numeric(k)
  out$beyond <- matrix(0, nrow(scores), length(m$explained), dimnames = list(NULL, m$explained))
  for (l in m$lv[sort(unique(at[, 3L]))]) {
    mine <- which(at[, 3L] == match(l, m$lv))
    from <- m$lv[m$causes[[l]]]
    plain <- seq_along(from)
    P <- scores[, m$lv[at[mine, 1L]], drop = FALSE] * scores[, m$lv[at[mine, 2L]], drop = FALSE]
    centre <- colMeans(P)
    P <- P - rep(centre, each = nrow(P))
    Q <- cbind(scores[, from, drop = FALSE], P)
    n1 <- nrow(Q) - 1
    S <- crossprod(Q) / n1
    y <- crossprod(Q, scores[, l]) / n1
    # Rounding can leave a matrix without an inverse just invertible, and its numbers are noise.
    if (qr(S, tol = 1e-9)$rank < ncol(S)) return(NULL)
    inverse <- solve.default(S, tol = 1e-15)
    b <- drop(inverse %*% y)
    r2 <- sum(b * y)
    extra <- length(from) + seq_along(mine)
    out$B[from, l] <- b[plain]
    out$vif[from, l] <- diag(inverse)[plain]
    out$r2[[l]] <- r2
    out$beyond[, l] <- P %*% b[extra]
    product[mine] <- b[extra]
    middle[mine] <- centre
    # What the explained share loses without the product.
    r2_change[mine] <- b[extra]^2 / diag(inverse)[extra]
    f2[mine] <- r2_change[mine] / (1 - r2)
    vif[mine] <- diag(inverse)[extra] * diag(S)[extra]
  }
  if (anyNA(product) || anyNA(out$B)) return(NULL)
  one <- diag(length(m$lv))
  out$total <- solve.default(one - out$B) - one
  dimnames(out$total) <- dimnames(out$B)
  # The fit is about the arrows alone.
  out$plain <- s
  out$products <- list(b = product, r2_change = r2_change, f2 = f2, vif = vif, middle = middle)
  out
}

# Where on the moderator the arrow is shown: one standard deviation below the average, at it, and above it.
# A question with two answers has no such places, so its answers stand for them.
pls_places <- function(m, scores, data, at) {
  lapply(seq_len(nrow(at)), function(i) {
    x <- scores[, at[i, 2L]]
    items <- m$items[[at[i, 2L]]]
    if (length(items) == 1L && two_values(data[[items]])) {
      return(list(rows = level_ref(items, sort(unique(data[[items]]))), at = NULL))
    }
    wanted <- c(-1, 0, 1)
    kept <- pmin(pmax(wanted, min(x)), max(x))
    if (any(kept != wanted)) note("moderator_end")
    list(rows = c("mean_less_sd", "at_mean", "mean_plus_sd"), at = kept)
  })
}

# The slope of each moderated arrow at each place, the other moderators at their average.
pls_slopes <- function(s, m, at, places, scores) {
  unlist(lapply(seq_len(nrow(at)), function(i) {
    where <- places[[i]]$at
    if (is.null(where)) where <- range(scores[, m$lv[at[i, 2L]]])
    s$B[at[i, 1L], at[i, 3L]] + where * s$products$b[[i]]
  }), use.names = FALSE)
}

# `tested(piece, i)` and `facts(piece, i)` read the bootstrap samples of pls().
pls_put_moderations <- function(s, m, at, places, scores, slopes, tested, facts) {
  refs <- apply(at, 1L, function(a) paste(m$lv[a], collapse = "|"))
  found <- s$products
  for (i in seq_along(refs)) {
    do.call(put, c(list("pls_moderation", refs[[i]], b = found$b[[i]]), tested("products", i),
      list(r2_change = found$r2_change[[i]], f2_product = found$f2[[i]], vif = found$vif[[i]])))
  }
  for (i in seq_along(refs)) {
    do.call(put, c(list("pls_moderation_boot", refs[[i]], b = found$b[[i]]), facts("products", i, found$b[[i]])))
  }
  done <- 0L
  for (i in seq_along(refs)) {
    rows <- places[[i]]$rows
    by <- scores[, at[i, 2L]]
    where <- if (is.null(places[[i]]$at)) range(by) else places[[i]]$at
    x <- scores[, at[i, 1L]]
    ends <- if (two_values(x)) range(x) else pmin(pmax(c(-1, 1), min(x)), max(x))
    # The products are measured from their average, and so is the result.
    start <- -sum(found$b[at[, 3L] == at[i, 3L]] * found$middle[at[, 3L] == at[i, 3L]])
    for (j in seq_along(rows)) {
      slope <- slopes[[done + j]]
      do.call(put, c(list(paste0("pls_slopes:", refs[[i]]), rows[[j]], w_value = if (is.null(places[[i]]$at)) NA_real_ else where[[j]], b = slope), tested("slopes", done + j)))
    }
    for (j in seq_along(rows)) {
      base <- start + s$B[at[i, 2L], at[i, 3L]] * where[[j]]
      put(paste0("pls_slope_lines:", refs[[i]]), rows[[j]], x_low = ends[[1L]], y_low = base + slopes[[done + j]] * ends[[1L]],
        x_high = ends[[2L]], y_high = base + slopes[[done + j]] * ends[[2L]])
    }
    done <- done + length(rows)
  }
}
