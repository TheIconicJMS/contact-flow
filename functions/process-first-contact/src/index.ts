import { http, type Request, type Response } from '@google-cloud/functions-framework';
import {
  GmailClient,
  SheetClient,
  loadConfig,
  logger,
  renderFirstContactEmail,
} from '@contact-flow/shared';

http('processFirstContactEmails', async (_req: Request, res: Response) => {
  const config = loadConfig();
  const gmailClient = new GmailClient(config);
  const sheetClient = new SheetClient(config);

  const now = new Date();
  logger.info({ now: now.toISOString() }, 'Processing pending first contact emails');

  const pending = await sheetClient.getPendingFirstContacts(now);

  if (pending.length === 0) {
    logger.info('No pending first contact emails');
    res.status(200).send('No pending emails');
    return;
  }

  logger.info({ count: pending.length }, 'Found pending first contact emails');

  let sent = 0;
  let errors = 0;

  for (const { row, rowIndex } of pending) {
    try {
      if (!row.email) {
        logger.warn({ rowIndex }, 'Row has no email, skipping');
        await sheetClient.updateRow(rowIndex, {
          status: 'error',
          notes: 'No email address for contact',
        });
        errors++;
        continue;
      }

      const email = renderFirstContactEmail(row);
      await gmailClient.sendEmail(email);

      await sheetClient.updateRow(rowIndex, {
        firstEmailSent: new Date().toISOString(),
        status: 'first-sent',
      });

      sent++;
      logger.info(
        { to: row.email, cc: row.sender, rowIndex },
        'First contact email sent',
      );
    } catch (error) {
      errors++;
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error({ error, rowIndex, email: row.email }, 'Failed to send first contact email');

      await sheetClient.updateRow(rowIndex, {
        status: 'error',
        notes: `First email send failed: ${errorMsg}`,
      });
    }
  }

  const summary = `Processed ${pending.length} pending emails: ${sent} sent, ${errors} errors`;
  logger.info(summary);
  res.status(200).send(summary);
});
