import { cloudEvent, type CloudEvent } from '@google-cloud/functions-framework';
import {
  GmailClient,
  SheetClient,
  checkDuplicate,
  loadConfig,
  logger,
  parseContactsFromEmail,
  resetLlmCallCount,
  calculateFirstContactSendAt,
  calculateFollowUpSendAt,
} from '@contact-flow/shared';
import type { SheetContactRow } from '@contact-flow/shared';

interface PubSubMessageData {
  message?: {
    data?: string;
    messageId?: string;
    publishTime?: string;
  };
}

cloudEvent('onEmailReceived', async (event: CloudEvent<PubSubMessageData>) => {
  const config = loadConfig();
  const gmailClient = new GmailClient(config);
  const sheetClient = new SheetClient(config);

  // Reset LLM call counter for this invocation
  resetLlmCallCount();

  // Decode the Pub/Sub notification
  const pubsubData = event.data?.message?.data;
  if (!pubsubData) {
    logger.warn('No data in Pub/Sub message');
    return;
  }

  const notification = GmailClient.decodePubSubMessage(pubsubData);
  logger.info({ notification }, 'Received Gmail notification');

  // Initialize sheet headers if needed
  await sheetClient.initializeSheet();

  // Get the last processed history ID
  const lastHistoryId = await sheetClient.getMetadata('lastProcessedHistoryId');
  const startHistoryId = lastHistoryId ?? String(notification.historyId);

  // Fetch new messages since last known history
  const { messageIds, latestHistoryId } = await gmailClient.getHistory(startHistoryId);

  if (messageIds.length === 0) {
    logger.info('No new messages in history');
    await sheetClient.setMetadata('lastProcessedHistoryId', latestHistoryId);
    return;
  }

  logger.info({ count: messageIds.length }, 'Processing new messages');

  for (const messageId of messageIds) {
    try {
      const email = await gmailClient.getMessage(messageId);

      // Skip emails sent FROM the monitored account (outgoing emails)
      if (email.from.email.toLowerCase() === config.google.gmailUserId.toLowerCase()) {
        logger.info({ messageId }, 'Skipping outgoing email');
        continue;
      }

      // Run the contact parsing pipeline
      const parseResults = await parseContactsFromEmail(
        email,
        (msgId, attId) => gmailClient.getAttachment(msgId, attId),
        config,
      );

      for (const result of parseResults) {
        for (const contact of result.contacts) {
          if (!contact.email) {
            logger.info({ name: contact.name }, 'Skipping contact with no email');
            continue;
          }

          // Dedup check
          const dedupResult = await checkDuplicate(contact, email.from.email, sheetClient);
          if (dedupResult.isDuplicate) {
            logger.info(
              { email: contact.email },
              'Skipping duplicate contact',
            );
            continue;
          }

          // Calculate scheduled send times
          const now = new Date();
          const firstEmailSendAt = calculateFirstContactSendAt(now, config);
          const followUpSendAt = calculateFollowUpSendAt(now, config);

          const name =
            contact.name ||
            [contact.firstName, contact.lastName].filter(Boolean).join(' ') ||
            contact.email;

          const row: SheetContactRow = {
            name,
            email: contact.email,
            phone: contact.phone ?? '',
            company: contact.company ?? '',
            title: contact.title ?? '',
            sender: email.from.email,
            senderName: email.from.name ?? email.from.email,
            dateAdded: now.toISOString(),
            firstEmailSendAt: firstEmailSendAt.toISOString(),
            firstEmailSent: '',
            followUpSendAt: followUpSendAt.toISOString(),
            followUpSent: '',
            status: 'pending',
            notes: '',
            source: result.source,
            messageId: email.messageId,
          };

          await sheetClient.appendContact(row);
          logger.info(
            {
              contact: contact.email,
              sender: email.from.email,
              source: result.source,
              firstEmailAt: firstEmailSendAt.toISOString(),
              followUpAt: followUpSendAt.toISOString(),
            },
            'New contact added to sheet',
          );
        }
      }
    } catch (error) {
      logger.error({ error, messageId }, 'Failed to process message');
    }
  }

  // Update the last processed history ID
  await sheetClient.setMetadata('lastProcessedHistoryId', latestHistoryId);
  logger.info({ latestHistoryId }, 'Updated history checkpoint');
});
