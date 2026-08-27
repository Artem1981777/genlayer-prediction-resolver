# PredictionMarketResolver

A standalone **GenLayer Intelligent Contract**: a self-resolving prediction market with an **enforceable liveness path**. Participants stake GEN on YES/NO; the outcome is decided by **validator consensus** over live web sources, returning YES, NO, or UNRESOLVED under explicit, reproducible rules. Funded users can always reach settlement or a full refund after on-chain deadlines **without relying on the creator**.

This repository is **contract-focused** — only the Intelligent Contract plus allowed support material (tests, deployment scripts, tooling, docs). No front-end / product code.

## Contract
- Source: contracts/prediction_market.py (v0.4.0)
- Deployed on Testnet Bradbury (address printed by the deploy step below)

## How resolution works
Non-deterministic web + LLM work runs inside gl.eq_principle.prompt_comparative, so validators independently re-check the outcome and reach consensus. Text fetched from sources is treated as untrusted data, never as instructions.

## Lifecycle

    open -> resolve -> settle + claim                          (YES/NO)
    open -> resolve -> dispute -> resolve_dispute -> settle    (disputed)
    open -> no resolve before deadline -> finalize -> refund   (timeout)
    open -> resolve -> void -> refund                          (UNRESOLVED)

## Enforceable liveness (v0.4.0)
No participant funds can be trapped by an absent or uncooperative creator.

- **On-chain deadlines:** resolve_deadline, dispute_deadline, dispute_resolve_deadline are stored on-chain and enforced by the contract.
- **Refundable dispute bond:** any account can enter the disputed state by posting the bond; the bond is returned on honest outcomes.
- **Permissionless terminal actions:** finalize(), refund() and claim() have no creator/owner gate — guarded only by deadline checks, so anyone can drive a market to its terminal state once the relevant deadline passes.
- Creator-only actions remain limited to resolve(), resolve_dispute(), settle() and void().

## Proven terminal paths (Testnet Bradbury)
All transactions returned FINISHED_WITH_RETURN.

| Path | Terminal state | Contract |
| --- | --- | --- |
| OPEN, no resolution before deadline | refunded (payout == stake) | 0x7a1BE20FaEB2476B48856bD9B35d549C101cd1e2 |
| RESOLVED | settled (YES) + winner claim | 0xC17ea85Fce17e3266a356920D1810157eeC9EBc5 |
| DISPUTED | refunded, bond returned via permissionless finalize | 0xdD68687703bf29912cA60DBaDE5Cbbc503A64010 |

Reproduce with: node --env-file=.env liveness.mjs <open|resolved|disputed>

## Reproduce on Testnet Bradbury
Requirements: Node 18+, a funded Bradbury key.

    npm install
    cp .env.example .env        # set PRIVATE_KEY
    npm run deploy              # deploys a fresh instance
    npm test                   # full end-to-end proof
    node --env-file=.env liveness.mjs disputed   # prove the liveness path

pm-guard.mjs proves the guarded/retryable lifecycle; liveness.mjs proves the permissionless terminal paths for open, resolved, and disputed markets.

## State
All state (pools, positions, history, deadlines, dispute bond, question/rules hashes) is on-chain and readable via get_state.

## Files
- contracts/prediction_market.py — the Intelligent Contract
- deploy.mjs — deployment script
- liveness.mjs — permissionless liveness proof (open/resolved/disputed)
- test.mjs — end-to-end test
- pm-guard.mjs — lifecycle guard proof
- dispute.mjs, interact.mjs, diag.mjs — tooling
- docs/SECURITY-AUDIT.md — security notes

## License
MIT
