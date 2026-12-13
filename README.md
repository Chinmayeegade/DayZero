# DAYZERO

**Live your first month as a founder before you risk your savings.**

DAYZERO is a founder-life simulator built for NYU EEG/HACK (hosted at Bilt). You describe a business and your real life — job or classes, rent, savings, the people who expect you places — and DAYZERO plays out 30 days. Investors, suppliers, customers, your manager, your partner and your friends act on their own schedules. Every dollar sits in a personal or business ledger, every hour comes out of a 24-hour day, and every outcome traces back to causes.

Then you change one decision and replay the same world to see a parallel life.

> Simulation, not prophecy. All characters are fictional. Simulated customers are not market validation, and mock judging is not hackathon scoring.

## Quick start

```bash
npm install
npm run dev            # http://localhost:3000
```

Open `/demo` for Tidewell or Handoff, or describe your own business at `/start`. Dictate, attach a prototype image or PDF, and review the operating assumptions before Day 1.

The app has an offline path for world drafts, stakeholder replies, action interpretation, and manual product evidence. In the Boardroom or a stakeholder call, the browser provides voice and camera controls. Shared camera and screen frames go to the model only when you send a turn with them or ask for analysis.

### Optional credentials

Copy `.env.example` to `.env.local` and fill in only what you have:

| Variable(s) | Enables |
|---|---|
| `GEMINI_API_KEY` | AI-voiced agents, natural-language interpretation, Product Lab vision, and extraction from String sources. Defaults to `gemini-3.5-flash-lite`. Override with `DAYZERO_GEMINI_MODEL`. |
| `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` | The same AI features via the Anthropic SDK. Defaults to `claude-opus-5-5`. Override with `DAYZERO_MODEL`. |
| `STRING_API_KEY` | Sourced market research during onboarding |
| `BILT_CHECKOUT_CLIENT_ID` / `_SECRET` + catalog | Launch-plan checkout on Bilt staging |
| `WHOP_API_KEY`, `WHOP_PREMIUM_PLAN_ID`, `WHOP_WEBHOOK_SECRET` | Founder Studio upgrade on `/pricing` |

To use the live Bilt member connection, run `npm run dev:bilt` and open `http://localhost:45454`. Bilt has approved only the redirect `http://localhost:45454/callback`.

For local Gemini use, create a key in a [Google AI Studio](https://aistudio.google.com/api-keys) project on the free tier and put it in `.env.local` as `GEMINI_API_KEY`. You can set `DAYZERO_LLM_PROVIDER=gemini` or `anthropic` to pin a provider. With no explicit selection, DAYZERO prefers Gemini when its key is configured, then Anthropic. `DAYZERO_LLM=off` forces offline mode and is set on the public Netlify demo.

Hosted AI and research also require the shared quota guard. See [INTEGRATIONS.md](INTEGRATIONS.md) for the server-only settings. Personal stakeholder conversations and reviewed Bilt amounts stay local.

## Commands

| | |
|---|---|
| `npm run dev` / `npm run dev:bilt` | Dev server on :3000 / :45454 |
| `npm test` | Vitest for the engine, ledgers, branching, security and AI adapters |
| `npm run e2e` | Playwright, desktop + mobile |
| `npm run typecheck`, `npm run lint`, `npm run build` | |

On Windows, run Vitest from PowerShell in the repo root. Running it from Git Bash with a lowercase drive letter loads two copies of the module.

## Map

- `src/engine/`: deterministic, event-sourced simulation. It is the only source of state. See [ARCHITECTURE.md](ARCHITECTURE.md).
- `src/components/views/`: the workspace sections (Today, Inbox, Calendar, Business, Personal life, Product Lab, Boardroom, Parallel lives, Market, Bilt Life Context, Debrief, Launch plan).
- `src/app/api/`: server routes for the LLM, String, Bilt OAuth/MCP, Bilt Checkout and Whop.
- [INTEGRATIONS.md](INTEGRATIONS.md): what each sponsor integration does and what has actually been tested.
- [TASKS.md](TASKS.md): build status and known limitations.
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md), [docs/DEVPOST.md](docs/DEVPOST.md): presentation materials.
- [DAYZERO_SPEC.md](DAYZERO_SPEC.md): the full product specification.

## Responsible use

DAYZERO models trade-offs such as sleep loss and financial strain so you can see them coming. Please don't reproduce them in real life. Bilt data is read only with per-tool consent, can be reviewed before use, and can be deleted at any time. DAYZERO never calls tools that change a Bilt account.
