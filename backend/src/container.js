// Builds the "context" (drivers + config) used by the API and the worker.
// AWS drivers are loaded with dynamic import() only when selected, so the default
// memory/inline/local/console setup never loads the AWS SDK.

import { getConfig } from './config.js';
import { createMemoryData } from './drivers/data/memory.js';
import { createInlineQueue } from './drivers/queue/inline.js';
import { createLocalAuth } from './drivers/auth/local.js';
import { createCognitoAuth } from './drivers/auth/cognito.js';
import { createConsoleNotifier } from './drivers/notify/console.js';
import { processRequest } from './services/registration.js';

async function createData(config) {
  if (config.dataDriver === 'dynamodb') {
    const { createDynamoData } = await import('./drivers/data/dynamodb.js');
    return createDynamoData(config);
  }
  return createMemoryData();
}

async function createQueue(config) {
  if (config.queueDriver === 'sqs') {
    const { createSqsQueue } = await import('./drivers/queue/sqs.js');
    return createSqsQueue(config);
  }
  return createInlineQueue();
}

async function createNotifier(config) {
  if (config.notifyMode === 'sns') {
    const { createSnsNotifier } = await import('./drivers/notify/sns.js');
    return createSnsNotifier(config);
  }
  return createConsoleNotifier();
}

/**
 * @param {object} [config]     defaults to the env-derived config
 * @param {object} [overrides]  inject drivers (used by tests)
 */
export async function createContainer(config = getConfig(), overrides = {}) {
  const t0 = Date.now();
  const data = overrides.data ?? (await createData(config));
  const queue = overrides.queue ?? (await createQueue(config));
  const notifier = overrides.notifier ?? (await createNotifier(config));
  const auth = overrides.auth ?? (config.authMode === 'cognito' ? createCognitoAuth(config) : createLocalAuth(config, data));

  const ctx = { config, data, queue, notifier, auth, startedAt: Date.now() };

  // Inline mode: the "queue" calls the processor directly inside the API request.
  if (typeof queue.setProcessor === 'function') {
    queue.setProcessor(async (message) => {
      try {
        await processRequest(ctx, message);
      } catch (err) {
        console.error(`[inline] processing ${message.requestId} failed:`, err);
        await data.finalizeRequest(message.requestId, 'error', 'Registration could not be processed. Please try again.');
      }
    });
  }

  if (config.nodeEnv !== 'test') {
    console.log(
      `[fairseat] drivers: data=${data.name} queue=${queue.name} auth=${auth.name} notify=${notifier.name} (ready in ${Date.now() - t0} ms)`,
    );
  }
  return ctx;
}
