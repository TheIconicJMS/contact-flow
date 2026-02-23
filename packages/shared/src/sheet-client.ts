import type { sheets_v4 } from 'googleapis';
import { getSheetsClient } from './google-auth.js';
import { logger } from './logger.js';
import type { AppConfig, SheetContactRow } from './types.js';
import { SHEET_HEADERS, SHEET_HEADER_LABELS } from './types.js';

const METADATA_TAB = '_metadata';

export class SheetClient {
  private sheets: sheets_v4.Sheets;
  private spreadsheetId: string;
  private sheetName: string;

  constructor(config: AppConfig) {
    this.sheets = getSheetsClient(config);
    this.spreadsheetId = config.google.spreadsheetId;
    this.sheetName = config.google.sheetName;
  }

  /**
   * Ensure the sheet has correct headers. Creates them if the sheet is empty.
   */
  async initializeSheet(): Promise<void> {
    const range = `${this.sheetName}!A1:P1`;
    const res = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range,
    });

    if (!res.data.values || res.data.values.length === 0) {
      const headers = SHEET_HEADERS.map((h) => SHEET_HEADER_LABELS[h]);
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range,
        valueInputOption: 'RAW',
        requestBody: { values: [headers] },
      });
      logger.info('Initialized sheet headers');
    }

    // Ensure _metadata tab exists
    await this.ensureMetadataTab();
  }

  private async ensureMetadataTab(): Promise<void> {
    const spreadsheet = await this.sheets.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
    });

    const tabs = spreadsheet.data.sheets?.map((s) => s.properties?.title) ?? [];
    if (!tabs.includes(METADATA_TAB)) {
      await this.sheets.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: { title: METADATA_TAB },
              },
            },
          ],
        },
      });
      // Add headers to metadata tab
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `${METADATA_TAB}!A1:C1`,
        valueInputOption: 'RAW',
        requestBody: { values: [['Key', 'Value', 'Updated At']] },
      });
      logger.info('Created _metadata tab');
    }
  }

  /**
   * Append a new contact row to the sheet.
   */
  async appendContact(row: SheetContactRow): Promise<void> {
    const values = SHEET_HEADERS.map((header) => row[header] ?? '');

    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${this.sheetName}!A:P`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [values] },
    });

    logger.info({ email: row.email, sender: row.sender }, 'Appended contact to sheet');
  }

  /**
   * Get all rows from the sheet (excluding header).
   */
  async getAllRows(): Promise<{ row: SheetContactRow; rowIndex: number }[]> {
    const res = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${this.sheetName}!A2:P`,
    });

    if (!res.data.values) return [];

    return res.data.values.map((values, i) => ({
      row: this.rowFromValues(values),
      rowIndex: i + 2, // 1-indexed, skip header
    }));
  }

  /**
   * Find a contact by email address (case-insensitive).
   */
  async getContactByEmail(
    email: string,
  ): Promise<{ row: SheetContactRow; rowIndex: number } | null> {
    const rows = await this.getAllRows();
    const normalized = email.toLowerCase();
    return rows.find((r) => r.row.email.toLowerCase() === normalized) ?? null;
  }

  /**
   * Get rows where first email hasn't been sent yet and send time has passed.
   */
  async getPendingFirstContacts(
    now: Date,
  ): Promise<{ row: SheetContactRow; rowIndex: number }[]> {
    const rows = await this.getAllRows();
    return rows.filter((r) => {
      return (
        r.row.status === 'pending' &&
        r.row.firstEmailSent === '' &&
        r.row.firstEmailSendAt !== '' &&
        new Date(r.row.firstEmailSendAt) <= now
      );
    });
  }

  /**
   * Get rows where follow-up email hasn't been sent yet and send time has passed.
   */
  async getPendingFollowUps(
    now: Date,
  ): Promise<{ row: SheetContactRow; rowIndex: number }[]> {
    const rows = await this.getAllRows();
    return rows.filter((r) => {
      return (
        r.row.status === 'first-sent' &&
        r.row.followUpSent === '' &&
        r.row.followUpSendAt !== '' &&
        new Date(r.row.followUpSendAt) <= now
      );
    });
  }

  /**
   * Update specific columns in a row.
   */
  async updateRow(
    rowIndex: number,
    updates: Partial<SheetContactRow>,
  ): Promise<void> {
    const requests: sheets_v4.Schema$ValueRange[] = [];

    for (const [key, value] of Object.entries(updates)) {
      const colIndex = SHEET_HEADERS.indexOf(key as keyof SheetContactRow);
      if (colIndex === -1) continue;

      const colLetter = String.fromCharCode(65 + colIndex); // A=0, B=1, etc.
      requests.push({
        range: `${this.sheetName}!${colLetter}${rowIndex}`,
        values: [[value]],
      });
    }

    if (requests.length > 0) {
      await this.sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          valueInputOption: 'RAW',
          data: requests,
        },
      });
    }

    logger.info({ rowIndex, updates: Object.keys(updates) }, 'Updated sheet row');
  }

  /**
   * Get a metadata value by key.
   */
  async getMetadata(key: string): Promise<string | null> {
    const res = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${METADATA_TAB}!A2:C`,
    });

    if (!res.data.values) return null;

    const row = res.data.values.find((r) => r[0] === key);
    return row ? (row[1] as string) ?? null : null;
  }

  /**
   * Set a metadata value by key (upsert).
   */
  async setMetadata(key: string, value: string): Promise<void> {
    const res = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${METADATA_TAB}!A2:C`,
    });

    const now = new Date().toISOString();
    const rows = res.data.values ?? [];
    const existingIndex = rows.findIndex((r) => r[0] === key);

    if (existingIndex >= 0) {
      const rowNum = existingIndex + 2;
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `${METADATA_TAB}!A${rowNum}:C${rowNum}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[key, value, now]] },
      });
    } else {
      await this.sheets.spreadsheets.values.append({
        spreadsheetId: this.spreadsheetId,
        range: `${METADATA_TAB}!A:C`,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: [[key, value, now]] },
      });
    }

    logger.info({ key }, 'Updated metadata');
  }

  private rowFromValues(values: string[]): SheetContactRow {
    const row: Record<string, string> = {};
    for (let i = 0; i < SHEET_HEADERS.length; i++) {
      row[SHEET_HEADERS[i]] = values[i] ?? '';
    }
    return row as unknown as SheetContactRow;
  }
}
