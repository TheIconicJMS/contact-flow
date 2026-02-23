import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseVcf } from '../../../packages/shared/src/contact-parser/vcf-parser.js';

const fixturesDir = resolve(__dirname, '../../fixtures');

describe('vcf-parser', () => {
  it('parses a standard vCard 4.0 file', () => {
    const data = readFileSync(resolve(fixturesDir, 'sample.vcf'));
    const result = parseVcf(data);

    expect(result.source).toBe('vcf-attachment');
    expect(result.confidence).toBe('high');
    expect(result.contacts).toHaveLength(1);

    const contact = result.contacts[0];
    expect(contact.name).toBe('John Smith');
    expect(contact.firstName).toBe('John');
    expect(contact.lastName).toBe('Smith');
    expect(contact.email).toBe('john.smith@example.com');
    expect(contact.phone).toBe('+1-555-123-4567');
    expect(contact.company).toBe('Acme Corporation');
    expect(contact.title).toBe('VP of Engineering');
  });

  it('parses a vCard 3.0 file', () => {
    const data = readFileSync(resolve(fixturesDir, 'sample-v3.vcf'));
    const result = parseVcf(data);

    expect(result.contacts).toHaveLength(1);

    const contact = result.contacts[0];
    expect(contact.name).toBe('Jane Doe');
    expect(contact.email).toBe('jane.doe@techcorp.com');
    expect(contact.company).toBe('TechCorp Inc.');
  });

  it('parses multiple contacts from a single file', () => {
    const data = readFileSync(resolve(fixturesDir, 'sample-multi.vcf'));
    const result = parseVcf(data);

    expect(result.contacts).toHaveLength(2);
    expect(result.contacts[0].name).toBe('Alice Johnson');
    expect(result.contacts[0].email).toBe('alice@startup.io');
    expect(result.contacts[1].name).toBe('Bob Williams');
    expect(result.contacts[1].email).toBe('bob@startup.io');
  });

  it('parses a minimal vCard with just name and email', () => {
    const data = readFileSync(resolve(fixturesDir, 'sample-minimal.vcf'));
    const result = parseVcf(data);

    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0].name).toBe('Chris Brown');
    expect(result.contacts[0].email).toBe('chris@email.com');
    expect(result.contacts[0].phone).toBeNull();
    expect(result.contacts[0].company).toBeNull();
    expect(result.contacts[0].title).toBeNull();
  });

  it('returns empty contacts for empty buffer', () => {
    const result = parseVcf(Buffer.from(''));
    expect(result.contacts).toHaveLength(0);
  });
});
