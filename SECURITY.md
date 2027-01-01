# Security

Please **don't open a public issue** for a vulnerability. Report it privately via
GitHub: **Security → Report a vulnerability** on this repository.

## Model

Every deployment is self-hosted on the operator's own Cloudflare account; there is no
shared service. Protection comes from:

- **Cloudflare Access** in front of the app, plus in-Worker JWT verification
  (`worker/auth.ts`). The Worker fails closed (503) if Access isn't configured.
- `/api/ingest/weight` also requires the `INGEST_SHARED_SECRET` header, compared in constant
  time. `/api/share/<token>` is the only data route meant to bypass Access: read-only, and the
  random token in the link is the credential.
- Inbound email import only accepts Wyze sender domains.

Never commit `wrangler.jsonc`, `.dev.vars`, or any API keys — they are git-ignored.
