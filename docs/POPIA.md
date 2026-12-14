# POPIA: personal information and contractor quotes

How BuildCompare SA handles personal and confidential information under the Protection of Personal
Information Act, 2013 (POPIA). This is an engineering record of what the system does, not legal advice.
Any legal or compliance call (consent wording, cross-border transfers, pooling, retention periods) is a
**founder decision**: ask in-session and log it in `tasks/DECISIONS.md`.

Last reviewed: 2026-12-14 (task 002).

## What we store

| Data | Where | Whose | Notes |
|---|---|---|---|
| Email, full name, role | Supabase Auth + `profiles` | the contractor user | Created at signup by the `on_auth_user_created` trigger. |
| CIDB grading (e.g. `4GB`) | `profiles.cidb_grading` | the contractor's business | Business data, owner-only via RLS. |
| Projects, saved lines, budgets | `projects`, `project_materials` | the contractor | Owner-only via RLS. |
| Feedback messages | `feedback` | the user | Stores `user_email` (or "anonymous") and browser metadata. Readable only with the service role. |
| Session tokens | browser cookies (`@supabase/ssr`) | the user | Managed by Supabase Auth. |
| Rate-limit counters | server memory only | keyed by user id | Not persisted; gone within one window. |
| **Coming in v1:** uploaded BoQs and supplier quotes (files, extracted rows, prices, supplier names, contact details on the quote) | new tenant tables (tasks 006 to 008) | the contractor, and the **supplier** who issued the quote | See "Supplier quotes" below. |

We do not collect ID numbers or payment details. Billing is out of v1.

## Supplier quotes (the sensitive part)

A supplier quote is commercially confidential to the supplier and the contractor it was sent to, and
it usually names a person (sales rep name, phone, email), which is personal information.

Locked decision **L-08**: quotes are **private to the uploading tenant**, enforced by row-level security
on every quote table. Owner/visibility columns are reserved so pooling could be added later, but
**pooling (showing one contractor's quote prices to another) is not allowed in v1** and would need POPIA
and confidentiality work plus a new founder decision.

Rules for code that touches quotes:
- RLS on every tenant table; never disable it to make something work.
- No quote data in logs, analytics or error messages shown to other users.
- The RFQ export (task 013) carries only the contractor's BoQ lines and blank price columns: never another
  supplier's prices.
- The extracted rows are shown to the user to confirm before anything is saved (L-16).

## Who processes it (operators)

| Operator | What it receives | Where | Notes |
|---|---|---|---|
| Supabase | all stored data above | the region chosen for the project | **To confirm:** the production project's region. |
| Vercel | requests in transit; no persistent storage of our data | Vercel edge/serverless | Hosting. |
| DeepSeek | text extracted from uploaded BoQs (and, from task 008, text-PDF quotes) | **China** | Primary AI provider. Sending quote text that names a person is a cross-border transfer (POPIA s72). **Open question for the founder** before 008 ships: acceptable with contractor consent, or strip contact details first, or use another provider for quotes. |
| Groq | same as DeepSeek, only when DeepSeek fails | USA | Fallback provider. |

The retired retail scraper (Browserbase) sent no personal data and is being deleted (task 004).

## Data-subject rights: current gaps

- **Access/correction:** users see and edit their projects and profile in the app.
- **Deletion:** there is **no in-app account deletion** today; it is done manually in the Supabase
  dashboard on request. A self-service delete (cascading projects and, later, quotes) is a gap to close
  before taking real customers.
- **Consent / notice:** the signup page shows **no privacy notice or terms** today. Gap to close before
  real customers (founder decides the wording).

## Security measures in place

- TLS in transit (Vercel, Supabase); Supabase encrypts data at rest.
- Every API route requires a verified Supabase user (`requireUser()`, which revalidates the JWT).
- RLS on every table; `price_cache` is the only world-readable table and holds no personal data.
- Secrets only in environment variables (`.env*` is gitignored).

## Breach response

POPIA s22: if personal information is accessed by an unauthorised person, notify the Information
Regulator and the affected people **as soon as reasonably possible**. In practice: contain, take stock of
what was exposed, tell the founder immediately, and the founder notifies.

- Information Officer: the founder. Contact address **to confirm** (an old doc listed
  `privacy@buildcompare.co.za`; unverified that the mailbox exists).
- Information Regulator: https://inforegulator.org.za
