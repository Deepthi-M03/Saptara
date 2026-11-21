// Shared support mailbox (default adminsaptara@gmail.com). Admin and Support read incoming mail,
// and reply / reply-all from the admin panel. New mail is fetched over IMAP every 2 minutes (and on
// "Refresh"); replies go out through the mailbox's own SMTP server so they appear in Gmail's Sent folder.
// Gmail set-up: turn on 2-Step Verification for the account, create an App Password, and set
// MAILBOX_APP_PASSWORD. Nothing here runs until that is set.
import { randomBytes } from "node:crypto";
import { config } from "./config.ts";
import type { Db } from "./db/pg.ts";
import { Router, HttpError, bad, notFound, forbidden, type Ctx } from "./http.ts";
import { V } from "./v.ts";
import { saveFile, readFile, signedUrl, checkSigned } from "./storage.ts";
import { ImapClient, imapDate } from "./mail/imap.ts";
import { sendMail } from "./mail/smtp.ts";
import { parseMail, composeMail, htmlToText, validAddress, type Address } from "./mail/mime.ts";

const MAIL_STAFF = ["ADMIN", "SUPPORT"] as const;
const MAX_ATTACHMENT = 10_000_000;

export function makeMailbox(db: Db, log: (o: object) => void) {
  const mb = () => config.mailbox;
  const configured = () => !!(mb().address && mb().password);
  let syncing: Promise<{ fetched: number }> | null = null;

  async function threadFor(m: { messageId: string | null; inReplyTo: string | null; references: string[] }, subject: string, at: Date): Promise<string> {
    const refs = [...m.references, ...(m.inReplyTo ? [m.inReplyTo] : [])];
    if (refs.length) {
      const hit = await db.one(`SELECT "threadId" FROM "MailMessage" WHERE "messageId" = ANY($1) ORDER BY "sentAt" DESC LIMIT 1`, [refs]);
      if (hit) return hit.threadId;
    }
    const t = await db.one(`INSERT INTO "MailThread"(subject, "lastMessageAt") VALUES ($1,$2) RETURNING id`, [subject.slice(0, 500), at]);
    return t!.id;
  }

  async function storeIncoming(uidValidity: number, uid: number, raw: Buffer, seen: boolean) {
    const p = parseMail(raw);
    const at = p.date && p.date.getTime() < Date.now() + 86_400_000 ? p.date : new Date();
    const own = mb().address.toLowerCase();
    // Our own replies come back via Gmail's "All Mail"? We only read INBOX, but skip anything we sent.
    if (p.messageId && await db.one(`SELECT 1 FROM "MailMessage" WHERE "messageId"=$1 AND direction='OUT'`, [p.messageId])) return false;
    const threadId = await threadFor(p, p.subject, at);
    const text = p.text ?? (p.html ? htmlToText(p.html) : "");
    const row = await db.one(`INSERT INTO "MailMessage"("threadId",direction,"uidValidity",uid,"messageId","inReplyTo","references","fromAddr","fromName","replyTo","toAddrs","ccAddrs",subject,"textBody","htmlBody",snippet,"sentAt","isRead")
      VALUES ($1,'IN',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT DO NOTHING RETURNING id`,
      [threadId, uidValidity, uid, p.messageId, p.inReplyTo, p.references.join(" ") || null, p.from?.address ?? null, p.from?.name?.slice(0, 200) ?? null, p.replyTo?.address ?? null,
       p.to.map((a) => a.address), p.cc.map((a) => a.address), p.subject.slice(0, 500), p.text, p.html, text.replace(/\s+/g, " ").slice(0, 280), at, seen || p.from?.address === own]);
    if (!row) return false;
    const atts = [];
    for (const [i, a] of p.attachments.entries()) {
      if (a.size > MAX_ATTACHMENT) { atts.push({ n: i, filename: a.filename, contentType: a.contentType, size: a.size, skipped: true }); continue; }
      const key = `mail/${row.id}/${i}.bin`; await saveFile(key, a.content);
      atts.push({ n: i, filename: a.filename, contentType: a.contentType, size: a.size, key });
    }
    if (atts.length) await db.query(`UPDATE "MailMessage" SET attachments=$2 WHERE id=$1`, [row.id, JSON.stringify(atts)]);
    await db.query(`UPDATE "MailThread" SET "lastMessageAt"=greatest("lastMessageAt",$2), status='OPEN', unread=unread + $3 WHERE id=$1`, [threadId, at, seen ? 0 : 1]);
    return true;
  }

  /** Pulls new messages from INBOX (first run: the last 30 days, at most 300). */
  async function sync(): Promise<{ fetched: number }> {
    if (!configured()) return { fetched: 0 };
    if (syncing) return syncing;
    syncing = (async () => {
      const imap = new ImapClient({ host: mb().imapHost, port: mb().imapPort, tls: mb().tls, user: mb().address, password: mb().password });
      let fetched = 0;
      try {
        await imap.connect();
        const box = await imap.select("INBOX");
        const st = await db.one(`SELECT "uidValidity", "lastUid" FROM "MailboxState" WHERE id=1`);
        let last = Number(st?.lastUid ?? 0);
        if (Number(st?.uidValidity ?? 0) !== box.uidValidity) last = 0; // mailbox was rebuilt: start again (unique index prevents duplicates)
        let uids = last ? await imap.search(`UID ${last + 1}:*`) : await imap.search(`SINCE ${imapDate(new Date(Date.now() - 30 * 86_400_000))}`);
        uids = uids.filter((u) => u > last).sort((a, b) => a - b).slice(-300);
        for (let i = 0; i < uids.length; i += 20) {
          for (const m of await imap.fetch(uids.slice(i, i + 20))) {
            if (await storeIncoming(box.uidValidity, m.uid, m.raw, m.flags.some((f) => f.toLowerCase() === "\\seen"))) fetched++;
            last = Math.max(last, m.uid);
          }
        }
        await db.query(`UPDATE "MailboxState" SET "uidValidity"=$1, "lastUid"=$2, "lastSyncAt"=now(), "lastError"=NULL WHERE id=1`, [box.uidValidity, last]);
        await imap.logout();
        return { fetched };
      } catch (e: any) {
        const msg = String(e?.message ?? e).slice(0, 480);
        await db.query(`UPDATE "MailboxState" SET "lastError"=$1, "lastSyncAt"=now() WHERE id=1`, [msg]);
        log({ level: "warn", msg: "mailbox sync failed", err: msg });
        throw new HttpError(502, "MAILBOX_SYNC_FAILED", msg);
      }
    })().finally(() => { syncing = null; });
    return syncing;
  }

  async function markSeenOnServer(uids: { uidValidity: number; uid: number }[]) {
    if (!configured() || !uids.length) return;
    const imap = new ImapClient({ host: mb().imapHost, port: mb().imapPort, tls: mb().tls, user: mb().address, password: mb().password });
    try { await imap.connect(); const box = await imap.select("INBOX"); for (const u of uids) if (Number(u.uidValidity) === box.uidValidity) await imap.markSeen(Number(u.uid)); await imap.logout(); }
    catch (e) { log({ level: "warn", msg: "mailbox mark-seen failed", err: String(e) }); }
  }

  async function send(c: Ctx, o: { threadId?: string; to: Address[]; cc: Address[]; subject: string; text: string; inReplyTo?: string | null; references?: string[] }) {
    if (!configured()) throw new HttpError(503, "MAILBOX_NOT_CONFIGURED", "The mailbox is not connected yet (set MAILBOX_APP_PASSWORD).");
    const from = { name: mb().displayName, address: mb().address };
    const messageId = `<${randomBytes(12).toString("hex")}.${Date.now()}@saptara.mail>`;
    const raw = composeMail({ from, to: o.to, cc: o.cc, subject: o.subject, text: o.text, messageId, inReplyTo: o.inReplyTo, references: o.references });
    await sendMail({ host: mb().smtpHost, port: mb().smtpPort, tls: mb().tls, user: mb().address, password: mb().password },
      { from: from.address, to: [...new Set([...o.to, ...o.cc].map((a) => a.address))] }, raw)
      .catch((e) => { throw new HttpError(502, "MAIL_SEND_FAILED", String(e?.message ?? e).slice(0, 300)); });
    const threadId = o.threadId ?? (await db.one(`INSERT INTO "MailThread"(subject, status) VALUES ($1,'OPEN') RETURNING id`, [o.subject.slice(0, 500)]))!.id;
    const row = await db.one(`INSERT INTO "MailMessage"("threadId",direction,"messageId","inReplyTo","references","fromAddr","fromName","toAddrs","ccAddrs",subject,"textBody",snippet,"isRead","sentBy")
      VALUES ($1,'OUT',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12) RETURNING id`,
      [threadId, messageId, o.inReplyTo ?? null, o.references?.join(" ") || null, from.address, from.name, o.to.map((a) => a.address), o.cc.map((a) => a.address), o.subject.slice(0, 500), o.text, o.text.replace(/\s+/g, " ").slice(0, 280), c.user!.id]);
    await db.query(`UPDATE "MailThread" SET "lastMessageAt"=now() WHERE id=$1`, [threadId]);
    await db.query(`INSERT INTO "AdminAuditLog"("actorId",action,"targetType","targetId","after",ip) VALUES ($1,'MAIL_SENT','MailMessage',$2,$3,$4)`,
      [c.user!.id, row!.id, { to: o.to.map((a) => a.address), cc: o.cc.map((a) => a.address), subject: o.subject }, c.ip]);
    return { id: row!.id, threadId };
  }

  const addrList = (v: unknown, field: string): Address[] => {
    if (v === undefined || v === null || v === "") return [];
    const arr = Array.isArray(v) ? v : String(v).split(/[,;\s]+/);
    const out = arr.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
    for (const a of out) if (!validAddress(a)) throw bad("VALIDATION", `Check the e-mail address "${a}".`, { [field]: "INVALID" });
    if (out.length > 30) throw bad("VALIDATION", "Too many recipients.", { [field]: "TOO_MANY" });
    return [...new Set(out)].map((address) => ({ name: "", address }));
  };

  function msgOut(m: any) {
    return { id: m.id, direction: m.direction, from: m.fromAddr, fromName: m.fromName, replyTo: m.replyTo, to: m.toAddrs, cc: m.ccAddrs, subject: m.subject, text: m.textBody ?? (m.htmlBody ? htmlToText(m.htmlBody) : ""),
      html: m.htmlBody, sentAt: m.sentAt, isRead: m.isRead, sentBy: m.sentByName ?? null,
      attachments: (m.attachments ?? []).map((a: any) => ({ filename: a.filename, size: a.size, contentType: a.contentType, skipped: !!a.skipped, url: a.key ? signedUrl("/api/media/mail", `${m.id}.${a.n}`, 1800) : null })) };
  }

  function routes(r: Router) {
    const roles = [...MAIL_STAFF];
    r.get("/api/admin/mail/status", async () => {
      const st = await db.one(`SELECT "lastSyncAt", "lastError" FROM "MailboxState" WHERE id=1`);
      const open = await db.one(`SELECT count(*)::int AS n, coalesce(sum(unread),0)::int AS unread FROM "MailThread" WHERE status='OPEN'`);
      return { configured: configured(), address: mb().address, lastSyncAt: st?.lastSyncAt ?? null, lastError: st?.lastError ?? null, open: open!.n, unread: open!.unread };
    }, { roles });
    r.post("/api/admin/mail/sync", async () => {
      if (!configured()) throw new HttpError(503, "MAILBOX_NOT_CONFIGURED", "The mailbox is not connected yet (set MAILBOX_APP_PASSWORD).");
      return sync();
    }, { roles, rate: ["mailsync", 10] });
    r.get("/api/admin/mail/threads", async (c) => {
      const status = ["OPEN", "DONE"].includes(String(c.query.get("status"))) ? c.query.get("status") : null;
      const q = String(c.query.get("q") ?? "").slice(0, 100);
      const page = Math.max(1, Number(c.query.get("page")) || 1);
      return db.query(`SELECT t.id, t.subject, t.status, t.unread, t."lastMessageAt",
          (SELECT count(*)::int FROM "MailMessage" m WHERE m."threadId"=t.id) AS messages,
          (SELECT json_build_object('from', m."fromAddr", 'fromName', m."fromName", 'snippet', m.snippet, 'direction', m.direction) FROM "MailMessage" m WHERE m."threadId"=t.id ORDER BY m."sentAt" DESC LIMIT 1) AS latest,
          count(*) OVER() AS total
        FROM "MailThread" t
        WHERE ($1::text IS NULL OR t.status=$1) AND ($2='' OR t.subject ILIKE '%'||$2||'%' OR EXISTS (SELECT 1 FROM "MailMessage" m WHERE m."threadId"=t.id AND (m."fromAddr" ILIKE '%'||$2||'%' OR m."textBody" ILIKE '%'||$2||'%')))
        ORDER BY t."lastMessageAt" DESC LIMIT 30 OFFSET ${(page - 1) * 30}`, [status, q]);
    }, { roles });
    r.get("/api/admin/mail/threads/:id", async (c) => {
      const t = await db.one(`SELECT * FROM "MailThread" WHERE id=$1`, [c.params.id]); if (!t) throw notFound();
      const msgs = await db.query(`SELECT m.*, u."fullName" AS "sentByName" FROM "MailMessage" m LEFT JOIN "User" u ON u.id=m."sentBy" WHERE m."threadId"=$1 ORDER BY m."sentAt"`, [t.id]);
      const unseen = msgs.filter((m) => !m.isRead && m.direction === "IN");
      if (unseen.length) {
        await db.query(`UPDATE "MailMessage" SET "isRead"=true WHERE "threadId"=$1 AND NOT "isRead"`, [t.id]);
        await db.query(`UPDATE "MailThread" SET unread=0 WHERE id=$1`, [t.id]);
        markSeenOnServer(unseen.filter((m) => m.uid).map((m) => ({ uidValidity: m.uidValidity, uid: m.uid }))); // background
      }
      return { thread: { ...t, unread: 0 }, address: mb().address, messages: msgs.map(msgOut) };
    }, { roles });
    r.patch("/api/admin/mail/threads/:id", async (c) => {
      const v = new V(c.body); const status = v.oneOf("status", ["OPEN", "DONE"] as const); v.done();
      const t = await db.one(`UPDATE "MailThread" SET status=$2 WHERE id=$1 RETURNING id, status`, [c.params.id, status]); if (!t) throw notFound();
      return t;
    }, { roles });
    /** Reply (to the sender) or reply-all (sender + everyone in To/Cc except our own address). */
    r.post("/api/admin/mail/threads/:id/reply", async (c) => {
      const v = new V(c.body); const mode = v.oneOf("mode", ["reply", "replyAll"] as const); const text = v.str("body", { min: 1, max: 20000, trim: false }); v.done();
      const extraCc = addrList(c.body.cc, "cc");
      const last = await db.one(`SELECT * FROM "MailMessage" WHERE "threadId"=$1 AND direction='IN' ORDER BY "sentAt" DESC LIMIT 1`, [c.params.id])
        ?? await db.one(`SELECT * FROM "MailMessage" WHERE "threadId"=$1 ORDER BY "sentAt" DESC LIMIT 1`, [c.params.id]);
      if (!last) throw notFound();
      const own = mb().address.toLowerCase();
      const primary = last.direction === "IN" ? (last.replyTo || last.fromAddr) : last.toAddrs[0];
      if (!primary) throw bad("NO_RECIPIENT", "This message has no address to reply to.");
      const to = [{ name: "", address: String(primary).toLowerCase() }];
      let cc: Address[] = [];
      if (mode === "replyAll") {
        const all = [...(last.direction === "IN" ? [last.fromAddr] : []), ...last.toAddrs, ...last.ccAddrs].map((a: string) => String(a).toLowerCase());
        cc = [...new Set(all)].filter((a) => a && a !== own && a !== to[0]!.address && validAddress(a)).map((address) => ({ name: "", address }));
      }
      for (const a of extraCc) if (!cc.some((x) => x.address === a.address) && a.address !== to[0]!.address) cc.push(a);
      const subject = /^re:/i.test(last.subject) ? last.subject : `Re: ${last.subject}`;
      const refs = [...String(last.references ?? "").split(/\s+/).filter(Boolean), ...(last.messageId ? [last.messageId] : [])].slice(-20);
      return send(c, { threadId: c.params.id, to, cc, subject, text, inReplyTo: last.messageId, references: refs });
    }, { roles, rate: ["mailsend", 20] });
    r.post("/api/admin/mail/send", async (c) => {
      const v = new V(c.body); const subject = v.str("subject", { min: 1, max: 300 }); const text = v.str("body", { min: 1, max: 20000, trim: false }); v.done();
      const to = addrList(c.body.to, "to"); if (!to.length) throw bad("VALIDATION", "Add at least one recipient.", { to: "REQUIRED" });
      return send(c, { to, cc: addrList(c.body.cc, "cc"), subject, text });
    }, { roles, rate: ["mailsend", 20] });
    r.get("/api/media/mail/:id", async (c) => {
      if (!checkSigned("/api/media/mail", c.params.id, c.query.get("exp"), c.query.get("sig"))) throw forbidden("LINK_EXPIRED", "This link has expired. Reopen the e-mail.");
      const [id, n] = c.params.id.split(".");
      const m = await db.one(`SELECT attachments FROM "MailMessage" WHERE id=$1`, [id]); if (!m) throw notFound();
      const a = (m.attachments ?? []).find((x: any) => String(x.n) === n && x.key); if (!a) throw notFound();
      const data = await readFile(a.key); if (!data) throw notFound();
      // Always a download (never rendered inline) so a hostile attachment cannot run as a page on our site.
      c.res.setHeader("Content-Type", "application/octet-stream");
      c.res.setHeader("Content-Disposition", `attachment; filename="${String(a.filename).replace(/[^\w.\- ]/g, "_")}"`);
      c.res.setHeader("X-Content-Type-Options", "nosniff");
      c.res.end(data);
    });
  }
  return { routes, sync, configured };
}
