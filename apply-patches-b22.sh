#!/usr/bin/env bash
# Applies the twenty-second batch, in order: git apply, git add, git commit, git push.
#
# Run it after the twenty-first batch (apply-patches-b21.sh).
# Put this script and the nine .patch files into one folder, then run it from inside the repository, on branch indev:
#   bash /path/to/apply-patches-b22.sh [patch-folder] [first-number]
#
# patch-folder  where the .patch files are (default: the folder of this script)
# first-number  patch to start from (default: 1), to continue after a stop
set -euo pipefail

BRANCH="indev"
# "file|commit message", in order
PATCHES=(
  "b22-1-province-transfer.patch|world_map: any province to any Region, stopped only by the people living in it"
  "b22-2-subsidies.patch|economics: subsidies for chosen people; ui: Trade as a tab of Economy, Balance in Supply & Demand"
  "b22-3-messages-session.patch|ui: Military tab in Messages, Session keeps what was not decided, Council debates in Session, Open Council"
  "b22-4-debates.patch|ui: debates open collapsed, one tax at a time, Accept and speed up, warnings in the top panel"
  "b22-5-forts-battles.patch|war: a fortress closes its border and can be walked round; ui: vanguard and centre apart, siege bar"
  "b22-6-balance-fix.patch|ui: Balance in Goods & Prices opens again"
  "b22-7-panels.patch|ui: orders are read-only, no scope panel, Debug at the bottom right, no country list in lens Owner"
  "b22-8-diplomacy.patch|diplomacy: calls to war, goodwill money by the partner's income, Dependency and Confederation exclude each other, sign the table with the proposal"
  "b22-9-closing.patch|docs: changelog, revisions, outlines, test list"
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
