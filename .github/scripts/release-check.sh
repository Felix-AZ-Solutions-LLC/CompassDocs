# is_ready <commit>: did the release check (release-check.yml, called by
# docker-publish.yml) say this commit's build is ready? Needs GH_TOKEN with
# checks: read. Prints what it found.
is_ready() {
  local said
  if ! said=$(gh api "repos/$GITHUB_REPOSITORY/commits/$1/check-runs?check_name=Release%20check%20%2F%20Ready%20or%20not" --jq '.check_runs[0].conclusion // "not finished"'); then
    echo "Couldn't read the release check of ${1:0:7}."
    return 1
  fi
  echo "The release check of ${1:0:7}: ${said:-not run}."
  [ "$said" = success ]
}
