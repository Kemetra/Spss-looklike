# Thesis Studio: work that falls into many steps which do not need one another, such as the samples of a
# bootstrap, shared with other copies of R. Read by analyze_data.R.
#
# The numbers are the same digit for digit, however many copies help, or none: every step begins at the
# place in the row of random numbers where it would begin if one R did all of them in their order.
# So how much is shared may depend on the computer and on the clock, and nothing else does.
#
# The app says how many copies this computer has room for (analysis_run.rs). Without its word, as in a script
# that a person runs alone, nothing is shared. The copies find their work in files of the run folder. They
# open no port, because Windows would ask the person about that.

# Starting a copy costs about a second of its time, so short work stays in one R. In seconds.
SHARE_FROM <- 3
# How long a part takes: long enough that its files hardly count, short enough that nobody waits for the last.
SHARE_PART <- 0.4
# And how many parts there are at most. The first steps say how long one takes, and when the computer was busy with
# something else just then, that is far too long. Each step would become a part of its own, and on Windows the
# files of thousands of parts then took as long as the work, or minutes longer when several R ran at once.
SHARE_PARTS <- 200L
# What one copy of R needs before it knows any data, and how often it holds what it is given. In MB.
SHARE_COPY <- 120
SHARE_TIMES <- 4

# `each(i)` does step i and may draw random numbers. `skip(i)` draws the same ones and does nothing else.
# The first `alone` steps are never shared, so `each` can write down what it finds in them.
# A shared step gives back its value and nothing else. So `each` may not count on what `<<-` wrote in an earlier
# step after those, on `options()` or packages that the script has set, on a kind of random numbers that keeps
# something beside .Random.seed (Box-Muller), or on its warnings being heard. It may not end R either.
# `before` steps of the same work are done already and `after` follow it: the bar that the person sees counts them too.
# Gives a list with what each step gave, in their order.
share_work <- function(n, each, skip, alone = 0L, before = 0L, after = 0L) {
  found <- vector("list", n)
  # A script for the person (r_code.rs) carries this function without the others, so it finds them by their name.
  with_app <- exists("share_rest")
  room <- if (with_app) as.integer(Sys.getenv("THESIS_STUDIO_HELPERS", "0")) else 0L
  tell <- if (with_app) match.fun("share_tell") else function(...) NULL
  clock <- function() proc.time()[["elapsed"]]
  begun <- clock()
  for (i in seq_len(n)) {
    step <- each(i)
    if (!is.null(step)) found[[i]] <- step
    tell(before + i, before + n + after)
    if (is.na(room) || room < 1L || i < alone || i == n) next
    pace <- (clock() - begun) / i
    if (pace * i < 0.2) next
    if (pace * (n - i) < SHARE_FROM) next
    found[(i + 1L):n] <- match.fun("share_rest")(i, n, each, skip, pace, room, before, after)
    break
  }
  found
}

# How often work was shared in this run. Each time has a folder of its own.
SHARE_ROUND <- 0L

# Writes for the app how many steps are done, at most four times a second.
SHARE_TOLD <- 0
share_tell <- function(done, all) {
  now <- proc.time()[["elapsed"]]
  if (done < all && now - SHARE_TOLD < 0.25) return(invisible())
  SHARE_TOLD <<- now
  # Without a place to write, the bar says less and the work goes on.
  suppressWarnings(try(cat(done, " ", all, "\n", sep = "", file = "progress"), silent = TRUE))
  invisible()
}

share_rest <- function(done, n, each, skip, pace, room, before, after) {
  size <- max(1L, as.integer(SHARE_PART / pace), as.integer(ceiling((n - done) / SHARE_PARTS)))
  first <- seq.int(done + 1L, n, by = size)
  steps <- lapply(first, function(i) i:min(n, i + size - 1L))
  starts <- lapply(steps, function(part) {
    here <- get(".Random.seed", envir = globalenv())
    for (i in part) skip(i)
    here
  })
  end <- get(".Random.seed", envir = globalenv())
  SHARE_ROUND <<- SHARE_ROUND + 1L
  job <- list(steps = steps, starts = starts, each = each, folder = paste0("share-", SHARE_ROUND))
  parts <- vector("list", length(steps))
  helped <- share_start(job, min(room, length(steps) - 1L))
  on.exit({
    share_end(job)
    assign(".Random.seed", end, envir = globalenv())
  })
  size_of <- lengths(steps)
  told <- function() {
    there <- !vapply(parts, is.null, NA)
    if (helped) there <- there | file.exists(share_file(job, seq_along(steps)))
    share_tell(before + done + sum(size_of[there]), before + n + after)
  }
  # How long the longest part took here. The first steps only say it when none was done here.
  long <- NULL
  for (k in seq_along(steps)) if (!helped || share_take(job, k)) {
    begun <- proc.time()[["elapsed"]]
    parts[[k]] <- share_part(job, k)
    long <- max(long, proc.time()[["elapsed"]] - begun)
    told()
  }
  # The rest is with the helpers. One that ended early, for want of memory, never gives its part, so what does
  # not come in good time is done here.
  if (is.null(long)) long <- pace * size
  heard <- proc.time()[["elapsed"]]
  while (length(open <- which(vapply(parts, is.null, NA))) > 0L) {
    here <- open[file.exists(share_file(job, open))]
    for (k in here) parts[[k]] <- tryCatch(readRDS(share_file(job, k)), error = function(e) share_part(job, k))
    told()
    now <- proc.time()[["elapsed"]]
    if (length(here) > 0L) heard <- now
    else if (now - heard < 3 * SHARE_PART + long) Sys.sleep(0.02)
    else parts[[open[[1L]]]] <- share_part(job, open[[1L]])
  }
  do.call(c, parts)
}

share_file <- function(job, k) file.path(job$folder, paste0(k, ".rds"))
# Whoever makes the folder of a part does it. No two can make the same one.
share_take <- function(job, k) dir.create(file.path(job$folder, k), showWarnings = FALSE)
share_part <- function(job, k) {
  assign(".Random.seed", job$starts[[k]], envir = globalenv())
  lapply(job$steps[[k]], job$each)
}

# Starts the copies and says whether there are any. None when the disk or the memory has no room for them.
share_start <- function(job, helpers) {
  tryCatch({
    if (!dir.create(job$folder)) return(FALSE)
    given <- file.path(job$folder, "given.rds")
    saveRDS(list(everything = as.list(globalenv()), job = job), given, compress = FALSE)
    needed <- SHARE_COPY + SHARE_TIMES * file.size(given) / 2^20
    helpers <- min(helpers, floor(as.numeric(Sys.getenv("THESIS_STUDIO_ROOM", "0")) / needed))
    help <- file.path(job$folder, "help.R")
    writeLines(c(sprintf("given <- readRDS(\"%s\")", given), "list2env(given$everything, globalenv())", "share_help(given$job)"), help)
    for (h in seq_len(helpers)) {
      system2(file.path(R.home("bin"), "Rscript"), c("--vanilla", help), stdout = FALSE, stderr = FALSE, wait = FALSE)
    }
    helpers >= 1
  }, error = function(e) FALSE)
}

# What a copy does: part after part, until none is left.
share_help <- function(job) {
  file.create(file.path(job$folder, paste0("copy-", Sys.getpid())))
  # The rest of the computer comes first.
  tools::psnice(value = 10L)
  for (k in seq_along(job$steps)) {
    if (!share_take(job, k)) next
    draft <- paste0(share_file(job, k), ".tmp")
    saveRDS(share_part(job, k), draft, compress = FALSE)
    file.rename(draft, share_file(job, k))
  }
}

# Without its folder a copy finds no more work and ends. One that hangs or is still starting is ended by the
# app, together with this R (analysis_run.rs). Not from here: its number may belong to another program by now.
share_end <- function(job) unlink(job$folder, recursive = TRUE)
