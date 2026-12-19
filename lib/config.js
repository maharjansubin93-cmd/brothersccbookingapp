// All business settings come from environment variables (Railway → Variables).
const env = (k, d = '') => (process.env[k] ?? d).toString().trim();

export const config = {
  // APP_URL is optional: without it the app works out its own address (see lib/appurl.js).
  get appUrl() {
    return (process.env.APP_URL || globalThis.__appUrl || 'http://localhost:3000').trim().replace(/\/$/, '');
  },
  timezone: env('TIMEZONE', 'Australia/Sydney'),
  currency: env('CURRENCY', 'AUD'),

  appName: env('APP_NAME', 'Brothers Carpet & Pest Solutions System'),
  logoUrl: env('LOGO_URL', 'https://google.brotherscc.com.au/login/wp-content/uploads/2026/10/Green-Notary-Solutions-27-1.png'),

  business: {
    name: env('BUSINESS_NAME', 'Brothers Carpet & Pest Solutions'),
    phone: env('BUSINESS_PHONE', '1300 004 300'),
    email: env('BUSINESS_EMAIL'),
    notifyEmail: env('NOTIFY_EMAIL'), // gets an email for each new website lead
  },

  bank: {
    accountName: env('BANK_ACCOUNT_NAME'),
    bsb: env('BANK_BSB'),
    accountNumber: env('BANK_ACCOUNT_NUMBER'),
  },

  textmagic: {
    username: env('TEXTMAGIC_USERNAME'),
    apiKey: env('TEXTMAGIC_API_KEY'),
    from: env('TEXTMAGIC_FROM'), // your dedicated TextMagic number, e.g. 61480000000
    webhookSecret: env('TEXTMAGIC_WEBHOOK_SECRET'),
  },

  email: {
    resendKey: env('RESEND_API_KEY'),
    from: env('EMAIL_FROM'), // e.g. "SM Steam Cleaning <bookings@yourdomain.com.au>"
  },

  stripe: {
    secretKey: env('STRIPE_SECRET_KEY'),
    webhookSecret: env('STRIPE_WEBHOOK_SECRET'),
  },

  reminders: {
    enabled: env('REMINDERS_ENABLED', 'true') !== 'false',
    hoursBefore: [24, 2],
  },

  googleAds: {
    developerToken: env('GOOGLE_ADS_DEVELOPER_TOKEN'),
    clientId: env('GOOGLE_ADS_CLIENT_ID'),
    clientSecret: env('GOOGLE_ADS_CLIENT_SECRET'),
    refreshToken: env('GOOGLE_ADS_REFRESH_TOKEN'),
    customerId: env('GOOGLE_ADS_CUSTOMER_ID').replace(/-/g, ''),
    loginCustomerId: env('GOOGLE_ADS_LOGIN_CUSTOMER_ID').replace(/-/g, ''),
    conversionActionId: env('GOOGLE_ADS_CONVERSION_ACTION_ID'),
    apiVersion: env('GOOGLE_ADS_API_VERSION', 'v26'),
    trigger: env('GOOGLE_ADS_CONVERSION_TRIGGER', 'paid'), // 'booked' or 'paid'
  },

  // "Sign in with Google" for staff (only emails already added on the Staff page can get in)
  googleLogin: {
    clientId: env('GOOGLE_LOGIN_CLIENT_ID'),
    clientSecret: env('GOOGLE_LOGIN_CLIENT_SECRET'),
  },

  // Public website quote form endpoint. Off unless you turn it on.
  leadFormEnabled: env('LEAD_FORM_ENABLED', 'false') === 'true',

  cronSecret: env('CRON_SECRET'),
};

export const integrations = {
  sms: () => !!(config.textmagic.username && config.textmagic.apiKey),
  email: () => !!(config.email.resendKey && config.email.from),
  stripe: () => !!config.stripe.secretKey,
  bank: () => !!(config.bank.bsb && config.bank.accountNumber),
  googleLogin: () => !!(config.googleLogin.clientId && config.googleLogin.clientSecret),
  googleAds: () => {
    const g = config.googleAds;
    return !!(g.developerToken && g.clientId && g.clientSecret && g.refreshToken && g.customerId && g.conversionActionId);
  },
};
