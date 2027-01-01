#!/usr/bin/env bash
# Applies the twenty-third batch, in order: git apply, git add, git commit, git push.
#
# Run it after the twenty-second batch (apply-patches-b22.sh).
# Put this script and the six .patch files into one folder, then run it from inside the repository, on branch indev:
#   bash /path/to/apply-patches-b23.sh [patch-folder] [first-number]
#
# patch-folder  where the .patch files are (default: the folder of this script)
# first-number  patch to start from (default: 1), to continue after a stop
set -euo pipefail

BRANCH="indev"
# "file|commit message", in order
PATCHES=(
  "b23-1-council-map.patch|ui: map of the Council and the Assemblies in Details, a click founds or closes one"
  "b23-2-debates.patch|ui: no warning about having no decision once a package is proposed"
  "b23-3-diplomacy.patch|diplomacy: overlords and confederates consent to new treaties, Leave talks by holding, hold time as a setting, share of the titular Nation"
  "b23-4-corvee-pairs.patch|internal_politics: Corvee pairs, a suzerain estate and its serfs; ui: taxes that did not arrive, Change laws below the table"
  "b23-5-military-veto.patch|war: a Veto over Military speaks only for its holder and those who owe it Corvee"
  "b23-6-closing.patch|docs: changelog, revisions, outlines, test list"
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
