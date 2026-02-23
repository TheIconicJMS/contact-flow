import { logger } from '../logger.js';
import type { AppConfig, ContactParseResult, IncomingEmail } from '../types.js';
import { parseHeuristic } from './heuristic-parser.js';
import { parseInlineVcard } from './inline-vcard-parser.js';
import { parseLlm, resetLlmCallCount } from './llm-parser.js';
import { parseVcf } from './vcf-parser.js';

export { resetLlmCallCount };

/**
 * Check if an attachment is a VCF file by MIME type or filename.
 */
function isVcfAttachment(attachment: { filename: string; mimeType: string }): boolean {
  const mime = attachment.mimeType.toLowerCase();
  const name = attachment.filename.toLowerCase();

  return (
    mime === 'text/vcard' ||
    mime === 'text/x-vcard' ||
    mime === 'text/directory' ||
    name.endsWith('.vcf')
  );
}

/**
 * Main contact parsing pipeline.
 * Runs parsers in order of reliability, collecting all results:
 *   1. VCF attachments (high confidence)
 *   2. Inline vCard blocks in body (high confidence)
 *   3. Heuristic regex (medium confidence) — only if no contacts found yet
 *   4. Claude LLM fallback (medium-low confidence) — only if no contacts found yet
 */
export async function parseContactsFromEmail(
  email: IncomingEmail,
  attachmentFetcher: (messageId: string, attachmentId: string) => Promise<Buffer>,
  config: AppConfig,
): Promise<ContactParseResult[]> {
  const results: ContactParseResult[] = [];

  // Step 1: VCF attachments
  const vcfAttachments = email.attachments.filter(isVcfAttachment);
  for (const att of vcfAttachments) {
    try {
      const data = await attachmentFetcher(email.messageId, att.attachmentId);
      const result = parseVcf(data);
      if (result.contacts.length > 0) {
        results.push(result);
        logger.info(
          { count: result.contacts.length, filename: att.filename },
          'Parsed contacts from VCF attachment',
        );
      }
    } catch (error) {
      logger.error({ error, filename: att.filename }, 'Failed to parse VCF attachment');
    }
  }

  // Step 2: Inline vCard blocks
  if (email.bodyText) {
    const inlineResult = parseInlineVcard(email.bodyText);
    if (inlineResult.contacts.length > 0) {
      results.push(inlineResult);
      logger.info(
        { count: inlineResult.contacts.length },
        'Parsed contacts from inline vCard',
      );
    }
  }

  // Step 3: Heuristic regex (only if nothing found yet)
  if (results.length === 0 && email.bodyText) {
    const heuristicResult = parseHeuristic(email.bodyText);
    if (heuristicResult.contacts.length > 0) {
      results.push(heuristicResult);
      logger.info(
        { count: heuristicResult.contacts.length },
        'Parsed contacts from heuristic analysis',
      );
    }
  }

  // Step 4: LLM fallback (only if nothing found yet)
  if (results.length === 0 && email.bodyText) {
    const llmResult = await parseLlm(email.bodyText, config);
    if (llmResult.contacts.length > 0) {
      results.push(llmResult);
      logger.info(
        { count: llmResult.contacts.length },
        'Parsed contacts from LLM extraction',
      );
    }
  }

  if (results.length === 0) {
    logger.info({ messageId: email.messageId }, 'No contacts found in email');
  }

  return results;
}
