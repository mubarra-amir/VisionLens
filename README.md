# VisionLens - AI Computer Vision App

VisionLens is a computer vision web app built by Mubarra Amir. Upload a photo or use your webcam to detect faces and objects, and apply image filters in real time.

## Features

- **Face detection** - OpenCV Haar cascade, built in, no download needed
- **Object detection** - YOLO-World (ultralytics, open-vocabulary): type any words to find — e.g. `person, pen, notebook, book`. No fixed 80-class list.
- **Image filters** - Grayscale, Blur, Edges (Canny), Cartoon, Original
- **Upload image** - drag and drop a JPG or PNG (up to 10 MB)
- **Webcam** - start your camera in the browser, capture a frame, and detect on it
- **Results** - annotated image with bounding boxes, labels, confidence %, detection counts, and a full detection list

## Tech stack

- **Backend:** Python, Flask, OpenCV, NumPy, Pillow, Ultralytics YOLO-World
- **Frontend:** React, Vite, JavaScript, CSS
- **Theme:** Midnight dark theme (#060a13, blue accent #60a5fa)

## Project structure

```text
VisionLens/
  README.md
  .gitignore
  backend/
    app.py
    requirements.txt
    README.md
  frontend/
    package.json
    vite.config.js
    index.html
    src/
      main.jsx
      App.jsx
      App.css
      components/
        UploadPanel.jsx
        WebcamPanel.jsx
        ResultsPanel.jsx
```

## Setup - Windows (PowerShell)

Open PowerShell in the `VisionLens` folder.

### 1. Backend

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
.\.venv\Scripts\python -m pip install -r backend\requirements.txt
.\.venv\Scripts\python backend\app.py
```

The backend runs at `http://localhost:5000`
Check it: open `http://localhost:5000/api/health` in your browser. You should see `"status": "ok"`.

If PowerShell blocks the activate script, run this once first:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

### 2. Frontend (new PowerShell window, same folder)

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173`

Keep both windows open: backend on port 5000, frontend on port 5173.

## Setup - Linux / macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
python backend/app.py
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

## How to use

1. Start the backend, then the frontend.
2. Upload a photo or click **Start webcam** and **Capture frame**.
3. Choose a mode: Face, Object, or Face + Object.
4. Click **Detect** to see boxes, labels, confidence %, and counts.
5. Choose a filter (Grayscale, Blur, Edges, Cartoon) and click **Apply filter**.

## API

- `GET /api/health` - status, face detector, YOLO availability
- `POST /api/detect` - form fields: `image` (file), `mode` (`face` | `object` | `all`), `classes` (comma-separated words to find, e.g. `pen, notebook, person`; default `person, pen, notebook, book`)
- `POST /api/filter` - form fields: `image` (file), `filter` (`grayscale` | `blur` | `edges` | `cartoon` | `original`)

## Notes

- Face detection works with OpenCV only. If YOLO is not installed or its model cannot download, object detection shows a clear warning and face detection still works.
- YOLO-World downloads `yolov8s-worldv2.pt` (~25 MB) automatically on first object detection. You need internet for that first run.
- Webcam needs camera permission in the browser and works best on `localhost`.

## Screenshots

Add screenshots here after running the app:

- `screenshots/home.png` - upload + webcam view
- `screenshots/detection.png` - annotated detection result
- `screenshots/filter.png` - cartoon / edges filter result

## Author

Mubarra Amir - AI/ML Engineer and Full-Stack Developer (MERN + Python)
