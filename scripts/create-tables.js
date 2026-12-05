// Creates the four FairSeat DynamoDB tables (idempotent).
// Retries until DynamoDB (Local) is reachable, so it is safe as a Docker one-shot job.
//
//   Docker:   runs automatically in the "seed" service
//   Manually: DATA_DRIVER=dynamodb DYNAMODB_ENDPOINT=http://localhost:8000 npm run db:tables
//   AWS:      unset DYNAMODB_ENDPOINT; credentials come from the instance profile

import '../backend/src/lib/env.js';
import { CreateTableCommand, ListTablesCommand, waitUntilTableExists } from '@aws-sdk/client-dynamodb';
import { loadConfig } from '../backend/src/config.js';
import { createDynamoClients } from '../backend/src/drivers/aws.js';

const config = loadConfig();
const { client } = await createDynamoClients(config);
const T = config.tables;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitForDynamo(maxAttempts = 60) {
  for (let attempt = 1; ; attempt++) {
    try {
      const out = await client.send(new ListTablesCommand({}));
      return out.TableNames ?? [];
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      console.log(`[tables] DynamoDB not reachable yet (${err.name}); retry ${attempt}/${maxAttempts}...`);
      await sleep(2000);
    }
  }
}

const definitions = [
  { TableName: T.students, KeySchema: [{ AttributeName: 'studentId', KeyType: 'HASH' }], AttributeDefinitions: [{ AttributeName: 'studentId', AttributeType: 'S' }] },
  { TableName: T.sections, KeySchema: [{ AttributeName: 'sectionId', KeyType: 'HASH' }], AttributeDefinitions: [{ AttributeName: 'sectionId', AttributeType: 'S' }] },
  {
    TableName: T.enrollments,
    KeySchema: [
      { AttributeName: 'studentId', KeyType: 'HASH' },
      { AttributeName: 'sectionId', KeyType: 'RANGE' },
    ],
    AttributeDefinitions: [
      { AttributeName: 'studentId', AttributeType: 'S' },
      { AttributeName: 'sectionId', AttributeType: 'S' },
    ],
  },
  { TableName: T.requests, KeySchema: [{ AttributeName: 'requestId', KeyType: 'HASH' }], AttributeDefinitions: [{ AttributeName: 'requestId', AttributeType: 'S' }] },
];

console.log(`[tables] endpoint: ${config.aws.dynamodbEndpoint ?? `AWS (${config.aws.region})`}`);
const existing = new Set(await waitForDynamo());

for (const def of definitions) {
  if (existing.has(def.TableName)) {
    console.log(`[tables] ${def.TableName} already exists`);
    continue;
  }
  await client.send(new CreateTableCommand({ ...def, BillingMode: 'PAY_PER_REQUEST' }));
  await waitUntilTableExists({ client, maxWaitTime: 60 }, { TableName: def.TableName });
  console.log(`[tables] created ${def.TableName}`);
}
console.log('[tables] done');
