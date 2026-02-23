import vCard from 'vcf';
import type { ContactParseResult, ParsedContact } from '../types.js';

/**
 * Scan email body text for inline vCard blocks (BEGIN:VCARD...END:VCARD)
 * and parse any found contacts.
 */
export function parseInlineVcard(bodyText: string): ContactParseResult {
  const contacts: ParsedContact[] = [];
  const vcardBlocks = extractVcardBlocks(bodyText);

  for (const block of vcardBlocks) {
    try {
      const normalized = normalizeToCrlf(block);
      const cards = vCard.parse(normalized);
      for (const card of cards) {
        const contact = extractContactFromCard(card);
        if (contact.email || contact.name) {
          contacts.push(contact);
        }
      }
    } catch {
      // Malformed vCard block, skip it
    }
  }

  return {
    contacts,
    source: 'inline-vcard',
    confidence: 'high',
    rawText: vcardBlocks.join('\n\n'),
  };
}

/**
 * Extract all BEGIN:VCARD...END:VCARD blocks from text.
 */
function extractVcardBlocks(text: string): string[] {
  const blocks: string[] = [];
  const regex = /BEGIN:VCARD[\s\S]*?END:VCARD/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    blocks.push(match[0]);
  }

  return blocks;
}

function extractContactFromCard(card: vCard): ParsedContact {
  const fn = getProperty(card, 'fn');
  const n = getProperty(card, 'n');
  const email = getProperty(card, 'email');
  const tel = getProperty(card, 'tel');
  const org = getProperty(card, 'org');
  const title = getProperty(card, 'title');

  let firstName: string | null = null;
  let lastName: string | null = null;

  if (n) {
    const parts = n.split(';');
    lastName = parts[0]?.trim() || null;
    firstName = parts[1]?.trim() || null;
  }

  return {
    name: fn?.trim() || null,
    firstName,
    lastName,
    email: email?.replace(/^mailto:/i, '').trim().toLowerCase() || null,
    phone: tel?.trim() || null,
    company: org?.trim() || null,
    title: title?.trim() || null,
  };
}

function normalizeToCrlf(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
}

function getProperty(card: vCard, name: string): string | null {
  const prop = card.get(name);
  if (!prop) return null;
  if (Array.isArray(prop)) {
    return prop[0]?.valueOf()?.toString() ?? null;
  }
  return prop.valueOf()?.toString() ?? null;
}
