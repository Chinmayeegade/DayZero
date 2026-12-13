# Architecture

## Core principle: the engine is the only source of truth

```
SimConfig (seed, founder, business, assumptions)
      +  Decision log (validated Actions, incl. end_day)
      =  replay()  →  SimState
```

- **No stored derived numbers.** A timeline is a config plus an ordered decision log. State is always rebuilt with `replay()` (`src/engine/simulation.ts`), with memoized snapshots keyed by config, seed and a hash of the decision ids.
- **The LLM never mutates state.** It can voice a stakeholder or propose an `Action`. Every action passes through `ActionSchema` (Zod) and `validateAction()` before it enters the log. Investor positions come from the deterministic `evaluateInvestor()`, and the LLM is told that verdict is binding.
- **Money is integer cents.** Personal and business ledgers are separate. Transfers post paired entries that share a `transferId`. `ledgerIntegrity()` is tested.

## Randomness

`exo(seed, stream, ...keys)` in `rng.ts` is a stateless hash. Exogenous conditions (supplier disruption day, competitor price cut, outage, lead arrivals) are keyed only by seed, stream and day, so every parallel timeline faces the same world. Founder-dependent randomness also keys on decision content.

## Day loop (`tick.ts`)

`beginDay`: world opportunities → `planDay` (routine, job/classes, commitments, flexible work fill by work mode) → morning notices.
`endDay`: attendance and conflict resolution (soft blocks yield; otherwise priority wins and the loser is logged with a cause) → meetings (pitch → `runPitch`, demos, interviews) → productivity and build → sales and demand → operations (supplier lots, fulfillment, late orders → complaints → chargebacks) → personal finance (paychecks, rent, debt, overdraft) → world moves (competitor, investor concern, relationship strain, manager) → energy and sleep → `DayRecord`.

Every `SimEvent` carries `causes[]`, so chains like *preorders → supplier delay → late orders → chargebacks* are explicit and shown in the Debrief and Parallel lives.

## Open-ended worlds

`/api/venture` transforms a founder description and optional submitted evidence into a bounded, strictly validated `Venture` definition. A deterministic local builder can supply editable assumptions offline. The saved definition configures a primary revenue mechanic, opening costs, lead generation, delivery capacity, independent fictional stakeholders, work blocks, a milestone and an exogenous challenge. Replay consumes the saved definition without calling the model. The original demos still use their dedicated seeds.

Reviewed Bilt totals enter the replay as a validated founder decision. Future rent, living and debt postings use those values while earlier entries and other branches retain their own history.

## Time

The day is 1,440 minutes. Sleep is what is left after waking blocks. Work modes (`sustainable`, `push`, `crunch`) cap flexible work and push bedtime later. Short sleep lowers energy, and low energy causes fatigue bugs and lower productivity, so overwork is never a free win.

## Agents

`buildAgentContext()` gives each stakeholder only what they could know. Investors see business metrics, not personal savings. A supplier sees only its own orders. The manager sees job facts. Product images are stripped from profiles. Offline replies (`agents/offline.ts`) are deterministic and question unsupported numeric claims. With credentials, `/api/agent` uses the same context and a grounded system prompt.

The server-only `src/lib/llm.ts` accepts text and image parts across Gemini and Anthropic. Dialogue, proposed actions, product evidence and extraction from String sources share this layer. The routes retain their existing validation and output contracts. See [INTEGRATIONS.md](INTEGRATIONS.md) for configuration and live verification status.

Meeting previews use browser camera and screen sharing. A founder can attach a single captured frame to a turn and inspect it into a versioned Product Lab record. Room participants receive their own history and the public turns spoken in that room. A separate evidence-backed evaluation cites founder answers, visible observations and actual events.

## Parallel lives

`branch(sim, timelineId, forkIndex, label, { replaceWith?, replayRest? })` copies the log up to the fork, optionally substitutes or removes one decision, and optionally re-validates the remaining decisions against the alternate world. Decisions that no longer apply are skipped and reported. Original timelines are never modified.

## Analysis

`analysis.ts` provides blind spots (each with event evidence and an optional one-click experiment branch), timeline summaries, divergence between event logs, evidence-based mock judging, and the debrief.

## Client

Next.js 16 App Router. The simulation UI is a client component tree (`/sim`) persisted to localStorage (`src/lib/store.tsx`). Server route handlers hold every secret. `cacheComponents` is on, so per-request routes call `connection()`.

## Integrations

See [INTEGRATIONS.md](INTEGRATIONS.md). Each one degrades to a clearly labeled fallback and never fakes success.
