#include signed.part
# <<اختبار فريدمان: نرتب قياسات كل شخص وحده|Friedman's test: each person's measurements are ranked>>
ranks <- t(apply(signif(as.matrix(variables), 12), 1, rank))
middle$mean_rank <- colMeans(ranks)
result("repeated_medians", "<<القياسات|The measurements>>", middle)
friedman <- friedman.test(ranks)
result("friedman", "<<اختبار فريدمان|Friedman's test>>",
  data.frame(chi2 = friedman$statistic, df = friedman$parameter, p = friedman$p.value, row.names = "Friedman"))
#use kendall_w_ci
w <- friedman$statistic[[1]] / (n * (k - 1))
w_ci <- kendall_w_ci(ranks, w)
result("effect_size", "<<حجم التأثير|Size of the effect>>",
  data.frame(value = w, ci_low = w_ci[[1]], ci_high = w_ci[[2]], row.names = "Kendall's W"))

# <<كل قياسين معًا بويلكوكسون. القيمة الدقيقة حتى 50 شخصًا|Every two measurements, with Wilcoxon's test. Exact for up to 50 people>>
pairs <- combn(k, 2)
pair_names <- paste(names(variables)[pairs[1, ]], names(variables)[pairs[2, ]], sep = " - ")
tests <- lapply(seq_len(ncol(pairs)), function(i) signed_ranks(variables[[pairs[1, i]]], variables[[pairs[2, i]]]))
p <- sapply(tests, function(w) if (n <= EXACT_LIMIT && w$n > 0) w$p_exact else w$p)
result("signed_rank_pairs", "<<كل قياسين معًا|Every two measurements>>", data.frame(
  z = sapply(tests, function(w) w$z), p = p, p_holm = p.adjust(p, "holm"), rank_r = sapply(tests, function(w) w$effect),
  effect_low = sapply(tests, function(w) w$ci[[1]]), effect_high = sapply(tests, function(w) w$ci[[2]]), row.names = pair_names
))

# <<مقارنات Dunn التي يطبعها SPSS بعد فريدمان|Dunn's comparisons, which SPSS prints after Friedman's test>>
gap <- colMeans(ranks)[pairs[1, ]] - colMeans(ranks)[pairs[2, ]]
z <- gap / sqrt(k * (k + 1) / (6 * n))
p <- 2 * pnorm(-abs(z))
result("friedman_dunn", "<<مقارنات Dunn|Dunn's comparisons>>", data.frame(
  rank_diff = gap, z = z, p = p, p_holm = p.adjust(p, "holm"), p_bonferroni = p.adjust(p, "bonferroni"), row.names = pair_names
))
