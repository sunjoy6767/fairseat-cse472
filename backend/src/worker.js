// Queue worker: a separate long-running process that drains the SQS "waiting room".
//
//   - long polling: WaitTimeSeconds 20, MaxNumberOfMessages 10
//   - each message is deleted ONLY after it has been processed successfully
//   - failures are left on the queue; SQS redelivers them after the visibility
//     timeout and moves them to the dead-letter queue after maxReceiveCount
//   - SIGTERM/SIGINT: stop polling, finish in-flight messages, exit cleanly
//
// Scale out locally with: docker compose up --scale worker=3

import './lib/env.js'; // must stay first: loads .env before config is read
import os from 'node:os';
import { getConfig } from './config.js';
import { createContainer } from './container.js';
import { processRequest } from './services/registration.js';

const config = getConfig();
if (config.queueDriver !== 'sqs') {
  console.error('[worker] QUEUE_DRIVER must be "sqs" to run the worker (inline mode processes requests inside the API).');
  process.exit(1);
}

const workerId = `${os.hostname()}:${process.pid}`;
const MAX_RECEIVES = Number(process.env.SQS_MAX_RECEIVES ?? 5); // keep in sync with the DLQ redrive policy
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ctx = await createContainer(config);
const { queue, data } = ctx;
const stats = { processed: 0, confirmed: 0, full: 0, duplicate: 0, skipped: 0, failed: 0 };

let stopping = false;
const abort = new AbortController();

async function handle(message) {
  let body;
  try {
    body = JSON.parse(message.Body);
  } catch {
    console.error(`[worker] dropping malformed message ${message.MessageId}`);
    await queue.delete(message.ReceiptHandle);
    return;
  }

  try {
    const result = await processRequest(ctx, body);
    await queue.delete(message.ReceiptHandle); // delete only after successful processing
    stats.processed++;
    if (result.skipped) stats.skipped++;
    else stats[result.status] = (stats[result.status] ?? 0) + 1;
    console.log(`[worker ${workerId}] ${body.requestId} student=${body.studentId} section=${body.sectionId} -> ${result.status}${result.skipped ? ' (skipped, already processed)' : ''}`);
  } catch (err) {
    stats.failed++;
    const receives = Number(message.Attributes?.ApproximateReceiveCount ?? 1);
    console.error(`[worker ${workerId}] ${body.requestId} failed (attempt ${receives}/${MAX_RECEIVES}): ${err.message}`);
    if (receives >= MAX_RECEIVES) {
      // Last attempt: tell the student instead of leaving them in the waiting room.
      // The message itself goes to the dead-letter queue for inspection.
      await data
        .finalizeRequest(body.requestId, 'error', 'Registration could not be processed. Please try again.')
        .catch(() => {});
    }
  }
}

async function run() {
  console.log(`[worker ${workerId}] polling ${config.sqs.queueName} (wait=${config.sqs.waitTimeSeconds}s, batch=${config.sqs.maxMessages})`);
  while (!stopping) {
    let messages;
    try {
      messages = await queue.receive({ signal: abort.signal });
    } catch (err) {
      if (stopping) break;
      console.error(`[worker ${workerId}] receive failed (${err.name}: ${err.message}); retrying in 2s`);
      await sleep(2000);
      continue;
    }
    if (messages.length) await Promise.allSettled(messages.map(handle));
  }
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker ${workerId}] ${signal} received: finishing in-flight messages...`);
  abort.abort(); // cancel the current long poll
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

const heartbeat = setInterval(() => console.log(`[worker ${workerId}] stats ${JSON.stringify(stats)}`), 30_000);
heartbeat.unref();

await run();
console.log(`[worker ${workerId}] stopped cleanly. ${JSON.stringify(stats)}`);
process.exit(0);
