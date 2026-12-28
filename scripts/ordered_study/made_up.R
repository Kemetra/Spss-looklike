# Made-up people for the study of ordered answers. Read by side_by_side.R and trials.R after ordered.R.

# Where a feeling turns into the next answer. "even": all answers equally often; "leaning": most people at one end, as
# in many questionnaires on satisfaction; "strong": more so, with 89% on the last of two answers and 44% on the last of seven.
CUTS <- list(
  even = function(k) qnorm(seq_len(k - 1L) / k),
  leaning = function(k) qnorm(cumsum(rev(seq_len(k)^1.6) / sum(seq_len(k)^1.6))[-k]),
  strong = function(k) qnorm(cumsum(rev(seq_len(k)^3) / sum(seq_len(k)^3))[-k])
)

# `axes` axes that go together by `link`, `each` items for each, standardised loadings in turn from `loads`.
# `second`: a loading of the last item of the first axis on the second axis as well, which the model does not know.
# `mean`: how far these people stand above others. `moved`: added to all cut points of the first item.
people <- function(n, k, form = "even", axes = 2L, each = 3L, loads = 0.7, link = 0.4, second = 0, mean = 0, moved = 0) {
  common <- rnorm(n)
  F <- sqrt(link) * common + sqrt(1 - link) * matrix(rnorm(n * axes), n)
  p <- axes * each
  loads <- rep_len(loads, p)
  axis <- rep(seq_len(axes), each = each)
  Z <- F[, axis] * rep(loads, each = n)
  left <- 1 - loads^2
  if (second != 0) {
    Z[, each] <- Z[, each] + second * F[, 2L]
    left[[each]] <- left[[each]] - second^2 - 2 * second * loads[[each]] * link
  }
  Z <- Z + rep(loads * mean, each = n) + matrix(rnorm(n * p), n) * rep(sqrt(left), each = n)
  cuts <- CUTS[[form]](k)
  X <- vapply(seq_len(p), function(i) findInterval(Z[, i], cuts + if (i == 1L) moved else 0) + 1L, integer(n))
  colnames(X) <- paste0("i", seq_len(p))
  X
}

model_for <- function(axes, each, arrows = character()) {
  lv <- paste0("C", seq_len(axes))
  model_of_axes(lv, split(paste0("i", seq_len(axes * each)), rep(factor(lv, lv), each = each)), arrows)
}
# The same model in the words of lavaan.
words_for <- function(m) {
  c(vapply(m$lv, function(l) paste(l, "=~", paste(m$items[[l]], collapse = " + ")), ""),
    unlist(lapply(m$explained, function(l) paste(l, "~", paste(m$lv[m$causes[[l]]], collapse = " + ")))),
    vapply(strsplit(as.character(opts$errors), ":"), paste, "", collapse = " ~~ "))
}
