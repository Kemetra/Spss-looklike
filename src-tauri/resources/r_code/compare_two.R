# <<نأخذ من عنده الإجابتان فقط|Only people with both answers take part>>
complete <- complete.cases(outcome, group)
outcome <- outcome[complete]
group <- droplevels(group[complete])
first <- outcome[group == levels(group)[[1]]]
second <- outcome[group == levels(group)[[2]]]

groups <- split(outcome, group)
result("group_stats", "<<المجموعتان|The two groups>>", data.frame(
  n = lengths(groups), mean = sapply(groups, mean), sd = sapply(groups, sd), se = sapply(groups, sd) / sqrt(lengths(groups))
))

# <<اختبار ت: ويلش لا يفترض تساوي التباين، وهو الأساسي|The t test. Welch's does not assume equal variances, and it is the main one>>
welch <- t.test(first, second, conf.level = LEVEL)
student <- t.test(first, second, var.equal = TRUE, conf.level = LEVEL)
t_row <- function(test) data.frame(
  t = test$statistic, df = test$parameter, p = test$p.value * SIDES / 2, diff = mean(first) - mean(second),
  se_diff = test$stderr, ci_low = test$conf.int[[1]], ci_high = test$conf.int[[2]]
)
t_table <- rbind(t_row(welch), t_row(student))
rownames(t_table) <- c("Welch", "Student")
result("t_test", "<<اختبار ت|t test>>", t_table)

# <<حجم الفرق (Cohen's d) وحدوده|Size of the difference (Cohen's d) and its interval>>
#use t_noncentrality_ci
#use cohen_d_ci
n <- c(length(first), length(second))
pooled_sd <- sqrt(((n[[1]] - 1) * var(first) + (n[[2]] - 1) * var(second)) / (sum(n) - 2))
d_ci <- cohen_d_ci(student$statistic[[1]], n)
result("effect_size", "<<حجم الفرق|Size of the difference>>",
  data.frame(value = (mean(first) - mean(second)) / pooled_sd, ci_low = d_ci[[1]], ci_high = d_ci[[2]], row.names = "Cohen's d"))

# <<اختبار ليفين لتساوي التباين، للعلم فقط|Levene's test of equal variances, for information only>>
distance <- abs(outcome - ave(outcome, group))
levene <- anova(lm(distance ~ group))
result("levene", "<<اختبار ليفين|Levene's test>>",
  data.frame(f = levene[["F value"]][[1]], df1 = levene$Df[[1]], df2 = levene$Df[[2]], p = levene[["Pr(>F)"]][[1]], row.names = "Levene"))

# <<متوسط كل مجموعة وحدوده، كما في الرسم|The average of each group and its interval, as in the drawing>>
result("group_ranges", "<<متوسط كل مجموعة|The average of each group>>", do.call(rbind, lapply(groups, function(x) {
  half <- qt(ENDS[[2]], length(x) - 1) * sd(x) / sqrt(length(x))
  data.frame(mean = mean(x), ci_low = mean(x) - half, ci_high = mean(x) + half)
})))
