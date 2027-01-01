# Production handover • dedicated Ubuntu VPS

This template assumes an existing HTTPS frontend and a dedicated API VPS. It uses Cloudflare Tunnel with a private local Nginx listener. Do not use it unchanged on shared hosts or containers. No external inbound API ports are necessary. The public path is HTTPS to the Cloudflare edge, encrypted tunnel to cloudflared, then local HTTP to Nginx on 127.0.0.1:8080 and Express on 127.0.0.1:5000. Do not place untrusted users on this machine. Do not publish local ports.

## 1. Prepare staging and recovery

- Record DNS and previous deployment settings. Keep the prior backend available for rollback. Verify provider console access and SSH keys in a second session. Install supported OS updates, Node 22 or 24, Nginx with realip, and cloudflared from trusted distribution sources. Use a non-root SSH account and MFA on hosting, GitHub, database and DNS. Disable password and root SSH only after key login works and sshd -t passes.
- Give the production app a separate MongoDB Atlas user with readWrite on only the app database. Allow the VPS fixed egress IP or private network. No 0.0.0.0/0 or ::/0. Check egress before removing old allowlist entries. Do not reuse developer credentials. Use a verified TLS URI with an explicit database name. Configure Atlas backup and test restore. Review the Phase 2 encrypted backup drill and back up media separately.
- Use production-specific secrets and a fresh admin bootstrap for a fresh database. Preserve the existing encryption key if migrating records. Store secrets outside Git. Test MFA, single-use recovery, login alerts and a second administrator recovery plan. Disable ALLOW_LOCAL_OTP and ADMIN_FIELD_ERRORS. Use test payment credentials in staging.

## 2. App and storage

Deploy reviewed source plus lockfile in /opt/pixelgenix/server with npm ci --omit=dev using a deployment account. Restrict writes to deployment administrators. Create a non-login system user and group pixelgenix and private /var/lib/pixelgenix/media owned by that user. Use system-wide Node on the service PATH. In /etc/pixelgenix/api.env owned by root with mode 600, include the existing backend configuration, production MongoDB, JWT, encryption, admin, SMTP and payment settings. Also set these values with your real hostnames

    NODE_ENV=production
    PG_TUNNEL=1
    PORT=5000
    PG_BIND_HOST=127.0.0.1
    TRUST_PROXY=loopback
    CLIENT_ORIGIN=https://www.example.com,https://example.com
    STORAGE_PROVIDER=vps
    PUBLIC_API_ORIGIN=https://api.example.com
    VPS_STORAGE_DIR=/var/lib/pixelgenix/media
    VPS_MIN_FREE_MB=1024

Leave VERCEL and ADMIN_GEO_PROXY unset. Optional VPS_CLAMSCAN_PATH=/usr/bin/clamscan requires an installed scanner with current definitions. Cloudinary files do not migrate automatically. The service preflight checks configuration before starting. Keep data and secrets outside the code directory. Copy pixelgenix.service into /etc/systemd/system and run on staging

    systemd-analyze verify /etc/systemd/system/pixelgenix.service
    sudo systemctl daemon-reload
    sudo systemctl enable --now pixelgenix
    sudo systemctl status pixelgenix
    curl -fsS http://127.0.0.1:5000/api/health

## 3. Private proxy and edge

- Replace api.example.com in both templates. Install pixelgenix.conf in /etc/nginx/conf.d under http. Check other enabled sites and remove unused public listeners only after review. Run sudo nginx -t before sudo systemctl reload nginx. Check curl -fsS -H 'Host: api.example.com' http://127.0.0.1:8080/api/health with the actual hostname.
- Use the Cloudflare dashboard to create a remotely managed tunnel to http://127.0.0.1:8080 on this machine with the real API hostname as HTTP Host Header. Alternatively use cloudflared.yml for a locally managed tunnel with a real UUID and protected credentials outside Git. Validate local ingress with cloudflared tunnel --config /etc/cloudflared/config.yml ingress validate. Do not configure both modes. Ensure the public DNS record routes only through the tunnel. Do not create direct origin A or AAAA records.
- Verify the edge certificate, enforce HTTPS and TLS 1.2 or newer. Keep DNS proxying enabled. Bypass caching for /api/* and the verification page. Keep Cloudflare DDoS protections enabled. Review managed WAF rules on staging. Use rate limiting for login and OTP routes according to plan availability. Avoid interactive challenges on API requests, preflights and Razorpay webhooks. Check real client IP forwarding through Cloudflare and Nginx. Never trust CF headers from public listeners. Test shared-network limits and legitimate bot traffic before tightening thresholds.
- Update NEXT_PUBLIC_API_URL to the new HTTPS API origin plus /api, rebuild client, update CSP_REPORT_URL and PG_HEALTH_ORIGIN, and verify signed webhook delivery on the new host. Test admin/student flows, uploads, paid streaming, PDFs and email before taking real data.

## 4. Firewall and go-live

On a fresh dedicated host run python3 firewall-plan.py YOUR_PUBLIC_ADMIN_IP SSH_PORT. This prints a review plan only. Confirm stable source IP, IPv6 rules, SSH port, an independent console and the provider firewall first. Preserve existing legitimate access. Restrict inbound to management only, allow outbound tunnel connectivity and necessary dependencies. Never expose 5000, 8080 or 27017. Do not paste an example IP. Inspect existing UFW and Docker rules and test a new SSH session before closing the original. Run sudo ss -lntp and sudo ufw status verbose.

Monitor disk, backups, TLS expiry, tunnel and service state. Restrict and rotate logs. Test alerts and recovery before handover. If cutover fails, pause writes, revert API and DNS routing, payment webhook and frontend variables to the previous release, then reconcile data before resuming. Restore firewall rules from the provider console if needed. Do not point production traffic at a demo database.
