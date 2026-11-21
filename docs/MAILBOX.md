# Support mailbox — adminsaptara@gmail.com

Admin and Support staff can read and answer the shared Gmail inbox from **Admin → Mailbox**:
the list of conversations (newest first, unread in bold), the full e-mail with attachments, and
**Reply** (to the sender) / **Reply all** (sender + everyone in To/Cc, never Saptara itself), plus
**New e-mail**, **Mark done** and search. Replies are sent from adminsaptara@gmail.com through Gmail,
so they also appear in Gmail's *Sent* folder, and the member sees a normal e-mail thread.
Every e-mail sent from the panel is recorded in the admin audit log with the staff member's name.
Finance and other roles cannot open the mailbox.

## One-time set-up (about 5 minutes)
1. Sign in to Gmail as **adminsaptara@gmail.com**.
2. Google Account → **Security** → turn on **2-Step Verification** (required for app passwords).
3. Google Account → Security → **App passwords** (or visit myaccount.google.com/apppasswords) →
   create one named "Saptara". Google shows a 16-character password once — copy it.
4. In the server's `.env` set:
   ```
   MAILBOX_ADDRESS=adminsaptara@gmail.com
   MAILBOX_APP_PASSWORD=abcd efgh ijkl mnop
   ```
5. Restart the server (`npm start`). New mail is fetched every 2 minutes, or press
   **↻ Check for new mail**. The first check imports the last 30 days (up to 300 e-mails).

IMAP is on by default for Gmail accounts. If the panel says *login failed*, re-create the app
password; if Google has blocked the sign-in, open the account's Security page once and confirm
"it was me".

## Notes
- Reading an e-mail in the panel marks it read in Gmail too.
- Attachments up to 10 MB are stored on the server and download only through short-lived links
  (always as a download, never opened as a page). Larger ones: open the message in Gmail.
- Formatted (HTML) e-mails are shown in a locked frame: no scripts, no remote images.
- Never put the app password in source code or GitHub; it lives only in `.env`.
- To revoke access, delete the app password in the Google account — the panel stops immediately.
