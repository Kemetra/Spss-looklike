#!/usr/bin/env bash
# Installs R and the packages that scripts/compare_with_r compares the app with, on Ubuntu 24.04 (R 4.3).
#   .github/scripts/reference_r.sh FOLDER      then set R_LIBS to FOLDER
# Ubuntu has no plspm, poLCA, bain and sensemakr. They come from conda-forge, each file by its name and its sum, so that the
# reference changes only when somebody changes this list.
set -euo pipefail
folder=${1:?a folder for the packages that Ubuntu lacks}

ubuntu=(car mass sandwich survival psych lavaan semtools lme4 lmertest emmeans ordinal nnet survey metafor mclust cluster
  coin lmtest nlme numderiv effectsize performance proc vcd mvtnorm gparotation mice nortest jsonlite clubsandwich)
"$(dirname "$0")/apt.sh" --no-install-recommends r-base-core unzip zstd "${ubuntu[@]/#/r-cran-}"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/sums" <<'SUMS'
2b5fb3f4095672036b1a57ae327d38f2c449ab94b8fc9af9b630e5db365c8a8d  linux-64/r-amap-0.8_20-r43he59cc3e_0.conda
188bcc925363af422d73b8d924c9a70a6d202194356c40d37e3b7eef3c38cfa5  linux-64/r-bain-0.2.11-r43hc4980d5_1.conda
1ce90e77151a65683f4c83ca3e631de29e37362266d745e67a0a92474cca721b  linux-64/r-polca-1.6.0.1-r43hdb488b9_3.conda
7c55e1843a64f1c1b163db82c8821796d69ac2269e5893e45b1465e16cfa5426  noarch/r-diagram-1.6.5-r43ha770c72_3.conda
042fba9f770870ae527b6e2f140b85d4f3eb5b8195bf6927a9931647d5c867f1  noarch/r-plspm-0.5.2-r43hc72bb7e_0.conda
0e9f37f6fe8f59e524ae4073b1e62e06a27bf87b4e277b3befdd29c3d2790ca0  noarch/r-scatterplot3d-0.3_44-r43h785f33e_2.conda
386a3e131a035ca29581291deee9c2e7b055aa940d405300d87aecdac825cd57  noarch/r-shape-1.4.6.1-r43ha770c72_1.conda
163ff9f66b549e87afecb6d1a4aa885f60814a802b99be03a1e006fa499054dd  noarch/r-sensemakr-0.1.6-r43hc72bb7e_0.conda
81cccbdc84956093cefde8071397835e07bf4a00958c529c9d7117f462ff14a0  noarch/r-tester-0.2.0-r43hc72bb7e_1.conda
f7b3d5306d6516f480683382f320a5028876af69f0e5c595dcaa59189e960445  noarch/r-turner-0.1.9-r43hc72bb7e_0.conda
SUMS

mkdir -p "$folder"
while read -r _ name; do
  mkdir -p "$work/$(dirname "$name")"
  curl -fsSL --retry 4 --retry-all-errors -o "$work/$name" "https://conda.anaconda.org/conda-forge/$name"
done < "$work/sums"
(cd "$work" && sha256sum --check --strict sums)
while read -r _ name; do
  unzip -p "$work/$name" 'pkg-*' | zstd -dc | tar -x -C "$folder" --strip-components=3 lib/R/library
done < "$work/sums"

R_LIBS=$folder Rscript -e 'for (p in c("plspm", "poLCA", "bain", "sensemakr", "lavaan", "survey")) { suppressPackageStartupMessages(library(p, character.only = TRUE)); cat(p, as.character(packageVersion(p)), "\n") }'
