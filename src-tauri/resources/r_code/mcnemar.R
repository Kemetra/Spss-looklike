# <<نفس السؤال مرتين لنفس الأشخاص|One question, asked twice of the same people>>
complete <- complete.cases(first, second)
counts <- unclass(table(first[complete], second[complete]))
names(dimnames(counts)) <- NULL
n <- sum(counts)
#include counts.part
result("crosstab", "<<المرة الأولى في الصفوف والثانية في الأعمدة|The first time in the rows, the second in the columns>>",
  count_table(counts[rowSums(counts) > 0, , drop = FALSE]))

# <<اختبار مكنمار ينظر فقط إلى من غيّر إجابته|McNemar's test looks only at the people who changed their answer>>
dropped <- counts[2, 1]
gained <- counts[1, 2]
changed <- dropped + gained
chi2 <- (dropped - gained)^2 / changed
tests <- data.frame(
  chi2 = c(chi2, NA), df = c(1, NA), p = c(pchisq(chi2, 1, lower.tail = FALSE), binom.test(c(dropped, gained))$p.value),
  row.names = c("McNemar", "<<مكنمار الدقيق|McNemar, exact>>")
)
if (changed > 25) {
  corrected <- max(0, abs(dropped - gained) - 1)^2 / changed
  tests["<<مكنمار بالتصحيح كما في SPSS|McNemar, corrected as in SPSS>>", ] <- c(corrected, 1, pchisq(corrected, 1, lower.tail = FALSE))
}
result("mcnemar", "<<هل تغيرت الإجابات؟|Did the answers change?>>", tests)

# <<التغير في النسبة وحدوده بطريقة Bonett وPrice|The change in the share, with Bonett and Price's interval>>
hi <- (dropped + 1) / (n + 2)
lo <- (gained + 1) / (n + 2)
half <- qnorm(ENDS[[2]]) * sqrt((hi + lo - (hi - lo)^2) / (n + 2))
result("share_change:1", paste("<<نسبة|Share of>>", rownames(counts)[[2]]), data.frame(
  first_percent = 100 * sum(counts[2, ]) / n, second_percent = 100 * sum(counts[, 2]) / n, diff_percent = 100 * (dropped - gained) / n,
  ci_low_percent = 100 * (hi - lo - half), ci_high_percent = 100 * (hi - lo + half), row.names = "<<الأولى - الثانية|First - second>>"
))
