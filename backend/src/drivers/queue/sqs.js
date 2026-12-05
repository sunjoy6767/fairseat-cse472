// SQS queue driver (ElasticMQ locally, Amazon SQS on AWS).
// The API only enqueues; the separate worker process (src/worker.js) receives,
// processes and deletes messages.

import { createSqsClient } from '../aws.js';

export async function createSqsQueue(config) {
  const sqsLib = await import('@aws-sdk/client-sqs');
  const { SendMessageCommand, ReceiveMessageCommand, DeleteMessageCommand, GetQueueUrlCommand, GetQueueAttributesCommand } = sqsLib;
  const client = await createSqsClient(config);
  const { sqs } = config;

  const urlCache = new Map();
  async function urlFor(name) {
    if (!urlCache.has(name)) {
      const out = await client.send(new GetQueueUrlCommand({ QueueName: name }));
      urlCache.set(name, out.QueueUrl);
    }
    return urlCache.get(name);
  }
  const queueUrl = async () => sqs.queueUrl ?? urlFor(sqs.queueName);

  async function depth(url) {
    const out = await client.send(
      new GetQueueAttributesCommand({
        QueueUrl: url,
        AttributeNames: ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible'],
      }),
    );
    const a = out.Attributes ?? {};
    return {
      visible: Number(a.ApproximateNumberOfMessages ?? 0),
      inFlight: Number(a.ApproximateNumberOfMessagesNotVisible ?? 0),
    };
  }

  return {
    name: 'sqs',
    inline: false,
    client,
    queueUrl,

    async enqueue(message) {
      await client.send(
        new SendMessageCommand({
          QueueUrl: await queueUrl(),
          MessageBody: JSON.stringify(message),
          MessageAttributes: { type: { DataType: 'String', StringValue: 'register' } },
        }),
      );
    },

    /** Long-poll for up to `maxMessages`. Pass an AbortSignal to cancel on shutdown. */
    async receive({ signal } = {}) {
      const out = await client.send(
        new ReceiveMessageCommand({
          QueueUrl: await queueUrl(),
          MaxNumberOfMessages: sqs.maxMessages,
          WaitTimeSeconds: sqs.waitTimeSeconds,
          VisibilityTimeout: sqs.visibilityTimeout,
          MessageSystemAttributeNames: ['ApproximateReceiveCount'],
        }),
        { abortSignal: signal },
      );
      return out.Messages ?? [];
    },

    async delete(receiptHandle) {
      await client.send(new DeleteMessageCommand({ QueueUrl: await queueUrl(), ReceiptHandle: receiptHandle }));
    },

    async info() {
      const main = await depth(await queueUrl());
      let deadLetter = null;
      try {
        deadLetter = (await depth(await urlFor(sqs.dlqName))).visible;
      } catch {
        deadLetter = null; // DLQ not configured
      }
      return { driver: 'sqs', queue: sqs.queueName, ...main, deadLetter };
    },
  };
}
