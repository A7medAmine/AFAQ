import { useState } from 'react'
import { initials } from '../lib/memberName'
import { FrameArt, PHOTO_CLIP } from './PixelFrames'
import './achievements.css'

/** Shared portrait art. The frame extends up to 40% beyond the photo on each side. */
export default function FramedAvatar({ name, photoUrl, frame = 'none', size = 96 }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const clip = { clipPath: PHOTO_CLIP }
  return (
    <span className={`ach-avatar ach-frame-${frame}`} style={{ '--s': typeof size === 'number' ? `${size}px` : size }} aria-hidden="true">
      {photoUrl && failedUrl !== photoUrl
        ? <img src={photoUrl} alt="" loading="lazy" className="ach-avatar-photo" style={clip} onError={() => setFailedUrl(photoUrl)} />
        : <span className="ach-avatar-photo ach-avatar-initials" style={clip}>{initials(name)}</span>}
      <FrameArt frame={frame} />
    </span>
  )
}
