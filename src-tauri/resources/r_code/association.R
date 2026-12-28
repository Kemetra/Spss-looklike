# <<نأخذ من عنده الإجابتان فقط|Only people with both answers take part>>
complete <- complete.cases(first, second)
counts <- unclass(table(droplevels(first[complete]), droplevels(second[complete])))
names(dimnames(counts)) <- NULL
n <- sum(counts)
#include counts.part
result("crosstab", "<<جدول التكرارات|The table of counts>>", count_table(counts))
# <<العدد المتوقع لو لم توجد علاقة|The counts expected if there were no relationship>>
expected <- outer(rowSums(counts), colSums(counts)) / n
result("expected_counts", "<<الأعداد المتوقعة|Expected counts>>", expected)

# <<اختبار مربع كاي|The chi-square test>>
df <- (nrow(counts) - 1) * (ncol(counts) - 1)
chi2 <- suppressWarnings(chisq.test(counts, correct = FALSE))$statistic[[1]]
row <- function(x, p = pchisq(x, df, lower.tail = FALSE)) data.frame(chi2 = x, df = if (is.na(x)) NA else df, p = p)
if (length(counts) == 4) {
  corrected <- suppressWarnings(chisq.test(counts, correct = TRUE))$statistic[[1]]
  tests <- rbind(
    "<<كاي بتعديل n - 1|Chi-square, n - 1>>" = row(chi2 * (n - 1) / n), "<<كاي لبيرسون|Pearson chi-square>>" = row(chi2),
    "<<كاي بتصحيح الاستمرارية|Continuity correction>>" = row(corrected),
    "<<اختبار فيشر الدقيق|Fisher's exact test>>" = row(NA, fisher.test(counts)$p.value)
  )
} else {
  tests <- rbind("<<كاي لبيرسون|Pearson chi-square>>" = row(chi2))
  if (100 * sum(expected < 5) / length(expected) > 20 || any(expected < 1)) {
    # <<أعداد متوقعة صغيرة: اختبار فيشر بالمحاكاة، برقم بداية ثابت|Small expected counts: Fisher's test by simulation, from a fixed start>>
    set.seed(20251225)
    tests <- rbind(tests, "<<فيشر بالمحاكاة|Fisher, simulated>>" = row(NA, fisher.test(counts, simulate.p.value = TRUE, B = 100000)$p.value))
  }
}
result("chi_square", "<<هل توجد علاقة؟|Is there a relationship?>>", tests)
if (length(counts) > 4) {
  result("residuals", "<<أي الخانات تختلف عن المتوقع (بعيد عن 0)|Which cells differ from what is expected (far from 0)>>",
    unclass(suppressWarnings(chisq.test(counts))$stdres))
}
#use cramer_v_ci
most <- n * (min(dim(counts)) - 1)
v_ci <- cramer_v_ci(chi2, df, most)
result("effect_size", "<<قوة العلاقة|Strength of the relationship>>",
  data.frame(value = sqrt(chi2 / most), ci_low = v_ci[[1]], ci_high = v_ci[[2]], row.names = "Cramer's V"))

if (length(counts) == 4) {
  # <<الفرق بين النسبتين وحدوده بطريقة Newcombe|The difference between the two shares, with Newcombe's interval>>
  #use wilson
  each <- rowSums(counts)
  share <- counts[, 2] / each
  a <- wilson(counts[1, 2], each[[1]])
  b <- wilson(counts[2, 2], each[[2]])
  gap <- share[[1]] - share[[2]]
  result("share_difference:1", paste("<<نسبة|Share of>>", colnames(counts)[[2]]), data.frame(
    first_percent = 100 * share[[1]], second_percent = 100 * share[[2]], diff_percent = 100 * gap,
    ci_low_percent = 100 * (gap - sqrt((share[[1]] - a[[1]])^2 + (b[[2]] - share[[2]])^2)),
    ci_high_percent = 100 * (gap + sqrt((a[[2]] - share[[1]])^2 + (share[[2]] - b[[1]])^2)),
    row.names = paste(rownames(counts), collapse = " - ")
  ))
}
