# Reference values for the covariance model (sem). Read by reference.R, and by reference_files.R for the files with an axis
# that is made of axes.
#
# lavaan gives the solution, its tests and its errors; psych and semTools give the measures. What could be added to a model
# and the samples need a solution to its last digit, and thousands of them: they come from settle() below, which has to
# agree with lavaan first. The drawing of people is repeated with the seed that the app writes beside its result.
#
# As in AMOS, covariances divide by n and chi-square multiplies by n - 1. lavaan has one of the two for both: its solution
# with likelihood = "wishart" is taken, and (co)variances and their errors are put on n.
# With few people the discrepancy can have several low points, and one search ends in the nearest. The lowest counts.
lowest <- function(fits) {fits<-Filter(function(m) !is.null(m) && lavInspect(m,"converged"),fits); if(length(fits)==0) stop("no solution"); fits[[which.min(sapply(fits,fitMeasures,"chisq"))]]}
search <- function(model, d, ..., tries=24) {plain<-tryCatch(suppressWarnings(sem(model,d,...)),error=function(e) NULL); from<-parTable(suppressWarnings(sem(model,d,...,do.fit=FALSE))); at<-if(!is.null(plain)&&lavInspect(plain,"converged")) coef(plain) else from$start[from$free>0]
 lowest(c(list(plain),lapply(seq_len(tries),function(i) {set.seed(i); p<-from; x<-at*exp(rnorm(length(at),0,.7)); own<-p$op[p$free>0]=="~~"&p$lhs[p$free>0]==p$rhs[p$free>0]&!grepl("^i",p$lhs[p$free>0]); x[own]<-rnorm(sum(own),mean(at[own]),.5); p$ustart[p$free>0]<-x; p$start<-p$est<-NULL; tryCatch(suppressWarnings(sem(p,d,...)),error=function(e) NULL)})))}

# `parts` are the axes that an axis without items is made of: in lavaan a factor whose indicators are factors. `routes` are the
# ways through the model, all between the same two ends, and `none` are the arrows that could be added to it. `rests` are
# pairs of axes whose unexplained parts may go together, and `apart` are pairs for which that could be added.
SEM_MODELS <- list(
  cfa = list(blocks = list(A = I[1:3], B = I[4:6]), causes = list(B = "A"), errors = list()),
  # An axis with two items and no arrow, two with a single item, a route and a pair of errors.
  cfaw = list(blocks = list(A = I[1:3], B = I[4:6], C = c("x1", "x2"), D = "x3", Y = "y"), causes = list(B = "A", Y = c("B", "D")), errors = list(c("i1", "i4")), routes = list(c("A", "B", "Y")), none = list(c("C", "B"), c("D", "B"), c("A", "Y"), c("C", "Y")))
)
# Two axes side by side between a cause and a result: once with what is left unexplained in the two going together, and once
# without it, where it is one of the things that could be added.
SEM_MODELS$cfat <- list(blocks = list(A = I[1:3], B = I[4:6], C = "x1", D = "x2"), causes = list(C = "A", D = "A", B = c("A", "C", "D")), errors = list(), rests = list(c("C", "D")), routes = list(c("A", "C", "B"), c("A", "D", "B")))
SEM_MODELS$cfau <- modifyList(SEM_MODELS$cfat, list(rests = NULL, apart = list(c("C", "D")), none = list(c("C", "D"), c("D", "C"))))

# The model in the words of lavaan. Without arrows only the measures are left, where every two axes may be correlated.
sem_words <- function(model, d, arrows = TRUE) {
  items <- vapply(model$blocks, function(b) paste(if (length(b) > 1) leading(b, d) else b, collapse = "+"), "")
  paste(c(paste0(names(items), "=~", items), if (arrows && length(model$parts)) paste0(names(model$parts), "=~", vapply(model$parts, paste, "", collapse = "+")), if (arrows && length(model$causes)) paste0(names(model$causes), "~", vapply(model$causes, paste, "", collapse = "+")),
    vapply(c(model$errors, if (arrows) model$rests), paste, "", collapse = "~~")), collapse = "\n")
}

# --- A solution to its last digit.

# The matrices of lavaan: their values, and which unknown stands in each cell. `cells` names each unknown once.
sem_layout_of <- function(m) {
  parts <- c("lambda", "beta", "psi", "theta"); value <- lavInspect(m, "est"); place <- lavInspect(m, "free")
  if (is.null(value$beta)) { value$beta <- 0 * value$psi; place$beta <- 0 * place$psi }
  value <- lapply(value[parts], unclass); place <- lapply(place[parts], unclass)
  cells <- do.call(rbind, lapply(parts, function(k) { at <- which(place[[k]] > 0 & (k %in% c("lambda", "beta") | lower.tri(place[[k]], TRUE)), arr.ind = TRUE); if (nrow(at)) data.frame(kind = k, i = at[, 1], j = at[, 2], x = place[[k]][at]) }))
  list(value = value, place = place, cells = cells[order(cells$x), ], x = as.numeric(coef(m)))
}
# lavaan at the settled solution, without a search of its own, with (co)variances times `size`. As a mere start it would be
# corrected first where two axes go together by more than 1, and the search would then end a little beside it.
sem_at <- function(words, d, x, size = 1, ...) {
  m <- suppressWarnings(sem(words, d, optim.method = "none", optim.force.converged = TRUE, ...))
  at <- parTable(m); own <- match(seq_along(x), at$free); x <- x * ifelse(at$op[own] == "~~", size, 1)
  m <- suppressWarnings(lavaan(slotOptions = m@Options, slotParTable = m@ParTable, slotSampleStats = m@SampleStats, slotData = m@Data, slotModel = lav_model_set_parameters(m@Model, x)))
  if (max(abs(coef(m) - x)) > 1e-12) stop("lavaan left the solution"); m
}
# This leaves lavaan without the model without relationships, so that one is fitted by itself.
sem_measures <- function(m, d, ...) fitMeasures(m, baseline.model = sem(paste0(names(d), "~~", names(d), collapse = "\n"), d, ...))
sem_filled <- function(a, x) {
  M <- Map(function(v, p) { v[p > 0] <- x[p[p > 0]]; v }, a$value, a$place); A <- solve(diag(ncol(M$lambda)) - M$beta)
  M$axes <- A %*% M$psi %*% t(A); M$through <- M$lambda %*% A; M$with <- M$lambda %*% M$axes; M$S <- M$with %*% t(M$lambda) + M$theta; M
}
# How every covariance moves with each cell, one column for each: d S = u v' + v u'.
sem_moves <- function(M, cells) {
  p <- nrow(M$S); k <- ncol(M$lambda); item <- cells$kind %in% c("lambda", "theta"); all <- cbind(diag(p), M$through, M$with); r <- rep(seq_len(p), p); s <- rep(seq_len(p), each = p)
  U <- all[, cells$i + ifelse(item, 0, p), drop = FALSE]; V <- all[, cells$j + c(theta = 0, psi = p, lambda = p + k, beta = p + k)[cells$kind], drop = FALSE]
  (U[r, , drop = FALSE] * V[s, , drop = FALSE] + V[r, , drop = FALSE] * U[s, , drop = FALSE]) * rep(ifelse(cells$kind %in% c("psi", "theta") & cells$i == cells$j, .5, 1), each = p^2)
}
# Joreskog's discrepancy, made as small as it goes by steps with its expected curvature. NULL without a solution. These steps
# can shrink very slowly where the model fits badly, so close to the end the curvature that is really there takes over.
settle <- function(a, S, x = a$x, close = 1e-11) {
  p <- nrow(S); turned <- c(t(matrix(seq_len(p^2), p)))
  far <- function(M) { root <- tryCatch(chol(M$S), error = function(e) NULL); if (is.null(root)) Inf else 2 * sum(log(diag(root))) + sum(S * chol2inv(root)) }
  slope <- function(M) { W <- solve(M$S); J <- sem_moves(M, a$cells); list(W = W, J = J, g = drop(crossprod(J, c(W %*% (M$S - S) %*% W)))) }
  finish <- function(x) {
    for (round in 1:8) {
      bent <- vapply(seq_along(x), function(i) { h <- 1e-5 * max(1, abs(x[i])); by <- replace(0 * x, i, h); (slope(sem_filled(a, x + by))$g - slope(sem_filled(a, x - by))$g) / (2 * h) }, x)
      now <- sem_filled(a, x); at <- slope(now); root <- chol((bent + t(bent)) / 2); step <- drop(chol2inv(root) %*% at$g); x <- x - step
      # Every step squares the distance that is left.
      if (max(abs(step) / pmax(1, abs(x))) < 1e-8) { now <- sem_filled(a, x); return(c(list(x = x, M = now), slope(now)[c("W", "J")])) }
    }
  }
  now <- sem_filled(a, x); f <- far(now); if (!is.finite(f)) return(NULL)
  for (round in 1:500) {
    # The curvature for two numbers is the trace of W dS1 W dS2.
    at <- slope(now); WJ <- matrix(at$W %*% matrix(at$J, p), p^2); step <- tryCatch(drop(solve(crossprod(WJ, WJ[turned, , drop = FALSE]), at$g)), error = function(e) NULL)
    if (is.null(step) || anyNA(step)) return(NULL)
    left <- max(abs(step) / pmax(1, abs(x)))
    if (left < close) return(list(x = x, M = now, W = at$W, J = at$J))
    if (left < 1e-3 && round %% 15 == 0) { end <- tryCatch(finish(x), error = function(e) NULL); if (!is.null(end) && far(end$M) <= f + 1e-12) return(end) }
    part <- 1; repeat { to <- x - part * step; new <- tryCatch(sem_filled(a, to), error = function(e) NULL); if (!is.null(new) && far(new) <= f + 1e-13 * abs(f)) break; part <- part / 2; if (part < 1e-8) return(NULL) }
    x <- to; now <- new; f <- far(now)
  }
  NULL
}

# --- Every number that has an interval, by the place where it stands.
sem_pairs <- function(model) { many <- names(Filter(function(b) length(b) > 1, model$blocks)); combn(many, 2, simplify = FALSE) }
htmt_of <- function(R, one, two, geometric) {
  middle <- function(x) if (!geometric) mean(x) else if (any(x < 1e-12)) 0 else exp(mean(log(x)))
  R <- abs(R); within <- function(b) middle(R[b, b][lower.tri(diag(length(b)))]); under <- within(one) * within(two); if (under == 0) NA else middle(R[one, two]) / sqrt(under)
}
sem_standard_of <- function(M) {
  item <- sqrt(diag(M$S)); axis <- suppressWarnings(sqrt(diag(M$axes))); error <- suppressWarnings(sqrt(diag(M$theta)))
  list(L = M$lambda * outer(1 / item, axis), B = M$beta * outer(1 / axis, axis), C = M$axes / tcrossprod(axis), E = M$theta / tcrossprod(error), P = M$psi / tcrossprod(suppressWarnings(sqrt(diag(M$psi)))))
}
sem_numbers <- function(model, M, R) {
  z <- sem_standard_of(M); B <- z$B; out <- list(); at <- function(...) paste(..., sep = "|")
  for (l in names(model$blocks)) if (length(model$blocks[[l]]) > 1) for (v in model$blocks[[l]]) out[[paste0("sem_loadings/", v)]] <- z$L[v, l]
  for (l in names(model$causes)) { for (f in model$causes[[l]]) out[[paste0("sem_paths/", at(f, l))]] <- B[l, f]; out[[paste0("sem_r2/", l)]] <- 1 - M$psi[l, l] / M$axes[l, l] }
  for (l in names(model$parts)) for (a in model$parts[[l]]) out[[paste0("sem_parts/", a)]] <- B[a, l]
  if (length(model$routes)) {
    for (l in names(model$causes)) for (f in model$causes[[l]]) out[[paste0("sem_total/", at(f, l))]] <- B[l, f]
    by <- 0; for (r in model$routes) { way <- B[r[2], r[1]] * B[r[3], r[2]]; by <- by + way; out[[paste0("sem_indirect/", at(r[1], r[2], r[3]))]] <- way }
    out[[paste0("sem_total_indirect/", at(r[1], r[3]))]] <- by; out[[paste0("sem_total/", at(r[1], r[3]))]] <- by + B[r[3], r[1]]
  }
  free <- setdiff(names(model$blocks), c(names(model$causes), unlist(model$parts))); if (length(free) > 1) for (p in combn(free, 2, simplify = FALSE)) out[[paste0("sem_joined/", at(p[1], p[2]))]] <- z$C[p[1], p[2]]
  for (e in model$errors) out[[paste0("sem_errors/", at(e[1], e[2]))]] <- z$E[e[1], e[2]]
  for (e in model$rests) out[[paste0("sem_rests/", at(e[1], e[2]))]] <- z$P[e[1], e[2]]
  for (p in sem_pairs(model)) { out[[paste0("htmt/", at(p[1], p[2]))]] <- htmt_of(R, model$blocks[[p[1]]], model$blocks[[p[2]]], FALSE); out[[paste0("htmt2/", at(p[1], p[2]))]] <- htmt_of(R, model$blocks[[p[1]]], model$blocks[[p[2]]], TRUE) }
  unlist(out)
}

# --- The measures of fit, written out. `by` and `by0` scale the two chi-squares; lavaan has the same for the n of its own.
fit_by_hand <- function(chi, chi0, df, df0, size, by = 1, by0 = 1) {
  over <- max(chi - by * df, 0); room <- max(chi0 - by0 * df0, over)
  end <- function(q) if (pchisq(chi / by, df) <= q) 0 else uniroot(function(l) pchisq(chi / by, df, l) - q, c(0, 10 + 10 * chi / by), extendInt = "downX", tol = 1e-12)$root
  c(cfi = if (room > 0) 1 - over / room else 1, tli = 1 - (chi - by * df) * df0 / ((chi0 - by0 * df0) * df), rmsea = sqrt(over / (df * size)), low = sqrt(by * end(.95) / (df * size)), high = sqrt(by * end(.05) / (df * size)))
}

# The ends of lavaan for the scaled chi-square: the chi-square as it is, with its degrees of freedom multiplied instead.
lavaan_ends <- function(chi, df, size, by) fit_by_hand(chi, chi, by * df, by * df, size)[c("low", "high")]

sem_whole <- function(case) {
  model <- SEM_MODELS[[case]]; items <- unlist(model$blocks, use.names = FALSE); d <- cc(items); n <- nrow(d); p <- length(items); axes <- c(names(model$blocks), names(model$parts)); many <- names(Filter(function(b) length(b) > 1, model$blocks))
  on_n <- (n - 1) / n; words <- sem_words(model, d); R <- cor(d); S <- cov(d) * on_n
  # lavaan stops its search a little early. Its errors and tests have to belong to the point where it settles.
  settled <- function(words) {
    a <- sem_layout_of(search(words, d, likelihood = "wishart")); both <- a$cells$kind %in% c("psi", "theta"); a$x[both] <- a$x[both] * on_n; sure <- settle(a, S[rownames(a$value$lambda), rownames(a$value$lambda)])
    if (is.null(sure) || max(abs(sure$x - a$x)) > 1e-3 * max(1, abs(a$x))) stop("the solution of lavaan does not settle")
    list(m = sem_at(words, d, sure$x, 1 / on_n, likelihood = "wishart"), a = a, sure = sure)
  }
  found <- settled(words); m <- found$m; a <- found$a; sure <- found$sure
  M <- sure$M; z <- sem_standard_of(M); f <- sem_measures(m, d, likelihood = "wishart"); df <- f[["df"]]; chi <- f[["chisq"]]; free <- f[["npar"]]; chi0 <- f[["baseline.chisq"]]; df0 <- f[["baseline.df"]]

  # The model: its test, and every number in the units of the items.
  # `plain` is what lavaan says by itself, where chi-square multiplies by n.
  itself <- tryCatch(sem_measures(sem_at(words, d, sure$x), d), error = function(e) f * NA); ends <- fit_by_hand(chi, chi0, df, df0, n - 1)
  put(case, "sem_test", "model", df = df, chi2_df = chi / df, unknowns = free, n = n); add(case, c("sem_test/model/chi2", "sem_test/model/p"), c(chi, f[["pvalue"]]), itself[c("chisq", "pvalue")])
  for (k in c("cfi", "tli", "rmsea", "srmr", "gfi", "agfi", "nfi", "ifi")) add(case, paste0("sem_fit/", k, "/value"), f[[k]], itself[[k]])
  add(case, c("sem_fit/rmsea/ci_low", "sem_fit/rmsea/ci_high"), ends[c("low", "high")], f[c("rmsea.ci.lower", "rmsea.ci.upper")])
  put(case, "sem_fit", "pclose", value = f[["rmsea.pvalue"]]); put(case, "sem_fit", "aic", value = chi + 2 * free); put(case, "sem_fit", "bic", value = chi + free * log(n))
  numbers <- sem_numbers(model, M, R); beta <- function(at) numbers[[at]]; e <- parameterEstimates(m)
  for (i in seq_len(nrow(e))) {
    x <- e[i, ]; size <- if (x$op == "~~") on_n else 1; test <- if (is.na(x$se) || x$se <= 0) c() else c(se = x$se * size, z = x$z, p = x$pvalue); b <- x$est * size; pair <- paste(x$lhs, x$rhs, sep = "|"); own <- x$lhs == x$rhs
    if (x$op == "=~" && x$lhs %in% many) { put(case, "sem_loadings", x$rhs, b = b, test, beta = beta(paste0("sem_loadings/", x$rhs))) }
    if (x$op == "=~" && x$lhs %in% names(model$parts)) { put(case, "sem_parts", x$rhs, b = b, test, beta = beta(paste0("sem_parts/", x$rhs))) }
    if (x$op == "~") { at <- paste(x$rhs, x$lhs, sep = "|"); put(case, "sem_paths", at, b = b, test, beta = beta(paste0("sem_paths/", at))) }
    if (x$op == "~~" && own && length(test)) put(case, "sem_variances", x$lhs, b = b, test)
    if (x$op == "~~" && !own) { table <- if (!x$lhs %in% axes) "sem_errors" else if (x$lhs %in% names(model$causes)) "sem_rests" else "sem_joined"; put(case, table, pair, b = b, test, r = beta(paste0(table, "/", pair))) }
    if (length(test)) put(case, "sem_unknowns", if (own) x$lhs else if (x$op == "~") paste(x$rhs, x$lhs, sep = "|") else pair, matrix = switch(x$op, "=~" = if (x$rhs %in% axes) 2 else 1, "~" = 2, if (x$lhs %in% axes) 3 else 4), b = b)
  }
  for (l in names(model$causes)) put(case, "sem_r2", l, r2 = beta(paste0("sem_r2/", l)))
  # What the parts say together, from their loadings on it.
  for (l in names(model$parts)) { w <- z$B[model$parts[[l]], l]; put(case, "sem_made", l, parts = length(w), rho_c = sum(w)^2 / (sum(w)^2 + sum(1 - w^2)), ave = mean(w^2)) }
  if (length(model$routes)) {
    b <- function(to, from) sum(e$est[e$op == "~" & e$lhs == to & e$rhs == from]); by <- 0
    for (r in model$routes) { one <- b(r[2], r[1]) * b(r[3], r[2]); by <- by + one; way <- paste(r, collapse = "|"); put(case, "sem_indirect", way, b = one, beta = beta(paste0("sem_indirect/", way))) }
    ends <- paste(r[c(1, 3)], collapse = "|"); put(case, "sem_total_indirect", ends, b = by, beta = beta(paste0("sem_total_indirect/", ends)))
    for (at in grep("^sem_total/", names(numbers), value = TRUE)) { row <- sub(".*/", "", at); to <- strsplit(row, "|", fixed = TRUE)[[1]]; put(case, "sem_total", row, b = b(to[2], to[1]) + (if (row == ends) by else 0), beta = beta(at)) }
  }

  # The measures. Whether the axes are apart rests on the measures alone, without the arrows.
  loose <- if (case == "cfa") m else settled(sem_words(model, d, FALSE))$m; y <- lavInspect(loose, "std"); g <- if (case == "cfa") f else sem_measures(loose, d, likelihood = "wishart")
  if (g[["df"]] < df) put(case, "sem_measurement", "measurement", chi2 = g[["chisq"]], df = g[["df"]], p = g[["pvalue"]], chi2_df = g[["chisq"]] / g[["df"]], cfi = g[["cfi"]], tli = g[["tli"]], rmsea = g[["rmsea"]], srmr = g[["srmr"]])
  between <- lavInspect(loose, "cor.lv"); reliable <- semTools::compRelSEM(m, obs.var = FALSE)
  for (i in seq_along(many)) {
    l <- many[i]; b <- model$blocks[[l]]; w <- z$L[b, l]; A <- suppressMessages(suppressWarnings(psych::alpha(d[b], warnings = FALSE)))$total
    put(case, "sem_quality", l, items = length(b), alpha = A$raw_alpha, rho_c = sum(w)^2 / (sum(w)^2 + sum(1 - w^2)), ave = mean(w^2)); put(case, "sem_quality_two", l, alpha = A$raw_alpha, alpha_std = A$std.alpha, rho_c = reliable[[l]], rho_c_std = sum(w)^2 / (sum(w)^2 + sum(1 - w^2)))
    put(case, "fornell_larcker", l, setNames(c(between[l, many[seq_len(i - 1)]], sqrt(mean(y$lambda[b, l]^2))), many[seq_len(i)]))
  }
  for (second in c(FALSE, TRUE)) { h <- semTools::htmt(paste(sem_words(list(blocks = model$blocks[many]), d, FALSE), collapse = "\n"), d, htmt2 = second); for (q in sem_pairs(model)) add(case, paste0(if (second) "htmt2/" else "htmt/", paste(q, collapse = "|"), if (second) "/htmt2" else "/htmt"), h[q[2], q[1]]) }

  # The squares behind it, the answers, and the scores of the axes.
  E <- M$theta[items, items]; G <- M$S[items, items]; whole_square(case, "sem_axes_covariance", M$axes); whole_square(case, "sem_axes_joined", z$C)
  for (t in list(list("sem_errors_covariance", E), list("sem_items_covariance", S), list("sem_items_joined", R), list("sem_items_given", G), list("sem_items_given_joined", cov2cor(G)), list("sem_left", S - G), list("sem_left_joined", (S - G) / sqrt(tcrossprod(diag(S)))))) whole_square(case, t[[1]], t[[2]])
  describe(case, "sem_items_seen", as.matrix(d)); some_people(case, "sem_answers", as.matrix(d))
  score <- function(way) { x <- lavPredict(m, method = way); rownames(x) <- rownames(d); unclass(x) }
  some_people(case, "sem_scores_thurstone", score("regression"))
  # These two take a score from the items of its axis, so an axis made of axes has none, and then lavaan has them for no axis.
  own <- names(model$blocks); X <- scale(as.matrix(d), scale = FALSE); L <- M$lambda[items, own]
  if (all(diag(E) > 0) && length(many) == length(own)) some_people(case, "sem_scores_bartlett", if (length(model$parts)) X %*% t(solve(crossprod(L, solve(E, L)), t(solve(E, L)))) else score("Bartlett"))
  # ten Berge and others (1999), formula 8: the scores that are nearest to the axes among all with their covariances.
  power <- function(A, by) { v <- eigen(A, symmetric = TRUE); if (min(v$values) < 1e-10) stop("not positive"); v$vectors %*% diag(v$values^by, nrow(A)) %*% t(v$vectors) }
  berge <- tryCatch({ half <- power(M$axes[own, own], .5); side <- power(S, -.5); u <- svd(side %*% L %*% half); w <- side %*% u$u %*% t(u$v) %*% half; x <- X %*% w; colnames(x) <- own; x }, error = function(e) NULL)
  if (!is.null(berge)) some_people(case, "sem_scores_berge", berge)

  # Mardia (1970). The test of the skewness is that of psych; its kurtosis divides the covariances by n - 1.
  far <- X %*% solve(S) %*% t(X); skew <- sum(far^3) / n^2; how <- p * (p + 1) * (p + 2) / 6; kurt <- mean(diag(far)^2); wide <- sqrt(8 * p * (p + 2) / n); small <- p * (p + 2) * (n - 1) / (n + 1)
  put(case, "sem_mardia", "skewness", size = skew, test = n * skew / 6, df = how, p = pchisq(n * skew / 6, how, lower.tail = FALSE)); put(case, "sem_mardia", "kurtosis", size = kurt - small, test = (kurt - small) / wide, p = 2 * pnorm(-abs(kurt - small) / wide)); put(case, "sem_normality", "multivariate", kurtosis = kurt - p * (p + 2), z = (kurt - p * (p + 2)) / wide)

  sem_additions(case, model, d, sure, S, n)
  sem_robust(case, words, d, m, a, sure, f, n, items, axes)
}

# What the chi-square falls by when one more arrow, loading or pair of errors is free, and how large it would then be.
# lavaan works this out where it starts, and would first correct a start where two axes go together by more than 1.
sem_indices <- function(m) {
  check <- lavaan:::lav_start_check_cov; on.exit(assignInNamespace("lav_start_check_cov", check, "lavaan"))
  assignInNamespace("lav_start_check_cov", function(lavpartable, start) start, "lavaan")
  modindices(m, na.remove = FALSE)
}
sem_additions <- function(case, model, d, sure, S, n) {
  M <- sure$M; x <- rownames(M$lambda); axes <- colnames(M$lambda); on_n <- (n - 1) / n; owner <- setNames(rep(names(model$blocks), lengths(model$blocks)), unlist(model$blocks))
  off <- c(sure$W %*% (M$S - S[x, x]) %*% sure$W); found <- list()
  # An arrow that stands in the model as 0 is among those that lavaan tries out.
  none <- model$none; words <- paste(c(sem_words(model, d), vapply(none, function(a) paste0(a[2], "~0*", a[1]), "")), collapse = "\n")
  g <- suppressWarnings(sem_indices(sem_at(words, d, sure$x, 1 / on_n, likelihood = "wishart")))
  WW <- sure$W %x% sure$W; H <- crossprod(sure$J, WW %*% sure$J); p <- function(chi) pchisq(chi, 1, lower.tail = FALSE)
  one <- function(table, row, own, kind, i, j) {
    if (nrow(own) != 1) stop("lavaan does not try out ", row)
    h <- sem_moves(M, data.frame(kind = kind, i = i, j = j)); up <- sum(h * off); alone <- sum(h * (WW %*% h)); chi <- own$mi * on_n; change <- own$epc * if (kind %in% c("theta", "psi")) on_n else 1; std <- own$sepc.all
    # Where the rest of the model can nearly do the same, lavaan gives no number: Sorbom (1989), written out.
    if (is.na(chi)) {
      across <- crossprod(sure$J, WW %*% h); room <- alone - sum(across * solve(H, across)); if (room / alone < 1e-6) return(invisible())
      chi <- (n - 1) * up^2 / room / 2; change <- -up / room; std <- change * if (kind == "theta") 1 / sqrt(M$theta[i, i] * M$theta[j, j]) else if (kind == "psi") 1 / sqrt(M$psi[i, i] * M$psi[j, j]) else sqrt(M$axes[j, j] / if (kind == "beta") M$axes[i, i] else M$S[i, i])
    }
    if (kind %in% c("theta", "psi") && min(diag(M[[kind]])[c(i, j)]) <= 0) std <- NA
    add(case, paste0("sem_all_", table, "/", row, "/", c("mi", "p", "change", "change_std")), c(chi, p(chi), change, std), c(own$mi, p(own$mi), NA, NA))
    # The least that it falls by: all the other numbers of the model stay as they are.
    found[[length(found) + 1]] <<- data.frame(table = table, row = row, mi = chi, mi_low = (n - 1) * up^2 / alone / 2, change = change)
  }
  open <- names(owner)[lengths(model$blocks)[owner] > 1]
  for (q in combn(open, 2, simplify = FALSE)) if (!any(vapply(model$errors, setequal, NA, q))) one("errors", paste(q, collapse = "|"), g[g$op == "~~" & g$lhs %in% q & g$rhs %in% q, ], "theta", max(match(q, x)), min(match(q, x)))
  for (l in unique(owner[open])) for (v in open[owner[open] != l]) one("loadings", paste(l, v, sep = "|"), g[g$op == "=~" & g$lhs == l & g$rhs == v, ], "lambda", match(v, x), match(l, axes))
  for (a in none) one("paths", paste(a, collapse = "|"), g[g$op == "~" & g$lhs == a[2] & g$rhs == a[1], ], "beta", match(a[2], axes), match(a[1], axes))
  for (q in model$apart) one("rests", paste(q, collapse = "|"), g[g$op == "~~" & g$lhs %in% q & g$rhs %in% q & g$lhs != g$rhs, ], "psi", max(match(q, axes)), min(match(q, axes)))
  found <- do.call(rbind, found)
  # The page shows the eight largest of each kind from 4 on.
  for (t in split(found, found$table)) { t <- t[which(t$mi > 4), ]; t <- t[order(-t$mi), ][seq_len(min(8, nrow(t))), ]; for (i in seq_len(nrow(t))) put(case, paste0("sem_add_", t$table[i]), t$row[i], mi = t$mi[i], mi_low = t$mi_low[i], change = t$change[i]) }
}

# Errors that hold for answers that are not normal, and the fit in four columns: this model and the one without any
# relationship, each as it is and scaled (estimator MLR). MLR starts at the settled solution.
sem_robust <- function(case, words, d, m, a, sure, f, n, items, axes) {
  r <- sem_at(words, d, sure$x, estimator = "MLR")
  e <- parameterEstimates(r)
  for (i in seq_len(nrow(e))) { x <- e[i, ]; if (is.na(x$se) || x$se <= 0) next; pair <- paste(unique(c(x$lhs, x$rhs)), collapse = "|"); cells <- c(b = x$est, se = x$se, z = x$z, p = x$pvalue)
    if (x$op == "=~") put(case, "sem_loadings_robust", pair, cells) else if (x$op == "~") put(case, "sem_paths_robust", paste(x$rhs, x$lhs, sep = "|"), cells) else put(case, if (x$lhs %in% items) "sem_errors_robust" else "sem_axes_robust", pair, cells) }
  q <- sem_measures(r, d, estimator = "MLR"); by <- q[["chisq.scaling.factor"]]; by0 <- q[["baseline.chisq.scaling.factor"]]; df <- f[["df"]]; df0 <- f[["baseline.df"]]; chi <- f[["chisq"]]; chi0 <- f[["baseline.chisq"]]; p <- length(items); free <- f[["npar"]]; row <- function(name, ...) put(case, "sem_fit_all", name, ...); on_n <- n / (n - 1); tail <- function(x, df) pchisq(x, df, lower.tail = FALSE)
  if (is.finite(by0) && is.finite(by)) {
    # The written measures have to be those of lavaan where lavaan's own n is put in.
    mine <- c(fit_by_hand(q[["chisq"]] / by, q[["baseline.chisq"]] / by0, df, df0, n), fit_by_hand(q[["chisq"]], q[["baseline.chisq"]], df, df0, n, by, by0)); its <- q[c("cfi.scaled", "tli.scaled", "rmsea.scaled", "rmsea.ci.lower.scaled", "rmsea.ci.upper.scaled", "cfi.robust", "tli.robust", "rmsea.robust", "rmsea.ci.lower.robust", "rmsea.ci.upper.robust")]
    mine[4:5] <- lavaan_ends(q[["chisq"]], df, n, by)
    # lavaan ends its search for the ends of an interval early.
    if (any(abs(mine - its) > ifelse(names(mine) %in% c("low", "high"), 1e-2, 1e-6), na.rm = TRUE)) stop("the measures of fit are not those of lavaan: ", paste(signif(mine - its, 2), collapse = " "))
  }
  here <- fit_by_hand(chi, chi0, df, df0, n - 1); none <- fit_by_hand(chi0, chi0, df0, df0, n - 1); scaled <- fit_by_hand(chi / by, chi0 / by0, df, df0, n - 1); robust <- fit_by_hand(chi, chi0, df, df0, n - 1, by, by0)
  row("chi2", model = chi, model_scaled = chi / by, none = chi0, none_scaled = chi0 / by0); row("chi2_n", model = chi * on_n, model_scaled = q[["chisq.scaled"]], none = chi0 * on_n, none_scaled = q[["baseline.chisq.scaled"]])
  row("unknowns", model = free, model_scaled = free, none = p, none_scaled = p); row("n", model = n, model_scaled = n, none = n, none_scaled = n); row("df", model = df, model_scaled = df, none = df0, none_scaled = df0)
  row("p", model = f[["pvalue"]], model_scaled = tail(chi / by, df), none = tail(chi0, df0), none_scaled = tail(chi0 / by0, df0)); row("chi2_df", model = chi / df, model_scaled = chi / by / df, none = chi0 / df0, none_scaled = chi0 / by0 / df0)
  for (k in c("rmsea", "low", "high")) { name <- c(rmsea = "rmsea", low = "rmsea_low", high = "rmsea_high")[[k]]; row(name, model = here[[k]], none = none[[k]]); add(case, paste0("sem_fit_all/", name, "/model_scaled"), scaled[[k]], plain = if (k == "rmsea") NA else lavaan_ends(chi, df, n - 1, by)[[k]]); row(sub("rmsea", "rmsea_robust", name), model_scaled = robust[[k]]) }
  for (k in c("gfi", "agfi", "pgfi", "srmr", "nfi")) row(k, model = f[[k]]); for (k in c("tli", "cfi")) { row(k, model = f[[k]], model_scaled = scaled[[k]]); row(paste0(k, "_robust"), model_scaled = robust[[k]]) }
  row("aic", model = chi + 2 * free); row("bic", model = chi + free * log(n)); row("scaling", model_scaled = by, none_scaled = by0)
}

# The same people as in the samples of the app. In a few samples the discrepancy has no lowest point: it falls for ever while
# the numbers run away, and how far a search follows it decides whether the sample counts. Those `lost` ones could stand at
# either side of the others, so an end of an interval may lie as many places away as there are of them. The app also ends the
# search in a sample early on purpose: where the squared distance that is left falls below 1e-9, in standard errors of one
# person. An end may lie twice that far away, since the steps can shrink slowly. HTMT needs no search.
sem_samples <- function(case) {
  model <- SEM_MODELS[[case]]; d <- cc(unlist(model$blocks, use.names = FALSE)); n <- nrow(d); a <- sem_layout_of(search(sem_words(model, d), d)); X <- as.matrix(d)[, rownames(a$value$lambda)]; sure <- settle(a, cov(X) * (n - 1) / n); if (is.null(sure)) stop("no solution")
  same_draws(20251225); rows <- lapply(1:5000, function(i) sample.int(n, n, TRUE))
  one <- function(r) { S <- cov(X[r, ]) * (n - 1) / n; if (any(diag(S) < 1e-15)) return(NULL); b <- settle(a, S, sure$x, 1e-7); if (is.null(b)) return(NULL); x <- sem_numbers(model, b$M, cov2cor(S)); if (all(is.finite(x[!grepl("^(htmt2|sem_rests)", names(x))]))) x }
  B <- NULL; lost <- 0; for (part in split(rows, rep(1:25, each = 200))) { found <- do.call(rbind, parallel::mclapply(part, one, mc.cores = 2)); lost <- lost + 200 - NROW(found); if (lost > 50) stop("more than 50 of 5000 samples have no solution"); B <- rbind(B, found) }
  # Two unexplained parts have no correlation in a sample that leaves one of them below zero. All such samples, and those without a
  # solution, could belong at one end: where they are more than the interval leaves out there, it has none.
  for (k in colnames(B)) { x <- sort(B[is.finite(B[, k]), k]); if (length(x) < nrow(B) && length(x) < 0.975 * 5000) next; ends <- quantile(x, c(.025, .975), type = 6, names = FALSE); at <- (length(x) + 1) * c(.025, .975)
    moved <- if (lost) pmax(ends - x[floor(at - lost * c(.975, .025))], x[ceiling(at + lost * c(.025, .975))] - ends) else 0; early <- if (startsWith(k, "htmt")) 0 else 2 * sqrt(1e-9 * n) * sd(x)
    add(paste0(case, "b"), paste0(k, c("/boot_low", "/boot_high")), ends, within = if (lost || early) moved + early else NA) }
}
