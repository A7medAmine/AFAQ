import QRCode from 'qrcode'
import { eventPassPayload } from '../../src/lib/eventPass.js'
import { escapeHtml } from '../../src/lib/emailTemplate.js'

const PNG_PREFIX = 'data:image/png;base64,'

export async function entryPassImage(reg) {
  if (reg.qr_code?.startsWith(PNG_PREFIX)) return reg.qr_code
  return QRCode.toDataURL(eventPassPayload(reg), { width: 320, margin: 4 })
}

export function entryPassEmail(reg, image) {
  const title = reg.event?.title_en || 'your event'
  const portalUrl = `${(process.env.VITE_APP_URL || 'https://afaq.club').replace(/\/+$/, '')}/portal/events`
  const cid = `event-pass-${reg.id}@afaq.club`
  return {
    to: reg.email,
    subject: `Your entry pass — ${title}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
      <h1 style="font-size:22px">AFAQ Scientific Club · Event pass</h1>
      <p>Hello ${escapeHtml(reg.full_name)},</p>
      <p>Your place at <strong>${escapeHtml(title)}</strong>${reg.event?.date ? ` on ${escapeHtml(reg.event.date)}` : ''} is confirmed.</p>
      <p>Show this QR code at the entrance so the team can mark you present.</p>
      <img src="cid:${cid}" alt="Your event entry QR code" width="240" height="240" />
      <p>If the image is hidden, open the attached PNG.${reg.member_id ? ` You can also <a href="${escapeHtml(portalUrl)}">show your pass in Member Portal → Events</a>.` : ''}</p>
    </div>`,
    // Many email clients strip data: URLs. Attach the actual PNG the portal shows.
    attachments: [{ filename: `event-${reg.event_id}-pass.png`, content: Buffer.from(image.slice(PNG_PREFIX.length), 'base64'), contentType: 'image/png', cid }],
  }
}
