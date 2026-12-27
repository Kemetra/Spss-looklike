# <<نأخذ من عنده كل الإجابات فقط|Only people with every answer take part>>
complete <- complete.cases(data.frame(outcome, focal, mediators, covariates))
outcome <- outcome[complete]
focal <- if (is.factor(focal)) droplevels(focal[complete]) else focal[complete]
M <- as.matrix(mediators[complete, , drop = FALSE])
covariates <- droplevels(covariates[complete, , drop = FALSE])
n <- length(outcome)
k <- ncol(M)

#include models.part
X <- as_columns(focal, focal_name)
C <- do.call(cbind, c(list(matrix(0, n, 0)), lapply(names(covariates), function(name) as_columns(covariates[[name]], name))))

# <<نموذج لكل وسيط، ثم نموذج للنتيجة|One model for each mediator, then one for the result>>
fits <- lapply(seq_len(k), function(i) fit_model(M[, i], cbind(X, M[, if (serial) seq_len(i - 1) else 0, drop = FALSE], C)))
full <- fit_model(outcome, cbind(X, M, C))
fits <- c(fits, list(full))
names(fits) <- c(colnames(M), outcome_name)
result("model_fit", "<<النماذج|The models>>", do.call(rbind, lapply(fits, function(fit) cbind(r2 = fit$r2, joint_test(fit, colnames(fit$X))))))
for (i in seq_along(fits)) {
  fit <- fits[[i]]
  table <- coefficient_table(fit)
  table$beta <- c(NA, fit$b[-1] * apply(fit$X, 2, sd) / sd(fit$y))
  result(paste0("coefficients:", i), names(fits)[[i]], table)
}

# <<الأثر الكلي بدون الوسيط، والأثر المباشر معه. الأخير بوحدات الانحراف المعياري|The total effect without the mediator and the direct effect with it. The last column is in standard deviations>>
size <- (if (length(unique(X[, 1])) == 2) 1 else sd(X)) / sd(outcome)
one <- setNames(1, colnames(X))
effects <- rbind("<<الأثر الكلي|Total effect>>" = estimate(fit_model(outcome, cbind(X, C)), one), "<<الأثر المباشر|Direct effect>>" = estimate(full, one))
effects$std_effect <- effects$b * size
result("effects", "<<الأثر الكلي والمباشر|Total and direct effects>>", effects)

# <<كل طريق غير مباشر هو حاصل ضرب المعاملات عليه|Each indirect route is the product of the coefficients along it>>
routes <- if (serial) unlist(lapply(seq_len(k), function(size) combn(k, size, simplify = FALSE)), recursive = FALSE) else as.list(seq_len(k))
indirect <- function(rows) {
  Z <- cbind(1, C, X, M)[rows, , drop = FALSE]
  before <- ncol(Z) - k
  slopes <- matrix(0, k + 1, k + 1)
  for (i in seq_len(k + 1)) {
    use <- if (i > k) ncol(Z) else if (serial) before + i - 1 else before
    fit <- .lm.fit(Z[, seq_len(use), drop = FALSE], if (i > k) outcome[rows] else M[rows, i])
    if (fit$rank < use) return(NULL)
    slopes[seq_len(use - before + 1), i] <- fit$coefficients[before:use]
  }
  sapply(routes, function(route) prod(slopes[cbind(c(1, route + 1), c(route, k + 1))]))
}
value <- indirect(seq_len(n))

# <<البوتستراب: نسحب الأشخاص من جديد آلاف المرات. رقم البداية ثابت حتى تتكرر نفس النتيجة|Bootstrap: people are drawn again thousands of times. The start is fixed, so that the result repeats itself>>
set.seed(start, kind = "Mersenne-Twister", normal.kind = "Inversion", sample.kind = "Rejection")
samples <- if (n > 20000) 1000 else samples_wanted
drawn <- do.call(rbind, lapply(seq_len(samples), function(i) indirect(sample.int(n, n, replace = TRUE))))
route_row <- function(b, drawn) {
  # <<مع تصحيح التحيز تتحرك الحدود إذا مالت العينات إلى جانب واحد|With the correction for bias, the ends move when the samples lie more to one side>>
  side <- if (corrected) qnorm(mean(drawn < b) + mean(drawn == b) / 2) else 0
  at <- if (side == 0) ENDS else pnorm(2 * side + qnorm(ENDS))
  ci <- if (is.finite(side)) quantile(drawn, at, type = 6, names = FALSE) else c(NA, NA)
  data.frame(b = b, boot_se = sd(drawn), boot_low = ci[[1]], boot_high = ci[[2]], std_effect = b * size)
}
table <- do.call(rbind, lapply(seq_along(routes), function(i) route_row(value[[i]], drawn[, i])))
rownames(table) <- sapply(routes, function(route) paste(c(focal_name, colnames(M)[route], outcome_name), collapse = " > "))
if (length(routes) > 1) table <- rbind(table, "<<مجموع الطرق غير المباشرة|All indirect routes>>" = route_row(sum(value), rowSums(drawn)))
result("indirect", "<<الأثر غير المباشر|Indirect effects>>", table)
if (with_contrasts && length(routes) > 1) {
  # <<هل طريق أقوى من آخر؟ الفرق بينهما في كل عينة|Is one route stronger than another? Their difference in every sample>>
  pairs <- combn(length(routes), 2, simplify = FALSE)
  result("route_contrasts", "<<كل طريق مقابل الآخر|One route against another>>", do.call(rbind, lapply(pairs, function(pair) {
    row <- route_row(value[[pair[[1]]]] - value[[pair[[2]]]], drawn[, pair[[1]]] - drawn[, pair[[2]]])
    rownames(row) <- paste0("(", rownames(table)[[pair[[1]]]], ") - (", rownames(table)[[pair[[2]]]], ")")
    row[c("b", "boot_se", "boot_low", "boot_high")]
  })))
}
