#!/usr/bin/env bash
# Makes the MicroVM image of the code runner, or a new version of it. It takes some minutes and starts a machine that costs
# some cents.
#
# NOT TRIED YET. The names of all fields were compared with the description of the AWS interface of 2025-09-09, and
# nothing else. Terraform cannot do this yet, see code-runner/image.tf.
#
# Usage, after terraform apply:   cd infra/terraform/code-runner && bash ../scripts/runner-image.sh
set -euo pipefail

# Git Bash would take the names in the requests for folders
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'
export AWS_REGION=ap-south-1 AWS_PAGER=""

arn=$(terraform output -raw image_arn)
vm() { aws lambda-microvms "$@"; }

if found=$(vm get-microvm-image --image-identifier "$arn" --query state --output text 2>&1); then
  echo "There is one already ($found). Making a new version."
  version=$(vm update-microvm-image --cli-input-json "$(terraform output -json update_image)" --query imageVersion --output text)
elif [[ "$found" == *ResourceNotFound* ]]; then
  echo "Making the first version."
  version=$(vm create-microvm-image --cli-input-json "$(terraform output -json create_image)" --query imageVersion --output text)
else
  echo "$found" >&2
  exit 1
fi

# The state of the image can be fine while its new version is not. So look at the version.
echo -n "Version $version "
for _ in $(seq 120); do
  state=$(vm get-microvm-image-version --image-identifier "$arn" --image-version "$version" --query state --output text)
  case "$state" in
    SUCCESSFUL)
      echo " is ready. The dispatcher takes it from now on."
      echo "Old versions cost about 0.09 USD per GB a month. Look at them, and delete those that you do not need:"
      echo "  aws lambda-microvms list-microvm-image-versions --image-identifier $arn"
      echo "  aws lambda-microvms delete-microvm-image-version --image-identifier $arn --image-version <version>"
      exit 0 ;;
    FAILED)
      echo " failed. The one before is still used. The reason:"
      vm get-microvm-image-version --image-identifier "$arn" --image-version "$version" --query stateReason --output text
      echo "More is in the log /aws/lambda-microvms/quickdraw-code-runner"
      exit 1 ;;
  esac
  echo -n "."
  sleep 15
done
echo " is still not ready after 30 minutes ($state). Look again later."
exit 1
