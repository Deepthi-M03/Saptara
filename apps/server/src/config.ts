// All configuration comes from environment variables (see .env.example). No secrets in code.
import { readFileSync, existsSync } from "node:fs";

// Load a .env file if present (simple KEY=VALUE, no interpolation). Real env wins.
for (const f of [".env", "../../.env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^"(.*)"$/, "$1");
  }
  break;
}

const env = (k: string, d = "") => process.env[k] ?? d;
const isProd = env("NODE_ENV") === "production";

export const config = {
  isProd,
  port: Number(env("PORT", "4000")),
  appUrl: env("APP_URL", "http://localhost:4000"),
  databaseUrl: env("DATABASE_URL"),
  sessionSecret: env("SESSION_SECRET"),
  /** Used to hash e-mail links (password reset / e-mail verification). Falls back to SESSION_SECRET. */
  tokenSecret: env("TOKEN_HMAC_SECRET", env("OTP_HMAC_SECRET", env("SESSION_SECRET"))),
  /** DEV ONLY: return password-reset / verification links in API responses when no e-mail provider is set. */
  devEcho: env("DEV_ECHO_LINKS", env("OTP_DEV_ECHO")) === "true",
  google: {
    clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET"),
    authUrl: env("GOOGLE_AUTH_URL", "https://accounts.google.com/o/oauth2/v2/auth"),
    tokenUrl: env("GOOGLE_TOKEN_URL", "https://oauth2.googleapis.com/token"),
    jwksUrl: env("GOOGLE_JWKS_URL", "https://www.googleapis.com/oauth2/v3/certs"),
    issuers: env("GOOGLE_ISSUERS", "https://accounts.google.com,accounts.google.com").split(","),
  },
  android: { packageName: env("ANDROID_PACKAGE_NAME"), sha256: env("ANDROID_SHA256_CERT_FINGERPRINTS") },
  razorpay: { keyId: env("RAZORPAY_KEY_ID"), keySecret: env("RAZORPAY_KEY_SECRET"), webhookSecret: env("RAZORPAY_WEBHOOK_SECRET"), apiBase: env("RAZORPAY_API_BASE", "https://api.razorpay.com/v1"), planLegacy: env("RAZORPAY_PLAN_LEGACY"), planAi: env("RAZORPAY_PLAN_AI") },
  sms: { provider: env("SMS_PROVIDER", "console"), apiKey: env("SMS_API_KEY"), sender: env("SMS_SENDER_ID"), templateOtp: env("SMS_DLT_TEMPLATE_OTP"), templateNotify: env("SMS_DLT_TEMPLATE_NOTIFY") },
  email: { provider: env("EMAIL_PROVIDER", "console"), apiKey: env("EMAIL_API_KEY"), from: env("EMAIL_FROM", "Saptara <no-reply@saptara.local>") },
  ai: { provider: env("AI_PROVIDER", "none"), apiKey: env("AI_API_KEY"), model: env("AI_MODEL", "claude-haiku-4-5"), apiBase: env("AI_API_BASE", "https://api.anthropic.com/v1") },
  storageDir: env("STORAGE_DIR", "./storage"),
  webDist: env("WEB_DIST", "../web/dist"),
  vapid: { publicKey: env("VAPID_PUBLIC_KEY"), privateKey: env("VAPID_PRIVATE_KEY"), subject: env("VAPID_SUBJECT", "mailto:support@saptara.local") },
  googleMapsKey: env("GOOGLE_MAPS_API_KEY"),
  /** Public contact address, and the shared inbox staff read/reply to in Admin → Mailbox (Gmail: IMAP + app password). */
  mailbox: {
    address: env("MAILBOX_ADDRESS", "adminsaptara@gmail.com"), password: env("MAILBOX_APP_PASSWORD"),
    imapHost: env("MAILBOX_IMAP_HOST", "imap.gmail.com"), imapPort: Number(env("MAILBOX_IMAP_PORT", "993")),
    smtpHost: env("MAILBOX_SMTP_HOST", "smtp.gmail.com"), smtpPort: Number(env("MAILBOX_SMTP_PORT", "465")),
    tls: env("MAILBOX_TLS", "true") !== "false", displayName: env("MAILBOX_NAME", "Saptara Support"),
  },
  /** Optional cloud voice for Tamil/Malayalam "Listen" when the device has no voice for that language (Google Cloud Text-to-Speech). */
  tts: { key: env("GOOGLE_TTS_API_KEY"), apiBase: env("GOOGLE_TTS_API_BASE", "https://texttospeech.googleapis.com/v1") },
  company: { name: env("COMPANY_LEGAL_NAME", "Saptara (operator name to be configured)"), gstin: env("COMPANY_GSTIN"), address: env("COMPANY_ADDRESS", ""), grievanceEmail: env("GRIEVANCE_EMAIL", "grievance@saptara.local") },
  trustProxy: env("TRUST_PROXY") === "true",
};

export function assertConfig() {
  const missing = ["DATABASE_URL", "SESSION_SECRET"].filter((k) => !process.env[k]);
  if (missing.length) throw new Error("Missing required env: " + missing.join(", "));
  if (config.isProd && config.devEcho) throw new Error("DEV_ECHO_LINKS must not be enabled in production");
  if (config.isProd && !config.appUrl.startsWith("https://")) throw new Error("APP_URL must be https in production");
  if (config.sessionSecret.length < 32 || config.tokenSecret.length < 32) throw new Error("SESSION_SECRET (and TOKEN_HMAC_SECRET if set) must be at least 32 characters");
  const warn = (m: string) => process.stdout.write(JSON.stringify({ level: "warn", msg: m }) + "\n");
  if (config.isProd && (config.email.provider === "console" || !config.email.apiKey)) warn("No e-mail provider configured (EMAIL_PROVIDER + EMAIL_API_KEY): password-reset e-mails cannot be sent.");
  if (config.isProd && !paymentsConfigured()) warn("Razorpay keys are not set: paid features will show 'payments unavailable'.");
  if (!config.google.clientId) warn("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set: the 'Continue with Google' button will explain that it is not set up.");
}

export const paymentsConfigured = () => !!(config.razorpay.keyId && config.razorpay.keySecret && config.razorpay.webhookSecret);
