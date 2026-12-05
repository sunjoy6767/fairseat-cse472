# FairSeat — notes for AI assistants

CSE472 (IUB) course-registration demo. Node 20+ ESM, npm workspaces (`backend/`, `frontend/`), root `api/` = Vercel function. No TypeScript.

- **One codebase, modes chosen only by env vars** (`backend/src/config.js`): `DATA_DRIVER` memory|dynamodb, `QUEUE_DRIVER` inline|sqs, `AUTH_MODE` local|cognito, `NOTIFY_MODE` console|sns. Defaults = all in memory. Never branch on "am I on Vercel/Docker" outside config/health.
- Drivers live in `backend/src/drivers/*` and share one interface; AWS SDK clients are loaded with dynamic `import()` only when selected (`drivers/aws.js`).
- `backend/src/app.js` exports the Express app without `listen`; `server.js` listens; `worker.js` consumes SQS. `api/index.js` re-exports the app for Vercel.
- Seat safety: memory driver = synchronous critical section; DynamoDB = `TransactWriteItems` (conditional seat decrement + conditional enrollment put). Processing is idempotent (`finalizeRequest` only from `queued`). Do not weaken these.
- Frontend calls relative `/api/...` only; never hardcode hosts.
- Scripts must work in PowerShell, macOS and Linux: use Node scripts, `cross-env`, `concurrently`, never bash-only syntax.
- Checks: `npm test` (node:test, includes the 500-vs-10-seats race), `npm run build`, `docker compose up --build` then `npm run loadtest:docker`.
- Mock data only (seeded RNG, `backend/src/data/mockData.js`); password `fairseat123`.

## Git

- Never add Co-Authored-By trailers or 'Generated with Claude Code' lines to commit messages or PR descriptions.
