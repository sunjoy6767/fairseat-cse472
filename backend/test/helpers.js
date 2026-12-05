// Test helpers: an isolated in-memory context (memory data + inline queue) per test.
import { loadConfig } from '../src/config.js';
import { createContainer } from '../src/container.js';
import { createMemoryData } from '../src/drivers/data/memory.js';
import { createInlineQueue } from '../src/drivers/queue/inline.js';

export function testConfig() {
  return { ...loadConfig(), nodeEnv: 'test', dataDriver: 'memory', queueDriver: 'inline', authMode: 'local', notifyMode: 'console', jwtSecret: 'test-secret' };
}

/** Notifier that records confirmations instead of logging them. */
export function captureNotifier() {
  const sent = [];
  return { name: 'capture', sent, async sendConfirmation(p) { sent.push(p); } };
}

export async function createTestContext({ queue } = {}) {
  const notifier = captureNotifier();
  const ctx = await createContainer(testConfig(), {
    data: createMemoryData(),
    queue: queue ?? createInlineQueue(),
    notifier,
  });
  return { ctx, notifier };
}

export function testSection(overrides = {}) {
  return {
    sectionId: 'TEST-10',
    courseId: 'TST100',
    title: 'Concurrency Test',
    credits: 3,
    faculty: 'Test Faculty',
    schedule: 'Sun/Tue 08:00-09:30',
    room: 'BC0000',
    capacity: 10,
    seatsLeft: 10,
    prereqs: [],
    ...overrides,
  };
}

export const studentIds = (n, start = 2390001) => Array.from({ length: n }, (_, i) => String(start + i));
