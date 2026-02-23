#!/usr/bin/env bash
set -euo pipefail

# Contact Flow - Deploy all Cloud Functions
# Usage: ./deploy.sh [--project PROJECT_ID] [--region REGION]

PROJECT_ID="${1:-$(gcloud config get-value project)}"
REGION="${2:-us-central1}"

echo "Deploying Contact Flow to project: $PROJECT_ID in region: $REGION"
echo "================================================================="

# Build shared package first
echo "Building shared package..."
npm run build --workspace=packages/shared

# Build all functions
echo "Building functions..."
npm run build --workspace=functions/on-email-received
npm run build --workspace=functions/process-first-contact
npm run build --workspace=functions/process-follow-up
npm run build --workspace=functions/renew-gmail-watch

echo ""
echo "Deploying onEmailReceived (Pub/Sub trigger)..."
gcloud functions deploy onEmailReceived \
  --gen2 \
  --runtime=nodejs20 \
  --region="$REGION" \
  --source=./functions/on-email-received \
  --entry-point=onEmailReceived \
  --trigger-topic=gmail-notifications \
  --memory=256MB \
  --timeout=60s \
  --project="$PROJECT_ID"

echo ""
echo "Deploying processFirstContactEmails (HTTP trigger)..."
gcloud functions deploy processFirstContactEmails \
  --gen2 \
  --runtime=nodejs20 \
  --region="$REGION" \
  --source=./functions/process-first-contact \
  --entry-point=processFirstContactEmails \
  --trigger-http \
  --no-allow-unauthenticated \
  --memory=256MB \
  --timeout=120s \
  --project="$PROJECT_ID"

echo ""
echo "Deploying processFollowUpEmails (HTTP trigger)..."
gcloud functions deploy processFollowUpEmails \
  --gen2 \
  --runtime=nodejs20 \
  --region="$REGION" \
  --source=./functions/process-follow-up \
  --entry-point=processFollowUpEmails \
  --trigger-http \
  --no-allow-unauthenticated \
  --memory=256MB \
  --timeout=120s \
  --project="$PROJECT_ID"

echo ""
echo "Deploying renewGmailWatch (HTTP trigger)..."
gcloud functions deploy renewGmailWatch \
  --gen2 \
  --runtime=nodejs20 \
  --region="$REGION" \
  --source=./functions/renew-gmail-watch \
  --entry-point=renewGmailWatch \
  --trigger-http \
  --no-allow-unauthenticated \
  --memory=128MB \
  --timeout=30s \
  --project="$PROJECT_ID"

echo ""
echo "================================================================="
echo "All functions deployed successfully!"
echo ""
echo "Next steps:"
echo "  1. Set environment variables for each function (use gcloud functions deploy --set-env-vars)"
echo "  2. Create Cloud Scheduler jobs (see README.md)"
echo "  3. Run the OAuth setup script to get a refresh token"
echo "  4. Trigger renewGmailWatch to start watching the inbox"
