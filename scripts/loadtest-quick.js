#!/usr/bin/env node
// Quick burst load test in plain Node (no dependencies).
//
// Logs in N different students, then makes them all click "Register" on the same
// section at once, waits for every request to reach a final status (polling the
// waiting room in queue mode), and prints outcome counts, latency percentiles and
// the final overbook count from /api/stats.
//
//   npm run loadtest                                   # http://localhost:3000 (npm run dev)
//   npm run loadtest:docker                            # http://localhost:8080 (docker compose)
//   node scripts/loadtest-quick.js --base https://<app>.vercel.app --students 300 --section CSE203-1
//
// Options: --base URL  --students N (200)  --section ID (CSE101-1)  --concurrency C (100)
//          --start FIRST_STUDENT_ID (2390101)  --timeout SECONDS (120)
// Tip: use a different --start for each run, or the same students get "duplicate".

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, arr) => {
    if (cur.startsWith('--')) acc.push([cur.slice(2), arr[i + 1]?.startsWith('--') ? 'true' : arr[i + 1]]);
    return acc;
  }, []),
);

const BASE = (args.base ?? process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const STUDENTS = Number(args.students ?? 200);
const SECTION = String(args.section ?? 'CSE101-1').toUpperCase();
const CONCURRENCY = Number(args.concurrency ?? 100);
const START = Number(args.start ?? 2390101);
const TIMEOUT_MS = Number(args.timeout ?? 120) * 1000;
const PASSWORD = 'fairseat123';

if (START + STUDENTS - 1 > 2392000) {
  console.error('Only students 2390001..2392000 exist. Lower --students or --start.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);

async function http(method, path, { token, body } = {}) {
  const t0 = performance.now();
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, ms: performance.now() - t0 };
}

/** Runs fn over items with at most `limit` in flight. */
async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          results[i] = await fn(items[i], i);
        } catch (err) {
          results[i] = { error: err };
        }
      }
    }),
  );
  return results;
}

async function main() {
  console.log(`FairSeat burst test -> ${BASE}`);
  const health = await http('GET', '/api/health').catch((err) => {
    console.error(`Cannot reach ${BASE}/api/health: ${err.message}`);
    process.exit(1);
  });
  console.log(`modes: ${JSON.stringify(health.data?.modes)}  platform: ${health.data?.platform}`);

  const section = await http('GET', `/api/sections/${SECTION}`);
  if (section.status !== 200) {
    console.error(`Section ${SECTION} not found.`);
    process.exit(1);
  }
  const s = section.data.section;
  console.log(`target: ${SECTION} "${s.title}" capacity=${s.capacity} seatsLeft=${s.seatsLeft} prereqs=[${s.prereqs.join(', ')}]`);
  console.log(`students: ${START}..${START + STUDENTS - 1} (${STUDENTS}), concurrency ${CONCURRENCY}\n`);

  // 1) log everyone in (not timed as part of the burst)
  const ids = Array.from({ length: STUDENTS }, (_, i) => String(START + i));
  const tLogin = performance.now();
  const logins = await pool(ids, CONCURRENCY, (id) => http('POST', '/api/auth/login', { body: { studentId: id, password: PASSWORD } }));
  const tokens = logins.map((r) => r?.data?.token).filter(Boolean);
  console.log(`logged in ${tokens.length}/${STUDENTS} students in ${Math.round(performance.now() - tLogin)} ms`);
  if (!tokens.length) process.exit(1);

  // 2) the burst: everyone clicks Register at once
  const submitMs = [];
  const finalMs = [];
  const outcomes = {};
  const httpErrors = {};
  const tBurst = performance.now();

  await pool(tokens, CONCURRENCY, async (token) => {
    const t0 = performance.now();
    let res;
    try {
      res = await http('POST', '/api/register', { token, body: { sectionId: SECTION } });
    } catch (err) {
      httpErrors.network = (httpErrors.network ?? 0) + 1;
      return;
    }
    submitMs.push(res.ms);
    if (res.status >= 400) {
      const key = `${res.status} ${res.data?.error?.code ?? ''}`.trim();
      httpErrors[key] = (httpErrors[key] ?? 0) + 1;
      return;
    }
    let req = res.data;
    // queue mode: wait in the waiting room until a worker finalizes the request
    while (req.status === 'queued' && performance.now() - t0 < TIMEOUT_MS) {
      await sleep(500);
      const poll = await http('GET', `/api/register/${req.requestId}`, { token }).catch(() => null);
      if (poll?.status === 200) req = poll.data;
    }
    finalMs.push(performance.now() - t0);
    outcomes[req.status] = (outcomes[req.status] ?? 0) + 1;
  });

  const burstMs = performance.now() - tBurst;
  submitMs.sort((a, b) => a - b);
  finalMs.sort((a, b) => a - b);

  // 3) verify: the overbook count must be 0
  const stats = await http('GET', '/api/stats');
  const row = stats.data.sections.find((r) => r.sectionId === SECTION);

  const n = (k) => outcomes[k] ?? 0;
  const errors = Object.values(httpErrors).reduce((a, b) => a + b, 0) + n('error') + n('queued');
  console.log('\n=== results ===');
  console.log(`success (confirmed): ${n('confirmed')}`);
  console.log(`full:                ${n('full')}`);
  console.log(`duplicate:           ${n('duplicate')}`);
  console.log(`prereq_missing:      ${n('prereq_missing')}`);
  console.log(`errors:              ${errors}${Object.keys(httpErrors).length ? ` ${JSON.stringify(httpErrors)}` : ''}${n('queued') ? ` (${n('queued')} still queued at timeout)` : ''}`);
  console.log(`burst duration:      ${Math.round(burstMs)} ms (${(tokens.length / (burstMs / 1000)).toFixed(1)} req/s)`);
  console.log(`submit latency:      p50 ${Math.round(percentile(submitMs, 50))} ms | p95 ${Math.round(percentile(submitMs, 95))} ms | max ${Math.round(submitMs.at(-1) ?? 0)} ms`);
  console.log(`end-to-end latency:  p50 ${Math.round(percentile(finalMs, 50))} ms | p95 ${Math.round(percentile(finalMs, 95))} ms (until final status)`);
  console.log(`section ${SECTION}:   capacity ${row.capacity} | enrolled ${row.enrolled} | seatsLeft ${row.seatsLeft}`);
  console.log(`queue:               ${JSON.stringify(stats.data.queue)}`);
  console.log(`\nOVERBOOK COUNT = ${stats.data.overbookCount}${stats.data.overbookCount === 0 ? '  ✔ no section is overbooked' : '  ✘ OVERBOOKED!'}`);
  process.exit(stats.data.overbookCount === 0 ? 0 : 2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
