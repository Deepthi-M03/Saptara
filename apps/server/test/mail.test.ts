import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMail, parseAddressList, decodeWords, parseParams, composeMail, htmlToText } from "../src/mail/mime.ts";

test("mime: encoded-word headers (B and Q, adjacent words joined)", () => {
  assert.equal(decodeWords("=?UTF-8?B?4K6G4K6a4K6+?="), "ஆசா");
  assert.equal(decodeWords("=?ISO-8859-1?Q?Caf=E9_au_lait?="), "Café au lait");
  assert.equal(decodeWords("=?UTF-8?Q?a?= =?UTF-8?Q?b?= c"), "ab c");
});
test("mime: address lists with quoted commas and display names", () => {
  const a = parseAddressList('"Iyer, Raman" <RAMAN@x.in>, plain@y.com, =?UTF-8?B?4K6G4K6a4K6+?= <asha@z.org>');
  assert.deepEqual(a, [{ name: "Iyer, Raman", address: "raman@x.in" }, { name: "", address: "plain@y.com" }, { name: "ஆசா", address: "asha@z.org" }]);
});
test("mime: RFC 2231 file names", () => {
  assert.equal(parseParams(`attachment; filename*=UTF-8''%E0%AE%9C%E0%AE%BE%E0%AE%95%E0%AE%AE%E0%AF%8D.pdf`).params.filename, "ஜாகம்.pdf");
  assert.equal(parseParams('attachment; filename*0="long"; filename*1="name.txt"').params.filename, "longname.txt");
});
test("mime: nested multipart, quoted-printable, base64 attachment, latin-1 charset", () => {
  const raw = Buffer.from([
    "From: a@b.c", "To: x@y.z", "Subject: Test", "Message-ID: <id1@b.c>", "References: <r0@b.c> <r1@b.c>", "In-Reply-To: <r1@b.c>",
    'Content-Type: multipart/mixed; boundary="A"', "", "preamble", "--A", 'Content-Type: multipart/alternative; boundary="B"', "",
    "--B", "Content-Type: text/plain; charset=iso-8859-1", "Content-Transfer-Encoding: quoted-printable", "", "Ol=E1 =\r\nmundo", "--B",
    "Content-Type: text/html; charset=utf-8", "", "<p>Olá <b>mundo</b></p>", "--B--", "--A",
    "Content-Type: image/png", 'Content-Disposition: attachment; filename="a.png"', "Content-Transfer-Encoding: base64", "", Buffer.from([137, 80, 78, 71]).toString("base64"), "--A--", "",
  ].join("\r\n"), "latin1");
  const m = parseMail(raw);
  assert.equal(m.text, "Olá mundo"); assert.match(m.html!, /<b>mundo<\/b>/);
  assert.equal(m.attachments.length, 1); assert.equal(m.attachments[0]!.filename, "a.png"); assert.deepEqual([...m.attachments[0]!.content], [137, 80, 78, 71]);
  assert.equal(m.messageId, "<id1@b.c>"); assert.equal(m.inReplyTo, "<r1@b.c>"); assert.deepEqual(m.references, ["<r0@b.c>", "<r1@b.c>"]);
});
test("mime: composed replies parse back identically (Tamil subject and body)", () => {
  const raw = composeMail({ from: { name: "Saptara Support", address: "adminsaptara@gmail.com" }, to: [{ name: "", address: "asha@example.com" }], cc: [{ name: "அண்ணா", address: "b@example.com" }],
    subject: "Re: பலன்", text: "வணக்கம்,\nஉங்கள் பலன் தயார்.\n.\nநன்றி", messageId: "<x1@saptara.mail>", inReplyTo: "<m1@example.com>", references: ["<m1@example.com>"] });
  const m = parseMail(raw);
  assert.equal(m.subject, "Re: பலன்"); assert.equal(m.text!.replace(/\r\n/g, "\n"), "வணக்கம்,\nஉங்கள் பலன் தயார்.\n.\nநன்றி");
  assert.equal(m.cc[0]!.name, "அண்ணா"); assert.equal(m.inReplyTo, "<m1@example.com>");
  assert.throws(() => composeMail({ from: { name: "", address: "a@b.c" }, to: [{ name: "", address: "bad\r\nBcc: x@y.z" }], subject: "s", text: "t", messageId: "<1@x>" }));
});
test("mime: html to text drops scripts and styles", () => {
  assert.equal(htmlToText("<style>p{}</style><p>Hi&nbsp;there</p><script>x()</script><br>Bye"), "Hi there\n\nBye");
});
