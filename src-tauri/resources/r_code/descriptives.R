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
