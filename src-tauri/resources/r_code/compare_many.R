# <<نأخذ من عنده الإجابتان فقط|Only people with both answers take part>>
complete <- complete.cases(outcome, group)
outcome <- outcome[complete]
group <- droplevels(group[complete])

groups <- split(outcome, group)
n <- lengths(groups)
means <- sapply(groups, mean)
sds <- sapply(groups, sd)
k <- length(groups)

describe <- function(x) {
  se <- sd(x) / sqrt(length(x))
  half <- qt(ENDS[[2]], length(x) - 1) * se
  data.frame(n = length(x), mean = mean(x), sd = sd(x), se = se, ci_low = mean(x) - half, ci_high = mean(x) + half, min = min(x), max = max(x))
}
result("group_stats", "<<المجموعات|The groups>>",
  do.call(rbind, c(lapply(groups, describe), list("<<الكل|Everyone>>" = describe(outcome)))))

# <<تحليل التباين: ويلش لا يفترض تساوي التباين، وهو الأساسي|Analysis of variance. Welch's does not assume equal variances, and it is the main one>>
if (all(sds > 0)) {
  welch <- oneway.test(outcome ~ group)
  result("welch_anova", "<<تحليل التباين بطريقة ويلش|Welch's analysis of variance>>",
    data.frame(f = welch$statistic, df1 = welch$parameter[[1]], df2 = welch$parameter[[2]], p = welch$p.value, row.names = "Welch"))
}
classic <- anova(lm(outcome ~ group))
squares <- classic[["Sum Sq"]]
result("anova", "<<تحليل التباين المعتاد|Classic analysis of variance>>", data.frame(
  ss = c(squares, sum(squares)), df = c(classic$Df, sum(classic$Df)), ms = c(classic[["Mean Sq"]], NA),
  f = c(classic[["F value"]][[1]], NA, NA), p = c(classic[["Pr(>F)"]][[1]], NA, NA),
  row.names = c("<<بين المجموعات|Between groups>>", "<<داخل المجموعات|Within groups>>", "<<المجموع|Total>>")
))

# <<كل مجموعتين معًا: من يختلف عن من؟|Every two groups: who differs from whom?>>
pairs <- combn(k, 2)
i <- pairs[1, ]
j <- pairs[2, ]
pair_names <- paste(names(groups)[i], names(groups)[j], sep = " - ")
compare_pairs <- function(se, df) {
  gap <- unname(means[i] - means[j])
  half <- qtukey(LEVEL, k, df) * se / sqrt(2)
  table <- data.frame(
    diff = gap, se_diff = se, p = ptukey(abs(gap) / se * sqrt(2), k, df, lower.tail = FALSE),
    ci_low = gap - half, ci_high = gap + half, row.names = pair_names
  )
  table[is.finite(df) & se > 0, ]
}
v <- unname(sds^2 / n)
result("games_howell", "<<المقارنات بطريقة Games-Howell (لا تفترض تساوي التباين)|Games-Howell comparisons (equal variances not assumed)>>",
  compare_pairs(sqrt(v[i] + v[j]), (v[i] + v[j])^2 / (v[i]^2 / (n[i] - 1) + v[j]^2 / (n[j] - 1))))
within <- classic[["Mean Sq"]][[2]]
within_df <- classic$Df[[2]]
pooled_se <- unname(sqrt(within * (1 / n[i] + 1 / n[j])))
result("tukey", "<<المقارنات بطريقة Tukey|Tukey's comparisons>>", compare_pairs(pooled_se, rep(within_df, length(i))))
if (with_scheffe) {
  gap <- unname(means[i] - means[j])
  half <- sqrt((k - 1) * qf(LEVEL, k - 1, within_df)) * pooled_se
  result("scheffe", "<<المقارنات بطريقة Scheffe|Scheffe's comparisons>>", data.frame(
    diff = gap, p = pf((gap / pooled_se)^2 / (k - 1), k - 1, within_df, lower.tail = FALSE),
    ci_low = gap - half, ci_high = gap + half, row.names = pair_names
  ))
}

# <<حجم التأثير (مربع إيتا) وحدوده|Size of the effect (eta squared) and its interval>>
#use eta_squared_ci
eta_ci <- eta_squared_ci(classic[["F value"]][[1]], classic$Df[[1]], within_df, length(outcome))
result("effect_size", "<<حجم التأثير|Size of the effect>>",
  data.frame(value = squares[[1]] / sum(squares), ci_low = eta_ci[[1]], ci_high = eta_ci[[2]], row.names = "<<مربع إيتا|Eta squared>>"))

# <<اختبار ليفين لتساوي التباين، للعلم فقط|Levene's test of equal variances, for information only>>
distance <- abs(outcome - ave(outcome, group))
levene <- anova(lm(distance ~ group))
result("levene", "<<اختبار ليفين|Levene's test>>",
  data.frame(f = levene[["F value"]][[1]], df1 = levene$Df[[1]], df2 = levene$Df[[2]], p = levene[["Pr(>F)"]][[1]], row.names = "Levene"))
