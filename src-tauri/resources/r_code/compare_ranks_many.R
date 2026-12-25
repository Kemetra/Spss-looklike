#include ranks_start.part
# <<اختبار كروسكال واليس|The Kruskal-Wallis test>>
kruskal <- kruskal.test(outcome, group)
h <- kruskal$statistic[[1]]
result("kruskal", "<<اختبار كروسكال واليس|Kruskal-Wallis test>>",
  data.frame(h = h, df = kruskal$parameter[[1]], p = kruskal$p.value, row.names = "Kruskal-Wallis"))
result("effect_size", "<<حجم التأثير|Size of the effect>>",
  data.frame(value = h / (total - 1), row.names = "<<مربع إبسيلون|Epsilon squared>>"))

# <<كل مجموعتين معًا بطريقة Dunn|Every two groups, with Dunn's comparisons>>
pairs <- combn(length(n), 2)
i <- pairs[1, ]
j <- pairs[2, ]
gap <- (sums / n)[i] - (sums / n)[j]
z <- gap / sqrt(spread * (1 / n[i] + 1 / n[j]))
p <- 2 * pnorm(-abs(z))
result("dunn", "<<مقارنات Dunn|Dunn's comparisons>>", data.frame(
  rank_diff = gap, z = z, p = p, p_holm = p.adjust(p, "holm"), p_bonferroni = p.adjust(p, "bonferroni"),
  row.names = paste(levels(group)[i], levels(group)[j], sep = " - ")
))
