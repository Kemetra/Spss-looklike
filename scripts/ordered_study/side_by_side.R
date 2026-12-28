# The prototype in base R (ordered.R) beside WLSMV by lavaan on the same made-up files: how far they are apart, what each
# says about awkward files, and how long each takes. Needs lavaan; for the numbers in the plan it was the lavaan 0.7-4
# that comes with the app. Run: Rscript side_by_side.R
source(file.path(dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1L])), "ordered.R"))
source(file.path(dirname(BRIDGE), "../../scripts/ordered_study/made_up.R"))
suppressPackageStartupMessages(library(lavaan))
set.seed(20261227, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
cat(R.version.string, "| lavaan", as.character(packageVersion("lavaan")), "\n")

# What lavaan says, with its warnings.
by_lavaan <- function(X, m, ...) {
  said <- character()
  fit <- tryCatch(withCallingHandlers(lavaan::sem(words_for(m), as.data.frame(X), ordered = TRUE, estimator = "WLSMV", auto.cov.lv.x = TRUE, auto.cov.y = FALSE, ...),
    warning = function(w) { said <<- c(said, conditionMessage(w)); invokeRestart("muffleWarning") }),
    error = function(e) { said <<- c(said, paste("STOP:", conditionMessage(e))); NULL })
  list(fit = fit, said = gsub("\\s+", " ", said))
}
SHOWN <- c("chisq.scaled", "df.scaled", "pvalue.scaled", "cfi.scaled", "tli.scaled", "rmsea.scaled", "srmr")
numbers_of <- function(l, m) {
  z <- standardizedSolution(l)
  f <- fitMeasures(l, SHOWN)
  loads <- z[z$op == "=~", ]
  loads <- loads[match(paste(rep(m$lv, lengths(m$items)), unlist(m$items)), paste(loads$lhs, loads$rhs)), ]
  C <- lavInspect(l, "cor.lv")[m$lv, m$lv]
  R <- unclass(lavInspect(l, "sampstat")$cov)
  items <- rownames(m$member)
  list("cut points" = unclass(lavInspect(l, "sampstat")$th), "correlations behind the answers" = R[items, items][lower.tri(R)],
    loadings = loads$est.std, "errors of the loadings" = loads$se, "links of the axes" = C[lower.tri(C)],
    "chi-square" = f[["chisq.scaled"]], "p of the fit" = f[["pvalue.scaled"]], CFI = f[["cfi.scaled"]], TLI = f[["tli.scaled"]],
    RMSEA = f[["rmsea.scaled"]], SRMR = f[["srmr"]])
}
# The numbers before they are standardised, in the order of the prototype: loadings, arrows, what is joined.
raw_of <- function(l, m, u) {
  e <- parameterEstimates(l)
  items <- rownames(m$member)
  left <- ifelse(u$kind == "L", m$lv[u$j], ifelse(u$kind == "T", items[u$i], m$lv[u$i]))
  right <- ifelse(u$kind %in% c("L", "T"), items[ifelse(u$kind == "L", u$i, u$j)], m$lv[u$j])
  sign <- c(L = "=~", B = "~", P = "~~", T = "~~")[u$kind]
  at <- match(paste(left, sign, right), paste(e$lhs, e$op, e$rhs))
  at[is.na(at)] <- match(paste(right, sign, left), paste(e$lhs, e$op, e$rhs))[is.na(at)]
  e[at, c("est", "se")]
}
mine <- function(o, m) {
  many <- sum(m$member)
  list("cut points" = unlist(o$moments$cuts), "correlations behind the answers" = o$moments$R[lower.tri(o$moments$R)], loadings = o$loadings,
    "errors of the loadings" = o$standard_se[seq_len(many)], "links of the axes" = o$links, "chi-square" = o$test[["chi2"]], "p of the fit" = o$test[["p"]],
    CFI = o$fit[["cfi"]], TLI = o$fit[["tli"]], RMSEA = o$fit[["rmsea"]], SRMR = o$fit[["srmr"]])
}

PARTS <- commandArgs(TRUE)
if (length(PARTS) == 0L) PARTS <- c("numbers", "groups", "awkward", "time")
worst <- function(apart, ours, theirs) {
  for (what in names(ours)) {
    if (!identical(is.na(unname(ours[[what]])), is.na(unname(theirs[[what]])))) stop(what, ": only one of the two has a number")
    apart[[what]] <- max(apart[[what]], abs(ours[[what]] - theirs[[what]]), na.rm = TRUE)
  }
  apart
}
show <- function(apart) for (what in names(apart)) cat(sprintf("  %-34s %.1e\n", what, apart[[what]]))

if ("numbers" %in% PARTS) {
  cat("\n== One group: the largest difference over all files ==\n")
  apart <- list()
  newer <- ours_newer <- c()
  files <- skipped <- 0L
  for (k in 2:7) for (form in names(CUTS)) for (n in c(150, 400)) for (shape in 1:3) {
    opts$errors <- if (shape == 3L) "i1:i5" else NULL
    m <- if (shape == 1L) model_for(2L, 3L) else if (shape == 2L) model_for(3L, 4L, c("C1:C2", "C2:C3")) else model_for(3L, 4L)
    X <- closed_up(people(n, k, form, length(m$lv), length(m$items[[1L]]), c(0.8, 0.7, 0.6)))
    o <- tryCatch(ordered_model(X, m), error = function(e) conditionMessage(e))
    l <- by_lavaan(X, m, information.bread = "expected")
    if (is.character(o) || is.null(l$fit) || !lavInspect(l$fit, "converged")) {
      skipped <- skipped + 1L
      cat("  not both:", k, form, n, shape, "| base R:", if (is.character(o)) o else "a solution", "| lavaan:", if (is.null(l$fit)) l$said[[1L]] else lavInspect(l$fit, "converged"), "\n")
      next
    }
    files <- files + 1L
    raw <- raw_of(l$fit, m, o$u)
    theirs <- c(numbers_of(l$fit, m), list("arrows" = raw$est[o$u$kind == "B"], "errors of the arrows" = raw$se[o$u$kind == "B"],
      "every number not standardised" = raw$est, "errors of these" = raw$se))
    ours <- c(mine(o, m), list("arrows" = o$x[o$u$kind == "B"], "errors of the arrows" = o$se[o$u$kind == "B"], "every number not standardised" = o$x, "errors of these" = o$se))
    # With arrows lavaan gives no error for the correlation of two axes.
    if (shape != 2L) {
      z <- standardizedSolution(l$fit)
      z <- z[z$op == "~~" & z$lhs %in% m$lv & z$rhs %in% m$lv & z$lhs != z$rhs, ]
      ours[["errors of the links"]] <- o$standard_se[-seq_len(sum(m$member))]
      theirs[["errors of the links"]] <- z$se
    }
    usual <- numbers_of(by_lavaan(X, m)$fit, m)[["errors of the loadings"]]
    theirs[["errors, as lavaan has them now"]] <- usual
    ours[["errors, as lavaan has them now"]] <- o$observed_se[seq_along(usual)]
    apart <- worst(apart, ours, theirs)
    newer <- c(newer, usual / theirs[["errors of the loadings"]] - 1)
  }
  opts$errors <- NULL
  cat(files, "files compared,", skipped, "not\n")
  show(apart)
  cat(sprintf("errors as lavaan gives them since 0.7-3 against the classic ones: median %+.1f%%, from %+.1f%% to %+.1f%%, further than 10%% apart: %.1f%%\n",
    100 * median(newer), 100 * min(newer), 100 * max(newer), 100 * mean(abs(newer) > 0.1)))
}

# The four steps between groups in the words of lavaan, as Wu & Estabrook (2016) free and hold the numbers.
steps_for <- function(m, cuts, G, step) {
  at <- match(step, ORDERED_STEPS)
  each <- function(values) paste0("c(", paste(values, collapse = ","), ")*")
  same <- function(name) each(rep(name, G))
  held <- function(value, loose) each(c(value, rep(if (loose) "NA" else value, G - 1L)))
  items <- unlist(m$items)
  c(unlist(lapply(m$lv, function(l) paste(l, "=~", paste0(c("1*", rep("", length(m$items[[l]]) - 1L)),
      ifelse(at > 2L & seq_along(m$items[[l]]) > 1L, vapply(paste0("L", m$items[[l]]), same, ""), ""), m$items[[l]], collapse = " + ")))),
    unlist(lapply(items, function(v) c(
      paste(v, "|", paste0(if (at > 1L) vapply(paste0("t", seq_len(cuts), v), same, ""), "t", seq_len(cuts), collapse = " + ")),
      paste0(v, " ~*~ ", held("1", at > 1L), v), paste0(v, " ~ ", held("0", at %in% 2:3), "1")))),
    vapply(m$lv, function(l) paste0(l, " ~ ", held("0", at > 3L), "1"), ""))
}

if ("groups" %in% PARTS) {
  cat("\n== Groups: the largest difference over all files and steps ==\n")
  apart <- list()
  files <- skipped <- 0L
  for (k in 3:7) for (form in names(CUTS)) for (G in 2:3) for (axes in 2:3) {
    m <- model_for(axes, 4L)
    # When answers lean strongly, only few answers and many people leave no answer out in a group.
    if (form == "strong" && k > 4L) next
    n <- if (form == "strong") 1000 else 250
    of <- lapply(seq_len(G), function(g) people(n, k, form, axes, 4L, c(0.8, 0.7, 0.6, 0.7), mean = 0.3 * (g - 1), moved = if (g == 2L) 0.3 else 0))
    X <- do.call(rbind, of)
    group <- rep(letters[seq_len(G)], each = n)
    if (any(vapply(of, function(x) any(apply(x, 2L, function(v) length(unique(v))) < k), TRUE))) {
      skipped <- skipped + 1L
      cat("  left out, an answer is missing in a group:", k, form, G, axes, "\n")
      next
    }
    o <- ordered_groups(X, group, m)
    files <- files + 1L
    before <- NULL
    for (step in ORDERED_STEPS) {
      l <- suppressWarnings(cfa(steps_for(m, k - 1L, G, step), data.frame(X, group = group), ordered = colnames(X), group = "group", estimator = "WLSMV", parameterization = "delta", information.bread = "expected"))
      f <- fitMeasures(l, SHOWN)
      mine_ <- o[[step]]
      ours <- list("chi-square" = mine_$test[["chi2"]], "degrees of freedom" = mine_$test[["df"]], "p of the fit" = mine_$test[["p"]], CFI = mine_$fit[["cfi"]], RMSEA = mine_$fit[["rmsea"]])
      theirs <- list("chi-square" = f[["chisq.scaled"]], "degrees of freedom" = f[["df.scaled"]], "p of the fit" = f[["pvalue.scaled"]], CFI = f[["cfi.scaled"]], RMSEA = f[["rmsea.scaled"]])
      if (!is.null(mine_$change)) {
        d <- suppressMessages(suppressWarnings(as.data.frame(lavTestLRT(before, l))))
        ours <- c(ours, list("chi-square of a step" = mine_$change[["chi2"]], "p of a step" = mine_$change[["p"]]))
        theirs <- c(theirs, list("chi-square of a step" = d[2L, "Chisq diff"], "p of a step" = d[2L, "Pr(>Chisq)"]))
      }
      if (!is.null(mine_$means)) {
        e <- parameterEstimates(l)
        e <- e[e$op == "~1" & e$lhs %in% m$lv & e$group > 1L, ]
        e <- e[order(e$group, match(e$lhs, m$lv)), ]
        ours <- c(ours, list("averages of the axes" = mine_$means$mean, "errors of the averages" = mine_$means$se))
        theirs <- c(theirs, list("averages of the axes" = e$est, "errors of the averages" = e$se))
      }
      apart <- worst(apart, ours, theirs)
      before <- l
    }
  }
  cat(files, "files compared, four steps each,", skipped, "not\n")
  show(apart)
}

if ("awkward" %in% PARTS) {
  cat("\n== Awkward files: what each of the two says ==\n")
  m <- model_for(2L, 3L)
  set.seed(7)
  X <- people(200, 5L, "leaning")
  told <- function(name, X, m, ...) {
    o <- tryCatch(ordered_model(X, m), error = function(e) conditionMessage(e))
    l <- by_lavaan(X, m, ...)
    done <- !is.null(l$fit) && lavInspect(l$fit, "converged")
    cat("\n", name, "\n  base R: ", if (is.character(o)) paste("stops:", o) else sprintf("loadings %s, chi-square %.2f, p %.3f%s", paste(sprintf("%.2f", o$loadings), collapse = " "), o$test[["chi2"]], o$test[["p"]], if (o$impossible) ", IMPOSSIBLE VALUES" else ""),
      "\n  lavaan: ", if (done) with(numbers_of(l$fit, m), sprintf("loadings %s, chi-square %.2f, p %.3f", paste(sprintf("%.2f", loadings), collapse = " "), `chi-square`, `p of the fit`)) else "no solution", "\n", sep = "")
    for (w in unique(l$said)) cat("    says:", substr(w, 1L, 230L), "\n")
  }
  told("nothing special", X, m)
  told("an answer that nobody chose (3 is missing in the first item)", replace(X, cbind(which(X[, 1L] == 3L), 1L), 4L), m)
  told("one person alone with an answer", { Y <- X; Y[Y[, 1L] == 5L, 1L] <- 4L; Y[1L, 1L] <- 5L; Y }, m)
  told("everybody gave the same answer to one item", { Y <- X; Y[, 1L] <- 2L; Y }, m)
  told("the first item turned round", { Y <- X; Y[, 1L] <- 6L - Y[, 1L]; Y }, m)
  told("two items that are the same", { Y <- X; Y[, 2L] <- Y[, 1L]; Y }, m)
  told("two items that are almost the same (4 people differ)", { Y <- X; Y[, 2L] <- Y[, 1L]; Y[1:4, 2L] <- pmin(Y[1:4, 1L] + 1L, 5L); Y }, m)
  told("two answers, and a pair of answers that never occurs together", { Y <- people(200, 2L, "leaning"); Y[Y[, 1L] == 2L, 2L] <- 2L; Y }, m)
  told("a rare answer to one item only from people with the lowest answer to another", { Y <- people(200, 3L, "strong"); Y[Y[, 1L] > 1L, 4L] <- 1L; Y }, m)
  told("30 people", closed_up(people(30, 5L)), m)
  told("60 people, 30 items", closed_up(people(60, 5L, "leaning", 5L, 6L)), model_for(5L, 6L))
  told("two axes that are one", people(200, 4L, link = 1), m)
  told("items that have nothing in common", people(200, 4L, loads = 0.05), m)
  told("an axis with one item", X[, 1:4], model_of_axes(c("C1", "C2"), list(C1 = c("i1", "i2", "i3"), C2 = "i4"), character()))
  opts$errors <- c("i1:i2", "i3:i4")
  told("a model that cannot be told apart: one axis, four items, two pairs of errors joined", people(300, 5L, axes = 1L, each = 4L), model_for(1L, 4L))
  opts$errors <- NULL
  Y <- X
  Y[cbind(sample(200, 60, TRUE), sample(6, 60, TRUE))] <- NA
  told("empty answers (lavaan leaves these people out, as the app does)", Y, m)
  l <- by_lavaan(Y, m, missing = "pairwise")
  cat("    with missing = \"pairwise\" lavaan keeps", lavInspect(l$fit, "nobs"), "people; without it", lavInspect(by_lavaan(Y, m)$fit, "nobs"), "\n")
  Y <- data.frame(rbind(people(150, 5L), people(150, 5L)), group = rep(1:2, each = 150))
  Y$i1[Y$group == 2 & Y$i1 == 5] <- 4L
  cat("\nan answer that nobody chose in one group\n  base R: ", tryCatch({ ordered_groups(as.matrix(Y[1:6]), Y$group, m); "a solution" }, error = function(e) paste("stops:", conditionMessage(e))),
    "\n  lavaan: ", tryCatch({ cfa(steps_for(m, 4L, 2L, "cuts"), Y, ordered = names(Y)[1:6], group = "group"); "a solution" }, error = function(e) paste("stops:", substr(gsub("\\s+", " ", conditionMessage(e)), 1L, 230L)), warning = function(w) paste("warns:", substr(gsub("\\s+", " ", conditionMessage(w)), 1L, 230L))), "\n", sep = "")
}

if ("time" %in% PARTS) {
  cat("\n== Seconds for one model, middle of three runs, one processor ==\n")
  cat(sprintf("%8s %8s %8s | %8s %8s\n", "items", "answers", "people", "base R", "lavaan"))
  options(warn = -1)
  middle <- function(run) median(replicate(3L, system.time(run())[["elapsed"]]))
  for (size in list(c(2, 3), c(4, 5), c(5, 6), c(8, 5))) for (k in c(5L, 7L)) for (n in c(200, 1000)) {
    m <- model_for(size[[1L]], size[[2L]])
    X <- closed_up(people(n, k, "leaning", size[[1L]], size[[2L]]))
    cat(sprintf("%8d %8d %8d | %8.2f %8.2f\n", ncol(X), k, n, middle(function() ordered_model(X, m)), middle(function() by_lavaan(X, m))))
  }
  empty <- function(code) median(replicate(5L, system.time(system2(file.path(R.home("bin"), "Rscript"), c("-e", shQuote(code)), stdout = FALSE, stderr = FALSE))[["elapsed"]]))
  cat(sprintf("starting R: %.2f, and with lavaan: %.2f\n", empty("1"), empty("library(lavaan)")))
}
