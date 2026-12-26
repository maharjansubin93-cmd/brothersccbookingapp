# Brothers Carpet & Pest Solutions System

Bookings + CRM for Brothers Carpet & Pest Solutions. It covers the leads pipeline, where leads come from
(live chart), bookings, SMS (TextMagic), email, card payments (Stripe), bank transfer,
automatic reminders, and staff sign-in (password or Google) with an online/offline status.

Built with Next.js + PostgreSQL. Runs on **Railway** or **Hostinger** (Node.js web app), deployed from GitHub.

---

## What it does

| Area | What you get |
|---|---|
| **Leads (CRM)** | Staff enter every enquiry by hand: name, mobile, email, address and **where they found us** (required). Board with stages New → Contacted → Quoted → Booked → Completed → Lost. Notes and full SMS/email history per customer. |
| **Live lead-source chart** | Dashboard chart of leads by source (Facebook, Google Ads, Google search/Maps, Instagram, TikTok, referral…) for today / 7 / 30 / 90 days / 12 months. Refreshes every 20 seconds. Hover a bar for booked % and money paid; switch to a table view. |
| **Bookings** | Staff book jobs (carpet or pest): service, technician, date/time, address, price, notes. |
| **Technicians** | Settings → Technicians: name, mobile, calendar colour, working hours and days. Jobs are texted to the technician when assigned. |
| **Free-time picker** | Pick a date and the booking form shows each technician's free start times (inside their hours, with travel time between jobs). Click one to book it. A technician can **never be double-booked**: the server blocks overlapping jobs even if two staff book at once. |
| **Calendar** | Week view (jobs per day) and Day view (timeline per technician). Click an empty time in Day view to book it. |
| **Message templates** | Settings → Message templates: edit every SMS/email with `{placeholders}` like `{first_name}`, `{date}`, `{time}`, with a live preview and SMS length counter. |
| **SMS number** | Settings → SMS number: choose which TextMagic number (or sender name) texts come from. |
| **Invoices** | Invoices tab: create from a booking (or blank), edit lines (prices before GST, with 10% GST added underneath), numbered INV-1001… Your ABN, address and bank details (Settings → Business details) are on every invoice. Send by SMS/email; the customer's link prints or saves as PDF and (once Stripe is connected) takes card payments. Shows who created each invoice. |
| **Activity history** | Every lead shows who changed what and when: details, stage, quotes, bookings, payments and invoices. |
| **Reminders** | Automatic SMS + email 48 h, 24 h, 8 h and 1 h before each job (switch each on/off in Settings → Reminders), including how to get ready (per service) and access details. |
| **Google Calendar** | Settings → Google Calendar: connect a Google account and pick a calendar; every booking is added, updated and removed automatically. |
| **SMS & email** | TextMagic from your one number; replies land in **Messages**. Email through Resend. |
| **Reminders** | Automatic SMS + email 24 hours and 2 hours before each job. |
| **Payments** | Private payment page per booking with **Pay by card** (Stripe) and **bank transfer** details + reference. |
| **Staff** | Two levels: Admin and Owner / developer. Sign in with email + password **or Sign in with Google**. Green dot = online now, grey = offline with "last seen". |
| **Google Ads** | Paid jobs from Google Ads leads are reported back to Google Ads with their value (see below). |

---

## Security: how passwords and private details are protected

- **No secrets in the code or on GitHub.** Every password, API key, bank detail and database
  address is an *environment variable* entered on your host (Railway / Hostinger), never in a file.
  `.gitignore` blocks `.env` files from being uploaded. `.env.example` only lists the *names*.
- **First-run set-up page** creates the first owner account only while there are no accounts at all, then
  closes for good. Open your new site and create your owner login straight after the first deploy.
- **Staff passwords** are stored as bcrypt hashes. Nobody, not even an owner, can read them.
  Minimum 10 characters.
- **Lockout:** 5 wrong passwords for an account (or 20 from one internet address) locks it for
  15 minutes. An owner resetting the password unlocks it.
- **Sign in with Google** only lets in people whose Google email already exists on the Staff page.
  Anyone else is refused.
- **Sessions** use signed, HTTP-only, secure cookies that expire after 14 days. Signing out or being disabled
  ends all of that person's sessions. Disabled staff can't sign in.
- **Every page needs sign-in** except the customer payment page (which needs a long secret link)
  and the webhooks (which check a secret / Stripe signature).
- **Search engines are blocked** (`robots.txt` + `noindex` headers), and pages are never cached.
- **Browser security headers**: content security policy, no framing (clickjacking), HSTS, no-sniff.
- **Two user levels**, set per person on the Staff page and enforced on the server (see `lib/roles.js`):
  **Admin** (leads, quotes, bookings, calendar, messages, own account) and **Owner / developer** (everything:
  live dashboard, invoices, staff, settings, deleting records).
- The public website lead form is **switched off** (staff enter leads). Turn on with `LEAD_FORM_ENABLED=true` only if you need it.

**Keep it that way:** keep the GitHub repository **Private**, and never paste keys into code, chat or GitHub issues.

---

## Put it on GitHub

1. On GitHub: **New repository** → name it e.g. `brothers-system` → **Private** → Create.
2. On the new repo page click **uploading an existing file**, then drag in **everything inside**
   this folder (not the folder itself). Hidden files `.gitignore`, `.env.example` and `.nvmrc`
   should go too. On a Mac press <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>.</kbd> in Finder to see them.
3. Commit. Once the repo is connected to Claude, changes can be made and pushed straight from chat.

---

## Deploy

**To start you only need one setting: `DATABASE_URL`.** Everything else is optional and can be
added later, one feature at a time (SMS, email, card payments, Google sign-in, Google Ads).

### Option A: Hostinger (Business or Cloud plan)
Hostinger's built-in database is MySQL; this app needs **PostgreSQL**, so get a free one from **Supabase**:
1. https://supabase.com → New project (region: Sydney) → set a database password and save it.
2. Project → **Connect** → copy the connection string (Session pooler / URI) and put your
   database password into it where it says `[YOUR-PASSWORD]`.
3. hPanel → **Websites → Add Website → Node.js web app → Connect with GitHub** → pick this repo.
   Framework Next.js · Node 22 · build `npm run build` · start `npm start`.
4. When it asks for environment variables, add just one:
   `DATABASE_URL` = the Supabase string from step 2. Deploy.
5. Open your site. The first visit shows a **set-up page**: create your owner login. That's it.

### Option B: Railway
1. Railway → **New Project → Deploy from GitHub repo**, then **+ New → Database → PostgreSQL**.
2. App service → **Variables** → `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`.
3. **Settings → Networking → Generate Domain**, open it, and create your owner login.

### What the app sets up by itself
- Database tables and starter services (carpet + pest), on every start.
- A random secret key for sign-in sessions, kept in the database. Set `SESSION_SECRET` only if you want to choose it.
- Its own web address (for payment links in SMS/email), learned the first time staff use it.
  Set `APP_URL` if you'd rather fix it, e.g. `https://system.brotherscc.com.au`.
- SSL for hosted databases like Supabase.

> Reminders are sent by a timer inside the app. If your host ever puts the app to sleep, add a
> cron job (Hostinger hPanel → Advanced → Cron Jobs) every 5 minutes calling
> `curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://YOUR-APP/api/cron` (and set `CRON_SECRET`).

---

## Sign in with Google

1. Go to https://console.cloud.google.com → create a project (e.g. "Brothers System").
2. **APIs & Services → OAuth consent screen**: External, app name "Brothers Carpet & Pest Solutions System",
   your support email. Add scopes `email`, `profile`, `openid`.
3. **Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorised redirect URI: `https://YOUR-APP/api/auth/google/callback`
     (shown on the app's Settings page).
4. Copy the Client ID and Secret into `GOOGLE_LOGIN_CLIENT_ID` and `GOOGLE_LOGIN_CLIENT_SECRET`.
5. On the **Staff** page, add each person using **the same Google email they'll sign in with**.

Any Google account works (Gmail or Google Workspace), including the one used for Google Ads,
as long as that email is on the Staff page.

---

## Connect the other services

Check **Settings → Connections** after each one, then use **Send a test**.

**SMS: TextMagic.** Services → API → create key. Set `TEXTMAGIC_USERNAME`, `TEXTMAGIC_API_KEY`,
`TEXTMAGIC_FROM` (your number, `614…`). Replies are collected with the same key: every 3 seconds while someone has Messages open, otherwise every 30 seconds.
Optional, for instant replies: pick a random `TEXTMAGIC_WEBHOOK_SECRET` and set TextMagic → API → Callbacks → Inbound to `https://YOUR-APP/api/webhooks/textmagic?secret=THAT_SECRET`.

**Email: Resend.** Add and verify `brotherscc.com.au` (DNS records), create an API key.
Set `RESEND_API_KEY` and `EMAIL_FROM` = `Brothers Carpet & Pest <bookings@brotherscc.com.au>`.

**Card payments: Stripe.** `STRIPE_SECRET_KEY` from Developers → API keys (test with `sk_test_…`
and card 4242 4242 4242 4242 first). Add a webhook to `https://YOUR-APP/api/webhooks/stripe` for
`checkout.session.completed` and `checkout.session.async_payment_succeeded`, then copy its signing
secret to `STRIPE_WEBHOOK_SECRET`.

**Bank transfer.** `BANK_ACCOUNT_NAME`, `BANK_BSB`, `BANK_ACCOUNT_NUMBER`. Shown to customers on
their payment page. Mark bank transfers paid on the booking once the money arrives.

**Google Ads conversions (optional).**
Because staff enter leads by hand there's usually no click ID, so for leads marked **Google Ads**
the app sends the customer's email and mobile, SHA-256 hashed (never readable), and Google matches
them to the ad click. This only works if *enhanced conversions for leads* is on in Google Ads
(Goals → Settings) and your website tag collects it. Match rates are lower for phone-only leads.
If you do have a `gclid`, paste it on the lead and it's used instead.
Variables: `GOOGLE_ADS_DEVELOPER_TOKEN` (manager account → API Center; approval can take weeks),
`GOOGLE_ADS_CLIENT_ID` / `_CLIENT_SECRET` / `_REFRESH_TOKEN`, `GOOGLE_ADS_CUSTOMER_ID`,
`GOOGLE_ADS_LOGIN_CUSTOMER_ID` (if using a manager account), `GOOGLE_ADS_CONVERSION_ACTION_ID`
(an "Import → CRM / clicks" conversion action), `GOOGLE_ADS_CONVERSION_TRIGGER` = `paid` or `booked`.

---

## Changing things

| What | Where |
|---|---|
| Lead sources list (chart categories) | `LEAD_SOURCES` in `lib/format.js` |
| SMS / email wording | `lib/templates.js` |
| Reminder timing | `lib/jobs.js` |
| Colours, fonts | top of `app/globals.css` |
| Logo | add `public/logo.png`, or set `LOGO_URL` |
| Services & prices | Settings page in the app |
| Lockout rules | `lib/login.js` |

## Run it on a computer

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL
npm run dev                  # http://localhost:3000
```

## Project layout

```
app/(app)/            signed-in pages: dashboard, leads, bookings, messages, staff, settings
app/(app)/actions.js  everything the forms do
app/login/            sign-in page (password + Google)
app/api/              Google sign-in, heartbeat/presence, stats, webhooks, cron
app/pay/              customer payment page
components/           chart, presence list, logo, form pieces
lib/                  database, schema, sign-in, SMS/email, payments, reminders, Google Ads
```
