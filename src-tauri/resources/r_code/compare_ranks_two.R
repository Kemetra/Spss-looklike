#include ranks_start.part
# <<اختبار مان ويتني|The Mann-Whitney test>>
u <- sums[[1]] - n[[1]] * (n[[1]] + 1) / 2
smaller <- min(u, prod(n) - u)
z <- (smaller - prod(n) / 2) / sqrt(spread * prod(n) / total)
# <<القيمة الدقيقة تُحسب حتى 50 شخصًا|The exact p-value is calculated for up to 50 people>>
#use exact_rank_sum
result("mann_whitney", "<<اختبار مان ويتني|Mann-Whitney test>>", data.frame(
  u = smaller, z = z, p = SIDES * pnorm(-abs(z)),
  p_exact = if (total <= 50) exact_rank_sum(ranks, n[[1]], sums[[1]]) else NA, row.names = "Mann-Whitney"
))
#use rank_biserial_ci
sides <- split(outcome, group)
size_ci <- rank_biserial_ci(sides[[1]], sides[[2]])
result("effect_size", "<<حجم الفرق|Size of the difference>>",
  data.frame(value = 2 * u / prod(n) - 1, ci_low = size_ci[[1]], ci_high = size_ci[[2]], row.names = "<<الارتباط الثنائي للرتب|Rank-biserial correlation>>"))
