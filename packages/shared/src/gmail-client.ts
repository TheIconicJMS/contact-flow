import type { gmail_v1 } from 'googleapis';
import { getGmailClient } from './google-auth.js';
import { logger } from './logger.js';
import type {
  AppConfig,
  EmailAddress,
  EmailAttachment,
  GmailPubSubMessage,
  IncomingEmail,
  OutboundEmail,
} from './types.js';

export class GmailClient {
  private gmail: gmail_v1.Gmail;
  private userId: string;
  private config: AppConfig;

  constructor(config: AppConfig) {
    this.gmail = getGmailClient(config);
    this.userId = config.google.gmailUserId;
    this.config = config;
  }

  /**
   * Register a Gmail push notification watch on the inbox.
   */
  async watchInbox(): Promise<{ historyId: string; expiration: string }> {
    const res = await this.gmail.users.watch({
      userId: 'me',
      requestBody: {
        topicName: this.config.google.pubsubTopic,
        labelIds: ['INBOX'],
      },
    });

    const result = {
      historyId: String(res.data.historyId),
      expiration: String(res.data.expiration),
    };

    logger.info(result, 'Gmail watch registered');
    return result;
  }

  /**
   * Get message IDs from history since a given historyId.
   */
  async getHistory(
    startHistoryId: string,
  ): Promise<{ messageIds: string[]; latestHistoryId: string }> {
    const messageIds: string[] = [];
    let pageToken: string | undefined;
    let latestHistoryId = startHistoryId;

    do {
      const res = await this.gmail.users.history.list({
        userId: 'me',
        startHistoryId,
        historyTypes: ['messageAdded'],
        pageToken,
      });

      if (res.data.history) {
        for (const entry of res.data.history) {
          if (entry.messagesAdded) {
            for (const msg of entry.messagesAdded) {
              if (msg.message?.id) {
                messageIds.push(msg.message.id);
              }
            }
          }
        }
      }

      latestHistoryId = String(res.data.historyId ?? startHistoryId);
      pageToken = res.data.nextPageToken ?? undefined;
    } while (pageToken);

    logger.info(
      { count: messageIds.length, startHistoryId, latestHistoryId },
      'Fetched history',
    );

    return { messageIds, latestHistoryId };
  }

  /**
   * Fetch a full message by ID and parse it into our IncomingEmail format.
   */
  async getMessage(messageId: string): Promise<IncomingEmail> {
    const res = await this.gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full',
    });

    return this.parseMessage(res.data);
  }

  /**
   * Fetch attachment data for a given message and attachment ID.
   */
  async getAttachment(messageId: string, attachmentId: string): Promise<Buffer> {
    const res = await this.gmail.users.messages.attachments.get({
      userId: 'me',
      messageId,
      id: attachmentId,
    });

    const data = res.data.data ?? '';
    return Buffer.from(data, 'base64url');
  }

  /**
   * Send an email via the Gmail API.
   */
  async sendEmail(email: OutboundEmail): Promise<string> {
    const raw = this.buildRawEmail(email);

    const res = await this.gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    const sentId = res.data.id ?? '';
    logger.info(
      { to: email.to.email, cc: email.cc.map((c) => c.email), messageId: sentId },
      'Email sent',
    );

    return sentId;
  }

  /**
   * Decode a Pub/Sub message from Gmail push notification.
   */
  static decodePubSubMessage(data: string): GmailPubSubMessage {
    const decoded = Buffer.from(data, 'base64').toString('utf-8');
    return JSON.parse(decoded) as GmailPubSubMessage;
  }

  // --- Private helpers ---

  private parseMessage(message: gmail_v1.Schema$Message): IncomingEmail {
    const headers = message.payload?.headers ?? [];
    const getHeader = (name: string): string =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';

    const from = this.parseEmailAddress(getHeader('From'));
    const toRaw = getHeader('To');
    const to = toRaw
      .split(',')
      .map((t) => this.parseEmailAddress(t.trim()))
      .filter((t) => t.email);

    const bodyText = this.extractBody(message.payload, 'text/plain');
    const bodyHtml = this.extractBody(message.payload, 'text/html');
    const attachments = this.extractAttachments(message.payload);

    return {
      messageId: message.id ?? '',
      historyId: String(message.historyId ?? ''),
      from,
      to,
      subject: getHeader('Subject'),
      bodyText,
      bodyHtml,
      attachments,
      receivedAt: message.internalDate
        ? new Date(parseInt(message.internalDate, 10)).toISOString()
        : new Date().toISOString(),
    };
  }

  private parseEmailAddress(raw: string): EmailAddress {
    // Handles formats like: "John Doe <john@example.com>" or "john@example.com"
    const match = raw.match(/^(?:"?([^"<]*)"?\s*)?<?([^>]+@[^>]+)>?$/);
    if (match) {
      return {
        name: match[1]?.trim() || null,
        email: match[2].trim(),
      };
    }
    return { name: null, email: raw.trim() };
  }

  private extractBody(
    payload: gmail_v1.Schema$MessagePart | undefined,
    mimeType: string,
  ): string {
    if (!payload) return '';

    if (payload.mimeType === mimeType && payload.body?.data) {
      return Buffer.from(payload.body.data, 'base64url').toString('utf-8');
    }

    if (payload.parts) {
      for (const part of payload.parts) {
        const body = this.extractBody(part, mimeType);
        if (body) return body;
      }
    }

    return '';
  }

  private extractAttachments(
    payload: gmail_v1.Schema$MessagePart | undefined,
  ): EmailAttachment[] {
    const attachments: EmailAttachment[] = [];
    if (!payload) return attachments;

    if (payload.filename && payload.body?.attachmentId) {
      attachments.push({
        filename: payload.filename,
        mimeType: payload.mimeType ?? 'application/octet-stream',
        size: payload.body.size ?? 0,
        attachmentId: payload.body.attachmentId,
      });
    }

    if (payload.parts) {
      for (const part of payload.parts) {
        attachments.push(...this.extractAttachments(part));
      }
    }

    return attachments;
  }

  private buildRawEmail(email: OutboundEmail): string {
    const boundary = `boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;

    const toFormatted = this.formatAddress(email.to);
    const ccFormatted = email.cc.map((c) => this.formatAddress(c)).join(', ');

    const lines: string[] = [
      `To: ${toFormatted}`,
      ...(ccFormatted ? [`Cc: ${ccFormatted}`] : []),
      `Subject: ${email.subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      ...(email.inReplyTo ? [`In-Reply-To: ${email.inReplyTo}`] : []),
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      email.bodyText,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      '',
      email.bodyHtml,
      '',
      `--${boundary}--`,
    ];

    const raw = lines.join('\r\n');
    return Buffer.from(raw).toString('base64url');
  }

  private formatAddress(addr: EmailAddress): string {
    if (addr.name) {
      return `"${addr.name}" <${addr.email}>`;
    }
    return addr.email;
  }
}
