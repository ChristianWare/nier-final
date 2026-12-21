import { Resend } from "resend";
import { db } from "@/lib/db";

/**
 * Emails sent when an admin adds a driver (actions/admin/createDriver):
 *  - every admin (at the address in their notification settings, or their
 *    account email): "New driver added", with a link to the driver's page;
 *  - the driver: "You've been added as a driver", with how to sign in.
 * Both open with the driver's headshot in a circle with a red ring. The
 * circle and ring are made by Cloudinary inside the image itself, so they
 * look the same in every email app (Outlook ignores rounded corners).
 * Sending never blocks adding the driver: failures are logged.
 */

const C = {
  black: "#000000",
  white: "#ffffff",
  cream: "#eae9e6",
  accent: "#d0311e",
  paragraph: "#676767",
  stroke: "#d8d6d2",
};
const PHOTO_PX = 120;

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const appUrl = () =>
  (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** A Cloudinary photo as a 240px circle (shown at 120px) with an 8px red
 *  ring, as a PNG with a see-through background. Null when the photo isn't
 *  on Cloudinary (then the email rounds it with CSS instead). */
export function roundHeadshotUrl(url: string): string | null {
  const marker = "/image/upload/";
  if (!url.includes("res.cloudinary.com") || !url.includes(marker)) {
    return null;
  }
  const t = `c_fill,g_face,w_${PHOTO_PX * 2},h_${PHOTO_PX * 2}/r_max,bo_8px_solid_rgb:d0311e/f_png`;
  return url.replace(marker, `${marker}${t}/`);
}

function headshotHtml(imageUrl: string, name: string) {
  const round = roundHeadshotUrl(imageUrl);
  const style = round
    ? `display:block;margin:0 auto;width:${PHOTO_PX}px;height:${PHOTO_PX}px;border:0;`
    : `display:block;margin:0 auto;width:${PHOTO_PX}px;height:${PHOTO_PX}px;border-radius:50%;border:4px solid ${C.accent};object-fit:cover;`;
  return `<img src="${esc(round ?? imageUrl)}" width="${PHOTO_PX}" height="${PHOTO_PX}" alt="${esc(name)}" style="${style}" />`;
}

function shell(opts: { title: string; body: string }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${C.cream};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${C.cream};">
    <tr>
      <td align="center" style="padding:40px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:${C.white};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:${C.black};padding:28px 32px;text-align:center;">
              <h1 style="margin:0;color:${C.white};font-size:22px;font-weight:600;letter-spacing:-0.5px;">NIER TRANSPORTATION</h1>
            </td>
          </tr>
          ${opts.body}
          <tr>
            <td style="background-color:${C.cream};padding:24px 32px;text-align:center;border-top:1px solid ${C.stroke};">
              <p style="margin:0;font-size:13px;color:${C.paragraph};">Nier Transportation</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function detailRows(rows: [string, string][]) {
  return rows
    .map(
      ([label, value]) => `
              <tr>
                <td style="padding:10px 0;border-bottom:1px solid ${C.stroke};font-size:13px;color:${C.paragraph};width:40%;">${esc(label)}</td>
                <td style="padding:10px 0;border-bottom:1px solid ${C.stroke};font-size:15px;color:${C.black};font-weight:600;text-align:right;">${esc(value)}</td>
              </tr>`,
    )
    .join("");
}

function button(href: string, label: string) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto;">
                <tr>
                  <td style="background-color:${C.black};border-radius:8px;">
                    <a href="${esc(href)}" style="display:inline-block;padding:14px 28px;color:${C.white};font-size:15px;font-weight:600;text-decoration:none;">${esc(label)}</a>
                  </td>
                </tr>
              </table>`;
}

export type NewDriver = {
  id: string;
  name: string;
  email: string;
  phone: string;
  imageUrl: string;
  payPercent: number | null;
  paidPerRide: boolean;
};

/** Every admin's notification address (or account email), once each. */
async function adminRecipients(): Promise<string[]> {
  const admins = await db.user.findMany({
    where: { roles: { has: "ADMIN" } },
    select: {
      email: true,
      adminNotificationSettings: { select: { emailTo: true } },
    },
    take: 200,
  });
  const out = new Set<string>();
  for (const a of admins) {
    const to = (a.adminNotificationSettings?.emailTo || a.email || "")
      .trim()
      .toLowerCase();
    if (to) out.add(to);
  }
  return [...out];
}

/** The two emails' subject, HTML and text (no sending). */
export function buildNewDriverEmails(
  driver: NewDriver,
  addedBy: string | null,
) {
  const firstName = driver.name.split(" ")[0] || driver.name;
  const pay = !driver.paidPerRide
    ? "Not paid per ride"
    : driver.payPercent == null
      ? "Not set yet"
      : `${driver.payPercent}% of each ride`;
  const photo = `
          <tr>
            <td style="padding:36px 32px 8px;text-align:center;">
              ${headshotHtml(driver.imageUrl, driver.name)}
            </td>
          </tr>`;

  // ── To the admins ──
  const driverPage = `${appUrl()}/admin/drivers/${driver.id}`;
  const adminHtml = shell({
    title: "New driver added",
    body: `${photo}
          <tr>
            <td style="padding:12px 32px 8px;text-align:center;">
              <h2 style="margin:0 0 6px;font-size:24px;color:${C.black};">${esc(driver.name)}</h2>
              <p style="margin:0;font-size:15px;color:${C.paragraph};">has been added as a driver${addedBy ? ` by ${esc(addedBy)}` : ""}.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 8px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                ${detailRows([
                  ["Phone", driver.phone],
                  ["Email", driver.email],
                  ["Pay", pay],
                ])}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 36px;text-align:center;">
              ${button(driverPage, "View driver")}
            </td>
          </tr>`,
  });
  const adminText = [
    `${driver.name} has been added as a driver${addedBy ? ` by ${addedBy}` : ""}.`,
    "",
    `Phone: ${driver.phone}`,
    `Email: ${driver.email}`,
    `Pay: ${pay}`,
    "",
    `View driver: ${driverPage}`,
  ].join("\n");

  // ── To the driver ──
  const login = `${appUrl()}/login`;
  const forgot = `${appUrl()}/forgot-password`;
  const driverHtml = shell({
    title: "You've been added as a driver",
    body: `${photo}
          <tr>
            <td style="padding:12px 32px 8px;text-align:center;">
              <h2 style="margin:0 0 10px;font-size:24px;color:${C.black};">Welcome to the team, ${esc(firstName)}</h2>
              <p style="margin:0;font-size:15px;line-height:1.6;color:${C.paragraph};">You've been added as a driver in Nier Transportation's system. Once you're signed in, the rides assigned to you show up in your driver dashboard.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 8px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${C.cream};border-radius:12px;">
                <tr>
                  <td style="padding:18px 20px;font-size:14px;line-height:1.6;color:${C.black};">
                    <strong>How to sign in</strong><br>
                    Use this email address, <strong>${esc(driver.email)}</strong>:
                    <br>• Continue with Google, if it's a Google account, or
                    <br>• Set a password with <a href="${esc(forgot)}" style="color:${C.accent};">Forgot password</a>, then sign in.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 36px;text-align:center;">
              ${button(login, "Sign in")}
            </td>
          </tr>`,
  });
  const driverText = [
    `Welcome to the team, ${firstName}.`,
    "",
    "You've been added as a driver in Nier Transportation's system. Once you're signed in, the rides assigned to you show up in your driver dashboard.",
    "",
    `How to sign in, with ${driver.email}:`,
    "- Continue with Google, if it's a Google account, or",
    `- Set a password at ${forgot}, then sign in at ${login}`,
  ].join("\n");

  return {
    admin: {
      subject: `New driver added: ${driver.name}`,
      html: adminHtml,
      text: adminText,
    },
    driver: {
      subject: "You've been added as a driver at Nier Transportation",
      html: driverHtml,
      text: driverText,
    },
  };
}

export async function sendNewDriverEmails(
  driver: NewDriver,
  addedBy: string | null,
) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) {
    console.error("sendNewDriverEmails: RESEND_API_KEY or RESEND_FROM missing");
    return;
  }
  const resend = new Resend(apiKey);
  const mail = buildNewDriverEmails(driver, addedBy);

  const admins = await adminRecipients().catch(() => [] as string[]);
  const sends = [
    ...admins.map((to) =>
      resend.emails.send({
        from,
        to,
        ...mail.admin,
      }),
    ),
    resend.emails.send({
      from,
      to: driver.email,
      ...mail.driver,
    }),
  ];
  const results = await Promise.allSettled(sends);
  for (const r of results) {
    if (r.status === "rejected") {
      console.error("sendNewDriverEmails failed:", r.reason);
    } else if (r.value?.error) {
      console.error("sendNewDriverEmails failed:", r.value.error);
    }
  }
}
