/**
 * One-time OAuth2 setup script.
 *
 * This script guides you through the OAuth2 authorization flow to obtain
 * a refresh token for the monitored Gmail account. The refresh token is
 * then used by the Cloud Functions to access Gmail and Sheets APIs.
 *
 * Usage:
 *   1. Create OAuth2 credentials in Google Cloud Console (Desktop app type)
 *   2. Download the credentials JSON file
 *   3. Run: npx tsx setup/oauth-setup.ts <path-to-credentials.json>
 *   4. Follow the prompts to authorize in your browser
 *   5. Save the refresh token in your environment variables
 */

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { URL } from 'node:url';
import { google } from 'googleapis';

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/spreadsheets',
];

const REDIRECT_PORT = 3000;
const REDIRECT_URI = `http://localhost:${REDIRECT_PORT}/oauth2callback`;

async function main() {
  const credentialsPath = process.argv[2];
  if (!credentialsPath) {
    console.error('Usage: npx tsx setup/oauth-setup.ts <path-to-credentials.json>');
    console.error('');
    console.error('Steps:');
    console.error('  1. Go to https://console.cloud.google.com/apis/credentials');
    console.error('  2. Create OAuth 2.0 Client ID (Desktop app type)');
    console.error('  3. Download the JSON credentials file');
    console.error('  4. Run this script with the path to that file');
    process.exit(1);
  }

  const credentials = JSON.parse(readFileSync(credentialsPath, 'utf-8'));
  const { client_id, client_secret } = credentials.installed || credentials.web;

  const oauth2Client = new google.auth.OAuth2(client_id, client_secret, REDIRECT_URI);

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent', // Force consent to ensure we get a refresh token
  });

  console.log('');
  console.log('=== Contact Flow OAuth2 Setup ===');
  console.log('');
  console.log('Open this URL in your browser to authorize:');
  console.log('');
  console.log(authUrl);
  console.log('');
  console.log(`Waiting for authorization on port ${REDIRECT_PORT}...`);

  const code = await waitForAuthCode();

  console.log('');
  console.log('Authorization code received. Exchanging for tokens...');

  const { tokens } = await oauth2Client.getToken(code);

  console.log('');
  console.log('=== SUCCESS ===');
  console.log('');
  console.log('Add these to your environment variables or .env file:');
  console.log('');
  console.log(`GMAIL_CLIENT_ID=${client_id}`);
  console.log(`GMAIL_CLIENT_SECRET=${client_secret}`);
  console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
  console.log('');
  console.log('For Cloud Functions, set these as secrets:');
  console.log('  gcloud functions deploy <function-name> \\');
  console.log('    --set-env-vars="GMAIL_CLIENT_ID=...,GMAIL_CLIENT_SECRET=...,GMAIL_REFRESH_TOKEN=..."');
  console.log('');

  process.exit(0);
}

function waitForAuthCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      try {
        const url = new URL(req.url!, `http://localhost:${REDIRECT_PORT}`);
        const code = url.searchParams.get('code');

        if (code) {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end('<h1>Authorization successful!</h1><p>You can close this window.</p>');
          server.close();
          resolve(code);
        } else {
          const error = url.searchParams.get('error');
          res.writeHead(400, { 'Content-Type': 'text/html' });
          res.end(`<h1>Authorization failed</h1><p>${error || 'Unknown error'}</p>`);
          server.close();
          reject(new Error(`Authorization failed: ${error}`));
        }
      } catch (err) {
        reject(err);
      }
    });

    server.listen(REDIRECT_PORT);
  });
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
