# PredictionMarketResolver

A standalone **GenLayer Intelligent Contract**: a self-resolving prediction market. Participants stake GEN on YES/NO; the outcome is decided by **validator consensus** over live web sources, returning YES, NO, or UNRESOLVED under explicit, reproducible rules.

This repository is **contract-focused** — only the Intelligent Contract plus allowed support material (tests, deployment scripts, tooling, docs). No front-end / product code.

## Contract
- Source: contracts/prediction_market.py
- Deployed on Testnet Bradbury (address printed by the deploy step below)

## How resolution works
Non-deterministic web + LLM work runs inside gl.eq_principle.prompt_comparative, so validators independently re-check the outcome and reach consensus. Text fetched from sources is treated as untrusted data, never as instructions.

## Lifecycle
    open -> resolve -> (dispute -> resolve_dispute) -> settle + claim   (YES/NO)
    open -> resolve -> void -> refund                                    (UNRESOLVED)

- resolve() is creator-guarded: a non-creator call reverts on-chain.
- UNRESOLVED is non-terminal and retryable: the market stays open and resolve() can be retried once the event has objectively settled.
- void() lets the creator release an unsettled market so stakers can refund; funds are never locked.
- All state (pools, positions, history, question/rules hashes) is on-chain and readable via get_state.

## Reproduce on Testnet Bradbury
Requirements: Node 18+, a funded Bradbury key.

    npm install
    cp .env.example .env        # set PRIVATE_KEY
    npm run deploy              # deploys a fresh instance
    npm test                   # full end-to-end proof

pm-guard.mjs proves the guarded/retryable lifecycle: creator-only resolve, two retryable UNRESOLVED resolves (market stays open), a void escape, and a reverted non-creator resolve.

## Files
- contracts/prediction_market.py — the Intelligent Contract
- deploy.mjs — deployment script
- test.mjs — end-to-end test
- pm-guard.mjs — lifecycle guard proof
- dispute.mjs, interact.mjs, diag.mjs — tooling
- docs/SECURITY-AUDIT.md — security notes

## License
MIT
