/* =========================================================================
   Sunscreen Capture — In-Page Full UltimaOS Screen Recorder (v3.6)
   - Default mode: ZERO-POPUP live DOM + Canvas compositor that captures the
     ENTIRE UltimaOS screen (wallpaper, icons, ALL windows, toolbars, buttons,
     Start menu, taskbar, canvases, inline SVGs, same-origin iframes & cursor)
   - NEVER captures browser tabs, bookmarks, URL bar, Discord, or Steam!
   - Captures ONLY internal UltimaOS Web Audio (never mic or desktop apps)
   - Auto-saves recorded .webm straight to UltimaOS/Videos/ (Google Drive!)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var svgCache = {}; // markup -> { img, ready }
  var wpImgCache = { src: "", img: null, ready: false };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var val = attrs[k];
        if (val == null || val === false) return;
        if (k === "class") node.className = val;
        else if (k === "html") node.innerHTML = val;
        else if (k === "text") node.textContent = val;
        else if (k.indexOf("on") === 0 && typeof val === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), val);
        } else if (val === true) {
          node.setAttribute(k, "");
          if (k in node) node[k] = true;
        } else {
          node.setAttribute(k, val);
          if (k === "selected" || k === "disabled" || k === "checked") node[k] = true;
        }
      });
    }
    if (children) {
      (Array.isArray(children) ? children : [children]).forEach(function (ch) {
        if (ch == null) return;
        if (typeof ch === "string") node.appendChild(document.createTextNode(ch));
        else node.appendChild(ch);
      });
    }
    return node;
  }

  function formatDur(sec) {
    var s = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(s / 60);
    return m + ":" + String(s % 60).padStart(2, "0");
  }

  function pickBestWebmMime() {
    if (typeof MediaRecorder === "undefined") return "";
    var candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];
    for (var i = 0; i < candidates.length; i++) {
      if (typeof MediaRecorder.isTypeSupported !== "function" || MediaRecorder.isTypeSupported(candidates[i])) {
        return candidates[i];
      }
    }
    return "";
  }

  function ensureVideosFolder() {
    var folders = window.Ultima.FS.getFolders ? window.Ultima.FS.getFolders() : window.Ultima.FS.FOLDERS;
    if (folders.indexOf("Videos") !== -1) return Promise.resolve("Videos");
    if (typeof window.Ultima.FS.createFolderAsync === "function") {
      return window.Ultima.FS.createFolderAsync("Videos").catch(function () { return "Documents"; });
    }
    return Promise.resolve("Documents");
  }

  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error("Could not read recorded video blob.")); };
      reader.readAsDataURL(blob);
    });
  }

  function isTransparent(col) {
    if (!col || col === "transparent") return true;
    var m = col.match(/rgba?\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\s*\)/i);
    if (m && Number(m[1]) <= 0.01) return true;
    return false;
  }

  function splitCssTopLevel(str) {
    var parts = [], buf = "", d = 0;
    for (var i = 0; i < str.length; i++) {
      var c = str[i];
      if (c === "(") d++;
      else if (c === ")") d--;
      if (c === "," && d === 0) { parts.push(buf.trim()); buf = ""; }
      else buf += c;
    }
    if (buf.trim()) parts.push(buf.trim());
    return parts;
  }

  function extractGradientInner(bgImg, fnName) {
    if (!bgImg) return null;
    var idx = bgImg.indexOf(fnName + "(");
    if (idx === -1) return null;
    // Avoid matching repeating-linear-gradient when searching linear-gradient
    if (idx > 0 && bgImg[idx - 1] === "-") return null;
    var start = idx + fnName.length + 1;
    var depth = 1, end = start;
    while (end < bgImg.length && depth > 0) {
      var ch = bgImg[end];
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      end++;
    }
    return bgImg.slice(start, end - 1);
  }

  function paintLinearGradient(ctx, inner, x, y, w, h, radius) {
    var parts = splitCssTopLevel(inner);
    if (parts.length < 2) return false;
    var dir = parts[0].toLowerCase();
    var colorStops = parts;
    var angleDeg = 180;
    if (dir.indexOf("deg") !== -1) {
      angleDeg = parseFloat(dir) || 180;
      colorStops = parts.slice(1);
    } else if (dir.indexOf("to ") === 0) {
      colorStops = parts.slice(1);
      if (dir.indexOf("right") !== -1) angleDeg = 90;
      else if (dir.indexOf("left") !== -1) angleDeg = 270;
      else if (dir.indexOf("top") !== -1) angleDeg = 0;
      else angleDeg = 180;
    }
    if (colorStops.length < 2) return false;
    var rad = ((angleDeg - 90) * Math.PI) / 180;
    var cx = x + w / 2, cy = y + h / 2;
    var halfLen = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
    var gx0 = cx - Math.cos(rad) * halfLen;
    var gy0 = cy - Math.sin(rad) * halfLen;
    var gx1 = cx + Math.cos(rad) * halfLen;
    var gy1 = cy + Math.sin(rad) * halfLen;
    try {
      var grad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      colorStops.forEach(function (st, idx) {
        var col = st.replace(/\s+[0-9.]+(?:%|px)?(?:\s+[0-9.]+(?:%|px)?)?\s*$/i, "").trim();
        var stopPos = colorStops.length > 1 ? idx / (colorStops.length - 1) : 0;
        var pm = st.match(/\s([0-9.]+)%\s*$/);
        if (pm) stopPos = Math.max(0, Math.min(1, Number(pm[1]) / 100));
        grad.addColorStop(stopPos, col);
      });
      traceRoundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = grad;
      ctx.fill();
      return true;
    } catch (e) {
      return false;
    }
  }

  function paintRadialGradient(ctx, inner, x, y, w, h, radius) {
    var parts = splitCssTopLevel(inner);
    if (parts.length < 2) return false;
    var first = parts[0].toLowerCase();
    var colorStops = parts;
    var cx = x + w * 0.5, cy = y + h * 0.5;
    if (first.indexOf("circle") !== -1 || first.indexOf("ellipse") !== -1 || first.indexOf("at ") !== -1) {
      colorStops = parts.slice(1);
      var atM = first.match(/at\s+([0-9.]+)(%|px)?\s+([0-9.]+)(%|px)?/);
      if (atM) {
        cx = x + (atM[2] === "px" ? Number(atM[1]) : (Number(atM[1]) / 100) * w);
        cy = y + (atM[4] === "px" ? Number(atM[3]) : (Number(atM[3]) / 100) * h);
      }
    }
    if (colorStops.length < 2) return false;
    var rOuter = Math.max(10, Math.max(w, h) * 0.72);
    try {
      var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rOuter);
      colorStops.forEach(function (st, idx) {
        var col = st.replace(/\s+[0-9.]+(?:%|px)?\s*$/i, "").trim();
        var stopPos = colorStops.length > 1 ? idx / (colorStops.length - 1) : 0;
        var pm = st.match(/\s([0-9.]+)%\s*$/);
        if (pm) stopPos = Math.max(0, Math.min(1, Number(pm[1]) / 100));
        grad.addColorStop(stopPos, col);
      });
      traceRoundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = grad;
      ctx.fill();
      return true;
    } catch (e) {
      return false;
    }
  }

  function paintRepeatingLinearGradient(ctx, inner, x, y, w, h, radius) {
    var parts = splitCssTopLevel(inner);
    if (parts.length < 2) return false;
    var dir = parts[0].toLowerCase();
    var rawStops = parts;
    var angleDeg = 180;
    if (dir.indexOf("deg") !== -1) {
      angleDeg = parseFloat(dir) || 180;
      rawStops = parts.slice(1);
    } else if (dir.indexOf("to ") === 0) {
      rawStops = parts.slice(1);
      if (dir.indexOf("right") !== -1) angleDeg = 90;
      else if (dir.indexOf("left") !== -1) angleDeg = 270;
      else if (dir.indexOf("top") !== -1) angleDeg = 0;
    }
    var bands = [];
    var period = 0;
    rawStops.forEach(function (st) {
      var clean = st.trim();
      var colorM = clean.match(/^(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s*(.*)$/);
      if (!colorM) return;
      var col = colorM[1];
      var rest = (colorM[2] || "").trim();
      var nums = rest.match(/([0-9.]+)(px|%)?/g) || [];
      var s0 = nums[0] ? parseFloat(nums[0]) : period;
      var s1 = nums[1] ? parseFloat(nums[1]) : s0;
      if (s1 > period) period = s1;
      bands.push({ col: col, s0: s0, s1: s1 });
    });
    if (!bands.length || period <= 0.5) return false;

    ctx.save();
    traceRoundRect(ctx, x, y, w, h, radius);
    ctx.clip();
    var cx = x + w / 2, cy = y + h / 2;
    ctx.translate(cx, cy);
    ctx.rotate(((angleDeg - 90) * Math.PI) / 180);
    var span = Math.hypot(w, h) + period * 2;
    var start = -span / 2;
    var end = span / 2;
    for (var pos = Math.floor(start / period) * period; pos < end; pos += period) {
      for (var bi = 0; bi < bands.length; bi++) {
        var b = bands[bi];
        var bw = Math.max(0.5, b.s1 - b.s0);
        if (b.s1 <= b.s0 && bi < bands.length - 1) {
          bw = Math.max(0.5, bands[bi + 1].s0 - b.s0);
        }
        ctx.fillStyle = b.col;
        ctx.fillRect(pos + b.s0, -span, bw + 0.5, span * 2);
      }
    }
    ctx.restore();
    return true;
  }

  function paintCssBackground(ctx, bgImg, x, y, w, h, radius) {
    if (!bgImg || bgImg === "none") return false;
    var repLin = extractGradientInner(bgImg, "repeating-linear-gradient");
    if (repLin && paintRepeatingLinearGradient(ctx, repLin, x, y, w, h, radius)) return true;
    var rad = extractGradientInner(bgImg, "radial-gradient");
    if (rad && paintRadialGradient(ctx, rad, x, y, w, h, radius)) return true;
    var lin = extractGradientInner(bgImg, "linear-gradient");
    if (lin && paintLinearGradient(ctx, lin, x, y, w, h, radius)) return true;
    return false;
  }

  function traceRoundRect(ctx, x, y, w, h, r) {
    var rad = Math.min(Math.max(0, r || 0), w / 2, h / 2);
    ctx.beginPath();
    if (rad > 0.5 && typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, rad);
    } else if (rad > 0.5) {
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      ctx.lineTo(x + rad, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    } else {
      ctx.rect(x, y, w, h);
    }
  }

  function drawWallpaper(ctx, w, h) {
    var wpLayer = document.getElementById("wallpaper-layer");
    var bgImg = wpLayer && wpLayer.style ? wpLayer.style.backgroundImage : "";
    if (bgImg && bgImg.indexOf("url(") !== -1) {
      var m = bgImg.match(/url\(['"]?([^'")]+)['"]?\)/i);
      if (m && m[1]) {
        if (wpImgCache.src !== m[1]) {
          wpImgCache = { src: m[1], img: new Image(), ready: false };
          wpImgCache.img.onload = function () { wpImgCache.ready = true; };
          wpImgCache.img.src = m[1];
        }
        if (wpImgCache.ready && wpImgCache.img.naturalWidth > 0) {
          var iw = wpImgCache.img.naturalWidth, ih = wpImgCache.img.naturalHeight;
          var sc = Math.max(w / iw, h / ih);
          ctx.drawImage(wpImgCache.img, (w - iw * sc) / 2, (h - ih * sc) / 2, iw * sc, ih * sc);
          return;
        }
      }
    }
    var cls = document.body.className || "";
    var g = ctx.createLinearGradient(0, 0, 0, h);
    if (cls.indexOf("wallpaper-starry-dusk") !== -1) {
      g.addColorStop(0, "#14193f");
      g.addColorStop(0.65, "#3f4478");
      g.addColorStop(1, "#e8a45c");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (cls.indexOf("wallpaper-sunflower-grid") !== -1) {
      g.addColorStop(0, "#fff8e1");
      g.addColorStop(1, "#ffd870");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(180,120,20,0.14)";
      ctx.lineWidth = 1;
      for (var gx = 0; gx < w; gx += 32) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
      for (var gy = 0; gy < h; gy += 32) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }
    } else if (cls.indexOf("wallpaper-pixel-clouds") !== -1) {
      g.addColorStop(0, "#5eaef6");
      g.addColorStop(0.6, "#a6d8ff");
      g.addColorStop(1, "#ffe9b3");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      // Sunny Meadow (Bliss-inspired default)
      g.addColorStop(0, "#1f6fd1");
      g.addColorStop(0.58, "#7cc4ff");
      g.addColorStop(0.68, "#72c949");
      g.addColorStop(1, "#3f9931");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // Soft rolling sun glow
      var sg = ctx.createRadialGradient(w * 0.78, h * 0.18, 10, w * 0.78, h * 0.18, h * 0.45);
      sg.addColorStop(0, "rgba(255, 244, 179, 0.78)");
      sg.addColorStop(1, "rgba(255, 244, 179, 0)");
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function normalizeSvgMarkup(markup, targetW, targetH) {
    var out = String(markup || "");
    if (out.indexOf("xmlns=") === -1) {
      out = out.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    var openTagM = out.match(/<svg[^>]*>/i);
    if (openTagM) {
      var openTag = openTagM[0];
      var hasW = /\bwidth\s*=/.test(openTag);
      var hasH = /\bheight\s*=/.test(openTag);
      if (!hasW || !hasH) {
        var vbM = openTag.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
        var sw = vbM ? Math.ceil(Number(vbM[1])) : (Math.ceil(targetW) || 48);
        var sh = vbM ? Math.ceil(Number(vbM[2])) : (Math.ceil(targetH) || 48);
        var add = (!hasW ? ' width="' + sw + '"' : "") + (!hasH ? ' height="' + sh + '"' : "");
        out = out.replace("<svg", "<svg" + add);
      }
    }
    return out;
  }

  function getCachedSvgImage(svgEl, targetW, targetH) {
    try {
      var markup = normalizeSvgMarkup(svgEl.outerHTML, targetW, targetH);
      var entry = svgCache[markup];
      if (!entry) {
        var img = new Image();
        entry = { img: img, ready: false };
        svgCache[markup] = entry;
        img.onload = function () { entry.ready = true; };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
      }
      return entry.ready ? entry.img : null;
    } catch (e) {
      return null;
    }
  }

  function drawCursorArrow(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 17);
    ctx.lineTo(4.2, 13.2);
    ctx.lineTo(7.4, 19.2);
    ctx.lineTo(10, 17.8);
    ctx.lineTo(6.8, 11.8);
    ctx.lineTo(12, 11.6);
    ctx.closePath();
    ctx.fillStyle = "#111827";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function renderUltimaScreen(ctx, outW, outH, cursorPos, excludeWinEl) {
    var vw = Math.max(1, window.innerWidth || outW);
    var vh = Math.max(1, window.innerHeight || outH);
    var scaleX = outW / vw;
    var scaleY = outH / vh;

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    var isMobile = document.body.classList.contains("mode-dsi");
    var root = document.getElementById(isMobile ? "dsi-shell" : "desktop-shell") || document.body;

    if (!isMobile) {
      drawWallpaper(ctx, vw, vh);
    } else {
      ctx.fillStyle = "#dfe8f3";
      ctx.fillRect(0, 0, vw, vh);
    }

    var textRange = document.createRange();

    function paintNode(node, win, offX, offY) {
      if (!node || node.nodeType !== 1) return;
      if (excludeWinEl && node === excludeWinEl) return;
      if (node.classList && (node.classList.contains("sunscreen-rec-pill") || node.classList.contains("hidden"))) return;
      if (node.id === "wallpaper-layer") return;

      var tag = node.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "HEAD") return;

      var cs = win.getComputedStyle(node);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      var op = parseFloat(cs.opacity);
      if (!isNaN(op) && op <= 0.01) return;

      var r = node.getBoundingClientRect();
      if (r.width < 0.5 || r.height < 0.5) return;
      var x = r.left + offX;
      var y = r.top + offY;
      var w = r.width;
      var h = r.height;
      if (x + w < 0 || y + h < 0 || x > vw || y > vh) return;

      ctx.save();
      if (!isNaN(op) && op < 0.999) ctx.globalAlpha *= op;

      // Special: inline SVG (pass target box so viewBox aspect ratio never squishes!)
      if (tag === "SVG" || tag === "svg") {
        var sImg = getCachedSvgImage(node, w, h);
        if (sImg) {
          try { ctx.drawImage(sImg, x, y, w, h); } catch (e) {}
        }
        ctx.restore();
        return;
      }

      // Box background & gradients (linear, radial, repeating-linear)
      var radius = parseFloat(cs.borderTopLeftRadius) || 0;
      var paintedGrad = paintCssBackground(ctx, cs.backgroundImage, x, y, w, h, radius);
      if (!paintedGrad && !isTransparent(cs.backgroundColor)) {
        traceRoundRect(ctx, x, y, w, h, radius);
        ctx.fillStyle = cs.backgroundColor;
        ctx.fill();
      }

      // Borders (supports solid, dashed, dotted)
      var bw = parseFloat(cs.borderTopWidth) || parseFloat(cs.borderLeftWidth) || 0;
      if (bw >= 0.5 && !isTransparent(cs.borderTopColor)) {
        traceRoundRect(ctx, x + bw / 2, y + bw / 2, Math.max(0, w - bw), Math.max(0, h - bw), radius);
        ctx.strokeStyle = cs.borderTopColor;
        ctx.lineWidth = bw;
        if (cs.borderTopStyle === "dashed") ctx.setLineDash([5, 4]);
        else if (cs.borderTopStyle === "dotted") ctx.setLineDash([2, 2]);
        ctx.stroke();
        if (cs.borderTopStyle === "dashed" || cs.borderTopStyle === "dotted") ctx.setLineDash([]);
      }

      // Replaced media elements (preserve crisp pixelated art!)
      if (tag === "CANVAS") {
        try {
          if (node.width > 0 && node.height > 0) {
            var isPixC = cs.imageRendering === "pixelated" || cs.imageRendering === "crisp-edges" || (node.classList && node.classList.contains("pixel-mode"));
            ctx.imageSmoothingEnabled = !isPixC;
            ctx.drawImage(node, x, y, w, h);
            ctx.imageSmoothingEnabled = true;
          }
        } catch (e) {}
        ctx.restore();
        return;
      }
      if (tag === "IMG") {
        try {
          if (node.complete && node.naturalWidth > 0) {
            var isPixI = cs.imageRendering === "pixelated" || cs.imageRendering === "crisp-edges" || (node.classList && node.classList.contains("pixel-mode"));
            ctx.imageSmoothingEnabled = !isPixI;
            ctx.drawImage(node, x, y, w, h);
            ctx.imageSmoothingEnabled = true;
          }
        } catch (e) {}
        ctx.restore();
        return;
      }
      if (tag === "VIDEO") {
        try {
          if (node.readyState >= 2) ctx.drawImage(node, x, y, w, h);
        } catch (e) {}
        ctx.restore();
        return;
      }
      if (tag === "IFRAME") {
        try {
          var idoc = node.contentDocument;
          var iwin = node.contentWindow;
          if (idoc && idoc.body && iwin) {
            ctx.beginPath();
            ctx.rect(x, y, w, h);
            ctx.clip();
            paintNode(idoc.body, iwin, x, y);
          }
        } catch (e) {}
        ctx.restore();
        return;
      }

      // Form controls
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
        var inpType = (node.type || "").toLowerCase();
        if (inpType === "color") {
          ctx.fillStyle = node.value || "#000000";
          ctx.fillRect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, h - 4));
        } else if (inpType === "checkbox" || inpType === "radio") {
          if (node.checked) {
            ctx.fillStyle = "#2563eb";
            ctx.fillRect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, h - 4));
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(x + w * 0.25, y + h * 0.52);
            ctx.lineTo(x + w * 0.44, y + h * 0.72);
            ctx.lineTo(x + w * 0.78, y + h * 0.28);
            ctx.stroke();
          }
        } else {
          var txt = "";
          if (tag === "SELECT") {
            var opt = node.options && node.options[node.selectedIndex];
            txt = opt ? opt.text : "";
          } else {
            txt = node.value || node.placeholder || "";
          }
          if (txt) {
            ctx.beginPath();
            ctx.rect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
            ctx.clip();
            ctx.fillStyle = cs.color || "#1e242b";
            ctx.font = cs.font || "11px Tahoma, sans-serif";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(String(txt).split("\n")[0], x + 5, y + h / 2);
          }
        }
        ctx.restore();
        return;
      }

      // Clip overflowing containers
      var ov = (cs.overflow || "") + " " + (cs.overflowX || "") + " " + (cs.overflowY || "");
      var clipped = ov.indexOf("hidden") !== -1 || ov.indexOf("auto") !== -1 || ov.indexOf("scroll") !== -1;
      if (clipped) {
        traceRoundRect(ctx, x, y, w, h, radius);
        ctx.clip();
      }

      // Direct text nodes & child elements (sort stacked .xp-window siblings by zIndex!)
      var childNodes = node.childNodes;
      var elems = [];
      for (var i = 0; i < childNodes.length; i++) {
        var cn = childNodes[i];
        if (cn.nodeType === 3) {
          var raw = cn.nodeValue;
          if (!raw || !raw.trim()) continue;
          try {
            textRange.selectNodeContents(cn);
            var tr = textRange.getBoundingClientRect();
            if (tr.width > 0.5 && tr.height > 0.5) {
              ctx.fillStyle = cs.color || "#111827";
              ctx.font = cs.font || "12px Tahoma, sans-serif";
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(raw.trim().slice(0, 120), tr.left + offX, tr.top + offY + tr.height / 2);
            }
          } catch (e) {}
        } else if (cn.nodeType === 1) {
          elems.push(cn);
        }
      }

      if (node.id === "windows-layer" && elems.length > 1) {
        elems.sort(function (a, b) {
          var za = parseInt(win.getComputedStyle(a).zIndex, 10) || 0;
          var zb = parseInt(win.getComputedStyle(b).zIndex, 10) || 0;
          return za - zb;
        });
      }

      for (var j = 0; j < elems.length; j++) {
        paintNode(elems[j], win, offX, offY);
      }

      ctx.restore();
    }

    paintNode(root, window, 0, 0);

    if (cursorPos && cursorPos.visible) {
      drawCursorArrow(ctx, cursorPos.x, cursorPos.y);
    }
    ctx.restore();
  }

  function render(container) {
    var hasDisplayMedia = !!(typeof navigator !== "undefined" && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function");
    var mode = "ultima"; // Default: Full UltimaOS Screen (zero popup, no browser tabs!)
    var recordAudio = true;
    var fps = 15;
    var autoHide = true;

    var recording = false;
    var recorder = null;
    var videoStream = null;
    var mirrorTimer = null;
    var mirrorCanvas = null;
    var timerId = null;
    var startTs = 0;
    var chunks = [];
    var lastBlob = null;
    var lastBlobUrl = null;
    var lastFileName = "";
    var lastSavedId = null;
    var recPill = null;
    var pillTimerSpan = null;
    var hiddenWinEl = null;
    var cursorPos = { x: 200, y: 200, visible: false };

    function onTrackPointer(e) {
      cursorPos.x = e.clientX;
      cursorPos.y = e.clientY;
      cursorPos.visible = true;
    }

    var statusText = el("div", {
      class: "sunscreen-status",
      text: "Ready! Records your entire UltimaOS screen (all windows, tools & audio) with zero browser popup!"
    });
    var timerLbl = el("span", { class: "sunscreen-timer", text: "0:00" });

    var modeSelect = el("select", {
      class: "ui-select",
      style: "flex:1;",
      onChange: function () { mode = modeSelect.value; }
    }, [
      el("option", {
        value: "ultima",
        text: "Full UltimaOS Screen (No Popup)",
        selected: "selected"
      }),
      el("option", {
        value: "tab",
        text: "Browser Tab Capture (Native)",
        disabled: !hasDisplayMedia ? "disabled" : null
      })
    ]);

    var fpsSelect = el("select", {
      class: "ui-select",
      onChange: function () { fps = Number(fpsSelect.value) || 15; }
    }, [15, 24, 30].map(function (n) {
      return el("option", { value: String(n), text: n + " FPS", selected: fps === n ? "selected" : null });
    }));

    var audioCheck = el("input", {
      type: "checkbox",
      checked: "checked",
      onChange: function () { recordAudio = !!audioCheck.checked; }
    });

    var autoHideCheck = el("input", {
      type: "checkbox",
      checked: "checked",
      onChange: function () { autoHide = !!autoHideCheck.checked; }
    });

    var previewWrap = el("div", { class: "sunscreen-preview-wrap hidden" });
    var previewVideo = el("video", {
      class: "sunscreen-preview-video",
      controls: "controls",
      playsinline: "playsinline"
    });
    var btnSaveCopy = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#128190; Save to Videos/",
      onClick: function () { if (lastBlob) saveBlobToUltimaOS(lastBlob, lastFileName, false); }
    });
    var btnDownload = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#11015; Download .webm",
      onClick: function () {
        if (!lastBlobUrl) return;
        var a = document.createElement("a");
        a.href = lastBlobUrl;
        a.download = lastFileName || "Sunscreen_Capture.webm";
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.Ultima.Sound.save();
      }
    });
    var btnOpenSmp = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#9654; Open in SMP",
      onClick: function () { window.Ultima.OS.openApp("smp", lastSavedId ? { fileId: lastSavedId } : undefined); }
    });
    var btnOpenSsmm = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#127916; Open SSMM",
      onClick: function () { window.Ultima.OS.openApp("ssmm"); }
    });
    previewWrap.appendChild(previewVideo);
    previewWrap.appendChild(el("div", { class: "sunscreen-preview-acts" }, [btnSaveCopy, btnDownload, btnOpenSmp, btnOpenSsmm]));

    var btnRecord = el("button", {
      type: "button",
      class: "ui-btn ui-btn-danger sunscreen-rec-btn",
      html: "&#9679; Start Recording",
      onClick: function () {
        if (recording) stopRecording();
        else startRecording();
      }
    });

    function removeRecPill() {
      if (recPill && recPill.parentNode) recPill.parentNode.removeChild(recPill);
      recPill = null;
      pillTimerSpan = null;
      if (hiddenWinEl) {
        hiddenWinEl.style.visibility = "";
        hiddenWinEl.style.pointerEvents = "";
        hiddenWinEl = null;
      }
    }

    function showRecPill() {
      removeRecPill();
      if (autoHide) {
        var winEl = container.closest(".xp-window");
        if (winEl) {
          hiddenWinEl = winEl;
          winEl.style.visibility = "hidden";
          winEl.style.pointerEvents = "none";
        }
      }
      pillTimerSpan = el("span", { class: "sunscreen-pill-time", text: "0:00" });
      recPill = el("div", { class: "sunscreen-rec-pill" }, [
        el("span", { class: "sunscreen-rec-dot" }),
        el("span", { text: "REC" }),
        pillTimerSpan,
        el("button", {
          type: "button",
          class: "ui-btn ui-btn-danger",
          style: "padding:2px 8px;font-size:11px;",
          html: "&#9632; Stop",
          onClick: stopRecording
        })
      ]);
      document.body.appendChild(recPill);
    }

    function cleanupStreams() {
      window.removeEventListener("pointermove", onTrackPointer);
      if (mirrorTimer) { clearInterval(mirrorTimer); mirrorTimer = null; }
      mirrorCanvas = null;
      if (videoStream) {
        try {
          videoStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
        } catch (e) {}
        videoStream = null;
      }
      if (timerId) { clearInterval(timerId); timerId = null; }
    }

    function saveBlobToUltimaOS(blob, fname, isAuto) {
      var isDrive = window.Ultima.FS.getBackendMode() === "drive";
      if (!isDrive && blob.size > 2.2 * 1024 * 1024) {
        statusText.textContent = "Recorded " + (blob.size / 1048576).toFixed(1) + " MB! Too big for Local Mode — click Download .webm or connect Google Drive!";
        if (isAuto) window.Ultima.OS.toast("Video ready! Click Download .webm (or connect Drive for auto-save).");
        return;
      }
      statusText.textContent = isDrive ? "Saving directly to Google Drive UltimaOS/Videos/..." : "Saving to UltimaOS/Videos/...";
      ensureVideosFolder().then(function (folderName) {
        return blobToDataURL(blob).then(function (dataUrl) {
          return window.Ultima.FS.writeAsync(folderName, fname, "video", dataUrl, null);
        });
      }).then(function (saved) {
        lastSavedId = saved.id;
        window.Ultima.Sound.save();
        statusText.textContent = "Saved " + saved.name + " to UltimaOS/" + saved.folder + "/ — click Open in SMP to watch!";
        window.Ultima.OS.toast("Saved " + saved.name + " to " + saved.folder + "/!");
      }).catch(function (err) {
        statusText.textContent = "Auto-save failed: " + err.message + " — click Download .webm to keep your video!";
        window.Ultima.OS.toast(err.message);
      });
    }

    function beginMediaRecorder(combinedStream) {
      chunks = [];
      var mime = pickBestWebmMime();
      try {
        var recOpts = { videoBitsPerSecond: 4500000 };
        if (mime) recOpts.mimeType = mime;
        recorder = new MediaRecorder(combinedStream, recOpts);
      } catch (e) {
        try {
          recorder = mime ? new MediaRecorder(combinedStream, { mimeType: mime }) : new MediaRecorder(combinedStream);
        } catch (e2) {
          recorder = new MediaRecorder(combinedStream);
        }
      }

      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = function () {
        cleanupStreams();
        removeRecPill();
        recording = false;
        btnRecord.innerHTML = "&#9679; Start Recording";
        btnRecord.classList.add("ui-btn-danger");

        if (!chunks.length) {
          statusText.textContent = "Recording stopped (no video data captured).";
          return;
        }
        lastBlob = new Blob(chunks, { type: "video/webm" });
        if (lastBlobUrl) { try { URL.revokeObjectURL(lastBlobUrl); } catch (e) {} }
        lastBlobUrl = URL.createObjectURL(lastBlob);
        var stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        lastFileName = "Sunscreen_" + stamp + ".webm";
        lastSavedId = null;
        previewVideo.src = lastBlobUrl;
        previewWrap.classList.remove("hidden");
        window.Ultima.Sound.save();
        saveBlobToUltimaOS(lastBlob, lastFileName, true);
      };

      recorder.start(250);
      recording = true;
      startTs = Date.now();
      timerLbl.textContent = "0:00";
      btnRecord.innerHTML = "&#9632; Stop Recording";
      statusText.textContent = mode === "ultima"
        ? "Recording full UltimaOS screen (no browser tabs!)..."
        : "Recording browser tab...";
      showRecPill();

      timerId = setInterval(function () {
        var txt = formatDur((Date.now() - startTs) / 1000);
        timerLbl.textContent = txt;
        if (pillTimerSpan) pillTimerSpan.textContent = txt;
      }, 250);
    }

    function attachInternalAudio(targetStream) {
      if (!recordAudio) return;
      try {
        var aStream = window.Ultima.Sound && typeof window.Ultima.Sound.getAudioStream === "function"
          ? window.Ultima.Sound.getAudioStream()
          : null;
        if (aStream) {
          aStream.getAudioTracks().forEach(function (track) {
            targetStream.addTrack(track);
          });
        }
      } catch (e) {}
    }

    function startRecording() {
      if (typeof MediaRecorder === "undefined") {
        window.Ultima.OS.toast("Video recording is not supported in this browser.");
        return;
      }
      if (mode === "tab" && hasDisplayMedia) {
        statusText.textContent = "Choose 'This Tab' in your browser prompt to lock capture inside UltimaOS!";
        navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: "browser", frameRate: fps },
          audio: false,
          preferCurrentTab: true,
          selfBrowserSurface: "include",
          surfaceSwitching: "exclude"
        }).then(function (stream) {
          videoStream = stream;
          var vTrack = stream.getVideoTracks()[0];
          if (vTrack) {
            vTrack.addEventListener("ended", function () {
              if (recording) stopRecording();
            });
          }
          var combined = new MediaStream();
          stream.getVideoTracks().forEach(function (t) { combined.addTrack(t); });
          attachInternalAudio(combined);
          beginMediaRecorder(combined);
        }).catch(function (err) {
          statusText.textContent = "Capture cancelled (" + (err && err.message ? err.message : "no tab selected") + ").";
        });
      } else {
        // ZERO-POPUP Full UltimaOS Screen compositor!
        var vw = Math.max(320, window.innerWidth || 1024);
        var vh = Math.max(240, window.innerHeight || 720);
        var scale = Math.min(1, 1600 / vw);
        var outW = Math.max(320, Math.round((vw * scale) / 2) * 2);
        var outH = Math.max(240, Math.round((vh * scale) / 2) * 2);

        mirrorCanvas = document.createElement("canvas");
        mirrorCanvas.width = outW;
        mirrorCanvas.height = outH;
        var mCtx = mirrorCanvas.getContext("2d");

        if (!mirrorCanvas.captureStream) {
          window.Ultima.OS.toast("Canvas capture is not supported in this browser.");
          return;
        }
        window.addEventListener("pointermove", onTrackPointer);

        // Draw initial frame & start interval AFTER recording begins so autoHide takes effect
        videoStream = mirrorCanvas.captureStream(fps);
        var combinedUltima = new MediaStream();
        videoStream.getVideoTracks().forEach(function (t) { combinedUltima.addTrack(t); });
        attachInternalAudio(combinedUltima);
        beginMediaRecorder(combinedUltima);

        function tickFrame() {
          if (!mirrorCanvas) return;
          try {
            renderUltimaScreen(mCtx, outW, outH, cursorPos, hiddenWinEl);
          } catch (err) {}
        }
        tickFrame();
        mirrorTimer = setInterval(tickFrame, Math.round(1000 / fps));
      }
    }

    function stopRecording() {
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch (e) {
          cleanupStreams();
          removeRecPill();
          recording = false;
        }
      } else {
        cleanupStreams();
        removeRecPill();
        recording = false;
      }
    }

    container.appendChild(el("div", { class: "sunscreen-layout" }, [
      el("div", { class: "sunscreen-card" }, [
        el("div", { class: "sunscreen-privacy-badge", html: "&#128274; Full UltimaOS Screen &bull; No browser tabs/bookmarks &bull; Internal audio only" }),
        el("div", { class: "sunscreen-row" }, [
          el("span", { text: "Source:", class: "sunscreen-lbl" }),
          modeSelect
        ]),
        el("div", { class: "sunscreen-row" }, [
          el("span", { text: "Frame Rate:", class: "sunscreen-lbl" }),
          fpsSelect,
          timerLbl
        ]),
        el("label", { class: "sunscreen-check" }, [audioCheck, el("span", { text: "Record UltimaOS Audio Only (Sound FX, BoomBox, VoxDAW)" })]),
        el("label", { class: "sunscreen-check" }, [autoHideCheck, el("span", { text: "Hide Sunscreen window while recording (shows tiny Stop pill)" })]),
        el("div", { class: "sunscreen-row" }, [btnRecord]),
        statusText
      ]),
      previewWrap,
      el("div", { class: "app-statusbar" }, [
        el("span", { text: "Auto-saves to UltimaOS/Videos/ • Plays in SMP!" }),
        el("span", { text: "No popup • .webm" })
      ])
    ]));

    return function () {
      if (recording) stopRecording();
      cleanupStreams();
      removeRecPill();
    };
  }

  window.Ultima.Sunscreen = {
    render: render,
    renderUltimaScreen: renderUltimaScreen,
    normalizeSvgMarkup: normalizeSvgMarkup
  };
})();
