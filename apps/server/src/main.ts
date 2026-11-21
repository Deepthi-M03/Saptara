// Saptara API + web server entry point.
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { config, assertConfig } from "./config.ts";
import { createPool, type Db } from "./db/pg.ts";
import { Router, createServer } from "./http.ts";
import { makeNotifier } from "./notify.ts";
import { makeAuth } from "./auth.ts";
import { makeBilling } from "./billing.ts";
import { makeAi } from "./ai.ts";
import { makeJathagam } from "./jathagam.ts";
import { makeMatrimony } from "./matrimony.ts";
import { makeAdmin } from "./admin.ts";
import { makeAstrologers } from "./astrologers.ts";
import { makeMisc } from "./misc.ts";
import { makeAssistant } from "./assistant.ts";
import { makeAvatar } from "./avatar.ts";
import { makeTts } from "./tts.ts";
import { makeMailbox } from "./mailbox.ts";
import { closePdf } from "./pdf.ts";

const log = (o: object) => process.stdout.write(JSON.stringify({ t: new Date().toISOString(), ...o }) + "\n");

export function buildApp(db: Db, opts: { log?: (o: object) => void } = {}) {
  const lg = opts.log ?? log;
  const notifier = makeNotifier(db, lg);
  const auth = makeAuth(db, notifier);
  const billing = makeBilling(db, notifier, lg);
  const ai = makeAi(db, lg);
  const jathagam = makeJathagam(db, billing, ai, notifier);
  const matrimony = makeMatrimony(db, notifier, ai);
  const admin = makeAdmin(db, billing, notifier);
  const misc = makeMisc(db);
  const assistant = makeAssistant(db, ai);
  const astrologers = makeAstrologers(db, billing, notifier);
  const avatar = makeAvatar(db);
  const tts = makeTts(lg);
  const mailbox = makeMailbox(db, lg);
  const router = new Router();
  for (const m of [auth, billing, jathagam, matrimony, admin, misc, assistant, astrologers, avatar, tts, mailbox]) m.routes(router);
  const here = dirname(fileURLToPath(import.meta.url));
  const server = createServer(router, { loadSession: auth.loadSession, webRoot: resolve(here, "..", config.webDist), log: lg });
  const jobs = {
    hourly: () => billing.expireAndRemind(),
    daily: async () => ({ purged: await auth.purgeDeleted(), recs: await matrimony.dailyRecommendations() }),
    morning: () => jathagam.announceDaily(),
    mail: () => mailbox.sync(),
  };
  return { server, router, jobs, billing };
}

/** Minimal scheduler (single instance). With several instances, run jobs from one worker only (JOBS_ENABLED=true). */
function schedule(jobs: ReturnType<typeof buildApp>["jobs"]) {
  const run = (name: string, fn: () => Promise<unknown>) => fn().then((r) => log({ level: "info", job: name, result: r }), (e) => log({ level: "error", job: name, err: String(e) }));
  let lastDaily = "", lastMorning = "";
  setInterval(() => run("hourly", jobs.hourly), 15 * 60_000).unref();
  setInterval(() => {
    const ist = new Date(Date.now() + 5.5 * 3600_000); const day = ist.toISOString().slice(0, 10); const h = ist.getUTCHours();
    if (h === 3 && lastDaily !== day) { lastDaily = day; run("daily", jobs.daily); }
    if (h === 6 && lastMorning !== day) { lastMorning = day; run("morning", jobs.morning); }
  }, 60_000).unref();
  run("hourly", jobs.hourly);
  // Support mailbox: fetch new e-mail every 2 minutes (only when MAILBOX_APP_PASSWORD is set).
  if (config.mailbox.password) { setInterval(() => { jobs.mail().catch(() => {}); }, 2 * 60_000).unref(); jobs.mail().catch(() => {}); }
}

if (resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])) {
  assertConfig();
  const db = createPool(config.databaseUrl, Number(process.env.DB_POOL_SIZE ?? 10));
  const { server, jobs } = buildApp(db);
  if (process.env.JOBS_ENABLED !== "false") schedule(jobs);
  server.listen(config.port, () => log({ level: "info", msg: `Saptara listening on :${config.port}`, payments: !!config.razorpay.keyId, ai: config.ai.provider }));
  const stop = () => { log({ level: "info", msg: "shutting down" }); server.close(async () => { await closePdf(); await db.end(); process.exit(0); }); setTimeout(() => process.exit(1), 10_000).unref(); };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
}
