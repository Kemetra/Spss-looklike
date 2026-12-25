# <<نأخذ من عنده كل الإجابات فقط|Only people with every answer take part>>
complete <- complete.cases(outcome, predictors)
outcome <- outcome[complete]
predictors <- droplevels(predictors[complete, , drop = FALSE])

# <<الانحدار. المجموعة الأولى في كل عمود فئات هي مجموعة المقارنة|The regression. The first group of a category is the one that the others are compared with>>
model <- lm(outcome ~ ., data = predictors)
X <- model.matrix(model)[, -1, drop = FALSE]
n <- length(outcome)
p <- ncol(X)
report <- summary(model)

result("model", "<<قوة النموذج|How well the model fits>>", data.frame(
  r = sqrt(report$r.squared), r2 = report$r.squared, adj_r2 = report$adj.r.squared, see = report$sigma, n = n, row.names = "<<النموذج|Model>>"
))
ss_total <- sum((outcome - mean(outcome))^2)
ss_left <- sum(residuals(model)^2)
f <- report$fstatistic[[1]]
result("anova", "<<اختبار النموذج كله|Test of the whole model>>", data.frame(
  ss = c(ss_total - ss_left, ss_left, ss_total), df = c(p, n - p - 1, n - 1),
  ms = c((ss_total - ss_left) / p, ss_left / (n - p - 1), NA), f = c(f, NA, NA), p = c(pf(f, p, n - p - 1, lower.tail = FALSE), NA, NA),
  row.names = c("<<الانحدار|Regression>>", "<<البواقي|Residual>>", "<<المجموع|Total>>")
))

b <- coef(model)
V <- vcov(model)
if (robust) {
  # <<أخطاء معيارية HC3: لا تفترض أن التشتت واحد عند الجميع|HC3 standard errors: the spread need not be the same for everyone>>
  parts <- solve(crossprod(cbind(1, X))) %*% t(cbind(1, X) * (residuals(model) / (1 - hatvalues(model))))
  V <- parts %*% t(parts)
  slopes <- b[-1]
  wald <- sum(slopes * solve(V[-1, -1], slopes, tol = 1e-30)) / p
  result("robust_test", "<<اختبار النموذج كله بأخطاء HC3|Test of the whole model with HC3 errors>>",
    data.frame(f = wald, df1 = p, df2 = n - p - 1, p = pf(wald, p, n - p - 1, lower.tail = FALSE), row.names = "HC3"))
}
se <- sqrt(diag(V))
half <- qt(0.975, n - p - 1) * se
# <<VIF يبيّن تداخل العوامل مع بعضها|VIF shows how much the factors overlap>>
vif <- if (p > 1) diag(solve(cor(X))) else 1
result("coefficients", "<<أثر كل عامل|Each factor>>", data.frame(
  b = b, se = se, beta = c(NA, b[-1] * apply(X, 2, sd) / sd(outcome)), t = b / se, p = 2 * pt(-abs(b / se), n - p - 1),
  ci_low = b - half, ci_high = b + half, vif = c(NA, vif), tolerance = c(NA, 1 / vif), row.names = c("<<الثابت|Constant>>", colnames(X))
))
