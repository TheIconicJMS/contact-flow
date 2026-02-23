# Contact Flow

Automated contact management system that monitors a Gmail inbox for contact information, logs it to Google Sheets, and sends automated follow-up emails.

## How It Works

1. **Someone forwards contact info** (`.vcf` file, inline vCard, or plain text with contact details) to a monitored Gmail inbox
2. **Contact is parsed** using a 4-stage pipeline: VCF attachment → inline vCard → heuristic regex → Claude LLM fallback
3. **Contact is logged** to a Google Sheet with the sender's info (who forwarded it)
4. **First email** is sent to the contact 1 hour later, CC'ing the person who forwarded the contact
5. **Follow-up email** is sent at noon on the first Tuesday that's at least 7 days after the contact was added

## Architecture

- **Runtime**: Node.js 20 / TypeScript
- **Platform**: Google Cloud (Cloud Functions gen2, Cloud Scheduler, Pub/Sub)
- **APIs**: Gmail API, Google Sheets API, Claude API

```
Gmail Inbox → Pub/Sub → Cloud Function (parse & store)
Cloud Scheduler → Cloud Function (send first email, every 15 min)
Cloud Scheduler → Cloud Function (send follow-up, Tuesdays at noon)
Cloud Scheduler → Cloud Function (renew Gmail watch, daily 2 AM)
```

## Setup

### Prerequisites

- Node.js 20+
- Google Cloud CLI (`gcloud`)
- A Google Cloud project with billing enabled

### 1. Install Dependencies

```bash
npm install
```

### 2. Enable Google Cloud APIs

```bash
gcloud services enable \
  gmail.googleapis.com \
  sheets.googleapis.com \
  cloudfunctions.googleapis.com \
  pubsub.googleapis.com \
  cloudscheduler.googleapis.com \
  cloudbuild.googleapis.com \
  eventarc.googleapis.com \
  run.googleapis.com
```

### 3. Create OAuth2 Credentials

1. Go to [Google Cloud Console > Credentials](https://console.cloud.google.com/apis/credentials)
2. Create an **OAuth 2.0 Client ID** (Desktop application type)
3. Download the credentials JSON file
4. Run the setup script:

```bash
npx tsx setup/oauth-setup.ts path/to/credentials.json
```

5. Follow the browser prompt to authorize
6. Save the output credentials to your `.env` file

### 4. Create Google Sheet

1. Create a new Google Sheet
2. Copy the spreadsheet ID from the URL
3. Add it to your `.env` as `SPREADSHEET_ID`

The app will automatically create headers and a metadata tab on first run.

### 5. Set Up Pub/Sub

```bash
gcloud pubsub topics create gmail-notifications

gcloud pubsub topics add-iam-policy-binding gmail-notifications \
  --member="serviceAccount:gmail-api-push@system.gserviceaccount.com" \
  --role="roles/pubsub.publisher"
```

### 6. Configure Environment

```bash
cp .env.example .env
# Edit .env with your values
```

### 7. Deploy

```bash
./deploy.sh
```

### 8. Create Cloud Scheduler Jobs

```bash
# First contact emails (every 15 min)
gcloud scheduler jobs create http process-first-contact \
  --schedule="*/15 * * * *" \
  --uri="https://REGION-PROJECT.cloudfunctions.net/processFirstContactEmails" \
  --http-method=POST \
  --oidc-service-account-email="SA_EMAIL" \
  --time-zone="America/New_York"

# Follow-up emails (Tuesdays at noon)
gcloud scheduler jobs create http process-follow-up \
  --schedule="0 12 * * 2" \
  --uri="https://REGION-PROJECT.cloudfunctions.net/processFollowUpEmails" \
  --http-method=POST \
  --oidc-service-account-email="SA_EMAIL" \
  --time-zone="America/New_York"

# Gmail watch renewal (daily at 2 AM)
gcloud scheduler jobs create http renew-gmail-watch \
  --schedule="0 2 * * *" \
  --uri="https://REGION-PROJECT.cloudfunctions.net/renewGmailWatch" \
  --http-method=POST \
  --oidc-service-account-email="SA_EMAIL" \
  --time-zone="America/New_York"
```

### 9. Initialize Gmail Watch

Trigger the renewGmailWatch function once to start watching the inbox:

```bash
gcloud functions call renewGmailWatch --gen2 --region=REGION
```

## Development

### Run Tests

```bash
npm test
```

### Project Structure

```
contact-flow/
├── packages/shared/      # Shared library (types, clients, parsers, templates)
├── functions/            # Cloud Functions (4 functions)
├── test/                 # Unit and integration tests
├── setup/                # OAuth setup script
└── deploy.sh             # Deployment script
```

## Google Sheet Columns

| Column | Description |
|--------|-------------|
| Name | Contact's full name |
| Email | Contact's email (primary key for dedup) |
| Phone | Phone number |
| Company | Company/organization |
| Title | Job title |
| Sender | Email of person who forwarded the contact |
| Sender Name | Display name of the sender |
| Date Added | When the contact was added |
| First Email Send At | Scheduled time for first email |
| First Email Sent | Actual send time (empty = not yet sent) |
| Follow-up Send At | Scheduled time for follow-up |
| Follow-up Sent | Actual send time (empty = not yet sent) |
| Status | pending / first-sent / follow-up-sent / error / skipped |
| Notes | Error messages or manual notes |
| Source | How the contact was detected (vcf-attachment / inline-vcard / heuristic / llm-extraction) |
| Message ID | Gmail message ID for audit trail |

## Future Features

- Weekly recap email (Saturday 1 AM) summarizing new contacts
- Per-sender email templates
- Web dashboard
- Business card OCR via Claude vision API
