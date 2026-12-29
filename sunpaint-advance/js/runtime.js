/* =========================================================================
   SunPaint Advance — Flash 8 Timeline Tween Engine, Player & HTML5 Exporter
   - Motion Tween interpolation (x, y, scaleX, scaleY, rotation, opacity)
   - Per-frame actions: stop(), gotoAndPlay(n), gotoAndStop(n)
   - Interactive Button hover/down states + click actions + Web Audio chimes
   - Single-file self-contained HTML5 exporter (.html runs anywhere offline!)
   ========================================================================= */
(function () {
  window.SPA = window.SPA || {};

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function findActiveKeyframe(layer, frameNum) {
    var best = null;
    (layer.keyframes || []).forEach(function (kf) {
      if (kf.frame <= frameNum && (!best || kf.frame > best.frame)) best = kf;
    });
    return best;
  }

  function findNextKeyframe(layer, afterFrame) {
    var best = null;
    (layer.keyframes || []).forEach(function (kf) {
      if (kf.frame > afterFrame && (!best || kf.frame < best.frame)) best = kf;
    });
    return best;
  }

  function matchTargetItem(item, list, singleFallback) {
    if (!list || !list.length) return null;
    for (var i = 0; i < list.length; i++) {
      if (item.id && list[i].id === item.id) return list[i];
    }
    if (item.instanceName) {
      for (var j = 0; j < list.length; j++) {
        if (list[j].instanceName === item.instanceName) return list[j];
      }
    }
    if (item.symbolId) {
      for (var k = 0; k < list.length; k++) {
        if (list[k].symbolId === item.symbolId) return list[k];
      }
    }
    if (singleFallback && list.length === 1) return list[0];
    return null;
  }

  function evaluateLayerAtFrame(layer, frameNum) {
    if (!layer || !layer.visible || layer.role === "audio") return [];
    var kfA = findActiveKeyframe(layer, frameNum);
    if (!kfA) return [];
    var itemsA = kfA.items || [];
    if (kfA.tween !== "motion" || frameNum === kfA.frame) {
      return itemsA;
    }
    var kfB = findNextKeyframe(layer, kfA.frame);
    if (!kfB || !kfB.items || !kfB.items.length) return itemsA;
    var span = Math.max(1, kfB.frame - kfA.frame);
    var t = Math.max(0, Math.min(1, (frameNum - kfA.frame) / span));
    if (kfA.ease === "inOut") {
      t = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    }
    var singleFallback = itemsA.length === 1 && kfB.items.length === 1;
    return itemsA.map(function (itA) {
      var itB = matchTargetItem(itA, kfB.items, singleFallback);
      if (!itB) return itA;
      return Object.assign({}, itA, {
        x: lerp(itA.x || 0, itB.x || 0, t),
        y: lerp(itA.y || 0, itB.y || 0, t),
        scaleX: lerp(itA.scaleX != null ? itA.scaleX : 1, itB.scaleX != null ? itB.scaleX : 1, t),
        scaleY: lerp(itA.scaleY != null ? itA.scaleY : 1, itB.scaleY != null ? itB.scaleY : 1, t),
        rotation: lerp(itA.rotation || 0, itB.rotation || 0, t),
        opacity: lerp(itA.opacity != null ? itA.opacity : 1, itB.opacity != null ? itB.opacity : 1, t)
      });
    });
  }

  function evaluateFrameLayers(project, frameNum) {
    var out = [];
    // Draw bottom-to-top (layers[0] is top in Flash 8 timeline!)
    var layers = project.layers || [];
    for (var i = layers.length - 1; i >= 0; i--) {
      if (layers[i].role === "camera" || layers[i].role === "mask" || layers[i].role === "audio") continue;
      var arr = evaluateLayerAtFrame(layers[i], frameNum);
      for (var j = 0; j < arr.length; j++) out.push(arr[j]);
    }
    return out;
  }

  function getCameraBox(project, frameNum) {
    var layers = project.layers || [];
    for (var i = 0; i < layers.length; i++) {
      var l = layers[i];
      if (!l.visible || l.role !== "camera") continue;
      var items = evaluateLayerAtFrame(l, frameNum);
      var rect = items.find(function (it) { return it && it.type === "rect"; }) || items[0];
      if (!rect) continue;
      var sx = Math.abs(rect.scaleX != null ? rect.scaleX : 1);
      var sy = Math.abs(rect.scaleY != null ? rect.scaleY : 1);
      return {
        cx: rect.x != null ? rect.x : (project.width || 550) / 2,
        cy: rect.y != null ? rect.y : (project.height || 400) / 2,
        w: Math.max(20, (rect.w || (project.width || 550) * 0.6) * sx),
        h: Math.max(20, (rect.h || (project.height || 400) * 0.6) * sy),
        rotation: rect.rotation || 0
      };
    }
    return null;
  }

  function applyCameraTransform(ctx, cam, stageW, stageH) {
    if (!cam) return;
    ctx.translate(stageW / 2, stageH / 2);
    if (cam.rotation) ctx.rotate((-cam.rotation * Math.PI) / 180);
    ctx.scale(stageW / Math.max(1, cam.w), stageH / Math.max(1, cam.h));
    ctx.translate(-cam.cx, -cam.cy);
  }

  function screenToCameraWorld(px, py, cam, stageW, stageH) {
    if (!cam) return { x: px, y: py };
    var dx = (px - stageW / 2) * (cam.w / Math.max(1, stageW));
    var dy = (py - stageH / 2) * (cam.h / Math.max(1, stageH));
    var rad = ((cam.rotation || 0) * Math.PI) / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    return {
      x: cam.cx + dx * c - dy * s,
      y: cam.cy + dx * s + dy * c
    };
  }

  function findMaskLayerAbove(layers, fromIdx) {
    for (var i = fromIdx - 1; i >= 0; i--) {
      if (layers[i].role === "mask" && layers[i].visible) return layers[i];
      if (layers[i].role !== "masked") break;
    }
    return null;
  }

  /* ---------------- Unified Symbol Timeline Normalizer & Evaluator ---------------- */
  function maxKeyframeFrame(layers) {
    var maxF = 1;
    (layers || []).forEach(function (l) {
      (l.keyframes || []).forEach(function (kf) {
        if (kf.frame > maxF) maxF = kf.frame;
      });
    });
    return maxF;
  }

  function normalizeSymbol(sym) {
    if (!sym || typeof sym !== "object") return sym;
    if (!Array.isArray(sym.layers) || !sym.layers.length) {
      sym.layers = [
        {
          id: "sl_" + (sym.id || "1"),
          name: "Layer 1",
          role: "normal",
          visible: true,
          locked: false,
          keyframes: [
            {
              frame: 1,
              tween: "none",
              action: { kind: "none", targetFrame: 1, js: "" },
              items: Array.isArray(sym.items) ? sym.items : []
            }
          ]
        }
      ];
    }
    if (!sym.playMode) {
      if (sym.kind === "button") sym.playMode = "button";
      else if (sym.kind === "graphic") sym.playMode = "single";
      else sym.playMode = "loop";
    }
    var minTotal = sym.playMode === "button" ? 3 : 1;
    var kfMax = maxKeyframeFrame(sym.layers);
    if (!sym.totalFrames || sym.totalFrames < minTotal) {
      sym.totalFrames = Math.max(minTotal, kfMax, sym.playMode === "button" ? 3 : 12);
    } else if (kfMax > sym.totalFrames) {
      sym.totalFrames = kfMax;
    }
    sym.kind = sym.playMode === "button" ? "button" : "symbol";
    // Keep top-level legacy mirror in sync for simple inspectors if absent
    delete sym.items;
    return sym;
  }

  function normalizeProject(project) {
    if (!project || typeof project !== "object") return project;
    project.library = project.library || {};
    Object.keys(project.library).forEach(function (id) {
      normalizeSymbol(project.library[id]);
    });
    return project;
  }

  function symbolHasKeyframeAt(sym, frameNum) {
    if (!sym || !Array.isArray(sym.layers)) return false;
    for (var i = 0; i < sym.layers.length; i++) {
      var l = sym.layers[i];
      if (!l || !l.visible || l.role === "audio" || l.role === "camera") continue;
      if ((l.keyframes || []).some(function (k) { return k.frame === frameNum; })) return true;
    }
    return false;
  }

  function resolveSymbolFrame(sym, hostFrame, opts) {
    var o = opts || {};
    var mode = sym.playMode || (sym.kind === "button" ? "button" : "loop");
    var total = Math.max(1, Number(sym.totalFrames) || 1);
    if (mode === "button") {
      if (o.buttonState === "down") {
        if (symbolHasKeyframeAt(sym, 3)) return { frame: 3, fallbackState: null };
        return { frame: 1, fallbackState: "down" };
      }
      if (o.buttonState === "over") {
        if (symbolHasKeyframeAt(sym, 2)) return { frame: 2, fallbackState: null };
        return { frame: 1, fallbackState: "over" };
      }
      return { frame: 1, fallbackState: null };
    }
    if (mode === "single") {
      var sf = Math.max(1, Math.min(total, Math.round(Number(o.singleFrame) || 1)));
      return { frame: sf, fallbackState: null };
    }
    if (mode === "once") {
      return { frame: Math.max(1, Math.min(total, Math.round(Number(hostFrame) || 1))), fallbackState: null };
    }
    // loop
    var hf = Math.max(1, Math.round(Number(hostFrame) || 1));
    return { frame: ((hf - 1) % total) + 1, fallbackState: null };
  }

  function evaluateSymbolItems(sym, hostFrame, opts) {
    if (!sym) return { items: [], frame: 1, fallbackState: null };
    if (!Array.isArray(sym.layers)) normalizeSymbol(sym);
    var resolved = resolveSymbolFrame(sym, hostFrame, opts);
    var out = evaluateFrameLayers(sym, resolved.frame);
    return { items: out, frame: resolved.frame, fallbackState: resolved.fallbackState };
  }

  function isInteractiveInstance(it, library) {
    if (!it || it.type !== "instance") return false;
    if (it.action && it.action.kind && it.action.kind !== "none") return true;
    var sym = library && library[it.symbolId];
    return !!(sym && (sym.playMode === "button" || sym.kind === "button"));
  }

  var bitmapImgCache = {}; // dataUrl -> HTMLImageElement

  function getCachedBitmapImg(dataUrl) {
    if (!dataUrl) return null;
    if (bitmapImgCache[dataUrl]) return bitmapImgCache[dataUrl];
    var img = new Image();
    img.src = dataUrl;
    bitmapImgCache[dataUrl] = img;
    return img;
  }

  function renderCompositeFrame(ctx, project, frameNum, opts) {
    var o = opts || {};
    var Vec = window.SPA.Vector;
    var w = project.width || 550;
    var h = project.height || 400;
    var lib = project.library || {};
    var cam = o.useCamera !== false ? getCameraBox(project, frameNum) : null;

    ctx.fillStyle = project.bgColor || "#ffffff";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    if (cam) applyCameraTransform(ctx, cam, w, h);
    var layers = project.layers || [];
    for (var i = layers.length - 1; i >= 0; i--) {
      var l = layers[i];
      if (!l.visible || l.role === "camera" || l.role === "mask" || l.role === "audio") continue;
      var lOp = Math.max(0, Math.min(1, l.opacity != null ? l.opacity : 1));
      if (l.role === "bitmap") {
        var bkf = findActiveKeyframe(l, frameNum);
        var bImg = bkf && bkf.bitmapDataUrl ? getCachedBitmapImg(bkf.bitmapDataUrl) : null;
        if (bImg && bImg.complete && bImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalAlpha *= lOp;
          ctx.drawImage(bImg, 0, 0, w, h);
          ctx.restore();
        }
        continue;
      }
      var items = evaluateLayerAtFrame(l, frameNum);
      if (o.overrideItem) items = items.map(o.overrideItem);
      var maskLayer = l.role === "masked" ? findMaskLayerAbove(layers, i) : null;
      var drawOne = function (it) {
        var extra = o.itemOpts ? o.itemOpts(it) : {};
        var merged = Object.assign({ frame: frameNum }, extra);
        Vec.drawItem(ctx, it, lib, merged);
      };
      if (maskLayer && Vec.traceMaskPaths) {
        ctx.save();
        ctx.globalAlpha *= lOp;
        var maskItems = evaluateLayerAtFrame(maskLayer, frameNum);
        if (Vec.traceMaskPaths(ctx, maskItems, lib, frameNum)) ctx.clip();
        items.forEach(drawOne);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha *= lOp;
        items.forEach(drawOne);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function getFrameAction(project, frameNum) {
    var layers = project.layers || [];
    for (var i = 0; i < layers.length; i++) {
      var kf = (layers[i].keyframes || []).find(function (k) { return k.frame === frameNum; });
      if (kf && kf.action && kf.action.kind && kf.action.kind !== "none") return kf.action;
    }
    return null;
  }

  /* ---------------- Web Audio Engine (Chimes + Real Audio Layers) ---------------- */
  var audioCtx = null;
  var decodedAudioCache = {}; // dataUrl -> AudioBuffer (never stored on project JSON!)
  var activePlayNodes = [];
  var activeScrubNodes = [];

  function ensureAudioCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
      try { audioCtx.resume().catch(function () {}); } catch (e) {}
    }
    return audioCtx;
  }

  function dataUrlToArrayBuffer(dataUrl) {
    var comma = String(dataUrl || "").indexOf(",");
    var b64 = comma >= 0 ? dataUrl.slice(comma + 1) : String(dataUrl || "");
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function computePeaks(buffer, count) {
    var bins = count || 96;
    if (!buffer || !buffer.getChannelData) return [];
    var data = buffer.getChannelData(0);
    var step = Math.max(1, Math.floor(data.length / bins));
    var peaks = [];
    var maxP = 0.001;
    for (var i = 0; i < bins; i++) {
      var start = i * step;
      var end = Math.min(data.length, start + step);
      var p = 0;
      for (var j = start; j < end; j++) {
        var v = Math.abs(data[j]);
        if (v > p) p = v;
      }
      peaks.push(p);
      if (p > maxP) maxP = p;
    }
    return peaks.map(function (v) { return Math.round((v / maxP) * 100) / 100; });
  }

  function decodeLayerAudio(layer, onReady) {
    if (!layer || !layer.audio || !layer.audio.dataUrl) return;
    var url = layer.audio.dataUrl;
    if (decodedAudioCache[url]) {
      var cached = decodedAudioCache[url];
      if (!layer.audio.duration) layer.audio.duration = Math.round(cached.duration * 1000) / 1000;
      if (!layer.audio.peaks || !layer.audio.peaks.length) layer.audio.peaks = computePeaks(cached, 96);
      if (onReady) onReady(cached);
      return;
    }
    var ac = ensureAudioCtx();
    if (!ac || typeof ac.decodeAudioData !== "function") return;
    try {
      var ab = dataUrlToArrayBuffer(url);
      ac.decodeAudioData(ab, function (buf) {
        decodedAudioCache[url] = buf;
        layer.audio.duration = Math.round(buf.duration * 1000) / 1000;
        layer.audio.peaks = computePeaks(buf, 96);
        if (onReady) onReady(buf);
      }, function () {});
    } catch (e) {}
  }

  function preloadProjectAudio(project, onAnyReady) {
    ((project && project.layers) || []).forEach(function (l) {
      if (l.role === "audio" && l.audio && l.audio.dataUrl) {
        decodeLayerAudio(l, onAnyReady);
      }
    });
  }

  function stopNodeList(list) {
    while (list.length) {
      var pair = list.pop();
      try { pair.src.stop(); } catch (e) {}
      try { pair.src.disconnect(); } catch (e) {}
      try { pair.gain.disconnect(); } catch (e) {}
    }
  }

  function stopAudioPlayback() {
    stopNodeList(activePlayNodes);
  }

  function stopScrubAudio() {
    stopNodeList(activeScrubNodes);
  }

  function startAudioPlayback(project, fromFrame) {
    stopAudioPlayback();
    stopScrubAudio();
    var ac = ensureAudioCtx();
    if (!ac || typeof ac.createBufferSource !== "function") return;
    var fps = Math.max(1, (project && project.fps) || 12);
    var curSec = (Math.max(1, fromFrame || 1) - 1) / fps;
    ((project && project.layers) || []).forEach(function (l) {
      if (l.role !== "audio" || !l.visible || !l.audio || !l.audio.dataUrl) return;
      var buf = decodedAudioCache[l.audio.dataUrl];
      if (!buf) {
        decodeLayerAudio(l);
        return;
      }
      var clipStartSec = (Math.max(1, Number(l.audio.startFrame) || 1) - 1) / fps;
      var vol = l.audio.volume != null ? Math.max(0, Math.min(1, Number(l.audio.volume))) : 1;
      var src = ac.createBufferSource();
      var gain = ac.createGain();
      src.buffer = buf;
      gain.gain.value = vol;
      src.connect(gain);
      gain.connect(ac.destination);
      if (curSec >= clipStartSec) {
        var offset = curSec - clipStartSec;
        if (offset < buf.duration) {
          src.start(ac.currentTime, offset);
          activePlayNodes.push({ src: src, gain: gain });
        }
      } else {
        src.start(ac.currentTime + (clipStartSec - curSec), 0);
        activePlayNodes.push({ src: src, gain: gain });
      }
    });
  }

  function scrubAudioAtFrame(project, frameNum) {
    stopScrubAudio();
    var ac = ensureAudioCtx();
    if (!ac || typeof ac.createBufferSource !== "function") return;
    var fps = Math.max(1, (project && project.fps) || 12);
    var grainDur = Math.max(0.06, Math.min(0.18, 1.25 / fps));
    ((project && project.layers) || []).forEach(function (l) {
      if (l.role !== "audio" || !l.visible || !l.audio || !l.audio.dataUrl) return;
      var buf = decodedAudioCache[l.audio.dataUrl];
      if (!buf) {
        decodeLayerAudio(l);
        return;
      }
      var offset = (frameNum - Math.max(1, Number(l.audio.startFrame) || 1)) / fps;
      if (offset < 0 || offset >= buf.duration) return;
      var dur = Math.min(grainDur, buf.duration - offset);
      var vol = l.audio.volume != null ? Math.max(0, Math.min(1, Number(l.audio.volume))) : 1;
      var src = ac.createBufferSource();
      var gain = ac.createGain();
      var now = ac.currentTime;
      src.buffer = buf;
      if (gain.gain && typeof gain.gain.setValueAtTime === "function") {
        var fade = Math.min(0.005, dur * 0.25);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(Math.max(0.0001, vol), now + fade);
        gain.gain.setValueAtTime(Math.max(0.0001, vol), Math.max(now + fade, now + dur - fade));
        gain.gain.linearRampToValueAtTime(0.0001, now + dur);
      } else {
        gain.gain.value = vol;
      }
      src.connect(gain);
      gain.connect(ac.destination);
      src.start(now, offset, dur);
      activeScrubNodes.push({ src: src, gain: gain });
    });
  }

  function playChime(freq) {
    try {
      var ac = ensureAudioCtx();
      if (!ac) return;
      var now = ac.currentTime;
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(freq || 660, now);
      o.frequency.exponentialRampToValueAtTime((freq || 660) * 1.45, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      o.connect(g); g.connect(ac.destination);
      o.start(now); o.stop(now + 0.2);
    } catch (e) {}
  }

  /* ---------------- Interactive Player (for Test Movie!) ---------------- */
  function createPlayer(canvas, project, hooks) {
    normalizeProject(project);
    var ctx = canvas.getContext("2d");
    var Vec = window.SPA.Vector;
    var cb = hooks || {};
    var curFrame = 1;
    var playing = true;
    var score = 0;
    var hasScoreBtn = false;
    var hoverId = null;
    var downId = null;
    var overrides = {}; // instanceId -> { x, y } for dodgeScore buttons!
    var pops = [];      // floating "+1!" text effects
    var timer = null;

    // Detect if project uses scoring
    (project.layers || []).forEach(function (l) {
      (l.keyframes || []).forEach(function (kf) {
        (kf.items || []).forEach(function (it) {
          if (it.action && (it.action.kind === "addScore" || it.action.kind === "dodgeScore")) {
            hasScoreBtn = true;
          }
        });
      });
    });

  function bounceInto(val, min, max) {
    var span = Math.max(1, max - min);
    var m = ((val - min) % (span * 2) + span * 2) % (span * 2);
    return min + (m <= span ? m : span * 2 - m);
  }

  function getLiveItems() {
      var w = project.width || 550;
      var h = project.height || 400;
      return evaluateFrameLayers(project, curFrame).map(function (it) {
        if (it.id && overrides[it.id]) {
          var ov = overrides[it.id];
          return Object.assign({}, it, {
            x: bounceInto((it.x || 0) + ov.dx, 48, w - 48),
            y: bounceInto((it.y || 0) + ov.dy, 56, h - 48)
          });
        }
        return it;
      });
    }

    function applyFrameAction(f) {
      var act = getFrameAction(project, f);
      if (!act) return false;
      if (act.kind === "stop") { playing = false; stopAudioPlayback(); return true; }
      if (act.kind === "gotoAndPlay") {
        curFrame = Math.max(1, Math.min(project.totalFrames || 60, Number(act.targetFrame) || 1));
        playing = true;
        startAudioPlayback(project, curFrame);
        return true;
      }
      if (act.kind === "gotoAndStop") {
        curFrame = Math.max(1, Math.min(project.totalFrames || 60, Number(act.targetFrame) || 1));
        playing = false;
        stopAudioPlayback();
        return true;
      }
      return false;
    }

    function render() {
      var w = project.width || 550;
      var h = project.height || 400;
      var dpr = Math.min(3, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      if (canvas.style) {
        canvas.style.width = w + "px";
        canvas.style.height = h + "px";
      }
      if (typeof ctx.setTransform === "function") ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderCompositeFrame(ctx, project, curFrame, {
        useCamera: true,
        overrideItem: function (it) {
          if (it.id && overrides[it.id]) {
            var ov = overrides[it.id];
            return Object.assign({}, it, {
              x: bounceInto((it.x || 0) + ov.dx, 48, w - 48),
              y: bounceInto((it.y || 0) + ov.dy, 56, h - 48)
            });
          }
          return it;
        },
        itemOpts: function (it) {
          if (isInteractiveInstance(it, project.library)) {
            if (it.id === downId) return { buttonState: "down" };
            if (it.id === hoverId) return { buttonState: "over" };
          }
          return {};
        }
      });

      // Score HUD pill
      if (hasScoreBtn) {
        ctx.save();
        ctx.fillStyle = "rgba(45, 27, 11, 0.82)";
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") ctx.roundRect(10, 10, 108, 30, 15);
        else ctx.rect(10, 10, 108, 30);
        ctx.fill();
        ctx.fillStyle = "#ffe066";
        ctx.font = "bold 14px Tahoma, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("★ Score: " + score, 22, 25);
        ctx.restore();
      }

      // Pop effects
      for (var i = pops.length - 1; i >= 0; i--) {
        var p = pops[i];
        p.life -= 0.08;
        p.y -= 2;
        if (p.life <= 0) { pops.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = "#d97706";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.font = "bold 20px Tahoma, sans-serif";
        ctx.textAlign = "center";
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
      }
      if (cb.onFrame) cb.onFrame(curFrame, playing, score);
    }

    function runButtonAction(item, clickX, clickY) {
      var act = item.action || {};
      var total = project.totalFrames || 60;
      if (act.kind === "gotoAndPlay") {
        curFrame = Math.max(1, Math.min(total, Number(act.targetFrame) || 1));
        playing = true;
        playChime(587);
        startAudioPlayback(project, curFrame);
        applyFrameAction(curFrame);
      } else if (act.kind === "gotoAndStop") {
        curFrame = Math.max(1, Math.min(total, Number(act.targetFrame) || 1));
        playing = false;
        stopAudioPlayback();
        playChime(523);
      } else if (act.kind === "play") {
        playing = true;
        startAudioPlayback(project, curFrame);
        playChime(587);
      } else if (act.kind === "stop") {
        playing = false;
        stopAudioPlayback();
      } else if (act.kind === "nextFrame") {
        curFrame = curFrame >= total ? 1 : curFrame + 1;
        playing = false;
        stopAudioPlayback();
      } else if (act.kind === "prevFrame") {
        curFrame = curFrame <= 1 ? total : curFrame - 1;
        playing = false;
        stopAudioPlayback();
      } else if (act.kind === "addScore") {
        score++;
        pops.push({ x: clickX, y: clickY - 12, text: "+1!", life: 1 });
        playChime(784);
      } else if (act.kind === "dodgeScore") {
        score++;
        pops.push({ x: clickX, y: clickY - 12, text: "+1!", life: 1 });
        playChime(880);
        var w = project.width || 550;
        var h = project.height || 400;
        var baseItem = evaluateFrameLayers(project, curFrame).find(function (x) { return x.id === item.id; }) || item;
        var baseX = baseItem.x || 0;
        var baseY = baseItem.y || 0;
        var rx = Math.round(56 + Math.random() * Math.max(40, w - 112));
        var ry = Math.round(68 + Math.random() * Math.max(40, h - 124));
        if (Math.hypot(rx - (item.x || 0), ry - (item.y || 0)) < 90) {
          rx = Math.round(w - rx);
          ry = Math.round(68 + Math.random() * Math.max(40, h - 124));
        }
        overrides[item.id] = { dx: rx - baseX, dy: ry - baseY };
      } else if (act.kind === "customJS" && act.js) {
        var api = {
          play: function () { playing = true; startAudioPlayback(project, curFrame); },
          stop: function () { playing = false; stopAudioPlayback(); },
          gotoAndPlay: function (f) { curFrame = Math.max(1, Math.min(total, Number(f) || 1)); playing = true; startAudioPlayback(project, curFrame); },
          gotoAndStop: function (f) { curFrame = Math.max(1, Math.min(total, Number(f) || 1)); playing = false; stopAudioPlayback(); },
          addScore: function (n) { score += (Number(n) || 1); },
          beep: function (hz) { playChime(hz || 660); }
        };
        try { new Function("api", act.js)(api); } catch (e) {}
      }
      render();
    }

    function toStagePos(e) {
      var r = canvas.getBoundingClientRect();
      var sx = ((e.clientX - r.left) / (r.width || 1)) * (project.width || 550);
      var sy = ((e.clientY - r.top) / (r.height || 1)) * (project.height || 400);
      var cam = getCameraBox(project, curFrame);
      return screenToCameraWorld(sx, sy, cam, project.width || 550, project.height || 400);
    }

    function findButtonAt(px, py) {
      var items = getLiveItems();
      for (var i = items.length - 1; i >= 0; i--) {
        var it = items[i];
        if (!isInteractiveInstance(it, project.library)) continue;
        var b = Vec.getItemBounds(it, project.library, curFrame);
        if (b && px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4) {
          return it;
        }
      }
      return null;
    }

    function onMove(e) {
      var p = toStagePos(e);
      var btn = findButtonAt(p.x, p.y);
      hoverId = btn ? btn.id : null;
      canvas.style.cursor = btn ? "pointer" : "default";
    }
    function onDown(e) {
      var p = toStagePos(e);
      var btn = findButtonAt(p.x, p.y);
      if (btn) {
        downId = btn.id;
        render();
      }
    }
    function onUp(e) {
      var p = toStagePos(e);
      var btn = findButtonAt(p.x, p.y);
      var wasDown = downId;
      downId = null;
      if (btn && btn.id === wasDown) runButtonAction(btn, p.x, p.y);
      else render();
    }

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);

    function start() {
      stop();
      curFrame = 1;
      playing = true;
      score = 0;
      overrides = {};
      pops = [];
      applyFrameAction(1);
      preloadProjectAudio(project, function () { if (playing) startAudioPlayback(project, curFrame); });
      if (playing) startAudioPlayback(project, curFrame);
      render();
      timer = setInterval(function () {
        if (playing) {
          curFrame++;
          if (curFrame > (project.totalFrames || 60)) {
            curFrame = 1;
            startAudioPlayback(project, 1);
          }
          applyFrameAction(curFrame);
        }
        render();
      }, Math.round(1000 / Math.max(1, project.fps || 12)));
    }

    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
      stopAudioPlayback();
    }

    function destroy() {
      stop();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
    }

    start();
    return { restart: start, stop: stop, destroy: destroy };
  }

  /* ---------------- Standalone Single-File HTML5 Exporter ---------------- */
  function exportStandaloneHTML(project) {
    var safeTitle = String(project.name || "SunPaint Advance Movie").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    var jsonStr = JSON.stringify(project).replace(/<\//g, "<\\/");
    var scriptBody = [
      "(function(){",
      "var P=" + jsonStr + ";",
      "var c=document.getElementById('stage'),ctx=c.getContext('2d'),W=P.width||550,H=P.height||400;",
      "var cur=1,playing=true,score=0,hover=null,down=null,ov={},pops=[],ac=null,hasScore=false,aBufs={},aNodes=[],audUnlocked=false,bImgs={};",
      "function loadBitmaps(){(P.layers||[]).forEach(function(l){if(l.role!=='bitmap')return;(l.keyframes||[]).forEach(function(k){if(k.bitmapDataUrl&&!bImgs[k.bitmapDataUrl]){var im=new Image();im.src=k.bitmapDataUrl;bImgs[k.bitmapDataUrl]=im;}});});}",
      "function initAC(){var A=window.AudioContext||window.webkitAudioContext;if(!A)return null;if(!ac)ac=new A();if(ac.state==='suspended'&&ac.resume)ac.resume().catch(function(){});return ac;}",
      "function stopAud(){while(aNodes.length){var n=aNodes.pop();try{n.stop();}catch(e){}}}",
      "function syncAud(f){stopAud();var a=initAC();if(!a||!a.createBufferSource)return;var fps=Math.max(1,P.fps||12),cs=(Math.max(1,f||1)-1)/fps;(P.layers||[]).forEach(function(l){if(l.role!=='audio'||!l.visible||!l.audio||!l.audio.dataUrl)return;var buf=aBufs[l.id];if(!buf)return;var st=(Math.max(1,Number(l.audio.startFrame)||1)-1)/fps,s=a.createBufferSource(),g=a.createGain();s.buffer=buf;g.gain.value=l.audio.volume!=null?Number(l.audio.volume):1;s.connect(g);g.connect(a.destination);if(cs>=st){var off=cs-st;if(off<buf.duration){s.start(a.currentTime,off);aNodes.push(s);}}else{s.start(a.currentTime+(st-cs),0);aNodes.push(s);}});}",
      "function loadAud(){var a=initAC();if(!a||!a.decodeAudioData)return;(P.layers||[]).forEach(function(l){if(l.role!=='audio'||!l.audio||!l.audio.dataUrl)return;var d=l.audio.dataUrl,cm=d.indexOf(','),b=atob(cm>=0?d.slice(cm+1):d),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);a.decodeAudioData(u.buffer,function(buf){aBufs[l.id]=buf;if(playing)syncAud(cur);},function(){});});}",
      "function bounceInto(v,mn,mx){var sp=Math.max(1,mx-mn),m=((v-mn)%(sp*2)+sp*2)%(sp*2);return mn+(m<=sp?m:sp*2-m);}",
      "(P.layers||[]).forEach(function(l){(l.keyframes||[]).forEach(function(k){(k.items||[]).forEach(function(it){if(it.action&&(it.action.kind==='addScore'||it.action.kind==='dodgeScore'))hasScore=true;});});});",
      "function beep(hz){try{var A=window.AudioContext||window.webkitAudioContext;if(!A)return;if(!ac)ac=new A();var n=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(hz||660,n);o.frequency.exponentialRampToValueAtTime((hz||660)*1.45,n+0.14);g.gain.setValueAtTime(0.001,n);g.gain.linearRampToValueAtTime(0.18,n+0.015);g.gain.exponentialRampToValueAtTime(0.001,n+0.18);o.connect(g);g.connect(ac.destination);o.start(n);o.stop(n+0.2);}catch(e){}}",
      "function lerp(a,b,t){return a+(b-a)*t;}",
      "function tracePoly(pts){if(!pts||!pts.length)return;ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);if(pts.length===2){ctx.lineTo(pts[1][0],pts[1][1]);return;}for(var i=1;i<pts.length-1;i++){var mx=(pts[i][0]+pts[i+1][0])*0.5,my=(pts[i][1]+pts[i+1][1])*0.5;ctx.quadraticCurveTo(pts[i][0],pts[i][1],mx,my);}ctx.lineTo(pts[pts.length-1][0],pts[pts.length-1][1]);}",
      "function drawVarStroke(pts,maxW,minR,col){var n=pts.length;if(!n)return;var sm=[];if(n===1){var r0=Math.max(0.35,maxW*0.5*(minR+(1-minR)*Math.max(0.05,Math.min(1,pts[0][2]!=null?pts[0][2]:1))));ctx.beginPath();ctx.arc(pts[0][0],pts[0][1],r0,0,Math.PI*2);ctx.fillStyle=col;ctx.fill();return;}if(n===2){sm=[pts[0],pts[1]];}else{sm.push(pts[0]);for(var i=1;i<n-1;i++){var a=pts[i-1],b=pts[i],d=pts[i+1],pA=a[2]!=null?a[2]:1,pB=b[2]!=null?b[2]:1,pD=d[2]!=null?d[2]:1;var m0=[(a[0]+b[0])*0.5,(a[1]+b[1])*0.5,(pA+pB)*0.5],m1=[(b[0]+d[0])*0.5,(b[1]+d[1])*0.5,(pB+pD)*0.5];for(var s=1;s<=3;s++){var t=s/3,u=1-t;sm.push([u*u*m0[0]+2*u*t*b[0]+t*t*m1[0],u*u*m0[1]+2*u*t*b[1]+t*t*m1[1],u*u*m0[2]+2*u*t*pB+t*t*m1[2]]);}}sm.push(pts[n-1]);}var L=[],R=[],tx=1,ty=0;for(var k=0;k<sm.length;k++){var pv=sm[Math.max(0,k-1)],nx=sm[Math.min(sm.length-1,k+1)],dx=nx[0]-pv[0],dy=nx[1]-pv[1],ln=Math.hypot(dx,dy);if(ln>1e-5){tx=dx/ln;ty=dy/ln;}var pr=Math.max(0.05,Math.min(1,sm[k][2]!=null?sm[k][2]:1)),rad=Math.max(0.35,maxW*0.5*(minR+(1-minR)*pr)),vx=-ty,vy=tx;L.push([sm[k][0]+vx*rad,sm[k][1]+vy*rad]);R.push([sm[k][0]-vx*rad,sm[k][1]-vy*rad]);}ctx.beginPath();ctx.moveTo(L[0][0],L[0][1]);for(var li=1;li<L.length;li++)ctx.lineTo(L[li][0],L[li][1]);var ePt=sm[sm.length-1],ep=Math.max(0.05,Math.min(1,ePt[2]!=null?ePt[2]:1)),er=Math.max(0.35,maxW*0.5*(minR+(1-minR)*ep)),ea=Math.atan2(R[R.length-1][1]-ePt[1],R[R.length-1][0]-ePt[0]),la=Math.atan2(L[L.length-1][1]-ePt[1],L[L.length-1][0]-ePt[0]);for(var ci=1;ci<=6;ci++){var ang=la+(Math.PI)*(ci/6)*(((ea-la+Math.PI*3)%(Math.PI*2))-Math.PI>=0?1:-1);ctx.lineTo(ePt[0]+Math.cos(ang)*er,ePt[1]+Math.sin(ang)*er);}for(var ri=R.length-1;ri>=0;ri--)ctx.lineTo(R[ri][0],R[ri][1]);var sPt=sm[0],sp=Math.max(0.05,Math.min(1,sPt[2]!=null?sPt[2]:1)),sr=Math.max(0.35,maxW*0.5*(minR+(1-minR)*sp)),sa=Math.atan2(R[0][1]-sPt[1],R[0][0]-sPt[0]),sla=Math.atan2(L[0][1]-sPt[1],L[0][0]-sPt[0]);for(var si=1;si<=6;si++){var sang=sa+(Math.PI)*(si/6)*(((sla-sa+Math.PI*3)%(Math.PI*2))-Math.PI>=0?1:-1);ctx.lineTo(sPt[0]+Math.cos(sang)*sr,sPt[1]+Math.sin(sang)*sr);}ctx.closePath();ctx.fillStyle=col;ctx.fill();}",
      "function symHasKf(sym,f){var L=sym.layers||[];for(var i=0;i<L.length;i++){if(!L[i]||!L[i].visible||L[i].role==='audio'||L[i].role==='camera')continue;if((L[i].keyframes||[]).some(function(k){return k.frame===f;}))return true;}return false;}",
      "function symEval(sym,hostF,bs,sf){if(!sym)return{items:[],frame:1,fb:null};if(!Array.isArray(sym.layers))return{items:sym.items||[],frame:1,fb:bs||null};var m=sym.playMode||(sym.kind==='button'?'button':'loop'),tot=Math.max(1,Number(sym.totalFrames)||1),f=1,fb=null;if(m==='button'){if(bs==='down'){if(symHasKf(sym,3))f=3;else{f=1;fb='down';}}else if(bs==='over'){if(symHasKf(sym,2))f=2;else{f=1;fb='over';}}else f=1;}else if(m==='single'){f=Math.max(1,Math.min(tot,Math.round(Number(sf)||1)));}else if(m==='once'){f=Math.max(1,Math.min(tot,Math.round(Number(hostF)||1)));}else{f=((Math.max(1,Math.round(Number(hostF)||1))-1)%tot)+1;}var out=[],L=sym.layers;for(var i=L.length-1;i>=0;i--){if(!L[i]||!L[i].visible||L[i].role==='camera'||L[i].role==='mask'||L[i].role==='audio')continue;evalLayer(L[i],f).forEach(function(it){out.push(it);});}return{items:out,frame:f,fb:fb};}",
      "function isInter(it){if(!it||it.type!=='instance')return false;if(it.action&&it.action.kind&&it.action.kind!=='none')return true;var s=P.library&&P.library[it.symbolId];return!!(s&&(s.playMode==='button'||s.kind==='button'));}",
      "function drawItem(it,bs,fn,dp){dp=dp||0;if(!it||dp>8)return;ctx.save();ctx.globalAlpha*=(it.opacity!=null?it.opacity:1);ctx.translate(it.x||0,it.y||0);if(it.rotation)ctx.rotate(it.rotation*Math.PI/180);ctx.scale(it.scaleX!=null?it.scaleX:1,it.scaleY!=null?it.scaleY:1);",
      "if(it.type==='fill'&&it.contours){ctx.beginPath();it.contours.forEach(function(lp){if(lp.length<3)return;ctx.moveTo(lp[0][0],lp[0][1]);for(var i=1;i<lp.length;i++)ctx.lineTo(lp[i][0],lp[i][1]);ctx.closePath();});ctx.fillStyle=it.fillColor||'#f7c948';ctx.fill('evenodd');}",
      "else if(it.type==='stroke'&&it.points&&it.points.length){if(it.variableWidth&&it.points[0].length>=3){drawVarStroke(it.points,Math.max(1,it.strokeWidth||3),it.minWidthRatio!=null?it.minWidthRatio:0.15,it.strokeColor||'#2d1b0b');}else{ctx.strokeStyle=it.strokeColor||'#2d1b0b';ctx.lineWidth=it.strokeWidth||3;ctx.lineCap='round';ctx.lineJoin='round';tracePoly(it.points);ctx.stroke();}}",
      "else if(it.type==='line'){ctx.strokeStyle=it.strokeColor||'#2d1b0b';ctx.lineWidth=it.strokeWidth||3;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(it.x1,it.y1);ctx.lineTo(it.x2,it.y2);ctx.stroke();}",
      "else if(it.type==='rect'){var rx=it.x1!=null?it.x1:-it.w/2,ry=it.y1!=null?it.y1:-it.h/2;ctx.beginPath();if(it.radius&&ctx.roundRect)ctx.roundRect(rx,ry,it.w,it.h,it.radius);else ctx.rect(rx,ry,it.w,it.h);if(it.fillColor&&it.fillColor!=='none'){ctx.fillStyle=it.fillColor;ctx.fill();}if(it.strokeColor&&it.strokeColor!=='none'&&it.strokeWidth){ctx.strokeStyle=it.strokeColor;ctx.lineWidth=it.strokeWidth;ctx.stroke();}}",
      "else if(it.type==='oval'){ctx.beginPath();ctx.ellipse(0,0,Math.abs(it.w)/2,Math.abs(it.h)/2,0,0,Math.PI*2);if(it.fillColor&&it.fillColor!=='none'){ctx.fillStyle=it.fillColor;ctx.fill();}if(it.strokeColor&&it.strokeColor!=='none'&&it.strokeWidth){ctx.strokeStyle=it.strokeColor;ctx.lineWidth=it.strokeWidth;ctx.stroke();}}",
      "else if(it.type==='text'){var fs=it.fontSize||24;ctx.font=(it.bold?'bold ':'')+fs+'px '+(it.fontFamily||'Tahoma,sans-serif');ctx.textAlign=it.align||'center';ctx.textBaseline='middle';var ls=String(it.content||'').split('\\n'),lh=fs*1.22,sy=-((ls.length-1)*lh)/2;ls.forEach(function(ln,i){if(it.outlineColor&&it.outlineColor!=='none'){ctx.strokeStyle=it.outlineColor;ctx.lineWidth=Math.max(2,fs*0.14);ctx.lineJoin='round';ctx.strokeText(ln,0,sy+i*lh);}ctx.fillStyle=it.color||'#2d1b0b';ctx.fillText(ln,0,sy+i*lh);});}",
      "else if(it.type==='instance'&&P.library&&P.library[it.symbolId]){var sym=P.library[it.symbolId],ev=symEval(sym,fn||cur,bs,it.singleFrame);if(ev.fb==='over')ctx.scale(1.06,1.06);else if(ev.fb==='down')ctx.scale(0.95,0.95);ev.items.forEach(function(ch){drawItem(ch,null,ev.frame,dp+1);});}",
      "ctx.restore();}",
      "function rawB(it,fn,dp){dp=dp||0;if(dp>8)return null;var mnX=1e9,mnY=1e9,mxX=-1e9,mxY=-1e9;function ex(x,y){if(x<mnX)mnX=x;if(y<mnY)mnY=y;if(x>mxX)mxX=x;if(y>mxY)mxY=y;}if(it.type==='rect'){var rx=it.x1!=null?it.x1:-it.w/2,ry=it.y1!=null?it.y1:-it.h/2;ex(rx,ry);ex(rx+it.w,ry+it.h);}else if(it.type==='oval'){ex(-it.w/2,-it.h/2);ex(it.w/2,it.h/2);}else if(it.type==='fill'&&it.contours){it.contours.forEach(function(l){l.forEach(function(p){ex(p[0],p[1]);});});}else if(it.type==='instance'&&P.library&&P.library[it.symbolId]){var ev=symEval(P.library[it.symbolId],fn||cur,null,it.singleFrame);ev.items.forEach(function(ch){var b=itemB(ch,ev.frame,dp+1);if(b){ex(b.x,b.y);ex(b.x+b.w,b.y+b.h);}});}else{ex(-30,-20);ex(30,20);}return mnX<1e8?{minX:mnX,minY:mnY,maxX:mxX,maxY:mxY}:null;}",
      "function itemB(it,fn,dp){var rb=rawB(it,fn,dp);if(!rb)return null;var sx=it.scaleX!=null?it.scaleX:1,sy=it.scaleY!=null?it.scaleY:1,tx=it.x||0,ty=it.y||0;return{x:tx+rb.minX*sx,y:ty+rb.minY*sy,w:(rb.maxX-rb.minX)*sx,h:(rb.maxY-rb.minY)*sy};}",
      "function evalLayer(l,f){if(!l||!l.visible)return[];var a=null,b=null;(l.keyframes||[]).forEach(function(k){if(k.frame<=f&&(!a||k.frame>a.frame))a=k;});if(!a)return[];var ia=a.items||[];if(a.tween!=='motion'||f===a.frame)return ia;(l.keyframes||[]).forEach(function(k){if(k.frame>a.frame&&(!b||k.frame<b.frame))b=k;});if(!b||!b.items||!b.items.length)return ia;var t=Math.max(0,Math.min(1,(f-a.frame)/Math.max(1,b.frame-a.frame)));return ia.map(function(x){var y=b.items.find(function(z){return z.id===x.id||(x.instanceName&&z.instanceName===x.instanceName)||(x.symbolId&&z.symbolId===x.symbolId);})||(ia.length===1&&b.items.length===1?b.items[0]:null);if(!y)return x;return Object.assign({},x,{x:lerp(x.x||0,y.x||0,t),y:lerp(x.y||0,y.y||0,t),scaleX:lerp(x.scaleX!=null?x.scaleX:1,y.scaleX!=null?y.scaleX:1,t),scaleY:lerp(x.scaleY!=null?x.scaleY:1,y.scaleY!=null?y.scaleY:1,t),rotation:lerp(x.rotation||0,y.rotation||0,t),opacity:lerp(x.opacity!=null?x.opacity:1,y.opacity!=null?y.opacity:1,t)});});}",
      "function evalRaw(){var out=[],L=P.layers||[];for(var i=L.length-1;i>=0;i--){if(L[i].role==='camera'||L[i].role==='mask'||L[i].role==='audio')continue;evalLayer(L[i],cur).forEach(function(it){out.push(it);});}return out;}",
      "function getCam(){var L=P.layers||[];for(var i=0;i<L.length;i++){if(!L[i].visible||L[i].role!=='camera')continue;var a=evalLayer(L[i],cur);var r=a.find(function(x){return x&&x.type==='rect';})||a[0];if(r)return{cx:r.x!=null?r.x:W/2,cy:r.y!=null?r.y:H/2,w:Math.max(20,(r.w||W*0.6)*Math.abs(r.scaleX!=null?r.scaleX:1)),h:Math.max(20,(r.h||H*0.6)*Math.abs(r.scaleY!=null?r.scaleY:1)),rot:r.rotation||0};}return null;}",
      "function traceMask(items){var cnt=0;ctx.beginPath();(items||[]).forEach(function(it){if(it.type==='rect'){var mw=it.w*(it.scaleX!=null?it.scaleX:1),mh=it.h*(it.scaleY!=null?it.scaleY:1);ctx.rect((it.x||0)-mw/2,(it.y||0)-mh/2,mw,mh);cnt++;}else if(it.type==='oval'){var ow=Math.abs(it.w)*Math.abs(it.scaleX!=null?it.scaleX:1),oh=Math.abs(it.h)*Math.abs(it.scaleY!=null?it.scaleY:1);ctx.moveTo((it.x||0)+ow/2,it.y||0);ctx.ellipse(it.x||0,it.y||0,ow/2,oh/2,0,0,Math.PI*2);cnt++;}else if(it.type==='fill'&&it.contours){it.contours.forEach(function(lp){if(lp.length<3)return;ctx.moveTo((it.x||0)+lp[0][0],(it.y||0)+lp[0][1]);for(var i=1;i<lp.length;i++)ctx.lineTo((it.x||0)+lp[i][0],(it.y||0)+lp[i][1]);ctx.closePath();cnt++;});}});return cnt>0;}",
      "function applyOv(it){if(it.id&&ov[it.id]){var o=ov[it.id];return Object.assign({},it,{x:bounceInto((it.x||0)+o.dx,48,W-48),y:bounceInto((it.y||0)+o.dy,56,H-48)});}return it;}",
      "function liveItems(){return evalRaw().map(applyOv);}",
      "function frameAct(f){var L=P.layers||[];for(var i=0;i<L.length;i++){var k=(L[i].keyframes||[]).find(function(x){return x.frame===f;});if(k&&k.action&&k.action.kind!=='none'){var a=k.action;if(a.kind==='stop'){playing=false;stopAud();}else if(a.kind==='gotoAndPlay'){cur=Number(a.targetFrame)||1;playing=true;syncAud(cur);}else if(a.kind==='gotoAndStop'){cur=Number(a.targetFrame)||1;playing=false;stopAud();}return;}}}",
      "function render(){var dpr=Math.min(3,window.devicePixelRatio||1);var tw=Math.round(W*dpr),th=Math.round(H*dpr);if(c.width!==tw||c.height!==th){c.width=tw;c.height=th;}c.style.width=W+'px';c.style.height=H+'px';ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=P.bgColor||'#fff';ctx.fillRect(0,0,W,H);var cam=getCam();ctx.save();if(cam){ctx.translate(W/2,H/2);if(cam.rot)ctx.rotate(-cam.rot*Math.PI/180);ctx.scale(W/cam.w,H/cam.h);ctx.translate(-cam.cx,-cam.cy);}var L=P.layers||[];for(var li=L.length-1;li>=0;li--){var ly=L[li];if(!ly.visible||ly.role==='camera'||ly.role==='mask'||ly.role==='audio')continue;var lOp=ly.opacity!=null?Math.max(0,Math.min(1,ly.opacity)):1;if(ly.role==='bitmap'){var bkf=null;(ly.keyframes||[]).forEach(function(k){if(k.frame<=cur&&(!bkf||k.frame>bkf.frame))bkf=k;});var bIm=bkf&&bkf.bitmapDataUrl&&bImgs[bkf.bitmapDataUrl];if(bIm&&bIm.complete&&bIm.naturalWidth>0){ctx.save();ctx.globalAlpha*=lOp;ctx.drawImage(bIm,0,0,W,H);ctx.restore();}continue;}var mLy=null;if(ly.role==='masked'){for(var mi=li-1;mi>=0;mi--){if(L[mi].role==='mask'&&L[mi].visible){mLy=L[mi];break;}if(L[mi].role!=='masked')break;}}var arr=evalLayer(ly,cur).map(applyOv);if(mLy){ctx.save();ctx.globalAlpha*=lOp;if(traceMask(evalLayer(mLy,cur)))ctx.clip();arr.forEach(function(it){drawItem(it,isInter(it)?(it.id===down?'down':it.id===hover?'over':null):null,cur,0);});ctx.restore();}else{ctx.save();ctx.globalAlpha*=lOp;arr.forEach(function(it){drawItem(it,isInter(it)?(it.id===down?'down':it.id===hover?'over':null):null,cur,0);});ctx.restore();}}ctx.restore();if(hasScore){ctx.fillStyle='rgba(45,27,11,0.82)';ctx.fillRect(10,10,108,28);ctx.fillStyle='#ffe066';ctx.font='bold 14px Tahoma,sans-serif';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText('Score: '+score,20,24);}for(var i=pops.length-1;i>=0;i--){var p=pops[i];p.life-=0.08;p.y-=2;if(p.life<=0){pops.splice(i,1);continue;}ctx.globalAlpha=p.life;ctx.fillStyle='#d97706';ctx.font='bold 18px Tahoma,sans-serif';ctx.textAlign='center';ctx.fillText(p.text,p.x,p.y);ctx.globalAlpha=1;}}",
      "function pos(e){var r=c.getBoundingClientRect(),sx=((e.clientX-r.left)/r.width)*W,sy=((e.clientY-r.top)/r.height)*H,cam=getCam();if(!cam)return{x:sx,y:sy};var dx=(sx-W/2)*(cam.w/W),dy=(sy-H/2)*(cam.h/H),rd=cam.rot*Math.PI/180;return{x:cam.cx+dx*Math.cos(rd)-dy*Math.sin(rd),y:cam.cy+dx*Math.sin(rd)+dy*Math.cos(rd)};}",
      "function hitBtn(px,py){var a=liveItems();for(var i=a.length-1;i>=0;i--){var it=a[i];if(!isInter(it))continue;var b=itemB(it,cur,0);if(b&&px>=b.x-4&&px<=b.x+b.w+4&&py>=b.y-4&&py<=b.y+b.h+4)return it;}return null;}",
      "c.addEventListener('pointermove',function(e){var p=pos(e),b=hitBtn(p.x,p.y);hover=b?b.id:null;c.style.cursor=b?'pointer':'default';});",
      "c.addEventListener('pointerdown',function(e){var p=pos(e),b=hitBtn(p.x,p.y);if(b){down=b.id;render();}});",
      "c.addEventListener('pointerup',function(e){if(!audUnlocked){audUnlocked=true;initAC();if(playing)syncAud(cur);}var p=pos(e),b=hitBtn(p.x,p.y),wd=down;down=null;if(b&&b.id===wd){var a=b.action||{};if(a.kind==='gotoAndPlay'){cur=Number(a.targetFrame)||1;playing=true;beep(587);syncAud(cur);frameAct(cur);}else if(a.kind==='gotoAndStop'){cur=Number(a.targetFrame)||1;playing=false;stopAud();beep(523);}else if(a.kind==='play'){playing=true;syncAud(cur);}else if(a.kind==='stop'){playing=false;stopAud();}else if(a.kind==='addScore'){score++;pops.push({x:p.x,y:p.y-10,text:'+1!',life:1});beep(784);}else if(a.kind==='dodgeScore'){score++;pops.push({x:p.x,y:p.y-10,text:'+1!',life:1});beep(880);var raw=evalRaw().find(function(x){return x.id===b.id;})||b;var rx=Math.round(56+Math.random()*Math.max(40,W-112)),ry=Math.round(68+Math.random()*Math.max(40,H-124));if(Math.hypot(rx-(b.x||0),ry-(b.y||0))<90)rx=Math.round(W-rx);ov[b.id]={dx:rx-(raw.x||0),dy:ry-(raw.y||0)};}else if(a.kind==='customJS'&&a.js){try{new Function('api',a.js)({play:function(){playing=true;syncAud(cur);},stop:function(){playing=false;stopAud();},gotoAndPlay:function(f){cur=Number(f)||1;playing=true;syncAud(cur);},gotoAndStop:function(f){cur=Number(f)||1;playing=false;stopAud();},addScore:function(n){score+=n||1;},beep:beep});}catch(err){}}}render();});",
      "loadAud();loadBitmaps();frameAct(1);render();setInterval(function(){if(playing){cur++;if(cur>(P.totalFrames||60)){cur=1;syncAud(1);}frameAct(cur);}render();},Math.round(1000/Math.max(1,P.fps||12)));",
      "})();"
    ].join("\n");

    return (
      "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"UTF-8\"/>\n" +
      "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>\n" +
      "<title>" + safeTitle + "</title>\n" +
      "<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#1f2937;font-family:Tahoma,sans-serif;color:#ffe28a;}canvas{max-width:96vw;max-height:86vh;background:#fff;border:3px solid #f5b82e;border-radius:6px;box-shadow:0 12px 32px rgba(0,0,0,.45);}p{margin:8px 0 0;font-size:12px;opacity:.85;}</style>\n" +
      "</head>\n<body>\n<canvas id=\"stage\"></canvas>\n<p>Made with SunPaint Advance (HTML5)</p>\n" +
      "<script>\n" + scriptBody + "\n</script>\n</body>\n</html>"
    );
  }

  window.SPA.Runtime = {
    normalizeSymbol: normalizeSymbol,
    normalizeProject: normalizeProject,
    symbolHasKeyframeAt: symbolHasKeyframeAt,
    resolveSymbolFrame: resolveSymbolFrame,
    evaluateSymbolItems: evaluateSymbolItems,
    isInteractiveInstance: isInteractiveInstance,
    evaluateLayerAtFrame: evaluateLayerAtFrame,
    evaluateFrameLayers: evaluateFrameLayers,
    getFrameAction: getFrameAction,
    getCameraBox: getCameraBox,
    applyCameraTransform: applyCameraTransform,
    renderCompositeFrame: renderCompositeFrame,
    createPlayer: createPlayer,
    exportStandaloneHTML: exportStandaloneHTML,
    playChime: playChime,
    decodeLayerAudio: decodeLayerAudio,
    preloadProjectAudio: preloadProjectAudio,
    startAudioPlayback: startAudioPlayback,
    stopAudioPlayback: stopAudioPlayback,
    scrubAudioAtFrame: scrubAudioAtFrame,
    stopScrubAudio: stopScrubAudio
  };
})();
