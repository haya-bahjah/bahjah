import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: required('DATABASE_URL'),
  redisUrl: required('REDIS_URL'),
  jwtSecret: required('JWT_SECRET'),
  webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
  // Origins a packaged TV app presents, which are never bahjah.com.
  //
  // A Tizen or webOS app runs its own code from inside its package, so the
  // engine reports the origin as 'file://' -- or, on several engines, the
  // literal string 'null' -- and some WebView configurations send no Origin
  // header at all. webOrigin above is a single string, so without this the
  // API and, more importantly, the socket.io handshake would refuse every
  // packaged build. A refused handshake is terminal in socket.io 4.x: the
  // client gets one connect_error and the manager goes idle rather than
  // retrying, so the television shows a connection error and stays there
  // until the app is restarted.
  //
  // Overridable so a new platform can be added without a deploy, but the
  // default covers the packaged cases we know about.
  tvAppOrigins: (process.env.TV_APP_ORIGINS ?? 'null,file://')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  // None of the three Moyasar vars are required at boot -- a deploy with
  // payments not yet configured should serve every other route normally
  // rather than crash-loop the whole app. payments/service.ts and
  // moyasarClient.ts reject with a clear "not configured" error the moment
  // something actually tries to use whichever one is missing.
  moyasarSecretKey: process.env.MOYASAR_SECRET_KEY || null,
  moyasarPublishableKey: process.env.MOYASAR_PUBLISHABLE_KEY || null,
  moyasarWebhookSecret: process.env.MOYASAR_WEBHOOK_SECRET || null,
  // Contact-form email, optional at boot for the same reason as the Moyasar
  // keys: a deploy without it should serve the whole site normally and only
  // fail when someone actually submits the form. mailFrom must be an address
  // on a domain verified with Resend, or the API rejects the send.
  resendApiKey: process.env.RESEND_API_KEY || null,
  mailFrom: process.env.MAIL_FROM || null,
  contactInbox: process.env.CONTACT_INBOX || 'contact@bahjah.com',
  // Who may open the admin pages, as a comma-separated list of account
  // emails. Access is per-account, not per-link: an admin signs in normally
  // and the routes check their email against this list, so the credential is
  // the account's own password, not a URL that leaks through history or a
  // forwarded message.
  //
  // The Bahjah admin account is the default so the pages work on a fresh
  // deploy without a secrets change -- naming it here is safe because the
  // string is not the credential; signing in as it is. ADMIN_EMAILS
  // *replaces* this rather than adding to it, so an environment that sets it
  // has to name every admin. Set it to a single space to lock the pages for
  // everyone.
  adminEmails: (process.env.ADMIN_EMAILS || 'develop@bahjah.com')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),

  // The two rehearsal plans in payments/plans.ts charge a real card a real
  // amount -- 50 and 150 SAR -- so that a live-key payment and an Apple Pay
  // sheet can be exercised end to end. They are useful on staging and a
  // liability anywhere else.
  //
  // Opt-in rather than opt-out, because the failure modes are not symmetric.
  // Forgetting to disable them in production puts a card reading "Test - 50
  // SAR / Staging payment test only" above the Day Pass on bahjah.com, with a
  // working Select button; forgetting to enable them on staging means a
  // tester has to add an environment variable. Only one of those takes money
  // from somebody.
  enableTestPlans: process.env.ENABLE_TEST_PLANS === 'true',

  // A shared passphrase that opens the admin pages without a Bahjah account.
  //
  // Weaker than the account gate beside it and deliberately kept as the
  // second way in rather than the only one: a shared secret cannot say who
  // looked, cannot be revoked for one person without changing it for
  // everyone, and travels in chat apps. It exists because being locked out of
  // your own dashboard until a secrets change lands is its own kind of
  // problem.
  //
  // No default, ever. Unset means the portal is closed and the account list
  // is the only way in -- a fallback password would be a password everybody
  // knows. Short ones are refused outright rather than warned about: this
  // guards revenue and user counts, and the whole secret is one string.
  adminPassword: (() => {
    const raw = process.env.ADMIN_PASSWORD;
    if (!raw) return null;
    if (raw.length < 12) {
      console.error('ADMIN_PASSWORD is shorter than 12 characters -- the admin portal stays closed. Set a longer one.');
      return null;
    }
    return raw;
  })(),
};
