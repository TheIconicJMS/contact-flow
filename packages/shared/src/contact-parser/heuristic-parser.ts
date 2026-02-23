import type { ContactParseResult, ParsedContact } from '../types.js';

// Email pattern (simplified RFC 5322)
const EMAIL_REGEX = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;

// Phone patterns: US formats, international with +
const PHONE_REGEX =
  /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|\+\d{1,3}[-.\s]?\d{1,4}[-.\s]?\d{1,4}[-.\s]?\d{1,4}/g;

// Common introduction patterns
const INTRO_PATTERNS = [
  /(?:meet|introducing|this is|contact info for|contact details for|here(?:'s| is) .+?'s (?:contact|info))\s+([A-Z][a-z]+ [A-Z][a-z]+)/i,
  /([A-Z][a-z]+ [A-Z][a-z]+)\s*(?:'s contact|'s info|'s details)/i,
];

/**
 * Extract contact information from email text using regex heuristics.
 * Looks for emails, phone numbers, names in intro patterns and signatures.
 */
export function parseHeuristic(bodyText: string): ContactParseResult {
  const contacts: ParsedContact[] = [];

  // Strategy 1: Look for introduction patterns with nearby contact info
  const introContact = extractFromIntroduction(bodyText);
  if (introContact) {
    contacts.push(introContact);
  }

  // Strategy 2: Look for signature-block style contact info
  if (contacts.length === 0) {
    const sigContact = extractFromSignature(bodyText);
    if (sigContact) {
      contacts.push(sigContact);
    }
  }

  // Strategy 3: If we found no structured contacts, look for any email+name pair
  if (contacts.length === 0) {
    const scattered = extractScatteredContactInfo(bodyText);
    if (scattered) {
      contacts.push(scattered);
    }
  }

  return {
    contacts,
    source: 'heuristic',
    confidence: 'medium',
    rawText: bodyText,
  };
}

/**
 * Look for "meet John Smith" / "introducing Jane Doe" patterns
 * and then find email/phone near that mention.
 */
function extractFromIntroduction(text: string): ParsedContact | null {
  for (const pattern of INTRO_PATTERNS) {
    const match = pattern.exec(text);
    if (match?.[1]) {
      const name = match[1].trim();
      const [firstName, ...rest] = name.split(' ');
      const lastName = rest.join(' ');

      // Look for email and phone near the name mention (within 500 chars after)
      const afterName = text.slice(match.index);
      const nearbyText = afterName.slice(0, 500);
      const emails = nearbyText.match(EMAIL_REGEX);
      const phones = nearbyText.match(PHONE_REGEX);

      // Try to find company/title near the name
      const { company, title } = extractCompanyTitle(nearbyText);

      return {
        name,
        firstName: firstName || null,
        lastName: lastName || null,
        email: emails?.[0]?.toLowerCase() ?? null,
        phone: phones?.[0] ?? null,
        company,
        title,
      };
    }
  }
  return null;
}

/**
 * Look at the last 30 lines of the email for a signature block.
 * Signature blocks typically have concentrated contact info.
 */
function extractFromSignature(text: string): ParsedContact | null {
  const lines = text.split('\n');
  // Take last 30 lines as potential signature
  const sigLines = lines.slice(-30);
  const sigText = sigLines.join('\n');

  const emails = sigText.match(EMAIL_REGEX);
  const phones = sigText.match(PHONE_REGEX);

  if (!emails || emails.length === 0) return null;

  // The line before the email often has the name
  const emailLine = sigLines.findIndex((l) => emails[0] && l.includes(emails[0]));
  let name: string | null = null;
  let firstName: string | null = null;
  let lastName: string | null = null;

  if (emailLine > 0) {
    // Look at lines above the email for a name-like line
    for (let i = emailLine - 1; i >= Math.max(0, emailLine - 3); i--) {
      const line = sigLines[i].trim();
      // A name line is typically short (under 50 chars), has capital letters, no special chars
      if (line.length > 0 && line.length < 50 && /^[A-Z][a-z]+ [A-Z]/.test(line)) {
        name = line.split(/[,|]/, 1)[0].trim(); // Stop at comma or pipe (often title follows)
        const parts = name.split(' ');
        firstName = parts[0] || null;
        lastName = parts.slice(1).join(' ') || null;
        break;
      }
    }
  }

  const { company, title } = extractCompanyTitle(sigText);

  return {
    name,
    firstName,
    lastName,
    email: emails[0].toLowerCase(),
    phone: phones?.[0] ?? null,
    company,
    title,
  };
}

/**
 * Last resort: find any email in the text and try to associate a name with it.
 */
function extractScatteredContactInfo(text: string): ParsedContact | null {
  const emails = text.match(EMAIL_REGEX);
  if (!emails || emails.length === 0) return null;

  const phones = text.match(PHONE_REGEX);

  // Try to find a name near the first email
  const emailIndex = text.indexOf(emails[0]);
  const context = text.slice(Math.max(0, emailIndex - 200), emailIndex + 200);

  let name: string | null = null;
  let firstName: string | null = null;
  let lastName: string | null = null;

  // Look for "Name: ..." or a capitalized name pattern near the email
  const nameMatch = context.match(
    /(?:name:\s*|from:\s*)([A-Z][a-z]+ [A-Z][a-z]+)/i,
  );
  if (nameMatch?.[1]) {
    name = nameMatch[1];
    const parts = name.split(' ');
    firstName = parts[0] || null;
    lastName = parts.slice(1).join(' ') || null;
  }

  return {
    name,
    firstName,
    lastName,
    email: emails[0].toLowerCase(),
    phone: phones?.[0] ?? null,
    company: null,
    title: null,
  };
}

/**
 * Try to extract company and title from a block of text.
 */
function extractCompanyTitle(text: string): {
  company: string | null;
  title: string | null;
} {
  let company: string | null = null;
  let title: string | null = null;

  // Common title keywords
  const titlePatterns = [
    /\b(CEO|CTO|CFO|COO|VP|Director|Manager|Engineer|Developer|Designer|Analyst|Consultant|Partner|Founder|President|Head of \w+)\b/i,
  ];

  for (const pattern of titlePatterns) {
    const match = pattern.exec(text);
    if (match) {
      title = match[1];
      break;
    }
  }

  // Company: look for "at [Company]" or "Company Name" patterns
  const atCompany = text.match(/(?:at|@)\s+([A-Z][A-Za-z0-9\s&.]+?)(?:\n|,|\.|$)/);
  if (atCompany?.[1]) {
    company = atCompany[1].trim();
  }

  return { company, title };
}
