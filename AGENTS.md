<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## DAYZERO project context

DAYZERO is a 30-day founder-life simulator built for NYU EEG/HACK at Bilt. `DAYZERO_SPEC.md` is the product vision, `TASKS.md` tracks what is built, `INTEGRATIONS.md` tracks live verification and fallbacks, and `ARCHITECTURE.md` records design decisions.

## Ground rules

- `src/engine/` is the sole authority for financial and operational state. Models can propose an `Action`. Validate it with `ActionSchema` and `validateAction` before recording it in the decision log.
- Rebuild state by replaying the config, seed and decision log. Derive every metric from engine state.
- Keep money in integer cents (`Cents`). Maintain separate personal and business ledgers. Post paired transfers sharing a `transferId`.
- Use `exo(seed, stream, day)` for exogenous randomness so parallel timelines face the same conditions. Key founder-dependent randomness on decision content as well.
- Give every integration a clearly labeled fallback. Report success only when verified. Label facts `sourced` (URL and retrieval timestamp), `imported` (Bilt), `user`, `assumption` or `synthetic`.
- Keep Bilt MCP read-only. The six write tools blocked in `src/lib/bilt/policy.ts` must stay blocked across simulation, tests and demos. Keep per-tool member consent and the approved local callback.
- Never commit `.env*` except `.env.example`, tokens, member data or private hackathon documents. Keep credentials server-side. Get explicit user approval before pushing to a public remote, making purchases or performing real financial actions.

## App and verification

- Next.js 16.5 App Router. Server route handlers live under `src/app/api/`. The client simulation is persisted to localStorage through `src/lib/store.tsx`.
- `npm run dev` serves port 3000. `npm run dev:bilt` serves port 45454 for `http://localhost:45454/callback`.
- Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm run e2e` as appropriate. Playwright covers desktop and mobile. Use `npm.cmd` if PowerShell blocks `npm.ps1`.
- `src/lib/llm.ts` selects Gemini or Anthropic on the server. The public Netlify demo uses Gemini. Preserve known-good deploy `6b1ddafe7a02d332545a01a9` and the corresponding local Git tag `dayzero-production-6b1ddafe`. Keep the provider layer, quota guard and deterministic engine frozen during sponsor and visual work. Keep the offline behavior and labels, including deterministic stakeholder replies, rule-based interpretation and manual Product Lab evidence.
- Meter any route that calls an external AI or research provider through `src/lib/provider-guard.ts`. Production must fail closed when the shared quota store is unavailable. Keep private household dialogue and imported Bilt amounts local.
- Update `TASKS.md` and `INTEGRATIONS.md` as implementation or verification changes. Make local milestone commits containing only task files.
