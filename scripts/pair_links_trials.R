# How often does the comparison of the two people of a pair report a difference where there is none? 5 in 100 is right. The table
# in docs/plans/2026-12-29-pair-links.md. Base R, with the formula of the app itself; run it from the root of the repository.
# A few seconds.
for (part in parse("src-tauri/resources/r_bridge/pair_links.R")) eval(part)
set.seed(1)

# One sample of `n` pairs. Both people have the same link (0.4) with each of their own factors, and none with those of the other.
# The second person's errors are `wide` times as large, and the errors of the two go together by `r`. The answers of the first
# factor go together by .5.
one <- function(n, factors, wide, r) {
  x <- matrix(rnorm(2 * n * factors), n)
  x[, 2] <- 0.5 * x[, 1] + sqrt(0.75) * x[, 2]
  e <- matrix(rnorm(2 * n), n)
  e[, 2] <- wide * (r * e[, 1] + sqrt(1 - r^2) * e[, 2])
  y <- 0.4 * x[, 1:2] + e
  X <- cbind(1, x)
  inner <- solve(crossprod(X))
  b <- inner %*% crossprod(X, y)
  df <- n - ncol(X)
  d <- gap_between(c(b[2, 1], b[3, 2]), inner[2:3, 2:3], crossprod(y - X %*% b) / df, df)
  t <- -abs(d$gap / d$se)
  c(app = 2 * pt(t, d$df), normal = 2 * pnorm(t), strangers = 2 * pt(t, 2 * df), pairs = 2 * pt(t, df)) < 0.05
}

trials <- 4000
cat("pairs factors spread together | app, normal curve, 2n - 2q, n - q\n")
for (n in c(12, 20, 40)) for (factors in 1:2) for (wide in c(1, 3)) for (r in c(0, 0.6)) {
  cat(n, factors, wide, r, "|", sprintf("%.1f", 100 * rowMeans(replicate(trials, one(n, factors, wide, r)))), "\n")
}
