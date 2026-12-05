// Shared text for the registration confirmation (console log or SNS email).
export function buildConfirmation({ student, section, request }) {
  const subject = `FairSeat: seat confirmed in ${section.courseId} (${section.sectionId})`;
  const body = [
    `Hello ${student.name},`,
    '',
    `Your seat is confirmed in ${section.courseId} ${section.title}, section ${section.sectionId}.`,
    `Faculty: ${section.faculty} | Schedule: ${section.schedule} | Room: ${section.room}`,
    `Request ID: ${request.requestId}`,
    '',
    'FairSeat - a fair seat instead of a 502.',
  ].join('\n');
  return { subject, body, to: student.email };
}
