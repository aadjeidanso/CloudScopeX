# CloudScopeX

CloudScopeX is a multi-cloud operations platform:
- Monitoring (service health + heartbeats)
- Alerting (events + Slack/Email notifications)
- Cost visibility (AWS/Azure/GCP)
- Cost optimization recommendations
- Observability stack (Prometheus + Grafana + Alertmanager)

## Stack
- Frontend: React + MUI
- API: FastAPI
- Data: PostgreSQL
- Workers: alert worker + cost worker
- Observability: Prometheus, Grafana, Alertmanager

## Features Implemented
- Org/user auth with JWT
- RBAC guard (`admin` routes)
- Service registration + heartbeat endpoints
- Alert rules + alert event history
- Cloud account linking (`AWS`, `AZURE`, `GCP`)
- Encrypted cloud credentials storage (`encrypted_credentials`)
- Cost sync API + automated background sync worker
- Cost summary/trend/recommendation APIs and UI pages
- Org API keys (`X-API-Key`) for ingestion endpoint
- Audit logs for sensitive actions
- Notification diagnostics and test endpoint
- `/metrics` Prometheus endpoint exposed by backend

## Local Run
1. Set `.env` (see variables below).
2. Start services:
   - `docker compose up --build -d`
3. Apply DB migrations:
   - `docker compose exec backend alembic upgrade head`
4. Start frontend:
   - `cd cloudscopex-frontend`
   - `npm install`
   - `npm run dev`

## Service URLs
- Frontend: `http://localhost:5173`
- API docs: `http://localhost:8000/docs`
- Prometheus: `http://localhost:9090`
- Alertmanager: `http://localhost:9093`
- Grafana: `http://localhost:3000`

## Required Env Vars
- `JWT_SECRET`
- `JWT_EXPIRE_MIN`
- `DATA_ENCRYPTION_KEY` (Fernet key; used for encrypting cloud credentials)
- `ALERTMANAGER_WEBHOOK_TOKEN` (shared secret for Alertmanager -> backend webhook)

Notification env vars:
- `ALERT_NOTIFICATIONS_ENABLED=true|false`
- `SLACK_WEBHOOK_URL`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USERNAME`
- `SMTP_PASSWORD`
- `EMAIL_FROM`
- `EMAIL_TO`

Grafana env vars (optional):
- `GRAFANA_ADMIN_USER`
- `GRAFANA_ADMIN_PASSWORD`

## Cloud Provider Ingestion
### AWS
- Link account with AWS account ID.
- Credentials JSON supports:
  - `aws_access_key_id`
  - `aws_secret_access_key`
  - `aws_session_token` (optional)
  - `aws_region` (optional)

### Azure
- Link account with subscription ID.
- Credentials JSON supports service principal:
  - `tenant_id`
  - `client_id`
  - `client_secret`

### GCP
- Link account with project ID.
- `config_json` must include:
  - `billing_export_table` (e.g. `project.dataset.gcp_billing_export`)
- Credentials JSON supports:
  - `service_account_json` (full service account JSON object)

## Notification Verification
1. Open Admin page in frontend (`/admin`) as admin.
2. Check notification status block.
3. Click `Send Test Notification`.
4. Result returns `slack_sent` and `email_sent`.

API equivalents:
- `GET /notifications/status`
- `POST /notifications/test`

## Prometheus / Alertmanager Verification
1. Start stack and migrations.
2. Open `http://localhost:9090/targets` and confirm `cloudscopex-backend` is `UP`.
3. Open `http://localhost:3000` and confirm `CloudScopeX Overview` dashboard loads.
4. Trigger backend downtime (stop backend container) and wait ~1-2 minutes.
5. Confirm:
   - Prometheus fires `CloudScopeXBackendDown`
   - Alertmanager receives alert
   - CloudScopeX stores alert in `Alerts` page under `Platform Alerts`
   - Slack/Email delivery is attempted through backend webhook integration

## API Highlights
- `POST /cloud-accounts`
- `POST /cloud-accounts/{id}/credentials`
- `POST /cloud-accounts/{id}/sync-costs?days=30`
- `GET /costs/summary?days=30`
- `GET /costs/trend?days=30`
- `GET /costs/recommendations`
- `POST /api-keys`
- `POST /api-keys/{id}/revoke`
- `GET /audit-logs`
- `POST /services/{id}/heartbeat-ingest` (`X-API-Key` header)
- `POST /integrations/alertmanager/webhook?token=...` (Alertmanager internal webhook)
- `GET /platform-alerts`

## Security Notes
- Rotate and revoke any exposed secrets immediately.
- API keys are shown once on creation and stored hashed.
- Cloud credentials are stored encrypted in DB.
