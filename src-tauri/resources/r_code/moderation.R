# <<نأخذ من عنده كل الإجابات فقط|Only people with every answer take part>>
complete <- complete.cases(data.frame(outcome, focal, moderator, covariates))
outcome <- outcome[complete]
focal <- if (is.factor(focal)) droplevels(focal[complete]) else focal[complete]
moderator <- if (is.factor(moderator)) droplevels(moderator[complete]) else moderator[complete]
covariates <- droplevels(covariates[complete, , drop = FALSE])
n <- length(outcome)

#include models.part
X <- as_columns(focal, focal_name)
W <- as_columns(moderator, moderator_name)
C <- do.call(cbind, c(list(matrix(0, n, 0)), lapply(names(covariates), function(name) as_columns(covariates[[name]], name))))

# <<نطرح المتوسط من الكميات، فيصبح معامل كل منها عند الشخص المتوسط|Amounts are measured from their mean, so each coefficient is about the average person>>
middle <- function(x) if (is.factor(x) || length(unique(x)) == 2) 0 else mean(x)
x_middle <- middle(focal)
w_middle <- middle(moderator)
X <- X - x_middle
W <- W - w_middle
# <<حاصل الضرب هو التعديل نفسه|The product is the moderation itself>>
XW <- W * X[, 1]
colnames(XW) <- paste(colnames(X), colnames(W), sep = " x ")
fit <- fit_model(outcome, cbind(X, W, XW, C))
result("model_fit", "<<النموذج|The model>>", cbind(r2 = fit$r2, joint_test(fit, colnames(fit$X))))
result("coefficients:1", outcome_name, coefficient_table(fit))
without <- fit_model(outcome, cbind(X, W, C))
result("interaction", "<<هل تتغير العلاقة؟|Does the relationship change?>>", cbind(r2_change = fit$r2 - without$r2, joint_test(fit, colnames(XW))))

# <<العلاقة عند كل قيمة من المعدّل: عند مجموعاته، أو عند قيمه المنخفضة والمتوسطة والعالية|The relationship at each value of the moderator: its groups, or its low, middle and high values>>
grouped <- is.factor(moderator) || length(unique(moderator)) == 2
if (is.factor(moderator)) {
  values <- levels(moderator)
  names(values) <- values
} else if (grouped) {
  values <- sort(unique(moderator))
  names(values) <- values
} else if (around_mean) {
  # <<المتوسط، وانحراف معياري واحد تحته وفوقه، داخل القيم الموجودة فقط|The mean and one standard deviation below and above it, within the values that people have>>
  values <- pmin(pmax(mean(moderator) + c("-1 SD" = -1, "<<المتوسط|Mean>>" = 0, "+1 SD" = 1) * sd(moderator), min(moderator)), max(moderator))
} else {
  values <- quantile(moderator, c(0.16, 0.5, 0.84), type = 6)
  values <- values[!duplicated(signif(values, 12))]
}
at_value <- function(v) if (is.factor(moderator)) as.numeric(levels(moderator)[-1] == v) else v - w_middle
slope_at <- function(v) estimate(fit, setNames(c(1, at_value(v)), c(colnames(X), colnames(XW))))
slopes <- do.call(rbind, lapply(values, slope_at))
result("conditional", "<<العلاقة عند كل قيمة|The relationship at each value>>", cbind(w_value = if (grouped) NA else as.numeric(values), slopes))

# <<بداية ونهاية كل خط في الرسمة|Where each line of the picture starts and ends>>
ends <- if (around_mean) pmin(pmax(mean(X) + c(-1, 1) * sd(X), min(X)), max(X)) else quantile(X, c(0.16, 0.84), type = 6, names = FALSE)
if (length(unique(X[, 1])) == 2 || diff(ends) <= 1e-10 * max(abs(ends))) ends <- range(X)
line_at <- function(v) {
  start <- sum(c(1, 0, at_value(v), rep(0, ncol(XW)), colMeans(C)) * fit$b)
  data.frame(x_low = ends[[1]] + x_middle, y_low = start + slope_at(v)$b * ends[[1]], x_high = ends[[2]] + x_middle, y_high = start + slope_at(v)$b * ends[[2]])
}
result("lines", "<<خطوط الرسمة|Lines of the picture>>", do.call(rbind, lapply(values, line_at)))

if (!grouped) {
  # <<جونسون نيمان: من أي قيمة للمعدّل تصبح العلاقة دالة؟|Johnson-Neyman: from which value of the moderator is the relationship significant?>>
  use <- c(colnames(X), colnames(XW))
  b <- fit$b[use]
  V <- fit$V[use, use]
  limit <- qt(0.975, fit$df)^2
  parts <- c(b[[1]]^2 - limit * V[1, 1], 2 * (b[[1]] * b[[2]] - limit * V[1, 2]), b[[2]]^2 - limit * V[2, 2])
  under <- parts[[2]]^2 - 4 * parts[[3]] * parts[[1]]
  turns <- numeric()
  if (under > 0 && parts[[3]] != 0) {
    h <- -(parts[[2]] + (if (parts[[2]] < 0) -1 else 1) * sqrt(under)) / 2
    turns <- sort(c(h / parts[[3]], if (h != 0) parts[[1]] / h)) + w_middle
  }
  seen <- range(moderator)
  edges <- c(seen[[1]], turns[turns > seen[[1]] & turns < seen[[2]]], seen[[2]])
  regions <- lapply(seq_len(length(edges) - 1), function(i) {
    slope <- slope_at((edges[[i]] + edges[[i + 1]]) / 2)
    inside <- moderator >= edges[[i]] & (moderator < edges[[i + 1]] | i == length(edges) - 1)
    data.frame(from = edges[[i]], to = edges[[i + 1]], percent = 100 * mean(inside), direction = if (slope$p < 0.05) sign(slope$b) else 0)
  })
  result("regions", "<<أين تكون العلاقة دالة (0 يعني لا)|Where the relationship is significant (0 means it is not)>>", do.call(rbind, regions))
}
