import { useRef, useState } from 'react'

export default function UploadPanel({ onPick }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (files) => {
    const file = files && files[0]
    if (file) onPick(file)
  }

  return (
    <div
      className={dragging ? 'dropzone dragging' : 'dropzone'}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        handleFiles(e.dataTransfer.files)
      }}
      onClick={() => inputRef.current && inputRef.current.click()}
    >
      <span className="drop-icon">+</span>
      <p><strong>Drop a photo here</strong> or click to browse</p>
      <p className="muted">JPG or PNG, up to 10 MB</p>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/jpg"
        hidden
        onChange={(e) => handleFiles(e.target.files)}
      />
    </div>
  )
}
