/* =========================================================================
   UltimaOS v2 Built-In Apps
   1. SunExplorer (File Manager + Drive Sync)
   2. SunNotes (File Dropdown Menu + Save As + Drive Async)
   3. SunPaint (Hard Pixel Mode + 4-Frame Flipnote + Real GIF89a Export!)
   4. SunView (Photo Viewer + Drive Lazy Download)
   5. BoomBox (Media Player + Drive Audio Support)
   6. Settings & Boot Lab (Google Drive Path B Wizard + Themes + Boot Lab)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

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

  function folderGlyph(name) {
    var map = {
      "Desktop": "&#128421;",
      "Documents": "&#128196;",
      "Pictures": "&#128444;",
      "Music": "&#127925;",
      "Projects": "&#128736;",
      "Recycle Bin": "&#128465;"
    };
    return map[name] || "&#128193;";
  }

  function fileGlyph(type) {
    if (type === "image") return "&#128444;";
    if (type === "synth" || type === "audio") return "&#127925;";
    if (type === "video") return "&#127910;";
    return "&#128196;";
  }

  var ICONS = {
    explorer:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M5 12c0-2 1.6-3.5 3.5-3.5h11l4 4.5H39.5c2 0 3.5 1.6 3.5 3.5V37c0 2-1.6 3.5-3.5 3.5H8.5C6.6 40.5 5 39 5 37V12z" fill="#f7c948" stroke="#5c3818" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M5 18h38v19c0 2-1.6 3.5-3.5 3.5H8.5C6.6 40.5 5 39 5 37V18z" fill="#ffe17d" stroke="#5c3818" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<circle cx="24" cy="29" r="5" fill="#5c3818"/><circle cx="24" cy="29" r="2" fill="#ffe17d"/>' +
      '</svg>',
    notes:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="9" y="6" width="30" height="36" rx="4" fill="#fffdf2" stroke="#5c3818" stroke-width="2.6"/>' +
      '<rect x="9" y="6" width="30" height="8" rx="3" fill="#4b94eb" stroke="#1e5799" stroke-width="2"/>' +
      '<line x1="15" y1="21" x2="33" y2="21" stroke="#b5a888" stroke-width="2.4" stroke-linecap="round"/>' +
      '<line x1="15" y1="27" x2="33" y2="27" stroke="#b5a888" stroke-width="2.4" stroke-linecap="round"/>' +
      '<line x1="15" y1="33" x2="26" y2="33" stroke="#f5b82e" stroke-width="2.6" stroke-linecap="round"/>' +
      '</svg>',
    paint:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M24 7C13 7 6 14.5 6 24c0 9 7.2 17 17.5 17 4.2 0 6.5-2.2 6.5-4.8 0-2.6-2-3.7-2-6 0-2.2 1.8-3.8 4.4-3.8H37c3.6 0 5.5-2.6 5.5-6C42.5 12.6 34.4 7 24 7z" fill="#fff4cf" stroke="#5c3818" stroke-width="2.6"/>' +
      '<circle cx="16" cy="19" r="3.4" fill="#e84a3c"/>' +
      '<circle cx="24" cy="14" r="3.4" fill="#f5b82e"/>' +
      '<circle cx="33" cy="17" r="3.4" fill="#4c9a42"/>' +
      '<circle cx="14" cy="28" r="3.4" fill="#3a8be8"/>' +
      '<circle cx="20" cy="34" r="2.6" fill="#5c3818"/>' +
      '</svg>',
    photos:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="9" width="36" height="30" rx="4" fill="#7ec4ff" stroke="#1e5799" stroke-width="2.6"/>' +
      '<circle cx="33" cy="18" r="4.5" fill="#ffe066" stroke="#c9880a" stroke-width="1.6"/>' +
      '<path d="M8 34l10-12 7 7 6-6 9 11v3H8v-3z" fill="#59ad38" stroke="#2d661a" stroke-width="2" stroke-linejoin="round"/>' +
      '</svg>',
    media:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="13" width="36" height="26" rx="5" fill="#33405c" stroke="#1b2233" stroke-width="2.6"/>' +
      '<circle cx="16" cy="27" r="7" fill="#1b2233" stroke="#f7c948" stroke-width="2.5"/>' +
      '<circle cx="32" cy="27" r="7" fill="#1b2233" stroke="#f7c948" stroke-width="2.5"/>' +
      '<circle cx="16" cy="27" r="2.2" fill="#f7c948"/>' +
      '<circle cx="32" cy="27" r="2.2" fill="#f7c948"/>' +
      '<rect x="15" y="8" width="18" height="6" rx="2" fill="none" stroke="#1b2233" stroke-width="3"/>' +
      '</svg>',
    voxdaw:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="5" y="10" width="38" height="28" rx="4" fill="#fffdf2" stroke="#5c3818" stroke-width="2.6"/>' +
      '<rect x="5" y="10" width="38" height="8" rx="3" fill="#f5b82e" stroke="#5c3818" stroke-width="2"/>' +
      '<line x1="14" y1="18" x2="14" y2="38" stroke="#c8bc9e" stroke-width="1.6"/>' +
      '<line x1="24" y1="18" x2="24" y2="38" stroke="#c8bc9e" stroke-width="1.6"/>' +
      '<line x1="34" y1="18" x2="34" y2="38" stroke="#c8bc9e" stroke-width="1.6"/>' +
      '<rect x="11" y="18" width="6" height="11" rx="1" fill="#2d1b0b"/>' +
      '<rect x="21" y="18" width="6" height="11" rx="1" fill="#2d1b0b"/>' +
      '<rect x="31" y="18" width="6" height="11" rx="1" fill="#2d1b0b"/>' +
      '<circle cx="15" cy="14" r="2" fill="#2d1b0b"/>' +
      '<circle cx="24" cy="14" r="2" fill="#4c9a42"/>' +
      '<circle cx="33" cy="14" r="2" fill="#4b94eb"/>' +
      '</svg>',
    minesweeper:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="6" width="36" height="36" rx="6" fill="#d9e0e8" stroke="#5c6b7a" stroke-width="2.6"/>' +
      '<circle cx="24" cy="24" r="10" fill="#2d1b0b"/>' +
      '<line x1="24" y1="10" x2="24" y2="38" stroke="#2d1b0b" stroke-width="3.2" stroke-linecap="round"/>' +
      '<line x1="10" y1="24" x2="38" y2="24" stroke="#2d1b0b" stroke-width="3.2" stroke-linecap="round"/>' +
      '<line x1="14" y1="14" x2="34" y2="34" stroke="#2d1b0b" stroke-width="2.8" stroke-linecap="round"/>' +
      '<line x1="34" y1="14" x2="14" y2="34" stroke="#2d1b0b" stroke-width="2.8" stroke-linecap="round"/>' +
      '<circle cx="20" cy="20" r="2.6" fill="#ffe066"/>' +
      '</svg>',
    solitaire:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="7" y="9" width="22" height="30" rx="3" fill="#fffdf2" stroke="#5c3818" stroke-width="2.2" transform="rotate(-10 18 24)"/>' +
      '<rect x="19" y="9" width="22" height="30" rx="3" fill="#ffffff" stroke="#5c3818" stroke-width="2.4" transform="rotate(8 30 24)"/>' +
      '<path d="M30 29c-5-4-7-7-7-10 0-2.5 2-4.2 4.2-4.2 1.4 0 2.4.7 2.8 1.6.4-.9 1.4-1.6 2.8-1.6 2.2 0 4.2 1.7 4.2 4.2 0 3-2 6-7 10z" fill="#d9382e"/>' +
      '</svg>',
    ssmm:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="16" width="36" height="25" rx="4" fill="#1e5799" stroke="#2d1b0b" stroke-width="2.5"/>' +
      '<path d="M6 16l34-7 2 8-36 7z" fill="#f5b82e" stroke="#2d1b0b" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<line x1="14" y1="14" x2="18" y2="21" stroke="#2d1b0b" stroke-width="2.6"/>' +
      '<line x1="25" y1="12" x2="29" y2="19" stroke="#2d1b0b" stroke-width="2.6"/>' +
      '<polygon points="20,24 20,35 31,29.5" fill="#ffe066" stroke="#2d1b0b" stroke-width="1.8" stroke-linejoin="round"/>' +
      '</svg>',
    meadow3d:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<polygon points="24,6 41,15 24,24 7,15" fill="#ffe066" stroke="#2d1b0b" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<polygon points="7,15 24,24 24,42 7,33" fill="#7ac74f" stroke="#2d1b0b" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<polygon points="41,15 24,24 24,42 41,33" fill="#4c9a42" stroke="#2d1b0b" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<line x1="24" y1="6" x2="24" y2="24" stroke="#5c3818" stroke-width="1.3" stroke-dasharray="2 2"/>' +
      '<line x1="7" y1="33" x2="24" y2="24" stroke="#2d1b0b" stroke-width="1.2" opacity="0.45"/>' +
      '</svg>',
    sunscreen:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="13" width="28" height="22" rx="4" fill="#ffe066" stroke="#2d1b0b" stroke-width="2.5"/>' +
      '<polygon points="34,20 43,14 43,34 34,28" fill="#f5b82e" stroke="#2d1b0b" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<circle cx="19" cy="24" r="6.5" fill="#4b94eb" stroke="#2d1b0b" stroke-width="2.2"/>' +
      '<circle cx="17" cy="22" r="2" fill="#d9f0ff"/>' +
      '<circle cx="29" cy="18" r="3" fill="#ff3b30" stroke="#2d1b0b" stroke-width="1.2"/>' +
      '</svg>',
    recycleBin:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="13" y="13" width="22" height="28" rx="3" fill="#e8f1f8" stroke="#2d1b0b" stroke-width="2.4"/>' +
      '<rect x="10" y="9" width="28" height="5" rx="2" fill="#b7d2eb" stroke="#2d1b0b" stroke-width="2.2"/>' +
      '<path d="M19 9V6.5h10V9" fill="none" stroke="#2d1b0b" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<polygon points="24,18 29,26 19,26" fill="#59b04a" stroke="#2d1b0b" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<line x1="19" y1="31" x2="29" y2="31" stroke="#4b94eb" stroke-width="2.2" stroke-linecap="round"/>' +
      '<line x1="20" y1="36" x2="28" y2="36" stroke="#f5b82e" stroke-width="2.2" stroke-linecap="round"/>' +
      '</svg>',
    settings:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="24" cy="24" r="16" fill="#f7c948" stroke="#5c3818" stroke-width="2.6" stroke-dasharray="6 4"/>' +
      '<circle cx="24" cy="24" r="11" fill="#ffe484" stroke="#5c3818" stroke-width="2.4"/>' +
      '<circle cx="24" cy="24" r="5" fill="#5c3818"/>' +
      '</svg>',
    smp:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="24" cy="24" r="19" fill="#1e5799" stroke="#2d1b0b" stroke-width="2.6"/>' +
      '<circle cx="24" cy="24" r="15" fill="none" stroke="#f7c948" stroke-width="2.2"/>' +
      '<path d="M12 16c4-6 12-8 20-4" fill="none" stroke="#8fd0ff" stroke-width="3" stroke-linecap="round" opacity="0.7"/>' +
      '<polygon points="19,15 19,33 34,24" fill="#ffe066" stroke="#2d1b0b" stroke-width="2" stroke-linejoin="round"/>' +
      '</svg>',
    sunpaintadv:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="6" width="36" height="36" rx="7" fill="#d9382e" stroke="#2d1b0b" stroke-width="2.6"/>' +
      '<polygon points="24,11 27,19 35,17 31,24 37,29 29,30 27,37 22,31 15,35 17,27 11,24 18,20" fill="#ffe066" stroke="#2d1b0b" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="24" cy="24" r="4" fill="#2d1b0b"/>' +
      '</svg>',
    suntile:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="6" width="36" height="36" rx="6" fill="#5e7f9f" stroke="#1e2d3d" stroke-width="2.6"/>' +
      '<rect x="10" y="10" width="12" height="12" rx="2" fill="#32a832" stroke="#1e2d3d" stroke-width="1.8"/>' +
      '<rect x="26" y="10" width="12" height="12" rx="2" fill="#3c99d4" stroke="#1e2d3d" stroke-width="1.8"/>' +
      '<rect x="10" y="26" width="12" height="12" rx="2" fill="#6b5235" stroke="#1e2d3d" stroke-width="1.8"/>' +
      '<rect x="26" y="26" width="12" height="12" rx="2" fill="#f7c948" stroke="#1e2d3d" stroke-width="1.8"/>' +
      '</svg>',
    cursor:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<polygon points="10,7 10,36 18,28 24,41 30,38 24,25 35,25" fill="#fff8dc" stroke="#3c220c" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<polygon points="36,7 38,13 44,15 38,17 36,23 34,17 28,15 34,13" fill="#ffe066" stroke="#8f5c00" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="19" cy="9" r="2.2" fill="#ff85a2"/>' +
      '</svg>',
    sunflap:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="5" y="5" width="38" height="38" rx="8" fill="#6ec1ff" stroke="#1e5799" stroke-width="2.4"/>' +
      '<ellipse cx="23" cy="25" rx="12" ry="10" fill="#ffe066" stroke="#3c220c" stroke-width="2.2"/>' +
      '<ellipse cx="19" cy="27" rx="6" ry="4" fill="#fff6cc" stroke="#3c220c" stroke-width="1.6" transform="rotate(-18 19 27)"/>' +
      '<polygon points="33,22 41,25 33,29" fill="#f97316" stroke="#3c220c" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<circle cx="29" cy="21" r="2.3" fill="#1f1b18"/>' +
      '<circle cx="27" cy="28" r="2.1" fill="#ff85a2"/>' +
      '</svg>',
    sunnyhop:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="5" y="5" width="38" height="38" rx="8" fill="#7ec4ff" stroke="#1e5799" stroke-width="2.4"/>' +
      '<path d="M5 34h38v9H5z" fill="#4fa83b"/>' +
      '<rect x="16" y="15" width="16" height="16" rx="5" fill="#ffe066" stroke="#3c220c" stroke-width="2.2"/>' +
      '<ellipse cx="27" cy="12" rx="5" ry="2.6" fill="#4fa83b" stroke="#1d4f16" stroke-width="1.4" transform="rotate(-24 27 12)"/>' +
      '<rect x="20" y="21" width="2.8" height="3.8" fill="#1f1b18"/>' +
      '<rect x="26" y="21" width="2.8" height="3.8" fill="#1f1b18"/>' +
      '</svg>'
  };

  function openFileInApp(file) {
    if (!file) return;
    if (/\.vox$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("voxdaw", { fileId: file.id });
    } else if (/\.sunpaint$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("paint", { fileId: file.id });
    } else if (/\.spa$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("sunpaintadv", { fileId: file.id });
    } else if (/\.suntile$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("suntile", { fileId: file.id });
    } else if (/\.ssmm$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("ssmm", { fileId: file.id });
    } else if (/\.m3d$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("meadow3d", { fileId: file.id });
    } else if (file.type === "video" || /\.(webm|mp4|mov|ogv|m4v)$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("smp", { fileId: file.id });
    } else if (file.type === "text") {
      window.Ultima.OS.openApp("notes", { fileId: file.id });
    } else if (file.type === "image") {
      window.Ultima.OS.openApp("photos", { fileId: file.id });
    } else if (file.type === "synth" || file.type === "audio") {
      window.Ultima.OS.openApp("media", { fileId: file.id });
    }
  }

  /* =====================================================================
     APP 1: SunExplorer
     ===================================================================== */
  var explorerThumbCache = {}; // fileKey -> dataUrl (or "loading" / "fail")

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

  function generateSunPaintThumb(item, cacheKey, onDone) {
    try {
      var parsed = JSON.parse(item.content || "");
      var fr = parsed && parsed.frames && parsed.frames[0];
      if (!fr || !Array.isArray(fr.layers)) { explorerThumbCache[cacheKey] = "fail"; return; }
      var sw = Math.max(1, Number(parsed.width) || 256);
      var sh = Math.max(1, Number(parsed.height) || 192);
      var c = document.createElement("canvas");
      var scale = Math.min(1, 64 / Math.max(sw, sh));
      c.width = Math.max(1, Math.round(sw * scale));
      c.height = Math.max(1, Math.round(sh * scale));
      var g = c.getContext("2d");
      if (!parsed.bgTransparent) { g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); }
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
        explorerThumbCache[cacheKey] = c.toDataURL("image/png");
        if (onDone) onDone();
      });
    } catch (e) {
      explorerThumbCache[cacheKey] = "fail";
    }
  }

  function generateVideoThumb(item, cacheKey, onDone) {
    try {
      var tempUrl = /^data:/i.test(item.content || "") ? dataUrlToTempBlobUrl(item.content, "video/webm") : null;
      var v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "metadata";
      var done = false;
      function cleanup() {
        if (tempUrl) { try { URL.revokeObjectURL(tempUrl); } catch (e) {} tempUrl = null; }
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
          explorerThumbCache[cacheKey] = c.toDataURL("image/jpeg", 0.72);
          cleanup();
          if (onDone) onDone();
        } catch (err) {
          explorerThumbCache[cacheKey] = "fail";
          cleanup();
        }
      }
      v.onloadeddata = function () {
        var seekTo = Math.min(0.25, (v.duration || 1) * 0.1);
        if (seekTo > 0.02 && v.duration > 0.2) {
          try { v.currentTime = seekTo; } catch (e) { capture(); }
        } else {
          capture();
        }
      };
      v.onseeked = capture;
      v.onerror = function () { explorerThumbCache[cacheKey] = "fail"; cleanup(); };
      v.src = tempUrl || item.content;
    } catch (e) {
      explorerThumbCache[cacheKey] = "fail";
    }
  }

  function renderExplorer(container, args) {
    var currentFolder = (args && args.folder) || "Documents";
    var selectedId = null;
    var selectedSubfolder = null;
    var moveBarOpen = false;
    var thumbRequested = {};
    var lastTileTapId = null;
    var lastTileTapTime = 0;

    var sidebar = el("div", { class: "explorer-sidebar" });
    var pathBar = el("div", { class: "explorer-pathbar" });
    var moveBar = el("div", { class: "explorer-move-bar hidden" });
    ["click", "mousedown", "pointerdown"].forEach(function (ev) {
      moveBar.addEventListener(ev, function (e) { e.stopPropagation(); });
      pathBar.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    var grid = el("div", { class: "explorer-grid" });
    var main = el("div", { class: "explorer-main" }, [pathBar, moveBar, grid]);
    var statusLeft = el("span");
    var statusRight = el("span");

    var fileInput = el("input", {
      type: "file",
      style: "display:none",
      multiple: "multiple",
      onChange: function (e) {
        var list = Array.prototype.slice.call(e.target.files || []);
        list.forEach(function (bf) {
          var dest = currentFolder === "Recycle Bin" ? "Documents" : currentFolder;
          window.Ultima.FS.importBrowserFile(dest, bf, function (saved) {
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Saved " + saved.name + " to " + saved.folder + "/");
          });
        });
        fileInput.value = "";
      }
    });

    var btnSync = el("button", {
      class: "ui-btn",
      type: "button",
      html: "&#8635; Sync Drive",
      onClick: function () {
        if (window.Ultima.FS.getBackendMode() !== "drive") {
          window.Ultima.OS.openApp("settings", { tab: "drive" });
          return;
        }
        btnSync.textContent = "Syncing...";
        window.Ultima.FS.syncFromDrive()
          .then(function () {
            btnSync.innerHTML = "&#8635; Sync Drive";
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Synced with Google Drive!");
          })
          .catch(function (err) {
            btnSync.innerHTML = "&#8635; Sync Drive";
            window.Ultima.OS.toast(err.message);
          });
      }
    });

    var btnRestore = el("button", {
      class: "ui-btn hidden",
      type: "button",
      html: "&#8634; Restore",
      onClick: function () {
        if (!selectedId) return;
        window.Ultima.FS.restoreAsync(selectedId)
          .then(function () {
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("File restored!");
            selectedId = null;
            refresh();
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var btnDelete = el("button", {
      class: "ui-btn ui-btn-danger hidden",
      type: "button",
      html: "&#128465; Delete",
      onClick: function () {
        if (selectedSubfolder && !selectedId) {
          var subPath = selectedSubfolder;
          var leaf = subPath.slice(subPath.lastIndexOf("/") + 1);
          window.Ultima.FS.deleteFolderAsync(subPath)
            .then(function (res) {
              window.Ultima.Sound.close();
              var n = (res && res.movedFiles) || 0;
              window.Ultima.OS.toast(
                n > 0
                  ? "Removed folder '" + leaf + "' & moved " + n + " file(s) safely to Recycle Bin."
                  : "Removed folder '" + leaf + "'."
              );
              selectedSubfolder = null;
              moveBarOpen = false;
              refresh();
            })
            .catch(function (err) {
              window.Ultima.Sound.error();
              window.Ultima.OS.toast(err.message);
            });
          return;
        }
        if (!selectedId) return;
        var f = window.Ultima.FS.read(selectedId);
        if (!f) return;
        window.Ultima.FS.softDeleteAsync(selectedId)
          .then(function () {
            window.Ultima.Sound.close();
            window.Ultima.OS.toast(
              currentFolder === "Recycle Bin"
                ? (window.Ultima.FS.getBackendMode() === "drive"
                    ? "Moved " + f.name + " to Google Drive Trash (30-day recovery)."
                    : "Deleted " + f.name + " permanently.")
                : "Moved " + f.name + " to Recycle Bin."
            );
            selectedId = null;
            refresh();
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var btnOpen = el("button", {
      class: "ui-btn ui-btn-primary hidden",
      type: "button",
      html: "Open &#9654;",
      onClick: function () {
        if (selectedSubfolder) {
          currentFolder = selectedSubfolder;
          selectedSubfolder = null;
          selectedId = null;
          moveBarOpen = false;
          refresh();
          return;
        }
        if (!selectedId) return;
        openFileInApp(window.Ultima.FS.read(selectedId));
      }
    });

    var btnMove = el("button", {
      class: "ui-btn hidden",
      type: "button",
      html: "&#128193; Move",
      title: "Move selected item into any folder or subfolder",
      onClick: function () {
        if (!selectedId && !selectedSubfolder) return;
        moveBarOpen = !moveBarOpen;
        refresh();
      }
    });

    var btnRename = el("button", {
      class: "ui-btn hidden",
      type: "button",
      html: "&#9998; Rename",
      title: "Rename selected file or folder",
      onClick: function () {
        if (selectedSubfolder && !selectedId) {
          var subPath = selectedSubfolder;
          var oldLeaf = subPath.slice(subPath.lastIndexOf("/") + 1);
          window.Ultima.UI.prompt("Rename folder:", oldLeaf, {
            title: "Rename Folder",
            okLabel: "Rename"
          }).then(function (nextFolderName) {
            if (nextFolderName == null || nextFolderName.trim() === "" || nextFolderName.trim() === oldLeaf) return;
            window.Ultima.FS.renameFolderAsync(subPath, nextFolderName)
              .then(function (renamedPath) {
                selectedSubfolder = renamedPath;
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Renamed folder to UltimaOS/" + renamedPath + "/!");
                refresh();
              })
              .catch(function (err) {
                window.Ultima.Sound.error();
                window.Ultima.OS.toast(err.message);
              });
          });
          return;
        }
        if (!selectedId) return;
        var f = window.Ultima.FS.read(selectedId);
        if (!f) return;
        var targetFileId = selectedId;
        window.Ultima.UI.prompt("Rename file:", f.name, {
          title: "Rename File",
          okLabel: "Rename"
        }).then(function (nextName) {
          if (nextName == null || nextName.trim() === "" || nextName.trim() === f.name) return;
          window.Ultima.FS.renameFileAsync(targetFileId, nextName)
            .then(function (saved) {
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Renamed to " + saved.name + "!");
              refresh();
            })
            .catch(function (err) {
              window.Ultima.Sound.error();
              window.Ultima.OS.toast(err.message);
            });
        });
      }
    });

    function contentToBlob(file) {
      var raw = file.content != null ? String(file.content) : "";
      if (/^data:/i.test(raw)) {
        var comma = raw.indexOf(",");
        var head = comma >= 0 ? raw.slice(0, comma) : "";
        var b64 = comma >= 0 ? raw.slice(comma + 1) : raw;
        var mm = head.match(/data:([^;]+)/i);
        var mime = (mm && mm[1]) || "application/octet-stream";
        var bin = atob(b64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: mime });
      }
      return new Blob([raw], { type: "text/plain;charset=utf-8" });
    }

    var btnExport = el("button", {
      class: "ui-btn hidden",
      type: "button",
      html: "&#128228; Export File",
      title: "Download selected file from UltimaOS onto this device",
      onClick: function () {
        if (!selectedId) return;
        btnExport.disabled = true;
        window.Ultima.FS.readAsync(selectedId)
          .then(function (f) {
            btnExport.disabled = false;
            if (!f) return;
            var blob = contentToBlob(f);
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.href = url;
            a.download = f.name || "export";
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Exported " + f.name + " to your device!");
          })
          .catch(function (err) {
            btnExport.disabled = false;
            window.Ultima.OS.toast(err.message);
          });
      }
    });

    var btnEmpty = el("button", {
      class: "ui-btn ui-btn-danger hidden",
      type: "button",
      html: "Empty Bin",
      onClick: function () {
        window.Ultima.FS.emptyTrashAsync()
          .then(function () {
            window.Ultima.OS.toast("Recycle Bin emptied.");
            selectedId = null;
            refresh();
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var btnNewFolder = el("button", {
      class: "ui-btn",
      type: "button",
      html: "&#128193;+ New Folder",
      title: "Create a subfolder inside the current folder",
      onClick: function () {
        var parent = currentFolder === "Recycle Bin" ? "" : currentFolder;
        var promptTxt = parent
          ? "New subfolder name (inside UltimaOS/" + parent + "/):"
          : "New top-level folder name (inside UltimaOS/):";
        window.Ultima.UI.prompt(promptTxt, "", {
          title: "New Folder",
          okLabel: "Create",
          placeholder: "Folder name..."
        }).then(function (name) {
          if (!name || !name.trim()) return;
          window.Ultima.FS.createFolderAsync(name, parent)
            .then(function (created) {
              currentFolder = created;
              selectedId = null;
              selectedSubfolder = null;
              moveBarOpen = false;
              refresh();
              window.Ultima.Sound.save();
              window.Ultima.OS.toast(
                "Created folder '" + created + "' in UltimaOS/" +
                (window.Ultima.FS.getBackendMode() === "drive" ? " (Drive)!" : "!")
              );
            })
            .catch(function (err) {
              window.Ultima.Sound.error();
              window.Ultima.OS.toast(err.message);
            });
        });
      }
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      el("button", {
        class: "ui-btn",
        type: "button",
        html: "&#128221; New Note",
        onClick: function () {
          window.Ultima.OS.openApp("notes", { folder: currentFolder === "Recycle Bin" ? "Documents" : currentFolder });
        }
      }),
      btnNewFolder,
      el("button", {
        class: "ui-btn",
        type: "button",
        html: "&#128229; Import File",
        onClick: function () { fileInput.click(); }
      }),
      fileInput,
      btnExport,
      btnRename,
      btnMove,
      btnSync,
      btnOpen,
      btnRestore,
      btnDelete,
      btnEmpty
    ]);

    function updateActionButtons() {
      var hasSel = !!selectedId && !!window.Ultima.FS.read(selectedId);
      var hasSub = !!selectedSubfolder;
      var canEditSub = hasSub && !(window.Ultima.FS.isDefaultFolder && window.Ultima.FS.isDefaultFolder(selectedSubfolder));
      btnOpen.classList.toggle("hidden", (!hasSel && !hasSub) || currentFolder === "Recycle Bin");
      btnExport.classList.toggle("hidden", !hasSel);
      btnRename.classList.toggle("hidden", (!hasSel && !canEditSub) || currentFolder === "Recycle Bin");
      btnMove.classList.toggle("hidden", (!hasSel && !canEditSub) || currentFolder === "Recycle Bin");
      btnRestore.classList.toggle("hidden", !hasSel || currentFolder !== "Recycle Bin");
      btnDelete.classList.toggle("hidden", !hasSel && !canEditSub);
      btnDelete.innerHTML = currentFolder === "Recycle Bin" ? "&#10060; Delete" : "&#128465; Move to Bin";
      var trashItems = window.Ultima.FS.list("Recycle Bin");
      btnEmpty.classList.toggle("hidden", currentFolder !== "Recycle Bin" || trashItems.length === 0);
      var isDrive = window.Ultima.FS.getBackendMode() === "drive";
      btnSync.innerHTML = isDrive ? "&#8635; Sync Drive" : "&#9729; Connect Drive";
      statusRight.textContent = isDrive
        ? "Google Drive • UltimaOS/"
        : "Local Browser Storage (Drive Ready)";
    }

    function refresh() {
      var folderList = window.Ultima.FS.getFolders ? window.Ultima.FS.getFolders() : window.Ultima.FS.FOLDERS;
      if (folderList.indexOf(currentFolder) === -1) currentFolder = "Documents";

      // Sidebar tree (nested subfolders indented under parent)
      sidebar.innerHTML = "";
      folderList.forEach(function (fname) {
        var depth = fname.split("/").length - 1;
        var leaf = depth > 0 ? fname.slice(fname.lastIndexOf("/") + 1) : fname;
        var count = window.Ultima.FS.list(fname).length;
        var glyph = depth > 0 ? "&#8627; &#128193;" : folderGlyph(fname);
        var b = el("button", {
          type: "button",
          class: "explorer-folder-btn" + (fname === currentFolder ? " active" : "") + (depth > 0 ? " is-sub" : ""),
          style: depth > 0 ? "padding-left:" + (8 + depth * 12) + "px;" : "",
          title: "UltimaOS/" + fname + "/",
          html: "<span>" + glyph + "</span> <span>" + leaf + (count ? " (" + count + ")" : "") + "</span>",
          onClick: function () {
            window.Ultima.Sound.click();
            currentFolder = fname;
            selectedId = null;
            selectedSubfolder = null;
            moveBarOpen = false;
            refresh();
          }
        });
        sidebar.appendChild(b);
      });
      sidebar.appendChild(el("button", {
        type: "button",
        class: "explorer-folder-btn explorer-root-add",
        html: "<span>&#10133;</span> <span>New Root Folder</span>",
        onClick: function () {
          window.Ultima.UI.prompt("New top-level folder name (inside UltimaOS/):", "", {
            title: "New Root Folder",
            okLabel: "Create",
            placeholder: "Folder name..."
          }).then(function (name) {
            if (!name || !name.trim()) return;
            window.Ultima.FS.createFolderAsync(name, "")
              .then(function (created) {
                currentFolder = created;
                selectedId = null;
                selectedSubfolder = null;
                refresh();
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Created folder '" + created + "' in UltimaOS/!");
              })
              .catch(function (err) { window.Ultima.OS.toast(err.message); });
          });
        }
      }));

      // Path breadcrumb bar
      pathBar.innerHTML = "";
      var segs = currentFolder.split("/");
      var upBtn = el("button", {
        type: "button",
        class: "ui-btn",
        style: "padding:2px 6px;font-size:11px;",
        disabled: segs.length <= 1 ? "disabled" : null,
        html: "&#8593; Up",
        onClick: function (e) {
          e.stopPropagation();
          if (segs.length <= 1) return;
          currentFolder = segs.slice(0, -1).join("/");
          selectedId = null;
          selectedSubfolder = null;
          moveBarOpen = false;
          refresh();
        }
      });
      pathBar.appendChild(upBtn);
      pathBar.appendChild(el("span", { class: "explorer-crumb-root", text: "UltimaOS" }));
      segs.forEach(function (seg, idx) {
        var targetPath = segs.slice(0, idx + 1).join("/");
        pathBar.appendChild(el("span", { class: "explorer-crumb-sep", text: "/" }));
        pathBar.appendChild(el("button", {
          type: "button",
          class: "explorer-crumb" + (idx === segs.length - 1 ? " is-cur" : ""),
          text: seg,
          onClick: function (e) {
            e.stopPropagation();
            if (targetPath === currentFolder) return;
            currentFolder = targetPath;
            selectedId = null;
            selectedSubfolder = null;
            moveBarOpen = false;
            refresh();
          }
        }));
      });

      // Inline Move File / Folder bar
      moveBar.innerHTML = "";
      if (moveBarOpen && currentFolder !== "Recycle Bin" && selectedSubfolder && !selectedId) {
        var subToMove = selectedSubfolder;
        var subPrefix = subToMove + "/";
        var subLeafMove = subToMove.slice(subToMove.lastIndexOf("/") + 1);
        var fDestSelect = el("select", { class: "ui-select", style: "max-width:220px;" });
        fDestSelect.appendChild(el("option", { value: "", text: "UltimaOS/ (Root)" }));
        folderList.filter(function (fn) {
          return fn !== "Recycle Bin" && fn !== subToMove && fn.indexOf(subPrefix) !== 0;
        }).forEach(function (fn) {
          fDestSelect.appendChild(el("option", { value: fn, text: "UltimaOS/" + fn + "/", selected: fn === currentFolder ? "selected" : null }));
        });
        moveBar.appendChild(el("span", { text: "Move folder '" + subLeafMove + "' to:" }));
        moveBar.appendChild(fDestSelect);
        moveBar.appendChild(el("button", {
          type: "button", class: "ui-btn ui-btn-primary", text: "Move Here",
          onClick: function (e) {
            e.stopPropagation();
            var dest = fDestSelect.value;
            window.Ultima.FS.moveFolderAsync(subToMove, dest)
              .then(function (movedPath) {
                moveBarOpen = false;
                selectedSubfolder = null;
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Moved folder to UltimaOS/" + movedPath + "/!");
                refresh();
              })
              .catch(function (err) {
                window.Ultima.Sound.error();
                window.Ultima.OS.toast(err.message);
              });
          }
        }));
        moveBar.appendChild(el("button", {
          type: "button", class: "ui-btn", text: "Cancel",
          onClick: function (e) { e.stopPropagation(); moveBarOpen = false; refresh(); }
        }));
        moveBar.classList.remove("hidden");
      } else if (moveBarOpen && selectedId && currentFolder !== "Recycle Bin") {
        var fSel = window.Ultima.FS.read(selectedId);
        if (fSel) {
          var destSelect = el("select", { class: "ui-select", style: "max-width:220px;" });
          folderList.filter(function (fn) { return fn !== "Recycle Bin"; }).forEach(function (fn) {
            destSelect.appendChild(el("option", { value: fn, text: "UltimaOS/" + fn + "/", selected: fn === currentFolder ? "selected" : null }));
          });
          moveBar.appendChild(el("span", { text: "Move '" + fSel.name + "' to:" }));
          moveBar.appendChild(destSelect);
          moveBar.appendChild(el("button", {
            type: "button", class: "ui-btn ui-btn-primary", text: "Move Here",
            onClick: function (e) {
              e.stopPropagation();
              var dest = destSelect.value;
              window.Ultima.FS.moveFileAsync(selectedId, dest)
                .then(function () {
                  moveBarOpen = false;
                  selectedId = null;
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Moved '" + fSel.name + "' to UltimaOS/" + dest + "/!");
                  refresh();
                })
                .catch(function (err) { window.Ultima.OS.toast(err.message); });
            }
          }));
          moveBar.appendChild(el("button", {
            type: "button", class: "ui-btn", text: "Cancel",
            onClick: function (e) { e.stopPropagation(); moveBarOpen = false; refresh(); }
          }));
          moveBar.classList.remove("hidden");
        } else {
          moveBar.classList.add("hidden");
        }
      } else {
        moveBar.classList.add("hidden");
      }

      var childFolders = window.Ultima.FS.getChildFolders ? window.Ultima.FS.getChildFolders(currentFolder) : [];
      var items = window.Ultima.FS.list(currentFolder);
      grid.innerHTML = "";
      if (childFolders.length === 0 && items.length === 0) {
        grid.style.display = "block";
        grid.appendChild(
          el("div", {
            class: "explorer-empty",
            html:
              currentFolder === "Recycle Bin"
                ? "Recycle Bin is empty. Deleted files rest safely here before removal!"
                : "No files in <b>UltimaOS/" + currentFolder + "/</b> yet.<br/>Click <b>New Folder</b> to create a subfolder, or drag &amp; drop files here!"
          })
        );
      } else {
        grid.style.display = "grid";

        // Render child subfolder tiles first
        childFolders.forEach(function (subPath) {
          var subLeaf = subPath.slice(subPath.lastIndexOf("/") + 1);
          var subCount = window.Ultima.FS.list(subPath).length;
          var fTile = el("div", {
            class: "file-tile is-folder" + (selectedSubfolder === subPath ? " selected" : ""),
            title: "Double-click to open UltimaOS/" + subPath + "/",
            onClick: function (e) {
              e.stopPropagation();
              var now = Date.now();
              if (lastTileTapId === "dir:" + subPath && now - lastTileTapTime < 450) {
                lastTileTapId = null;
                lastTileTapTime = 0;
                currentFolder = subPath;
                selectedSubfolder = null;
                selectedId = null;
                moveBarOpen = false;
                refresh();
                return;
              }
              lastTileTapId = "dir:" + subPath;
              lastTileTapTime = now;
              window.Ultima.Sound.click();
              selectedSubfolder = subPath;
              selectedId = null;
              moveBarOpen = false;
              refresh();
            }
          }, [
            el("div", { class: "file-tile-thumb", html: "&#128193;" }),
            el("div", { class: "file-tile-name", text: subLeaf + (subCount ? " (" + subCount + ")" : "") })
          ]);
          grid.appendChild(fTile);
        });

        items.forEach(function (item) {
          var thumb = el("div", { class: "file-tile-thumb" });
          var thumbUrl = window.Ultima.Thumbs ? window.Ultima.Thumbs.getThumb(item, refresh) : null;
          if (thumbUrl) {
            thumb.appendChild(el("img", { src: thumbUrl, alt: item.name }));
          } else {
            thumb.innerHTML = window.Ultima.Thumbs ? window.Ultima.Thumbs.fileGlyph(item) : fileGlyph(item.type);
          }
          var tile = el("div", {
            class: "file-tile" + (item.id === selectedId ? " selected" : ""),
            onClick: function (e) {
              e.stopPropagation();
              var now = Date.now();
              if (lastTileTapId === item.id && now - lastTileTapTime < 450) {
                lastTileTapId = null;
                lastTileTapTime = 0;
                if (currentFolder !== "Recycle Bin") openFileInApp(item);
                return;
              }
              lastTileTapId = item.id;
              lastTileTapTime = now;
              window.Ultima.Sound.click();
              selectedId = item.id;
              selectedSubfolder = null;
              refresh();
            }
          }, [
            thumb,
            el("div", { class: "file-tile-name", text: item.name })
          ]);
          grid.appendChild(tile);
        });
      }

      statusLeft.textContent = "UltimaOS/" + currentFolder + "/ — " +
        (childFolders.length ? childFolders.length + " folder(s), " : "") + items.length + " file(s)";
      updateActionButtons();
    }

    main.addEventListener("dragover", function (e) {
      e.preventDefault();
      main.classList.add("drag-over");
    });
    main.addEventListener("dragleave", function () {
      main.classList.remove("drag-over");
    });
    main.addEventListener("drop", function (e) {
      e.preventDefault();
      main.classList.remove("drag-over");
      var dropped = Array.prototype.slice.call(e.dataTransfer.files || []);
      dropped.forEach(function (bf) {
        var dest = currentFolder === "Recycle Bin" ? "Documents" : currentFolder;
        window.Ultima.FS.importBrowserFile(dest, bf, function (saved) {
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Saved " + saved.name + " into " + saved.folder + "/");
        });
      });
    });
    main.addEventListener("click", function () {
      selectedId = null;
      selectedSubfolder = null;
      moveBarOpen = false;
      refresh();
    });

    window.addEventListener("ultima:fs-change", refresh);
    window.addEventListener("ultima:drive-change", refresh);

    container.appendChild(toolbar);
    container.appendChild(el("div", { class: "explorer-layout" }, [sidebar, main]));
    container.appendChild(el("div", { class: "app-statusbar" }, [statusLeft, statusRight]));
    refresh();

    return function () {
      window.removeEventListener("ultima:fs-change", refresh);
      window.removeEventListener("ultima:drive-change", refresh);
    };
  }

  /* =====================================================================
     APP 2: SunNotes (File Dropdown Menu + Open Picker + Save As)
     ===================================================================== */
  function renderNotes(container, args) {
    var activeId = (args && args.fileId) || null;
    var activeFolder = (args && args.folder) || "Documents";
    var dirty = false;

    var nameInput = el("input", {
      class: "ui-input",
      type: "text",
      placeholder: "Note name (e.g. ideas.txt)",
      value: "Untitled.txt",
      style: "width: 150px; flex: 1;"
    });

    var textarea = el("textarea", {
      class: "notes-textarea",
      placeholder: "Type something cozy..."
    });

    var pickerBar = el("div", { class: "notes-picker-bar hidden" });
    var countLabel = el("span");
    var folderLabel = el("span");
    var statusState = "";

    function updateLabels() {
      var val = textarea.value;
      var words = val.trim() ? val.trim().split(/\s+/).length : 0;
      countLabel.textContent = words + " words • " + val.length + " chars";
      var star = dirty ? " *" : "";
      folderLabel.textContent =
        "UltimaOS/" + activeFolder + "/" + (nameInput.value.trim() || "Untitled.txt") + star +
        (statusState ? " — " + statusState : "");
    }

    function loadFile(fileId) {
      if (!fileId) return;
      statusState = "Loading...";
      updateLabels();
      window.Ultima.FS.readAsync(fileId)
        .then(function (f) {
          if (!f) { statusState = ""; updateLabels(); return; }
          activeId = f.id;
          activeFolder = f.folder;
          nameInput.value = f.name;
          textarea.value = f.content || "";
          dirty = false;
          statusState = "";
          updateLabels();
        })
        .catch(function (err) {
          statusState = "";
          window.Ultima.OS.toast(err.message);
          updateLabels();
        });
    }

    function doNew() {
      function proceedNew() {
        activeId = null;
        activeFolder = "Documents";
        nameInput.value = "Untitled.txt";
        textarea.value = "";
        dirty = false;
        pickerBar.classList.add("hidden");
        updateLabels();
        window.Ultima.Sound.click();
      }
      if (dirty) {
        window.Ultima.UI.confirm("Start a new note? Unsaved changes in this note will be cleared.", {
          title: "SunNotes",
          okLabel: "Discard & New",
          danger: true
        }).then(function (ok) {
          if (ok) proceedNew();
        });
        return;
      }
      proceedNew();
    }

    function commitSave(fname, forceSaveAs) {
      if (!/\.\w+$/.test(fname)) fname += ".txt";
      nameInput.value = fname;

      var targetId = forceSaveAs ? null : activeId;
      statusState = "Saving...";
      updateLabels();
      window.Ultima.FS.writeAsync(activeFolder, fname, "text", textarea.value, targetId)
        .then(function (saved) {
          activeId = saved.id;
          dirty = false;
          statusState = "Saved!";
          window.Ultima.Sound.save();
          window.Ultima.OS.toast(
            "Saved " + saved.name + " to " + activeFolder + "/" +
            (window.Ultima.FS.getBackendMode() === "drive" ? " (Drive)" : "")
          );
          updateLabels();
          setTimeout(function () {
            if (statusState === "Saved!") { statusState = ""; updateLabels(); }
          }, 1800);
        })
        .catch(function (err) {
          statusState = "Error";
          window.Ultima.Sound.error();
          window.Ultima.OS.toast(err.message);
          updateLabels();
        });
    }

    function doSave(forceSaveAs) {
      var fname = nameInput.value.trim() || "Untitled.txt";
      if (forceSaveAs) {
        window.Ultima.UI.saveFileDialog({
          title: "Save Note As",
          defaultFolder: activeFolder,
          defaultName: fname,
          extension: ".txt",
          okLabel: "Save"
        }).then(function (res) {
          if (!res) return;
          activeFolder = res.folder;
          commitSave(res.name, true);
        });
        return;
      }
      commitSave(fname, false);
    }

    function showOpenPicker() {
      function launchOpen() {
        window.Ultima.UI.openFileDialog({
          title: "Open Note",
          startFolder: activeFolder,
          filter: function (f) { return f.type === "text" || /\.(txt|md|json|js|html|css)$/i.test(f.name || ""); },
          okLabel: "Open"
        }).then(function (file) {
          if (!file) return;
          activeFolder = file.folder || activeFolder;
          pickerBar.classList.add("hidden");
          loadFile(file.id);
          window.Ultima.Sound.click();
        });
      }
      if (dirty) {
        window.Ultima.UI.confirm("Discard unsaved changes and open another note?", {
          title: "SunNotes",
          okLabel: "Discard & Open",
          danger: true
        }).then(function (ok) {
          if (ok) launchOpen();
        });
        return;
      }
      launchOpen();
    }

    // File Dropdown Menu
    var dropdown = el("div", { class: "app-dropdown hidden" }, [
      el("button", { type: "button", class: "app-dropdown-item", text: "New", onClick: function () { closeMenu(); doNew(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Open...", onClick: function () { closeMenu(); showOpenPicker(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Save", onClick: function () { closeMenu(); doSave(false); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Save As...", onClick: function () { closeMenu(); doSave(true); } })
    ]);

    var fileMenuBtn = el("button", {
      type: "button",
      class: "ui-btn",
      html: "File &#9662;",
      onClick: function (e) {
        e.stopPropagation();
        dropdown.classList.toggle("hidden");
        window.Ultima.Sound.click();
      }
    });

    function closeMenu() {
      dropdown.classList.add("hidden");
    }

    function onDocClick(e) {
      if (!e.target.closest(".app-menu-wrap")) closeMenu();
    }
    document.addEventListener("click", onDocClick);

    textarea.addEventListener("input", function () {
      dirty = true;
      updateLabels();
    });
    nameInput.addEventListener("input", function () {
      dirty = true;
      updateLabels();
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      el("div", { class: "app-menu-wrap" }, [fileMenuBtn, dropdown]),
      nameInput,
      el("button", {
        class: "ui-btn ui-btn-primary",
        type: "button",
        html: "&#128190; Save",
        onClick: function () { doSave(false); }
      })
    ]);

    container.appendChild(toolbar);
    container.appendChild(pickerBar);
    container.appendChild(textarea);
    container.appendChild(el("div", { class: "app-statusbar" }, [folderLabel, countLabel]));

    if (activeId) loadFile(activeId);
    else updateLabels();

    return function () {
      document.removeEventListener("click", onDocClick);
    };
  }

  /* =====================================================================
     APP 3: SunPaint & Flipnote Mini (Hard Pixel Mode + Real GIF89a Export)
     ===================================================================== */
  function renderPaint(container, args) {
    var W = 256, H = 192; // Authentic Nintendo DSi Flipnote Studio default size
    var PALETTE = [
      "#2d1b0b", "#5c3818", "#d98d0b", "#f7c948", "#fff3b0",
      "#e03e36", "#ff8c42", "#4c9a42", "#2b83e3", "#7b52ab",
      "#ff77aa", "#ffffff"
    ];
    var SIZE_PRESETS = [
      { label: "Pocket 4:3 (256×192)", w: 256, h: 192 },
      { label: "Handheld 4:3 (320×240)", w: 320, h: 240 },
      { label: "Square (128×128)", w: 128, h: 128 },
      { label: "Wide (480×320)", w: 480, h: 320 }
    ];

    var tool = "pencil";
    var pixelMode = true; // Crisp aliased hard-pixel MS Paint default!
    var color = "#2d1b0b";
    var brushSize = 4;
    var activeFrame = 0;
    var activeLayer = 0;
    var layerVisible = [true, true, true];
    var bgTransparent = false;
    var onionSkin = true;
    var playing = false;
    var playTimer = null;
    var fps = 6;
    var drawing = false;
    var lastX = 0, lastY = 0;
    var MAX_FRAMES = 64;

    function createBlankLayer() {
      var c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      var g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      return c;
    }

    function createBlankFrame() {
      return { layers: [createBlankLayer(), createBlankLayer(), createBlankLayer()] };
    }

    function cloneFrame(frameObj) {
      return {
        layers: frameObj.layers.map(function (src) {
          var c = createBlankLayer();
          c.getContext("2d").drawImage(src, 0, 0);
          return c;
        })
      };
    }

    function getActiveLayerCanvas() {
      return frames[activeFrame].layers[activeLayer];
    }

    function compositeFrame(frameObj, targetCtx) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = "source-over";
      targetCtx.clearRect(0, 0, W, H);
      if (!bgTransparent) {
        targetCtx.fillStyle = "#ffffff";
        targetCtx.fillRect(0, 0, W, H);
      }
      for (var i = 0; i < 3; i++) {
        if (layerVisible[i] && frameObj.layers[i]) {
          targetCtx.drawImage(frameObj.layers[i], 0, 0);
        }
      }
      targetCtx.restore();
    }

    function flattenFrameToCanvas(frameObj) {
      var c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      var g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      compositeFrame(frameObj, g);
      return c;
    }

    var frames = [createBlankFrame()];
    var undoStack = [];
    var redoStack = [];
    var ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16];
    var zoom = 1;
    var activeProjectId = (args && args.fileId) || null;
    var hoverPos = null;

    // Built-in Timelapse state
    var timelapseOn = true;
    var timelapseSteps = [];
    var timelapseFps = 12;
    var tlPlaying = false;
    var tlTimer = null;

    var mainCanvas = el("canvas", { width: W, height: H, class: "pixel-mode" });
    var onionCanvas = el("canvas", { width: W, height: H, class: "paint-onion-canvas pixel-mode" });
    var overlayCanvas = el("canvas", { width: W, height: H, class: "paint-overlay-canvas pixel-mode" });
    var ctx = mainCanvas.getContext("2d");
    var oCtx = onionCanvas.getContext("2d");
    var ovCtx = overlayCanvas.getContext("2d");

    // Select / Copy / Paste / Transform state
    var selectionRect = null;  // { x, y, w, h }
    var selectShape = "rect";  // "rect" | "lasso"
    var lassoPoints = null;    // [{ x, y }, ...] clamped to [0..W, 0..H]
    var lockAspect = false;
    var lastDrawTool = "pencil";
    var floating = null;       // { canvas, x, y, w, h, flipH, flipV, rot, lifted }
    var clipboardCanvas = null;
    var selectDrag = null;     // { mode: "marquee"|"lasso"|"move"|"scale", ... }
    var panDrag = null;        // { startX, startY, scrollLeft, scrollTop }
    var showGrid = false;
    var animAudio = null;      // { name, dataUrl }
    var animAudioEl = null;
    var audioMuted = false;

    // Blender-style autosave & crash/logout recovery
    var AUTOSAVE_KEY = "ultimaos_paint_autosave_v1";
    var isDirty = false;
    var autoBackupFile = true;
    var lastProjectName = "SunPaint_Art.sunpaint";
    var autosaveTimer = null;

    function updateSmoothingClasses() {
      mainCanvas.classList.toggle("pixel-mode", pixelMode);
      onionCanvas.classList.toggle("pixel-mode", pixelMode);
      overlayCanvas.classList.toggle("pixel-mode", pixelMode);
      ctx.imageSmoothingEnabled = !pixelMode;
      oCtx.imageSmoothingEnabled = !pixelMode;
      ovCtx.imageSmoothingEnabled = !pixelMode;
    }

    function updateTransformBarUI() {
      if (!transformBar) return;
      var show = tool === "select" || !!selectionRect || !!floating || !!clipboardCanvas;
      transformBar.classList.toggle("hidden", !show);
      if (textBar) textBar.classList.toggle("hidden", tool !== "text");
      var hasSelOrFloat = !!selectionRect || !!floating;
      btnCopy.disabled = !hasSelOrFloat;
      btnCut.disabled = !hasSelOrFloat;
      btnPaste.disabled = !clipboardCanvas;
      btnFlipH.disabled = !hasSelOrFloat;
      btnFlipV.disabled = !hasSelOrFloat;
      btnRot90.disabled = !hasSelOrFloat;
      if (rotAngleInput) {
        rotAngleInput.disabled = !hasSelOrFloat;
        if (!selectDrag || selectDrag.mode !== "rotate") {
          rotAngleInput.value = String(Math.round((floating && floating.rot) || 0));
        }
      }
      btnApplyFloat.classList.toggle("hidden", !floating);
      btnCancelFloat.classList.toggle("hidden", !floating && !selectionRect);
    }

    function toLocalFloating(pt, f) {
      var cx = f.x + f.w / 2;
      var cy = f.y + f.h / 2;
      var rad = -((f.rot || 0) * Math.PI) / 180;
      var dx = pt.x - cx;
      var dy = pt.y - cy;
      return {
        x: dx * Math.cos(rad) - dy * Math.sin(rad),
        y: dx * Math.sin(rad) + dy * Math.cos(rad)
      };
    }

    function getRotateHandlePos(f) {
      var cx = f.x + f.w / 2;
      var cy = f.y + f.h / 2;
      var rad = ((f.rot || 0) * Math.PI) / 180;
      var dist = f.h / 2 + Math.max(12, Math.min(24, 18 / Math.max(0.25, zoom)));
      return {
        x: cx + Math.sin(rad) * dist,
        y: cy - Math.cos(rad) * dist
      };
    }

    function renderFloatingToCtx(targetCtx, f) {
      targetCtx.save();
      targetCtx.imageSmoothingEnabled = !pixelMode;
      var cx = f.x + f.w / 2;
      var cy = f.y + f.h / 2;
      targetCtx.translate(cx, cy);
      if (f.rot) targetCtx.rotate((f.rot * Math.PI) / 180);
      targetCtx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);
      targetCtx.drawImage(f.canvas, -f.w / 2, -f.h / 2, f.w, f.h);
      targetCtx.restore();
    }

    function renderOverlay() {
      ovCtx.clearRect(0, 0, W, H);
      if (floating) {
        renderFloatingToCtx(ovCtx, floating);
        var fcx = floating.x + floating.w / 2;
        var fcy = floating.y + floating.h / 2;
        var handleDist = Math.max(12, Math.min(24, 18 / Math.max(0.25, zoom)));
        ovCtx.save();
        ovCtx.translate(fcx, fcy);
        if (floating.rot) ovCtx.rotate((floating.rot * Math.PI) / 180);
        ovCtx.strokeStyle = "#1d6cd4";
        ovCtx.lineWidth = 1;
        ovCtx.setLineDash([4, 3]);
        ovCtx.strokeRect(-floating.w / 2, -floating.h / 2, floating.w, floating.h);
        ovCtx.setLineDash([]);
        // Rotation stem + round handle
        ovCtx.beginPath();
        ovCtx.moveTo(0, -floating.h / 2);
        ovCtx.lineTo(0, -floating.h / 2 - handleDist);
        ovCtx.strokeStyle = "#2d6ec4";
        ovCtx.lineWidth = 1.5;
        ovCtx.stroke();
        ovCtx.beginPath();
        ovCtx.arc(0, -floating.h / 2 - handleDist, 5, 0, Math.PI * 2);
        ovCtx.fillStyle = "#59c36a";
        ovCtx.strokeStyle = "#1e3a1e";
        ovCtx.fill();
        ovCtx.stroke();
        // 4 corner scale handles
        [
          [-floating.w / 2, -floating.h / 2],
          [floating.w / 2, -floating.h / 2],
          [-floating.w / 2, floating.h / 2],
          [floating.w / 2, floating.h / 2]
        ].forEach(function (pt) {
          ovCtx.fillStyle = "#ffe066";
          ovCtx.strokeStyle = "#2d1b0b";
          ovCtx.fillRect(pt[0] - 4, pt[1] - 4, 8, 8);
          ovCtx.strokeRect(pt[0] - 4, pt[1] - 4, 8, 8);
        });
        ovCtx.restore();
      } else if (lassoPoints && lassoPoints.length >= 2) {
        ovCtx.save();
        ovCtx.beginPath();
        ovCtx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
        for (var li = 1; li < lassoPoints.length; li++) ovCtx.lineTo(lassoPoints[li].x, lassoPoints[li].y);
        if (!selectDrag || selectDrag.mode !== "lasso") ovCtx.closePath();
        ovCtx.strokeStyle = "#2d1b0b";
        ovCtx.lineWidth = 1;
        ovCtx.setLineDash([4, 3]);
        ovCtx.stroke();
        ovCtx.strokeStyle = "#ffe066";
        ovCtx.lineDashOffset = 4;
        ovCtx.stroke();
        ovCtx.restore();
      } else if (selectionRect && selectionRect.w > 0 && selectionRect.h > 0) {
        ovCtx.save();
        ovCtx.strokeStyle = "#2d1b0b";
        ovCtx.lineWidth = 1;
        ovCtx.setLineDash([4, 3]);
        ovCtx.strokeRect(selectionRect.x + 0.5, selectionRect.y + 0.5, selectionRect.w, selectionRect.h);
        ovCtx.strokeStyle = "#ffe066";
        ovCtx.lineDashOffset = 4;
        ovCtx.strokeRect(selectionRect.x + 0.5, selectionRect.y + 0.5, selectionRect.w, selectionRect.h);
        ovCtx.restore();
      } else if (!playing && hoverPos && (tool === "pencil" || tool === "eraser")) {
        // Exact pixel-aligned brush preview centered right on the crosshair!
        var px = Math.floor(hoverPos.x - (brushSize - 1) / 2);
        var py = Math.floor(hoverPos.y - (brushSize - 1) / 2);
        ovCtx.save();
        ovCtx.strokeStyle = tool === "eraser" ? "#dc2626" : "rgba(45, 27, 11, 0.85)";
        ovCtx.lineWidth = Math.max(0.5, 1 / Math.max(1, (canvasStack.clientWidth || W) / W));
        ovCtx.strokeRect(px, py, brushSize, brushSize);
        ovCtx.restore();
      }
      updateTransformBarUI();
    }

    function clampPointToCanvas(pt) {
      return {
        x: Math.max(0, Math.min(W, Math.round(pt.x))),
        y: Math.max(0, Math.min(H, Math.round(pt.y)))
      };
    }

    function boundsFromLasso(pts) {
      if (!pts || !pts.length) return null;
      var minX = W, minY = H, maxX = 0, maxY = 0;
      pts.forEach(function (pt) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      });
      minX = Math.max(0, Math.min(W, Math.floor(minX)));
      minY = Math.max(0, Math.min(H, Math.floor(minY)));
      maxX = Math.max(0, Math.min(W, Math.ceil(maxX)));
      maxY = Math.max(0, Math.min(H, Math.ceil(maxY)));
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }

    function traceLassoPath(g, pts, ox, oy) {
      g.beginPath();
      g.moveTo(pts[0].x - (ox || 0), pts[0].y - (oy || 0));
      for (var i = 1; i < pts.length; i++) g.lineTo(pts[i].x - (ox || 0), pts[i].y - (oy || 0));
      g.closePath();
    }

    function normalizeRect(x0, y0, x1, y1) {
      var lx = Math.max(0, Math.min(W, Math.round(Math.min(x0, x1))));
      var ly = Math.max(0, Math.min(H, Math.round(Math.min(y0, y1))));
      var rx = Math.max(0, Math.min(W, Math.round(Math.max(x0, x1))));
      var ry = Math.max(0, Math.min(H, Math.round(Math.max(y0, y1))));
      return { x: lx, y: ly, w: rx - lx, h: ry - ly };
    }

    function hitCorner(pt, box) {
      var r = 10;
      var corners = [
        { k: "nw", x: box.x, y: box.y },
        { k: "ne", x: box.x + box.w, y: box.y },
        { k: "sw", x: box.x, y: box.y + box.h },
        { k: "se", x: box.x + box.w, y: box.y + box.h }
      ];
      for (var i = 0; i < corners.length; i++) {
        if (Math.abs(pt.x - corners[i].x) <= r && Math.abs(pt.y - corners[i].y) <= r) {
          return corners[i].k;
        }
      }
      return null;
    }

    function liftSelection() {
      if (floating) return true;
      if (!selectionRect || selectionRect.w < 2 || selectionRect.h < 2) return false;
      pushUndo();
      var r = selectionRect;
      var c = document.createElement("canvas");
      c.width = r.w;
      c.height = r.h;
      var cg = c.getContext("2d");
      var src = getActiveLayerCanvas();
      var sg = src.getContext("2d");
      if (lassoPoints && lassoPoints.length >= 3) {
        cg.save();
        traceLassoPath(cg, lassoPoints, r.x, r.y);
        cg.clip();
        cg.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        cg.restore();
        sg.save();
        sg.globalCompositeOperation = "destination-out";
        traceLassoPath(sg, lassoPoints, 0, 0);
        sg.fill();
        sg.restore();
      } else {
        cg.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        sg.clearRect(r.x, r.y, r.w, r.h);
      }
      floating = { canvas: c, x: r.x, y: r.y, w: r.w, h: r.h, flipH: false, flipV: false, rot: 0, lifted: true };
      selectionRect = null;
      lassoPoints = null;
      renderFrame();
      return true;
    }

    function snapshotCurrentToClipboard() {
      if (floating) {
        var rad = ((floating.rot || 0) * Math.PI) / 180;
        var bw = Math.max(1, Math.ceil(Math.abs(floating.w * Math.cos(rad)) + Math.abs(floating.h * Math.sin(rad))));
        var bh = Math.max(1, Math.ceil(Math.abs(floating.w * Math.sin(rad)) + Math.abs(floating.h * Math.cos(rad))));
        var fc = document.createElement("canvas");
        fc.width = bw;
        fc.height = bh;
        renderFloatingToCtx(fc.getContext("2d"), Object.assign({}, floating, { x: (bw - floating.w) / 2, y: (bh - floating.h) / 2 }));
        clipboardCanvas = fc;
        return true;
      }
      if (selectionRect && selectionRect.w >= 2 && selectionRect.h >= 2) {
        var r = selectionRect;
        var sc = document.createElement("canvas");
        sc.width = r.w;
        sc.height = r.h;
        var scg = sc.getContext("2d");
        if (lassoPoints && lassoPoints.length >= 3) {
          scg.save();
          traceLassoPath(scg, lassoPoints, r.x, r.y);
          scg.clip();
          scg.drawImage(getActiveLayerCanvas(), r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
          scg.restore();
        } else {
          scg.drawImage(getActiveLayerCanvas(), r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        }
        clipboardCanvas = sc;
        return true;
      }
      return false;
    }

    function applyFloating() {
      if (!floating) return;
      if (!floating.lifted) pushUndo();
      renderFloatingToCtx(getActiveLayerCanvas().getContext("2d"), floating);
      floating = null;
      selectionRect = null;
      lassoPoints = null;
      isDirty = true;
      renderFrame();
      captureTimelapseStep();
    }

    function cancelFloating() {
      if (floating) {
        if (floating.lifted && undoStack.length > 0) {
          var last = undoStack.pop();
          if (last && frames[last.frame] && last.canvas.width === W && last.canvas.height === H) {
            var tc = frames[last.frame].layers[last.layer].getContext("2d");
            tc.clearRect(0, 0, W, H);
            tc.drawImage(last.canvas, 0, 0);
          }
          updateUndoRedoUI();
        }
        floating = null;
      }
      selectionRect = null;
      lassoPoints = null;
      renderFrame();
    }

    function setActiveTool(t) {
      if ((tool === "select" || tool === "text") && t !== tool) applyFloating();
      if (t === "pencil" || t === "bucket") lastDrawTool = t;
      tool = t;
      mainCanvas.classList.toggle("is-panning", tool === "pan");
      Object.keys(toolBtns).forEach(function (k) {
        toolBtns[k].classList.toggle("active", k === t);
      });
      updateTransformBarUI();
    }

    function drawPixelDot(g, x, y, size, fill, isErase) {
      var px = Math.floor(x - (size - 1) / 2);
      var py = Math.floor(y - (size - 1) / 2);
      if (isErase) {
        g.clearRect(px, py, size, size);
      } else {
        g.fillStyle = fill;
        g.fillRect(px, py, size, size);
      }
    }

    function drawPixelLine(g, x0, y0, x1, y1, size, fill, isErase) {
      // Integer Bresenham line algorithm aligned strictly to crosshair center!
      var ix0 = Math.floor(x0 - (size - 1) / 2);
      var iy0 = Math.floor(y0 - (size - 1) / 2);
      var ix1 = Math.floor(x1 - (size - 1) / 2);
      var iy1 = Math.floor(y1 - (size - 1) / 2);
      var dx = Math.abs(ix1 - ix0);
      var dy = Math.abs(iy1 - iy0);
      var sx = ix0 < ix1 ? 1 : -1;
      var sy = iy0 < iy1 ? 1 : -1;
      var err = dx - dy;
      if (!isErase) g.fillStyle = fill;
      while (true) {
        if (isErase) g.clearRect(ix0, iy0, size, size);
        else g.fillRect(ix0, iy0, size, size);
        if (ix0 === ix1 && iy0 === iy1) break;
        var e2 = 2 * err;
        if (e2 > -dy) { err -= dy; ix0 += sx; }
        if (e2 < dx) { err += dx; iy0 += sy; }
      }
    }

    function hexToRgb(hex) {
      var clean = String(hex || "#000000").replace("#", "");
      if (clean.length === 3) {
        clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
      }
      var num = parseInt(clean, 16) || 0;
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }

    function floodFill(canvas, startX, startY, hexColor, tol) {
      var sx = Math.max(0, Math.min(W - 1, Math.floor(startX)));
      var sy = Math.max(0, Math.min(H - 1, Math.floor(startY)));
      var g = canvas.getContext("2d");
      var img = g.getImageData(0, 0, W, H);
      var data = img.data;
      var rgb = hexToRgb(hexColor);
      var fr = rgb[0], fg = rgb[1], fb = rgb[2], fa = 255;

      var startOff = (sy * W + sx) * 4;
      var tr = data[startOff], tg = data[startOff + 1], tb = data[startOff + 2], ta = data[startOff + 3];

      if (
        Math.abs(tr - fr) <= 2 &&
        Math.abs(tg - fg) <= 2 &&
        Math.abs(tb - fb) <= 2 &&
        ta === fa
      ) {
        return false;
      }

      var visited = new Uint8Array(W * H);
      var stack = [sy * W + sx];
      visited[sy * W + sx] = 1;

      while (stack.length > 0) {
        var idx = stack.pop();
        var o = idx * 4;
        data[o] = fr;
        data[o + 1] = fg;
        data[o + 2] = fb;
        data[o + 3] = fa;

        var x = idx % W;
        var y = (idx - x) / W;

        var neighbors = [];
        if (x > 0) neighbors.push(idx - 1);
        if (x < W - 1) neighbors.push(idx + 1);
        if (y > 0) neighbors.push(idx - W);
        if (y < H - 1) neighbors.push(idx + W);

        for (var i = 0; i < neighbors.length; i++) {
          var n = neighbors[i];
          if (visited[n]) continue;
          var no = n * 4;
          if (
            Math.abs(data[no] - tr) <= tol &&
            Math.abs(data[no + 1] - tg) <= tol &&
            Math.abs(data[no + 2] - tb) <= tol &&
            Math.abs(data[no + 3] - ta) <= tol
          ) {
            visited[n] = 1;
            stack.push(n);
          }
        }
      }

      g.putImageData(img, 0, 0);
      return true;
    }

    function renderFrame() {
      ctx.imageSmoothingEnabled = !pixelMode;
      oCtx.imageSmoothingEnabled = !pixelMode;
      if (canvasStack) canvasStack.classList.toggle("is-transparent-bg", bgTransparent);
      compositeFrame(frames[activeFrame], ctx);
      if (playing) {
        renderFrameStrip(false);
        return;
      }
      oCtx.clearRect(0, 0, W, H);
      if (onionSkin && activeFrame > 0) {
        compositeFrame(frames[activeFrame - 1], oCtx);
      }
      renderFrameStrip(false);
      updateLayerButtons();
      renderOverlay();
    }

    function updateUndoRedoUI() {
      if (btnUndo) btnUndo.disabled = undoStack.length === 0;
      if (btnRedo) btnRedo.disabled = redoStack.length === 0;
    }

    function pushUndo() {
      var snap = createBlankLayer();
      snap.getContext("2d").drawImage(getActiveLayerCanvas(), 0, 0);
      undoStack.push({ frame: activeFrame, layer: activeLayer, canvas: snap });
      if (undoStack.length > 24) undoStack.shift();
      redoStack = [];
      isDirty = true;
      updateUndoRedoUI();
    }

    function rgbToHex(r, g, b) {
      return "#" + [r, g, b].map(function (n) { return Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0"); }).join("");
    }

    function syncPickedColorUI(hex) {
      color = hex;
      if (customColorInput) customColorInput.value = hex;
      swatchBtns.forEach(function (sb) {
        sb.classList.toggle("active", (sb.title || "").toLowerCase() === hex.toLowerCase());
      });
    }

    function beginSelectDrag(e) {
      var p = getPos(e);
      if (floating) {
        var rHandle = getRotateHandlePos(floating);
        if (Math.hypot(p.x - rHandle.x, p.y - rHandle.y) <= Math.max(12, 12 / Math.max(0.25, zoom))) {
          selectDrag = { mode: "rotate", cx: floating.x + floating.w / 2, cy: floating.y + floating.h / 2 };
          window.addEventListener("pointermove", onSelectWinMove);
          window.addEventListener("pointerup", onSelectWinUp);
          return;
        }
        var localPt = toLocalFloating(p, floating);
        var localBox = { x: -floating.w / 2, y: -floating.h / 2, w: floating.w, h: floating.h };
        var corner = hitCorner(localPt, localBox);
        if (corner) {
          selectDrag = { mode: "scale", corner: corner, startX: p.x, startY: p.y, orig: Object.assign({}, floating) };
          window.addEventListener("pointermove", onSelectWinMove);
          window.addEventListener("pointerup", onSelectWinUp);
          return;
        }
        if (localPt.x >= -floating.w / 2 && localPt.x <= floating.w / 2 && localPt.y >= -floating.h / 2 && localPt.y <= floating.h / 2) {
          selectDrag = { mode: "move", startX: p.x, startY: p.y, origX: floating.x, origY: floating.y };
          window.addEventListener("pointermove", onSelectWinMove);
          window.addEventListener("pointerup", onSelectWinUp);
          return;
        }
        applyFloating();
      } else if (
        selectionRect &&
        p.x >= selectionRect.x && p.x <= selectionRect.x + selectionRect.w &&
        p.y >= selectionRect.y && p.y <= selectionRect.y + selectionRect.h
      ) {
        if (liftSelection()) {
          selectDrag = { mode: "move", startX: p.x, startY: p.y, origX: floating.x, origY: floating.y };
          window.addEventListener("pointermove", onSelectWinMove);
          window.addEventListener("pointerup", onSelectWinUp);
        }
        return;
      }

      if (selectShape === "lasso") {
        var cp = clampPointToCanvas(p);
        lassoPoints = [cp];
        selectionRect = boundsFromLasso(lassoPoints);
        selectDrag = { mode: "lasso", startX: p.x, startY: p.y };
      } else {
        lassoPoints = null;
        selectionRect = normalizeRect(p.x, p.y, p.x, p.y);
        selectDrag = { mode: "marquee", startX: p.x, startY: p.y };
      }
      window.addEventListener("pointermove", onSelectWinMove);
      window.addEventListener("pointerup", onSelectWinUp);
      renderOverlay();
    }

    function onSelectWinMove(e) {
      if (!selectDrag) return;
      var p = getPos(e);
      if (selectDrag.mode === "marquee") {
        selectionRect = normalizeRect(selectDrag.startX, selectDrag.startY, p.x, p.y);
        renderOverlay();
      } else if (selectDrag.mode === "lasso") {
        var cp = clampPointToCanvas(p);
        var last = lassoPoints && lassoPoints[lassoPoints.length - 1];
        if (!last || Math.hypot(cp.x - last.x, cp.y - last.y) >= 2) {
          lassoPoints.push(cp);
          selectionRect = boundsFromLasso(lassoPoints);
          renderOverlay();
        }
      } else if (selectDrag.mode === "rotate" && floating) {
        var deg = Math.round((Math.atan2(p.y - selectDrag.cy, p.x - selectDrag.cx) * 180) / Math.PI + 90);
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        if (deg > 180) deg -= 360;
        if (deg < -180) deg += 360;
        floating.rot = deg;
        if (rotAngleInput) rotAngleInput.value = String(deg);
        renderOverlay();
      } else if (selectDrag.mode === "move" && floating) {
        floating.x = Math.round(selectDrag.origX + (p.x - selectDrag.startX));
        floating.y = Math.round(selectDrag.origY + (p.y - selectDrag.startY));
        renderOverlay();
      } else if (selectDrag.mode === "scale" && floating) {
        var o = selectDrag.orig;
        var dx = p.x - selectDrag.startX;
        var dy = p.y - selectDrag.startY;
        var nx = o.x, ny = o.y, nw = o.w, nh = o.h;
        var isE = selectDrag.corner.indexOf("e") !== -1;
        var isW = selectDrag.corner.indexOf("w") !== -1;
        var isS = selectDrag.corner.indexOf("s") !== -1;
        var isN = selectDrag.corner.indexOf("n") !== -1;
        if (isE) nw = Math.max(8, Math.round(o.w + dx));
        if (isS) nh = Math.max(8, Math.round(o.h + dy));
        if (isW) nw = Math.max(8, Math.round(o.w - dx));
        if (isN) nh = Math.max(8, Math.round(o.h - dy));
        if (lockAspect) {
          var ratio = o.w / Math.max(1, o.h);
          if (Math.abs(nw - o.w) >= Math.abs(nh - o.h)) {
            nh = Math.max(8, Math.round(nw / ratio));
          } else {
            nw = Math.max(8, Math.round(nh * ratio));
          }
        }
        if (isW) nx = Math.round(o.x + (o.w - nw));
        if (isN) ny = Math.round(o.y + (o.h - nh));
        floating.x = nx; floating.y = ny; floating.w = nw; floating.h = nh;
        renderOverlay();
      }
    }

    function onSelectWinUp() {
      window.removeEventListener("pointermove", onSelectWinMove);
      window.removeEventListener("pointerup", onSelectWinUp);
      endDraw();
    }

    function getPos(e) {
      var rect = mainCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * W,
        y: ((e.clientY - rect.top) / rect.height) * H
      };
    }

    // Block iPad Safari/WebKit long-press text-selection loupe & callout while drawing
    mainCanvas.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
    mainCanvas.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
    mainCanvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    mainCanvas.addEventListener("pointerdown", function (e) {
      if (playing) return;
      e.preventDefault();
      mainCanvas.setPointerCapture(e.pointerId);
      if (tool === "pan") {
        panDrag = {
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: stageWrap.scrollLeft,
          scrollTop: stageWrap.scrollTop
        };
        return;
      }
      var p = getPos(e);

      if (tool === "text") {
        if (floating) {
          var tCorner = hitCorner(p, floating);
          if (tCorner) {
            selectDrag = { mode: "scale", corner: tCorner, startX: p.x, startY: p.y, orig: Object.assign({}, floating) };
            return;
          }
          if (p.x >= floating.x && p.x <= floating.x + floating.w && p.y >= floating.y && p.y <= floating.y + floating.h) {
            selectDrag = { mode: "move", startX: p.x, startY: p.y, origX: floating.x, origY: floating.y };
            return;
          }
          applyFloating();
        }
        var txt = textInput ? textInput.value.trim() : "";
        if (!txt) {
          window.Ultima.OS.toast("Type your text in the Text bar first!");
          if (textInput) textInput.focus();
          return;
        }
        var tc = renderTextToCanvas(txt);
        floating = {
          canvas: tc,
          x: Math.max(0, Math.min(W - tc.width, Math.round(p.x - tc.width / 2))),
          y: Math.max(0, Math.min(H - tc.height, Math.round(p.y - tc.height / 2))),
          w: tc.width,
          h: tc.height,
          flipH: false,
          flipV: false,
          rot: 0,
          lifted: false
        };
        renderOverlay();
        window.Ultima.Sound.open();
        return;
      }

      if (tool === "picker") {
        var sxp = Math.max(0, Math.min(W - 1, Math.floor(p.x)));
        var syp = Math.max(0, Math.min(H - 1, Math.floor(p.y)));
        var pxd = ctx.getImageData(sxp, syp, 1, 1).data;
        var pickedHex = pxd[3] < 16 ? "#ffffff" : rgbToHex(pxd[0], pxd[1], pxd[2]);
        syncPickedColorUI(pickedHex);
        window.Ultima.Sound.click();
        window.Ultima.OS.toast("Picked " + pickedHex);
        setActiveTool(lastDrawTool || "pencil");
        return;
      }

      if (tool === "select") {
        beginSelectDrag(e);
        return;
      }

      var fc = getActiveLayerCanvas();
      if (tool === "bucket") {
        var fg = fc.getContext("2d");
        var sx = Math.max(0, Math.min(W - 1, Math.floor(p.x)));
        var sy = Math.max(0, Math.min(H - 1, Math.floor(p.y)));
        var px = fg.getImageData(sx, sy, 1, 1).data;
        var rgb = hexToRgb(color);
        if (
          Math.abs(px[0] - rgb[0]) <= 2 &&
          Math.abs(px[1] - rgb[1]) <= 2 &&
          Math.abs(px[2] - rgb[2]) <= 2 &&
          px[3] === 255
        ) {
          return;
        }
        pushUndo();
        var changed = floodFill(fc, p.x, p.y, color, pixelMode ? 8 : 34);
        if (changed) {
          renderFrame();
          captureTimelapseStep();
          window.Ultima.Sound.click();
        } else {
          undoStack.pop();
        }
        return;
      }
      if (timelapseOn && timelapseSteps.length === 0) captureTimelapseStep();
      pushUndo();
      drawing = true;
      lastX = p.x;
      lastY = p.y;
      var g = fc.getContext("2d");
      var isErase = tool === "eraser";
      if (pixelMode) {
        drawPixelDot(g, p.x, p.y, brushSize, color, isErase);
      } else {
        g.save();
        if (isErase) g.globalCompositeOperation = "destination-out";
        g.fillStyle = color;
        g.beginPath();
        g.arc(p.x, p.y, brushSize / 2, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      renderFrame();
    });

    mainCanvas.addEventListener("pointermove", function (e) {
      if (playing) return;
      if (tool === "pan" && panDrag) {
        stageWrap.scrollLeft = panDrag.scrollLeft - (e.clientX - panDrag.startX);
        stageWrap.scrollTop = panDrag.scrollTop - (e.clientY - panDrag.startY);
        return;
      }
      var p = getPos(e);
      hoverPos = p;
      if ((tool === "select" || tool === "text") && selectDrag) {
        onSelectWinMove(e);
        return;
      }
      if (!drawing) {
        if (tool === "pencil" || tool === "eraser") renderOverlay();
        return;
      }
      var g = getActiveLayerCanvas().getContext("2d");
      var isErase = tool === "eraser";
      if (pixelMode) {
        drawPixelLine(g, lastX, lastY, p.x, p.y, brushSize, color, isErase);
      } else {
        g.save();
        if (isErase) g.globalCompositeOperation = "destination-out";
        g.strokeStyle = color;
        g.lineWidth = brushSize;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        g.moveTo(lastX, lastY);
        g.lineTo(p.x, p.y);
        g.stroke();
        g.restore();
      }
      lastX = p.x;
      lastY = p.y;
      renderFrame();
    });

    mainCanvas.addEventListener("pointerleave", function () {
      hoverPos = null;
      if (!drawing && !floating && !selectionRect) renderOverlay();
    });

    function endDraw() {
      var didDraw = drawing;
      drawing = false;
      panDrag = null;
      if (didDraw) captureTimelapseStep();
      if (selectDrag) {
        if (selectDrag.mode === "lasso") {
          if (!lassoPoints || lassoPoints.length < 3) {
            lassoPoints = null;
            selectionRect = null;
          } else {
            selectionRect = boundsFromLasso(lassoPoints);
            if (!selectionRect || selectionRect.w < 2 || selectionRect.h < 2) {
              lassoPoints = null;
              selectionRect = null;
            }
          }
        } else if (selectDrag.mode === "marquee" && selectionRect && (selectionRect.w < 2 || selectionRect.h < 2)) {
          selectionRect = null;
        }
        selectDrag = null;
        window.removeEventListener("pointermove", onSelectWinMove);
        window.removeEventListener("pointerup", onSelectWinUp);
        renderOverlay();
      }
    }
    mainCanvas.addEventListener("pointerup", endDraw);
    mainCanvas.addEventListener("pointercancel", endDraw);

    var toolBtns = {};
    ["pencil", "eraser", "bucket", "picker", "text", "select", "pan"].forEach(function (t) {
      var label =
        t === "pencil" ? "&#9998; Draw" :
        t === "eraser" ? "&#9003; Erase" :
        t === "bucket" ? "&#128167; Bucket" :
        t === "picker" ? "&#128396; Pick" :
        t === "text" ? "T Text" :
        t === "select" ? "&#9634; Select" :
        "&#9995; Pan";
      var tip =
        t === "bucket" ? "Flood-fill enclosed area" :
        t === "picker" ? "Color Picker — tap canvas to sample any color" :
        t === "text" ? "Stamp crisp text onto the active layer" :
        t === "select" ? "Select area (Rect or Lasso) — can start outside canvas!" :
        t === "pan" ? "Drag to scroll around zoomed canvas without drawing" : "";
      toolBtns[t] = el("button", {
        type: "button",
        class: "ui-btn" + (t === tool ? " active" : ""),
        html: label,
        title: tip,
        onClick: function () {
          setActiveTool(t);
          window.Ultima.Sound.click();
        }
      });
    });

    var btnCopy = el("button", {
      type: "button", class: "ui-btn", text: "Copy",
      onClick: function () {
        if (snapshotCurrentToClipboard()) {
          updateTransformBarUI();
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Selection copied! Switch frame/layer & click Paste.");
        }
      }
    });
    var btnCut = el("button", {
      type: "button", class: "ui-btn", text: "Cut",
      onClick: function () {
        if (!snapshotCurrentToClipboard()) return;
        if (floating) {
          floating = null;
        } else if (selectionRect) {
          pushUndo();
          var sgCut = getActiveLayerCanvas().getContext("2d");
          if (lassoPoints && lassoPoints.length >= 3) {
            sgCut.save();
            sgCut.globalCompositeOperation = "destination-out";
            traceLassoPath(sgCut, lassoPoints, 0, 0);
            sgCut.fill();
            sgCut.restore();
          } else {
            sgCut.clearRect(selectionRect.x, selectionRect.y, selectionRect.w, selectionRect.h);
          }
          selectionRect = null;
          lassoPoints = null;
        }
        renderFrame();
        window.Ultima.Sound.close();
        window.Ultima.OS.toast("Cut selection to clipboard!");
      }
    });
    var btnPaste = el("button", {
      type: "button", class: "ui-btn ui-btn-primary", text: "Paste",
      onClick: function () {
        if (!clipboardCanvas) return;
        applyFloating();
        setActiveTool("select");
        var pw = clipboardCanvas.width, ph = clipboardCanvas.height;
        floating = {
          canvas: clipboardCanvas,
          x: Math.floor((W - pw) / 2),
          y: Math.floor((H - ph) / 2),
          w: pw,
          h: ph,
          flipH: false,
          flipV: false,
          rot: 0,
          lifted: false
        };
        renderOverlay();
        window.Ultima.Sound.open();
      }
    });
    var btnFlipH = el("button", {
      type: "button", class: "ui-btn", text: "Flip H",
      onClick: function () {
        if (!floating && !liftSelection()) return;
        floating.flipH = !floating.flipH;
        renderOverlay();
        window.Ultima.Sound.click();
      }
    });
    var btnFlipV = el("button", {
      type: "button", class: "ui-btn", text: "Flip V",
      onClick: function () {
        if (!floating && !liftSelection()) return;
        floating.flipV = !floating.flipV;
        renderOverlay();
        window.Ultima.Sound.click();
      }
    });
    var btnRot90 = el("button", {
      type: "button", class: "ui-btn", html: "Rot 90&deg;",
      onClick: function () {
        if (!floating && !liftSelection()) return;
        floating.rot = (((floating.rot || 0) + 90 + 180) % 360) - 180;
        if (rotAngleInput) rotAngleInput.value = String(Math.round(floating.rot));
        renderOverlay();
        window.Ultima.Sound.click();
      }
    });
    var rotAngleInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "-360",
      max: "360",
      value: "0",
      title: "Custom rotation angle in degrees",
      style: "width:54px;",
      onChange: function () {
        if (!floating && !liftSelection()) return;
        floating.rot = Number(rotAngleInput.value) || 0;
        renderOverlay();
      },
      onInput: function () {
        if (!floating) return;
        floating.rot = Number(rotAngleInput.value) || 0;
        renderOverlay();
      }
    });
    var btnApplyFloat = el("button", {
      type: "button", class: "ui-btn ui-btn-primary hidden", html: "&#10003; Apply",
      onClick: function () { applyFloating(); window.Ultima.Sound.save(); }
    });
    var btnCancelFloat = el("button", {
      type: "button", class: "ui-btn hidden", html: "&#10005; Cancel",
      onClick: function () { cancelFloating(); window.Ultima.Sound.close(); }
    });

    var textBold = true;
    var textOutline = false;
    var textInput = el("input", {
      type: "text",
      class: "ui-input",
      placeholder: "Type comic text...",
      value: "Hello!",
      style: "width:150px;flex:1;min-width:110px;"
    });
    var textFontSelect = el("select", { class: "ui-select", title: "Font style" }, [
      el("option", { value: "Comic Sans MS, Trebuchet MS, sans-serif", text: "Comic", selected: "selected" }),
      el("option", { value: "Tahoma, sans-serif", text: "Sans" }),
      el("option", { value: "Courier New, monospace", text: "Pixel/Mono" }),
      el("option", { value: "Georgia, serif", text: "Serif" })
    ]);
    var textSizeSelect = el("select", { class: "ui-select", title: "Text size" }, [
      el("option", { value: "10", text: "10px" }),
      el("option", { value: "14", text: "14px" }),
      el("option", { value: "18", text: "18px", selected: "selected" }),
      el("option", { value: "24", text: "24px" }),
      el("option", { value: "32", text: "32px" }),
      el("option", { value: "44", text: "44px" })
    ]);
    var btnTextBold = el("button", {
      type: "button", class: "ui-btn active", html: "<b>B</b>", title: "Bold",
      onClick: function () { textBold = !textBold; btnTextBold.classList.toggle("active", textBold); }
    });
    var btnTextOutline = el("button", {
      type: "button", class: "ui-btn", text: "Outline", title: "Add crisp outline for comics & speech bubbles",
      onClick: function () { textOutline = !textOutline; btnTextOutline.classList.toggle("active", textOutline); }
    });
    var textBar = el("div", { class: "paint-text-bar hidden" }, [
      el("span", { text: "Text:", style: "font-weight:800;color:#5c3818;" }),
      textInput,
      textFontSelect,
      textSizeSelect,
      btnTextBold,
      btnTextOutline,
      el("span", { text: "Tap canvas to place, drag to position, ✓ Apply to stamp", style: "font-size:10px;color:var(--text-muted);" })
    ]);

    function renderTextToCanvas(str) {
      var fontSize = Number(textSizeSelect.value) || 18;
      var fontSpec = (textBold ? "bold " : "") + fontSize + "px " + (textFontSelect.value || "Tahoma, sans-serif");
      var lines = String(str || "").split("\n");
      var lineH = Math.ceil(fontSize * 1.25);
      var pad = textOutline ? Math.max(4, Math.ceil(fontSize * 0.18)) : 3;
      var mCanvas = document.createElement("canvas");
      var mCtx = mCanvas.getContext("2d");
      mCtx.font = fontSpec;
      var maxW = 10;
      lines.forEach(function (ln) {
        maxW = Math.max(maxW, Math.ceil(mCtx.measureText(ln).width));
      });
      var cw = Math.max(12, maxW + pad * 2);
      var ch = Math.max(12, lines.length * lineH + pad * 2);
      var tc = document.createElement("canvas");
      tc.width = cw;
      tc.height = ch;
      var g = tc.getContext("2d");
      g.imageSmoothingEnabled = !pixelMode;
      g.font = fontSpec;
      g.textAlign = "center";
      g.textBaseline = "middle";
      var rgb = hexToRgb(color);
      var luma = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
      lines.forEach(function (ln, idx) {
        var ly = pad + lineH * idx + lineH / 2;
        if (textOutline) {
          g.strokeStyle = luma < 128 ? "#ffffff" : "#000000";
          g.lineWidth = Math.max(2, Math.round(fontSize * 0.16));
          g.lineJoin = "round";
          g.strokeText(ln, cw / 2, ly);
        }
        g.fillStyle = color;
        g.fillText(ln, cw / 2, ly);
      });
      return tc;
    }

    var btnSelRect = el("button", {
      type: "button", class: "ui-btn active", html: "&#9645; Rect", title: "Rectangle selection",
      onClick: function () {
        selectShape = "rect";
        btnSelRect.classList.add("active");
        btnSelLasso.classList.remove("active");
        window.Ultima.Sound.click();
      }
    });
    var btnSelLasso = el("button", {
      type: "button", class: "ui-btn", html: "&#12336; Lasso", title: "Freehand lasso selection",
      onClick: function () {
        selectShape = "lasso";
        btnSelLasso.classList.add("active");
        btnSelRect.classList.remove("active");
        window.Ultima.Sound.click();
      }
    });
    var btnSelectAll = el("button", {
      type: "button", class: "ui-btn", text: "All", title: "Select entire canvas",
      onClick: function () {
        applyFloating();
        setActiveTool("select");
        lassoPoints = null;
        selectionRect = { x: 0, y: 0, w: W, h: H };
        renderOverlay();
        window.Ultima.Sound.click();
      }
    });
    var btnLockAspect = el("button", {
      type: "button", class: "ui-btn", html: "&#128275; Aspect", title: "Lock/unlock resize aspect ratio",
      onClick: function () {
        lockAspect = !lockAspect;
        btnLockAspect.classList.toggle("active", lockAspect);
        btnLockAspect.innerHTML = lockAspect ? "&#128274; Aspect" : "&#128275; Aspect";
        window.Ultima.Sound.click();
      }
    });

    var transformBar = el("div", { class: "paint-transform-bar hidden" }, [
      el("span", { text: "Select:", style: "font-weight:800;color:#5c3818;" }),
      btnSelRect, btnSelLasso, btnSelectAll, btnLockAspect,
      btnCopy, btnCut, btnPaste, btnFlipH, btnFlipV, btnRot90,
      el("span", { text: "Rot°:", style: "font-weight:700;font-size:11px;" }),
      rotAngleInput,
      btnApplyFloat, btnCancelFloat
    ]);

    var widthInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "16",
      max: "3000",
      value: String(W),
      style: "width:66px;"
    });
    var heightInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "16",
      max: "3000",
      value: String(H),
      style: "width:66px;"
    });

    var btnCanvasSize = el("button", {
      type: "button",
      class: "ui-btn",
      title: "Change canvas size",
      html: W + "&times;" + H + " &#9662;",
      onClick: function () {
        sizeBar.classList.toggle("hidden");
        window.Ultima.Sound.click();
      }
    });

    var sizeBar = el("div", { class: "paint-size-bar hidden" });
    var gridCanvas = el("canvas", { class: "paint-grid-canvas hidden" });
    var canvasStack = el("div", { class: "paint-canvas-stack" }, [mainCanvas, onionCanvas, gridCanvas, overlayCanvas]);
    var stageWrap = el("div", { class: "paint-stage-wrap" }, [canvasStack]);

    // Allow starting a selection drag in the empty margin outside the canvas (clamped to canvas edges!)
    stageWrap.addEventListener("pointerdown", function (e) {
      if (playing || tool !== "select" || e.target === mainCanvas) return;
      e.preventDefault();
      beginSelectDrag(e);
    });

    function updateGridOverlay(dispW, dispH) {
      if (!gridCanvas) return;
      gridCanvas.classList.toggle("hidden", !showGrid);
      if (!showGrid) return;
      var wPx = Math.max(1, Math.round(dispW || mainCanvas.clientWidth || W));
      var hPx = Math.max(1, Math.round(dispH || mainCanvas.clientHeight || H));
      gridCanvas.width = wPx;
      gridCanvas.height = hPx;
      var gg = gridCanvas.getContext("2d");
      gg.clearRect(0, 0, wPx, hPx);
      var pxW = wPx / W;
      var step = pxW >= 5 ? 1 : (pxW >= 2.5 ? 4 : (pxW >= 1 ? 8 : 32));
      gg.strokeStyle = step === 1 ? "rgba(45, 27, 11, 0.25)" : "rgba(45, 27, 11, 0.34)";
      gg.lineWidth = 1;
      gg.beginPath();
      for (var x = step; x < W; x += step) {
        var gx = Math.floor((x / W) * wPx) + 0.5;
        gg.moveTo(gx, 0);
        gg.lineTo(gx, hPx);
      }
      for (var y = step; y < H; y += step) {
        var gy = Math.floor((y / H) * hPx) + 0.5;
        gg.moveTo(0, gy);
        gg.lineTo(wPx, gy);
      }
      gg.stroke();
    }

    function fitCanvasToStage() {
      var availW = Math.max(64, stageWrap.clientWidth - 20);
      var availH = Math.max(64, stageWrap.clientHeight - 20);
      var baseScale = Math.min(availW / W, availH / H);
      var scale = baseScale * zoom;
      var dispW = Math.max(1, Math.floor(W * scale));
      var dispH = Math.max(1, Math.floor(H * scale));
      canvasStack.style.width = dispW + "px";
      canvasStack.style.height = dispH + "px";
      if (btnZoomReset) btnZoomReset.textContent = Math.round(zoom * 100) + "%";
      updateGridOverlay(dispW, dispH);
    }

    function stepZoom(delta) {
      var idx = ZOOM_STEPS.indexOf(zoom);
      if (idx === -1) idx = 2;
      idx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + delta));
      zoom = ZOOM_STEPS[idx];
      fitCanvasToStage();
      window.Ultima.Sound.click();
    }

    function serializeSunPaintProject() {
      return JSON.stringify({
        format: "sunpaint",
        version: 2,
        width: W,
        height: H,
        fps: fps,
        bgTransparent: bgTransparent,
        layerVisible: layerVisible.slice(),
        audio: animAudio ? { name: animAudio.name, dataUrl: animAudio.dataUrl } : null,
        frames: frames.map(function (f) {
          return {
            layers: f.layers.map(function (l) { return l.toDataURL("image/png"); })
          };
        })
      });
    }

    function loadDataUrlImage(dataUrl) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error("Could not load image data.")); };
        img.src = dataUrl;
      });
    }

    function loadSunPaintProject(jsonStr) {
      var data;
      try { data = JSON.parse(jsonStr); } catch (e) {
        window.Ultima.OS.toast("Invalid .sunpaint file.");
        return Promise.resolve(false);
      }
      if (!data || !Array.isArray(data.frames) || !data.frames.length) {
        window.Ultima.OS.toast("Invalid .sunpaint project structure.");
        return Promise.resolve(false);
      }
      stopPlay();
      var nw = Math.max(16, Math.min(3000, Math.round(Number(data.width) || 256)));
      var nh = Math.max(16, Math.min(3000, Math.round(Number(data.height) || 192)));
      W = nw; H = nh;
      mainCanvas.width = W; mainCanvas.height = H;
      onionCanvas.width = W; onionCanvas.height = H;
      overlayCanvas.width = W; overlayCanvas.height = H;
      floating = null; selectionRect = null;
      fps = Number(data.fps) || 6;
      fpsSelect.value = String(fps);
      bgTransparent = !!data.bgTransparent;
      layerVisible = Array.isArray(data.layerVisible) && data.layerVisible.length === 3
        ? data.layerVisible.map(Boolean)
        : [true, true, true];
      animAudio = data.audio && data.audio.dataUrl ? { name: data.audio.name || "Track", dataUrl: data.audio.dataUrl } : null;
      updateAudioUI();

      var loadAll = data.frames.slice(0, MAX_FRAMES).map(function (fr) {
        var layerUrls = Array.isArray(fr.layers) ? fr.layers : [];
        var layerPromises = [0, 1, 2].map(function (li) {
          var c = createBlankLayer();
          var url = layerUrls[li];
          if (!url) return Promise.resolve(c);
          return loadDataUrlImage(url).then(function (img) {
            c.getContext("2d").drawImage(img, 0, 0, W, H);
            return c;
          }).catch(function () { return c; });
        });
        return Promise.all(layerPromises).then(function (layers) { return { layers: layers }; });
      });

      return Promise.all(loadAll).then(function (newFrames) {
        frames = newFrames;
        activeFrame = 0;
        activeLayer = 0;
        undoStack = [];
        redoStack = [];
        updateUndoRedoUI();
        btnCanvasSize.innerHTML = W + "&times;" + H + " &#9662;";
        widthInput.value = String(W);
        heightInput.value = String(H);
        updateSmoothingClasses();
        fitCanvasToStage();
        renderFrameStrip(true);
        renderFrame();
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Loaded .sunpaint project (" + frames.length + " frame(s), 3 layers)!");
        return true;
      });
    }

    function importImageOntoActiveLayer(dataUrl, label) {
      return loadDataUrlImage(dataUrl).then(function (img) {
        pushUndo();
        var g = getActiveLayerCanvas().getContext("2d");
        g.save();
        g.imageSmoothingEnabled = !pixelMode;
        var scale = Math.min(1, W / img.width, H / img.height);
        var dw = Math.round(img.width * scale);
        var dh = Math.round(img.height * scale);
        var dx = Math.floor((W - dw) / 2);
        var dy = Math.floor((H - dh) / 2);
        g.drawImage(img, dx, dy, dw, dh);
        g.restore();
        renderFrame();
        captureTimelapseStep();
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Imported " + (label || "image") + " onto L" + (activeLayer + 1) + "!");
      }).catch(function (err) {
        window.Ultima.OS.toast(err.message);
      });
    }

    function resizeCanvas(newW, newH) {
      stopPlay();
      applyFloating();
      var cw = Math.max(16, Math.min(3000, Math.round(Number(newW) || W)));
      var ch = Math.max(16, Math.min(3000, Math.round(Number(newH) || H)));
      if (cw === W && ch === H) {
        sizeBar.classList.add("hidden");
        return;
      }
      var oldW = W, oldH = H;
      W = cw;
      H = ch;
      mainCanvas.width = W;
      mainCanvas.height = H;
      onionCanvas.width = W;
      onionCanvas.height = H;
      overlayCanvas.width = W;
      overlayCanvas.height = H;
      selectionRect = null;
      frames = frames.map(function (oldFrame) {
        return {
          layers: oldFrame.layers.map(function (oldLayer) {
            var c = createBlankLayer();
            var g = c.getContext("2d");
            var dx = Math.floor((W - oldW) / 2);
            var dy = Math.floor((H - oldH) / 2);
            g.drawImage(oldLayer, dx, dy);
            return c;
          })
        };
      });
      undoStack = [];
      redoStack = [];
      updateUndoRedoUI();
      btnCanvasSize.innerHTML = W + "&times;" + H + " &#9662;";
      widthInput.value = String(W);
      heightInput.value = String(H);
      updateSmoothingClasses();
      fitCanvasToStage();
      renderFrame();
      sizeBar.classList.add("hidden");
      window.Ultima.Sound.save();
      window.Ultima.OS.toast("Canvas size set to " + W + "×" + H + "!");
    }

    SIZE_PRESETS.forEach(function (preset) {
      sizeBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        text: preset.label,
        onClick: function () { resizeCanvas(preset.w, preset.h); }
      }));
    });
    sizeBar.appendChild(el("div", { class: "paint-size-custom" }, [
      el("span", { text: "Custom:", style: "font-weight:700;" }),
      el("span", { text: "W:", style: "font-weight:700;" }),
      widthInput,
      el("span", { text: "×" }),
      el("span", { text: "H:", style: "font-weight:700;" }),
      heightInput,
      el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        text: "Apply",
        onClick: function () { resizeCanvas(widthInput.value, heightInput.value); }
      }),
      el("button", {
        type: "button",
        class: "ui-btn",
        text: "Close",
        onClick: function () { sizeBar.classList.add("hidden"); }
      })
    ]));

    var btnPixelMode = el("button", {
      type: "button",
      class: "ui-btn active",
      title: "Toggle between hard aliased Pixel brush and Smooth brush",
      text: "Pixel",
      onClick: function () {
        pixelMode = !pixelMode;
        btnPixelMode.classList.toggle("active", pixelMode);
        btnPixelMode.textContent = pixelMode ? "Pixel" : "Smooth";
        updateSmoothingClasses();
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var sizeInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "1",
      max: "200",
      value: String(brushSize),
      title: "Custom brush / eraser size in pixels",
      style: "width:50px;",
      onInput: function () {
        brushSize = Math.max(1, Math.min(200, Math.round(Number(sizeInput.value) || 1)));
      },
      onChange: function () {
        brushSize = Math.max(1, Math.min(200, Math.round(Number(sizeInput.value) || 1)));
        sizeInput.value = String(brushSize);
      }
    });
    var sizeControl = el("label", { class: "paint-brush-size-wrap", title: "Custom brush size (px)" }, [
      el("span", { text: "Size:" }),
      sizeInput,
      el("span", { text: "px" })
    ]);

    var fpsSelect = el("select", {
      class: "ui-select",
      title: "Animation speed (frames per second)",
      onChange: function () {
        fps = Number(fpsSelect.value) || 6;
        if (playing) {
          stopPlay();
          startPlay();
        }
      }
    }, [
      el("option", { value: "4", text: "4 FPS" }),
      el("option", { value: "6", text: "6 FPS", selected: "selected" }),
      el("option", { value: "10", text: "10 FPS" }),
      el("option", { value: "12", text: "12 FPS" }),
      el("option", { value: "24", text: "24 FPS" })
    ]);

    var btnOnion = el("button", {
      type: "button",
      class: "ui-btn active",
      text: "Onion",
      onClick: function () {
        onionSkin = !onionSkin;
        btnOnion.classList.toggle("active", onionSkin);
        renderFrame();
      }
    });

    var lastPlayToggle = 0;
    function handlePlayToggle(e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      var now = Date.now();
      if (now - lastPlayToggle < 250) return;
      lastPlayToggle = now;
      if (playing) stopPlay();
      else startPlay();
    }

    var btnPlay = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary paint-play-btn",
      html: "&#9654; Play",
      onPointerDown: handlePlayToggle,
      onClick: handlePlayToggle
    });

    function stopAnimAudio() {
      if (animAudioEl) {
        try { animAudioEl.pause(); } catch (e) {}
        animAudioEl = null;
      }
    }

    function startAnimAudio() {
      stopAnimAudio();
      if (!animAudio || !animAudio.dataUrl || audioMuted) return;
      animAudioEl = new Audio(animAudio.dataUrl);
      animAudioEl.currentTime = 0;
      animAudioEl.play().catch(function () {});
    }

    function startPlay() {
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      applyFloating();
      playing = true;
      btnPlay.innerHTML = "&#9632; Stop";
      startAnimAudio();
      playTimer = setInterval(function () {
        if (!playing) return;
        activeFrame = (activeFrame + 1) % frames.length;
        if (activeFrame === 0) startAnimAudio();
        renderFrame();
      }, Math.round(1000 / fps));
    }

    function stopPlay() {
      playing = false;
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      stopAnimAudio();
      btnPlay.innerHTML = "&#9654; Play";
      renderFrame();
    }

    var btnSaveGif = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#127902; Save GIF",
      title: "Export all frames as a looping animated GIF into Pictures/",
      onClick: function () {
        applyFloating();
        if (!window.Ultima.GIF) {
          window.Ultima.OS.toast("GIF encoder unavailable.");
          return;
        }
        btnSaveGif.disabled = true;
        btnSaveGif.textContent = "Encoding...";
        setTimeout(function () {
          try {
            var flatFrames = frames.map(flattenFrameToCanvas);
            var blob = window.Ultima.GIF.encodeFramesToBlob(flatFrames, fps, { transparent: bgTransparent });
            window.Ultima.GIF.blobToDataURL(blob, function (err, dataUrl) {
              if (err) {
                btnSaveGif.disabled = false;
                btnSaveGif.innerHTML = "&#127902; Save GIF";
                window.Ultima.OS.toast(err.message);
                return;
              }
              var fname = "Flipnote_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".gif";
              window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl)
                .then(function () {
                  btnSaveGif.disabled = false;
                  btnSaveGif.innerHTML = "&#127902; Save GIF";
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast(
                    "Saved animated " + fname + " to Pictures/!" +
                    (window.Ultima.FS.getBackendMode() === "drive" ? " (Drive)" : "")
                  );
                })
                .catch(function (saveErr) {
                  btnSaveGif.disabled = false;
                  btnSaveGif.innerHTML = "&#127902; Save GIF";
                  window.Ultima.OS.toast(saveErr.message);
                });
            });
          } catch (encErr) {
            btnSaveGif.disabled = false;
            btnSaveGif.innerHTML = "&#127902; Save GIF";
            window.Ultima.OS.toast(encErr.message);
          }
        }, 20);
      }
    });

    var btnZoomReset = el("button", {
      type: "button",
      class: "ui-btn",
      title: "Reset zoom to 100%",
      text: "100%",
      onClick: function () { zoom = 1; fitCanvasToStage(); window.Ultima.Sound.click(); }
    });

    var btnUndo = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Undo",
      disabled: "disabled",
      onClick: function () {
        var last = undoStack.pop();
        if (!last || !frames[last.frame] || last.canvas.width !== W || last.canvas.height !== H) {
          updateUndoRedoUI();
          return;
        }
        var currentSnap = createBlankLayer();
        currentSnap.getContext("2d").drawImage(frames[last.frame].layers[last.layer], 0, 0);
        redoStack.push({ frame: last.frame, layer: last.layer, canvas: currentSnap });
        activeFrame = last.frame;
        activeLayer = last.layer;
        var targetCtx = frames[activeFrame].layers[activeLayer].getContext("2d");
        targetCtx.clearRect(0, 0, W, H);
        targetCtx.drawImage(last.canvas, 0, 0);
        updateUndoRedoUI();
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var btnRedo = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Redo",
      disabled: "disabled",
      onClick: function () {
        var next = redoStack.pop();
        if (!next || !frames[next.frame] || next.canvas.width !== W || next.canvas.height !== H) {
          updateUndoRedoUI();
          return;
        }
        var currentSnap = createBlankLayer();
        currentSnap.getContext("2d").drawImage(frames[next.frame].layers[next.layer], 0, 0);
        undoStack.push({ frame: next.frame, layer: next.layer, canvas: currentSnap });
        activeFrame = next.frame;
        activeLayer = next.layer;
        var targetCtx = frames[activeFrame].layers[activeLayer].getContext("2d");
        targetCtx.clearRect(0, 0, W, H);
        targetCtx.drawImage(next.canvas, 0, 0);
        updateUndoRedoUI();
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var importBar = el("div", { class: "paint-import-bar hidden" });
    var pcImportInput = el("input", {
      type: "file",
      accept: ".sunpaint,application/json,image/*",
      style: "display:none",
      onChange: function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        var reader = new FileReader();
        if (/\.sunpaint$/i.test(f.name) || f.type === "application/json") {
          reader.onload = function () {
            loadSunPaintProject(String(reader.result || ""));
            importBar.classList.add("hidden");
          };
          reader.readAsText(f);
        } else {
          reader.onload = function () {
            importImageOntoActiveLayer(reader.result, f.name);
            importBar.classList.add("hidden");
          };
          reader.readAsDataURL(f);
        }
        pcImportInput.value = "";
      }
    });

    function refreshImportBar() {
      importBar.innerHTML = "";
      var projects = window.Ultima.FS.list("Projects").filter(function (f) { return /\.sunpaint$/i.test(f.name); });
      var pics = window.Ultima.FS.list("Pictures").filter(function (f) { return f.type === "image"; });

      importBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        html: "&#128194; Open from UltimaOS...",
        onClick: function () {
          window.Ultima.UI.openFileDialog({
            title: "Open .sunpaint or Image",
            startFolder: "Projects",
            filter: function (f) { return f.type === "image" || /\.sunpaint$/i.test(f.name || ""); },
            okLabel: "Open"
          }).then(function (full) {
            if (!full || !full.content) return;
            importBar.classList.add("hidden");
            if (/\.sunpaint$/i.test(full.name || "")) {
              activeProjectId = full.id;
              lastProjectName = full.name;
              loadSunPaintProject(full.content);
            } else {
              importImageOntoActiveLayer(full.content, full.name);
            }
          });
        }
      }));

      importBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#128193; From Computer (.sunpaint / PNG)",
        onClick: function () { pcImportInput.click(); }
      }));

      if (projects.length) {
        importBar.appendChild(el("span", { text: "Projects:", style: "font-weight:700;" }));
        projects.forEach(function (pr) {
          importBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: pr.name,
            onClick: function () {
              window.Ultima.FS.readAsync(pr.id).then(function (full) {
                if (!full || !full.content) return;
                activeProjectId = full.id;
                loadSunPaintProject(full.content);
                importBar.classList.add("hidden");
              });
            }
          }));
        });
      }

      if (pics.length) {
        importBar.appendChild(el("span", { text: "Pictures → L" + (activeLayer + 1) + ":", style: "font-weight:700;" }));
        pics.slice(0, 6).forEach(function (pic) {
          importBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: pic.name,
            onClick: function () {
              window.Ultima.FS.readAsync(pic.id).then(function (full) {
                if (!full || !full.content) return;
                importImageOntoActiveLayer(full.content, full.name);
                importBar.classList.add("hidden");
              });
            }
          }));
        });
      }

      importBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        style: "margin-left:auto;",
        text: "Close",
        onClick: function () { importBar.classList.add("hidden"); }
      }));
    }

    var btnSaveSunPaint = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128190; Save .sunpaint",
      title: "Save editable project with all frames & 3 layers to UltimaOS",
      onClick: function () {
        applyFloating();
        var defName = lastProjectName && /\.sunpaint$/i.test(lastProjectName)
          ? lastProjectName
          : ("Art_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".sunpaint");
        var existingInit = activeProjectId ? window.Ultima.FS.read(activeProjectId) : null;
        var defFolder = (existingInit && existingInit.folder) || "Projects";
        window.Ultima.UI.saveFileDialog({
          title: "Save .sunpaint Project",
          defaultFolder: defFolder,
          defaultName: defName,
          extension: ".sunpaint",
          okLabel: "Save"
        }).then(function (res) {
          if (!res) return;
          var fname = res.name;
          if (!/\.sunpaint$/i.test(fname)) fname += ".sunpaint";
          var existing = activeProjectId ? window.Ultima.FS.read(activeProjectId) : null;
          var targetId = (existing && existing.folder === res.folder && existing.name.toLowerCase() === fname.toLowerCase()) ? activeProjectId : null;
          window.Ultima.FS.writeAsync(res.folder, fname, "text", serializeSunPaintProject(), targetId)
            .then(function (saved) {
              activeProjectId = saved.id;
              lastProjectName = saved.name;
              isDirty = false;
              try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) {}
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Saved layered project " + saved.name + " to " + (saved.folder || res.folder) + "/!");
            })
            .catch(function (err) { window.Ultima.OS.toast(err.message); });
        });
      }
    });

    function writeRecoverySnapshot() {
      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
          savedAt: Date.now(),
          name: lastProjectName,
          data: serializeSunPaintProject()
        }));
      } catch (e) {}
    }

    function saveBlenderBackupFile() {
      var base = String(lastProjectName || "SunPaint_Art").replace(/\.sunpaint$/i, "").replace(/_1$/, "");
      var backupName = base + "_1.sunpaint";
      window.Ultima.FS.writeAsync("Projects", backupName, "text", serializeSunPaintProject(), null).catch(function () {});
    }

    var btnAutoBackup = el("button", {
      type: "button",
      class: "ui-btn active",
      text: "Auto+1",
      title: "Blender-style autosave: saves recovery snapshot + rolling _1.sunpaint backup every 35s",
      onClick: function () {
        autoBackupFile = !autoBackupFile;
        btnAutoBackup.classList.toggle("active", autoBackupFile);
        window.Ultima.Sound.click();
      }
    });

    var recoveryBar = el("div", { class: "paint-recovery-bar hidden" });
    function checkRecoverySnapshot() {
      if (activeProjectId) return;
      try {
        var raw = localStorage.getItem(AUTOSAVE_KEY);
        if (!raw) return;
        var parsed = JSON.parse(raw);
        if (!parsed || !parsed.data) return;
        var stamp = parsed.savedAt ? new Date(parsed.savedAt).toLocaleTimeString() : "earlier";
        recoveryBar.innerHTML = "";
        recoveryBar.appendChild(el("span", { text: "Autosave found (" + (parsed.name || "art") + " @ " + stamp + "):" }));
        recoveryBar.appendChild(el("button", {
          type: "button", class: "ui-btn ui-btn-primary", html: "&#9851; Restore Autosave",
          onClick: function () {
            lastProjectName = parsed.name || lastProjectName;
            loadSunPaintProject(parsed.data);
            recoveryBar.classList.add("hidden");
          }
        }));
        recoveryBar.appendChild(el("button", {
          type: "button", class: "ui-btn", text: "Dismiss",
          onClick: function () {
            try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) {}
            recoveryBar.classList.add("hidden");
          }
        }));
        recoveryBar.classList.remove("hidden");
      } catch (e) {}
    }

    var btnGrid = el("button", {
      type: "button",
      class: "ui-btn",
      title: "Toggle pixel-aligned grid",
      html: "# Grid",
      onClick: function () {
        showGrid = !showGrid;
        btnGrid.classList.toggle("active", showGrid);
        updateGridOverlay();
        window.Ultima.Sound.click();
      }
    });

    // ---- Built-In Timelapse Recorder & Exporter ----
    var tlPreviewCanvas = el("canvas", { width: 160, height: 100, class: "paint-tl-preview-canvas" });
    var tlPreviewCtx = tlPreviewCanvas.getContext("2d");
    var tlCountLbl = el("span", { class: "paint-tl-count", text: "0 steps" });
    var btnTlRec = el("button", {
      type: "button", class: "ui-btn active", html: "&#9679; Rec: ON",
      onClick: function () {
        timelapseOn = !timelapseOn;
        btnTlRec.classList.toggle("active", timelapseOn);
        btnTlRec.innerHTML = timelapseOn ? "&#9679; Rec: ON" : "&#9675; Rec: OFF";
      }
    });
    var tlFpsSel = el("select", {
      class: "ui-select",
      onChange: function () { timelapseFps = Number(tlFpsSel.value) || 12; }
    }, [
      el("option", { value: "6", text: "6 FPS" }),
      el("option", { value: "12", text: "12 FPS", selected: "selected" }),
      el("option", { value: "24", text: "24 FPS" })
    ]);
    var btnTlPlay = el("button", {
      type: "button", class: "ui-btn ui-btn-primary", html: "&#9654; Play",
      onClick: function () {
        if (tlPlaying) {
          stopTlPlay();
          return;
        }
        if (!timelapseSteps.length) {
          window.Ultima.OS.toast("Draw a few strokes first to record a timelapse!");
          return;
        }
        tlPlaying = true;
        btnTlPlay.innerHTML = "&#9632; Stop";
        var ti = 0;
        function drawStep() {
          if (!tlPlaying || !timelapseSteps.length) return;
          loadDataUrlImage(timelapseSteps[ti % timelapseSteps.length]).then(function (img) {
            tlPreviewCtx.clearRect(0, 0, tlPreviewCanvas.width, tlPreviewCanvas.height);
            var sc = Math.min(tlPreviewCanvas.width / img.width, tlPreviewCanvas.height / img.height);
            var dw = img.width * sc, dh = img.height * sc;
            tlPreviewCtx.drawImage(img, (tlPreviewCanvas.width - dw) / 2, (tlPreviewCanvas.height - dh) / 2, dw, dh);
          }).catch(function () {});
          ti++;
        }
        drawStep();
        tlTimer = setInterval(drawStep, Math.round(1000 / Math.max(1, timelapseFps)));
      }
    });

    function stopTlPlay() {
      tlPlaying = false;
      if (tlTimer) { clearInterval(tlTimer); tlTimer = null; }
      btnTlPlay.innerHTML = "&#9654; Play";
    }

    function captureTimelapseStep() {
      if (!timelapseOn || playing) return;
      try {
        var flat = flattenFrameToCanvas(frames[activeFrame]);
        var maxEdge = 640;
        var sc = Math.min(1, maxEdge / Math.max(flat.width, flat.height));
        var tw = Math.max(1, Math.round(flat.width * sc));
        var th = Math.max(1, Math.round(flat.height * sc));
        var tc = document.createElement("canvas");
        tc.width = tw; tc.height = th;
        var tg = tc.getContext("2d");
        tg.imageSmoothingEnabled = !pixelMode;
        tg.drawImage(flat, 0, 0, tw, th);
        var url = bgTransparent ? tc.toDataURL("image/png") : tc.toDataURL("image/jpeg", 0.86);
        timelapseSteps.push(url);
        if (timelapseSteps.length > 300) {
          // Keep every 2nd older frame so memory stays compact
          var kept = [];
          for (var i = 0; i < timelapseSteps.length; i++) {
            if (i % 2 === 0 || i > timelapseSteps.length - 40) kept.push(timelapseSteps[i]);
          }
          timelapseSteps = kept;
        }
        tlCountLbl.textContent = timelapseSteps.length + " steps";
      } catch (e) {}
    }

    var btnTlGif = el("button", {
      type: "button", class: "ui-btn", html: "&#128190; Export GIF",
      onClick: function () {
        if (!timelapseSteps.length || !window.Ultima.GIF) {
          window.Ultima.OS.toast("Draw some strokes first!");
          return;
        }
        btnTlGif.disabled = true;
        btnTlGif.textContent = "Encoding...";
        Promise.all(timelapseSteps.map(function (u) {
          return loadDataUrlImage(u).then(function (img) {
            var c = document.createElement("canvas");
            c.width = img.width; c.height = img.height;
            c.getContext("2d").drawImage(img, 0, 0);
            return c;
          });
        })).then(function (canvases) {
          var blob = window.Ultima.GIF.encodeFramesToBlob(canvases, timelapseFps, { transparent: bgTransparent });
          window.Ultima.GIF.blobToDataURL(blob, function (err, dataUrl) {
            btnTlGif.disabled = false;
            btnTlGif.innerHTML = "&#128190; Export GIF";
            if (err) { window.Ultima.OS.toast(err.message); return; }
            var fname = "Timelapse_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".gif";
            window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl).then(function () {
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Saved " + fname + " to Pictures/!");
            }).catch(function (e) { window.Ultima.OS.toast(e.message); });
          });
        }).catch(function (e) {
          btnTlGif.disabled = false;
          btnTlGif.innerHTML = "&#128190; Export GIF";
          window.Ultima.OS.toast(e.message);
        });
      }
    });

    var btnTlVideo = el("button", {
      type: "button", class: "ui-btn", html: "&#127916; Export Video",
      onClick: function () {
        if (!timelapseSteps.length || typeof MediaRecorder === "undefined") {
          window.Ultima.OS.toast("No timelapse steps or video recording unavailable.");
          return;
        }
        btnTlVideo.disabled = true;
        btnTlVideo.textContent = "Rendering...";
        Promise.all(timelapseSteps.map(loadDataUrlImage)).then(function (imgs) {
          var vc = document.createElement("canvas");
          vc.width = imgs[0].width;
          vc.height = imgs[0].height;
          var vg = vc.getContext("2d");
          var stream = vc.captureStream(timelapseFps);
          var chunks = [];
          var rec;
          try { rec = new MediaRecorder(stream, { mimeType: "video/webm" }); }
          catch (e) { rec = new MediaRecorder(stream); }
          rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
          rec.onstop = function () {
            btnTlVideo.disabled = false;
            btnTlVideo.innerHTML = "&#127916; Export Video";
            var blob = new Blob(chunks, { type: "video/webm" });
            var fr = new FileReader();
            fr.onload = function () {
              var fname = "Timelapse_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".webm";
              var folders = window.Ultima.FS.getFolders ? window.Ultima.FS.getFolders() : [];
              var destPromise = folders.indexOf("Videos") !== -1
                ? Promise.resolve("Videos")
                : (window.Ultima.FS.createFolderAsync ? window.Ultima.FS.createFolderAsync("Videos").catch(function () { return "Documents"; }) : Promise.resolve("Documents"));
              destPromise.then(function (dest) {
                return window.Ultima.FS.writeAsync(dest, fname, "video", fr.result, null);
              }).then(function (saved) {
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Saved " + saved.name + " to " + saved.folder + "/ (playable in SMP!)");
              }).catch(function (e) { window.Ultima.OS.toast(e.message); });
            };
            fr.readAsDataURL(blob);
          };
          rec.start();
          var idx = 0;
          var iv = setInterval(function () {
            if (idx >= imgs.length) {
              clearInterval(iv);
              setTimeout(function () { rec.stop(); }, 180);
              return;
            }
            vg.fillStyle = "#ffffff";
            vg.fillRect(0, 0, vc.width, vc.height);
            vg.drawImage(imgs[idx], 0, 0, vc.width, vc.height);
            idx++;
          }, Math.round(1000 / Math.max(1, timelapseFps)));
        }).catch(function (e) {
          btnTlVideo.disabled = false;
          btnTlVideo.innerHTML = "&#127916; Export Video";
          window.Ultima.OS.toast(e.message);
        });
      }
    });

    var timelapseBar = el("div", { class: "paint-timelapse-bar hidden" }, [
      el("span", { text: "Timelapse:", style: "font-weight:800;color:#5c3818;" }),
      btnTlRec, tlCountLbl, tlFpsSel, btnTlPlay, tlPreviewCanvas, btnTlGif, btnTlVideo,
      el("button", {
        type: "button", class: "ui-btn ui-btn-danger", text: "Clear",
        onClick: function () {
          stopTlPlay();
          timelapseSteps = [];
          tlCountLbl.textContent = "0 steps";
          tlPreviewCtx.clearRect(0, 0, tlPreviewCanvas.width, tlPreviewCanvas.height);
        }
      })
    ]);

    var btnTimelapseToggle = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#9201; Timelapse",
      title: "Open built-in drawing Timelapse recorder & GIF/Video exporter",
      onClick: function () {
        var open = timelapseBar.classList.toggle("hidden");
        btnTimelapseToggle.classList.toggle("active", !open);
        window.Ultima.Sound.click();
      }
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      toolBtns.pencil,
      toolBtns.eraser,
      toolBtns.bucket,
      toolBtns.picker,
      toolBtns.text,
      toolBtns.select,
      toolBtns.pan,
      btnPixelMode,
      sizeControl,
      btnCanvasSize,
      el("button", { type: "button", class: "ui-btn", title: "Zoom out", text: "−", onClick: function () { stepZoom(-1); } }),
      btnZoomReset,
      el("button", { type: "button", class: "ui-btn", title: "Zoom in", text: "+", onClick: function () { stepZoom(1); } }),
      btnGrid,
      btnTimelapseToggle,
      btnUndo,
      btnRedo,
      el("button", {
        type: "button",
        class: "ui-btn",
        title: "Clear active layer",
        text: "Clear L",
        onClick: function () {
          pushUndo();
          getActiveLayerCanvas().getContext("2d").clearRect(0, 0, W, H);
          renderFrame();
          captureTimelapseStep();
        }
      }),
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#128229; Open / Import",
        onClick: function () {
          if (importBar.classList.contains("hidden")) {
            refreshImportBar();
            importBar.classList.remove("hidden");
          } else {
            importBar.classList.add("hidden");
          }
          window.Ultima.Sound.click();
        }
      }),
      pcImportInput,
      btnAutoBackup,
      btnSaveSunPaint,
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#128190; Save PNG",
        onClick: function () {
          applyFloating();
          var dataUrl = flattenFrameToCanvas(frames[activeFrame]).toDataURL("image/png");
          var fname = "Doodle_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".png";
          window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl)
            .then(function () {
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Saved " + fname + " to Pictures/!");
            })
            .catch(function (err) { window.Ultima.OS.toast(err.message); });
        }
      }),
      btnSaveGif
    ]);

    var swatches = el("div", { class: "paint-swatches" });
    var customColorInput = el("input", {
      type: "color",
      class: "paint-custom-color",
      value: color,
      title: "Custom / Picked color",
      onInput: function () {
        syncPickedColorUI(customColorInput.value);
        if (tool === "eraser") setActiveTool("pencil");
      }
    });
    swatches.appendChild(customColorInput);
    var swatchBtns = PALETTE.map(function (hex) {
      var b = el("button", {
        type: "button",
        class: "paint-swatch" + (hex === color ? " active" : ""),
        style: "background:" + hex,
        title: hex,
        onClick: function () {
          syncPickedColorUI(hex);
          if (tool === "eraser") {
            setActiveTool("pencil");
          }
        }
      });
      swatches.appendChild(b);
      return b;
    });

    var btnBgToggle = el("button", {
      type: "button",
      class: "ui-btn",
      text: "BG: White",
      title: "Switch background between solid White and Transparent (for PNG/GIF export)",
      onClick: function () {
        bgTransparent = !bgTransparent;
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var layerBtns = [];
    var eyeBtns = [];
    var layerBar = el("div", { class: "paint-layer-bar" }, [
      btnBgToggle,
      el("span", { text: "Layers:", style: "font-weight:800;font-size:11px;color:var(--text-muted);" })
    ]);
    [0, 1, 2].forEach(function (li) {
      var lBtn = el("button", {
        type: "button",
        class: "ui-btn" + (li === activeLayer ? " active" : ""),
        text: "L" + (li + 1),
        title: "Draw on Layer " + (li + 1) + (li === 0 ? " (Back)" : li === 2 ? " (Front)" : " (Middle)"),
        onClick: function () {
          applyFloating();
          activeLayer = li;
          updateLayerButtons();
          window.Ultima.Sound.click();
        }
      });
      var eBtn = el("button", {
        type: "button",
        class: "ui-btn paint-eye-btn",
        html: "&#128065;",
        title: "Toggle Layer " + (li + 1) + " visibility",
        onClick: function () {
          layerVisible[li] = !layerVisible[li];
          renderFrame();
          window.Ultima.Sound.click();
        }
      });
      layerBtns.push(lBtn);
      eyeBtns.push(eBtn);
      layerBar.appendChild(el("span", { class: "paint-layer-pair" }, [lBtn, eBtn]));
    });

    function updateLayerButtons() {
      if (btnBgToggle) {
        btnBgToggle.textContent = bgTransparent ? "BG: Transp" : "BG: White";
        btnBgToggle.classList.toggle("active", bgTransparent);
      }
      layerBtns.forEach(function (b, idx) {
        b.classList.toggle("active", idx === activeLayer);
      });
      eyeBtns.forEach(function (b, idx) {
        b.classList.toggle("is-hidden", !layerVisible[idx]);
      });
    }

    var frameScroll = el("div", { class: "paint-frame-scroll" });
    var frameCounter = el("span", { class: "paint-frame-counter" });

    function renderFrameStrip(forceRebuild) {
      if (!forceRebuild && frameScroll.children.length === frames.length) {
        Array.prototype.forEach.call(frameScroll.children, function (btn, idx) {
          btn.classList.toggle("active", idx === activeFrame);
        });
        frameCounter.textContent = "F" + (activeFrame + 1) + "/" + frames.length;
        return;
      }
      frameScroll.innerHTML = "";
      frames.forEach(function (_, idx) {
        var b = el("button", {
          type: "button",
          class: "flip-frame-btn" + (idx === activeFrame ? " active" : ""),
          text: "F" + (idx + 1),
          onClick: function () {
            stopPlay();
            applyFloating();
            activeFrame = idx;
            renderFrame();
            window.Ultima.Sound.click();
          }
        });
        frameScroll.appendChild(b);
      });
      frameCounter.textContent = "F" + (activeFrame + 1) + "/" + frames.length;
    }

    function moveActiveFrameTo(newIdx) {
      stopPlay();
      applyFloating();
      var target = Math.max(0, Math.min(frames.length - 1, newIdx));
      if (target === activeFrame) return;
      var moved = frames.splice(activeFrame, 1)[0];
      frames.splice(target, 0, moved);
      activeFrame = target;
      undoStack = [];
      redoStack = [];
      updateUndoRedoUI();
      renderFrameStrip(true);
      renderFrame();
      window.Ultima.Sound.click();
    }

    var btnAddFrame = el("button", {
      type: "button",
      class: "ui-btn",
      text: "+ Frame",
      title: "Insert blank frame after current frame",
      onClick: function () {
        stopPlay();
        if (frames.length >= MAX_FRAMES) {
          window.Ultima.OS.toast("Max " + MAX_FRAMES + " frames reached.");
          return;
        }
        frames.splice(activeFrame + 1, 0, createBlankFrame());
        activeFrame = activeFrame + 1;
        renderFrameStrip(true);
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var btnDupFrame = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Dup",
      title: "Duplicate current frame (all 3 layers)",
      onClick: function () {
        stopPlay();
        if (frames.length >= MAX_FRAMES) {
          window.Ultima.OS.toast("Max " + MAX_FRAMES + " frames reached.");
          return;
        }
        frames.splice(activeFrame + 1, 0, cloneFrame(frames[activeFrame]));
        activeFrame = activeFrame + 1;
        renderFrameStrip(true);
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var btnDelFrame = el("button", {
      type: "button",
      class: "ui-btn",
      text: "− Frame",
      title: "Delete current frame",
      onClick: function () {
        stopPlay();
        if (frames.length <= 1) {
          window.Ultima.OS.toast("Need at least 1 frame!");
          return;
        }
        frames.splice(activeFrame, 1);
        activeFrame = Math.min(activeFrame, frames.length - 1);
        undoStack = [];
        renderFrameStrip(true);
        renderFrame();
        window.Ultima.Sound.close();
      }
    });

    var btnMoveLeft = el("button", {
      type: "button", class: "ui-btn", html: "&#9664;", title: "Move frame left",
      onClick: function () { moveActiveFrameTo(activeFrame - 1); }
    });
    var btnMoveRight = el("button", {
      type: "button", class: "ui-btn", html: "&#9654;", title: "Move frame right",
      onClick: function () { moveActiveFrameTo(activeFrame + 1); }
    });
    var btnMoveEnd = el("button", {
      type: "button", class: "ui-btn", html: "&#9197;", title: "Move frame to end",
      onClick: function () { moveActiveFrameTo(frames.length - 1); }
    });

    var audioFileInput = el("input", {
      type: "file",
      accept: "audio/*",
      style: "display:none",
      onChange: function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          animAudio = { name: f.name, dataUrl: reader.result };
          updateAudioUI();
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Loaded animation audio: " + f.name);
        };
        reader.readAsDataURL(f);
        audioFileInput.value = "";
      }
    });

    var audioStatusLbl = el("span", { style: "font-weight:700;color:#5c3818;" });
    var btnAudioMute = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Mute",
      onClick: function () {
        audioMuted = !audioMuted;
        btnAudioMute.classList.toggle("active", audioMuted);
        btnAudioMute.textContent = audioMuted ? "Muted" : "Mute";
        if (audioMuted) stopAnimAudio();
      }
    });
    var audioBar = el("div", { class: "paint-audio-bar hidden" });

    function updateAudioUI() {
      audioStatusLbl.textContent = animAudio ? ("Track: " + animAudio.name) : "No audio loaded";
    }

    function refreshAudioBar() {
      audioBar.innerHTML = "";
      audioBar.appendChild(audioStatusLbl);
      audioBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        html: "&#128193; From Computer",
        onClick: function () { audioFileInput.click(); }
      }));
      var musicFiles = window.Ultima.FS.list("Music").filter(function (f) { return f.type === "audio"; });
      if (musicFiles.length) {
        audioBar.appendChild(el("span", { text: "Music/:", style: "font-weight:700;" }));
        musicFiles.slice(0, 6).forEach(function (mf) {
          audioBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: mf.name,
            onClick: function () {
              window.Ultima.FS.readAsync(mf.id).then(function (full) {
                if (!full || !full.content) return;
                animAudio = { name: full.name, dataUrl: full.content };
                updateAudioUI();
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Loaded " + full.name + " onto animation track!");
              });
            }
          }));
        });
      }
      audioBar.appendChild(btnAudioMute);
      if (animAudio) {
        audioBar.appendChild(el("button", {
          type: "button",
          class: "ui-btn ui-btn-danger",
          text: "× Clear",
          onClick: function () {
            stopAnimAudio();
            animAudio = null;
            updateAudioUI();
            refreshAudioBar();
          }
        }));
      }
      audioBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        style: "margin-left:auto;",
        text: "Close",
        onClick: function () { audioBar.classList.add("hidden"); }
      }));
    }

    var btnAudioToggle = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#127925; Audio",
      title: "Import a single audio track synced to Frame 1",
      onClick: function () {
        if (audioBar.classList.contains("hidden")) {
          refreshAudioBar();
          audioBar.classList.remove("hidden");
        } else {
          audioBar.classList.add("hidden");
        }
        window.Ultima.Sound.click();
      }
    });

    var flipStrip = el("div", { class: "flip-strip" }, [
      frameCounter,
      frameScroll,
      btnAddFrame,
      btnDupFrame,
      btnDelFrame,
      btnMoveLeft,
      btnMoveRight,
      btnMoveEnd,
      fpsSelect,
      btnOnion,
      btnAudioToggle,
      btnPlay
    ]);

    container.appendChild(
      el("div", { class: "paint-layout" }, [
        toolbar,
        recoveryBar,
        sizeBar,
        timelapseBar,
        textBar,
        transformBar,
        importBar,
        audioBar,
        audioFileInput,
        stageWrap,
        layerBar,
        el("div", { class: "paint-bottom" }, [swatches, flipStrip])
      ])
    );

    updateAudioUI();

    var resizeObserver = null;
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(fitCanvasToStage);
      resizeObserver.observe(stageWrap);
    } else {
      window.addEventListener("resize", fitCanvasToStage);
    }

    updateSmoothingClasses();
    updateUndoRedoUI();
    renderFrame();
    checkRecoverySnapshot();
    requestAnimationFrame(fitCanvasToStage);

    autosaveTimer = setInterval(function () {
      if (!isDirty || playing) return;
      isDirty = false;
      writeRecoverySnapshot();
      if (autoBackupFile) saveBlenderBackupFile();
    }, 35000);

    if (activeProjectId) {
      window.Ultima.FS.readAsync(activeProjectId).then(function (full) {
        if (full && full.content) {
          lastProjectName = full.name || lastProjectName;
          loadSunPaintProject(full.content);
        }
      }).catch(function (err) {
        window.Ultima.OS.toast(err.message);
      });
    }

    return function () {
      stopPlay();
      stopTlPlay();
      if (autosaveTimer) { clearInterval(autosaveTimer); autosaveTimer = null; }
      window.removeEventListener("pointermove", onSelectWinMove);
      window.removeEventListener("pointerup", onSelectWinUp);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", fitCanvasToStage);
    };
  }

  /* =====================================================================
     APP 4: SunView Photo Viewer
     ===================================================================== */
  function renderPhotos(container, args) {
    var activeId = (args && args.fileId) || null;
    var initFile = activeId ? window.Ultima.FS.read(activeId) : null;
    var activeFolder = (initFile && initFile.folder) || (args && args.folder) || "Pictures";
    var zoom = 1;

    var imgEl = el("img", { alt: "Preview" });
    var loaderEl = el("div", { html: window.Ultima.Logo.createSpinner(48), class: "hidden" });
    var stage = el("div", { class: "photos-stage" }, [loaderEl, imgEl]);
    var strip = el("div", { class: "photos-strip" });
    var titleLabel = el("span", { style: "font-weight:700;font-size:12px;" });

    function getImages() {
      return window.Ultima.FS.list(activeFolder).filter(function (f) { return f.type === "image"; });
    }

    function step(delta) {
      var list = getImages();
      if (!list.length) return;
      var idx = list.findIndex(function (f) { return f.id === activeId; });
      if (idx === -1) idx = 0;
      idx = (idx + delta + list.length) % list.length;
      activeId = list[idx].id;
      zoom = 1;
      refresh();
      window.Ultima.Sound.click();
    }

    var toolbar = el("div", { class: "app-toolbar" }, [
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#128194; Open...",
        onClick: function () {
          window.Ultima.UI.openFileDialog({
            title: "Open Image",
            startFolder: activeFolder,
            filter: function (f) { return f.type === "image"; },
            okLabel: "View"
          }).then(function (file) {
            if (!file) return;
            activeFolder = file.folder || "Pictures";
            activeId = file.id;
            zoom = 1;
            refresh();
            window.Ultima.Sound.click();
          });
        }
      }),
      el("button", { type: "button", class: "ui-btn", html: "&larr; Prev", onClick: function () { step(-1); } }),
      el("button", { type: "button", class: "ui-btn", html: "Next &rarr;", onClick: function () { step(1); } }),
      el("button", { type: "button", class: "ui-btn", text: "Zoom -", onClick: function () { zoom = Math.max(0.5, zoom - 0.25); imgEl.style.transform = "scale(" + zoom + ")"; } }),
      el("button", { type: "button", class: "ui-btn", text: "Zoom +", onClick: function () { zoom = Math.min(2.5, zoom + 0.25); imgEl.style.transform = "scale(" + zoom + ")"; } }),
      el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        html: "&#128444; Set as Wallpaper",
        onClick: function () {
          if (!activeId) return;
          window.Ultima.FS.readAsync(activeId).then(function (f) {
            if (!f || !f.content) return;
            window.Ultima.OS.setCustomWallpaper(f.content);
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Wallpaper set! Default wallpapers stay safe in Settings.");
          });
        }
      }),
      titleLabel
    ]);

    function refresh() {
      var list = getImages();
      strip.innerHTML = "";
      if (!list.length) {
        imgEl.style.display = "none";
        loaderEl.classList.add("hidden");
        titleLabel.textContent = "No images in " + activeFolder + "/";
        return;
      }
      var current = list.find(function (f) { return f.id === activeId; }) || list[0];
      activeId = current.id;
      titleLabel.textContent = current.name + "  (" + activeFolder + "/)";

      if (current.content) {
        loaderEl.classList.add("hidden");
        imgEl.style.display = "block";
        imgEl.src = current.content;
        imgEl.style.transform = "scale(" + zoom + ")";
      } else {
        imgEl.style.display = "none";
        loaderEl.classList.remove("hidden");
        window.Ultima.FS.readAsync(current.id)
          .then(function () { refresh(); })
          .catch(function (err) {
            loaderEl.classList.add("hidden");
            window.Ultima.OS.toast(err.message);
          });
      }

      list.forEach(function (item) {
        var tb = el("button", {
          type: "button",
          class: "photos-thumb" + (item.id === activeId ? " active" : ""),
          title: item.name,
          onClick: function () {
            activeId = item.id;
            zoom = 1;
            refresh();
          }
        }, item.content ? el("img", { src: item.content, alt: item.name }) : el("span", { html: "&#128444;" }));
        strip.appendChild(tb);
      });
    }

    window.addEventListener("ultima:fs-change", refresh);
    container.appendChild(toolbar);
    container.appendChild(stage);
    container.appendChild(strip);
    refresh();

    return function () {
      window.removeEventListener("ultima:fs-change", refresh);
    };
  }

  /* =====================================================================
     APP 5: BoomBox Media Player
     ===================================================================== */
  function renderMedia(container, args) {
    var PLAYLIST_KEY = "ultimaos_playlists_v2";
    var activeId = (args && args.fileId) || null;
    var isPlaying = false;
    var audioEl = null;
    var mediaSource = null;
    var mediaAnalyser = null;
    var freqData = null;
    var waveData = null;
    var vizRaf = null;
    var bars = new Array(24).fill(0.1);
    var loopMode = "all"; // "off" | "one" | "all"
    var shuffle = false;
    var activePlaylistId = "all";
    var playlists = loadPlaylists();

    function loadPlaylists() {
      try {
        var raw = localStorage.getItem(PLAYLIST_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {}
      return [];
    }

    function savePlaylists() {
      try { localStorage.setItem(PLAYLIST_KEY, JSON.stringify(playlists)); } catch (e) {}
    }

    var titleEl = el("div", { class: "media-track-title", text: "Select a track" });
    var subEl = el("div", { class: "media-track-sub", text: "Built-in synth demos & imported audio" });
    var vizCanvas = el("canvas", { class: "media-viz-canvas", width: 420, height: 68 });
    var vCtx = vizCanvas.getContext("2d");
    var playlistEl = el("div", { class: "media-playlist" });
    var plSelect = el("select", {
      class: "ui-select",
      onChange: function () {
        activePlaylistId = plSelect.value;
        renderPlaylist();
      }
    });
    var btnDelPl = el("button", {
      type: "button",
      class: "ui-btn ui-btn-danger hidden",
      text: "Del List",
      onClick: function () {
        if (activePlaylistId === "all") return;
        playlists = playlists.filter(function (p) { return p.id !== activePlaylistId; });
        activePlaylistId = "all";
        savePlaylists();
        renderPlaylistBar();
        renderPlaylist();
        window.Ultima.Sound.close();
      }
    });

    var btnLoopMode = el("button", {
      type: "button",
      class: "ui-btn active",
      html: "&#128257; Loop: All",
      onClick: function () {
        loopMode = loopMode === "off" ? "one" : loopMode === "one" ? "all" : "off";
        btnLoopMode.innerHTML = loopMode === "off" ? "&#128257; Loop: Off" : loopMode === "one" ? "&#128258; Loop: One" : "&#128257; Loop: All";
        btnLoopMode.classList.toggle("active", loopMode !== "off");
        window.Ultima.Sound.click();
      }
    });

    var btnShuffle = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128256; Shuffle",
      onClick: function () {
        shuffle = !shuffle;
        btnShuffle.classList.toggle("active", shuffle);
        window.Ultima.Sound.click();
      }
    });

    var btnPlay = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#9654; Play",
      onClick: function () {
        if (isPlaying) stopAll();
        else startSelected();
      }
    });

    var volSlider = el("input", {
      type: "range",
      min: "0",
      max: "1",
      step: "0.05",
      value: String(window.Ultima.Sound.getVolume()),
      onInput: function () {
        var v = Number(volSlider.value);
        window.Ultima.Sound.setVolume(v);
        if (audioEl) audioEl.volume = v;
      }
    });

    function getAllTracks() {
      return window.Ultima.FS.list("Music").filter(function (f) {
        return f.type === "synth" || f.type === "audio" || f.type === "video";
      });
    }

    function getTracks() {
      var all = getAllTracks();
      if (activePlaylistId === "all") return all;
      var pl = playlists.find(function (p) { return p.id === activePlaylistId; });
      if (!pl) return all;
      return all.filter(function (t) { return pl.trackNames.indexOf(t.name) !== -1; });
    }

    function renderPlaylistBar() {
      plSelect.innerHTML = "";
      plSelect.appendChild(el("option", { value: "all", text: "All Music", selected: activePlaylistId === "all" ? "selected" : null }));
      playlists.forEach(function (pl) {
        plSelect.appendChild(el("option", {
          value: pl.id,
          text: pl.name + " (" + pl.trackNames.length + ")",
          selected: activePlaylistId === pl.id ? "selected" : null
        }));
      });
      btnDelPl.classList.toggle("hidden", activePlaylistId === "all");
    }

    function stopAll() {
      isPlaying = false;
      window.Ultima.Sound.stopSong();
      if (mediaSource) {
        try { mediaSource.disconnect(); } catch (e) {}
        mediaSource = null;
      }
      if (mediaAnalyser) {
        try { mediaAnalyser.disconnect(); } catch (e) {}
        mediaAnalyser = null;
      }
      if (audioEl) {
        audioEl.pause();
        audioEl = null;
      }
      btnPlay.innerHTML = "&#9654; Play";
    }

    function pickNextTrackId(fromAutoEnd) {
      var tracks = getTracks();
      if (!tracks.length) return null;
      var idx = tracks.findIndex(function (t) { return t.id === activeId; });
      if (fromAutoEnd && loopMode === "one") return tracks[Math.max(0, idx)].id;
      if (shuffle && tracks.length > 1) {
        var choices = tracks.filter(function (t) { return t.id !== activeId; });
        return choices[Math.floor(Math.random() * choices.length)].id;
      }
      var nextIdx = idx + 1;
      if (nextIdx >= tracks.length) {
        if (fromAutoEnd && loopMode === "off") return null;
        nextIdx = 0;
      }
      return tracks[nextIdx].id;
    }

    function handleTrackEnded() {
      var nextId = pickNextTrackId(true);
      if (!nextId) {
        stopAll();
        return;
      }
      activeId = nextId;
      startSelected();
    }

    function startSelected() {
      var tracks = getTracks();
      if (!tracks.length) return;
      var trackMeta = tracks.find(function (t) { return t.id === activeId; }) || tracks[0];
      activeId = trackMeta.id;
      stopAll();
      titleEl.textContent = trackMeta.name;
      subEl.textContent = "Loading...";

      window.Ultima.FS.readAsync(trackMeta.id)
        .then(function (track) {
          if (!track) return;
          isPlaying = true;
          btnPlay.innerHTML = "&#9632; Stop";
          if (track.type === "synth") {
            subEl.textContent = "Playing chiptune synth demo (Web Audio)";
            window.Ultima.Sound.playSong(track.content, {
              loop: loopMode === "one",
              onEnded: handleTrackEnded
            });
          } else {
            subEl.textContent = "Playing media from UltimaOS/Music/";
            audioEl = new Audio(track.content);
            audioEl.volume = window.Ultima.Sound.getVolume();
            audioEl.loop = loopMode === "one";
            audioEl.onended = handleTrackEnded;
            try {
              var ac = window.Ultima.Sound.getContext && window.Ultima.Sound.getContext();
              if (ac && typeof ac.createMediaElementSource === "function" && typeof ac.createAnalyser === "function") {
                mediaSource = ac.createMediaElementSource(audioEl);
                mediaAnalyser = ac.createAnalyser();
                mediaAnalyser.fftSize = 256;
                mediaAnalyser.smoothingTimeConstant = 0.78;
                mediaSource.connect(mediaAnalyser);
                mediaAnalyser.connect((window.Ultima.Sound.getMasterBus && window.Ultima.Sound.getMasterBus()) || ac.destination);
              }
            } catch (anaErr) {
              mediaSource = null;
              mediaAnalyser = null;
            }
            audioEl.play().catch(function () {
              window.Ultima.OS.toast("Could not play this media format.");
              stopAll();
            });
          }
          renderPlaylist();
        })
        .catch(function (err) {
          subEl.textContent = "Error loading track.";
          window.Ultima.OS.toast(err.message);
        });
    }

    function renderPlaylist() {
      var tracks = getTracks();
      playlistEl.innerHTML = "";
      if (!tracks.length) {
        playlistEl.appendChild(el("div", {
          class: "explorer-empty",
          text: activePlaylistId === "all"
            ? "No tracks yet. Drop an MP3/WAV into UltimaOS/Music/ or export from VoxDAW!"
            : "This playlist is empty. Switch to All Music and click '+ PL' on any track!"
        }));
        return;
      }
      if (!activeId || !tracks.some(function (t) { return t.id === activeId; })) {
        activeId = tracks[0].id;
      }
      tracks.forEach(function (t) {
        var rowWrap = el("div", { class: "media-row-wrap" });
        var row = el("button", {
          type: "button",
          class: "media-track-row" + (t.id === activeId ? " active" : ""),
          onClick: function () {
            activeId = t.id;
            startSelected();
          }
        }, [
          el("span", { text: (t.type === "synth" ? "♪ " : "♫ ") + t.name }),
          el("span", { text: t.type === "synth" ? "Synth" : "File", style: "opacity:0.7;font-size:10px;" })
        ]);
        rowWrap.appendChild(row);

        if (activePlaylistId === "all" && playlists.length > 0) {
          rowWrap.appendChild(el("button", {
            type: "button",
            class: "media-row-act",
            text: "+ PL",
            title: "Add to playlist",
            onClick: function () {
              window.Ultima.UI.choose(
                "Add '" + t.name + "' to which playlist?",
                playlists.map(function (p) { return p.name + " (" + p.trackNames.length + ")"; }),
                { title: "Add to Playlist" }
              ).then(function (idx) {
                if (idx == null || !playlists[idx]) return;
                if (playlists[idx].trackNames.indexOf(t.name) === -1) {
                  playlists[idx].trackNames.push(t.name);
                  savePlaylists();
                  renderPlaylistBar();
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Added to " + playlists[idx].name + "!");
                }
              });
            }
          }));
        } else if (activePlaylistId !== "all") {
          rowWrap.appendChild(el("button", {
            type: "button",
            class: "media-row-act",
            text: "×",
            title: "Remove from playlist",
            onClick: function () {
              var pl = playlists.find(function (p) { return p.id === activePlaylistId; });
              if (!pl) return;
              pl.trackNames = pl.trackNames.filter(function (nm) { return nm !== t.name; });
              savePlaylists();
              renderPlaylistBar();
              renderPlaylist();
            }
          }));
        }
        playlistEl.appendChild(rowWrap);
      });
      var cur = tracks.find(function (t) { return t.id === activeId; });
      if (cur && !isPlaying) titleEl.textContent = cur.name;
    }

    function drawViz() {
      var w = vizCanvas.width, h = vizCanvas.height;
      vCtx.clearRect(0, 0, w, h);
      var analyser = audioEl
        ? mediaAnalyser
        : (window.Ultima.Sound.getActiveSong && window.Ultima.Sound.getActiveSong() && window.Ultima.Sound.getAnalyser
            ? window.Ultima.Sound.getAnalyser()
            : null);
      var bw = w / bars.length;

      if (isPlaying && analyser && typeof analyser.getByteFrequencyData === "function") {
        if (!freqData || freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(freqData);
        var binStep = Math.max(1, Math.floor(freqData.length / bars.length));
        for (var i = 0; i < bars.length; i++) {
          var sum = 0;
          for (var k = 0; k < binStep; k++) {
            sum += freqData[Math.min(freqData.length - 1, i * binStep + k)] || 0;
          }
          var norm = (sum / binStep) / 255;
          bars[i] += (Math.max(0.06, norm) - bars[i]) * 0.45;
          var bh = Math.max(3, bars[i] * (h - 8));
          var grad = vCtx.createLinearGradient(0, h - bh, 0, h);
          grad.addColorStop(0, "#ffe46b");
          grad.addColorStop(0.6, "#f5a623");
          grad.addColorStop(1, "#4c9a42");
          vCtx.fillStyle = grad;
          vCtx.fillRect(i * bw + 2, h - bh, bw - 4, bh);
        }

        if (typeof analyser.getByteTimeDomainData === "function") {
          if (!waveData || waveData.length !== analyser.fftSize) {
            waveData = new Uint8Array(analyser.fftSize);
          }
          analyser.getByteTimeDomainData(waveData);
          vCtx.save();
          vCtx.strokeStyle = "#fff3b0";
          vCtx.lineWidth = 1.6;
          vCtx.shadowColor = "#ffe066";
          vCtx.shadowBlur = 4;
          vCtx.beginPath();
          for (var wi = 0; wi < waveData.length; wi++) {
            var wx = (wi / (waveData.length - 1)) * w;
            var wy = (waveData[wi] / 255) * (h - 6) + 3;
            if (wi === 0) vCtx.moveTo(wx, wy);
            else vCtx.lineTo(wx, wy);
          }
          vCtx.stroke();
          vCtx.restore();
        }
      } else {
        for (var j = 0; j < bars.length; j++) {
          bars[j] += (0.06 - bars[j]) * 0.18;
          var rbh = Math.max(3, bars[j] * (h - 6));
          var rgrad = vCtx.createLinearGradient(0, h - rbh, 0, h);
          rgrad.addColorStop(0, "#ffe46b");
          rgrad.addColorStop(0.6, "#f5a623");
          rgrad.addColorStop(1, "#4c9a42");
          vCtx.fillStyle = rgrad;
          vCtx.fillRect(j * bw + 2, h - rbh, bw - 4, rbh);
        }
        vCtx.strokeStyle = "rgba(255, 243, 176, 0.35)";
        vCtx.lineWidth = 1;
        vCtx.beginPath();
        vCtx.moveTo(0, h / 2);
        vCtx.lineTo(w, h / 2);
        vCtx.stroke();
      }
      vizRaf = requestAnimationFrame(drawViz);
    }

    var addSongInput = el("input", {
      type: "file",
      accept: "audio/*,video/*",
      multiple: "multiple",
      style: "display:none",
      onChange: function (e) {
        var picked = Array.prototype.slice.call(e.target.files || []);
        picked.forEach(function (bf) {
          window.Ultima.FS.importBrowserFile("Music", bf, function (saved) {
            if (!saved) return;
            window.Ultima.Sound.save();
            if (activePlaylistId !== "all") {
              var pl = playlists.find(function (p) { return p.id === activePlaylistId; });
              if (pl) {
                if (pl.trackNames.indexOf(saved.name) === -1) {
                  pl.trackNames.push(saved.name);
                  savePlaylists();
                  renderPlaylistBar();
                }
                renderPlaylist();
                window.Ultima.OS.toast("Added '" + saved.name + "' to Music/ & '" + pl.name + "'!");
                return;
              }
            }
            renderPlaylist();
            window.Ultima.OS.toast("Imported '" + saved.name + "' to UltimaOS/Music/!");
          });
        });
        addSongInput.value = "";
      }
    });

    container.appendChild(
      el("div", { class: "media-layout" }, [
        el("div", { class: "media-viz-wrap" }, [
          el("div", { class: "media-now-playing" }, [
            el("div", {}, [titleEl, subEl]),
            el("span", { html: "&#127925;", style: "font-size:22px;" })
          ]),
          vizCanvas
        ]),
        el("div", { class: "media-controls" }, [
          btnPlay,
          el("button", {
            type: "button",
            class: "ui-btn",
            html: "Next &#9654;&#9654;",
            onClick: function () {
              var nextId = pickNextTrackId(false);
              if (!nextId) return;
              activeId = nextId;
              startSelected();
            }
          }),
          btnLoopMode,
          btnShuffle,
          el("span", { text: "Vol:", style: "font-size:11px;margin-left:auto;" }),
          volSlider
        ]),
        el("div", { class: "media-pl-bar" }, [
          plSelect,
          el("button", {
            type: "button",
            class: "ui-btn ui-btn-primary",
            text: "+ Add Song",
            title: "Import audio files to Music/ (and active playlist if one is open)",
            onClick: function () { addSongInput.click(); }
          }),
          addSongInput,
          el("button", {
            type: "button",
            class: "ui-btn",
            text: "+ New Playlist",
            onClick: function () {
              window.Ultima.UI.prompt("New playlist name:", "Favorites", {
                title: "New Playlist",
                okLabel: "Create"
              }).then(function (name) {
                if (!name || !name.trim()) return;
                var pl = { id: "pl_" + Date.now().toString(36), name: name.trim(), trackNames: [] };
                playlists.push(pl);
                savePlaylists();
                activePlaylistId = "all";
                renderPlaylistBar();
                renderPlaylist();
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Created playlist '" + pl.name + "'! Click '+ PL' on tracks to add.");
              });
            }
          }),
          btnDelPl
        ]),
        playlistEl
      ])
    );

    window.addEventListener("ultima:fs-change", renderPlaylist);
    renderPlaylistBar();
    renderPlaylist();
    drawViz();

    return function () {
      window.removeEventListener("ultima:fs-change", renderPlaylist);
      stopAll();
      if (vizRaf) cancelAnimationFrame(vizRaf);
    };
  }

  /* =====================================================================
     APP 6: Settings & Boot Lab (+ Live Google Drive Path B Setup)
     ===================================================================== */
  function renderSettings(container, args) {
    var activeTab = (args && args.tab) || "appearance";
    var body = el("div", { class: "settings-wrap" });

    var tabs = [
      { id: "appearance", label: "Appearance" },
      { id: "boot", label: "Boot Lab" },
      { id: "drive", label: "Google Drive" }
    ];

    var tabBar = el("div", { class: "settings-tabs" });

    function renderTabBar() {
      tabBar.innerHTML = "";
      tabs.forEach(function (t) {
        tabBar.appendChild(el("button", {
          type: "button",
          class: "ui-btn" + (t.id === activeTab ? " active" : ""),
          text: t.label,
          onClick: function () {
            activeTab = t.id;
            window.Ultima.Sound.click();
            renderTabBar();
            renderBody();
          }
        }));
      });
    }

    function renderBody() {
      body.innerHTML = "";
      var s = window.Ultima.OS.getSettings();

      if (activeTab === "appearance") {
        var themes = [
          { id: "sunflower-sky", name: "Sunflower Sky", bg: "linear-gradient(90deg, #2b83e3, #f7c948)" },
          { id: "golden-meadow", name: "Golden Meadow", bg: "linear-gradient(90deg, #4c9a42, #f4c14e)" },
          { id: "dsi-classic", name: "SunPocket Classic", bg: "linear-gradient(90deg, #edf2f7, #4ca3e3)" }
        ];
        var themeGrid = el("div", { class: "theme-grid" });
        themes.forEach(function (th) {
          themeGrid.appendChild(el("button", {
            type: "button",
            class: "choice-card" + (s.theme === th.id ? " active" : ""),
            onClick: function () {
              window.Ultima.OS.setTheme(th.id);
              window.Ultima.Sound.click();
              renderBody();
            }
          }, [
            el("div", { class: "choice-swatch", style: "background:" + th.bg }),
            el("div", { text: th.name })
          ]));
        });

        var wallpapers = [
          { id: "sunny-meadow", name: "Sunny Meadow", bg: "linear-gradient(180deg, #2b83e3, #8ed167)" },
          { id: "sunflower-grid", name: "Sunflower Grid", bg: "linear-gradient(135deg, #fff6dc, #ffd870)" },
          { id: "pixel-clouds", name: "Pixel Clouds", bg: "linear-gradient(180deg, #5eaef6, #ffe9b3)" },
          { id: "starry-dusk", name: "Starry Dusk", bg: "linear-gradient(180deg, #1b224f, #e8a45c)" }
        ];
        var wpGrid = el("div", { class: "theme-grid" });
        wallpapers.forEach(function (wp) {
          wpGrid.appendChild(el("button", {
            type: "button",
            class: "choice-card" + (s.wallpaper === wp.id && !s.customWallpaper ? " active" : ""),
            onClick: function () {
              window.Ultima.OS.setWallpaper(wp.id);
              window.Ultima.Sound.click();
              renderBody();
            }
          }, [
            el("div", { class: "choice-swatch", style: "background:" + wp.bg }),
            el("div", { text: wp.name })
          ]));
        });

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Window Theme" }),
          themeGrid
        ]));
        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Desktop Wallpaper" }),
          el("div", {
            style: "font-size:11px;color:var(--text-muted);",
            text: "All 4 built-in wallpapers are also saved as PNGs in Pictures/ so you can view them in SunView!"
          }),
          wpGrid,
          el("button", {
            type: "button",
            class: "ui-btn",
            style: "align-self:flex-start;",
            html: "&#128444; Save 4 Default Wallpapers to Pictures/",
            onClick: function () {
              window.Ultima.FS.saveDefaultWallpapersAsync()
                .then(function (res) {
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Added " + res.added + " wallpaper PNG(s) to Pictures/ (" + res.skipped + " already there).");
                })
                .catch(function (err) { window.Ultima.OS.toast(err.message); });
            }
          })
        ]));
        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Layout & Sound" }),
          el("div", { class: "settings-row" }, [
            el("span", { text: "Current OS Layout:" }),
            el("div", { style: "display:flex;gap:6px;" }, [
              el("button", {
                type: "button",
                class: "ui-btn" + (window.Ultima.OS.getMode() === "xp" ? " active" : ""),
                text: "Desktop",
                onClick: function () { window.Ultima.OS.setMode("xp"); }
              }),
              el("button", {
                type: "button",
                class: "ui-btn" + (window.Ultima.OS.getMode() === "dsi" ? " active" : ""),
                text: "Mobile",
                onClick: function () { window.Ultima.OS.setMode("dsi"); }
              }),
              el("button", {
                type: "button",
                class: "ui-btn",
                disabled: "disabled",
                title: "Steam Deck & Gamepad mode coming soon!",
                text: "Console (Soon)"
              })
            ])
          ]),
          el("div", { class: "settings-row" }, [
            el("span", { text: "UI Sound Effects & Boot Chime:" }),
            el("button", {
              type: "button",
              class: "ui-btn",
              text: "Reset Desktop Icon Positions",
              onClick: function () {
                if (window.Ultima.OS && window.Ultima.OS.resetDesktopLayout) {
                  window.Ultima.OS.resetDesktopLayout();
                }
              }
            }),
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-primary",
              html: "&#10024; Cursor Editor",
              onClick: function () { window.Ultima.OS.openApp("cursor"); }
            }),
            el("button", {
              type: "button",
              class: "ui-btn" + (s.soundEnabled ? " active" : ""),
              text: s.soundEnabled ? "Sound: ON" : "Sound: OFF",
              onClick: function () {
                window.Ultima.OS.toggleSound();
                renderBody();
              }
            })
          ])
        ]));
      }

      if (activeTab === "boot") {
        var bc = s.bootConfig;
        var waveLbl = el("span", { text: bc.waveStepMs + " ms / petal" });
        var cycLbl = el("span", { text: bc.cycles + " loop(s)" });
        var holdLbl = el("span", { text: bc.sunburstHoldMs + " ms" });

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Star Boot Animation Timing Lab (from notes2.gif)" }),
          el("div", { style: "display:flex;align-items:center;gap:12px;" }, [
            el("div", { html: window.Ultima.Logo.createSpinner(60) }),
            el("div", {
              style: "font-size:12px;color:var(--text-muted);line-height:1.45;",
              text: "Tweak the clockwise octagon wave speed, number of loops, and sunburst pop hold time — then hit Preview to test it live!"
            })
          ]),
          el("div", { class: "settings-row" }, [
            el("label", { text: "Petal Wave Speed:" }),
            waveLbl
          ]),
          el("input", {
            type: "range", min: "55", max: "240", step: "5", value: String(bc.waveStepMs),
            onInput: function (e) {
              bc.waveStepMs = Number(e.target.value);
              waveLbl.textContent = bc.waveStepMs + " ms / petal";
              window.Ultima.OS.saveBootConfig(bc);
            }
          }),
          el("div", { class: "settings-row" }, [
            el("label", { text: "Loading Spin Loops:" }),
            cycLbl
          ]),
          el("input", {
            type: "range", min: "1", max: "4", step: "1", value: String(bc.cycles),
            onInput: function (e) {
              bc.cycles = Number(e.target.value);
              cycLbl.textContent = bc.cycles + " loop(s)";
              window.Ultima.OS.saveBootConfig(bc);
            }
          }),
          el("div", { class: "settings-row" }, [
            el("label", { text: "Sunburst Hold Time:" }),
            holdLbl
          ]),
          el("input", {
            type: "range", min: "450", max: "2200", step: "50", value: String(bc.sunburstHoldMs),
            onInput: function (e) {
              bc.sunburstHoldMs = Number(e.target.value);
              holdLbl.textContent = bc.sunburstHoldMs + " ms";
              window.Ultima.OS.saveBootConfig(bc);
            }
          }),
          el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;align-items:center;" }, [
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-primary",
              style: "padding:7px 14px;",
              html: "&#10024; Preview Boot Screen Now",
              onClick: function () { window.Ultima.OS.replayBoot(); }
            }),
            el("button", {
              type: "button",
              class: "ui-btn",
              style: "padding:7px 14px;",
              html: "&#9211; Test Full Power-On",
              onClick: function () { window.Ultima.OS.powerOff(); }
            })
          ])
        ]));
      }

      if (activeTab === "drive") {
        var drive = window.Ultima.Drive;
        var connected = drive && drive.isConnected();
        var supported = drive && drive.isSupportedOrigin();
        var user = connected ? drive.getUser() : { email: "" };

        var statusCard = el("div", { class: "settings-card" });
        statusCard.appendChild(el("div", { class: "settings-row" }, [
          el("h3", { text: "Google Drive Sandbox (Path B • drive.file)" }),
          el("span", {
            class: "drive-status-pill" + (connected ? " is-connected" : ""),
            html: connected ? "&#9679; Connected" : "&#9679; Local Mode"
          })
        ]));

        if (!supported) {
          statusCard.appendChild(el("div", {
            class: "drive-setup-banner",
            html:
              "<b>Heads up:</b> Google Sign-In doesn't work when opened directly via <code>file://</code>.<br/>" +
              "To connect your real Google Drive, double-click <b><code>Start UltimaOS (v3).bat</code></b> inside the <code>v3/</code> folder so it opens at <code>http://localhost:8080</code>!"
          }));
        }

        if (connected) {
          statusCard.appendChild(el("div", {
            style: "font-size:12px;line-height:1.5;color:var(--text-main);",
            html:
              "Signed in as <b>" + (user.email || "Google User") + "</b>.<br/>" +
              "Every file you create, save, or drop is stored safely inside your own Google Drive's <b><code>UltimaOS/</code></b> folder (" + window.Ultima.FS.count() + " synced file(s)). " +
              "Google blocks UltimaOS from seeing or touching anything else in your Drive!"
          }));

          var btnMigrate = el("button", {
            type: "button",
            class: "ui-btn ui-btn-primary",
            html: "&#9729; Upload Local Files to Drive",
            onClick: function () {
              btnMigrate.disabled = true;
              btnMigrate.textContent = "Uploading...";
              window.Ultima.FS.migrateLocalToDrive()
                .then(function (res) {
                  btnMigrate.disabled = false;
                  btnMigrate.innerHTML = "&#9729; Upload Local Files to Drive";
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Uploaded " + res.uploaded + " file(s) to Drive (" + res.skipped + " skipped).");
                  renderBody();
                })
                .catch(function (err) {
                  btnMigrate.disabled = false;
                  btnMigrate.innerHTML = "&#9729; Upload Local Files to Drive";
                  window.Ultima.OS.toast(err.message);
                });
            }
          });

          statusCard.appendChild(el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;" }, [
            el("button", {
              type: "button",
              class: "ui-btn",
              html: "&#8635; Sync Now",
              onClick: function () {
                window.Ultima.FS.syncFromDrive()
                  .then(function () {
                    window.Ultima.Sound.save();
                    window.Ultima.OS.toast("Drive synced!");
                    renderBody();
                  })
                  .catch(function (err) { window.Ultima.OS.toast(err.message); });
              }
            }),
            btnMigrate,
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-danger",
              text: "Sign Out",
              onClick: function () {
                drive.disconnect();
                window.Ultima.OS.toast("Signed out — back in Local Mode.");
                renderBody();
              }
            })
          ]));
        } else {
          var clientIdInput = el("input", {
            class: "ui-input",
            type: "text",
            placeholder: "Paste OAuth Client ID (e.g. 12345-abc.apps.googleusercontent.com)",
            value: drive ? drive.getSavedClientId() : "",
            style: "width:100%;"
          });
          var btnConnect = el("button", {
            type: "button",
            class: "ui-btn ui-btn-primary",
            style: "align-self:flex-start;padding:7px 14px;",
            html: "&#9729; Sign in with Google",
            onClick: function () {
              btnConnect.disabled = true;
              btnConnect.textContent = "Connecting...";
              drive.connect(clientIdInput.value)
                .then(function (info) {
                  return window.Ultima.FS.syncFromDrive().then(function () { return info; });
                })
                .then(function (info) {
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Connected to Google Drive" + (info.email ? " as " + info.email : "") + "!");
                  renderBody();
                })
                .catch(function (err) {
                  btnConnect.disabled = false;
                  btnConnect.innerHTML = "&#9729; Sign in with Google";
                  window.Ultima.Sound.error();
                  window.Ultima.OS.toast(err.message);
                });
            }
          });

          statusCard.appendChild(el("div", {
            style: "font-size:12px;line-height:1.45;color:var(--text-muted);",
            html: "Currently using <b>Local Browser Storage</b> (" + window.Ultima.FS.count() + " file(s)). Paste your free Google OAuth Client ID below to connect your real <code>UltimaOS/</code> Drive folder:"
          }));
          statusCard.appendChild(clientIdInput);
          statusCard.appendChild(el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;align-items:center;" }, [
            btnConnect,
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-danger",
              text: "Reset Local Demo Files",
              onClick: function () {
                window.Ultima.FS.resetDemo();
                window.Ultima.OS.toast("Demo files restored!");
                renderBody();
              }
            })
          ]));
        }

        body.appendChild(statusCard);

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "One-Time Free Google Cloud Setup (5 Steps)" }),
          el("ol", {
            class: "drive-steps",
            html:
              "<li>Open <b>console.cloud.google.com</b> &rarr; create a free project named <code>UltimaOS</code>.</li>" +
              "<li>Go to <b>APIs &amp; Services &rarr; Library</b> &rarr; enable <b>Google Drive API</b>.</li>" +
              "<li>Go to <b>Google Auth Platform / OAuth consent screen</b> &rarr; choose <b>External</b>, fill app name + your email, add scope <code>.../auth/drive.file</code>, and add your own Google email under <b>Test users</b>.</li>" +
              "<li>Go to <b>Credentials &rarr; Create Credentials &rarr; OAuth client ID</b> &rarr; choose <b>Web application</b> &rarr; under <b>Authorized JavaScript origins</b> add <code>http://localhost:8080</code>.</li>" +
              "<li>Copy the generated <b>Client ID</b>, paste it above, and click <b>Sign in with Google</b>!</li>"
          })
        ]));
      }
    }

    container.appendChild(tabBar);
    container.appendChild(body);
    renderTabBar();
    renderBody();
  }

  function renderModuleApp(globalKey, scriptPath, container, args) {
    if (window.Ultima[globalKey] && typeof window.Ultima[globalKey].render === "function") {
      return window.Ultima[globalKey].render(container, args);
    }
    var msg = el("div", {
      class: "app-error-box",
      text: "Loading " + globalKey + "..."
    });
    container.appendChild(msg);
    var activeCleanup = null;
    var cancelled = false;
    var script = document.createElement("script");
    script.src = scriptPath;
    script.onload = function () {
      if (cancelled) return;
      if (window.Ultima[globalKey] && typeof window.Ultima[globalKey].render === "function") {
        container.innerHTML = "";
        try {
          var c = window.Ultima[globalKey].render(container, args);
          if (typeof c === "function") activeCleanup = c;
        } catch (err) {
          container.innerHTML = "";
          container.appendChild(el("div", {
            class: "app-error-box",
            text: "Could not start " + globalKey + ": " + (err && err.message ? err.message : String(err))
          }));
        }
      } else {
        msg.textContent = "Could not load " + globalKey + ". Please hard-refresh the page (Ctrl+Shift+R).";
      }
    };
    script.onerror = function () {
      if (cancelled) return;
      msg.textContent = "Missing " + scriptPath + "! Make sure you uploaded all files from v3/js/, then refresh.";
    };
    document.head.appendChild(script);
    return function () {
      cancelled = true;
      if (activeCleanup) {
        try { activeCleanup(); } catch (e) {}
      }
    };
  }

  function renderSunPaintAdvance(container, args) {
    var src = "sunpaint-advance/index.html?v=4.12" +
      (args && args.fileId ? "&fileId=" + encodeURIComponent(args.fileId) : "");
    var wrap = el("div", { class: "spa-embed-wrap" }, [
      el("iframe", {
        class: "spa-embed-frame",
        src: src,
        title: "SunPaint Advance"
      })
    ]);
    container.appendChild(wrap);
  }

  window.Ultima.openFile = openFileInApp;
  window.Ultima.Icons = ICONS;

  window.Ultima.Apps = {
    explorer: {
      id: "explorer",
      name: "SunExplorer",
      tagline: "Browse & organize files inside your UltimaOS/ sandbox.",
      iconSvg: ICONS.explorer,
      defaultSize: { w: 660, h: 430 },
      render: renderExplorer
    },
    notes: {
      id: "notes",
      name: "SunNotes",
      tagline: "Notepad with File menu (New / Open / Save / Save As).",
      iconSvg: ICONS.notes,
      defaultSize: { w: 500, h: 360 },
      render: renderNotes
    },
    paint: {
      id: "paint",
      name: "SunPaint",
      tagline: "3-layer pixel paint, frame animation, timelapse & GIF export!",
      iconSvg: ICONS.paint,
      defaultSize: { w: 660, h: 540 },
      render: renderPaint
    },
    sunpaintadv: {
      id: "sunpaintadv",
      name: "SunPaint Advance",
      tagline: "Vector art, timeline animation, symbols, audio & HTML5 studio!",
      iconSvg: ICONS.sunpaintadv,
      defaultSize: { w: 960, h: 640 },
      render: renderSunPaintAdvance
    },
    suntile: {
      id: "suntile",
      name: "SunTile",
      tagline: "Tile art, indexed palettes, doors & Godot .tscn map editor!",
      iconSvg: ICONS.suntile,
      defaultSize: { w: 720, h: 620 },
      render: function (container, args) {
        return renderModuleApp("SunTile", "js/suntile.js?v=4.0", container, args);
      }
    },
    cursor: {
      id: "cursor",
      name: "SunCursor",
      tagline: "Draw custom 32×32 cursors with twinkling glitter trails!",
      iconSvg: ICONS.cursor,
      defaultSize: { w: 640, h: 480 },
      render: function (container, args) {
        return renderModuleApp("Cursor", "js/cursor.js?v=4.0", container, args);
      }
    },
    voxdaw: {
      id: "voxdaw",
      name: "VoxDAW",
      tagline: "Multi-track piano roll DAW + vocal synth & WAV export!",
      iconSvg: ICONS.voxdaw,
      defaultSize: { w: 780, h: 520 },
      render: function (container, args) {
        return renderModuleApp("VoxDAW", "js/voxdaw.js?v=4.0", container, args);
      }
    },
    ssmm: {
      id: "ssmm",
      name: "SSMM",
      tagline: "SunSoft Movie Maker — clips, FX, titles, GIF & video!",
      iconSvg: ICONS.ssmm,
      defaultSize: { w: 880, h: 580 },
      render: function (container, args) {
        return renderModuleApp("SSMM", "js/ssmm.js?v=4.0", container, args);
      }
    },
    meadow3d: {
      id: "meadow3d",
      name: "Meadow3D",
      tagline: "Low-poly 3D modeler, posing, keyframes, GIF & .OBJ!",
      iconSvg: ICONS.meadow3d,
      defaultSize: { w: 880, h: 580 },
      render: function (container, args) {
        return renderModuleApp("Meadow3D", "js/meadow3d.js?v=4.0", container, args);
      }
    },
    sunscreen: {
      id: "sunscreen",
      name: "SunScreen",
      tagline: "In-page screen recorder (full UltimaOS UI & audio only!)",
      iconSvg: ICONS.sunscreen,
      defaultSize: { w: 470, h: 480 },
      render: function (container, args) {
        return renderModuleApp("Sunscreen", "js/sunscreen.js?v=4.0", container, args);
      }
    },
    smp: {
      id: "smp",
      name: "SMP",
      tagline: "Sunflower Media Player — play recorded & imported videos!",
      iconSvg: ICONS.smp,
      defaultSize: { w: 720, h: 500 },
      render: function (container, args) {
        return renderModuleApp("SMP", "js/smp.js?v=4.0", container, args);
      }
    },
    sunflap: {
      id: "sunflap",
      name: "SunFlap",
      tagline: "Flap your sunbird past tall sunflower stalks!",
      iconSvg: ICONS.sunflap,
      defaultSize: { w: 450, h: 580 },
      render: function (container) {
        return window.Ultima.Arcade && window.Ultima.Arcade.renderSunFlap
          ? window.Ultima.Arcade.renderSunFlap(container)
          : renderModuleApp("Arcade", "js/arcade.js?v=4.0", container);
      }
    },
    sunnyhop: {
      id: "sunnyhop",
      name: "SunnyHop",
      tagline: "3-level platformer with Game Boy-style mobile controls!",
      iconSvg: ICONS.sunnyhop,
      defaultSize: { w: 540, h: 400 },
      render: function (container) {
        return window.Ultima.Arcade && window.Ultima.Arcade.renderSunnyHop
          ? window.Ultima.Arcade.renderSunnyHop(container)
          : renderModuleApp("Arcade", "js/arcade.js?v=4.0", container);
      }
    },
    photos: {
      id: "photos",
      name: "SunView",
      tagline: "View drawings, animated GIFs & photos, or set wallpaper.",
      iconSvg: ICONS.photos,
      defaultSize: { w: 560, h: 430 },
      render: renderPhotos
    },
    media: {
      id: "media",
      name: "BoomBox",
      tagline: "Loop, shuffle, playlists & visualizer for your music!",
      iconSvg: ICONS.media,
      defaultSize: { w: 480, h: 430 },
      render: renderMedia
    },
    minesweeper: {
      id: "minesweeper",
      name: "SunSweeper",
      tagline: "Classic Minesweeper with safe first click & Flag Mode!",
      iconSvg: ICONS.minesweeper,
      defaultSize: { w: 460, h: 490 },
      render: function (container) {
        return window.Ultima.Games.renderMinesweeper(container);
      }
    },
    solitaire: {
      id: "solitaire",
      name: "SunSolitaire",
      tagline: "Cozy Klondike Solitaire with Undo & Auto-Foundation!",
      iconSvg: ICONS.solitaire,
      defaultSize: { w: 660, h: 520 },
      render: function (container) {
        return window.Ultima.Games.renderSolitaire(container);
      }
    },
    settings: {
      id: "settings",
      name: "Settings",
      tagline: "Google Drive sync, themes, wallpapers & Boot Lab!",
      iconSvg: ICONS.settings,
      defaultSize: { w: 540, h: 490 },
      render: renderSettings
    }
  };
})();
