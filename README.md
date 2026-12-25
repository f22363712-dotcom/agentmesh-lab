# AgentMesh Lab

AgentMesh Lab is a browser-based workbench for composing, auditing, running, and diffing **Open Agentic Web** (MVP Profile 0.3) multi-agent networks — with human-in-the-loop consent gating before any irreversible cross-site action executes.

**Live demo:** [https://f22363712-dotcom.github.io/agentmesh-lab/](https://f22363712-dotcom.github.io/agentmesh-lab/)

## Published Endpoints

- App & workbench: `https://f22363712-dotcom.github.io/agentmesh-lab/`
- Manifest: `https://f22363712-dotcom.github.io/agentmesh-lab/agent-manifest.json`
- Network config: `https://f22363712-dotcom.github.io/agentmesh-lab/agentmesh_lab.network.json`
- Links registry: `https://f22363712-dotcom.github.io/agentmesh-lab/links.json`
- Companion peer (`Policy Sentinel`):
  - Manifest: `https://f22363712-dotcom.github.io/agentmesh-lab/peers/policy-sentinel/agent-manifest.json`
  - Network config: `https://f22363712-dotcom.github.io/agentmesh-lab/peers/policy-sentinel/policy_sentinel.network.json`

## What It Does

- **Visual DAG Composer**: Inspect and wire Open Agentic Web agents, peer sites, and explicit `sly_data` allowlist edges on an interactive React Flow canvas (responsive horizontal desktop and vertical mobile layouts).
- **Live Conformance Auditor**: Fetch and audit any public HTTPS `agent-manifest.json` and its declared network JSON for MVP Profile 0.3 rules (`S1–S2`, `M1–M5`, `L1`, `N1–N12`, `F1`), CORS status, secret leaks, and fetch latency.
- **Consent-Gated Execution**: Zero-key showcase mode works out of the box. Connect your own OpenAI-compatible API key (stored locally in the browser and sent only to your selected provider endpoint) to run the live tool-calling loop. Any irreversible action (`dispatch_peer_workflow`) opens an explicit confirmation dialog showing allowed fields and redacted/blocked fields before anything is dispatched.
- **Trace Diff & Regression View**: Records up to 25 run snapshots locally with status transitions, latency deltas, and fixed-width line diffs between any two runs.
- **Bundle Exporter**: Compiles the current topology into a self-audited ZIP bundle (`agent-manifest.json`, network JSON, and `links.json`) ready for static hosting.

## Architecture

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, `@xyflow/react`, `lucide-react`, `jszip`
- **Static agent artifacts (`public/`)**:
  - `agent-manifest.json`, `agentmesh_lab.network.json`, `links.json`
  - `site-actions.js` — runnable browser action module wired to live app state
  - `bridge/` — read-only cross-origin Action Bridge (`action-bridge.html`, `agent-manifest.json`, `bridge-actions.js`)
  - `peers/policy-sentinel/` — standalone read-only compliance reviewer peer sub-site
- **Core modules (`src/core/` & `src/runtime/`)**:
  - `manifestAuditor.ts` — manifest, network, link, secret, and SSRF validation
  - `consentGate.ts` — deny-by-default payload scrubber, async confirmation queue, and decision ledger
  - `secretGuard.ts` — API key and bearer token detection/redaction
  - `traceDiff.ts` — LCS line diff and resilient local run storage
  - `bundleExporter.ts` — spec-compliant ZIP export with live self-check
  - `agentRuntime.ts` — zero-key showcase flow and OpenAI-compatible BYOK tool-calling runtime

## Local Quickstart

Requirements: Node.js 22+ and pnpm 11+.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Run tests and production build:

```bash
pnpm test -- --run
pnpm build
```

## Conformance

Evaluated against the official Open Agentic Web conformance checker (`check_site.mjs`):

- **Live HTTPS main site** (`--scripted-only`, via GitHub Actions public runner): `PASS` — **27 PASS / 0 WARN / 0 FAIL / 0 REVIEW / 1 INFO** (`P2` `--scripted-only`; `S2` HTTPS is `PASS`)
- **Live HTTPS companion peer** (`peers/policy-sentinel/`, `--files-only`): **22 PASS / 0 WARN / 0 FAIL / 0 REVIEW / 0 INFO** (files meet Stage 1 criteria; page check intentionally skipped because `policy-sentinel` is a static peer sub-site)
- **Local build check** (`--local-site --scripted-only`): `PASS` — 26 PASS, 1 WARN (`S2` loopback HTTP), 0 FAIL, 0 REVIEW, 1 INFO (`P2` `--scripted-only`)

## Security Notes

- API keys entered in the workbench are never committed, bundled, or sent to any server other than the selected provider endpoint.
- Outbound peer dispatches use a closed allowlist (`peer_policy.mode: "closed"`), scrub undeclared fields and secret patterns, and require explicit confirmation via the consent dialog.
- Static deployment: no backend server or database required.
