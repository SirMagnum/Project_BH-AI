// Ambient background: a fixed, full-viewport ASCII water-ripple field.
// Classic two-buffer ripple convolution (cheap, stable, real circular
// spreading + interference) driven by cursor movement. Lives entirely
// outside the .app/.panel tree so it never slides with panel transitions
// and never rescales on resize -- only the grid extent changes.
(() => {
  const canvas = document.getElementById("bgRipple");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });

  const CELL = 15; // px per character cell -- fixed regardless of window size
  const CHARS = " .'`,:;-+*#"; // faint -> stronger ramp
  const DAMPING = 0.972;
  const SETTLE_EPSILON = 0.008;
  const SETTLE_FRAMES = 20;

  let groundColor = "#000000";
  let inkColor = "140, 140, 150";

  function readTheme() {
    const cs = getComputedStyle(document.documentElement);
    groundColor = (cs.getPropertyValue("--bg-1") || "#000000").trim() || "#000000";
    const faint = (cs.getPropertyValue("--ink-faint") || "#8a8a93").trim();
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(faint);
    inkColor = m
      ? `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`
      : "140, 140, 150";
  }

  let cols = 0;
  let rows = 0;
  let curr = null;
  let prev = null;
  let dpr = Math.max(1, window.devicePixelRatio || 1);
  let settledFrames = SETTLE_FRAMES;

  function resize() {
    dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    cols = Math.ceil(w / CELL) + 2;
    rows = Math.ceil(h / CELL) + 2;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `${CELL}px var(--font-mono), monospace`;
    ctx.textBaseline = "top";
    curr = new Float32Array(cols * rows);
    prev = new Float32Array(cols * rows);
    settledFrames = 0;
    paintGround();
  }

  function paintGround() {
    ctx.fillStyle = groundColor;
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
  }

  function reduceMotion() {
    return (
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function inject(px, py, strength) {
    const cx = Math.round(px / CELL);
    const cy = Math.round(py / CELL);
    if (cx <= 0 || cy <= 0 || cx >= cols - 1 || cy >= rows - 1) return;
    curr[cy * cols + cx] += strength;
    settledFrames = 0;
  }

  let lastX = -1;
  let lastY = -1;

  window.addEventListener(
    "mousemove",
    (e) => {
      const x = e.clientX;
      const y = e.clientY;
      if (lastX >= 0) {
        const dx = x - lastX;
        const dy = y - lastY;
        const dist = Math.hypot(dx, dy);
        // sample along the travelled segment so a fast drag leaves a
        // continuous wake instead of gaps between sparse mousemove events
        const steps = Math.max(1, Math.min(14, Math.floor(dist / (CELL * 0.6))));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          inject(x - dx * (1 - t), y - dy * (1 - t), 0.8);
        }
      }
      lastX = x;
      lastY = y;
    },
    { passive: true }
  );

  window.addEventListener("mouseleave", () => {
    lastX = -1;
    lastY = -1;
  });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });

  const themeObserver = new MutationObserver(() => {
    readTheme();
    if (settledFrames >= SETTLE_FRAMES) paintGround();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-native-glass"],
  });

  function step() {
    let maxMag = 0;
    for (let y = 1; y < rows - 1; y++) {
      const row = y * cols;
      for (let x = 1; x < cols - 1; x++) {
        const i = row + x;
        const v =
          ((curr[i - 1] + curr[i + 1] + curr[i - cols] + curr[i + cols]) / 2 -
            prev[i]) *
          DAMPING;
        prev[i] = v;
        const m = v < 0 ? -v : v;
        if (m > maxMag) maxMag = m;
      }
    }
    const tmp = curr;
    curr = prev;
    prev = tmp;
    return maxMag;
  }

  function render() {
    paintGround();
    ctx.fillStyle = `rgba(${inkColor}, 0.4)`;
    for (let y = 1; y < rows - 1; y++) {
      const row = y * cols;
      for (let x = 1; x < cols - 1; x++) {
        const v = curr[row + x];
        const mag = v < 0 ? -v : v;
        if (mag < 0.018) continue;
        const scaled = Math.min(1, mag);
        const idx = Math.min(CHARS.length - 1, 1 + Math.floor(scaled * (CHARS.length - 2)));
        const ch = CHARS[idx];
        if (ch === " ") continue;
        ctx.fillText(ch, x * CELL, y * CELL);
      }
    }
  }

  function loop() {
    requestAnimationFrame(loop);
    if (reduceMotion()) return;
    if (settledFrames >= SETTLE_FRAMES) return; // quiet water -- skip work entirely
    const maxMag = step();
    render();
    if (maxMag < SETTLE_EPSILON) settledFrames += 1;
    else settledFrames = 0;
  }

  readTheme();
  resize();
  requestAnimationFrame(loop);
})();
