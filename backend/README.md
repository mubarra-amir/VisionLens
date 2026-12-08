# VisionLens Backend

Flask + OpenCV computer vision API.

## Run (Windows PowerShell, from the project root)

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
.\.venv\Scripts\python -m pip install -r backend\requirements.txt
.\.venv\Scripts\python backend\app.py
```

API is at `http://localhost:5000`

## Endpoints

- `GET /api/health` - status, face detector, YOLO availability
- `POST /api/detect` - multipart form, field `image` (file), field `mode` = `face` | `object` | `all`
  - Returns JSON: `detections`, `counts`, `total`, `faces`, `objects`, `image` (base64 JPEG, annotated), `warnings`
- `POST /api/filter` - multipart form, field `image` (file), field `filter` = `grayscale` | `blur` | `edges` | `cartoon` | `original`
  - Returns JSON: `filter`, `image` (base64 JPEG)

## Notes

- Face detection uses the OpenCV Haar cascade bundled with OpenCV. No download needed.
- Object detection uses YOLOv8n (`ultralytics`). The model file `yolov8n.pt` (~6 MB) downloads automatically on first use. If the download fails, the API still returns face detections and a clear warning instead of crashing.
