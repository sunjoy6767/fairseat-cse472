// Inline "queue": processes each registration immediately inside the API request.
// Used for quick local mode, tests and the Vercel demo (no separate worker exists there).

export function createInlineQueue() {
  let processor = null;
  let processed = 0;
  let failed = 0;

  return {
    name: 'inline',
    inline: true,

    setProcessor(fn) {
      processor = fn;
    },

    async enqueue(message) {
      if (!processor) throw new Error('Inline queue has no processor');
      try {
        await processor(message);
        processed++;
      } catch (err) {
        failed++;
        throw err;
      }
    },

    async info() {
      return { driver: 'inline', visible: 0, inFlight: 0, deadLetter: 0, processed, failed };
    },
  };
}
