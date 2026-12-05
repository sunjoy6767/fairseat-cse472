// SNS notifier: publishes the confirmation to SNS_TOPIC_ARN. Subscribe an email
// address to the topic (SNS sandbox) to receive the "confirmation email".
import { createSnsClient } from '../aws.js';
import { buildConfirmation } from './message.js';

export async function createSnsNotifier(config) {
  const { PublishCommand } = await import('@aws-sdk/client-sns');
  const client = await createSnsClient(config);
  const topicArn = config.sns.topicArn;
  if (!topicArn) console.warn('[notify] NOTIFY_MODE=sns but SNS_TOPIC_ARN is not set; confirmations will only be logged.');

  return {
    name: 'sns',
    async sendConfirmation(payload) {
      const { subject, body, to } = buildConfirmation(payload);
      if (!topicArn) {
        console.log(`[notify] (no topic) To: ${to} | ${subject}`);
        return;
      }
      const out = await client.send(
        new PublishCommand({
          TopicArn: topicArn,
          // SNS email subjects are limited to 100 characters.
          Subject: subject.slice(0, 100),
          Message: body,
          MessageAttributes: {
            studentId: { DataType: 'String', StringValue: payload.student.studentId },
            sectionId: { DataType: 'String', StringValue: payload.section.sectionId },
          },
        }),
      );
      console.log(`[notify] SNS published ${out.MessageId} for request ${payload.request.requestId}`);
    },
  };
}
