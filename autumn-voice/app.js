/* 秋声 · 一声鸟去 —— 完整版
   触摸反馈 + 鸟叫 chirp + 翅膀扇动 + 视频动效 + 诗缓缓出现 + 秋风粒子吹散 + 古琴音乐
*/

const $ = id => document.getElementById(id);

/* ───────── DOM 元素 ───────── */
const still = $('still');
const anim = $('anim');
const resetBtn = $('reset');
const birdHot = $('birdHot');
const birdWing = $('birdWing');
const screenCursor = $('screenCursor');
const poemEl = $('poem');
const windGust = $('windGust');
const windCanvas = windGust.querySelector('canvas');
const particleCanvas = $('particleCanvas');
const pctx = particleCanvas.getContext('2d');
const wctx = windCanvas.getContext('2d');

let playing = false;
let ended = false;
let transitioned = false;
let poemShown = false;
let particlesActive = false;

/* ───────── 诗句（四绝句） ───────── */
const POEMS = [
  { title: '秋词', author: '唐·刘禹锡', lines: ['自古逢秋悲寂寥', '我言秋日胜春朝', '晴空一鹤排云上', '便引诗情到碧霄'] },
  { title: '山行', author: '唐·杜牧', lines: ['远上寒山石径斜', '白云生处有人家', '停车坐爱枫林晚', '霜叶红于二月花'] },
  { title: '枫桥夜泊', author: '唐·张继', lines: ['月落乌啼霜满天', '江枫渔火对愁眠', '姑苏城外寒山寺', '夜半钟声到客船'] },
  { title: '夜雨寄北', author: '唐·李商隐', lines: ['君问归期未有期', '巴山夜雨涨秋池', '何当共剪西窗烛', '却话巴山夜雨时'] },
  { title: '秋夕', author: '唐·杜牧', lines: ['银烛秋光冷画屏', '轻罗小扇扑流萤', '天阶夜色凉如水', '卧看牵牛织女星'] },
];
let poemIdx = 0;

/* ───────── bird.jpg 原图鸟头位置 ─────────
   实测 bird.jpg (615×507)：鸟眼中心约 (431, 236)，鸟头中心约 (432, 238)。
   旧值 (450, 210) 高出约 26px，1080p 全屏 cover 后约偏 80px，大屏更甚，导致点鸟不灵。
*/
const IMG_W = 615, IMG_H = 507;
const BIRD_X = 432, BIRD_Y = 237;
const HIT_R = 120;   // 命中半径（屏幕像素），越大越好点中

function stillXYToClient(ix, iy) {
  const rect = still.getBoundingClientRect();
  const s2i = Math.max(rect.width / IMG_W, rect.height / IMG_H);
  const dispW = IMG_W * s2i, dispH = IMG_H * s2i;
  const offX = (rect.width - dispW) / 2;
  const offY = (rect.height - dispH) / 2;
  return { x: rect.left + offX + ix * s2i, y: rect.top + offY + iy * s2i, scale: s2i };
}
function positionBirdHot() {
  const pt = stillXYToClient(BIRD_X, BIRD_Y);
  birdHot.style.left = pt.x + 'px'; birdHot.style.top = pt.y + 'px';
  const sz = 140 * pt.scale / 1.5;
  birdHot.style.width = Math.max(80, Math.min(180, sz)) + 'px';
  birdHot.style.height = Math.max(80, Math.min(180, sz)) + 'px';
  const wpt = stillXYToClient(BIRD_X, BIRD_Y - 25);
  birdWing.style.left = wpt.x + 'px'; birdWing.style.top = wpt.y + 'px';
  const wSz = 90 * pt.scale / 1.5;
  birdWing.style.width = Math.max(50, Math.min(120, wSz * 1.5)) + 'px';
  birdWing.style.height = Math.max(40, Math.min(90, wSz)) + 'px';
}
window.addEventListener('resize', () => { positionBirdHot(); resizeCanvases(); });
still.addEventListener('load', positionBirdHot);

/* ───────── AudioContext + 鸟叫 chirp + 古琴 ───────── */
let audioCtx = null;
function getAudio() {
  if (audioCtx) return audioCtx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  audioCtx = new AC();
  return audioCtx;
}

function birdChirp() {
  const ctx = getAudio(); if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  const t0 = ctx.currentTime;
  chirpUnit(ctx, t0, 0);
  chirpUnit(ctx, t0 + 0.12, 1);
}
function chirpUnit(ctx, t, variant) {
  const base1 = variant === 0 ? 3600 : 3200;
  const base2 = variant === 0 ? 2000 : 1700;
  const upEnd = variant === 0 ? 4200 : 3800;
  const dur = variant === 0 ? 0.1 : 0.08;
  const o1 = ctx.createOscillator(); o1.type = 'sine';
  o1.frequency.setValueAtTime(base1, t); o1.frequency.exponentialRampToValueAtTime(base2, t + dur);
  const o2 = ctx.createOscillator(); o2.type = 'triangle';
  o2.frequency.setValueAtTime(base1 + 300, t); o2.frequency.exponentialRampToValueAtTime(upEnd, t + dur * 0.7);
  o2.frequency.exponentialRampToValueAtTime(base2 + 200, t + dur);
  const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = 52;
  const modGain = ctx.createGain(); modGain.gain.value = 500;
  mod.connect(modGain); modGain.connect(o1.frequency);
  mod.start(t); mod.stop(t + dur + 0.02);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.32, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
  o1.connect(g); o2.connect(g); g.connect(ctx.destination);
  o1.start(t); o2.start(t);
  o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}

/* 古琴氛围：未互动时舒缓散音，点鸟后节奏加快、音色稍亮（五声音阶 C D E G A） */
const PENTA = [261.63, 293.66, 329.63, 392.00, 440.00]; // C4 D4 E4 G4 A4
const LOW = [130.81, 146.83, 164.81, 98.00];            // C3 D3 E3 G2 低音
const SEQ_CALM = [2, 0, 3, 1, 4, 3, 0, 2, 4, 1];        // 舒缓：慢速上下行
const SEQ_FAST = [2, 4, 3, 0, 2, 1, 4, 3, 1, 0, 3, 2];  // 加快：起伏更大的短句
let guqinNodes = null;

function startGuqin() {
  const ctx = getAudio(); if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  if (guqinNodes) return;

  const master = ctx.createGain();
  master.gain.value = 0.0001;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.5;
  const dry = ctx.createGain(); dry.gain.value = 0.78;

  // 混响：白噪声衰减做 IR，模拟琴房余韵
  const convolver = ctx.createConvolver();
  const irLen = Math.floor(ctx.sampleRate * 2.8);
  const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2);
  }
  convolver.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.40;

  master.connect(lp);
  lp.connect(dry); dry.connect(ctx.destination);
  lp.connect(convolver); convolver.connect(wet); wet.connect(ctx.destination);

  guqinNodes = { ctx, master, lp, fast: false, step: 0, nextTime: ctx.currentTime + 0.2, timer: null };
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 2.5);  // 慢慢淡入

  guqinNodes.timer = setInterval(scheduleGuqin, 180);
}

/* 单音：起音带一点上滑（琴弦按下的味道），长衰减 */
function pluckNote(ctx, g, freq, t, dur, vol, type) {
  const o = ctx.createOscillator(); o.type = type || 'triangle';
  o.frequency.setValueAtTime(freq * 1.012, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.07);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(vol * 0.26, t + dur * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gain); gain.connect(g.master);
  o.start(t); o.stop(t + dur + 0.05);
}

function scheduleGuqin() {
  const g = guqinNodes; if (!g) return;
  const ctx = g.ctx;
  if (ctx.state !== 'running') { g.nextTime = ctx.currentTime + 0.2; return; }
  // 标签页切回来时避免一次性补发一大串音符
  if (g.nextTime < ctx.currentTime - 1) g.nextTime = ctx.currentTime + 0.1;

  const ahead = ctx.currentTime + 0.7;
  while (g.nextTime < ahead) {
    const t = g.nextTime;
    const seq = g.fast ? SEQ_FAST : SEQ_CALM;
    const f = PENTA[seq[g.step % seq.length]];
    pluckNote(ctx, g, f, t, g.fast ? 1.6 : 2.8, g.fast ? 0.30 : 0.22, 'triangle');
    if (g.step % 2 === 0) pluckNote(ctx, g, f * 2, t + 0.015, g.fast ? 1.1 : 1.9, g.fast ? 0.10 : 0.07, 'sine');
    if (g.step % 4 === 0) pluckNote(ctx, g, LOW[(g.step / 4) % LOW.length], t, 3.8, 0.17, 'sine');
    g.step++;
    g.nextTime += g.fast ? 1.05 : 2.30;   // 舒缓 2.3s 一拍，加快 1.05s 一拍
  }
}

/* 切换气氛：fast=true 节奏加快、音色变亮、音量略抬 */
function setGuqinMood(fast) {
  const g = guqinNodes; if (!g) return;
  if (g.fast === fast) return;
  g.fast = fast;
  const t = g.ctx.currentTime;
  g.master.gain.cancelScheduledValues(t);
  g.master.gain.setValueAtTime(Math.max(g.master.gain.value, 0.0001), t);
  g.master.gain.exponentialRampToValueAtTime(fast ? 0.21 : 0.15, t + 1.0);
  g.lp.frequency.cancelScheduledValues(t);
  g.lp.frequency.setValueAtTime(g.lp.frequency.value, t);
  g.lp.frequency.exponentialRampToValueAtTime(fast ? 2400 : 1400, t + 1.0);
  g.nextTime = Math.min(g.nextTime, t + (fast ? 0.5 : 1.2));
}

function stopGuqin() {
  const g = guqinNodes; if (!g) return;
  const t = g.ctx.currentTime;
  clearInterval(g.timer);
  g.master.gain.cancelScheduledValues(t);
  g.master.gain.setValueAtTime(Math.max(g.master.gain.value, 0.0001), t);
  g.master.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  setTimeout(() => { try { g.master.disconnect(); } catch (e) {} }, 2200);
  guqinNodes = null;
}

/* ───────── 多层涟漪 + 声音波纹 ───────── */
function spawnTouchEffect(x, y) {
  const stage = $('stage');
  const chain = document.createElement('div');
  chain.className = 'ripple-chain';
  chain.style.left = x + 'px'; chain.style.top = y + 'px';
  for (let i = 0; i < 4; i++) { const r = document.createElement('div'); r.className = 'r'; chain.appendChild(r); }
  stage.appendChild(chain);
  setTimeout(() => chain.remove(), 1000);

  const ring = document.createElement('div');
  ring.className = 'sound-ring';
  ring.style.left = x + 'px'; ring.style.top = y + 'px';
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', 60); svg.setAttribute('height', 60);
  const c1 = document.createElementNS(svgNS, 'circle'); c1.setAttribute('cx', 30); c1.setAttribute('cy', 30); c1.setAttribute('r', 8);
  const c2 = document.createElementNS(svgNS, 'circle'); c2.setAttribute('cx', 30); c2.setAttribute('cy', 30); c2.setAttribute('r', 14);
  svg.appendChild(c1); svg.appendChild(c2); ring.appendChild(svg);
  stage.appendChild(ring);
  setTimeout(() => ring.remove(), 600);

  birdHot.classList.remove('pulse');
  void birdHot.offsetWidth;
  birdHot.classList.add('pulse');
}

/* ───────── 诗句渲染（古代竖排 writing-mode: vertical-rl，自动从上到下、从右到左） ───────── */
function renderPoem(p) {
  poemEl.innerHTML = '';
  poemShown = false;

  // 古代竖排顺序：最右列是标题 + 作者，然后四行诗依次往左，最左列是朱印
  const titleSize = Math.round(window.innerWidth * 0.026);
  const lineSize = Math.round(window.innerWidth * 0.022);
  const authorSize = Math.round(window.innerWidth * 0.014);

  // ── 第 1 列（最右）：标题 ──
  const titleCol = document.createElement('div');
  titleCol.className = 'col title-col';
  [...p.title].forEach((c, i) => {
    const line = document.createElement('div');
    line.className = 'line ink';
    line.style.fontSize = titleSize + 'px';
    line.style.transitionDelay = (0 + i * 0.1) + 's';
    line.textContent = c;
    titleCol.appendChild(line);
  });
  poemEl.appendChild(titleCol);

  // ── 第 2 列（右二）：作者 ──
  const authorCol = document.createElement('div');
  authorCol.className = 'col';
  const authorChars = [...p.author];
  authorChars.forEach((c, i) => {
    const line = document.createElement('div');
    line.className = 'line author';
    line.style.fontSize = authorSize + 'px';
    line.style.transitionDelay = (authorChars.length * 0.1 + i * 0.08) + 's';
    line.textContent = c;
    authorCol.appendChild(line);
  });
  poemEl.appendChild(authorCol);

  // ── 第 3-6 列：四句诗（每句一列，竖排） ──
  p.lines.forEach((lineTxt, lineIdx) => {
    const col = document.createElement('div');
    col.className = 'col';
    [...lineTxt].forEach((c, i) => {
      const line = document.createElement('div');
      line.className = 'line ink';
      line.style.fontSize = lineSize + 'px';
      // 每列的字错开 reveal
      line.style.transitionDelay = ((2 + lineIdx) * 0.25 + i * 0.1) + 's';
      line.textContent = c;
      col.appendChild(line);
    });
    poemEl.appendChild(col);
  });

  // ── 最后一列（最左）：朱印 ──
  const sealCol = document.createElement('div');
  sealCol.className = 'col seal-col';
  const sealWrap = document.createElement('div');
  sealWrap.className = 'line';
  sealWrap.style.transitionDelay = (1.8 + p.lines[0].length * 0.1) + 's';
  const seal = document.createElement('div');
  seal.className = 'seal';
  seal.textContent = '秋';
  sealWrap.appendChild(seal);
  sealCol.appendChild(sealWrap);
  poemEl.appendChild(sealCol);

  // 定位：屏幕右侧，top 留 15%，writing-mode 自动水平排列
  poemEl.style.right = (window.innerWidth * 0.08) + 'px';
  poemEl.style.top = (window.innerHeight * 0.1) + 'px';
  poemEl.style.fontSize = lineSize + 'px'; // 根字号

  requestAnimationFrame(() => {
    poemEl.querySelectorAll('.line').forEach(line => line.classList.add('visible'));
  });
  poemShown = true;
}

/* ───────── Canvas 尺寸 ───────── */
function resizeCanvases() {
  const w = window.innerWidth, h = window.innerHeight;
  particleCanvas.width = w * devicePixelRatio;
  particleCanvas.height = h * devicePixelRatio;
  particleCanvas.style.width = w + 'px';
  particleCanvas.style.height = h + 'px';
  pctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

  windCanvas.width = w * devicePixelRatio;
  windCanvas.height = h * devicePixelRatio;
  wctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}
resizeCanvases();
window.addEventListener('resize', resizeCanvases);
/* ───────── 粒子系统：把诗句炸成点，风吹走 ───────── */
let particles = [];

function spawnPoemParticles() {
  particles = [];
  const w = window.innerWidth, h = window.innerHeight;
  const text = poemEl.innerText;
  if (!text) return;

  // 从 poemEl 里取 .visible 的 line 的 boundingRect，把可见的字区域变成粒子
  const lines = poemEl.querySelectorAll('.line');
  let totalCount = 0;
  const target = 380;

  lines.forEach(line => {
    // 粒子密度：每个字 5-8 个粒子
    const rect = line.getBoundingClientRect();
    if (rect.width < 2 && rect.height < 2) return;

    // 用离屏 canvas 把 line 画出来，sample 非透明像素
    const off = document.createElement('canvas');
    off.width = Math.max(20, rect.width);
    off.height = Math.max(20, rect.height);
    const octx = off.getContext('2d');
    const fs = parseFloat(getComputedStyle(line).fontSize) || 28;
    const fh = parseFloat(getComputedStyle(line).fontFamily) || 'Songti SC,STSong,SimSun,serif';
    const textColor = getComputedStyle(line).color || '#3b2f24';
    octx.font = `${fs}px ${fh}`;
    octx.fillStyle = textColor;
    octx.textBaseline = 'middle';
    octx.fillText(line.textContent, 0, rect.height / 2);

    const imgData = octx.getImageData(0, 0, off.width, off.height);
    const data = imgData.data;

    for (let py = 0; py < off.height; py += 2) {
      for (let px = 0; px < off.width; px += 2) {
        const alpha = data[(py * off.width + px) * 4 + 3];
        if (alpha > 30) {
          // 颜色采样
          const r = data[(py * off.width + px) * 4];
          const g = data[(py * off.width + px) * 4 + 1];
          const b = data[(py * off.width + px) * 4 + 2];
          particles.push({
            x: rect.left + px + Math.random() * 2,
            y: rect.top + py + Math.random() * 2,
            vx: (Math.random() - 0.5) * 0.4,
            vy: (Math.random() - 0.5) * 0.4 - 0.2,
            r: 1.5 + Math.random() * 1.8,
            life: 1, decay: 0.006 + Math.random() * 0.006,
            r, g, b,
          });
          totalCount++;
          if (totalCount >= target) break;
        }
      }
      if (totalCount >= target) break;
    }
  });

  if (particles.length === 0) return;
  console.log('[spawnParticles] 粒子数:', particles.length);

  // 隐藏原诗句文字（被粒子替代）
  poemEl.querySelectorAll('.line').forEach(l => {
    l.style.opacity = '0';
    l.style.transition = 'opacity 0.3s ease';
  });

  particlesActive = true;
  requestAnimationFrame(particlesUpdate);
}

function particlesUpdate() {
  if (!particlesActive) return;
  const w = window.innerWidth, h = window.innerHeight;
  pctx.clearRect(0, 0, w, h);

  const now = performance.now() / 1000;
  // 风的强度：从 0 渐强到峰值再衰减（高斯形状）
  const windPhase = Math.min(1, Math.max(0, (now - window._windStart) / 3));
  const windStrength = Math.sin(windPhase * Math.PI) * 16;

  particles = particles.filter(p => p.life > 0.01);
  particles.forEach(p => {
    // 风吹（主要向右上）+ 向上 + 随机抖动
    p.vx += (windStrength * 0.8 - p.vx * 0.02);
    p.vy += (windStrength * -0.3 + (Math.random() - 0.5) * 0.6 - 0.02);
    // 空气阻力
    p.vx *= 0.985;
    p.vy *= 0.985;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;

    const a = Math.max(0, p.life);
    pctx.beginPath();
    pctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${a})`;
    pctx.arc(p.x, p.y, p.r * (0.4 + p.life * 0.6), 0, Math.PI * 2);
    pctx.fill();

    // 拖尾
    if (Math.abs(p.vx) > 0.5 || Math.abs(p.vy) > 0.5) {
      pctx.beginPath();
      pctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${a * 0.3})`;
      pctx.arc(p.x - p.vx * 1.5, p.y - p.vy * 1.5, p.r * 0.6, 0, Math.PI * 2);
      pctx.fill();
    }
  });

  if (particles.length > 0) {
    requestAnimationFrame(particlesUpdate);
  } else {
    particlesActive = false;
    poemEl.innerHTML = ''; // 清空诗句
    pctx.clearRect(0, 0, w, h);
    console.log('[particles] 全部吹散');
  }
}

/* ───────── 秋风 gust 视觉层（飘噪点 / 秋光闪烁） ───────── */
let windDots = [];
function startWindGust() {
  windGust.classList.add('on');
  // 生成几百个飘动的小点
  const w = window.innerWidth, h = window.innerHeight;
  windDots = [];
  for (let i = 0; i < 120; i++) {
    windDots.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2 + 0.5,
      vx: 1 + Math.random() * 2.5,
      vy: (Math.random() - 0.5) * 0.5 - 0.3,
      a: 0.15 + Math.random() * 0.35,
    });
  }
  window._windStart = performance.now() / 1000;
  gustUpdate();
}
function gustUpdate() {
  wctx.clearRect(0, 0, windCanvas.width, windCanvas.height);
  const w = window.innerWidth, h = window.innerHeight;
  windDots.forEach(d => {
    d.x += d.vx + Math.sin(performance.now() * 0.003 + d.y * 0.01) * 0.4;
    d.y += d.vy;
    if (d.x > w + 20) d.x = -20;
    if (d.y < -20) d.y = h + 20;
    wctx.beginPath();
    wctx.fillStyle = `rgba(240,220,180,${d.a})`;
    wctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    wctx.fill();
  });
  if (windGust.classList.contains('on')) {
    requestAnimationFrame(gustUpdate);
  } else {
    wctx.clearRect(0, 0, windCanvas.width, windCanvas.height);
  }
}
function stopWindGust() {
  windGust.classList.remove('on');
}

/* ───────── 视频时序驱动 ─────────
   点鸟头 → 视频开始 → 鸟飞起来(前 ~3s) → 鸟飞走 → t>3.5s 诗句+古琴
   → t>10s 秋风+粒子吹散 → 视频播完 → 重置按钮浮现
*/
let poemShownFlag = false;
let windStartedFlag = false;

anim.addEventListener('timeupdate', () => {
  const t = anim.currentTime;
  const dur = anim.duration;

  // 鸟飞走后出诗句 + 古琴（给鸟飞行动画留 3.5s）
  if (!poemShownFlag && t > 3.5 && t < dur - 2) {
    poemShownFlag = true;
    renderPoem(POEMS[poemIdx % POEMS.length]);
    poemIdx++;
    startGuqin();
  }

  // 诗句显现约 6.5 秒后 → 秋风 + 粒子吹散
  if (!windStartedFlag && t > 10 && dur > 0) {
    windStartedFlag = true;
    startWindGust();
    setTimeout(() => { spawnPoemParticles(); }, 800);
  }
});

anim.addEventListener('ended', () => {
  playing = false;
  ended = true;
  transitioned = false;
  resetBtn.classList.add('show');
  birdHot.classList.remove('hover');
  setGuqinMood(false);         // 结尾回到舒缓
  stopWindGust();
});

function resetScene() {
  anim.pause();
  anim.currentTime = 0;
  ended = false; playing = false; transitioned = false;
  poemShownFlag = false; windStartedFlag = false;
  still.style.opacity = '1';
  anim.style.opacity = '0';
  poemEl.innerHTML = '';
  particles = [];
  particlesActive = false;
  pctx.clearRect(0, 0, particleCanvas.width, particleCanvas.height);
  resetBtn.classList.remove('show');
  birdHot.classList.remove('hover', 'pulse');
  birdWing.classList.remove('show');
  setGuqinMood(false);         // 重来后回到舒缓
  stopWindGust();
}
resetBtn.addEventListener('click', resetScene);

/* ───────── 触发序列 ───────── */
function fire() {
  if (playing || ended || transitioned) return;
  transitioned = true;
  poemShownFlag = false; windStartedFlag = false;

  birdChirp();
  startGuqin();
  setGuqinMood(true);          // 点鸟后节奏加快
  const pt = stillXYToClient(BIRD_X, BIRD_Y);
  spawnTouchEffect(pt.x, pt.y);
  birdWing.classList.add('show');
  setTimeout(() => birdWing.classList.remove('show'), 450);

  setTimeout(() => {
    still.style.opacity = '0';
    anim.style.opacity = '1';
    anim.currentTime = 0;
    anim.play().then(() => { playing = true; }).catch(() => {
      still.style.opacity = '1'; anim.style.opacity = '0';
      transitioned = false;
    });
  }, 280);
}

/* ───────── 点击 / 键盘 ───────── */
document.addEventListener('pointerdown', e => {
  const t = e.target;
  if (t && typeof t.closest === 'function') {
    if (t.closest('.dock') || t.closest('.reset') || t.closest('.cam-hud')) return;
  }
  if (ended) { resetScene(); return; }
  fire();
});
window.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.key === ' ') {
    e.preventDefault();
    if (ended) resetScene(); else fire();
  }
  if (e.key === 'r' || e.key === 'R') resetScene();
});

/* ───────── 手部追踪 ───────── */
const dockHint = $('dockHint');

function initHandTrack() {
  const camVideo = $('camVideo');
  const camHud = $('camHud');
  const hudCanvas = camHud.querySelector('canvas');
  const camStatus = $('camStatus');
  let camRetry = 0;
  let camFailed = false;

  const tracker = new HandTracker(camVideo, hudCanvas, {
    onReady: () => {
      camRetry = 0;
      camFailed = false;
      camStatus.textContent = '摄像头已开';
      camHud.classList.remove('hidden');
      dockHint.textContent = '把手放进左下圆窗 · 食指轻点鸟头';
      positionBirdHot();
    },
    onError: (err) => {
      const name = (err && err.name) || '';
      let line1 = '点击圆窗重试';
      let line2 = name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        line1 = '请在地址栏左侧'; line2 = '把摄像头设为允许';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        line1 = '没检测到摄像头'; line2 = '请插上或启用摄像头';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        line1 = '摄像头被占用了'; line2 = '关掉会议/微信后点此重试';
      } else if (name === 'OverconstrainedError') {
        line1 = '分辨率不支持'; line2 = '已自动降级，请点此重试';
      } else if (!name || name === 'Error') {
        const m = (err && err.message) || '';
        line1 = m.indexOf('MediaPipe') !== -1 ? '识别模型加载失败' : '摄像头未开启';
        line2 = m ? m.slice(0, 18) : '点击圆窗重试';
      }
      console.warn('[camera] 打开失败:', name, err && err.message);
      camFailed = true;
      camHud.classList.remove('hidden');
      camStatus.textContent = '点击圆窗重试';
      tracker.showMessage('摄像头未开启', line1, line2);
      dockHint.textContent = '摄像头未开启 · 点左下圆窗重试';

      // 自动重试，不用手动点（权限被拒除外：浏览器不会再弹窗，只能去地址栏改设置）
      const denied = (name === 'NotAllowedError' || name === 'PermissionDeniedError');
      if (!denied && camRetry < 15) {
        camRetry++;
        setTimeout(() => { if (!tracker.running) startCam(); }, 2000);
      }
    },
  });

  let hoverFrames = 0; let stillFrames = 0;
  let lastSx = null, lastSy = null;
  let lostFrames = 0;              // 连续丢帧数：短暂丢失不打断累计

  // 一进页面就把圆窗露出来，显示"正在开启"，不用等结果
  camHud.classList.remove('hidden');
  camStatus.textContent = '开启中…';
  tracker.showMessage('正在开启摄像头', '弹窗里点「允许」', '', false);

  // 4 秒后还没开：告诉用户点一下圆窗
  setTimeout(() => {
    if (!tracker.running && !camFailed) {
      camStatus.textContent = '点击圆窗开启';
      tracker.showMessage('摄像头还没开', '点一下这个圆窗', '首次需点「允许」', false);
    }
  }, 4000);

  function hitLoop() {
    const p = tracker.getPointer();
    if (p && p.active) {
      lostFrames = 0;
      const vw = tracker.workW || 480;
      const vh = tracker.workH || 360;
      const sw = window.innerWidth, sh = window.innerHeight;
      // 与画面的 object-fit: cover 保持一致，指尖可以触达整个屏幕（旧版用 contain 会留边）
      const scale = Math.max(sw / vw, sh / vh);
      const dispW = vw * scale, dispH = vh * scale;
      const offX = (sw - dispW) / 2;
      const offY = (sh - dispH) / 2;
      const sx = p.x * dispW + offX;
      const sy = p.y * dispH + offY;

      screenCursor.style.left = sx + 'px';
      screenCursor.style.top = sy + 'px';
      screenCursor.classList.remove('none');

      const pt = stillXYToClient(BIRD_X, BIRD_Y);
      const d = Math.hypot(sx - pt.x, sy - pt.y);
      const inRange = d < HIT_R;

      if (inRange && !playing && !ended) {
        screenCursor.classList.add('hot');
        birdHot.classList.add('hover');
      } else {
        screenCursor.classList.remove('hot');
        birdHot.classList.remove('hover');
      }
      if (inRange) hoverFrames++; else hoverFrames = Math.max(0, hoverFrames - 1);
      if (lastSx != null) {
        const sp = Math.hypot(sx - lastSx, sy - lastSy);
        if (sp < 9) stillFrames++; else stillFrames = 0;
      }
      lastSx = sx; lastSy = sy;

      const near = hoverFrames >= 5;
      const settle = stillFrames >= 2;

      if (!playing && !ended && near && settle) {
        hoverFrames = 0; stillFrames = 0;
        fire();
      }
    } else {
      lostFrames++;
      screenCursor.classList.add('none');
      screenCursor.classList.remove('hot');
      birdHot.classList.remove('hover');
      // 连续丢 4 帧以上才清零，偶尔跳帧不影响命中累计
      if (lostFrames >= 4) {
        hoverFrames = 0; stillFrames = 0;
        lastSx = null; lastSy = null;
      }
    }
    requestAnimationFrame(hitLoop);
  }

  let hitLoopRunning = false;
  function startHitLoop() {
    if (hitLoopRunning) return;      // 防止重复启动（点击+定时器会各调一次）
    hitLoopRunning = true;
    hitLoop();
  }

  async function startCam() {
    try {
      await tracker.start();
      startHitLoop();
    } catch (e) { /* onError 已处理 */ }
  }

  // 圆窗可点击：摄像头被拒绝/设备被占用时，点一下重新开镜
  camHud.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!tracker.running) startCam();
  });

  const firstInteract = () => {
    startCam();
    const c = getAudio();
    if (c && c.state === 'suspended') c.resume();
    startGuqin();                   // 首次交互后开始舒缓古琴（浏览器要求有手势才能出声）
    document.removeEventListener('pointerdown', firstInteract);
    window.removeEventListener('keydown', firstInteract);
  };
  document.addEventListener('pointerdown', firstInteract, { once: true });
  window.addEventListener('keydown', firstInteract, { once: true });
  startCam();                       // 打开页面立刻开镜，不用等点击
}

initHandTrack();
