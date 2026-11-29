import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import { SITE_URL } from '../SEO'
import { localized } from '../../lib/campusVoice'

const pollUrl = slug => `${SITE_URL}/p/${slug}`

function QrCanvas({ value }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!ref.current) return
    QRCode.toCanvas(ref.current, value, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 520,
      color: { dark: '#0a1220', light: '#ffffff' },
    }).then(() => {
      if (!ref.current) return
      ref.current.style.width = '260px'
      ref.current.style.height = '260px'
    }).catch(() => {})
  }, [value])
  return <canvas ref={ref} width={260} height={260} aria-hidden="true" />
}

export default function StudentVoiceQrFrames({ problems }) {
  const { t, i18n } = useTranslation('campus')
  const lang = i18n.language?.slice(0, 2) || 'en'
  const live = problems.filter(p => p.poll_slug)
  if (!live.length) return null

  return createPortal(
    <div className="cv-print">
      {live.map((p, i) => (
        <section key={p.id} className="cv-frame">
          <div className="cv-frame-top">
            <img src="/images/logo/logo_trnsp_black.webp" alt="" />
            <span>AFAQ · {t('title')}</span>
          </div>
          <div className="cv-frame-num">{String(i + 1).padStart(2, '0')}</div>
          <h2>{localized(p, 'title', lang)}</h2>
          <p>{localized(p, 'description', lang)}</p>
          <div className="cv-frame-qr"><QrCanvas value={pollUrl(p.poll_slug)} /></div>
          <strong>{t('frame.scan')}</strong>
          <small>{pollUrl(p.poll_slug).replace(/^https?:\/\//, '')}</small>
        </section>
      ))}
    </div>,
    document.body,
  )
}
