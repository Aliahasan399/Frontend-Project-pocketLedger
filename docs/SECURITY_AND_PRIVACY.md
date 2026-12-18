# Security and privacy

PocketLedger is a **local-first** application: there is no PocketLedger application server, no account system, and no outbound data flow from the app. The public demo is served as a static site from GitHub Pages. This document describes exactly where data lives, what the real limits are, what is simulated, and what a secure real-bank integration would require.

## 1. Local-first architecture

- All financial records are stored in the browser's **IndexedDB** database `pocketledger` through Dexie. Interface preferences (theme, reduced motion, sidebar/period state) are stored in **localStorage**.
- There is **no backend** in this repository: no API routes, no database server, no authentication service, no analytics SDK, no error-reporting SDK, and no server-side secrets.
- At runtime the app does not fetch financial data, exchange rates, fonts, or user data from any remote service. Fonts are bundled at build time by `next/font` and served from the same static origin as the rest of the site; charts, icons, and styles ship with the application. The only network requests are for the static site files themselves.
- CSV files are read and parsed entirely in the browser (`FileReader` + PapaParse). Exports and JSON backups are created in memory as Blobs and downloaded locally. Nothing is uploaded.

### What “local-first” does and does not mean

| It means | It does not mean |
|---|---|
| Your data stays on the device and browser profile you used | That the data is encrypted, hidden from other users of this device, or backed up |
| There is no remote server that could be breached or subpoenaed for your ledger | That the app is immune to a compromised browser, malicious extension, or someone with access to your unlocked device |
| You can export everything and delete everything yourself | That a lost device or cleared browser data can be recovered |

## 2. Where data lives

| Storage | Key / database | Contents |
|---|---|---|
| IndexedDB | Database `pocketledger` (version 1) | 12 object stores: `preferences`, `accounts`, `categories`, `transactions`, `budgets`, `recurringPayments`, `savingsGoals`, `savingsContributions`, `categorizationRules`, `notifications`, `exchangeRates`, `reminders` |
| localStorage | `pocketledger:theme` | `light`, `dark`, or `system` for first paint |
| localStorage | `pocketledger:reduced-motion` | `system` or `reduce` for first paint |
| localStorage | `pocketledger:ui` | Persisted Zustand UI state: sidebar collapsed, shared reporting period, custom range |

- IndexedDB and localStorage are **origin-scoped**: `http://localhost:3000`, `http://127.0.0.1:3100`, and the hosted site `https://aliahasan399.github.io` each have a separate, empty database. Moving a workspace between origins or browsers requires exporting a JSON backup and restoring it.
- Clearing site data for the origin (or the “Reset application data” action) removes the ledger. Private/incognito windows start empty and discard data when closed.
- The `ThemeScript` inline script reads only localStorage theme keys to set the `dark` class and reduced-motion flag before hydration.

## 3. Browser-side storage limitations (no security theatre)

- **Browser storage is not encrypted for you.** IndexedDB and localStorage are plain stores managed by the browser; PocketLedger does not add encryption.
- **No claim of “bank-grade security”, “encrypted storage”, or certifications.** The Settings → Privacy panel and the public `/privacy` page state this explicitly.
- Anyone who can use the same browser profile or device can open DevTools and read the database. Some browser extensions can too. Use PocketLedger on a device and profile you trust.
- There is no passcode lock, auto-lock, or session timeout. Do not store information you would not want readable on that device (for example, notes containing secrets).
- Browser storage quotas vary. Import is capped at 2 MB / 5,000 rows per CSV so typical personal ledgers stay well within quota; a `QuotaExceededError` would surface through the error boundary/toast rather than silent data loss.

## 4. Simulated bank integrations

The “Connect demo bank” dialog is a **simulation** and says so in three places (dialog description, warning banner, and the provider notice):

- Adds sample accounts from three fictional institutions: a checking account, a mobile wallet, and a USD travel card, with a handful of sample transactions dated relative to today.
- Accounts are stored with `isDemo: true`, a demo `institution` label (“Demo Bank (simulated)”), a Demo badge in the UI, and `demo-` id prefixes; transactions use `source: "bank-demo"`.
- No credentials are requested, no bank login is opened, no network request is made, and the completion toast says “This is simulated data — no real bank was contacted.”
- The same applies to on-demand demo scenarios (Salaried employee, University student, Freelancer with irregular income, Household): every record is fictional, tagged as demo, and removable with “Clear demo data”.
- The hosted portfolio demo repeats a clear notice on the landing page, onboarding, privacy page, and Settings → Privacy: this is a public portfolio demo and visitors should not enter real bank credentials, card numbers, or other sensitive banking information. No real Plaid credentials, bank logins, or payment processing exist anywhere in the app.

## 5. Disabled Plaid provider

`src/lib/integrations/bank-provider.ts` exposes the integration boundary:

```ts
BANK_PROVIDERS = [
  { id: "demo-institutions", kind: "demo", available: true,  notice: "Simulated for demonstration…" },
  { id: "plaid-sandbox",     kind: "plaid", available: false, notice: "Disabled by design. Real Plaid needs server routes…" },
]
```

The Plaid entry is intentionally not available and is displayed in the connect dialog only as an explanation. No Plaid SDK, key, client id, or token exists in the repository.

### Why Plaid cannot be done safely in browser code

Plaid's documented flow requires:

1. **Create a Link token** (`/link/token/create`) — must be done server-side with your Plaid `client_id` and secret.
2. **Open Plaid Link** in the browser with the short-lived Link token and receive a `public_token`.
3. **Exchange the public token** for an `access_token` (`/item/public_token/exchange`) — must be server-side; an access token grants ongoing access to the bank item and must never reach the browser or be stored there.
4. **Store access tokens securely** (encrypted at rest, per user, with key rotation and revocation).
5. **Fetch and sync transactions** (`/transactions/sync`) and handle **webhooks** for new data, item errors, and consent expiry.
6. Provide legal/privacy disclosures, user data deletion, and Plaid-required consent flows.

Any implementation that puts the Plaid secret or an access token in frontend code compromises the entire integration. That is why the provider is disabled rather than faked.

## 6. Requirements for a real bank integration

A future production implementation would add:

- **Server route handlers** (inside this Next.js app or a separate backend) for Link token creation, public token exchange, token encryption/storage, transaction sync, and webhook verification.
- **Per-user authentication and authorization**; access tokens bound to the authenticated user and never returned to the client.
- **Encryption at rest** for access tokens with a managed key, plus audit logging of token access.
- **A sync model** that imports bank transactions into the same ledger repositories (mapping Plaid accounts to PocketLedger accounts and using the existing CSV-style deduplication on `transaction_id`/fingerprints).
- **Error and revocation handling**: item login required, consent expiry, and user-initiated disconnection that deletes tokens and optionally bank-imported data.
- **Clear labelling** in the UI of which accounts are connected, last-synced time, and what data is shared — replacing the simulated provider under the same `BankProviderInfo` interface shown above.

## 7. User data export and deletion

| Action | Where | Effect |
|---|---|---|
| Export JSON backup | Settings → Data → Export backup | Downloads `pocketledger-backup-YYYY-MM-DD.json` with `{ app: "pocketledger", version: 1, exportedAt, data }` containing all 12 tables |
| Restore JSON backup | Settings → Data → Choose backup file | The file is validated with Zod (`backupSchema`) before a summary dialog. Confirming replaces all tables in one Dexie transaction; malformed files are rejected and existing data is untouched |
| Export transactions | Transactions → Export; Settings → Data | CSV of all/filtered/selected transactions, or monthly summary |
| Clear demo data | Settings → Data | Removes demo accounts, demo transactions, and `demo-`-prefixed budgets, goals, contributions, schedules, rules, notifications, reminders. Categories, starter rules, and user-created records remain |
| Reset application data | Settings → Data | Clears every table including preferences in one transaction and restarts onboarding |
| Clear site data | Browser settings | Removes the IndexedDB database and localStorage keys for the origin (irreversible without a backup) |
| Clear in-app notifications | Notification centre | Deletes all notifications only |

There is no server-side copy of user data to delete; deleting local data removes it completely from PocketLedger's side. Users should export a backup before clearing browser data.

## 8. Input handling and safe rendering

- **React escaping by default:** all user text is rendered as text nodes; `dangerouslySetInnerHTML` is used only for the static, developer-authored `ThemeScript`.
- **Validation at boundaries:** every repository write validates entities with Zod; CSV rows, backup files, exchange rates, and forms are validated before persistence. Invalid CSV rows are skipped and reported; invalid backups are rejected.
- **URL handling:** navigation targets come from app-controlled routes or `NEXT_PUBLIC_*` environment configuration; no user-supplied HTML or script is injected.
- **Error messages:** `DomainError` messages are written to be user-safe; unexpected errors are logged to the browser console by the error boundary and never sent to a server.
- **Dependencies:** see `package-lock.json`. `npm audit` was not part of the verified release checks (no claim of zero vulnerabilities is made).

## 9. Deployment considerations

- **Production hosting:** PocketLedger is deployed as a static export on **GitHub Pages** at <https://aliahasan399.github.io/Frontend-Project-pocketLedger/> (HTTPS enforced, publishing source `GitHub Actions`). `.github/workflows/deploy.yml` builds `out/` with `GITHUB_PAGES=true` and deploys it through GitHub's official Pages actions.
- **Hosting-provider data:** GitHub serves the HTML, CSS, JavaScript, favicon, and bundled font files. As with any web host, GitHub may keep standard access logs under its own privacy statement; PocketLedger adds no analytics, cookies, tracking pixels, or third-party scripts. The app never sends ledger data over the network.
- **Origin isolation:** IndexedDB and localStorage are scoped to the production origin `https://aliahasan399.github.io` and the visitor's browser profile. The live site starts empty on first visit, stays local to that browser, and does not sync with other visitors, devices, or `localhost` workspaces.
- **Static hosting boundary:** GitHub Pages only serves static files. There are no API routes, server actions, cookies, middleware, or runtime secrets in the deployment; the Plaid provider remains disabled and simulated data stays labelled as simulated.
- **Host integrity:** because the browser executes the static JavaScript served by GitHub Pages, compromising that host or account could expose ledger data; HTTPS is enforced and repository write access should stay protected. When self-hosting, serve over HTTPS and consider a Content Security Policy.
- **Never** add third-party analytics, session replay, or remote font/script tags to a local-first finance app without updating this document and the in-app privacy panel; those would contradict the current claims.
- The repository contains no secrets. Only `NEXT_PUBLIC_*` variables are read in client code (link destinations), and they contain public URLs only.

## 10. Reporting a concern

For security or privacy issues in this portfolio project, open an issue on the GitHub repository without including sensitive personal data. This project has not undergone a third-party security audit or penetration test; the statements here describe the architecture and its limitations, not a certification.
