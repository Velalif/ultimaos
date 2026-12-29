/* =====================================================================
   UltimaOS Built-In Retro Dialog System (window.Ultima.UI)
   & Shared Preview Thumbnail Generator (window.Ultima.Thumbs)
   - Replaces browser-native window.prompt / confirm / alert popups
   - Adds SunExplorer-style Save As (folder chooser + filename) & Open
     File (folder tree + breadcrumb + visual thumbnails) dialogs
   - Generates preview thumbnails for images, videos, .sunpaint, .spa,
     and .suntile files across the entire OS
   ===================================================================== */
(function () {
  "use strict";

  window.Ultima = window.Ultima || {};

  function playClick() {
    try {
      if (window.Ultima.Sound && typeof window.Ultima.Sound.click === "function") {
        window.Ultima.Sound.click();
      }
    } catch (e) {}
  }

  function makeEl(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else if (k === "style") node.setAttribute("style", attrs[k]);
        else if (k.indexOf("on") === 0 && typeof attrs[k] === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else if (attrs[k] != null) {
          node.setAttribute(k, attrs[k]);
        }
      });
    }
    if (children) {
      children.forEach(function (c) {
        if (c) node.appendChild(c);
      });
    }
    return node;
  }

  function fileGlyph(item) {
    var name = String((item && item.name) || "").toLowerCase();
    if (/\.sunpaint$/i.test(name)) return "&#127912;";
    if (/\.spa$/i.test(name)) return "&#10024;";
    if (/\.suntile$/i.test(name)) return "&#128506;";
    if (/\.vox$/i.test(name)) return "&#127929;";
    if (/\.ssmm$/i.test(name)) return "&#127916;";
    if (/\.m3d$/i.test(name)) return "&#129482;";
    var t = item && item.type;
    if (t === "image") return "&#128444;";
    if (t === "video" || /\.(webm|mp4|mov|ogv|m4v)$/i.test(name)) return "&#127910;";
    if (t === "audio" || t === "synth") return "&#127925;";
    return "&#128196;";
  }

  /* =====================================================================
     Shared Preview Thumbnail Engine (window.Ultima.Thumbs)
     ===================================================================== */
  var thumbCache = {};     // cacheKey -> dataUrl | "loading" | "fail"
  var thumbWaiters = {};   // cacheKey -> Array<callback>

  function notifyWaiters(key) {
    var list = thumbWaiters[key];
    delete thumbWaiters[key];
    if (!list) return;
    list.forEach(function (cb) {
      try { cb(); } catch (e) {}
    });
  }

  function dataUrlToTempBlobUrl(dataUrl, fallbackMime) {
    try {
      var parts = String(dataUrl || "").split(",");
      var mm = (parts[0] || "").match(/data:([^;]+)/i);
      var bin = atob(parts[1] || "");
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: (mm && mm[1]) || fallbackMime }));
    } catch (e) {
      return null;
    }
  }

  function isPreviewable(item) {
    if (!item) return false;
    var name = String(item.name || "");
    if (item.type === "image") return true;
    if (item.type === "video" || /\.(webm|mp4|mov|ogv|m4v)$/i.test(name)) return true;
    if (/\.(sunpaint|spa|suntile)$/i.test(name)) return true;
    return false;
  }

  function generateSunPaintThumb(item, cacheKey) {
    try {
      var parsed = JSON.parse(item.content || "");
      var fr = parsed && parsed.frames && parsed.frames[0];
      if (!fr || !Array.isArray(fr.layers)) {
        thumbCache[cacheKey] = "fail";
        notifyWaiters(cacheKey);
        return;
      }
      var sw = Math.max(1, Number(parsed.width) || 256);
      var sh = Math.max(1, Number(parsed.height) || 192);
      var c = document.createElement("canvas");
      var scale = Math.min(1, 72 / Math.max(sw, sh));
      c.width = Math.max(1, Math.round(sw * scale));
      c.height = Math.max(1, Math.round(sh * scale));
      var g = c.getContext("2d");
      if (!parsed.bgTransparent) {
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, c.width, c.height);
      }
      var vis = Array.isArray(parsed.layerVisible) ? parsed.layerVisible : [true, true, true];
      var pending = [];
      fr.layers.forEach(function (url, idx) {
        if (!url || vis[idx] === false) return;
        pending.push(new Promise(function (resolve) {
          var img = new Image();
          img.onload = function () { resolve({ idx: idx, img: img }); };
          img.onerror = function () { resolve(null); };
          img.src = url;
        }));
      });
      Promise.all(pending).then(function (loaded) {
        loaded.filter(Boolean).sort(function (a, b) { return a.idx - b.idx; }).forEach(function (l) {
          g.drawImage(l.img, 0, 0, c.width, c.height);
        });
        thumbCache[cacheKey] = c.toDataURL("image/png");
        notifyWaiters(cacheKey);
      });
    } catch (e) {
      thumbCache[cacheKey] = "fail";
      notifyWaiters(cacheKey);
    }
  }

  function spaEvalLayerF1(layer) {
    if (!layer || !layer.visible || layer.role === "audio" || layer.role === "camera" || layer.role === "mask") return [];
    var kfs = Array.isArray(layer.keyframes) ? layer.keyframes : [];
    var best = null;
    kfs.forEach(function (k) {
      if (k.frame <= 1 && (!best || k.frame > best.frame)) best = k;
    });
    if (!best && kfs.length) best = kfs.slice().sort(function (a, b) { return a.frame - b.frame; })[0];
    return (best && Array.isArray(best.items)) ? best.items : [];
  }

  function spaDrawItemMini(ctx, it, lib, depth) {
    if (!it || depth > 5) return;
    ctx.save();
    ctx.globalAlpha *= Math.max(0, Math.min(1, it.opacity != null ? it.opacity : 1));
    ctx.translate(it.x || 0, it.y || 0);
    if (it.rotation) ctx.rotate((it.rotation * Math.PI) / 180);
    ctx.scale(it.scaleX != null ? it.scaleX : 1, it.scaleY != null ? it.scaleY : 1);

    if (it.type === "fill" && Array.isArray(it.contours) && it.contours.length) {
      ctx.beginPath();
      it.contours.forEach(function (loop) {
        if (!loop || loop.length < 3) return;
        ctx.moveTo(loop[0][0], loop[0][1]);
        for (var i = 1; i < loop.length; i++) ctx.lineTo(loop[i][0], loop[i][1]);
        ctx.closePath();
      });
      ctx.fillStyle = it.fillColor || "#f7c948";
      ctx.fill("evenodd");
    } else if (it.type === "stroke" && Array.isArray(it.points) && it.points.length) {
      ctx.strokeStyle = it.strokeColor || "#2d1b0b";
      ctx.lineWidth = Math.max(1, it.strokeWidth || 3);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(it.points[0][0], it.points[0][1]);
      for (var j = 1; j < it.points.length; j++) ctx.lineTo(it.points[j][0], it.points[j][1]);
      ctx.stroke();
    } else if (it.type === "line") {
      ctx.strokeStyle = it.strokeColor || "#2d1b0b";
      ctx.lineWidth = Math.max(1, it.strokeWidth || 3);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(it.x1, it.y1);
      ctx.lineTo(it.x2, it.y2);
      ctx.stroke();
    } else if (it.type === "rect") {
      var rx = it.x1 != null ? it.x1 : -(it.w || 0) / 2;
      var ry = it.y1 != null ? it.y1 : -(it.h || 0) / 2;
      ctx.beginPath();
      ctx.rect(rx, ry, it.w || 0, it.h || 0);
      if (it.fillColor && it.fillColor !== "none") { ctx.fillStyle = it.fillColor; ctx.fill(); }
      if (it.strokeColor && it.strokeColor !== "none" && (it.strokeWidth || 0) > 0) {
        ctx.strokeStyle = it.strokeColor;
        ctx.lineWidth = it.strokeWidth;
        ctx.stroke();
      }
    } else if (it.type === "oval") {
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.abs(it.w || 0) / 2, Math.abs(it.h || 0) / 2, 0, 0, Math.PI * 2);
      if (it.fillColor && it.fillColor !== "none") { ctx.fillStyle = it.fillColor; ctx.fill(); }
      if (it.strokeColor && it.strokeColor !== "none" && (it.strokeWidth || 0) > 0) {
        ctx.strokeStyle = it.strokeColor;
        ctx.lineWidth = it.strokeWidth;
        ctx.stroke();
      }
    } else if (it.type === "text") {
      var fs = it.fontSize || 24;
      ctx.font = (it.bold ? "bold " : "") + fs + "px " + (it.fontFamily || "Tahoma, sans-serif");
      ctx.textAlign = it.align || "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = it.color || "#2d1b0b";
      ctx.fillText(String(it.content || "").split("\n")[0], 0, 0);
    } else if (it.type === "instance" && lib && lib[it.symbolId]) {
      var sym = lib[it.symbolId];
      if (Array.isArray(sym.layers)) {
        for (var sli = sym.layers.length - 1; sli >= 0; sli--) {
          var sl = sym.layers[sli];
          ctx.save();
          ctx.globalAlpha *= Math.max(0, Math.min(1, sl.opacity != null ? sl.opacity : 1));
          spaEvalLayerF1(sl).forEach(function (ch) { spaDrawItemMini(ctx, ch, lib, depth + 1); });
          ctx.restore();
        }
      } else if (Array.isArray(sym.items)) {
        sym.items.forEach(function (ch) { spaDrawItemMini(ctx, ch, lib, depth + 1); });
      }
    }
    ctx.restore();
  }

  function generateSpaThumb(item, cacheKey) {
    try {
      var proj = JSON.parse(item.content || "");
      if (!proj || !Array.isArray(proj.layers)) {
        thumbCache[cacheKey] = "fail";
        notifyWaiters(cacheKey);
        return;
      }
      var sw = Math.max(16, Number(proj.width) || 550);
      var sh = Math.max(16, Number(proj.height) || 400);
      var scale = Math.min(72 / sw, 54 / sh);
      var cw = Math.max(12, Math.round(sw * scale));
      var ch = Math.max(12, Math.round(sh * scale));
      var c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      var g = c.getContext("2d");
      g.fillStyle = proj.bgColor || "#ffffff";
      g.fillRect(0, 0, cw, ch);
      g.save();
      g.scale(cw / sw, ch / sh);
      var lib = proj.library || {};
      var pendingImgs = [];
      for (var i = proj.layers.length - 1; i >= 0; i--) {
        var lyr = proj.layers[i];
        if (!lyr || !lyr.visible || lyr.role === "audio" || lyr.role === "camera" || lyr.role === "mask") continue;
        if (lyr.role === "bitmap") {
          var bkfs = Array.isArray(lyr.keyframes) ? lyr.keyframes : [];
          var bkf = null;
          bkfs.forEach(function (k) { if (k.frame <= 1 && (!bkf || k.frame > bkf.frame)) bkf = k; });
          if (bkf && bkf.bitmapDataUrl) {
            (function (url, op) {
              pendingImgs.push(new Promise(function (resolve) {
                var im = new Image();
                im.onload = function () { resolve({ img: im, op: op, layerIdx: -1 }); };
                im.onerror = function () { resolve(null); };
                im.src = url;
              }));
            })(bkf.bitmapDataUrl, Math.max(0, Math.min(1, lyr.opacity != null ? lyr.opacity : 1)));
          }
          continue;
        }
        g.save();
        g.globalAlpha *= Math.max(0, Math.min(1, lyr.opacity != null ? lyr.opacity : 1));
        spaEvalLayerF1(lyr).forEach(function (it) { spaDrawItemMini(g, it, lib, 0); });
        g.restore();
      }
      g.restore();
      if (pendingImgs.length) {
        Promise.all(pendingImgs).then(function (loaded) {
          var c2 = document.createElement("canvas");
          c2.width = cw;
          c2.height = ch;
          var g2 = c2.getContext("2d");
          g2.fillStyle = proj.bgColor || "#ffffff";
          g2.fillRect(0, 0, cw, ch);
          var imgMap = {};
          loaded.forEach(function (rec, idx) { if (rec) imgMap[idx] = rec; });
          var bCounter = 0;
          g2.save();
          g2.scale(cw / sw, ch / sh);
          for (var j = proj.layers.length - 1; j >= 0; j--) {
            var ly2 = proj.layers[j];
            if (!ly2 || !ly2.visible || ly2.role === "audio" || ly2.role === "camera" || ly2.role === "mask") continue;
            var op2 = Math.max(0, Math.min(1, ly2.opacity != null ? ly2.opacity : 1));
            if (ly2.role === "bitmap") {
              var bkfs2 = Array.isArray(ly2.keyframes) ? ly2.keyframes : [];
              var bkf2 = null;
              bkfs2.forEach(function (k) { if (k.frame <= 1 && (!bkf2 || k.frame > bkf2.frame)) bkf2 = k; });
              if (bkf2 && bkf2.bitmapDataUrl) {
                var rec2 = imgMap[bCounter++];
                if (rec2) {
                  g2.save();
                  g2.globalAlpha *= rec2.op;
                  g2.drawImage(rec2.img, 0, 0, sw, sh);
                  g2.restore();
                }
              }
              continue;
            }
            g2.save();
            g2.globalAlpha *= op2;
            spaEvalLayerF1(ly2).forEach(function (it) { spaDrawItemMini(g2, it, lib, 0); });
            g2.restore();
          }
          g2.restore();
          thumbCache[cacheKey] = c2.toDataURL("image/png");
          notifyWaiters(cacheKey);
        });
        return;
      }
      thumbCache[cacheKey] = c.toDataURL("image/png");
      notifyWaiters(cacheKey);
    } catch (e) {
      thumbCache[cacheKey] = "fail";
      notifyWaiters(cacheKey);
    }
  }

  function generateSunTileThumb(item, cacheKey) {
    try {
      var proj = JSON.parse(item.content || "");
      var m = proj && Array.isArray(proj.maps) && proj.maps[0];
      if (!m || !Array.isArray(proj.tiles)) {
        thumbCache[cacheKey] = "fail";
        notifyWaiters(cacheKey);
        return;
      }
      var tw = Math.max(1, Number(proj.tileW) || 32);
      var th = Math.max(1, Number(proj.tileH) || 32);
      var cols = Math.max(1, Number(m.cols) || 20);
      var rows = Math.max(1, Number(m.rows) || 14);
      var tileMap = {};
      var palMap = {};
      (proj.palettes || []).forEach(function (p) { palMap[p.id] = p; });
      proj.tiles.forEach(function (t) { tileMap[t.id] = t; });

      var rawC = document.createElement("canvas");
      rawC.width = Math.min(320, cols * 8);
      rawC.height = Math.min(240, rows * 8);
      var rg = rawC.getContext("2d");
      rg.imageSmoothingEnabled = false;
      rg.fillStyle = "#2d3748";
      rg.fillRect(0, 0, rawC.width, rawC.height);

      var cellW = rawC.width / cols;
      var cellH = rawC.height / rows;
      var tileImgCache = {};
      function getTileMini(tid) {
        if (!tid) return null;
        if (tileImgCache[tid]) return tileImgCache[tid];
        var t = tileMap[tid];
        if (!t || !Array.isArray(t.pixels)) return null;
        var pal = palMap[t.paletteId] || (proj.palettes && proj.palettes[0]);
        var colors = (pal && Array.isArray(pal.colors)) ? pal.colors : [];
        var tc = document.createElement("canvas");
        tc.width = tw;
        tc.height = th;
        var tg = tc.getContext("2d");
        for (var py = 0; py < th; py++) {
          for (var px = 0; px < tw; px++) {
            var idx = t.pixels[py * tw + px] || 0;
            if (!idx) continue;
            var col = colors[idx];
            if (!col || col === "transparent" || col === "#00000000") continue;
            tg.fillStyle = col;
            tg.fillRect(px, py, 1, 1);
          }
        }
        tileImgCache[tid] = tc;
        return tc;
      }

      [m.cells || [], m.overlayCells || [], m.fgCells || []].forEach(function (arr) {
        for (var y = 0; y < rows; y++) {
          for (var x = 0; x < cols; x++) {
            var tid = arr[y * cols + x];
            if (!tid) continue;
            var tc = getTileMini(tid);
            if (tc) rg.drawImage(tc, x * cellW, y * cellH, Math.ceil(cellW), Math.ceil(cellH));
          }
        }
      });

      var scale = Math.min(72 / rawC.width, 54 / rawC.height);
      var out = document.createElement("canvas");
      out.width = Math.max(12, Math.round(rawC.width * scale));
      out.height = Math.max(12, Math.round(rawC.height * scale));
      var og = out.getContext("2d");
      og.imageSmoothingEnabled = false;
      og.drawImage(rawC, 0, 0, out.width, out.height);
      thumbCache[cacheKey] = out.toDataURL("image/png");
      notifyWaiters(cacheKey);
    } catch (e) {
      thumbCache[cacheKey] = "fail";
      notifyWaiters(cacheKey);
    }
  }

  function generateVideoThumb(item, cacheKey) {
    try {
      var tempUrl = /^data:/i.test(item.content || "") ? dataUrlToTempBlobUrl(item.content, "video/webm") : null;
      var v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("muted", "");
      v.setAttribute("playsinline", "");
      v.preload = "auto";
      var done = false;
      var timeoutId = setTimeout(function () {
        if (!done) {
          done = true;
          thumbCache[cacheKey] = "fail";
          cleanup();
          notifyWaiters(cacheKey);
        }
      }, 4000);
      function cleanup() {
        clearTimeout(timeoutId);
        if (tempUrl) {
          try { URL.revokeObjectURL(tempUrl); } catch (e) {}
          tempUrl = null;
        }
      }
      function capture() {
        if (done) return;
        done = true;
        try {
          var vw = v.videoWidth || 72, vh = v.videoHeight || 54;
          var c = document.createElement("canvas");
          var sc = Math.min(1, 72 / Math.max(vw, vh));
          c.width = Math.max(1, Math.round(vw * sc));
          c.height = Math.max(1, Math.round(vh * sc));
          c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
          thumbCache[cacheKey] = c.toDataURL("image/jpeg", 0.72);
        } catch (err) {
          thumbCache[cacheKey] = "fail";
        }
        cleanup();
        notifyWaiters(cacheKey);
      }
      function onReady() {
        var seekTo = Math.min(0.25, (v.duration || 1) * 0.1);
        if (seekTo > 0.02 && v.duration > 0.2) {
          try { v.currentTime = seekTo; } catch (e) { capture(); }
        } else {
          capture();
        }
      }
      v.onloadeddata = onReady;
      v.oncanplay = onReady;
      v.onseeked = capture;
      v.onerror = function () {
        if (done) return;
        done = true;
        thumbCache[cacheKey] = "fail";
        cleanup();
        notifyWaiters(cacheKey);
      };
      v.src = tempUrl || item.content;
    } catch (e) {
      thumbCache[cacheKey] = "fail";
      notifyWaiters(cacheKey);
    }
  }

  function getThumb(item, onReady) {
    if (!item) return null;
    if (item.type === "image" && item.content) return item.content;
    var name = String(item.name || "");
    var isSp = /\.sunpaint$/i.test(name);
    var isSpa = /\.spa$/i.test(name);
    var isSt = /\.suntile$/i.test(name);
    var isVid = item.type === "video" || /\.(webm|mp4|mov|ogv|m4v)$/i.test(name);
    var isImg = item.type === "image";
    if (!isSp && !isSpa && !isSt && !isVid && !isImg) return null;

    var cacheKey = item.id + ":" + (item.updatedAt || "");
    var cached = thumbCache[cacheKey];
    if (cached && cached !== "loading" && cached !== "fail") return cached;
    if (cached === "fail") return null;

    if (onReady) {
      thumbWaiters[cacheKey] = thumbWaiters[cacheKey] || [];
      thumbWaiters[cacheKey].push(onReady);
    }
    if (cached === "loading") return null;

    thumbCache[cacheKey] = "loading";
    var loadP = item.content
      ? Promise.resolve(item)
      : (window.Ultima.FS && window.Ultima.FS.readAsync ? window.Ultima.FS.readAsync(item.id) : Promise.resolve(null));

    loadP.then(function (full) {
      if (!full || !full.content) {
        thumbCache[cacheKey] = "fail";
        notifyWaiters(cacheKey);
        return;
      }
      if (isImg) {
        thumbCache[cacheKey] = full.content;
        notifyWaiters(cacheKey);
      } else if (isSp) {
        generateSunPaintThumb(full, cacheKey);
      } else if (isSpa) {
        generateSpaThumb(full, cacheKey);
      } else if (isSt) {
        generateSunTileThumb(full, cacheKey);
      } else if (isVid) {
        generateVideoThumb(full, cacheKey);
      }
    }).catch(function () {
      thumbCache[cacheKey] = "fail";
      notifyWaiters(cacheKey);
    });
    return null;
  }

  window.Ultima.Thumbs = {
    isPreviewable: isPreviewable,
    getThumb: getThumb,
    fileGlyph: fileGlyph
  };

  /* =====================================================================
     Core Modal Shell (window.Ultima.UI)
     ===================================================================== */
  function openDialog(opts) {
    return new Promise(function (resolve) {
      var closed = false;

      var backdrop = makeEl("div", {
        class: "ultima-dialog-backdrop",
        role: "dialog",
        "aria-modal": "true"
      });

      var win = makeEl("div", {
        class: "ultima-dialog-win" + (opts.wide ? " is-wide" : "")
      });
      win.addEventListener("click", function (e) { e.stopPropagation(); });
      win.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      win.addEventListener("pointerdown", function (e) { e.stopPropagation(); });

      var titleText = opts.title || "UltimaOS";
      var btnClose = makeEl("button", {
        type: "button",
        class: "ultima-dialog-close",
        "aria-label": "Close dialog",
        html: "&times;",
        onClick: function () { finish(opts.cancelValue); }
      });

      var titleBar = makeEl("div", { class: "ultima-dialog-titlebar" }, [
        makeEl("span", { class: "ultima-dialog-title", text: titleText }),
        btnClose
      ]);

      var body = makeEl("div", { class: "ultima-dialog-body" });
      if (opts.message) {
        body.appendChild(makeEl("div", { class: "ultima-dialog-msg", text: opts.message }));
      }
      if (opts.content) {
        body.appendChild(opts.content);
      }

      var okBtn = null;
      var actions = makeEl("div", { class: "ultima-dialog-actions" });
      if (opts.footerLeft) {
        actions.appendChild(opts.footerLeft);
        actions.appendChild(makeEl("div", { style: "flex:1;" }));
      }
      if (opts.showCancel !== false) {
        actions.appendChild(makeEl("button", {
          type: "button",
          class: "ui-btn",
          text: opts.cancelLabel || "Cancel",
          onClick: function () { finish(opts.cancelValue); }
        }));
      }
      if (opts.showOk !== false) {
        var okCls = "ui-btn " + (opts.danger ? "ui-btn-danger" : "ui-btn-primary");
        okBtn = makeEl("button", {
          type: "button",
          class: okCls,
          text: opts.okLabel || "OK",
          onClick: function () {
            if (typeof opts.validate === "function" && !opts.validate()) return;
            finish(typeof opts.getOkValue === "function" ? opts.getOkValue() : true);
          }
        });
        actions.appendChild(okBtn);
      }
      body.appendChild(actions);

      win.appendChild(titleBar);
      win.appendChild(body);
      backdrop.appendChild(win);

      function onKey(e) {
        if (closed) return;
        // Only handle key events for the topmost dialog backdrop
        var all = document.querySelectorAll(".ultima-dialog-backdrop");
        if (all.length && all[all.length - 1] !== backdrop) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(opts.cancelValue);
        } else if (e.key === "Enter" && opts.enterConfirms !== false) {
          var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
          if (tag === "textarea") return;
          if (tag === "button" && e.target !== backdrop) return;
          if (typeof opts.validate === "function" && !opts.validate()) return;
          e.preventDefault();
          e.stopPropagation();
          finish(typeof opts.getOkValue === "function" ? opts.getOkValue() : true);
        }
      }

      function finish(val) {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKey, true);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        playClick();
        if (typeof opts.onClose === "function") opts.onClose();
        resolve(val);
      }

      backdrop.addEventListener("click", function () {
        finish(opts.cancelValue);
      });

      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(backdrop);

      if (typeof opts.onMount === "function") {
        setTimeout(function () {
          if (!closed) opts.onMount(finish, okBtn);
        }, 0);
      }
    });
  }

  function prompt(message, defaultValue, opts) {
    opts = opts || {};
    var input = makeEl("input", {
      type: "text",
      class: "ui-input ultima-dialog-input",
      placeholder: opts.placeholder || ""
    });
    input.value = defaultValue != null ? String(defaultValue) : "";

    return openDialog({
      title: opts.title || "UltimaOS",
      message: message || "",
      content: input,
      okLabel: opts.okLabel || "OK",
      cancelLabel: opts.cancelLabel || "Cancel",
      danger: !!opts.danger,
      cancelValue: null,
      getOkValue: function () { return input.value; },
      onMount: function () {
        input.focus();
        try { input.select(); } catch (e) {}
      }
    });
  }

  function confirm(message, opts) {
    opts = opts || {};
    return openDialog({
      title: opts.title || "Confirm",
      message: message || "",
      okLabel: opts.okLabel || "OK",
      cancelLabel: opts.cancelLabel || "Cancel",
      danger: !!opts.danger,
      cancelValue: false,
      getOkValue: function () { return true; }
    });
  }

  function choose(message, items, opts) {
    opts = opts || {};
    var list = makeEl("div", { class: "ultima-dialog-list" });
    var finishRef = null;

    (items || []).forEach(function (item, idx) {
      var label = typeof item === "string" ? item : (item && item.label) || String(item);
      var sub = typeof item === "object" && item && item.sub ? item.sub : null;
      var btn = makeEl("button", {
        type: "button",
        class: "ultima-dialog-choice",
        onClick: function () {
          if (finishRef) finishRef(idx);
        }
      }, [
        makeEl("span", { class: "ultima-dialog-choice-label", text: label }),
        sub ? makeEl("span", { class: "ultima-dialog-choice-sub", text: sub }) : null
      ]);
      list.appendChild(btn);
    });

    return openDialog({
      title: opts.title || "Choose",
      message: message || "",
      content: list,
      showOk: false,
      cancelLabel: opts.cancelLabel || "Cancel",
      cancelValue: null,
      enterConfirms: false,
      onMount: function (finish) {
        finishRef = finish;
        var first = list.querySelector("button");
        if (first) first.focus();
      }
    });
  }

  function alert(message, opts) {
    opts = opts || {};
    return openDialog({
      title: opts.title || "UltimaOS",
      message: message || "",
      showCancel: false,
      okLabel: opts.okLabel || "OK",
      cancelValue: undefined,
      getOkValue: function () { return undefined; }
    });
  }

  /* =====================================================================
     Visual File Explorer Dialogs: Save As & Open (with Preview Thumbnails!)
     ===================================================================== */
  function buildFolderList() {
    var fs = window.Ultima.FS;
    var all = (fs && fs.getFolders ? fs.getFolders() : (fs && fs.FOLDERS) || ["Documents", "Pictures", "Music", "Projects"]);
    return all.filter(function (f) { return f !== "Recycle Bin"; });
  }

  function renderBreadcrumbInto(pathBar, curFolder, onNav, extraBtn) {
    pathBar.innerHTML = "";
    var segs = curFolder.split("/");
    pathBar.appendChild(makeEl("button", {
      type: "button",
      class: "ui-btn",
      style: "padding:2px 6px;font-size:11px;",
      disabled: segs.length <= 1 ? "disabled" : null,
      html: "&#8593; Up",
      onClick: function () {
        if (segs.length <= 1) return;
        onNav(segs.slice(0, -1).join("/"));
      }
    }));
    pathBar.appendChild(makeEl("span", { class: "explorer-crumb-root", text: "UltimaOS" }));
    segs.forEach(function (seg, idx) {
      var target = segs.slice(0, idx + 1).join("/");
      pathBar.appendChild(makeEl("span", { class: "explorer-crumb-sep", text: "/" }));
      pathBar.appendChild(makeEl("button", {
        type: "button",
        class: "explorer-crumb" + (idx === segs.length - 1 ? " is-cur" : ""),
        text: seg,
        onClick: function () { if (target !== curFolder) onNav(target); }
      }));
    });
    if (extraBtn) {
      pathBar.appendChild(makeEl("div", { style: "flex:1;" }));
      pathBar.appendChild(extraBtn);
    }
  }

  function renderFolderSidebarInto(sidebar, folders, curFolder, onNav) {
    sidebar.innerHTML = "";
    folders.forEach(function (fn) {
      var depth = fn.split("/").length - 1;
      var leaf = depth > 0 ? fn.slice(fn.lastIndexOf("/") + 1) : fn;
      var glyph = depth > 0 ? "&#8627; &#128193;" : "&#128193;";
      sidebar.appendChild(makeEl("button", {
        type: "button",
        class: "explorer-folder-btn" + (fn === curFolder ? " active" : "") + (depth > 0 ? " is-sub" : ""),
        style: depth > 0 ? "padding-left:" + (8 + depth * 12) + "px;" : "",
        title: "UltimaOS/" + fn + "/",
        html: "<span>" + glyph + "</span> <span>" + leaf + "</span>",
        onClick: function () { playClick(); onNav(fn); }
      }));
    });
  }

  function saveFileDialog(opts) {
    opts = opts || {};
    var fs = window.Ultima.FS;
    var folders = buildFolderList();
    var curFolder = (opts.defaultFolder && folders.indexOf(opts.defaultFolder) !== -1)
      ? opts.defaultFolder
      : (folders.indexOf("Projects") !== -1 ? "Projects" : folders[0] || "Documents");
    var ext = opts.extension || "";
    var lastTapKey = null;
    var lastTapTime = 0;

    var pathBar = makeEl("div", { class: "ultima-fd-pathbar" });
    var sidebar = makeEl("div", { class: "ultima-fd-sidebar" });
    var grid = makeEl("div", { class: "ultima-fd-grid" });
    var nameInput = makeEl("input", {
      type: "text",
      class: "ui-input ultima-dialog-input",
      placeholder: "File name..."
    });
    nameInput.value = opts.defaultName || ("Untitled" + ext);

    var btnNewFolder = makeEl("button", {
      type: "button",
      class: "ui-btn",
      style: "padding:2px 7px;font-size:11px;",
      html: "&#128193;+ Folder",
      onClick: function () {
        prompt("New subfolder name (inside UltimaOS/" + curFolder + "/):", "", {
          title: "New Folder",
          okLabel: "Create",
          placeholder: "Folder name..."
        }).then(function (nm) {
          if (!nm || !nm.trim() || !fs || !fs.createFolderAsync) return;
          fs.createFolderAsync(nm.trim(), curFolder).then(function (created) {
            folders = buildFolderList();
            curFolder = created;
            renderView();
          }).catch(function (err) {
            if (window.Ultima.OS && window.Ultima.OS.toast) window.Ultima.OS.toast(err.message);
          });
        });
      }
    });

    function navigate(nextFolder) {
      curFolder = nextFolder;
      renderView();
    }

    var isAlive = true;
    function renderView() {
      if (!isAlive) return;
      folders = buildFolderList();
      if (folders.indexOf(curFolder) === -1) curFolder = folders[0] || "Documents";
      renderBreadcrumbInto(pathBar, curFolder, navigate, btnNewFolder);
      renderFolderSidebarInto(sidebar, folders, curFolder, navigate);

      var children = fs && fs.getChildFolders ? fs.getChildFolders(curFolder) : [];
      var items = fs && fs.list ? fs.list(curFolder) : [];
      grid.innerHTML = "";
      if (!children.length && !items.length) {
        grid.style.display = "block";
        grid.appendChild(makeEl("div", {
          class: "explorer-empty",
          style: "padding:20px 10px;",
          html: "Empty folder — saving to <b>UltimaOS/" + curFolder + "/</b>"
        }));
        return;
      }
      grid.style.display = "grid";

      children.forEach(function (subPath) {
        var subLeaf = subPath.slice(subPath.lastIndexOf("/") + 1);
        var tile = makeEl("div", {
          class: "ultima-fd-tile",
          title: "Click or double-click to open UltimaOS/" + subPath + "/",
          onClick: function () {
            var now = Date.now();
            if (lastTapKey === "d:" + subPath && now - lastTapTime < 450) {
              lastTapKey = null;
              navigate(subPath);
              return;
            }
            lastTapKey = "d:" + subPath;
            lastTapTime = now;
            navigate(subPath);
          }
        }, [
          makeEl("div", { class: "ultima-fd-thumb", html: "&#128193;" }),
          makeEl("div", { class: "ultima-fd-name", text: subLeaf })
        ]);
        grid.appendChild(tile);
      });

      items.forEach(function (item) {
        var thumbUrl = getThumb(item, renderView);
        var thumbEl = makeEl("div", { class: "ultima-fd-thumb" });
        if (thumbUrl) thumbEl.appendChild(makeEl("img", { src: thumbUrl, alt: item.name }));
        else thumbEl.innerHTML = fileGlyph(item);

        grid.appendChild(makeEl("div", {
          class: "ultima-fd-tile",
          title: "Click to use name: " + item.name,
          onClick: function () {
            playClick();
            nameInput.value = item.name;
            nameInput.focus();
          }
        }, [
          thumbEl,
          makeEl("div", { class: "ultima-fd-name", text: item.name })
        ]));
      });
    }

    var nameRow = makeEl("label", { class: "ultima-fd-namerow" }, [
      makeEl("span", { text: "File name:", style: "font-weight:800;font-size:12px;white-space:nowrap;" }),
      nameInput
    ]);

    var content = makeEl("div", { class: "ultima-fd-wrap" }, [
      pathBar,
      makeEl("div", { class: "ultima-fd-layout" }, [sidebar, grid]),
      nameRow
    ]);

    renderView();

    return openDialog({
      title: opts.title || "Save As",
      wide: true,
      content: content,
      okLabel: opts.okLabel || "Save",
      cancelLabel: "Cancel",
      cancelValue: null,
      validate: function () {
        if (!nameInput.value.trim()) {
          nameInput.focus();
          return false;
        }
        return true;
      },
      getOkValue: function () {
        var nm = nameInput.value.trim();
        if (ext && !/\.[a-z0-9]+$/i.test(nm)) nm += ext;
        return { folder: curFolder, name: nm };
      },
      onMount: function () {
        nameInput.focus();
        try { nameInput.select(); } catch (e) {}
      },
      onClose: function () { isAlive = false; }
    });
  }

  function openFileDialog(opts) {
    opts = opts || {};
    var fs = window.Ultima.FS;
    var folders = buildFolderList();
    var curFolder = (opts.startFolder && folders.indexOf(opts.startFolder) !== -1)
      ? opts.startFolder
      : (folders.indexOf("Projects") !== -1 ? "Projects" : folders[0] || "Documents");
    var selectedItem = null;
    var showAll = false;
    var lastTapKey = null;
    var lastTapTime = 0;
    var finishRef = null;
    var okBtnRef = null;
    var isAlive = true;

    var pathBar = makeEl("div", { class: "ultima-fd-pathbar" });
    var sidebar = makeEl("div", { class: "ultima-fd-sidebar" });
    var grid = makeEl("div", { class: "ultima-fd-grid" });

    var footerLeft = null;
    if (typeof opts.filter === "function") {
      var showAllChk = makeEl("input", { type: "checkbox" });
      showAllChk.addEventListener("change", function () {
        showAll = !!showAllChk.checked;
        selectedItem = null;
        renderView();
      });
      footerLeft = makeEl("label", { class: "ultima-fd-filter-chk" }, [
        showAllChk,
        makeEl("span", { text: "Show all files" })
      ]);
    }

    function navigate(nextFolder) {
      curFolder = nextFolder;
      selectedItem = null;
      renderView();
    }

    function commitSelected(item) {
      if (!item || !finishRef) return;
      if (fs && fs.readAsync) {
        fs.readAsync(item.id).then(function (full) {
          finishRef(full || item);
        }).catch(function () {
          finishRef(item);
        });
      } else {
        finishRef(item);
      }
    }

    function renderView() {
      if (!isAlive) return;
      folders = buildFolderList();
      if (folders.indexOf(curFolder) === -1) curFolder = folders[0] || "Documents";
      renderBreadcrumbInto(pathBar, curFolder, navigate);
      renderFolderSidebarInto(sidebar, folders, curFolder, navigate);

      var children = fs && fs.getChildFolders ? fs.getChildFolders(curFolder) : [];
      var allItems = fs && fs.list ? fs.list(curFolder) : [];
      var items = (typeof opts.filter === "function" && !showAll)
        ? allItems.filter(opts.filter)
        : allItems;

      if (selectedItem && !items.some(function (x) { return x.id === selectedItem.id; })) {
        selectedItem = null;
      }
      if (okBtnRef) okBtnRef.disabled = !selectedItem;

      grid.innerHTML = "";
      if (!children.length && !items.length) {
        grid.style.display = "block";
        grid.appendChild(makeEl("div", {
          class: "explorer-empty",
          style: "padding:20px 10px;",
          html: "No matching files in <b>UltimaOS/" + curFolder + "/</b>." +
            (opts.filter && !showAll ? "<br/>Try another folder or tick <b>Show all files</b>." : "")
        }));
        return;
      }
      grid.style.display = "grid";

      children.forEach(function (subPath) {
        var subLeaf = subPath.slice(subPath.lastIndexOf("/") + 1);
        grid.appendChild(makeEl("div", {
          class: "ultima-fd-tile is-folder",
          title: "Click to open UltimaOS/" + subPath + "/",
          onClick: function () {
            playClick();
            navigate(subPath);
          }
        }, [
          makeEl("div", { class: "ultima-fd-thumb", html: "&#128193;" }),
          makeEl("div", { class: "ultima-fd-name", text: subLeaf })
        ]));
      });

      items.forEach(function (item) {
        var thumbUrl = getThumb(item, renderView);
        var thumbEl = makeEl("div", { class: "ultima-fd-thumb" });
        if (thumbUrl) thumbEl.appendChild(makeEl("img", { src: thumbUrl, alt: item.name }));
        else thumbEl.innerHTML = fileGlyph(item);

        var isSel = selectedItem && selectedItem.id === item.id;
        grid.appendChild(makeEl("div", {
          class: "ultima-fd-tile" + (isSel ? " selected" : ""),
          title: item.name + " (double-click to open)",
          onClick: function () {
            var now = Date.now();
            if (lastTapKey === "f:" + item.id && now - lastTapTime < 450) {
              lastTapKey = null;
              commitSelected(item);
              return;
            }
            lastTapKey = "f:" + item.id;
            lastTapTime = now;
            playClick();
            selectedItem = item;
            renderView();
          }
        }, [
          thumbEl,
          makeEl("div", { class: "ultima-fd-name", text: item.name })
        ]));
      });
    }

    var content = makeEl("div", { class: "ultima-fd-wrap" }, [
      pathBar,
      makeEl("div", { class: "ultima-fd-layout" }, [sidebar, grid])
    ]);

    renderView();

    return openDialog({
      title: opts.title || "Open File",
      wide: true,
      content: content,
      footerLeft: footerLeft,
      okLabel: opts.okLabel || "Open",
      cancelLabel: "Cancel",
      cancelValue: null,
      enterConfirms: false,
      validate: function () { return !!selectedItem; },
      getOkValue: function () { return selectedItem; },
      onMount: function (finish, okBtn) {
        finishRef = finish;
        okBtnRef = okBtn;
        if (okBtnRef) okBtnRef.disabled = !selectedItem;
      },
      onClose: function () { isAlive = false; }
    });
  }

  window.Ultima.UI = {
    prompt: prompt,
    confirm: confirm,
    choose: choose,
    alert: alert,
    saveFileDialog: saveFileDialog,
    openFileDialog: openFileDialog
  };
})();
