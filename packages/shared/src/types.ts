// ============================================================
// Contact Flow - Core Type Definitions
// ============================================================

// --- Contact Parsing ---

export interface ParsedContact {
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  title: string | null;
}

export type ContactSource =
  | 'vcf-attachment'
  | 'inline-vcard'
  | 'heuristic'
  | 'llm-extraction';

export interface ContactParseResult {
  contacts: ParsedContact[];
  source: ContactSource;
  confidence: 'high' | 'medium' | 'low';
  rawText?: string;
}

// --- Google Sheet Row ---

export type RowStatus =
  | 'pending'
  | 'first-sent'
  | 'follow-up-sent'
  | 'error'
  | 'skipped';

export interface SheetContactRow {
  name: string;
  email: string;
  phone: string;
  company: string;
  title: string;
  sender: string;
  senderName: string;
  dateAdded: string;
  firstEmailSendAt: string;
  firstEmailSent: string;
  followUpSendAt: string;
  followUpSent: string;
  status: RowStatus;
  notes: string;
  source: ContactSource;
  messageId: string;
}

/** Column headers in the order they appear in the sheet */
export const SHEET_HEADERS: (keyof SheetContactRow)[] = [
  'name',
  'email',
  'phone',
  'company',
  'title',
  'sender',
  'senderName',
  'dateAdded',
  'firstEmailSendAt',
  'firstEmailSent',
  'followUpSendAt',
  'followUpSent',
  'status',
  'notes',
  'source',
  'messageId',
];

/** Human-readable header labels for the sheet */
export const SHEET_HEADER_LABELS: Record<keyof SheetContactRow, string> = {
  name: 'Name',
  email: 'Email',
  phone: 'Phone',
  company: 'Company',
  title: 'Title',
  sender: 'Sender',
  senderName: 'Sender Name',
  dateAdded: 'Date Added',
  firstEmailSendAt: 'First Email Send At',
  firstEmailSent: 'First Email Sent',
  followUpSendAt: 'Follow-up Send At',
  followUpSent: 'Follow-up Sent',
  status: 'Status',
  notes: 'Notes',
  source: 'Source',
  messageId: 'Message ID',
};

// --- Gmail Processing ---

export interface IncomingEmail {
  messageId: string;
  historyId: string;
  from: EmailAddress;
  to: EmailAddress[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  attachments: EmailAttachment[];
  receivedAt: string;
}

export interface EmailAddress {
  name: string | null;
  email: string;
}

export interface EmailAttachment {
  filename: string;
  mimeType: string;
  size: number;
  attachmentId: string;
  data?: Buffer;
}

// --- Email Sending ---

export interface OutboundEmail {
  to: EmailAddress;
  cc: EmailAddress[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  inReplyTo?: string;
}

// --- Pub/Sub ---

export interface GmailPubSubMessage {
  emailAddress: string;
  historyId: number;
}

// --- Config ---

export interface AppConfig {
  google: {
    projectId: string;
    clientId: string;
    clientSecret: string;
    refreshToken: string;
    spreadsheetId: string;
    sheetName: string;
    pubsubTopic: string;
    gmailUserId: string;
  };
  anthropic: {
    apiKey: string;
    model: string;
  };
  scheduling: {
    firstContactDelayMinutes: number;
    followUpDayOfWeek: number;
    followUpMinDaysAfterAdd: number;
    followUpTimeHour: number;
    timezone: string;
  };
}

// --- For future extensibility ---

export interface SenderProfile {
  email: string;
  name: string;
  customTemplates?: {
    firstContact?: { subject: string; body: string };
    followUp?: { subject: string; body: string };
  };
}
