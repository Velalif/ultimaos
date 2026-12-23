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

  /* ---------------- Douglas-Peucker Simplification ---------------- */
  function simplifyOpen(pts, eps) {
    if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
    var dMax = 0;
    var idx = 0;
    var last = pts.length - 1;
    for (var i = 1; i < last; i++) {
      var d = distToSeg(pts[i][0], pts[i][1], pts[0][0], pts[0][1], pts[last][0], pts[last][1]);
      if (d > dMax) {
        dMax = d;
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

  /* ---------------- Vector Fill Bucket (Directed Edge Chaining) ---------------- */
  function computeVectorFill(items, stageW, stageH, clickX, clickY, opts) {
    var o = opts || {};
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

    // Draw ONLY boundary outlines (strokes, lines, rects, ovals) with gap-closing width
    (items || []).forEach(function (it) {
      if (!it || it.type === "fill" || it.type === "text") return;
      drawBoundaryItem(mCtx, it, library, gapExtra / SCALE);
    });
    mCtx.restore();

    var raw = mCtx.getImageData(0, 0, mw, mh).data;
    var total = mw * mh;
    var barrier = new Uint8Array(total);
    for (var i = 0; i < total; i++) {
      if (raw[i * 4 + 3] > 40) barrier[i] = 1;
    }

    var sx = Math.max(0, Math.min(mw - 1, Math.round(clickX * SCALE)));
    var sy = Math.max(0, Math.min(mh - 1, Math.round(clickY * SCALE)));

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
              return [Math.round(pt[0] * 5) / 10, Math.round(pt[1] * 5) / 10];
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

  function drawBoundaryItem(ctx, item, library, extraWidth) {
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
      (sym.items || []).forEach(function (ch) {
        if (ch.type !== "fill" && ch.type !== "text") drawBoundaryItem(ctx, ch, library, extraWidth);
      });
    }
    ctx.restore();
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
      ctx.strokeStyle = item.strokeColor || "#2d1b0b";
      ctx.lineWidth = Math.max(1, item.strokeWidth || 3);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      traceSmoothPolyline(ctx, item.points);
      ctx.stroke();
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
      var sym = library[item.symbolId];
      if (o.buttonState === "over") ctx.scale(1.06, 1.06);
      else if (o.buttonState === "down") ctx.scale(0.95, 0.95);
      (sym.items || []).forEach(function (ch) {
        drawItem(ctx, ch, library, {});
      });
      if (o.buttonState === "over" && sym.kind === "button") {
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = "#ffffff";
        var sb = getRawBoundsList(sym.items, library);
        if (sb) ctx.fillRect(sb.minX - 2, sb.minY - 2, sb.maxX - sb.minX + 4, sb.maxY - sb.minY + 4);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* ---------------- Bounding Boxes & Hit Testing ---------------- */
  function getRawBounds(item, library) {
    if (!item) return null;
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
      return getRawBoundsList(library[item.symbolId].items || [], library);
    }
    if (!isFinite(minX)) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function getRawBoundsList(items, library) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    (items || []).forEach(function (it) {
      var b = getItemBounds(it, library);
      if (!b) return;
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.w > maxX) maxX = b.x + b.w;
      if (b.y + b.h > maxY) maxY = b.y + b.h;
    });
    if (!isFinite(minX)) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function getItemBounds(item, library) {
    var rb = getRawBounds(item, library);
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

  function hitTestItems(items, library, px, py) {
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      var b = getItemBounds(it, library);
      if (!b) continue;
      if (px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4) {
        return it;
      }
    }
    return null;
  }

  /* ---------------- Standalone SVG Frame Exporter ---------------- */
  function escXml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function itemToSVG(item, library) {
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
      var inner = (library[item.symbolId].items || []).map(function (ch) { return itemToSVG(ch, library); }).join("");
      return '<g transform="' + tf + '"' + op + ">" + inner + "</g>";
    }
    return "";
  }

  function exportFrameSVG(project, frameItems) {
    var w = project.width || 550;
    var h = project.height || 400;
    var body = (frameItems || []).map(function (it) { return "  " + itemToSVG(it, project.library || {}); }).join("\n");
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
      return { closed: false, pts: item.points.map(function (p) { return transformPt(item, p[0], p[1]); }) };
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
          return [
            Math.round((pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t) * 10) / 10,
            Math.round((pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t) * 10) / 10
          ];
        }
      }
      return pts[0].slice();
    }
    out.push(interp(s0));
    for (var j = 0; j < pts.length; j++) {
      if (cum[j] > s0 + 0.05 && cum[j] < s1 - 0.05) {
        out.push([Math.round(pts[j][0] * 10) / 10, Math.round(pts[j][1] * 10) / 10]);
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
      for (var k = 1; k <= steps; k++) {
        var t = k / steps;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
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
          var fb = getItemBounds(it, lib);
          if (fb && ex >= fb.x - radius && ex <= fb.x + fb.w + radius && ey >= fb.y - radius && ey <= fb.y + fb.h + radius) {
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
              seg.push([Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10]);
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
        var b = getItemBounds(it, lib);
        if ((it.type === "fill" || it.type === "rect" || it.type === "oval") && b &&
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
  function traceMaskPaths(ctx, items, library) {
    var count = 0;
    ctx.beginPath();
    function addShape(it) {
      if (!it) return;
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
        (library[it.symbolId].items || []).forEach(function (ch) {
          addShape(Object.assign({}, ch, {
            x: (it.x || 0) + (ch.x || 0) * (it.scaleX != null ? it.scaleX : 1),
            y: (it.y || 0) + (ch.y || 0) * (it.scaleY != null ? it.scaleY : 1)
          }));
        });
      }
    }
    (items || []).forEach(addShape);
    return count > 0;
  }

  window.SPA.Vector = {
    uid: uid,
    clone: clone,
    simplifyPoints: simplifyOpen,
    simplifyClosed: simplifyClosed,
    computeVectorFill: computeVectorFill,
    eraseVectorItems: eraseVectorItems,
    traceMaskPaths: traceMaskPaths,
    drawItem: drawItem,
    getItemBounds: getItemBounds,
    hitTestItems: hitTestItems,
    exportFrameSVG: exportFrameSVG
  };
})();
