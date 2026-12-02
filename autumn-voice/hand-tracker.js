/* HandTracker —— 手部追踪（MediaPipe Hands，本地资源）
   全局 window.HandTracker
   用法：new HandTracker(videoEl, overlayEl, opts?)
   关键：先 await start() 等 initialize 完成，再每帧 getPointer() 取坐标。
*/
(function () {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* MediaPipe Hands 21 个关键点的连接关系 */
  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],           // 大拇指
    [0, 5], [5, 6], [6, 7], [7, 8],           // 食指
    [5, 9], [9, 10], [10, 11], [11, 12],      // 中指
    [9, 13], [13, 14], [14, 15], [15, 16],    // 无名指
    [13, 17], [17, 18], [18, 19], [19, 20],   // 小指
    [0, 17],                                  // 掌根
  ];
  /* 各指尖序号 */
  const TIPS = [4, 8, 12, 16, 20];

  /* 用 21 个关键点拼出"手形"轮廓：手掌一块 + 每节指骨一根粗线。
     所有子路径统一绕向，否则 nonzero 填充会让重叠处互相抵消出洞。 */
  function handShapePath(c, pts, k) {
    const P = i => pts[i];
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const polys = [];

    const addPoly = arr => {
      let s = 0;
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i], b = arr[(i + 1) % arr.length];
        s += a.x * b.y - b.x * a.y;
      }
      polys.push(s < 0 ? arr.slice().reverse() : arr);
    };
    const addQuad = (a, b, w) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len * w, ny = dx / len * w;
      addPoly([
        { x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny },
        { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny },
      ]);
    };
    const addDisc = (p, r, n) => {
      const arr = [];
      for (let i = 0; i < (n || 14); i++) {
        const t = i / (n || 14) * Math.PI * 2;
        arr.push({ x: p.x + Math.cos(t) * r, y: p.y + Math.sin(t) * r });
      }
      addPoly(arr);
    };

    // 手掌：掌根 0 → 中指根 9
    const palmW = Math.max(dist(P(5), P(17)) * 0.62, 10 * k);
    addQuad(P(0), P(9), palmW);
    addQuad(P(0), { x: P(0).x + (P(0).x - P(9).x) * 0.5, y: P(0).y + (P(0).y - P(9).y) * 0.5 }, palmW * 0.9);

    // 五指：逐节 + 指尖圆
    const chains = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
    chains.forEach(ch => {
      for (let i = 0; i < ch.length - 1; i++) {
        const a = P(ch[i]), b = P(ch[i + 1]);
        addQuad(a, b, Math.max(dist(a, b) * 0.30, 4.5 * k));
      }
      const tip = P(ch[ch.length - 1]);
      addDisc(tip, Math.max(dist(P(ch[ch.length - 2]), tip) * 0.30, 4.5 * k));
    });

    polys.forEach(poly => {
      c.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) c.lineTo(poly[i].x, poly[i].y);
      c.closePath();
    });
  }

  function HandTracker(videoEl, overlayEl, opts) {
    this.video = videoEl;
    this.overlay = overlayEl;
    this.ctx = overlayEl ? overlayEl.getContext('2d') : null;
    this.opts = opts || {};
    this.locateFile = this.opts.locateFile || (f => `../vendor/hands/${f}`);

    this.hands = null;
    this.handsReady = false;
    this.stream = null;
    this.running = false;
    this.busy = false;
    this.lastT = 0;
    this.landmarks = null;

    // One Euro 滤波
    this._euro = { x: new OneEuro(), y: new OneEuro() };

    // 平滑输出
    this.pointer = null; // { x, y, active, pinch }  归一化坐标（0~1）
    this.onReady = this.opts.onReady || null;
    this.onError = this.opts.onError || null;

    // 送检工作画布
    this.work = document.createElement('canvas');
    this.wctx = this.work.getContext('2d', { willReadFrequently: false });
  }

  /* ───────── One Euro 滤波 ───────── */
  function OneEuro(minCutoff, beta, dCutoff) {
    this.minCutoff = minCutoff != null ? minCutoff : 2.4;   // 越大越跟手
    this.beta = beta != null ? beta : 0.02;                 // 越快时越少平滑
    this.dCutoff = dCutoff != null ? dCutoff : 1.2;
    this.x = 0; this.dx = 0; this.t = -1;
  }
  OneEuro.prototype.filter = function (v, t) {
    if (this.t < 0) { this.x = v; this.t = t; return v; }
    const dt = t - this.t;
    if (dt <= 0) return this.x;
    const alpha = (c, d) => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    const edx = alpha(this.dCutoff, dt) * ((v - this.x) / dt) + (1 - alpha(this.dCutoff, dt)) * this.dx;
    const eCutoff = this.minCutoff + this.beta * Math.abs(edx);
    this.x = alpha(eCutoff, dt) * v + (1 - alpha(eCutoff, dt)) * this.x;
    this.dx = edx;
    this.t = t;
    return this.x;
  };

  HandTracker.prototype.resetFilters = function () {
    this._euro.x.t = -1;
    this._euro.y.t = -1;
  };

  /* ───────── 模型初始化 ───────── */
  HandTracker.prototype._ensureModel = async function () {
    if (this.handsReady) return;
    if (typeof window.Hands === 'undefined') {
      throw new Error('MediaPipe Hands 未加载');
    }
    const build = () => {
      const h = new window.Hands({ locateFile: this.locateFile });
      h.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,              // 1 = 完整模型，精度最高
        minDetectionConfidence: 0.50,    // 门槛降低，手一进画面就能识别
        minTrackingConfidence: 0.38,     // 手在动时也不容易跟丢
        selfieMode: true,
      });
      h.onResults(r => this._onResults(r));
      return h;
    };
    let hands = build();
    try {
      await hands.initialize();
    } catch (e) {
      // 重试一次
      await new Promise(r => setTimeout(r, 700));
      hands = build();
      await hands.initialize();
    }
    this.hands = hands;
    this.handsReady = true;
  };

  /* ───────── start ───────── */
  HandTracker.prototype._getStream = async function () {
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) throw new Error('浏览器不支持 getUserMedia');
    const tries = [
      { video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: 'user' }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false },
    ];
    let lastErr = null;
    for (const c of tries) {
      try { return await md.getUserMedia(c); }
      catch (e) {
        lastErr = e;
        // 权限被拒就不用再降级重试了
        if (e && (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError')) break;
        await new Promise(r => setTimeout(r, 350));
      }
    }
    throw lastErr || new Error('无法打开摄像头');
  };

  HandTracker.prototype.start = async function () {
    if (this.running) return true;
    // 正在开镜时忽略重复调用；但卡住超过 6 秒就允许再试一次（权限弹窗被忽略的情况）
    if (this.starting && performance.now() - (this._startAt || 0) < 6000) return true;
    this.starting = true;
    this._startAt = performance.now();
    try {
      this.stream = await this._getStream();
      this.video.srcObject = this.stream;
      this.video.muted = true;
      this.video.setAttribute('playsinline', '');
      await this.video.play();
      this.running = true;
      await this._ensureModel();
      this._loop();
      this.starting = false;
      if (this.onReady) this.onReady();
      return true;
    } catch (err) {
      this.starting = false;
      this.stop();
      if (this.onError) this.onError(err);
      throw err;
    }
  };

  HandTracker.prototype.stop = function () {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.landmarks = null;
    this._smoothLm = null;
    if (this.ctx && this.overlay) {
      this.ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    }
    this.pointer = null;
  };

  /* ───────── 推理循环 ───────── */
  HandTracker.prototype._loop = async function () {
    if (!this.running) return;
    const now = performance.now();
    if (!this.busy && now - this.lastT > 16 && this.video.readyState >= 2) {
      this.busy = true;
      this.lastT = now;
      try {
        const vw = this.video.videoWidth || 640;
        const vh = this.video.videoHeight || 480;
        const w = 640;                        // 送检分辨率提高，指尖定位更准
        const h = Math.round(vh * (640 / vw));
        if (this.work.width !== w || this.work.height !== h) {
          this.work.width = w;
          this.work.height = h;
          this.workW = w; this.workH = h;
        }
        this.wctx.drawImage(this.video, 0, 0, w, h);
        await this.hands.send({ image: this.work });
      } catch (e) { /* 忽略单帧 */ }
      this.busy = false;
    }
    if (this.running) setTimeout(() => this._loop(), 8);
  };

  /* ───────── 结果处理 ───────── */
  HandTracker.prototype._onResults = function (results) {
    const lm = results.multiHandLandmarks && results.multiHandLandmarks[0];
    this.landmarks = lm || null;

    if (lm) {
      const span = dist(lm[0], lm[9]) || 1;
      const pinchDist = dist(lm[4], lm[8]) / span;
      const pinching = pinchDist < 0.42;

      // 食指指尖（8号点）—— 最稳定的"指向"点
      // 因为 selfieMode=true，x 坐标已经是镜像的
      const rawNx = lm[8].x; // 0~1，左=0
      const rawNy = lm[8].y; // 0~1，上=0

      // One Euro 滤波
      const t = performance.now() / 1000;
      const nx = this._euro.x.filter(rawNx, t);
      const ny = this._euro.y.filter(rawNy, t);

      this.pointer = { active: true, x: nx, y: ny, pinch: pinching };
    } else {
      this.pointer = { active: false, x: null, y: null, pinch: false };
    }

    this._draw(lm);
  };

  HandTracker.prototype._draw = function (lm) {
    if (!this.ctx || !this.overlay) return;
    const c = this.ctx, W = this.overlay.width, H = this.overlay.height;
    c.clearRect(0, 0, W, H);

    // canvas 像素 / 显示像素 的倍率
    const k = Math.max(1, W / (this.overlay.clientWidth || W));
    const cx = W / 2, cy = H / 2, rad = W / 2 - 2 * k;

    c.save();
    c.beginPath();
    c.arc(cx, cy, rad, 0, Math.PI * 2);
    c.clip();

    if (!lm) {
      this._smoothLm = null;
      // 摄像头已开但还没看到手：给个提示 + 呼吸红点
      const pulse = 0.45 + 0.35 * Math.sin(performance.now() / 350);
      c.beginPath();
      c.arc(cx, cy - 34 * k, 5.5 * k, 0, Math.PI * 2);
      c.fillStyle = `rgba(186,74,52,${pulse})`;
      c.fill();
      c.font = `${13 * k}px "Songti SC","SimSun",serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(104,80,52,0.8)';
      c.fillText('把手放进画面', cx, cy);
      c.font = `${10 * k}px "Songti SC","SimSun",serif`;
      c.fillStyle = 'rgba(104,80,52,0.55)';
      c.fillText('食指轻点鸟头', cx, cy + 22 * k);
      c.restore();
      return;
    }

    // 逐帧插值平滑
    if (!this._smoothLm) {
      this._smoothLm = lm.map(p => ({ x: p.x, y: p.y }));
    } else {
      for (let i = 0; i < 21; i++) {
        this._smoothLm[i].x += (lm[i].x - this._smoothLm[i].x) * 0.72;
        this._smoothLm[i].y += (lm[i].y - this._smoothLm[i].y) * 0.72;
      }
    }
    const pts = this._smoothLm;
    const vw = this.video.videoWidth || 1280, vh = this.video.videoHeight || 720;

    // ── 手部包围盒（用未镜像坐标，摄像头原始像素） ──
    let minU = 1, maxU = 0, minV = 1, maxV = 0;
    for (let i = 0; i < 21; i++) {
      const u = 1 - pts[i].x, v = pts[i].y;   // 画面是镜像的，取未镜像坐标去裁剪
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const cu = (minU + maxU) / 2, cv = (minV + maxV) / 2;

    // 裁剪边长（像素）：跟手的大小走，留 1.55 倍余量，限制在合理范围
    let side = Math.max((maxU - minU) * vw, (maxV - minV) * vh) * 1.55;
    side = Math.max(side, Math.min(vw, vh) * 0.55);
    side = Math.min(side, Math.min(vw, vh) * 0.92);

    let sx = cu * vw - side / 2, sy = cv * vh - side / 2;
    sx = Math.max(0, Math.min(vw - side, sx));
    sy = Math.max(0, Math.min(vh - side, sy));

    // 同一套裁切坐标：图像和节点必然对齐
    const toX = u => W * (1 - (u * vw - sx) / side);
    const toY = v => H * ((v * vh - sy) / side);

    // 1) 手形（跟真实手一致，画面里除手以外的东西一律不出现）
    const disp = pts.map(p => ({ x: toX(1 - p.x), y: toY(p.y) }));

    // 2) 手形填充：暖调半透明，像墨色手上的一层薄晕
    c.save();
    c.beginPath();
    handShapePath(c, disp, k);
    c.fillStyle = 'rgba(206,164,116,0.40)';
    c.shadowColor = 'rgba(198,148,92,0.40)';
    c.shadowBlur = 9 * k;
    c.fill();
    c.restore();

    // 3) 手形描边：让轮廓更清楚
    c.save();
    c.beginPath();
    handShapePath(c, disp, k);
    c.strokeStyle = 'rgba(186,132,74,0.32)';
    c.lineWidth = 1.2 * k;
    c.stroke();
    c.restore();

    // 4) 骨架连线：暖铜色 + 外发光
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.shadowColor = 'rgba(196,110,44,0.85)';
    c.shadowBlur = 7 * k;
    c.strokeStyle = 'rgba(172,94,38,0.92)';
    c.lineWidth = 2.4 * k;
    c.beginPath();
    HAND_CONNECTIONS.forEach(([a, b]) => {
      c.moveTo(toX(1 - pts[a].x), toY(pts[a].y));
      c.lineTo(toX(1 - pts[b].x), toY(pts[b].y));
    });
    c.stroke();

    // 5) 关节节点：铜色光点 + 白芯
    for (let i = 0; i < 21; i++) {
      const isTip = TIPS.indexOf(i) !== -1;
      const isIndexTip = i === 8;
      const r = (isIndexTip ? 4.4 : isTip ? 3.4 : 2.4) * k;
      const x = toX(1 - pts[i].x), y = toY(pts[i].y);
      c.shadowBlur = 9 * k;
      c.shadowColor = 'rgba(206,120,48,0.9)';
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = 'rgba(196,112,44,0.9)';
      c.fill();
      c.shadowBlur = 0;
      c.beginPath();
      c.arc(x, y, r * 0.42, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,250,238,0.95)';
      c.fill();
    }

    // 6) 食指指尖光环：命中点提示
    c.beginPath();
    c.arc(toX(1 - pts[8].x), toY(pts[8].y), 13 * k, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(200,110,40,0.6)';
    c.lineWidth = 1.4 * k;
    c.stroke();

    c.restore();
  };

  /* 在圆窗里画一条状态提示（摄像头不可用 / 被占用等） */
  HandTracker.prototype.showMessage = function (title, line1, line2, showIcon) {
    if (!this.ctx || !this.overlay) return;
    const c = this.ctx, W = this.overlay.width, H = this.overlay.height;
    const k = Math.max(1, W / (this.overlay.clientWidth || W));
    const cx = W / 2, cy = H / 2, rad = W / 2 - 2 * k;
    c.clearRect(0, 0, W, H);
    c.save();
    c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.clip();

    const hasIcon = showIcon !== false;
    if (hasIcon) {
      // 关镜图标：圆圈 + 斜杠
      c.strokeStyle = 'rgba(158,80,50,0.75)';
      c.lineWidth = 2.2 * k;
      c.beginPath(); c.arc(cx, cy - 30 * k, 13 * k, 0, Math.PI * 2); c.stroke();
      c.beginPath();
      c.moveTo(cx - 9.5 * k, cy - 39 * k);
      c.lineTo(cx + 9.5 * k, cy - 21 * k);
      c.stroke();
    }

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `${13 * k}px "Songti SC","SimSun",serif`;
    c.fillStyle = 'rgba(126,62,42,0.95)';
    c.fillText(title, cx, cy + (hasIcon ? 4 : -10) * k);

    c.font = `${9.5 * k}px "Songti SC","SimSun",serif`;
    c.fillStyle = 'rgba(108,82,54,0.78)';
    if (line1) c.fillText(line1, cx, cy + (hasIcon ? 24 : 12) * k);
    if (line2) c.fillText(line2, cx, cy + (hasIcon ? 40 : 28) * k);
    c.restore();
  };

  HandTracker.prototype.getPointer = function () {
    return this.pointer;
  };

  window.HandTracker = HandTracker;
})();
