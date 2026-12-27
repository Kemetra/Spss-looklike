#include signed.part
result("repeated_medians", "<<القياسان|The two measurements>>", middle)
w <- signed_ranks(variables[[1]], variables[[2]])
result("signed_ranks:1", "<<من ارتفع ومن انخفض|Who went up and who went down>>", data.frame(
  n = c(length(w$first), length(w$second), n - w$n, n),
  mean_rank = c(if (length(w$first)) mean(w$first) else NA, if (length(w$second)) mean(w$second) else NA, NA, NA),
  sum_ranks = c(sum(w$first), sum(w$second), NA, NA),
  row.names = c("<<الأول أعلى|First is higher>>", "<<الثاني أعلى|Second is higher>>", "<<متساويان|The same>>", "<<المجموع|Total>>")
))
result("wilcoxon", "<<اختبار ويلكوكسون|Wilcoxon's test>>", data.frame(z = w$z, p = w$p, p_exact = w$p_exact, row.names = "Wilcoxon"))

# <<اختبار الإشارة: يعدّ من ارتفع ومن انخفض فقط|The sign test only counts who went up and who went down>>
changed <- c(length(w$first), length(w$second))
sign_test <- data.frame(n = sum(changed), p = min(1, SIDES * pbinom(min(changed), sum(changed), 0.5)), row.names = "<<اختبار الإشارة|Sign test>>")
if (sum(changed) > 25) {
  # <<هذا التقريب هو ما يطبعه SPSS بعد 25 شخصًا|The approximation that SPSS prints above 25 people>>
  sign_test$z <- min(0, (min(changed) + 0.5 - sum(changed) / 2) / sqrt(sum(changed) / 4))
  sign_test$p_approx <- SIDES * pnorm(-abs(sign_test$z))
}
result("sign_test", "<<اختبار الإشارة|Sign test>>", sign_test)
result("effect_size", "<<حجم الفرق|Size of the difference>>",
  data.frame(value = w$effect, ci_low = w$ci[[1]], ci_high = w$ci[[2]], row.names = "<<الارتباط الثنائي للرتب|Matched rank-biserial correlation>>"))
