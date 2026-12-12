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

## Releasing a new version

```sh
git pull
RELEASE=$(git rev-parse --short HEAD) docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
```
Migrations run first on every release. To go back, start the previous `RELEASE` tag
(`RELEASE=<old> docker compose … up -d`). Migrations only add to the database, so the previous
version keeps working after them.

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

## Portal lead emails

`email-worker.js` is a Cloudflare Email Worker that passes Property Finder, Bayut and Dubizzle lead
emails to the API. The steps are at the top of the file: route an address such as
`leads@yourbrokerage.ae` to the worker, set `CRM_URL` and `CRM_KEY`, then add that address as a
lead notification email in each portal. Postmark or Mailgun inbound can post to the same address
(`/inbound/<brokerage>/email?key=…`) instead.

## Logs

Every service logs JSON lines to Docker: `docker compose -f deploy/docker-compose.prod.yml logs -f api`.
Each API request has one line with its id, path, status and time in ms.
