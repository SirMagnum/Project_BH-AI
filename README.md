# BH-AI

A local-first Windows desktop app that watches a screen region, a window, or a
full screen you choose, reads the text on it with on-device OCR, and lets you
ask Gemini questions about what it's seeing. Nothing but distilled text ever
leaves your machine, and only when you ask a question.

## How it works

- **Share Screen picker** -- pick a full screen or a specific window (with a
  live thumbnail of each, like a video-call screen-share dialog), optionally
  narrowing to just a region within it.
- **Local OCR** -- the watched area is read with Tesseract, entirely on-device.
  Raw screenshots are never written to disk and never leave the machine.
- **Change-gated, input-gated reading** -- re-reads only happen when the
  screen actually changed *and* you were actually typing/clicking/dragging
  recently, so idle CPU usage stays near zero and ambient motion (videos,
  blinking cursors, notifications) doesn't trigger pointless re-reads.
- **Chat** -- ask Gemini questions about the accumulated on-screen text.
  Chat history is only saved if you actually asked something that session.
- **Privacy blocklist** -- reading pauses automatically whenever the focused
  window's title matches a word you've listed (password managers, banking,
  etc. by default).
- **Window-anchored capture** -- when you share a specific window, capture
  tracks that window (via Windows' own `PrintWindow` API) instead of a fixed
  screen rectangle, so it isn't affected by other windows overlapping it.
- **System tray** -- closing the window hides it to the tray (a session keeps
  running); the tray menu has Show, a quick Start/Stop, and Quit.

## Requirements

- Windows 10/11 (the app uses Windows-specific APIs: DWM, window
  enumeration -- it will not run on macOS/Linux). Real Mica/Acrylic window
  translucency specifically needs Windows 11 22H2 (build 22621) or later;
  on older Windows the window still works, just without that effect.
- Python 3.11+
- Node.js 18+ (the desktop shell is Electron)
- [Tesseract OCR](https://github.com/UB-Mannheim/tesseract/wiki) installed
  (default path `C:\Program Files\Tesseract-OCR\`). A bundled, no-install
  build is planned but not done yet -- see Roadmap.
- A free Gemini API key from [Google AI Studio](https://aistudio.google.com)

## Setup

```powershell
git clone https://github.com/SirMagnum/Project_BH-AI.git
cd Project_BH-AI
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
npm install
npm start
```

On first launch you'll be asked to drag-select the region to watch, then
(if no key is saved yet) to paste in your Gemini API key -- you can skip
that and add it later from Settings.

## Using it

- **Live View** (the default panel) shows what's currently being watched,
  plus the current and recent OCR readings.
- **Chat** -- ask questions about the watched content once a session is running.
- **History** -- past sessions' chat transcripts (only sessions that actually used chat).
- **Settings** -- capture interval, change-detection sensitivity, the privacy
  blocklist, saved Gemini API keys (switch between several, delete any), and
  live CPU/memory diagnostics.
- **Pause** stops reading without ending the session; **Stop** (with a
  confirmation) ends it; closing the window (✕) just hides it to the tray.

## Architecture

Each stage is a separate module behind a narrow interface, so any one piece
can be swapped without touching the rest:

```
capture/   screen & window capture, input/window-focus watching
diff/      change detection (gates OCR calls)
ocr/       OCR engine wrapper
memory/    rolling context buffer, session history
ai/        Gemini client
ui/        region selector (Tkinter), frontend (ui/web/)
controller.py   orchestrates all of the above
server.py       Flask sidecar -- exposes the controller over local HTTP
electron/       Electron shell: window, tray, real Mica/Acrylic glass,
                spawns & talks to server.py
```

The desktop shell is Electron (not a Python GUI toolkit), specifically so the
window can use Windows' own translucent Mica/Acrylic material -- the same
kind of effect as macOS "vibrancy" -- which needs a real native window;
nothing embedded in a page can fake it convincingly. `electron/main.js`
spawns `server.py` as a background process on launch and talks to it over
`localhost` only; the two stay paired for the life of the app.

## Privacy

Screen capture, change detection, and OCR all run on-device. The only data
that ever leaves your machine is the distilled OCR text sent to Gemini, and
only when you explicitly ask a question. Raw frames are never written to
disk. The privacy blocklist (Settings) lets you pause reading entirely
whenever a sensitive app has focus.

## Roadmap

- Standalone installer that bundles Tesseract (so no separate OCR install is needed)
- Currently Gemini-only; no other AI provider is supported

## Known limitations

- Windows only.
- "Select Region Within" a *maximized* window will cover nearly the whole
  screen -- that's accurate, not a bug, since that's genuinely all that's
  visible of the window.
- Sharing a full screen or a free-hand region (not a specific window) is
  still fixed-coordinate capture, so it shows whatever's actually on screen
  at those coordinates, overlaps included -- that's the correct behavior for
  "share my screen."
