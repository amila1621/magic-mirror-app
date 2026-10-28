# Runbook: TLS certificate for widget.magicmirror.live

Task P2-10 (docs/B2B Implementation Plan.md, sections 6.4 and 7.5). Run this on the
Lightsail server, from the directory that holds `docker-compose.lightsail.yml`.

```bash
DC="docker compose -f docker-compose.lightsail.yml"
```

The new `nginx.conf` has a `server_name widget.magicmirror.live` block on 443 that
points at `/etc/letsencrypt/live/widget.magicmirror.live/`. nginx refuses to start or
reload (`nginx -t` fails) while those files are missing, and certbot's webroot check
needs the new port-80 block to be loaded. So the order is: DNS, temporary
self-signed cert, new config, real cert, reload.

## 1. DNS (you do this at the DNS provider)

Add an A record:

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `widget` (that is, `widget.magicmirror.live`) | the server's public IPv4, the same address `api.magicmirror.live` points to | 300 |

Find the address with `dig +short api.magicmirror.live`. If there is an AAAA record for
`api`, add a matching AAAA for `widget`; otherwise add none. Wait until this prints the
address before step 4:

```bash
dig +short widget.magicmirror.live
```

## 2. Temporary self-signed certificate (so `nginx -t` passes)

```bash
sudo mkdir -p /etc/letsencrypt/live/widget.magicmirror.live
sudo openssl req -x509 -nodes -newkey rsa:2048 -days 2 \
  -subj "/CN=widget.magicmirror.live" \
  -keyout /etc/letsencrypt/live/widget.magicmirror.live/privkey.pem \
  -out    /etc/letsencrypt/live/widget.magicmirror.live/fullchain.pem
```

## 3. Load the new nginx config

Deploy `nginx.conf` and `docker-compose.lightsail.yml` per plan section 7.6 (diff both
against the server copies first; they may have hand edits). Make sure `./widget-dist`
exists (the widget's `dist/` output). If it does not exist, Docker creates an empty
directory and the widget answers 404.

```bash
mkdir -p widget-dist
$DC up -d nginx             # picks up the new ./widget-dist volume
$DC exec nginx nginx -t && $DC exec nginx nginx -s reload
curl -sI http://widget.magicmirror.live/.well-known/acme-challenge/x   # expect 404 from nginx, not a timeout
```

## 4. Issue the real certificate

certbot will not issue into an existing `live/` directory that it does not manage, so
move the self-signed files aside first. nginx keeps the self-signed cert in memory, so
do **not** reload nginx between these two commands.

```bash
sudo mv /etc/letsencrypt/live/widget.magicmirror.live /root/widget-selfsigned.bak
sudo certbot certonly --webroot -w /var/www/certbot -d widget.magicmirror.live
```

`/var/www/certbot` is the same webroot the existing certs use (`nginx.conf` port-80
block, mounted read-only into the nginx container).

- **If certbot succeeds:**
  ```bash
  $DC exec nginx nginx -t && $DC exec nginx nginx -s reload
  sudo rm -rf /root/widget-selfsigned.bak
  ```
- **If certbot fails** (usually DNS not propagated yet), put the self-signed cert back
  before anything reloads nginx, fix the cause, and repeat step 4:
  ```bash
  sudo mv /root/widget-selfsigned.bak /etc/letsencrypt/live/widget.magicmirror.live
  ```

## 5. Renewal

```bash
sudo certbot renew --dry-run
```

This must list `widget.magicmirror.live` and succeed. Renewal works the same way as for
`api.magicmirror.live`: whatever reloads nginx after the existing renewals (a deploy
hook in `/etc/letsencrypt/renewal/*.conf` or a cron job) must also cover the new
certificate. Check `/etc/letsencrypt/renewal/widget.magicmirror.live.conf` and compare
it with `api.magicmirror.live.conf`.

## 6. Verify

Replace `mm_pub_…` with the demo brand's widget key and `https://shop.example` with an
origin in that brand's `allowed_origins`. The API must be running with
`B2B_ENABLED=true` for the `/frame/` checks; with `B2B_ENABLED=false` every `/frame/`
request is 403, which is the intended fail-closed state.

```bash
W=https://widget.magicmirror.live

curl -sI "$W/v1/loader.js"           # 200, Cache-Control: public, max-age=3600, Access-Control-Allow-Origin: *
curl -sI "$W/"                       # 404

# Allowed parent: 200, CSP frame-ancestors lists the brand's origins, Permissions-Policy camera=(self)
curl -sI "$W/frame/?key=mm_pub_…&origin=https%3A%2F%2Fshop.example"

# Parent not allowed: 403
curl -sI "$W/frame/?key=mm_pub_…&origin=https%3A%2F%2Fevil.example"

# Unknown key: 403
curl -sI "$W/frame/?key=mm_pub_nope&origin=https%3A%2F%2Fshop.example"

echo | openssl s_client -connect widget.magicmirror.live:443 -servername widget.magicmirror.live 2>/dev/null \
  | openssl x509 -noout -issuer -enddate   # issuer is Let's Encrypt
```

## 7. Shopper photos stay in memory (security finding M1)

Shopper photos must never touch disk. By default nginx keeps only 16 KB of a request
body in memory and writes the rest to a temporary file under
`/var/cache/nginx/client_temp` before it proxies the request. To stop this, every
`/api/v1/b2b/` location in `nginx.conf` (the widget vhost, plus the api vhost's b2b
`tryon` and `recognize|match|style` locations) sets `client_body_buffer_size 12m`,
which is the same as its `client_max_body_size 12M`. Request buffering stays on, so
bodies over 12 MB still get nginx's own 413. If you change one of these two values,
change the other to match. If the buffer is smaller than the cap, photos are written
to disk again.

nginx unlinks the temporary file as soon as it opens it, so `ls` of
`client_temp` always looks empty. To check for spooling, look at the worker's open
files while a large upload is in progress (`-u nginx` is needed to read the worker's
fd links):

```bash
$DC exec -T -u nginx nginx sh -c 'ls -l /proc/[0-9]*/fd 2>/dev/null | grep client_temp'
# no output = nothing spooled. "... -> /var/cache/nginx/client_temp/000000000N (deleted)" = spooled
```

**Defence in depth (optional, not yet in `docker-compose.lightsail.yml`):** put
nginx's body temp directory on tmpfs so anything that does spool (for example a
consumer `/api/v1/analyze` upload, which still uses the default 16 KB buffer) is held
in RAM, not on the disk. Add this to the `nginx` service and run `$DC up -d nginx`:

```yaml
    tmpfs:
      - /var/cache/nginx/client_temp:size=64m,mode=0700,uid=101,gid=101   # 101 = nginx user in nginx:alpine
```

Size it for concurrent spooled uploads: each one can use up to 12 MB, and when the
tmpfs is full nginx answers 500 to that upload. 64 MB means about five at once. The
server's RAM is limited, so check `free -m` before you raise it. Check the mount with
`$DC exec nginx grep client_temp /proc/mounts`.

## Rollback

Restore the previous `nginx.conf`, then `$DC exec nginx nginx -t && $DC exec nginx nginx -s reload`.
The certificate and the DNS record can stay.
