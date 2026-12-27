# <<نأخذ من عنده القياسان فقط|Only people with both measurements take part>>
variables <- variables[complete.cases(variables), ]
first <- variables[[1]]
second <- variables[[2]]
n <- length(first)
result("repeated_stats", "<<القياسان|The two measurements>>", data.frame(
  mean = colMeans(variables), n = n, sd = sapply(variables, sd), se = sapply(variables, sd) / sqrt(n)
))
if (n > 2 && sd(first) > 0 && sd(second) > 0) {
  link <- cor.test(first, second)
  result("paired_correlation", "<<العلاقة بين القياسين|How the two go together>>",
    data.frame(n = n, r = link$estimate, p = link$p.value, row.names = "r"))
}

# <<اختبار ت للقياسات المرتبطة|The paired t test>>
test <- t.test(first, second, paired = TRUE, conf.level = LEVEL)
change <- first - second
result("paired_test", "<<اختبار ت للقياسات المرتبطة|Paired t test>>", data.frame(
  diff = mean(change), sd = sd(change), se = sd(change) / sqrt(n), ci_low = test$conf.int[[1]], ci_high = test$conf.int[[2]],
  t = test$statistic, df = test$parameter, p = test$p.value * SIDES / 2, row.names = paste(names(variables), collapse = " - ")
))

# <<حجم الفرق وحدوده|Size of the difference and its interval>>
#use t_noncentrality_ci
dz_ci <- t_noncentrality_ci(test$statistic[[1]], n - 1) / sqrt(n)
result("effect_size", "<<حجم الفرق|Size of the difference>>",
  data.frame(value = mean(change) / sd(change), ci_low = dz_ci[[1]], ci_high = dz_ci[[2]], row.names = "Cohen's dz"))
