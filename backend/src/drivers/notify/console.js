// Console notifier: prints the "confirmation email" to the log.
import { buildConfirmation } from './message.js';

export function createConsoleNotifier() {
  return {
    name: 'console',
    async sendConfirmation(payload) {
      const { subject, body, to } = buildConfirmation(payload);
      console.log(`[notify] 📧 To: ${to} | ${subject}\n${body.replace(/^/gm, '         ')}`);
    },
  };
}
