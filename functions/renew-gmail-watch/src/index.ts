import { http, type Request, type Response } from '@google-cloud/functions-framework';
import {
  GmailClient,
  SheetClient,
  loadConfig,
  logger,
} from '@contact-flow/shared';

http('renewGmailWatch', async (_req: Request, res: Response) => {
  const config = loadConfig();
  const gmailClient = new GmailClient(config);
  const sheetClient = new SheetClient(config);

  try {
    const { historyId, expiration } = await gmailClient.watchInbox();

    // Store the history ID from the watch response
    const currentHistoryId = await sheetClient.getMetadata('lastProcessedHistoryId');
    if (!currentHistoryId) {
      // First time — seed the history ID so we don't miss messages
      await sheetClient.setMetadata('lastProcessedHistoryId', historyId);
      logger.info({ historyId }, 'Seeded initial history ID from watch');
    }

    const expirationDate = new Date(parseInt(expiration, 10));
    logger.info(
      { historyId, expiration: expirationDate.toISOString() },
      'Gmail watch renewed successfully',
    );

    res.status(200).send(
      `Watch renewed. Expires: ${expirationDate.toISOString()}`,
    );
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.error({ error }, 'Failed to renew Gmail watch');
    res.status(500).send(`Failed to renew watch: ${errorMsg}`);
  }
});
