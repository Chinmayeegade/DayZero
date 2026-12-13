# Tasks and status

Last updated 2026-12-12.

## Done and verified (tests or e2e)

- [x] Deterministic event-sourced engine: ledgers in cents, transfers, 24-hour time budget, scheduling and conflicts, inventory, orders, refunds, funding and dilution, causal chains, exogenous RNG, 30-day end (32 engine tests)
- [x] Branching and parallel lives with shared exogenous conditions and skipped-decision reporting
- [x] Stakeholder memory isolation; offline agents that challenge unsupported claims
- [x] Natural-language → validated actions (rules first, LLM when configured)
- [x] Blind spots with evidence and one-click experiments; mock judging; debrief with Markdown/JSON export
- [x] Workspace UI: Today, Inbox, Calendar, Business, Personal life, Product Lab, Boardroom, Parallel lives, Market, Bilt Life Context, Debrief, Launch plan; mobile nav
- [x] Guided demos: consumer (Tidewell) and tech (Handoff)
- [x] Landing, conversational onboarding, `/demo`, `/pricing`, `/pilot`
- [x] Security tests: Bilt write-tool isolation, OAuth state/PKCE/redirect, rate limit, redaction, Whop signature and idempotency, checkout validation, secret hygiene (15 tests)
- [x] Playwright e2e on desktop and mobile, including onboarding, media permissions, judging, Bilt consent, branching and offline fallbacks
- [x] Final regression passed 72 unit tests, 16 offline Playwright tests, typecheck, ESLint and the production build. Production smoke verified the offline guard and checked browser assets for configured provider secrets.
- [x] Fixed first-run hosted Blobs quota claims and added deadlines for body, quota and provider waits. Netlify deploy `6b1ddafe7a02d332545a01a9` returned live Gemini results for venture generation, interpretation, stakeholder dialogue and vision.
- [x] Captured production desktop and mobile screens and rehearsed the Bilt synthetic cost change and 24-day preorder comparison on both. Updated the [three-minute demo](docs/DEMO_SCRIPT.md) and [sponsor evidence](docs/SPONSOR_READINESS.md). The known-good Netlify deploy remains published.
- [x] Added the 15-chapter homepage tour, entrepreneurship-first Company Briefing, local fictional portraits, role-specific meetings, explicit frame selection, version comparison, and separate business/personal runway. The tour uses build-time replay and makes no live provider calls.
- [x] Added quota-protected Wikidata discovery and dated, selective approval for timeline discussions and debrief. Verified distinct live stock, subscription, and service worlds and genuine catalog candidates. Numeric market benchmarks require compatible published data and remain unavailable in this catalog workflow.
- [x] Released the verified competition build on Netlify as deploy `6b1e22dd02bfe30016b79ca1`. Hosted action interpretation and Wikidata discovery returned 200 in the public browser. The previous known-good deploy `6b1ddafe7a02d332545a01a9` remains the rollback point.
- [ ] Run live Bilt member Read after account consent, staged Checkout after merchant access, and authenticated String and Whop after credentials and permission. Record the final competition video only after the founder concept and approval arrive. See [recording workflow](docs/RECORDING_WORKFLOW.md).
- [x] Server-side Gemini and Anthropic selection for stakeholder dialogue, action interpretation, vision and String extraction. Mocked tests cover both adapters and the offline switch.
- [x] Gemini 3.5 Flash-Lite verified live for stakeholder dialogue, image analysis, action interpretation and five business-specific world drafts (bakery, robotics, fashion, AI software, bookstore/café).
- [x] Final live rehearsal used a fictional rehabilitation exoskeleton venture. It verified AI world generation, a two-turn investor exchange, mock judging and assessment, product vision, a 949995-cent price action and a debrief with actual event citations.
- [x] Open-ended onboarding with dictation, camera and screen frames, images, text briefs, PDF decks and website references. Strict scenario validation and a labeled offline draft.
- [x] Cinematic landing preview, turn-based investor and judging rooms, media capture in calls, evidence-backed judging, daily situation navigation and spoken briefings.
- [x] Reviewed Bilt housing and living totals affect future ledger entries on the active timeline. Raw imported fields remain browser-only.
- [x] Private household dialogue, debrief reserve estimates and rendered housing totals use replayed costs. Household dialogue stays local.
- [x] Shared provider quotas, signed session limits, network and deployment caps, and bounded request parsing. Hosted inference fails closed without the guard.
- [x] String local anonymous search verified with five timestamped sources. Validated market prices and notes feed world and agent context.
- [x] Bilt Checkout verified against the published staging contract with mocked transport, organizer pricing and idempotent retries.
- [x] Optional Netlify Blobs storage for verified Whop entitlements and webhook receipts. Conditional writes are covered by an automated test.

## Needs credentials or user action

- [ ] Anthropic: optional future live verification with `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` when service access is available
- [ ] Add `STRING_API_KEY` for authenticated String verification. Live anonymous preview is verified.
- [ ] Bilt MCP: `npm run dev:bilt`, connect through the browser consent flow, and test read tools live
- [ ] Bilt Checkout staging credentials plus the organizer merchant catalog, then a test purchase with the staging card
- [ ] Whop sandbox keys, plan and webhook secret, then confirm `plan_id` vs `variant_id`
- [x] Netlify deploy: https://dayzero-sim.netlify.app, verified with live e2e on desktop and mobile (both demos, all 12 sections)
- [ ] Confirm Netlify access and request explicit user approval before replacing production. Keep public AI off until hosted quota and secrets are verified.
- [x] Vert is a UI/UX submission. No integration is required.
- [ ] Peri consultation is conducted by the user with a real business or student organization. Pilot form and local export are ready. Verify hosted submission after access and approval.

## Product work still open

- [ ] Verify the Netlify Blobs-backed Whop path with a sandbox account and hosted webhook. Bilt OAuth remains scoped to the approved local development server. Verify Bilt Checkout webhooks and broaden the Whop premium feature set beyond branching.
- [ ] Verify physical camera, microphone and native screen permission pickers on target devices. The browser suite uses simulated media streams and permission errors. Website links provide context and can be demonstrated through screen sharing. Video analysis uses captured frames and voice uses browser turn-taking.
- [ ] Deepen service and freelance modeling and complete the Devpost draft with verified live and pilot details.

## Known limitations

- Custom ventures use one primary revenue mechanism. Specialized concerns such as regulatory approval and multi-sided settlement are approximated and disclosed at review.
- The economic, relationship and energy models are simple and fictional. Results are directional, not predictive.
- Simulations live in localStorage. Large product images can hit browser quota; the user is warned.
- Voice input depends on the browser's Web Speech API (Chrome or Edge). Text always works.
