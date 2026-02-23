import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseInlineVcard } from '../../../packages/shared/src/contact-parser/inline-vcard-parser.js';

const fixturesDir = resolve(__dirname, '../../fixtures');

describe('inline-vcard-parser', () => {
  it('extracts a vCard block from email body text', () => {
    const text = readFileSync(
      resolve(fixturesDir, 'sample-email-with-inline-vcard.txt'),
      'utf-8',
    );
    const result = parseInlineVcard(text);

    expect(result.source).toBe('inline-vcard');
    expect(result.confidence).toBe('high');
    expect(result.contacts).toHaveLength(1);

    const contact = result.contacts[0];
    expect(contact.name).toBe('Michael Torres');
    expect(contact.email).toBe('mtorres@innovate.co');
    expect(contact.company).toBe('Innovate Co');
    expect(contact.title).toBe('Head of Partnerships');
  });

  it('returns empty contacts when no vCard blocks are present', () => {
    const text = 'Just a regular email with no vCard content.';
    const result = parseInlineVcard(text);
    expect(result.contacts).toHaveLength(0);
  });

  it('handles multiple vCard blocks in one email', () => {
    const text = `
Here are the contacts:

BEGIN:VCARD
VERSION:4.0
FN:Person One
EMAIL:one@test.com
END:VCARD

BEGIN:VCARD
VERSION:4.0
FN:Person Two
EMAIL:two@test.com
END:VCARD
    `;
    const result = parseInlineVcard(text);
    expect(result.contacts).toHaveLength(2);
    expect(result.contacts[0].email).toBe('one@test.com');
    expect(result.contacts[1].email).toBe('two@test.com');
  });
});
