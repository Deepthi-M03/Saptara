// Stand-ins for Gmail's IMAP and SMTP servers (plain TCP) so the support mailbox can be tested end to
// end: they speak the same protocol commands the real servers accept, check the login, and record mail.
import net from "node:net";

export interface FakeMessage { uid: number; raw: Buffer; flags: string[] }

export async function startFakeMail(opts: { user: string; password: string }) {
  const inbox: FakeMessage[] = [];
  const sent: { from: string; to: string[]; data: string }[] = [];
  let nextUid = 101;
  const uidValidity = 7;

  const imap = net.createServer((sock) => {
    let buf = Buffer.alloc(0), authed = false;
    const w = (s: string | Buffer) => sock.write(s);
    w("* OK Fake IMAP ready\r\n");
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const i = buf.indexOf("\r\n"); if (i < 0) break;
        const line = buf.subarray(0, i).toString(); buf = buf.subarray(i + 2);
        const [tag, cmd0, ...rest] = line.split(" ");
        const cmd = (cmd0 ?? "").toUpperCase(); const args = rest.join(" ");
        if (cmd === "LOGIN") {
          const m = /^"(.*)" "(.*)"$/.exec(args);
          if (m && m[1] === opts.user && m[2]!.replace(/\\"/g, '"') === opts.password) { authed = true; w(`${tag} OK LOGIN completed\r\n`); }
          else w(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`);
        } else if (cmd === "LOGOUT") { w("* BYE\r\n"); w(`${tag} OK\r\n`); sock.end(); }
        else if (!authed) w(`${tag} BAD not authenticated\r\n`);
        else if (cmd === "SELECT") { w(`* ${inbox.length} EXISTS\r\n* OK [UIDVALIDITY ${uidValidity}] UIDs valid\r\n${tag} OK [READ-WRITE] SELECT completed\r\n`); }
        else if (cmd === "UID" && rest[0]?.toUpperCase() === "SEARCH") {
          const crit = rest.slice(1).join(" ");
          const r = /^UID (\d+):\*$/i.exec(crit);
          let uids = inbox.map((m) => m.uid);
          if (r) { const from = Number(r[1]); uids = uids.filter((u) => u >= from); if (!uids.length && inbox.length) uids = [inbox[inbox.length - 1]!.uid]; } // like Gmail: n:* always matches the last message
          w(`* SEARCH ${uids.join(" ")}\r\n${tag} OK SEARCH completed\r\n`);
        } else if (cmd === "UID" && rest[0]?.toUpperCase() === "FETCH") {
          const set = new Set(rest[1]!.split(",").map(Number));
          inbox.forEach((m, i) => {
            if (!set.has(m.uid)) return;
            w(`* ${i + 1} FETCH (UID ${m.uid} FLAGS (${m.flags.join(" ")}) BODY[] {${m.raw.length}}\r\n`); w(m.raw); w(")\r\n");
          });
          w(`${tag} OK FETCH completed\r\n`);
        } else if (cmd === "UID" && rest[0]?.toUpperCase() === "STORE") {
          const m = inbox.find((x) => x.uid === Number(rest[1])); if (m && !m.flags.includes("\\Seen")) m.flags.push("\\Seen");
          w(`${tag} OK STORE completed\r\n`);
        } else w(`${tag} BAD unknown command\r\n`);
      }
    });
    sock.on("error", () => {});
  });

  const smtp = net.createServer((sock) => {
    let buf = "", inData = false, from = "", to: string[] = [];
    const w = (s: string) => sock.write(s + "\r\n");
    w("220 fake.smtp ESMTP ready");
    sock.on("data", (d) => {
      buf += d.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buf.indexOf("\r\n.\r\n"); if (end < 0) return;
          const data = buf.slice(0, end).replace(/^\.\./gm, "."); buf = buf.slice(end + 5); inData = false;
          sent.push({ from, to, data }); w("250 2.0.0 OK queued"); continue;
        }
        const i = buf.indexOf("\r\n"); if (i < 0) return;
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^EHLO/i.test(line)) { sock.write("250-fake.smtp at your service\r\n250-SIZE 35882577\r\n250 AUTH LOGIN PLAIN\r\n"); }
        else if (/^AUTH PLAIN /i.test(line)) {
          const [, u, p] = Buffer.from(line.slice(11), "base64").toString().split("\0");
          w(u === opts.user && p === opts.password ? "235 2.7.0 Accepted" : "535 5.7.8 Username and Password not accepted");
        } else if (/^MAIL FROM:/i.test(line)) { from = /<(.*)>/.exec(line)![1]!; to = []; w("250 2.1.0 OK"); }
        else if (/^RCPT TO:/i.test(line)) { to.push(/<(.*)>/.exec(line)![1]!); w("250 2.1.5 OK"); }
        else if (/^DATA/i.test(line)) { inData = true; w("354 Go ahead"); }
        else if (/^QUIT/i.test(line)) { w("221 bye"); sock.end(); }
        else w("502 unknown");
      }
    });
    sock.on("error", () => {});
  });

  await Promise.all([new Promise<void>((r) => imap.listen(0, "127.0.0.1", r)), new Promise<void>((r) => smtp.listen(0, "127.0.0.1", r))]);
  return {
    imapPort: (imap.address() as net.AddressInfo).port, smtpPort: (smtp.address() as net.AddressInfo).port,
    inbox, sent,
    deliver(raw: string) { const m = { uid: nextUid++, raw: Buffer.from(raw.replace(/\r?\n/g, "\r\n")), flags: [] as string[] }; inbox.push(m); return m; },
    close() { imap.close(); smtp.close(); },
  };
}
