# Reference values for the arrows of the covariance model between groups. Read by reference.R after reference_sem.R, whose models
# and search it uses.
#
# lavaan gives three models of all groups at once: the same pattern, then equal loadings, then every arrow equal as well. One arrow
# at a time made equal, beside the model with equal loadings, is the test of that arrow (lavTestLRT). p.adjust allows for their number.
# The item that gives the unit is the one of the model of everybody, chosen from all who answered every item.
GROUP_MODELS <- list(grp = list(model = SEM_MODELS$cfa, by = "g3"), grpt = list(model = SEM_MODELS$cfat, by = "g2"))

groups_case <- function(case, model = GROUP_MODELS[[case]]$model, by = GROUP_MODELS[[case]]$by) {
  items <- unlist(model$blocks, use.names = FALSE); all <- cc(items); d <- cc(by, items); d[[by]] <- droplevels(d[[by]]); levels <- levels(d[[by]]); G <- length(levels); n <- nrow(d)
  for (l in levels) put(case, "sem_group_sizes", l, n = sum(d[[by]] == l), percent = 100 * mean(d[[by]] == l))
  arrows <- do.call(rbind, lapply(names(model$causes), function(to) data.frame(from = model$causes[[to]], to = to))); arrows$name <- paste0("r", seq_len(nrow(arrows)))
  lines <- strsplit(sem_words(model, all), "\n", fixed = TRUE)[[1]]; own <- paste0(arrows$to, "~", vapply(arrows$name, function(a) paste0("c(", paste0(a, "_", seq_len(G), collapse = ","), ")"), ""), "*", arrows$from)
  words <- paste(c(lines[!grepl("^[A-Z]~[^~]", lines)], own), collapse = "\n"); same <- function(a) paste0(a, "_1==", a, "_", 2:G, collapse = "\n")
  fit <- function(more = NULL, equal = "loadings") { say <- paste(c(words, more), collapse = "\n"); m <- search(say, d, group = by, group.label = levels, group.equal = equal, tries = 4); m }
  size <- function(m) setNames(as.list(fitMeasures(m, c("chisq", "df", "pvalue", "cfi", "rmsea", "srmr"))), c("chi2", "df", "p", "cfi", "rmsea", "srmr"))
  step <- function(row, m) do.call(put, c(list(case, "sem_group_steps", row), size(m)))
  cost <- function(row, m, before) { a <- lavTestLRT(before, m); x <- size(m); y <- size(before); put(case, "sem_group_changes", row, chi2 = a[2, "Chisq diff"], df = a[2, "Df diff"], p = a[2, "Pr(>Chisq)"], cfi_change = x$cfi - y$cfi, rmsea_change = x$rmsea - y$rmsea, srmr_change = x$srmr - y$srmr) }
  free <- fit(equal = ""); step("pattern", free); base <- fit(); step("loadings", base); cost("loadings", base, free)
  if (nrow(arrows) > 1) { every <- fit(same(arrows$name)); step("paths", every); cost("paths", every, base) }

  # The size in each group, and the difference of two groups with the error of a difference.
  e <- parameterEstimates(base); z <- standardizedSolution(base); V <- vcov(base); tests <- lapply(arrows$name, function(a) lavTestLRT(base, fit(same(a)))[2, ]); p <- vapply(tests, function(t) t[["Pr(>Chisq)"]], 0); holm <- p.adjust(p, "holm")
  for (i in seq_len(nrow(arrows))) {
    way <- paste(arrows$from[i], arrows$to[i], sep = "|"); mine <- e[e$op == "~" & e$lhs == arrows$to[i] & e$rhs == arrows$from[i], ]; mine <- mine[order(mine$group), ]; beta <- z[z$op == "~" & z$lhs == arrows$to[i] & z$rhs == arrows$from[i], ]; beta <- beta$est.std[order(beta$group)]
    gap <- if (G == 2) { k <- paste0(arrows$name[i], "_", 1:2); g <- mine$est[2] - mine$est[1]; half <- qnorm(.975) * sqrt(sum(diag(V[k, k])) - 2 * V[k[1], k[2]]); c(diff = g, ci_low = g - half, ci_high = g + half) }
    put(case, "sem_group_paths", way, setNames(mine$est, levels), gap, chi2 = tests[[i]][["Chisq diff"]], df = tests[[i]][["Df diff"]], p = p[i], if (nrow(arrows) > 1) c(p_holm = holm[i]))
    for (g in seq_len(G)) put(case, paste0("sem_group_arrows@", levels[g]), way, b = mine$est[g], se = mine$se[g], z = mine$z[g], p = mine$pvalue[g], beta = beta[g])
  }
}
