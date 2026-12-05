// Central configuration. Every runtime mode (quick local, Docker, Vercel, AWS)
// is selected ONLY through environment variables read here.
// With zero env vars the app runs fully in memory (the Vercel demo mode).

const DEV_JWT_SECRET = 'fairseat-dev-secret-change-me';

function pick(name, allowed, fallback) {
  const raw = (process.env[name] ?? '').trim().toLowerCase();
  if (!raw) return fallback;
  if (!allowed.includes(raw)) {
    throw new Error(`Invalid ${name}="${raw}". Allowed values: ${allowed.join(', ')}`);
  }
  return raw;
}

function int(name, fallback) {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

export function loadConfig() {
  const tablePrefix = process.env.TABLE_PREFIX ?? 'fairseat-';
  const jwtSecretFromEnv = process.env.JWT_SECRET?.trim();

  return {
    port: int('PORT', 3000),
    nodeEnv: process.env.NODE_ENV ?? 'development',
    onVercel: Boolean(process.env.VERCEL),

    // Driver selection
    dataDriver: pick('DATA_DRIVER', ['memory', 'dynamodb'], 'memory'),
    queueDriver: pick('QUEUE_DRIVER', ['inline', 'sqs'], 'inline'),
    authMode: pick('AUTH_MODE', ['local', 'cognito'], 'local'),
    notifyMode: pick('NOTIFY_MODE', ['console', 'sns'], 'console'),

    // Auth
    jwtSecret: jwtSecretFromEnv || DEV_JWT_SECRET,
    jwtSecretIsDefault: !jwtSecretFromEnv,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',

    // AWS (endpoints unset => real AWS)
    aws: {
      region: process.env.AWS_REGION || 'us-east-1',
      dynamodbEndpoint: process.env.DYNAMODB_ENDPOINT || undefined,
      sqsEndpoint: process.env.SQS_ENDPOINT || undefined,
      snsEndpoint: process.env.SNS_ENDPOINT || undefined,
    },
    tables: {
      students: process.env.STUDENTS_TABLE || `${tablePrefix}Students`,
      sections: process.env.SECTIONS_TABLE || `${tablePrefix}Sections`,
      enrollments: process.env.ENROLLMENTS_TABLE || `${tablePrefix}Enrollments`,
      requests: process.env.REQUESTS_TABLE || `${tablePrefix}Requests`,
    },
    sqs: {
      queueName: process.env.SQS_QUEUE_NAME || 'fairseat-register',
      queueUrl: process.env.SQS_QUEUE_URL || undefined,
      dlqName: process.env.SQS_DLQ_NAME || 'fairseat-register-dlq',
      waitTimeSeconds: int('SQS_WAIT_TIME_SECONDS', 20),
      maxMessages: int('SQS_MAX_MESSAGES', 10),
      visibilityTimeout: int('SQS_VISIBILITY_TIMEOUT', 30),
    },
    sns: {
      topicArn: process.env.SNS_TOPIC_ARN || undefined,
    },
    cognito: {
      userPoolId: process.env.COGNITO_USER_POOL_ID || undefined,
      clientId: process.env.COGNITO_CLIENT_ID || undefined,
    },
  };
}

let cached;
let warned = false;

/** Process-wide config (memoized). Logs a warning once if JWT_SECRET is missing. */
export function getConfig() {
  if (!cached) cached = loadConfig();
  if (!warned && cached.jwtSecretIsDefault && cached.nodeEnv !== 'test') {
    warned = true;
    console.warn('[config] WARNING: JWT_SECRET is not set; using an insecure development secret. Set JWT_SECRET in production (e.g. Vercel → Settings → Environment Variables).');
  }
  return cached;
}
