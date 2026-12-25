# Thesis Studio: what was the result never seen without? (necessary condition analysis). Read by
# analyze_data.R.
#
# In a drawing of the result against a factor, a must-have shows as an empty corner: nobody has a high
# result with little of the factor. The leading border is the staircase that nobody stands above
# (CE-FDH). The straight line through its corners (CR-FDH) is given beside it. The size is the empty
# area as a part of the whole drawing (Dul, 2016), and its p-value comes from shuffling the result
# among the people (Dul, van der Laan and Kuik, 2020).

MUST_SEED <- 20261225L
MUST_SHUFFLES <- 9999L
# The drawing is made of counts, so that no single person is stored with the result.
MUST_CELLS <- c(across = 12L, up = 10L)

must_have <- function(data) {
  yv <- opts$outcome
  xs <- opts$predictors
  data <- complete_rows(data[c(yv, xs)])
  if (nrow(data) < 10L) fail("too_few_rows")
  y <- data[[yv]]
  if (is_constant(y)) fail("constant_column", yv)
  # When a low value is the must-have, the axis is turned round and turned back at the end.
  turn <- if (identical(opts$task, "low")) -1 else 1
  # With many people or factors, fewer shuffles keep the wait short; p is still sure to about .01.
  shuffles <- if (nrow(data) * length(xs) > 3000L) 1999L else MUST_SHUFFLES
  note("shuffles", shuffles)
  levels <- seq(0, 100, by = 10)
  wanted <- min(y) + levels / 100 * (max(y) - min(y))
  # The last step must be the highest result itself, not a rounded copy of it.
  wanted[[length(wanted)]] <- max(y)
  needed <- list()
  p <- numeric()
  set.seed(MUST_SEED, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
  orders <- NULL
  found <- list()
  for (v in xs) {
    x <- data[[v]]
    if (is_constant(x)) fail("constant_column", v)
    x <- turn * x
    border <- must_border(x, y)
    by_chance <- must_shuffled(x, y, shuffles)
    # Two areas that are equal on paper can differ in the last digits.
    beat <- function(col, own) (1 + sum(by_chance[, col] >= own - 1e-10)) / (shuffles + 1)
    found[[v]] <- list(border = border, p = beat(1L, border$steps), p_line = beat(2L, border$line), one = must_without_one(x, y, border))
    p[[v]] <- found[[v]]$p
    needed[[v]] <- vapply(wanted, function(w) must_level(border, w), 0) * turn
  }
  holm <- p.adjust(p, "holm")
  for (i in seq_along(xs)) {
    f <- found[[i]]
    cells <- list("must_effects", xs[[i]], steps_d = f$border$steps, p = f$p)
    if (length(xs) > 1L) cells$p_holm <- holm[[i]]
    do.call(put, c(cells, line_d = f$border$line, line_p = f$p_line, without_one = f$one, above_line = f$border$above))
  }
  for (i in seq_along(levels)) {
    do.call(put, c(list("must_levels", paste0("level", levels[[i]]), y_value = wanted[[i]]), lapply(needed, function(n) n[[i]])))
  }
  for (v in xs) must_drawing(v, data[[v]], y, found[[v]]$border, turn)
}

# The corners of the staircase, the empty area above it, and the straight line through the corners.
must_border <- function(x, y) {
  tops <- must_tops(x, y)
  must_sizes(tops$x, tops$top, min(y))
}

# The highest result among the people with this much of the factor or less.
must_tops <- function(x, y) {
  o <- order(x, y)
  last <- !duplicated(x[o], fromLast = TRUE)
  list(x = x[o][last], top = cummax(y[o])[last])
}

must_sizes <- function(x, top, lowest) {
  k <- length(x)
  highest <- top[[k]]
  whole <- (x[[k]] - x[[1L]]) * (highest - lowest)
  empty <- sum(diff(x) * (highest - top[-k]))
  corner <- c(TRUE, diff(top) > 0)
  cx <- x[corner]
  cy <- top[corner]
  slope <- intercept <- NA_real_
  line <- 0
  above <- NA_real_
  if (length(cx) > 1L) {
    slope <- sum((cx - mean(cx)) * cy) / sum((cx - mean(cx))^2)
    intercept <- mean(cy) - slope * mean(cx)
    # The line inside the drawing: flat below its bottom and above its top.
    turns <- (c(lowest, highest) - intercept) / slope
    at <- sort(c(x[[1L]], x[[k]], turns[turns > x[[1L]] & turns < x[[k]]]))
    gap <- highest - pmin(highest, pmax(lowest, intercept + slope * at))
    line <- sum(diff(at) * (gap[-1L] + gap[-length(gap)]) / 2) / whole
    above <- sum(cy > intercept + slope * cx + 1e-9 * abs(highest - lowest))
  }
  list(steps = empty / whole, line = line, above = above, x = cx, y = cy, slope = slope, intercept = intercept)
}

# The least of the factor that somebody with at least this result has; missing when the least of all is enough.
must_level <- function(border, wanted) {
  i <- which(border$y >= wanted - 1e-10 * max(1, abs(wanted)))[[1L]]
  if (i == 1L) NA_real_ else border$x[[i]]
}

must_shuffled <- function(x, y, times) {
  o <- order(x)
  x <- x[o]
  last <- !duplicated(x, fromLast = TRUE)
  ux <- x[last]
  lowest <- min(y)
  t(vapply(seq_len(times), function(i) {
    s <- must_sizes(ux, cummax(y[sample.int(length(y))])[last], lowest)
    c(s$steps, s$line)
  }, c(0, 0)))
}

# Only the people at a corner hold the border up. The answer without the one who changes it most.
must_without_one <- function(x, y, border) {
  sizes <- vapply(seq_along(border$x), function(i) {
    out <- which(x == border$x[[i]] & y == border$y[[i]])
    if (length(out) != 1L || is_constant(x[-out]) || is_constant(y[-out])) return(NA_real_)
    must_border(x[-out], y[-out])$steps
  }, 0)
  if (all(is.na(sizes))) return(border$steps)
  sizes[[which.max(abs(sizes - border$steps))]]
}

must_drawing <- function(v, x, y, border, turn) {
  for (i in seq_along(border$x)) put(paste0("must_steps:", v), paste0("step", i), x = turn * border$x[[i]], y_value = border$y[[i]])
  if (!is.na(border$slope)) put(paste0("must_line:", v), "line", slope = turn * border$slope, intercept = border$intercept)
  cell <- function(z, k) pmin(k, 1L + floor(k * (z - min(z)) / (max(z) - min(z))))
  middle <- function(z, i, k) min(z) + (as.numeric(i) - 0.5) / k * (max(z) - min(z))
  a <- cell(x, MUST_CELLS[["across"]])
  u <- cell(y, MUST_CELLS[["up"]])
  counts <- table(a, u)
  row <- 0L
  for (i in rownames(counts)) for (j in colnames(counts)) if (counts[i, j] > 0L) {
    row <- row + 1L
    # The people of a cell stand where one of them is. The middle of the cell can lie in the empty corner.
    here <- which(a == as.numeric(i) & u == as.numeric(j))
    far <- ((x[here] - middle(x, i, MUST_CELLS[["across"]])) / (max(x) - min(x)))^2 + ((y[here] - middle(y, j, MUST_CELLS[["up"]])) / (max(y) - min(y)))^2
    one <- here[[which.min(far)]]
    put(paste0("must_cells:", v), paste0("cell", row), x = x[[one]], y_value = y[[one]], n = counts[i, j])
  }
  put(paste0("must_edges:", v), "edges", x_min = min(x), x_max = max(x), y_min = min(y), y_max = max(y))
}
