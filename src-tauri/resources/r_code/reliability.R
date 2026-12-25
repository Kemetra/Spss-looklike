# <<نأخذ من أجاب عن كل الأسئلة فقط|Only people who answered every question take part>>
items <- as.matrix(variables[complete.cases(variables), ])
n <- nrow(items)
k <- ncol(items)

# <<ألفا كرونباخ|Cronbach's alpha>>
#use alpha_of
alpha <- alpha_of(items)
# <<حدود الثقة بطريقة Feldt|Feldt's interval>>
ci <- 1 - (1 - alpha) * qf(c(0.975, 0.025), n - 1, (n - 1) * (k - 1))
mean_r <- mean(cor(items)[lower.tri(diag(k))])
result("reliability", "<<ثبات المقياس|Reliability of the scale>>", data.frame(
  alpha = alpha, ci_low = ci[[1]], ci_high = ci[[2]], alpha_std = k * mean_r / (1 + (k - 1) * mean_r), items = k, row.names = "<<المقياس|Scale>>"
))

about_item <- function(i) {
  rest <- rowSums(items[, -i, drop = FALSE])
  data.frame(
    mean = mean(items[, i]), sd = sd(items[, i]), item_total_r = if (sd(rest) > 0) cor(items[, i], rest) else NA,
    alpha_if_deleted = if (k > 2) alpha_of(items[, -i]) else NA, n = n, scale_mean = mean(rest), scale_var = var(rest),
    row.names = colnames(items)[[i]]
  )
}
result("items", "<<كل سؤال مع باقي المقياس|Each question and the rest of the scale>>", do.call(rbind, lapply(seq_len(k), about_item)))
