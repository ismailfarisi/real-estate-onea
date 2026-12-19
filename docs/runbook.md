# Runbook

What to do when something needs a person: accounts, outages, releases and secrets. The setup itself
(server, domains, backups) is in [deploy/README.md](../deploy/README.md).

Commands below run on the server from the repository folder. `dc` stands for
`docker compose -f deploy/docker-compose.prod.yml -f deploy/aws/docker-compose.aws.yml --env-file deploy/.env`.

## Is it up?

| Check | Answers 200 when |
| --- | --- |
| `https://<api>/health` | the API and its database answer (used by the deploy check and the uptime workflow) |
| `https://<api>/health/live` | the API process is running (doesn't touch the database) |
| `https://<api>/health/ready` | the database answers, every migration in this release is applied and the API isn't shutting down; also shows the release |

A 503 from `/health/ready` says why: `database not answering`, `database migrations pending` or `shutting down`.

## Accounts

### Someone forgot their password
They use **Forgot your password?** on the sign-in page and get an emailed link (works once, 30 minutes).
An owner or admin can also send one: People & teams → the person → Manage → **Email a reset link**.
Both need email sending set up (`EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` in `deploy/.env`).

Without email, an admin can type a new password for them under Manage. They are signed out
everywhere and asked to choose their own at their next sign-in.

### The owner is locked out and email isn't set up
Make a one-time link on the server and open it in a browser:

```sh
dc run --rm api node dist/database/reset-password.js <brokerage> <email>
```

It also lifts a lock-out or a sign-in block, and is recorded in the Activity log.

### "Too many wrong passwords"
After 8 wrong passwords in a row an account is locked for 15 minutes (`LOGIN_MAX_FAILURES`,
`LOGIN_LOCK_MINUTES`). It unlocks by itself, by a password reset, or by **Unlock** on People & teams.

### A phone or laptop is lost, or someone shouldn't have access for a while
People & teams → Manage → **Block sign-in**. They are signed out everywhere at once and their leads
and listings stay with them. **Sign out everywhere** alone ends their sign-ins but lets them sign in again.
When someone leaves for good, use **End access**: that also hands their work on.

Anyone can see and end their own sign-ins under **Your account** (top right menu).

### New people
Add them without a password: they get an invitation email to choose their own (works for 3 days,
`INVITE_HOURS`). **Resend invitation** sends a fresh link if it ran out.

### Who did what
**Activity log** (owners and admins) lists sign-ins, wrong passwords, lock-outs, password changes,
blocks and changes to people, listings, leads, deals, website content and settings.

## Releases

Every push to `main` runs CI, then the Deploy workflow builds the images, copies them to the server,
runs migrations and restarts. To go back, run the Deploy workflow by hand on the previous commit, or
on the server: `RELEASE=<old commit> dc up -d`. Migrations only add tables and columns, so the previous
release keeps working on a newer database.

## Secrets

| Secret | Changing it |
| --- | --- |
| `JWT_SECRET` | signs everyone out; otherwise harmless. Change it if it may have leaked. |
| `SECRETS_KEY` | **don't**: saved ad-platform and lead-source keys can no longer be read and must be entered again. |
| `SITE_API_KEY` | set the same new value for the API and the website, then restart both. |
| `POSTGRES_PASSWORD` | change it in Postgres first (`ALTER USER`), then in `deploy/.env`, then restart. |
| Email or ad-platform keys | change them in `deploy/.env` (email) or Settings (ad platforms). |

Secrets live only in `deploy/.env` and `deploy/aws/tunnel.json` on the server, never in the repository.

## When something breaks

1. Check `/health/ready` and the alerts channel (`ALERT_WEBHOOK_URL`).
2. Read the logs: `dc logs --tail 200 api` (each request has one JSON line with its id; the same id is
   in the admin panel's and website's logs).
3. Database down: `dc ps postgres`, then `dc restart postgres`. The API keeps running and recovers
   by itself.
4. Bad release: roll back as above, then fix forward.
5. Data lost or damaged: restore the newest backup, see deploy/README.md → Restoring.

## Production checklist

In place:
- Password reset by email, invitations, change password, forced change after an admin sets one
- Real sign-out, a list of sign-ins with sign out per device or everywhere, admin sign-out and block
- Lock-out after repeated wrong passwords, sign-in and form rate limits, common-password check
- Activity log of security events and changes; emails when a password changes
- Security headers, HTTPS, request ids, JSON logs, error alerts, uptime checks
- Health, liveness and readiness checks; migrations before each release; graceful shutdown
- Daily backups with restore steps; CI with tests on a real database before every deploy
- Privacy notice and website terms (starting wording until edited in Website content), cookie consent

Still to do:
- Email sending: an `EMAIL_PROVIDER` key and a verified sender, or reset and invitation emails don't go out
- Two-step sign-in (authenticator app codes) for owners and admins
- A Content-Security-Policy header for the admin panel and website
- Off-site copies of the backups
- Legal review of the privacy notice and terms, and the brokerage's licence details in them
