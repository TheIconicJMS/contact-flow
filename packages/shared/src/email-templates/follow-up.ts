import type { OutboundEmail, SheetContactRow } from '../types.js';

/**
 * Render the follow-up email sent on the first Tuesday >= 7 days after contact added.
 * TO: the new contact, CC: the person who forwarded/sent the contact.
 */
export function renderFollowUpEmail(row: SheetContactRow): OutboundEmail {
  const contactFirstName = row.name.split(' ')[0] || row.name || 'there';
  const senderFirstName = row.senderName.split(' ')[0] || row.senderName;

  const subject = `Following up - ${senderFirstName}`;

  const bodyText = `Hi ${contactFirstName},

I hope you've been doing well since we last connected! I wanted to follow up and see if there might be a good time for us to chat.

${row.company ? `I've been thinking about what you shared regarding ${row.company} and would love to continue our conversation.` : `I'd love to continue our conversation and explore how we might collaborate.`}

Would you be open to a quick call or coffee sometime this week or next? Happy to work around your schedule.

Looking forward to hearing from you!

Best regards,
${row.senderName}`;

  const bodyHtml = `<div style="font-family: Arial, sans-serif; font-size: 14px; color: #333;">
  <p>Hi ${escapeHtml(contactFirstName)},</p>

  <p>I hope you've been doing well since we last connected! I wanted to follow up and see if there might be a good time for us to chat.</p>

  ${row.company ? `<p>I've been thinking about what you shared regarding ${escapeHtml(row.company)} and would love to continue our conversation.</p>` : `<p>I'd love to continue our conversation and explore how we might collaborate.</p>`}

  <p>Would you be open to a quick call or coffee sometime this week or next? Happy to work around your schedule.</p>

  <p>Looking forward to hearing from you!</p>

  <p>Best regards,<br/>
  ${escapeHtml(row.senderName)}</p>
</div>`;

  return {
    to: { name: row.name || null, email: row.email },
    cc: [{ name: row.senderName || null, email: row.sender }],
    subject,
    bodyText,
    bodyHtml,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
