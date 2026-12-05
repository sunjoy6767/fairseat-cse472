// Seeds DynamoDB with the same deterministic mock data the memory driver uses:
// 2,000 students, 80 sections. Retries until DynamoDB is reachable.
//
// Skips if Sections already has data (so restarting Docker never resets seats while
// enrollments exist). Set SEED_FORCE=1 to overwrite sections/students AND clear
// Enrollments + Requests.

import '../backend/src/lib/env.js';
import { ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { loadConfig } from '../backend/src/config.js';
import { createDynamoClients } from '../backend/src/drivers/aws.js';
import { generateMockData } from '../backend/src/data/mockData.js';

const config = loadConfig();
const { client, doc } = await createDynamoClients(config);
const T = config.tables;
const force = ['1', 'true', 'yes'].includes(String(process.env.SEED_FORCE ?? '').toLowerCase());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForTables(maxAttempts = 60) {
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await client.send(new ListTablesCommand({}));
      const names = new Set(out.TableNames ?? []);
      if (Object.values(T).every((t) => names.has(t))) return;
      throw new Error('tables missing (run scripts/create-tables.js first)');
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      console.log(`[seed] waiting for DynamoDB tables (${err.message}); retry ${attempt}/${maxAttempts}...`);
      await sleep(2000);
    }
  }
}

async function batchWrite(table, requests) {
  const chunks = [];
  for (let i = 0; i < requests.length; i += 25) chunks.push(requests.slice(i, i + 25));
  let done = 0;
  const CONCURRENCY = 8;
  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    await Promise.all(
      chunks.slice(i, i + CONCURRENCY).map(async (chunk) => {
        let pending = { [table]: chunk };
        for (let attempt = 0; pending && Object.keys(pending).length; attempt++) {
          const out = await doc.send(new BatchWriteCommand({ RequestItems: pending }));
          pending = out.UnprocessedItems && Object.keys(out.UnprocessedItems).length ? out.UnprocessedItems : null;
          if (pending) await sleep(Math.min(2000, 100 * 2 ** attempt));
        }
        done += chunk.length;
      }),
    );
  }
  return done;
}

async function scanKeys(table, keyNames) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const out = await doc.send(new ScanCommand({ TableName: table, ProjectionExpression: keyNames.join(', '), ExclusiveStartKey }));
    items.push(...(out.Items ?? []));
    ExclusiveStartKey = out.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

await waitForTables();

const existing = await doc.send(new ScanCommand({ TableName: T.sections, Limit: 1 }));
if ((existing.Items ?? []).length > 0 && !force) {
  console.log('[seed] Sections already seeded; skipping (set SEED_FORCE=1 to reset).');
  process.exit(0);
}

if (force) {
  const enrollments = await scanKeys(T.enrollments, ['studentId', 'sectionId']);
  const requests = await scanKeys(T.requests, ['requestId']);
  await batchWrite(T.enrollments, enrollments.map((Key) => ({ DeleteRequest: { Key } })));
  await batchWrite(T.requests, requests.map((Key) => ({ DeleteRequest: { Key } })));
  console.log(`[seed] cleared ${enrollments.length} enrollments and ${requests.length} requests`);
}

const t0 = Date.now();
const { sections, students } = generateMockData();
const nSections = await batchWrite(T.sections, sections.map((Item) => ({ PutRequest: { Item } })));
const nStudents = await batchWrite(T.students, students.map((Item) => ({ PutRequest: { Item } })));
console.log(`[seed] wrote ${nSections} sections and ${nStudents} students in ${Date.now() - t0} ms`);
console.log('[seed] demo logins: 2390001 / fairseat123, 2390002 / fairseat123');
