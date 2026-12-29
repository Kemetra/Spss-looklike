# <<يشغّل هذا الملف كل أكواد الحزمة على R وحده، ويقارن كل رقم بالرقم الذي أظهره البرنامج. لا يحتاج أي مكتبة إضافية.|Runs every script of this pack with R alone and compares each number with the one the app showed. It needs no extra packages.>>
# <<من نافذة الأوامر، داخل مجلد الحزمة: |In a terminal, inside the folder of the pack: >> Rscript --vanilla run-all.R
# <<من داخل R: |Inside R: >> setwd("...") <<ثم|and then>> source("run-all.R", encoding = "UTF-8")
if (!l10n_info()[["UTF-8"]]) invisible(suppressWarnings(Sys.setlocale("LC_CTYPE", "C.UTF-8")))

# <<كود واحد في R جديد، حتى لا يؤثر كود في كود|One script in a new R, so that no script changes another>>
run_one <- function(folder, out) {
  setwd(folder)
  code <- readLines("code.R", encoding = "UTF-8")
  eval(parse(text = code, encoding = "UTF-8", keep.source = FALSE), globalenv())
  app <- get("app", globalenv())
  tables <- get("tables", globalenv())
  app$again <- mapply(function(table, row, column) {
    if (grepl("^[0-9]+$", column)) column <- as.integer(column)
    tryCatch(as.numeric(tables[[table]][row, column]), error = function(e) NA_real_)
  }, app$table, app$row, app$column)
  write.csv(app, out, row.names = FALSE, na = "")
}

sha256 <- function(files) {
  if (exists("sha256sum", asNamespace("tools"))) return(unname(getExportedValue("tools", "sha256sum")(files)))
  found <- Sys.which(c("sha256sum", "shasum", "certutil"))
  # <<أداة داخل مجلد الحزمة ليست أداة الجهاز|A tool inside the folder of the pack is not the one of this computer>>
  own <- startsWith(normalizePath(found, "/", mustWork = FALSE), paste0(normalizePath(".", "/"), "/"))
  found <- found[nzchar(found) & !own]
  tool <- names(found)[1L]
  if (is.na(tool)) return(NULL)
  one <- function(file) {
    args <- switch(tool, sha256sum = shQuote(file), shasum = c("-a", "256", shQuote(file)), certutil = c("-hashfile", shQuote(file), "SHA256"))
    said <- suppressWarnings(system2(found[[1L]], args, stdout = TRUE, stderr = FALSE))
    # <<في ويندوز القديم مسافات بين الأرقام|An older Windows writes spaces between the digits>>
    found <- grep("^\\\\?[0-9a-f]{64}", gsub(" ", "", tolower(said)), value = TRUE)
    if (length(found) == 0L) NA_character_ else substr(sub("^\\\\", "", found[[1L]]), 1L, 64L)
  }
  unname(vapply(files, one, ""))
}

# <<قائمة الملفات، أو NULL إن كانت تالفة. يكتب البرنامج run-all.R في آخرها، فغيابه يعني أنها مقطوعة|The list of the files, NULL when it is damaged. The app writes run-all.R last, so a list without it was cut>>
read_manifest <- function() {
  lines <- sub("\r$", "", sub("^\xef\xbb\xbf", "", readLines("manifest-sha256.txt", warn = FALSE), useBytes = TRUE), useBytes = TRUE)
  if (length(lines) == 0L || !all(grepl("^[0-9A-Fa-f]{64} [ *][^/]", lines, useBytes = TRUE)) || !all(validUTF8(lines))) return(NULL)
  Encoding(lines) <- "UTF-8"
  files <- substring(lines, 67L)
  if (!all(c("run-all.R", "results.csv") %in% files) || any(grepl("(^|/)\\.\\.(/|$)", files))) return(NULL)
  list(files = files, sums = tolower(substr(lines, 1L, 64L)))
}

# <<أرقام النتائج التي لها كود في الحزمة|The numbers of the results that have code in the pack>>
with_code <- function(files) sub("/code\\.R$", "", sub("^results/", "", grep("^results/[^/]+/code\\.R$", files, value = TRUE)))

# <<good: هل الملفات كما حُفظت. intact: ما يمكن الاعتماد عليه. listed: كل ملفات الحزمة|good: whether the files are as they were saved. intact: what can be relied on. listed: every file of the pack>>
check_files <- function(listed) {
  files <- listed$files
  sums <- listed$sums
  there <- file.exists(files)
  now <- sha256(files[there])
  if (is.null(now)) return(NULL)
  changed <- files[there][is.na(now) | now != sums[there]]
  others <- setdiff(list.files(recursive = TRUE, all.files = TRUE), c(files, "manifest-sha256.txt"))
  others <- others[!startsWith(others, "again/")]
  # <<إجابات أُضيفت كما يطلب README.html. تُراجع بصمتها قبل كل كود|Answers that were added, as README.html asks. Their sums are checked before each script>>
  added <- others %in% file.path("results", with_code(files), "data.csv")
  for (file in others[added]) cat("<<إجابات أُضيفت إلى الحزمة: |Answers added to the pack: >>", file, "\n", sep = "")
  others <- others[!added]
  for (file in files[!there]) cat("<<ملف ناقص: |Missing file: >>", file, "\n", sep = "")
  for (file in changed) cat("<<ملف تغيّر: |Changed file: >>", file, "\n", sep = "")
  for (file in others) cat("<<ملف ليس من الحزمة: |Not a file of the pack: >>", file, "\n", sep = "")
  # <<ملف من ملفات البرنامج ليس في القائمة: القائمة ليست كاملة|A file as the app writes them that is not on the list: the list is not whole>>
  good <- all(there) && length(changed) == 0L && !any(grepl("^(README\\.html|study\\.json|(codebook|results/[^/]+)/[^./][^/]*)$", others))
  if (good) cat("<<الملفات كما حفظها البرنامج، وعددها |The files are as the app saved them: >>", length(files), "\n", sep = "")
  list(good = good, intact = setdiff(files[there], changed), listed = files)
}

run_all <- function() {
  # <<بلا هذه القائمة لا يعرف أحد إن كان الكود كما كتبه البرنامج|Without this list nobody can tell whether the code is the one that the app wrote>>
  if (!file.exists("manifest-sha256.txt") && dir.exists("results")) {
    cat("<<ملف ناقص: |Missing file: >>manifest-sha256.txt\n<<بدونه لا يمكن معرفة إن كانت الملفات تغيّرت، لذلك لم يُشغَّل أي كود.|Without it nobody can tell whether a file was changed, so no script was run.>>\n", sep = "")
    return(1L)
  }
  if (!file.exists("manifest-sha256.txt")) stop("<<افتح مجلد الحزمة أولًا باستخدام setwd|Go to the folder of the pack first, with setwd>>", call. = FALSE)
  listed <- read_manifest()
  if (is.null(listed)) {
    cat("<<ملف تالف: |Damaged file: >>manifest-sha256.txt\n<<بدونه لا يمكن معرفة إن كانت الملفات تغيّرت، لذلك لم يُشغَّل أي كود.|Without it nobody can tell whether a file was changed, so no script was run.>>\n", sep = "")
    return(1L)
  }
  # <<أرقام تشغيل سابق لا تبقى بجانب هذا التشغيل. لا يُحذف إلا ما يكتبه هذا الملف|The numbers of an earlier run do not stay beside this one. Only what this file writes is removed>>
  unlink(file.path("again", c("summary.csv", outer(with_code(listed$files), c(".csv", ".txt"), paste0))))
  checked <- check_files(listed)
  if (is.null(checked)) {
    cat("<<لا توجد على هذا الجهاز أداة لحساب البصمة SHA-256، فلا يمكن معرفة إن كانت الملفات تغيّرت، لذلك لم يُشغَّل أي كود.|This computer has no tool for SHA-256 sums. Nobody can tell whether a file was changed, so no script was run.>>\n")
    return(2L)
  }
  good <- checked$good
  if (!"run-all.R" %in% checked$intact) {
    cat("<<الملف run-all.R نفسه ناقص أو تغيّر، لذلك لم يُشغَّل أي كود.|The file run-all.R itself is missing or was changed, so no script was run.>>\n")
    return(1L)
  }
  if (!"results.csv" %in% checked$intact) {
    cat("<<قائمة النتائج results.csv ناقصة أو تغيّرت، لذلك لم يُشغَّل أي كود.|The list of the results, results.csv, is missing or was changed, so no script was run.>>\n")
    return(1L)
  }
  results <- read.csv("results.csv", colClasses = "character", encoding = "UTF-8")
  # <<قد تسبق اسم العمود الأول علامة يعرف بها Excel الحروف العربية|A mark that tells Excel which letters are used can stand before the first name>>
  names(results)[[1L]] <- "result"
  results$numbers <- as.integer(results$numbers)
  results <- results[results$numbers > 0L, ]
  if (nrow(results) == 0L) {
    cat("<<ليس في هذه الحزمة كود لأي نتيجة. ملف README.html يذكر السبب.|This pack has no code for any result. README.html says why.>>\n")
    return(if (good) 2L else 1L)
  }
  data <- file.path("results", results$result, "data.csv")
  code <- file.path("results", results$result, "code.R")
  if (!any(file.exists(data)) && !any(data %in% checked$listed)) {
    cat("<<هذه الحزمة بلا إجابات الأشخاص، لذلك لم يُشغَّل أي كود. ملف README.html يشرح ما تحتاجه لتشغيلها.|This pack is without the answers of people, so no script was run. README.html says what is needed to run them.>>\n")
    cat("<<الملفات المطلوبة، ومع كل منها بصمته SHA-256:|The files that are needed, each with its SHA-256 sum:>>\n")
    cat(paste0("  ", data, "  ", results$sha256, "\n"), sep = "")
    return(if (good) 2L else 1L)
  }
  dir.create("again", showWarnings = FALSE)
  if (!dir.exists("again")) {
    cat("<<لا يمكن إنشاء المجلد again هنا، لذلك لم يُشغَّل أي كود.|The folder again cannot be made here, so no script was run.>>\n")
    return(1L)
  }
  rscript <- file.path(R.home("bin"), if (.Platform$OS.type == "windows") "Rscript.exe" else "Rscript")
  known <- rep(NA_character_, nrow(results))
  there <- file.exists(data)
  known[there] <- sha256(data[there])
  results$again <- 0L
  results$same <- 0L
  for (i in seq_len(nrow(results))) {
    id <- results$result[[i]]
    cat("<<النتيجة |Result >>", id, ": ", sep = "")
    # <<لا يُشغَّل كود إلا كما كتبه البرنامج|Only code that is as the app wrote it is run>>
    if (!code[[i]] %in% checked$intact) {
      cat("<<لم تُشغَّل، لأن كودها ناقص أو تغيّر: |not run, because its code is missing or was changed: >>", code[[i]], "\n", sep = "")
      next
    }
    if (!file.exists(data[[i]])) {
      cat("<<ملف بياناتها ليس هنا: |its data file is not here: >>", data[[i]], "  ", results$sha256[[i]], "\n", sep = "")
      next
    }
    if (!identical(known[[i]], results$sha256[[i]])) {
      cat("<<ملف بياناتها ليس الملف الذي حُسبت منه|its data file is not the one it was calculated from>>\n")
      next
    }
    out <- file.path(normalizePath("again"), paste0(id, ".csv"))
    unlink(out)
    printed <- file.path("again", paste0(id, ".txt"))
    system2(rscript, c("--vanilla", "run-all.R", "one", shQuote(file.path("results", id)), shQuote(out)), stdout = printed, stderr = printed)
    numbers <- if (file.exists(out)) read.csv(out, encoding = "UTF-8") else data.frame(same = logical(0))
    results$again[[i]] <- nrow(numbers)
    results$same[[i]] <- sum(numbers$same)
    cat(results$same[[i]], " <<من|of>> ", results$numbers[[i]], " <<من الأرقام متطابقة|numbers are the same>>\n", sep = "")
  }
  write.csv(results[c("result", "numbers", "again", "same")], file.path("again", "summary.csv"), row.names = FALSE)
  done <- all(results$again == results$numbers & results$same == results$numbers)
  if (done) {
    cat("<<كل الأرقام متطابقة، وعددها |All the numbers are the same: >>", sum(results$numbers), "\n", sep = "")
  } else {
    cat("<<بعض الأرقام غير متطابقة أو لم تُحسب. انظر مجلد again.|Some numbers differ or were not calculated. Look in the folder again.>>\n")
  }
  if (done && !good) cat("<<لكن ملفات الحزمة ليست كما حفظها البرنامج. انظر الملفات المذكورة في الأعلى.|But the files of the pack are not as the app saved them. Look at the files named above.>>\n")
  if (done && good) 0L else 1L
}

asked <- commandArgs(TRUE)
if (length(asked) == 3L && asked[[1L]] == "one") {
  run_one(asked[[2L]], asked[[3L]])
} else {
  # <<يعرف Rscript مكان هذا الملف، ويكتب المسافة هكذا: ~+~|Rscript knows where this file is, and writes a space as ~+~>>
  here <- gsub("~+~", " ", sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)), fixed = TRUE)
  if (length(here) == 1L && basename(here) == "run-all.R") setwd(dirname(here))
  status <- run_all()
  if (!interactive()) quit(status = status)
}
