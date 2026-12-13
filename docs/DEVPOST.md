# DAYZERO (Devpost draft)

Public app at https://dayzero-sim.netlify.app. See [sponsor evidence and verification](SPONSOR_READINESS.md).

## Tagline
Live your first month as a founder before you risk your savings.

## Inspiration
Founders don't fail on the business plan alone. They fail when the business plan meets rent day, a day job, a birthday dinner and a supplier delay in the same week. Spreadsheets model money. Nobody models the month.

## What it does
DAYZERO simulates 30 days of a founder's life, personal and business at once:
- **A world that acts on its own.** Investors, suppliers, customers, a manager, a partner and friends each have their own schedules, priorities and memories.
- **Real constraints.** Each day has 24 hours. Personal and business money sit in separate ledgers, kept in integer cents. Rent, paychecks and supplier balances all come due.
- **Consequences with causes.** A supplier delay leads to late preorders, then complaints, then chargebacks, then a nervous investor, and every link is recorded.
- **Product Lab.** Show the product on camera. DAYZERO separates what is visible from what is claimed and what still needs proof.
- **Boardroom.** Pitch a panel of fictional investors by voice or text. Their decisions are computed from your record, not improvised.
- **Parallel lives.** Change one decision and replay the same world: same seed, same supplier delay, a different life.
- **Debrief.** Blind spots backed by evidence, a one-click experiment for each, and a list of what to validate in real life next.

## How we built it
Next.js 16, React 19 and TypeScript. The deterministic, event-sourced engine owns the simulation state and validates proposed actions before replay. The public app uses server-side Gemini with a shared Netlify Blobs quota guard. We verified hosted venture generation, stakeholder dialogue, action interpretation and product-image analysis. Playwright covers desktop and mobile, including offline fallbacks.

## Sponsor tracks
- **Bilt.** The public demo uses labeled synthetic inputs and shows how explicitly approved housing and living costs affect the active timeline. The local MCP integration implements OAuth with PKCE, per-tool consent, and field review and deletion. Live member reads await authorized access. Bilt Checkout passed mocked contract tests and awaits staging credentials and merchant catalog.
- **Netlify.** The public app uses Netlify Functions for Gemini, atomic Blobs writes for shared quota reservations, and Netlify Forms for pilot feedback. Hosting, inference and quota handling were exercised live. Form delivery remains unverified.
- **Vert.** The cinematic preview, audiovisual Boardroom, accessible text alternatives and same-seed comparison make complex decisions tangible. Desktop and mobile interaction tests cover these paths.
- **String.** Anonymous Search and Fetch were verified locally. The research view retains source URLs and retrieval times. This project has no verified String browser integration.
- **Whop.** The Founder Studio upgrade has a checkout adapter and signature-verified, idempotent entitlement updates. Sandbox checkout and end-to-end entitlement verification are pending.

## Challenges
- Keeping an LLM-driven world from making up numbers. We solved it by making the engine authoritative and the models advisory.
- Making overwork realistic: it buys hours but costs sleep, energy and quality, so it's never a free win.
- Branching timelines that share exogenous randomness, so a comparison is fair.

## Accomplishments
- Emergent causal chains, such as supplier delay → chargebacks, that nobody scripted.
- Integrations that degrade honestly: every fallback is labeled, and none fakes success.

## What we learned
Putting the shipping promise and the founder’s cash runway in the same simulation makes the tradeoff visible. Replaying the same supplier delay also makes it possible to test a different promise while holding outside conditions constant.

## What's next
Live verification with Bilt and Whop sandbox accounts, Bilt Checkout webhooks, and pilots with student founders and real businesses.

## Pilot
DAYZERO has a pilot flow for a founder or organization to bring a decision, compare the consequences, and share feedback with consent. No consultation findings or customer feedback are included in this submission.

## Disclaimer
All characters, investors, customers and judges are fictional. DAYZERO is a simulation, not a prediction or financial advice.
