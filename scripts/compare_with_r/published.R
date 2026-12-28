# Reference values from metafor for the made-up published studies. Usage: published.R WORK
work <- commandArgs(TRUE)[1]; file_name <- "published"; source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(), value = TRUE))), "shared.R"))
suppressPackageStartupMessages(library(metafor)); I<-read.csv(file.path(work, "dpublished.csv"), comment.char = "#")
for(j in unique(I$j)){ d<-I[I$j==j,]; kind<-d$kind[1]; k<-nrow(d)
 e<-switch(kind,means=escalc("SMD",m1i=a,sd1i=b,n1i=c,m2i=d,sd2i=e,n2i=f,data=d),correlations=escalc("ZCOR",ri=a,ni=b,data=d),events=escalc("OR",ai=a,n1i=b,ci=c,n2i=d,data=d),ratios=data.frame(yi=log(d$a),vi=((log(d$c)-log(d$b))/(2*qnorm(.975)))^2))
 back<-switch(kind,means=identity,correlations=tanh,exp)
 y<-as.numeric(e$yi); v<-as.numeric(e$vi)
 f<-function(y,v)suppressWarnings(rma(y,v,method="REML",test="adhoc",control=list(stepadj=.5,maxiter=5000,threshold=1e-10)))
 m<-f(y,v); p<-predict(m,predtype="Riley"); q<-rma(y,v,method="FE")
 add(paste0("p",j),"b",back(m$b[1])); add(paste0("p",j),"lo",back(m$ci.lb)); add(paste0("p",j),"p",m$pval)
 add(paste0("p",j),"tau",sqrt(m$tau2)); add(paste0("p",j),"q",m$QE); add(paste0("p",j),"qp",m$QEp); add(paste0("p",j),"i2",m$I2)
 add(paste0("p",j),"fe",back(q$b[1])); add(paste0("p",j),"fehi",back(q$ci.ub))
 for(i in 1:k)add(paste0("p",j),paste0("study",i),back(y[i]))
 if(k>2){ crit<-qt(.975,k-1)*sqrt(m$se^2+m$tau2); add(paste0("p",j),"new",back(m$b[1]-crit)); for(i in 1:k){r<-f(y[-i],v[-i]); add(paste0("p",j),paste0("wo",i),back(r$b[1])); add(paste0("p",j),paste0("wop",i),r$pval)}}
 # The rest of what metafor says about all studies, about each one, and without it.
 case<-paste0("p",j); name<-paste0("S",1:k-1); far<-qnorm(.975)*sqrt(v); w<-weights(m); for(i in 1:k) put(case,"meta_studies",name[i],ci_low=back(y[i]-far[i]),ci_high=back(y[i]+far[i]),weight=w[[i]])
 put(case,"meta_model","random",ci_high=back(m$ci.ub),t=m$zval,df=k-1); put(case,"meta_common","common",ci_low=back(q$ci.lb),z=q$zval,p=q$pval); put(case,"meta_spread","between",df=k-1)
 if(k>2){ put(case,"meta_model","random",new_high=back(m$b[1]+crit)); for(i in 1:k){r<-f(y[-i],v[-i]); put(case,"meta_without",name[i],ci_low=back(r$ci.lb),ci_high=back(r$ci.ub),i2=r$I2)} }
 # Egger's line by the errors. The error of a difference in standard deviations holds the difference itself, so there the sizes of the groups take its place (Pustejovsky and Rodgers, 2019).
 if(k>=10){ size<-if(kind=="means") sqrt(1/d$c+1/d$f) else if(kind=="events") NULL else sqrt(v); if(!is.null(size)){ g<-summary(lm(y~size,weights=1/size^2)); h<-regtest(y,if(kind=="means") size^2 else v,model="lm",predictor="sei"); if(abs(h$zval/g$coefficients[2,3]-1)>1e-9) stop("another line than that of metafor"); put(case,"meta_small",if(kind=="means")"sizes" else "egger",slope=g$coefficients[2,1],se=g$coefficients[2,2],t=h$zval,df=h$dfs,p=h$pval) } }
}

# A printed table of correlations holds a regression: lm on made-up people whose answers go together exactly so. And printed
# tests: every value that rounds to the printed one is allowed, so p lies between the p-values of the two ends.
said <- jsonlite::fromJSON(sub("^# ", "", grep("^# ", readLines(file.path(work, "dpublished.csv")), value = TRUE)), simplifyVector = FALSE)
for (case in grep("^regr", names(said), value = TRUE)) { s <- said[[case]]; s$names <- unlist(s$names); k <- length(s$names); n <- s$people; R <- diag(k); for (a in 2:k) for (b in seq_len(a - 1)) R[a, b] <- R[b, a] <- s$correlations[[a - 1]][[b]]
 known <- length(s$sds) > 0; size <- if (known) unlist(s$sds) else rep(1, k); set.seed(1); X <- MASS::mvrnorm(n, rep(0, k), R * outer(size, size), empirical = TRUE, tol = 1e-12); colnames(X) <- s$names; X <- as.data.frame(X); y <- s$names[k]; xs <- s$names[-k]
 for (i in seq_len(k - 1)) for (j in (i + 1):k) { h <- cor.test(X[[i]], X[[j]]); put(case, "correlation_pairs", paste(s$names[i], s$names[j], sep = "|"), r = h$estimate[[1]], ci_low = h$conf.int[1], ci_high = h$conf.int[2], p = h$p.value, n = n) }
 m <- summary(fit <- lm(reformulate(xs, y), X)); f <- m$fstatistic; put(case, "model", "model", r = sqrt(m$r.squared), r2 = m$r.squared, adj_r2 = m$adj.r.squared, n = n); if (known) put(case, "model", "model", see = m$sigma)
 put(case, "model_fit", y, r2 = m$r.squared, f = f[[1]], df1 = f[[2]], df2 = f[[3]], p = pf(f[[1]], f[[2]], f[[3]], lower.tail = FALSE)); vif <- if (k > 3) car::vif(fit) else setNames(rep(1 / (1 - R[1, 2]^2), 2), xs)
 for (x in xs) { a <- coef(m)[x, ]; e <- confint(fit)[x, ]; if (known) put(case, "published_slopes", x, b = a[[1]], se = a[[2]], ci_low = e[[1]], ci_high = e[[2]]); put(case, "published_slopes", x, beta = a[[1]] * size[match(x, xs)] / size[k], t = a[[3]], p = a[[4]], vif = vif[[x]]) } }
tail_of <- function(kind, v, df1, df2) switch(kind, t = 2 * pt(-v, df1), z = 2 * pnorm(-v), f = 1 - pf(v, df1, df2), chi_square = 1 - pchisq(v, df1), r = { t <- v * sqrt(df1 / (1 - v^2)); 1 - pf(t^2, 1, df1) })
for (case in grep("^print", names(said), value = TRUE)) for (s in said[[case]]$checks) if (s$type == "mean") {
  # Every sum of whole answers that there can be, and the averages that they give. Where these lie no farther apart than the printed ones, nothing can be said. Two that are equally near are both right.
  answers <- s$people * s$items; can <- 0:(5 * answers) / answers; put(case, "published_means", s$text, reported = s$value$value, answers = answers, verdict = if (1 / answers <= .01) 2 else as.numeric(any(abs(can - s$value$value) <= .005 + 1e-9)))
  far <- abs(can - s$value$value); if (sum(far < min(far) + 1e-9) == 1) put(case, "published_means", s$text, nearest = can[which.min(far)])
} else {
  v <- abs(s$value$value); ends <- vapply(c(v + s$value$half, v, max(0, v - s$value$half)), function(x) tail_of(s$statistic, x, s$df1, s$df2), 0); p <- s$p$value; agrees <- function(e) switch(as.character(s$relation), "0" = e[1] <= p + s$p$half && e[3] >= p - s$p$half, "-1" = e[1] < p, "1" = e[3] > p)
  verdict <- if (agrees(ends)) 1 else if (s$statistic %in% c("t", "r", "z") && agrees(ends / 2)) 3 else 0; clear <- if (s$relation != 1) p <= .05 else if (p >= .05) FALSE else NA
  put(case, "published_tests", s$text, reported_p = p, relation = s$relation, p_low = ends[1], p = ends[2], p_high = ends[3], verdict = verdict, changes = as.numeric(verdict == 0 && !is.na(clear) && clear != (ends[2] <= .05)))
}
finish(work)
