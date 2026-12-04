# Host an agent app

Choose a host that can run your app's runtime, serve a stable HTTPS origin, keep signing keys private, and restore OAuth sessions after a restart. An existing app host with a managed database and secret store can do this. Cloudflare is one worked example. User records still live on the user's atproto PDS or in the intended Space; the app host keeps the operational state needed to serve requests.

## Give this to your agent

> Help me deploy this app. Read its runtime, OAuth metadata, storage adapter, and deployment config. Use my existing host if it meets the requirements, or walk me through the Cloudflare path below. Confirm the account, staging and production origins, expected billable resources, and which environment I want you to deploy. Reuse existing resources and give me the previous release and rollback path. Run the checks yourself and tell me which ones passed on the final hostname.

## How Tabhoard maps to Cloudflare

| Need | Tabhoard's release configuration | What to carry to another host |
| --- | --- | --- |
| Public website and MCP endpoint | A Worker routes HTTPS requests to the Node app in a Container. | Run the HTTP service behind TLS. Forward the MCP transport and OAuth discovery routes as well as the website. |
| State across releases | A private SQLite-backed Durable Object stores OAuth registrations, codes, grants and PDS sessions. It consumes a single-use credential in one database operation. | Use persistent storage with atomic consumption and expiry. Keep it through app restarts and deploys. |
| Stable OAuth identity | The app uses its canonical origin and a confidential-client signing key stored as a Worker secret. It exposes the public verification key. | Persist the signing key in the host's secret manager. Configure issuer, client metadata and callbacks for the same origin. |

The [Tabhoard source](https://github.com/brittanyellich/tabhoard) includes the app. Its hosting handoff describes a release being prepared; use the deployment revision containing `wrangler.jsonc`, `Dockerfile`, and `cloudflare/worker.js` together. The [grant walkthrough](public-saves.md#what-the-user-authorizes) explains which state needs to survive.

## Run the Cloudflare deployment

1. **Select the target.** Use a Cloudflare account with Containers enabled, a running Docker engine, and a compatible Wrangler CLI. Run `wrangler whoami` and compare the account with the deployment target. Inspect the configuration for Worker name, container class and image, Durable Object bindings, secret names and `APP_ORIGIN`. Give staging its own names, state and secrets. Enable any paid service only within the agreed deployment scope. [Cloudflare Containers setup](https://developers.cloudflare.com/containers/get-started/)
2. **Build and rehearse.** From the Tabhoard checkout run `npm ci`, `npm test`, and `npm run check`. With the target config selected, run `wrangler deploy --dry-run` to check packaging. For a named environment, use the same `--env` on each Wrangler command and declare its bindings explicitly. A successful build still needs a live routing and grant check.
3. **Provision and deploy.** Supply a stable `ATPROTO_SIGNING_JWK` through the target's managed secrets, for example with `wrangler secret put ATPROTO_SIGNING_JWK` using private input. Avoid placing its value in chat, logs or Git. Deploy the reviewed config with `wrangler deploy` and record the release identifier. Establish the staging origin before connecting a test client. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
4. **Attach the production hostname.** Use an active Cloudflare zone and configure the Worker's custom domain. Check existing DNS records and routing before cutover. If moving the entire zone, preserve its records and coordinate DNSSEC with the registrar. Set the final HTTPS origin and complete fresh consent there; a staging grant belongs to the staging identity. [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

## Verify what a user experiences

For Tabhoard, check `/health` for HTTP 204, load the landing page signed out, and inspect `/oauth-client-metadata.json` and its public JWKS URL on the final origin. Connect a fresh MCP client to `/mcp` and follow its authorization challenge. With a disposable account, perform an authorized save and read the returned record from the intended PDS. Open the public hoard signed out.

Restart the app process while keeping its durable storage. Use the **original** client connection after access-token expiry, verify refresh and readback, then test disconnection. For a website with individual sign-in, check the original browser cookie separately. Record the origin, deployed revision, and which checks ran against fixtures or the live issuer. [Connection lifetimes](mcp.md#choose-oauth-session-lifetimes)

If the new release fails, restore the last compatible Worker and container image and repeat the health, discovery and session checks. Preserve durable storage and signing keys. Verify storage compatibility before rolling code back across a schema change.
