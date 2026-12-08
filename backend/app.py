r"""
VisionLens - Flask backend
Computer vision API: face detection (OpenCV Haar), object detection
(YOLO-World open-vocabulary via ultralytics, lazy-loaded), and image filters.

YOLO-World lets the caller type ANY object words (e.g. "pen, notebook")
instead of being limited to COCO's 80 classes. The frontend sends them as
the `classes` form field (comma-separated) on POST /api/detect; the backend
calls model.set_classes([...]) before inference. Default classes when none
are sent: person, pen, notebook, book.

Run (Windows PowerShell, from the project root):
    python -m venv .venv
    .\.venv\Scripts\Activate.ps1
    .\.venv\Scripts\python -m pip install -r backend\requirements.txt
    .\.venv\Scripts\python backend\app.py

Then the API is at http://localhost:5000
Health check: GET /api/health

First object detection downloads yolov8s-worldv2.pt (~25 MB) automatically.
You need internet for that first run.
"""
import base64
import io
import os

import cv2
import numpy as np
from flask import Flask, jsonify, request
from flask_cors import CORS
from PIL import Image

app = Flask(__name__)
CORS(app)
app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB

# YOLO-World model file (auto-downloaded by ultralytics on first use, ~25 MB).
# Smallest worldv2 variant: fast on CPU, good enough for pen/notebook/etc.
# Bigger options if accuracy is too low: yolov8m-worldv2.pt (~55 MB),
# yolov8l-worldv2.pt (~90 MB).
YOLO_WORLD_WEIGHTS = os.environ.get("YOLO_WORLD_WEIGHTS", "yolov8s-worldv2.pt")
DEFAULT_CLASSES = ["person", "pen", "notebook", "book"]
MAX_CLASSES = 20


def parse_classes(raw):
    """Parse a comma-separated classes string into a clean list.

    Accepts "pen, notebook, person" -> ["pen", "notebook", "person"].
    Drops empties, dedupes (keeping order), caps at MAX_CLASSES.
    Returns [] when nothing usable was given.
    """
    if not raw:
        return []
    seen = set()
    out = []
    for part in str(raw).split(","):
        word = part.strip().lower()
        if word and word not in seen:
            seen.add(word)
            out.append(word)
        if len(out) >= MAX_CLASSES:
            break
    return out


# ---------------------------------------------------------------- face model
_FACE_CASCADE = None


def get_face_cascade():
    """Return the Haar cascade, or None if this OpenCV build has none.
    OpenCV 5.x removed cv2.CascadeClassifier, so pin opencv-python<5
    in requirements.txt. This guard keeps the API alive (filters and
    object detection still work) instead of crashing with a 500."""
    global _FACE_CASCADE
    if _FACE_CASCADE is None:
        try:
            cascade_cls = getattr(cv2, "CascadeClassifier", None)
            if cascade_cls is None:
                return None
            path = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
            loaded = cascade_cls(path)
            _FACE_CASCADE = loaded if not loaded.empty() else None
        except Exception:
            _FACE_CASCADE = None
    return _FACE_CASCADE


# ------------------------------------------------------- YOLO-World model
_YOLO_MODEL = None
_YOLO_ERROR = None
_YOLO_TRIED = False
_YOLO_CLASSES = None  # last classes list passed to set_classes (cached)


def get_yolo_model():
    """Lazy-load YOLO-World. First run downloads yolov8s-worldv2.pt (~25 MB).
    Returns (model, error). Never raises - a missing/failed model is
    reported to the caller so face detection and filters still work."""
    global _YOLO_MODEL, _YOLO_ERROR, _YOLO_TRIED
    if _YOLO_MODEL is not None:
        return _YOLO_MODEL, None
    if _YOLO_TRIED:
        return None, _YOLO_ERROR
    _YOLO_TRIED = True
    try:
        from ultralytics import YOLOWorld

        _YOLO_MODEL = YOLOWorld(YOLO_WORLD_WEIGHTS)
        return _YOLO_MODEL, None
    except Exception as exc:  # noqa: BLE001 - report, do not crash
        _YOLO_ERROR = str(exc)
        return None, _YOLO_ERROR


def set_yolo_classes(model, classes):
    """Set the open-vocabulary classes on the model, cached.

    set_classes() re-encodes the words with the CLIP text encoder, so it is
    only called when the word list actually changes.
    Returns an error string, or None on success.
    """
    global _YOLO_CLASSES
    if classes == _YOLO_CLASSES:
        return None
    try:
        model.set_classes(classes)
        _YOLO_CLASSES = list(classes)
        return None
    except Exception as exc:  # noqa: BLE001 - report, do not crash
        return str(exc)


# ------------------------------------------------------------------ helpers
def read_image(file_storage):
    """Read an uploaded file into an OpenCV BGR image. Returns (img, error)."""
    if file_storage is None:
        return None, "No image file uploaded. Send a multipart file field named 'image'."
    data = file_storage.read()
    if not data:
        return None, "Uploaded file is empty."
    arr = np.frombuffer(data, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None, "Could not read the image. Use a JPG or PNG file."
    return img, None


def encode_image_b64(img):
    """Encode a BGR image as a base64 JPEG data URI (no prefix, plain b64)."""
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
    if not ok:
        return None
    return base64.b64encode(buf.tobytes()).decode("utf-8")


def annotate(img, detections):
    """Draw boxes + labels on a copy of img. Returns the annotated image."""
    out = img.copy()
    for det in detections:
        box = det["box"]
        x, y, w, h = int(box["x"]), int(box["y"]), int(box["w"]), int(box["h"])
        label = det["label"]
        conf = det.get("confidence")
        text = f"{label} {conf:.0%}" if conf is not None else label
        color = (96, 165, 250) if label.lower().startswith("face") else (34, 197, 94)
        cv2.rectangle(out, (x, y), (x + w, y + h), color, 2)
        (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
        cv2.rectangle(out, (x, y - th - 8), (x + tw + 6, y), color, -1)
        cv2.putText(out, text, (x + 3, y - 6),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
    return out


def detect_faces(img):
    """Haar cascade face detection. Returns [] if no cascade is available."""
    cascade = get_face_cascade()
    if cascade is None:
        return []
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    faces = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=8,
                                     minSize=(60, 60))
    detections = []
    for (x, y, w, h) in faces:
        detections.append({
            "label": "Face",
            "confidence": None,
            "box": {"x": int(x), "y": int(y), "w": int(w), "h": int(h)},
        })
    return detections


def detect_objects(img, classes=None):
    """YOLO-World open-vocabulary object detection.

    `classes` is a list of words to look for (e.g. ["pen", "notebook"]).
    Falls back to DEFAULT_CLASSES when none are given.
    Returns (detections, error).
    """
    model, error = get_yolo_model()
    if model is None:
        return [], error or "YOLO-World model is not available."
    classes = list(classes) if classes else list(DEFAULT_CLASSES)
    err = set_yolo_classes(model, classes)
    if err:
        return [], "Could not set YOLO-World classes: " + err
    results = model(img, verbose=False, conf=0.5)
    detections = []
    for result in results:
        if result.boxes is None:
            continue
        names = getattr(result, "names", {}) or {}
        for box in result.boxes:
            x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]
            cls_id = int(box.cls[0].item())
            label = names.get(cls_id, classes[cls_id] if cls_id < len(classes) else f"object-{cls_id}")
            conf = float(box.conf[0].item()) if box.conf is not None else None
            detections.append({
                "label": label,
                "confidence": round(conf, 3) if conf is not None else None,
                "box": {"x": x1, "y": y1, "w": x2 - x1, "h": y2 - y1},
            })
    return detections, None


def apply_filter(img, name):
    """Apply a named filter. Returns (image, error)."""
    name = (name or "grayscale").lower()
    if name in ("original", "none"):
        return img.copy(), None
    if name == "grayscale":
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        return cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR), None
    if name == "blur":
        return cv2.GaussianBlur(img, (15, 15), 0), None
    if name in ("edges", "canny"):
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 50, 150)
        return cv2.cvtColor(edges, cv2.COLOR_GRAY2BGR), None
    if name == "cartoon":
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        gray = cv2.medianBlur(gray, 5)
        edges = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C,
                                      cv2.THRESH_BINARY, 9, 9)
        color = cv2.bilateralFilter(img, 9, 250, 250)
        cartoon = cv2.bitwise_and(color, color, mask=edges)
        return cartoon, None
    return None, f"Unknown filter '{name}'. Use grayscale, blur, edges, cartoon, or original."


# ------------------------------------------------------------------- routes
@app.route("/api/health", methods=["GET"])
def health():
    try:
        from ultralytics import YOLOWorld  # noqa: F401
        yolo_available = True
    except Exception:
        yolo_available = False
    cascade = get_face_cascade()
    return jsonify({
        "status": "ok",
        "service": "VisionLens",
        "face_detector": cascade is not None,
        "yolo_available": yolo_available,
        "yolo_loaded": _YOLO_MODEL is not None,
        "yolo_error": _YOLO_ERROR,
        "yolo_type": "YOLO-World (open-vocabulary)",
        "yolo_model": YOLO_WORLD_WEIGHTS,
        "default_classes": DEFAULT_CLASSES,
        "filters": ["grayscale", "blur", "edges", "cartoon", "original"],
        "modes": ["face", "object", "all"],
    })


@app.route("/api/detect", methods=["POST"])
def detect():
    mode = (request.form.get("mode") or request.args.get("mode") or "all").lower()
    if mode not in ("face", "object", "all"):
        return jsonify({"error": f"Unknown mode '{mode}'. Use face, object, or all."}), 400

    # Open-vocabulary words to look for: `classes` (or `prompt`) form field,
    # comma-separated, e.g. "pen, notebook, person". Ignored in face mode.
    raw_classes = (
        request.form.get("classes")
        or request.form.get("prompt")
        or request.args.get("classes")
        or request.args.get("prompt")
        or ""
    )
    classes = parse_classes(raw_classes) or list(DEFAULT_CLASSES)

    img, error = read_image(request.files.get("image"))
    if error:
        return jsonify({"error": error}), 400

    detections = []
    warnings = []

    if mode in ("face", "all"):
        if get_face_cascade() is None:
            warnings.append(
                "Face detection unavailable: this OpenCV build has no "
                "CascadeClassifier (OpenCV 5 removed it). Install "
                "opencv-python<5, e.g. pip install 'opencv-python==4.12.0.88'."
            )
        detections.extend(detect_faces(img))

    if mode in ("object", "all"):
        objects, yolo_error = detect_objects(img, classes)
        detections.extend(objects)
        if yolo_error:
            warnings.append(
                "Object detection unavailable: " + yolo_error +
                " Face detection still works. "
                "Install ultralytics and let it download yolov8s-worldv2.pt (~25 MB) on first run."
            )

    counts = {}
    for det in detections:
        counts[det["label"]] = counts.get(det["label"], 0) + 1

    annotated_b64 = encode_image_b64(annotate(img, detections))
    return jsonify({
        "mode": mode,
        "classes": classes,
        "detections": detections,
        "counts": counts,
        "total": len(detections),
        "faces": sum(1 for d in detections if d["label"] == "Face"),
        "objects": sum(1 for d in detections if d["label"] != "Face"),
        "image": annotated_b64,
        "warnings": warnings,
    })


@app.route("/api/filter", methods=["POST"])
def filter_image():
    name = request.form.get("filter") or request.args.get("filter") or "grayscale"
    img, error = read_image(request.files.get("image"))
    if error:
        return jsonify({"error": error}), 400

    filtered, filter_error = apply_filter(img, name)
    if filter_error:
        return jsonify({"error": filter_error}), 400

    return jsonify({
        "filter": name.lower(),
        "image": encode_image_b64(filtered),
    })


@app.route("/", methods=["GET"])
def index():
    return jsonify({
        "service": "VisionLens",
        "status": "ok",
        "endpoints": ["GET /api/health", "POST /api/detect", "POST /api/filter"],
    })


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=True)
