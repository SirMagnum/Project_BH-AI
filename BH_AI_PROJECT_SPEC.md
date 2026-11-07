# On-Demand Screen Assistant — Project Spec

A modular Python desktop app: user selects a screen region, the app watches it
for meaningful changes, extracts text via local OCR, keeps a rolling context
buffer, and — on demand — sends that context + a user query to the Gemini API,
with the response shown in an overlay.

Date: 2026-11-07

---

## 1. Design Philosophy

- **Local-first processing.** Screen capture, change detection, and OCR run
  entirely on-device. Only the final distilled text context (never images)
  leaves the machine, and only when the user explicitly triggers an AI query.
- **Idle by default, active by consent.** Near-zero CPU/GPU usage when
  nothing is changing on screen. Nothing is captured outside the
  user-selected region.
- **Decoupled, swappable modules.** Each stage (capture, diff, OCR, memory,
  AI) communicates through plain data structures rather than direct calls
  into each other's internals, so any one piece (e.g. PaddleOCR → Tesseract,
  Gemini → a local LLM) can be swapped without touching the rest of the
  pipeline.
- **Bounded memory.** The context buffer is a rolling window with
  deduplication and a size/time cap — never an ever-growing log. Keeps both
  RAM and the eventual LLM prompt small.

---

## 2. System Architecture

Six independent components connected via a lightweight event/queue
mechanism (e.g. Python `queue.Queue`, or simple pub-sub):

```
┌─────────────────┐
│ Region Selector  │  (one-time or re-triggerable UI action)
└────────┬─────────┘
         │ ROI coordinates
         ▼
┌─────────────────┐
│ Screen Capture   │  polls ROI every N seconds → raw frame (in-memory, never saved)
└────────┬─────────┘
         │ frame
         ▼
┌─────────────────┐
│ Change Detector  │  compares frame vs last frame → bool "significant change"
└────────┬─────────┘
         │ frame (only if changed)
         ▼
┌─────────────────┐
│ OCR Engine       │  extracts text from frame → raw text string
└────────┬─────────┘
         │ text
         ▼
┌─────────────────┐
│ Context Buffer   │  dedupes, timestamps, trims → rolling text window
└────────┬─────────┘
         │ context (pulled on-demand)
         ▼
┌─────────────────┐
│ Gemini Client    │  on user trigger: context + query → Gemini API → response
└────────┬─────────┘
         │ response text
         ▼
┌─────────────────┐
│ Overlay UI       │  displays response, hosts toggle/trigger controls
└──────────────────┘
```

### Interface contracts (so swapping is cheap)

| Module | Input | Output | Swap candidates |
|---|---|---|---|
| Region Selector | None (user drag) | `(x, y, w, h)` | n/a |
| Screen Capture | ROI coords | `np.ndarray` / `PIL.Image` frame | mss, PIL, platform-native APIs |
| Change Detector | current + previous frame | `bool`, diff score | pixel-diff, perceptual hash, SSIM |
| OCR Engine | frame | `str` text | Tesseract, EasyOCR, PaddleOCR |
| Context Buffer | text + timestamp | ordered list of `(timestamp, text)` | in-memory list → SQLite later |
| Gemini Client | context + query | response text | swap model/provider |
| Overlay UI | response / status | rendered window | Tkinter, PyQt, web view |

A thin **Controller/Orchestrator** wires these together (start/stop loop,
queues). This is the only place that knows about all modules — the modules
themselves don't know about each other.

### Suggested folder structure

```
project/
├── common/
│   └── types.py        # shared data classes: Frame, ContextEntry
├── capture/
│   └── screen_capture.py
├── diff/
│   └── change_detector.py
├── ocr/
│   └── ocr_engine.py
├── memory/
│   └── context_buffer.py
├── ai/
│   └── gemini_client.py
├── ui/
│   ├── region_selector.py
│   └── overlay.py
├── controller.py
└── main.py
```

### Suggested libraries

- Capture: `mss` (fast, cross-platform ROI capture)
- Diffing: `opencv-python`
- OCR: `pytesseract` or `easyocr` (start with one, keep interface swappable)
- AI: `google-generativeai` (Gemini SDK)
- UI: `tkinter` (lowest friction) or `PyQt5` (nicer overlay control)

---

## 3. Implementation Plan

Build and verify each module in isolation before wiring them together.

### Phase 0 — Project scaffolding
- Create the folder structure above.
- Define shared data classes (`Frame`, `ContextEntry`) in `common/types.py`
  so every module speaks the same language.
- Lock in library choices (see above) and get a basic venv/requirements.txt
  running.

### Phase 1 — Region Selector
- Build a transparent full-screen overlay that lets the user click-drag a
  rectangle.
- Output: pixel coordinates `(x, y, w, h)`, saved to a config object
  (optionally persisted to disk for reuse across runs).
- **Verify:** log the selected coordinates and draw a confirmation
  rectangle on screen.

### Phase 2 — Screen Capture loop
- Using `mss`, grab only the selected ROI at a fixed interval (start with
  4s).
- Run as a background thread/async loop that logs frame-captured events
  with timestamps.
- **Verify:** capture 10 frames, temporarily save a couple to disk to
  confirm the ROI crop is correct, then remove the save step (frames should
  never persist, per the privacy goals).

### Phase 3 — Smart Diff Detection
- Implement a lightweight comparator: downscale both frames, convert to
  grayscale, compute a difference metric (mean absolute pixel diff via
  `cv2.absdiff` + threshold, or perceptual-hash distance).
- Define a tunable "significance threshold" — below it, skip; above it,
  pass the frame downstream.
- **Verify:** log a diff score per poll; confirm static screens produce
  near-zero scores and real changes (scrolling, typing) reliably cross the
  threshold. Tune the threshold here — this component gates everything
  downstream, so it's worth getting right before moving on.

### Phase 4 — OCR Module
- Wrap the chosen OCR engine behind one function: `extract_text(frame) -> str`.
- Add minimal preprocessing (grayscale, contrast boost, upscaling small
  text) — desktop UI text is harder for OCR than scanned documents.
- **Verify:** feed it 5–10 diverse screenshots (code editor, browser,
  spreadsheet) and manually check extraction quality; measure latency per
  call.

### Phase 5 — Context Buffer
- Implement a rolling deque/list of `(timestamp, text)` entries.
- Deduplication: skip appending if new text is near-identical to the last
  entry (simple string similarity or hash comparison) — this is what keeps
  the buffer from filling with repeated OCR noise.
- Add a size/time cap (e.g. last 15 minutes or last N entries) and a
  `get_context() -> str` method that joins entries into a single
  prompt-ready string.
- **Verify:** run Phases 2–5 together for a few minutes of real use;
  inspect the buffer's final contents for sane, deduplicated output.

### Phase 6 — Gemini Integration
- Wrap the Gemini API behind one function: `ask(context: str, query: str) -> str`.
- Construct the prompt as: system instructions + context buffer contents +
  user query.
- Handle errors/timeouts gracefully (don't crash the capture loop on
  network failure).
- **Verify:** manually test with a few context+query pairs before wiring to
  the UI.

### Phase 7 — Toggle & Overlay UI
- Add a small always-on-top control panel: Start/Stop session toggle, a
  text input for the query, an "Ask" button, and a response display area.
- Wire the toggle to start/stop the capture+diff+OCR loop, so nothing runs
  when the session is off (mirrors a session-gated privacy model).
- **Verify:** full end-to-end test — toggle on, work in a monitored app,
  ask a question, confirm the response reflects on-screen context.

### Phase 8 — Hardening
- Add a pause/blocklist mechanism (app or window titles to skip).
- Add basic resource monitoring to confirm idle CPU usage stays low between
  diffs.
- Optional: swap the flat context-buffer concatenation for a smarter
  retrieval step (e.g. local embeddings) once the end-to-end flow works.

---

## Notes for whoever builds this (e.g. Claude Code)

- Work phase by phase, in order — each phase should be runnable and
  verifiable on its own before moving to the next.
- Keep the module interfaces in the contracts table above stable; that's
  what keeps components swappable.
- Never persist raw captured frames to disk in the final version — Phase 2's
  "save for verification" step is temporary and should be removed once the
  crop is confirmed correct.
- Ask before changing the chosen libraries in the "Suggested libraries"
  section if a swap seems necessary — prefer flagging it over silently
  switching.
