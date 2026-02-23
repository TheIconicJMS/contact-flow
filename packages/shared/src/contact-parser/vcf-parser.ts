import vCard from 'vcf';
import type { ContactParseResult, ParsedContact } from '../types.js';

/**
 * Parse contacts from a .vcf file buffer.
 * Supports vCard 3.0 and 4.0 formats.
 * A single .vcf file may contain multiple contacts.
 */
export function parseVcf(data: Buffer): ContactParseResult {
  const raw = data.toString('utf-8').trim();
  const contacts: ParsedContact[] = [];

  if (!raw || !raw.includes('BEGIN:VCARD')) {
    return { contacts, source: 'vcf-attachment', confidence: 'high', rawText: raw };
  }

  // vcf library requires CRLF line endings
  const text = normalizeToCrlf(raw);
  const cards = vCard.parse(text);

  for (const card of cards) {
    const contact = extractContactFromCard(card);
    if (contact.email || contact.name) {
      contacts.push(contact);
    }
  }

  return {
    contacts,
    source: 'vcf-attachment',
    confidence: 'high',
    rawText: text,
  };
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
    // N property format: LastName;FirstName;MiddleName;Prefix;Suffix
    const parts = n.split(';');
    lastName = parts[0]?.trim() || null;
    firstName = parts[1]?.trim() || null;
  }

  return {
    name: fn?.trim() || null,
    firstName,
    lastName,
    email: cleanEmail(email),
    phone: tel?.trim() || null,
    company: org?.trim() || null,
    title: title?.trim() || null,
  };
}

function getProperty(card: vCard, name: string): string | null {
  const prop = card.get(name);
  if (!prop) return null;

  // card.get can return an array if multiple values exist
  if (Array.isArray(prop)) {
    return prop[0]?.valueOf()?.toString() ?? null;
  }

  return prop.valueOf()?.toString() ?? null;
}

/**
 * Normalize line endings to CRLF as required by the vcf library (RFC 6350).
 */
function normalizeToCrlf(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
}

function cleanEmail(raw: string | null): string | null {
  if (!raw) return null;
  // Remove mailto: prefix if present
  const cleaned = raw.replace(/^mailto:/i, '').trim().toLowerCase();
  return cleaned || null;
}
