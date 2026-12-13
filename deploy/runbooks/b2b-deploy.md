# Runbook: deploying the backend, portal and widget (P6-02)

Server: set `DEPLOY_HOST` to the server login (`export DEPLOY_HOST=user@host`); `deploy/release.sh` refuses to run without it. App folder `/home/fashion-insight-app` (not a git checkout). One script deploys merged code from `main`, with a backup, a smoke test, and an automatic rollback if the smoke test fails.

| Path on the server | What |
|---|---|
| `/home/fashion-insight-app` | The running app and the Docker build context. Never put backups or release files here. |
| `/home/fashion-insight-releases/<sha>-<time>/` | Each uploaded release |
| `/home/fashion-insight-releases/state/manifest.md5` | md5 of every deployed file at the last deploy |
| `/home/fashion-insight-releases/state/deployed.sha`, `history.log` | What is deployed, and when |
| `/home/fashion-insight-deploy-backups/release-<sha>-<time>/` | Backup of each deploy: replaced files, previous portal, manifest |

## 1. Normal release

1. Merge the PR. CI must be green.
2. Preview. This changes nothing on the server:
   ```
   deploy/release.sh origin/main --portal          # add --widget if the widget changed
   ```
   Read the plan: changed and added files, whether `api` and `admin_api` are rebuilt, and the database check. Lines starting with `!` block the deploy.
3. Deploy:
   ```
   deploy/release.sh origin/main --portal --apply
   ```
   The script then does these steps in order:
   1. Back up the files it replaces, plus `static/_portal`.
   2. Tag the running images `:pre-<sha>`.
   3. Copy the portal, then the backend files. The portal goes first because a new portal works with the old backend, but an old portal can break against a new backend.
   4. Build both images and check that `import app.main` works in a throwaway container.
   5. Restart `api` and `admin_api`, wait until both are healthy, and reload nginx.
   6. Smoke test:
      - health 200
      - platform `/me` 401
      - portal and shop 200
      - the API accepts a CORS preflight from `https://portal.magicmirror.live` (catches a `CORS_ORIGINS` misread from `.env`)
      - with `--portal`: the portal serves the new bundle, and the bundle calls `https://api.magicmirror.live/api/v1/b2b/portal`
   7. Record the new manifest.
   
   If any step fails, it restores the files and images and reloads nginx.
4. Check by hand:
   - an admin action shows up in `docker logs fashion_insight_api 2>&1 | grep b2b_platform_audit`
   - the widget works on https://shop.magicmirror.live/

Downtime is the api restart, about 10 to 15 seconds.

## 2. What the script refuses, and what to do

| Message | Meaning | Do |
|---|---|---|
| `no baseline` | First run on this server | Run `deploy/release.sh origin/main --baseline` once, **before** the first `--apply`. It records the server's current files as "last deployed" and refuses to overwrite an existing baseline. |
| `edited on the server since the last deploy` | Someone changed that file on the server | Compare it with the repo (`diff`), move the server change into a PR, merge, rerun. Never overwrite blindly. |
| `infra files differ` | `nginx.conf` or `docker-compose.lightsail.yml` changed | Use section 3. |
| `database is at X but the release head is Y` | The release has a new migration | Production takes reviewed offline SQL, never `alembic upgrade` online (HANDOFF section 4). Generate it with `alembic upgrade X:Y --sql`, review it, run `pg_dump -Fc` first, apply it with `psql`, then rerun the release. |
| `less than 3 GB free disk` | Disk nearly full | Prune old images and backups first: `docker image prune`, and old `release-*` and `:pre-*` tags. |

The script never touches server-owned paths: `.env*`, `static/_shop/` (the hand-made demo storefront and `feed.xml`) and `seed_data/b2b/demo_brand_products.json`. Files deleted from the repo are listed in the plan but left on the server.

## 3. Infra changes (`nginx.conf`, `docker-compose.lightsail.yml`)

These affect every site on the server: aurorafinder, psychai, scandicdigital and seeme as well as ours. Do them by hand, in a quiet hour.

1. Back up the current file to `/home/fashion-insight-deploy-backups/infra-<date>/`.
2. **nginx.conf** is a single-file bind mount, so `nginx -s reload` keeps the old file.
   1. Test the new file in a throwaway `nginx:alpine` with the same mounts.
   2. Record every site's status code.
   3. Copy the file in.
   4. Run `docker restart fashion_insight_nginx`.
   5. Compare the status codes with the recording.
3. **Compose changes** apply only to recreated containers. Recreate only what changed: `docker compose -f docker-compose.lightsail.yml up -d --no-deps <service>`. Recreating `nginx` drops every site for a few seconds.
4. Update the baseline for the file: `md5sum <file>`, then replace its line in `state/manifest.md5`.

## 4. Manual rollback

Each deploy keeps `:pre-<sha>` images and a backup folder.
```
cd /home/fashion-insight-app
B=/home/fashion-insight-deploy-backups/release-<sha>-<time>
tar -xzf $B/files.tgz -C .                      # restore replaced files
xargs -r rm -f < $B/added.txt                   # remove files the release added
rm -rf static/_portal && tar -xzf $B/static_portal.tgz -C static   # if the portal was deployed
docker tag fashion-insight-app-api:pre-<sha> fashion-insight-app-api:latest
docker tag fashion-insight-app-admin_api:pre-<sha> fashion-insight-app-admin_api:latest
docker compose -f docker-compose.lightsail.yml up -d --no-deps --no-build api admin_api
docker exec fashion_insight_nginx nginx -t && docker exec fashion_insight_nginx nginx -s reload
cp $B/manifest.md5 /home/fashion-insight-releases/state/manifest.md5
```

## 5. Housekeeping

- Old release folders in `/home/fashion-insight-releases/` can be deleted after a week.
- Keep the last 3 `:pre-*` image tags, and remove older ones with `docker rmi`.
