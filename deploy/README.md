# Running it in production

Everything runs on one Linux server with Docker: Postgres, the API, the website, the admin panel,
Caddy (HTTPS) and a daily backup. A 2 vCPU / 4 GB server is enough for one brokerage of 100 agents.

## First time

1. Point three DNS records at the server: the website (e.g. `oneaproperties.com`), the admin panel
   (`admin.…`) and the API (`api.…`). Open ports 80 and 443.
2. Copy the code to the server and fill in the settings:
   ```sh
   cp deploy/.env.production.example deploy/.env
   # fill in deploy/.env (secrets: openssl rand -base64 36)
   ```
3. Build and start:
   ```sh
   docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
   ```
   The `migrate` service brings the database up to date and exits; the API starts only after it succeeds.
   Caddy gets the HTTPS certificates within a minute.
4. Create the brokerage and its owner (once). The first password is printed once:
   ```sh
   docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env run --rm api \
     node dist/database/setup.js --slug onea --name "ONEA Properties" --owner-name "Owner Name" --owner-email owner@example.com
   ```
   Use the same slug as `TENANT_SLUG`. Never run `seed.js` in production: it creates the demo brokerage.
   For a demo server only, `node dist/database/seed.js --slug <TENANT_SLUG> --reset` replaces that brokerage
   with sample data (staff, listings with the photos in `apps/web/public/demo`, leads, deals, website content)
   and prints a random password for the sample users once. It deletes everything already in that brokerage.

## The AWS server (onea.switeaz.com)

The live copy runs on one EC2 `t3.micro` (`onea-prod`, ap-south-1, AWS profile `noorluna`) with 2 GB swap.
A Cloudflare Tunnel (`onea-prod`) carries `onea.switeaz.com`, `onea-admin.switeaz.com` and
`onea-api.switeaz.com` to the apps, so Cloudflare does HTTPS, Caddy is off and only SSH (from one IP) is open.
Every push to `main` deploys itself once CI passes (`.github/workflows/deploy.yml`; Actions → Deploy →
Run workflow to redeploy). The server is too small to build the apps, so GitHub's runner builds the
images and streams them over SSH carried by AWS Session Manager: no registry, no open port, no AWS keys
in GitHub (the OIDC role `onea-github-deploy` can only open SSH sessions to this server, and only from `main`).
The SSH key is the `DEPLOY_SSH_KEY` secret. `deploy/.env` and the tunnel key stay on the server.

To release from your own machine instead (Docker, the AWS CLI and `~/.ssh/onea-prod.pem`):

```sh
deploy/aws/deploy.sh    # builds the images, copies them over SSH, migrates and restarts
```

On the server, run compose commands from `~/onea` with
`-f deploy/docker-compose.prod.yml -f deploy/aws/docker-compose.aws.yml --env-file deploy/.env`.
Direct SSH is open only to one IP; if yours changes, allow it in the `onea-prod` security group or use
`aws ssm start-session --target i-03bb08c0ff24c0aa8 --profile noorluna --region ap-south-1`.

## Releasing a new version

```sh
git pull
RELEASE=$(git rev-parse --short HEAD) docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
```
Migrations run first on every release. To go back, start the previous `RELEASE` tag
(`RELEASE=<old> docker compose … up -d`). Migrations only add to the database, so the previous
version keeps working after them.

## The property assistant

Off by default. To use it, set `AI_PROVIDER` in `deploy/.env` and restart the API, then switch it on in the
admin panel under Assistant.

- `AI_PROVIDER=guided`: built-in replies by fixed rules. No account, no cost. Good for a demo and as the
  fallback.
- `AI_PROVIDER=openrouter`: a real model. Needs `AI_API_KEY` (openrouter.ai, Keys; set a credit limit on
  the key) and `AI_MODEL` (the name as OpenRouter writes it, one that supports tools). A brokerage can also
  save its own key under Settings, and choose its model and monthly budget under Assistant. Chats are
  sent only to model hosts that don't keep or train on them. When the budget is used up or the model
  fails, the built-in replies answer.

WhatsApp needs a Meta app with WhatsApp Business: its keys go under Settings, its phone number ID under
Assistant, and its webhook address is `https://<API domain>/public/<tenant>/assistant/whatsapp`.

## Temporal (optional)

Viewing reminders, chat follow-ups and approvals that wait are "steps" in the database with a time. By
default the API's minute job runs them. With Temporal connected, Temporal waits for the right moment and
its worker runs them to the second, with a history you can look at. Either way a step is claimed in the
database first, so it is done once. If Temporal goes down, the minute job picks up anything five minutes
late, and nothing is lost.

    docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.temporal.yml --env-file deploy/.env up -d --build

- **Memory:** in a small test the worker used about 240 MB and a single Temporal server about 150 MB at
  rest, and more under load, plus some extra for Postgres. Allow 1 GB on top of the rest. The 1 GB AWS
  server can't take it; use at least 2 GB, or Temporal Cloud.
- **Where its state is:** two more databases (`temporal`, `temporal_visibility`) in the same Postgres. The
  daily backup copies the app's database only. That is enough: after a restore, the worker starts every
  waiting timetable again from the app's own table.
- **Access:** no port is published, so only the API and the worker reach it. Keep it that way; it has no
  sign-in of its own here.
- **Updating:** set `TEMPORAL_VERSION` and go up one minor version at a time. The schema step runs first.
- **Taking it away:** leave out the second file and run `up -d --remove-orphans`. The minute job carries on.

What stays with the API and never goes to Temporal: lead escalation, pool returns, leave, agents' own
follow-up reminders, and sending emails and WhatsApp messages (the outbox).

The code was tested against a real Temporal server. These container files have been checked but not started.

## Voice calls (optional)

Visitors can talk to the property assistant from the website. LiveKit carries the sound; our voice agent
(`apps/voice`) turns speech into text, asks the API what to say, and speaks it. The answers come from the
same assistant, rules and live listings as the chat.

1. Make a LiveKit Cloud project and copy its address, key and secret into `deploy/.env` (`LIVEKIT_URL`,
   `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`). The same key pays for the speech services.
2. Set `VOICE_AGENT_SECRET` to a long random text: `openssl rand -base64 32`.
3. Start it with the extra file:

       docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.voice.yml --env-file deploy/.env up -d --build

4. In the admin panel, open Assistant and switch on "Let visitors talk to the assistant". Set the longest
   call and the most minutes in a day there: they are what caps the bill.

- **Memory:** in a small test the agent used about 900 MB with one call going on (most of it the part that
  notices when somebody speaks) and 100 to 200 MB for each further call. Allow 1.5 GB. The 1 GB AWS server
  can't take it.
- **Languages:** `VOICE_STT` and `VOICE_TTS` name the services; add `_EN` or `_AR` for one language only.
  Pick services that list Arabic, and have an Arabic speaker listen before you switch it on.
- **Running LiveKit yourself:** the LiveKit server is one program and is free, but callers' browsers must
  reach it directly over UDP, which a Cloudflare Tunnel doesn't carry, and it has no speech services of
  its own. LiveKit Cloud is the simpler start.
- **What is kept:** the written conversation, under Chats. The sound of a website call isn't recorded.

### Phoning leads

Off until all of these are in place, and the API checks them again before every call: the switch, the
approval number and the company's own UAE number under Assistant; an outbound SIP line in LiveKit
(`LIVEKIT_SIP_TRUNK`); a private bucket for the recordings (`VOICE_RECORDING_BUCKET`, with the `S3_*`
settings); the person's written-down consent; and a Do Not Call Registry check in the last 30 days. Calls
go out only between 9 am and 6 pm, at most one a day and two a week to one person, and never after a no.
The assistant says it is automated, who it calls for, why, and that the call is recorded, and asks before
going on. See Cabinet Resolutions 56 and 57 of 2024, and ask your compliance adviser first.

The website calls were tested through a real LiveKit server with stand-ins for the speech services. The
phone line, the recording and these container files have not been run.

## Backups

- Every day at `BACKUP_HOUR` (3 am Dubai time by default) the `backup` service saves the database
  (`realestate-<date>.dump`) and, with local storage, the uploaded files (`uploads-<date>.tar.gz`) into the
  `backups` volume, checks the dump can be read, and deletes ones older than `BACKUP_KEEP_DAYS`.
- Backups on the same server don't survive losing the server. Set `BACKUP_COPY_CMD` to copy each file
  somewhere else (an S3 bucket, another server).
- A failed backup or copy posts to `ALERT_WEBHOOK_URL`.
- Back up now: `docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec backup backup.sh once`
- List: `docker compose … exec backup ls -lh /backups`

### Restoring

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env stop api web admin
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec backup restore.sh /backups/realestate-2026-12-12-0300.dump
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env start api web admin
```
Try a restore into a spare database every few months; a backup you've never restored isn't proven.

## Alerts

Set `ALERT_WEBHOOK_URL` to a Slack incoming webhook or a Discord webhook. These post there:

- any server error (500) in the API, the website or the admin panel, at most once per page every
  10 minutes, with the request id to find it in the logs (`docker compose … logs api | grep <id>`);
- background job failures (lead escalation, returning pool leads, leave);
- failed backups or off-site copies;
- the site not answering, from outside the server: set the repository variable `UPTIME_URLS`
  and the secret `ALERT_WEBHOOK_URL` on GitHub (see `.github/workflows/uptime.yml`).

## Landing page domains

Landing pages (admin → Landing pages) are one-page sites, each shown on its own domains or
subdomains. The website decides by the address a visitor asked for: a domain added under Landing
pages → Domains shows its page; every other address shows the main website. The admin panel shows
the DNS record each domain needs and a Check button that confirms the domain reaches this server
over HTTPS (it fetches `https://<domain>/.well-known/re-landing-check`).

Pick one of these, then set the matching values in `deploy/.env` and redeploy.

**A. The domains are in the same Cloudflare account as the tunnel (simplest on the AWS server).**
Set `LANDING_CNAME_TARGET=624537ac-8c2e-448e-9b36-f80110bcd674.cfargotunnel.com` (the `onea-prod`
tunnel). For each domain, add the CNAME record the admin panel shows, with the proxy on (orange
cloud): Cloudflare gives it HTTPS and the tunnel's last rule sends it to the website. A wildcard
(`*.example.com`) works the same way, and then any subdomain under it works with no DNS change.

**B. The domains are elsewhere (another Cloudflare account, GoDaddy, Route 53…): Cloudflare for SaaS.**
In the `switeaz.com` zone: route `landing.switeaz.com` to the tunnel
(`cloudflared tunnel route dns onea-prod landing.switeaz.com`), turn on SSL/TLS → Custom Hostnames,
and set `landing.switeaz.com` as the fallback origin. Create an API token with
"SSL and Certificates: Edit" on that zone. Then set `LANDING_CNAME_TARGET=landing.switeaz.com`,
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID`. Adding a domain in the admin panel registers it with
Cloudflare, which issues its certificate once the domain has its CNAME (and, if Cloudflare asks,
the TXT record the panel shows). The first 100 custom hostnames are free. Wildcards need option A.

**C. Without Cloudflare (Caddy on its own server).** Set `LANDING_CNAME_TARGET` to a host name that
points at the server, or `LANDING_IP` to its IP. Caddy fetches each landing domain's certificate on
its first visit, and only for domains added in the admin panel (it asks
`/public/landing-ask`). A wildcard needs a DNS-challenge certificate, which this setup doesn't do.

A domain at its root (`example.com`) needs a provider that can put a CNAME there (Cloudflare does),
or `LANDING_IP` for an A record. Enquiry emails need `EMAIL_PROVIDER`, `EMAIL_API_KEY` and
`EMAIL_FROM`; without them enquiries still arrive as leads.

## Portal lead emails

`email-worker.js` is a Cloudflare Email Worker that passes Property Finder, Bayut and Dubizzle lead
emails to the API. The steps are at the top of the file: route an address such as
`leads@yourbrokerage.ae` to the worker, set `CRM_URL` and `CRM_KEY`, then add that address as a
lead notification email in each portal. Postmark or Mailgun inbound can post to the same address
(`/inbound/<brokerage>/email?key=…`) instead.

## Logs

Every service logs JSON lines to Docker: `docker compose -f deploy/docker-compose.prod.yml logs -f api`.
Each API request has one line with its id, path, status and time in ms.
