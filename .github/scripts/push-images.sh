#!/usr/bin/env bash
# Puts finished images into ECR, for .github/workflows/publish-images.yml. A tag that is there already stays as it is,
# so a run that stopped halfway can be started again.
#
#   .github/scripts/push-images.sh <registry> <tag> <folder with <name>.tar, each holding the image <name>:check>
#
# Needs a login to AWS in the environment, and one of Docker to the registry.
set -euo pipefail
registry=$1 tag=$2 folder=$3
servers=(migrate http-backend ws-backend worker ai-interviewer-agent)
summary=${GITHUB_STEP_SUMMARY:-/dev/null}

failed=0

describe() { # its digest and what kind of thing it is
  aws ecr describe-images --repository-name "quickdraw/$1" --image-ids "imageTag=$tag" \
    --query 'imageDetails[0].[imageDigest,imageManifestMediaType]' --output text
}

push() {
  local name=$1 image="$registry/quickdraw/$1:$tag" found digest kind what="pushed"
  if found=$(describe "$name" 2>"$folder/error"); then
    what="was there already"
  elif grep -q ImageNotFoundException "$folder/error"; then
    docker load --quiet --input "$folder/$name.tar"
    docker tag "$name:check" "$image"
    docker push --quiet "$image"
    found=$(describe "$name")
  else
    cat "$folder/error" >&2
    exit 1
  fi
  read -r digest kind <<< "$found"
  echo "| quickdraw/$name | $what | \`$digest\` |" | tee -a "$summary"
  # Each part of a list counts as an image of its own in ECR, so old versions would be deleted much sooner
  case $kind in *list*|*index*) echo "::error::quickdraw/$name is a list of images, and not one plain image."; failed=1 ;; esac
}

printf '%s\n' "Tag: \`$tag\`" "" "| Image | | Digest |" "|---|---|---|" >> "$summary"

# The chart has one tag for all servers, so some of them alone are of no use
passed=()
for name in "${servers[@]}"; do if [ -f "$folder/$name.tar" ]; then passed+=("$name"); fi; done
if [ ${#passed[@]} = ${#servers[@]} ]; then
  for name in "${servers[@]}"; do push "$name"; done
elif [ ${#passed[@]} != 0 ]; then
  echo "::error::Only these passed their checks, so no server was pushed: ${passed[*]}"
  failed=1
fi

if [ -f "$folder/code-runner.tar" ]; then
  push code-runner
  # AWS makes the machines from it, and reads only one plain image with gzip layers (docs/decisions/040-own-code-runner.md)
  docker buildx imagetools inspect --raw "$registry/quickdraw/code-runner:$tag" > "$folder/manifest"
  jq -e '(.layers | length > 0) and all(.layers[]; .mediaType | endswith("gzip"))' "$folder/manifest" >/dev/null \
    || { echo "::error::AWS cannot use this image of the code runner. Its layers are not gzip, or it is a list of images."; failed=1; }
fi
exit $failed
