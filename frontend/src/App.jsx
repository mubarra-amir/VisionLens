import { useCallback, useEffect, useRef, useState } from 'react'
import UploadPanel from './components/UploadPanel.jsx'
import WebcamPanel from './components/WebcamPanel.jsx'
import ResultsPanel from './components/ResultsPanel.jsx'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const DEFAULT_OBJECTS = 'person, pen, notebook, book'

export default function App() {
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [mode, setMode] = useState('all')
  const [filter, setFilter] = useState('original')
  const [objectWords, setObjectWords] = useState(DEFAULT_OBJECTS)
  const [result, setResult] = useState(null)
  const [filteredImage, setFilteredImage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [health, setHealth] = useState(null)
  const [source, setSource] = useState('upload')
  const [liveOn, setLiveOn] = useState(false)
  const [liveError, setLiveError] = useState('')

  // Refs so the stable live callback always sees the current mode / words,
  // without re-creating the webcam interval on every keystroke.
  const modeRef = useRef(mode)
  const objectWordsRef = useRef(objectWords)
  const liveInFlightRef = useRef(false)
  useEffect(() => { modeRef.current = mode }, [mode])
  useEffect(() => { objectWordsRef.current = objectWords }, [objectWords])

  const pickFile = useCallback((nextFile, nextSource = 'upload') => {
    if (!nextFile) return
    setFile(nextFile)
    setSource(nextSource)
    setResult(null)
    setFilteredImage('')
    setError('')
    const url = URL.createObjectURL(nextFile)
    setPreviewUrl(url)
  }, [])

  const checkHealth = async () => {
    try {
      const res = await fetch(`${API_URL}/api/health`)
      const data = await res.json()
      setHealth(data)
    } catch {
      setHealth({ status: 'offline' })
    }
  }

  const runDetect = async () => {
    if (!file) {
      setError('Upload a photo or capture one from your webcam first.')
      return
    }
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const form = new FormData()
      form.append('image', file)
      form.append('mode', mode)
      // YOLO-World: any words, comma-separated — e.g. "pen, notebook, person".
      // Ignored by the backend in Face-only mode.
      if (mode !== 'face') form.append('classes', objectWords)
      const res = await fetch(`${API_URL}/api/detect`, { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Detection failed.')
      setResult(data)
    } catch (err) {
      setError(err.message || 'Could not reach the backend. Is it running on http://localhost:5000?')
    } finally {
      setLoading(false)
    }
  }

  // Live detection: one frame at a time, never overlapping requests.
  // Called by WebcamPanel about once a second while live is on.
  // Does NOT touch `loading` — the results panel just updates in place.
  // On any backend error it stops live once and shows the error once,
  // instead of spamming the backend every second.
  const handleLiveFrame = useCallback(async (liveFile) => {
    if (liveInFlightRef.current) return
    liveInFlightRef.current = true
    try {
      const form = new FormData()
      form.append('image', liveFile)
      form.append('mode', modeRef.current)
      if (modeRef.current !== 'face') form.append('classes', objectWordsRef.current)
      const res = await fetch(`${API_URL}/api/detect`, { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Detection failed.')
      setResult(data)
      setLiveError('')
    } catch (err) {
      setLiveError(err.message || 'Could not reach the backend. Live Detect stopped — is it running on http://localhost:5000?')
      setLiveOn(false)
    } finally {
      liveInFlightRef.current = false
    }
  }, [])

  const handleWebcamActive = useCallback((isActive) => {
    // Webcam stopped → live has nothing to detect from, turn it off.
    if (!isActive) setLiveOn(false)
  }, [])

  const toggleLive = useCallback(() => {
    setLiveError('')
    setLiveOn((v) => !v)
  }, [])

  const runFilter = async () => {
    if (!file) {
      setError('Upload a photo or capture one from your webcam first.')
      return
    }
    if (filter === 'original') {
      setFilteredImage('')
      return
    }
    setLoading(true)
    setError('')
    try {
      const form = new FormData()
      form.append('image', file)
      form.append('filter', filter)
      const res = await fetch(`${API_URL}/api/filter`, { method: 'POST', body: form })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Filter failed.')
      setFilteredImage(`data:image/jpeg;base64,${data.image}`)
    } catch (err) {
      setError(err.message || 'Could not reach the backend.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="app">
      <header className="hero">
        <div className="logo">VL</div>
        <div>
          <h1>VisionLens</h1>
          <p>Face detection, object detection and image filters — upload a photo or use your webcam.</p>
        </div>
        <button className="health-btn" type="button" onClick={checkHealth}>
          {health ? (health.status === 'ok' ? 'Backend: online' : 'Backend: offline') : 'Check backend'}
        </button>
      </header>

      {health && health.status === 'ok' && (
        <p className="health-line">
          Face detector: {health.face_detector ? 'ready' : 'not ready'} · YOLO:{' '}
          {health.yolo_loaded ? 'loaded' : health.yolo_available ? 'available (loads on first use)' : 'not installed'}
          {health.yolo_model ? ` · ${health.yolo_model}` : ''}
        </p>
      )}

      <main className="layout">
        <section className="panel controls">
          <h2>1. Choose an image</h2>
          <UploadPanel onPick={(f) => pickFile(f, 'upload')} />
          <WebcamPanel
            onCapture={(f) => pickFile(f, 'webcam')}
            onLiveFrame={handleLiveFrame}
            liveOn={liveOn}
            onToggleLive={toggleLive}
            onActiveChange={handleWebcamActive}
          />

          {previewUrl && (
            <div className="preview">
              <p>Source: {source === 'webcam' ? 'Webcam capture' : 'Upload'}</p>
              <img src={previewUrl} alt="Selected for VisionLens" />
            </div>
          )}

          <h2>2. Detection mode</h2>
          <div className="choices">
            {[
              ['face', 'Face detection'],
              ['object', 'Object detection'],
              ['all', 'Face + Object'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={mode === value ? 'choice active' : 'choice'}
                onClick={() => setMode(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {mode !== 'face' && (
            <>
              <h2>Objects to find</h2>
              <input
                className="text-input"
                type="text"
                value={objectWords}
                onChange={(e) => setObjectWords(e.target.value)}
                placeholder="person, pen, notebook, book"
                aria-label="Objects to find, comma-separated"
              />
              <p className="muted">
                YOLO-World can find any words you type, separated by commas — try “pen”, “notebook”, “phone charger”.
              </p>
            </>
          )}

          <h2>3. Image filter</h2>
          <div className="choices">
            {[
              ['original', 'Original'],
              ['grayscale', 'Grayscale'],
              ['blur', 'Blur'],
              ['edges', 'Edges'],
              ['cartoon', 'Cartoon'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={filter === value ? 'choice active' : 'choice'}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="actions">
            <button className="primary" type="button" onClick={runDetect} disabled={loading || !file}>
              {loading ? 'Analysing...' : 'Detect'}
            </button>
            <button className="secondary" type="button" onClick={runFilter} disabled={loading || !file}>
              Apply filter
            </button>
          </div>

          {error && <p className="error">{error}</p>}
          {liveError && <p className="error">{liveError}</p>}
          {result && result.warnings && result.warnings.length > 0 && (
            <p className="warning">{result.warnings.join(' ')}</p>
          )}
        </section>

        <ResultsPanel result={result} filteredImage={filteredImage} loading={loading} live={liveOn} />
      </main>

      <footer>
        <p>VisionLens · Python + OpenCV + YOLO-World · React + Vite · Built by Mubarra Amir</p>
        <p>Backend: http://localhost:5000 · Frontend: http://localhost:5173</p>
      </footer>
    </div>
  )
}
