import Anthropic from '@anthropic-ai/sdk';
import { logger } from '../logger.js';
import type { AppConfig, ContactParseResult, ParsedContact } from '../types.js';

const SYSTEM_PROMPT = `You are a contact information extractor.
Given an email body, extract any NEW contact information being shared.
Focus on contacts being forwarded, shared, introduced, or whose info is provided.
Ignore the email sender's own contact info in their signature, unless the email is
specifically introducing themselves as a new contact.

Return a JSON object with a "contacts" array. Each contact should have:
- name (string or null): Full name
- firstName (string or null)
- lastName (string or null)
- email (string or null): Email address
- phone (string or null): Phone number
- company (string or null): Company/organization name
- title (string or null): Job title

Return {"contacts": []} if no contact information is being shared.`;

const MAX_INPUT_LENGTH = 2000;
const MAX_CALLS_PER_INVOCATION = 10;

let callCount = 0;

/** Reset the per-invocation call counter (call at start of each Cloud Function execution). */
export function resetLlmCallCount(): void {
  callCount = 0;
}

/**
 * Use Claude API to extract contact information from unstructured email text.
 * This is the last resort in the parsing pipeline.
 */
export async function parseLlm(
  bodyText: string,
  config: AppConfig,
): Promise<ContactParseResult> {
  if (callCount >= MAX_CALLS_PER_INVOCATION) {
    logger.warn('LLM call limit reached, skipping extraction');
    return { contacts: [], source: 'llm-extraction', confidence: 'low' };
  }

  callCount++;

  // Truncate to avoid excessive token usage
  const truncatedText = bodyText.slice(-MAX_INPUT_LENGTH);

  try {
    const client = new Anthropic({ apiKey: config.anthropic.apiKey });

    const response = await client.messages.create({
      model: config.anthropic.model,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `Extract contact information from this email:\n\n${truncatedText}`,
        },
      ],
    });

    const textContent = response.content.find((c) => c.type === 'text');
    if (!textContent || textContent.type !== 'text') {
      return { contacts: [], source: 'llm-extraction', confidence: 'low' };
    }

    const parsed = extractJsonFromResponse(textContent.text);
    if (!parsed || !Array.isArray(parsed.contacts)) {
      return { contacts: [], source: 'llm-extraction', confidence: 'low' };
    }

    const contacts: ParsedContact[] = parsed.contacts
      .map((c: Record<string, unknown>) => ({
        name: typeof c.name === 'string' ? c.name : null,
        firstName: typeof c.firstName === 'string' ? c.firstName : null,
        lastName: typeof c.lastName === 'string' ? c.lastName : null,
        email: typeof c.email === 'string' ? c.email.toLowerCase() : null,
        phone: typeof c.phone === 'string' ? c.phone : null,
        company: typeof c.company === 'string' ? c.company : null,
        title: typeof c.title === 'string' ? c.title : null,
      }))
      .filter((c: ParsedContact) => c.email || c.name);

    logger.info({ contactCount: contacts.length }, 'LLM extraction completed');

    return {
      contacts,
      source: 'llm-extraction',
      confidence: contacts.length > 0 ? 'medium' : 'low',
      rawText: truncatedText,
    };
  } catch (error) {
    logger.error({ error }, 'LLM extraction failed');
    return { contacts: [], source: 'llm-extraction', confidence: 'low' };
  }
}

/**
 * Extract JSON from an LLM response that may contain markdown code blocks or extra text.
 */
function extractJsonFromResponse(text: string): { contacts: Record<string, unknown>[] } | null {
  // Try direct parse first
  try {
    return JSON.parse(text);
  } catch {
    // Try extracting from code block
    const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlockMatch?.[1]) {
      try {
        return JSON.parse(codeBlockMatch[1].trim());
      } catch {
        // fall through
      }
    }

    // Try finding JSON object in the text
    const jsonMatch = text.match(/\{[\s\S]*"contacts"[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        // fall through
      }
    }

    return null;
  }
}
