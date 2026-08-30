const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required env var: ${key}`);
}

if (String(process.env.LIVE_TRADING_ENABLED || "false").toLowerCase() !== "false") {
  throw new Error("Refusing to start: LIVE_TRADING_ENABLED must remain false for paper worker");
}

const SUPABASE_URL = process.env.SUPABASE_URL.replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const WORKER_KEY = process.env.WORKER_KEY || "railway-paper-worker";
const WORKER_VERSION = process.env.WORKER_VERSION || "0.1.0";
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 2000);
const HEARTBEAT_INTERVAL_MS = Number(process.env.HEARTBEAT_INTERVAL_MS || 15000);
const DEFAULT_SLIPPAGE_BPS = Number(process.env.DEFAULT_SLIPPAGE_BPS || 1);
const DEFAULT_FEE_AMOUNT = Number(process.env.DEFAULT_FEE_AMOUNT || 0);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rpc(name, params = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(params)
  });

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!res.ok) {
    const err = new Error(`RPC ${name} failed (${res.status})`);
    err.details = data;
    throw err;
  }
  return data;
}

async function registerWorker() {
  const result = await rpc("register_paper_worker", {
    p_worker_key: WORKER_KEY,
    p_version: WORKER_VERSION,
    p_metadata: {
      runtime: "node",
      platform: "railway",
      mode: "paper",
      live_trading_enabled: false
    }
  });

  if (Array.isArray(result) && result.length) {
    return result[0].worker_id || result[0].id || result[0];
  }
  return result?.worker_id || result?.id || result;
}

async function heartbeat(workerId) {
  await rpc("heartbeat_paper_worker", {
    p_worker_id: workerId,
    p_version: WORKER_VERSION,
    p_metadata: { mode: "paper", live_trading_enabled: false }
  });
}

async function claimIntent(workerId) {
  const result = await rpc("claim_next_paper_intent", { p_worker_id: workerId });
  if (!result) return null;
  if (Array.isArray(result)) return result[0] || null;
  return result;
}

async function processIntent(workerId, intent) {
  const intentId = intent.intent_id || intent.id;
  if (!intentId) return;

  try {
    const result = await rpc("process_claimed_paper_intent", {
      p_worker_id: workerId,
      p_intent_id: intentId,
      p_slippage_bps: DEFAULT_SLIPPAGE_BPS,
      p_fee_amount: DEFAULT_FEE_AMOUNT
    });
    console.log(JSON.stringify({ event: "paper_intent_processed", intent_id: intentId, result }));
  } catch (error) {
    console.error(JSON.stringify({
      event: "paper_intent_process_error",
      intent_id: intentId,
      message: error.message,
      details: error.details ?? null
    }));
  }
}

async function main() {
  const workerId = await registerWorker();
  if (!workerId) throw new Error("Worker registration returned no worker id");
  console.log(JSON.stringify({ event: "paper_worker_started", worker_id: workerId, worker_key: WORKER_KEY }));

  let nextHeartbeat = 0;
  while (true) {
    const now = Date.now();
    if (now >= nextHeartbeat) {
      try {
        await heartbeat(workerId);
        nextHeartbeat = now + HEARTBEAT_INTERVAL_MS;
      } catch (error) {
        console.error(JSON.stringify({ event: "heartbeat_error", message: error.message, details: error.details ?? null }));
      }
    }

    try {
      const intent = await claimIntent(workerId);
      if (intent) {
        await processIntent(workerId, intent);
        continue;
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "claim_error", message: error.message, details: error.details ?? null }));
    }

    await sleep(POLL_INTERVAL_MS);
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ event: "fatal", message: error.message, details: error.details ?? null }));
  process.exit(1);
});
