# Compares the made-up published studies with metafor. Usage: published.R WORK
work <- commandArgs(TRUE)[1]
suppressPackageStartupMessages(library(metafor)); I<-read.csv(file.path(work, "published_in.csv")); A<-read.csv(file.path(work, "published_app.csv")); bad<-0; tot<-0
cmp<-function(j,kind,name,ref,app){ tot<<-tot+1; if(length(app)!=1||is.na(app)||abs(ref-app)>1e-5*max(1,abs(ref))){bad<<-bad+1; cat(j,kind,name,"ref",ref,"app",app,"\n")}}
for(j in unique(I$j)){ d<-I[I$j==j,]; kind<-d$kind[1]; k<-nrow(d)
 e<-switch(kind,means=escalc("SMD",m1i=a,sd1i=b,n1i=c,m2i=d,sd2i=e,n2i=f,data=d),correlations=escalc("ZCOR",ri=a,ni=b,data=d),events=escalc("OR",ai=a,n1i=b,ci=c,n2i=d,data=d),ratios=data.frame(yi=log(d$a),vi=((log(d$c)-log(d$b))/(2*qnorm(.975)))^2))
 back<-switch(kind,means=identity,correlations=tanh,exp); g<-function(t,i,col){x<-A[A$j==j&A$table==t&A$i==i&A$col==col,"v"]; as.numeric(x)}
 y<-as.numeric(e$yi); v<-as.numeric(e$vi)
 f<-function(y,v)suppressWarnings(rma(y,v,method="REML",test="adhoc",control=list(stepadj=.5,maxiter=5000,threshold=1e-10)))
 m<-f(y,v); p<-predict(m,predtype="Riley"); q<-rma(y,v,method="FE")
 cmp(j,kind,"b",back(m$b[1]),g("meta_model",0,"effect")); cmp(j,kind,"lo",back(m$ci.lb),g("meta_model",0,"ci_low")); cmp(j,kind,"p",m$pval,g("meta_model",0,"p"))
 cmp(j,kind,"tau",sqrt(m$tau2),g("meta_spread",0,"tau")); cmp(j,kind,"q",m$QE,g("meta_spread",0,"q")); cmp(j,kind,"qp",m$QEp,g("meta_spread",0,"p")); cmp(j,kind,"i2",m$I2,g("meta_spread",0,"i2"))
 cmp(j,kind,"fe",back(q$b[1]),g("meta_common",0,"effect")); cmp(j,kind,"fehi",back(q$ci.ub),g("meta_common",0,"ci_high"))
 for(i in 1:k)cmp(j,kind,paste("study",i),back(y[i]),g("meta_studies",i-1,"effect"))
 if(k>2){ crit<-qt(.975,k-1)*sqrt(m$se^2+m$tau2); cmp(j,kind,"new",back(m$b[1]-crit),g("meta_model",0,"new_low")); for(i in 1:k){r<-f(y[-i],v[-i]); cmp(j,kind,paste("wo",i),back(r$b[1]),g("meta_without",i-1,"effect")); cmp(j,kind,paste("wop",i),r$pval,g("meta_without",i-1,"p"))}}
}
cat("compared",tot,"different",bad,"\n")
