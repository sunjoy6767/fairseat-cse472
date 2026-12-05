// DynamoDB data driver (DynamoDB Local in Docker, real DynamoDB on AWS).
//
// The heart of FairSeat is enroll(): ONE TransactWriteItems call that
//   (a) decrements Sections.seatsLeft with ConditionExpression seatsLeft > 0
//   (b) puts the Enrollment with attribute_not_exists (blocks double registration)
// Both succeed or neither does, so a section can never go below zero seats.

import { createDynamoClients } from '../aws.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function createDynamoData(config) {
  const lib = await import('@aws-sdk/lib-dynamodb');
  const { GetCommand, PutCommand, UpdateCommand, QueryCommand, ScanCommand, TransactWriteCommand } = lib;
  const { doc } = await createDynamoClients(config);
  const T = config.tables;

  async function scanAll(params) {
    const items = [];
    let ExclusiveStartKey;
    do {
      const out = await doc.send(new ScanCommand({ ...params, ExclusiveStartKey }));
      items.push(...(out.Items ?? []));
      ExclusiveStartKey = out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }

  async function getEnrollment(studentId, sectionId) {
    const out = await doc.send(new GetCommand({ TableName: T.enrollments, Key: { studentId, sectionId }, ConsistentRead: true }));
    return out.Item;
  }

  return {
    name: 'dynamodb',
    doc,

    async getStudent(studentId) {
      const out = await doc.send(new GetCommand({ TableName: T.students, Key: { studentId: String(studentId) } }));
      return out.Item;
    },
    async putStudent(student) {
      await doc.send(new PutCommand({ TableName: T.students, Item: student }));
    },

    async listSections() {
      const items = await scanAll({ TableName: T.sections, ConsistentRead: true });
      return items.sort((a, b) => a.sectionId.localeCompare(b.sectionId, 'en', { numeric: true }));
    },
    async getSection(sectionId) {
      const out = await doc.send(new GetCommand({ TableName: T.sections, Key: { sectionId }, ConsistentRead: true }));
      return out.Item;
    },
    async putSection(section) {
      await doc.send(new PutCommand({ TableName: T.sections, Item: section }));
    },

    async listEnrollmentsByStudent(studentId) {
      const out = await doc.send(
        new QueryCommand({
          TableName: T.enrollments,
          KeyConditionExpression: 'studentId = :s',
          ExpressionAttributeValues: { ':s': studentId },
          ConsistentRead: true,
        }),
      );
      return out.Items ?? [];
    },
    async countEnrollmentsBySection() {
      const items = await scanAll({ TableName: T.enrollments, ProjectionExpression: 'sectionId', ConsistentRead: true });
      const counts = {};
      for (const e of items) counts[e.sectionId] = (counts[e.sectionId] ?? 0) + 1;
      return counts;
    },

    async enroll({ studentId, sectionId, courseId, requestId }) {
      const MAX_ATTEMPTS = 8;
      for (let attempt = 1; ; attempt++) {
        try {
          await doc.send(
            new TransactWriteCommand({
              TransactItems: [
                {
                  Update: {
                    TableName: T.sections,
                    Key: { sectionId },
                    UpdateExpression: 'SET seatsLeft = seatsLeft - :one',
                    ConditionExpression: 'attribute_exists(sectionId) AND seatsLeft > :zero',
                    ExpressionAttributeValues: { ':one': 1, ':zero': 0 },
                  },
                },
                {
                  Put: {
                    TableName: T.enrollments,
                    Item: { studentId, sectionId, courseId, requestId, createdAt: new Date().toISOString() },
                    ConditionExpression: 'attribute_not_exists(studentId)',
                  },
                },
              ],
            }),
          );
          return 'confirmed';
        } catch (err) {
          if (err.name !== 'TransactionCanceledException') throw err;
          const codes = (err.CancellationReasons ?? []).map((r) => r?.Code ?? 'None');
          const [seatCode, enrollCode] = codes;

          // Enrollment already exists: either a real duplicate, or this same request
          // was already applied (SQS at-least-once redelivery) => idempotent success.
          if (enrollCode === 'ConditionalCheckFailed') {
            const existing = await getEnrollment(studentId, sectionId);
            return existing?.requestId === requestId ? 'confirmed' : 'duplicate';
          }
          if (seatCode === 'ConditionalCheckFailed') {
            const section = await this.getSection(sectionId);
            return section ? 'full' : 'not_found';
          }
          // TransactionConflict / throttling under heavy contention: back off and retry.
          if (attempt >= MAX_ATTEMPTS) throw err;
          await sleep(Math.min(1000, 25 * 2 ** attempt) * (0.5 + Math.random()));
        }
      }
    },

    async createRequest(request) {
      await doc.send(new PutCommand({ TableName: T.requests, Item: request }));
    },
    async getRequest(requestId) {
      const out = await doc.send(new GetCommand({ TableName: T.requests, Key: { requestId }, ConsistentRead: true }));
      return out.Item;
    },
    async finalizeRequest(requestId, status, message) {
      try {
        await doc.send(
          new UpdateCommand({
            TableName: T.requests,
            Key: { requestId },
            UpdateExpression: 'SET #s = :status, #m = :message, updatedAt = :now',
            ConditionExpression: '#s = :queued',
            ExpressionAttributeNames: { '#s': 'status', '#m': 'message' },
            ExpressionAttributeValues: { ':status': status, ':message': message, ':now': new Date().toISOString(), ':queued': 'queued' },
          }),
        );
        return true;
      } catch (err) {
        if (err.name === 'ConditionalCheckFailedException') return false;
        throw err;
      }
    },
    async countRequestsByStatus() {
      const items = await scanAll({
        TableName: T.requests,
        ProjectionExpression: '#s',
        ExpressionAttributeNames: { '#s': 'status' },
      });
      const counts = {};
      for (const r of items) counts[r.status] = (counts[r.status] ?? 0) + 1;
      return counts;
    },
  };
}
