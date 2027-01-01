#!/usr/bin/env bash
# Applies the twenty-first batch, in order: git apply, git add, git commit, git push.
#
# Run it after the twentieth batch (apply-patches-b20.sh).
# Put this script and the ten .patch files into one folder, then run it from inside the repository, on branch indev:
#   bash /path/to/apply-patches-b21.sh [patch-folder] [first-number]
#
# patch-folder  where the .patch files are (default: the folder of this script)
# first-number  patch to start from (default: 1), to continue after a stop
set -euo pipefail

BRANCH="indev"
# "file|commit message", in order
PATCHES=(
  "b21-1-veto-reasons.patch|internal_politics: why a law is refused, Veto over Military"
  "b21-2-session.patch|ui: Session, one package for all its debates, Select all proposed"
  "b21-3-levy-tab.patch|ui: tab Levy, men/levy/standing in Armies, 'Only willing' in the mobilization window"
  "b21-4-start-country.patch|ui: starting country in the link"
  "b21-5-diplomacy.patch|diplomacy: hold to accept, exports and imports in Relations, nations in Countries, strength is no reason for distrust"
  "b21-6-laws-opposite.patch|ui: a law window opens with the opposite of today's law chosen"
  "b21-7-map-colonize.patch|world_map: colonize one province; ui: fortress mini-map, message tabs in the bottom bar"
  "b21-8-goods-orders.patch|economics: orders for goods follow promises; ui: slider to 150% of what is owed, stock, balance and share in goods making"
  "b21-9-diplomacy-lag.patch|ui: country details in Diplomacy no longer slow the game down"
  "b21-10-closing.patch|docs: changelog, revisions, outlines, test list"
)
TOTAL=${#PATCHES[@]}

stop() { echo "STOPPED: $*" >&2; exit 1; }

DIR="$(cd "${1:-$(dirname "${BASH_SOURCE[0]}")}" && pwd)"
START="${2:-1}"
[[ "$START" =~ ^[1-9][0-9]*$ ]] && ((START <= TOTAL)) || stop "the first number must be from 1 to $TOTAL."

ROOT="$(git rev-parse --show-toplevel)" || stop "run this from inside the repository."
cd "$ROOT"

[[ "$(git branch --show-current)" == "$BRANCH" ]] || stop "switch to $BRANCH first."
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || stop "there are uncommitted changes. Commit them first."

for ((n = START; n <= TOTAL; n++)); do
  name="${PATCHES[n-1]%%|*}"
  [[ -f "$DIR/$name" ]] || stop "$name is not in $DIR."
done

for ((n = START; n <= TOTAL; n++)); do
  name="${PATCHES[n-1]%%|*}" message="${PATCHES[n-1]#*|}"
  file="$DIR/$name"
  echo "== $n of $TOTAL: $name"

  git apply --check "$file" || stop "$name does not apply. Nothing from it was changed."

  # Stage only the files this patch touches.
  files=()
  while IFS=$'\t' read -r -d '' _ _ path; do files+=("$path"); done \
    < <(git apply --numstat -z "$file")

  git apply "$file"
  git add -A -- "${files[@]}"
  git commit -m "$message"
  git push origin "$BRANCH" ||
    stop "$name is committed but not pushed. Run 'git push origin $BRANCH', then continue from patch $((n + 1)) if any are left."
done

echo "Done: patches $START to $TOTAL are applied, committed and pushed."
