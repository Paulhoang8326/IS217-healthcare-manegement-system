# HMS Render demo (isolated, no production data)

This deploy-only configuration packages React/Vite, Laravel/PHP 8.4-FPM, Node 22 booking agent and the Laravel scheduler in one Free Docker web service. Nginx keeps the existing same-origin API routing. Render handles CD natively. The legacy Azure SSH deployment workflows are disabled in GitHub Actions and removed from this demo branch; Git history retains them for reference.

## Before deploying on iPhone

1. Use a **new empty MySQL 8 database** on a separate provider, not the Azure DB. Clever Cloud MySQL DEV is one candidate (free, no SLA/backups). Confirm the checkout shows $0, supports remote verified TLS and the database credentials grant CREATE/ALTER/INDEX/REFERENCES and write privileges. Do not use a real patient database. Aiven's MySQL free tier has been retired. If free MySQL cannot provide verified TLS, stop and choose another provider or approve a paid option separately.
2. Open https://dashboard.render.com/ in Safari; sign in with GitHub and authorize only the HMS repository. Select New > Blueprint, connect HMS, select branch `chore/render-demo`, path `render.yaml`. Review one **Free** web service, no disk, paid service, or database. Keep Blueprint auto-sync disabled to avoid unintended infrastructure changes. Verify the service's Auto-Deploy setting is **After CI Checks Pass**, matching `autoDeployTrigger: checksPass` in `render.yaml`. If a paid plan or charge is shown, do not continue.
3. Fill DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME and DB_PASSWORD with the **new** database credentials. Render generates APP_KEY, JWT_SECRET, HMS_DEMO_DB_TOKEN, HMS_DEMO_PASSWORD and SEPAY_WEBHOOK_SECRET independently. Never paste them into chat or GitHub. MYSQL_ATTR_SSL_CA defaults to the system CA bundle. If the DB provider supplies a separate trusted CA, add it in Render Environment > Secret Files as `mysql-ca.pem` and set MYSQL_ATTR_SSL_CA=/etc/secrets/mysql-ca.pem before retrying. Never disable verification.
4. Deploy. On startup the DB guard requires encrypted MySQL, refuses a nonempty unbound DB, then runs migrations (not migrate:fresh). A transactional one-time seed creates the existing seven demo users and catalog data, replacing the bundled password hash with the Render-generated private password. Keep HMS_DEMO_DB_TOKEN and APP_KEY stable across restarts. If setup fails, inspect logs; don't delete a populated DB or bypass the identity marker. This is for a dedicated disposable demo only.
5. Open the service URL, then /up, /login and test login with admin.demo@healthcare.test and the HMS_DEMO_PASSWORD from the Environment tab. Other roles use doctor, patient, receptionist, technician, pharmacist and accountant with the same suffix. Do not publicly distribute the password. Confirm startup, login, CRUD persistence after a restart, and all seven role flows before use.

## Demo limits / integrations

- Render Free sleeps when idle and has ephemeral file storage; its scheduler stops during sleep. MySQL data is external and survives service restart, but uploaded files stored locally do not. No live patients, payment transactions, or production use.
- No outbound SMTP on Render Free ports 25/465/587. MAIL_MAILER=array intentionally disables real email. Registration/password-reset delivery is not enabled. For real mail a separately approved HTTPS mail integration or compatible permitted SMTP relay and tested config is needed.
- AI booking routes are deployed, but LLM chat is disabled by default using an unreachable loopback URL. To enable, set LLM_BASE_URL, LLM_MODEL and LLM_API_KEY from an authorized provider, with a confirmed free quota/spend cap, and manually redeploy. No payment/account info or patient data should be sent to third-party models. 
- Google OAuth is disabled unless matching GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID are provided and the Render origin is registered with Google. The VITE value must be present at image build time.
- SePay refund automation disabled; no production bank account, real webhook or existing secrets should be reused. QR/payment integration requires a separate sandbox account and separately approved setup.
- Frankfurt is chosen to reduce DB latency if using Clever Cloud France. A different region may be appropriate for a different database. Free quotas are shared per Render workspace and resource limits may cause OOM; only proceed after smoke tests and review.
- If Render requires billing or the provider cannot meet free/TLS requirements, stop. Do not switch to PostgreSQL or SQLite as a shortcut: HMS schema and contract rely on MySQL semantics.

## CI-gated continuous deployment

Every push to `chore/render-demo` triggers `render-demo-smoke.yml`. Render deploys the linked branch automatically only after the commit's detected CI checks pass; failed or missing checks block automatic deploys. Existing component CI workflows also run when their path filters match. Do not use On Commit or manual deploy to bypass CI. Check the GitHub commit's checks and the Render deploy history for the same SHA. The service uses the existing Free Docker instance; no deploy hook or Render API key is required.

## Smoke checks

The dedicated GitHub Actions workflow builds this image, boots an isolated TLS MySQL 8 container, limits HMS to 512 MiB, checks /up, SPA login and login API, probes the agent's unauthenticated response, then restarts the app and repeats. No Azure or external secrets, no real LLM calls. A passing CI run is not a substitute for Render live testing or full seven-role UAT.
