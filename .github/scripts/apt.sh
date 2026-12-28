#!/usr/bin/env bash
# Installs packages of Ubuntu, also on a day when its copy site is slow.
#   .github/scripts/apt.sh [--no-install-recommends] PACKAGE ...
# The 131 MB of R and the libraries of the window usually take less than a minute. Once they took 30, at 70 kB a second,
# while other machines had them at once (2026-12-27). So the download gets a limit, a new connection, and then another
# site. apt keeps what it already has. Only the download is ever broken off, never the installing.
set -euo pipefail
limits=(${APT_LIMITS:-180 300})
quick() { sudo timeout --kill-after=10 "$1" apt-get "${@:2}"; }

another_site() {
  # GitHub's machines ask a copy near them first (in Azure or EC2), and the site of Ubuntu itself second.
  echo "::warning::The nearest copy of Ubuntu is slow or gives errors; taking the site of Ubuntu itself"
  # Another computer has no such list, and simply tries once more.
  [[ ! -f /etc/apt/apt-mirrors.txt ]] || sudo sed -i '/priority:1$/d' /etc/apt/apt-mirrors.txt
}

fetch() {
  quick "${limits[0]}" "$@" && return
  echo "Not there after ${limits[0]} seconds, or an error. A new connection:"
  quick "${limits[1]}" "$@" && return
  another_site
  # Without a limit: the time of the job is the limit, and an error here is a real one.
  sudo apt-get "$@"
}

fetch update
fetch install -y --download-only "$@"
sudo apt-get install -y "$@"
