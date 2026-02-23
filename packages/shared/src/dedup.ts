import { logger } from './logger.js';
import type { SheetClient } from './sheet-client.js';
import type { ParsedContact, SheetContactRow } from './types.js';

export interface DedupResult {
  isDuplicate: boolean;
  existingRow?: SheetContactRow;
  existingRowIndex?: number;
}

/**
 * Check if a parsed contact already exists in the sheet.
 * Primary dedup: email address (case-insensitive).
 * Secondary dedup: same sender + same contact name (catches duplicates where email varies).
 */
export async function checkDuplicate(
  contact: ParsedContact,
  senderEmail: string,
  sheetClient: SheetClient,
): Promise<DedupResult> {
  if (!contact.email && !contact.name) {
    return { isDuplicate: false };
  }

  const allRows = await sheetClient.getAllRows();

  // Primary check: exact email match
  if (contact.email) {
    const normalizedEmail = contact.email.toLowerCase();
    const emailMatch = allRows.find(
      (r) => r.row.email.toLowerCase() === normalizedEmail,
    );

    if (emailMatch) {
      logger.info(
        { email: contact.email, existingRow: emailMatch.rowIndex },
        'Duplicate contact found by email',
      );
      return {
        isDuplicate: true,
        existingRow: emailMatch.row,
        existingRowIndex: emailMatch.rowIndex,
      };
    }
  }

  // Secondary check: same sender + same name
  if (contact.name) {
    const normalizedName = contact.name.toLowerCase().trim();
    const normalizedSender = senderEmail.toLowerCase();

    const nameMatch = allRows.find(
      (r) =>
        r.row.sender.toLowerCase() === normalizedSender &&
        r.row.name.toLowerCase().trim() === normalizedName,
    );

    if (nameMatch) {
      logger.info(
        { name: contact.name, sender: senderEmail, existingRow: nameMatch.rowIndex },
        'Duplicate contact found by sender + name',
      );
      return {
        isDuplicate: true,
        existingRow: nameMatch.row,
        existingRowIndex: nameMatch.rowIndex,
      };
    }
  }

  return { isDuplicate: false };
}
