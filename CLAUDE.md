# DAYZERO — project instructions for Claude sessions

@AGENTS.md

DAYZERO is a founder-life simulator for the NYU EEG/HACK hackathon (hosted at Bilt). Full vision: `DAYZERO_SPEC.md`. What is actually built: `TASKS.md`. Integration truth: `INTEGRATIONS.md`. Design decisions: `ARCHITECTURE.md`.

## Ground rules (non-negotiable)
- The deterministic engine in `src/engine/` is the ONLY source of financial/operational state. LLM output never mutates state directly; it may only *propose* an `Action`, which is validated by `validateAction` and recorded in the decision log.
- State = replay(config, seed, decision log). Never store derived numbers separately from the log. Never fabricate metrics.
- Money is integer cents (`Cents`). Personal and business ledgers are separate; transfers post paired entries sharing a `transferId`.
- Exogenous randomness uses `exo(seed, stream, day)` so parallel timelines see identical external conditions. Founder-dependent randomness uses streams that also key on decision content.
- Every integration must degrade gracefully: no key → clearly labeled fallback, never fake success.
- Label provenance everywhere: `sourced` (with URL + timestamp), `imported` (Bilt), `user`, `assumption`, `synthetic` (fictional demo/simulation).
- Bilt MCP: never call the six write tools (`make_reservation`, `cancel_dining_reservation`, `book_fitness_class`, `cancel_fitness_classes_booking`, `freeze_bilt_card`, `unfreeze_bilt_card`) from code. Enforced by `src/lib/bilt/policy.ts` + test.
- Never commit `.env*` (except `.env.example`), tokens, member data, or private hackathon docs.
- Do not push to a public remote, make purchases, or perform real financial actions without explicit user approval.

## Commands
- `npm run dev` — dev server on :3000
- `npm run dev:bilt` — dev server on :45454 (required for the Bilt OAuth redirect `http://localhost:45454/callback`)
- `npm test` — Vitest unit tests (engine, ledgers, branching, security)
- `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run e2e` — Playwright (desktop + mobile)

## Next.js notes
Next 16.5 — read `node_modules/next/dist/docs/` before using unfamiliar APIs. App Router, route handlers under `src/app/api/**/route.ts`. The simulation UI is client-side (`"use client"`), persisted to localStorage via `src/lib/store.tsx`.

## LLM
`src/lib/llm.ts` supports Gemini and Anthropic. Provider setup and fallback behavior are documented in `INTEGRATIONS.md`.

## Keeping context
Update TASKS.md status and INTEGRATIONS.md whenever something changes. Commit after working milestones.
