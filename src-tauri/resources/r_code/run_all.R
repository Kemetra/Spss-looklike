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
  tool <- Sys.which(c("sha256sum", "shasum", "certutil"))
  tool <- names(tool)[nzchar(tool)][1L]
  if (is.na(tool)) return(NULL)
  one <- function(file) {
    args <- switch(tool, sha256sum = shQuote(file), shasum = c("-a", "256", shQuote(file)), certutil = c("-hashfile", shQuote(file), "SHA256"))
    said <- suppressWarnings(system2(tool, args, stdout = TRUE, stderr = FALSE))
    # <<في ويندوز القديم مسافات بين الأرقام|An older Windows writes spaces between the digits>>
    found <- grep("^\\\\?[0-9a-f]{64}", gsub(" ", "", tolower(said)), value = TRUE)
    if (length(found) == 0L) NA_character_ else substr(sub("^\\\\", "", found[[1L]]), 1L, 64L)
  }
  unname(vapply(files, one, ""))
}

# <<good: هل الملفات كما حُفظت، أو NA إن لم يمكن حساب البصمات. intact: ما يمكن الاعتماد عليه. listed: كل ملفات الحزمة|good: whether the files are as they were saved, or NA where no sums can be made. intact: what can be relied on. listed: every file of the pack>>
check_files <- function() {
  lines <- readLines("manifest-sha256.txt", encoding = "UTF-8")
  sums <- substr(lines, 1L, 64L)
  files <- substring(lines, 67L)
  there <- file.exists(files)
  now <- sha256(files[there])
  if (is.null(now)) {
    cat("<<لا توجد على هذا الجهاز أداة لحساب البصمة SHA-256، لذلك لم تُراجع الملفات.|This computer has no tool for SHA-256 sums, so the files were not checked.>>\n")
    return(list(good = NA, intact = files[there], listed = files))
  }
  changed <- files[there][is.na(now) | now != sums[there]]
  others <- setdiff(list.files(recursive = TRUE, all.files = TRUE), c(files, "manifest-sha256.txt"))
  others <- others[!startsWith(others, "again/")]
  for (file in files[!there]) cat("<<ملف ناقص: |Missing file: >>", file, "\n", sep = "")
  for (file in changed) cat("<<ملف تغيّر: |Changed file: >>", file, "\n", sep = "")
  for (file in others) cat("<<ملف ليس من الحزمة: |Not a file of the pack: >>", file, "\n", sep = "")
  good <- all(there) && length(changed) == 0L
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
  checked <- check_files()
  good <- checked$good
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
    return(if (identical(good, FALSE)) 1L else 2L)
  }
  data <- file.path("results", results$result, "data.csv")
  code <- file.path("results", results$result, "code.R")
  if (!any(file.exists(data)) && !any(data %in% checked$listed)) {
    cat("<<هذه الحزمة بلا إجابات الأشخاص، لذلك لم يُشغَّل أي كود. ملف README.html يشرح ما تحتاجه لتشغيلها.|This pack is without the answers of people, so no script was run. README.html says what is needed to run them.>>\n")
    cat("<<الملفات المطلوبة، ومع كل منها بصمته SHA-256:|The files that are needed, each with its SHA-256 sum:>>\n")
    cat(paste0("  ", data, "  ", results$sha256, "\n"), sep = "")
    return(if (identical(good, FALSE)) 1L else 2L)
  }
  dir.create("again", showWarnings = FALSE)
  rscript <- file.path(R.home("bin"), if (.Platform$OS.type == "windows") "Rscript.exe" else "Rscript")
  known <- rep(NA_character_, nrow(results))
  there <- file.exists(data)
  if (!is.null(sums <- sha256(data[there]))) known[there] <- sums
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
    if (!is.na(known[[i]]) && known[[i]] != results$sha256[[i]]) {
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
  if (done && !identical(good, FALSE)) 0L else 1L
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
