// AWS SDK v3 client factories. SDK modules are loaded with dynamic import() so the
// memory/inline/console defaults (Vercel, quick local) never load the AWS SDK.
//
// Endpoints: when DYNAMODB_ENDPOINT / SQS_ENDPOINT / SNS_ENDPOINT are unset the SDK
// talks to real AWS (credentials from the default provider chain, e.g. the EC2
// LabInstanceProfile). When set, it talks to DynamoDB Local / ElasticMQ.

export async function createDynamoClients(config) {
  const [{ DynamoDBClient }, { DynamoDBDocumentClient }] = await Promise.all([
    import('@aws-sdk/client-dynamodb'),
    import('@aws-sdk/lib-dynamodb'),
  ]);
  const client = new DynamoDBClient({
    region: config.aws.region,
    endpoint: config.aws.dynamodbEndpoint,
    maxAttempts: 5,
  });
  const doc = DynamoDBDocumentClient.from(client, {
    marshallOptions: { removeUndefinedValues: true },
  });
  return { client, doc };
}

export async function createSqsClient(config) {
  const { SQSClient } = await import('@aws-sdk/client-sqs');
  return new SQSClient({ region: config.aws.region, endpoint: config.aws.sqsEndpoint, maxAttempts: 5 });
}

export async function createSnsClient(config) {
  const { SNSClient } = await import('@aws-sdk/client-sns');
  return new SNSClient({ region: config.aws.region, endpoint: config.aws.snsEndpoint, maxAttempts: 3 });
}
