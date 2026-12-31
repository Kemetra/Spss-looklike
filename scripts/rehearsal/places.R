# A linear regression for people inside few places (branches, schools, gardens, regions).
# Run it on the page "R scripts" of Thesis Studio, with your file open. It needs base R only (4.0 or later).
#
# What it does
#   - Ordinary least squares, with standard errors that take each place as one piece: CR2 (Bell and
#     McCaffrey 2002) with Satterthwaite degrees of freedom, as in Pustejovsky and Tipton (2018).
#   - A wild cluster bootstrap test of "this coefficient is zero" (Cameron, Gelbach and Miller 2008),
#     with Rademacher weights (+1 or -1 for a whole place) or Webb's six weights for very few places.
#   - Prints a table and writes places.csv, one row for each tested coefficient.
#   - With "rademacher" weights and few places (13 or fewer for 9999 draws), every pattern of +1 and -1
#     is used once instead of random draws. The row then says draws=2^places (4096 for 12 places),
#     enumerated=yes and seed=none, whatever draws and seed are filled in below.
#
# What to fill in: the block "Settings" below. Column names are written as in your file, in quotes.
#
# What it does not do
#   - No interaction terms, survey weights, ordered or yes/no results, mixed models or joint tests.
#   - No bootstrap confidence interval. The interval comes from CR2 and its own degrees of freedom,
#     so with very few places it can disagree with the bootstrap p.
#   - It does not choose for you: weights, draws, seed and statistic are used as written below.
#   - It cannot make few places many. Read its warnings. Neither method is reliable when what you test
#     differs in one or two places only.

# ---- Settings: fill these in ----
result <- ""                # the column of the result (numbers)
factors <- c()              # the columns whose effect you want, for example c("hours", "method")
controls <- c()             # other columns to hold constant
categories <- c()           # columns among factors and controls whose numbers are codes of groups
fixed <- c()                # fixed effects: columns of groups (the place itself or another one), or c()
place <- ""                 # the column that says which place each person is in
test <- c()                 # coefficients to test, such as "hours" or "method=new"; c() means all of the factors
level <- 0.95               # level of the confidence interval
weights <- "rademacher"     # "rademacher", or "webb" for very few places
draws <- 9999               # bootstrap draws
seed <- 1                   # seed of the random draws
statistic <- "CR1"          # scaling of the bootstrap t: "CR1" (G/(G-1) * (N-1)/(N-K)) or "CR2"
restricted <- TRUE          # TRUE: the bootstrap data are made with the tested coefficient held at zero
no_answer <- c()            # values that mean no answer, for example c(99, "no answer")
# ---- End of settings ----

refuse <- function(...) stop(..., call. = FALSE)
quoted <- function(x) paste0("\"", x, "\"", collapse = ", ")
one_of <- function(x, choices) is.character(x) && length(x) == 1L && x %in% choices
# Whole numbers in digits: as.character() writes 100000 as 1e+05.
written <- function(x) {
  if (!is.numeric(x)) return(as.character(x))
  ifelse(x == round(x) & abs(x) < 1e15, sprintf("%.0f", x), as.character(x))
}

# -- The settings --------------------------------------------------------------
if (!exists("data") || !is.data.frame(data)) refuse("No data: open your file before you run this script.")
if (!is.character(result) || length(result) != 1L || !nzchar(result)) refuse("Fill in `result`: the column of the result.")
if (!is.character(place) || length(place) != 1L || !nzchar(place)) refuse("The column of places is missing: fill in `place`.")
factors <- as.character(factors)
controls <- as.character(controls)
categories <- as.character(categories)
fixed <- as.character(fixed)
predictors <- c(factors, controls)
if (length(factors) == 0L) refuse("Fill in `factors`: at least one column whose effect you want.")
used <- unique(c(result, predictors, fixed, place))
# places.csv joins names with "+", and accept.R splits its settings at ";".
if (length(split_up <- grep(";", used, value = TRUE, fixed = TRUE)) > 0L) {
  refuse("The name of a column cannot have \";\" in it, which separates settings in accept.R: ", quoted(split_up), ". Rename it in your file.")
}
unknown <- setdiff(c(used, categories), names(data))
if (length(unknown) > 0L) refuse("The file has no column named ", quoted(unknown), ".")
twice <- unique(c(names(data)[duplicated(names(data))], predictors[duplicated(predictors)]))
twice <- intersect(twice, used)
if (length(twice) > 0L) refuse("A column is named twice: ", quoted(twice), ".")
if (result %in% c(predictors, fixed, place)) refuse("The column of the result cannot also explain it or be the place.")
if (length(both <- intersect(predictors, fixed)) > 0L) refuse(quoted(both), " is both a fixed effect and a factor or control.")
if (!one_of(weights, c("rademacher", "webb"))) refuse("`weights` is \"rademacher\" or \"webb\".")
if (!one_of(statistic, c("CR1", "CR2"))) refuse("`statistic` is \"CR1\" or \"CR2\".")
if (!isTRUE(restricted) && !isFALSE(restricted)) refuse("`restricted` is TRUE or FALSE.")
whole <- function(x) is.numeric(x) && length(x) == 1L && is.finite(x) && x == round(x)
if (!whole(draws) || draws < 99 || draws > 1e6) refuse("`draws` is a whole number from 99 to 1000000.")
if (!whole(seed) || abs(seed) > .Machine$integer.max) refuse("`seed` is a whole number.")
if (!is.numeric(level) || length(level) != 1L || !is.finite(level) || level <= 0 || level >= 1) refuse("`level` is between 0 and 1, such as 0.95.")

# -- The rows ------------------------------------------------------------------
# A gap is an empty cell, or a value that is listed in no_answer.
words <- trimws(written(no_answer))
codes <- suppressWarnings(as.numeric(words))
codes <- codes[!is.na(codes)]
column <- function(name) {
  x <- data[[name]]
  if (is.factor(x)) x <- as.character(x)
  if (is.character(x)) {
    # Marked as UTF-8, because the sorting below takes no unmarked letters outside ASCII.
    x <- enc2utf8(x)
    Encoding(x) <- "UTF-8"
    x[trimws(x) %in% c("", words)] <- NA
  } else {
    x <- as.vector(x)
    x[x %in% codes | (is.numeric(x) & !is.finite(x))] <- NA
  }
  x
}
values <- lapply(used, column)
names(values) <- used
full <- Reduce(`&`, lapply(values, function(x) !is.na(x)))
left_out <- sum(!full)
no_place <- sum(is.na(values[[place]]))
values <- lapply(values, function(x) x[full])
people <- sum(full)
if (people == 0L) refuse("No row has a value in every used column.")

# The groups of a column in an order that does not depend on the order of the rows or on the language.
groups_of <- function(x) sort(unique(x), method = "radix")
places <- groups_of(values[[place]])
clusters <- length(places)
if (clusters < 3L) refuse("There are ", clusters, " places. At least 3 are needed, and far more are better.")
where <- match(values[[place]], places)

# A column of numbers, or NULL for a column of groups.
numbers <- function(name) {
  x <- values[[name]]
  if (name %in% categories) return(NULL)
  if (is.numeric(x) || is.logical(x)) return(as.numeric(x))
  read <- suppressWarnings(as.numeric(x))
  if (!anyNA(read)) return(read)
  if (any(!is.na(read))) refuse("Column ", quoted(name), " has both numbers and words. List the words that mean no answer in `no_answer`, or name the column in `categories`.")
  NULL
}
y <- numbers(result)
if (is.null(y)) refuse("The result ", quoted(result), " has to be a column of numbers.")

# -- The design ------------------------------------------------------------------
dummies <- function(x, name, levels) {
  out <- matrix(0, people, length(levels) - 1L)
  for (k in seq_along(levels)[-1L]) out[, k - 1L] <- as.numeric(x == levels[[k]])
  colnames(out) <- if (length(levels) > 1L) paste0(name, "=", written(levels[-1L]))
  out
}
absorbed <- matrix(1, people, 1L, dimnames = list(NULL, "(intercept)"))
for (name in fixed) absorbed <- cbind(absorbed, dummies(values[[name]], name, groups_of(values[[name]])))
# Fixed effects that repeat each other (a region and the branches inside it) are kept once.
q <- qr(absorbed, tol = 1e-7)
absorbed <- absorbed[, sort(q$pivot[seq_len(q$rank)]), drop = FALSE]

own <- matrix(0, people, 0L)
from <- character()
# How each used column was read, to be said at the end: a coded factor that is not in `categories` shows there.
as_numbers <- result
as_categories <- character()
for (name in predictors) {
  x <- numbers(name)
  if (is.null(x)) {
    levels <- groups_of(values[[name]])
    if (length(levels) < 2L) refuse("Column ", quoted(name), " has one value only, so its effect cannot be estimated.")
    more <- dummies(values[[name]], name, levels)
    as_categories <- c(as_categories, paste0(name, " (", length(levels), " groups, compared with ", written(levels[[1L]]), ")"))
  } else {
    as_numbers <- c(as_numbers, name)
    more <- matrix(x, people, 1L, dimnames = list(NULL, name))
  }
  left <- qr.resid(qr(absorbed, tol = 1e-7), more)
  flat <- sqrt(colSums(left^2)) <= 1e-7 * pmax(sqrt(colSums(more^2)), 1)
  if (any(flat)) {
    if (length(fixed) == 0L) refuse("Column ", quoted(name), " is the same for everybody, so its effect cannot be estimated.")
    refuse("The coefficient of ", quoted(name), " cannot be estimated beside the fixed effects (", paste(fixed, collapse = ", "),
      "): it is the same for everybody inside each of their groups.")
  }
  own <- cbind(own, more)
  from <- c(from, rep(name, ncol(more)))
}
X <- cbind(absorbed, own)
K <- ncol(X)
if (people <= K) refuse("There are ", people, " people and ", K, " coefficients. There have to be more people than coefficients.")
decomposed <- qr(X, tol = 1e-7)
if (decomposed$rank < K) {
  extra <- colnames(X)[decomposed$pivot[seq(decomposed$rank + 1L, K)]]
  refuse("The design is singular: ", quoted(extra), " says nothing that the other columns do not already say.")
}
Q <- qr.Q(decomposed)
R <- qr.R(decomposed)
b <- as.vector(qr.coef(decomposed, y))
e <- as.vector(qr.resid(decomposed, y))
if (sum(e^2) <= 1e-20 * sum((y - mean(y))^2)) refuse("The columns give the result exactly, so there is no error to estimate.")

names_of <- colnames(own)
if (length(test) == 0L) test <- factors
test <- as.character(test)
chosen <- logical(length(names_of))
for (one in test) {
  hit <- names_of == one | from == one
  if (!any(hit)) refuse("There is no coefficient ", quoted(one), ". There are: ", quoted(names_of), ".")
  chosen <- chosen | hit
}
tested <- ncol(absorbed) + which(chosen)

# -- CR2 -----------------------------------------------------------------------
rows <- split(seq_len(people), factor(where, levels = seq_len(clusters)))
# For each place, A = (I - H)^(-1/2) on its own rows, taken as a generalised inverse: a direction in
# which the fit reproduces the place exactly (its own fixed effect) gets zero.
parts <- lapply(rows, function(i) {
  s <- svd(Q[i, , drop = FALSE])
  h <- s$d^2
  free <- 1 - h > 1e-10
  list(u = s$u, f = ifelse(free, 1 / sqrt(ifelse(free, 1 - h, 1)) - 1, -1))
})
adjust <- function(g, x) x + as.vector(parts[[g]]$u %*% (parts[[g]]$f * crossprod(parts[[g]]$u, x)))
by_place <- function(f) vapply(seq_len(clusters), f, numeric(1))
by_place_vector <- function(f) matrix(vapply(seq_len(clusters), f, numeric(K)), K, clusters)

cr1_factor <- clusters / (clusters - 1) * (people - 1) / (people - K)
fits <- lapply(tested, function(j) {
  name <- colnames(X)[[j]]
  a <- backsolve(R, as.numeric(seq_len(K) == j), transpose = TRUE)
  z <- as.vector(Q %*% a)                  # the coefficient is sum(z * y)
  size <- by_place(function(g) sum(z[rows[[g]]]^2))
  if (max(size) >= (1 - 1e-10) * sum(size)) {
    refuse("The coefficient of ", quoted(name), " rests on one place only (its column varies nowhere else), so no error between places can be estimated.")
  }
  v <- lapply(seq_len(clusters), function(g) adjust(g, z[rows[[g]]]))
  score <- by_place(function(g) sum(v[[g]] * e[rows[[g]]]))
  W <- by_place_vector(function(g) as.vector(crossprod(Q[rows[[g]], , drop = FALSE], v[[g]])))
  omega <- diag(by_place(function(g) sum(v[[g]]^2))) - crossprod(W)
  se <- sqrt(sum(score^2))
  df <- sum(diag(omega))^2 / sum(omega^2)

  # The bootstrap. With w one weight for each place, the draw's coefficient minus the value it was
  # made with is sum(w * s), and the scores of the places are P %*% w.
  er <- if (restricted) e + z * b[[j]] / sum(a^2) else e
  u <- if (statistic == "CR2") v else lapply(rows, function(i) z[i])
  scale <- if (statistic == "CR2") 1 else cr1_factor
  s <- by_place(function(g) sum(z[rows[[g]]] * er[rows[[g]]]))
  d <- by_place(function(g) sum(u[[g]] * er[rows[[g]]]))
  U <- if (statistic == "CR2") W else by_place_vector(function(g) as.vector(crossprod(Q[rows[[g]], , drop = FALSE], u[[g]])))
  Te <- by_place_vector(function(g) as.vector(crossprod(Q[rows[[g]], , drop = FALSE], er[rows[[g]]])))
  t_boot <- b[[j]] / sqrt(scale * sum(by_place(function(g) sum(u[[g]] * e[rows[[g]]]))^2))
  list(name = name, b = b[[j]], se = se, df = df, s = s, P = diag(d, clusters) - crossprod(U, Te),
    scale = scale, tiny = 1e-24 * scale * sum(s^2 + d^2), none = 1e-12 * sum(abs(s)), t_boot = t_boot)
})

# -- The draws -------------------------------------------------------------------
# With Rademacher weights there are only 2^G different patterns. When that is no more than the draws
# asked for, each is used exactly once: nothing is random and no seed matters.
enumerated <- weights == "rademacher" && draws >= 2^clusters
total <- if (enumerated) 2^clusters else draws
points <- if (weights == "webb") c(-sqrt(1.5), -1, -sqrt(0.5), sqrt(0.5), 1, sqrt(1.5)) else c(-1, 1)
if (!enumerated) set.seed(seed, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
exceed <- numeric(length(fits))
failed <- numeric(length(fits))
done <- 0
while (done < total) {
  n <- min(5000, total - done)
  w <- if (enumerated) {
    index <- done + seq_len(n) - 1
    matrix(vapply(seq_len(clusters), function(g) 2 * (floor(index / 2^(g - 1)) %% 2) - 1, numeric(n)), clusters, n, byrow = TRUE)
  } else {
    matrix(points[sample.int(length(points), clusters * n, replace = TRUE)], clusters, n)
  }
  for (k in seq_along(fits)) {
    f <- fits[[k]]
    under <- f$scale * colSums((f$P %*% w)^2)
    above <- as.vector(crossprod(f$s, w))
    # A draw with no variance has an infinite t, and counts, unless its numerator is zero too: 0/0 is
    # no statistic. Zero is meant up to rounding.
    flat <- under <= f$tiny
    bad <- flat & abs(above) <= f$none
    t_star <- ifelse(flat, Inf, above / sqrt(under))[!bad]
    # Ties count against the finding. With the null imposed, the pattern of all +1 gives the data
    # back, and all -1 its mirror, so both have |t*| = |t| and both count: with every pattern used,
    # p is never below 2 / 2^G. Rounding can leave such a t* a hair below t, hence the tolerance.
    exceed[[k]] <- exceed[[k]] + sum(abs(t_star) >= abs(f$t_boot) * (1 - 1e-9))
    failed[[k]] <- failed[[k]] + sum(bad)
  }
  done <- done + n
}

# -- What is said and written ----------------------------------------------------
alpha <- 1 - level
table_of <- do.call(rbind, lapply(seq_along(fits), function(k) {
  f <- fits[[k]]
  t <- f$b / f$se
  half <- qt(1 - alpha / 2, f$df) * f$se
  data.frame(coefficient = f$name, b = f$b, se_cr2 = f$se, t_cr2 = t, df_cr2 = f$df, p_cr2 = 2 * pt(-abs(t), f$df),
    ci_low = f$b - half, ci_high = f$b + half, t_boot = f$t_boot,
    p_boot = if (total > failed[[k]]) exceed[[k]] / (total - failed[[k]]) else NA_real_, stringsAsFactors = FALSE)
}))
fixed_said <- if (length(fixed) > 0L) paste(fixed, collapse = "+") else "none"
joined <- function(x) paste(x, collapse = "+")
about <- c(people = written(people), clusters = written(clusters), result = result, factors = joined(factors),
  controls = joined(controls), categories = joined(intersect(categories, predictors)), cluster = place, fixed = fixed_said,
  weights = weights, draws = sprintf("%.0f", total), enumerated = if (enumerated) "yes" else "no",
  failed = "", seed = if (enumerated) "none" else sprintf("%.0f", seed),
  null = if (restricted) "restricted" else "unrestricted", statistic = statistic, level = format(level, digits = 15))

text_cell <- function(x) paste0("\"", gsub("\"", "\"\"", enc2utf8(x), fixed = TRUE), "\"")
number_cell <- function(x) ifelse(is.finite(x), sprintf("%.17g", x), "")
csv <- paste(c(names(table_of), names(about)), collapse = ",")
for (k in seq_len(nrow(table_of))) {
  about[["failed"]] <- sprintf("%.0f", failed[[k]])
  csv <- c(csv, paste(c(text_cell(table_of$coefficient[[k]]), number_cell(unlist(table_of[k, -1L])), text_cell(about)), collapse = ","))
}
out <- file("places.csv", "wb")
writeLines(csv, out, useBytes = TRUE)
close(out)

cat("People: ", people, " in ", clusters, " places (", place, "). Fixed effects: ", fixed_said, ".\n", sep = "")
cat("Rows left out for a gap or no answer: ", left_out, if (no_place > 0L) paste0(" (", no_place, " of them had no place)"), ".\n", sep = "")
for (name in setdiff(fixed, place)) as_categories <- c(as_categories, paste0(name, " (fixed effect, ", length(unique(values[[name]])), " groups)"))
as_categories <- c(as_categories, paste0(place, " (the ", clusters, " places", if (place %in% fixed) ", also fixed effects", ")"))
cat("Read as numbers: ", paste(as_numbers, collapse = ", "), ".\n", sep = "")
cat("Read as categories: ", paste(as_categories, collapse = "; "), ". A column of codes belongs in `categories`.\n", sep = "")
cat("Bootstrap: ", if (weights == "webb") "Webb six-point" else "Rademacher", " weights, ",
  if (enumerated) paste0("all ", sprintf("%.0f", total), " sign patterns once each (no seed matters)") else paste0(sprintf("%.0f", total), " random draws, seed ", sprintf("%.0f", seed)),
  ", null ", if (restricted) "imposed (restricted)" else "not imposed (unrestricted)", ", t scaled by ", statistic, ".\n", sep = "")
# The file keeps hits / draws, which is 0 when no random draw was as large: that is not a p of zero.
for (k in which(!enumerated & exceed == 0 & failed < total)) {
  cat("No draw was as large as the t of ", quoted(table_of$coefficient[[k]]), ": its p_boot is below 1/", written(total - failed[[k]]), ".\n", sep = "")
}
if (any(failed > 0)) cat("Draws with no statistic, left out of p: ", paste(sprintf("%.0f", failed), collapse = ", "), " (in the order of the table).\n", sep = "")
largest <- max(lengths(rows))
if (clusters < 10L) cat("WARNING: fewer than 10 places. Treat every p and interval as rough.", if (weights == "rademacher") " Webb weights are meant for so few places.", "\n", sep = "")
if (restricted && enumerated && 2 / total > alpha) cat("WARNING: with ", clusters, " places the bootstrap p cannot be below ", format(2 / total), ".\n", sep = "")
if (largest > people / 2) cat("WARNING: one place holds more than half of the people (", largest, " of ", people, ").\n", sep = "")
low <- table_of$df_cr2 < 4
if (any(low)) cat("WARNING: CR2 has fewer than 4 degrees of freedom for ", quoted(table_of$coefficient[low]), ". Its p and interval are not to be relied on.\n", sep = "")
cat("\n")
print(format(table_of, digits = 4), row.names = FALSE)
cat("\nThe full numbers are in places.csv.\n")
