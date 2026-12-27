# A prototype in base R of a model of axes for ordered answers (WLSMV). It is part of a study and not of the app:
# docs/plans/2026-12-26-ordered-answers.md. What it shares with the app it reads from the app itself (sem.R: the
# unknowns of a model, its covariances and their slopes), so its own length says what the app would still need.
#
# Written from the published formulas:
#   cut points and correlations behind the answers   Olsson (1979), in two steps
#   how sure they are, together                      Muthen (1984)
#   the two-dimensional normal distribution          Drezner & Wesolowsky (1990)
#   an empty cell in a table of two by two           Brown & Benedetti (1977): half a person, margins kept
#   diagonal weights and robust standard errors      Muthen, du Toit & Spisic (1997)
#   test of fit with corrected average and spread    Asparouhov & Muthen (2010)
#   which numbers may be equal between groups        Wu & Estabrook (2016)
#   test of one group model against the next         Satorra (2000), corrected as the test of fit

BRIDGE <- file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1L])), "../../src-tauri/resources/r_bridge")
opts <- list()
mode <- "sem"
note <- function(...) invisible()
put <- function(...) invisible()
fail <- function(code, detail = "") stop(paste(code, detail), call. = FALSE)
for (part in c("models.R", "pls.R", "sem.R")) source(file.path(BRIDGE, part), encoding = "UTF-8")

# Points and weights of Gauss and Legendre between 0 and 1.
legendre <- function(points) {
  i <- seq_len(points - 1)
  J <- matrix(0, points, points)
  J[cbind(i, i + 1)] <- J[cbind(i + 1, i)] <- i / sqrt(4 * i^2 - 1)
  e <- eigen(J, symmetric = TRUE)
  list(at = (e$values + 1) / 2, weight = e$vectors[1L, ]^2)
}
RULE <- legendre(24L)

# The shares of a table of answers of two items, and how they move with the correlation r.
# `a`, `b`: the cut points of the two items.
two_items <- function(a, b, r) {
  h <- rep(a, length(b))
  k <- rep(b, each = length(a))
  turn <- asin(r)
  s <- sin(turn * RULE$at)
  under <- exp((outer(h * k, s) - (h^2 + k^2) / 2) / rep(1 - s^2, each = length(h)))
  below <- pnorm(h) * pnorm(k) + drop(under %*% RULE$weight) * turn / (2 * pi)
  # From what lies below each corner to what lies in each cell.
  cells <- function(inside, right, bottom, corner) {
    G <- matrix(0, length(a) + 2L, length(b) + 2L)
    G[seq_along(a) + 1L, ] <- c(numeric(length(a)), inside, right)
    G[length(a) + 2L, ] <- c(0, bottom, corner)
    top <- seq_len(length(a) + 1L)
    left <- seq_len(length(b) + 1L)
    G[top + 1L, left + 1L] - G[top, left + 1L] - G[top + 1L, left] + G[top, left]
  }
  height <- exp(-(h^2 - 2 * r * h * k + k^2) / (2 * (1 - r^2))) / (2 * pi * sqrt(1 - r^2))
  share <- cells(below, pnorm(a), pnorm(b), 1)
  share[share < 1e-12] <- 1e-12
  list(share = share, slope = cells(height, numeric(length(a)), numeric(length(b)), 0))
}

# The correlation behind two items, by maximum likelihood with the cut points held. NA when it still gets better at .99 or
# -.99, as when everybody who chose a rare answer to one item chose the lowest answer to the other. lavaan then gives the
# place where its search stopped, such as -.95, and says nothing.
behind <- function(counts, a, b) {
  if (length(counts) == 4L && any(counts == 0)) counts <- counts + (if (counts[1L] == 0 || counts[4L] == 0) 0.5 else -0.5) * c(1, -1, -1, 1)
  n <- sum(counts)
  look <- function(r) {
    t <- two_items(a, b, r)
    list(r = r, value = sum(counts * log(t$share)), step = sum(counts * t$slope / t$share) / (n * sum(t$slope^2 / t$share)))
  }
  # A first guess with equal steps between the answers.
  x <- seq_len(nrow(counts))
  y <- seq_len(ncol(counts))
  mx <- sum(counts * x) / n
  my <- sum(t(counts) * y) / n
  r <- sum(counts * outer(x - mx, y - my)) / sqrt(sum(counts * (x - mx)^2) * sum(t(counts) * (y - my)^2))
  now <- look(min(max(r, -0.9), 0.9))
  for (round in 1:60) {
    step <- now$step
    repeat {
      if (!is.finite(step) || (abs(now$r) > 0.9899 && step * now$r > 0)) return(NA_real_)
      if (abs(step) < 1e-11) return(now$r)
      if (abs(now$r + step) < 0.99) {
        new <- look(now$r + step)
        if (new$value >= now$value - 1e-9) break
      }
      step <- step / 2
    }
    now <- new
  }
  NA_real_
}

# Cut points, correlations behind the answers, and the covariances of both (times n). `X`: whole numbers from 1 on.
ordered_moments <- function(X) {
  n <- nrow(X)
  p <- ncol(X)
  many <- apply(X, 2L, max)
  cuts <- lapply(seq_len(p), function(i) qnorm(cumsum(tabulate(X[, i], many[[i]]))[-many[[i]]] / n))
  if (!all(is.finite(unlist(cuts))) || any(unlist(lapply(cuts, diff)) <= 0)) fail("answer_nobody_chose")
  place <- split(seq_along(unlist(cuts)), rep(seq_len(p), many - 1))
  # How the logarithm of a share moves with the cut point above it and with the one below it.
  marks <- function(up, down, share, codes, spots, total) {
    out <- matrix(0, length(codes), total)
    top <- codes <= length(spots)
    out[cbind(which(top), spots[codes[top]])] <- (up / share)[top]
    low <- codes > 1L
    out[cbind(which(low), spots[codes[low] - 1L])] <- -(down / share)[low]
    out
  }
  total <- length(unlist(cuts))
  own <- matrix(0, n, total)
  bread <- matrix(0, total, total)
  for (i in seq_len(p)) {
    share <- tabulate(X[, i], many[[i]]) / n
    height <- c(0, dnorm(cuts[[i]]), 0)
    x <- X[, i]
    own <- own + marks(height[x + 1L], height[x], share[x], x, place[[i]], total)
    bread[place[[i]], place[[i]]] <- crossprod(own[, place[[i]], drop = FALSE])
  }
  pairs <- which(lower.tri(diag(p)), arr.ind = TRUE)
  R <- diag(p)
  score <- matrix(0, n, nrow(pairs))
  across <- matrix(0, nrow(pairs), total)
  for (q in seq_len(nrow(pairs))) {
    i <- pairs[q, 1L]
    j <- pairs[q, 2L]
    a <- cuts[[i]]
    b <- cuts[[j]]
    counts <- matrix(tabulate(X[, i] + (X[, j] - 1L) * many[[i]], many[[i]] * many[[j]]), many[[i]])
    r <- behind(counts, a, b)
    if (is.na(r)) fail("no_correlation", paste(colnames(X)[c(i, j)], collapse = "|"))
    R[i, j] <- R[j, i] <- r
    t <- two_items(a, b, r)
    cell <- cbind(X[, i], X[, j])
    s <- (t$slope / t$share)[cell]
    score[, q] <- s
    # The same table seen from the cut points of each item.
    side <- function(mine, other) {
      inner <- pnorm(outer(-r * mine, c(-Inf, other, Inf), `+`) / sqrt(1 - r^2))
      rbind(0, dnorm(mine) * (inner[, -1L, drop = FALSE] - inner[, -ncol(inner), drop = FALSE]), 0)
    }
    first <- side(a, b)
    second <- t(side(b, a))
    share <- t$share[cell]
    x <- X[, i]
    y <- X[, j]
    across[q, ] <- crossprod(s, marks(first[cbind(x + 1L, y)], first[cbind(x, y)], share, x, place[[i]], total) +
      marks(second[cbind(x, y + 1L)], second[cbind(x, y)], share, y, place[[j]], total))
  }
  # Muthen (1984): the cut points first, then the correlations, which inherit the doubt of the cut points.
  first <- own %*% solve(bread)
  second <- (score - first %*% t(across)) / rep(colSums(score^2), each = n)
  each <- cbind(first, second)
  list(n = n, p = p, cuts = cuts, R = R, pairs = pairs, gamma = n * crossprod(each), cut_points = seq_len(total), doubt = n * crossprod(second))
}

# Least squares with weights by Gauss and Newton. `of(x)` gives what the model implies and its slopes.
least_squares <- function(seen, weight, x, of) {
  value <- function(now) sum(weight * (seen - now$is)^2)
  now <- of(x)
  if (is.null(now)) return(NULL)
  for (round in 1:500) {
    WD <- weight * now$slope
    inverse <- sem_inverse(crossprod(now$slope, WD))
    if (is.null(inverse)) return(NULL)
    slope <- drop(crossprod(WD, seen - now$is))
    step <- drop(inverse %*% slope)
    gain <- sum(step * slope)
    if (gain < 1e-14) return(c(list(x = x, inverse = inverse, f = value(now)), now))
    part <- 1
    repeat {
      new <- of(x + part * step)
      if (!is.null(new) && value(new) <= value(now) - 1e-4 * part * gain) break
      part <- part / 2
      if (part < 1e-7) return(if (gain < 1e-9) c(list(x = x, inverse = inverse, f = value(now)), now))
    }
    x <- x + part * step
    now <- new
  }
  NULL
}

# What is left of the weights when the model has taken its part, times the covariances of what was seen.
rest_of <- function(weight, slope, inverse, gamma) {
  WD <- weight * slope
  weight * gamma - WD %*% inverse %*% crossprod(WD, gamma)
}
# Satorra (2000): the same for what a narrower model takes away from a wider one.
change_of <- function(weight, wide, narrow, gamma) {
  WD <- weight * wide$slope
  H <- wide$inverse %*% crossprod(WD, narrow$slope)
  WD %*% (wide$inverse - H %*% solve(crossprod(H, solve(wide$inverse, H)), t(H))) %*% crossprod(WD, gamma)
}
# Asparouhov & Muthen (2010): the average and the spread of a chi-square with the same degrees of freedom.
corrected <- function(chi, df, UG) {
  if (df == 0) return(c(chi2 = 0, df = 0, p = NA))
  a <- sqrt(df / sum(UG * t(UG)))
  value <- a * chi + df - a * sum(diag(UG))
  c(chi2 = value, df = df, p = pchisq(value, df, lower.tail = FALSE))
}
fit_measures <- function(model, base, n, groups = 1) {
  over <- max(model[["chi2"]] - model[["df"]], 0)
  over0 <- max(base[["chi2"]] - base[["df"]], over)
  tilt <- base[["chi2"]] / base[["df"]]
  c(cfi = if (over0 > 0) 1 - over / over0 else 1, tli = (tilt - model[["chi2"]] / model[["df"]]) / (tilt - 1),
    rmsea = if (model[["df"]] > 0) sqrt(groups * over / (model[["df"]] * n)) else NA)
}

# Whole numbers from 1 on, without the answers that nobody chose.
closed_up <- function(X) {
  X[] <- apply(X, 2L, function(x) match(x, sort(unique(x))))
  X
}

# One group. `m`: the model as the app reads it (model_of_axes). As in the app, only people without an empty answer count.
ordered_model <- function(X, m) {
  X <- closed_up(X[complete.cases(X), , drop = FALSE])
  for (v in colnames(X)) if (max(X[, v]) < 2L) fail("constant_column", v)
  # The spread of the only item of an axis is not in the correlations, so such an axis cannot be placed.
  if (any(lengths(m$items) < 2L)) fail("axis_of_one_item", m$lv[lengths(m$items) < 2L][[1L]])
  s <- ordered_moments(X)
  u <- sem_unknowns(m)
  u <- u[!(u$kind == "T" & u$i == u$j), ]
  a <- sem_layout(m, u)
  if (nrow(u) > nrow(s$pairs)) fail("too_many_unknowns")
  of <- function(x) {
    M <- tryCatch(sem_matrices(x, a), error = function(e) NULL)
    if (is.null(M) || !all(is.finite(M$S))) return(NULL)
    d <- sem_directions(M, a$columns)
    i <- s$pairs[, 1L]
    j <- s$pairs[, 2L]
    slope <- (d$U[i, , drop = FALSE] * d$V[j, , drop = FALSE] + d$V[i, , drop = FALSE] * d$U[j, , drop = FALSE]) * rep(d$half, each = length(i))
    list(is = M$S[s$pairs], slope = slope, M = M)
  }
  seen <- s$R[s$pairs]
  weight <- 1 / diag(s$doubt)
  fit <- least_squares(seen, weight, sem_start(s$R, m, a), of)
  if (is.null(fit)) fail("no_solution")
  # As in sem.R: two numbers that only count together give a table of slopes with nothing left in one direction.
  info <- crossprod(fit$slope, weight * fit$slope)
  if (min(eigen(info / tcrossprod(sqrt(diag(info))), TRUE, TRUE)$values) < 1e-9) fail("not_identified")
  middle <- crossprod(weight * fit$slope, s$doubt %*% (weight * fit$slope))
  spread <- fit$inverse %*% middle %*% fit$inverse
  # lavaan since 0.7-3 also counts how the slopes themselves move ("observed" in place of "expected"). It counts everybody
  # there, and one person less in the rest.
  pull <- function(x) {
    there <- of(x)
    -drop(crossprod(there$slope, weight * (seen - there$is)))
  }
  bend <- vapply(seq_along(fit$x), function(r) {
    e <- replace(numeric(length(fit$x)), r, 1e-5)
    (pull(fit$x + e) - pull(fit$x - e)) / 2e-5
  }, fit$x)
  bend <- tryCatch(solve((bend + t(bend)) / 2), error = function(e) NULL)
  observed <- if (!is.null(bend)) bend %*% middle %*% bend * (s$n / (s$n - 1))^2
  df <- length(seen) - nrow(u)
  # As lavaan does, the test and the errors count one person less.
  n <- s$n - 1
  test <- corrected(n * fit$f, df, rest_of(weight, fit$slope, fit$inverse, s$doubt))
  base <- corrected(n * sum(weight * seen^2), length(seen), weight * s$doubt)
  M <- fit$M
  diag(M$S) <- 1
  z <- sem_standard(M)
  communal <- rowSums((M$L %*% M$C) * M$L)
  # Standard errors of the standardised loadings and links, by the slopes of the standardised values.
  standard <- function(x) {
    M <- sem_matrices(x, a)
    width <- sqrt(diag(M$C))
    c((M$L %*% diag(width, a$k))[m$member == 1], (M$C / tcrossprod(width))[lower.tri(M$C)])
  }
  J <- vapply(seq_along(fit$x), function(r) {
    e <- replace(numeric(length(fit$x)), r, 1e-5)
    (standard(fit$x + e) - standard(fit$x - e)) / 2e-5
  }, numeric(sum(m$member) + a$k * (a$k - 1) / 2))
  list(moments = s, u = u, x = fit$x, se = sqrt(diag(spread) / n), test = test, chi2 = n * fit$f, base = base,
    fit = c(fit_measures(test, base, n), srmr = sqrt(sum((seen - fit$is)^2) / (s$p * (s$p + 1) / 2))),
    loadings = z$L[m$member == 1], links = z$C[lower.tri(z$C)], standard_se = sqrt(rowSums((J %*% spread) * J) / n),
    observed_se = if (!is.null(observed)) sqrt(rowSums((J %*% observed) * J) / n),
    impossible = any(communal > 1) || any(eigen(M$C, TRUE, TRUE)$values < 0))
}

# Several groups, for items with three answers or more. Each step keeps the equalities of the one before. Only for axes that
# all go together, without arrows and without errors that go together.
ORDERED_STEPS <- c("pattern", "cuts", "loadings", "intercepts")
ordered_groups <- function(X, group, m, steps = ORDERED_STEPS) {
  if (length(opts$errors) > 0L) fail("joined_errors_in_groups")
  each <- lapply(split(seq_len(nrow(X)), group), function(rows) ordered_moments(X[rows, , drop = FALSE]))
  G <- length(each)
  p <- each[[1L]]$p
  k <- length(m$lv)
  cuts <- lengths(each[[1L]]$cuts)
  if (any(vapply(each, function(s) !identical(lengths(s$cuts), cuts), TRUE))) fail("other_answers_in_group")
  if (any(cuts < 2L)) fail("two_answers_only")
  n <- vapply(each, `[[`, 0, "n") - 1
  of_item <- rep(seq_len(p), cuts)
  first <- match(vapply(m$items, function(b) b[[1L]], ""), rownames(m$member))
  axis <- max.col(m$member)
  loose <- setdiff(seq_len(p), first)
  joined <- which(lower.tri(diag(k), diag = TRUE), arr.ind = TRUE)
  pairs <- each[[1L]]$pairs
  seen <- unlist(lapply(each, function(s) c(unlist(s$cuts), s$R[pairs])))
  weight <- unlist(lapply(each, function(s) (s$n - 1) / diag(s$gamma)))
  size <- length(seen) / G
  gamma <- matrix(0, length(seen), length(seen))
  for (g in seq_len(G)) gamma[(g - 1L) * size + seq_len(size), (g - 1L) * size + seq_len(size)] <- each[[g]]$gamma / n[[g]]

  alone <- lapply(each, function(s) sem_start(s$R, m, sem_layout(m, sem_unknowns(m))))
  u <- sem_unknowns(m)
  results <- list()
  for (step in steps) {
    at <- match(step, ORDERED_STEPS)
    # The names of the numbers of each group: cut points, loadings, covariances of the axes, scales, intercepts, averages.
    own <- function(name, g, free) if (free) paste(name, g, sep = "@") else name
    names <- lapply(seq_len(G), function(g) list(
      cut = own(paste("cut", seq_along(of_item)), g, at < 2L), load = own(paste("load", loose), g, at < 3L),
      cov = own(paste("cov", seq_len(nrow(joined))), g, TRUE), scale = if (at > 1L && g > 1L) own(paste("scale", seq_len(p)), g, TRUE),
      shift = if (at %in% 2:3 && g > 1L) own(paste("shift", seq_len(p)), g, TRUE), mean = if (at > 3L && g > 1L) own(paste("mean", seq_len(k)), g, TRUE)))
    labels <- unique(unlist(names))
    of <- function(x) {
      parts <- lapply(seq_len(G), function(g) {
        here <- lapply(names[[g]], match, labels)
        get <- function(part, else_) if (is.null(names[[g]][[part]])) else_ else x[here[[part]]]
        L <- m$member
        L[cbind(loose, axis[loose])] <- get("load")
        l <- L[cbind(seq_len(p), axis)]
        C <- matrix(0, k, k)
        C[joined] <- C[joined[, 2:1]] <- get("cov")
        scale <- get("scale", rep(1, p))
        shift <- get("shift", numeric(p))
        mean <- get("mean", numeric(k))
        cut <- get("cut")
        apart <- cut - shift[of_item] - (l * mean[axis])[of_item]
        i <- pairs[, 1L]
        j <- pairs[, 2L]
        between <- C[cbind(axis[i], axis[j])]
        D <- matrix(0, size, length(x))
        top <- seq_along(of_item)
        low <- length(top) + seq_along(i)
        add <- function(rows, columns, by) {
          ok <- !is.na(columns)
          D[cbind(rows, columns)[ok, , drop = FALSE]] <<- D[cbind(rows, columns)[ok, , drop = FALSE]] + by[ok]
        }
        load <- match(seq_len(p), loose)
        load <- here$load[load]
        D[cbind(top, here$cut)] <- scale[of_item]
        if (!is.null(here$shift)) add(top, here$shift[of_item], -scale[of_item])
        if (!is.null(here$mean)) add(top, here$mean[axis[of_item]], -(scale * l)[of_item])
        add(top, load[of_item], -(scale * mean[axis])[of_item])
        implied <- scale[i] * scale[j] * l[i] * l[j] * between
        add(low, load[i], scale[i] * scale[j] * l[j] * between)
        add(low, load[j], scale[i] * scale[j] * l[i] * between)
        cell <- matrix(0L, k, k)
        cell[joined] <- cell[joined[, 2:1]] <- seq_len(nrow(joined))
        add(low, here$cov[cell[cbind(axis[i], axis[j])]], scale[i] * scale[j] * l[i] * l[j])
        if (!is.null(here$scale)) {
          add(top, here$scale[of_item], apart)
          add(low, here$scale[i], scale[j] * l[i] * l[j] * between)
          add(low, here$scale[j], scale[i] * l[i] * l[j] * between)
        }
        list(is = c(scale[of_item] * apart, implied), slope = D)
      })
      list(is = unlist(lapply(parts, `[[`, "is")), slope = do.call(rbind, lapply(parts, `[[`, "slope")))
    }
    start <- unlist(lapply(seq_len(G), function(g) {
      from <- alone[[g]]
      cov <- vapply(seq_len(nrow(joined)), function(r) from[u$kind == "P" & ((u$i == joined[r, 1L] & u$j == joined[r, 2L]) | (u$i == joined[r, 2L] & u$j == joined[r, 1L]))], 0)
      setNames(c(unlist(each[[g]]$cuts), from[u$kind == "L"][match(loose, u$i[u$kind == "L"])], cov, if (at > 1L && g > 1L) rep(1, p),
        if (at %in% 2:3 && g > 1L) numeric(p), if (at > 3L && g > 1L) numeric(k)), unlist(names[[g]]))
    }))
    fit <- least_squares(seen, weight, vapply(labels, function(l) mean(start[names(start) == l]), 0), of)
    if (is.null(fit)) fail("no_solution", step)
    df <- length(seen) - length(labels)
    UG <- rest_of(weight, fit$slope, fit$inverse, gamma)
    test <- corrected(fit$f, df, UG)
    one <- list(test = test, chi2 = fit$f, fit_of = fit, labels = labels)
    links <- rep(rep(c(FALSE, TRUE), c(length(of_item), nrow(pairs))), G)
    base <- corrected(sum((weight * seen^2)[links]), sum(links), (weight * gamma)[links, links])
    one$fit <- fit_measures(test, base, sum(n), G)
    if (at > 3L) {
      spread <- fit$inverse %*% crossprod(weight * fit$slope, gamma %*% (weight * fit$slope)) %*% fit$inverse
      means <- grep("^mean", labels)
      one$means <- data.frame(name = labels[means], mean = fit$x[means], se = sqrt(diag(spread))[means])
    }
    if (length(results) > 0L) {
      before <- results[[length(results)]]
      more <- df - before$test[["df"]]
      if (more > 0) one$change <- corrected(fit$f - before$chi2, more, change_of(weight, before$fit_of, fit, gamma))
    }
    results[[step]] <- one
  }
  results
}
