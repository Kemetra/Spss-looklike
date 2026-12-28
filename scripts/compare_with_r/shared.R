# What every reference script needs. `value` follows the rule of the app where the two differ on purpose, and `plain`
# is then what the package says by itself (gate.py lists these rules). `within` is only for numbers that chance
# takes part in: how far apart two runs with other random draws may be. A package that stops is written down as
# well: silence would look like agreement.
res <- list()
add <- function(case, key, v, plain = NA, within = NA) res[[length(res) + 1]] <<- data.frame(seed = file_name, case = case, key = key, value = as.numeric(v), plain = as.character(plain), within = within)
# The names of the values are the names of the app's columns, so the key says where the number has to stand.
put <- function(.case, .table, .row, ...) { v <- c(...); for (n in names(v)) add(.case, paste(.table, .row, n, sep = "/"), v[[n]]) }
# The cases that are named after the file and the folder are not worked out (they take the longest).
skipped <- commandArgs(TRUE)[-(1:2)]
try1 <- function(case, e) invisible(if (!(case %in% skipped)) tryCatch(e, error = function(x) add(case, "_failed", NA, substr(gsub("\\s+", " ", conditionMessage(x)), 1, 80))))
same_draws <- function(seed) set.seed(seed, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
# The people who answered all of these questions.
cc <- function(...) { d <- D[c(...)]; droplevels(d[complete.cases(d),]) }
I <- paste0("i",1:6)
unit <- function(X) scale(as.matrix(X))[, , drop = FALSE]

# The ends of the interval of an effect, solved from their definition: with an effect of that size, what was seen has
# a chance of 2.5%. effectsize searches for them and can stop too early (seen: up to .002 beside the end), so what it
# says goes along as `plain`. R's own chance of a non-central t loses its digits where an end lies beyond 37, so large
# effects are integrated.
end_at <- function(chance, q, near, wide) uniroot(function(k) chance(k) - q, near + c(-1, 1) * wide, extendInt = "yes", tol = 1e-12)$root
far_t <- function(t, df) { chance <- function(l) integrate(function(u) pnorm(t * u - l) * dchisq(df * u^2, df) * 2 * df * u, max(0, 1 - 8 / sqrt(2 * df)), 1 + 8 / sqrt(2 * df), rel.tol = 1e-12, subdivisions = 2000)$value; wide <- 12 * sqrt(1 + t^2 / (2 * df)); vapply(c(.975, .025), function(p) end_at(chance, p, t, wide), 0) }
ends_of_d <- function(t, df, scale) scale * if (abs(t) > 20) far_t(t, df) else suppressWarnings(vapply(c(.975, .025), function(q) end_at(function(k) pt(t, df, k), q, t, 5), 0))
ends_of_f <- function(f, df1, df2) vapply(c(.975, .025), function(q) if (pf(f, df1, df2) <= q) 0 else uniroot(function(k) pf(f, df1, df2, k) - q, c(0, 10 + 10 * f * df1), extendInt = "downX", tol = 1e-12)$root, 0)
ends_of_chi <- function(x, df, at = c(.975, .025)) vapply(at, function(q) if (pchisq(x, df) <= q) 0 else uniroot(function(k) pchisq(x, df, k) - q, c(0, 10 + 10 * x), extendInt = "downX", tol = 1e-12)$root, 0)
# Of a partial eta squared, a share of the people and the comparisons (Steiger, 2004). The app never lets one end below the value itself, and shows no interval instead of [0, 0].
ends_of_eta <- function(f, df1, df2) { far <- ends_of_f(f, df1, df2); if (far[2] == 0) return(c(NA, NA)); far <- far / (far + df1 + df2 + 1); c(far[1], max(far[2], f * df1 / (f * df1 + df2))) }
# By hand, as no package has these: Wilson's interval for a chance whose estimate has the variance v, solved from its definition.
ends_of_chance <- function(p, v, df) { far <- function(t) (p - t)^2 - qt(.975, df)^2 * v * t * (1 - t) / (p * (1 - p)); c(uniroot(far, c(0, p), tol = 1e-14)$root, uniroot(far, c(p, 1), tol = 1e-14)$root) }
# How much a number moves when one row is left out.
moves <- function(n, without) { x <- vapply(seq_len(n), without, 0); (n - 1) / n * sum((x - mean(x))^2) }
# Two groups: every person of one against every person of the other.
ends_of_two <- function(x, y) {
  M <- (sign(outer(x, y, "-")) + 1) / 2; p <- mean(M); a <- var(rowMeans(M)) / length(x); b <- var(colMeans(M)) / length(y)
  if (p %in% 0:1) return(c(NA, NA)); 2 * ends_of_chance(p, a + b, (a + b)^2 / (a^2 / (length(x) - 1) + b^2 / (length(y) - 1))) - 1
}
ends_of_moved <- function(d) { of <- function(d) { r <- rank(abs(d)); sum(r[d > 0]) / sum(r) }; p <- of(d); n <- length(d); if (p %in% 0:1) return(if (p == 1) c(2 * .025^(1 / n) - 1, 1) else c(-1, 1 - 2 * .025^(1 / n))); 2 * ends_of_chance(p, moves(n, function(i) of(d[-i])), n - 1) - 1 }
ends_of_w <- function(X) {
  R <- t(apply(X, 1, rank)); n <- nrow(R); k <- ncol(R); of <- function(R) sum((colMeans(R) - (k + 1) / 2)^2) * nrow(R) / sum((R - (k + 1) / 2)^2); w <- of(R)
  one <- ends_of_eta((n - 1) * w / (1 - w), k - 1, (n - 1) * (k - 1)); if (anyNA(one)) one <- c(0, w); two <- ends_of_chance(w, moves(n, function(i) of(R[-i, , drop = FALSE])), n - 1); c(min(one[1], two[1]), max(one[2], two[2]))
}
put_low_high <- function(case, table, row, v, of = "ci") put(case, table, row, setNames(v, paste0(of, c("_low", "_high"))))
put_ends <- function(case, key, v, z) add(case, paste0(key, c("low", "high")), v, c(z$CI_low, z$CI_high))

# The first item gives the axis its unit. One that goes against the others would turn the axis round, and the app then
# takes the next. Here every way of turning the items is tried, and the way with the largest total variance counts.
leading <- function(v, d) {W<-as.matrix(expand.grid(rep(list(c(1,-1)),length(v)))); w<-W[which.max(rowSums((W%*%cov(d[v]))*W)),]; if(2*sum(w<0)>length(v)||(2*sum(w<0)==length(v)&&w[1]<0)) w<- -w; l<-which(w>0)[1]; c(v[l],v[-l])}

# What the models of axes print of a column, of a square, and of the people.
# The test of the normal shape divides the spread by n here, as SmartPLS does: the package's own test with that spread in it.
spread_n <- function(x) sqrt(mean((x - mean(x))^2))
cvm_on_n <- nortest::cvm.test; environment(cvm_on_n) <- list2env(list(sd = spread_n), parent = environment(cvm_on_n))
describe <- function(case, table, X) for (v in colnames(X)) {
  x <- X[, v]; if (sd(x) < 1e-10) next
  put(case, table, v, mean = mean(x), median = median(x), min = min(x), max = max(x), sd_n = spread_n(x), skewness = psych::skew(x, type = 2), kurtosis = psych::kurtosi(x, type = 2))
  normal <- function(test) { q <- suppressWarnings(test(x)); c(q$statistic[[1]], q$p.value) }; if (length(x) > 7) add(case, paste(table, v, c("cvm", "cvm_p"), sep = "/"), normal(cvm_on_n), normal(nortest::cvm.test))
}
whole_square <- function(case, table, M) for (r in rownames(M)) put(case, table, r, M[r, ])
# Of the people the first three and the last. The app counts the rows as a spreadsheet does, where the names of the columns are the first.
some_people <- function(case, table, M) for (i in c(1:3, nrow(M))) put(case, table, paste0("row", as.integer(rownames(M)[i]) + 1), setNames(M[i, ], colnames(M)))

# The values, and what made them: the file that was read, R, and the packages with their versions.
finish <- function(work) {
  write.table(do.call(rbind, res), file.path(work, paste0("ref_", file_name, ".csv")), sep = ",", qmethod = "double", row.names = FALSE)
  used <- setdiff(loadedNamespaces(), rownames(installed.packages(priority = "base"))); cell <- function(x) paste0('"', x, '"'); pairs <- function(x) paste0("{", paste0(cell(names(x)), ": ", cell(x), collapse = ", "), "}")
  versions <- vapply(sort(used), function(p) as.character(packageVersion(p)), "")
  writeLines(paste0('{"file": ', cell(file_name), ', "md5": ', cell(tools::md5sum(file.path(work, paste0("d", file_name, ".csv")))), ', "r": ', cell(paste(R.version$major, R.version$minor, sep = ".")), ', "packages": ', pairs(versions), "}"), file.path(work, paste0("ref_", file_name, ".json")))
}
