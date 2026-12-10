// ============ STUDY: pomodoro timer ============
// Focus → break, and a long break after every 4 focus sessions.
// Times can be changed with the ⚙ button (saved in the browser).
const study = (() => {
  const saved = JSON.parse(localStorage.getItem("gm-study-times") || "null") || { focus: 25, short: 5, long: 15 };
  const MODES = {
    focus: { label: "FOCUS", min: saved.focus },
    short: { label: "BREAK", min: saved.short },
    long: { label: "LONG BREAK", min: saved.long },
  };
  const el = (id) => document.getElementById(id);
  const box = el("study"), timeEl = el("stTime"), modeEl = el("stMode"), startBtn = el("stStart");
  const settings = el("stSettings");
  const inputs = { focus: el("stInFocus"), short: el("stInShort"), long: el("stInLong") };
  const dots = [...el("stDots").children];
  const baseTitle = document.title;

  let mode = "focus";
  let remaining = MODES.focus.min * 60 * 1000;
  let endAt = 0, running = false, timer = null, said = {};
  let done = Number(localStorage.getItem("gm-study-done") || 0) % 4; // focus sessions in this round
  let sound = localStorage.getItem("gm-study-sound") !== "off";
  if (localStorage.getItem("gm-study-min") === "1") box.classList.add("min");

  const fmt = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  // ---- daily stats + day streak ----
  const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
  const stats = JSON.parse(localStorage.getItem("gm-study-stats") || "{}");
  function addFocusMinutes(min) {
    stats[dayKey()] = (stats[dayKey()] || 0) + min;
    localStorage.setItem("gm-study-stats", JSON.stringify(stats));
  }
  function streak() {
    let n = 0; const d = new Date();
    if (!stats[dayKey(d)]) d.setDate(d.getDate() - 1); // today not done yet → count from yesterday
    while (stats[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function renderStats() {
    const m = stats[dayKey()] || 0;
    const t = m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
    el("stStats").textContent = `TODAY ${t} · 🔥 ${streak()} DAY${streak() === 1 ? "" : "S"}`;
  }

  function render() {
    const left = running ? endAt - Date.now() : remaining;
    timeEl.textContent = fmt(left);
    timeEl.style.fontSize = left >= 6000000 ? "36px" : ""; // 100+ minutes
    modeEl.textContent = MODES[mode].label;
    box.dataset.mode = mode;
    box.classList.toggle("running", running);
    startBtn.textContent = running ? "PAUSE" : remaining < MODES[mode].min * 60000 ? "RESUME" : "START";
    dots.forEach((d, i) => d.classList.toggle("on", i < done));
    el("stSound").classList.toggle("off", !sound);
    document.title = running ? `${fmt(left)} · ${MODES[mode].label} — ${baseTitle}` : baseTitle;
    renderStats();
  }

  function start() {
    if (running) return;
    running = true;
    endAt = Date.now() + remaining;
    timer = setInterval(tickTimer, 250);
    unlockAudio();
    if (mode === "focus" && remaining === MODES.focus.min * 60000) cheer(["Let's do this!", "Focus mode: ON!", "Muv muv~ study time!"], 1);
    render();
  }
  function pause() {
    if (!running) return;
    remaining = Math.max(0, endAt - Date.now());
    running = false;
    clearInterval(timer);
    render();
  }
  function setMode(m) {
    pause();
    mode = m; said = {};
    remaining = MODES[m].min * 60 * 1000;
    render();
  }
  function reset() { setMode(mode); }

  // move to the next step of the cycle; `finished` = the timer really ran out
  function next(finished) {
    if (mode === "focus") {
      if (finished) { done++; localStorage.setItem("gm-study-done", done); addFocusMinutes(MODES.focus.min); }
      setMode(done >= 4 ? "long" : "short");
    } else {
      if (mode === "long") { done = 0; localStorage.setItem("gm-study-done", 0); }
      setMode("focus");
    }
  }

  function tickTimer() {
    const left = endAt - Date.now();
    if (left <= 0) {
      const was = mode;
      running = false; clearInterval(timer); remaining = 0;
      celebrate(was);
      next(true);
      return;
    }
    // little pep talks during focus
    const total = MODES[mode].min * 60000;
    if (mode === "focus" && total >= 4 * 60000) {
      if (!said.half && left <= total / 2) { said.half = 1; cheer(["Halfway there!", "You're doing great!", "Shine bright, keep going!"], 1); }
      if (!said.last && left <= 60000) { said.last = 1; cheer(["One more minute!", "Almost done!", "Final push!"], 1); }
    }
    // breaks: the mascots relax and hop around
    if (mode !== "focus" && typeof actors !== "undefined" && Math.random() < 0.012) {
      const a = actors[Math.floor(Math.random() * actors.length)];
      a.jump = 1;
    }
    render();
  }

  // ---- characters talk ----
  function cheer(lines, count) {
    if (typeof actors === "undefined") return;
    const who = [...actors].sort(() => Math.random() - 0.5).slice(0, count);
    who.forEach((a, i) => setTimeout(() => { a.jump = 1; say(a, lines[(i + Math.floor(Math.random() * lines.length)) % lines.length], 3000); }, i * 450));
  }

  // ---- end-of-session: chime + the mascots cheer ----
  let actx = null;
  function unlockAudio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    actx?.resume?.();
  }
  function chime() {
    if (!sound || !actx) return;
    [659, 784, 988, 1319].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.16;
      o.type = "square"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.32);
    });
  }
  const CHEERS = {
    focus: ["Great work! Break time!", "Quack! You did it!", "Samtuabaht is proud of you!"],
    short: ["Back to work!", "Flutter back to focus~", "Let's go, bestie!"],
    long: ["New round! Let's go!", "Shine bright, study mode!"],
  };
  function celebrate(was) {
    chime();
    box.classList.remove("done"); void box.offsetWidth; box.classList.add("done");
    if (typeof actors !== "undefined") {
      const list = CHEERS[was];
      const who = [...actors].sort(() => Math.random() - 0.5).slice(0, 3);
      who.forEach((a, i) => setTimeout(() => {
        a.jump = 1;
        tossHearts(a.x, a.y - 40 - a.alt);
        say(a, list[i % list.length], 3000);
      }, i * 350));
      // finishing a whole round of 4 = fireworks from everyone
      if (was === "focus" && done + 1 >= 4) setTimeout(() => actors.forEach((a, i) => setTimeout(() => doSpecial(a), i * 180)), 1200);
    }
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      new Notification("PLAY GMMTV MASCOTS", { body: was === "focus" ? "Focus done — take a break!" : "Break over — back to focus!" });
    }
  }

  // ---- settings (⚙) ----
  const clamp = (k, v) => Math.max(1, Math.min(Number(inputs[k].max), Math.round(Number(v) || MODES[k].min)));
  function fillInputs() {
    for (const k in inputs) inputs[k].value = MODES[k].min;
    markPreset();
  }
  function markPreset() {
    document.querySelectorAll("[data-preset]").forEach((b) => b.classList.toggle("on", b.dataset.preset === `${inputs.focus.value},${inputs.short.value},${inputs.long.value}`));
  }
  function applySettings() {
    for (const k in inputs) MODES[k].min = clamp(k, inputs[k].value);
    localStorage.setItem("gm-study-times", JSON.stringify({ focus: MODES.focus.min, short: MODES.short.min, long: MODES.long.min }));
    if (!running) remaining = MODES[mode].min * 60000; // a running timer keeps going; new times apply next round
    fillInputs(); render();
  }
  el("stGear").onclick = () => {
    settings.hidden = !settings.hidden;
    el("stGear").classList.toggle("on", !settings.hidden);
    box.classList.remove("min");
    fillInputs();
  };
  document.querySelectorAll("[data-preset]").forEach((b) => b.onclick = () => {
    const [f, s, l] = b.dataset.preset.split(",");
    inputs.focus.value = f; inputs.short.value = s; inputs.long.value = l;
    applySettings();
  });
  document.querySelectorAll("[data-step]").forEach((b) => b.onclick = () => {
    const [k, d] = b.dataset.step.split(",");
    inputs[k].value = clamp(k, Number(inputs[k].value) + Number(d));
    applySettings();
  });
  Object.values(inputs).forEach((i) => { i.onchange = applySettings; i.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") applySettings(); }; });
  el("stSave").onclick = () => { applySettings(); settings.hidden = true; el("stGear").classList.remove("on"); };

  startBtn.onclick = () => {
    if (running) return pause();
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
    start();
  };
  el("stReset").onclick = reset;
  el("stSkip").onclick = () => next(false);
  el("stSound").onclick = () => { sound = !sound; localStorage.setItem("gm-study-sound", sound ? "on" : "off"); unlockAudio(); render(); };
  el("stToggle").onclick = () => { box.classList.toggle("min"); localStorage.setItem("gm-study-min", box.classList.contains("min") ? "1" : "0"); };

  fillInputs();
  render();
  return { start, pause, reset, next, _state: () => ({ mode, remaining, running, done, MODES }) };
})();
