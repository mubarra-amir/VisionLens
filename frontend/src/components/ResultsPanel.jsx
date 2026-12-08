export default function ResultsPanel({ result, filteredImage, loading, live }) {
  return (
    <section className="panel results">
      <h2>Results{live ? <span className="live-badge"> ● LIVE</span> : ''}</h2>
      {loading && <p>Analysing your image...</p>}
      {live && !result && (
        <p className="muted">Live Detect is on — point the camera at something, results will appear here about once a second.</p>
      )}
      {!loading && !result && !filteredImage && !live && (
        <div className="empty">
          <p>No results yet.</p>
          <p className="muted">Upload a photo or capture one from your webcam, then press Detect or Apply filter.</p>
        </div>
      )}

      {filteredImage && (
        <div className="result-block">
          <h3>Filtered image</h3>
          <img src={filteredImage} alt="Filtered result from VisionLens" />
        </div>
      )}

      {result && (
        <div className="result-block">
          <div className="stats">
            <div><strong>{result.total}</strong><span>detections</span></div>
            <div><strong>{result.faces}</strong><span>faces</span></div>
            <div><strong>{result.objects}</strong><span>objects</span></div>
          </div>

          {result.image && (
            <img src={`data:image/jpeg;base64,${result.image}`} alt="Annotated detection result" />
          )}

          <h3>Detections</h3>
          {result.detections.length === 0 ? (
            <p className="muted">No faces or objects found in this image. Try a clearer photo or a different mode.</p>
          ) : (
            <ul className="detections">
              {result.detections.map((det, i) => (
                <li key={`${det.label}-${i}`}>
                  <span>{det.label}</span>
                  <span>{det.confidence != null ? `${Math.round(det.confidence * 100)}%` : 'detected'}</span>
                  <span className="muted">
                    x {det.box.x}, y {det.box.y}, {det.box.w} x {det.box.h}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
