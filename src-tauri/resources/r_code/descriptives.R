if (ncol(amounts) > 0) {
  describe <- function(x) {
    known <- x[!is.na(x)]
    data.frame(
      n = length(known), missing = sum(is.na(x)), mean = mean(known), sd = sd(known), min = min(known),
      # <<النوع 6 هو طريقة SPSS في حساب الأرباع|Type 6 is how SPSS calculates quartiles>>
      q1 = quantile(known, 0.25, type = 6, names = FALSE), median = median(known),
      q3 = quantile(known, 0.75, type = 6, names = FALSE), max = max(known)
    )
  }
  result("descriptives", "<<المتوسطات والانحرافات|Averages and spreads>>", do.call(rbind, lapply(amounts, describe)))
}
if (with_shape) {
  #use lilliefors_p
  known <- lapply(amounts, function(x) x[!is.na(x)])
  # <<شكل التوزيع لا يُحسب لأقل من 4 أشخاص أو لإجابات متساوية|No shape for fewer than 4 people, or for answers that are all the same>>
  known <- known[vapply(known, function(x) length(x) > 3 && diff(range(x)) > 1e-10 * max(abs(x)), NA)]
  # <<الالتواء والتفرطح كما يعرّفهما SPSS، وخطأ كل منهما|Skewness and kurtosis as SPSS defines them, and the error of each>>
  shape <- function(x) {
    n <- length(x)
    z <- (x - mean(x)) / sd(x)
    se <- sqrt(6 * n * (n - 1) / ((n - 2) * (n + 1) * (n + 3)))
    data.frame(
      skewness = n / ((n - 1) * (n - 2)) * sum(z^3), se_skewness = se,
      kurtosis = n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * sum(z^4) - 3 * (n - 1)^2 / ((n - 2) * (n - 3)),
      se_kurtosis = 2 * se * sqrt((n^2 - 1) / ((n - 3) * (n + 5)))
    )
  }
  # <<أكبر مسافة بين توزيع الإجابات والمنحنى الطبيعي، ثم اختبار شابيرو-ويلك|The largest distance from a normal curve, then the test of Shapiro and Wilk>>
  normality <- function(x) {
    n <- length(x)
    curve <- pnorm(sort((x - mean(x)) / sd(x)))
    distance <- max(seq_len(n) / n - curve, curve - (seq_len(n) - 1) / n)
    test <- if (n <= 5000) shapiro.test(x) else list(statistic = NA, p.value = NA)
    data.frame(ks = distance, ks_p = lilliefors_p(distance, n), shapiro = test$statistic[[1]], shapiro_p = test$p.value, n = n)
  }
  if (length(known) > 0) {
    result("shape", "<<الالتواء والتفرطح|Skewness and kurtosis>>", do.call(rbind, lapply(known, shape)))
    result("normality", "<<اختبارات التوزيع الطبيعي|Tests of a normal shape>>", do.call(rbind, lapply(known, normality)))
  }
}

if (ncol(categories) > 0) {
  answered <- vapply(categories, function(x) sum(!is.na(x)), 0)
  result("statistics", "<<من أجاب ومن لم يجب|Who answered and who did not>>",
    rbind(valid = answered, missing = nrow(categories) - answered))
}
for (i in seq_along(categories)) {
  x <- categories[[i]]
  n <- as.vector(table(x))
  frequencies <- data.frame(
    n = n, percent = 100 * n / length(x), valid_percent = 100 * n / sum(n), cum_percent = 100 * cumsum(n) / sum(n),
    row.names = levels(x)
  )
  if (anyNA(x)) {
    gaps <- sum(is.na(x))
    frequencies <- rbind(frequencies,
      "<<مجموع من أجاب|Answered>>" = c(sum(n), 100 * sum(n) / length(x), 100, NA),
      "<<بدون إجابة|No answer>>" = c(gaps, 100 * gaps / length(x), NA, NA))
  }
  frequencies <- rbind(frequencies, "<<المجموع الكلي|Everyone>>" = c(length(x), 100, if (anyNA(x)) NA else 100, NA))
  result(paste0("frequencies:", i), names(categories)[[i]], frequencies)
}
