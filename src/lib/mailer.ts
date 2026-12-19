import nodemailer, { type Transporter } from "nodemailer";

// Outgoing mail through the info@adplaylist.com mailbox (Namecheap Private
// Email: mail.privateemail.com, port 465 over SSL). Settings come from the
// environment only (SMTP_* and MAIL_FROM in .env); nothing here is secret.

let transporter: Transporter | null = null;

export function mailConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!mailConfigured()) {
    throw new MailError("Email isn't set up on the server (SMTP settings are missing).");
  }
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

export class MailError extends Error {}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Plain text is the real message; the HTML part only keeps its line breaks.
function toHtml(text: string) {
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#201e1d">${escapeHtml(
    text
  ).replace(/\n/g, "<br>")}</div>`;
}

export async function sendMail({
  to,
  subject,
  text,
  html,
  replyTo,
  bccSelf = false,
}: {
  to: string;
  subject: string;
  text: string;
  // A designed HTML body; without one, the plain text is wrapped as HTML.
  html?: string;
  replyTo?: string;
  // Also deliver a copy to the sending mailbox, so the conversation is in
  // its inbox too (SMTP doesn't file a "Sent" copy by itself).
  bccSelf?: boolean;
}) {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER!;
  try {
    await getTransporter().sendMail({
      from,
      to,
      subject,
      text,
      html: html ?? toHtml(text),
      replyTo,
      bcc: bccSelf ? process.env.SMTP_USER : undefined,
    });
  } catch (err) {
    if (err instanceof MailError) throw err;
    const e = err as { code?: string; response?: string; message?: string };
    console.error("Sending mail failed:", e.code, e.response ?? e.message);
    throw new MailError(
      e.code === "EAUTH"
        ? "The mail server rejected the email login. Check SMTP_USER and SMTP_PASS on the server."
        : `The email couldn't be sent (${e.code ?? "error"}). Please try again.`
    );
  }
}

// Sent once, when a customer account is first created (email or Google
// sign-up). Fire-and-forget: a mail failure is logged, never surfaced, so it
// can't block or fail the sign-up itself.
export function sendWelcomeEmail(to: string, fullName: string, trialDays: number) {
  if (!mailConfigured()) return;
  const { subject, text, html } = welcomeEmail(fullName, trialDays);
  sendMail({ to, subject, text, html }).catch((err) =>
    console.error("Welcome email failed:", (err as Error).message)
  );
}

export function welcomeEmail(fullName: string, trialDays: number) {
  const site = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const firstName = fullName.trim().split(/\s+/)[0] || "there";
  const subject = "Welcome to Adplaylist. Your next ad is already made.";

  const text = `Hi ${firstName},

Welcome to Adplaylist! Your account is ready. Pick a plan and add your card to start your ${trialDays}-day free trial: ${site}/billing
You won't be charged until the trial ends, and you can cancel any time before then.

Here's how to get going:
1. Browse the library: ${site}/library
2. Open any creative as an editable copy and launch it in minutes.
3. Need something new? Request it from the creative team: ${site}/requests

Questions? Just reply to this email.

The Adplaylist team`;

  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const step = (n: number, title: string, body: string) => `
            <tr>
              <td valign="top" width="44" style="padding:0 0 22px 0;">
                <div style="width:32px;height:32px;line-height:32px;text-align:center;background:#EC3016;color:#ffffff;font-family:${font};font-size:15px;font-weight:800;">${n}</div>
              </td>
              <td valign="top" style="padding:0 0 22px 0;font-family:${font};">
                <div style="font-size:16px;font-weight:700;color:#161514;line-height:1.3;">${title}</div>
                <div style="margin-top:4px;font-size:15px;color:#55524e;line-height:1.5;">${body}</div>
              </td>
            </tr>`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F2F0;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your account is ready. Start your ${trialDays}-day free trial: nothing is charged until it ends.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F2F0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

          <!-- Hero -->
          <tr>
            <td style="background:#EC3016;padding:36px 40px 44px 40px;font-family:${font};color:#ffffff;">
              <div style="font-size:13px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">Adplaylist</div>
              <div style="margin-top:40px;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;opacity:0.9;">Welcome aboard, ${escapeHtml(firstName)}</div>
              <h1 style="margin:12px 0 0 0;font-size:44px;line-height:1;font-weight:800;letter-spacing:-1.5px;color:#ffffff;">Your next ad is already made.</h1>
              <p style="margin:20px 0 0 0;font-size:17px;line-height:1.5;color:#ffffff;">Your account is ready. Pick a plan and add your card to start your <strong>${trialDays}-day free trial</strong>. You won't be charged until it ends, and you can cancel any time before then.</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                <tr>
                  <td style="background:#161514;">
                    <a href="${site}/billing" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">Start your free trial &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Steps -->
          <tr>
            <td style="background:#ffffff;padding:40px 40px 18px 40px;">
              <div style="font-family:${font};font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#8a8783;">Get going in 3 steps</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;">${step(
                1,
                "Find a creative",
                "Search and filter every ad by platform, brand and format."
              )}${step(
                2,
                "Open an editable copy",
                "Swap the copy, colors or product and launch in minutes. No design skills needed."
              )}${step(
                3,
                "Request something new",
                `Can't find it? <a href="${site}/requests" style="color:#EC3016;font-weight:700;text-decoration:none;">Ask the creative team</a> and they'll make it.`
              )}
              </table>
            </td>
          </tr>

          <!-- Reply note -->
          <tr>
            <td style="background:#ffffff;padding:0 40px 40px 40px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-top:1px solid #e7e5e2;padding-top:24px;font-family:${font};font-size:15px;line-height:1.55;color:#55524e;">
                    Questions or ideas? Just reply to this email. A real person reads every one.<br><br>
                    <span style="color:#161514;font-weight:700;">The Adplaylist team</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:24px 40px;font-family:${font};font-size:12px;line-height:1.6;color:#8a8783;">
              You're receiving this because you created an account at <a href="${site}" style="color:#8a8783;">adplaylist.com</a>.<br>
              &copy; ${new Date().getFullYear()} Adplaylist
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

// Sent when someone who deleted their account signs in again. An owner is
// told to choose a plan (charged straight away: no second free trial); a
// team member is simply back on their company's plan.
export function sendWelcomeBackEmail(to: string, fullName: string, mustSubscribe: boolean) {
  if (!mailConfigured()) return;
  const { subject, text, html } = welcomeBackEmail(fullName, mustSubscribe);
  sendMail({ to, subject, text, html }).catch((err) =>
    console.error("Welcome back email failed:", (err as Error).message)
  );
}

export function welcomeBackEmail(fullName: string, mustSubscribe: boolean) {
  const site = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const firstName = fullName.trim().split(/\s+/)[0] || "there";
  const subject = `Welcome back to Adplaylist, ${firstName}`;
  const next = mustSubscribe
    ? "Your account is active again and everything you had is still here. Choose a plan to unlock the library again. Your new plan starts today."
    : "Your account is active again and everything you had is still here.";
  const cta = mustSubscribe
    ? { href: `${site}/billing`, label: "Choose a plan" }
    : { href: `${site}/library`, label: "Open the library" };

  const text = `Hi ${firstName},

Welcome back to Adplaylist! ${next}

${cta.label}: ${cta.href}

Questions? Just reply to this email.

The Adplaylist team`;

  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F2F0;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(next)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F2F0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
          <tr>
            <td style="background:#EC3016;padding:36px 40px 44px 40px;font-family:${font};color:#ffffff;">
              <div style="font-size:13px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">Adplaylist</div>
              <div style="margin-top:40px;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;opacity:0.9;">Good to see you, ${escapeHtml(firstName)}</div>
              <h1 style="margin:12px 0 0 0;font-size:44px;line-height:1;font-weight:800;letter-spacing:-1.5px;color:#ffffff;">Welcome back.</h1>
              <p style="margin:20px 0 0 0;font-size:17px;line-height:1.5;color:#ffffff;">${escapeHtml(next)}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                <tr>
                  <td style="background:#161514;">
                    <a href="${cta.href}" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${cta.label} &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;padding:32px 40px 40px 40px;font-family:${font};font-size:15px;line-height:1.55;color:#55524e;">
              Questions or ideas? Just reply to this email. A real person reads every one.<br><br>
              <span style="color:#161514;font-weight:700;">The Adplaylist team</span>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 40px;font-family:${font};font-size:12px;line-height:1.6;color:#8a8783;">
              You're receiving this because you signed back in at <a href="${site}" style="color:#8a8783;">adplaylist.com</a>.<br>
              &copy; ${new Date().getFullYear()} Adplaylist
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

// Sent to a referrer when the friend they referred pays for the first time
// and the bonus credits land in their balance.
export function sendReferralRewardEmail(
  to: string,
  fullName: string,
  credits: number,
  friendName: string
) {
  if (!mailConfigured()) return;
  const { subject, text, html } = referralRewardEmail(fullName, credits, friendName);
  sendMail({ to, subject, text, html }).catch((err) =>
    console.error("Referral reward email failed:", (err as Error).message)
  );
}

export function referralRewardEmail(fullName: string, credits: number, friendName: string) {
  const site = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const firstName = fullName.trim().split(/\s+/)[0] || "there";
  const subject = `You earned ${credits} bonus credits on Adplaylist`;
  const lead = `${friendName} subscribed with your referral link, so we've added ${credits} bonus credits to your balance. Like all credits, they're there until your next refill.`;
  const cta = { href: `${site}/referrals`, label: "See your referrals" };

  const text = `Hi ${firstName},

${lead}

${cta.label}: ${cta.href}

Know someone else who'd use Adplaylist? Your link works as often as you like.

The Adplaylist team`;

  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F2F0;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(lead)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F2F0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
          <tr>
            <td style="background:#EC3016;padding:36px 40px 44px 40px;font-family:${font};color:#ffffff;">
              <div style="font-size:13px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">Adplaylist</div>
              <div style="margin-top:40px;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;opacity:0.9;">Thanks for spreading the word, ${escapeHtml(firstName)}</div>
              <h1 style="margin:12px 0 0 0;font-size:44px;line-height:1;font-weight:800;letter-spacing:-1.5px;color:#ffffff;">+${credits} credits.</h1>
              <p style="margin:20px 0 0 0;font-size:17px;line-height:1.5;color:#ffffff;">${escapeHtml(lead)}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                <tr>
                  <td style="background:#161514;">
                    <a href="${cta.href}" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${cta.label} &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;padding:32px 40px 40px 40px;font-family:${font};font-size:15px;line-height:1.55;color:#55524e;">
              Know someone else who'd use Adplaylist? Your link works as often as you like.<br><br>
              <span style="color:#161514;font-weight:700;">The Adplaylist team</span>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 40px;font-family:${font};font-size:12px;line-height:1.6;color:#8a8783;">
              You're receiving this because someone joined <a href="${site}" style="color:#8a8783;">adplaylist.com</a> through your referral link.<br>
              &copy; ${new Date().getFullYear()} Adplaylist
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

// Sent when the creative team delivers a client's request: the link to the
// finished ad and the team's note, in the welcome email's design.
export function deliveryEmail({
  fullName,
  title,
  link,
  note,
}: {
  fullName: string;
  title: string;
  link: string;
  note: string | null;
}) {
  const site = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const firstName = fullName.trim().split(/\s+/)[0] || "there";
  const subject = `Your request is ready: ${title}`;
  const requestsUrl = `${site}/requests?tab=Delivered`;

  const text = `Hi ${firstName},

Your request "${title}" is ready.

Open it here: ${link}
${note ? `\nA note from the team:\n${note}\n` : ""}
You can see all your requests at ${requestsUrl}

Questions or changes? Just reply to this email.

The Adplaylist team`;

  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const shownLink = escapeHtml(link.replace(/^https?:\/\//, ""));
  const href = escapeHtml(link).replace(/"/g, "&quot;");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F2F0;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your request &ldquo;${escapeHtml(title)}&rdquo; is ready to open.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F2F0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

          <!-- Hero -->
          <tr>
            <td style="background:#EC3016;padding:36px 40px 44px 40px;font-family:${font};color:#ffffff;">
              <div style="font-size:13px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">Adplaylist</div>
              <div style="margin-top:40px;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;opacity:0.9;">Delivered, ${escapeHtml(firstName)}</div>
              <h1 style="margin:12px 0 0 0;font-size:44px;line-height:1;font-weight:800;letter-spacing:-1.5px;color:#ffffff;">Your new ad is ready.</h1>
              <p style="margin:20px 0 0 0;font-size:17px;line-height:1.5;color:#ffffff;">The creative team has finished <strong>&ldquo;${escapeHtml(title)}&rdquo;</strong>. Open it, use it, launch it.</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                <tr>
                  <td style="background:#161514;">
                    <a href="${href}" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">Open your ad &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Details -->
          <tr>
            <td style="background:#ffffff;padding:40px 40px 8px 40px;font-family:${font};">${
              note
                ? `
              <div style="font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#8a8783;">A note from the team</div>
              <div style="margin-top:12px;border-left:3px solid #EC3016;padding:4px 0 4px 16px;font-size:16px;line-height:1.55;color:#161514;">${escapeHtml(note).replace(/\n/g, "<br>")}</div>
              <div style="height:32px;"></div>`
                : ""
            }
              <div style="font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#8a8783;">Your link</div>
              <div style="margin-top:10px;font-size:15px;line-height:1.5;word-break:break-all;"><a href="${href}" style="color:#EC3016;font-weight:700;text-decoration:none;">${shownLink}</a></div>
              <div style="margin-top:28px;font-size:15px;line-height:1.55;color:#55524e;">All your requests, delivered and open, are on your <a href="${requestsUrl}" style="color:#EC3016;font-weight:700;text-decoration:none;">Requests page</a>.</div>
            </td>
          </tr>

          <!-- Reply note -->
          <tr>
            <td style="background:#ffffff;padding:24px 40px 40px 40px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="border-top:1px solid #e7e5e2;padding-top:24px;font-family:${font};font-size:15px;line-height:1.55;color:#55524e;">
                    Want a change? Just reply to this email and tell us what to tweak.<br><br>
                    <span style="color:#161514;font-weight:700;">The Adplaylist team</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:24px 40px;font-family:${font};font-size:12px;line-height:1.6;color:#8a8783;">
              You're receiving this because you requested a creative on <a href="${site}" style="color:#8a8783;">adplaylist.com</a>.<br>
              &copy; ${new Date().getFullYear()} Adplaylist
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

// Sent to an account's owners when a renewal (or the first charge after the
// trial) fails and the account goes past due. Says why in plain words, when
// Stripe tries again and when access ends if it's not fixed.
export type PaymentFailedDetails = {
  amount: string;
  reason: string;
  nextAttempt: string | null;
  accessEnds: string | null;
};

export function sendPaymentFailedEmail(to: string, fullName: string, details: PaymentFailedDetails) {
  if (!mailConfigured()) return;
  const { subject, text, html } = paymentFailedEmail(fullName, details);
  sendMail({ to, subject, text, html }).catch((err) =>
    console.error("Payment failed email failed:", (err as Error).message)
  );
}

export function paymentFailedEmail(
  fullName: string,
  { amount, reason, nextAttempt, accessEnds }: PaymentFailedDetails
) {
  const site = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  const firstName = fullName.trim().split(/\s+/)[0] || "there";
  const subject = "Your Adplaylist payment didn't go through";
  const lead = `We tried to charge ${amount} for your Adplaylist plan, but ${reason}.`;
  const next = [
    nextAttempt ? `We'll try the card again on ${nextAttempt}.` : null,
    accessEnds
      ? `To keep access to the library, please update your payment details by ${accessEnds}.`
      : "To keep access to the library, please update your payment details.",
  ]
    .filter(Boolean)
    .join(" ");
  const cta = { href: `${site}/billing`, label: "Update payment details" };

  const text = `Hi ${firstName},

${lead}

${next} Updating your card pays the open invoice straight away and refills your credits.

${cta.label}: ${cta.href}

Questions? Just reply to this email.

The Adplaylist team`;

  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F2F0;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(lead)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F2F0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
          <tr>
            <td style="background:#161514;padding:36px 40px 44px 40px;font-family:${font};color:#ffffff;">
              <div style="font-size:13px;font-weight:800;letter-spacing:3px;text-transform:uppercase;">Adplaylist</div>
              <div style="margin-top:40px;font-size:13px;letter-spacing:1.5px;text-transform:uppercase;opacity:0.9;">Hi ${escapeHtml(firstName)}</div>
              <h1 style="margin:12px 0 0 0;font-size:40px;line-height:1.05;font-weight:800;letter-spacing:-1.5px;color:#ffffff;">Your payment didn't go through.</h1>
              <p style="margin:20px 0 0 0;font-size:17px;line-height:1.5;color:#ffffff;">${escapeHtml(lead)}</p>
              <p style="margin:12px 0 0 0;font-size:17px;line-height:1.5;color:#ffffff;">${escapeHtml(next)}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;">
                <tr>
                  <td style="background:#EC3016;">
                    <a href="${cta.href}" style="display:inline-block;padding:16px 28px;font-family:${font};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${cta.label} &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;padding:32px 40px 40px 40px;font-family:${font};font-size:15px;line-height:1.55;color:#55524e;">
              Updating your card pays the open invoice straight away and refills your credits. Everything you've made is still here.<br><br>
              Questions? Just reply to this email. A real person reads every one.<br><br>
              <span style="color:#161514;font-weight:700;">The Adplaylist team</span>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 40px;font-family:${font};font-size:12px;line-height:1.6;color:#8a8783;">
              You're receiving this because you have a paid plan at <a href="${site}" style="color:#8a8783;">adplaylist.com</a>.<br>
              &copy; ${new Date().getFullYear()} Adplaylist
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}
