# Runbook: brand portal web app (portal.magicmirror.live)

This runbook deploys the static portal app (`portal/`) and its nginx vhost. The portal backend (`/api/v1/b2b/portal`) must already be live; it went live on 1 Dec 2026.

The server login is `$DEPLOY_HOST` (`export DEPLOY_HOST=user@host` first), and the app directory is `/home/fashion-insight-app`; see `docs/HANDOFF.md`.

## Before you start

- **DNS:** `dig +short portal.magicmirror.live` must print the server's IP address. It already did on 2 Dec 2026.
- **ACME challenges:** they already work for this name. The default port-80 block serves `/.well-known/acme-challenge/` from `/var/www/certbot` for any host. Get the certificate *before* adding the 443 block. A 443 block that points at a missing certificate makes `nginx -t` fail, and a restart would then take down every site behind this nginx.
- **nginx.conf is a single-file bind mount.** After you copy a new file, `nginx -s reload` keeps serving the old one. Restart the container instead. Steps 5 and 6 cover this.

## 1. Build locally

```bash
cd portal
npm ci
npm test
npm run build          # uses .env.production → https://api.magicmirror.live/api/v1/b2b/portal
```

## 2. Certificate

```bash
ssh "$DEPLOY_HOST" 'certbot certonly --webroot -w /var/www/certbot -d portal.magicmirror.live --non-interactive --agree-tos --keep-until-expiring'
```

Renewal follows the existing certificates. Check it with `certbot renew --dry-run`; the output must list `portal.magicmirror.live`.

## 3. Back up

```bash
ssh "$DEPLOY_HOST" 'B=/home/fashion-insight-deploy-backups/portal-web-$(date +%Y%m%d-%H%M); mkdir -p $B && cp /home/fashion-insight-app/nginx.conf $B/ && echo $B'
```

## 4. Copy the app and the config

Check first that the server's `nginx.conf` matches the repo version it was last deployed from. If someone edited it on the server, merge by hand.

```bash
rsync -a --delete portal/dist/ "$DEPLOY_HOST":/home/fashion-insight-app/static/_portal/
scp backend-python/nginx.conf "$DEPLOY_HOST":/home/fashion-insight-app/nginx.conf
```

## 5. Test the new config in a throwaway container

Give the test container the same mounts and network as the live one:

```bash
ssh "$DEPLOY_HOST" 'docker run --rm --network fashion-insight-app_fashion_network \
  -v /etc/letsencrypt:/etc/letsencrypt:ro -v /home/fashion-insight-app/nginx.conf:/etc/nginx/nginx.conf:ro \
  -v /var/www/certbot:/var/www/certbot:ro -v /home/fashion-insight-app/static:/usr/share/nginx/html/pages:ro \
  -v /home/fashion-insight-app/website:/usr/share/nginx/html/website:ro \
  -v /home/fashion-insight-app/uploads:/usr/share/nginx/html/static/uploads:ro nginx:alpine nginx -t'
```

## 6. Restart nginx and compare every site

1. Record the status code of every site.
2. Run `docker restart fashion_insight_nginx`.
3. Record them again and compare.

Every site must answer as before:

- magicmirror.live
- api.magicmirror.live
- widget.magicmirror.live
- shop.magicmirror.live
- psychai.magicmirror.live
- aurorafinder.live
- seeme.aurorafinder.live
- scandicdigital.fi

The restart takes these sites down for a few seconds.

## 7. Verify

```bash
curl -sI https://portal.magicmirror.live/login | grep -iE '^HTTP|content-security|cache-control'
curl -s -o /dev/null -w '%{http_code}\n' https://portal.magicmirror.live/settings   # 200: index.html fallback
```

Open `https://portal.magicmirror.live/login` in a browser and sign in.

## Rollback

1. Restore `nginx.conf` from the backup in step 3.
2. Run `docker restart fashion_insight_nginx`.
3. Optionally delete `static/_portal`. The API is not affected either way.
