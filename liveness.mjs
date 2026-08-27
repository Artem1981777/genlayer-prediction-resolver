import { readFileSync, writeFileSync } from "node:fs";
import { createClient, createAccount } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";
const PRIVATE_KEY = process.env.PRIVATE_KEY;
if (!PRIVATE_KEY) { throw new Error("PRIVATE_KEY not found. Run: node --env-file=.env liveness.mjs <open|resolved|disputed>"); }
const MODE = (process.argv[2] || "open").trim();
const QUESTION = "According to the cited sources, has Ethereum completed 'The Merge' and now runs on Proof-of-Stake?";
const RULES = "Resolve YES if the evidence clearly states Ethereum completed The Merge and uses Proof-of-Stake. Resolve NO if it clearly states it has not. Otherwise UNRESOLVED.";
const SOURCE1 = "https://en.wikipedia.org/wiki/The_Merge";
const SOURCE2 = "https://en.wikipedia.org/wiki/Ethereum";
const SOURCE3 = "";
const STAKE = 1000000000000000n;
const BOND_STR = "1000000000000000";
const BOND = 1000000000000000n;
const source = readFileSync("contracts/prediction_market.py", "utf8");
const code = new TextEncoder().encode(source);
const account = createAccount(PRIVATE_KEY);
const client = createClient({ chain: testnetBradbury, account });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isCollision = (e) => { const m = String(e?.message || e); return m.includes("consensus contract") || m.includes("EVM tx"); };
let CONTRACT = "";
const read = () => client.readContract({ address: CONTRACT, functionName: "get_state", args: [] });
async function submitWrite(fn, args, value) {
  for (let attempt = 1; attempt <= 25; attempt++) {
    try { return await client.writeContract({ address: CONTRACT, functionName: fn, args, value: value || 0n }); }
    catch (e) {
      if (isCollision(e)) { console.log("  submit collision, retry in 20s..."); await sleep(20000); continue; }
      throw e;
    }
  }
  throw new Error("submit failed after retries: " + fn);
}
async function mine(h, label) {
  await client.waitForTransactionReceipt({ hash: h, status: TransactionStatus.ACCEPTED, retries: 300 });
  let r = "NOT_VOTED";
  for (let i = 0; i < 160; i++) { const tx = await client.getTransaction({ hash: h }); r = tx?.txExecutionResultName; if (r && r !== "NOT_VOTED") break; await sleep(5000); }
  console.log("  " + label + " tx:", h, "->", r);
  return r;
}
async function waitStatus(target, tries) {
  let s;
  for (let i = 0; i < tries; i++) { s = await read(); if (s?.status === target) return s; await sleep(5000); }
  return s;
}
async function waitPositions(tries) {
  let s;
  for (let i = 0; i < tries; i++) { s = await read(); if (s && s.positions && s.positions !== "{}") return s; await sleep(5000); }
  return s;
}
async function waitClock(deadline, tries) {
  let s;
  for (let i = 0; i < tries; i++) { s = await read(); if (s && Number(s.now) > Number(deadline)) return s; console.log("  on-chain now=" + s?.now + " deadline=" + deadline); await sleep(5000); }
  return s;
}
async function deployMarket(rw, dw, drw) {
  console.log("Deploying market rw=" + rw + " dw=" + dw + " drw=" + drw + " ...");
  const h = await client.deployContract({ code, args: [QUESTION, RULES, SOURCE1, SOURCE2, SOURCE3, "liveness-" + MODE, rw, dw, drw, BOND_STR] });
  await client.waitForTransactionReceipt({ hash: h, status: TransactionStatus.ACCEPTED, retries: 300 });
  const tx = await client.getTransaction({ hash: h });
  CONTRACT = tx?.txDataDecoded?.contractAddress ?? tx?.recipient;
  console.log("  deploy tx:", h, "->", tx?.txExecutionResultName, "| CONTRACT:", CONTRACT);
  return h;
}
const txs = { mode: MODE };
if (MODE === "open") {
  txs.deploy = await deployMarket(240, 86400, 86400);
  txs.stake = await submitWrite("stake", ["YES"], STAKE);
  await mine(txs.stake, "stake");
  await waitPositions(60);
  const st = await read();
  console.log("resolve_deadline:", st.resolve_deadline, "now:", st.now);
  await waitClock(st.resolve_deadline, 120);
  txs.finalize = await submitWrite("finalize", []);
  await mine(txs.finalize, "finalize");
  const s1 = await waitStatus("refunded", 120);
  console.log("STATUS after finalize:", s1?.status);
  txs.refund = await submitWrite("refund", []);
  await mine(txs.refund, "refund");
  console.log("FINAL claims:", (await read())?.claims);
} else if (MODE === "resolved") {
  txs.deploy = await deployMarket(1800, 60, 86400);
  txs.stake = await submitWrite("stake", ["YES"], STAKE);
  await mine(txs.stake, "stake");
  await waitPositions(60);
  console.log("Resolving via consensus (can take many minutes)...");
  txs.resolve = await submitWrite("resolve", []);
  await mine(txs.resolve, "resolve");
  const r = await waitStatus("resolved", 260);
  if (r?.status !== "resolved") { console.log("!!! resolve did not commit status=" + r?.status + " outcome=" + r?.outcome); process.exit(1); }
  console.log("OUTCOME:", r.outcome, "dispute_deadline:", r.dispute_deadline);
  await waitClock(r.dispute_deadline, 120);
  txs.finalize = await submitWrite("finalize", []);
  await mine(txs.finalize, "finalize");
  const s2 = await waitStatus("settled", 120);
  console.log("STATUS after finalize:", s2?.status, "winning_side:", s2?.winning_side);
  txs.claim = await submitWrite("claim", []);
  await mine(txs.claim, "claim");
  console.log("FINAL claims:", (await read())?.claims);
}
if (MODE === "disputed") {
  txs.deploy = await deployMarket(1800, 1800, 60);
  txs.stake = await submitWrite("stake", ["YES"], STAKE);
  await mine(txs.stake, "stake");
  await waitPositions(60);
  console.log("Resolving via consensus (can take many minutes)...");
  txs.resolve = await submitWrite("resolve", []);
  await mine(txs.resolve, "resolve");
  const r = await waitStatus("resolved", 260);
  if (r?.status !== "resolved") { console.log("!!! resolve did not commit status=" + r?.status + " outcome=" + r?.outcome); process.exit(1); }
  console.log("OUTCOME:", r.outcome);
  txs.dispute = await submitWrite("dispute", ["Contesting resolution for liveness test."], BOND);
  await mine(txs.dispute, "dispute");
  const d = await waitStatus("disputed", 120);
  console.log("STATUS:", d?.status, "drw_deadline:", d?.dispute_resolve_deadline, "bond_paid:", d?.dispute_bond_paid);
  await waitClock(d.dispute_resolve_deadline, 120);
  txs.finalize = await submitWrite("finalize", []);
  await mine(txs.finalize, "finalize");
  const s2 = await waitStatus("refunded", 120);
  console.log("STATUS after finalize:", s2?.status, "bond_after_return:", s2?.dispute_bond_paid);
  txs.refund = await submitWrite("refund", []);
  await mine(txs.refund, "refund");
  console.log("FINAL claims:", (await read())?.claims);
} else if (MODE !== "open" && MODE !== "resolved") {
  console.log("Unknown MODE. Use: open | resolved | disputed"); process.exit(1);
}
txs.contract = CONTRACT;
writeFileSync("liveness-" + MODE + ".json", JSON.stringify(txs, null, 2));
console.log("=== LIVENESS " + MODE.toUpperCase() + " DONE ===");
console.log(JSON.stringify(txs, null, 2));
