# What taking ordered answers for numbers does to the loadings and the fit of a model of axes. Made-up people from a
# model that is known: two axes that go together (.4), three items each, standardised loadings .7. The table is in
# docs/plans/2026-12-26-ordered-answers.md. Needs lavaan. Run: Rscript ordered.R 200
suppressPackageStartupMessages(library(lavaan)); set.seed(20261226); reps <- as.integer(commandArgs(TRUE)[1])
cuts <- list(even = function(k) qnorm(seq_len(k - 1) / k), leaning = function(k) qnorm(cumsum(rev(seq_len(k)^1.6) / sum(seq_len(k)^1.6))[-k]))
model <- "A=~i1+i2+i3\nB=~i4+i5+i6\nA~~B"
one <- function(n, k, form) { A <- rnorm(n); B <- .4 * A + sqrt(1 - .16) * rnorm(n); Z <- cbind(A, A, A, B, B, B) * .7 + matrix(rnorm(6 * n), n) * sqrt(.51); X <- if (k == 0) Z else matrix(findInterval(Z, cuts[[form]](k)) + 1, n); X <- as.data.frame(X); names(X) <- paste0("i", 1:6)
  if (any(vapply(X, function(x) length(unique(x)), 0L) < max(2, k))) return(NULL)
  of <- function(m, scaled) { if (is.null(m) || !lavInspect(m, "converged")) return(rep(NA, 5)); z <- standardizedSolution(m); f <- fitMeasures(m); c(mean(z$est.std[z$op == "=~"]), z$est.std[z$op == "~~" & z$lhs == "A" & z$rhs == "B"], f[["pvalue"]] < .05, if (scaled) f[["pvalue.scaled"]] < .05 else NA, f[["cfi"]]) }
  q <- function(...) tryCatch(suppressWarnings(cfa(model, X, std.lv = TRUE, ...)), error = function(e) NULL)
  ml <- of(q(estimator = "MLM"), TRUE); wl <- if (k == 0) rep(NA, 5) else of(q(ordered = names(X), estimator = "WLSMV"), TRUE); c(ml, wl[c(1, 2, 4)]) }
cat("answers form n used | ML (medians): loading, axes, chi2 rejects %, scaled rejects %, CFI | WLSMV: loading, axes, scaled rejects %\n")
for (n in c(100, 200, 400)) for (k in c(0, 2, 3, 4, 5, 7)) for (form in if (k == 0) "even" else names(cuts)) { r <- do.call(rbind, lapply(seq_len(reps), function(i) one(n, k, form))); m <- apply(r, 2, median, na.rm = TRUE); m[c(3, 4, 8)] <- colMeans(r[, c(3, 4, 8)], na.rm = TRUE); cat(k, form, n, nrow(r), "|", sprintf("%.3f %.3f %.1f %.1f %.3f", m[1], m[2], 100 * m[3], 100 * m[4], m[5]), "|", sprintf("%.3f %.3f %.1f", m[6], m[7], 100 * m[8]), "\n") }
