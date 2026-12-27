# <<نأخذ من عنده كل القياسات فقط|Only people with every measurement take part>>
x <- as.matrix(variables[complete.cases(variables), ])
n <- nrow(x)
k <- ncol(x)
result("repeated_stats", "<<القياسات|The measurements>>", data.frame(
  mean = colMeans(x), n = n, sd = apply(x, 2, sd), se = apply(x, 2, sd) / sqrt(n)
))

# <<تحليل التباين للقياسات المتكررة: نفصل فرق الأشخاص عن فرق القياسات|Repeated measures: differences between people are kept apart from differences between measurements>>
ss_time <- n * sum((colMeans(x) - mean(x))^2)
# <<ما يبقى بعد خصم متوسط الشخص ومتوسط القياس|What is left after the person's mean and the measurement's mean>>
left <- sweep(x - rowMeans(x), 2, colMeans(x)) + mean(x)
ss_error <- sum(left^2)
df1 <- k - 1
df2 <- (n - 1) * (k - 1)
f <- (ss_time / df1) / (ss_error / df2)
# <<تصحيح عدم الكروية: جرين هاوس جايسر وهوين فلت|Corrections for unequal spreads of the differences: Greenhouse-Geisser and Huynh-Feldt>>
centre <- diag(k) - 1 / k
s <- centre %*% cov(x) %*% centre
gg <- sum(diag(s))^2 / (df1 * sum(s^2))
hf <- (n * df1 * gg - 2) / (df1 * (n - 1 - df1 * gg))
if (!is.finite(hf) || hf > 1 || hf < gg) hf <- 1
epsilon <- c("Greenhouse-Geisser" = gg, "Huynh-Feldt" = hf, "<<بدون تصحيح|No correction>>" = 1)
result("repeated_anova", "<<هل تختلف القياسات؟|Do the measurements differ?>>", data.frame(
  f = f, df1 = epsilon * df1, df2 = epsilon * df2, epsilon = epsilon, p = pf(f, epsilon * df1, epsilon * df2, lower.tail = FALSE)
))
# <<اختبار ماوكلي: هل تشتت الفروق متساوٍ؟|Mauchly's test: are the differences spread equally?>>
spreads <- eigen(s, symmetric = TRUE, only.values = TRUE)$values[seq_len(df1)]
w <- prod(spreads) / mean(spreads)^df1
if (is.finite(w) && w > 0 && n > k) {
  shrink <- 1 - (2 * df1^2 + df1 + 2) / (6 * df1 * (n - 1))
  chi2 <- -(n - 1) * shrink * log(w)
  df <- k * df1 / 2 - 1
  extra <- (df1 + 2) * (df1 - 1) * (df1 - 2) * (2 * df1^3 + 6 * df1^2 + 3 * df1 + 2) / (288 * ((n - 1) * df1 * shrink)^2)
  above <- function(df) pchisq(chi2, df, lower.tail = FALSE)
  result("repeated_mauchly", "<<اختبار ماوكلي للكروية|Mauchly's test of sphericity>>",
    data.frame(mauchly_w = w, chi2 = chi2, df = df, p = min(1, above(df) + extra * (above(df + 4) - above(df))), row.names = "Mauchly"))
}
#use partial_eta_ci
# <<حدوده بتصحيح جرين هاوس جايسر|Its interval, with the Greenhouse-Geisser correction>>
eta_ci <- partial_eta_ci(f, gg * df1, gg * df2)
result("effect_size", "<<حجم التأثير|Size of the effect>>",
  data.frame(value = ss_time / (ss_time + ss_error), ci_low = eta_ci[[1]], ci_high = eta_ci[[2]], row.names = "<<مربع إيتا الجزئي|Partial eta squared>>"))

# <<كل قياسين معًا|Every two measurements>>
pairs <- combn(k, 2)
change <- x[, pairs[1, ], drop = FALSE] - x[, pairs[2, ], drop = FALSE]
gap <- colMeans(change)
se <- apply(change, 2, sd) / sqrt(n)
t <- ifelse(se > 0, gap / se, NA)
p <- ifelse(se > 0, 2 * pt(-abs(t), n - 1), ifelse(gap == 0, 1, NA))
half <- qt(ENDS[[2]], n - 1) * se
result("repeated_pairs", "<<كل قياسين معًا|Every two measurements>>", data.frame(
  diff = gap, se = se, ci_low = gap - half, ci_high = gap + half, t = t, p = p,
  p_holm = p.adjust(p, "holm", n = length(p)), p_bonferroni = pmin(1, p * length(p)),
  row.names = paste(colnames(x)[pairs[1, ]], colnames(x)[pairs[2, ]], sep = " - ")
))
