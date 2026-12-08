import { useEffect, useRef, useState } from 'react'

// Live detection: while the webcam is on and Live Detect is toggled on,
// grab a frame about once a second and hand it to the parent to detect.
// Frames are downscaled to max 640px wide so each request stays fast.
// The parent throttles (skips a tick while a request is in flight) and
// stops the loop on backend errors — this component just supplies frames.
const LIVE_INTERVAL_MS = 900
const LIVE_MAX_WIDTH = 640

export default function WebcamPanel({ onCapture, onLiveFrame, liveOn, onToggleLive, onActiveChange }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const [active, setActive] = useState(false)
  const [error, setError] = useState('')

  const start = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setActive(true)
      onActiveChange?.(true)
    } catch {
      setError('Could not access the webcam. Allow camera access and try again.')
    }
  }

  const stop = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setActive(false)
    onActiveChange?.(false)
  }

  const grabFrame = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    // Downscale wide frames so live requests stay fast.
    const scale = Math.min(1, LIVE_MAX_WIDTH / video.videoWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (blob) onLiveFrame?.(new File([blob], 'webcam-live.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.85)
  }

  // Live loop: one frame immediately, then one every LIVE_INTERVAL_MS.
  // Stops automatically when the webcam stops or Live is toggled off
  // (effect cleanup clears the interval).
  useEffect(() => {
    if (!active || !liveOn) return undefined
    grabFrame()
    const id = setInterval(grabFrame, LIVE_INTERVAL_MS)
    return () => clearInterval(id)
    // onLiveFrame is a stable callback in App (reads mode/words from refs),
    // so it is intentionally not a dependency — re-creating the interval
    // on every render would reset the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, liveOn])

  const capture = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    canvas.toBlob((blob) => {
      if (blob) onCapture(new File([blob], 'webcam.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.92)
  }

  return (
    <div className="webcam">
      <div className="webcam-head">
        <strong>Webcam</strong>
        {!active ? (
          <button type="button" className="secondary small" onClick={start}>
            Start webcam
          </button>
        ) : (
          <button type="button" className="secondary small" onClick={stop}>
            Stop webcam
          </button>
        )}
      </div>
      <video ref={videoRef} playsInline muted hidden={!active} />
      {active && (
        <div className="actions webcam-actions">
          <button
            type="button"
            className={liveOn ? 'primary' : 'secondary'}
            onClick={onToggleLive}
            aria-pressed={liveOn}
          >
            {liveOn ? '● Live Detect: On' : '○ Live Detect: Off'}
          </button>
          <button type="button" className="secondary" onClick={capture}>
            Capture frame
          </button>
        </div>
      )}
      {active && liveOn && (
        <p className="live-note">● Live — detecting about once a second. Move the camera around, results update by themselves.</p>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted">Capture a frame, then press Detect. Or turn Live Detect on and just move the camera — your video never leaves your browser until a frame is sent for detection.</p>
    </div>
  )
}
