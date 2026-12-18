'use strict';
/* iPhone Lab - vanilla JS diagnostics. No test result is ever set automatically to PASS:
   PASS/FAIL come from the user's own judgement; NOT SUPPORTED comes only from feature detection. */

const $ = (sel, root = document) => root.querySelector(sel);
const html = (str) => { const t = document.createElement('template'); t.innerHTML = str.trim(); return t.content.firstChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- Result store (localStorage, guarded: Safari private mode can throw) ---------- */
const KEY = 'iphonelab.results.v1';
let results = {};
try { results = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { results = {}; }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(results)); } catch (e) { /* storage blocked */ } };
const statusOf = (id) => (results[id] && results[id].status) || 'NOT TESTED';
const setResult = (id, status, note = '') => { results[id] = { status, note, at: new Date().toISOString() }; persist(); };
const badge = (s) => `<span class="badge ${s.replace(/\s/g, '').toLowerCase()}">${s}</span>`;

/* PASS / FAIL buttons shown under each test; the user judges what they saw or heard. */
function verdictBar(root, id) {
  const bar = html(`<div class="card"><h2>Your verdict</h2><div class="vrow">
    <button class="btn ok" data-v="PASS">Mark PASS</button><button class="btn bad" data-v="FAIL">Mark FAIL</button></div>
    <p class="hint">Current: <span class="cur"></span></p></div>`);
  const refresh = () => { $('.cur', bar).innerHTML = badge(statusOf(id)); };
  bar.addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) { setResult(id, v); refresh(); } });
  refresh(); root.append(bar);
}
function unsupported(root, id, why) {
  setResult(id, 'NOT SUPPORTED', why);
  root.append(html(`<div class="card warn"><h2>Not supported here</h2><p>${esc(why)}</p>
    <p class="hint">This is a browser limitation, not evidence of a hardware fault.</p></div>`));
}
const note = (root) => { const p = html('<p class="hint" role="status"></p>'); root.append(p); return (t) => { p.textContent = t; }; };
/* Permission errors are reported as browser/permission issues, never as hardware failure. */
const permMsg = (e) => (e && (e.name === 'NotAllowedError' || e.code === 1))
  ? 'Permission denied. Allow access in Settings > Safari (or the app), then reload. This is not a hardware failure.'
  : `Could not start: ${e && (e.message || e.name)}`;

/* ---------- Modules ---------- */
const MODULES = [
  { id: 'camera', icon: '📷', title: 'Camera Lab', desc: 'Front/rear preview and photo capture', mount(root) {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return unsupported(root, 'camera', 'getUserMedia is unavailable (needs HTTPS and a supporting browser).');
    const card = html(`<div class="card"><video class="media" playsinline muted autoplay></video><canvas hidden></canvas>
      <div class="vrow"><button class="btn pri" id="go">Start camera</button><button class="btn" id="flip" disabled>Switch</button><button class="btn" id="snap" disabled>Capture</button></div>
      <div class="shots"></div></div>`);
    root.append(card); const say = note(card); const video = $('video', card), canvas = $('canvas', card);
    let stream = null, facing = 'environment';
    const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; };
    async function start() {
      stop();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false });
        video.srcObject = stream; await video.play().catch(() => {});
        const s = stream.getVideoTracks()[0].getSettings();
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length;
        say(`Streaming ${s.width || '?'}×${s.height || '?'} · ${facing === 'user' ? 'front' : 'rear'} requested · ${cams} camera(s) listed`);
        $('#flip', card).disabled = false; $('#snap', card).disabled = false;
      } catch (e) { say(permMsg(e)); }
    }
    $('#go', card).onclick = start;
    $('#flip', card).onclick = () => { facing = facing === 'user' ? 'environment' : 'user'; start(); };
    $('#snap', card).onclick = () => {
      if (!video.videoWidth) return say('No video frame yet.');
      canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext('2d').drawImage(video, 0, 0);
      canvas.toBlob(async (blob) => {
        if (!blob) return say('Capture failed.');
        const file = new File([blob], `iphonelab-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const url = URL.createObjectURL(blob); const img = new Image(); img.src = url; $('.shots', card).prepend(img);
        // Saving: iOS offers "Save Image" via the share sheet; otherwise fall back to a download link.
        img.onclick = async () => {
          if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { /* cancelled */ } }
          else { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); }
        };
        say('Photo captured. Tap a thumbnail to save or share it.');
      }, 'image/jpeg', 0.92);
    };
    verdictBar(root, 'camera'); return stop;
  } },

  { id: 'gps', icon: '📍', title: 'GPS Lab', desc: 'Live position, accuracy, altitude, speed', mount(root) {
    if (!('geolocation' in navigator)) return unsupported(root, 'gps', 'Geolocation API unavailable.');
    const card = html(`<div class="card"><button class="btn pri" id="go">Start live location</button>
      <dl class="kv" style="margin-top:14px"><dt>Latitude</dt><dd id="lat">-</dd><dt>Longitude</dt><dd id="lon">-</dd><dt>Accuracy</dt><dd id="acc">-</dd>
      <dt>Altitude</dt><dd id="alt">-</dd><dt>Speed</dt><dd id="spd">-</dd><dt>Updates</dt><dd id="n">0</dd></dl>
      <div class="vrow"><button class="btn" id="copy" disabled>Copy coordinates</button></div></div>`);
    root.append(card); const say = note(card); let id = null, n = 0, last = null;
    const f = (v, u, d = 1) => (v == null || Number.isNaN(v) ? 'n/a' : v.toFixed(d) + u);
    $('#go', card).onclick = () => {
      if (id != null) navigator.geolocation.clearWatch(id);
      say('Waiting for a fix…');
      id = navigator.geolocation.watchPosition((p) => {
        last = p.coords; n++; const c = p.coords;
        $('#lat', card).textContent = c.latitude.toFixed(6); $('#lon', card).textContent = c.longitude.toFixed(6);
        $('#acc', card).textContent = f(c.accuracy, ' m', 0); $('#alt', card).textContent = f(c.altitude, ' m');
        $('#spd', card).textContent = f(c.speed, ' m/s'); $('#n', card).textContent = n; $('#copy', card).disabled = false; say('Live updates active.');
      }, (e) => say(e.code === 1 ? permMsg(e) : `Location error: ${e.message}`), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    };
    $('#copy', card).onclick = async () => {
      const txt = `${last.latitude}, ${last.longitude}`;
      try { await navigator.clipboard.writeText(txt); say('Copied: ' + txt); } catch (e) { say('Clipboard blocked. Coordinates: ' + txt); }
    };
    verdictBar(root, 'gps'); return () => { if (id != null) navigator.geolocation.clearWatch(id); };
  } },

  { id: 'compass', icon: '🧭', title: 'Compass Lab', desc: 'Heading from device orientation', mount(root) {
    if (!('DeviceOrientationEvent' in window)) return unsupported(root, 'compass', 'DeviceOrientationEvent unavailable.');
    const card = html(`<div class="card"><button class="btn pri" id="go">Enable compass</button><div class="dial"><b id="needle"></b><span id="deg">-</span></div></div>`);
    root.append(card); const say = note(card); let got = false;
    // iOS provides webkitCompassHeading (relative to magnetic north); other engines expose absolute alpha.
    const onOri = (e) => {
      const h = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : (e.absolute && e.alpha != null ? (360 - e.alpha) % 360 : null);
      if (h == null) return; got = true;
      $('#deg', card).textContent = Math.round(h) + '°'; $('#needle', card).style.transform = `rotate(${-h}deg)`;
    };
    $('#go', card).onclick = async () => {
      try {
        if (typeof DeviceOrientationEvent.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return say('Motion & orientation permission denied.');
        window.addEventListener('deviceorientation', onOri);
        setTimeout(() => { if (!got) say('No heading data received. Move the phone in a figure-8; the browser may not expose a compass heading.'); }, 2500);
        say('Rotate the phone and compare with a known direction.');
      } catch (e) { say(permMsg(e)); }
    };
    verdictBar(root, 'compass'); return () => window.removeEventListener('deviceorientation', onOri);
  } },

  { id: 'mic', icon: '🎙️', title: 'Microphone Lab', desc: 'Record and play back audio', mount(root) {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) || !window.MediaRecorder) return unsupported(root, 'mic', 'getUserMedia or MediaRecorder unavailable.');
    const card = html(`<div class="card"><div class="big" id="st">Idle</div><div class="vrow"><button class="btn pri" id="rec">Record</button><button class="btn" id="stop" disabled>Stop</button></div><audio controls style="width:100%;margin-top:12px" hidden></audio></div>`);
    root.append(card); const say = note(card); const audio = $('audio', card);
    let stream = null, rec = null, chunks = [];
    $('#rec', card).onclick = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
        rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined); chunks = [];
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.onstop = () => { audio.src = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })); audio.hidden = false; $('#st', card).textContent = 'Recorded'; say(`Format: ${rec.mimeType || 'default'} · ${chunks.reduce((a, c) => a + c.size, 0)} bytes. Press play.`); };
        rec.start(); $('#st', card).textContent = '● Recording'; $('#rec', card).disabled = true; $('#stop', card).disabled = false;
      } catch (e) { say(permMsg(e)); }
    };
    $('#stop', card).onclick = () => { if (rec && rec.state !== 'inactive') rec.stop(); if (stream) stream.getTracks().forEach((t) => t.stop()); $('#rec', card).disabled = false; $('#stop', card).disabled = true; };
    verdictBar(root, 'mic'); return () => { if (stream) stream.getTracks().forEach((t) => t.stop()); };
  } },

  { id: 'speaker', icon: '🔊', title: 'Speaker Lab', desc: 'Test tones with volume and frequency', mount(root) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return unsupported(root, 'speaker', 'Web Audio API unavailable.');
    const card = html(`<div class="card"><div class="big"><span id="hz">440</span> Hz</div>
      <input type="range" id="freq" min="20" max="8000" value="440" aria-label="Frequency">
      <p class="hint">Volume</p><input type="range" id="vol" min="0" max="100" value="30" aria-label="Volume">
      <div class="vrow"><button class="btn pri" id="play">Play tone</button><button class="btn" id="sweep">Sweep 100 Hz-8 kHz</button></div>
      <p class="hint">Web Audio follows the ringer switch on iPhone: if silent, flip the side switch to ring.</p></div>`);
    root.append(card); const say = note(card); let ctx = null, osc = null, gain = null;
    const stopTone = () => { if (osc) { try { osc.stop(); } catch (e) {} osc.disconnect(); osc = null; } $('#play', card).textContent = 'Play tone'; };
    const begin = () => { ctx = ctx || new AC(); if (ctx.state === 'suspended') ctx.resume(); stopTone();
      osc = ctx.createOscillator(); gain = ctx.createGain(); osc.frequency.value = +$('#freq', card).value; gain.gain.value = $('#vol', card).value / 100;
      osc.connect(gain).connect(ctx.destination); osc.start(); return osc; };
    $('#play', card).onclick = () => { if (osc) return stopTone(); begin(); $('#play', card).textContent = 'Stop'; };
    $('#sweep', card).onclick = () => { const o = begin(); o.frequency.setValueAtTime(100, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(8000, ctx.currentTime + 5); o.stop(ctx.currentTime + 5); say('Sweeping for 5 seconds.'); };
    $('#freq', card).oninput = (e) => { $('#hz', card).textContent = e.target.value; if (osc) osc.frequency.value = +e.target.value; };
    $('#vol', card).oninput = (e) => { if (gain) gain.gain.value = e.target.value / 100; };
    verdictBar(root, 'speaker'); return () => { stopTone(); if (ctx) ctx.close(); };
  } },

  { id: 'motion', icon: '🌀', title: 'Motion Sensor Lab', desc: 'Accelerometer and gyroscope values', mount(root) {
    if (!('DeviceMotionEvent' in window)) return unsupported(root, 'motion', 'DeviceMotionEvent unavailable.');
    const card = html(`<div class="card"><button class="btn pri" id="go">Enable sensors</button>
      <dl class="kv" style="margin-top:14px"><dt>Accel (g incl.) x</dt><dd id="ax">-</dd><dt>y</dt><dd id="ay">-</dd><dt>z</dt><dd id="az">-</dd>
      <dt>Rotation α (°/s)</dt><dd id="ra">-</dd><dt>β</dt><dd id="rb">-</dd><dt>γ</dt><dd id="rg">-</dd></dl></div>`);
    root.append(card); const say = note(card); let got = false;
    const fx = (v) => (v == null ? 'n/a' : v.toFixed(2));
    const onMotion = (e) => { got = true; const a = e.accelerationIncludingGravity || {}, r = e.rotationRate || {};
      $('#ax', card).textContent = fx(a.x); $('#ay', card).textContent = fx(a.y); $('#az', card).textContent = fx(a.z);
      $('#ra', card).textContent = fx(r.alpha); $('#rb', card).textContent = fx(r.beta); $('#rg', card).textContent = fx(r.gamma); };
    $('#go', card).onclick = async () => {
      try {
        if (typeof DeviceMotionEvent.requestPermission === 'function' && (await DeviceMotionEvent.requestPermission()) !== 'granted') return say('Motion permission denied.');
        window.addEventListener('devicemotion', onMotion);
        setTimeout(() => { if (!got) say('No motion events arrived. Check Settings > Safari > Motion & Orientation Access.'); }, 2000);
        say('Tilt, shake and rotate the phone; values should change.');
      } catch (e) { say(permMsg(e)); }
    };
    verdictBar(root, 'motion'); return () => window.removeEventListener('devicemotion', onMotion);
  } },

  { id: 'touch', icon: '👆', title: 'Touchscreen Lab', desc: 'Touch grid and multi-touch tracking', mount(root) {
    const card = html(`<div class="card"><div class="big"><span id="now">0</span> now · max <span id="max">0</span></div><p class="hint" id="cov">0 / 40 cells touched</p><div class="grid"></div>
      <div class="vrow"><button class="btn" id="clr">Clear grid</button></div></div>`);
    root.append(card); const grid = $('.grid', card); for (let i = 0; i < 40; i++) grid.append(document.createElement('i'));
    const cells = [...grid.children], active = new Set(); let max = 0;
    const paint = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); if (el && el.parentNode === grid) el.classList.add('hit'); $('#cov', card).textContent = `${cells.filter((c) => c.classList.contains('hit')).length} / 40 cells touched`; };
    grid.addEventListener('pointerdown', (e) => { e.preventDefault(); active.add(e.pointerId); max = Math.max(max, active.size); $('#now', card).textContent = active.size; $('#max', card).textContent = max; paint(e); });
    grid.addEventListener('pointermove', (e) => { if (active.has(e.pointerId)) paint(e); });
    const up = (e) => { active.delete(e.pointerId); $('#now', card).textContent = active.size; };
    grid.addEventListener('pointerup', up); grid.addEventListener('pointercancel', up);
    $('#clr', card).onclick = () => { cells.forEach((c) => c.classList.remove('hit')); $('#cov', card).textContent = '0 / 40 cells touched'; };
    root.append(html('<p class="hint">Cover every cell, including corners and edges, and try up to 5 fingers at once. A cell that never lights up deserves a closer look.</p>'));
    verdictBar(root, 'touch');
  } },

  { id: 'display', icon: '🖥️', title: 'Display Lab', desc: 'Full-screen colour fields', mount(root) {
    const colors = [['#000', 'Black: look for glowing pixels or uneven backlight', '#fff'], ['#fff', 'White: look for dark or yellowish spots', '#000'], ['#f00', 'Red', '#fff'], ['#0f0', 'Green', '#000'], ['#00f', 'Blue', '#fff']];
    const card = html(`<div class="card"><h2>Colour fields</h2><p class="hint">Tap the screen to step through 5 colours. This app cannot detect dead pixels automatically; you must inspect the panel yourself.</p>
      <div class="vrow"><button class="btn pri" id="go">Start full-screen test</button></div></div>`);
    root.append(card); let layer = null;
    const close = () => { if (layer) layer.remove(); layer = null; };
    $('#go', card).onclick = () => { let i = 0; layer = html('<div class="full"></div>'); document.body.append(layer);
      const show = () => { layer.style.background = colors[i][0]; layer.style.color = colors[i][2]; layer.textContent = `${colors[i][1]} (${i + 1}/5) · tap to continue`; };
      layer.onclick = () => { i++; if (i >= colors.length) return close(); show(); }; show(); };
    root.append(html(`<div class="card"><h2>Observation guide</h2><p class="hint">Raise brightness to maximum and compare edges and corners. Look for stuck bright dots on black, dark dots on white, tint changes between areas, flicker, and burn-in ghosts on grey. Repeat after the phone has warmed up.</p></div>`));
    verdictBar(root, 'display'); return close;
  } },

  { id: 'network', icon: '📶', title: 'Network Lab', desc: 'Online state, connection type, latency', mount(root) {
    const card = html(`<div class="card"><dl class="kv"><dt>Status</dt><dd id="on"></dd><dt>Connection type</dt><dd id="type"></dd><dt>Downlink</dt><dd id="dl"></dd><dt>Latency (median)</dt><dd id="lat">-</dd></dl>
      <div class="vrow"><button class="btn pri" id="ping">Measure latency</button></div></div>`);
    root.append(card); const say = note(card);
    const c = navigator.connection;
    const draw = () => { $('#on', card).textContent = navigator.onLine ? 'Online' : 'Offline'; $('#type', card).textContent = c ? (c.effectiveType || 'n/a') : 'Not exposed by this browser';
      $('#dl', card).textContent = c && c.downlink ? c.downlink + ' Mbps' : 'Not exposed by this browser'; };
    draw(); window.addEventListener('online', draw); window.addEventListener('offline', draw);
    // Latency: time 5 same-origin no-store requests. This measures the path to the host, not mobile signal quality.
    $('#ping', card).onclick = async () => {
      const t = []; say('Measuring…');
      for (let i = 0; i < 5; i++) { const s = performance.now(); try { await fetch(`manifest.json?probe=${Date.now()}${i}`, { cache: 'no-store' }); t.push(performance.now() - s); } catch (e) { return say('Request failed: device appears offline.'); } }
      t.sort((a, b) => a - b); $('#lat', card).textContent = Math.round(t[2]) + ' ms'; say(`Samples: ${t.map((x) => Math.round(x)).join(', ')} ms`);
    };
    verdictBar(root, 'network'); return () => { window.removeEventListener('online', draw); window.removeEventListener('offline', draw); };
  } },

  { id: 'storage', icon: '💾', title: 'Storage Lab', desc: 'Browser storage quota and usage', async mount(root) {
    if (!(navigator.storage && navigator.storage.estimate)) return unsupported(root, 'storage', 'Storage API estimate() unavailable.');
    const card = html(`<div class="card"><div class="bar"><i id="b"></i></div><dl class="kv"><dt>Used</dt><dd id="u">-</dd><dt>Quota</dt><dd id="q">-</dd><dt>Persistent</dt><dd id="p">-</dd></dl></div>`);
    root.append(card); const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
    try { const e = await navigator.storage.estimate(); $('#u', card).textContent = mb(e.usage || 0); $('#q', card).textContent = mb(e.quota || 0);
      $('#b', card).style.width = Math.max(1, ((e.usage || 0) / (e.quota || 1)) * 100) + '%';
      $('#p', card).textContent = navigator.storage.persisted ? ((await navigator.storage.persisted()) ? 'Yes' : 'No') : 'n/a'; } catch (e) { note(card)('Estimate failed: ' + e.message); }
    root.append(html('<p class="hint">The quota is a browser allowance, not your phone\'s free space.</p>'));
    verdictBar(root, 'storage');
  } }
];
const byId = Object.fromEntries(MODULES.map((m) => [m.id, m]));

/* ---------- Device info and API support (feature detection only) ---------- */
function deviceInfo() {
  const ua = navigator.userAgent, m = ua.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))?/), v = ua.match(/Version\/([\d.]+)/);
  return [
    ['Platform', /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : navigator.platform || 'n/a'],
    ['iOS version', m ? `${m[1]}.${m[2]}${m[3] ? '.' + m[3] : ''} (from UA)` : 'Not detectable'],
    ['Safari version', v ? v[1] : 'n/a'],
    ['Screen', `${screen.width}×${screen.height} @${devicePixelRatio}x`],
    ['Viewport', `${innerWidth}×${innerHeight}`],
    ['Language', navigator.language], ['CPU threads', navigator.hardwareConcurrency || 'n/a'],
    ['Max touch points', navigator.maxTouchPoints], ['Secure context', window.isSecureContext ? 'Yes' : 'No'],
    ['Installed (standalone)', (navigator.standalone || matchMedia('(display-mode: standalone)').matches) ? 'Yes' : 'No']
  ];
}
function apiSupport() {
  return [['Camera/Mic', !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)], ['Geolocation', 'geolocation' in navigator], ['Orientation', 'DeviceOrientationEvent' in window],
    ['Motion', 'DeviceMotionEvent' in window], ['MediaRecorder', !!window.MediaRecorder], ['Web Audio', !!(window.AudioContext || window.webkitAudioContext)], ['Storage API', !!(navigator.storage && navigator.storage.estimate)],
    ['Network Info', !!navigator.connection], ['Vibration', !!navigator.vibrate], ['Battery', !!navigator.getBattery], ['Web Bluetooth', !!navigator.bluetooth], ['Service Worker', 'serviceWorker' in navigator]];
}
const progress = () => { const done = MODULES.filter((m) => statusOf(m.id) !== 'NOT TESTED').length; return { done, total: MODULES.length }; };

/* ---------- Pages ---------- */
function pageHome(root) {
  const p = progress();
  root.append(html(`<div class="card"><h2>Testing progress</h2><div class="big">${p.done} / ${p.total}</div><div class="bar"><i style="width:${(p.done / p.total) * 100}%"></i></div>
    <div class="vrow"><a class="btn pri" style="text-align:center;line-height:48px;text-decoration:none" href="#/tests">Open tests</a></div></div>`));
  root.append(html(`<div class="card"><h2>Device &amp; browser</h2><dl class="kv">${deviceInfo().map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <p class="hint">Versions come from the user agent and are informational. Features below use real detection.</p></div>`));
  root.append(html(`<div class="card"><h2>API support</h2><dl class="kv">${apiSupport().map(([k, ok]) => `<dt>${k}</dt><dd>${badge(ok ? 'PASS' : 'NOT SUPPORTED')}</dd>`).join('')}</dl>
    <p class="hint">PASS here only means the API exists, not that the hardware works.</p></div>`));
}
function pageTests(root) {
  MODULES.forEach((m) => root.append(html(`<a class="item" href="#/${m.id}"><span class="ic">${m.icon}</span><span class="tx"><b>${m.title}</b><small>${m.desc}</small></span>${badge(statusOf(m.id))}</a>`)));
}
function pageReport(root) {
  const rows = MODULES.map((m) => ({ id: m.id, name: m.title, status: statusOf(m.id), note: (results[m.id] && results[m.id].note) || '', at: (results[m.id] && results[m.id].at) || null }));
  const count = (s) => rows.filter((r) => r.status === s).length;
  root.append(html(`<div class="card"><h2>Summary</h2><table>${['PASS', 'FAIL', 'NOT SUPPORTED', 'NOT TESTED'].map((s) => `<tr><td>${s}</td><td>${count(s)}</td></tr>`).join('')}</table></div>`));
  root.append(html(`<div class="card"><h2>Results</h2><table>${rows.map((r) => `<tr><td>${r.name}</td><td>${badge(r.status)}</td></tr>`).join('')}</table></div>`));
  const act = html(`<div class="card"><div class="vrow"><button class="btn pri" id="exp">Export JSON</button><button class="btn bad" id="reset">Reset results</button></div></div>`);
  root.append(act); const say = note(act);
  $('#exp', act).onclick = () => {
    const report = { app: 'iPhone Lab', generatedAt: new Date().toISOString(), device: Object.fromEntries(deviceInfo()), apiSupport: Object.fromEntries(apiSupport()), results: rows };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `iphone-lab-report-${Date.now()}.json`; a.click(); say('Report exported.');
  };
  $('#reset', act).onclick = () => { if (confirm('Clear all saved results?')) { results = {}; persist(); render(); } };
}

/* ---------- Router (hash-based so it works on any GitHub Pages sub-path) ---------- */
let cleanup = null;
function render() {
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) {} } cleanup = null;
  const route = location.hash.replace(/^#\//, '') || 'home', view = $('#view'); view.innerHTML = '';
  const mod = byId[route]; let tab = route;
  if (mod) { tab = 'tests'; $('#title').textContent = mod.title; view.append(html('<a class="hint" href="#/tests" style="display:block;padding:10px 0;color:var(--acc);text-decoration:none">‹ All tests</a>')); }
  else { $('#title').textContent = { home: 'iPhone Lab', tests: 'Tests', report: 'Test Report' }[route] || 'iPhone Lab'; }
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  try {
    if (mod) { const r = mod.mount(view); if (r && typeof r.then === 'function') r.then((f) => { cleanup = f; }); else cleanup = r; }
    else if (route === 'tests') pageTests(view); else if (route === 'report') pageReport(view); else pageHome(view);
  } catch (e) { view.append(html(`<div class="card warn"><h2>Something went wrong</h2><p>${esc(e.message)}</p></div>`)); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);
render();

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
