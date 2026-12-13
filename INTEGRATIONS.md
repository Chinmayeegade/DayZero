# Integrations: status and truth

Status key: **Tested live** = exercised against the real service. **Built, untested live** = implemented to the docs and covered by unit tests, but never run against the service because no credentials were available. **Fallback** = what users see without credentials.

The Netlify release is public. Gemini works in production. Anonymous String research passed locally. Bilt, Whop, Anthropic and authenticated String still need external access.

| Integration | Code | Status | Fallback (verified in e2e) |
|---|---|---|---|
| Gemini | `src/lib/llm.ts`, dialogue, interpretation, vision, world generation, debrief reflection and String extraction | **Verified live on Netlify** for dialogue, vision, interpretation and venture generation. | Deterministic agents and world drafts, rule-based NL, manual product evidence, and the engine-computed debrief. |
| Anthropic (Claude) | `src/lib/llm.ts`, `/api/agent`, `/api/interpret`, `/api/vision` | Built, untested live | Deterministic offline agents, rule-based NL parsing, manual product description. All labeled. |
| String (usestring.ai) | `/api/research` | Live anonymous preview verified locally. Authenticated testing is pending. | Competitors are user-entered or labeled assumptions when no usable sources are available. |
| Bilt Member MCP (OAuth 2.1 + PKCE) | `src/lib/bilt/*`, `/api/bilt/*`, `/callback` | Built, untested live | Labeled synthetic context. Live connect is offered only on `localhost:45454`. |
| Bilt Checkout (staging) | `src/lib/bilt/checkout.ts`, `/api/checkout/*` | Built, untested live | "Checkout not configured". No invented items. |
| Whop | `src/lib/whop.ts`, `/api/whop/*`, `/pricing` | Built, untested live | "Whop isn't configured". Nothing is gated. |
| Netlify | `netlify.toml`, `public/__forms.html` | **Deployed and tested live:** https://dayzero-sim.netlify.app (desktop + mobile e2e). Form submission not exercised. | `/pilot` offers a JSON download when form collection is unavailable. |
| Vert | Landing, Boardroom, Product Lab, daily experiences and Parallel Lives | UI/UX track. No API integration. | |
| Peri | `/pilot` | Pilot experience is ready. The user will conduct the real consultation. | Consent-based JSON download when form collection is unavailable. |

## AI providers

- The shared server-side layer selects `gemini` or `anthropic` via `DAYZERO_LLM_PROVIDER`. When unset, it prefers the Gemini key and otherwise keeps legacy Anthropic credential selection. Provider errors follow the feature's existing fallback and never switch providers mid-request.
- **Gemini** uses `gemini-3.5-flash-lite` through the Gemini Developer API. Set `GEMINI_API_KEY` on the server and optionally override `DAYZERO_GEMINI_MODEL`. Use a free-tier Google AI Studio project for free usage, subject to its quota. Gemini can receive conversation context, simulation values and product images. Use fictional or non-sensitive inputs on the free tier because Google may use submitted content to improve its products. [Google AI Studio pricing and data use](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)
- **Anthropic** uses `claude-opus-5-5` (`DAYZERO_MODEL` overrides it). The existing SDK adapter retains model effort, server-side fallback for supported models, and handling for `stop_reason: "refusal"`. Set `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` on the server.
- `DAYZERO_LLM=off` disables both providers regardless of credentials. The public demo currently enables Gemini.
- Provider routes bound request sizes and share a signed session cap, a network cap, and deployment limits. Development counts locally. Production fails closed unless `DAYZERO_AI_GUARD=netlify` and a server-only `DAYZERO_AI_SESSION_SECRET` of at least 32 bytes are set. Netlify Blobs claims each request atomically. Defaults are 100 units/day, 20/minute, 30/session/day and 12/network/minute. Research reserves two units. Set limits at or below the provider project quota. [Netlify Blobs conditional writes](https://docs.netlify.com/build/data-and-storage/netlify-blobs/#set)
- Amounts imported from Bilt stay in local simulation calculations. Personal dialogue uses local agents, and AI interpretation receives an allowlisted digest without personal balances.

## String

- Add `STRING_API_KEY` to ignored `.env.local` and restart the server. Development also offers an explicit anonymous preview with one search and one fetch. The preview verified structured search and a Markdown fetch against String. Keep public research results disabled until String grants permission to redistribute results or the sponsor agreement explicitly covers that use. [String authentication and anonymous limits](https://docs.usestring.ai/get-started/authentication) · [String terms, sections 4–5](https://usestring.ai/terms)
- Retrieved pages are untrusted data. Price extraction keeps only prices present in the cited retrieved text. Sourced market prices feed demand assumptions and stakeholders receive labeled observations.

## Public market discovery

- Market Intelligence accepts a short public category or product keyword. The server queries Wikidata's public API for catalog candidates and retrieves titles, descriptions, listed sites, inception, headquarters, and founders when available. Catalog coverage varies by business and geography. Missing pricing, funding, and other comparable data remain undisclosed or insufficient. [Wikidata data access](https://www.wikidata.org/wiki/Help:Data_access)
- Requests share the existing provider quota and have a nine-second retrieval budget. Each server instance keeps a bounded one-hour cache and may return a clearly labeled older result after a failed refresh. The search sends only the entered public term. It receives no Bilt or founder profile data.
- Approval records the selected sources and retrieval time as a timeline decision. Market Intelligence, business conversations, and the debrief can reference that record. Refreshing search leaves the approved snapshot intact. Applying a snapshot leaves both ledgers and simulation assumptions intact. The founder can explicitly test a different price or business decision using the engine's existing actions.

## Bilt Member MCP

- The redirect URI is restricted to `http://localhost:45454/callback`, the only approved one. No deployed redirect was invented.
- PKCE S256, single-use state with a 10-minute expiry, constant-time comparison. Tokens are held server-side in an in-memory session behind an HttpOnly SameSite=Lax cookie. Refresh is handled. Rate limit is 50 calls/min per session (under Bilt's 60).
- **The six write tools are hard-blocked** (`policy.ts`), along with any tool whose name looks mutating or that is annotated destructive. A unit test scans the source to confirm no other file names a write tool.
- `isError`, `success:false` and `ACCESS_NOT_ENABLED` are all treated as failures. An account without access is never retried.
- Each tool call needs member consent. Imported fields start excluded and must be included one by one. They are stored only in the browser and can be deleted. Disconnecting discards server tokens. Logs pass through `redact()`.
- A member can explicitly map reviewed fields to monthly simulation totals and confirm them. A validated decision keeps only those totals and applies them prospectively to that timeline's housing, living and debt postings. Unmapped fields stay outside the engine.
- Connecting Bilt to Claude Code is separate from this app-side integration and does not enable it.

## Bilt Checkout (staging)

- Client-credentials token and browser-hosted checkout against staging hosts. A retry of the same cart reuses its idempotency key. [Bilt Checkout SDK contract](https://developers.bilt.com/docs/specs/checkout-sdk.yml)
- **The catalog must come from the organizers or merchant**, via `BILT_CHECKOUT_CATALOG_JSON` or a file in `./private/` (gitignored). Prices always come from the server catalog, never from the client.
- On return, the session status is fetched server-side. Success is shown only if Bilt reports `COMPLETED`.
- Webhook verification (Standard Webhooks, Ed25519) is not implemented yet.

## Whop

- `POST /checkout_configurations` uses `plan_id` and returns `purchase_url`. Set `WHOP_ENVIRONMENT=sandbox` for a rehearsal. [Whop checkout configuration](https://docs.whop.com/api-reference/legacy/checkout-configurations/create-checkout-configuration) · [Whop sandbox](https://docs.whop.com/developer/guides/sandbox)
- Webhooks use Standard Webhooks HMAC-SHA256 with a 5-minute tolerance, timing-safe comparison and idempotency by `webhook-id`. Entitlement turns on only from a verified webhook.
- `DAYZERO_WHOP_STORE=netlify` uses the existing site's Netlify Blobs. Entitlements and recent verified receipt hashes update atomically with conditional writes. The local fallback is in memory. The durable path still needs a hosted sandbox test with real Whop credentials. [Netlify Blobs conditional writes](https://docs.netlify.com/build/data-and-storage/netlify-blobs/#set)

## Netlify

- **Live:** https://dayzero-sim.netlify.app (project `dayzero-sim`). Deployed with `netlify deploy --prod` from a clean clone of the repo, so local `.env.local` is never uploaded.
- **Hosted Gemini:** Use a key from the confirmed Google AI Studio Free Tier project and select `DAYZERO_LLM_PROVIDER=gemini`. Store the key and signing secret through Netlify Secrets Controller for production and exclude post-processing. Netlify Free does not support a Functions-only scope. Keep `DAYZERO_LLM=off` until the runtime configuration is ready and set guard limits below the Google project's quotas. Environment changes take a new deploy. [Google billing verification](https://aistudio.google.com/docs/billing#verify-billing) · [Netlify Functions environment variables](https://docs.netlify.com/build/functions/environment-variables/)
- **Quota store:** The existing Netlify Free site passed a live Blobs strong-read and conditional-write check. The guard shares the same deployment-wide counter across instances. This uses the existing Netlify Free allowance and needs no second provider. [Netlify Blobs conditional writes](https://docs.netlify.com/build/data-and-storage/netlify-blobs/#set)
- **Inference deadlines:** Hosted body reads have a 3-second budget. Quota claims have up to 4 seconds within a 22-second provider deadline. Blobs receives an explicit abort signal so Next.js skips response deduplication, which can stall cancellation on a missing record. Netlify function logs and `Server-Timing` report phase durations without request content.
- **Visitor access:** the team default put the site behind Netlify login. It was switched off for this site only, so the demo needs no account.
- **Free-tier badge:** Netlify pins a "Powered by Netlify" badge bottom-right that can't be hidden on the free plan. The mobile nav, menus, toasts and guide leave a 64px strip clear for it.

- Next.js 16 deploys zero-config through Netlify's OpenNext adapter. `netlify.toml` pins the build command.
- Pilot feedback uses Netlify Forms: a static definition in `public/__forms.html` that the `/pilot` page POSTs to.
- Secrets go in Netlify environment variables. The public deploy runs with no sponsor credentials and shows the fallbacks above.
