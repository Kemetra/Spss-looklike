#use on_paper
# <<مستوى الموافقة: فترات متساوية، بعدد المستويات المطلوب أو بعدد الإجابات إذا كانت 3 أو 5|Level of agreement: bands of equal width, as many as asked for, or else as the answers when there are 3 or 5>>
level_of <- function(m, low, high) {
  k <- if (is.na(levels_wanted)) high - low + 1 else levels_wanted
  if (!k %in% c(3, 5)) return(rep(NA_real_, length(m)))
  edges <- on_paper(low + seq_len(k - 1) * (high - low) / k)
  sapply(on_paper(m), function(v) 1 + sum(v > edges))
}
# <<الوزن النسبي: المتوسط من أعلى درجة ممكنة|Relative weight: the mean as a share of the highest possible one>>
weight_of <- function(m, low, high) if (low == 1) 100 * m / high else rep(NA_real_, length(m))

place <- 0
for (axis in axes) {
  if (axis$total) next
  place <- place + 1
  answers <- axis$low:axis$high
  known <- lapply(axis$items, function(x) x[!is.na(x)])
  # <<نعدّ ما أجابه الناس فعلًا، فالأسئلة المعكوسة تعود كما كانت|What people really answered is counted, so reversed questions are turned back>>
  counts <- lapply(seq_along(known), function(i) {
    given <- if (axis$reversed[[i]]) axis$low + axis$high - known[[i]] else known[[i]]
    n <- sapply(rev(answers), function(answer) sum(given == answer))
    as.vector(rbind(n, 100 * n / length(given)))
  })
  counts <- as.data.frame(do.call(rbind, counts), row.names = names(axis$items))
  names(counts) <- as.vector(rbind(rev(answers), paste0("% ", rev(answers))))
  result(paste0("item_counts:", place), axis$name, counts)
  m <- sapply(known, mean)
  result(paste0("item_scores:", place), axis$name, data.frame(
    n = lengths(known), mean = m, sd = sapply(known, sd), weight = weight_of(m, axis$low, axis$high),
    rank = rank(-on_paper(m), ties.method = "min"), level = level_of(m, axis$low, axis$high)
  ))
}

scores <- lapply(axes, function(axis) axis$score[!is.na(axis$score)])
m <- sapply(scores, mean)
totals <- sapply(axes, function(axis) axis$total)
scales <- unique(lapply(axes[!totals], function(axis) c(axis$low, axis$high)))
# <<نرتب المحاور فقط لو كانت على نفس المقياس|Axes are ranked only when they share one scale>>
ranks <- rep(NA_real_, length(m))
if (sum(!totals) > 1 && length(scales) == 1) ranks[!totals] <- rank(-on_paper(m[!totals]), ties.method = "min")
result("axis_scores", "<<المحاور|The axes>>", data.frame(
  n = lengths(scores), mean = m, sd = sapply(scores, sd),
  weight = mapply(function(m, axis) weight_of(m, axis$low, axis$high), m, axes), rank = ranks,
  level = mapply(function(m, axis) level_of(m, axis$low, axis$high), m, axes), row.names = make.unique(sapply(axes, function(axis) axis$name))
))
