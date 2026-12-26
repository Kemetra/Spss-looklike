# How often does the 95% interval of the covariance model hold the truth? Made-up people from a model that is
# known, and the app's own script on each file, called the way the app calls it.
#
#   Rscript intervals.R OUT.csv BRIDGE_FOLDER [FILES_PER_CASE [SAMPLES [CASES]]]
#
# One line for each number of each file: the case, the truth, the estimate, its interval, and how many of the
# repeated samples had no solution.
# It ends with the share of intervals that hold the truth, by the share of samples that were lost. A run that was
# stopped goes on where it was. The result is in docs/VERIFICATION-MATRIX.md; 1,183 files took some hours.
args <- commandArgs(TRUE)
out <- args[[1L]]; bridge <- normalizePath(args[[2L]])
files <- if (length(args) > 2L) as.integer(args[[3L]]) else 200L
samples <- if (length(args) > 3L) as.integer(args[[4L]]) else 600L
cores <- as.integer(Sys.getenv("CORES", "2"))

# Three axes, A and B leading to C. Standardised loadings of the items of each axis, and the people.
strong <- c(.8, .75, .7); middle <- c(.65, .6, .55); weak <- c(.55, .45, .4)
cases <- list()
for (n in c(30, 60, 100, 250)) cases[[paste("strong", n)]] <- list(n = n, load = strong, items = 3L)
for (n in c(60, 100, 150, 250)) cases[[paste("middle", n)]] <- list(n = n, load = middle, items = 3L)
for (n in c(100, 150, 250, 400)) cases[[paste("weak", n)]] <- list(n = n, load = weak, items = 3L)
for (n in c(60, 100, 200, 400)) cases[[paste("two items", n)]] <- list(n = n, load = c(.75, .65), items = 2L)
if (length(args) > 4L) cases <- cases[strsplit(args[[5L]], ",")[[1L]]]
b <- c(A = .4, B = .25); r <- .3
unexplained <- 1 - (b[["A"]]^2 + b[["B"]]^2 + 2 * r * b[["A"]] * b[["B"]])

one <- function(name, rep) {
  case <- cases[[name]]
  n <- case$n; k <- case$items
  set.seed(1000L * match(name, names(cases)) + rep)
  A <- rnorm(n); B <- r * A + sqrt(1 - r^2) * rnorm(n)
  C <- b[["A"]] * A + b[["B"]] * B + sqrt(unexplained) * rnorm(n)
  X <- do.call(cbind, lapply(list(A, B, C), function(f) sapply(case$load, function(l) l * f + sqrt(1 - l^2) * rnorm(n))))
  colnames(X) <- paste0("V", seq_len(ncol(X)))
  dir <- tempfile("truth"); dir.create(dir); on.exit(unlink(dir, recursive = TRUE))
  file.copy(list.files(bridge, full.names = TRUE), dir)
  write.csv(X, file.path(dir, "data.csv"), row.names = FALSE)
  v <- split(colnames(X), rep(1:3, each = k))
  ask <- c("sem", "constructs=L1,L2,L3", paste0("items_L", 1:3, "=", vapply(v, paste, "", collapse = ",")), "paths=L1:L3,L2:L3", paste0("samples=", samples))
  system(paste("cd", shQuote(dir), "&& timeout 280 Rscript --vanilla analyze_data.R", paste(shQuote(ask), collapse = " "), ">/dev/null 2>&1"))
  if (!file.exists(file.path(dir, "result.csv"))) return(data.frame(case = name, file = rep, n = n, lost = NA, state = "nothing", what = "", truth = NA, estimate = NA, low = NA, high = NA))
  m <- read.csv(file.path(dir, "result.csv"), colClasses = "character")
  get <- function(t, row, col) { x <- m$value[m$table == t & m$row == row & m$col == col]; if (length(x)) as.numeric(x) else NA_real_ }
  note <- function(code) { x <- m$value[m$table == "_note" & m$row == code]; if (length(x)) x[[1L]] else NA }
  state <- if (any(m$table == "_error")) m$row[m$table == "_error"][[1L]] else if (!is.na(note("no_intervals"))) "no_intervals" else "intervals"
  lost <- if (state == "intervals") { d <- as.numeric(note("boot_dropped")); if (is.na(d)) 0 else d / samples } else NA
  # With two leading items that run against each other the app may choose another first item; signs then stay the same.
  rows <- rbind(
    data.frame(t = "sem_paths", row = c("L1|L3", "L2|L3"), col = "beta", truth = b[c("A", "B")]),
    data.frame(t = "sem_joined", row = "L1|L2", col = "r", truth = r),
    data.frame(t = "sem_r2", row = "L3", col = "r2", truth = 1 - unexplained),
    do.call(rbind, lapply(1:3, function(j) data.frame(t = paste0("sem_loadings:L", j), row = v[[j]], col = "beta", truth = case$load))))
  data.frame(case = name, file = rep, n = n, lost = lost, state = state, what = paste(sub(":.*", "", rows$t), rows$row),
    truth = rows$truth, estimate = mapply(get, rows$t, rows$row, rows$col), low = mapply(get, rows$t, rows$row, "boot_low"), high = mapply(get, rows$t, rows$row, "boot_high"),
    negative = !is.na(note("negative_variance")))
}
jobs <- expand.grid(rep = seq_len(files), name = names(cases), stringsAsFactors = FALSE)
if (file.exists(out)) { done <- unique(read.csv(out)[c("case", "file")]); jobs <- jobs[!paste(jobs$name, jobs$rep) %in% paste(done$case, done$file), ] }
for (part in split(seq_len(nrow(jobs)), ceiling(seq_len(nrow(jobs)) / 40))) {
  got <- parallel::mclapply(part, function(i) { d <- one(jobs$name[[i]], jobs$rep[[i]]); if (is.null(d$negative)) d$negative <- NA; d }, mc.cores = cores, mc.preschedule = FALSE)
  d <- do.call(rbind, got)
  write.table(d, out, sep = ",", row.names = FALSE, col.names = !file.exists(out), append = file.exists(out))
}

# Files count, not numbers: those of one file go together, so the error of a share comes from the files.
x <- read.csv(out); once <- function(d) d[!duplicated(d[c("case", "file")]), ]
cat("What became of the files\n"); print(table(once(x)$case, once(x)$state))
x <- x[x$state == "intervals" & is.finite(x$low) & is.finite(x$high), ]; x$held <- x$truth >= x$low & x$truth <= x$high
x$lost <- cut(x$lost, c(-1, 0, .01, .025, .05, .1, .2, .3, .5), c("none", "to 1%", "to 2.5%", "to 5%", "to 10%", "to 20%", "to 30%", "to 50%")); x$what <- sub(" .*", "", x$what)
each <- aggregate(held ~ case + file + lost + what, x, mean)
print(aggregate(held ~ lost + what, each, function(v) c(share = round(mean(v), 3), error = round(sd(v) / sqrt(length(v)), 3), files = length(v))))
