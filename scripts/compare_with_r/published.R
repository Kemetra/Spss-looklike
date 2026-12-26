# Reference values from metafor for the made-up published studies. Usage: published.R WORK
work <- commandArgs(TRUE)[1]; file_name <- "published"; source(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(), value = TRUE))), "shared.R"))
suppressPackageStartupMessages(library(metafor)); I<-read.csv(file.path(work, "dpublished.csv"))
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
}
finish(work)
