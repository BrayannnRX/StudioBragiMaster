const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
  document.documentElement.innerHTML = '';
  throw new Error('blocked');
}

// O endereço público permanece pesquisável no build para conferência da implantação.
// javascript-obfuscator:disable
const LOG_URL = 'https://script.google.com/macros/s/AKfycbz9rjeSLAZ02RbIDbfMfB1uJbJYCStdbctt4vJtiBsbKVT8vLiVK7T320gtepueZhbqOQ/exec';
// javascript-obfuscator:enable
function registrar(acao) {
  if (!LOG_URL.startsWith('https://')) return;
  const u = JSON.parse(localStorage.getItem('bragi_user') || '{}');
  fetch(LOG_URL, {
    method: 'POST', mode: 'no-cors', keepalive: true,
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ nome: u.nome, email: u.email, acao, sessao: u.codigo })
  }).catch(() => {});
}

function decodificarJWT(token) {
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(payload), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function gerarCodigoCurto() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function marcaDagua(texto) {
  const t = String(texto).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='380' height='190'>` +
    `<text x='10' y='130' transform='rotate(-25 10 130)' font-family='monospace' ` +
    `font-size='13' fill='rgba(255,255,255,0.05)'>${t}</text></svg>`;
  const css = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;' +
    `background-image:url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  let el;
  const montar = () => { el = document.createElement('div'); el.style.cssText = css; document.body.appendChild(el); };
  const ok = () => { const s = getComputedStyle(el); return el.isConnected && s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0; };
  const guardar = () => { if (!ok()) { el.remove(); montar(); } };
  montar();
  new MutationObserver(guardar).observe(document.body, { childList: true });
  setInterval(guardar, 1500);
}

const painelLogin = document.getElementById('bragi-login');
const aplicativo = document.getElementById('bragi-master');
let sessaoAtiva = null;

function lerUsuario() {
  try {
    const u = JSON.parse(localStorage.getItem('bragi_user'));
    if (u && typeof u.nome === 'string' && u.nome.trim() &&
        typeof u.email === 'string' && u.email.trim() && /^[0-9A-Z]{1,6}$/.test(u.codigo)) return u;
  } catch (_) {}
  return null;
}

function liberarMaster(usuario) {
  if (sessaoAtiva) return;
  sessaoAtiva = usuario;
  painelLogin.hidden = true;
  aplicativo.hidden = false;
  aplicativo.inert = false;
  iniciarMaster();
}

function aoLogarComGoogle(resposta) {
  if (sessaoAtiva) return;
  try {
    const dados = decodificarJWT(resposta.credential);
    if (typeof dados.name !== 'string' || !dados.name.trim() ||
        typeof dados.email !== 'string' || !dados.email.trim()) throw new Error();
    const usuario = {
      nome: dados.name,
      email: dados.email,
      codigo: gerarCodigoCurto()
    };
    localStorage.setItem('bragi_user', JSON.stringify(usuario));
    marcaDagua(`${usuario.nome} · ${usuario.codigo}`);
    registrar('login');
    liberarMaster(usuario);
  } catch (_) {
    document.getElementById('bragi-login-status').textContent =
      'Não foi possível abrir a sessão. Permita o armazenamento local e tente entrar novamente.';
  }
}
window.aoLogarComGoogle = aoLogarComGoogle;
window.addEventListener('storage', e => {
  if (e.key === 'bragi_user' || e.key === null) location.reload();
});

const usuarioSalvo = lerUsuario();
if (usuarioSalvo) {
  marcaDagua(`${usuarioSalvo.nome} · ${usuarioSalvo.codigo}`);
  liberarMaster(usuarioSalvo);
}


function iniciarMaster() {
    if (!(window.AudioContext || window.webkitAudioContext) ||
        !(window.OfflineAudioContext || window.webkitOfflineAudioContext)) {
        const aviso = 'Este navegador não disponibiliza o motor Web Audio necessário. Abra o Master em um navegador com suporte a processamento de áudio.';
        document.getElementById('fileInfo').textContent = aviso;
        document.getElementById('status').textContent = aviso;
        document.querySelectorAll('#bragi-master button, #bragi-master input, #bragi-master select')
            .forEach(controle => { controle.disabled = true; });
        return;
    }
    const $ = id => document.getElementById(id);
    const setText = (id, txt) => { const el = $(id); if (el)
        el.textContent = txt; };
    const setHtml = (id, html) => { const el = $(id); if (el)
        el.innerHTML = html; };
    const setDisabled = (id, val) => { const el = $(id); if (el)
        el.disabled = val; };
    let ctx = null, buffer = null, source = null, nodes = null, playing = false, bypass = false, eqBypass = false, deltaMode = false, gainMatchMode = true, outUrl = null, rawTakeUrl = null, analysis = null;
    let playbackStartTime = 0, playbackOffsetSec = 0, activePlayBuffer = null;
    const grHistoryBuf = new Float32Array(120);
    let grPeakHold = 0;
    let vizMode = "vintage", scopeRafId = null, wsolaDebounceTimer = null;
    const peakHold = { beforeScope: new Float32Array(64), afterScope: new Float32Array(64) };
    const meterState = {
        beforeScope: { vu: 0, ppmL: -60, ppmR: -60, holdL: -60, holdR: -60, lufsMom: -45, lufsShort: -45, wfCanvas: null },
        afterScope: { vu: 0, ppmL: -60, ppmR: -60, holdL: -60, holdR: -60, lufsMom: -45, lufsShort: -45, wfCanvas: null }
    };
    const db = x => 20 * Math.log10(Math.max(x, 1e-9)), fmt = x => Number.isFinite(x) ? x.toFixed(1) : "—", tm = s => Math.floor(Math.max(0, s) / 60) + ":" + String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0");
    const sliders = [
        ["thresh", " dB", " dB"],
        ["ratio", '', ":1"],
        ["attack", " ms", " ms"],
        ["release", " ms", " ms"],
        ["blend", "%", "%"],
        ["manualMakeup", " dB", " dB"],
        ["sub", " dB", " dB"],
        ["low", " dB", " dB"],
        ["lowMid", " dB", " dB"],
        ["mid", " dB", " dB"],
        ["presence", " dB", " dB"],
        ["high", " dB", " dB"],
        ["air", " dB", " dB"],
        ["warmth", "%", "%"],
        ["eqWidth", "%", "%"],
        ["limit", " dBFS", " dBFS"],
        ["clipKnee", "%", "%"]
    ];
    const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    const ptState = {
        origBpm: 120,
        targetBpm: 120,
        origKeyIdx: 0,
        origMode: "Major",
        origKeyLabel: "C Major",
        semitones: 0,
        cents: 0,
        mode: "independent"
    };
    function setStatus(s) { setText("status", s); }
    async function getAudioContext() {
        if (!ctx)
            ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === "suspended" || ctx.state === "interrupted")
            await ctx.resume();
        return ctx;
    }
    function formatFrequency(hz) {
        return hz >= 1000 ? (hz / 1000).toFixed(1) + " kHz" : Math.round(hz) + " Hz";
    }
    function readSettings() {
        return {
            thresh: +(($("thresh") || { value: -18 }).value),
            ratio: +(($("ratio") || { value: 3 }).value),
            attack: +(($("attack") || { value: 20 }).value) / 1000,
            release: +(($("release") || { value: 100 }).value) / 1000,
            blend: +(($("blend") || { value: 100 }).value) / 100,
            scHpf: +(($("scHpf") || { value: 20 }).value),
            manualMakeup: +(($("manualMakeup") || { value: 0 }).value),
            sub: +(($("sub") || { value: 0 }).value),
            low: +(($("low") || { value: 0 }).value),
            lowMid: +(($("lowMid") || { value: 0 }).value),
            mid: +(($("mid") || { value: 0 }).value),
            presence: +(($("presence") || { value: 0 }).value),
            high: +(($("high") || { value: 0 }).value),
            air: +(($("air") || { value: 0 }).value),
            hpf: +(($("hpf") || { value: 20 }).value),
            lpf: +(($("lpf") || { value: 20000 }).value),
            warmth: +(($("warmth") || { value: 0 }).value) / 100,
            eqWidth: +(($("eqWidth") || { value: 100 }).value) / 100,
            limit: +(($("limit") || { value: -1 }).value),
            antiClip: $("antiClipToggle") ? Boolean($("antiClipToggle").checked) : true,
            clipKnee: +(($("clipKnee") || { value: 35 }).value) / 100
        };
    }
    function makeWarmthCurve(driveNorm, enabled) {
        const samples = 4096;
        const curve = new Float32Array(samples);
        if (!enabled || driveNorm <= 0.001) {
            // javascript-obfuscator:disable
            for (let i = 0; i < samples; i++)
                curve[i] = (i / (samples - 1)) * 2 - 1;
            // javascript-obfuscator:enable
            return curve;
        }
        const drive = 1 + driveNorm * 4.5;
        const normFactor = 1 / Math.tanh(drive);
        // javascript-obfuscator:disable
        for (let i = 0; i < samples; i++) {
            const x = (i / (samples - 1)) * 2 - 1;
            const evenHarm = driveNorm * 0.14 * (x * x);
            curve[i] = Math.max(-1, Math.min(1, (Math.tanh(x * drive) * normFactor) + evenHarm));
        }
        // javascript-obfuscator:enable
        return curve;
    }
    function createEqStage(audioCtx, inputNode, settings, doBypass) {
        const active = !doBypass && !eqBypass;
        const hpf = audioCtx.createBiquadFilter();
        hpf.type = "highpass";
        hpf.frequency.value = active ? settings.hpf : 20;
        hpf.Q.value = 0.707;
        const lpf = audioCtx.createBiquadFilter();
        lpf.type = "lowpass";
        lpf.frequency.value = active ? settings.lpf : 20000;
        lpf.Q.value = 0.707;
        const sub = audioCtx.createBiquadFilter();
        sub.type = "lowshelf";
        sub.frequency.value = 45;
        sub.gain.value = active ? settings.sub : 0;
        const low = audioCtx.createBiquadFilter();
        low.type = "lowshelf";
        low.frequency.value = 120;
        low.gain.value = active ? settings.low : 0;
        const lowMid = audioCtx.createBiquadFilter();
        lowMid.type = "peaking";
        lowMid.frequency.value = 350;
        lowMid.Q.value = 1.0;
        lowMid.gain.value = active ? settings.lowMid : 0;
        const mid = audioCtx.createBiquadFilter();
        mid.type = "peaking";
        mid.frequency.value = 1500;
        mid.Q.value = 0.8;
        mid.gain.value = active ? settings.mid : 0;
        const presence = audioCtx.createBiquadFilter();
        presence.type = "peaking";
        presence.frequency.value = 4200;
        presence.Q.value = 1.1;
        presence.gain.value = active ? settings.presence : 0;
        const high = audioCtx.createBiquadFilter();
        high.type = "highshelf";
        high.frequency.value = 8000;
        high.gain.value = active ? settings.high : 0;
        const air = audioCtx.createBiquadFilter();
        air.type = "highshelf";
        air.frequency.value = 14000;
        air.gain.value = active ? settings.air : 0;
        const warmthShaper = audioCtx.createWaveShaper();
        warmthShaper.oversample = "2x";
        warmthShaper.curve = makeWarmthCurve(settings.warmth, active);
        const warmthDry = audioCtx.createGain();
        const warmthWet = audioCtx.createGain();
        const warmthSum = audioCtx.createGain();
        const wMix = active ? Math.min(0.85, settings.warmth * 0.85) : 0;
        warmthDry.gain.value = 1 - wMix * 0.35;
        warmthWet.gain.value = wMix;
        const widthAmount = active ? (settings.eqWidth - 1.0) : 0;
        const splitter = audioCtx.createChannelSplitter(2);
        const merger = audioCtx.createChannelMerger(2);
        const lDirect = audioCtx.createGain(), rDirect = audioCtx.createGain();
        const lToR = audioCtx.createGain(), rToL = audioCtx.createGain();
        const sideGain = Math.max(-0.6, Math.min(0.8, widthAmount * 0.55));
        lDirect.gain.value = 1.0;
        rDirect.gain.value = 1.0;
        lToR.gain.value = -sideGain;
        rToL.gain.value = -sideGain;
        inputNode.connect(hpf);
        hpf.connect(lpf);
        lpf.connect(sub);
        sub.connect(low);
        low.connect(lowMid);
        lowMid.connect(mid);
        mid.connect(presence);
        presence.connect(high);
        high.connect(air);
        air.connect(warmthDry);
        warmthDry.connect(warmthSum);
        air.connect(warmthShaper);
        warmthShaper.connect(warmthWet);
        warmthWet.connect(warmthSum);
        warmthSum.connect(splitter);
        splitter.connect(lDirect, 0);
        splitter.connect(lToR, 0);
        splitter.connect(rDirect, 1);
        splitter.connect(rToL, 1);
        lDirect.connect(merger, 0, 0);
        rToL.connect(merger, 0, 0);
        rDirect.connect(merger, 0, 1);
        lToR.connect(merger, 0, 1);
        return {
            output: merger,
            hpf, lpf, sub, low, lowMid, mid, presence, high, air,
            warmthShaper, warmthDry, warmthWet, warmthSum,
            splitter, merger, lDirect, rDirect, lToR, rToL
        };
    }
    function updateEqStage(eqStage, audioCtx, settings, doBypass) {
        if (!eqStage || !audioCtx)
            return;
        const active = !doBypass && !eqBypass;
        const t = audioCtx.currentTime;
        eqStage.hpf.frequency.setTargetAtTime(active ? settings.hpf : 20, t, .015);
        eqStage.lpf.frequency.setTargetAtTime(active ? settings.lpf : 20000, t, .015);
        eqStage.sub.gain.setTargetAtTime(active ? settings.sub : 0, t, .015);
        eqStage.low.gain.setTargetAtTime(active ? settings.low : 0, t, .015);
        eqStage.lowMid.gain.setTargetAtTime(active ? settings.lowMid : 0, t, .015);
        eqStage.mid.gain.setTargetAtTime(active ? settings.mid : 0, t, .015);
        eqStage.presence.gain.setTargetAtTime(active ? settings.presence : 0, t, .015);
        eqStage.high.gain.setTargetAtTime(active ? settings.high : 0, t, .015);
        eqStage.air.gain.setTargetAtTime(active ? settings.air : 0, t, .015);
        const wMix = active ? Math.min(0.85, settings.warmth * 0.85) : 0;
        eqStage.warmthShaper.curve = makeWarmthCurve(settings.warmth, active);
        eqStage.warmthDry.gain.setTargetAtTime(1 - wMix * 0.35, t, .015);
        eqStage.warmthWet.gain.setTargetAtTime(wMix, t, .015);
        const widthAmount = active ? (settings.eqWidth - 1.0) : 0;
        const sideGain = Math.max(-0.6, Math.min(0.8, widthAmount * 0.55));
        eqStage.lToR.gain.setTargetAtTime(-sideGain, t, .015);
        eqStage.rToL.gain.setTargetAtTime(-sideGain, t, .015);
    }
    const EQ_PRESETS = {
        flat: { sub: 0, low: 0, lowMid: 0, mid: 0, presence: 0, high: 0, air: 0, hpf: 20, lpf: 20000, warmth: 0, eqWidth: 100 },
        punchy: { sub: 2.5, low: 2.0, lowMid: -1.0, mid: 0, presence: 1.0, high: 1.0, air: 1.5, hpf: 28, lpf: 20000, warmth: 22, eqWidth: 108 },
        air: { sub: -0.5, low: 0, lowMid: -0.5, mid: 1.0, presence: 2.0, high: 2.5, air: 3.5, hpf: 45, lpf: 20000, warmth: 12, eqWidth: 114 },
        warm: { sub: 1.5, low: 1.5, lowMid: 1.0, mid: 0.5, presence: -0.5, high: -1.0, air: -0.5, hpf: 30, lpf: 15500, warmth: 48, eqWidth: 105 },
        vshape: { sub: 2.0, low: 2.5, lowMid: -2.0, mid: -1.5, presence: 1.5, high: 2.5, air: 3.0, hpf: 26, lpf: 20000, warmth: 18, eqWidth: 118 },
        clarity: { sub: -1.0, low: -0.5, lowMid: -2.5, mid: 1.5, presence: 2.5, high: 1.5, air: 1.0, hpf: 55, lpf: 19000, warmth: 10, eqWidth: 104 }
    };
    function applyEqPreset(presetKey) {
        const p = EQ_PRESETS[presetKey];
        if (!p)
            return;
        Object.entries(p).forEach(([id, val]) => {
            const el = $(id);
            if (el)
                el.value = val;
        });
        document.querySelectorAll(".eq-preset-btn").forEach(b => b.classList.toggle("active", b.dataset.preset === presetKey));
        refreshControls();
        updatePlaybackGraph();
    }
    $("eqPresets")?.addEventListener("click", e => {
        const btn = e.target.closest(".eq-preset-btn");
        if (!btn)
            return;
        applyEqPreset(btn.dataset.preset);
    });
    $("resetEqBtn")?.addEventListener("click", () => applyEqPreset("flat"));
    $("eqBypassBtn")?.addEventListener("click", () => {
        eqBypass = !eqBypass;
        const btn = $("eqBypassBtn");
        const badge = $("eqModeBadge");
        if (btn) {
            btn.classList.toggle("active", eqBypass);
            btn.textContent = eqBypass ? "EQ BYPASSED (CLIQUE P/ ATIVAR)" : "EQ ON / BYPASS";
        }
        if (badge) {
            badge.textContent = eqBypass ? "EQ BYPASSED" : "MULTI-BAND EQ";
        }
        updatePlaybackGraph();
    });
    function makeClipCurve(ceilingDb, kneeNorm, enabled) {
        const samples = 8192;
        const curve = new Float32Array(samples);
        if (!enabled) {
            // javascript-obfuscator:disable
            for (let i = 0; i < samples; i++)
                curve[i] = (i / (samples - 1)) * 2 - 1;
            // javascript-obfuscator:enable
            return curve;
        }
        const ceilLin = Math.pow(10, ceilingDb / 20);
        const kneeRatio = Math.max(0.55, 0.92 - kneeNorm * 0.35);
        const thresh = ceilLin * kneeRatio;
        const headroom = Math.max(1e-4, ceilLin - thresh);
        // javascript-obfuscator:disable
        for (let i = 0; i < samples; i++) {
            const x = (i / (samples - 1)) * 2 - 1;
            const ax = Math.abs(x);
            if (ax <= thresh) {
                curve[i] = x;
            }
            else {
                const over = (ax - thresh) / headroom;
                const shaped = thresh + headroom * Math.tanh(over);
                curve[i] = Math.sign(x) * Math.min(ceilLin, shaped);
            }
        }
        // javascript-obfuscator:enable
        return curve;
    }
    function clipBuffer(buf, ceilingDb, kneeNorm) {
        const ceilLin = Math.pow(10, ceilingDb / 20);
        const kneeRatio = Math.max(0.55, 0.92 - kneeNorm * 0.35);
        const thresh = ceilLin * kneeRatio;
        const headroom = Math.max(1e-4, ceilLin - thresh);
        // javascript-obfuscator:disable
        for (let c = 0; c < buf.numberOfChannels; c++) {
            const data = buf.getChannelData(c);
            for (let i = 0; i < data.length; i++) {
                const x = data[i];
                const ax = Math.abs(x);
                if (ax > thresh) {
                    const over = (ax - thresh) / headroom;
                    const shaped = thresh + headroom * Math.tanh(over);
                    data[i] = Math.sign(x) * Math.min(ceilLin, shaped);
                }
            }
        }
        // javascript-obfuscator:enable
    }
    $("antiClipToggle")?.addEventListener("change", () => {
        const enabled = Boolean($("antiClipToggle").checked);
        setDisabled("clipKnee", !enabled);
        const badge = $("antiClipBadge");
        if (badge) {
            badge.classList.remove("warn", "off");
            if (enabled) {
                badge.textContent = "ATIVO · 0.0 dB";
            }
            else {
                badge.classList.add("off");
                badge.textContent = "DESATIVADO";
            }
        }
        updatePlaybackGraph();
    });
    function drawTransferCurve() {
        const c = $("transferCurveCanvas");
        if (!c)
            return;
        const g = c.getContext("2d"), w = c.width, h = c.height;
        const v = readSettings();
        setText("curveRatioLbl", v.ratio.toFixed(1) + ":1");
        g.clearRect(0, 0, w, h);
        g.fillStyle = "#03070e";
        g.fillRect(0, 0, w, h);
        const pad = 16, gw = w - pad * 2, gh = h - pad * 2;
        g.strokeStyle = "rgba(56,232,255,0.08)";
        g.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const gx = pad + (gw / 4) * i;
            const gy = pad + (gh / 4) * i;
            g.beginPath();
            g.moveTo(gx, pad);
            g.lineTo(gx, pad + gh);
            g.stroke();
            g.beginPath();
            g.moveTo(pad, gy);
            g.lineTo(pad + gw, gy);
            g.stroke();
        }
        g.strokeStyle = "rgba(148,163,184,0.22)";
        g.setLineDash([3, 3]);
        g.beginPath();
        g.moveTo(pad, pad + gh);
        g.lineTo(pad + gw, pad);
        g.stroke();
        g.setLineDash([]);
        const minDb = -48, maxDb = 0;
        const dbToX = d => pad + ((d - minDb) / (maxDb - minDb)) * gw;
        const dbToY = d => pad + gh - ((d - minDb) / (maxDb - minDb)) * gh;
        const thresh = v.thresh;
        const ratio = Math.max(1, v.ratio);
        const knee = 12;
        const ceil = v.limit;
        g.save();
        g.strokeStyle = "#38e8ff";
        g.shadowColor = "#38e8ff";
        g.shadowBlur = 7;
        g.lineWidth = 2.2;
        g.beginPath();
        for (let i = 0; i <= 64; i++) {
            const inDb = minDb + (i / 64) * (maxDb - minDb);
            let compDb = inDb;
            if (2 * (inDb - thresh) < -knee) {
                compDb = inDb;
            }
            else if (2 * Math.abs(inDb - thresh) <= knee) {
                const diff = inDb - thresh + knee * 0.5;
                compDb = inDb + ((1 / ratio) - 1) * (diff * diff) / (2 * knee);
            }
            else {
                compDb = thresh + (inDb - thresh) / ratio;
            }
            let outDb = inDb * (1 - v.blend) + compDb * v.blend + (v.manualMakeup || 0);
            if (outDb > ceil)
                outDb = ceil;
            const px = dbToX(inDb);
            const py = Math.max(pad, Math.min(pad + gh, dbToY(outDb)));
            if (i === 0)
                g.moveTo(px, py);
            else
                g.lineTo(px, py);
        }
        g.stroke();
        g.restore();
        const tx = dbToX(thresh);
        const ty = dbToY(thresh);
        g.fillStyle = "#fbbf24";
        g.beginPath();
        g.arc(tx, ty, 3.8, 0, Math.PI * 2);
        g.fill();
        const cy = dbToY(ceil);
        g.strokeStyle = "rgba(239,68,68,0.55)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(pad, cy);
        g.lineTo(pad + gw, cy);
        g.stroke();
    }
    function drawGainHistory() {
        const c = $("grHistoryCanvas");
        if (!c)
            return;
        const g = c.getContext("2d"), w = c.width, h = c.height;
        g.clearRect(0, 0, w, h);
        g.fillStyle = "#03070e";
        g.fillRect(0, 0, w, h);
        g.strokeStyle = "rgba(168,85,247,0.09)";
        g.lineWidth = 1;
        for (let y = 25; y < h; y += 30) {
            g.beginPath();
            g.moveTo(0, y);
            g.lineTo(w, y);
            g.stroke();
        }
        const maxScale = 14;
        const stepX = w / (grHistoryBuf.length - 1);
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, "rgba(245,158,11,0.45)");
        grad.addColorStop(1, "rgba(56,232,255,0.03)");
        g.beginPath();
        g.moveTo(0, 0);
        for (let i = 0; i < grHistoryBuf.length; i++) {
            const x = i * stepX;
            const y = Math.min(h - 4, (grHistoryBuf[i] / maxScale) * (h - 10));
            g.lineTo(x, y);
        }
        g.lineTo(w, 0);
        g.closePath();
        g.fillStyle = grad;
        g.fill();
        g.strokeStyle = "#fbbf24";
        g.lineWidth = 1.8;
        g.beginPath();
        for (let i = 0; i < grHistoryBuf.length; i++) {
            const x = i * stepX;
            const y = Math.min(h - 4, (grHistoryBuf[i] / maxScale) * (h - 10));
            if (i === 0)
                g.moveTo(x, y);
            else
                g.lineTo(x, y);
        }
        g.stroke();
        g.fillStyle = "rgba(148,163,184,0.6)";
        g.font = "600 8.5px \"JetBrains Mono\", monospace";
        g.fillText("0 dB", 6, 11);
        g.fillText("-6 dB", 6, h * 0.44);
        g.fillText("-12 dB", 6, h * 0.86);
    }
    function refreshControls() {
        sliders.forEach(([id, , suffix]) => {
            const inputEl = $(id);
            const outEl = $(id + "V");
            if (inputEl && outEl) {
                const val = parseFloat(inputEl.value);
                const prefix = (id === "manualMakeup" && val > 0) ? "+" : '';
                outEl.textContent = prefix + inputEl.value + suffix;
            }
        });
        const hpfEl = $("hpf");
        if (hpfEl)
            setText("hpfV", formatFrequency(+hpfEl.value));
        const lpfEl = $("lpf");
        if (lpfEl)
            setText("lpfV", formatFrequency(+lpfEl.value));
        const scEl = $("scHpf");
        if (scEl)
            setText("scHpfV", formatFrequency(+scEl.value));
        drawTransferCurve();
    }
    sliders.forEach(([id]) => {
        const el = $(id);
        if (el) {
            el.addEventListener("input", () => {
                refreshControls();
                updatePlaybackGraph();
            });
        }
    });
    $("hpf")?.addEventListener("input", () => { refreshControls(); updatePlaybackGraph(); });
    $("lpf")?.addEventListener("input", () => { refreshControls(); updatePlaybackGraph(); });
    $("scHpf")?.addEventListener("input", () => { refreshControls(); updatePlaybackGraph(); });
    let isRecording = false, recStream = null, recMediaRecorder = null, recChunks = [], recTimerId = null, recStartTime = 0, recAnalyser = null, recVuRafId = null, recSourceNode = null;
    function updateRecordingTimer() {
        if (!isRecording)
            return;
        const elapsed = (performance.now() - recStartTime) / 1000;
        setText("recTimer", tm(elapsed));
        recTimerId = requestAnimationFrame(updateRecordingTimer);
    }
    function updateRecordingMeter() {
        if (!isRecording || !recAnalyser)
            return;
        const td = new Uint8Array(recAnalyser.fftSize);
        recAnalyser.getByteTimeDomainData(td);
        let pk = 0;
        for (let i = 0; i < td.length; i++) {
            const v = Math.abs((td[i] - 128) / 128);
            if (v > pk)
                pk = v;
        }
        const peakDb = pk > 1e-5 ? db(pk) : -100;
        setText("recPeakDb", peakDb <= -90 ? "-∞ dBFS" : peakDb.toFixed(1) + " dBFS");
        const fill = $("recMeterFill");
        if (fill)
            fill.style.width = Math.max(0, Math.min(100, ((peakDb + 60) / 60) * 100)) + "%";
        recVuRafId = requestAnimationFrame(updateRecordingMeter);
    }
    async function startRecording() {
        try {
            await stopPlayback();
            await getAudioContext();
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                setStatus("Navegador não suporta captura de microfone (verifique permissões HTTPS).");
                return;
            }
            recStream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
            });
            recChunks = [];
            const mimeTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
            const chosenMime = mimeTypes.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
            recMediaRecorder = chosenMime ? new MediaRecorder(recStream, { mimeType: chosenMime }) : new MediaRecorder(recStream);
            recMediaRecorder.ondataavailable = e => { if (e.data && e.data.size > 0)
                recChunks.push(e.data); };
            recMediaRecorder.onstop = async () => {
                try {
                    const blob = new Blob(recChunks, { type: recMediaRecorder.mimeType || "audio/webm" });
                    const ab = await blob.arrayBuffer();
                    const decoded = await decodeAudio(ctx, ab);
                    await acceptRecording(decoded);
                }
                catch (err) {
                    setStatus("Erro ao decodificar gravação: " + (err.message || "falha"));
                }
            };
            recAnalyser = ctx.createAnalyser();
            recAnalyser.fftSize = 1024;
            recSourceNode = ctx.createMediaStreamSource(recStream);
            recSourceNode.connect(recAnalyser);
            recMediaRecorder.start(200);
            isRecording = true;
            recStartTime = performance.now();
            const deck = $("recDeck");
            if (deck)
                deck.classList.add("recording");
            const btn = $("recToggleBtn");
            if (btn) {
                btn.classList.add("is-rec");
                btn.textContent = "■ PARAR REC";
            }
            const pill = $("engineStatusPill");
            if (pill) {
                pill.classList.add("rec-live");
                pill.textContent = "● REC LIVE";
            }
            setStatus("Gravando áudio do microfone/interface…");
            updateRecordingTimer();
            updateRecordingMeter();
        }
        catch (err) {
            setStatus("Acesso ao microfone negado ou indisponível: " + (err.message || "verifique permissões"));
        }
    }
    async function stopRecording() {
        isRecording = false;
        if (recTimerId) {
            cancelAnimationFrame(recTimerId);
            recTimerId = null;
        }
        if (recVuRafId) {
            cancelAnimationFrame(recVuRafId);
            recVuRafId = null;
        }
        if (recSourceNode) {
            try {
                recSourceNode.disconnect();
            }
            catch (e) { }
            recSourceNode = null;
        }
        if (recMediaRecorder && recMediaRecorder.state !== "inactive") {
            try {
                recMediaRecorder.stop();
            }
            catch (e) { }
        }
        if (recStream) {
            recStream.getTracks().forEach(t => t.stop());
            recStream = null;
        }
        const deck = $("recDeck");
        if (deck)
            deck.classList.remove("recording");
        const btn = $("recToggleBtn");
        if (btn) {
            btn.classList.remove("is-rec");
            btn.textContent = "● REC GRAVAR";
        }
        const pill = $("engineStatusPill");
        if (pill) {
            pill.classList.remove("rec-live");
            pill.textContent = "LIVE AUDIO ENGINE";
        }
        const fill = $("recMeterFill");
        if (fill)
            fill.style.width = "0%";
        setText("recPeakDb", "-∞ dBFS");
    }
    $("recToggleBtn")?.addEventListener("click", () => {
        if (isRecording)
            stopRecording();
        else
            startRecording();
    });
    async function acceptRecording(newBuf) {
        if (!newBuf || newBuf.length < Math.floor(newBuf.sampleRate * 0.15)) {
            setStatus("Gravação muito curta descartada. Tente gravar por pelo menos 1 segundo.");
            return;
        }
        const sr = newBuf.sampleRate;
        const maxTrim = Math.min(newBuf.length, Math.floor(sr * 0.035));
        let trimStart = 0;
        const ch0 = newBuf.getChannelData(0);
        while (trimStart < maxTrim && Math.abs(ch0[trimStart]) < 1e-5)
            trimStart++;
        if (trimStart > 0 && newBuf.length - trimStart > sr * 0.15) {
            const trimmedLen = newBuf.length - trimStart;
            const trimmedBuf = ctx.createBuffer(newBuf.numberOfChannels, trimmedLen, sr);
            for (let c = 0; c < newBuf.numberOfChannels; c++) {
                trimmedBuf.getChannelData(c).set(newBuf.getChannelData(c).subarray(trimStart));
            }
            newBuf = trimmedBuf;
        }
        buffer = newBuf;
        analysis = null;
        playbackOffsetSec = 0;
        drawWaveform(buffer);
        if (rawTakeUrl)
            URL.revokeObjectURL(rawTakeUrl);
        rawTakeUrl = URL.createObjectURL(encodeWav24(buffer));
        setDisabled("downloadRawBtn", false);
        const detBpm = detectBpm(buffer);
        const detKey = detectKey(buffer);
        ptState.origBpm = detBpm;
        ptState.targetBpm = detBpm;
        ptState.origKeyIdx = detKey.index;
        ptState.origMode = detKey.mode;
        ptState.origKeyLabel = detKey.label;
        ptState.semitones = 0;
        ptState.cents = 0;
        ["peak", "rms", "crest", "duration", "lowMetric", "midMetric", "highMetric", "stereoMetric"].forEach(id => setText(id, "—"));
        setText("bpmMetric", detBpm.toFixed(1) + " BPM");
        setText("keyMetric", detKey.label);
        ["targetBpm", "bpmDownBtn", "bpmUpBtn", "resetBpmBtn", "semitone", "cents", "ptMode", "resetPtAllBtn"].forEach(id => setDisabled(id, false));
        updatePitchTempo("none");
        setText("fileInfo", `Take Gravado · ${tm(buffer.duration)} · ${buffer.numberOfChannels} canal(is) · ${buffer.sampleRate} Hz`);
        setHtml("suggestion", `<strong>GRAVAÇÃO CAPTURADA COM SUCESSO</strong><div class="note">BPM (${detBpm.toFixed(1)}) e Tonalidade (${detKey.label}) detectados. Clique em "ANALISAR E SUGERIR" ou ouça a prévia agora.</div>`);
        ["analyze", "play", "bypass", "render"].forEach(id => setDisabled(id, false));
        setDisabled("download", true);
        setStatus("Gravação pronta no motor! Clique em \"ANALISAR E SUGERIR\" ou \"▶ OUVIR COM EFEITOS\".");
    }
    $("downloadRawBtn")?.addEventListener("click", () => {
        const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
        if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
          document.documentElement.innerHTML = '';
          throw new Error('blocked');
        }
        if (!rawTakeUrl)
            return;
        const a = document.createElement("a");
        a.href = rawTakeUrl;
        a.download = "Studio_Bragi_Raw_Take_24bit.wav";
        document.body.appendChild(a);
        a.click();
        a.remove();
    });
    function detectBpm(b) {
        const sr = b.sampleRate;
        const ch0 = b.getChannelData(0);
        const ch1 = b.numberOfChannels > 1 ? b.getChannelData(1) : null;
        const hop = Math.max(1, Math.floor(sr / 200));
        const envRate = sr / hop;
        const maxSamples = Math.min(b.length, sr * 90);
        const startOffset = Math.floor((b.length - maxSamples) * 0.5);
        const envLen = Math.floor(maxSamples / hop);
        if (envLen < envRate * 4)
            return 120;
        const env = new Float32Array(envLen);
        let prev = 0;
        // javascript-obfuscator:disable
        for (let i = 0; i < envLen; i++) {
            let sum = 0;
            const a = startOffset + i * hop, z = Math.min(b.length, a + hop);
            for (let j = a; j < z; j += 2) {
                const s = ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
                sum += s * s;
            }
            const rms = Math.sqrt(sum / Math.max(1, (z - a) / 2));
            env[i] = Math.max(0, rms - prev);
            prev = rms * 0.85 + prev * 0.15;
        }
        // javascript-obfuscator:enable
        let mean = 0;
        // javascript-obfuscator:disable
        for (let i = 0; i < envLen; i++)
            mean += env[i];
        // javascript-obfuscator:enable
        mean /= envLen;
        // javascript-obfuscator:disable
        for (let i = 0; i < envLen; i++)
            env[i] = Math.max(0, env[i] - mean * 0.65);
        // javascript-obfuscator:enable
        const minLag = Math.floor((60 / 178) * envRate);
        const maxLag = Math.min(Math.floor(envLen * 0.5), Math.ceil((60 / 70) * envRate));
        const acf = new Float32Array(maxLag + 1);
        // javascript-obfuscator:disable
        for (let lag = minLag; lag <= maxLag; lag++) {
            let corr = 0;
            const limit = envLen - lag;
            for (let i = 0; i < limit; i++)
                corr += env[i] * env[i + lag];
            acf[lag] = corr / Math.max(1, limit);
        }
        // javascript-obfuscator:enable
        let bestLag = minLag, bestScore = -1;
        // javascript-obfuscator:disable
        for (let lag = minLag; lag <= maxLag; lag++) {
            let score = acf[lag];
            const halfLag = Math.round(lag * 0.5), dblLag = lag * 2;
            if (halfLag >= minLag)
                score += acf[halfLag] * 0.35;
            if (dblLag <= maxLag)
                score += acf[dblLag] * 0.35;
            const candBpm = (60 * envRate) / lag;
            score *= 1 - 0.12 * Math.abs(Math.log2(candBpm / 120));
            if (score > bestScore) {
                bestScore = score;
                bestLag = lag;
            }
        }
        // javascript-obfuscator:enable
        let bpm = (60 * envRate) / Math.max(1, bestLag);
        // javascript-obfuscator:disable
        while (bpm < 72)
            bpm *= 2;
        // javascript-obfuscator:enable
        // javascript-obfuscator:disable
        while (bpm > 176)
            bpm *= 0.5;
        // javascript-obfuscator:enable
        return Math.round(bpm * 2) / 2;
    }
    function detectKey(b) {
        const sr = b.sampleRate;
        const ch0 = b.getChannelData(0);
        const ch1 = b.numberOfChannels > 1 ? b.getChannelData(1) : null;
        const chroma = new Float64Array(12);
        const N = 4096, numFrames = 14;
        const windowLen = Math.min(b.length, sr * 90);
        const baseOffset = Math.floor((b.length - windowLen) * 0.5);
        const span = Math.max(1, windowLen - N);
        const hanning = new Float32Array(N);
        // javascript-obfuscator:disable
        for (let i = 0; i < N; i++)
            hanning[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
        // javascript-obfuscator:enable
        const freqs = [];
        // javascript-obfuscator:disable
        for (let midi = 48; midi <= 83; midi++) {
            const f = 440 * Math.pow(2, (midi - 69) / 12);
            freqs.push({ pc: midi % 12, coeff: 2 * Math.cos((2 * Math.PI * f) / sr) });
        }
        // javascript-obfuscator:enable
        const frameBuf = new Float32Array(N);
        // javascript-obfuscator:disable
        for (let fIdx = 0; fIdx < numFrames; fIdx++) {
            const start = baseOffset + Math.floor((fIdx / numFrames) * span);
            for (let i = 0; i < N; i++) {
                const idx = Math.min(b.length - 1, start + i);
                const s = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
                frameBuf[i] = s * hanning[i];
            }
            for (let g = 0; g < freqs.length; g++) {
                const { pc, coeff } = freqs[g];
                let s0 = 0, s1 = 0, s2 = 0;
                for (let i = 0; i < N; i++) {
                    s0 = frameBuf[i] + coeff * s1 - s2;
                    s2 = s1;
                    s1 = s0;
                }
                chroma[pc] += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2));
            }
        }
        // javascript-obfuscator:enable
        const corrProfile = (profile, shift) => {
            let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
            // javascript-obfuscator:disable
            for (let i = 0; i < 12; i++) {
                const x = chroma[(i + shift) % 12], y = profile[i];
                sumX += x;
                sumY += y;
                sumXY += x * y;
                sumX2 += x * x;
                sumY2 += y * y;
            }
            // javascript-obfuscator:enable
            return (12 * sumXY - sumX * sumY) / Math.sqrt(Math.max(1e-12, (12 * sumX2 - sumX * sumX) * (12 * sumY2 - sumY * sumY)));
        };
        let bestCorr = -99, bestIdx = 0, bestMode = "Major";
        // javascript-obfuscator:disable
        for (let shift = 0; shift < 12; shift++) {
            const cMaj = corrProfile(KS_MAJOR, shift);
            if (cMaj > bestCorr) {
                bestCorr = cMaj;
                bestIdx = shift;
                bestMode = "Major";
            }
            const cMin = corrProfile(KS_MINOR, shift);
            if (cMin > bestCorr) {
                bestCorr = cMin;
                bestIdx = shift;
                bestMode = "Minor";
            }
        }
        // javascript-obfuscator:enable
        return { index: bestIdx, mode: bestMode, label: `${NOTE_NAMES[bestIdx]} ${bestMode}` };
    }
    function tempoRatio() {
        if (!ptState.origBpm || ptState.origBpm <= 0)
            return 1;
        return Math.max(0.4, Math.min(2.5, ptState.targetBpm / ptState.origBpm));
    }
    function pitchRatio() {
        return Math.pow(2, (ptState.semitones + (ptState.cents / 100)) / 12);
    }
    function playbackRate() {
        return Math.max(0.25, Math.min(4.0, tempoRatio() * pitchRatio()));
    }
    function currentPosition() {
        if (!ctx || !activePlayBuffer)
            return playbackOffsetSec;
        if (!playing)
            return Math.min(activePlayBuffer.duration, playbackOffsetSec);
        const rate = (source && source.playbackRate) ? source.playbackRate.value : 1;
        const elapsed = Math.max(0, ctx.currentTime - playbackStartTime) * rate;
        return Math.min(activePlayBuffer.duration, playbackOffsetSec + elapsed);
    }
    function scheduleTempoUpdate() {
        if (wsolaDebounceTimer)
            clearTimeout(wsolaDebounceTimer);
        wsolaDebounceTimer = setTimeout(() => {
            if (playing && buffer && ptState.mode === "independent") {
                const curPos = currentPosition();
                startPlayback(curPos);
            }
        }, 220);
    }
    function updatePitchTempo(applyAction = "none") {
        const speedRatio = tempoRatio();
        const speedPct = (speedRatio * 100).toFixed(1) + "%";
        setText("speedFactorDisplay", speedPct);
        setText("targetBpmV", ptState.targetBpm.toFixed(1) + " BPM");
        if ($("targetBpm"))
            $("targetBpm").value = ptState.targetBpm;
        setText("semitoneV", (ptState.semitones > 0 ? "+" : '') + ptState.semitones + " st");
        if ($("semitone"))
            $("semitone").value = ptState.semitones;
        setText("centsV", (ptState.cents > 0 ? "+" : '') + ptState.cents + " cents");
        if ($("cents"))
            $("cents").value = ptState.cents;
        const effectiveSemis = ptState.mode === "varispeed"
            ? Math.round(12 * Math.log2(playbackRate()))
            : ptState.semitones;
        const newKeyIdx = (ptState.origKeyIdx + effectiveSemis + 120) % 12;
        const newKeyLabel = `${NOTE_NAMES[newKeyIdx]} ${ptState.origMode}`;
        setText("origKeyBadge", buffer ? ptState.origKeyLabel : "—");
        setText("keyTransformDisplay", buffer ? `${ptState.origKeyLabel} → ${newKeyLabel} (${effectiveSemis > 0 ? "+" : ''}${effectiveSemis} st)` : "— → — (0 st)");
        setText("ptStatusBadge", `${speedPct} · ${effectiveSemis > 0 ? "+" : ''}${effectiveSemis} ST`);
        setText("ptModeDesc", ptState.mode === "varispeed"
            ? "Vinculado: altera velocidade e altura da voz juntas via playbackRate."
            : "Independente: aumenta ou diminui a velocidade/BPM sem afinar nem engrossar a voz.");
        if (applyAction === "live" && playing && buffer) {
            if (ptState.mode === "varispeed" && source && ctx) {
                source.playbackRate.setTargetAtTime(bypass ? 1.0 : playbackRate(), ctx.currentTime, 0.02);
            }
            else if (ptState.mode === "independent") {
                scheduleTempoUpdate();
            }
        }
        else if (applyAction === "restart" && playing && buffer) {
            startPlayback(currentPosition());
        }
    }
    function stretchPitchTempo(inputBuf, tempoRatio, pitchRatio) {
        const needsTempo = Math.abs(tempoRatio - 1.0) > 0.0015;
        const needsPitch = Math.abs(pitchRatio - 1.0) > 0.0015;
        if (!needsTempo && !needsPitch)
            return inputBuf;
        const sr = inputBuf.sampleRate;
        const numCh = inputBuf.numberOfChannels;
        const stretchFactor = tempoRatio * pitchRatio;
        const inLen = inputBuf.length;
        const stretchedLen = Math.max(256, Math.round(inLen / stretchFactor));
        const winSize = Math.max(256, Math.round(sr * 0.046));
        const halfWin = Math.floor(winSize / 2);
        const searchRad = Math.floor(sr * 0.015);
        const hanning = new Float32Array(winSize);
        // javascript-obfuscator:disable
        for (let i = 0; i < winSize; i++)
            hanning[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSize - 1)));
        // javascript-obfuscator:enable
        const stretchedChannels = [];
        // javascript-obfuscator:disable
        for (let c = 0; c < numCh; c++) {
            const inp = inputBuf.getChannelData(c);
            const out = new Float32Array(stretchedLen + winSize);
            const norm = new Float32Array(stretchedLen + winSize);
            let outPos = 0, prevInPos = 0;
            while (outPos < stretchedLen) {
                const nominalIn = Math.round(outPos * stretchFactor);
                let bestIn = Math.max(0, Math.min(inLen - winSize - 1, nominalIn));
                if (outPos > 0 && bestIn > searchRad && bestIn + winSize + searchRad < inLen) {
                    let bestCorr = -1e18;
                    const refStart = Math.max(0, Math.min(inLen - halfWin - 1, prevInPos + halfWin));
                    for (let delta = -searchRad; delta <= searchRad; delta += 4) {
                        const cand = nominalIn + delta;
                        if (cand < 0 || cand + halfWin >= inLen)
                            continue;
                        let corr = 0;
                        for (let k = 0; k < halfWin; k += 4)
                            corr += inp[refStart + k] * inp[cand + k];
                        if (corr > bestCorr) {
                            bestCorr = corr;
                            bestIn = cand;
                        }
                    }
                }
                for (let k = 0; k < winSize; k++) {
                    const w = hanning[k];
                    const s = (bestIn + k < inLen) ? inp[bestIn + k] : 0;
                    out[outPos + k] += s * w;
                    norm[outPos + k] += w;
                }
                prevInPos = bestIn;
                outPos += halfWin;
            }
            for (let i = 0; i < stretchedLen; i++)
                if (norm[i] > 1e-6)
                    out[i] /= norm[i];
            stretchedChannels.push(out);
        }
        // javascript-obfuscator:enable
        const finalLen = Math.max(256, Math.round(stretchedLen / pitchRatio));
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const helperCtx = new OfflineCtx(numCh, finalLen, sr);
        const outBuf = helperCtx.createBuffer(numCh, finalLen, sr);
        // javascript-obfuscator:disable
        for (let c = 0; c < numCh; c++) {
            const srcArr = stretchedChannels[c];
            const dstArr = outBuf.getChannelData(c);
            for (let i = 0; i < finalLen; i++) {
                const pos = i * pitchRatio;
                const idx = Math.floor(pos);
                const frac = pos - idx;
                const s0 = idx < stretchedLen ? srcArr[idx] : 0;
                const s1 = (idx + 1) < stretchedLen ? srcArr[idx + 1] : s0;
                dstArr[i] = s0 + (s1 - s0) * frac;
            }
        }
        // javascript-obfuscator:enable
        return outBuf;
    }
    $("targetBpm")?.addEventListener("input", e => {
        ptState.targetBpm = parseFloat(e.target.value) || ptState.origBpm;
        updatePitchTempo("live");
    });
    $("bpmDownBtn")?.addEventListener("click", () => {
        ptState.targetBpm = Math.max(50, Math.round((ptState.targetBpm - 1) * 2) / 2);
        updatePitchTempo("live");
    });
    $("bpmUpBtn")?.addEventListener("click", () => {
        ptState.targetBpm = Math.min(220, Math.round((ptState.targetBpm + 1) * 2) / 2);
        updatePitchTempo("live");
    });
    $("resetBpmBtn")?.addEventListener("click", () => {
        ptState.targetBpm = ptState.origBpm;
        updatePitchTempo("live");
    });
    $("semitone")?.addEventListener("input", e => {
        ptState.semitones = parseInt(e.target.value, 10) || 0;
        updatePitchTempo("live");
    });
    $("cents")?.addEventListener("input", e => {
        ptState.cents = parseInt(e.target.value, 10) || 0;
        updatePitchTempo("live");
    });
    $("ptMode")?.addEventListener("change", e => {
        ptState.mode = e.target.value || "independent";
        updatePitchTempo("restart");
    });
    $("resetPtAllBtn")?.addEventListener("click", () => {
        ptState.targetBpm = ptState.origBpm;
        ptState.semitones = 0;
        ptState.cents = 0;
        updatePitchTempo("restart");
    });
    const modeNames = {
        vintage: "VU METER · 0VU=-14dBFS",
        spectrum: "ESPECTRO FFT · 20HZ–20KHZ",
        ppm: "PEAK / PPM · STEREO L/R",
        goniometer: "GONIÔMETRO · FASE L/R",
        lines: "OSCILOSCÓPIO · TRIGGER",
        lufs: "LOUDNESS METER · LUFS",
        stereo: "MEDIDOR ESTÉREO · L/C/R",
        spectrogram: "ESPECTROGRAMA · WATERFALL",
        bars: "BARRAS · PEAK HOLD",
        dots: "BOLINHAS · ORBES REATIVOS"
    };
    $("vizModes")?.addEventListener("click", e => {
        const btn = e.target.closest(".viz-btn");
        if (!btn)
            return;
        vizMode = btn.dataset.mode;
        document.querySelectorAll(".viz-btn").forEach(b => b.classList.toggle("active", b === btn));
        setText("beforeLabel", modeNames[vizMode]);
        setText("afterLabel", modeNames[vizMode]);
        peakHold.beforeScope.fill(0);
        peakHold.afterScope.fill(0);
        if (!playing) {
            drawScope("beforeScope", null, "#38e8ff");
            drawScope("afterScope", null, "#a855f7");
        }
    });
    function monitorGain() {
        const v = readSettings();
        const manualDb = v.manualMakeup || 0;
        if (gainMatchMode) {
            const eqActive = eqBypass ? 0 : 1;
            const eqEst = eqActive * ((v.sub * 0.18) + (v.low * 0.28) + (v.lowMid * 0.16) + (v.mid * 0.25) + (v.presence * 0.16) + (v.high * 0.16) + (v.air * 0.1));
            const compLossEst = Math.max(0, (v.ratio - 1) * 0.32 * v.blend);
            const matchDb = Math.max(-6, Math.min(6, compLossEst - eqEst * 0.65)) + manualDb;
            return Math.pow(10, matchDb / 20);
        }
        if (!analysis)
            return Math.pow(10, manualDb / 20);
        const target = +(($("platform") || { value: -14 }).value);
        const ceiling = +(($("limit") || { value: -1 }).value);
        const eqActive = eqBypass ? 0 : 1;
        const eqEst = eqActive * ((v.sub * 0.2) + (v.low * 0.35) + (v.lowMid * 0.2) + (v.mid * 0.35) + (v.presence * 0.2) + (v.high * 0.2) + (v.air * 0.12));
        const compEst = Math.max(0, (v.ratio - 1) * 0.45 * v.blend);
        const estLufs = analysis.lufs + eqEst - compEst;
        const neededDb = target - estLufs;
        const safeMaxDb = (ceiling - analysis.peak) + 6;
        const appliedDb = Math.max(-6, Math.min(12, Math.min(neededDb, safeMaxDb))) + manualDb;
        return Math.pow(10, appliedDb / 20);
    }
    function createPlaybackGraph(destination, settings, rawTapDestination = null) {
        const inputNode = ctx.createGain();
        if (rawTapDestination) {
            inputNode.connect(rawTapDestination);
        }
        const eqStage = createEqStage(ctx, inputNode, settings, false);
        const scTilt = ctx.createBiquadFilter();
        scTilt.type = "highpass";
        scTilt.frequency.value = settings.scHpf;
        scTilt.Q.value = 0.707;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = settings.thresh;
        comp.knee.value = 12;
        comp.ratio.value = settings.ratio;
        comp.attack.value = settings.attack;
        comp.release.value = settings.release;
        const dry = ctx.createGain(), wet = ctx.createGain(), sum = ctx.createGain();
        if (deltaMode) {
            dry.gain.value = 1;
            wet.gain.value = -1;
        }
        else {
            dry.gain.value = 1 - settings.blend;
            wet.gain.value = settings.blend;
        }
        const makeup = ctx.createGain();
        makeup.gain.value = deltaMode ? 1 : monitorGain();
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = deltaMode ? 0 : settings.limit;
        limiter.knee.value = 0;
        limiter.ratio.value = deltaMode ? 1 : 20;
        limiter.attack.value = .001;
        limiter.release.value = .08;
        const antiClipper = ctx.createWaveShaper();
        antiClipper.oversample = "4x";
        antiClipper.curve = makeClipCurve(settings.limit, settings.clipKnee, !deltaMode && settings.antiClip);
        eqStage.output.connect(dry);
        dry.connect(sum);
        eqStage.output.connect(scTilt);
        scTilt.connect(comp);
        comp.connect(wet);
        wet.connect(sum);
        sum.connect(makeup);
        makeup.connect(antiClipper);
        antiClipper.connect(limiter);
        const processedBus = ctx.createGain();
        processedBus.gain.value = bypass ? 0 : 1;
        limiter.connect(processedBus);
        const originalBus = ctx.createGain();
        originalBus.gain.value = bypass ? 1 : 0;
        inputNode.connect(originalBus);
        const masterMix = ctx.createGain();
        processedBus.connect(masterMix);
        originalBus.connect(masterMix);
        masterMix.connect(destination);
        return {
            input: inputNode, eqStage, scTilt, comp, dry, wet, sum, makeup, antiClipper, limiter,
            processedBus, originalBus, masterMix
        };
    }
    function updatePlaybackGraph() {
        if (!nodes || !ctx)
            return;
        const v = readSettings(), t = ctx.currentTime;
        if (nodes.eqStage) {
            updateEqStage(nodes.eqStage, ctx, v, false);
        }
        if (nodes.scTilt) {
            nodes.scTilt.frequency.setTargetAtTime(v.scHpf, t, .015);
        }
        nodes.comp.threshold.setTargetAtTime(v.thresh, t, .015);
        nodes.comp.knee.setTargetAtTime(12, t, .015);
        nodes.comp.ratio.setTargetAtTime(v.ratio, t, .015);
        nodes.comp.attack.setTargetAtTime(v.attack, t, .015);
        nodes.comp.release.setTargetAtTime(v.release, t, .015);
        if (deltaMode) {
            nodes.dry.gain.setTargetAtTime(1, t, .015);
            nodes.wet.gain.setTargetAtTime(-1, t, .015);
            nodes.makeup.gain.setTargetAtTime(1, t, .02);
            nodes.limiter.threshold.setTargetAtTime(0, t, .015);
            nodes.limiter.ratio.setTargetAtTime(1, t, .015);
        }
        else {
            nodes.dry.gain.setTargetAtTime(1 - v.blend, t, .015);
            nodes.wet.gain.setTargetAtTime(v.blend, t, .015);
            nodes.makeup.gain.setTargetAtTime(monitorGain(), t, .02);
            nodes.limiter.threshold.setTargetAtTime(v.limit, t, .015);
            nodes.limiter.ratio.setTargetAtTime(20, t, .015);
        }
        if (nodes.antiClipper) {
            nodes.antiClipper.curve = makeClipCurve(v.limit, v.clipKnee, !deltaMode && v.antiClip);
        }
        if (nodes.processedBus && nodes.originalBus) {
            nodes.processedBus.gain.setTargetAtTime(bypass ? 0 : 1, t, .015);
            nodes.originalBus.gain.setTargetAtTime(bypass ? 1 : 0, t, .015);
        }
        if (source && ptState.mode === "varispeed") {
            source.playbackRate.setTargetAtTime(playbackRate(), t, .02);
        }
    }
    $("deltaMonitorBtn")?.addEventListener("click", () => {
        deltaMode = !deltaMode;
        const btn = $("deltaMonitorBtn");
        if (btn) {
            btn.classList.toggle("active-delta", deltaMode);
            btn.textContent = deltaMode ? "🎧 DELTA ATIVO (OUVINDO CORTE)" : "🎧 DELTA (Ouvir Corte)";
        }
        updatePlaybackGraph();
    });
    $("gainMatchBtn")?.addEventListener("click", () => {
        gainMatchMode = !gainMatchMode;
        const btn = $("gainMatchBtn");
        if (btn) {
            btn.classList.toggle("active-match", gainMatchMode);
            btn.textContent = gainMatchMode ? "⚖️ GAIN MATCH: ON" : "⚖️ AUTO-GAIN MATCH";
        }
        updatePlaybackGraph();
    });
    function createStereoTap(audioCtx) {
        const sum = audioCtx.createAnalyser();
        sum.fftSize = 1024;
        sum.smoothingTimeConstant = 0.35;
        const splitter = audioCtx.createChannelSplitter(2);
        const left = audioCtx.createAnalyser();
        left.fftSize = 512;
        left.smoothingTimeConstant = 0.30;
        const right = audioCtx.createAnalyser();
        right.fftSize = 512;
        right.smoothingTimeConstant = 0.30;
        sum.connect(splitter);
        splitter.connect(left, 0);
        splitter.connect(right, 1);
        return { sum, splitter, left, right };
    }
    async function stopPlayback(resetOffset = true) {
        if (resetOffset)
            playbackOffsetSec = 0;
        if (scopeRafId) {
            cancelAnimationFrame(scopeRafId);
            scopeRafId = null;
        }
        if (source) {
            source.onended = null;
            try {
                source.stop();
            }
            catch (e) { }
            try {
                source.disconnect();
            }
            catch (e) { }
            source = null;
        }
        if (nodes) {
            for (const n of Object.values(nodes)) {
                if (n && typeof n.disconnect === "function") {
                    try {
                        n.disconnect();
                    }
                    catch (e) { }
                }
                else if (n && typeof n === "object") {
                    for (const sub of Object.values(n)) {
                        if (sub && typeof sub.disconnect === "function") {
                            try {
                                sub.disconnect();
                            }
                            catch (e) { }
                        }
                    }
                }
            }
            nodes = null;
        }
        playing = false;
        activePlayBuffer = null;
        if (document.body)
            document.body.classList.remove("is-playing");
        setDisabled("stop", true);
        setText("play", "▶ OUVIR COM EFEITOS");
        setText("monitor", "Prévia parada.");
        setText("grValue", "0.0 dB");
        const grBar = $("grBar");
        if (grBar)
            grBar.style.width = "0%";
        grHistoryBuf.fill(0);
        grPeakHold = 0;
        setText("grPeakHoldLbl", "MAX: 0.0 dB");
        setText("dynLufsOut", "—");
        setText("dynTpOut", "—");
        setText("dynCrestOut", "—");
        drawGainHistory();
        const acBadge = $("antiClipBadge");
        if (acBadge) {
            acBadge.classList.remove("warn", "off");
            const acOn = $("antiClipToggle") ? Boolean($("antiClipToggle").checked) : true;
            if (acOn) {
                acBadge.textContent = "ATIVO · 0.0 dB";
            }
            else {
                acBadge.classList.add("off");
                acBadge.textContent = "DESATIVADO";
            }
        }
        peakHold.beforeScope.fill(0);
        peakHold.afterScope.fill(0);
        if (drawSpectrum.needleState) {
            drawSpectrum.needleState.beforeScope = 0;
            drawSpectrum.needleState.afterScope = 0;
        }
        Object.values(meterState).forEach(st => {
            st.vu = 0;
            st.ppmL = -60;
            st.ppmR = -60;
            st.holdL = -60;
            st.holdR = -60;
            st.lufsMom = -45;
            st.lufsShort = -45;
        });
        drawScope("beforeScope", null, "#38e8ff");
        drawScope("afterScope", null, "#a855f7");
    }
    async function startPlayback(startPosSec = 0) {
        if (!buffer)
            return;
        await getAudioContext();
        await stopPlayback(false);
        let playBuffer = buffer;
        const tRatio = tempoRatio();
        const pRatio = pitchRatio();
        if (ptState.mode === "independent" && (Math.abs(tRatio - 1.0) > 0.0015 || Math.abs(pRatio - 1.0) > 0.0015)) {
            setStatus("Processando prévia WSOLA (velocidade sem alterar a voz)…");
            playBuffer = stretchPitchTempo(buffer, tRatio, pRatio);
        }
        activePlayBuffer = playBuffer;
        const safeOffset = Math.max(0, Math.min(playBuffer.duration * 0.99, startPosSec || 0));
        playbackOffsetSec = safeOffset;
        const out = ctx.createGain();
        out.gain.value = 1;
        const preTap = createStereoTap(ctx);
        const postTap = createStereoTap(ctx);
        nodes = createPlaybackGraph(postTap.sum, readSettings(), preTap.sum);
        postTap.sum.connect(out);
        out.connect(ctx.destination);
        nodes.preTap = preTap;
        nodes.postTap = postTap;
        nodes.preAnalyser = preTap.sum;
        nodes.postAnalyser = postTap.sum;
        nodes.output = out;
        source = ctx.createBufferSource();
        source.buffer = playBuffer;
        if (ptState.mode === "varispeed") {
            source.playbackRate.value = playbackRate();
        }
        else {
            source.playbackRate.value = 1.0;
        }
        source.connect(nodes.input);
        source.onended = () => {
            if (source) {
                try {
                    source.disconnect();
                }
                catch (e) { }
                source = null;
                playing = false;
                activePlayBuffer = null;
                playbackOffsetSec = 0;
                if (scopeRafId) {
                    cancelAnimationFrame(scopeRafId);
                    scopeRafId = null;
                }
                if (document.body)
                    document.body.classList.remove("is-playing");
                setDisabled("stop", true);
                setText("play", "▶ OUVIR COM EFEITOS");
                setText("monitor", "Prévia concluída.");
                setText("grValue", "0.0 dB");
                const grBar = $("grBar");
                if (grBar)
                    grBar.style.width = "0%";
                grHistoryBuf.fill(0);
                grPeakHold = 0;
                setText("grPeakHoldLbl", "MAX: 0.0 dB");
                setText("dynLufsOut", "—");
                setText("dynTpOut", "—");
                setText("dynCrestOut", "—");
                drawGainHistory();
                if (drawSpectrum.needleState) {
                    drawSpectrum.needleState.beforeScope = 0;
                    drawSpectrum.needleState.afterScope = 0;
                }
                Object.values(meterState).forEach(st => {
                    st.vu = 0;
                    st.ppmL = -60;
                    st.ppmR = -60;
                    st.holdL = -60;
                    st.holdR = -60;
                    st.lufsMom = -45;
                    st.lufsShort = -45;
                });
                drawScope("beforeScope", null, "#38e8ff");
                drawScope("afterScope", null, "#a855f7");
            }
        };
        playbackStartTime = ctx.currentTime;
        source.start(0, safeOffset);
        playing = true;
        if (document.body)
            document.body.classList.add("is-playing");
        setDisabled("stop", false);
        setText("play", "↻ REINICIAR PRÉVIA");
        setText("monitor", bypass
            ? "ORIGINAL ATIVO: ouvindo sinal original sem efeitos (sem reiniciar a faixa)."
            : "PROCESSADO ATIVO: ouvindo master em tempo real.");
        updateMeters();
    }
    const scopesVisiveis = new Set();
    const observarScopes = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting) scopesVisiveis.add(entry.target.id);
            else scopesVisiveis.delete(entry.target.id);
        }
    });
    for (const id of ["beforeScope", "afterScope"]) observarScopes.observe($(id));
    let amostrasDePico;
    function updateMeters() {
        if (!playing || !nodes)
            return;
        if (scopesVisiveis.has("beforeScope")) drawScope("beforeScope", nodes.preTap, "#38e8ff");
        if (scopesVisiveis.has("afterScope")) drawScope("afterScope", nodes.postTap, "#a855f7");
        const compRed = Math.abs(nodes.comp.reduction || 0);
        const limRed = Math.abs(nodes.limiter.reduction || 0);
        const totalRed = bypass ? 0 : (compRed + limRed);
        setText("grValue", (totalRed > 0.05 ? "-" : '') + totalRed.toFixed(1) + " dB");
        const grBar = $("grBar");
        if (grBar)
            grBar.style.width = Math.min(100, (totalRed / 14) * 100) + "%";
        grHistoryBuf.copyWithin(0, 1);
        grHistoryBuf[grHistoryBuf.length - 1] = totalRed;
        if (totalRed > grPeakHold)
            grPeakHold = totalRed;
        else
            grPeakHold = Math.max(0, grPeakHold - 0.015);
        setText("grPeakHoldLbl", `MAX: -${grPeakHold.toFixed(1)} dB`);
        drawGainHistory();
        if (nodes.postTap) {
            const stPost = measureStereo(nodes.postTap);
            if (stPost) {
                const meanRms = 10 * Math.log10(Math.max(1e-12, 0.5 * (Math.pow(10, stPost.rmsLDb / 10) + Math.pow(10, stPost.rmsRDb / 10))));
                const momLufs = Math.max(-45, Math.min(0, meanRms - 0.691 + 1.2));
                const tpMax = Math.max(stPost.peakLDb, stPost.peakRDb);
                const crestDyn = Math.max(0, tpMax - meanRms);
                setText("dynLufsOut", momLufs <= -44 ? "—" : momLufs.toFixed(1) + " LUFS");
                setText("dynTpOut", tpMax <= -58 ? "—" : tpMax.toFixed(1) + " dBTP");
                setText("dynCrestOut", tpMax <= -58 ? "—" : crestDyn.toFixed(1) + " dB");
            }
        }
        const acBadge = $("antiClipBadge");
        const acOn = $("antiClipToggle") ? Boolean($("antiClipToggle").checked) : true;
        if (acBadge && acOn && !bypass) {
            if (!amostrasDePico || amostrasDePico.length !== nodes.postAnalyser.fftSize)
                amostrasDePico = new Uint8Array(nodes.postAnalyser.fftSize);
            const td = amostrasDePico;
            nodes.postAnalyser.getByteTimeDomainData(td);
            let pk = 0;
            for (let i = 0; i < td.length; i++) {
                const a = Math.abs((td[i] - 128) / 128);
                if (a > pk)
                    pk = a;
            }
            const pkDb = pk > 1e-5 ? db(pk) : -100;
            const ceilDb = +(($("limit") || { value: -1 }).value);
            const margin = pkDb - ceilDb;
            if (limRed > 0.2 || margin > -0.6) {
                acBadge.classList.add("warn");
                acBadge.textContent = `PROTEGENDO · -${Math.max(0.1, limRed).toFixed(1)} dB`;
            }
            else {
                acBadge.classList.remove("warn");
                acBadge.textContent = "ATIVO · SEGURO";
            }
        }
        scopeRafId = requestAnimationFrame(updateMeters);
    }
    function drawWaveform(b) {
        const c = $("waveform");
        if (!c)
            return;
        const g = c.getContext("2d"), w = c.width, h = c.height;
        g.clearRect(0, 0, w, h);
        g.fillStyle = "#050a12";
        g.fillRect(0, 0, w, h);
        g.strokeStyle = "rgba(56,232,255,.08)";
        g.lineWidth = 1;
        // javascript-obfuscator:disable
        for (let y = 28; y < h; y += 36) {
            g.beginPath();
            g.moveTo(0, y);
            g.lineTo(w, y);
            g.stroke();
        }
        // javascript-obfuscator:enable
        // javascript-obfuscator:disable
        for (let x = 0; x < w; x += 55) {
            g.beginPath();
            g.moveTo(x, 0);
            g.lineTo(x, h);
            g.stroke();
        }
        // javascript-obfuscator:enable
        if (!b) {
            g.fillStyle = "#5c7491";
            g.font = "600 15px \"JetBrains Mono\", monospace";
            g.fillText("AGUARDANDO SINAL DE ÁUDIO PARA TELEMETRIA...", 26, h / 2 + 10);
            return;
        }
        const channels = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
        const step = Math.max(1, Math.floor(b.length / w));
        g.beginPath();
        // javascript-obfuscator:disable
        for (let x = 0; x < w; x++) {
            let lo = 1, hi = -1;
            const a = x * step, z = Math.min(b.length, a + step);
            for (let i = a; i < z; i++) {
                let v = 0;
                for (const ch of channels)
                    v += ch[i] / channels.length;
                lo = Math.min(lo, v);
                hi = Math.max(hi, v);
            }
            const y1 = h / 2 - hi * h * .42, y2 = h / 2 - lo * h * .42;
            g.moveTo(x, y1);
            g.lineTo(x, y2);
        }
        // javascript-obfuscator:enable
        const grad = g.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, "#38e8ff");
        grad.addColorStop(.5, "#a855f7");
        grad.addColorStop(1, "#38e8ff");
        g.strokeStyle = grad;
        g.lineWidth = 1.5;
        g.stroke();
        g.strokeStyle = "rgba(56,232,255,.28)";
        g.beginPath();
        g.moveTo(0, h / 2);
        g.lineTo(w, h / 2);
        g.stroke();
    }
    function withAlpha(hex, alpha) {
        const n = parseInt(hex.replace("#", ''), 16);
        return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
    }
    function roundedRect(g, x, y, w, h, r) {
        const radius = Math.min(r, w * 0.5, h * 0.5);
        g.beginPath();
        g.moveTo(x + radius, y);
        g.lineTo(x + w - radius, y);
        g.quadraticCurveTo(x + w, y, x + w, y + radius);
        g.lineTo(x + w, y + h - radius);
        g.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        g.lineTo(x + radius, y + h);
        g.quadraticCurveTo(x, y + h, x, y + h - radius);
        g.lineTo(x, y + radius);
        g.quadraticCurveTo(x, y, x + radius, y);
        g.closePath();
    }
    function drawSpectrum(g, w, h, analyser, canvasId, accentColor) {
        const pad = 10, mx = pad, my = pad, mw = w - pad * 2, mh = h - pad * 2;
        g.save();
        roundedRect(g, mx - 3, my - 3, mw + 6, mh + 6, 10);
        g.fillStyle = "#0b1322";
        g.fill();
        g.strokeStyle = withAlpha(accentColor, 0.45);
        g.lineWidth = 1.5;
        g.stroke();
        g.restore();
        const dialGrad = g.createRadialGradient(w * 0.5, my + mh * 0.85, 12, w * 0.5, my + mh * 0.5, mw * 0.75);
        dialGrad.addColorStop(0, "#fef3c7");
        dialGrad.addColorStop(0.55, "#fde68a");
        dialGrad.addColorStop(1, "#d97706");
        g.save();
        roundedRect(g, mx, my, mw, mh, 7);
        g.fillStyle = dialGrad;
        g.fill();
        g.clip();
        const cx = w * 0.5;
        const cy = my + mh * 1.12;
        const radius = Math.min(mw * 0.44, mh * 0.86);
        const startAng = -Math.PI * 0.76;
        const endAng = -Math.PI * 0.24;
        g.beginPath();
        g.arc(cx, cy, radius, startAng, startAng + (endAng - startAng) * 0.78);
        g.strokeStyle = "#1e293b";
        g.lineWidth = 3.5;
        g.stroke();
        g.beginPath();
        g.arc(cx, cy, radius, startAng + (endAng - startAng) * 0.78, endAng);
        g.strokeStyle = "#dc2626";
        g.lineWidth = 4;
        g.stroke();
        const ticks = [
            { pos: 0.00, lbl: "-20", red: false },
            { pos: 0.20, lbl: "-10", red: false },
            { pos: 0.38, lbl: "-7", red: false },
            { pos: 0.54, lbl: "-5", red: false },
            { pos: 0.68, lbl: "-3", red: false },
            { pos: 0.78, lbl: "0", red: false },
            { pos: 0.90, lbl: "+1", red: true },
            { pos: 1.00, lbl: "+3", red: true }
        ];
        g.font = "700 9px \"JetBrains Mono\", monospace";
        g.textAlign = "center";
        ticks.forEach(t => {
            const ang = startAng + (endAng - startAng) * t.pos;
            const x1 = cx + Math.cos(ang) * (radius - 5);
            const y1 = cy + Math.sin(ang) * (radius - 5);
            const x2 = cx + Math.cos(ang) * (radius + 4);
            const y2 = cy + Math.sin(ang) * (radius + 4);
            g.beginPath();
            g.moveTo(x1, y1);
            g.lineTo(x2, y2);
            g.strokeStyle = t.red ? "#dc2626" : "#0f172a";
            g.lineWidth = 1.6;
            g.stroke();
            const tx = cx + Math.cos(ang) * (radius + 13);
            const ty = cy + Math.sin(ang) * (radius + 13) + 3;
            g.fillStyle = t.red ? "#b91c1c" : "#1e293b";
            g.fillText(t.lbl, tx, ty);
        });
        g.fillStyle = "#334155";
        g.font = "800 12px \"Orbitron\", sans-serif";
        g.fillText("VU", cx, my + mh * 0.58);
        let targetNorm = 0;
        let isPeak = false;
        if (analyser) {
            const td = new Uint8Array(analyser.fftSize);
            analyser.getByteTimeDomainData(td);
            let sumSq = 0, pk = 0;
            for (let i = 0; i < td.length; i++) {
                const s = (td[i] - 128) / 128;
                sumSq += s * s;
                if (Math.abs(s) > pk)
                    pk = Math.abs(s);
            }
            const rms = Math.sqrt(sumSq / td.length);
            const dbfs = 20 * Math.log10(Math.max(rms, 1e-5));
            const vuDb = dbfs + 14;
            targetNorm = Math.max(0, Math.min(1, (vuDb + 20) / 23));
            isPeak = pk > 0.891;
        }
        if (!drawSpectrum.needleState)
            drawSpectrum.needleState = {};
        const prev = drawSpectrum.needleState[canvasId] || 0;
        const smooth = targetNorm > prev ? prev + (targetNorm - prev) * 0.42 : prev + (targetNorm - prev) * 0.18;
        drawSpectrum.needleState[canvasId] = smooth;
        if (meterState[canvasId])
            meterState[canvasId].vu = smooth;
        const needleAng = startAng + (endAng - startAng) * smooth;
        const tipX = cx + Math.cos(needleAng) * (radius + 6);
        const tipY = cy + Math.sin(needleAng) * (radius + 6);
        g.beginPath();
        g.moveTo(cx + 3, cy + 3);
        g.lineTo(tipX + 3, tipY + 3);
        g.strokeStyle = "rgba(15,23,42,0.28)";
        g.lineWidth = 3;
        g.stroke();
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(tipX, tipY);
        g.strokeStyle = "#0f172a";
        g.lineWidth = 2.3;
        g.lineCap = "round";
        g.stroke();
        g.beginPath();
        g.arc(cx, cy - 6, 12, 0, Math.PI * 2);
        g.fillStyle = "#1e293b";
        g.fill();
        const ledX = mx + mw - 16, ledY = my + 16;
        g.beginPath();
        g.arc(ledX, ledY, 5, 0, Math.PI * 2);
        g.fillStyle = isPeak ? "#ef4444" : "#78350f";
        g.fill();
        if (isPeak) {
            g.shadowColor = "#ef4444";
            g.shadowBlur = 10;
            g.fill();
            g.shadowBlur = 0;
        }
        g.fillStyle = "#451a03";
        g.font = "700 7.5px \"JetBrains Mono\", monospace";
        g.fillText("PEAK", ledX, ledY + 12);
        g.restore();
    }
    function measureStereo(tap) {
        if (!tap)
            return null;
        const len = tap.left.fftSize;
        const lBuf = new Uint8Array(len);
        const rBuf = new Uint8Array(len);
        tap.left.getByteTimeDomainData(lBuf);
        tap.right.getByteTimeDomainData(rBuf);
        let pkL = 0, pkR = 0, sumL = 0, sumR = 0, xy = 0;
        for (let i = 0; i < len; i++) {
            const l = (lBuf[i] - 128) / 128;
            const r = (rBuf[i] - 128) / 128;
            if (Math.abs(l) > pkL)
                pkL = Math.abs(l);
            if (Math.abs(r) > pkR)
                pkR = Math.abs(r);
            sumL += l * l;
            sumR += r * r;
            xy += l * r;
        }
        const rmsL = Math.sqrt(sumL / len);
        const rmsR = Math.sqrt(sumR / len);
        const corr = (sumL > 1e-9 && sumR > 1e-9) ? Math.max(-1, Math.min(1, xy / Math.sqrt(sumL * sumR))) : 1;
        return {
            lBuf, rBuf, len,
            peakLDb: pkL > 1e-5 ? 20 * Math.log10(pkL) : -60,
            peakRDb: pkR > 1e-5 ? 20 * Math.log10(pkR) : -60,
            rmsLDb: rmsL > 1e-5 ? 20 * Math.log10(rmsL) : -60,
            rmsRDb: rmsR > 1e-5 ? 20 * Math.log10(rmsR) : -60,
            corr
        };
    }
    function drawVuMeters(g, w, h, stereo, canvasId, accentColor) {
        const st = meterState[canvasId];
        const targetL = stereo ? Math.max(-48, Math.min(0, stereo.peakLDb)) : -48;
        const targetR = stereo ? Math.max(-48, Math.min(0, stereo.peakRDb)) : -48;
        st.ppmL = targetL > st.ppmL ? targetL : Math.max(-48, st.ppmL - 1.15);
        st.ppmR = targetR > st.ppmR ? targetR : Math.max(-48, st.ppmR - 1.15);
        if (st.ppmL >= st.holdL)
            st.holdL = st.ppmL;
        else
            st.holdL = Math.max(-48, st.holdL - 0.25);
        if (st.ppmR >= st.holdR)
            st.holdR = st.ppmR;
        else
            st.holdR = Math.max(-48, st.holdR - 0.25);
        const padX = 22, padY = 20, barW = w - padX * 2, barH = 26;
        const dbToX = d => padX + ((d + 48) / 48) * barW;
        g.fillStyle = "#94a3b8";
        g.font = "700 10px \"JetBrains Mono\", monospace";
        g.fillText("PEAK PROGRAMME METER (dBFS)", padX, padY);
        const maxPeak = Math.max(st.holdL, st.holdR);
        g.fillStyle = maxPeak > -0.5 ? "#ef4444" : accentColor;
        g.textAlign = "right";
        g.fillText(`MAX PEAK: ${maxPeak <= -47.5 ? "-∞" : maxPeak.toFixed(1)} dBFS`, w - padX, padY);
        g.textAlign = "left";
        const drawChannel = (label, valDb, holdDb, y) => {
            g.fillStyle = "#cbd5e1";
            g.font = "700 11px \"JetBrains Mono\", monospace";
            g.fillText(label, padX, y - 6);
            g.textAlign = "right";
            g.fillStyle = valDb > -1 ? "#ef4444" : "#94a3b8";
            g.fillText(`${valDb <= -47.5 ? "-∞" : valDb.toFixed(1)} dB`, w - padX, y - 6);
            g.textAlign = "left";
            roundedRect(g, padX, y, barW, barH, 5);
            g.fillStyle = "#08101e";
            g.fill();
            g.strokeStyle = "rgba(255,255,255,0.08)";
            g.lineWidth = 1;
            g.stroke();
            const segs = 48;
            const gap = 2;
            const segW = (barW - 8 - (segs - 1) * gap) / segs;
            const activeSegs = Math.round(((valDb + 48) / 48) * segs);
            const holdSeg = Math.round(((holdDb + 48) / 48) * segs);
            for (let s = 0; s < segs; s++) {
                const sx = padX + 4 + s * (segW + gap);
                const segDb = -48 + (s / segs) * 48;
                let col = "#10b981";
                if (segDb >= -3)
                    col = "#ef4444";
                else if (segDb >= -12)
                    col = "#f59e0b";
                else if (segDb >= -24)
                    col = "#38e8ff";
                if (s < activeSegs) {
                    g.fillStyle = col;
                    g.fillRect(sx, y + 4, segW, barH - 8);
                }
                else if (s === holdSeg && holdDb > -47) {
                    g.fillStyle = "#ffffff";
                    g.fillRect(sx, y + 3, segW, barH - 6);
                }
                else {
                    g.fillStyle = "rgba(255,255,255,0.04)";
                    g.fillRect(sx, y + 4, segW, barH - 8);
                }
            }
        };
        drawChannel("CANAL L (ESQUERDA)", st.ppmL, st.holdL, 48);
        drawChannel("CANAL R (DIREITA)", st.ppmR, st.holdR, 106);
        const scaleMarks = [-48, -36, -24, -18, -12, -6, -3, 0];
        g.font = "600 9.5px \"JetBrains Mono\", monospace";
        g.textAlign = "center";
        scaleMarks.forEach(m => {
            const x = dbToX(m);
            g.strokeStyle = m >= -3 ? "rgba(239,68,68,0.6)" : "rgba(148,163,184,0.35)";
            g.beginPath();
            g.moveTo(x, 146);
            g.lineTo(x, 153);
            g.stroke();
            g.fillStyle = m >= -3 ? "#f87171" : "#7d91ad";
            g.fillText(String(m), x, 165);
        });
        g.textAlign = "left";
    }
    function drawStereoScope(g, w, h, stereo, accentColor) {
        const scopeW = w - 86;
        const cx = scopeW * 0.5, cy = h * 0.52;
        const rad = Math.min(scopeW * 0.42, h * 0.42);
        g.strokeStyle = "rgba(56,232,255,0.14)";
        g.lineWidth = 1;
        [0.5, 1.0].forEach(rMult => {
            g.beginPath();
            g.arc(cx, cy, rad * rMult, 0, Math.PI * 2);
            g.stroke();
        });
        const diag = rad * 0.707;
        g.strokeStyle = "rgba(255,255,255,0.12)";
        g.beginPath();
        g.moveTo(cx - diag, cy - diag);
        g.lineTo(cx + diag, cy + diag);
        g.moveTo(cx + diag, cy - diag);
        g.lineTo(cx - diag, cy + diag);
        g.moveTo(cx, cy - rad);
        g.lineTo(cx, cy + rad);
        g.stroke();
        g.fillStyle = "#94a3b8";
        g.font = "700 9.5px \"JetBrains Mono\", monospace";
        g.textAlign = "center";
        g.fillText("+MID", cx, cy - rad - 6);
        g.fillText("L", cx - diag - 10, cy - diag - 3);
        g.fillText("R", cx + diag + 10, cy - diag - 3);
        g.textAlign = "left";
        if (stereo) {
            g.save();
            g.strokeStyle = accentColor;
            g.shadowColor = accentColor;
            g.shadowBlur = 8;
            g.lineWidth = 1.5;
            g.beginPath();
            const step = 2;
            for (let i = 0; i < stereo.len; i += step) {
                const l = (stereo.lBuf[i] - 128) / 128;
                const r = (stereo.rBuf[i] - 128) / 128;
                const mid = (l + r) * 0.707;
                const side = (l - r) * 0.707;
                const px = cx + side * rad * 1.25;
                const py = cy - mid * rad * 1.25;
                if (i === 0)
                    g.moveTo(px, py);
                else
                    g.lineTo(px, py);
            }
            g.stroke();
            g.restore();
        }
        const barX = w - 64, barY = 24, barW = 18, barH = h - 52;
        roundedRect(g, barX, barY, barW, barH, 5);
        g.fillStyle = "#08101e";
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.14)";
        g.stroke();
        const midY = barY + barH * 0.5;
        g.strokeStyle = "rgba(255,255,255,0.28)";
        g.beginPath();
        g.moveTo(barX, midY);
        g.lineTo(barX + barW, midY);
        g.stroke();
        const corr = stereo ? stereo.corr : 1;
        const indicatorY = midY - (corr * (barH * 0.46));
        g.fillStyle = corr < 0 ? "#ef4444" : (corr < 0.3 ? "#f59e0b" : "#10b981");
        g.fillRect(barX + 3, indicatorY - 4, barW - 6, 8);
        g.font = "700 9px \"JetBrains Mono\", monospace";
        g.fillStyle = "#34d399";
        g.fillText("+1", barX + barW + 5, barY + 8);
        g.fillStyle = "#94a3b8";
        g.fillText(" 0", barX + barW + 5, midY + 3);
        g.fillStyle = "#f87171";
        g.fillText("-1", barX + barW + 5, barY + barH);
        g.fillStyle = "#cbd5e1";
        g.fillText(`FASE ${corr.toFixed(2)}`, barX - 10, h - 10);
    }
    function drawLoudness(g, w, h, stereo, canvasId, accentColor) {
        const st = meterState[canvasId];
        const meanRmsDb = stereo ? 10 * Math.log10(Math.max(1e-12, 0.5 * (Math.pow(10, stereo.rmsLDb / 10) + Math.pow(10, stereo.rmsRDb / 10)))) : -55;
        const instLufs = meanRmsDb <= -52 ? -45 : Math.max(-45, Math.min(0, meanRmsDb - 0.691 + 1.2));
        st.lufsMom += (instLufs - st.lufsMom) * 0.22;
        st.lufsShort += (instLufs - st.lufsShort) * 0.06;
        const targetLufs = +(($("platform") || { value: -14 }).value);
        const cx = w * 0.34, cy = h * 0.56, rad = Math.min(w * 0.26, h * 0.36);
        const startA = Math.PI * 0.78, endA = Math.PI * 2.22;
        g.beginPath();
        g.arc(cx, cy, rad, startA, endA);
        g.strokeStyle = "#132036";
        g.lineWidth = 14;
        g.lineCap = "round";
        g.stroke();
        const normMom = Math.max(0, Math.min(1, (st.lufsMom + 36) / 36));
        const normTarget = Math.max(0, Math.min(1, (targetLufs + 36) / 36));
        const grad = g.createLinearGradient(cx - rad, cy, cx + rad, cy);
        grad.addColorStop(0, "#10b981");
        grad.addColorStop(0.65, "#38e8ff");
        grad.addColorStop(0.88, "#f59e0b");
        grad.addColorStop(1, "#ef4444");
        g.beginPath();
        g.arc(cx, cy, rad, startA, startA + (endA - startA) * normMom);
        g.strokeStyle = grad;
        g.lineWidth = 14;
        g.lineCap = "round";
        g.stroke();
        const tAng = startA + (endA - startA) * normTarget;
        g.beginPath();
        g.moveTo(cx + Math.cos(tAng) * (rad - 11), cy + Math.sin(tAng) * (rad - 11));
        g.lineTo(cx + Math.cos(tAng) * (rad + 11), cy + Math.sin(tAng) * (rad + 11));
        g.strokeStyle = "#ffffff";
        g.lineWidth = 2.5;
        g.stroke();
        g.textAlign = "center";
        g.fillStyle = "#f8fafc";
        g.font = "800 20px \"JetBrains Mono\", monospace";
        g.fillText(st.lufsMom <= -44 ? "—" : st.lufsMom.toFixed(1), cx, cy + 4);
        g.fillStyle = "#94a3b8";
        g.font = "700 9.5px \"JetBrains Mono\", monospace";
        g.fillText("LUFS MOMENTÂNEO", cx, cy + 20);
        g.fillStyle = accentColor;
        g.fillText(`ALVO: ${targetLufs} LUFS`, cx, h - 12);
        g.textAlign = "left";
        const rx = w * 0.64, rw = w * 0.31;
        g.fillStyle = "#08101e";
        roundedRect(g, rx, 18, rw, h - 36, 8);
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.08)";
        g.stroke();
        g.fillStyle = "#7d91ad";
        g.font = "700 9px \"JetBrains Mono\", monospace";
        g.fillText("SHORT-TERM (3s)", rx + 12, 38);
        g.fillStyle = "#fde68a";
        g.font = "700 16px \"JetBrains Mono\", monospace";
        g.fillText(`${st.lufsShort <= -44 ? "—" : st.lufsShort.toFixed(1)} LUFS`, rx + 12, 58);
        const tpVal = stereo ? Math.max(stereo.peakLDb, stereo.peakRDb) : -60;
        g.fillStyle = "#7d91ad";
        g.font = "700 9px \"JetBrains Mono\", monospace";
        g.fillText("TRUE PEAK EST.", rx + 12, 84);
        g.fillStyle = tpVal > -1 ? "#ef4444" : "#34d399";
        g.font = "700 15px \"JetBrains Mono\", monospace";
        g.fillText(`${tpVal <= -58 ? "—" : tpVal.toFixed(1)} dBTP`, rx + 12, 104);
        const bTop = 120, bH = h - 146;
        const lNorm = stereo ? Math.max(0, Math.min(1, (stereo.rmsLDb + 48) / 48)) : 0;
        const rNorm = stereo ? Math.max(0, Math.min(1, (stereo.rmsRDb + 48) / 48)) : 0;
        g.fillStyle = "#132036";
        g.fillRect(rx + 14, bTop, 16, bH);
        g.fillRect(rx + 38, bTop, 16, bH);
        g.fillStyle = "#38e8ff";
        g.fillRect(rx + 14, bTop + bH * (1 - lNorm), 16, bH * lNorm);
        g.fillStyle = "#a855f7";
        g.fillRect(rx + 38, bTop + bH * (1 - rNorm), 16, bH * rNorm);
        g.fillStyle = "#94a3b8";
        g.font = "700 9px \"JetBrains Mono\", monospace";
        g.fillText("L   R", rx + 17, h - 14);
    }
    function drawVintageMeters(g, w, h, stereo, accentColor) {
        const cx = w * 0.5, cy = h * 0.78;
        const rad = Math.min(w * 0.40, h * 0.64);
        g.strokeStyle = "rgba(56,232,255,0.16)";
        g.lineWidth = 1;
        [0.45, 0.75, 1.0].forEach(m => {
            g.beginPath();
            g.arc(cx, cy, rad * m, Math.PI, Math.PI * 2);
            g.stroke();
        });
        [-Math.PI * 0.75, -Math.PI * 0.5, -Math.PI * 0.25].forEach(ang => {
            g.beginPath();
            g.moveTo(cx, cy);
            g.lineTo(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
            g.stroke();
        });
        g.fillStyle = "#94a3b8";
        g.font = "700 10px \"JetBrains Mono\", monospace";
        g.textAlign = "center";
        g.fillText("L (ESQ)", cx - rad * 0.82, cy - rad * 0.62);
        g.fillText("CENTRO (MONO)", cx, cy - rad - 8);
        g.fillText("R (DIR)", cx + rad * 0.82, cy - rad * 0.62);
        g.textAlign = "left";
        if (stereo) {
            const bins = 32;
            const step = Math.max(1, Math.floor(stereo.len / bins));
            g.save();
            g.fillStyle = withAlpha(accentColor, 0.34);
            g.strokeStyle = accentColor;
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(cx, cy);
            for (let b = 0; b < bins; b++) {
                let sumL = 0, sumR = 0;
                for (let k = 0; k < step; k++) {
                    const idx = b * step + k;
                    if (idx < stereo.len) {
                        sumL += Math.abs((stereo.lBuf[idx] - 128) / 128);
                        sumR += Math.abs((stereo.rBuf[idx] - 128) / 128);
                    }
                }
                const avgL = sumL / step, avgR = sumR / step;
                const mag = Math.min(1, Math.sqrt(avgL * avgL + avgR * avgR) * 1.8);
                const pan = (avgL + avgR) > 1e-5 ? (avgR - avgL) / (avgL + avgR) : 0;
                const ang = -Math.PI * 0.5 + pan * (Math.PI * 0.42);
                const px = cx + Math.cos(ang) * rad * mag;
                const py = cy + Math.sin(ang) * rad * mag;
                g.lineTo(px, py);
            }
            g.closePath();
            g.fill();
            g.stroke();
            g.restore();
        }
        const widthPct = stereo ? Math.round(Math.max(0, Math.min(100, (1 - stereo.corr) * 50))) : 0;
        g.fillStyle = "#cbd5e1";
        g.font = "700 10px \"JetBrains Mono\", monospace";
        g.fillText(`LARGURA ESTÉREO: ${widthPct}%`, 16, h - 12);
        g.textAlign = "right";
        g.fillStyle = accentColor;
        g.fillText(`CORRELAÇÃO: ${(stereo ? stereo.corr : 1).toFixed(2)}`, w - 16, h - 12);
        g.textAlign = "left";
    }
    function drawWaterfall(g, w, h, analyser, canvasId) {
        const st = meterState[canvasId];
        if (!st.wfCanvas) {
            st.wfCanvas = document.createElement("canvas");
            st.wfCanvas.width = w;
            st.wfCanvas.height = h;
            const wg = st.wfCanvas.getContext("2d");
            wg.fillStyle = "#03070e";
            wg.fillRect(0, 0, w, h);
        }
        const wg = st.wfCanvas.getContext("2d");
        if (analyser) {
            wg.drawImage(st.wfCanvas, -2, 0);
            const data = new Uint8Array(analyser.frequencyBinCount);
            analyser.getByteFrequencyData(data);
            const maxBin = Math.floor(data.length * 0.72);
            for (let y = 0; y < h; y++) {
                const normY = 1 - (y / h);
                const bin = Math.min(maxBin - 1, Math.floor(Math.pow(normY, 1.65) * maxBin));
                const v = (data[bin] || 0) / 255;
                let r = 3, gr = 7, b = 14;
                if (v > 0.05) {
                    if (v < 0.35) {
                        const t = v / 0.35;
                        r = Math.round(45 * t);
                        gr = Math.round(12 * t);
                        b = Math.round(110 * t);
                    }
                    else if (v < 0.68) {
                        const t = (v - 0.35) / 0.33;
                        r = Math.round(45 + 185 * t);
                        gr = Math.round(12 + 60 * t);
                        b = Math.round(110 - 70 * t);
                    }
                    else {
                        const t = (v - 0.68) / 0.32;
                        r = Math.round(230 + 25 * t);
                        gr = Math.round(72 + 183 * t);
                        b = Math.round(40 + 190 * t);
                    }
                }
                wg.fillStyle = `rgb(${r},${gr},${b})`;
                wg.fillRect(w - 2, y, 2, 1);
            }
        }
        g.drawImage(st.wfCanvas, 0, 0, w, h);
        g.fillStyle = "rgba(255,255,255,0.65)";
        g.font = "600 9px \"JetBrains Mono\", monospace";
        ["16 kHz", "4 kHz", "1 kHz", "250 Hz", "50 Hz"].forEach((lbl, idx) => {
            g.fillText(lbl, 8, 16 + idx * ((h - 24) / 4));
        });
    }
    function drawScope(canvasId, tapOrAnalyser, primaryColor) {
        const canvas = $(canvasId);
        if (!canvas)
            return;
        const g = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
        const isAfter = canvasId === "afterScope";
        const secondaryColor = isAfter ? "#38e8ff" : "#6366f1";
        const analyser = tapOrAnalyser ? (tapOrAnalyser.sum || tapOrAnalyser) : null;
        const stereo = (tapOrAnalyser && tapOrAnalyser.left && tapOrAnalyser.right) ? measureStereo(tapOrAnalyser) : null;
        if (vizMode === "vintage") {
            g.clearRect(0, 0, w, h);
            g.fillStyle = "#03070e";
            g.fillRect(0, 0, w, h);
            drawSpectrum(g, w, h, analyser, canvasId, primaryColor);
            return;
        }
        g.clearRect(0, 0, w, h);
        g.fillStyle = "#03070e";
        g.fillRect(0, 0, w, h);
        if (vizMode === "ppm") {
            drawVuMeters(g, w, h, stereo, canvasId, primaryColor);
            return;
        }
        if (vizMode === "goniometer") {
            drawStereoScope(g, w, h, stereo, primaryColor);
            return;
        }
        if (vizMode === "lufs") {
            drawLoudness(g, w, h, stereo, canvasId, primaryColor);
            return;
        }
        if (vizMode === "stereo") {
            drawVintageMeters(g, w, h, stereo, primaryColor);
            return;
        }
        if (vizMode === "spectrogram") {
            drawWaterfall(g, w, h, analyser, canvasId);
            return;
        }
        g.strokeStyle = "rgba(56,232,255,.07)";
        g.lineWidth = 1;
        for (let y = 25; y < h; y += 30) {
            g.beginPath();
            g.moveTo(0, y);
            g.lineTo(w, y);
            g.stroke();
        }
        for (let x = 64; x < w; x += 64) {
            g.beginPath();
            g.moveTo(x, 0);
            g.lineTo(x, h);
            g.stroke();
        }
        if (!analyser) {
            g.fillStyle = "#5c7491";
            g.font = "600 13px \"JetBrains Mono\", monospace";
            g.fillText("INICIE A PRÉVIA PARA VISUALIZAR", 20, h / 2 + 4);
            return;
        }
        if (vizMode === "lines") {
            const timeData = new Uint8Array(analyser.fftSize);
            analyser.getByteTimeDomainData(timeData);
            g.strokeStyle = "rgba(255,255,255,.08)";
            g.beginPath();
            g.moveTo(0, h / 2);
            g.lineTo(w, h / 2);
            g.stroke();
            let triggerIdx = 0;
            for (let i = 1; i < timeData.length * 0.5; i++) {
                if (timeData[i - 1] < 128 && timeData[i] >= 128) {
                    triggerIdx = i;
                    break;
                }
            }
            const drawLen = Math.floor(timeData.length * 0.5);
            g.save();
            g.shadowColor = primaryColor;
            g.shadowBlur = 10;
            g.strokeStyle = primaryColor;
            g.lineWidth = 2.2;
            g.beginPath();
            const slice = w / drawLen;
            for (let i = 0; i < drawLen; i++) {
                const v = (timeData[triggerIdx + i] - 128) / 128;
                const y = h / 2 + v * (h * .44);
                if (i === 0)
                    g.moveTo(0, y);
                else
                    g.lineTo(i * slice, y);
            }
            g.stroke();
            g.restore();
            return;
        }
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        const bars = 64;
        const maxBin = Math.floor(data.length * 0.72);
        const valsArr = new Float32Array(bars);
        for (let i = 0; i < bars; i++) {
            const start = Math.floor(Math.pow(i / bars, 1.45) * maxBin);
            const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / bars, 1.45) * maxBin));
            let sum = 0;
            for (let j = start; j < end; j++)
                sum += data[j] || 0;
            valsArr[i] = (sum / (end - start)) / 255;
        }
        if (vizMode === "bars") {
            const gap = 3, bw = (w - gap * (bars - 1)) / bars;
            const holds = peakHold[canvasId];
            for (let i = 0; i < bars; i++) {
                const v = valsArr[i];
                const bar = Math.max(2, v * (h - 16));
                if (bar > holds[i])
                    holds[i] = bar;
                else
                    holds[i] = Math.max(2, holds[i] - 1.2);
                const x = i * (bw + gap);
                const grad = g.createLinearGradient(0, h - bar, 0, h);
                grad.addColorStop(0, primaryColor);
                grad.addColorStop(.65, secondaryColor);
                grad.addColorStop(1, "rgba(15,23,42,.4)");
                g.fillStyle = grad;
                g.fillRect(x, h - bar, bw, bar);
                g.fillStyle = "#ffffff";
                g.fillRect(x, h - holds[i] - 2, bw, 2);
            }
        }
        else if (vizMode === "spectrum") {
            g.save();
            const grad = g.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, isAfter ? "rgba(168,85,247,.55)" : "rgba(56,232,255,.55)");
            grad.addColorStop(1, "rgba(3,7,14,.02)");
            g.beginPath();
            g.moveTo(0, h);
            for (let i = 0; i < bars; i++) {
                const x = (i / (bars - 1)) * w;
                const y = h - Math.max(2, valsArr[i] * (h - 18));
                if (i === 0)
                    g.lineTo(x, y);
                else {
                    const prevX = ((i - 1) / (bars - 1)) * w;
                    const prevY = h - Math.max(2, valsArr[i - 1] * (h - 18));
                    g.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
                }
            }
            g.lineTo(w, h);
            g.closePath();
            g.fillStyle = grad;
            g.fill();
            g.shadowColor = primaryColor;
            g.shadowBlur = 10;
            g.strokeStyle = primaryColor;
            g.lineWidth = 2.2;
            g.beginPath();
            for (let i = 0; i < bars; i++) {
                const x = (i / (bars - 1)) * w;
                const y = h - Math.max(2, valsArr[i] * (h - 18));
                if (i === 0)
                    g.moveTo(x, y);
                else
                    g.lineTo(x, y);
            }
            g.stroke();
            g.restore();
            g.fillStyle = "rgba(148,163,184,0.65)";
            g.font = "600 9px \"JetBrains Mono\", monospace";
            ["40 Hz", "160 Hz", "650 Hz", "2.5 kHz", "12 kHz"].forEach((lbl, idx) => {
                g.fillText(lbl, 12 + idx * ((w - 64) / 4), h - 6);
            });
        }
        else if (vizMode === "dots") {
            const stepX = w / (bars - 1);
            const holds = peakHold[canvasId];
            for (let i = 0; i < bars; i++) {
                const v = valsArr[i];
                const y = h - 14 - v * (h - 28);
                if (v * (h - 28) > holds[i])
                    holds[i] = v * (h - 28);
                else
                    holds[i] = Math.max(0, holds[i] - 1.1);
                const x = i * stepX;
                const r = 2.2 + v * 5.5;
                g.save();
                g.shadowColor = primaryColor;
                g.shadowBlur = 10;
                g.fillStyle = v > 0.7 ? "#ffffff" : primaryColor;
                g.beginPath();
                g.arc(x, y, r, 0, Math.PI * 2);
                g.fill();
                g.restore();
                g.fillStyle = "rgba(255,255,255,0.65)";
                g.beginPath();
                g.arc(x, h - 14 - holds[i] - 5, 1.5, 0, Math.PI * 2);
                g.fill();
            }
        }
    }
    let headerPhase = 0, smoothBeat = 0, hueAngle = 45, headerFreqBuf = null;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const compactDisplay = matchMedia('(max-width:1023px), (pointer:coarse)');
    let headerVisible = false, headerFrame = 0, lastHeaderFrame = -Infinity;
    function scheduleHeader() {
        cancelAnimationFrame(headerFrame);
        if (headerVisible && !document.hidden && !motion.matches)
            headerFrame = requestAnimationFrame(animateHeader);
    }
    new IntersectionObserver(([entry]) => {
        headerVisible = entry.isIntersecting;
        scheduleHeader();
    }).observe($("appHeader"));
    document.addEventListener('visibilitychange', scheduleHeader);
    motion.addEventListener('change', scheduleHeader);
    function animateHeader(now) {
        headerFrame = requestAnimationFrame(animateHeader);
        if (now - lastHeaderFrame < (compactDisplay.matches ? 50 : 16)) return;
        lastHeaderFrame = now;
        const headerEl = $("appHeader");
        const canvas = $("headerPulseCanvas");
        const rect = headerEl.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(1, Math.floor(rect.width * dpr));
        const targetH = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
        let rawBeat = 0;
        const activeAnalyser = (playing && nodes && nodes.postAnalyser) ? nodes.postAnalyser : (isRecording && recAnalyser ? recAnalyser : null);
        if (activeAnalyser) {
            if (!headerFreqBuf || headerFreqBuf.length !== activeAnalyser.frequencyBinCount) {
                headerFreqBuf = new Uint8Array(activeAnalyser.frequencyBinCount);
            }
            activeAnalyser.getByteFrequencyData(headerFreqBuf);
            let weightedSum = 0, weightTotal = 0;
            const maxBin = Math.min(14, headerFreqBuf.length - 1);
            for (let i = 0; i <= maxBin; i++) {
                const w = 1.4 - (i * 0.06);
                weightedSum += (headerFreqBuf[i] / 255) * w;
                weightTotal += w;
            }
            const avg = weightTotal > 0 ? weightedSum / weightTotal : 0;
            rawBeat = Math.pow(Math.max(0, (avg - 0.14) / 0.86), 1.35);
        }
        else {
            rawBeat = 0.05 + 0.045 * Math.sin(now * 0.0014);
        }
        const coeff = rawBeat > smoothBeat ? 0.26 : 0.085;
        smoothBeat += (rawBeat - smoothBeat) * coeff;
        headerPhase += 0.014 + smoothBeat * 0.048;
        hueAngle = (hueAngle + 0.32 + smoothBeat * 1.65) % 360;
        headerEl.style.setProperty("--beat", smoothBeat.toFixed(4));
        headerEl.style.setProperty("--hue", hueAngle.toFixed(1));
        headerEl.style.setProperty("--glow-alpha", (0.16 + smoothBeat * 0.44).toFixed(3));
        const g = canvas.getContext("2d");
        const w = canvas.width, h = canvas.height;
        g.clearRect(0, 0, w, h);
        g.save();
        g.globalCompositeOperation = "screen";
        const waveConfigs = [
            { freq: 0.0055, speed: 1.00, phaseOff: 0.0, hueShift: 0, alpha: 0.20, ampBase: 0.22 },
            { freq: 0.0087, speed: -0.78, phaseOff: 1.9, hueShift: 85, alpha: 0.17, ampBase: 0.18 },
            { freq: 0.0131, speed: 1.24, phaseOff: 3.7, hueShift: 175, alpha: 0.15, ampBase: 0.15 }
        ];
        const stepX = Math.max(4, Math.floor(6 * dpr));
        waveConfigs.forEach((wc, idx) => {
            const localHue = (hueAngle + wc.hueShift) % 360;
            const foilGrad = g.createLinearGradient(0, 0, w, h * 0.35);
            const aFill = wc.alpha * (0.42 + smoothBeat * 1.45);
            foilGrad.addColorStop(0, `hsla(${localHue}, 95%, 66%, 0)`);
            foilGrad.addColorStop(0.5, `hsla(${(localHue + 90) % 360}, 96%, 72%, ${(aFill * 1.2).toFixed(3)})`);
            foilGrad.addColorStop(1, `hsla(${(localHue + 240) % 360}, 95%, 66%, 0)`);
            const amp = h * wc.ampBase * (0.35 + smoothBeat * 1.35);
            const baseY = h * (0.46 + idx * 0.05);
            const p = headerPhase * wc.speed + wc.phaseOff;
            g.beginPath();
            g.moveTo(0, h);
            for (let x = 0; x <= w + stepX; x += stepX) {
                const nx = x / dpr;
                const y = baseY + (Math.sin(nx * wc.freq + p) * 0.6 + Math.sin(nx * (wc.freq * 1.73) - p * 0.83 + idx) * 0.4) * amp;
                g.lineTo(x, y);
            }
            g.lineTo(w, h);
            g.closePath();
            g.fillStyle = foilGrad;
            g.fill();
        });
        g.restore();
    }
    function readAudioFile(file) {
        if (file.arrayBuffer)
            return file.arrayBuffer();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error || new Error("Falha ao ler arquivo"));
            reader.readAsArrayBuffer(file);
        });
    }
    function decodeAudio(audioCtx, ab) {
        return new Promise((resolve, reject) => {
            try {
                const p = audioCtx.decodeAudioData(ab, res => resolve(res), err => reject(err || new Error("Erro ao decodificar")));
                if (p && typeof p.then === "function")
                    p.then(resolve).catch(reject);
            }
            catch (e) {
                reject(e);
            }
        });
    }
    async function openAudioFile(f) {
        if (!f)
            return;
        try {
            if (isRecording)
                await stopRecording();
            await stopPlayback(true);
            buffer = null;
            analysis = null;
            setStatus("Abrindo e decodificando \"" + f.name + "\"…");
            setText("fileInfo", "Carregando: " + f.name + " (" + (f.size / 1048576).toFixed(2) + " MB)…");
            const arrayBuf = await readAudioFile(f);
            const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            let decoded;
            if (OfflineCtx) {
                const decCtx = new OfflineCtx(2, 44100, 44100);
                decoded = await decodeAudio(decCtx, arrayBuf);
            }
            else {
                const ac = await getAudioContext();
                decoded = await decodeAudio(ac, arrayBuf);
            }
            buffer = decoded;
            drawWaveform(buffer);
            const detBpm = detectBpm(buffer);
            const detKey = detectKey(buffer);
            ptState.origBpm = detBpm;
            ptState.targetBpm = detBpm;
            ptState.origKeyIdx = detKey.index;
            ptState.origMode = detKey.mode;
            ptState.origKeyLabel = detKey.label;
            ptState.semitones = 0;
            ptState.cents = 0;
            ["peak", "rms", "crest", "duration", "lowMetric", "midMetric", "highMetric", "stereoMetric"].forEach(id => setText(id, "—"));
            setText("bpmMetric", detBpm.toFixed(1) + " BPM");
            setText("keyMetric", detKey.label);
            ["targetBpm", "bpmDownBtn", "bpmUpBtn", "resetBpmBtn", "semitone", "cents", "ptMode", "resetPtAllBtn"].forEach(id => setDisabled(id, false));
            updatePitchTempo("none");
            setHtml("suggestion", `<strong>NOVA MÚSICA CARREGADA</strong><div class="note">BPM (${detBpm.toFixed(1)}) e Tonalidade (${detKey.label}) detectados. Clique em "ANALISAR E SUGERIR" ou inicie a prévia sonora imediatamente.</div>`);
            if (outUrl) {
                URL.revokeObjectURL(outUrl);
                outUrl = null;
            }
            const rp = $("resultPlayer");
            if (rp) {
                rp.pause();
                rp.removeAttribute("src");
                rp.hidden = true;
            }
            setText("resultInfo", '');
            const prog = $("progress");
            if (prog)
                prog.style.width = "0";
            setText("fileInfo", f.name + " · " + tm(buffer.duration) + " · " + buffer.numberOfChannels + " canal(is) · " + buffer.sampleRate + " Hz");
            setDisabled("analyze", false);
            setDisabled("play", false);
            setDisabled("bypass", false);
            setDisabled("render", false);
            setDisabled("download", true);
            setStatus("Áudio carregado com sucesso! Clique em \"ANALISAR E SUGERIR\" ou \"▶ OUVIR COM EFEITOS\".");
        }
        catch (err) {
            buffer = null;
            analysis = null;
            drawWaveform(null);
            ["analyze", "play", "bypass", "render", "download"].forEach(id => setDisabled(id, true));
            setText("fileInfo", "Falha ao ler arquivo.");
            setStatus("Erro ao decodificar o áudio (" + (err && err.message ? err.message : "formato não suportado") + "). Experimente WAV, MP3 ou M4A.");
        }
    }
    const fileInput = $("file");
    if (fileInput) {
        fileInput.addEventListener("click", e => { e.stopPropagation(); fileInput.value = ''; });
        fileInput.addEventListener("change", e => {
            const f = e.target.files && e.target.files[0];
            if (f)
                openAudioFile(f);
        });
    }
    $("mobilePickBtn")?.addEventListener("click", () => {
        if (fileInput) {
            fileInput.value = '';
            fileInput.click();
        }
    });
    const dropZone = $("dropZone");
    if (dropZone) {
        dropZone.addEventListener("click", e => {
            if (e.target !== fileInput && fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
        ["dragenter", "dragover"].forEach(evt => dropZone.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add("dragover");
        }));
        ["dragleave", "drop"].forEach(evt => dropZone.addEventListener(evt, e => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove("dragover");
        }));
        dropZone.addEventListener("drop", e => {
            const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            if (f)
                openAudioFile(f);
        });
    }
    function measureLevels(b) {
        let peak = 0, sum = 0, n = 0;
        // javascript-obfuscator:disable
        for (let c = 0; c < b.numberOfChannels; c++) {
            let a = b.getChannelData(c);
            for (let i = 0; i < a.length; i++) {
                const x = a[i];
                peak = Math.max(peak, Math.abs(x));
                sum += x * x;
                n++;
            }
        }
        // javascript-obfuscator:enable
        let p = db(peak), r = db(Math.sqrt(sum / Math.max(n, 1)));
        return { peak: p, rms: r, crest: p - r };
    }
    async function measureLufs(b) {
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const off = new OfflineCtx(b.numberOfChannels, b.length, b.sampleRate), src = off.createBufferSource();
        src.buffer = b;
        const hp = off.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 38;
        hp.Q.value = .5;
        const shelf = off.createBiquadFilter();
        shelf.type = "highshelf";
        shelf.frequency.value = 1681;
        shelf.gain.value = 4;
        src.connect(hp);
        hp.connect(shelf);
        shelf.connect(off.destination);
        src.start();
        const weighted = await off.startRendering();
        const chans = Array.from({ length: weighted.numberOfChannels }, (_, c) => weighted.getChannelData(c));
        const block = Math.max(1, Math.floor(weighted.sampleRate * .4)), hop = Math.max(1, Math.floor(block * .25)), energies = [];
        // javascript-obfuscator:disable
        for (let start = 0; start + block <= weighted.length; start += hop) {
            let e = 0;
            for (const ch of chans) {
                let sum = 0;
                for (let i = start; i < start + block; i++)
                    sum += ch[i] * ch[i];
                e += sum / block;
            }
            e /= chans.length;
            const l = -.691 + 10 * Math.log10(Math.max(e, 1e-15));
            if (l > -70)
                energies.push({ e, l });
        }
        // javascript-obfuscator:enable
        if (!energies.length) {
            let e = 0;
            // javascript-obfuscator:disable
            for (const ch of chans) {
                let sum = 0;
                for (let i = 0; i < ch.length; i++)
                    sum += ch[i] * ch[i];
                e += sum / Math.max(1, ch.length);
            }
            // javascript-obfuscator:enable
            return -.691 + 10 * Math.log10(Math.max(e / chans.length, 1e-15));
        }
        const mean = a => a.reduce((s, x) => s + x.e, 0) / a.length;
        const ungated = mean(energies), relative = -.691 + 10 * Math.log10(Math.max(ungated, 1e-15)) - 10;
        const gated = energies.filter(x => x.l > relative);
        return gated.length ? -.691 + 10 * Math.log10(Math.max(mean(gated), 1e-15)) : -70;
    }
    async function measureBandRms(type, frequency, q = .8) {
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const off = new OfflineCtx(buffer.numberOfChannels, buffer.length, buffer.sampleRate), s = off.createBufferSource(), f = off.createBiquadFilter();
        s.buffer = buffer;
        f.type = type;
        f.frequency.value = frequency;
        f.Q.value = q;
        s.connect(f);
        f.connect(off.destination);
        s.start();
        return measureLevels(await off.startRendering()).rms;
    }
    function measureDynamics(b) {
        const ch = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), n = Math.min(24, Math.max(8, Math.floor(b.duration / 2))), rs = [], ps = [];
        // javascript-obfuscator:disable
        for (let k = 0; k < n; k++) {
            let a = Math.floor(k * b.length / n), z = Math.floor((k + 1) * b.length / n), sum = 0, count = 0, pk = 0;
            for (let c = 0; c < ch.length; c++)
                for (let i = a; i < z; i++) {
                    let x = ch[c][i];
                    sum += x * x;
                    count++;
                    pk = Math.max(pk, Math.abs(x));
                }
            rs.push(db(Math.sqrt(sum / Math.max(1, count))));
            ps.push(db(pk));
        }
        // javascript-obfuscator:enable
        const sorted = [...rs].sort((a, b) => a - b), pct = p => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] || -120;
        const spread = pct(.9) - pct(.1), transient = Math.max(0, Math.min(20, ps.reduce((s, p, i) => s + p - rs[i], 0) / n));
        let corr = 1, width = 0;
        if (ch.length > 1) {
            let xy = 0, xx = 0, yy = 0, step = Math.max(1, Math.floor(b.length / 50000));
            // javascript-obfuscator:disable
            for (let i = 0; i < b.length; i += step) {
                let l = ch[0][i], r = ch[1][i];
                xy += l * r;
                xx += l * l;
                yy += r * r;
            }
            // javascript-obfuscator:enable
            corr = xy / Math.sqrt(Math.max(1e-12, xx * yy));
            width = Math.max(0, Math.min(100, (1 - corr) * 50));
        }
        return { segmentSpread: spread, transient, correlation: corr, stereoWidth: width };
    }
    function chooseGenre(measured) {
        const g = ($("genre") || { value: "Automático pela análise" }).value;
        if (g === "Automático pela análise" && measured) {
            const subHeavy = measured.low > measured.mid + 1.5;
            const bright = measured.high > measured.mid;
            const dynamic = measured.crest > 12.5;
            if (subHeavy)
                return { low: .3, mid: -.15, high: .2, compression: .15, detected: "Grave / Urbano (Auto)" };
            if (dynamic && !bright)
                return { low: .15, mid: .2, high: .25, compression: 0, detected: "Acústico / Vocal (Auto)" };
            if (bright)
                return { low: .2, mid: 0, high: .1, compression: .1, detected: "Brilhante / Moderno (Auto)" };
            return { low: .15, mid: .1, high: .15, compression: .05, detected: "Equilibrado (Auto)" };
        }
        const p = {
            "Funk": [.8, -.4, .5, .35],
            "Sertanejo": [.35, .45, .6, .1],
            "Piseiro": [.7, -.2, .45, .3],
            "Pop": [.25, .15, .5, .2],
            "Gospel": [.2, .4, .45, -.15],
            "Trap": [.95, -.45, .35, .35],
            "Pagode": [.35, .5, .4, .1],
            "Rock": [.4, .65, .45, .25],
            "Eletrônica": [.85, -.3, .6, .35],
            "Neutro": [0, 0, 0, 0],
            "Automático pela análise": [0, 0, 0, 0]
        };
        const a = p[g] || p.Neutro;
        return { low: a[0], mid: a[1], high: a[2], compression: a[3], detected: g };
    }
    function setControl(id, val) {
        const el = $(id);
        if (el)
            el.value = val;
    }
    function applyAnalysis(shouldUpdateLive = true) {
        const target = +(($("platform") || { value: -14 }).value);
        const gVal = ($("genre") || { value: "Automático pela análise" }).value;
        setText("platformBadge", target + " LUFS");
        setText("genreBadge", gVal === "Automático pela análise" ? "AUTO" : gVal.toUpperCase());
        const rh = x => Math.round(x * 2) / 2;
        if (!analysis) {
            const baseProfile = chooseGenre(null);
            setControl("ratio", rh(Math.max(1.5, Math.min(5.5, 2.5 + baseProfile.compression * 2.5))));
            setControl("attack", baseProfile.compression > .25 ? 12 : baseProfile.compression < 0 ? 28 : 20);
            setControl("release", baseProfile.compression > .25 ? 85 : 110);
            setControl("blend", gVal === "Neutro" || gVal === "Automático pela análise" ? 100 : 90);
            setControl("sub", rh(Math.max(-3, Math.min(3, baseProfile.low * 1.2))));
            setControl("low", rh(Math.max(-3.5, Math.min(3.5, baseProfile.low * 1.8))));
            setControl("lowMid", rh(Math.max(-3, Math.min(3, -baseProfile.mid * 0.7))));
            setControl("mid", rh(Math.max(-3, Math.min(3, baseProfile.mid * 1.8))));
            setControl("presence", rh(Math.max(-3, Math.min(3, baseProfile.high * 0.8))));
            setControl("high", rh(Math.max(-3.5, Math.min(3.5, baseProfile.high * 1.8))));
            setControl("air", rh(Math.max(-3, Math.min(3, baseProfile.high * 1.2))));
            refreshControls();
            setText("profileSyncInfo", `⚡ Preset base ativo: ${baseProfile.detected} @ ${target} LUFS (pré-análise)`);
            if (shouldUpdateLive)
                updatePlaybackGraph();
            return;
        }
        const profile = chooseGenre(analysis);
        const crest = analysis.crest;
        const subAdj = Math.max(-3, Math.min(3, profile.low * 1.1));
        const lowAdj = Math.max(-3.5, Math.min(3.5, (analysis.mid - analysis.low - 2.5) * .16 + profile.low));
        const lowMidAdj = Math.max(-3, Math.min(3, -profile.mid * 0.6));
        const midAdj = Math.max(-3, Math.min(3, (((analysis.low + analysis.high) / 2) - analysis.mid - 1.5) * .12 + profile.mid));
        const presAdj = Math.max(-3, Math.min(3, profile.high * 0.75));
        const highAdj = Math.max(-3.5, Math.min(3.5, (analysis.mid - analysis.high - 2) * .17 + profile.high));
        const airAdj = Math.max(-3, Math.min(3, profile.high * 1.1));
        const ratio = Math.max(1.2, Math.min(6, 1.45 + (crest - 6) * .16 + (analysis.segmentSpread - 5) * .045 + profile.compression));
        const attack = Math.max(5, Math.min(55, 8 + analysis.transient * 1.35 + (crest > 12 ? 7 : 0)));
        const release = Math.max(55, Math.min(280, 75 + analysis.segmentSpread * 5 + (analysis.rms > -12 ? 25 : 0)));
        const blend = Math.max(55, Math.min(100, 92 - Math.max(0, 6 - crest) * 2));
        setControl("ratio", rh(ratio));
        setControl("attack", Math.round(attack));
        setControl("release", Math.round(release));
        setControl("blend", Math.round(blend));
        setControl("sub", rh(subAdj));
        setControl("low", rh(lowAdj));
        setControl("lowMid", rh(lowMidAdj));
        setControl("mid", rh(midAdj));
        setControl("presence", rh(presAdj));
        setControl("high", rh(highAdj));
        setControl("air", rh(airAdj));
        refreshControls();
        const reasons = [
            `Perfil ativo: ${profile.detected}. Loudness integrado: ${fmt(analysis.lufs)} LUFS-I; alvo: ${target} LUFS.`,
            `Tom & Tempo originais: ${ptState.origKeyLabel} @ ${ptState.origBpm.toFixed(1)} BPM.`,
            `Balanço tonal: graves ${fmt(analysis.low)} dB, médios ${fmt(analysis.mid)} dB, agudos ${fmt(analysis.high)} dB RMS.`,
            `Dinâmica: Crest ${fmt(crest)} dB; variação entre trechos ${fmt(analysis.segmentSpread)} dB.`,
            `EQ principal: ${fmt(rh(lowAdj))}/${fmt(rh(midAdj))}/${fmt(rh(highAdj))} dB · Comp ${fmt(rh(ratio))}:1.`
        ];
        setHtml("suggestion", "<strong>DIAGNÓSTICO INDIVIDUAL · SINCRONIZADO EM TEMPO REAL</strong><div class=\"note\">" + reasons.map(x => "• " + x).join("<br>") + "</div>");
        setText("profileSyncInfo", `✓ Sincronizado: ${profile.detected} @ ${target} LUFS`);
        if (shouldUpdateLive)
            updatePlaybackGraph();
    }
    $("platform")?.addEventListener("change", () => applyAnalysis(true));
    $("genre")?.addEventListener("change", () => applyAnalysis(true));
    $("analyze")?.addEventListener("click", async () => {
        if (!buffer)
            return;
        setDisabled("analyze", true);
        setStatus("Analisando características específicas desta música…");
        try {
            const base = measureLevels(buffer);
            const [low, mid, high] = await Promise.all([measureBandRms("lowpass", 180), measureBandRms("bandpass", 1100, .65), measureBandRms("highpass", 5000)]);
            const dyn = measureDynamics(buffer);
            const lufs = await measureLufs(buffer);
            setText("peak", fmt(base.peak) + " dBFS");
            setText("rms", fmt(base.rms) + " dBFS");
            setText("crest", fmt(base.crest) + " dB");
            setText("duration", tm(buffer.duration));
            setText("lowMetric", fmt(low));
            setText("midMetric", fmt(mid));
            setText("highMetric", fmt(high));
            setText("stereoMetric", buffer.numberOfChannels > 1 ? Math.round(dyn.stereoWidth) + "%" : "Mono");
            setText("bpmMetric", ptState.origBpm.toFixed(1) + " BPM");
            setText("keyMetric", ptState.origKeyLabel);
            analysis = { ...base, lufs, low, mid, high, ...dyn };
            applyAnalysis(true);
            setDisabled("render", false);
            setStatus("Análise concluída. Ajuste EQ multibanda, Compressor, Tom ou BPM em tempo real.");
        }
        catch (e) {
            setStatus("Erro na análise: " + e.message);
        }
        finally {
            setDisabled("analyze", false);
        }
    });
    $("play")?.addEventListener("click", () => { startPlayback(0); });
    $("stop")?.addEventListener("click", () => stopPlayback(true));
    $("bypass")?.addEventListener("click", () => {
        bypass = !bypass;
        const btn = $("bypass");
        if (btn) {
            btn.textContent = bypass ? "VOLTAR AO PROCESSADO" : "ORIGINAL / PROCESSADO";
            btn.classList.toggle("bypass-active", bypass);
        }
        updatePlaybackGraph();
        setText("monitor", bypass
            ? "ORIGINAL ATIVO: ouvindo sinal original sem efeitos (sem reiniciar a faixa)."
            : "PROCESSADO ATIVO: ouvindo master em tempo real.");
    });
    $("render")?.addEventListener("click", async () => {
        const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
        if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
          document.documentElement.innerHTML = '';
          throw new Error('blocked');
        }
        if (!buffer)
            return;
        setDisabled("render", true);
        setDisabled("download", true);
        try {
            const prog = $("progress");
            if (prog)
                prog.style.width = "14%";
            const tRatio = tempoRatio();
            const pRatio = pitchRatio();
            let activeBuffer = buffer;
            const hasPitchTempoChange = Math.abs(tRatio - 1.0) > 0.0015 || Math.abs(pRatio - 1.0) > 0.0015;
            if (hasPitchTempoChange) {
                setStatus(`Processando velocidade (${ptState.targetBpm.toFixed(1)} BPM) sem alterar a voz…`);
                activeBuffer = stretchPitchTempo(buffer, tRatio, pRatio);
            }
            const v = readSettings();
            const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            const offline = new OfflineCtx(activeBuffer.numberOfChannels, activeBuffer.length, activeBuffer.sampleRate);
            const src = offline.createBufferSource();
            src.buffer = activeBuffer;
            const eqStage = createEqStage(offline, src, v, false);
            const comp = offline.createDynamicsCompressor();
            comp.threshold.value = v.thresh;
            comp.knee.value = 12;
            comp.ratio.value = v.ratio;
            comp.attack.value = v.attack;
            comp.release.value = v.release;
            const dry = offline.createGain(), wet = offline.createGain(), sum = offline.createGain();
            dry.gain.value = 1 - v.blend;
            wet.gain.value = v.blend;
            const preLufs = (analysis && !hasPitchTempoChange) ? analysis.lufs : await measureLufs(activeBuffer);
            const target = +(($("platform") || { value: -14 }).value);
            const ceiling = v.limit;
            const makeupDb = Math.max(-12, Math.min(14, (target - preLufs) + (v.manualMakeup || 0)));
            const makeup = offline.createGain();
            makeup.gain.value = Math.pow(10, makeupDb / 20);
            const limiter = offline.createDynamicsCompressor();
            limiter.threshold.value = ceiling;
            limiter.knee.value = 0;
            limiter.ratio.value = 20;
            limiter.attack.value = .001;
            limiter.release.value = .08;
            const antiClipper = offline.createWaveShaper();
            antiClipper.oversample = "4x";
            antiClipper.curve = makeClipCurve(ceiling, v.clipKnee, v.antiClip);
            eqStage.output.connect(dry);
            dry.connect(sum);
            eqStage.output.connect(comp);
            comp.connect(wet);
            wet.connect(sum);
            sum.connect(makeup);
            makeup.connect(antiClipper);
            antiClipper.connect(limiter);
            limiter.connect(offline.destination);
            if (prog)
                prog.style.width = "42%";
            setStatus("Renderizando EQ multibanda, compressor, ganho LUFS, anti-clipagem e limiter…");
            src.start();
            const rendered = await offline.startRendering();
            if (v.antiClip) {
                clipBuffer(rendered, ceiling, v.clipKnee);
            }
            const m = measureLevels(rendered);
            const tpPre = estimateTruePeak(rendered);
            const peakRef = v.antiClip ? Math.max(m.peak, tpPre) : m.peak;
            const trimGain = peakRef > ceiling ? Math.pow(10, (ceiling - peakRef) / 20) : 1;
            const off2 = new OfflineCtx(rendered.numberOfChannels, rendered.length, rendered.sampleRate);
            const s2 = off2.createBufferSource(), g = off2.createGain();
            s2.buffer = rendered;
            g.gain.value = trimGain;
            s2.connect(g);
            g.connect(off2.destination);
            if (prog)
                prog.style.width = "74%";
            s2.start();
            const final = await off2.startRendering();
            if (v.antiClip) {
                clipBuffer(final, ceiling, v.clipKnee);
            }
            const sessionId = sessaoAtiva.codigo;
            const blob = encodeWav24(final, sessionId);
            if (outUrl)
                URL.revokeObjectURL(outUrl);
            outUrl = URL.createObjectURL(blob);
            const rp = $("resultPlayer");
            if (rp) {
                rp.src = outUrl;
                rp.hidden = false;
            }
            const fm = measureLevels(final), finalLufs = await measureLufs(final), tp = estimateTruePeak(final);
            setText("resultInfo", `Master WAV 24-bit · ${ptState.targetBpm.toFixed(1)} BPM · loudness integrado ${fmt(finalLufs)} LUFS-I · pico ${fmt(fm.peak)} dBFS · true peak estimado ${fmt(tp)} dBTP · ID ${sessionId}.`);
            setDisabled("download", false);
            if (prog)
                prog.style.width = "100%";
            setStatus("Render concluído com sucesso! Ouça a master exportada ou baixe o WAV 24-bit.");
        }
        catch (e) {
            setStatus("Falha no render: " + e.message);
        }
        finally {
            setDisabled("render", false);
        }
    });
    function estimateTruePeak(b) {
        let peak = 0;
        // javascript-obfuscator:disable
        for (let c = 0; c < b.numberOfChannels; c++) {
            const a = b.getChannelData(c);
            for (let i = 0; i < a.length; i++) {
                peak = Math.max(peak, Math.abs(a[i]));
                if (i + 1 < a.length) {
                    const next = a[i + 1];
                    for (let k = 1; k < 4; k++) {
                        const x = a[i] + (next - a[i]) * (k / 4);
                        peak = Math.max(peak, Math.abs(x));
                    }
                }
            }
        }
        // javascript-obfuscator:enable
        return db(peak);
    }
    function encodeWav24(b, sessionId = '') {
        const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
        if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
          document.documentElement.innerHTML = '';
          throw new Error('blocked');
        }
        const ch = b.numberOfChannels, n = b.length, sr = b.sampleRate, align = ch * 3, dataSize = n * align;
        const enc = new TextEncoder();
        const makeSubChunk = (tag, txt) => {
            const bytes = enc.encode(txt + " ");
            const pad = bytes.length % 2;
            const out = new Uint8Array(8 + bytes.length + pad);
            // javascript-obfuscator:disable
            for (let i = 0; i < 4; i++)
                out[i] = tag.charCodeAt(i);
            // javascript-obfuscator:enable
            new DataView(out.buffer).setUint32(4, bytes.length, true);
            out.set(bytes, 8);
            return out;
        };
        let listChunk = new Uint8Array(0);
        if (sessionId) {
            const c1 = makeSubChunk("ISFT", "Studio Bragi Master AI Pro V5");
            const c2 = makeSubChunk("ICOP", "Copyright Studio Bragi Music Studio");
            const c3 = makeSubChunk("ICMT", `STUDIO_BRAGI_V5:${sessionId}|${new Date().toISOString()}`);
            const infoPayloadLen = 4 + c1.length + c2.length + c3.length;
            listChunk = new Uint8Array(8 + infoPayloadLen);
            const lv = new DataView(listChunk.buffer);
            ["L", "I", "S", "T"].forEach((c, i) => listChunk[i] = c.charCodeAt(0));
            lv.setUint32(4, infoPayloadLen, true);
            ["I", "N", "F", "O"].forEach((c, i) => listChunk[8 + i] = c.charCodeAt(0));
            listChunk.set(c1, 12);
            listChunk.set(c2, 12 + c1.length);
            listChunk.set(c3, 12 + c1.length + c2.length);
        }
        const ab = new ArrayBuffer(44 + dataSize + listChunk.length);
        const v = new DataView(ab);
        const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        str(0, "RIFF");
        v.setUint32(4, 36 + dataSize + listChunk.length, true);
        str(8, "WAVE");
        str(12, "fmt ");
        v.setUint32(16, 16, true);
        v.setUint16(20, 1, true);
        v.setUint16(22, ch, true);
        v.setUint32(24, sr, true);
        v.setUint32(28, sr * align, true);
        v.setUint16(32, align, true);
        v.setUint16(34, 24, true);
        str(36, "data");
        v.setUint32(40, dataSize, true);
        const a = Array.from({ length: ch }, (_, c) => b.getChannelData(c));
        const carrierStep = (2 * Math.PI * 19400) / sr;
        const wmAmp = sessionId && sr >= 44100 ? 0.000125 : 0;
        let o = 44;
        // javascript-obfuscator:disable
        for (let i = 0; i < n; i++) {
            const wm = wmAmp ? Math.sin(i * carrierStep) * wmAmp : 0;
            for (let c = 0; c < ch; c++) {
                let x = Math.max(-1, Math.min(1, a[c][i] + wm));
                let q = Math.round(x < 0 ? x * 8388608 : x * 8388607);
                if (q < 0)
                    q += 16777216;
                v.setUint8(o, q & 255);
                v.setUint8(o + 1, (q >> 8) & 255);
                v.setUint8(o + 2, (q >> 16) & 255);
                o += 3;
            }
        }
        // javascript-obfuscator:enable
        if (listChunk.length)
            new Uint8Array(ab, 44 + dataSize).set(listChunk);
        return new Blob([ab], { type: "audio/wav" });
    }
    $("download")?.addEventListener("click", () => {
        const __DOMINIOS_PERMITIDOS__ = ['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost'];
        if (!__DOMINIOS_PERMITIDOS__.includes(location.hostname) || window.top !== window.self) {
          document.documentElement.innerHTML = '';
          throw new Error('blocked');
        }
        if (!outUrl)
            return;
        const a = document.createElement("a");
        a.href = outUrl;
        a.download = "Studio_Bragi_Master_24bit.wav";
        document.body.appendChild(a);
        a.click();
        a.remove();
    });
    $("reset")?.addEventListener("click", async () => {
        if (isRecording)
            await stopRecording();
        await stopPlayback(true);
        buffer = null;
        analysis = null;
        bypass = false;
        eqBypass = false;
        deltaMode = false;
        gainMatchMode = true;
        const dBtn = $("deltaMonitorBtn");
        if (dBtn) {
            dBtn.classList.remove("active-delta");
            dBtn.textContent = "🎧 DELTA (Ouvir Corte)";
        }
        const gmBtn = $("gainMatchBtn");
        if (gmBtn) {
            gmBtn.classList.add("active-match");
            gmBtn.textContent = "⚖️ GAIN MATCH: ON";
        }
        const eqBtn = $("eqBypassBtn");
        if (eqBtn) {
            eqBtn.classList.remove("active");
            eqBtn.textContent = "EQ ON / BYPASS";
        }
        setText("eqModeBadge", "MULTI-BAND EQ");
        applyEqPreset("flat");
        ptState.origBpm = 120;
        ptState.targetBpm = 120;
        ptState.origKeyIdx = 0;
        ptState.origMode = "Major";
        ptState.origKeyLabel = "C Major";
        ptState.semitones = 0;
        ptState.cents = 0;
        ptState.mode = "independent";
        if ($("ptMode"))
            $("ptMode").value = "independent";
        updatePitchTempo("none");
        ["targetBpm", "bpmDownBtn", "bpmUpBtn", "resetBpmBtn", "semitone", "cents", "ptMode", "resetPtAllBtn"].forEach(id => setDisabled(id, true));
        const bypassBtn = $("bypass");
        if (bypassBtn) {
            bypassBtn.classList.remove("bypass-active");
            bypassBtn.textContent = "ORIGINAL / PROCESSADO";
        }
        if (outUrl) {
            URL.revokeObjectURL(outUrl);
            outUrl = null;
        }
        if (rawTakeUrl) {
            URL.revokeObjectURL(rawTakeUrl);
            rawTakeUrl = null;
        }
        setDisabled("downloadRawBtn", true);
        if (fileInput)
            fileInput.value = '';
        setText("fileInfo", "Nenhum arquivo ou gravação carregada.");
        ["peak", "rms", "crest", "duration", "lowMetric", "midMetric", "highMetric", "stereoMetric", "bpmMetric", "keyMetric"].forEach(id => setText(id, "—"));
        setText("recTimer", "00:00");
        setHtml("suggestion", '<strong>AGUARDANDO ANÁLISE</strong><div class="note">A análise vai detectar o BPM, a tonalidade musical e sugerir uma regulagem inicial. Sempre confirme ouvindo.</div>');
        const rp = $("resultPlayer");
        if (rp) {
            rp.pause();
            rp.removeAttribute("src");
            rp.hidden = true;
        }
        ["analyze", "play", "bypass", "render", "download", "stop"].forEach(id => setDisabled(id, true));
        const prog = $("progress");
        if (prog)
            prog.style.width = "0";
        setText("resultInfo", '');
        drawWaveform(null);
        setStatus("Sessão reiniciada.");
    });
    refreshControls();
    drawTransferCurve();
    drawGainHistory();
    drawWaveform(null);
    drawScope("beforeScope", null, "#38e8ff");
    drawScope("afterScope", null, "#a855f7");
}
