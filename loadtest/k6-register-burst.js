// k6 burst test for the AWS phase (and the single-EC2 baseline comparison).
//
//   k6 run -e BASE_URL=https://<public-alb-dns> loadtest/k6-register-burst.js
//   k6 run -e BASE_URL=http://<single-ec2-ip>:3000 -e VUS=2000 -e FIRST_ID=2390001 loadtest/k6-register-burst.js
//
// Each virtual user is a different mock student (FIRST_ID + VU - 1). Every VU logs
// in, clicks Register on the same section at roughly the same moment, then polls
// the waiting room until its request reaches a final status.
//
// Env: BASE_URL, SECTION (CSE101-1), VUS (500), FIRST_ID (2390101), POLL_TIMEOUT_S (120)

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const SECTION = __ENV.SECTION || 'CSE101-1';
const VUS = Number(__ENV.VUS || 500);
const FIRST_ID = Number(__ENV.FIRST_ID || 2390101);
const POLL_TIMEOUT_S = Number(__ENV.POLL_TIMEOUT_S || 120);

export const options = {
  scenarios: {
    advising_day_burst: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: '5m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'], // < 1% HTTP errors (no 502s!)
    register_submit_ms: ['p(95)<2000'],
  },
};

const submitMs = new Trend('register_submit_ms', true);
const endToEndMs = new Trend('register_end_to_end_ms', true);
const confirmed = new Counter('outcome_confirmed');
const full = new Counter('outcome_full');
const other = new Counter('outcome_other');

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export default function () {
  const studentId = String(FIRST_ID + __VU - 1);

  const login = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify({ studentId, password: 'fairseat123' }), { headers: JSON_HEADERS });
  if (!check(login, { 'login 200': (r) => r.status === 200 })) return;
  const headers = { ...JSON_HEADERS, Authorization: `Bearer ${login.json('token')}` };

  // Everyone clicks at (roughly) the same moment.
  sleep(Math.random() * 0.5);

  const t0 = Date.now();
  const res = http.post(`${BASE_URL}/api/register`, JSON.stringify({ sectionId: SECTION }), { headers });
  submitMs.add(res.timings.duration);
  if (!check(res, { 'register accepted (200/202)': (r) => r.status === 200 || r.status === 202 })) return;

  let body = res.json();
  while (body.status === 'queued' && Date.now() - t0 < POLL_TIMEOUT_S * 1000) {
    sleep(0.5);
    const poll = http.get(`${BASE_URL}/api/register/${body.requestId}`, { headers, tags: { name: 'poll' } });
    if (poll.status === 200) body = poll.json();
  }
  endToEndMs.add(Date.now() - t0);

  if (body.status === 'confirmed') confirmed.add(1);
  else if (body.status === 'full') full.add(1);
  else other.add(1);
}

export function teardown() {
  const stats = http.get(`${BASE_URL}/api/stats`).json();
  console.log(`OVERBOOK COUNT = ${stats.overbookCount}`);
  console.log(`queue: ${JSON.stringify(stats.queue)}`);
  check(stats, { 'overbook count is 0': (s) => s.overbookCount === 0 });
}
