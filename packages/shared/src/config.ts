import { z } from 'zod';
import type { AppConfig } from './types.js';

const configSchema = z.object({
  google: z.object({
    projectId: z.string().min(1),
    clientId: z.string().min(1),
    clientSecret: z.string().min(1),
    refreshToken: z.string().min(1),
    spreadsheetId: z.string().min(1),
    sheetName: z.string().default('Contacts'),
    pubsubTopic: z.string().min(1),
    gmailUserId: z.string().email(),
  }),
  anthropic: z.object({
    apiKey: z.string().min(1),
    model: z.string().default('claude-sonnet-4-5-20250929'),
  }),
  scheduling: z.object({
    firstContactDelayMinutes: z.number().int().positive().default(60),
    followUpDayOfWeek: z.number().int().min(0).max(6).default(2), // Tuesday
    followUpMinDaysAfterAdd: z.number().int().positive().default(7),
    followUpTimeHour: z.number().int().min(0).max(23).default(12), // Noon
    timezone: z.string().default('America/New_York'),
  }),
});

export function loadConfig(): AppConfig {
  const raw = {
    google: {
      projectId: process.env['GCP_PROJECT_ID'] ?? '',
      clientId: process.env['GMAIL_CLIENT_ID'] ?? '',
      clientSecret: process.env['GMAIL_CLIENT_SECRET'] ?? '',
      refreshToken: process.env['GMAIL_REFRESH_TOKEN'] ?? '',
      spreadsheetId: process.env['SPREADSHEET_ID'] ?? '',
      sheetName: process.env['SHEET_NAME'] ?? 'Contacts',
      pubsubTopic: process.env['PUBSUB_TOPIC'] ?? '',
      gmailUserId: process.env['GMAIL_USER_ID'] ?? '',
    },
    anthropic: {
      apiKey: process.env['ANTHROPIC_API_KEY'] ?? '',
      model: process.env['ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-5-20250929',
    },
    scheduling: {
      firstContactDelayMinutes: parseInt(process.env['FIRST_CONTACT_DELAY_MINUTES'] ?? '60', 10),
      followUpDayOfWeek: parseInt(process.env['FOLLOW_UP_DAY_OF_WEEK'] ?? '2', 10),
      followUpMinDaysAfterAdd: parseInt(process.env['FOLLOW_UP_MIN_DAYS'] ?? '7', 10),
      followUpTimeHour: parseInt(process.env['FOLLOW_UP_TIME_HOUR'] ?? '12', 10),
      timezone: process.env['TIMEZONE'] ?? 'America/New_York',
    },
  };

  return configSchema.parse(raw);
}
