import { mailConfigured, sendMail } from "./mailer.js";
import { prisma } from "./prisma.js";

// Emails every admin (users with role "admin" who haven't deactivated) about
// something that happened: a sign-up, a new request, a card added. The
// in-app notification (notifyAdmins) is separate; this is the email copy.
// Fire-and-forget: a failure is logged, never surfaced, so it can't fail the
// action that caused it.

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type AdminAlert = {
  // The email subject, also shown as the heading.
  subject: string;
  // Label/value lines, e.g. ["Email", "a@b.com"]. Empty values are left out.
  rows: [string, string | null | undefined][];
  // A site path (e.g. "/admin") for the button.
  link?: string;
};

export function emailAdmins(alert: AdminAlert) {
  if (!mailConfigured()) return;
  void sendAdminAlert(alert).catch((err) =>
    console.error(`Admin alert email failed (${alert.subject}):`, (err as Error).message)
  );
}

async function sendAdminAlert({ subject, rows, link = "/admin" }: AdminAlert) {
  const admins = await prisma.user.findMany({
    where: { role: "admin", deactivatedAt: null },
    select: { email: true },
  });
  if (!admins.length) return;

  const site = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const url = `${site}${link}`;
  const lines = rows.filter((r): r is [string, string] => !!r[1]);

  const text = `${subject}\n\n${lines.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nOpen: ${url}\n`;

  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#F3F2F0;font-family:${font};color:#161514;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:0 auto;background:#ffffff;">
    <tr><td style="background:#EC3016;padding:20px 28px;color:#ffffff;">
      <div style="font-size:12px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">Adplaylist · Admin</div>
      <div style="margin-top:10px;font-size:22px;font-weight:800;line-height:1.25;">${escapeHtml(subject)}</div>
    </td></tr>
    <tr><td style="padding:24px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="font-size:15px;line-height:1.5;">
        ${lines
          .map(
            ([k, v]) =>
              `<tr><td style="padding:4px 16px 4px 0;color:#8a8783;vertical-align:top;white-space:nowrap;">${escapeHtml(k)}</td><td style="padding:4px 0;">${escapeHtml(v)}</td></tr>`
          )
          .join("")}
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;"><tr>
        <td style="background:#161514;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">Open in admin &rarr;</a></td>
      </tr></table>
    </td></tr>
  </table>
</body></html>`;

  // One email per admin, so nobody sees the others' addresses.
  const results = await Promise.allSettled(
    admins.map((a) => sendMail({ to: a.email, subject: `[Admin] ${subject}`, text, html }))
  );
  for (const r of results) {
    if (r.status === "rejected") {
      console.error(`Admin alert email failed (${subject}):`, (r.reason as Error).message);
    }
  }
}
