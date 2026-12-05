# FairSeat — fair course registration for advising day

**A cloud-native course registration system that gives every student a fair place in line, a confirmed seat or a clear answer, instead of a 502 error, and never overbooks a section.**

> **Live demo:** `<VERCEL_URL>` &nbsp;← **TODO:** replace after the first Vercel deployment
> (Demo login: `2390001` / `fairseat123`)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2F%3CGITHUB_USER%3E%2Ffairseat-cse472&project-name=fairseat-cse472&repository-name=fairseat-cse472)
<sub>TODO: replace `<GITHUB_USER>` in the button link with the GitHub account that hosts this repo.</sub>

CSE472 Group Project · Independent University, Bangladesh (IUB) · **All data in this project is mock data.**

---

## Contents

2. [Problem and solution](#2-problem-and-solution)
3. [Architecture](#3-architecture)
4. [Features](#4-features)
5. [Tech stack](#5-tech-stack)
6. [Project structure](#6-project-structure)
7. [Prerequisites](#7-prerequisites-windows-macos-linux)
8. [Option A: quick start (no Docker)](#8-option-a-quick-start-without-docker)
9. [Option B: full stack with Docker](#9-option-b-full-stack-with-docker)
10. [Demo accounts](#10-demo-accounts)
11. [Walkthrough](#11-walkthrough)
12. [API reference](#12-api-reference)
13. [Environment variables](#13-environment-variables)
14. [Tests and load testing](#14-tests-and-load-testing)
15. [Deploying to Vercel](#15-deploying-to-vercel-dashboard)
16. [AWS deployment plan](#16-aws-deployment-plan-learner-lab-from-dec-12)
17. [Troubleshooting](#17-troubleshooting)
18. [Team](#18-team)

---

## 2. Problem and solution

**Problem.** On advising day thousands of students hit the registration portal in the same few minutes. A single server runs out of CPU and connections, students get `502 Bad Gateway` and keep refreshing, which makes it worse. Even when requests get through, two students can grab the "last" seat at the same time and a section ends up **overbooked**.

**Solution.** FairSeat separates *accepting* a registration from *processing* it:

- The API answers fast: it validates the request (login, prerequisites) and puts it in a **waiting room**, a queue (Amazon SQS), then returns `202 queued` with a request ID. The student sees a live "you're in line" screen instead of an error.
- **Workers** drain the queue at a steady pace. Each seat is taken with a single **atomic DynamoDB transaction** (decrement `seatsLeft` only if it is `> 0` **and** create the enrollment only if it does not exist yet). Two students can never both get the last seat, and one student can never get two seats.
- Web, app and worker tiers **scale out independently** (Auto Scaling groups behind load balancers). CloudWatch alarms on CPU and on queue depth add capacity when the line grows.
- The student gets a confirmation (SNS e-mail) and can track degree progress, CGPA and prerequisites.

The whole system runs on a laptop today: in memory with one command, or as a full local copy of the AWS architecture with Docker. The same code is deployed to AWS later by changing environment variables only.

---

## 3. Architecture

### 3.1 AWS target (Learner Lab, us-east-1)

```mermaid
flowchart LR
    U([Students' browsers]) -->|HTTPS| PALB[Public ALB]

    subgraph VPC["VPC 10.0.0.0/16"]
        subgraph PUB["Public subnets (2 AZs)"]
            PALB
            subgraph WEBASG["Web tier: Auto Scaling group"]
                W1[EC2 nginx<br/>React build]
                W2[EC2 nginx<br/>React build]
            end
            NAT[NAT gateway]
        end
        subgraph PRIV["Private subnets (2 AZs)"]
            IALB[Internal ALB]
            subgraph APPASG["App tier: Auto Scaling group"]
                A1[EC2 Node.js API]
                A2[EC2 Node.js API]
            end
            subgraph WRKASG["Worker Auto Scaling group"]
                K1[EC2 queue worker]
                K2[EC2 queue worker]
            end
        end
    end

    PALB --> W1 & W2
    W1 & W2 -->|/api| IALB
    IALB --> A1 & A2
    A1 & A2 -->|validate + enqueue| SQS[(SQS waiting room<br/>+ dead-letter queue)]
    A1 & A2 -->|read sections,<br/>poll status| DDB[(DynamoDB<br/>Students · Sections<br/>Enrollments · Requests)]
    SQS -->|long poll| K1 & K2
    K1 & K2 -->|TransactWriteItems| DDB
    K1 & K2 -->|confirmation| SNS[[SNS topic → e-mail]]
    A1 & A2 -.->|JWT verify| COG[Cognito user pool]
    CW{{CloudWatch alarms<br/>CPU · ApproximateNumberOfMessagesVisible}} -.->|scale out/in| WEBASG & APPASG & WRKASG
```

### 3.2 Local Docker setup (`docker compose up --build`)

```mermaid
flowchart LR
    B([Browser]) -->|http://localhost:8080| FE

    subgraph PUBLICNET["network: public"]
        FE[frontend<br/>nginx: React build<br/>+ /api proxy]
    end
    subgraph PRIVNET["network: private (internal: true, no internet, no published ports)"]
        API[api<br/>Node.js Express :3000]
        WK[worker × N<br/>SQS consumer]
        MQ[(elasticmq<br/>fairseat-register + DLQ)]
        DB[(dynamodb-local)]
        SEED[seed<br/>one-shot: tables + mock data]
    end

    FE -->|/api/*| API
    API -->|SendMessage| MQ
    API --> DB
    MQ -->|ReceiveMessage, long poll| WK
    WK -->|TransactWriteItems| DB
    WK -->|console 'e-mail'| LOGS[[docker compose logs worker]]
    SEED --> DB
```

The `frontend` container is the only one attached to both networks and the only one with a published port, just like the public subnet. `api`, `worker`, `dynamodb` and `elasticmq` sit on an `internal: true` network: they have no route to the internet and cannot be reached from the host, like private subnets.

### 3.3 AWS service ↔ local stand-in

| AWS service (target) | Role in FairSeat | Quick local (`npm run dev`) | Full local (Docker) | Vercel demo |
|---|---|---|---|---|
| Public ALB + web-tier ASG (EC2, nginx) | Serves the React app, forwards `/api` | Vite dev server :5173 (proxy) | `frontend` (nginx) :8080 | Vercel static hosting / CDN |
| Internal ALB + app-tier ASG (EC2, Node) | Express API | `node --watch` :3000 | `api` (no published port) | One serverless function (`api/index.js`) |
| Worker ASG (EC2) | Drains the waiting room | *inline* (inside the API) | `worker` (scale with `--scale worker=N`) | *inline* |
| Amazon SQS (+ DLQ) | Waiting-room queue | *inline* queue driver | ElasticMQ (`softwaremill/elasticmq-native`) | *inline* |
| Amazon DynamoDB | Students, Sections, Enrollments, Requests | *memory* driver | DynamoDB Local (`amazon/dynamodb-local`) | *memory* (resets on cold start) |
| Amazon SNS | Confirmation e-mail | console log | console log (worker logs) | console log (function logs) |
| Amazon Cognito | Login | local bcrypt + JWT | local bcrypt + JWT | local bcrypt + JWT |
| CloudWatch alarms | Scale on CPU / queue depth | `/api/stats` page | `/api/stats` + `docker compose logs` | `/api/stats` |
| VPC public/private subnets | Isolation | — | Docker `public` / `private (internal)` networks | — |
| IAM `LabInstanceProfile` | AWS credentials | — | dummy creds (`local`/`local`) | — |

Driver selection is only env vars: `DATA_DRIVER=memory|dynamodb`, `QUEUE_DRIVER=inline|sqs`, `AUTH_MODE=local|cognito`, `NOTIFY_MODE=console|sns`.

---

## 4. Features

**For students**
- Log in with student ID and password (JWT session).
- Browse and search 80 sections of 40 courses (code, title, faculty, schedule, room, seats left), filter by open seats or by prerequisites met.
- See at a glance which sections you are eligible for (prerequisites met or missing).
- **Register** for a section: an immediate answer or a **waiting room** with live status while the request is in line.
- Clear outcomes: `confirmed`, `full`, `duplicate` (already enrolled), `prereq_missing` (lists the missing courses).
- My registrations: confirmed seats with schedule, room and total credits.
- **Degree progress**: CGPA (IUB grade points), credits earned vs. required, course history by semester, failed courses, prerequisite status and eligible next courses.
- Confirmation "e-mail" for every confirmed seat (console in local modes, SNS on AWS).

**For the demo / evaluation**
- Public **System status** page (`/status`): driver modes, platform, queue depth (incl. dead-letter queue), seats per section and the **overbook count** (must always be 0).
- Deterministic mock data (seeded RNG): 2,000 students, 40 courses, 80 sections; tiny sections with 1–3 seats and popular sections to show contention.
- Concurrency tests (500 parallel registrations for 10 seats) and two load-test scripts.

**Engineering**
- One codebase, four swappable drivers, three runtimes (Node, Docker, Vercel) + AWS later — chosen only by env vars.
- Idempotent, at-least-once-safe processing (redelivered SQS messages never double-book).
- Worker: long polling (20 s, batches of 10), delete-after-success, DLQ after 5 receives, graceful SIGTERM shutdown.
- Cross-platform: every command works in PowerShell, macOS and Linux (no bash-only scripts).

---

## 5. Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router, Vite, plain CSS |
| Backend | Node.js 20+ (ESM), Express 5, jsonwebtoken, bcryptjs |
| AWS SDK | AWS SDK for JavaScript v3: `client-dynamodb`, `lib-dynamodb`, `client-sqs`, `client-sns` (loaded only when selected) |
| Local cloud | DynamoDB Local, ElasticMQ, nginx, Docker Compose |
| Tests | `node:test` (built in), plain-Node load test, k6 script for AWS |
| Tooling | npm workspaces, `concurrently`, `cross-env` |
| Hosting | Vercel (demo), AWS Learner Lab (target) |

---

## 6. Project structure

```
fairseat-cse472/
├── api/
│   └── index.js                 # Vercel serverless entry: re-exports the Express app
├── backend/
│   ├── Dockerfile               # image for api, worker and seed services
│   ├── src/
│   │   ├── app.js               # Express app (no listen) — shared by server, Vercel, tests
│   │   ├── server.js            # HTTP server (local, Docker, EC2); also serves frontend/dist
│   │   ├── worker.js            # SQS consumer (waiting room → seats)
│   │   ├── config.js            # ALL env vars are read here
│   │   ├── container.js         # wires the selected drivers together
│   │   ├── data/mockData.js     # deterministic mock students, courses, sections
│   │   ├── drivers/
│   │   │   ├── data/            # memory.js | dynamodb.js  (same interface)
│   │   │   ├── queue/           # inline.js | sqs.js
│   │   │   ├── auth/            # local.js  | cognito.js (stub)
│   │   │   ├── notify/          # console.js | sns.js
│   │   │   └── aws.js           # lazy AWS SDK client factories
│   │   ├── services/            # registration, catalog (prerequisites), progress (CGPA)
│   │   ├── routes/              # auth, sections, registration, student, system
│   │   └── lib/                 # errors, auth middleware, grades, seeded RNG, .env loader
│   └── test/                    # node:test suites (race, duplicate, prerequisites, API)
├── frontend/
│   ├── Dockerfile, nginx.conf   # multi-stage build → nginx (SPA + /api proxy)
│   ├── vite.config.js           # dev proxy /api → :3000
│   └── src/
│       ├── pages/               # Login, Sections, Registrations, Progress, Status, NotFound
│       ├── components/          # Layout, WaitingRoom, UI bits
│       └── api.js               # fetch wrapper — always relative /api URLs
├── scripts/
│   ├── create-tables.js         # DynamoDB tables (retries until DynamoDB is up)
│   ├── seed.js                  # mock data → DynamoDB
│   └── loadtest-quick.js        # burst test in plain Node
├── loadtest/k6-register-burst.js# k6 burst test for the AWS phase
├── docker/elasticmq.conf        # queue + dead-letter queue
├── docker-compose.yml           # full local stack
├── vercel.json                  # Vercel build + rewrites
├── docs/                        # proposal PDF, screenshots
├── .env.example                 # every environment variable, documented
└── package.json                 # npm workspaces + root scripts
```

---

## 7. Prerequisites (Windows, macOS, Linux)

| Tool | Needed for | Check |
|---|---|---|
| **Node.js 20.19+** (22 LTS or 24 recommended) — <https://nodejs.org> | everything | `node -v` |
| **Git** — <https://git-scm.com> | cloning | `git --version` |
| **Docker Desktop** — <https://www.docker.com/products/docker-desktop/> | Option B only | `docker compose version` |

- **Windows:** Docker Desktop needs the **WSL 2** backend (Docker Desktop → Settings → General → *Use the WSL 2 based engine*; install with `wsl --install` in an admin PowerShell if needed). All commands below work in **PowerShell** as written.
- **macOS / Linux:** use any terminal. On Linux you can use Docker Engine + the Compose plugin instead of Docker Desktop.

---

## 8. Option A: quick start without Docker

Everything runs in memory: no database, no queue, no AWS, no Docker.

```bash
git clone https://github.com/<GITHUB_USER>/fairseat-cse472.git
cd fairseat-cse472
npm install
npm run dev
```

Open **<http://localhost:5173>** and log in with `2390001` / `fairseat123`.

- `npm run dev` starts the API (`:3000`, auto-restart on changes) and the Vite dev server (`:5173`, proxies `/api` to the API) together. Stop both with `Ctrl+C`.
- Data is generated at startup and lives in memory, so **restarting resets all registrations**.
- Confirmation "e-mails" are printed in the terminal (`[notify] 📧 ...`).
- Health check: <http://localhost:3000/api/health>

**Single-port production-style run** (what an EC2 instance would run):

```bash
npm run build      # builds frontend/dist
npm start          # API + built frontend on http://localhost:3000
```

---

## 9. Option B: full stack with Docker

A local copy of the AWS architecture: nginx web tier, a private API, separate queue workers, DynamoDB Local and ElasticMQ (SQS) with a dead-letter queue.

```bash
docker compose up --build
```

Wait until the `frontend` container is healthy (the first build takes a few minutes), then open **<http://localhost:8080>** and log in with `2390001` / `fairseat123`.

What happens on startup:
1. `dynamodb` and `elasticmq` start on the private network (ElasticMQ creates `fairseat-register` and `fairseat-register-dlq`).
2. `seed` creates the four tables and loads 2,000 students and 80 sections, then exits. It retries until DynamoDB is up and skips seeding if data already exists.
3. `api` and `worker` start; `frontend` (nginx) starts once the API is healthy.

Useful commands (all work in PowerShell):

```bash
docker compose up --build -d                 # run in the background
docker compose ps                            # status / health
docker compose logs -f worker                # watch requests being processed + "e-mails"
docker compose up -d --scale worker=3        # scale out the workers (like the worker ASG)
npm run loadtest:docker                      # burst test against http://localhost:8080
docker compose down                          # stop and remove everything (data is in memory)
```

- The API publishes **no port**: <http://localhost:3000> will not answer. Everything goes through nginx on `:8080`, like the internal ALB behind the public tier.
- Register for a section and watch `docker compose logs -f worker`: you will see `<requestId> student=... section=... -> confirmed` and the confirmation e-mail.
- To reset the data: `docker compose down`, then `docker compose up` (DynamoDB Local runs in memory).

---

## 10. Demo accounts

All 2,000 mock students (`2390001` – `2392000`) use the password **`fairseat123`**.

| Student ID | Name | Program | Good for showing |
|---|---|---|---|
| **2390001** | Nadia Rahman | BSc CSE (137 credits) | Mid-program student, CGPA ≈ 3.17, 63 credits. Has **failed CSE309**; is **missing CSE305**, so registering for **CSE472** returns `prereq_missing`. |
| **2390002** | Tanvir Ahmed | BSc CS (130 credits) | New student with only CSE101/102/104/107 — many sections show missing prerequisites; CSE203 is open to him. |
| 2390003 – 2392000 | generated | CSE / CS | Load testing (`--start` picks the first ID). |

Sections worth trying:
- **CSE101-1** — popular, 40 seats, no prerequisites (used by the load tests).
- Tiny sections with 1–3 seats, e.g. **CSE104-2** and **CSE311-2** (1 seat), **CSE101-3** and **CSE472-3** (2 seats) — log in as two different students to see one get `confirmed` and the other `full`.

---

## 11. Walkthrough

> Screenshots live in [`docs/screenshots/`](docs/screenshots/).

1. **Log in** with a demo account.
   ![Login page](docs/screenshots/01-login.png)
2. **Browse sections.** Search by code, title or faculty; tick **Open seats only** or **Prerequisites met**. Badges show seats left and whether your prerequisites are met.
   ![Sections list](docs/screenshots/02-sections.png)
3. **Register.** In queue mode (Docker/AWS) you enter the **waiting room** and see your request move from `queued` to its final status; in memory mode the answer is immediate, as in this screenshot.
   ![Registration result](docs/screenshots/03-register.png)
4. **Missing prerequisites.** As `2390001`, try **CSE472**: FairSeat explains that **CSE305** is missing and no seat is taken.
   ![Prerequisite missing](docs/screenshots/04-prereq-missing.png)
5. **My registrations** — confirmed seats with schedule, room and credits.
   ![My registrations](docs/screenshots/05-registrations.png)
6. **Degree progress** — CGPA, credits, semester history (incl. the failed course), eligible next courses.
   ![Degree progress](docs/screenshots/06-progress.png)
7. **System status** (`/status`, public) — modes, queue depth, seats per section and the **overbook count = 0**. Keep it open while running a load test.
   ![System status](docs/screenshots/07-status.png)

---

## 12. API reference

All endpoints are under `/api`. Authenticated endpoints need `Authorization: Bearer <token>` from `/api/auth/login`. Errors always look like `{"error": {"code": "...", "message": "..."}}`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | — | Liveness + driver modes, platform, uptime, instance id |
| `POST` | `/api/auth/login` | — | Body `{"studentId":"2390001","password":"fairseat123"}` → `{"token","student"}`. `401` on wrong credentials |
| `GET` | `/api/me` | ✔ | The logged-in student's profile |
| `GET` | `/api/sections?q=&available=true` | optional | List sections; `q` searches code/title/faculty, `available=true` hides full ones. With a token each section also has `prereqsMet`, `missingPrereqs`, `enrolled` |
| `GET` | `/api/sections/:id` | optional | One section, e.g. `/api/sections/CSE101-1` |
| `POST` | `/api/register` | ✔ | Body `{"sectionId":"CSE101-1"}`. **Queue mode:** `202` + `{"requestId","status":"queued"}` + `Location` header. **Inline mode:** `200` with the final status. Missing prerequisites → `200` with `status: "prereq_missing"` and `missingPrereqs`. Unknown section → `404 section_not_found`; queue down → `503 queue_unavailable` |
| `GET` | `/api/register/:requestId` | ✔ | Poll a request (the waiting room). Status: `queued` · `confirmed` · `full` · `duplicate` · `prereq_missing` · `error`. Another student's request → `403` |
| `GET` | `/api/enrollments` | ✔ | My confirmed seats (with section details) and total credits |
| `GET` | `/api/progress` | ✔ | CGPA, credits earned/required, history, prerequisite status, eligible courses, warnings |
| `GET` | `/api/stats` | — | Demo/monitoring: `overbookCount`, totals, requests by status, queue depth (incl. DLQ), per-section capacity/enrolled/seatsLeft |

Example (PowerShell):

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/auth/login -ContentType 'application/json' -Body '{"studentId":"2390002","password":"fairseat123"}'
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/register -Headers @{ Authorization = "Bearer $($login.token)" } -ContentType 'application/json' -Body '{"sectionId":"CSE203-1"}'
```

Example (macOS/Linux):

```bash
TOKEN=$(curl -s -X POST localhost:3000/api/auth/login -H 'content-type: application/json' \
  -d '{"studentId":"2390002","password":"fairseat123"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s -X POST localhost:3000/api/register -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"sectionId":"CSE203-1"}'
```

---

## 13. Environment variables

Nothing is required: with no variables the app runs fully in memory. Copy [`.env.example`](.env.example) to `.env` to change settings (`Copy-Item .env.example .env` in PowerShell, `cp .env.example .env` elsewhere). `.env` is read by the API server, the worker and the db scripts; real environment variables override it.

| Variable | Default | Description |
|---|---|---|
| `DATA_DRIVER` | `memory` | `memory` or `dynamodb` |
| `QUEUE_DRIVER` | `inline` | `inline` (process inside the API) or `sqs` (waiting room + worker) |
| `AUTH_MODE` | `local` | `local` (bcrypt + JWT) or `cognito` (stub, returns 501 — TODO `aws-jwt-verify`) |
| `NOTIFY_MODE` | `console` | `console` or `sns` |
| `PORT` | `3000` | API port |
| `JWT_SECRET` | dev default + warning | **Set this in every shared deployment** (Vercel, AWS) |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `SERVE_STATIC` | `true` | `server.js` serves `frontend/dist` if it exists; `false` disables |
| `FAIRSEAT_PLATFORM` | — | Label in `/api/health` (`docker`, `ec2`, …). Vercel is detected via `VERCEL` |
| `AWS_REGION` | `us-east-1` | AWS region |
| `DYNAMODB_ENDPOINT` | — (real AWS) | e.g. `http://dynamodb:8000` for DynamoDB Local |
| `SQS_ENDPOINT` | — (real AWS) | e.g. `http://elasticmq:9324` for ElasticMQ |
| `SNS_ENDPOINT` | — (real AWS) | Optional SNS emulator endpoint |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | — | Only for local emulators (any value). On EC2 use the instance profile |
| `TABLE_PREFIX` | `fairseat-` | Table names = prefix + `Students`, `Sections`, `Enrollments`, `Requests` |
| `STUDENTS_TABLE`, `SECTIONS_TABLE`, `ENROLLMENTS_TABLE`, `REQUESTS_TABLE` | prefix-based | Override individual table names |
| `SQS_QUEUE_NAME` | `fairseat-register` | Queue name (URL resolved with `GetQueueUrl`) |
| `SQS_QUEUE_URL` | — | Use this URL directly instead of the name |
| `SQS_DLQ_NAME` | `fairseat-register-dlq` | Dead-letter queue (shown in `/api/stats`) |
| `SQS_WAIT_TIME_SECONDS` | `20` | Long-poll wait |
| `SQS_MAX_MESSAGES` | `10` | Messages per receive |
| `SQS_VISIBILITY_TIMEOUT` | `30` | Seconds a received message stays hidden |
| `SQS_MAX_RECEIVES` | `5` | Worker marks a request `error` after this many deliveries (match the DLQ `maxReceiveCount`) |
| `SNS_TOPIC_ARN` | — | Topic for confirmation e-mails (`NOTIFY_MODE=sns`) |
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID` | — | For `AUTH_MODE=cognito` (stub) |
| `SEED_FORCE` | — | `1` = re-seed and clear enrollments/requests (`scripts/seed.js`) |
| `API_PROXY_TARGET` | `http://localhost:3000` | Vite dev proxy target (shell only) |
| `BASE_URL` | `http://localhost:3000` | Default target of `npm run loadtest` (shell only) |

---

## 14. Tests and load testing

### Automated tests

```bash
npm test
```

Uses the built-in `node:test` runner (no extra dependencies). Highlights:

- **500 concurrent registrations for a 10-seat section → exactly 10 `confirmed`, 0 seats left, overbook count 0.**
- Queue mode with duplicate (at-least-once) delivery and parallel workers never overbooks.
- A duplicate registration is blocked and does not take a second seat; concurrent double-clicks give exactly one seat.
- Missing prerequisites → `prereq_missing`, no seat taken.
- Idempotent processing, 404 for unknown sections, error format, auth, CGPA calculation, deterministic mock data.

### Quick burst test (plain Node)

```bash
npm run dev                 # terminal 1 (or use Docker / a deployed URL)
npm run loadtest            # terminal 2 — 200 students vs CSE101-1 (40 seats)
npm run loadtest:docker     # same, against the Docker stack on :8080
node scripts/loadtest-quick.js --base https://<VERCEL_URL> --students 300 --section CSE101-1 --start 2390501
```

Options: `--base`, `--students` (200), `--section` (CSE101-1), `--concurrency` (100), `--start` (2390101), `--timeout` seconds (120). Use a fresh `--start` range for each run against the same data, otherwise the same students get `duplicate`.

Sample run against the Docker stack (2 workers, DynamoDB Local + ElasticMQ, 300 students, on a laptop):

```
success (confirmed): 40
full:                260
duplicate:           0
prereq_missing:      0
errors:              0
burst duration:      5030 ms (59.6 req/s)
submit latency:      p50 496 ms | p95 1193 ms | max 1370 ms
end-to-end latency:  p50 1473 ms | p95 2454 ms (until final status)
section CSE101-1:   capacity 40 | enrolled 40 | seatsLeft 0
OVERBOOK COUNT = 0  ✔ no section is overbooked
```

### k6 (AWS phase)

[`loadtest/k6-register-burst.js`](loadtest/k6-register-burst.js) — each virtual user is a different student who logs in, registers at the same moment and polls the waiting room. Thresholds: < 1 % HTTP errors, p95 submit < 2 s; teardown checks `overbookCount = 0`.

```bash
k6 run -e BASE_URL=http://<public-alb-dns> -e VUS=1000 loadtest/k6-register-burst.js
k6 run -e BASE_URL=http://<single-ec2-ip>:3000 -e VUS=1000 loadtest/k6-register-burst.js   # baseline
```

Plan: compare a **single EC2 instance** (baseline) with the **scaled architecture** — error rate (502s), p95 latency, time to drain the queue and overbook count.

---

## 15. Deploying to Vercel (dashboard)

The Vercel deployment is a **public demo** of the UI and API. It runs in **memory mode** (`memory` / `inline` / `local` / `console`): data lives inside the serverless function, so it **resets on cold starts** and separate function instances do not share data. **It is not the AWS architecture** — no queue, no DynamoDB, no autoscaling. Use Docker (Option B) or AWS to show the real design.

How it is wired ([`vercel.json`](vercel.json)): the build runs `npm run build` (builds `frontend/`) and serves `frontend/dist` as static files; `/api/(.*)` is rewritten to the single function [`api/index.js`](api/index.js), which default-exports the Express app; every other path falls back to `index.html` (client-side routing).

Steps:

1. Push this repo to GitHub.
2. Go to <https://vercel.com/new> → **Import Git Repository** → pick `fairseat-cse472` (grant Vercel access to the repo if asked).
3. **Framework Preset:** *Other*. Leave **Root Directory** as `./`. Build and output settings come from `vercel.json` — no overrides needed.
4. **Environment Variables** (recommended): add `JWT_SECRET` = a long random string. Nothing else is needed. (Without it the app still works but logs a warning and uses an insecure default.)
5. Click **Deploy**. When it finishes, open the URL, check `https://<your-app>.vercel.app/api/health` (`"platform": "vercel"`), and log in with `2390001` / `fairseat123`.
6. Put the URL in the **Live demo** line at the top of this README (replace `<VERCEL_URL>`), and replace `<GITHUB_USER>` in the Deploy button link.

Every push to `main` redeploys automatically. Alternatively, use the **Deploy with Vercel** button at the top.

---

## 16. AWS deployment plan (Learner Lab, from Dec 12)

The application code does not change — only environment variables and infrastructure.

1. **Network.** VPC `10.0.0.0/16` with 2 public and 2 private subnets in two AZs; Internet gateway; NAT gateway for the private subnets; route tables. Security groups chain: public ALB (80/443 from anywhere) → web SG (80 from the public ALB) → internal ALB SG (80 from the web SG) → app SG (3000 from the internal ALB); worker SG has no inbound rules.
2. **Data and messaging.**
   - DynamoDB tables `fairseat-Students` (PK `studentId`), `fairseat-Sections` (PK `sectionId`), `fairseat-Enrollments` (PK `studentId`, SK `sectionId`), `fairseat-Requests` (PK `requestId`), on-demand capacity. Create and seed from any instance in the VPC with `npm run db:tables` and `npm run db:seed` (`DATA_DRIVER=dynamodb`, no endpoint variables).
   - SQS standard queue `fairseat-register` with dead-letter queue `fairseat-register-dlq` (redrive `maxReceiveCount` 5, visibility timeout 30 s, receive wait 20 s).
   - SNS topic `fairseat-confirmations` with an e-mail subscription (confirm the subscription e-mail).
   - Cognito user pool + app client (finish `drivers/auth/cognito.js` with `aws-jwt-verify`); until then keep `AUTH_MODE=local`.
3. **Launch templates** (Amazon Linux 2023, `t3.micro`/`t3.small`, IAM instance profile **`LabInstanceProfile`** — never access keys). User data installs Node 22, clones the repo, runs `npm ci` and starts a systemd service:
   - **web:** `npm run build`, nginx serving `frontend/dist` and proxying `/api` to the **internal ALB** DNS name (same `nginx.conf` with the upstream changed).
   - **app:** `node backend/src/server.js` with `DATA_DRIVER=dynamodb QUEUE_DRIVER=sqs NOTIFY_MODE=sns SNS_TOPIC_ARN=... JWT_SECRET=... SERVE_STATIC=false FAIRSEAT_PLATFORM=ec2`.
   - **worker:** `node backend/src/worker.js` with the same variables.
4. **Load balancers and Auto Scaling groups.**
   - Public ALB → target group of the **web ASG** (public subnets), health check `/nginx-health`.
   - Internal ALB → target group of the **app ASG** (private subnets), health check `/api/health`.
   - **Worker ASG** (private subnets), no load balancer.
   - Min/desired/max, e.g. 2/2/4 for web and app, 1/1/4 for workers.
5. **CloudWatch alarms and scaling policies.**
   - Web and app ASGs: target tracking on **average CPU ≈ 50 %** (alarm at 70 %).
   - Worker ASG: step scaling on SQS **`ApproximateNumberOfMessagesVisible`** (e.g. > 100 → +1, > 500 → +2; < 10 for 5 min → −1).
   - Alarm on DLQ `ApproximateNumberOfMessagesVisible > 0`.
6. **Test and compare.** Run k6 against a single EC2 instance and then against the public ALB; record 502s, p95 latency, queue drain time and the `/api/stats` overbook count (must stay 0).
7. **Clean up** at the end of each lab session (ASGs to 0, delete the NAT gateway) to save Learner Lab credit.

---

## 17. Troubleshooting

| Problem | Fix |
|---|---|
| `EADDRINUSE: address already in use :::3000` (or 5173 / 8080) | Another process uses the port. **PowerShell:** `Get-NetTCPConnection -LocalPort 3000 \| Select-Object OwningProcess`, then `Stop-Process -Id <pid>`. **macOS/Linux:** `lsof -i :3000`, then `kill <pid>`. Or change the port: `$env:PORT=3001; npm run dev:api` (PowerShell) / `PORT=3001 npm run dev:api`, and set `API_PROXY_TARGET` for the Vite proxy. For Docker change `"8080:80"` in `docker-compose.yml`. |
| `error during connect ... docker_engine` / `Cannot connect to the Docker daemon` | Docker Desktop is not running. Start it and wait for "Engine running". On Windows make sure WSL 2 is installed (`wsl --status`, `wsl --update`) and the WSL 2 engine is enabled. |
| Docker build is very slow / runs out of memory on Windows | Give WSL 2 more memory (`%UserProfile%\.wslconfig`, e.g. `memory=4GB`) and restart it with `wsl --shutdown`. |
| `seed` keeps saying it is waiting for DynamoDB | Normal for the first seconds. If it never finishes: `docker compose logs dynamodb`, then `docker compose down` and `docker compose up --build` again. |
| `npm install` fails | Check that `node -v` is **20.19 or newer**. Delete `node_modules` (`Remove-Item -Recurse -Force node_modules` / `rm -rf node_modules`) and retry. |
| Line endings: git warns `LF will be replaced by CRLF`, or containers fail with `/bin/sh^M` | The warning is harmless. `.gitattributes` keeps `*.sh`, `*.conf` and `Dockerfile` as LF. If files were checked out before `.gitattributes` existed: `git rm --cached -r .` then `git reset --hard`. |
| PowerShell: `npm.ps1 cannot be loaded because running scripts is disabled` | Run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or call `npm.cmd` instead of `npm`. |
| PowerShell: setting variables | Use `$env:NAME="value"` (not `NAME=value cmd`). Example: `$env:PORT="3001"; npm start`. Remove with `Remove-Item Env:NAME`. `&&` works in PowerShell 7+; in Windows PowerShell 5.1 use `;`. |
| PowerShell: `curl` behaves oddly | In Windows PowerShell 5.1 `curl` is an alias of `Invoke-WebRequest`; use `curl.exe` or `Invoke-RestMethod` (see the API examples). |
| Logged out unexpectedly / `401` | The token expired (8 h) or the server restarted with a different `JWT_SECRET`. Log in again. |
| The Vercel demo "forgot" my registration | Expected: memory mode resets on cold starts and instances don't share memory. |

---

## 18. Team

| Name | Student ID |
|---|---|
| Zawadul Karim | 2330031 |
| Sunjoy Chandra Paul | 2330190 |
| Mahamud Hasan | 2331515 |

**Supervisor:** Dr. Rubaiyat Islam
**Course:** CSE472, Independent University, Bangladesh (IUB)
**Proposal:** [`docs/Project_Proposal_G3.pdf`](docs/Project_Proposal_G3.pdf)

> **Disclaimer:** All students, courses, sections, grades, faculty names and e-mail addresses in this project are **mock data** generated by a seeded random generator. No real student information is used. The e-mail domain `students.fairseat.test` is a reserved test domain.

Licensed under the [MIT License](LICENSE).
