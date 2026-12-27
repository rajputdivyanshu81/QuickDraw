#!/usr/bin/env bash
# Lists what still costs money in the account. It only looks: it changes and deletes nothing.
# Usage: ./leftovers.sh                 all regions that QuickDraw uses
#        REGIONS="ap-south-1" ./leftovers.sh
#
# It asks each service on its own. A search by tag alone would miss what AWS and Kubernetes made without our tags.
set -uo pipefail

REGIONS="${REGIONS:-ap-south-1 ap-south-2}"
found=0
failed=0

# ask <title> <aws command...>: prints what is there
ask() {
  local title="$1" out
  shift
  if ! out=$(aws "$@" --region "$region" --output text 2>&1); then
    echo "  ? $title: could not look ($(echo "$out" | tr '\n' ' ' | cut -c1-120))"
    failed=1
    return
  fi
  out=$(echo "$out" | grep -v '^None$' | sed '/^[[:space:]]*$/d')
  [ -z "$out" ] && return
  found=1
  echo "  ! $title"
  echo "$out" | sed 's/^/      /'
}

aws sts get-caller-identity --query 'Account' --output text >/dev/null || { echo "Log in to AWS first."; exit 2; }

for region in $REGIONS; do
  echo "== $region"
  # Hyderabad is off until somebody turns it on, and then nothing can be in it
  if [ "$(aws ec2 describe-regions --region ap-south-1 --all-regions --region-names "$region" --query 'Regions[0].OptInStatus' --output text 2>/dev/null)" = "not-opted-in" ]; then
    echo "  turned off in this account, so nothing is there"
    continue
  fi
  ask "Kubernetes clusters (0.10 USD an hour)" eks list-clusters --query 'clusters[]'
  ask "Servers" ec2 describe-instances --filters Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].[InstanceId,InstanceType,State.Name,Tags[?Key==`Name`]|[0].Value]'
  ask "NAT gateways" ec2 describe-nat-gateways --filter Name=state,Values=pending,available --query 'NatGateways[].[NatGatewayId,VpcId]'
  ask "Public addresses" ec2 describe-addresses --query 'Addresses[].[AllocationId,PublicIp]'
  ask "Load balancers" elbv2 describe-load-balancers --query 'LoadBalancers[].[LoadBalancerName,Type]'
  ask "Old load balancers" elb describe-load-balancers --query 'LoadBalancerDescriptions[].LoadBalancerName'
  ask "Disks" ec2 describe-volumes --query 'Volumes[].[VolumeId,Size,State]'
  ask "Copies of disks" ec2 describe-snapshots --owner-ids self --query 'Snapshots[].[SnapshotId,VolumeSize]'
  ask "Private endpoints (gateway endpoints are free)" ec2 describe-vpc-endpoints --filters Name=vpc-endpoint-type,Values=Interface --query 'VpcEndpoints[].[VpcEndpointId,ServiceName]'
  ask "Databases" rds describe-db-instances --query 'DBInstances[].[DBInstanceIdentifier,DBInstanceClass]'
  ask "Copies of databases" rds describe-db-snapshots --query 'DBSnapshots[].[DBSnapshotIdentifier,SnapshotType,AllocatedStorage]'
  ask "Kept backups of deleted databases" rds describe-db-instance-automated-backups --query 'DBInstanceAutomatedBackups[?Status==`retained`].[DBInstanceIdentifier]'
  ask "Redis / Valkey" elasticache describe-replication-groups --query 'ReplicationGroups[].[ReplicationGroupId,CacheNodeType]'
  ask "Copies of Redis / Valkey" elasticache describe-snapshots --query 'Snapshots[].SnapshotName'
  ask "RabbitMQ (Amazon MQ, about 94 USD a month)" mq list-brokers --query 'BrokerSummaries[].[BrokerName,HostInstanceType,BrokerState]'
  ask "Kafka (Amazon MSK, paid by the hour)" kafka list-clusters-v2 --query 'ClusterInfoList[].[ClusterName,ClusterType,State]'
  ask "Backups in AWS Backup" backup list-backup-vaults --query 'BackupVaultList[?NumberOfRecoveryPoints>`0`].[BackupVaultName,NumberOfRecoveryPoints]'
  ask "Secrets (0.40 USD a month each)" secretsmanager list-secrets --query 'SecretList[].Name'
  ask "Alarms (0.10 USD a month each)" cloudwatch describe-alarms --query 'MetricAlarms[].AlarmName'
  ask "Functions (paid by use, and some have an open address)" lambda list-functions --query 'Functions[].FunctionName'
  # Only where our code runner is. Hyderabad may not have MicroVMs, and would look like an error.
  if [ "$region" = ap-south-1 ]; then
    ask "Images of MicroVMs (0.09 USD per GB a month, for each version)" lambda-microvms list-microvm-images --query 'items[].[name,state]'
    ask "MicroVMs" lambda-microvms list-microvms --query 'items[?state!=`TERMINATED`].[microvmId,state]'
  fi
  ask "Logs with something in them" logs describe-log-groups --query 'logGroups[?storedBytes>`0`].[logGroupName,storedBytes]'
  ask "Images (0.10 USD per GB a month)" ecr describe-repositories --query 'repositories[].repositoryName'
  ask "GuardDuty" guardduty list-detectors --query 'DetectorIds[]'
  ask "Everything with our tag. Free things are here too, and deleted ones for some hours" resourcegroupstaggingapi get-resources --tag-filters Key=Project,Values=quickdraw --query 'ResourceTagMappingList[].ResourceARN'

  # Our own keys cost 1 USD a month until they wait for their deletion. Those of AWS are free.
  for key in $(aws kms list-keys --region "$region" --query 'Keys[].KeyId' --output text 2>/dev/null); do
    state=$(aws kms describe-key --region "$region" --key-id "$key" --query 'KeyMetadata.[KeyManager,KeyState]' --output text 2>/dev/null)
    case "$state" in
      CUSTOMER*PendingDeletion*) ;;
      CUSTOMER*) found=1; echo "  ! Encryption key (1 USD a month): $key" ;;
    esac
  done
done

region=us-east-1
echo "== all regions"
ask "Buckets (paid by what is in them)" s3api list-buckets --query 'Buckets[?starts_with(Name, `quickdraw-`)].Name'

echo
if [ "$found" = 0 ] && [ "$failed" = 0 ]; then
  echo "Nothing found that costs money in: $REGIONS"
elif [ "$failed" = 1 ]; then
  echo "Some places could not be checked (?). Do not read this as 'all clean'."
fi
exit $((found || failed))
