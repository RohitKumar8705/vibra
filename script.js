"use strict";
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};
const A = $("#a"),
  V = $("#v"),
  vbox = $("#vbox");
const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const PRE = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass boost": [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  Vocal: [-2, -2, -1, 1, 3, 4, 3, 2, 0, -1],
  Treble: [-2, -2, -2, -1, 0, 1, 3, 5, 6, 6],
  Rock: [4, 3, 2, 0, -1, 0, 2, 3, 4, 4],
  Electronic: [5, 4, 1, 0, -2, 1, 0, 2, 4, 5],
  Cinema: [3, 2, 1, 0, 1, 2, 1, 0, 1, 2],
  Pop: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
  Jazz: [2, 1, 0, 2, -1, -1, 0, 1, 2, 3],
  Acoustic: [3, 3, 2, 1, 1, 1, 2, 2, 2, 1],
};
const THEMES = [
  ["sunset", "🌅 Sunset"],
  ["ocean", "🌊 Ocean"],
  ["forest", "🌲 Forest"],
  ["candy", "🍬 Candy"],
  ["night", "🌙 Night"],
  ["aurora", "🌌 Aurora"],
  ["neon", "⚡ Neon"],
  ["sakura", "🌸 Sakura"],
  ["lava", "🔥 Lava"],
  ["mint", "🍃 Mint"],
  ["gold", "✨ Gold"],
];
const VIZS = [
  ["bars", "▮▮ Bars"],
  ["mirror", "▮▯ Mirror"],
  ["wave", "〰 Wave"],
  ["area", "⛰ Area"],
  ["orb", "◉ Orb"],
  ["rings", "◎ Rings"],
  ["dots", "⁘ Dots"],
  ["ribbon", "∿ Ribbon"],
];
const DEF = {
  theme: "sunset",
  viz: "bars",
  ui: false,
  vol: 0.9,
  speed: "1",
  tab: "library",
  filt: "all",
  listen: false,
  vb: { x: null, y: null, w: 360 },
  eq: PRE.Flat,
  preset: "Flat",
  bass: 0,
  rev: 0,
  wid: 0,
  lev: false,
};
const prefs = Object.assign({}, DEF, store.get("prefs", {}));
prefs.vb = Object.assign({ x: null, y: null, w: 360 }, prefs.vb);
const savePrefs = () => store.set("prefs", prefs);
let songs = [],
  cur = -1,
  shuf = false,
  rep = 0,
  hist = [],
  objUrl = null,
  listen = !!prefs.listen,
  ctx = null,
  G = null,
  sleepT = null,
  seeking = false,
  lastSave = 0,
  pendingStart = 0,
  pal = ["#ff6ec4", "#7873f5", "#fde68a"];
const favs = new Set(store.get("favs", []));
const isVid = (f) => f.type === "video/mp4" || /\.mp4$/i.test(f.name);
const isMedia = (f) =>
  f.type.startsWith("audio/") ||
  isVid(f) ||
  /\.(mp3|wav|ogg|flac|m4a|aac|opus|mp4)$/i.test(f.name);
const keyOf = (f) => f.name + "_" + f.size + "_" + f.lastModified;
const nameOf = (f) => f.name.replace(/\.[^.]+$/, "");
const extOf = (f) => (f.name.split(".").pop() || "").toUpperCase().slice(0, 4);
const fmt = (s) =>
  isFinite(s) && s > 0
    ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0")
    : "0:00";
const curM = () => (cur >= 0 && isVid(songs[cur]) ? V : A);
const sortSongs = () =>
  songs.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
function toast(t) {
  const e = $("#toast");
  e.textContent = t;
  e.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => e.classList.remove("show"), 2600);
}

/* ---------- Saved library: files in IndexedDB (localStorage cannot hold files) ---------- */
const dbP = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open("vibra", 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("files", { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
let dbPromise = null;
const DB = () => dbPromise || (dbPromise = dbP());
async function dbRun(mode, fn) {
  const db = await DB();
  return new Promise((res, rej) => {
    const t = db.transaction("files", mode),
      s = t.objectStore("files");
    let rq;
    t.oncomplete = () => res(rq ? rq.result : undefined);
    t.onerror = () => rej(t.error);
    rq = fn(s);
  });
}
const dbPut = (f) =>
  dbRun("readwrite", (s) => s.put({ id: keyOf(f), file: f }));
const dbDel = (k) => dbRun("readwrite", (s) => s.delete(k));
const dbAll = () => dbRun("readonly", (s) => s.getAll());
const dbClear = () => dbRun("readwrite", (s) => s.clear());
const dbPutMany = (files) =>
  dbRun("readwrite", (s) => {
    files.forEach((f) => s.put({ id: keyOf(f), file: f }));
    return null;
  });

/* ---------- Audio engine: 10-band EQ, bass, reverb, width, leveler, limiter, analyser ---------- */
const eqIn = BANDS.map((f) => {
  const d = document.createElement("label");
  d.className = "eqb";
  const lab = f >= 1000 ? f / 1000 + "k" : "" + f;
  d.innerHTML = `<input type="range" min="-12" max="12" step="1" value="0" aria-label="${lab} Hz"><span>${lab}</span>`;
  $("#eq").append(d);
  return d.querySelector("input");
});
function markPreset(n) {
  $$("#presets .chip").forEach((b) =>
    b.classList.toggle("on", b.textContent === n),
  );
}
Object.keys(PRE).forEach((n) => {
  const b = document.createElement("button");
  b.className = "chip";
  b.textContent = n;
  b.onclick = () => {
    init();
    eqIn.forEach((r, i) => (r.value = PRE[n][i]));
    prefs.preset = n;
    markPreset(n);
    syncUI();
  };
  $("#presets").append(b);
});
eqIn.forEach((r) =>
  r.addEventListener("input", () => {
    prefs.preset = "Custom";
    markPreset("");
    syncUI();
  }),
);
["#bass", "#rev", "#wid", "#lev"].forEach((s) =>
  $(s).addEventListener("input", syncUI),
);
function syncUI() {
  prefs.eq = eqIn.map((r) => +r.value);
  prefs.bass = +$("#bass").value;
  prefs.rev = +$("#rev").value;
  prefs.wid = +$("#wid").value;
  prefs.lev = $("#lev").checked;
  savePrefs();
  fx();
}
function init() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  // FIX 1: bigger audio buffer = no crackling while video is decoding
  try {
    ctx = new AC({ latencyHint: "playback" });
  } catch {
    ctx = new AC();
  }
  const eq = BANDS.map((f, i) => {
    const b = ctx.createBiquadFilter();
    b.type =
      i === 0 ? "lowshelf" : i === BANDS.length - 1 ? "highshelf" : "peaking";
    b.frequency.value = f;
    b.Q.value = 1.1;
    return b;
  });
  const gIn = ctx.createGain();
  gIn.channelCount = 2;
  gIn.channelCountMode = "explicit";
  gIn.channelInterpretation = "speakers";
  const bass = ctx.createBiquadFilter();
  bass.type = "lowshelf";
  bass.frequency.value = 90;
  const sp = ctx.createChannelSplitter(2),
    mg = ctx.createChannelMerger(2);
  const LL = ctx.createGain(),
    RR = ctx.createGain(),
    LR = ctx.createGain(),
    RL = ctx.createGain();
  sp.connect(LL, 0);
  LL.connect(mg, 0, 0);
  sp.connect(RR, 1);
  RR.connect(mg, 0, 1);
  sp.connect(LR, 0);
  LR.connect(mg, 0, 1);
  sp.connect(RL, 1);
  RL.connect(mg, 0, 0);
  const comp = ctx.createDynamicsCompressor(),
    dry = ctx.createGain(),
    wet = ctx.createGain(),
    conv = ctx.createConvolver(),
    master = ctx.createGain(),
    lim = ctx.createDynamicsCompressor(),
    an = ctx.createAnalyser();
  an.fftSize = 128;
  an.smoothingTimeConstant = 0.82;
  // FIX 2: shorter reverb tail (1.2s instead of 2s) = less CPU
  const len = Math.floor(ctx.sampleRate * 1.2),
    buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++)
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  conv.buffer = buf;
  lim.threshold.value = -1.5;
  lim.knee.value = 0;
  lim.ratio.value = 20;
  lim.attack.value = 0.002;
  lim.release.value = 0.15;
  eq.reduce((a, b) => (a.connect(b), b));
  gIn.connect(eq[0]);
  eq[eq.length - 1].connect(bass);
  bass.connect(sp);
  mg.connect(comp);
  comp.connect(dry);
  dry.connect(master);
  // comp -> conv is connected only when reverb > 0 (see fx())
  conv.connect(wet);
  wet.connect(master);
  master.connect(lim);
  lim.connect(an);
  an.connect(ctx.destination);
  [A, V].forEach((m) => ctx.createMediaElementSource(m).connect(gIn));
  G = {
    pre: gIn,
    eq,
    bass,
    LL,
    RR,
    LR,
    RL,
    comp,
    conv,
    wet,
    master,
    an,
    revOn: false,
  };
  fx();
}
function fx() {
  if (!G) return;
  // FIX 2: run the reverb convolver only when it is actually needed
  const wantRev = +$("#rev").value > 0;
  if (wantRev && !G.revOn) {
    G.comp.connect(G.conv);
    G.revOn = true;
  } else if (!wantRev && G.revOn) {
    try {
      G.comp.disconnect(G.conv);
    } catch {}
    G.revOn = false;
  }
  eqIn.forEach((r, i) => (G.eq[i].gain.value = +r.value));
  G.bass.gain.value = +$("#bass").value;
  G.wet.gain.value = +$("#rev").value / 140;
  const w = (+$("#wid").value / 100) * 0.6;
  G.LL.gain.value = G.RR.gain.value = 1 + w;
  G.LR.gain.value = G.RL.gain.value = -w;
  const on = $("#lev").checked;
  G.comp.threshold.value = on ? -28 : 0;
  G.comp.ratio.value = on ? 4 : 1;
  G.pre.gain.value = on ? 0.8 : 0.9;
}

/* ---------- UI sounds ---------- */
function tick(f = 600) {
  if (!prefs.ui) return;
  try {
    init();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume();
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime;
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.14);
  } catch {}
}
document.addEventListener("pointerdown", (e) => {
  const t = e.target.closest?.("button,.row,.chip");
  if (t)
    tick(
      t.classList.contains("tab")
        ? 760
        : t.classList.contains("row")
          ? 520
          : 600,
    );
});

/* ---------- Visualizers (colors follow the theme) ---------- */
const cv = $("#viz"),
  cx = cv.getContext("2d");
const fq = new Uint8Array(64),
  td = new Uint8Array(128),
  N = fq.length;
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
function readPal() {
  const s = getComputedStyle(document.body);
  pal = ["--ac", "--ac2", "--ac3"].map(
    (v) => s.getPropertyValue(v).trim() || "#fff",
  );
}
function sizeViz() {
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (!w || !h) return;
  const d = dpr();
  cv.width = Math.round(w * d);
  cv.height = Math.round(h * d);
  cx.setTransform(d, 0, 0, d, 0, 0);
}
let lastDraw = 0;
function draw(t) {
  requestAnimationFrame(draw);
  // FIX 4: limit visualizer to ~30 fps
  if (t - lastDraw < 33) return;
  lastDraw = t;
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (!w || !h) return;
  if (cv.width !== Math.round(w * dpr()) || cv.height !== Math.round(h * dpr()))
    sizeViz();
  // while a video plays, draw the visualizer less often (~15 fps) to keep video smooth
  if (cur >= 0 && isVid(songs[cur]) && !V.paused) {
    if (t - (draw.v || 0) < 66) return;
    draw.v = t;
  }
  if (G) {
    G.an.getByteFrequencyData(fq);
    G.an.getByteTimeDomainData(td);
  } else {
    for (let i = 0; i < N; i++)
      fq[i] = 40 + 35 * Math.abs(Math.sin(t / 400 + i * 0.35));
    for (let i = 0; i < td.length; i++)
      td[i] = 128 + 30 * Math.sin(t / 200 + i * 0.2);
  }
  let s = 0;
  for (let i = 0; i < N; i++) s += fq[i];
  const lvl = s / N / 255;
  // only touch CSS when the value changes enough (avoids needless repaints)
  const L = +lvl.toFixed(2);
  if (L !== draw.l) {
    draw.l = L;
    document.documentElement.style.setProperty("--lvl", L);
  }
  cx.clearRect(0, 0, w, h);
  const [c1, c2, c3] = pal,
    v = (i) => fq[Math.min(N - 1, i)] / 255,
    mn = Math.min(w, h);
  cx.lineCap = "round";
  cx.lineJoin = "round";
  switch (prefs.viz) {
    case "bars": {
      const n = 48,
        bw = w / n,
        g = cx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, c1);
      g.addColorStop(1, c3);
      cx.fillStyle = g;
      for (let i = 0; i < n; i++) {
        const b = Math.max(3, v(Math.floor((i * N) / n)) * h * 0.95);
        cx.fillRect(i * bw + 2, h - b, bw - 4, b);
      }
      break;
    }
    case "mirror": {
      const n = 48,
        bw = w / n,
        g = cx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, c3);
      g.addColorStop(0.5, c1);
      g.addColorStop(1, c3);
      cx.fillStyle = g;
      for (let i = 0; i < n; i++) {
        const b = Math.max(3, v(Math.floor((i * N) / n)) * h * 0.9);
        cx.fillRect(i * bw + 2, h / 2 - b / 2, bw - 4, b);
      }
      break;
    }
    case "wave": {
      cx.beginPath();
      for (let i = 0; i < td.length; i++) {
        const x = (i / (td.length - 1)) * w,
          y = (td[i] / 255) * h;
        i ? cx.lineTo(x, y) : cx.moveTo(x, y);
      }
      // cheap glow: a wide faint line under the main line (no shadowBlur)
      cx.lineWidth = 10;
      cx.globalAlpha = 0.25;
      cx.strokeStyle = c1;
      cx.stroke();
      cx.lineWidth = 3.5;
      cx.globalAlpha = 1;
      cx.strokeStyle = c3;
      cx.stroke();
      break;
    }
    case "area": {
      const g = cx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, c1);
      g.addColorStop(1, "transparent");
      cx.beginPath();
      cx.moveTo(0, h);
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1)) * w,
          y = h - v(i) * h * 0.92;
        cx.lineTo(x, y);
      }
      cx.lineTo(w, h);
      cx.closePath();
      cx.fillStyle = g;
      cx.fill();
      cx.beginPath();
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1)) * w,
          y = h - v(i) * h * 0.92;
        i ? cx.lineTo(x, y) : cx.moveTo(x, y);
      }
      cx.lineWidth = 2.5;
      cx.strokeStyle = c3;
      cx.stroke();
      break;
    }
    case "orb": {
      const cxp = w / 2,
        cyp = h / 2,
        r = mn * 0.22 + lvl * mn * 0.25;
      cx.lineWidth = 3;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2 + t / 3000,
          L2 = r + v(i) * r * 0.7;
        cx.strokeStyle = i % 2 ? c2 : c1;
        cx.beginPath();
        cx.moveTo(cxp + Math.cos(a) * r, cyp + Math.sin(a) * r);
        cx.lineTo(cxp + Math.cos(a) * L2, cyp + Math.sin(a) * L2);
        cx.stroke();
      }
      break;
    }
    case "rings": {
      const cxp = w / 2,
        cyp = h / 2;
      cx.lineWidth = 2.5;
      for (let k = 0; k < 8; k++) {
        const r = mn * (0.06 + k * 0.06) + v(k * 6) * mn * 0.07;
        cx.strokeStyle = k % 2 ? c2 : c1;
        cx.globalAlpha = 0.55 + v(k * 6) * 0.45;
        cx.beginPath();
        cx.arc(cxp, cyp, r, 0, Math.PI * 2);
        cx.stroke();
      }
      cx.globalAlpha = 1;
      break;
    }
    case "dots": {
      const cols = 40,
        rows = 18,
        cw = w / cols,
        ch = h / rows,
        rad = Math.min(cw, ch) * 0.32;
      for (let c = 0; c < cols; c++) {
        const lit = Math.round(v(Math.floor((c * N) / cols)) * rows);
        for (let r = 0; r < lit; r++) {
          cx.fillStyle = r < rows * 0.5 ? c1 : r < rows * 0.8 ? c2 : c3;
          cx.beginPath();
          cx.arc(c * cw + cw / 2, h - (r + 0.5) * ch, rad, 0, Math.PI * 2);
          cx.fill();
        }
      }
      break;
    }
    case "ribbon": {
      const cols = [c1, c2, c3, c1];
      cx.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        cx.strokeStyle = cols[k];
        cx.globalAlpha = 0.85;
        cx.beginPath();
        for (let i = 0; i < td.length; i++) {
          const x = (i / (td.length - 1)) * w,
            y =
              h / 2 +
              ((td[i] - 128) / 128) * h * 0.42 * (1 - k * 0.18) +
              Math.sin(i * 0.12 + t / 300 + k) * 5 * (k + 1);
          i ? cx.lineTo(x, y) : cx.moveTo(x, y);
        }
        cx.stroke();
      }
      cx.globalAlpha = 1;
      break;
    }
  }
}
requestAnimationFrame(draw);

/* ---------- Library ---------- */
function vis() {
  const q = $("#q").value.trim().toLowerCase();
  return songs
    .map((_, i) => i)
    .filter((i) => {
      const f = songs[i];
      const okF =
        prefs.filt === "all" ||
        (prefs.filt === "audio" && !isVid(f)) ||
        (prefs.filt === "video" && isVid(f)) ||
        (prefs.filt === "fav" && favs.has(keyOf(f)));
      return okF && (!q || f.name.toLowerCase().includes(q));
    });
}
function render() {
  const list = $("#list");
  list.textContent = "";
  $("#count").textContent = songs.length
    ? vis().length + " of " + songs.length + " tracks"
    : "";
  if (!songs.length) {
    list.innerHTML =
      '<div class="empty"><h3>Drop your music here</h3><p>Choose a folder or files. They are saved on this device, so they stay after a reload.</p><div class="hdr-add"><label class="btn" for="folder">📁 Folder</label><label class="btn alt" for="files">＋ Files</label></div></div>';
    return;
  }
  const v = vis();
  if (!v.length) {
    list.innerHTML =
      '<div class="empty"><p>No tracks match this search or filter.</p></div>';
    return;
  }
  const fr = document.createDocumentFragment();
  v.forEach((i, n) => {
    const f = songs[i],
      k = keyOf(f),
      r = document.createElement("div");
    r.className = "row" + (i === cur ? " on" : "");
    r.tabIndex = 0;
    r.setAttribute("role", "button");
    const num = document.createElement("span");
    num.className = "n";
    if (i === cur) num.innerHTML = '<i class="eqi"><b></b><b></b><b></b></i>';
    else num.textContent = n + 1;
    const t = document.createElement("span");
    t.className = "t";
    t.textContent = nameOf(f);
    t.title = f.name;
    const tg = document.createElement("span");
    tg.className = "tag" + (isVid(f) ? " vd" : "");
    tg.textContent = isVid(f) ? "MP4" : extOf(f);
    const h = document.createElement("button");
    h.className = "hrt" + (favs.has(k) ? " on" : "");
    h.textContent = favs.has(k) ? "♥" : "♡";
    h.setAttribute("aria-label", "Favorite");
    h.onclick = (e) => {
      e.stopPropagation();
      toggleFav(f);
    };
    const rm = document.createElement("button");
    rm.className = "rm";
    rm.textContent = "✕";
    rm.title = "Remove from library";
    rm.setAttribute("aria-label", "Remove");
    rm.onclick = (e) => {
      e.stopPropagation();
      removeTrack(i);
    };
    r.onclick = () => playTrack(i);
    r.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        playTrack(i);
      }
    };
    r.append(num, t, tg, h, rm);
    fr.append(r);
  });
  list.append(fr);
}
async function load(list, append) {
  const files = [...list].filter(isMedia);
  if (!files.length) return toast("No supported audio or MP4 files found.");
  const curKey = cur >= 0 ? keyOf(songs[cur]) : null;
  if (append && songs.length) {
    const have = new Set(songs.map(keyOf));
    const add = files.filter((f) => !have.has(keyOf(f)));
    if (!add.length) return toast("Already in your library.");
    songs = songs.concat(add);
  } else {
    stopAll(true);
    songs = files;
    hist = [];
    queue = [];
    await dbClear().catch(() => {});
  }
  sortSongs();
  cur = curKey ? songs.findIndex((f) => keyOf(f) === curKey) : -1;
  render();
  try {
    await dbPutMany(files);
    storageOK = true;
    toast(files.length + " file(s) added and saved");
  } catch (err) {
    storageOK = false;
    toast("Couldn't save files: " + ((err && err.name) || "unknown error"));
  }
  updateStorageNote();
}
async function removeTrack(i) {
  const f = songs[i];
  if (i === cur) stopAll(true);
  else if (cur > i) cur--;
  songs.splice(i, 1);
  queue = queue.filter((k) => k !== keyOf(f));
  await dbDel(keyOf(f)).catch(() => {});
  render();
}
async function clearLibrary() {
  if (!songs.length) return;
  if (!confirm("Remove all music from Vibra on this device?")) return;
  stopAll(true);
  songs = [];
  hist = [];
  await dbClear().catch(() => {});
  updateStorageNote();
  render();
  toast("Library cleared");
}
let storageOK = null;
function updateStorageNote() {
  const n = $("#storeNote");
  if (!n) return;
  if (storageOK === false)
    n.textContent = "⚠ Storage blocked: files are lost on refresh";
  else if (storageOK === true && songs.length)
    n.textContent = "💾 Saved on this device";
  else n.textContent = "";
}
function toggleFav(f) {
  const k = keyOf(f);
  favs.has(k) ? favs.delete(k) : favs.add(k);
  store.set("favs", [...favs]);
  render();
  syncFav();
}
function syncFav() {
  const b = $("#fav"),
    on = cur >= 0 && favs.has(keyOf(songs[cur]));
  b.textContent = on ? "♥" : "♡";
  b.classList.toggle("on", on);
}

/* ---------- Playback ---------- */
let queue = [],
  errStreak = 0;
const idxOfKey = (k) => songs.findIndex((f) => keyOf(f) === k);
const posOfCur = () => (cur >= 0 ? queue.indexOf(keyOf(songs[cur])) : -1);
function shuffleKeys(keys, first) {
  const a = keys.filter((k) => k !== first);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return first && keys.includes(first) ? [first, ...a] : a;
}
/* queue = the play order (list order, or shuffled). Stored as file keys so it survives list changes */
function buildQueue(startKey) {
  const base = vis().map((i) => keyOf(songs[i]));
  if (startKey && !base.includes(startKey)) base.unshift(startKey);
  queue = shuf ? shuffleKeys(base, startKey) : base;
}
function syncToggles() {
  const s = $("#shuf");
  s.classList.toggle("on", shuf);
  s.setAttribute("aria-pressed", String(shuf));
  s.title = shuf ? "Shuffle on (S)" : "Shuffle off (S)";
  const r = $("#rep");
  r.classList.toggle("on", rep > 0);
  r.setAttribute("aria-pressed", String(rep > 0));
  r.title = ["Repeat off (R)", "Repeat all (R)", "Repeat one (R)"][rep];
  $("#repBadge").textContent = ["", "ALL", "ONE"][rep];
}
function setCurrent(i, start) {
  const f = songs[i];
  if (!f) return;
  cur = i;
  pendingStart = start || 0;
  A.pause();
  V.pause();
  if (objUrl) URL.revokeObjectURL(objUrl);
  objUrl = URL.createObjectURL(f);
  const vid = isVid(f),
    m = vid ? V : A,
    o = vid ? A : V;
  o.removeAttribute("src");
  o.load();
  m.src = objUrl;
  m.volume = prefs.vol;
  m.playbackRate = +prefs.speed;
  if (pendingStart > 0)
    m.addEventListener(
      "loadedmetadata",
      () => {
        m.currentTime = Math.min(pendingStart, m.duration || pendingStart);
        pendingStart = 0;
      },
      { once: true },
    );
  const kind = vid ? "Video" : "Audio";
  $("#title").textContent = nameOf(f);
  $("#sub").textContent = kind + " · " + extOf(f);
  $("#bTitle").textContent = nameOf(f);
  $("#bSub").textContent = kind;
  $("#thumb").textContent = vid ? "♪" : "♪";
  $("#vt").textContent = nameOf(f);
  if ("mediaSession" in navigator && window.MediaMetadata)
    navigator.mediaSession.metadata = new MediaMetadata({
      title: nameOf(f),
      artist: "Vibra",
    });
  applyVideoUI();
  render();
  syncFav();
  syncPlay();
  updSeek();
  saveState(true);
}
function playKey(key, start = 0) {
  const i = idxOfKey(key);
  if (i < 0) return false;
  init();
  if (ctx && ctx.state === "suspended") ctx.resume();
  setCurrent(i, start);
  curM()
    .play()
    .catch((err) => {
      if (err.name === "NotAllowedError") toast("Tap ▶ to continue");
      else if (err.name !== "AbortError") toast("Couldn't start this file");
    });
  return true;
}
function playTrack(i) {
  const key = keyOf(songs[i]);
  buildQueue(key);
  playKey(key);
  tick(880);
}
/* dir: +1 next, -1 previous. auto: true when a track ended by itself */
function step(dir, auto) {
  if (!queue.length) return;
  if (auto && rep === 2) {
    const p = posOfCur();
    return playKey(queue[p < 0 ? 0 : p]);
  }
  let p = posOfCur();
  if (p < 0) p = 0;
  let n = p + dir;
  if (n >= queue.length || n < 0) {
    if (auto && rep === 0) return stopAll(false);
    n = (n + queue.length) % queue.length;
  }
  playKey(queue[n]);
}
function next(auto) {
  step(1, auto);
}
function stopAll(reset) {
  A.pause();
  V.pause();
  if (reset) {
    A.removeAttribute("src");
    V.removeAttribute("src");
    A.load();
    V.load();
    if (objUrl) {
      URL.revokeObjectURL(objUrl);
      objUrl = null;
    }
    cur = -1;
    store.set("playState", null);
    $("#title").textContent = "Nothing playing";
    $("#sub").textContent = "Pick a track from Library";
    $("#bTitle").textContent = "—";
    $("#bSub").textContent = "Choose a track";
    applyVideoUI();
    render();
    syncFav();
  }
  syncPlay();
}
function applyVideoUI() {
  const vid = cur >= 0 && isVid(songs[cur]);
  vbox.hidden = !vid || listen;
  $("#mode").hidden = !vid;
  $("#modeBtn").textContent = listen ? "🎬 Show video" : "🎧 Listen only";
  $("#modeBtn").classList.toggle("on", listen);
  $("#vlisten").textContent = listen ? "🎬" : "🎧";
  $("#vlisten").title = listen ? "Show video" : "Listen only";
  $("#vidBtn").classList.toggle("on", vid && !listen);
  if (!vbox.hidden) placeBox();
}
function toggleListen() {
  if (cur < 0 || !isVid(songs[cur])) return;
  listen = !listen;
  prefs.listen = listen;
  savePrefs();
  applyVideoUI();
}
function syncPlay() {
  const m = curM(),
    p = m.paused;
  $("#play").textContent = p ? "▶" : "❚❚";
  $("#play").setAttribute("aria-label", p ? "Play" : "Pause");
  document.body.classList.toggle("playing", !p && cur >= 0);
}
function updSeek() {
  const m = curM(),
    d = m.duration;
  if (!seeking) $("#seek").value = d ? (m.currentTime / d) * 1000 : 0;
  $("#cur").textContent = fmt(m.currentTime);
  $("#dur").textContent = fmt(d);
}
function saveState(force) {
  if (cur < 0 || !songs[cur]) return;
  const now = Date.now();
  if (!force && now - lastSave < 2000) return;
  lastSave = now;
  const m = curM();
  store.set("playState", {
    key: keyOf(songs[cur]),
    time: m.readyState > 0 ? m.currentTime : pendingStart,
    playing: !m.paused,
  });
}
[A, V].forEach((m) => {
  m.addEventListener("timeupdate", () => {
    if (m === curM()) {
      updSeek();
      saveState(false);
    }
  });
  m.addEventListener("loadedmetadata", () => {
    if (m === curM()) updSeek();
    if (m === V) placeBox();
  });
  m.addEventListener("playing", () => {
    if (m === curM()) {
      errStreak = 0;
      syncPlay();
    }
  });
  m.addEventListener("play", () => {
    if (m === curM()) {
      syncPlay();
      saveState(true);
    }
  });
  m.addEventListener("pause", () => {
    if (m === curM()) {
      syncPlay();
      saveState(true);
    }
  });
  m.addEventListener("ended", () => {
    if (m === curM()) {
      saveState(true);
      step(1, true);
    }
  });
  m.addEventListener("error", () => {
    if (m !== curM() || !m.getAttribute("src")) return;
    if (++errStreak > Math.max(1, queue.length)) {
      errStreak = 0;
      stopAll(false);
      toast("These files can't be played in your browser.");
      return;
    }
    toast("Can't play this file. Skipping…");
    setTimeout(() => step(1, true), 1200);
  });
});
addEventListener("pagehide", () => saveState(true));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) saveState(true);
});
$("#play").onclick = () => {
  init();
  if (ctx && ctx.state === "suspended") ctx.resume();
  if (cur < 0) {
    const v = vis();
    if (v.length) playTrack(v[0]);
    return;
  }
  const key = keyOf(songs[cur]),
    m = curM();
  if (!m.getAttribute("src")) {
    if (!queue.length) buildQueue(key);
    playKey(key, 0);
    return;
  }
  if (m.paused) m.play().catch(() => toast("Tap ▶ again"));
  else m.pause();
};
$("#seek").addEventListener("input", () => {
  seeking = true;
});
$("#seek").addEventListener("change", (e) => {
  const m = curM();
  if (m.duration) m.currentTime = (e.target.value / 1000) * m.duration;
  seeking = false;
});
$("#vol").addEventListener("input", (e) => {
  prefs.vol = +e.target.value;
  A.volume = V.volume = prefs.vol;
  savePrefs();
});
$("#next").onclick = () => next(false);
$("#prev").onclick = () => {
  if (cur < 0) return;
  const m = curM();
  if (m.currentTime > 3) {
    m.currentTime = 0;
    return;
  }
  step(-1, false);
};
$("#shuf").onclick = () => {
  shuf = !shuf;
  prefs.shuf = shuf;
  savePrefs();
  buildQueue(cur >= 0 ? keyOf(songs[cur]) : null);
  syncToggles();
  toast("Shuffle " + (shuf ? "on" : "off"));
};
$("#rep").onclick = () => {
  rep = (rep + 1) % 3;
  prefs.rep = rep;
  savePrefs();
  syncToggles();
  toast(["Repeat off", "Repeat all", "Repeat one"][rep]);
};
$("#fav").onclick = () => {
  if (cur >= 0) toggleFav(songs[cur]);
};
if ("mediaSession" in navigator) {
  const s = (a, f) => {
    try {
      navigator.mediaSession.setActionHandler(a, f);
    } catch {}
  };
  s("play", () => {
    if (cur >= 0)
      curM()
        .play()
        .catch(() => {});
  });
  s("pause", () => curM().pause());
  s("nexttrack", () => next(false));
  s("previoustrack", () => $("#prev").click());
}

/* ---------- Tabs, filters, search, files, drag & drop ---------- */
function setTab(name, save = true) {
  $$(".tab").forEach((x) => x.classList.toggle("on", x.dataset.tab === name));
  $$(".pane").forEach((p) => p.classList.toggle("on", p.id === "p-" + name));
  if (save) {
    prefs.tab = name;
    savePrefs();
  }
  requestAnimationFrame(sizeViz);
}
$$(".tab").forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));
$("#filters").onclick = (e) => {
  const b = e.target.closest("button[data-f]");
  if (!b) return;
  prefs.filt = b.dataset.f;
  savePrefs();
  $$("#filters .chip").forEach((x) => x.classList.toggle("on", x === b));
  render();
};
$("#q").addEventListener("input", render);
$("#clearLib").onclick = clearLibrary;
$("#folder").onchange = (e) => {
  load(e.target.files, false);
  e.target.value = "";
};
$("#files").onchange = (e) => {
  load(e.target.files, true);
  e.target.value = "";
};
let dc = 0;
addEventListener("dragenter", (e) => {
  e.preventDefault();
  dc++;
  document.body.classList.add("drag");
});
addEventListener("dragleave", () => {
  if (--dc <= 0) {
    dc = 0;
    document.body.classList.remove("drag");
  }
});
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  dc = 0;
  document.body.classList.remove("drag");
  if (e.dataTransfer?.files?.length) load(e.dataTransfer.files, true);
});

/* ---------- Video window ---------- */
$("#modeBtn").onclick = toggleListen;
$("#vlisten").onclick = toggleListen;
$("#vidBtn").onclick = () => {
  if (cur < 0) return toast("Pick a track first");
  if (!isVid(songs[cur]))
    return toast("This is an audio track. Pick an MP4 to watch video.");
  toggleListen();
};
$("#vx").onclick = () => {
  V.pause();
  listen = true;
  prefs.listen = true;
  savePrefs();
  applyVideoUI();
};
function syncMin() {
  const m = vbox.classList.contains("min"),
    b = $("#vmin");
  b.textContent = m ? "▢" : "–";
  b.title = m ? "Maximize" : "Minimize";
  b.setAttribute("aria-label", b.title);
}
$("#vmin").onclick = () => {
  vbox.classList.toggle("min");
  syncMin();
};
$("#vdrag").addEventListener("dblclick", (e) => {
  if (e.target.closest("button")) return;
  vbox.classList.toggle("min");
  syncMin();
});
function placeBox() {
  const b = prefs.vb,
    maxW = Math.max(200, Math.min(900, innerWidth - 16));
  b.w = Math.round(Math.min(Math.max(b.w || 360, 200), maxW));
  vbox.style.width = b.w + "px";
  if (b.x == null) {
    b.x = innerWidth - b.w - 16;
    b.y = innerHeight - b.w * 0.5625 - 170;
  }
  const H = vbox.offsetHeight || 0;
  b.x = Math.min(Math.max(8, b.x), Math.max(8, innerWidth - b.w - 8));
  b.y = Math.min(Math.max(8, b.y), Math.max(8, innerHeight - H - 100));
  vbox.style.left = b.x + "px";
  vbox.style.top = b.y + "px";
  $("#vsz").value = b.w;
}
let drag = null;
const vdrag = $("#vdrag");
vdrag.onpointerdown = (e) => {
  if (e.target.closest("button")) return;
  drag = { x: e.clientX - prefs.vb.x, y: e.clientY - prefs.vb.y };
  vdrag.setPointerCapture(e.pointerId);
};
vdrag.onpointermove = (e) => {
  if (!drag) return;
  prefs.vb.x = e.clientX - drag.x;
  prefs.vb.y = e.clientY - drag.y;
  placeBox();
};
vdrag.onpointerup = vdrag.onpointercancel = () => {
  if (drag) {
    drag = null;
    savePrefs();
  }
};
const grip = $("#grip");
let rz = null;
grip.onpointerdown = (e) => {
  rz = { x: e.clientX, w: prefs.vb.w };
  grip.setPointerCapture(e.pointerId);
  e.stopPropagation();
};
grip.onpointermove = (e) => {
  if (!rz) return;
  prefs.vb.w = rz.w + (e.clientX - rz.x);
  placeBox();
};
grip.onpointerup = grip.onpointercancel = () => {
  if (rz) {
    rz = null;
    savePrefs();
  }
};
$("#vsz").addEventListener("input", (e) => {
  prefs.vb.w = +e.target.value;
  placeBox();
});
$("#vsz").addEventListener("change", savePrefs);
addEventListener("resize", () => {
  if (!vbox.hidden) placeBox();
});

/* ---------- Sound and effects panes ---------- */
function chipGroup(sel, opts, current, onPick) {
  const c = $(sel);
  c.innerHTML = "";
  opts.forEach(([v, l]) => {
    const b = document.createElement("button");
    b.className = "chip" + (v === current ? " on" : "");
    b.textContent = l;
    b.onclick = () => {
      $$(sel + " .chip").forEach((x) => x.classList.toggle("on", x === b));
      onPick(v);
    };
    c.append(b);
  });
}
chipGroup("#themes", THEMES, prefs.theme, (v) => {
  prefs.theme = v;
  document.body.dataset.theme = v;
  readPal();
  savePrefs();
});
chipGroup("#vizs", VIZS, prefs.viz, (v) => {
  prefs.viz = v;
  savePrefs();
});
$("#uiSnd").onchange = (e) => {
  prefs.ui = e.target.checked;
  savePrefs();
  if (prefs.ui) tick(700);
};
$("#speed").onchange = (e) => {
  prefs.speed = e.target.value;
  savePrefs();
  A.playbackRate = V.playbackRate = +e.target.value;
};
$("#resetSnd").onclick = () => {
  eqIn.forEach((r) => (r.value = 0));
  ["#bass", "#rev", "#wid"].forEach((s) => ($(s).value = 0));
  $("#lev").checked = false;
  prefs.preset = "Flat";
  markPreset("Flat");
  syncUI();
  toast("Sound reset");
};
$("#sleep").onchange = (e) => {
  clearTimeout(sleepT);
  const m = +e.target.value;
  $("#sleepStatus").textContent = m ? "Stops in " + m + " min" : "Timer off";
  if (m)
    sleepT = setTimeout(() => {
      A.pause();
      V.pause();
      e.target.value = "0";
      $("#sleepStatus").textContent = "Timer off";
      toast("Sleep timer: paused");
    }, m * 6e4);
};

/* ---------- Keyboard ---------- */
document.addEventListener("keydown", (e) => {
  if (
    /INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY/.test(e.target.tagName) ||
    e.ctrlKey ||
    e.metaKey
  )
    return;
  if (e.code === "Space" && cur >= 0) {
    e.preventDefault();
    $("#play").click();
  } else if (e.code === "KeyN") next(false);
  else if (e.code === "KeyP") $("#prev").click();
  else if (e.code === "KeyL") $("#fav").click();
  else if (e.code === "KeyS") $("#shuf").click();
  else if (e.code === "KeyR") $("#rep").click();
  else if (e.code === "KeyV") $("#vidBtn").click();
  else if (e.code === "KeyM") {
    A.muted = V.muted = !A.muted;
    toast(A.muted ? "Muted" : "Sound on");
  }
});

/* ---------- Boot: restore prefs, library and last position ---------- */
function applyPrefsToUI() {
  shuf = !!prefs.shuf;
  rep = (prefs.rep | 0) % 3;
  eqIn.forEach((r, i) => (r.value = (prefs.eq && prefs.eq[i]) ?? 0));
  $("#bass").value = prefs.bass;
  $("#rev").value = prefs.rev;
  $("#wid").value = prefs.wid;
  $("#lev").checked = !!prefs.lev;
  $("#speed").value = prefs.speed;
  $("#uiSnd").checked = !!prefs.ui;
  $("#vol").value = prefs.vol;
  A.volume = V.volume = prefs.vol;
  markPreset(prefs.preset);
  $$("#filters .chip").forEach((x) =>
    x.classList.toggle("on", x.dataset.f === prefs.filt),
  );
  document.body.dataset.theme = prefs.theme;
  readPal();
}
async function boot() {
  applyPrefsToUI();
  syncToggles();
  setTab(prefs.tab, false);
  render();
  syncPlay();
  placeBox();
  try {
    const rows = await dbAll();
    storageOK = true;
    songs = (rows || [])
      .map((r) => r.file)
      .filter((f) => f && typeof f.size === "number");
    if (songs.length) {
      sortSongs();
      const st = store.get("playState", null);
      const i = st ? songs.findIndex((f) => keyOf(f) === st.key) : -1;
      if (i >= 0) {
        buildQueue(st.key);
        setCurrent(i, st.time || 0);
        toast(
          st.playing
            ? "Welcome back. Tap ▶ to continue."
            : "Welcome back. Resumed where you left off.",
        );
      }
      render();
    }
  } catch (err) {
    storageOK = false;
    updateStorageNote();
    toast(
      "Saved library can't be opened: " +
        ((err && err.name) || "unknown error"),
    );
  }
  updateStorageNote();
}
boot();
