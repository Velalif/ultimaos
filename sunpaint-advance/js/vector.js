/* =========================================================================
   SunPaint Advance — Pure-JS Vector Graphics & Vector Fill Bucket Engine
   - Crisp smoothed freehand vector strokes (quadratic midpoint Bezier)
   - Vector lines, rects, ovals, editable text, multi-contour fills
   - Reusable Graphic & Button Symbols (recursive rendering + hover states)
   - True 2x supersampled Vector Fill Bucket with Gap Close & corner dilation
     so fills tuck cleanly UNDER vector lines (zero unfilled corner pixels!)
   - Clean standalone SVG frame exporter
   ========================================================================= */
(function () {
  window.SPA = window.SPA || {};

  function uid(prefix) {
    return (prefix || "v") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /* ---------------- Douglas-Peucker Simplification (Pressure-Aware!) ---------------- */
  function simplifyOpen(pts, eps) {
    if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
    var dMax = 0;
    var idx = 0;
    var last = pts.length - 1;
    var hasP = pts[0].length >= 3 && pts[last].length >= 3;
    var sx = pts[0][0], sy = pts[0][1], ex = pts[last][0], ey = pts[last][1];
    var dx = ex - sx, dy = ey - sy;
    var lenSq = dx * dx + dy * dy;
    for (var i = 1; i < last; i++) {
      var d = distToSeg(pts[i][0], pts[i][1], sx, sy, ex, ey);
      var err = d;
      if (hasP && pts[i].length >= 3) {
        var t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((pts[i][0] - sx) * dx + (pts[i][1] - sy) * dy) / lenSq)) : 0;
        var expectedP = pts[0][2] + (pts[last][2] - pts[0][2]) * t;
        var pErr = Math.abs(pts[i][2] - expectedP) * 8;
        if (pErr > err) err = pErr;
      }
      if (err > dMax) {
        dMax = err;
        idx = i;
      }
    }
    if (dMax > eps) {
      var left = simplifyOpen(pts.slice(0, idx + 1), eps);
      var right = simplifyOpen(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [pts[0], pts[last]];
  }

  function simplifyClosed(pts, eps) {
    if (!pts || pts.length <= 4) return pts ? pts.slice() : [];
    // Find furthest point from pts[0] to split closed loop cleanly
    var farIdx = 1;
    var maxD = -1;
    for (var i = 1; i < pts.length; i++) {
      var d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
      if (d > maxD) { maxD = d; farIdx = i; }
    }
    var a = simplifyOpen(pts.slice(0, farIdx + 1), eps);
    var b = simplifyOpen(pts.slice(farIdx).concat([pts[0]]), eps);
    return a.slice(0, -1).concat(b.slice(0, -1));
  }

  /* ---------------- Smoothed Stroke Path Helper ---------------- */
  function traceSmoothPolyline(ctx, pts) {
    if (!pts || !pts.length) return;
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1);
      return;
    }
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) {
      ctx.lineTo(pts[1][0], pts[1][1]);
      return;
    }
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
      var my = (pts[i][1] + pts[i + 1][1]) * 0.5;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    var last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }

  function getSymbolItems(sym, frameNum, opts) {
    if (!sym) return { items: [], frame: 1, fallbackState: null };
    if (window.SPA && window.SPA.Runtime && window.SPA.Runtime.evaluateSymbolItems) {
      return window.SPA.Runtime.evaluateSymbolItems(sym, frameNum || 1, opts || {});
    }
    return {
      items: Array.isArray(sym.items) ? sym.items : [],
      frame: 1,
      fallbackState: (opts && opts.buttonState) || null
    };
  }

  /* ---------------- Vector Fill Bucket (Directed Edge Chaining) ---------------- */
  function computeVectorFill(items, stageW, stageH, clickX, clickY, opts) {
    var o = opts || {};
    var ox = o.offsetX || 0;
    var oy = o.offsetY || 0;
    var frameNum = o.frame || 1;
    var gapMap = { none: 0, small: 3, medium: 6, large: 10 };
    var gapExtra = gapMap[o.gapClose || "small"] != null ? gapMap[o.gapClose || "small"] : 3;
    var fillColor = o.fillColor || "#f7c948";
    var library = o.library || {};

    var SCALE = 2;
    var mw = Math.max(16, Math.round(stageW * SCALE));
    var mh = Math.max(16, Math.round(stageH * SCALE));

    var maskCanvas = document.createElement("canvas");
    maskCanvas.width = mw;
    maskCanvas.height = mh;
    var mCtx = maskCanvas.getContext("2d");
    mCtx.clearRect(0, 0, mw, mh);
    mCtx.save();
    mCtx.scale(SCALE, SCALE);
    if (ox || oy) mCtx.translate(ox, oy);

    // Draw ONLY boundary outlines (strokes, lines, rects, ovals) with gap-closing width
    (items || []).forEach(function (it) {
      if (!it || it.type === "fill" || it.type === "text") return;
      drawBoundaryItem(mCtx, it, library, gapExtra / SCALE, frameNum, 0);
    });
    mCtx.restore();

    var raw = mCtx.getImageData(0, 0, mw, mh).data;
    var total = mw * mh;
    var barrier = new Uint8Array(total);
    for (var i = 0; i < total; i++) {
      if (raw[i * 4 + 3] > 40) barrier[i] = 1;
    }

    var sx = Math.max(0, Math.min(mw - 1, Math.round((clickX + ox) * SCALE)));
    var sy = Math.max(0, Math.min(mh - 1, Math.round((clickY + oy) * SCALE)));

    // If user clicked directly onto an outline pixel, nudge to nearest open pixel within 4px
    if (barrier[sy * mw + sx]) {
      var found = false;
      for (var rad = 1; rad <= 4 && !found; rad++) {
        for (var dy = -rad; dy <= rad && !found; dy++) {
          for (var dx = -rad; dx <= rad && !found; dx++) {
            var nx = sx + dx, ny = sy + dy;
            if (nx >= 0 && nx < mw && ny >= 0 && ny < mh && !barrier[ny * mw + nx]) {
              sx = nx; sy = ny; found = true;
            }
          }
        }
      }
      if (!found) {
        return { ok: false, reason: "Clicked directly on a line — click inside the enclosed shape!" };
      }
    }

    // Iterative 4-connected flood fill
    var filled = new Uint8Array(total);
    var stack = [sy * mw + sx];
    filled[sy * mw + sx] = 1;
    var touchesEdge = false;
    var fillCount = 0;

    while (stack.length > 0) {
      var idx = stack.pop();
      fillCount++;
      var px = idx % mw;
      var py = (idx - px) / mw;
      if (px === 0 || px === mw - 1 || py === 0 || py === mh - 1) touchesEdge = true;

      if (px > 0) {
        var l = idx - 1;
        if (!filled[l] && !barrier[l]) { filled[l] = 1; stack.push(l); }
      }
      if (px < mw - 1) {
        var r = idx + 1;
        if (!filled[r] && !barrier[r]) { filled[r] = 1; stack.push(r); }
      }
      if (py > 0) {
        var u = idx - mw;
        if (!filled[u] && !barrier[u]) { filled[u] = 1; stack.push(u); }
      }
      if (py < mh - 1) {
        var d = idx + mw;
        if (!filled[d] && !barrier[d]) { filled[d] = 1; stack.push(d); }
      }
    }

    if (touchesEdge && !o.allowEdge) {
      return { ok: false, reason: "Area isn't closed! Close the gap or increase Gap Close." };
    }
    if (fillCount < 4) {
      return { ok: false, reason: "Area too tiny to fill." };
    }

    // Dilate mask by 3px in 2x space (1.5 stage px) so vector fill tucks UNDER the outlines!
    var dilR = Math.max(2, Math.min(5, 2 + Math.round(gapExtra / 4)));
    var dilated = new Uint8Array(total);
    for (var y = 0; y < mh; y++) {
      var row = y * mw;
      for (var x = 0; x < mw; x++) {
        if (!filled[row + x]) continue;
        var y0 = Math.max(0, y - dilR);
        var y1 = Math.min(mh - 1, y + dilR);
        var x0 = Math.max(0, x - dilR);
        var x1 = Math.min(mw - 1, x + dilR);
        for (var yy = y0; yy <= y1; yy++) {
          var dr = yy * mw;
          for (var xx = x0; xx <= x1; xx++) {
            dilated[dr + xx] = 1;
          }
        }
      }
    }

    // Extract directed pixel-boundary edges for outer contours AND holes!
    var edgeMap = new Map();
    function addEdge(ax, ay, bx, by) {
      var key = (ax << 15) | ay;
      var arr = edgeMap.get(key);
      if (!arr) { arr = []; edgeMap.set(key, arr); }
      arr.push([bx, by]);
    }

    for (var ey = 0; ey < mh; ey++) {
      var erow = ey * mw;
      for (var ex = 0; ex < mw; ex++) {
        if (!dilated[erow + ex]) continue;
        if (ey === 0 || !dilated[erow - mw + ex]) addEdge(ex, ey, ex + 1, ey);               // top
        if (ex === mw - 1 || !dilated[erow + ex + 1]) addEdge(ex + 1, ey, ex + 1, ey + 1);   // right
        if (ey === mh - 1 || !dilated[erow + mw + ex]) addEdge(ex + 1, ey + 1, ex, ey + 1);  // bottom
        if (ex === 0 || !dilated[erow + ex - 1]) addEdge(ex, ey + 1, ex, ey);               // left
      }
    }

    var contours = [];
    edgeMap.forEach(function (targets, startKey) {
      while (targets.length > 0) {
        var sx0 = startKey >> 15;
        var sy0 = startKey & 0x7fff;
        var first = targets.pop();
        var loop = [[sx0, sy0]];
        var cx = first[0], cy = first[1];
        var guard = 0;
        while ((cx !== sx0 || cy !== sy0) && guard < total + 50) {
          guard++;
          loop.push([cx, cy]);
          var nextKey = (cx << 15) | cy;
          var nextList = edgeMap.get(nextKey);
          if (!nextList || !nextList.length) break;
          var nxt = nextList.pop();
          cx = nxt[0]; cy = nxt[1];
        }
        if (loop.length >= 4) {
          var simp = simplifyClosed(loop, 1.55);
          if (simp.length >= 3) {
            contours.push(simp.map(function (pt) {
              return [
                Math.round((pt[0] * 0.5 - ox) * 10) / 10,
                Math.round((pt[1] * 0.5 - oy) * 10) / 10
              ];
            }));
          }
        }
      }
    });

    if (!contours.length) {
      return { ok: false, reason: "Could not trace boundary contour." };
    }

    var item = {
      id: uid("fill"),
      type: "fill",
      contours: contours,
      fillColor: fillColor,
      opacity: 1,
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0
    };
    return { ok: true, item: item };
  }

  function drawBoundaryItem(ctx, item, library, extraWidth, frameNum, depth) {
    depth = depth || 0;
    if (depth > 8) return;
    ctx.save();
    ctx.translate(item.x || 0, item.y || 0);
    if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.scale(item.scaleX != null ? item.scaleX : 1, item.scaleY != null ? item.scaleY : 1);
    ctx.strokeStyle = "#000000";
    ctx.fillStyle = "#000000";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    var w = Math.max(2, (item.strokeWidth || 3) + (extraWidth || 0));

    if (item.type === "stroke" && item.points && item.points.length) {
      ctx.lineWidth = w;
      traceSmoothPolyline(ctx, item.points);
      ctx.stroke();
    } else if (item.type === "line") {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.stroke();
    } else if (item.type === "rect") {
      var rx = item.x1 != null ? item.x1 : -item.w / 2;
      var ry = item.y1 != null ? item.y1 : -item.h / 2;
      ctx.lineWidth = w;
      ctx.strokeRect(rx, ry, item.w, item.h);
    } else if (item.type === "oval") {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.abs(item.w) / 2, Math.abs(item.h) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.type === "instance" && library && library[item.symbolId]) {
      var sym = library[item.symbolId];
      var ev = getSymbolItems(sym, frameNum || 1, { singleFrame: item.singleFrame });
      ev.items.forEach(function (ch) {
        if (ch.type !== "fill" && ch.type !== "text") drawBoundaryItem(ctx, ch, library, extraWidth, ev.frame, depth + 1);
      });
    }
    ctx.restore();
  }

  /* ---------------- Variable-Width Pressure Ribbon Builder ---------------- */
  function isVariableStroke(item) {
    return !!(item && item.type === "stroke" && item.variableWidth && item.points && item.points.length && item.points[0].length >= 3);
  }

  function buildVariableStrokeOutline(pts, maxWidth, minRatio) {
    var n = pts ? pts.length : 0;
    if (!n) return [];
    var maxW = Math.max(1, Number(maxWidth) || 3);
    var minR = minRatio != null ? Math.max(0.05, Math.min(0.95, Number(minRatio))) : 0.15;

    function radiusAt(p) {
      var pr = p != null ? Math.max(0.05, Math.min(1, Number(p))) : 1;
      return Math.max(0.35, (maxW * 0.5) * (minR + (1 - minR) * pr));
    }

    if (n === 1) {
      var r0 = radiusAt(pts[0][2]);
      var dot = [];
      for (var di = 0; di < 12; di++) {
        var da = (di / 12) * Math.PI * 2;
        dot.push([pts[0][0] + Math.cos(da) * r0, pts[0][1] + Math.sin(da) * r0]);
      }
      return dot;
    }

    // Smooth & densify centerline with 1-level quadratic midpoint subdivision
    var sm = [];
    if (n === 2) {
      sm = [pts[0], pts[1]];
    } else {
      sm.push(pts[0]);
      for (var i = 1; i < n - 1; i++) {
        var a = pts[i - 1], b = pts[i], d = pts[i + 1];
        var pA = a[2] != null ? a[2] : 1;
        var pB = b[2] != null ? b[2] : 1;
        var pD = d[2] != null ? d[2] : 1;
        var m0 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (pA + pB) * 0.5];
        var m1 = [(b[0] + d[0]) * 0.5, (b[1] + d[1]) * 0.5, (pB + pD) * 0.5];
        for (var s = 1; s <= 3; s++) {
          var t = s / 3, u = 1 - t;
          sm.push([
            u * u * m0[0] + 2 * u * t * b[0] + t * t * m1[0],
            u * u * m0[1] + 2 * u * t * b[1] + t * t * m1[1],
            u * u * m0[2] + 2 * u * t * pB + t * t * m1[2]
          ]);
        }
      }
      sm.push(pts[n - 1]);
    }

    var left = [], right = [];
    var tx = 1, ty = 0;
    for (var k = 0; k < sm.length; k++) {
      var prev = sm[Math.max(0, k - 1)];
      var next = sm[Math.min(sm.length - 1, k + 1)];
      var dx = next[0] - prev[0];
      var dy = next[1] - prev[1];
      var len = Math.hypot(dx, dy);
      if (len > 1e-5) { tx = dx / len; ty = dy / len; }
      var rad = radiusAt(sm[k][2]);
      var nx = -ty, ny = tx;
      left.push([sm[k][0] + nx * rad, sm[k][1] + ny * rad]);
      right.push([sm[k][0] - nx * rad, sm[k][1] - ny * rad]);
    }

    var poly = [];
    for (var li = 0; li < left.length; li++) poly.push(left[li]);

    // Rounded end cap (6 segments)
    var endPt = sm[sm.length - 1];
    var er = radiusAt(endPt[2]);
    var eLA = Math.atan2(left[left.length - 1][1] - endPt[1], left[left.length - 1][0] - endPt[0]);
    var eRA = Math.atan2(right[right.length - 1][1] - endPt[1], right[right.length - 1][0] - endPt[0]);
    var eDir = (((eRA - eLA + Math.PI * 3) % (Math.PI * 2)) - Math.PI) >= 0 ? 1 : -1;
    for (var ec = 1; ec < 6; ec++) {
      var ea = eLA + Math.PI * (ec / 6) * eDir;
      poly.push([endPt[0] + Math.cos(ea) * er, endPt[1] + Math.sin(ea) * er]);
    }

    for (var ri = right.length - 1; ri >= 0; ri--) poly.push(right[ri]);

    // Rounded start cap (6 segments)
    var startPt = sm[0];
    var sr = radiusAt(startPt[2]);
    var sRA = Math.atan2(right[0][1] - startPt[1], right[0][0] - startPt[0]);
    var sLA = Math.atan2(left[0][1] - startPt[1], left[0][0] - startPt[0]);
    var sDir = (((sLA - sRA + Math.PI * 3) % (Math.PI * 2)) - Math.PI) >= 0 ? 1 : -1;
    for (var sc = 1; sc < 6; sc++) {
      var sa = sRA + Math.PI * (sc / 6) * sDir;
      poly.push([startPt[0] + Math.cos(sa) * sr, startPt[1] + Math.sin(sa) * sr]);
    }

    return poly;
  }

  /* ---------------- Main Vector Renderer ---------------- */
  function drawItem(ctx, item, library, opts) {
    if (!item) return;
    var o = opts || {};
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, item.opacity != null ? item.opacity : 1));
    ctx.translate(item.x || 0, item.y || 0);
    if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
    ctx.scale(item.scaleX != null ? item.scaleX : 1, item.scaleY != null ? item.scaleY : 1);

    if (item.type === "fill" && item.contours && item.contours.length) {
      ctx.beginPath();
      item.contours.forEach(function (loop) {
        if (!loop || loop.length < 3) return;
        ctx.moveTo(loop[0][0], loop[0][1]);
        for (var i = 1; i < loop.length; i++) ctx.lineTo(loop[i][0], loop[i][1]);
        ctx.closePath();
      });
      ctx.fillStyle = item.fillColor || "#f7c948";
      ctx.fill("evenodd");
    } else if (item.type === "stroke" && item.points && item.points.length) {
      if (isVariableStroke(item)) {
        var outline = buildVariableStrokeOutline(
          item.points,
          Math.max(1, item.strokeWidth || 3),
          item.minWidthRatio != null ? item.minWidthRatio : 0.15
        );
        if (outline.length >= 3) {
          ctx.beginPath();
          ctx.moveTo(outline[0][0], outline[0][1]);
          for (var oi = 1; oi < outline.length; oi++) ctx.lineTo(outline[oi][0], outline[oi][1]);
          ctx.closePath();
          ctx.fillStyle = item.strokeColor || "#2d1b0b";
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = item.strokeColor || "#2d1b0b";
        ctx.lineWidth = Math.max(1, item.strokeWidth || 3);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        traceSmoothPolyline(ctx, item.points);
        ctx.stroke();
      }
    } else if (item.type === "line") {
      ctx.strokeStyle = item.strokeColor || "#2d1b0b";
      ctx.lineWidth = Math.max(1, item.strokeWidth || 3);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.stroke();
    } else if (item.type === "rect") {
      var rx = item.x1 != null ? item.x1 : -item.w / 2;
      var ry = item.y1 != null ? item.y1 : -item.h / 2;
      var rad = item.radius || 0;
      ctx.beginPath();
      if (rad > 0 && typeof ctx.roundRect === "function") {
        ctx.roundRect(rx, ry, item.w, item.h, rad);
      } else {
        ctx.rect(rx, ry, item.w, item.h);
      }
      if (item.fillColor && item.fillColor !== "none") {
        ctx.fillStyle = item.fillColor;
        ctx.fill();
      }
      if (item.strokeColor && item.strokeColor !== "none" && (item.strokeWidth || 0) > 0) {
        ctx.strokeStyle = item.strokeColor;
        ctx.lineWidth = item.strokeWidth;
        ctx.stroke();
      }
    } else if (item.type === "oval") {
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.abs(item.w) / 2, Math.abs(item.h) / 2, 0, 0, Math.PI * 2);
      if (item.fillColor && item.fillColor !== "none") {
        ctx.fillStyle = item.fillColor;
        ctx.fill();
      }
      if (item.strokeColor && item.strokeColor !== "none" && (item.strokeWidth || 0) > 0) {
        ctx.strokeStyle = item.strokeColor;
        ctx.lineWidth = item.strokeWidth;
        ctx.stroke();
      }
    } else if (item.type === "text") {
      var fSize = item.fontSize || 24;
      ctx.font = (item.bold ? "bold " : "") + fSize + "px " + (item.fontFamily || "Tahoma, sans-serif");
      ctx.textAlign = item.align || "center";
      ctx.textBaseline = "middle";
      var lines = String(item.content || "").split("\n");
      var lineH = fSize * 1.22;
      var sy = -((lines.length - 1) * lineH) / 2;
      lines.forEach(function (ln, li) {
        var ly = sy + li * lineH;
        if (item.outlineColor && item.outlineColor !== "none") {
          ctx.strokeStyle = item.outlineColor;
          ctx.lineWidth = Math.max(2, fSize * 0.14);
          ctx.lineJoin = "round";
          ctx.strokeText(ln, 0, ly);
        }
        ctx.fillStyle = item.color || "#2d1b0b";
        ctx.fillText(ln, 0, ly);
      });
    } else if (item.type === "instance" && library && library[item.symbolId]) {
      var depth = o._depth || 0;
      if (depth > 8) { ctx.restore(); return; }
      var sym = library[item.symbolId];
      var ev = getSymbolItems(sym, o.frame || 1, { buttonState: o.buttonState, singleFrame: item.singleFrame });
      if (ev.fallbackState === "over") ctx.scale(1.06, 1.06);
      else if (ev.fallbackState === "down") ctx.scale(0.95, 0.95);
      // Draw symbol layers with mask support when available
      if (Array.isArray(sym.layers) && window.SPA.Runtime && window.SPA.Runtime.evaluateLayerAtFrame) {
        var sLayers = sym.layers;
        for (var sli = sLayers.length - 1; sli >= 0; sli--) {
          var sl = sLayers[sli];
          if (!sl || !sl.visible || sl.role === "camera" || sl.role === "mask" || sl.role === "audio") continue;
          var sItems = window.SPA.Runtime.evaluateLayerAtFrame(sl, ev.frame);
          var sMask = null;
          if (sl.role === "masked") {
            for (var smi = sli - 1; smi >= 0; smi--) {
              if (sLayers[smi].role === "mask" && sLayers[smi].visible) { sMask = sLayers[smi]; break; }
              if (sLayers[smi].role !== "masked") break;
            }
          }
          if (sMask) {
            ctx.save();
            ctx.globalAlpha *= Math.max(0, Math.min(1, sl.opacity != null ? sl.opacity : 1));
            if (traceMaskPaths(ctx, window.SPA.Runtime.evaluateLayerAtFrame(sMask, ev.frame), library, ev.frame, depth + 1)) {
              ctx.clip();
            }
            sItems.forEach(function (ch) { drawItem(ctx, ch, library, { frame: ev.frame, _depth: depth + 1 }); });
            ctx.restore();
          } else {
            ctx.save();
            ctx.globalAlpha *= Math.max(0, Math.min(1, sl.opacity != null ? sl.opacity : 1));
            sItems.forEach(function (ch) { drawItem(ctx, ch, library, { frame: ev.frame, _depth: depth + 1 }); });
            ctx.restore();
          }
        }
      } else {
        ev.items.forEach(function (ch) {
          drawItem(ctx, ch, library, { frame: ev.frame, _depth: depth + 1 });
        });
      }
      if (ev.fallbackState === "over") {
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = "#ffffff";
        var sb = getRawBoundsList(ev.items, library, ev.frame, depth + 1);
        if (sb) ctx.fillRect(sb.minX - 2, sb.minY - 2, sb.maxX - sb.minX + 4, sb.maxY - sb.minY + 4);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* ---------------- Bounding Boxes & Hit Testing ---------------- */
  function getRawBounds(item, library, frameNum, depth) {
    depth = depth || 0;
    if (!item || depth > 8) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function expand(x, y) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    var pad = (item.strokeWidth || 2) * 0.5 + 2;
    if (item.type === "stroke" && item.points) {
      item.points.forEach(function (p) { expand(p[0] - pad, p[1] - pad); expand(p[0] + pad, p[1] + pad); });
    } else if (item.type === "line") {
      expand(item.x1 - pad, item.y1 - pad); expand(item.x1 + pad, item.y1 + pad);
      expand(item.x2 - pad, item.y2 - pad); expand(item.x2 + pad, item.y2 + pad);
    } else if (item.type === "fill" && item.contours) {
      item.contours.forEach(function (loop) {
        loop.forEach(function (p) { expand(p[0], p[1]); });
      });
    } else if (item.type === "rect") {
      var rx = item.x1 != null ? item.x1 : -item.w / 2;
      var ry = item.y1 != null ? item.y1 : -item.h / 2;
      expand(rx - pad, ry - pad);
      expand(rx + item.w + pad, ry + item.h + pad);
    } else if (item.type === "oval") {
      expand(-Math.abs(item.w) / 2 - pad, -Math.abs(item.h) / 2 - pad);
      expand(Math.abs(item.w) / 2 + pad, Math.abs(item.h) / 2 + pad);
    } else if (item.type === "text") {
      var fs = item.fontSize || 24;
      var lines = String(item.content || "").split("\n");
      var maxLen = 1;
      lines.forEach(function (ln) { maxLen = Math.max(maxLen, ln.length); });
      var tw = Math.max(24, maxLen * fs * 0.58);
      var th = Math.max(fs * 1.2, lines.length * fs * 1.25);
      expand(-tw / 2, -th / 2);
      expand(tw / 2, th / 2);
    } else if (item.type === "instance" && library && library[item.symbolId]) {
      var ev = getSymbolItems(library[item.symbolId], frameNum || 1, { singleFrame: item.singleFrame });
      return getRawBoundsList(ev.items, library, ev.frame, depth + 1);
    }
    if (!isFinite(minX)) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function getRawBoundsList(items, library, frameNum, depth) {
    depth = depth || 0;
    if (depth > 8) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    (items || []).forEach(function (it) {
      var b = getItemBounds(it, library, frameNum, depth);
      if (!b) return;
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.w > maxX) maxX = b.x + b.w;
      if (b.y + b.h > maxY) maxY = b.y + b.h;
    });
    if (!isFinite(minX)) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function getItemBounds(item, library, frameNum, depth) {
    var rb = getRawBounds(item, library, frameNum, depth);
    if (!rb) return null;
    var sx = item.scaleX != null ? item.scaleX : 1;
    var sy = item.scaleY != null ? item.scaleY : 1;
    var rad = ((item.rotation || 0) * Math.PI) / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var tx = item.x || 0, ty = item.y || 0;
    var corners = [
      [rb.minX * sx, rb.minY * sy],
      [rb.maxX * sx, rb.minY * sy],
      [rb.maxX * sx, rb.maxY * sy],
      [rb.minX * sx, rb.maxY * sy]
    ];
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    corners.forEach(function (pt) {
      var wx = tx + pt[0] * c - pt[1] * s;
      var wy = ty + pt[0] * s + pt[1] * c;
      if (wx < minX) minX = wx;
      if (wy < minY) minY = wy;
      if (wx > maxX) maxX = wx;
      if (wy > maxY) maxY = wy;
    });
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  /* ---------------- Shared Mask -> Directed-Edge Contour Extractor ---------------- */
  function extractContoursFromMask(maskArr, mw, mh, scale, ox, oy, simpEps) {
    var total = mw * mh;
    var edgeMap = new Map();
    function addEdge(ax, ay, bx, by) {
      var key = (ax << 15) | ay;
      var arr = edgeMap.get(key);
      if (!arr) { arr = []; edgeMap.set(key, arr); }
      arr.push([bx, by]);
    }
    for (var ey = 0; ey < mh; ey++) {
      var erow = ey * mw;
      for (var ex = 0; ex < mw; ex++) {
        if (!maskArr[erow + ex]) continue;
        if (ey === 0 || !maskArr[erow - mw + ex]) addEdge(ex, ey, ex + 1, ey);
        if (ex === mw - 1 || !maskArr[erow + ex + 1]) addEdge(ex + 1, ey, ex + 1, ey + 1);
        if (ey === mh - 1 || !maskArr[erow + mw + ex]) addEdge(ex + 1, ey + 1, ex, ey + 1);
        if (ex === 0 || !maskArr[erow + ex - 1]) addEdge(ex, ey + 1, ex, ey);
      }
    }
    var invS = 1 / scale;
    var contours = [];
    edgeMap.forEach(function (targets, startKey) {
      while (targets.length > 0) {
        var sx0 = startKey >> 15;
        var sy0 = startKey & 0x7fff;
        var first = targets.pop();
        var loop = [[sx0, sy0]];
        var cx = first[0], cy = first[1];
        var guard = 0;
        while ((cx !== sx0 || cy !== sy0) && guard < total + 50) {
          guard++;
          loop.push([cx, cy]);
          var nextKey = (cx << 15) | cy;
          var nextList = edgeMap.get(nextKey);
          if (!nextList || !nextList.length) break;
          var nxt = nextList.pop();
          cx = nxt[0]; cy = nxt[1];
        }
        if (loop.length >= 4) {
          var simp = simplifyClosed(loop, simpEps != null ? simpEps : 1.55);
          if (simp.length >= 3) {
            contours.push(simp.map(function (pt) {
              return [
                Math.round((pt[0] * invS - ox) * 10) / 10,
                Math.round((pt[1] * invS - oy) * 10) / 10
              ];
            }));
          }
        }
      }
    });
    return contours;
  }

  /* ---------------- Fill Brush (Paints Merged Vector Fill Shapes!) ---------------- */
  function buildFillBrushItem(pts, maxWidth, minRatio, fillColor) {
    var outline = buildVariableStrokeOutline(pts, maxWidth, minRatio);
    if (!outline || outline.length < 3) return null;
    var simp = outline.length > 6 ? simplifyClosed(outline, 0.75) : outline;
    if (simp.length < 3) simp = outline;
    return {
      id: uid("fill"),
      type: "fill",
      contours: [simp.map(function (pt) {
        return [Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10];
      })],
      fillColor: fillColor || "#f7c948",
      opacity: 1,
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0
    };
  }

  function rectsOverlapPad(a, b, pad) {
    pad = pad || 2;
    return !(a.x + a.w + pad < b.x || b.x + b.w + pad < a.x || a.y + a.h + pad < b.y || b.y + b.h + pad < a.y);
  }

  function mergeFillIntoItems(items, newFill, stageW, stageH, offsetX, offsetY) {
    if (!newFill || newFill.type !== "fill") return items.concat([newFill]);
    var newB = getItemBounds(newFill, {}, 1);
    if (!newB) return items.concat([newFill]);
    var normCol = String(newFill.fillColor || "").trim().toLowerCase();
    var normOp = newFill.opacity != null ? Number(newFill.opacity) : 1;

    var toMerge = [];
    var keep = [];
    (items || []).forEach(function (it) {
      if (it && it.type === "fill" &&
          String(it.fillColor || "").trim().toLowerCase() === normCol &&
          Math.abs((it.opacity != null ? Number(it.opacity) : 1) - normOp) < 0.005) {
        var b = getItemBounds(it, {}, 1);
        if (b && rectsOverlapPad(b, newB, 2)) {
          toMerge.push(it);
          return;
        }
      }
      keep.push(it);
    });

    if (!toMerge.length) {
      return keep.concat([newFill]);
    }

    // Pull in any additional same-color fills touching the combined bounding region
    var group = toMerge.concat([newFill]);
    var changed = true;
    while (changed) {
      changed = false;
      var gb = getRawBoundsList(group, {}, 1);
      if (!gb) break;
      var gRect = { x: gb.minX, y: gb.minY, w: gb.maxX - gb.minX, h: gb.maxY - gb.minY };
      var nextKeep = [];
      keep.forEach(function (it) {
        if (it && it.type === "fill" &&
            String(it.fillColor || "").trim().toLowerCase() === normCol &&
            Math.abs((it.opacity != null ? Number(it.opacity) : 1) - normOp) < 0.005) {
          var b = getItemBounds(it, {}, 1);
          if (b && rectsOverlapPad(b, gRect, 2)) {
            group.push(it);
            changed = true;
            return;
          }
        }
        nextKeep.push(it);
      });
      keep = nextKeep;
    }

    // Raster-union inside the tight bounding box at 2x resolution
    var comb = getRawBoundsList(group, {}, 1);
    if (!comb) return keep.concat([newFill]);
    var pad = 4;
    var bx = Math.floor(comb.minX - pad);
    var by = Math.floor(comb.minY - pad);
    var bw = Math.max(8, Math.ceil(comb.maxX - comb.minX + pad * 2));
    var bh = Math.max(8, Math.ceil(comb.maxY - comb.minY + pad * 2));
    var SCALE = Math.min(2, 1024 / Math.max(bw, bh));
    if (SCALE < 0.5) return (items || []).concat([newFill]);
    var mw = Math.max(8, Math.ceil(bw * SCALE));
    var mh = Math.max(8, Math.ceil(bh * SCALE));

    var c = document.createElement("canvas");
    c.width = mw;
    c.height = mh;
    var ctx = c.getContext("2d");
    ctx.save();
    ctx.scale(SCALE, SCALE);
    ctx.translate(-bx, -by);
    group.forEach(function (it) {
      ctx.save();
      ctx.translate(it.x || 0, it.y || 0);
      if (it.rotation) ctx.rotate((it.rotation * Math.PI) / 180);
      ctx.scale(it.scaleX != null ? it.scaleX : 1, it.scaleY != null ? it.scaleY : 1);
      ctx.beginPath();
      (it.contours || []).forEach(function (loop) {
        if (!loop || loop.length < 3) return;
        ctx.moveTo(loop[0][0], loop[0][1]);
        for (var i = 1; i < loop.length; i++) ctx.lineTo(loop[i][0], loop[i][1]);
        ctx.closePath();
      });
      ctx.fillStyle = "#000000";
      ctx.fill("evenodd");
      ctx.restore();
    });
    ctx.restore();

    var data = ctx.getImageData(0, 0, mw, mh).data;
    var total = mw * mh;
    var mask = new Uint8Array(total);
    for (var mi = 0; mi < total; mi++) {
      if (data[mi * 4 + 3] > 100) mask[mi] = 1;
    }

    var mergedContours = extractContoursFromMask(mask, mw, mh, SCALE, -bx, -by, 1.0);
    if (!mergedContours.length) return (items || []).concat([newFill]);

    var merged = {
      id: toMerge[0].id || uid("fill"),
      type: "fill",
      contours: mergedContours,
      fillColor: newFill.fillColor,
      opacity: normOp,
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0
    };
    return keep.concat([merged]);
  }

  /* ---------------- Geometric Point-In-Shape Helpers ---------------- */
  function pointInPoly(px, py, pts) {
    if (!pts || pts.length < 3) return false;
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1];
      var xj = pts[j][0], yj = pts[j][1];
      var intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInContours(px, py, contours) {
    if (!contours || !contours.length) return false;
    var inside = false;
    for (var ci = 0; ci < contours.length; ci++) {
      if (pointInPoly(px, py, contours[ci])) inside = !inside;
    }
    return inside;
  }

  function inverseTransformPt(item, wx, wy) {
    var dx = wx - (item.x || 0);
    var dy = wy - (item.y || 0);
    var rad = -((item.rotation || 0) * Math.PI) / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var rx = dx * c - dy * s;
    var ry = dx * s + dy * c;
    var sx = item.scaleX != null ? item.scaleX : 1;
    var sy = item.scaleY != null ? item.scaleY : 1;
    if (Math.abs(sx) < 1e-5) sx = 1;
    if (Math.abs(sy) < 1e-5) sy = 1;
    return [rx / sx, ry / sy];
  }

  function hitTestSingle(item, library, wx, wy, frameNum, depth) {
    if (!item || depth > 8) return false;
    var lp = inverseTransformPt(item, wx, wy);
    var lx = lp[0], ly = lp[1];
    var scaleAvg = Math.max(0.1, (Math.abs(item.scaleX != null ? item.scaleX : 1) + Math.abs(item.scaleY != null ? item.scaleY : 1)) * 0.5);
    var tol = Math.max(4, 6 / scaleAvg);

    if (item.type === "stroke" && item.points && item.points.length) {
      var maxW = Math.max(1, item.strokeWidth || 3);
      if (item.points.length === 1) {
        return Math.hypot(lx - item.points[0][0], ly - item.points[0][1]) <= maxW * 0.5 + tol;
      }
      for (var i = 0; i < item.points.length - 1; i++) {
        var pA = item.points[i], pB = item.points[i + 1];
        var wHalf = maxW * 0.5;
        if (item.variableWidth && pA.length >= 3 && pB.length >= 3) {
          var minR = item.minWidthRatio != null ? item.minWidthRatio : 0.15;
          var pr = Math.max(pA[2], pB[2]);
          wHalf = maxW * 0.5 * (minR + (1 - minR) * pr);
        }
        if (distToSeg(lx, ly, pA[0], pA[1], pB[0], pB[1]) <= wHalf + tol) return true;
      }
      return false;
    }

    if (item.type === "line") {
      var lw = Math.max(1, item.strokeWidth || 3) * 0.5;
      return distToSeg(lx, ly, item.x1, item.y1, item.x2, item.y2) <= lw + tol;
    }

    if (item.type === "fill" && item.contours && item.contours.length) {
      if (pointInContours(lx, ly, item.contours)) return true;
      for (var ci = 0; ci < item.contours.length; ci++) {
        var loop = item.contours[ci];
        for (var li = 0; li < loop.length; li++) {
          var a = loop[li], b = loop[(li + 1) % loop.length];
          if (distToSeg(lx, ly, a[0], a[1], b[0], b[1]) <= 4 / scaleAvg) return true;
        }
      }
      return false;
    }

    if (item.type === "rect") {
      var rx = item.x1 != null ? item.x1 : -item.w / 2;
      var ry = item.y1 != null ? item.y1 : -item.h / 2;
      var rw = item.w || 0, rh = item.h || 0;
      var hasFill = item.fillColor && item.fillColor !== "none";
      var hasStroke = item.strokeColor && item.strokeColor !== "none" && (item.strokeWidth || 0) > 0;
      var sw = hasStroke ? (item.strokeWidth || 0) * 0.5 + tol : tol;
      if (hasFill && lx >= rx - 2 && lx <= rx + rw + 2 && ly >= ry - 2 && ly <= ry + rh + 2) return true;
      if (hasStroke || !hasFill) {
        if (distToSeg(lx, ly, rx, ry, rx + rw, ry) <= sw) return true;
        if (distToSeg(lx, ly, rx + rw, ry, rx + rw, ry + rh) <= sw) return true;
        if (distToSeg(lx, ly, rx + rw, ry + rh, rx, ry + rh) <= sw) return true;
        if (distToSeg(lx, ly, rx, ry + rh, rx, ry) <= sw) return true;
      }
      return false;
    }

    if (item.type === "oval") {
      var rxO = Math.max(1, Math.abs(item.w || 0) / 2);
      var ryO = Math.max(1, Math.abs(item.h || 0) / 2);
      var nd = Math.sqrt((lx * lx) / (rxO * rxO) + (ly * ly) / (ryO * ryO));
      var hasOFill = item.fillColor && item.fillColor !== "none";
      var hasOStroke = item.strokeColor && item.strokeColor !== "none" && (item.strokeWidth || 0) > 0;
      if (hasOFill && nd <= 1.04) return true;
      if (hasOStroke || !hasOFill) {
        var rAvg = Math.max(4, (rxO + ryO) * 0.5);
        var band = (((item.strokeWidth || 2) * 0.5) + tol) / rAvg;
        return Math.abs(nd - 1) <= Math.max(0.08, band);
      }
      return false;
    }

    if (item.type === "text") {
      var rbT = getRawBounds(item, library, frameNum, depth);
      if (!rbT) return false;
      return lx >= rbT.minX - 4 && lx <= rbT.maxX + 4 && ly >= rbT.minY - 4 && ly <= rbT.maxY + 4;
    }

    if (item.type === "instance" && library && library[item.symbolId]) {
      var ev = getSymbolItems(library[item.symbolId], frameNum || 1, { singleFrame: item.singleFrame });
      for (var ii = ev.items.length - 1; ii >= 0; ii--) {
        if (hitTestSingle(ev.items[ii], library, lx, ly, ev.frame, depth + 1)) return true;
      }
      return false;
    }

    return false;
  }

  function hitTestItems(items, library, px, py, frameNum) {
    for (var i = items.length - 1; i >= 0; i--) {
      if (hitTestSingle(items[i], library, px, py, frameNum, 0)) {
        return items[i];
      }
    }
    return null;
  }

  /* ---------------- Standalone SVG Frame Exporter ---------------- */
  function escXml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function itemToSVG(item, library, frameNum, depth) {
    depth = depth || 0;
    if (depth > 8) return "";
    var tf = "translate(" + (item.x || 0) + " " + (item.y || 0) + ")" +
      (item.rotation ? " rotate(" + item.rotation + ")" : "") +
      " scale(" + (item.scaleX != null ? item.scaleX : 1) + " " + (item.scaleY != null ? item.scaleY : 1) + ")";
    var op = item.opacity != null && item.opacity < 1 ? ' opacity="' + item.opacity.toFixed(2) + '"' : "";

    if (item.type === "fill" && item.contours) {
      var d = item.contours.map(function (loop) {
        return "M" + loop.map(function (p) { return p[0] + " " + p[1]; }).join(" L") + " Z";
      }).join(" ");
      return '<path d="' + d + '" fill="' + escXml(item.fillColor) + '" fill-rule="evenodd" transform="' + tf + '"' + op + "/>";
    }
    if (item.type === "stroke" && item.points && item.points.length) {
      if (isVariableStroke(item)) {
        var outline = buildVariableStrokeOutline(
          item.points,
          Math.max(1, item.strokeWidth || 3),
          item.minWidthRatio != null ? item.minWidthRatio : 0.15
        );
        if (outline.length >= 3) {
          var vd = "M" + outline.map(function (p) { return (Math.round(p[0] * 10) / 10) + " " + (Math.round(p[1] * 10) / 10); }).join(" L") + " Z";
          return '<path d="' + vd + '" fill="' + escXml(item.strokeColor || "#2d1b0b") + '" transform="' + tf + '"' + op + "/>";
        }
      }
      var sd = "M" + item.points.map(function (p) { return p[0] + " " + p[1]; }).join(" L");
      return '<path d="' + sd + '" fill="none" stroke="' + escXml(item.strokeColor) + '" stroke-width="' + (item.strokeWidth || 3) + '" stroke-linecap="round" stroke-linejoin="round" transform="' + tf + '"' + op + "/>";
    }
    if (item.type === "line") {
      return '<line x1="' + item.x1 + '" y1="' + item.y1 + '" x2="' + item.x2 + '" y2="' + item.y2 + '" stroke="' + escXml(item.strokeColor) + '" stroke-width="' + (item.strokeWidth || 3) + '" stroke-linecap="round" transform="' + tf + '"' + op + "/>";
    }
    if (item.type === "rect") {
      var rx = item.x1 != null ? item.x1 : -item.w / 2;
      var ry = item.y1 != null ? item.y1 : -item.h / 2;
      return '<rect x="' + rx + '" y="' + ry + '" width="' + item.w + '" height="' + item.h + '" rx="' + (item.radius || 0) + '" fill="' + (item.fillColor && item.fillColor !== "none" ? escXml(item.fillColor) : "none") + '" stroke="' + (item.strokeColor && item.strokeColor !== "none" ? escXml(item.strokeColor) : "none") + '" stroke-width="' + (item.strokeWidth || 0) + '" transform="' + tf + '"' + op + "/>";
    }
    if (item.type === "oval") {
      return '<ellipse cx="0" cy="0" rx="' + (Math.abs(item.w) / 2) + '" ry="' + (Math.abs(item.h) / 2) + '" fill="' + (item.fillColor && item.fillColor !== "none" ? escXml(item.fillColor) : "none") + '" stroke="' + (item.strokeColor && item.strokeColor !== "none" ? escXml(item.strokeColor) : "none") + '" stroke-width="' + (item.strokeWidth || 0) + '" transform="' + tf + '"' + op + "/>";
    }
    if (item.type === "text") {
      return '<text x="0" y="0" text-anchor="middle" dominant-baseline="middle" font-family="' + escXml(item.fontFamily || "Tahoma, sans-serif") + '" font-size="' + (item.fontSize || 24) + '" font-weight="' + (item.bold ? "bold" : "normal") + '" fill="' + escXml(item.color || "#2d1b0b") + '" transform="' + tf + '"' + op + ">" + escXml(item.content) + "</text>";
    }
    if (item.type === "instance" && library && library[item.symbolId]) {
      var ev = getSymbolItems(library[item.symbolId], frameNum || 1, { singleFrame: item.singleFrame });
      var inner = ev.items.map(function (ch) { return itemToSVG(ch, library, ev.frame, depth + 1); }).join("");
      return '<g transform="' + tf + '"' + op + ">" + inner + "</g>";
    }
    return "";
  }

  function exportFrameSVG(project, frameItems, frameNum) {
    var w = project.width || 550;
    var h = project.height || 400;
    var body = (frameItems || []).map(function (it) { return "  " + itemToSVG(it, project.library || {}, frameNum || 1, 0); }).join("\n");
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '">\n' +
      '  <rect width="' + w + '" height="' + h + '" fill="' + escXml(project.bgColor || "#ffffff") + '"/>\n' +
      body + "\n</svg>"
    );
  }

  /* ---------------- CSP-Style 3-Mode Vector Eraser ---------------- */
  function transformPt(item, px, py) {
    var sx = item.scaleX != null ? item.scaleX : 1;
    var sy = item.scaleY != null ? item.scaleY : 1;
    var rad = ((item.rotation || 0) * Math.PI) / 180;
    var c = Math.cos(rad), s = Math.sin(rad);
    var lx = px * sx, ly = py * sy;
    return [
      (item.x || 0) + lx * c - ly * s,
      (item.y || 0) + lx * s + ly * c
    ];
  }

  function itemToWorldPolyline(item) {
    if (!item) return null;
    if (item.type === "stroke" && item.points && item.points.length >= 2) {
      return {
        closed: false,
        pts: item.points.map(function (p) {
          var tp = transformPt(item, p[0], p[1]);
          return p.length >= 3 ? [tp[0], tp[1], p[2]] : tp;
        })
      };
    }
    if (item.type === "line") {
      return { closed: false, pts: [transformPt(item, item.x1, item.y1), transformPt(item, item.x2, item.y2)] };
    }
    if (item.type === "rect") {
      var rx = item.x1 != null ? item.x1 : -item.w / 2;
      var ry = item.y1 != null ? item.y1 : -item.h / 2;
      return {
        closed: true,
        pts: [
          transformPt(item, rx, ry),
          transformPt(item, rx + item.w, ry),
          transformPt(item, rx + item.w, ry + item.h),
          transformPt(item, rx, ry + item.h),
          transformPt(item, rx, ry)
        ]
      };
    }
    if (item.type === "oval") {
      var oPts = [];
      for (var i = 0; i <= 24; i++) {
        var a = (i / 24) * Math.PI * 2;
        oPts.push(transformPt(item, Math.cos(a) * Math.abs(item.w) / 2, Math.sin(a) * Math.abs(item.h) / 2));
      }
      return { closed: true, pts: oPts };
    }
    return null;
  }

  function polyArcLengths(pts) {
    var cum = [0];
    for (var i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    return cum;
  }

  function slicePolylineByArc(pts, cum, s0, s1) {
    var out = [];
    function interp(s) {
      for (var i = 1; i < cum.length; i++) {
        if (s <= cum[i] || i === cum.length - 1) {
          var len = cum[i] - cum[i - 1];
          var t = len > 1e-6 ? Math.max(0, Math.min(1, (s - cum[i - 1]) / len)) : 0;
          var rx = Math.round((pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t) * 10) / 10;
          var ry = Math.round((pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t) * 10) / 10;
          if (pts[i - 1].length >= 3 && pts[i].length >= 3) {
            var rp = Math.round((pts[i - 1][2] + (pts[i][2] - pts[i - 1][2]) * t) * 100) / 100;
            return [rx, ry, rp];
          }
          return [rx, ry];
        }
      }
      return pts[0].slice();
    }
    out.push(interp(s0));
    for (var j = 0; j < pts.length; j++) {
      if (cum[j] > s0 + 0.05 && cum[j] < s1 - 0.05) {
        var jx = Math.round(pts[j][0] * 10) / 10;
        var jy = Math.round(pts[j][1] * 10) / 10;
        out.push(pts[j].length >= 3 ? [jx, jy, pts[j][2]] : [jx, jy]);
      }
    }
    out.push(interp(s1));
    return out;
  }

  function segIntersect(a, b, c, d) {
    var rX = b[0] - a[0], rY = b[1] - a[1];
    var sX = d[0] - c[0], sY = d[1] - c[1];
    var denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-6) return null;
    var qpX = c[0] - a[0], qpY = c[1] - a[1];
    var t = (qpX * sY - qpY * sX) / denom;
    var u = (qpX * rY - qpY * rX) / denom;
    if (t >= -0.001 && t <= 1.001 && u >= -0.001 && u <= 1.001) {
      return { t: Math.max(0, Math.min(1, t)), u: Math.max(0, Math.min(1, u)) };
    }
    return null;
  }

  function closestHitOnPolyline(pts, cum, ex, ey) {
    var bestD = Infinity;
    var bestS = 0;
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var lenSq = dx * dx + dy * dy;
      var t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((ex - a[0]) * dx + (ey - a[1]) * dy) / lenSq)) : 0;
      var d = Math.hypot(ex - (a[0] + t * dx), ey - (a[1] + t * dy));
      if (d < bestD) {
        bestD = d;
        bestS = cum[i] + t * (cum[i + 1] - cum[i]);
      }
    }
    return { dist: bestD, s: bestS };
  }

  function makeSubStroke(srcItem, pts) {
    return {
      id: uid("str"),
      type: "stroke",
      points: pts,
      strokeColor: srcItem.strokeColor || "#2d1b0b",
      strokeWidth: srcItem.strokeWidth || 3,
      variableWidth: !!srcItem.variableWidth,
      minWidthRatio: srcItem.variableWidth ? srcItem.minWidthRatio : undefined,
      opacity: srcItem.opacity != null ? srcItem.opacity : 1,
      x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
    };
  }

  function subdividePolyline(pts, maxStep) {
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      var d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      var steps = Math.max(1, Math.ceil(d / maxStep));
      var hasP = a.length >= 3 && b.length >= 3;
      for (var k = 1; k <= steps; k++) {
        var t = k / steps;
        var sx = a[0] + (b[0] - a[0]) * t;
        var sy = a[1] + (b[1] - a[1]) * t;
        if (hasP) {
          out.push([sx, sy, Math.round((a[2] + (b[2] - a[2]) * t) * 100) / 100]);
        } else {
          out.push([sx, sy]);
        }
      }
    }
    return out;
  }

  function eraseVectorItems(items, ex, ey, opts) {
    var o = opts || {};
    var mode = o.mode || "intersection"; // "touched" | "whole" | "intersection"
    var radius = Math.max(2, Number(o.radius) || 10);
    var lib = o.library || {};
    var allItems = o.allItems || items;
    var changed = false;
    var out = [];

    if (mode === "whole") {
      items.forEach(function (it) {
        var poly = itemToWorldPolyline(it);
        if (poly) {
          var cum = polyArcLengths(poly.pts);
          var hit = closestHitOnPolyline(poly.pts, cum, ex, ey);
          var hitPad = radius + (it.strokeWidth || 3) * 0.5;
          if (hit.dist <= hitPad) { changed = true; return; }
        } else if (it.type === "fill") {
          var lpF = inverseTransformPt(it, ex, ey);
          if (pointInContours(lpF[0], lpF[1], it.contours)) {
            changed = true; return;
          }
        }
        out.push(it);
      });
      return { changed: changed, items: out };
    }

    if (mode === "touched") {
      items.forEach(function (it) {
        if (it.type === "stroke" || it.type === "line") {
          var poly = itemToWorldPolyline(it);
          if (!poly) { out.push(it); return; }
          var hitPad = radius + (it.strokeWidth || 3) * 0.5;
          var dense = subdividePolyline(poly.pts, 3.5);
          var touchedAny = dense.some(function (pt) { return Math.hypot(pt[0] - ex, pt[1] - ey) <= hitPad; });
          if (!touchedAny) { out.push(it); return; }
          changed = true;
          var seg = [];
          dense.forEach(function (pt) {
            if (Math.hypot(pt[0] - ex, pt[1] - ey) > hitPad) {
              var tx = Math.round(pt[0] * 10) / 10;
              var ty = Math.round(pt[1] * 10) / 10;
              seg.push(pt.length >= 3 ? [tx, ty, pt[2]] : [tx, ty]);
            } else if (seg.length >= 2) {
              out.push(makeSubStroke(it, simplifyOpen(seg, 0.8)));
              seg = [];
            } else {
              seg = [];
            }
          });
          if (seg.length >= 2) out.push(makeSubStroke(it, simplifyOpen(seg, 0.8)));
          return;
        }
        if (it.type === "fill" && it.contours && it.contours.length) {
          var fb = getItemBounds(it, lib);
          if (fb && rectsOverlapPad(fb, { x: ex - radius, y: ey - radius, w: radius * 2, h: radius * 2 }, 1)) {
            var padF = 4;
            var bx = Math.floor(fb.x - padF);
            var by = Math.floor(fb.y - padF);
            var bw = Math.max(8, Math.ceil(fb.w + padF * 2));
            var bh = Math.max(8, Math.ceil(fb.h + padF * 2));
            var SC = Math.min(2, 900 / Math.max(bw, bh));
            var mw = Math.max(8, Math.ceil(bw * SC));
            var mh = Math.max(8, Math.ceil(bh * SC));
            var ec = document.createElement("canvas");
            ec.width = mw;
            ec.height = mh;
            var eg = ec.getContext("2d");
            eg.save();
            eg.scale(SC, SC);
            eg.translate(-bx, -by);
            eg.save();
            eg.translate(it.x || 0, it.y || 0);
            if (it.rotation) eg.rotate((it.rotation * Math.PI) / 180);
            eg.scale(it.scaleX != null ? it.scaleX : 1, it.scaleY != null ? it.scaleY : 1);
            eg.beginPath();
            it.contours.forEach(function (lp) {
              if (!lp || lp.length < 3) return;
              eg.moveTo(lp[0][0], lp[0][1]);
              for (var li = 1; li < lp.length; li++) eg.lineTo(lp[li][0], lp[li][1]);
              eg.closePath();
            });
            eg.fillStyle = "#000";
            eg.fill("evenodd");
            eg.restore();
            eg.globalCompositeOperation = "destination-out";
            eg.beginPath();
            eg.arc(ex, ey, radius, 0, Math.PI * 2);
            eg.fill();
            eg.restore();

            var imgData = eg.getImageData(0, 0, mw, mh).data;
            var tot = mw * mh;
            var mArr = new Uint8Array(tot);
            var anyLeft = false;
            for (var pi = 0; pi < tot; pi++) {
              if (imgData[pi * 4 + 3] > 100) { mArr[pi] = 1; anyLeft = true; }
            }
            changed = true;
            if (!anyLeft) return;
            var newContours = extractContoursFromMask(mArr, mw, mh, SC, -bx, -by, 1.0);
            if (newContours.length) {
              out.push(Object.assign({}, it, { contours: newContours, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }));
            }
            return;
          }
          out.push(it);
          return;
        }
        var b = getItemBounds(it, lib);
        if ((it.type === "rect" || it.type === "oval") && b &&
            ex >= b.x && ex <= b.x + b.w && ey >= b.y && ey <= b.y + b.h) {
          changed = true; return;
        }
        out.push(it);
      });
      return { changed: changed, items: out };
    }

    // "intersection" — CSP-style trim to nearest line crossing or self-intersection!
    var targetIdx = -1;
    var targetDist = Infinity;
    var targetHitS = 0;
    var targetPoly = null;
    var targetCum = null;

    items.forEach(function (it, idx) {
      if (it.type !== "stroke" && it.type !== "line") return;
      var poly = itemToWorldPolyline(it);
      if (!poly) return;
      var cum = polyArcLengths(poly.pts);
      var hit = closestHitOnPolyline(poly.pts, cum, ex, ey);
      var hitPad = radius + (it.strokeWidth || 3) * 0.5;
      if (hit.dist <= hitPad && hit.dist < targetDist) {
        targetDist = hit.dist;
        targetIdx = idx;
        targetHitS = hit.s;
        targetPoly = poly;
        targetCum = cum;
      }
    });

    if (targetIdx === -1) {
      // Fallback: allow erasing fills when clicking directly on one
      items.forEach(function (it) {
        if (it.type === "fill") {
          var fb = getItemBounds(it, lib);
          if (fb && ex >= fb.x && ex <= fb.x + fb.w && ey >= fb.y && ey <= fb.y + fb.h) {
            changed = true; return;
          }
        }
        out.push(it);
      });
      return { changed: changed, items: out };
    }

    var targetItem = items[targetIdx];
    var totalLen = targetCum[targetCum.length - 1];
    var cuts = [];

    // Intersections against ALL other visible boundary items
    allItems.forEach(function (other) {
      if (other.id === targetItem.id) return;
      var oPoly = itemToWorldPolyline(other);
      if (!oPoly) return;
      for (var i = 0; i < targetPoly.pts.length - 1; i++) {
        for (var j = 0; j < oPoly.pts.length - 1; j++) {
          var hit = segIntersect(targetPoly.pts[i], targetPoly.pts[i + 1], oPoly.pts[j], oPoly.pts[j + 1]);
          if (hit) {
            cuts.push(targetCum[i] + hit.t * (targetCum[i + 1] - targetCum[i]));
          }
        }
      }
    });

    // Self-intersections (skipping adjacent segments)
    for (var si = 0; si < targetPoly.pts.length - 1; si++) {
      for (var sj = si + 2; sj < targetPoly.pts.length - 1; sj++) {
        var sHit = segIntersect(targetPoly.pts[si], targetPoly.pts[si + 1], targetPoly.pts[sj], targetPoly.pts[sj + 1]);
        if (sHit) {
          cuts.push(targetCum[si] + sHit.t * (targetCum[si + 1] - targetCum[si]));
          cuts.push(targetCum[sj] + sHit.u * (targetCum[sj + 1] - targetCum[sj]));
        }
      }
    }

    var prevS = 0;
    var nextS = totalLen;
    cuts.forEach(function (s) {
      if (s < targetHitS - 0.5 && s > prevS) prevS = s;
      if (s > targetHitS + 0.5 && s < nextS) nextS = s;
    });

    items.forEach(function (it, idx) {
      if (idx !== targetIdx) { out.push(it); return; }
      changed = true;
      if (prevS > 3) {
        var leftPts = slicePolylineByArc(targetPoly.pts, targetCum, 0, prevS);
        if (leftPts.length >= 2) out.push(makeSubStroke(targetItem, leftPts));
      }
      if (totalLen - nextS > 3) {
        var rightPts = slicePolylineByArc(targetPoly.pts, targetCum, nextS, totalLen);
        if (rightPts.length >= 2) out.push(makeSubStroke(targetItem, rightPts));
      }
    });
    return { changed: changed, items: out };
  }

  /* ---------------- Mask Clip Path Helper ---------------- */
  function traceMaskPaths(ctx, items, library, frameNum, depth) {
    depth = depth || 0;
    if (depth > 8) return false;
    var count = 0;
    ctx.beginPath();
    function addShape(it, curF, curD) {
      if (!it || curD > 8) return;
      if (it.type === "rect") {
        var rx = (it.x || 0) + (it.x1 != null ? it.x1 : -it.w / 2);
        var ry = (it.y || 0) + (it.y1 != null ? it.y1 : -it.h / 2);
        var sx = it.scaleX != null ? it.scaleX : 1;
        var sy = it.scaleY != null ? it.scaleY : 1;
        var cx = it.x || 0, cy = it.y || 0;
        var w = it.w * sx, h = it.h * sy;
        ctx.rect(cx - w / 2, cy - h / 2, w, h);
        if (rx !== rx) return; // keep linter calm
        count++;
      } else if (it.type === "oval") {
        var ox = it.x || 0, oy = it.y || 0;
        var osx = Math.abs(it.scaleX != null ? it.scaleX : 1);
        var osy = Math.abs(it.scaleY != null ? it.scaleY : 1);
        ctx.moveTo(ox + (Math.abs(it.w) * osx) / 2, oy);
        ctx.ellipse(ox, oy, (Math.abs(it.w) * osx) / 2, (Math.abs(it.h) * osy) / 2, ((it.rotation || 0) * Math.PI) / 180, 0, Math.PI * 2);
        count++;
      } else if (it.type === "fill" && it.contours) {
        it.contours.forEach(function (loop) {
          if (!loop || loop.length < 3) return;
          var p0 = transformPt(it, loop[0][0], loop[0][1]);
          ctx.moveTo(p0[0], p0[1]);
          for (var i = 1; i < loop.length; i++) {
            var pi = transformPt(it, loop[i][0], loop[i][1]);
            ctx.lineTo(pi[0], pi[1]);
          }
          ctx.closePath();
          count++;
        });
      } else if (it.type === "instance" && library && library[it.symbolId]) {
        var ev = getSymbolItems(library[it.symbolId], curF || 1, { singleFrame: it.singleFrame });
        ev.items.forEach(function (ch) {
          addShape(Object.assign({}, ch, {
            x: (it.x || 0) + (ch.x || 0) * (it.scaleX != null ? it.scaleX : 1),
            y: (it.y || 0) + (ch.y || 0) * (it.scaleY != null ? it.scaleY : 1)
          }), ev.frame, curD + 1);
        });
      }
    }
    (items || []).forEach(function (it) { addShape(it, frameNum || 1, depth); });
    return count > 0;
  }

  window.SPA.Vector = {
    uid: uid,
    clone: clone,
    simplifyPoints: simplifyOpen,
    simplifyClosed: simplifyClosed,
    buildVariableStrokeOutline: buildVariableStrokeOutline,
    buildFillBrushItem: buildFillBrushItem,
    mergeFillIntoItems: mergeFillIntoItems,
    computeVectorFill: computeVectorFill,
    eraseVectorItems: eraseVectorItems,
    traceMaskPaths: traceMaskPaths,
    drawItem: drawItem,
    getItemBounds: getItemBounds,
    hitTestItems: hitTestItems,
    pointInContours: pointInContours,
    exportFrameSVG: exportFrameSVG
  };
})();
