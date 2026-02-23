import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import type { AppConfig } from './types.js';

let cachedOAuth2Client: OAuth2Client | null = null;

/**
 * Creates an OAuth2 client for Gmail API access.
 * Uses the stored refresh token to obtain access tokens at runtime.
 */
export function getOAuth2Client(config: AppConfig): OAuth2Client {
  if (cachedOAuth2Client) return cachedOAuth2Client;

  const oauth2Client = new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
  );

  oauth2Client.setCredentials({
    refresh_token: config.google.refreshToken,
  });

  cachedOAuth2Client = oauth2Client;
  return oauth2Client;
}

/**
 * Returns a configured Gmail API client.
 */
export function getGmailClient(config: AppConfig) {
  const auth = getOAuth2Client(config);
  return google.gmail({ version: 'v1', auth });
}

/**
 * Returns a configured Sheets API client.
 * Uses the same OAuth2 credentials as Gmail since both are Google APIs.
 */
export function getSheetsClient(config: AppConfig) {
  const auth = getOAuth2Client(config);
  return google.sheets({ version: 'v4', auth });
}

/** Reset cached client (useful for testing). */
export function resetAuthCache(): void {
  cachedOAuth2Client = null;
}
