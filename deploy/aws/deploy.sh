#!/usr/bin/env bash
# Release to the AWS server (EC2 t3.micro "onea-prod", ap-south-1).
# The server is too small to build the apps, so the images are built where this runs and streamed
# to the server over SSH: no image registry.
#
# Every push to main does this from GitHub Actions (.github/workflows/deploy.yml), over SSH carried
# by AWS Session Manager. By hand, from a machine with Docker and the AWS CLI:
#
#   deploy/aws/deploy.sh                 # build, copy, migrate, restart
#   SKIP_BUILD=1 deploy/aws/deploy.sh    # copy the images already built here
#
# By hand it connects straight to the server's SSH port (open only to your IP in the onea-prod
# security group) with ~/.ssh/onea-prod.pem, as the AWS profile "noorluna". Set SSH_VIA_SSM=1 to go
# through Session Manager instead (needs the session-manager-plugin).
#
# deploy/.env and deploy/aws/tunnel.json hold the secrets. They live on the server; this copies them
# only when they exist here (never in CI).
set -euo pipefail
cd "$(dirname "$0")/../.."

PROFILE=${AWS_PROFILE_NAME-noorluna}
REGION=${AWS_REGION_NAME:-ap-south-1}
KEY=${SSH_KEY:-$HOME/.ssh/onea-prod.pem}
API_DOMAIN=${API_DOMAIN:-$( (grep -s '^API_DOMAIN=' deploy/.env || echo API_DOMAIN=onea-api.switeaz.com) | cut -d= -f2)}
RELEASE=${RELEASE:-$(git rev-parse --short HEAD)}
AWS=(aws --region "$REGION"); [ -n "$PROFILE" ] && AWS+=(--profile "$PROFILE")

read -r INSTANCE_ID PUBLIC_IP < <("${AWS[@]}" ec2 describe-instances \
  --filters Name=tag:Name,Values=onea-prod Name=instance-state-name,Values=running \
  --query 'Reservations[0].Instances[0].[InstanceId,PublicIpAddress]' --output text 2>/dev/null | tr -d '\r' \
  || echo "${INSTANCE_ID:-None} None")
SSH_OPTS=(-i "$KEY" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ConnectTimeout=60)
if [ -n "${SSH_VIA_SSM:-}" ]; then
  [ -n "$INSTANCE_ID" ] && [ "$INSTANCE_ID" != "None" ] || { echo "Set INSTANCE_ID"; exit 1; }
  SSH_OPTS+=(-o "ProxyCommand=${AWS[*]} ssm start-session --target %h --document-name AWS-StartSSHSession --parameters portNumber=%p")
  TARGET=ubuntu@$INSTANCE_ID
else
  [ "$PUBLIC_IP" != "None" ] || { echo "onea-prod isn't running"; exit 1; }
  TARGET=ubuntu@$PUBLIC_IP
fi
ssh_() { ssh "${SSH_OPTS[@]}" "$TARGET" "$@"; }
scp_() { scp "${SSH_OPTS[@]}" "$@"; }
echo "Releasing $RELEASE to $TARGET"

if [ -z "${SKIP_BUILD:-}" ]; then
  for t in api web admin backup; do
    docker build -f deploy/Dockerfile --target $t --platform linux/amd64 \
      --build-arg MEDIA_PUBLIC_URL="https://$API_DOMAIN/media" -t onea-$t:latest .
  done
fi
for t in api web admin backup; do docker tag onea-$t:latest onea-$t:$RELEASE; done

echo "Copying images"
docker save onea-api:$RELEASE onea-web:$RELEASE onea-admin:$RELEASE onea-backup:$RELEASE \
  onea-api:latest onea-web:latest onea-admin:latest onea-backup:latest | gzip -1 | ssh_ 'gunzip | docker load'

echo "Copying settings"
ssh_ 'mkdir -p ~/onea/deploy/aws'
scp_ deploy/docker-compose.prod.yml deploy/Caddyfile "$TARGET:onea/deploy/"
scp_ deploy/aws/docker-compose.aws.yml deploy/aws/cloudflared.yml "$TARGET:onea/deploy/aws/"
[ -f deploy/.env ] && scp_ deploy/.env "$TARGET:onea/deploy/"
[ -f deploy/aws/tunnel.json ] && scp_ deploy/aws/tunnel.json "$TARGET:onea/deploy/aws/"
ssh_ 'test -f ~/onea/deploy/.env && test -f ~/onea/deploy/aws/tunnel.json || { echo "The server has no deploy/.env or deploy/aws/tunnel.json"; exit 1; }; chmod 600 ~/onea/deploy/.env ~/onea/deploy/aws/tunnel.json'

echo "Starting"
ssh_ "cd ~/onea && C='docker compose -f deploy/docker-compose.prod.yml -f deploy/aws/docker-compose.aws.yml --env-file deploy/.env' \
  && RELEASE=$RELEASE \$C up -d --no-build --remove-orphans --wait --wait-timeout 180 \
  && (docker images --format '{{.Repository}}:{{.Tag}}' | grep '^onea-' | grep -v -e ':$RELEASE\$' -e ':latest\$' | xargs -r docker rmi >/dev/null || true) \
  && docker image prune -f >/dev/null && \$C ps --format '{{.Service}}: {{.Status}}'"

# "up -d" leaves cloudflared running when only its mounted config changed, so it would keep the old
# ingress rules. Restart it whenever the config differs from the one it last started with.
TUNNEL_SUM=$(sha256sum deploy/aws/cloudflared.yml | cut -d' ' -f1)
ssh_ "cd ~/onea && if [ \"\$(cat deploy/aws/.cloudflared.applied 2>/dev/null)\" != $TUNNEL_SUM ]; then \
  docker compose -f deploy/docker-compose.prod.yml -f deploy/aws/docker-compose.aws.yml --env-file deploy/.env restart cloudflared \
  && echo $TUNNEL_SUM > deploy/aws/.cloudflared.applied && echo 'Restarted the tunnel for its new settings'; fi"
