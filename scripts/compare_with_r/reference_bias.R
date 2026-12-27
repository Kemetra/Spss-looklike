# Reference values for common-method bias. Read by reference.R, which holds cc() and add(). One component comes from prcomp(),
# the axis from the shared part of the items step by step, the overlap from one regression for each axis, and the bias that
# would be needed from a search for the place where the corrected correlation (Lindell & Whitney, 2001) stops being clear.
bias_case <- function(case) {
  axes <- list(A = c("i1", "i2", "i3"), B = c("i4", "i5", "i6"), X = c("x1", "x2"), Y = "y")
  if (s %% 2 == 0) axes <- axes[1:2]
  items <- unlist(axes); d <- do.call(cc, as.list(unname(items))); k <- length(items); n <- nrow(d)
  size <- prcomp(d[items], scale. = TRUE)$sdev^2; put(case, "one_factor", "one_component", eigenvalue = size[1], percent = 100 * size[1] / sum(size))
  R <- cor(d[items]); h <- vapply(items, function(v) summary(lm(reformulate(setdiff(items, v), v), d))$r.squared, 0)
  repeat { S <- R; diag(S) <- h; e <- eigen(S); now <- e$values[1] * e$vectors[, 1]^2; moved <- max(abs(now - h)); h <- now; if (any(h > 1)) break; if (moved < .001) break }
  if (all(h <= 1)) put(case, "one_factor", "one_axis", eigenvalue = sum(h), percent = 100 * mean(h))
  S <- as.data.frame(lapply(axes, function(v) Reduce(`+`, d[v]) / length(v)))
  for (a in names(axes)) { r2 <- summary(lm(reformulate(setdiff(names(axes), a), a), S))$r.squared; put(case, "axis_overlap", a, items = length(axes[[a]]), r2 = r2, vif = 1 / (1 - r2)) }
  for (p in combn(names(axes), 2, simplify = FALSE)) {
    test <- cor.test(S[[p[1]]], S[[p[2]]]); r <- test$estimate[[1]]; key <- paste(p, collapse = "|"); put(case, "axis_bias", key, r = r, p = test$p.value)
    left <- function(m) { a <- (r - m) / (1 - m); 2 * pt(-abs(a * sqrt((n - 3) / (1 - a^2))), n - 3) - .05 }
    if (r > 0 && left(0) < 0) put(case, "axis_bias", key, needed = uniroot(left, c(0, r), tol = 1e-14)$root)
  }
}
