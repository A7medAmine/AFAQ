import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import zxing from 'html5-qrcode/third_party/zxing-js.umd.js'
import nodemailer from 'nodemailer'
import { entryPassEmail, entryPassImage } from '../server/services/eventPass.js'
import { parseEventPass } from '../src/lib/eventPass.js'

const reg = { id: 12, event_id: 8, member_id: 42, full_name: 'Member & Guest', email: 'member@example.test',
  event: { title_en: 'Club night' }, pass_token: '01020304-0000-4000-8000-000000000001' }

// Decode actual pixels with the same library the door camera uses.
async function decode(png) {
  const img = await loadImage(png)
  const ctx = createCanvas(img.width, img.height).getContext('2d')
  ctx.drawImage(img, 0, 0)
  const pixels = ctx.getImageData(0, 0, img.width, img.height).data
  const gray = Uint8ClampedArray.from({ length: img.width * img.height }, (_, i) => pixels[4 * i])
  const source = new zxing.RGBLuminanceSource(gray, img.width, img.height)
  return new zxing.QRCodeReader().decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(source))).getText()
}

test('email contains the portal PNG and both scan as the same opaque entry pass', async () => {
  const image = await entryPassImage(reg)
  const email = entryPassEmail(reg, image)
  const [png] = email.attachments
  assert.equal(`data:image/png;base64,${png.content.toString('base64')}`, image)
  const scanned = await decode(png.content)
  assert.equal(scanned, `afaq:event:${reg.pass_token}`)
  assert.deepEqual(parseEventPass(scanned), { p_pass_token: reg.pass_token })
  assert.ok(email.html.includes(`cid:${png.cid}`))
  const { message } = await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(email)
  assert.ok(message.toString().includes(`Content-ID: <${png.cid}>`))
  assert.ok(message.toString().includes('Content-Type: image/png'))
})

test('resending a legacy pass preserves its original image and scan identity', async () => {
  const image = await entryPassImage({ ...reg, pass_token: null })
  const resent = await entryPassImage({ ...reg, full_name: 'Renamed', pass_token: null, qr_code: image })
  assert.equal(resent, image)
  assert.deepEqual(parseEventPass(await decode(resent)), { p_registration_id: reg.id, p_legacy_email: reg.email })
  for (const other of ['42', 'afaq:event:invalid', '/verify/AFQ-00042', '{"id":12}']) assert.equal(parseEventPass(other), null)
})
