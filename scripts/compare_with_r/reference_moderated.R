# Reference values for a moderator inside PLS-SEM: the two-stage approach of Henseler and Chin (2010) and of Becker, Ringle
# and Sarstedt (2018), worked out on the answers of the people with lohmoeller() of reference_pls.R and lm(). Read by reference.R.
# A, B, C and y are the axes of that file. C changes the arrow from A to Y, and so does B.
mod_numbers <- function(Z, e, quick = FALSE) {
  S <- as.data.frame(e$S); S$AB <- S$A * S$B; S$AC <- S$A * S$C; whole <- lm(Y ~ A + B + C + AB + AC, S); b <- coef(whole); r2 <- function(m) 1 - sum(resid(m)^2) / sum((S$Y - mean(S$Y))^2); out <- list()
  out[paste0("pls_paths/", c("A", "B", "C"), "|Y/b")] <- b[c("A", "B", "C")]; out["pls_paths/A|B/b"] <- cor(S$A, S$B)
  out["pls_indirect/A|B|Y/b"] <- cor(S$A, S$B) * b[["B"]]; out["pls_total/A|Y/b"] <- b[["A"]] + cor(S$A, S$B) * b[["B"]]; out["pls_r2/Y/r2"] <- r2(whole)
  out[c("pls_moderation/A|B|Y/b", "pls_moderation/A|C|Y/b")] <- b[c("AB", "AC")]
  for (l in c("B", "C")) {
    # The moderator is measured from each place, so the coefficient of A is the slope there.
    places <- pmin(pmax(c(-1, 0, 1), min(S[[l]])), max(S[[l]]))
    for (i in 1:3) { D <- S; D$moved <- D[[l]] - e$places[[l]][[i]]; D$both <- D$A * D$moved; other <- setdiff(c("AB", "AC"), paste0("A", l)); out[sprintf("pls_slopes@A|%s|Y/%s/b", l, c("mean_less_sd", "at_mean", "mean_plus_sd")[[i]])] <- if (quick) b[["A"]] + e$places[[l]][[i]] * b[[paste0("A", l)]] else coef(lm(reformulate(c("A", setdiff(c("B", "C"), l), "moved", "both", other), "Y"), D))[["A"]] }
    if (quick) next
    less <- lm(reformulate(setdiff(c("A", "B", "C", "AB", "AC"), paste0("A", l)), "Y"), S); gain <- r2(whole) - r2(less); at <- paste0("pls_moderation/A|", l, "|Y/")
    out[paste0(at, c("r2_change", "f2_product", "vif"))] <- c(gain, gain / (1 - r2(whole)), 1 / (1 - summary(lm(reformulate(setdiff(c("A", "B", "C", "AB", "AC"), paste0("A", l)), paste0("A", l)), S))$r.squared))
    # The line of the drawing at each end, the other axes at their average.
    for (i in 1:3) { D <- as.data.frame(matrix(0, 2, 5, dimnames = list(NULL, c("A", "B", "C", "AB", "AC")))); ends <- pmin(pmax(c(-1, 1), min(S$A)), max(S$A)); D$A <- ends; D[[l]] <- e$places[[l]][[i]]; D[[paste0("A", l)]] <- D$A * D[[l]]
      out[sprintf("pls_slope_lines@A|%s|Y/%s/%s", l, c("mean_less_sd", "at_mean", "mean_plus_sd")[[i]], c("y_low", "y_high"))] <- predict(whole, D)
      out[sprintf("pls_slope_lines@A|%s|Y/%s/%s", l, c("mean_less_sd", "at_mean", "mean_plus_sd")[[i]], c("x_low", "x_high"))] <- ends; out[sprintf("pls_slopes@A|%s|Y/%s/w_value", l, c("mean_less_sd", "at_mean", "mean_plus_sd")[[i]])] <- places[i] }
  }
  unlist(out)
}
mod_everybody <- function(d) { Z <- unit(d); e <- lohmoeller(Z); e$places <- lapply(list(B = e$S[, "B"], C = e$S[, "C"]), function(x) pmin(pmax(c(-1, 0, 1), min(x)), max(x))); list(Z = Z, e = e, x = mod_numbers(Z, e), n = nrow(Z)) }

# Every sample repeats both steps. The places on the moderator stay those of everybody.
mod_samples <- function(all) {
  same_draws(20251225); rows <- lapply(1:5000, function(i) sample.int(all$n, all$n, TRUE)); sides <- pls_sides(all$Z, all$e)
  B <- do.call(rbind, parallel::mclapply(rows, function(r) { X <- all$Z[r, ]; if (any(apply(X, 2, sd) < 1e-8)) return(NULL); f <- lohmoeller(unit(X), NULL, 1e-9, sides = sides); if (is.null(f)) return(NULL); f$places <- all$e$places; mod_numbers(NULL, f, TRUE) }, mc.cores = 2))
  for (k in setdiff(colnames(B), "pls_r2/Y/r2")) {
    at <- strsplit(k, "/")[[1]]; sample_facts("plsmb", at[1], at[2], all$x[[k]], B[, k], !at[1] %in% c("pls_indirect", "pls_total"), FALSE)
    if (at[1] == "pls_moderation") sample_facts("plsmb", "pls_moderation_boot", at[2], all$x[[k]], B[, k], FALSE)
  }
}
mod_put <- function(x) for (k in names(x)) add("plsm", k, x[[k]])
# What the arrows and the products together leave of the result.
mod_people <- function(d, all) { S <- as.data.frame(all$e$S); pls_people_and_squares("plsm", d, all$e, list(Y = cbind(S$A * S$B, S$A * S$C))) }
