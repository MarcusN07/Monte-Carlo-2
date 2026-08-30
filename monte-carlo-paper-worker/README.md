# Monte Carlo Paper Worker

Paper-only orchestration worker for the Monte Carlo trading system.

## Safety

- No broker adapters
- No live order routing
- No credentials in source control
- Requires `LIVE_TRADING_ENABLED=false`
- Uses Supabase service-role RPC calls for paper orchestration only

## Railway variables

Set these as Railway environment variables/secrets:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `WORKER_KEY` (example: `railway-paper-worker`)
- `WORKER_VERSION` (example: `0.1.0`)
- `POLL_INTERVAL_MS` (default `2000`)
- `HEARTBEAT_INTERVAL_MS` (default `15000`)
- `DEFAULT_SLIPPAGE_BPS` (default `1`)
- `DEFAULT_FEE_AMOUNT` (default `0`)
- `LIVE_TRADING_ENABLED=false`

## Start

```bash
npm start
```

The worker fails closed if required configuration is missing or if live trading is enabled.
