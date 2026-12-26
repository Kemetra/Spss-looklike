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
unit <- function(X) scale(as.matrix(X))[, , drop = FALSE]

# The ends of the interval of an effect, solved from their definition: with an effect of that size, what was seen has
# a chance of 2.5%. effectsize searches for them and can stop too early (seen: up to .002 beside the end), so what it
# says goes along as `plain`. R's own chance of a non-central t loses its digits where an end lies beyond 37, so large
# effects are integrated.
end_at <- function(chance, q, near, wide) uniroot(function(k) chance(k) - q, near + c(-1, 1) * wide, extendInt = "yes", tol = 1e-12)$root
far_t <- function(t, df) { chance <- function(l) integrate(function(u) pnorm(t * u - l) * dchisq(df * u^2, df) * 2 * df * u, max(0, 1 - 8 / sqrt(2 * df)), 1 + 8 / sqrt(2 * df), rel.tol = 1e-12, subdivisions = 2000)$value; wide <- 12 * sqrt(1 + t^2 / (2 * df)); vapply(c(.975, .025), function(p) end_at(chance, p, t, wide), 0) }
ends_of_d <- function(t, df, scale) scale * if (abs(t) > 20) far_t(t, df) else suppressWarnings(vapply(c(.975, .025), function(q) end_at(function(k) pt(t, df, k), q, t, 5), 0))
ends_of_f <- function(f, df1, df2) vapply(c(.975, .025), function(q) if (pf(f, df1, df2) <= q) 0 else uniroot(function(k) pf(f, df1, df2, k) - q, c(0, 10 + 10 * f * df1), extendInt = "downX", tol = 1e-12)$root, 0)
put_ends <- function(case, key, v, z) add(case, paste0(key, c("low", "high")), v, c(z$CI_low, z$CI_high))

# The values, and what made them: the file that was read, R, and the packages with their versions.
finish <- function(work) {
  write.table(do.call(rbind, res), file.path(work, paste0("ref_", file_name, ".csv")), sep = ",", row.names = FALSE)
  used <- setdiff(loadedNamespaces(), rownames(installed.packages(priority = "base"))); cell <- function(x) paste0('"', x, '"'); pairs <- function(x) paste0("{", paste0(cell(names(x)), ": ", cell(x), collapse = ", "), "}")
  versions <- vapply(sort(used), function(p) as.character(packageVersion(p)), "")
  writeLines(paste0('{"file": ', cell(file_name), ', "md5": ', cell(tools::md5sum(file.path(work, paste0("d", file_name, ".csv")))), ', "r": ', cell(paste(R.version$major, R.version$minor, sep = ".")), ', "packages": ', pairs(versions), "}"), file.path(work, paste0("ref_", file_name, ".json")))
}
