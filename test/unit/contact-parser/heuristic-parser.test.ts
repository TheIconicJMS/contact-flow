import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseHeuristic } from '../../../packages/shared/src/contact-parser/heuristic-parser.js';

const fixturesDir = resolve(__dirname, '../../fixtures');

describe('heuristic-parser', () => {
  it('extracts contact info from an email signature', () => {
    const text = readFileSync(
      resolve(fixturesDir, 'sample-email-with-signature.txt'),
      'utf-8',
    );
    const result = parseHeuristic(text);

    expect(result.source).toBe('heuristic');
    expect(result.confidence).toBe('medium');
    expect(result.contacts).toHaveLength(1);

    const contact = result.contacts[0];
    expect(contact.email).toBe('sarah.chen@globaltech.com');
    expect(contact.name).toBe('Sarah Chen');
    expect(contact.phone).toMatch(/555.*246.*8135/);
  });

  it('extracts contact info from an introduction email', () => {
    const text = readFileSync(
      resolve(fixturesDir, 'sample-email-forwarded-contact.txt'),
      'utf-8',
    );
    const result = parseHeuristic(text);

    expect(result.contacts).toHaveLength(1);

    const contact = result.contacts[0];
    expect(contact.email).toBe('emily.park@cloudnet.com');
  });

  it('returns empty contacts for text with no contact info', () => {
    const text = 'Hey, how are you? Just checking in about the project deadline.';
    const result = parseHeuristic(text);
    expect(result.contacts).toHaveLength(0);
  });

  it('extracts email from plain text with just an email address', () => {
    const text = 'You can reach the new hire at newperson@company.com for details.';
    const result = parseHeuristic(text);

    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0].email).toBe('newperson@company.com');
  });
});
