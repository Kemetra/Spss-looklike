# <<إما نفس الأشخاص في كل المقارنات، أو كل من أجاب عن العمودين|Either the same people for every pair, or everyone who has both columns>>
if (same_people) variables <- variables[complete.cases(variables), , drop = FALSE]

known <- lapply(variables, function(x) x[!is.na(x)])
result("correlation_descriptives", "<<الأعمدة|The columns>>",
  data.frame(mean = sapply(known, mean), sd = sapply(known, sd), n = lengths(known)))

# <<احتمال أن يتطابق ترتيبان بالصدفة عندما لا توجد علاقة|The chance that two orders agree perfectly without a relationship>>
#use perfect_order
k <- ncol(variables)
matrix_r <- diag(k)
dimnames(matrix_r) <- list(names(variables), names(variables))
rows <- list()
for (i in 1:(k - 1)) {
  for (j in (i + 1):k) {
    both <- complete.cases(variables[c(i, j)])
    x <- variables[both, i]
    y <- variables[both, j]
    if (method != "pearson") {
      # <<نقرّب حتى يتساوى المتوسطان المتساويان فعلًا في الترتيب|Rounded, so that averages that are equal on paper share a rank>>
      x <- rank(signif(x, 12))
      y <- rank(signif(y, 12))
    }
    test <- suppressWarnings(cor.test(x, y, method = method, exact = FALSE))
    r <- max(-1, min(1, test$estimate[[1]]))
    perfect <- 1 - abs(r) < 1e-12
    # <<حدود الثقة بتحويل فيشر، وخطأ كندال من Fieller وHartley وPearson|The interval uses Fisher's transformation; the error for Kendall is that of Fieller, Hartley and Pearson>>
    enough <- length(x) > if (method == "kendall") 4 else 3
    se <- if (!enough) NA else switch(method, pearson = 1 / sqrt(length(x) - 3), spearman = sqrt((1 + r^2 / 2) / (length(x) - 3)), kendall = sqrt(0.437 / (length(x) - 4)))
    ci <- if (perfect || !enough) c(NA, NA) else tanh(atanh(r) + c(-1, 1) * qnorm(ENDS[[2]]) * se)
    matrix_r[i, j] <- matrix_r[j, i] <- r
    rows[[paste(names(variables)[[i]], names(variables)[[j]], sep = " / ")]] <-
      data.frame(r = r, ci_low = ci[[1]], ci_high = ci[[2]], p = if (!perfect) test$p.value * SIDES / 2 else if (method == "pearson") 0 else perfect_order(x), n = length(x))
  }
}
if (k > 2) result("correlation_matrix", "<<جدول الارتباطات|Correlation table>>", matrix_r)
pairs <- do.call(rbind, rows)
# <<تصحيح هولم، لأننا نختبر أكثر من علاقة|Holm's correction, because several relationships are tested>>
if (nrow(pairs) > 1) pairs$p_holm <- p.adjust(pairs$p, "holm")
result("correlation_pairs", "<<كل علاقة وحدها|Each relationship>>", pairs)
