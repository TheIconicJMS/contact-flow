import type { OutboundEmail, SheetContactRow } from '../types.js';

/**
 * Render the first contact email sent ~1 hour after the contact is added.
 * TO: the new contact, CC: the person who forwarded/sent the contact.
 */
export function renderFirstContactEmail(row: SheetContactRow): OutboundEmail {
  const contactFirstName = row.name.split(' ')[0] || row.name || 'there';
  const senderFirstName = row.senderName.split(' ')[0] || row.senderName;

  const subject = `Great meeting you${row.company ? ` - ${senderFirstName} from our conversation` : ''}`;

  const bodyText = `Hi ${contactFirstName},

It was great meeting you! ${senderFirstName} wanted to make sure we stayed connected.

${row.company ? `I understand you're with ${row.company}${row.title ? ` as ${row.title}` : ''} - that's great.` : ''}

I'd love to stay in touch and explore any ways we might be able to help each other. Please don't hesitate to reach out if there's anything I can do for you.

Looking forward to connecting further!

Best regards,
${row.senderName}`;

  const bodyHtml = `<div style="font-family: Arial, sans-serif; font-size: 14px; color: #333;">
  <p>Hi ${escapeHtml(contactFirstName)},</p>

  <p>It was great meeting you! ${escapeHtml(senderFirstName)} wanted to make sure we stayed connected.</p>

  ${row.company ? `<p>I understand you're with ${escapeHtml(row.company)}${row.title ? ` as ${escapeHtml(row.title)}` : ''} - that's great.</p>` : ''}

  <p>I'd love to stay in touch and explore any ways we might be able to help each other. Please don't hesitate to reach out if there's anything I can do for you.</p>

  <p>Looking forward to connecting further!</p>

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
