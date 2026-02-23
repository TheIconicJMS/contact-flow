import { http, type Request, type Response } from '@google-cloud/functions-framework';
import {
  GmailClient,
  SheetClient,
  loadConfig,
  logger,
  renderFollowUpEmail,
} from '@contact-flow/shared';

http('processFollowUpEmails', async (_req: Request, res: Response) => {
  const config = loadConfig();
  const gmailClient = new GmailClient(config);
  const sheetClient = new SheetClient(config);

  const now = new Date();
  logger.info({ now: now.toISOString() }, 'Processing pending follow-up emails');

  const pending = await sheetClient.getPendingFollowUps(now);

  if (pending.length === 0) {
    logger.info('No pending follow-up emails');
    res.status(200).send('No pending follow-ups');
    return;
  }

  logger.info({ count: pending.length }, 'Found pending follow-up emails');

  let sent = 0;
  let errors = 0;

  for (const { row, rowIndex } of pending) {
    try {
      if (!row.email) {
        logger.warn({ rowIndex }, 'Row has no email, skipping');
        await sheetClient.updateRow(rowIndex, {
          status: 'error',
          notes: 'No email address for follow-up',
        });
        errors++;
        continue;
      }

      const email = renderFollowUpEmail(row);
      await gmailClient.sendEmail(email);

      await sheetClient.updateRow(rowIndex, {
        followUpSent: new Date().toISOString(),
        status: 'follow-up-sent',
      });

      sent++;
      logger.info(
        { to: row.email, cc: row.sender, rowIndex },
        'Follow-up email sent',
      );
    } catch (error) {
      errors++;
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.error({ error, rowIndex, email: row.email }, 'Failed to send follow-up email');

      await sheetClient.updateRow(rowIndex, {
        status: 'error',
        notes: `Follow-up send failed: ${errorMsg}`,
      });
    }
  }

  const summary = `Processed ${pending.length} pending follow-ups: ${sent} sent, ${errors} errors`;
  logger.info(summary);
  res.status(200).send(summary);
});
