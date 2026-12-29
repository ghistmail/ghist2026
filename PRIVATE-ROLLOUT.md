# Private inbox cutover

Do not merge independently of the Worker release. Render alone cannot provision the Cloudflare binding.

1. Check the deployed Worker configuration, routes, migrations and quotas against wrangler.private.toml. Preserve unrelated settings. Configure creation rate limits and usage alerts. Test a separate staging Worker and frontend with disposable test mail. Check all three domains, refresh, recovery, expiry, deletion and delivery of typical HTML mail. This version rejects decoded records over 110,000 bytes. Check this limit before release.
2. Announce the transition. Stop legacy creation in a preliminary maintenance release and wait 24 hours for outstanding sessions. Old clients create addresses locally, so notify open tabs to refresh. Do not import address-only mail or exchange legacy links for private keys.
3. During maintenance deploy the Worker with the PRIVATE_INBOX SQLite Durable Object migration, verify routing, then deploy the matching frontend. Disable legacy recovery registration at the edge. Allow legacy KV and Redis records to age out. Check that analytics never records recovery fragments or authorization headers.
4. Reopen after smoke tests. On errors pause creation, preserve private objects and roll forward. Do not restore public access to private mail.

Local check: install Miniflare 3 as a temporary development dependency and run node script/private-check.cjs from the repository root.
