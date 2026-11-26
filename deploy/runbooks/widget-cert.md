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

## 7. Shopper photos stay in memory (security findings M1, M2)

Shopper photos must never touch disk. By default nginx keeps only 16 KB of a request
body in memory and writes the rest to a temporary file under
`/var/cache/nginx/client_temp` before it proxies the request. To stop this, every
`/api/v1/b2b/` location in `nginx.conf` (widget vhost and api vhost) sets
`client_body_buffer_size` equal to its `client_max_body_size`. Request buffering stays
on, so oversized bodies still get nginx's own 413. If you change one of the two values,
change the other to match. If the buffer is smaller than the cap, photos are written to
disk again.

nginx allocates that buffer as soon as it reads the request headers, sized from the
declared `Content-Length` (up to the buffer size). A client that declares a large body
and then sends it slowly holds that memory, so the caps are kept tight per route (M2):

| Location | Cap and buffer | Why |
|---|---|---|
| `/api/v1/b2b/(recognize\|match\|style)` | 4 MB | widget photo cap `MAX_WIDGET_IMAGE_BYTES` (3 MB) + 64 KB multipart overhead |
| `= /api/v1/b2b/tryon` (exact match) | 4 MB | one <= 1200 px JPEG person photo, same 3 MB widget cap + multipart overhead; 180 s proxy timeouts |
| `/api/v1/b2b/` (everything else: session, events, usage, JSON match, `/tryon-consent`) | 64 KB | JSON bodies; the largest is JSON `/match` at 16 KB |

Every b2b location also has `limit_conn b2b_conn 10` (at most 10 open b2b requests per
client IP, across both vhosts; HTTP/2 streams count one each; over the limit is 429, `limit_conn_status`) and
`client_body_timeout 15s` (a client that sends nothing for 15 s gets 408). One IP can
therefore pin at most about 10 x 4 MB in body buffers, and only while it keeps sending.
If shoppers behind one shared IP (office, carrier NAT) start getting 429s, look for
`limiting connections by zone "b2b_conn"` in the nginx error log and raise the 10.
If the backend raises a photo cap, raise the matching nginx cap and buffer with it.

nginx unlinks the temporary file as soon as it opens it, so `ls` of
`client_temp` always looks empty. To check for spooling, look at the worker's open
files while a large upload is in progress (`-u nginx` is needed to read the worker's
fd links):

```bash
$DC exec -T -u nginx nginx sh -c 'ls -l /proc/[0-9]*/fd 2>/dev/null | grep client_temp'
# no output = nothing spooled. "... -> /var/cache/nginx/client_temp/000000000N (deleted)" = spooled
```

**Responses (the try-on result) stay in memory too.** `/tryon` returns the shopper's
AI likeness as a base64 JPEG inside JSON (typically 0.3-1 MB; the backend allows up to
16 MB). By default nginx buffers a proxied response in 8 x 4 KB in memory and, when
the client reads slower than the API answers, writes the rest to
`/var/cache/nginx/proxy_temp`. To stop that, every `/api/v1/b2b/` location (both vhosts)
sets `proxy_max_temp_file_size 0`: when the in-memory buffers are full, nginx stops
reading from the API until the client catches up, and never writes the response to
disk. Do not remove it, and do not turn `proxy_buffering` off as a "fix" for anything
in these locations without re-checking this section.

The two `= /api/v1/b2b/tryon` locations also size the response buffers:

| Directive | Value | Why |
|---|---|---|
| `proxy_buffer_size` | 16k | response headers + first part of the body |
| `proxy_buffers` | 32 64k (2 MB) | holds a typical result whole, so the API worker is free at once; larger results stream in step with the client |
| `proxy_busy_buffers_size` | 128k | how much may be queued to a slow client at once; must be >= one buffer and < total buffers minus one |

Buffers are allocated as the response arrives, so short replies (errors) cost little.
Worst case is 10 connections per IP (`limit_conn`) x 2 MB. The other b2b locations
(small JSON) keep the default buffer sizes and only set `proxy_max_temp_file_size 0`.
Rule: any new location that proxies shopper photos or try-on results needs
`proxy_max_temp_file_size 0` as well as `client_body_buffer_size` = `client_max_body_size`.

Check it the same way as for request bodies, while a slow client downloads a large
response (no output = nothing spooled):

```bash
$DC exec -T -u nginx nginx sh -c 'ls -l /proc/[0-9]*/fd 2>/dev/null | grep proxy_temp'
```

On a test box the kernel socket buffers (several MB on loopback) can absorb a 3 MB
response, so even an unhardened location may show nothing. To prove the check works,
start a throwaway nginx with small socket buffers
(`--sysctl net.ipv4.tcp_wmem="4096 65536 131072" --sysctl net.ipv4.tcp_rmem="4096 65536 131072"`),
run the client inside it with `curl --limit-rate 100k`, and compare against a plain
`location { proxy_pass http://api; }`, which does show a `proxy_temp/... (deleted)` fd.

**Defence in depth (optional, not yet in `docker-compose.lightsail.yml`):** put
nginx's body temp directory on tmpfs so anything that does spool (for example a
consumer `/api/v1/analyze` upload, which still uses the default 16 KB buffer) is held
in RAM, not on the disk. Add this to the `nginx` service and run `$DC up -d nginx`:

```yaml
    tmpfs:
      - /var/cache/nginx/client_temp:size=64m,mode=0700,uid=101,gid=101   # 101 = nginx user in nginx:alpine
```

Size it for concurrent spooled uploads: each one can use up to 12 MB (the consumer `client_max_body_size`), and when the
tmpfs is full nginx answers 500 to that upload. 64 MB means about five at once. The
server's RAM is limited, so check `free -m` before you raise it. Check the mount with
`$DC exec nginx grep client_temp /proc/mounts`.

## 8. Try-on (Phase 3) deploy notes

- `FASHN_API_KEY` must be in the server's `backend-python/.env`. Compose passes it
  by name only (no value in the file). Without it `/api/v1/b2b/tryon` answers 503
  `tryon_unavailable`. Check without printing it:
  `$DC exec api sh -c 'test -n "$FASHN_API_KEY" && echo set || echo MISSING'`.
- `B2B_TRYON_DAILY_GLOBAL_CAP` (default 25) is the try-on limit per UTC day across
  all brands, because the FASHN credits are shared with the consumer app. Over the
  cap the route answers 429 `tryon_capacity`. Raise it (and the brands'
  `allowances.tryon`) only after buying B2B credits, then `$DC up -d api`.
- `FASHN_TIMEOUT_SECONDS` (default 45) bounds the FASHN wait; nginx gives the whole
  try-on request 180 s (catalog image fetch + FASHN), so keep the app timeout well
  under 180 s if you raise it.
- `B2B_IMAGE_FETCH_MAX_BYTES` (default 8 MB) caps the catalog product image the API
  fetches; it is not a client upload and is unrelated to the nginx 4 MB cap.
- After a reload, a 5 MB POST to `https://widget.magicmirror.live/api/v1/b2b/tryon`
  must get nginx's 413, and a JSON POST to `/api/v1/b2b/tryon-consent` must reach the
  API (401 without a session, not 413).

## Rollback

Restore the previous `nginx.conf`, then `$DC exec nginx nginx -t && $DC exec nginx nginx -s reload`.
The certificate and the DNS record can stay.
