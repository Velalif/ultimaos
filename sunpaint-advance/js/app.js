/* =========================================================================
   SunPaint Advance — Vector & HTML5 Animation Studio Controller
   Cross-platform Windows & Linux, zero build step, zero external deps
   - 3-mode Vector Eraser (Up to Intersection / Touched / Whole Line)
   - Multi-Select (Shift+Click & click-drag marquee)
   - Drag-scrubbable Timeline + Scrub Audio toggle
   - Library Folders + Convert-to-Symbol modal (Unified Symbol timelines)
   - Uncapped Stage Width & Height
   - V-Cam (camera box) & Layer Masking
   ========================================================================= */
(function () {
  var Vec = window.SPA.Vector;
  var RT = window.SPA.Runtime;
  var Demos = window.SPA.Demos;

  var project = Demos.createBlankProject();
  RT.normalizeProject(project);
  var editStack = []; // [{ symbolId, parentFrame, parentLayerIdx }]
  var activeLayerIdx = 0;
  var curFrame = 1;
  var tool = "select"; // select | subselect | brush | fillbrush | eraser | line | rect | oval | fill | text | pick | hand
  var selectTransformMode = "scale"; // "scale" | "rotate"
  var selectedIds = [];
  var itemClipboard = [];
  var selectedNodeIdx = -1;
  var zoom = 1;
  var currentRenderScale = 1;
  var renderRafPending = false;
  var bitmapCanvasCache = {}; // kfId -> { canvas, dataUrl }
  var onionSkin = false;
  var scrubAudio = true;
  var camView = false;
  var collapsedFolders = {};
  var playing = false;
  var playTimer = null;
  var undoStack = [];
  var redoStack = [];
  var activePlayer = null;
  var CELL_W = 14;
  var scrubbing = false;
  var eraserCursor = null;
  var draggedLayerIdx = -1;
  var draggedSymbolId = null;
  var replaceAudioLayerRef = null;
  var symModalBlankMode = false;
  var strokeColorVal = "#2d1b0b";
  var fillColorVal = "#f7c948";
  var strokeColorEl = { get value() { return strokeColorVal; }, set value(v) { strokeColorVal = v || "#2d1b0b"; refreshColorSwatches(); } };
  var fillColorEl = { get value() { return fillColorVal; }, set value(v) { fillColorVal = v || "#f7c948"; refreshColorSwatches(); } };

  // DOM refs
  var stageCanvas = document.getElementById("stage-canvas");
  var stageCtx = stageCanvas.getContext("2d");
  var stageViewport = document.getElementById("stage-viewport");
  var breadcrumbBar = document.getElementById("edit-breadcrumb-bar");
  var layerHeaders = document.getElementById("layer-headers");
  var tlGridInner = document.getElementById("tl-grid-inner");
  var propsBody = document.getElementById("props-body");
  var libraryBody = document.getElementById("library-body");
  var toastEl = document.getElementById("spa-toast");
  var toastTimer = null;
  var projPill = document.getElementById("project-name-lbl");
  var frameStatus = document.getElementById("frame-status-lbl");
  var fpsSelect = document.getElementById("fps-select");
  var totalFramesInput = document.getElementById("total-frames-input");
  var zoomLbl = document.getElementById("zoom-lbl");
  var pbMarqueeEl = document.getElementById("pasteboard-marquee");
  var strokeSwatchBtn = document.getElementById("stroke-swatch-btn");
  var strokeSwatchFill = document.getElementById("stroke-swatch-fill");
  var fillSwatchBtn = document.getElementById("fill-swatch-btn");
  var fillSwatchFill = document.getElementById("fill-swatch-fill");
  var pickTargetsRow = document.getElementById("pick-targets-row");
  var pickApplyStrokeEl = document.getElementById("pick-apply-stroke");
  var pickApplyFillEl = document.getElementById("pick-apply-fill");
  var fillNoneEl = document.getElementById("fill-none");
  var strokeNoneEl = document.getElementById("stroke-none");
  var strokeWidthEl = document.getElementById("stroke-width");
  var brushSmoothEl = document.getElementById("brush-smooth");
  var pressureEnabledEl = document.getElementById("pressure-enabled");

  function refreshColorSwatches() {
    if (strokeSwatchFill) strokeSwatchFill.style.background = (strokeNoneEl && strokeNoneEl.checked) ? "transparent" : strokeColorVal;
    if (fillSwatchFill) fillSwatchFill.style.background = (fillNoneEl && fillNoneEl.checked) ? "transparent" : fillColorVal;
  }

  /* ---------------- Custom HSV + Opacity Color Picker ---------------- */
  function parseColorToRgba(str) {
    var s = String(str || "").trim();
    var m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (m) {
      return {
        r: Math.max(0, Math.min(255, Math.round(Number(m[1])))),
        g: Math.max(0, Math.min(255, Math.round(Number(m[2])))),
        b: Math.max(0, Math.min(255, Math.round(Number(m[3])))),
        a: m[4] != null ? Math.max(0, Math.min(1, Number(m[4]))) : 1
      };
    }
    var h = s.replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (/^[0-9a-f]{6}$/i.test(h)) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: 1
      };
    }
    if (/^[0-9a-f]{8}$/i.test(h)) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: Math.round((parseInt(h.slice(6, 8), 16) / 255) * 100) / 100
      };
    }
    return { r: 247, g: 201, b: 72, a: 1 };
  }

  function rgbaToCss(r, g, b, a) {
    a = Math.max(0, Math.min(1, Math.round(a * 100) / 100));
    if (a >= 0.995) {
      return "#" + [r, g, b].map(function (n) { return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"); }).join("");
    }
    return "rgba(" + Math.round(r) + "," + Math.round(g) + "," + Math.round(b) + "," + a + ")";
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var d = max - min;
    var h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h = Math.round(h * 60);
      if (h < 0) h += 360;
    }
    var s = max === 0 ? 0 : d / max;
    return { h: h, s: s, v: max };
  }

  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    var c = v * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = v - c;
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
  }

  var CP_PRESETS = [
    "#000000", "#2d1b0b", "#6b7280", "#ffffff", "#ef4444", "#f97316", "#f7c948", "#fde047",
    "#22c55e", "#10b981", "#06b6d4", "#3b82f6", "#6366f1", "#a855f7", "#ec4899", "rgba(0,0,0,0.4)"
  ];

  function openColorPicker(initialColor, title, onLiveChange) {
    return new Promise(function (resolve) {
      var modal = document.getElementById("spa-color-modal");
      var titleEl = document.getElementById("spa-cp-title");
      var svWrap = document.getElementById("cp-sv-wrap");
      var svCanvas = document.getElementById("cp-sv-canvas");
      var svDot = document.getElementById("cp-sv-dot");
      var hueEl = document.getElementById("cp-hue");
      var hueVal = document.getElementById("cp-hue-val");
      var alphaEl = document.getElementById("cp-alpha");
      var alphaVal = document.getElementById("cp-alpha-val");
      var prevFill = document.getElementById("cp-prev-fill");
      var hexEl = document.getElementById("cp-hex");
      var presetsEl = document.getElementById("cp-presets");
      var btnOk = document.getElementById("btn-cp-ok");
      var btnCancel = document.getElementById("btn-cp-cancel");
      var btnClose = document.getElementById("btn-cp-close");
      if (!modal || !svCanvas || !hueEl || !alphaEl) { resolve(null); return; }

      var startRgba = parseColorToRgba(initialColor);
      var hsv = rgbToHsv(startRgba.r, startRgba.g, startRgba.b);
      var alpha = startRgba.a;
      if (titleEl) titleEl.textContent = title || "Color Picker";

      var svCtx = svCanvas.getContext("2d");
      function drawSv() {
        var W = svCanvas.width, H = svCanvas.height;
        var base = hsvToRgb(hsv.h, 1, 1);
        svCtx.fillStyle = "rgb(" + base.r + "," + base.g + "," + base.b + ")";
        svCtx.fillRect(0, 0, W, H);
        var wGrad = svCtx.createLinearGradient(0, 0, W, 0);
        wGrad.addColorStop(0, "rgba(255,255,255,1)");
        wGrad.addColorStop(1, "rgba(255,255,255,0)");
        svCtx.fillStyle = wGrad;
        svCtx.fillRect(0, 0, W, H);
        var bGrad = svCtx.createLinearGradient(0, 0, 0, H);
        bGrad.addColorStop(0, "rgba(0,0,0,0)");
        bGrad.addColorStop(1, "rgba(0,0,0,1)");
        svCtx.fillStyle = bGrad;
        svCtx.fillRect(0, 0, W, H);
        svDot.style.left = Math.round(hsv.s * 100) + "%";
        svDot.style.top = Math.round((1 - hsv.v) * 100) + "%";
      }

      function currentCss() {
        var rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
        return rgbaToCss(rgb.r, rgb.g, rgb.b, alpha);
      }

      function updateUI(skipHex) {
        hueEl.value = String(Math.round(hsv.h));
        hueVal.textContent = Math.round(hsv.h) + "°";
        alphaEl.value = String(Math.round(alpha * 100));
        alphaVal.textContent = Math.round(alpha * 100) + "%";
        var css = currentCss();
        prevFill.style.background = css;
        if (!skipHex) hexEl.value = css;
        var rgbHue = hsvToRgb(hsv.h, 1, 1);
        alphaEl.style.accentColor = "rgb(" + rgbHue.r + "," + rgbHue.g + "," + rgbHue.b + ")";
        hueEl.style.background = "linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)";
        drawSv();
        if (typeof onLiveChange === "function") onLiveChange(css);
      }

      presetsEl.innerHTML = "";
      CP_PRESETS.forEach(function (pc) {
        var pb = document.createElement("button");
        pb.type = "button";
        pb.className = "spa-cp-preset";
        pb.style.background = pc;
        pb.title = pc;
        pb.addEventListener("click", function () {
          var rg = parseColorToRgba(pc);
          hsv = rgbToHsv(rg.r, rg.g, rg.b);
          alpha = rg.a;
          updateUI(false);
        });
        presetsEl.appendChild(pb);
      });

      var svDragging = false;
      function pickSv(e) {
        var r = svCanvas.getBoundingClientRect();
        hsv.s = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)));
        hsv.v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / (r.height || 1)));
        updateUI(false);
      }
      function onSvDown(e) { e.preventDefault(); svDragging = true; try { svWrap.setPointerCapture(e.pointerId); } catch (err) {} pickSv(e); }
      function onSvMove(e) { if (svDragging) pickSv(e); }
      function onSvUp() { svDragging = false; }
      function onHue() { hsv.h = Number(hueEl.value) || 0; updateUI(false); }
      function onAlpha() { alpha = Math.max(0, Math.min(1, Number(alphaEl.value) / 100)); updateUI(false); }
      function onHex() {
        var rg = parseColorToRgba(hexEl.value);
        hsv = rgbToHsv(rg.r, rg.g, rg.b);
        alpha = rg.a;
        updateUI(true);
      }

      var done = false;
      function finish(val) {
        if (done) return;
        done = true;
        modal.classList.add("hidden");
        svWrap.removeEventListener("pointerdown", onSvDown);
        svWrap.removeEventListener("pointermove", onSvMove);
        svWrap.removeEventListener("pointerup", onSvUp);
        svWrap.removeEventListener("pointercancel", onSvUp);
        hueEl.removeEventListener("input", onHue);
        alphaEl.removeEventListener("input", onAlpha);
        hexEl.removeEventListener("change", onHex);
        btnOk.removeEventListener("click", onOk);
        btnCancel.removeEventListener("click", onCancel);
        btnClose.removeEventListener("click", onCancel);
        modal.removeEventListener("click", onBackdrop);
        document.removeEventListener("keydown", onKey, true);
        resolve(val);
      }
      function onOk() { finish(currentCss()); }
      function onCancel() { finish(null); }
      function onBackdrop(e) { if (e.target === modal) finish(null); }
      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); }
        else if (e.key === "Enter" && e.target !== hexEl) { e.preventDefault(); e.stopPropagation(); finish(currentCss()); }
      }

      svWrap.addEventListener("pointerdown", onSvDown);
      svWrap.addEventListener("pointermove", onSvMove);
      svWrap.addEventListener("pointerup", onSvUp);
      svWrap.addEventListener("pointercancel", onSvUp);
      hueEl.addEventListener("input", onHue);
      alphaEl.addEventListener("input", onAlpha);
      hexEl.addEventListener("change", onHex);
      btnOk.addEventListener("click", onOk);
      btnCancel.addEventListener("click", onCancel);
      btnClose.addEventListener("click", onCancel);
      modal.addEventListener("click", onBackdrop);
      document.addEventListener("keydown", onKey, true);

      updateUI(false);
      modal.classList.remove("hidden");
    });
  }

  function applyColorChangeToSelection(patch) {
    if (!selectedIds.length) return;
    var layer = getActiveLayer();
    if (!layer || layer.role === "audio" || layer.locked || !layer.visible) return;
    var kf = getOrCreateKeyframe(layer, curFrame, true);
    var changed = false;
    kf.items.forEach(function (it) {
      if (selectedIds.indexOf(it.id) === -1) return;
      if (patch.strokeColor !== undefined && (it.type === "stroke" || it.type === "line" || it.type === "rect" || it.type === "oval")) {
        it.strokeColor = patch.strokeColor;
        changed = true;
      }
      if (patch.strokeWidth !== undefined && (it.type === "stroke" || it.type === "line" || it.type === "rect" || it.type === "oval")) {
        it.strokeWidth = patch.strokeWidth;
        changed = true;
      }
      if (patch.fillColor !== undefined) {
        if (it.type === "fill" || it.type === "rect" || it.type === "oval") {
          it.fillColor = patch.fillColor;
          changed = true;
        } else if (it.type === "text" && patch.fillColor !== "none") {
          it.color = patch.fillColor;
          changed = true;
        }
      }
    });
    if (changed) {
      renderStage();
      renderProps();
    }
  }

  refreshColorSwatches();
  var pressureMinEl = document.getElementById("pressure-min");
  var gapCloseEl = document.getElementById("gap-close-select");
  var fillAllLayersEl = document.getElementById("fill-all-layers");
  var eraserModeEl = document.getElementById("eraser-mode-select");
  var eraserSizeEl = document.getElementById("eraser-size");

  function setStatus(html) {
    if (!toastEl) return;
    toastEl.innerHTML = html;
    toastEl.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.add("hidden");
    }, 2600);
  }

  function spaPrompt(message, defaultVal, title) {
    return new Promise(function (resolve) {
      var modal = document.getElementById("spa-prompt-modal");
      var titleEl = document.getElementById("spa-prompt-title");
      var msgEl = document.getElementById("spa-prompt-msg");
      var inputEl = document.getElementById("spa-prompt-input");
      var btnOk = document.getElementById("btn-spa-prompt-ok");
      var btnCancel = document.getElementById("btn-spa-prompt-cancel");
      var btnClose = document.getElementById("btn-spa-prompt-close");
      if (!modal || !inputEl || !btnOk || !btnCancel || !btnClose) {
        resolve(null);
        return;
      }

      if (titleEl) titleEl.textContent = title || "SunPaint Advance";
      if (msgEl) msgEl.textContent = message || "";
      inputEl.value = defaultVal != null ? String(defaultVal) : "";
      modal.classList.remove("hidden");

      var done = false;
      function cleanup(val) {
        if (done) return;
        done = true;
        modal.classList.add("hidden");
        btnOk.removeEventListener("click", onOk);
        btnCancel.removeEventListener("click", onCancel);
        btnClose.removeEventListener("click", onCancel);
        modal.removeEventListener("click", onBackdrop);
        document.removeEventListener("keydown", onKey, true);
        resolve(val);
      }
      function onOk() { cleanup(inputEl.value); }
      function onCancel() { cleanup(null); }
      function onBackdrop(e) { if (e.target === modal) cleanup(null); }
      function onKey(e) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          cleanup(null);
        } else if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          cleanup(inputEl.value);
        }
      }

      btnOk.addEventListener("click", onOk);
      btnCancel.addEventListener("click", onCancel);
      btnClose.addEventListener("click", onCancel);
      modal.addEventListener("click", onBackdrop);
      document.addEventListener("keydown", onKey, true);
      setTimeout(function () {
        if (!done) {
          inputEl.focus();
          try { inputEl.select(); } catch (e) {}
        }
      }, 0);
    });
  }

  function snapshot() {
    return JSON.stringify(project);
  }

  var AUTOSAVE_KEY = "ultimaos_spa_autosave_v1";
  var activeDriveFileId = null;
  var activeDriveFolder = "Projects";
  var isDirty = false;
  var autoBackupFile = true;
  var autosaveTimer = null;

  function getHostUltima() {
    try {
      if (window.parent && window.parent !== window && window.parent.Ultima) {
        return window.parent.Ultima;
      }
    } catch (e) {}
    return null;
  }

  function getHostFS() {
    var h = getHostUltima();
    return (h && h.FS) ? h.FS : null;
  }

  function makeBackupName(rawName) {
    var clean = String(rawName || "Untitled.spa").trim() || "Untitled.spa";
    if (!/\.spa$/i.test(clean)) clean += ".spa";
    var stem = clean.replace(/\.spa$/i, "").replace(/_1$/, "");
    return (stem || "Untitled") + "_1.spa";
  }

  function writeRecoverySnapshot() {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
        savedAt: Date.now(),
        name: project.name || "Untitled.spa",
        data: project
      }));
    } catch (e) {}
  }

  function clearRecoverySnapshot() {
    try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) {}
  }

  function saveBlenderBackupFile() {
    var hfs = getHostFS();
    if (!hfs) return;
    var backupName = makeBackupName(project.name);
    var destFolder = activeDriveFolder || "Projects";
    hfs.writeAsync(destFolder, backupName, "text", JSON.stringify(project), null)
      .then(function () {
        setStatus("Auto+1 backup saved: <b>" + backupName + "</b>");
      })
      .catch(function () {});
  }

  function saveToUltimaOS(forceSaveAs) {
    function finishDownload(dlName) {
      if (!dlName || !dlName.trim()) return;
      var clean = dlName.trim();
      if (!/\.spa$/i.test(clean)) clean += ".spa";
      project.name = clean;
      downloadFile(project.name, JSON.stringify(project, null, 2), "application/json");
      isDirty = false;
      clearRecoverySnapshot();
      renderStage();
    }

    function commitHostSave(fname) {
      if (!fname || !fname.trim()) return;
      fname = fname.trim();
      if (!/\.spa$/i.test(fname)) fname += ".spa";
      project.name = fname;

      var destFolder = activeDriveFolder || "Projects";
      var targetId = forceSaveAs ? null : activeDriveFileId;
      var modeLbl = hfs.getBackendMode && hfs.getBackendMode() === "drive" ? "Drive" : "Local";
      setStatus("Saving <b>" + fname + "</b> to UltimaOS/" + destFolder + "/ (" + modeLbl + ")...");
      hfs.writeAsync(destFolder, fname, "text", JSON.stringify(project), targetId)
        .then(function (saved) {
          activeDriveFileId = saved.id;
          activeDriveFolder = saved.folder || destFolder;
          isDirty = false;
          clearRecoverySnapshot();
          var host = getHostUltima();
          if (host && host.Sound && host.Sound.save) host.Sound.save();
          if (host && host.OS && host.OS.toast) host.OS.toast("Saved " + saved.name + " to " + activeDriveFolder + "/ (" + modeLbl + ")!");
          setStatus("Saved <b>" + saved.name + "</b> to UltimaOS/" + activeDriveFolder + "/ (" + modeLbl + ")!");
          renderStage();
        })
        .catch(function (err) {
          setStatus("Save failed: " + (err && err.message ? err.message : err));
        });
    }

    var hfs = getHostFS();
    var host = getHostUltima();
    if (!hfs) {
      // Standalone mode fallback: download .spa to device
      if (forceSaveAs) {
        spaPrompt("Save SunPaint Advance project as:", project.name || "Untitled.spa", "Save Project")
          .then(function (dlName) { finishDownload(dlName); });
      } else {
        finishDownload(project.name || "Untitled.spa");
      }
      return;
    }

    var needPrompt = forceSaveAs || (!activeDriveFileId && (!project.name || project.name === "Untitled.spa"));
    var fname = project.name || "MyAnimation.spa";
    if (needPrompt) {
      if (host && host.UI && typeof host.UI.saveFileDialog === "function") {
        host.UI.saveFileDialog({
          title: "Save SunPaint Advance (.spa)",
          defaultFolder: activeDriveFolder || "Projects",
          defaultName: fname,
          extension: ".spa",
          okLabel: "Save"
        }).then(function (res) {
          if (!res) return;
          activeDriveFolder = res.folder || "Projects";
          commitHostSave(res.name);
        });
        return;
      }
      spaPrompt("Save project as (inside UltimaOS/" + (activeDriveFolder || "Projects") + "/):", fname, "Save to UltimaOS")
        .then(function (inp) { commitHostSave(inp); });
      return;
    }
    commitHostSave(fname);
  }

  function loadProjectFromHostFile(fileId) {
    var hfs = getHostFS();
    if (!hfs || !fileId) return;
    setStatus("Opening project from UltimaOS...");
    hfs.readAsync(fileId).then(function (full) {
      if (!full || !full.content) throw new Error("Empty or unreadable project file.");
      var parsed = JSON.parse(String(full.content));
      if (!parsed || !Array.isArray(parsed.layers)) throw new Error("Invalid .spa file.");
      stopPlay();
      editStack = [];
      project = RT.normalizeProject(parsed);
      activeDriveFileId = full.id;
      activeDriveFolder = full.folder || "Projects";
      activeLayerIdx = 0;
      curFrame = 1;
      selectedIds = [];
      undoStack = [];
      redoStack = [];
      isDirty = false;
      clearRecoverySnapshot();
      RT.preloadProjectAudio(project, function () { renderTimeline(); renderProps(); });
      renderAll();
      setStatus("Opened <b>" + project.name + "</b> from UltimaOS/" + activeDriveFolder + "/!");
    }).catch(function (err) {
      setStatus("Could not open .spa: " + (err && err.message ? err.message : err));
    });
  }

  function openDriveModal() {
    var hfs = getHostFS();
    var host = getHostUltima();
    if (host && host.UI && typeof host.UI.openFileDialog === "function") {
      host.UI.openFileDialog({
        title: "Open SunPaint Advance Project (.spa)",
        startFolder: activeDriveFolder || "Projects",
        filter: function (f) { return /\.spa$/i.test(f.name || ""); },
        okLabel: "Open"
      }).then(function (file) {
        if (file) loadProjectFromHostFile(file.id);
      });
      return;
    }
    var modal = document.getElementById("drive-open-modal");
    var listEl = document.getElementById("drive-open-list");
    var titleEl = document.getElementById("drive-open-title");
    if (!hfs || !modal || !listEl) return;
    var isDrive = hfs.getBackendMode && hfs.getBackendMode() === "drive";
    if (titleEl) titleEl.textContent = isDrive ? "📂 Open .spa from Google Drive" : "📂 Open .spa from UltimaOS (Local)";
    listEl.innerHTML = "";
    var all = (hfs.list ? hfs.list() : []).filter(function (f) {
      return f.folder !== "Recycle Bin" && /\.spa$/i.test(f.name || "");
    });
    if (!all.length) {
      var empty = document.createElement("div");
      empty.className = "spa-hint";
      empty.textContent = "No .spa projects saved in UltimaOS yet! Click Save in the top bar to save one to Projects/.";
      listEl.appendChild(empty);
    } else {
      all.forEach(function (f) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "spa-drive-row";
        var nameSpan = document.createElement("span");
        nameSpan.textContent = "📄 " + f.name;
        var fSpan = document.createElement("span");
        fSpan.className = "spa-drive-folder";
        fSpan.textContent = "UltimaOS/" + f.folder + "/";
        btn.appendChild(nameSpan);
        btn.appendChild(fSpan);
        btn.addEventListener("click", function () {
          modal.classList.add("hidden");
          loadProjectFromHostFile(f.id);
        });
        listEl.appendChild(btn);
      });
    }
    modal.classList.remove("hidden");
  }

  function checkRecoverySnapshot() {
    var bar = document.getElementById("spa-recovery-bar");
    if (!bar || activeDriveFileId) return;
    try {
      var raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || !Array.isArray(parsed.data.layers)) return;
      var stamp = parsed.savedAt ? new Date(parsed.savedAt).toLocaleTimeString() : "earlier";
      bar.innerHTML = "";
      var lbl = document.createElement("span");
      lbl.textContent = "Autosave found (" + (parsed.name || "Untitled.spa") + " @ " + stamp + "):";
      var btnRestore = document.createElement("button");
      btnRestore.type = "button";
      btnRestore.className = "spa-btn spa-btn-gold";
      btnRestore.textContent = "♻ Restore Autosave";
      btnRestore.addEventListener("click", function () {
        stopPlay();
        editStack = [];
        project = RT.normalizeProject(parsed.data);
        activeLayerIdx = 0;
        curFrame = 1;
        selectedIds = [];
        undoStack = [];
        redoStack = [];
        RT.preloadProjectAudio(project, function () { renderTimeline(); renderProps(); });
        bar.classList.add("hidden");
        renderAll();
        setStatus("Restored autosave <b>" + (project.name || "Untitled.spa") + "</b>!");
      });
      var btnDismiss = document.createElement("button");
      btnDismiss.type = "button";
      btnDismiss.className = "spa-btn";
      btnDismiss.textContent = "Dismiss";
      btnDismiss.addEventListener("click", function () {
        clearRecoverySnapshot();
        bar.classList.add("hidden");
      });
      bar.appendChild(lbl);
      bar.appendChild(btnRestore);
      bar.appendChild(btnDismiss);
      bar.classList.remove("hidden");
    } catch (e) {}
  }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 30) undoStack.shift();
    redoStack = [];
    isDirty = true;
  }

  function validateEditStack() {
    for (var i = 0; i < editStack.length; i++) {
      if (!project.library || !project.library[editStack[i].symbolId]) {
        editStack = editStack.slice(0, i);
        break;
      }
    }
  }

  function undo() {
    if (!undoStack.length) return;
    RT.stopAudioPlayback();
    redoStack.push(snapshot());
    project = JSON.parse(undoStack.pop());
    RT.normalizeProject(project);
    validateEditStack();
    clampSelection();
    RT.preloadProjectAudio(project, function () { renderTimeline(); renderProps(); });
    renderAll();
    setStatus("Undid last action.");
  }

  function redo() {
    if (!redoStack.length) return;
    RT.stopAudioPlayback();
    undoStack.push(snapshot());
    project = JSON.parse(redoStack.pop());
    RT.normalizeProject(project);
    validateEditStack();
    clampSelection();
    RT.preloadProjectAudio(project, function () { renderTimeline(); renderProps(); });
    renderAll();
    setStatus("Redid action.");
  }

  function isEditingSymbol() {
    return editStack.length > 0 && !!(project.library && project.library[editStack[editStack.length - 1].symbolId]);
  }

  function getEditingSymbol() {
    if (!isEditingSymbol()) return null;
    var sym = project.library[editStack[editStack.length - 1].symbolId];
    return RT.normalizeSymbol(sym);
  }

  function getActiveTimeline() {
    return getEditingSymbol() || project;
  }

  function getStageOrigin() {
    return isEditingSymbol()
      ? { x: (project.width || 550) / 2, y: (project.height || 400) / 2 }
      : { x: 0, y: 0 };
  }

  function enterSymbol(symId) {
    if (!project.library || !project.library[symId]) return;
    stopPlay();
    var sym = RT.normalizeSymbol(project.library[symId]);
    editStack.push({ symbolId: symId, parentFrame: curFrame, parentLayerIdx: activeLayerIdx });
    activeLayerIdx = 0;
    curFrame = 1;
    selectedIds = [];
    selectedNodeIdx = -1;
    camView = false;
    var cvBtn = document.getElementById("btn-cam-view");
    if (cvBtn) cvBtn.classList.remove("active");
    clampSelection();
    renderAll();
    setStatus("Editing symbol <b>" + sym.name + "</b> — click <b>← Back</b> or press <b>Esc</b> to return!");
  }

  function exitToDepth(targetDepth) {
    if (targetDepth < 0) targetDepth = 0;
    if (targetDepth >= editStack.length) return;
    stopPlay();
    var popped = editStack[targetDepth];
    editStack = editStack.slice(0, targetDepth);
    curFrame = (popped && popped.parentFrame) || 1;
    activeLayerIdx = (popped && popped.parentLayerIdx) || 0;
    selectedIds = [];
    selectedNodeIdx = -1;
    clampSelection();
    renderAll();
    var destName = isEditingSymbol() ? getEditingSymbol().name : "Scene 1";
    setStatus("Returned to <b>" + destName + "</b>!");
  }

  function exitOneLevel() {
    if (editStack.length > 0) exitToDepth(editStack.length - 1);
  }

  function wouldCreateCycle(parentSymId, childSymId, seen) {
    if (!parentSymId || !childSymId) return false;
    if (parentSymId === childSymId) return true;
    seen = seen || {};
    if (seen[childSymId]) return false;
    seen[childSymId] = true;
    var sym = project.library && project.library[childSymId];
    if (!sym) return false;
    RT.normalizeSymbol(sym);
    for (var li = 0; li < sym.layers.length; li++) {
      var kfs = sym.layers[li].keyframes || [];
      for (var ki = 0; ki < kfs.length; ki++) {
        var its = kfs[ki].items || [];
        for (var ii = 0; ii < its.length; ii++) {
          if (its[ii].type === "instance" && wouldCreateCycle(parentSymId, its[ii].symbolId, seen)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function clampSelection() {
    var tl = getActiveTimeline();
    var maxL = Math.max(0, (tl.layers || []).length - 1);
    if (activeLayerIdx > maxL) activeLayerIdx = maxL;
    var maxF = Math.max(1, tl.totalFrames || 1);
    if (curFrame > maxF) curFrame = maxF;
    if (curFrame < 1) curFrame = 1;
  }

  function getActiveLayer() {
    var tl = getActiveTimeline();
    return tl.layers[activeLayerIdx] || tl.layers[0];
  }

  function getExactKeyframe(layer, frame) {
    if (!layer) return null;
    return (layer.keyframes || []).find(function (k) { return k.frame === frame; }) || null;
  }

  function getOrCreateKeyframe(layer, frame, copyFromActive) {
    var ex = getExactKeyframe(layer, frame);
    if (ex) return ex;
    var kf;
    if (layer.role === "bitmap") {
      var prevUrl = null;
      if (copyFromActive) {
        var bestPrev = null;
        (layer.keyframes || []).forEach(function (k) {
          if (k.frame < frame && (!bestPrev || k.frame > bestPrev.frame)) bestPrev = k;
        });
        prevUrl = bestPrev && bestPrev.bitmapDataUrl ? bestPrev.bitmapDataUrl : null;
      }
      kf = { id: Vec.uid("bkf"), frame: frame, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [], bitmapDataUrl: prevUrl };
    } else {
      var items = [];
      if (copyFromActive) {
        items = Vec.clone(RT.evaluateLayerAtFrame(layer, frame));
      }
      kf = { frame: frame, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: items };
    }
    layer.keyframes.push(kf);
    layer.keyframes.sort(function (a, b) { return a.frame - b.frame; });
    return kf;
  }

  function findActiveKeyframeLocal(layer, frame) {
    var best = null;
    (layer.keyframes || []).forEach(function (k) {
      if (k.frame <= frame && (!best || k.frame > best.frame)) best = k;
    });
    return best;
  }

  function getBitmapCanvas(kf) {
    if (!kf) return null;
    if (!kf.id) kf.id = Vec.uid("bkf");
    var w = Math.max(16, project.width || 550);
    var h = Math.max(16, project.height || 400);
    var entry = bitmapCanvasCache[kf.id];
    if (!entry) {
      var c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      entry = { canvas: c, loadedUrl: null };
      bitmapCanvasCache[kf.id] = entry;
    } else if (entry.canvas.width !== w || entry.canvas.height !== h) {
      var tmp = document.createElement("canvas");
      tmp.width = w;
      tmp.height = h;
      tmp.getContext("2d").drawImage(entry.canvas, 0, 0);
      entry.canvas = tmp;
    }
    if (kf.bitmapDataUrl && entry.loadedUrl !== kf.bitmapDataUrl) {
      entry.loadedUrl = kf.bitmapDataUrl;
      var img = new Image();
      img.onload = function () {
        var ctx = entry.canvas.getContext("2d");
        ctx.clearRect(0, 0, entry.canvas.width, entry.canvas.height);
        ctx.drawImage(img, 0, 0, entry.canvas.width, entry.canvas.height);
        scheduleStageRender();
      };
      img.src = kf.bitmapDataUrl;
    }
    return entry.canvas;
  }

  function syncBitmapDataUrl(kf, c) {
    if (!kf || !c) return;
    try {
      var url = c.toDataURL("image/png");
      kf.bitmapDataUrl = url;
      if (kf.id && bitmapCanvasCache[kf.id]) bitmapCanvasCache[kf.id].loadedUrl = url;
    } catch (e) {}
  }

  function floodFillBitmapCanvas(bmCanvas, sx, sy, cssColor) {
    var w = bmCanvas.width, h = bmCanvas.height;
    var x0 = Math.max(0, Math.min(w - 1, Math.round(sx)));
    var y0 = Math.max(0, Math.min(h - 1, Math.round(sy)));
    var g = bmCanvas.getContext("2d");
    var img = g.getImageData(0, 0, w, h);
    var d = img.data;
    var i0 = (y0 * w + x0) * 4;
    var tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3];
    var fc = parseColorToRgba(cssColor);
    var nr = fc.r, ng = fc.g, nb = fc.b, na = Math.round(fc.a * 255);
    if (Math.abs(tr - nr) < 4 && Math.abs(tg - ng) < 4 && Math.abs(tb - nb) < 4 && Math.abs(ta - na) < 4) return false;
    var tol = 22;
    function match(idx) {
      return Math.abs(d[idx] - tr) <= tol && Math.abs(d[idx + 1] - tg) <= tol && Math.abs(d[idx + 2] - tb) <= tol && Math.abs(d[idx + 3] - ta) <= tol;
    }
    var seen = new Uint8Array(w * h);
    var stack = [y0 * w + x0];
    while (stack.length) {
      var pos = stack.pop();
      if (seen[pos]) continue;
      seen[pos] = 1;
      var pi = pos * 4;
      if (!match(pi)) continue;
      d[pi] = nr; d[pi + 1] = ng; d[pi + 2] = nb; d[pi + 3] = na;
      var x = pos % w;
      var y = (pos - x) / w;
      if (x > 0 && !seen[pos - 1]) stack.push(pos - 1);
      if (x < w - 1 && !seen[pos + 1]) stack.push(pos + 1);
      if (y > 0 && !seen[pos - w]) stack.push(pos - w);
      if (y < h - 1 && !seen[pos + w]) stack.push(pos + w);
    }
    g.putImageData(img, 0, 0);
    return true;
  }

  function scheduleStageRender() {
    if (renderRafPending) return;
    renderRafPending = true;
    var raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : function (fn) { return setTimeout(fn, 16); };
    raf(function () {
      renderRafPending = false;
      renderStage();
    });
  }

  function getSelectionGeometry(gb) {
    var invZ = 1 / Math.max(0.05, zoom);
    var pad = 3 * invZ;
    var bx0 = gb.x - pad;
    var by0 = gb.y - pad;
    var bx1 = gb.x + gb.w + pad;
    var by1 = gb.y + gb.h + pad;
    return {
      invZ: invZ,
      bx0: bx0,
      by0: by0,
      bx1: bx1,
      by1: by1,
      cx: (bx0 + bx1) * 0.5,
      cy: (by0 + by1) * 0.5,
      hs: 11 * invZ,
      hitR: 15 * invZ,
      rotR: 7 * invZ,
      rotHandle: { x: (bx0 + bx1) * 0.5, y: by0 - 26 * invZ },
      corners: [
        { id: "tl", x: bx0, y: by0, ax: bx1, ay: by1 },
        { id: "tr", x: bx1, y: by0, ax: bx0, ay: by1 },
        { id: "bl", x: bx0, y: by1, ax: bx1, ay: by0 },
        { id: "br", x: bx1, y: by1, ax: bx0, ay: by0 }
      ]
    };
  }

  function getEditableItems() {
    var layer = getActiveLayer();
    var kf = getExactKeyframe(layer, curFrame);
    if (kf) return kf.items;
    return RT.evaluateLayerAtFrame(layer, curFrame);
  }

  function getSelectedItems() {
    if (!selectedIds.length) return [];
    var items = getEditableItems();
    return items.filter(function (i) { return selectedIds.indexOf(i.id) !== -1; });
  }

  function getPrimarySelected() {
    var arr = getSelectedItems();
    return arr.length ? arr[arr.length - 1] : null;
  }

  function getCombinedBounds(items) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    (items || []).forEach(function (it) {
      var b = Vec.getItemBounds(it, project.library || {}, curFrame);
      if (!b) return;
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.w > maxX) maxX = b.x + b.w;
      if (b.y + b.h > maxY) maxY = b.y + b.h;
    });
    if (!isFinite(minX)) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  function rectIntersects(a, b) {
    return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
  }

  function findMaskLayerAbove(idx) {
    var layers = getActiveTimeline().layers;
    for (var i = idx - 1; i >= 0; i--) {
      if (layers[i].role === "mask" && layers[i].visible) return layers[i];
      if (layers[i].role !== "masked") break;
    }
    return null;
  }

  function drawPivotMarker(ctx, ox, oy) {
    ctx.save();
    ctx.strokeStyle = "rgba(180, 120, 12, 0.28)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, oy); ctx.lineTo(project.width || 550, oy);
    ctx.moveTo(ox, 0); ctx.lineTo(ox, project.height || 400);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#b45309";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ox - 8, oy); ctx.lineTo(ox + 8, oy);
    ctx.moveTo(ox, oy - 8); ctx.lineTo(ox, oy + 8);
    ctx.stroke();
    ctx.fillStyle = "#92400e";
    ctx.font = "bold 9px Tahoma, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("(0,0)", ox + 5, oy - 4);
    ctx.restore();
  }

  /* ---------------- Stage Rendering ---------------- */
  var livePreviewItem = null;
  var marqueeRect = null;

  function applyZoom() {
    var w = project.width || 550;
    var h = project.height || 400;
    stageCanvas.style.width = Math.max(1, Math.round(w * zoom)) + "px";
    stageCanvas.style.height = Math.max(1, Math.round(h * zoom)) + "px";
    zoomLbl.textContent = zoom < 0.1 ? (Math.round(zoom * 1000) / 10) + "%" : Math.round(zoom * 100) + "%";
  }

  function centerCanvasInViewport() {
    if (!stageViewport) return;
    stageViewport.scrollLeft = Math.max(0, Math.round((stageViewport.scrollWidth - stageViewport.clientWidth) / 2));
    stageViewport.scrollTop = Math.max(0, Math.round((stageViewport.scrollHeight - stageViewport.clientHeight) / 2));
    if (window.SunScroll && window.SunScroll.refresh) window.SunScroll.refresh();
  }

  function clampMarqueeToCanvas(mr) {
    if (!mr) return null;
    var origin = getStageOrigin();
    var minX = -origin.x;
    var minY = -origin.y;
    var maxX = (project.width || 550) - origin.x;
    var maxY = (project.height || 400) - origin.y;
    var x0 = Math.max(minX, mr.x);
    var y0 = Math.max(minY, mr.y);
    var x1 = Math.min(maxX, mr.x + mr.w);
    var y1 = Math.min(maxY, mr.y + mr.h);
    if (x1 <= x0 || y1 <= y0) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function toViewportContent(e) {
    var vr = stageViewport.getBoundingClientRect();
    return {
      x: (e.clientX - vr.left) + stageViewport.scrollLeft,
      y: (e.clientY - vr.top) + stageViewport.scrollTop
    };
  }

  function showPasteboardMarquee(sx, sy, cx, cy) {
    if (!pbMarqueeEl) return;
    pbMarqueeEl.classList.remove("hidden");
    pbMarqueeEl.style.left = Math.round(Math.min(sx, cx)) + "px";
    pbMarqueeEl.style.top = Math.round(Math.min(sy, cy)) + "px";
    pbMarqueeEl.style.width = Math.round(Math.abs(cx - sx)) + "px";
    pbMarqueeEl.style.height = Math.round(Math.abs(cy - sy)) + "px";
  }

  function hidePasteboardMarquee() {
    if (pbMarqueeEl) pbMarqueeEl.classList.add("hidden");
  }

  function drawCameraOverlay(ctx, camItem) {
    var b = Vec.getItemBounds(camItem, project.library || {});
    if (!b) return;
    ctx.save();
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 4]);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255, 224, 102, 0.08)";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    // Crosshair + label
    var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    ctx.strokeStyle = "rgba(217, 119, 6, 0.7)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy); ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy + 10);
    ctx.stroke();
    ctx.fillStyle = "#92400e";
    ctx.font = "bold 11px Tahoma, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("V-CAM", b.x + 4, Math.max(14, b.y - 3));
    ctx.restore();
  }

  function renderStage() {
    var w = project.width || 550;
    var h = project.height || 400;
    var tl = getActiveTimeline();
    var editSym = getEditingSymbol();
    var origin = getStageOrigin();
    var totalF = tl.totalFrames || (editSym ? 12 : 36);
    var dpr = Math.min(3, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    var scale = Math.min(4, Math.max(1, dpr * zoom));
    if (w * scale > 4096) scale = Math.max(1, 4096 / w);
    if (h * scale > 4096) scale = Math.max(1, 4096 / h);
    currentRenderScale = scale;

    var targetW = Math.round(w * scale);
    var targetH = Math.round(h * scale);
    if (stageCanvas.width !== targetW || stageCanvas.height !== targetH) {
      stageCanvas.width = targetW;
      stageCanvas.height = targetH;
      applyZoom();
    } else {
      zoomLbl.textContent = zoom < 0.1 ? (Math.round(zoom * 1000) / 10) + "%" : Math.round(zoom * 100) + "%";
    }
    if (typeof stageCtx.setTransform === "function") {
      stageCtx.setTransform(scale, 0, 0, scale, 0, 0);
    }
    stageCtx.clearRect(0, 0, w, h);

    if (camView && !editSym) {
      RT.renderCompositeFrame(stageCtx, project, curFrame, { useCamera: true });
      frameStatus.textContent = "Frame " + curFrame + " / " + totalF + " (Cam View)";
      projPill.textContent = project.name || "Untitled.spa";
      fpsSelect.value = String(project.fps || 12);
      totalFramesInput.value = String(totalF);
      return;
    }

    stageCtx.fillStyle = project.bgColor || "#ffffff";
    stageCtx.fillRect(0, 0, w, h);

    if (editSym) {
      drawPivotMarker(stageCtx, origin.x, origin.y);
    }

    stageCtx.save();
    if (origin.x || origin.y) stageCtx.translate(origin.x, origin.y);

    // Onion skin previous frame
    if (onionSkin && !playing && curFrame > 1) {
      stageCtx.save();
      stageCtx.globalAlpha = 0.25;
      tl.layers.slice().reverse().forEach(function (ol) {
        if (!ol.visible || ol.role === "audio" || ol.role === "camera" || ol.role === "mask") return;
        if (ol.role === "bitmap") {
          var okf = findActiveKeyframeLocal(ol, curFrame - 1);
          var obm = okf ? getBitmapCanvas(okf) : null;
          if (obm) stageCtx.drawImage(obm, 0, 0, w, h);
        }
      });
      RT.evaluateFrameLayers(tl, curFrame - 1).forEach(function (it) {
        Vec.drawItem(stageCtx, it, project.library || {}, { frame: curFrame - 1 });
      });
      stageCtx.restore();
    }

    // Draw layers bottom-to-top (respecting layer opacity, bitmap layers, masks & V-Cam!)
    for (var i = tl.layers.length - 1; i >= 0; i--) {
      var l = tl.layers[i];
      if (!l.visible) continue;
      var lOp = l.opacity != null ? Math.max(0, Math.min(1, Number(l.opacity))) : 1;
      if (l.role === "bitmap") {
        var bkf = findActiveKeyframeLocal(l, curFrame);
        var bmCanvas = bkf ? getBitmapCanvas(bkf) : null;
        if (bmCanvas) {
          stageCtx.save();
          stageCtx.globalAlpha *= lOp;
          stageCtx.drawImage(bmCanvas, 0, 0, w, h);
          stageCtx.restore();
        }
        continue;
      }
      var items = RT.evaluateLayerAtFrame(l, curFrame);
      if (l.role === "camera") {
        items.forEach(function (it) { drawCameraOverlay(stageCtx, it); });
      } else if (l.role === "audio") {
        continue;
      } else if (l.role === "mask") {
        stageCtx.save();
        stageCtx.globalAlpha *= 0.32 * lOp;
        items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, { frame: curFrame }); });
        stageCtx.restore();
      } else if (l.role === "masked") {
        var maskLayer = findMaskLayerAbove(i);
        stageCtx.save();
        stageCtx.globalAlpha *= lOp;
        if (maskLayer && Vec.traceMaskPaths) {
          if (Vec.traceMaskPaths(stageCtx, RT.evaluateLayerAtFrame(maskLayer, curFrame), project.library || {}, curFrame)) {
            stageCtx.clip();
          }
        }
        items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, { frame: curFrame }); });
        stageCtx.restore();
      } else {
        stageCtx.save();
        stageCtx.globalAlpha *= lOp;
        items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, { frame: curFrame }); });
        stageCtx.restore();
      }
    }

    if (livePreviewItem) {
      Vec.drawItem(stageCtx, livePreviewItem, project.library || {}, { frame: curFrame });
    }

    // Eraser circle preview
    if (tool === "eraser" && eraserCursor && !playing) {
      stageCtx.save();
      stageCtx.strokeStyle = "#dc2626";
      stageCtx.fillStyle = "rgba(220, 38, 38, 0.12)";
      stageCtx.lineWidth = 1.5;
      stageCtx.beginPath();
      stageCtx.arc(eraserCursor.x, eraserCursor.y, Math.max(2, Number(eraserSizeEl.value) || 10), 0, Math.PI * 2);
      stageCtx.fill();
      stageCtx.stroke();
      stageCtx.restore();
    }

    // Multi-select marquee box
    if (marqueeRect && marqueeRect.w > 1 && marqueeRect.h > 1) {
      stageCtx.save();
      stageCtx.fillStyle = "rgba(45, 110, 196, 0.16)";
      stageCtx.strokeStyle = "#2d6ec4";
      stageCtx.lineWidth = 1.2;
      stageCtx.setLineDash([4, 3]);
      stageCtx.fillRect(marqueeRect.x, marqueeRect.y, marqueeRect.w, marqueeRect.h);
      stageCtx.strokeRect(marqueeRect.x, marqueeRect.y, marqueeRect.w, marqueeRect.h);
      stageCtx.restore();
    }

    // Selection bounding box & screen-constant translucent handles (+ Rotate handle!)
    if (!playing && selectedIds.length) {
      var sels = getSelectedItems();
      var invZDraw = 1 / Math.max(0.05, zoom);
      if (sels.length === 1 && tool === "subselect" && (sels[0].type === "stroke" || sels[0].type === "fill")) {
        var sel0 = sels[0];
        var pts = sel0.type === "stroke" ? sel0.points : (sel0.contours && sel0.contours[0]) || [];
        var nhs = 9 * invZDraw;
        pts.forEach(function (p, idx) {
          var sx = (sel0.x || 0) + p[0] * (sel0.scaleX != null ? sel0.scaleX : 1);
          var sy = (sel0.y || 0) + p[1] * (sel0.scaleY != null ? sel0.scaleY : 1);
          stageCtx.fillStyle = idx === selectedNodeIdx ? "rgba(255, 59, 48, 0.72)" : "rgba(255, 255, 255, 0.65)";
          stageCtx.strokeStyle = "rgba(30, 87, 153, 0.85)";
          stageCtx.lineWidth = 1.4 * invZDraw;
          stageCtx.fillRect(sx - nhs / 2, sy - nhs / 2, nhs, nhs);
          stageCtx.strokeRect(sx - nhs / 2, sy - nhs / 2, nhs, nhs);
        });
      } else if (sels.length) {
        var gb = getCombinedBounds(sels);
        if (gb) {
          var sg = getSelectionGeometry(gb);
          stageCtx.save();
          if (sels.length > 1) {
            stageCtx.strokeStyle = "rgba(45, 110, 196, 0.45)";
            stageCtx.lineWidth = 1 * sg.invZ;
            sels.forEach(function (si) {
              var sb = Vec.getItemBounds(si, project.library || {}, curFrame);
              if (sb) stageCtx.strokeRect(sb.x - sg.invZ, sb.y - sg.invZ, sb.w + 2 * sg.invZ, sb.h + 2 * sg.invZ);
            });
          }
          stageCtx.strokeStyle = selectTransformMode === "rotate" ? "rgba(14, 116, 144, 0.88)" : "rgba(45, 110, 196, 0.88)";
          stageCtx.lineWidth = 1.5 * sg.invZ;
          stageCtx.setLineDash([4 * sg.invZ, 3 * sg.invZ]);
          stageCtx.strokeRect(sg.bx0, sg.by0, sg.bx1 - sg.bx0, sg.by1 - sg.by0);
          stageCtx.setLineDash([]);

          // Rotate stem + translucent circle handle above top center
          stageCtx.strokeStyle = "rgba(15, 77, 184, 0.7)";
          stageCtx.lineWidth = 1.3 * sg.invZ;
          stageCtx.beginPath();
          stageCtx.moveTo(sg.cx, sg.by0);
          stageCtx.lineTo(sg.rotHandle.x, sg.rotHandle.y);
          stageCtx.stroke();
          stageCtx.fillStyle = "rgba(56, 189, 248, 0.55)";
          stageCtx.strokeStyle = "rgba(15, 77, 184, 0.88)";
          stageCtx.beginPath();
          stageCtx.arc(sg.rotHandle.x, sg.rotHandle.y, sg.rotR, 0, Math.PI * 2);
          stageCtx.fill();
          stageCtx.stroke();

          // 4 translucent screen-constant corner handles (all 4 work!)
          sg.corners.forEach(function (pt) {
            stageCtx.fillStyle = selectTransformMode === "rotate" ? "rgba(56, 189, 248, 0.5)" : "rgba(255, 224, 102, 0.52)";
            stageCtx.strokeStyle = "rgba(45, 27, 11, 0.82)";
            stageCtx.lineWidth = 1.4 * sg.invZ;
            stageCtx.fillRect(pt.x - sg.hs / 2, pt.y - sg.hs / 2, sg.hs, sg.hs);
            stageCtx.strokeRect(pt.x - sg.hs / 2, pt.y - sg.hs / 2, sg.hs, sg.hs);
          });
          stageCtx.restore();
        }
      }
    }

    stageCtx.restore();

    frameStatus.textContent = (editSym ? editSym.name + " • " : "") + "Frame " + curFrame + " / " + totalF;
    projPill.textContent = project.name || "Untitled.spa";
    fpsSelect.value = String(project.fps || 12);
    totalFramesInput.value = String(totalF);
  }

  /* ---------------- Breadcrumb Navigation Bar (Scene ↔ Symbol Timelines) ---------------- */
  function renderBreadcrumb() {
    if (!breadcrumbBar) return;
    breadcrumbBar.innerHTML = "";
    var editSym = getEditingSymbol();
    breadcrumbBar.classList.toggle("is-symbol", !!editSym);

    if (editSym) {
      var parentName = editStack.length > 1
        ? ((project.library[editStack[editStack.length - 2].symbolId] || {}).name || "Parent")
        : "Scene 1";
      var backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "spa-back-btn";
      backBtn.textContent = "← Back to " + parentName;
      backBtn.title = "Exit symbol timeline (Esc)";
      backBtn.addEventListener("click", exitOneLevel);
      breadcrumbBar.appendChild(backBtn);
    }

    var trail = document.createElement("div");
    trail.className = "spa-crumb-trail";

    var rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "spa-crumb-btn" + (!editSym ? " is-current" : "");
    rootBtn.textContent = "🎬 Scene 1";
    if (editSym) {
      rootBtn.title = "Jump straight back to Main Timeline";
      rootBtn.addEventListener("click", function () { exitToDepth(0); });
    }
    trail.appendChild(rootBtn);

    editStack.forEach(function (entry, idx) {
      var sep = document.createElement("span");
      sep.className = "spa-crumb-sep";
      sep.textContent = "›";
      trail.appendChild(sep);

      var s = project.library[entry.symbolId];
      var isLast = idx === editStack.length - 1;
      var cb = document.createElement("button");
      cb.type = "button";
      cb.className = "spa-crumb-btn" + (isLast ? " is-current" : "");
      var ico = s && s.playMode === "button" ? "🔘 " : s && s.playMode === "single" ? "🧩 " : "🎞️ ";
      cb.textContent = ico + (s ? s.name : entry.symbolId);
      if (!isLast) {
        cb.addEventListener("click", function () { exitToDepth(idx + 1); });
      }
      trail.appendChild(cb);
    });
    breadcrumbBar.appendChild(trail);

    if (editSym) {
      var right = document.createElement("div");
      right.className = "spa-edit-bar-right";

      var modeLbl = document.createElement("span");
      modeLbl.textContent = "Mode:";
      modeLbl.style.fontWeight = "700";
      modeLbl.style.fontSize = "10px";

      var modeSel = document.createElement("select");
      modeSel.className = "spa-mode-select";
      [
        ["loop", "Loop Timeline"],
        ["once", "Play Once"],
        ["single", "Single Frame"],
        ["button", "Button (Up/Over/Down)"]
      ].forEach(function (opt) {
        var o = document.createElement("option");
        o.value = opt[0];
        o.textContent = opt[1];
        if ((editSym.playMode || "loop") === opt[0]) o.selected = true;
        modeSel.appendChild(o);
      });
      modeSel.addEventListener("change", function () {
        pushUndo();
        editSym.playMode = modeSel.value;
        editSym.kind = modeSel.value === "button" ? "button" : "symbol";
        if (modeSel.value === "button" && (editSym.totalFrames || 1) < 3) editSym.totalFrames = 3;
        renderAll();
        setStatus("Symbol <b>" + editSym.name + "</b> set to <b>" + modeSel.value + "</b>!");
      });
      right.appendChild(modeLbl);
      right.appendChild(modeSel);

      if (editSym.playMode === "button" && (!RT.symbolHasKeyframeAt(editSym, 2) || !RT.symbolHasKeyframeAt(editSym, 3))) {
        var stateBtn = document.createElement("button");
        stateBtn.type = "button";
        stateBtn.className = "spa-btn spa-btn-mini";
        stateBtn.textContent = "+ Over/Down KFs";
        stateBtn.title = "Create Frame 2 (Over) and Frame 3 (Down) keyframes copied from Frame 1";
        stateBtn.addEventListener("click", function () {
          pushUndo();
          var lay = editSym.layers[0];
          if ((editSym.totalFrames || 1) < 3) editSym.totalFrames = 3;
          getOrCreateKeyframe(lay, 2, true);
          getOrCreateKeyframe(lay, 3, true);
          renderAll();
          setStatus("Added <b>Over (F2)</b> &amp; <b>Down (F3)</b> keyframes — click frame 2 or 3 to edit button states!");
        });
        right.appendChild(stateBtn);
      }

      breadcrumbBar.appendChild(right);
    } else {
      var hint = document.createElement("span");
      hint.className = "spa-crumb-hint";
      hint.textContent = "Double-click a symbol on stage or in Library to edit its timeline";
      breadcrumbBar.appendChild(hint);
    }
  }

  function updatePlayheadUI() {
    var tl = getActiveTimeline();
    var editSym = getEditingSymbol();
    var totalF = tl.totalFrames || (editSym ? 12 : 36);
    var ph = tlGridInner.querySelector(".spa-playhead-line");
    if (ph) ph.style.left = ((curFrame - 1) * CELL_W + CELL_W / 2 - 1) + "px";
    var rcs = tlGridInner.querySelectorAll(".spa-ruler-cell");
    Array.prototype.forEach.call(rcs, function (rc, idx) {
      rc.classList.toggle("is-cur", idx + 1 === curFrame);
    });
    if (frameStatus) {
      frameStatus.textContent = (editSym ? editSym.name + " • " : "") + "Frame " + curFrame + " / " + totalF;
    }
  }

  /* ---------------- Timeline Rendering & Drag Scrubbing ---------------- */
  function scrubToFrame(fn) {
    var tl = getActiveTimeline();
    var clamped = Math.max(1, Math.min(tl.totalFrames || 36, fn));
    if (clamped === curFrame) return;
    curFrame = clamped;
    if (scrubAudio && !isEditingSymbol()) RT.scrubAudioAtFrame(project, curFrame);
    renderStage();
    updatePlayheadUI();
  }

  function frameFromPointerEvent(e) {
    var r = tlGridInner.getBoundingClientRect();
    return Math.floor((e.clientX - r.left) / CELL_W) + 1;
  }

  function renderTimeline() {
    var tl = getActiveTimeline();
    var editSym = getEditingSymbol();
    var isBtnSym = !!(editSym && editSym.playMode === "button");
    var total = tl.totalFrames || (editSym ? 12 : 36);
    layerHeaders.innerHTML = "";
    tlGridInner.innerHTML = "";

    var lhRuler = document.createElement("div");
    lhRuler.className = "spa-lh-ruler";
    lhRuler.textContent = editSym ? ("Symbol: " + editSym.name) : "Layers (Drag ruler to scrub)";
    layerHeaders.appendChild(lhRuler);

    var rulerRow = document.createElement("div");
    rulerRow.className = "spa-ruler-row";
    var btnLabels = { 1: "Up", 2: "Ovr", 3: "Dn" };
    var btnTitles = { 1: "Frame 1: Up (Normal)", 2: "Frame 2: Over (Hover)", 3: "Frame 3: Down (Pressed)" };
    for (var f = 1; f <= total; f++) {
      var rc = document.createElement("div");
      var isState = isBtnSym && f <= 3;
      rc.className = "spa-ruler-cell" + (f === curFrame ? " is-cur" : "") + (isState ? " is-btn-state" : "");
      rc.textContent = isState ? btnLabels[f] : ((f === 1 || f % 5 === 0) ? String(f) : "");
      rc.title = isState ? btnTitles[f] : ("Drag to scrub • Frame " + f);
      rulerRow.appendChild(rc);
    }
    rulerRow.addEventListener("pointerdown", function (e) {
      stopPlay();
      scrubbing = true;
      scrubToFrame(frameFromPointerEvent(e));
      window.addEventListener("pointermove", onScrubMove);
      window.addEventListener("pointerup", onScrubUp);
    });
    tlGridInner.appendChild(rulerRow);

    tl.layers.forEach(function (layer, lIdx) {
      var role = layer.role || "normal";
      var lh = document.createElement("div");
      lh.className = "spa-layer-row" + (lIdx === activeLayerIdx ? " active" : "");
      lh.addEventListener("click", function () {
        activeLayerIdx = lIdx;
        selectedIds = [];
        renderAll();
      });

      var grip = document.createElement("span");
      grip.className = "spa-drag-grip";
      grip.textContent = "⋮⋮";
      grip.title = "Drag to reorder layer (works on desktop & tablet!)";

      // Pointer-based layer reordering (fixes iPadOS drag & prevents page swipe!)
      grip.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
      grip.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
      grip.addEventListener("pointerdown", function (e) {
        e.stopPropagation();
        e.preventDefault();
        stopPlay();
        var from = lIdx;
        var dropTargetIdx = -1;
        var dropBefore = true;
        lh.classList.add("is-dragging");
        try { grip.setPointerCapture(e.pointerId); } catch (err) {}

        function clearIndicators() {
          layerHeaders.querySelectorAll(".drop-before, .drop-after").forEach(function (el) {
            el.classList.remove("drop-before", "drop-after");
          });
        }
        function onMove(ev) {
          clearIndicators();
          var rows = Array.prototype.slice.call(layerHeaders.querySelectorAll(".spa-layer-row"));
          dropTargetIdx = -1;
          for (var ri = 0; ri < rows.length; ri++) {
            var rr = rows[ri].getBoundingClientRect();
            if (ev.clientY >= rr.top && ev.clientY <= rr.bottom) {
              dropTargetIdx = ri;
              dropBefore = ev.clientY < rr.top + rr.height / 2;
              if (ri !== from) rows[ri].classList.add(dropBefore ? "drop-before" : "drop-after");
              break;
            }
          }
          if (dropTargetIdx === -1 && rows.length) {
            var firstR = rows[0].getBoundingClientRect();
            var lastR = rows[rows.length - 1].getBoundingClientRect();
            if (ev.clientY < firstR.top) { dropTargetIdx = 0; dropBefore = true; if (from !== 0) rows[0].classList.add("drop-before"); }
            else if (ev.clientY > lastR.bottom) { dropTargetIdx = rows.length - 1; dropBefore = false; if (from !== rows.length - 1) rows[rows.length - 1].classList.add("drop-after"); }
          }
        }
        function onUp() {
          grip.removeEventListener("pointermove", onMove);
          grip.removeEventListener("pointerup", onUp);
          grip.removeEventListener("pointercancel", onUp);
          lh.classList.remove("is-dragging");
          clearIndicators();
          if (dropTargetIdx !== -1 && dropTargetIdx !== from) {
            var insertAt = dropBefore ? dropTargetIdx : dropTargetIdx + 1;
            if (from < insertAt) insertAt--;
            if (insertAt !== from) {
              pushUndo();
              var activeRef = tl.layers[activeLayerIdx];
              var moved = tl.layers.splice(from, 1)[0];
              tl.layers.splice(insertAt, 0, moved);
              activeLayerIdx = Math.max(0, tl.layers.indexOf(activeRef));
              renderAll();
              setStatus("Reordered layer <b>" + moved.name + "</b>.");
            }
          }
        }
        grip.addEventListener("pointermove", onMove);
        grip.addEventListener("pointerup", onUp);
        grip.addEventListener("pointercancel", onUp);
      });

      var nm = document.createElement("span");
      nm.className = "spa-layer-name";
      nm.textContent = (role === "camera" ? "🎥 " : role === "audio" ? "🎵 " : role === "bitmap" ? "🖼️ " : role === "mask" ? "◧ " : role === "masked" ? "↳ " : "") + layer.name;
      nm.title = "Double-click (or click ✎) to rename layer";
      nm.addEventListener("dblclick", function (e) {
        e.stopPropagation();
        var targetLayer = layer;
        spaPrompt("Rename layer:", targetLayer.name, "Rename Layer").then(function (nn) {
          if (nn && nn.trim()) { pushUndo(); targetLayer.name = nn.trim(); renderTimeline(); renderProps(); }
        });
      });

      var renBtn = document.createElement("button");
      renBtn.type = "button";
      renBtn.className = "spa-layer-mini";
      renBtn.innerHTML = "&#9998;";
      renBtn.title = "Rename layer";
      renBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var targetLayer = layer;
        spaPrompt("Rename layer:", targetLayer.name, "Rename Layer").then(function (nn) {
          if (nn && nn.trim()) { pushUndo(); targetLayer.name = nn.trim(); renderTimeline(); renderProps(); }
        });
      });

      // Layer role button (Normal / Mask / Masked; fixed C for V-Cam, A for Audio, B for Bitmap)
      var roleBtn = document.createElement("button");
      roleBtn.type = "button";
      roleBtn.className = "spa-layer-role" + (role === "mask" ? " is-mask" : role === "masked" ? " is-masked" : role === "camera" ? " is-cam" : role === "audio" ? " is-audio" : role === "bitmap" ? " is-bitmap" : "");
      roleBtn.textContent = role === "camera" ? "C" : role === "audio" ? "A" : role === "bitmap" ? "B" : role === "mask" ? "M" : role === "masked" ? "↳" : "N";
      roleBtn.title = role === "camera"
        ? "V-Cam Layer (tells export where to center & zoom!)"
        : role === "audio"
          ? "Audio Layer — drag row to reorder"
          : role === "bitmap"
            ? "Bitmap Raster Layer (fast pixel drawing on tablets!)"
            : "Layer Role: " + role.toUpperCase() + " (click to cycle Normal → Mask → Masked)";
      roleBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (layer.role === "camera" || layer.role === "audio" || layer.role === "bitmap") return;
        pushUndo();
        layer.role = role === "normal" ? "mask" : role === "mask" ? "masked" : "normal";
        renderAll();
        setStatus(
          layer.role === "mask"
            ? "Layer set to <b>Mask</b> — set layers right below it to <b>↳ Masked</b> to clip them!"
            : layer.role === "masked"
              ? "Layer set to <b>↳ Masked</b> — clipped by the nearest <b>Mask</b> layer above it!"
              : "Layer set back to Normal."
        );
      });

      var eye = document.createElement("button");
      eye.type = "button";
      eye.className = "spa-layer-mini" + (!layer.visible ? " is-off" : "");
      eye.innerHTML = role === "audio" ? (layer.visible ? "&#128266;" : "&#128263;") : "&#128065;";
      eye.title = role === "audio" ? "Mute/Unmute audio layer" : "Show/Hide layer";
      eye.addEventListener("click", function (e) {
        e.stopPropagation();
        layer.visible = !layer.visible;
        if (role === "audio" && playing) RT.startAudioPlayback(project, curFrame);
        renderAll();
      });

      var lck = document.createElement("button");
      lck.type = "button";
      lck.className = "spa-layer-mini" + (!layer.locked ? " is-off" : "");
      lck.innerHTML = "&#128274;";
      lck.title = "Lock/Unlock layer";
      lck.addEventListener("click", function (e) {
        e.stopPropagation();
        layer.locked = !layer.locked;
        renderTimeline();
      });

      lh.appendChild(grip);
      lh.appendChild(nm);
      if (role !== "audio" && role !== "camera" && layer.opacity != null && Number(layer.opacity) < 0.995) {
        var opPill = document.createElement("span");
        opPill.className = "spa-layer-op-pill";
        opPill.textContent = Math.round(Number(layer.opacity) * 100) + "%";
        opPill.title = "Layer opacity";
        lh.appendChild(opPill);
      }
      lh.appendChild(renBtn);
      lh.appendChild(roleBtn);
      lh.appendChild(eye);
      lh.appendChild(lck);
      layerHeaders.appendChild(lh);

      // Frame cells
      var lane = document.createElement("div");
      lane.className = "spa-tl-lane" + (role === "audio" ? " is-audio-lane" : "");
      var kfs = (layer.keyframes || []).slice().sort(function (a, b) { return a.frame - b.frame; });
      for (var fn = 1; fn <= total; fn++) {
        (function (frameNum) {
          var cell = document.createElement("div");
          cell.className = "spa-tl-cell";
          if (role !== "audio") {
            var exact = null, prev = null;
            for (var k = 0; k < kfs.length; k++) {
              if (kfs[k].frame === frameNum) exact = kfs[k];
              if (kfs[k].frame <= frameNum) prev = kfs[k];
            }
            if (!prev) cell.classList.add("is-empty");
            else if (prev.tween === "motion" && kfs.some(function (x) { return x.frame > prev.frame; })) cell.classList.add("is-tween");
            else if (!exact) cell.classList.add("is-hold");
            if (exact) {
              var dot = document.createElement("span");
              dot.className = "spa-kf-dot" + ((!exact.items || !exact.items.length) ? " is-blank" : "");
              cell.appendChild(dot);
              if (exact.action && exact.action.kind && exact.action.kind !== "none") {
                var a = document.createElement("span");
                a.className = "spa-kf-act";
                a.textContent = "a";
                a.title = "Frame Action: " + exact.action.kind;
                cell.appendChild(a);
              }
            }
          }
          if (lIdx === activeLayerIdx && frameNum === curFrame) cell.classList.add("is-selected");
          cell.addEventListener("pointerdown", function (e) {
            stopPlay();
            activeLayerIdx = lIdx;
            selectedIds = [];
            curFrame = frameNum;
            e.preventDefault();

            // Drag existing keyframe left/right to reposition it on the timeline!
            if (role !== "audio" && exact && !layer.locked) {
              var startX = e.clientX;
              var origFrame = exact.frame;
              var destFrame = origFrame;
              var dragged = false;
              var laneCells = lane.querySelectorAll(".spa-tl-cell");
              function clearKfTargets() {
                lane.querySelectorAll(".is-kf-drag-target").forEach(function (n) { n.classList.remove("is-kf-drag-target"); });
              }
              function onKfMove(ev) {
                if (Math.abs(ev.clientX - startX) < 5 && !dragged) return;
                dragged = true;
                destFrame = Math.max(1, Math.min(total, frameFromPointerEvent(ev)));
                clearKfTargets();
                if (laneCells[destFrame - 1]) laneCells[destFrame - 1].classList.add("is-kf-drag-target");
              }
              function onKfUp() {
                window.removeEventListener("pointermove", onKfMove);
                window.removeEventListener("pointerup", onKfUp);
                window.removeEventListener("pointercancel", onKfUp);
                clearKfTargets();
                if (dragged && destFrame !== origFrame) {
                  pushUndo();
                  layer.keyframes = layer.keyframes.filter(function (k) { return k === exact || k.frame !== destFrame; });
                  exact.frame = destFrame;
                  layer.keyframes.sort(function (a, b) { return a.frame - b.frame; });
                  curFrame = destFrame;
                  renderAll();
                  setStatus("Moved keyframe from <b>F" + origFrame + "</b> to <b>F" + destFrame + "</b>.");
                } else {
                  if (scrubAudio) RT.scrubAudioAtFrame(project, curFrame);
                  renderAll();
                }
              }
              window.addEventListener("pointermove", onKfMove);
              window.addEventListener("pointerup", onKfUp);
              window.addEventListener("pointercancel", onKfUp);
              return;
            }

            scrubbing = true;
            if (scrubAudio) RT.scrubAudioAtFrame(project, curFrame);
            renderAll();
            window.addEventListener("pointermove", onScrubMove);
            window.addEventListener("pointerup", onScrubUp);
          });
          lane.appendChild(cell);
        })(fn);
      }

      // Audio layer waveform clip (drag horizontally to shift startFrame!)
      if (role === "audio" && layer.audio && layer.audio.dataUrl) {
        (function (aLayer, aIdx) {
          var startF = Math.max(1, Number(aLayer.audio.startFrame) || 1);
          var fps = Math.max(1, project.fps || 12);
          var framesLen = aLayer.audio.duration ? Math.max(1, Math.ceil(aLayer.audio.duration * fps)) : 12;
          var clip = document.createElement("div");
          clip.className = "spa-audio-clip";
          clip.style.left = ((startF - 1) * CELL_W) + "px";
          clip.style.width = (framesLen * CELL_W) + "px";
          clip.title = aLayer.audio.name + " (drag left/right to move start frame)";

          var wave = document.createElement("div");
          wave.className = "spa-audio-wave";
          var peaks = (aLayer.audio.peaks && aLayer.audio.peaks.length) ? aLayer.audio.peaks : [0.2, 0.5, 0.8, 0.4, 0.6, 0.3, 0.7, 0.5];
          peaks.forEach(function (pv) {
            var bar = document.createElement("span");
            bar.style.height = Math.max(12, Math.round(pv * 100)) + "%";
            wave.appendChild(bar);
          });
          var lbl = document.createElement("span");
          lbl.className = "spa-audio-label";
          lbl.textContent = aLayer.audio.name || "audio";
          clip.appendChild(wave);
          clip.appendChild(lbl);

          clip.addEventListener("pointerdown", function (e) {
            if (aLayer.locked) { setStatus("This audio layer is locked!"); return; }
            e.stopPropagation();
            e.preventDefault();
            stopPlay();
            activeLayerIdx = aIdx;
            var startX = e.clientX;
            var origStart = Math.max(1, Number(aLayer.audio.startFrame) || 1);
            pushUndo();
            var moved = false;
            function onMove(ev) {
              var nf = Math.max(1, origStart + Math.round((ev.clientX - startX) / CELL_W));
              if (nf !== aLayer.audio.startFrame) {
                moved = true;
                aLayer.audio.startFrame = nf;
                clip.style.left = ((nf - 1) * CELL_W) + "px";
              }
            }
            function onUp() {
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", onUp);
              if (!moved && undoStack.length) undoStack.pop();
              renderAll();
            }
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
          });
          lane.appendChild(clip);
        })(layer, lIdx);
      }

      tlGridInner.appendChild(lane);
    });

    var ph = document.createElement("div");
    ph.className = "spa-playhead-line";
    ph.style.left = ((curFrame - 1) * CELL_W + CELL_W / 2 - 1) + "px";
    tlGridInner.appendChild(ph);

    var curKf = getExactKeyframe(getActiveLayer(), curFrame);
    document.getElementById("btn-tween").classList.toggle("active", !!(curKf && curKf.tween === "motion"));
  }

  function onScrubMove(e) {
    if (!scrubbing) return;
    scrubToFrame(frameFromPointerEvent(e));
  }
  function onScrubUp() {
    scrubbing = false;
    RT.stopScrubAudio();
    window.removeEventListener("pointermove", onScrubMove);
    window.removeEventListener("pointerup", onScrubUp);
    renderTimeline();
    renderProps();
  }

  /* ---------------- Properties & Actions Inspector ---------------- */
  function renderProps() {
    propsBody.innerHTML = "";
    var layer = getActiveLayer();
    var sels = getSelectedItems();
    var sel = sels.length === 1 ? sels[0] : null;
    var kf = getExactKeyframe(layer, curFrame);

    function addEl(tag, attrs, text) {
      var n = document.createElement(tag);
      if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (text != null) n.textContent = text;
      return n;
    }

    if (layer && layer.role === "audio") {
      var aud = layer.audio || { name: "(No audio file)", startFrame: 1, volume: 1, duration: 0 };
      propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Audio Layer Properties"));
      propsBody.appendChild(addEl("div", { class: "spa-hint" }, aud.name + (aud.duration ? " • " + aud.duration.toFixed(2) + "s" : "")));

      var sfRow = addEl("div", { class: "spa-prop-row" });
      var sfInp = addEl("input", { class: "spa-num", type: "number", min: "1", value: String(Math.max(1, Number(aud.startFrame) || 1)) });
      sfInp.addEventListener("change", function () {
        pushUndo();
        aud.startFrame = Math.max(1, Math.round(Number(sfInp.value) || 1));
        layer.audio = aud;
        renderTimeline();
      });
      sfRow.appendChild(addEl("span", {}, "Start Frame:"));
      sfRow.appendChild(sfInp);
      propsBody.appendChild(sfRow);

      var volPct = Math.round((aud.volume != null ? Number(aud.volume) : 1) * 100);
      var volLbl = addEl("div", { class: "spa-prop-lbl" }, "Volume: " + volPct + "%");
      var volInp = addEl("input", { type: "range", min: "0", max: "100", value: String(volPct) });
      volInp.style.width = "100%";
      volInp.addEventListener("input", function () {
        aud.volume = Math.max(0, Math.min(1, Number(volInp.value) / 100));
        layer.audio = aud;
        volLbl.textContent = "Volume: " + volInp.value + "%";
        if (playing) RT.startAudioPlayback(project, curFrame);
      });
      propsBody.appendChild(volLbl);
      propsBody.appendChild(volInp);

      var aBtnRow = addEl("div", { class: "spa-prop-row" });
      var muteBtn = addEl("button", { type: "button", class: "spa-btn" + (!layer.visible ? " active" : "") }, layer.visible ? "Mute" : "Unmute");
      muteBtn.addEventListener("click", function () {
        layer.visible = !layer.visible;
        if (playing) RT.startAudioPlayback(project, curFrame);
        renderAll();
      });
      var repBtn = addEl("button", { type: "button", class: "spa-btn spa-btn-gold" }, "Replace Audio...");
      repBtn.addEventListener("click", function () {
        replaceAudioLayerRef = layer;
        document.getElementById("open-audio-input").click();
      });
      aBtnRow.appendChild(muteBtn);
      aBtnRow.appendChild(repBtn);
      propsBody.appendChild(aBtnRow);

      propsBody.appendChild(addEl("div", { class: "spa-hint" }, "Drag this layer up/down in the Timeline to reorder it, drag the green clip left/right to shift when it starts, and toggle Scrub Audio to hear it while scrubbing!"));
      return;
    }

    function appendTransformModeBar() {
      var tmRow = addEl("div", { class: "spa-prop-row" });
      tmRow.appendChild(addEl("span", { style: "font-size:10px;font-weight:800;" }, "Corner Mode:"));
      var bSc = addEl("button", { type: "button", class: "spa-btn spa-btn-mini" + (selectTransformMode === "scale" ? " active" : "") }, "Scale");
      var bRo = addEl("button", { type: "button", class: "spa-btn spa-btn-mini" + (selectTransformMode === "rotate" ? " active" : "") }, "Rotate");
      bSc.addEventListener("click", function () { selectTransformMode = "scale"; renderStage(); renderProps(); });
      bRo.addEventListener("click", function () { selectTransformMode = "rotate"; renderStage(); renderProps(); });
      tmRow.appendChild(bSc);
      tmRow.appendChild(bRo);
      propsBody.appendChild(tmRow);
    }

    if (sels.length > 1) {
      propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, sels.length + " Items Selected"));
      appendTransformModeBar();
      var gHint = addEl("div", { class: "spa-hint" }, "Drag any corner handle to scale or rotate, or drag the blue circle handle above to rotate!");
      propsBody.appendChild(gHint);
      var gRow = addEl("div", { class: "spa-prop-row" });
      var gbSym = addEl("button", { type: "button", class: "spa-btn spa-btn-gold" }, "Group as Symbol");
      gbSym.addEventListener("click", openSymbolModal);
      var gbDel = addEl("button", { type: "button", class: "spa-btn spa-btn-red" }, "Delete All");
      gbDel.addEventListener("click", deleteSelected);
      gRow.appendChild(gbSym);
      gRow.appendChild(gbDel);
      propsBody.appendChild(gRow);
      return;
    }

    if (sel) {
      propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Selected: " + sel.type.toUpperCase()));
      appendTransformModeBar();
      var grid = addEl("div", { class: "spa-prop-grid" });
      [
        ["X", "x", 1], ["Y", "y", 1],
        ["Scale X", "scaleX", 0.05], ["Scale Y", "scaleY", 0.05],
        ["Rotate", "rotation", 1], ["Opacity", "opacity", 0.05]
      ].forEach(function (def) {
        var lbl = addEl("label", {}, def[0]);
        var inp = addEl("input", { class: "spa-input", type: "number", step: String(def[2]) });
        var curVal = sel[def[1]];
        if (curVal == null) curVal = (def[1].indexOf("scale") === 0 || def[1] === "opacity") ? 1 : 0;
        inp.value = String(Math.round(curVal * 100) / 100);
        inp.addEventListener("change", function () {
          pushUndo();
          var targetKf = getOrCreateKeyframe(layer, curFrame, true);
          var real = targetKf.items.find(function (i) { return i.id === sel.id; }) || sel;
          real[def[1]] = Number(inp.value) || 0;
          renderStage();
        });
        lbl.appendChild(inp);
        grid.appendChild(lbl);
      });
      propsBody.appendChild(grid);

      if (sel.type === "text") {
        propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Text Content"));
        var ta = addEl("textarea", { class: "spa-input", rows: "2" });
        ta.value = sel.content || "";
        ta.addEventListener("input", function () { sel.content = ta.value; renderStage(); });
        propsBody.appendChild(ta);

        var tRow = addEl("div", { class: "spa-prop-row" });
        var fsInp = addEl("input", { class: "spa-num", type: "number", min: "8", value: String(sel.fontSize || 24) });
        fsInp.addEventListener("input", function () { sel.fontSize = Number(fsInp.value) || 24; renderStage(); });
        var fcInp = addEl("input", { type: "color", value: sel.color || "#2d1b0b" });
        fcInp.addEventListener("input", function () { sel.color = fcInp.value; renderStage(); });
        tRow.appendChild(addEl("span", {}, "Size:"));
        tRow.appendChild(fsInp);
        tRow.appendChild(fcInp);
        propsBody.appendChild(tRow);
      }

      if (sel.type === "stroke" || sel.type === "line" || sel.type === "fill" || sel.type === "rect" || sel.type === "oval") {
        var vcCard = addEl("div", { class: "spa-prop-color-card" });
        vcCard.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Vector Colors"));

        function makeSwatchRow(labelText, colorVal, isNone, allowNone, onPickColor, onToggleNone) {
          var row = addEl("div", { class: "spa-prop-row" });
          row.appendChild(addEl("span", { style: "min-width:34px;font-weight:700;" }, labelText));
          var swBtn = addEl("button", { type: "button", class: "spa-swatch-btn", title: "Click to open HSV + Opacity picker" });
          var swFill = addEl("span", { class: "spa-swatch-fill" });
          swFill.style.background = isNone ? "transparent" : (colorVal || "#2d1b0b");
          swBtn.appendChild(swFill);
          swBtn.addEventListener("click", function () {
            openColorPicker(isNone ? "#f7c948" : (colorVal || "#2d1b0b"), labelText + " Color").then(function (picked) {
              if (!picked) return;
              pushUndo();
              onPickColor(picked);
              renderAll();
            });
          });
          row.appendChild(swBtn);
          if (allowNone) {
            var nLbl = addEl("label", { class: "spa-check-mini" });
            var nChk = addEl("input", { type: "checkbox" });
            nChk.checked = !!isNone;
            nChk.addEventListener("change", function () {
              pushUndo();
              onToggleNone(!!nChk.checked);
              renderAll();
            });
            nLbl.appendChild(nChk);
            nLbl.appendChild(addEl("span", {}, "None"));
            row.appendChild(nLbl);
          }
          return row;
        }

        if (sel.type === "stroke" || sel.type === "line" || sel.type === "rect" || sel.type === "oval") {
          var curStNone = sel.strokeColor === "none" || (sel.type !== "stroke" && sel.type !== "line" && (sel.strokeWidth || 0) <= 0);
          vcCard.appendChild(makeSwatchRow(
            "Line:",
            sel.strokeColor,
            curStNone,
            sel.type === "rect" || sel.type === "oval",
            function (c) { sel.strokeColor = c; if ((sel.strokeWidth || 0) <= 0) sel.strokeWidth = Number(strokeWidthEl.value) || 3; strokeColorVal = c; refreshColorSwatches(); },
            function (none) { if (none) { sel.strokeColor = "none"; sel.strokeWidth = 0; } else { sel.strokeColor = strokeColorVal; sel.strokeWidth = Math.max(1, Number(strokeWidthEl.value) || 3); } }
          ));
          var swRow = addEl("div", { class: "spa-prop-row" });
          var swInp = addEl("input", { class: "spa-num", type: "number", min: "0", max: "64", value: String(sel.strokeWidth != null ? sel.strokeWidth : 3) });
          swInp.addEventListener("change", function () { pushUndo(); sel.strokeWidth = Math.max(0, Number(swInp.value) || 0); renderStage(); });
          swRow.appendChild(addEl("span", {}, "Line Width:"));
          swRow.appendChild(swInp);
          vcCard.appendChild(swRow);
        }

        if (sel.type === "fill" || sel.type === "rect" || sel.type === "oval") {
          vcCard.appendChild(makeSwatchRow(
            "Fill:",
            sel.fillColor,
            sel.fillColor === "none",
            sel.type === "rect" || sel.type === "oval",
            function (c) { sel.fillColor = c; fillColorVal = c; refreshColorSwatches(); },
            function (none) { sel.fillColor = none ? "none" : fillColorVal; }
          ));
        }
        propsBody.appendChild(vcCard);
      }

      if (sel.type === "instance" && project.library[sel.symbolId]) {
        var sym = RT.normalizeSymbol(project.library[sel.symbolId]);
        propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Symbol: " + sym.name + " (" + sym.totalFrames + "f)"));

        var editBtn = addEl("button", { type: "button", class: "spa-btn spa-btn-gold" }, "✏️ Edit Symbol Timeline");
        editBtn.style.width = "100%";
        editBtn.addEventListener("click", function () { enterSymbol(sym.id); });
        propsBody.appendChild(editBtn);

        propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Playback Mode"));
        var pmSel = addEl("select", { class: "spa-select-full" });
        [
          ["loop", "Animated Loop (loops timeline)"],
          ["once", "Play Once (holds last frame)"],
          ["single", "Single Frame"],
          ["button", "Interactive Button (Up/Over/Down)"]
        ].forEach(function (o) {
          var opt = addEl("option", { value: o[0] }, o[1]);
          if ((sym.playMode || "loop") === o[0]) opt.selected = true;
          pmSel.appendChild(opt);
        });
        pmSel.addEventListener("change", function () {
          pushUndo();
          sym.playMode = pmSel.value;
          sym.kind = pmSel.value === "button" ? "button" : "symbol";
          if (pmSel.value === "button" && sym.totalFrames < 3) sym.totalFrames = 3;
          renderAll();
        });
        propsBody.appendChild(pmSel);

        if (sym.playMode === "single") {
          var sfRow = addEl("div", { class: "spa-prop-row" });
          var sfInp = addEl("input", { class: "spa-num", type: "number", min: "1", max: String(sym.totalFrames || 1), value: String(sel.singleFrame || 1) });
          sfInp.addEventListener("change", function () {
            pushUndo();
            sel.singleFrame = Math.max(1, Math.min(sym.totalFrames || 1, Math.round(Number(sfInp.value) || 1)));
            renderStage();
          });
          sfRow.appendChild(addEl("span", {}, "Display Frame:"));
          sfRow.appendChild(sfInp);
          propsBody.appendChild(sfRow);
        }

        // Click Actions are available on ANY symbol instance!
        propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Click Action (Optional)"));
        sel.action = sel.action || { kind: "none", targetFrame: 1, js: "" };
        var actSel = addEl("select", { class: "spa-select-full" });
        [
          ["none", "Action: None"],
          ["gotoAndPlay", "gotoAndPlay(frame)"],
          ["gotoAndStop", "gotoAndStop(frame)"],
          ["play", "play()"],
          ["stop", "stop()"],
          ["nextFrame", "nextFrame()"],
          ["prevFrame", "prevFrame()"],
          ["addScore", "Score +1 (+ chime)"],
          ["dodgeScore", "Catcher: Score +1 & Hop!"],
          ["customJS", "Custom Script (api.*)"]
        ].forEach(function (o) {
          var opt = addEl("option", { value: o[0] }, o[1]);
          if (sel.action.kind === o[0]) opt.selected = true;
          actSel.appendChild(opt);
        });
        actSel.addEventListener("change", function () {
          pushUndo();
          sel.action.kind = actSel.value;
          renderProps();
        });
        propsBody.appendChild(actSel);

        if (sel.action.kind === "gotoAndPlay" || sel.action.kind === "gotoAndStop") {
          var tfRow = addEl("div", { class: "spa-prop-row" });
          var tfInp = addEl("input", { class: "spa-num", type: "number", min: "1", max: String(project.totalFrames || 60), value: String(sel.action.targetFrame || 1) });
          tfInp.addEventListener("change", function () { sel.action.targetFrame = Number(tfInp.value) || 1; });
          tfRow.appendChild(addEl("span", {}, "Target Frame:"));
          tfRow.appendChild(tfInp);
          propsBody.appendChild(tfRow);
        } else if (sel.action.kind === "customJS") {
          var jsTa = addEl("textarea", { class: "spa-input", rows: "4", placeholder: "api.addScore(5);\napi.beep(880);\napi.gotoAndPlay(2);" });
          jsTa.value = sel.action.js || "";
          jsTa.addEventListener("input", function () { sel.action.js = jsTa.value; });
          propsBody.appendChild(jsTa);
          propsBody.appendChild(addEl("div", { class: "spa-hint" }, "Plain JavaScript! 'api' is just a helper object we pass in: api.play(), api.stop(), api.gotoAndPlay(n), api.gotoAndStop(n), api.addScore(n), api.beep(hz)."));
        }
      }

      var actBtns = addEl("div", { class: "spa-prop-row" });
      var bSym = addEl("button", { type: "button", class: "spa-btn" }, "Make Symbol");
      bSym.addEventListener("click", openSymbolModal);
      var bDel = addEl("button", { type: "button", class: "spa-btn spa-btn-red" }, "Delete");
      bDel.addEventListener("click", deleteSelected);
      actBtns.appendChild(bSym);
      actBtns.appendChild(bDel);
      propsBody.appendChild(actBtns);
      return;
    }

    var editSym = getEditingSymbol();
    if (editSym) {
      propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Symbol Properties"));
      var snInp = addEl("input", { class: "spa-input", type: "text", value: editSym.name || "Symbol" });
      snInp.addEventListener("change", function () {
        if (!snInp.value.trim()) return;
        pushUndo();
        editSym.name = snInp.value.trim();
        renderAll();
      });
      propsBody.appendChild(addEl("div", { class: "spa-hint" }, "Name:"));
      propsBody.appendChild(snInp);

      propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Playback Mode"));
      var smSel = addEl("select", { class: "spa-select-full" });
      [
        ["loop", "Animated Loop"],
        ["once", "Play Once"],
        ["single", "Single Frame"],
        ["button", "Button (Up/Over/Down)"]
      ].forEach(function (o) {
        var opt = addEl("option", { value: o[0] }, o[1]);
        if ((editSym.playMode || "loop") === o[0]) opt.selected = true;
        smSel.appendChild(opt);
      });
      smSel.addEventListener("change", function () {
        pushUndo();
        editSym.playMode = smSel.value;
        editSym.kind = smSel.value === "button" ? "button" : "symbol";
        if (smSel.value === "button" && (editSym.totalFrames || 1) < 3) editSym.totalFrames = 3;
        renderAll();
      });
      propsBody.appendChild(smSel);

      var stfRow = addEl("div", { class: "spa-prop-row" });
      var stfInp = addEl("input", { class: "spa-num", type: "number", min: "1", max: "2000", value: String(editSym.totalFrames || 12) });
      stfInp.addEventListener("change", function () {
        pushUndo();
        editSym.totalFrames = Math.max(editSym.playMode === "button" ? 3 : 1, Math.min(2000, Math.round(Number(stfInp.value) || 12)));
        clampSelection();
        renderAll();
      });
      stfRow.appendChild(addEl("span", {}, "Symbol Frames:"));
      stfRow.appendChild(stfInp);
      propsBody.appendChild(stfRow);

      var backPBtn = addEl("button", { type: "button", class: "spa-btn spa-btn-gold" }, "← Back to Parent Timeline");
      backPBtn.style.width = "100%";
      backPBtn.addEventListener("click", exitOneLevel);
      propsBody.appendChild(backPBtn);
      propsBody.appendChild(addEl("div", { class: "spa-hint" }, "Everything you draw here is centered on the (0,0) pivot crosshair. Changes update every instance on the main timeline live!"));
      return;
    }

    // Document Properties (UNCAPPED Stage Size!)
    propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Document Properties (Stage Size)"));
    var szGrid = addEl("div", { class: "spa-prop-grid" });
    var wLbl = addEl("label", {}, "Width (px)");
    var wInp = addEl("input", { class: "spa-input", type: "number", min: "16", value: String(project.width || 550) });
    wLbl.appendChild(wInp);
    var hLbl = addEl("label", {}, "Height (px)");
    var hInp = addEl("input", { class: "spa-input", type: "number", min: "16", value: String(project.height || 400) });
    hLbl.appendChild(hInp);
    szGrid.appendChild(wLbl);
    szGrid.appendChild(hLbl);
    propsBody.appendChild(szGrid);

    function applyStageSize(nw, nh) {
      var cw = Math.max(16, Math.round(Number(nw) || project.width || 550));
      var ch = Math.max(16, Math.round(Number(nh) || project.height || 400));
      if (cw === project.width && ch === project.height) return;
      pushUndo();
      project.width = cw;
      project.height = ch;
      renderAll();
      setStatus("Stage size set to <b>" + cw + "×" + ch + "</b> (no max cap)!");
    }

    var szActRow = addEl("div", { class: "spa-prop-row" });
    var btnApplySize = addEl("button", { type: "button", class: "spa-btn spa-btn-gold" }, "Apply Size");
    btnApplySize.addEventListener("click", function () { applyStageSize(wInp.value, hInp.value); });
    szActRow.appendChild(btnApplySize);
    propsBody.appendChild(szActRow);

    var presetRow = addEl("div", { class: "spa-prop-row" });
    [
      ["550×400", 550, 400],
      ["960×540", 960, 540],
      ["1280×720", 1280, 720],
      ["1920×1080", 1920, 1080],
      ["600×600", 600, 600]
    ].forEach(function (pr) {
      var pb = addEl("button", { type: "button", class: "spa-btn spa-btn-mini" }, pr[0]);
      pb.addEventListener("click", function () { applyStageSize(pr[1], pr[2]); });
      presetRow.appendChild(pb);
    });
    propsBody.appendChild(presetRow);

    var bgRow = addEl("div", { class: "spa-prop-row" });
    var bgSwBtn = addEl("button", { type: "button", class: "spa-swatch-btn", title: "Click to change Stage background color" });
    var bgSwFill = addEl("span", { class: "spa-swatch-fill" });
    bgSwFill.style.background = project.bgColor || "#ffffff";
    bgSwBtn.appendChild(bgSwFill);
    bgSwBtn.addEventListener("click", function () {
      openColorPicker(project.bgColor || "#ffffff", "Stage Background").then(function (c) {
        if (!c) return;
        project.bgColor = c;
        bgSwFill.style.background = c;
        renderStage();
      });
    });
    bgRow.appendChild(addEl("span", {}, "Stage BG:"));
    bgRow.appendChild(bgSwBtn);
    propsBody.appendChild(bgRow);

    if (layer && layer.role !== "audio" && layer.role !== "camera") {
      var lNameRow = addEl("div", { class: "spa-prop-row" });
      lNameRow.appendChild(addEl("span", { style: "font-size:10px;font-weight:800;white-space:nowrap;" }, "Layer:"));
      var lNameInp = addEl("input", { class: "spa-input", type: "text", style: "flex:1;" });
      lNameInp.value = layer.name || "";
      lNameInp.addEventListener("change", function () {
        if (!lNameInp.value.trim()) return;
        pushUndo();
        layer.name = lNameInp.value.trim();
        renderTimeline();
      });
      lNameRow.appendChild(lNameInp);
      propsBody.appendChild(lNameRow);

      var lOpPct = Math.round((layer.opacity != null ? Number(layer.opacity) : 1) * 100);
      var lOpLbl = addEl("div", { class: "spa-prop-lbl" }, "Layer Opacity (" + layer.name + "): " + lOpPct + "%");
      var lOpInp = addEl("input", { type: "range", min: "0", max: "100", value: String(lOpPct) });
      lOpInp.style.width = "100%";
      lOpInp.addEventListener("input", function () {
        layer.opacity = Math.max(0, Math.min(1, Number(lOpInp.value) / 100));
        lOpLbl.textContent = "Layer Opacity (" + layer.name + "): " + lOpInp.value + "%";
        renderStage();
      });
      lOpInp.addEventListener("change", function () { renderTimeline(); });
      propsBody.appendChild(lOpLbl);
      propsBody.appendChild(lOpInp);
    }

    propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Frame " + curFrame + " Action (Script)"));
    var fAct = (kf && kf.action) || { kind: "none", targetFrame: 1, js: "" };
    var fSel = addEl("select", { class: "spa-select-full" });
    [
      ["none", "None (continue)"],
      ["stop", "stop() — pause here"],
      ["gotoAndPlay", "gotoAndPlay(frame)"],
      ["gotoAndStop", "gotoAndStop(frame)"]
    ].forEach(function (o) {
      var opt = addEl("option", { value: o[0] }, o[1]);
      if (fAct.kind === o[0]) opt.selected = true;
      fSel.appendChild(opt);
    });
    fSel.addEventListener("change", function () {
      pushUndo();
      var targetKf = getOrCreateKeyframe(layer, curFrame, true);
      targetKf.action = targetKf.action || { kind: "none", targetFrame: 1, js: "" };
      targetKf.action.kind = fSel.value;
      renderTimeline();
      renderProps();
    });
    propsBody.appendChild(fSel);

    if (fAct.kind === "gotoAndPlay" || fAct.kind === "gotoAndStop") {
      var ftfRow = addEl("div", { class: "spa-prop-row" });
      var ftfInp = addEl("input", { class: "spa-num", type: "number", min: "1", max: String(project.totalFrames || 60), value: String(fAct.targetFrame || 1) });
      ftfInp.addEventListener("change", function () {
        var targetKf = getOrCreateKeyframe(layer, curFrame, true);
        targetKf.action.targetFrame = Number(ftfInp.value) || 1;
      });
      ftfRow.appendChild(addEl("span", {}, "Target Frame:"));
      ftfRow.appendChild(ftfInp);
      propsBody.appendChild(ftfRow);
    }

    propsBody.appendChild(addEl("div", { class: "spa-hint" }, "Tip: Use Erase (E) in Up-to-Intersection mode to trim overhanging vector lines cleanly!"));
  }

  /* ---------------- Library Panel with Drag-and-Drop Folders ---------------- */
  function placeSymbolInstance(sym, px, py) {
    var editSym = getEditingSymbol();
    if (editSym && wouldCreateCycle(editSym.id, sym.id)) {
      setStatus("⚠️ Cannot place <b>" + sym.name + "</b> inside itself (that would make an infinite loop)!");
      return;
    }
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to draw or place symbols!");
      return;
    }
    if (!layer.visible) { setStatus("This layer is hidden — click the eye icon in the Timeline to show it first!"); return; }
    if (layer.locked) { setStatus("Layer is locked!"); return; }
    pushUndo();
    var kf = getOrCreateKeyframe(layer, curFrame, true);
    var inst = {
      id: Vec.uid("inst"),
      type: "instance",
      symbolId: sym.id,
      instanceName: sym.name.toLowerCase().replace(/[^a-z0-9]/g, "") + "_" + Math.floor(Math.random() * 99),
      x: Math.round(px),
      y: Math.round(py),
      scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
      action: sym.playMode === "button" ? { kind: "addScore", targetFrame: 1, js: "" } : undefined
    };
    kf.items.push(inst);
    selectedIds = [inst.id];
    renderAll();
    setStatus("Placed instance of <b>" + sym.name + "</b>!");
  }

  function buildSymbolRow(sym) {
    RT.normalizeSymbol(sym);
    var row = document.createElement("div");
    row.className = "spa-lib-row";
    row.draggable = true;
    row.title = "Double-click to edit symbol timeline • Drag into a folder or onto stage";
    row.addEventListener("dblclick", function (e) {
      e.stopPropagation();
      enterSymbol(sym.id);
    });
    row.addEventListener("dragstart", function (e) {
      draggedSymbolId = sym.id;
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "symbol:" + sym.id);
      }
      row.classList.add("is-dragging");
    });
    row.addEventListener("dragend", function () {
      draggedSymbolId = null;
      row.classList.remove("is-dragging");
      libraryBody.querySelectorAll(".is-drop-target").forEach(function (el) {
        el.classList.remove("is-drop-target");
      });
    });

    var top = document.createElement("div");
    top.className = "spa-lib-top";
    var grip = document.createElement("span");
    grip.className = "spa-drag-grip";
    grip.textContent = "⋮⋮";
    grip.title = "Drag into a folder or onto the stage";
    var meta = document.createElement("div");
    meta.className = "spa-lib-meta";
    var nm = document.createElement("div");
    nm.className = "spa-lib-name";
    var icon = sym.playMode === "button" ? "🔘 " : sym.playMode === "single" ? "🧩 " : "🎞️ ";
    nm.textContent = icon + sym.name;
    var kd = document.createElement("div");
    kd.className = "spa-lib-kind";
    var modeTxt = sym.playMode === "button" ? "button" : sym.playMode === "single" ? "single" : sym.playMode === "once" ? "once" : "loop";
    kd.textContent = modeTxt + " • " + (sym.totalFrames || 1) + "f";
    meta.appendChild(nm);
    meta.appendChild(kd);

    var acts = document.createElement("div");
    acts.className = "spa-lib-actions";

    var bEdit = document.createElement("button");
    bEdit.type = "button";
    bEdit.className = "spa-btn spa-btn-mini";
    bEdit.textContent = "Edit";
    bEdit.title = "Open this symbol's own timeline";
    bEdit.addEventListener("click", function (e) {
      e.stopPropagation();
      enterSymbol(sym.id);
    });

    var bPlace = document.createElement("button");
    bPlace.type = "button";
    bPlace.className = "spa-btn spa-btn-mini";
    bPlace.textContent = "+ Place";
    bPlace.addEventListener("click", function (e) {
      e.stopPropagation();
      var pos = isEditingSymbol() ? { x: 0, y: 0 } : { x: (project.width || 550) / 2, y: (project.height || 400) / 2 };
      placeSymbolInstance(sym, pos.x, pos.y);
    });

    acts.appendChild(bEdit);
    acts.appendChild(bPlace);
    top.appendChild(grip);
    top.appendChild(meta);
    top.appendChild(acts);
    row.appendChild(top);
    return row;
  }

  function renderLibrary() {
    libraryBody.innerHTML = "";
    var keys = Object.keys(project.library || {});
    var folders = project.libraryFolders || [];
    if (!keys.length && !folders.length) {
      var empty = document.createElement("div");
      empty.className = "spa-hint";
      empty.textContent = "No symbols yet! Select item(s) and click '+ Symbol' (or Insert → New Blank Symbol) to create one.";
      libraryBody.appendChild(empty);
      return;
    }

    // Folders (drop targets!)
    folders.forEach(function (fn) {
      var inside = keys.map(function (id) { return project.library[id]; }).filter(function (s) { return s.folder === fn; });
      var box = document.createElement("div");
      box.className = "spa-lib-folder";
      box.addEventListener("dragover", function (e) {
        if (!draggedSymbolId) return;
        e.preventDefault();
        box.classList.add("is-drop-target");
      });
      box.addEventListener("dragleave", function (e) {
        if (!box.contains(e.relatedTarget)) box.classList.remove("is-drop-target");
      });
      box.addEventListener("drop", function (e) {
        if (!draggedSymbolId || !project.library[draggedSymbolId]) return;
        e.preventDefault();
        box.classList.remove("is-drop-target");
        var sym = project.library[draggedSymbolId];
        draggedSymbolId = null;
        if (sym.folder !== fn) {
          pushUndo();
          sym.folder = fn;
        }
        collapsedFolders[fn] = false;
        renderLibrary();
        setStatus("Moved <b>" + sym.name + "</b> into 📁 <b>" + fn + "</b>.");
      });

      var head = document.createElement("div");
      head.className = "spa-lib-folder-head";
      var span = document.createElement("span");
      span.textContent = (collapsedFolders[fn] ? "▸ " : "▾ ") + "📁 " + fn + " (" + inside.length + ")";
      head.addEventListener("click", function () {
        collapsedFolders[fn] = !collapsedFolders[fn];
        renderLibrary();
      });
      var delF = document.createElement("button");
      delF.type = "button";
      delF.className = "spa-btn spa-btn-mini";
      delF.textContent = "×";
      delF.title = "Delete folder (symbols move safely to Root)";
      delF.addEventListener("click", function (e) {
        e.stopPropagation();
        pushUndo();
        inside.forEach(function (s) { s.folder = ""; });
        project.libraryFolders = folders.filter(function (x) { return x !== fn; });
        renderLibrary();
      });
      head.appendChild(span);
      head.appendChild(delF);
      box.appendChild(head);

      if (!collapsedFolders[fn]) {
        var children = document.createElement("div");
        children.className = "spa-lib-children";
        inside.forEach(function (sym) { children.appendChild(buildSymbolRow(sym)); });
        if (!inside.length) {
          var hint = document.createElement("div");
          hint.className = "spa-hint";
          hint.textContent = "(Empty — drag symbols here)";
          children.appendChild(hint);
        }
        box.appendChild(children);
      }
      libraryBody.appendChild(box);
    });

    // Root symbols zone (drop target to un-folder!)
    var rootSyms = keys.map(function (id) { return project.library[id]; })
      .filter(function (s) { return !s.folder || folders.indexOf(s.folder) === -1; });
    var rootZone = document.createElement("div");
    rootZone.className = "spa-lib-root-zone" + (folders.length ? " has-folders" : "");
    if (folders.length) {
      var rTitle = document.createElement("div");
      rTitle.className = "spa-lib-root-title";
      rTitle.textContent = "Root (drag here to un-folder)";
      rootZone.appendChild(rTitle);
    }
    rootZone.addEventListener("dragover", function (e) {
      if (!draggedSymbolId) return;
      e.preventDefault();
      rootZone.classList.add("is-drop-target");
    });
    rootZone.addEventListener("dragleave", function (e) {
      if (!rootZone.contains(e.relatedTarget)) rootZone.classList.remove("is-drop-target");
    });
    rootZone.addEventListener("drop", function (e) {
      if (!draggedSymbolId || !project.library[draggedSymbolId]) return;
      e.preventDefault();
      rootZone.classList.remove("is-drop-target");
      var sym = project.library[draggedSymbolId];
      draggedSymbolId = null;
      if (sym.folder) {
        pushUndo();
        sym.folder = "";
      }
      renderLibrary();
      setStatus("Moved <b>" + sym.name + "</b> back to Root.");
    });
    rootSyms.forEach(function (sym) { rootZone.appendChild(buildSymbolRow(sym)); });
    libraryBody.appendChild(rootZone);
  }

  /* ---------------- Create / Convert to Symbol Dialog ---------------- */
  var symModal = document.getElementById("symbol-modal");
  var symModalTitle = document.getElementById("sym-modal-title");
  var symNameInp = document.getElementById("sym-name-input");
  var symFolderSel = document.getElementById("sym-folder-select");
  var btnSymCreate = document.getElementById("btn-sym-create");
  var btnSymCreateEdit = document.getElementById("btn-sym-create-edit");

  function openSymbolModal(defaultMode, blankMode) {
    var sels = getSelectedItems();
    symModalBlankMode = !!blankMode;
    if (!symModalBlankMode && !sels.length) {
      setStatus("Select item(s) on stage first, or use <b>Insert → New Blank Symbol...</b>!");
      return;
    }
    if (symModalTitle) symModalTitle.textContent = symModalBlankMode ? "New Blank Symbol" : "Convert to Symbol";
    if (btnSymCreate) btnSymCreate.textContent = symModalBlankMode ? "Create in Library" : "Create Symbol";
    if (btnSymCreateEdit) btnSymCreateEdit.textContent = "Create & Edit Timeline";

    symNameInp.value = "Symbol " + (Object.keys(project.library || {}).length + 1);
    symFolderSel.innerHTML = "";
    var ro = document.createElement("option");
    ro.value = "";
    ro.textContent = "(Root)";
    symFolderSel.appendChild(ro);
    (project.libraryFolders || []).forEach(function (fn) {
      var o = document.createElement("option");
      o.value = fn;
      o.textContent = "📁 " + fn;
      symFolderSel.appendChild(o);
    });
    var modeToPick = defaultMode === "graphic" ? "single" : defaultMode;
    if (modeToPick) {
      var r = symModal.querySelector('input[name="sym-mode"][value="' + modeToPick + '"]');
      if (r) r.checked = true;
    }
    symModal.classList.remove("hidden");
    symNameInp.focus();
  }

  function closeSymbolModal() {
    symModal.classList.add("hidden");
  }

  function confirmCreateSymbol(enterAfter) {
    var sels = symModalBlankMode ? [] : getSelectedItems();
    if (!symModalBlankMode && !sels.length) { closeSymbolModal(); return; }
    var name = symNameInp.value.trim() || "My Symbol";
    var checked = symModal.querySelector('input[name="sym-mode"]:checked');
    var playMode = checked ? checked.value : "loop";
    var folder = symFolderSel.value || "";

    pushUndo();
    var symId = Vec.uid("sym");
    var localItems = [];
    var cx = 0, cy = 0;

    if (!symModalBlankMode && sels.length) {
      var gb = getCombinedBounds(sels);
      cx = gb ? gb.x + gb.w / 2 : (isEditingSymbol() ? 0 : (project.width || 550) / 2);
      cy = gb ? gb.y + gb.h / 2 : (isEditingSymbol() ? 0 : (project.height || 400) / 2);
      localItems = sels.map(function (it) {
        var c = Vec.clone(it);
        c.x = (c.x || 0) - cx;
        c.y = (c.y || 0) - cy;
        return c;
      });
    }

    var totalFrames = playMode === "button" ? 3 : 12;
    project.library[symId] = {
      id: symId,
      name: name,
      playMode: playMode,
      kind: playMode === "button" ? "button" : "symbol",
      folder: folder,
      totalFrames: totalFrames,
      layers: [
        {
          id: Vec.uid("sl"),
          name: "Layer 1",
          role: "normal",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: localItems }
          ]
        }
      ]
    };

    if (!symModalBlankMode && sels.length) {
      var kf = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
      var idsToRemove = sels.map(function (s) { return s.id; });
      kf.items = kf.items.filter(function (i) { return idsToRemove.indexOf(i.id) === -1; });
      var inst = {
        id: Vec.uid("inst"),
        type: "instance",
        symbolId: symId,
        instanceName: name.toLowerCase().replace(/[^a-z0-9]/g, "") || "sym",
        x: Math.round(cx), y: Math.round(cy), scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
        action: playMode === "button" ? { kind: "gotoAndPlay", targetFrame: 1, js: "" } : undefined
      };
      kf.items.push(inst);
      selectedIds = [inst.id];
    }

    closeSymbolModal();
    if (enterAfter) {
      enterSymbol(symId);
    } else {
      renderAll();
      setStatus("Created symbol <b>" + name + "</b>" + (folder ? " in 📁 " + folder : "") + " — double-click to edit its timeline!");
    }
  }

  function deleteSelected() {
    if (!selectedIds.length) return;
    pushUndo();
    var kf = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
    kf.items = kf.items.filter(function (i) { return selectedIds.indexOf(i.id) === -1; });
    selectedIds = [];
    renderAll();
  }

  function copySelected() {
    var sels = getSelectedItems();
    if (!sels.length) { setStatus("Select item(s) first to Copy!"); return; }
    itemClipboard = sels.map(function (it) { return Vec.clone(it); });
    setStatus("Copied <b>" + itemClipboard.length + "</b> item(s) — press Paste!");
  }

  function cutSelected() {
    var sels = getSelectedItems();
    if (!sels.length) { setStatus("Select item(s) first to Cut!"); return; }
    itemClipboard = sels.map(function (it) { return Vec.clone(it); });
    deleteSelected();
    setStatus("Cut <b>" + itemClipboard.length + "</b> item(s)!");
  }

  function pasteClipboard(inPlace) {
    if (!itemClipboard.length) { setStatus("Nothing copied yet — select an item and click Copy!"); return; }
    var layer = getActiveLayer();
    if (!layer || layer.role === "audio") { setStatus("Select a Vector Layer to paste!"); return; }
    if (!layer.visible) { setStatus("This layer is hidden — show it before pasting!"); return; }
    if (layer.locked) { setStatus("This layer is locked — unlock it before pasting!"); return; }
    pushUndo();
    var kf = getOrCreateKeyframe(layer, curFrame, true);
    var offset = inPlace ? 0 : 16;
    var nextSel = [];
    itemClipboard.forEach(function (src) {
      var copy = Vec.clone(src);
      copy.id = Vec.uid(src.type === "instance" ? "inst" : (src.type || "it"));
      copy.x = Math.round((copy.x || 0) + offset);
      copy.y = Math.round((copy.y || 0) + offset);
      kf.items.push(copy);
      nextSel.push(copy.id);
    });
    selectedIds = nextSel;
    setTool("select");
    renderAll();
    setStatus(inPlace ? "Pasted in place!" : "Pasted <b>" + nextSel.length + "</b> item(s)!");
  }

  /* ---------------- Stage Pointer Interaction ---------------- */
  var dragState = null;

  function toStage(e) {
    var r = stageCanvas.getBoundingClientRect();
    var origin = getStageOrigin();
    return {
      x: ((e.clientX - r.left) / (r.width || 1)) * (project.width || 550) - origin.x,
      y: ((e.clientY - r.top) / (r.height || 1)) * (project.height || 400) - origin.y
    };
  }

  function runEraseAt(p) {
    var tl = getActiveTimeline();
    var layer = getActiveLayer();
    var kf = getOrCreateKeyframe(layer, curFrame, true);
    var allBoundary = [];
    if (eraserModeEl.value === "intersection") {
      for (var li = tl.layers.length - 1; li >= 0; li--) {
        if (!tl.layers[li].visible || tl.layers[li].role === "camera") continue;
        RT.evaluateLayerAtFrame(tl.layers[li], curFrame).forEach(function (it) { allBoundary.push(it); });
      }
    }
    var res = Vec.eraseVectorItems(kf.items, p.x, p.y, {
      mode: eraserModeEl.value,
      radius: Number(eraserSizeEl.value) || 10,
      library: project.library,
      allItems: allBoundary.length ? allBoundary : kf.items
    });
    if (res.changed) {
      kf.items = res.items;
      renderStage();
      return true;
    }
    return false;
  }

  stageCanvas.addEventListener("pointerdown", function (e) {
    stopPlay();
    if (camView) {
      setStatus("Turn off <b>👁 Cam View</b> to edit artwork on stage!");
      return;
    }
    var p = toStage(e);
    if (tool === "hand") {
      dragState = { mode: "pan", sx: e.clientX, sy: e.clientY, sl: stageViewport.scrollLeft, st: stageViewport.scrollTop };
      stageCanvas.setPointerCapture(e.pointerId);
      return;
    }
    if (tool === "pick") {
      var originPick = getStageOrigin();
      var px = stageCtx.getImageData(
        Math.max(0, Math.min(stageCanvas.width - 1, Math.floor((p.x + originPick.x) * currentRenderScale))),
        Math.max(0, Math.min(stageCanvas.height - 1, Math.floor((p.y + originPick.y) * currentRenderScale))),
        1, 1
      ).data;
      var hex = rgbaToCss(px[0], px[1], px[2], px[3] / 255);
      var applyStroke = !pickApplyStrokeEl || pickApplyStrokeEl.checked;
      var applyFill = !pickApplyFillEl || pickApplyFillEl.checked;
      var patch = {};
      if (applyStroke) { strokeColorVal = hex; patch.strokeColor = hex; }
      if (applyFill) { fillColorVal = hex; patch.fillColor = hex; }
      refreshColorSwatches();
      if (Object.keys(patch).length && selectedIds.length) applyColorChangeToSelection(patch);
      var tgtLbl = (applyStroke && applyFill) ? "Line &amp; Fill" : applyStroke ? "Line" : applyFill ? "Fill" : "neither (check Line or Fill!)";
      setStatus("Picked <b>" + hex + "</b> → " + tgtLbl);
      return;
    }
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to draw or place symbols!");
      return;
    }
    if (!layer.visible) { setStatus("This layer is hidden — click the eye icon in the Timeline to show it first!"); return; }
    if (layer.locked) { setStatus("This layer is locked — unlock it in the Timeline!"); return; }

    if (layer.role === "bitmap") {
      var bmKf = getOrCreateKeyframe(layer, curFrame, true);
      var bmC = getBitmapCanvas(bmKf);
      var bmCtx = bmC.getContext("2d");
      if (tool === "eraser") {
        pushUndo();
        var erR = Math.max(2, Number(eraserSizeEl.value) || 10);
        bmCtx.save();
        bmCtx.globalCompositeOperation = "destination-out";
        bmCtx.beginPath();
        bmCtx.arc(p.x, p.y, erR, 0, Math.PI * 2);
        bmCtx.fill();
        bmCtx.restore();
        dragState = { mode: "bm_erase", kf: bmKf, canvas: bmC, lx: p.x, ly: p.y, r: erR };
        stageCanvas.setPointerCapture(e.pointerId);
        scheduleStageRender();
        return;
      }
      if (tool === "fill") {
        pushUndo();
        floodFillBitmapCanvas(bmC, p.x, p.y, fillColorVal);
        syncBitmapDataUrl(bmKf, bmC);
        scheduleStageRender();
        return;
      }
      if (tool === "brush" || tool === "fillbrush") {
        pushUndo();
        var useVarBm = !!(pressureEnabledEl && pressureEnabledEl.checked && e.pointerType === "pen");
        var minRBm = Math.max(0.05, Math.min(0.9, (Number(pressureMinEl && pressureMinEl.value) || 15) / 100));
        var maxWBm = Math.max(tool === "fillbrush" ? 4 : 1, Number(strokeWidthEl.value) || 3);
        var p0Bm = useVarBm ? Math.max(0.05, Math.min(1, e.pressure || 0.5)) : 1;
        var w0Bm = Math.max(0.8, maxWBm * (minRBm + (1 - minRBm) * p0Bm));
        var colBm = tool === "fillbrush" ? fillColorVal : strokeColorVal;
        bmCtx.fillStyle = colBm;
        bmCtx.beginPath();
        bmCtx.arc(p.x, p.y, w0Bm * 0.5, 0, Math.PI * 2);
        bmCtx.fill();
        dragState = { mode: "bm_brush", kf: bmKf, canvas: bmC, lx: p.x, ly: p.y, col: colBm, maxW: maxWBm, minR: minRBm, useVar: useVarBm };
        stageCanvas.setPointerCapture(e.pointerId);
        scheduleStageRender();
        return;
      }
      if (tool === "line" || tool === "rect" || tool === "oval") {
        dragState = { mode: "bm_" + tool, kf: bmKf, canvas: bmC, sx: p.x, sy: p.y, cx: p.x, cy: p.y };
        stageCanvas.setPointerCapture(e.pointerId);
        return;
      }
      setStatus("Bitmap layer — use <b>Brush</b>, <b>Blob</b>, <b>Erase</b>, <b>Fill</b>, <b>Line</b>, <b>Rect</b>, or <b>Oval</b>!");
      return;
    }

    if (tool === "eraser") {
      eraserCursor = p;
      pushUndo();
      var didErase = runEraseAt(p);
      dragState = { mode: "eraser", changed: didErase };
      stageCanvas.setPointerCapture(e.pointerId);
      renderStage();
      return;
    }

    if (tool === "fill") {
      var tlFill = getActiveTimeline();
      var originFill = getStageOrigin();
      var boundaryItems = [];
      if (fillAllLayersEl.checked) {
        for (var li = tlFill.layers.length - 1; li >= 0; li--) {
          if (tlFill.layers[li].visible && tlFill.layers[li].role !== "camera") {
            RT.evaluateLayerAtFrame(tlFill.layers[li], curFrame).forEach(function (it) { boundaryItems.push(it); });
          }
        }
      } else {
        boundaryItems = RT.evaluateLayerAtFrame(layer, curFrame);
      }
      var res = Vec.computeVectorFill(boundaryItems, project.width || 550, project.height || 400, p.x, p.y, {
        fillColor: fillColorEl.value,
        gapClose: gapCloseEl.value,
        library: project.library,
        offsetX: originFill.x,
        offsetY: originFill.y,
        frame: curFrame
      });
      if (!res.ok) {
        setStatus("⚠️ " + res.reason);
        return;
      }
      pushUndo();
      var fKf = getOrCreateKeyframe(layer, curFrame, true);
      fKf.items.unshift(res.item);
      selectedIds = [res.item.id];
      renderAll();
      setStatus("Filled closed vector region (tucked cleanly under outlines)!");
      return;
    }

    if (tool === "text") {
      var tx = Math.round(p.x);
      var ty = Math.round(p.y);
      var targetLayer = layer;
      var targetFrame = curFrame;
      var fillVal = fillColorEl.value;
      spaPrompt("Enter vector text:", "Hello!", "Add Vector Text").then(function (txt) {
        if (!txt) return;
        pushUndo();
        var tKf = getOrCreateKeyframe(targetLayer, targetFrame, true);
        var tItem = {
          id: Vec.uid("txt"), type: "text", content: txt,
          fontFamily: "Tahoma, sans-serif", fontSize: 26, bold: true,
          color: fillVal, outlineColor: "none", opacity: 1,
          x: tx, y: ty, scaleX: 1, scaleY: 1, rotation: 0
        };
        tKf.items.push(tItem);
        selectedIds = [tItem.id];
        renderAll();
      });
      return;
    }

    if (tool === "subselect") {
      var invZN = 1 / Math.max(0.05, zoom);
      var selN = getPrimarySelected();
      if (selN && (selN.type === "stroke" || selN.type === "fill")) {
        var pts = selN.type === "stroke" ? selN.points : (selN.contours && selN.contours[0]) || [];
        for (var ni = 0; ni < pts.length; ni++) {
          var wx = (selN.x || 0) + pts[ni][0] * (selN.scaleX != null ? selN.scaleX : 1);
          var wy = (selN.y || 0) + pts[ni][1] * (selN.scaleY != null ? selN.scaleY : 1);
          if (Math.hypot(wx - p.x, wy - p.y) <= 13 * invZN) {
            pushUndo();
            selectedNodeIdx = ni;
            dragState = { mode: "node", item: selN, pts: pts, idx: ni };
            stageCanvas.setPointerCapture(e.pointerId);
            return;
          }
        }
      }
      var hitN = Vec.hitTestItems(getEditableItems(), project.library, p.x, p.y, curFrame);
      selectedIds = hitN ? [hitN.id] : [];
      selectedNodeIdx = -1;
      renderAll();
      return;
    }

    if (tool === "select") {
      var curSels = getSelectedItems();
      if (curSels.length) {
        var gb = getCombinedBounds(curSels);
        if (gb) {
          var sg = getSelectionGeometry(gb);
          function beginRotate() {
            pushUndo();
            var rKf = getOrCreateKeyframe(layer, curFrame, true);
            var rTargets = rKf.items.filter(function (i) { return selectedIds.indexOf(i.id) !== -1; });
            dragState = {
              mode: "rotate",
              cx: sg.cx,
              cy: sg.cy,
              startAng: Math.atan2(p.y - sg.cy, p.x - sg.cx),
              targets: rTargets.map(function (it) {
                return { item: it, ox: it.x || 0, oy: it.y || 0, oRot: it.rotation || 0 };
              })
            };
            stageCanvas.setPointerCapture(e.pointerId);
          }

          // 1. Check top cyan Rotate handle
          if (Math.hypot(p.x - sg.rotHandle.x, p.y - sg.rotHandle.y) <= 16 * sg.invZ) {
            beginRotate();
            return;
          }

          // 2. Check ALL 4 corner handles (TL, TR, BL, BR!)
          for (var ci = 0; ci < sg.corners.length; ci++) {
            var cor = sg.corners[ci];
            if (Math.hypot(p.x - cor.x, p.y - cor.y) <= sg.hitR) {
              if (selectTransformMode === "rotate") {
                beginRotate();
                return;
              }
              pushUndo();
              var sKf = getOrCreateKeyframe(layer, curFrame, true);
              var sTargets = sKf.items.filter(function (i) { return selectedIds.indexOf(i.id) !== -1; });
              dragState = {
                mode: "scale",
                ax: cor.ax,
                ay: cor.ay,
                origDx: Math.abs(cor.x - cor.ax) < 1 ? 10 : (cor.x - cor.ax),
                origDy: Math.abs(cor.y - cor.ay) < 1 ? 10 : (cor.y - cor.ay),
                targets: sTargets.map(function (it) {
                  return { item: it, ox: it.x || 0, oy: it.y || 0, osX: it.scaleX != null ? it.scaleX : 1, osY: it.scaleY != null ? it.scaleY : 1 };
                })
              };
              stageCanvas.setPointerCapture(e.pointerId);
              return;
            }
          }

          // 3. Check just OUTSIDE any corner to rotate effortlessly!
          var insideBox = p.x >= sg.bx0 && p.x <= sg.bx1 && p.y >= sg.by0 && p.y <= sg.by1;
          if (!insideBox) {
            for (var ri = 0; ri < sg.corners.length; ri++) {
              var rc = sg.corners[ri];
              if (Math.hypot(p.x - rc.x, p.y - rc.y) <= 28 * sg.invZ) {
                beginRotate();
                return;
              }
            }
          }
        }
      }

      var hit = Vec.hitTestItems(getEditableItems(), project.library, p.x, p.y, curFrame);
      if (hit) {
        if (e.shiftKey) {
          var existsIdx = selectedIds.indexOf(hit.id);
          if (existsIdx !== -1) selectedIds.splice(existsIdx, 1);
          else selectedIds.push(hit.id);
          renderAll();
          return;
        }
        if (selectedIds.indexOf(hit.id) === -1) selectedIds = [hit.id];
        pushUndo();
        var mKf = getOrCreateKeyframe(layer, curFrame, true);
        var mTargets = mKf.items.filter(function (i) { return selectedIds.indexOf(i.id) !== -1; });
        dragState = {
          mode: "move",
          targets: mTargets.map(function (it) { return { item: it, ox: it.x || 0, oy: it.y || 0 }; }),
          sx: p.x, sy: p.y
        };
        stageCanvas.setPointerCapture(e.pointerId);
        renderAll();
        return;
      }

      // Click & drag empty stage -> Multi-select marquee!
      if (!e.shiftKey) selectedIds = [];
      marqueeRect = { x: p.x, y: p.y, w: 0, h: 0 };
      dragState = { mode: "marquee", sx: p.x, sy: p.y, addMode: !!e.shiftKey };
      stageCanvas.setPointerCapture(e.pointerId);
      renderStage();
      return;
    }

    // Drawing tools: brush, line, rect, oval
    function readStylusPressure(ev, prevP) {
      var raw = typeof ev.pressure === "number" && ev.pressure > 0 ? ev.pressure : (prevP != null ? prevP : 0.35);
      var clamped = Math.max(0.05, Math.min(1, raw));
      var curved = Math.pow(clamped, 0.85);
      var smoothed = prevP != null ? (prevP * 0.5 + curved * 0.5) : curved;
      return Math.round(smoothed * 100) / 100;
    }

    stageCanvas.setPointerCapture(e.pointerId);
    if (tool === "brush" || tool === "fillbrush") {
      var isBlob = tool === "fillbrush";
      var useVar = !!(pressureEnabledEl && pressureEnabledEl.checked && e.pointerType === "pen");
      var minR = Math.max(0.05, Math.min(0.9, (Number(pressureMinEl && pressureMinEl.value) || 15) / 100));
      var p0 = useVar ? readStylusPressure(e, null) : null;
      var firstPt = useVar
        ? [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, p0]
        : [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10];
      dragState = { mode: isBlob ? "fillbrush" : "brush", pts: [firstPt], variableWidth: useVar, minWidthRatio: minR, lastP: p0 };
      livePreviewItem = {
        id: "prev", type: "stroke", points: dragState.pts,
        strokeColor: isBlob ? fillColorVal : strokeColorVal, strokeWidth: Math.max(isBlob ? 4 : 1, Number(strokeWidthEl.value) || 3),
        variableWidth: useVar, minWidthRatio: minR,
        opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
      };
    } else if (tool === "line" || tool === "rect" || tool === "oval") {
      dragState = { mode: tool, sx: p.x, sy: p.y, cx: p.x, cy: p.y };
    }
  });

  stageCanvas.addEventListener("pointermove", function (e) {
    var p = toStage(e);
    if (tool === "eraser") eraserCursor = p;
    if (!dragState) {
      if (tool === "eraser") renderStage();
      return;
    }
    if (dragState.mode === "pan") {
      stageViewport.scrollLeft = dragState.sl - (e.clientX - dragState.sx);
      stageViewport.scrollTop = dragState.st - (e.clientY - dragState.sy);
      return;
    }
    if (dragState.mode === "bm_brush") {
      var bmCtxB = dragState.canvas.getContext("2d");
      var evs = (typeof e.getCoalescedEvents === "function" && e.getCoalescedEvents()) || [];
      if (!evs.length) evs = [e];
      bmCtxB.strokeStyle = dragState.col;
      bmCtxB.lineCap = "round";
      bmCtxB.lineJoin = "round";
      evs.forEach(function (ev) {
        var ep = toStage(ev);
        var pr = dragState.useVar ? Math.max(0.05, Math.min(1, ev.pressure || 0.5)) : 1;
        bmCtxB.lineWidth = Math.max(0.8, dragState.maxW * (dragState.minR + (1 - dragState.minR) * pr));
        bmCtxB.beginPath();
        bmCtxB.moveTo(dragState.lx, dragState.ly);
        bmCtxB.lineTo(ep.x, ep.y);
        bmCtxB.stroke();
        dragState.lx = ep.x;
        dragState.ly = ep.y;
      });
      scheduleStageRender();
      return;
    }
    if (dragState.mode === "bm_erase") {
      var bmCtxE = dragState.canvas.getContext("2d");
      bmCtxE.save();
      bmCtxE.globalCompositeOperation = "destination-out";
      bmCtxE.strokeStyle = "#000";
      bmCtxE.lineWidth = dragState.r * 2;
      bmCtxE.lineCap = "round";
      bmCtxE.beginPath();
      bmCtxE.moveTo(dragState.lx, dragState.ly);
      bmCtxE.lineTo(p.x, p.y);
      bmCtxE.stroke();
      bmCtxE.restore();
      dragState.lx = p.x;
      dragState.ly = p.y;
      scheduleStageRender();
      return;
    }
    if (dragState.mode === "bm_line" || dragState.mode === "bm_rect" || dragState.mode === "bm_oval") {
      dragState.cx = p.x; dragState.cy = p.y;
      if (dragState.mode === "bm_line") {
        livePreviewItem = {
          id: "prev", type: "line", x1: dragState.sx, y1: dragState.sy, x2: p.x, y2: p.y,
          strokeColor: strokeColorVal, strokeWidth: Number(strokeWidthEl.value) || 3,
          opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
        };
      } else {
        livePreviewItem = {
          id: "prev", type: dragState.mode.slice(3),
          x: (dragState.sx + p.x) / 2, y: (dragState.sy + p.y) / 2,
          w: Math.abs(p.x - dragState.sx), h: Math.abs(p.y - dragState.sy),
          fillColor: fillNoneEl.checked ? "none" : fillColorVal,
          strokeColor: strokeNoneEl.checked ? "none" : strokeColorVal,
          strokeWidth: strokeNoneEl.checked ? 0 : (Number(strokeWidthEl.value) || 3),
          opacity: 1, scaleX: 1, scaleY: 1, rotation: 0
        };
      }
      scheduleStageRender();
      return;
    }
    if (dragState.mode === "eraser") {
      if (runEraseAt(p)) dragState.changed = true;
      scheduleStageRender();
      return;
    }
    if (dragState.mode === "marquee") {
      marqueeRect = {
        x: Math.min(dragState.sx, p.x),
        y: Math.min(dragState.sy, p.y),
        w: Math.abs(p.x - dragState.sx),
        h: Math.abs(p.y - dragState.sy)
      };
      scheduleStageRender();
      return;
    }
    if (dragState.mode === "move") {
      var dx = p.x - dragState.sx;
      var dy = p.y - dragState.sy;
      dragState.targets.forEach(function (t) {
        t.item.x = Math.round(t.ox + dx);
        t.item.y = Math.round(t.oy + dy);
      });
      scheduleStageRender();
    } else if (dragState.mode === "scale") {
      var ratioX = Math.max(0.08, (p.x - dragState.ax) / dragState.origDx);
      var ratioY = Math.max(0.08, (p.y - dragState.ay) / dragState.origDy);
      dragState.targets.forEach(function (t) {
        t.item.scaleX = Math.max(0.08, Math.round(t.osX * ratioX * 100) / 100);
        t.item.scaleY = Math.max(0.08, Math.round(t.osY * ratioY * 100) / 100);
        t.item.x = Math.round(dragState.ax + (t.ox - dragState.ax) * ratioX);
        t.item.y = Math.round(dragState.ay + (t.oy - dragState.ay) * ratioY);
      });
      scheduleStageRender();
    } else if (dragState.mode === "rotate") {
      var curAng = Math.atan2(p.y - dragState.cy, p.x - dragState.cx);
      var deltaDeg = ((curAng - dragState.startAng) * 180) / Math.PI;
      if (e.shiftKey) deltaDeg = Math.round(deltaDeg / 15) * 15;
      var rad = (deltaDeg * Math.PI) / 180;
      var cs = Math.cos(rad), sn = Math.sin(rad);
      dragState.targets.forEach(function (t) {
        var rdx = t.ox - dragState.cx;
        var rdy = t.oy - dragState.cy;
        t.item.x = Math.round(dragState.cx + rdx * cs - rdy * sn);
        t.item.y = Math.round(dragState.cy + rdx * sn + rdy * cs);
        t.item.rotation = Math.round(t.oRot + deltaDeg);
      });
      scheduleStageRender();
    } else if (dragState.mode === "node") {
      var it = dragState.item;
      var oldPt = dragState.pts[dragState.idx];
      var nx = Math.round(((p.x - (it.x || 0)) / (it.scaleX || 1)) * 10) / 10;
      var ny = Math.round(((p.y - (it.y || 0)) / (it.scaleY || 1)) * 10) / 10;
      dragState.pts[dragState.idx] = oldPt && oldPt.length >= 3 ? [nx, ny, oldPt[2]] : [nx, ny];
      scheduleStageRender();
    } else if (dragState.mode === "brush" || dragState.mode === "fillbrush") {
      var events = (typeof e.getCoalescedEvents === "function" && e.getCoalescedEvents()) || [];
      if (!events.length) events = [e];
      var added = false;
      for (var ei = 0; ei < events.length; ei++) {
        var ev = events[ei];
        var ep = toStage(ev);
        var last = dragState.pts[dragState.pts.length - 1];
        if (Math.hypot(ep.x - last[0], ep.y - last[1]) >= 1.8) {
          if (dragState.variableWidth) {
            var rawP = typeof ev.pressure === "number" && ev.pressure > 0 ? ev.pressure : (dragState.lastP != null ? dragState.lastP : 0.35);
            var clampedP = Math.max(0.05, Math.min(1, rawP));
            var curvedP = Math.pow(clampedP, 0.85);
            var sp = Math.round(((dragState.lastP != null ? (dragState.lastP * 0.5 + curvedP * 0.5) : curvedP)) * 100) / 100;
            dragState.lastP = sp;
            dragState.pts.push([Math.round(ep.x * 10) / 10, Math.round(ep.y * 10) / 10, sp]);
          } else {
            dragState.pts.push([Math.round(ep.x * 10) / 10, Math.round(ep.y * 10) / 10]);
          }
          added = true;
        }
      }
      if (added) scheduleStageRender();
    } else if (dragState.mode === "line") {
      dragState.cx = p.x; dragState.cy = p.y;
      livePreviewItem = {
        id: "prev", type: "line", x1: dragState.sx, y1: dragState.sy, x2: p.x, y2: p.y,
        strokeColor: strokeColorEl.value, strokeWidth: Number(strokeWidthEl.value) || 3,
        opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
      };
      scheduleStageRender();
    } else if (dragState.mode === "rect" || dragState.mode === "oval") {
      dragState.cx = p.x; dragState.cy = p.y;
      livePreviewItem = {
        id: "prev", type: dragState.mode,
        x: (dragState.sx + p.x) / 2, y: (dragState.sy + p.y) / 2,
        w: Math.abs(p.x - dragState.sx), h: Math.abs(p.y - dragState.sy),
        fillColor: fillNoneEl.checked ? "none" : fillColorEl.value,
        strokeColor: strokeNoneEl.checked ? "none" : strokeColorEl.value,
        strokeWidth: strokeNoneEl.checked ? 0 : (Number(strokeWidthEl.value) || 3),
        opacity: 1, scaleX: 1, scaleY: 1, rotation: 0
      };
      scheduleStageRender();
    }
  });

  // Block iPadOS WebKit native viewport scrolling & text selection — ONLY Pan tool scrolls!
  stageCanvas.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
  stageCanvas.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
  stageViewport.addEventListener("touchstart", function (e) {
    if (e.target && e.target.closest && e.target.closest(".ss-bar")) return;
    e.preventDefault();
  }, { passive: false });
  stageViewport.addEventListener("touchmove", function (e) {
    if (e.target && e.target.closest && e.target.closest(".ss-bar")) return;
    e.preventDefault();
  }, { passive: false });
  stageCanvas.addEventListener("selectstart", function (e) { e.preventDefault(); });
  stageCanvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  stageViewport.addEventListener("selectstart", function (e) { e.preventDefault(); });

  stageCanvas.addEventListener("pointerleave", function () {
    if (layer.role === "bitmap") {
      var bmKf = getOrCreateKeyframe(layer, curFrame, true);
      var bmC = getBitmapCanvas(bmKf);
      var bmCtx = bmC.getContext("2d");
      if (tool === "eraser") {
        pushUndo();
        var erR = Math.max(2, Number(eraserSizeEl.value) || 10);
        bmCtx.save();
        bmCtx.globalCompositeOperation = "destination-out";
        bmCtx.beginPath();
        bmCtx.arc(p.x, p.y, erR, 0, Math.PI * 2);
        bmCtx.fill();
        bmCtx.restore();
        dragState = { mode: "bm_erase", kf: bmKf, canvas: bmC, lx: p.x, ly: p.y, r: erR };
        stageCanvas.setPointerCapture(e.pointerId);
        scheduleStageRender();
        return;
      }
      if (tool === "fill") {
        pushUndo();
        floodFillBitmapCanvas(bmC, p.x, p.y, fillColorVal);
        syncBitmapDataUrl(bmKf, bmC);
        scheduleStageRender();
        return;
      }
      if (tool === "brush" || tool === "fillbrush") {
        pushUndo();
        var useVarBm = !!(pressureEnabledEl && pressureEnabledEl.checked && e.pointerType === "pen");
        var minRBm = Math.max(0.05, Math.min(0.9, (Number(pressureMinEl && pressureMinEl.value) || 15) / 100));
        var maxWBm = Math.max(tool === "fillbrush" ? 4 : 1, Number(strokeWidthEl.value) || 3);
        var p0Bm = useVarBm ? Math.max(0.05, Math.min(1, e.pressure || 0.5)) : 1;
        var w0Bm = Math.max(0.8, maxWBm * (minRBm + (1 - minRBm) * p0Bm));
        var colBm = tool === "fillbrush" ? fillColorVal : strokeColorVal;
        bmCtx.fillStyle = colBm;
        bmCtx.beginPath();
        bmCtx.arc(p.x, p.y, w0Bm * 0.5, 0, Math.PI * 2);
        bmCtx.fill();
        dragState = { mode: "bm_brush", kf: bmKf, canvas: bmC, lx: p.x, ly: p.y, col: colBm, maxW: maxWBm, minR: minRBm, useVar: useVarBm };
        stageCanvas.setPointerCapture(e.pointerId);
        scheduleStageRender();
        return;
      }
      if (tool === "line" || tool === "rect" || tool === "oval") {
        dragState = { mode: "bm_" + tool, kf: bmKf, canvas: bmC, sx: p.x, sy: p.y, cx: p.x, cy: p.y };
        stageCanvas.setPointerCapture(e.pointerId);
        return;
      }
      setStatus("Bitmap layer — use <b>Brush</b>, <b>Blob</b>, <b>Erase</b>, <b>Fill</b>, <b>Line</b>, <b>Rect</b>, or <b>Oval</b>!");
      return;
    }

    if (tool === "eraser") { eraserCursor = null; renderStage(); }
  });

  // Double-click a symbol instance on stage to enter its timeline; double-click empty stage to exit!
  stageCanvas.addEventListener("dblclick", function (e) {
    if (tool !== "select" || camView) return;
    var p = toStage(e);
    var hit = Vec.hitTestItems(getEditableItems(), project.library, p.x, p.y, curFrame);
    if (hit && hit.type === "instance" && project.library[hit.symbolId]) {
      enterSymbol(hit.symbolId);
    } else if (!hit && isEditingSymbol()) {
      exitOneLevel();
    }
  });

  // Drag symbols straight from Library onto Stage!
  stageCanvas.addEventListener("dragover", function (e) {
    if (!draggedSymbolId) return;
    e.preventDefault();
  });
  stageCanvas.addEventListener("drop", function (e) {
    if (!draggedSymbolId || !project.library[draggedSymbolId]) return;
    e.preventDefault();
    var sym = project.library[draggedSymbolId];
    draggedSymbolId = null;
    var pt = toStage(e);
    placeSymbolInstance(sym, pt.x, pt.y);
  });

  // Start marquee selection or pan from the gray pasteboard outside the canvas!
  var pbDrag = null;
  stageViewport.addEventListener("pointerdown", function (e) {
    if (e.target === stageCanvas || e.button !== 0) return;
    if (camView) return;
    var vr = stageViewport.getBoundingClientRect();
    if (e.clientX >= vr.left + stageViewport.clientWidth || e.clientY >= vr.top + stageViewport.clientHeight) return;

    if (tool === "hand") {
      pbDrag = { mode: "pan", sx: e.clientX, sy: e.clientY, sl: stageViewport.scrollLeft, st: stageViewport.scrollTop };
    } else if (tool === "select") {
      stopPlay();
      var p = toStage(e);
      var vp = toViewportContent(e);
      if (!e.shiftKey) selectedIds = [];
      pbDrag = {
        mode: "marquee",
        sx: p.x, sy: p.y, cx: p.x, cy: p.y,
        vsx: vp.x, vsy: vp.y,
        addMode: !!e.shiftKey
      };
      showPasteboardMarquee(vp.x, vp.y, vp.x, vp.y);
      renderStage();
    } else {
      return;
    }

    e.preventDefault();
    function onPbMove(ev) {
      if (!pbDrag) return;
      if (pbDrag.mode === "pan") {
        stageViewport.scrollLeft = pbDrag.sl - (ev.clientX - pbDrag.sx);
        stageViewport.scrollTop = pbDrag.st - (ev.clientY - pbDrag.sy);
      } else if (pbDrag.mode === "marquee") {
        var cp = toStage(ev);
        var cvp = toViewportContent(ev);
        pbDrag.cx = cp.x;
        pbDrag.cy = cp.y;
        showPasteboardMarquee(pbDrag.vsx, pbDrag.vsy, cvp.x, cvp.y);
      }
    }
    function onPbUp() {
      window.removeEventListener("pointermove", onPbMove);
      window.removeEventListener("pointerup", onPbUp);
      window.removeEventListener("pointercancel", onPbUp);
      var d = pbDrag;
      pbDrag = null;
      hidePasteboardMarquee();
      if (d && d.mode === "marquee") {
        var raw = {
          x: Math.min(d.sx, d.cx),
          y: Math.min(d.sy, d.cy),
          w: Math.abs(d.cx - d.sx),
          h: Math.abs(d.cy - d.sy)
        };
        if (raw.w > 2 || raw.h > 2) {
          var clamped = clampMarqueeToCanvas(raw);
          if (clamped) {
            var hits = getEditableItems().filter(function (it) {
              var b = Vec.getItemBounds(it, project.library || {}, curFrame);
              return b && rectIntersects(clamped, b);
            }).map(function (it) { return it.id; });
            if (d.addMode) {
              hits.forEach(function (id) { if (selectedIds.indexOf(id) === -1) selectedIds.push(id); });
            } else {
              selectedIds = hits;
            }
          }
        }
        renderAll();
      }
    }
    window.addEventListener("pointermove", onPbMove);
    window.addEventListener("pointerup", onPbUp);
    window.addEventListener("pointercancel", onPbUp);
  });

  stageViewport.addEventListener("dblclick", function (e) {
    if (e.target === stageCanvas) return;
    if (tool === "select" && !camView && isEditingSymbol()) {
      exitOneLevel();
    }
  });

  // Ctrl + Mouse Wheel smooth unlimited zoom on stage viewport
  stageViewport.addEventListener("wheel", function (e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      zoom = Math.round(zoom * 1.18 * 10000) / 10000;
    } else if (e.deltaY > 0) {
      zoom = Math.max(0.01, Math.round((zoom / 1.18) * 10000) / 10000);
    }
    renderStage();
  }, { passive: false });

  stageCanvas.addEventListener("pointerup", function () {
    if (!dragState) return;
    var mode = dragState.mode;
    var d = dragState;
    dragState = null;
    livePreviewItem = null;

    if (mode === "eraser") {
      if (!d.changed && undoStack.length) undoStack.pop();
      renderProps();
      return;
    }
    if (mode === "marquee") {
      if (marqueeRect && (marqueeRect.w > 2 || marqueeRect.h > 2)) {
        var clamped = clampMarqueeToCanvas(marqueeRect);
        var hits = clamped ? getEditableItems().filter(function (it) {
          var b = Vec.getItemBounds(it, project.library || {}, curFrame);
          return b && rectIntersects(clamped, b);
        }).map(function (it) { return it.id; }) : [];
        if (d.addMode) {
          hits.forEach(function (id) { if (selectedIds.indexOf(id) === -1) selectedIds.push(id); });
        } else {
          selectedIds = hits;
        }
      }
      marqueeRect = null;
      renderAll();
      return;
    }
    if (mode === "bm_brush" || mode === "bm_erase") {
      syncBitmapDataUrl(d.kf, d.canvas);
      renderStage();
      return;
    }
    if (mode === "bm_line" || mode === "bm_rect" || mode === "bm_oval") {
      if (Math.hypot(d.cx - d.sx, d.cy - d.sy) >= 2) {
        pushUndo();
        var sItem;
        if (mode === "bm_line") {
          sItem = {
            id: "tmp", type: "line", x1: d.sx, y1: d.sy, x2: d.cx, y2: d.cy,
            strokeColor: strokeColorVal, strokeWidth: Number(strokeWidthEl.value) || 3,
            opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
          };
        } else {
          sItem = {
            id: "tmp", type: mode.slice(3),
            x: (d.sx + d.cx) / 2, y: (d.sy + d.cy) / 2,
            w: Math.abs(d.cx - d.sx), h: Math.abs(d.cy - d.sy),
            fillColor: fillNoneEl.checked ? "none" : fillColorVal,
            strokeColor: strokeNoneEl.checked ? "none" : strokeColorVal,
            strokeWidth: strokeNoneEl.checked ? 0 : (Number(strokeWidthEl.value) || 3),
            opacity: 1, scaleX: 1, scaleY: 1, rotation: 0
          };
        }
        Vec.drawItem(d.canvas.getContext("2d"), sItem, project.library || {}, { frame: curFrame });
        syncBitmapDataUrl(d.kf, d.canvas);
      }
      renderStage();
      return;
    }
    if (mode === "move" || mode === "scale" || mode === "rotate" || mode === "node") {
      renderProps();
      return;
    }
    if (mode === "fillbrush" && d.pts.length >= 1) {
      pushUndo();
      var rawBPts = d.pts.length === 1
        ? [d.pts[0], d.pts[0].length >= 3 ? [d.pts[0][0] + 0.1, d.pts[0][1] + 0.1, d.pts[0][2]] : [d.pts[0][0] + 0.1, d.pts[0][1] + 0.1]]
        : d.pts;
      var kfFB = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
      var blobW = Math.max(4, Number(strokeWidthEl.value) || 8);
      var blobItem = Vec.buildFillBrushItem(rawBPts, blobW, d.minWidthRatio || 0.2, fillColorVal);
      if (blobItem) {
        var originFB = getStageOrigin();
        kfFB.items = Vec.mergeFillIntoItems(kfFB.items, blobItem, project.width || 550, project.height || 400, originFB.x, originFB.y);
      }
      renderAll();
    } else if (mode === "brush" && d.pts.length >= 1) {
      pushUndo();
      var rawPts = d.pts.length === 1
        ? [d.pts[0], d.pts[0].length >= 3 ? [d.pts[0][0] + 0.1, d.pts[0][1] + 0.1, d.pts[0][2]] : [d.pts[0][0] + 0.1, d.pts[0][1] + 0.1]]
        : d.pts;
      var smoothVal = brushSmoothEl ? Math.max(0, Number(brushSmoothEl.value) || 0) : 0.6;
      var simp = (rawPts.length >= 3 && smoothVal > 0) ? Vec.simplifyPoints(rawPts, smoothVal) : rawPts;
      var kfB = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
      var stroke = {
        id: Vec.uid("str"), type: "stroke", points: simp,
        strokeColor: strokeColorEl.value, strokeWidth: Number(strokeWidthEl.value) || 3,
        variableWidth: !!d.variableWidth,
        minWidthRatio: d.variableWidth ? d.minWidthRatio : undefined,
        opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
      };
      kfB.items.push(stroke);
      renderAll();
    } else if ((mode === "line" || mode === "rect" || mode === "oval") && Math.hypot(d.cx - d.sx, d.cy - d.sy) >= 3) {
      pushUndo();
      var kfS = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
      var newItem;
      if (mode === "line") {
        newItem = {
          id: Vec.uid("ln"), type: "line", x1: Math.round(d.sx), y1: Math.round(d.sy), x2: Math.round(d.cx), y2: Math.round(d.cy),
          strokeColor: strokeColorEl.value, strokeWidth: Number(strokeWidthEl.value) || 3,
          opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
        };
      } else {
        newItem = {
          id: Vec.uid(mode), type: mode,
          x: Math.round((d.sx + d.cx) / 2), y: Math.round((d.sy + d.cy) / 2),
          w: Math.round(Math.abs(d.cx - d.sx)), h: Math.round(Math.abs(d.cy - d.sy)),
          fillColor: fillNoneEl.checked ? "none" : fillColorEl.value,
          strokeColor: strokeNoneEl.checked ? "none" : strokeColorEl.value,
          strokeWidth: strokeNoneEl.checked ? 0 : (Number(strokeWidthEl.value) || 3),
          opacity: 1, scaleX: 1, scaleY: 1, rotation: 0
        };
      }
      kfS.items.push(newItem);
      renderAll();
    }
  });

  /* ---------------- Timeline & Playback Actions ---------------- */
  function togglePlay() {
    if (playing) stopPlay();
    else startPlay();
  }
  function startPlay() {
    stopPlay();
    playing = true;
    document.getElementById("btn-play-tl").innerHTML = "&#9632; Stop";
    if (!isEditingSymbol()) RT.startAudioPlayback(project, curFrame);
    playTimer = setInterval(function () {
      var tl = getActiveTimeline();
      var tot = tl.totalFrames || (isEditingSymbol() ? 12 : 36);
      curFrame = curFrame >= tot ? 1 : curFrame + 1;
      if (curFrame === 1 && !isEditingSymbol()) RT.startAudioPlayback(project, 1);
      renderStage();
      updatePlayheadUI();
    }, Math.round(1000 / Math.max(1, project.fps || 12)));
  }
  function stopPlay() {
    var wasPlaying = playing;
    playing = false;
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    RT.stopAudioPlayback();
    RT.stopScrubAudio();
    var pBtn = document.getElementById("btn-play-tl");
    if (pBtn) pBtn.innerHTML = "&#9654; Play";
    if (wasPlaying) renderTimeline();
  }

  function insertKeyframe(blank) {
    stopPlay();
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector or Bitmap Layer to insert keyframes!");
      return;
    }
    pushUndo();
    var existing = getExactKeyframe(layer, curFrame);
    if (existing) {
      if (blank) {
        existing.items = [];
        if (layer.role === "bitmap") {
          existing.bitmapDataUrl = null;
          if (existing.id && bitmapCanvasCache[existing.id]) {
            var bc = bitmapCanvasCache[existing.id].canvas;
            bc.getContext("2d").clearRect(0, 0, bc.width, bc.height);
            bitmapCanvasCache[existing.id].loadedUrl = null;
          }
        }
      }
    } else {
      getOrCreateKeyframe(layer, curFrame, !blank);
    }
    renderAll();
  }

  function clearKeyframe() {
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to clear keyframes!");
      return;
    }
    if (!getExactKeyframe(layer, curFrame) || layer.keyframes.length <= 1) return;
    pushUndo();
    layer.keyframes = layer.keyframes.filter(function (k) { return k.frame !== curFrame; });
    renderAll();
  }

  function toggleTween() {
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to toggle Motion Tween!");
      return;
    }
    pushUndo();
    var kf = getOrCreateKeyframe(layer, curFrame, true);
    kf.tween = kf.tween === "motion" ? "none" : "motion";
    renderAll();
    setStatus(kf.tween === "motion" ? "Motion Tween <b>ON</b> — add another Keyframe (F6) and move the object!" : "Motion Tween turned OFF.");
  }

  function addVCamLayer() {
    if (isEditingSymbol()) {
      setStatus("Exit to <b>Scene 1</b> to add a V-Cam camera layer!");
      return;
    }
    pushUndo();
    var w = project.width || 550;
    var h = project.height || 400;
    project.layers.unshift({
      id: Vec.uid("cam"),
      name: "V-Cam",
      role: "camera",
      visible: true,
      locked: false,
      keyframes: [{
        frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
        items: [{
          id: Vec.uid("cambox"), type: "rect",
          x: Math.round(w / 2), y: Math.round(h / 2),
          w: Math.round(w * 0.6), h: Math.round(h * 0.6),
          fillColor: "none", strokeColor: "#d97706", strokeWidth: 2,
          opacity: 1, scaleX: 1, scaleY: 1, rotation: 0
        }]
      }]
    });
    activeLayerIdx = 0;
    selectedIds = [project.layers[0].keyframes[0].items[0].id];
    renderAll();
    setStatus("Added <b>V-Cam</b> layer! Move, scale, or Motion Tween the camera box — hit <b>👁 Cam View</b> or <b>Test Movie</b> to preview!");
  }

  function setTool(t) {
    tool = t;
    if (t !== "eraser") eraserCursor = null;
    if (pickTargetsRow) pickTargetsRow.classList.toggle("hidden", t !== "pick");
    document.querySelectorAll(".spa-tool-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tool") === t);
    });
    stageCanvas.style.cursor = t === "hand" ? "grab" : t === "select" ? "default" : t === "eraser" ? "none" : "crosshair";
    renderStage();
  }

  /* ---------------- Test Movie Modal & Exports ---------------- */
  function openTestMovie() {
    stopPlay();
    var modal = document.getElementById("test-modal");
    var canvas = document.getElementById("test-canvas");
    var hud = document.getElementById("test-hud-info");
    document.getElementById("test-modal-title").textContent = "▶ Test Movie — " + (project.name || "Untitled");
    modal.classList.remove("hidden");
    if (activePlayer) activePlayer.destroy();
    activePlayer = RT.createPlayer(canvas, project, {
      onFrame: function (f, isPlay, sc) {
        hud.textContent = "Frame " + f + (isPlay ? " • Playing" : " • Paused") + (sc ? " • Score: " + sc : "");
      }
    });
  }

  function closeTestMovie() {
    document.getElementById("test-modal").classList.add("hidden");
    if (activePlayer) { activePlayer.destroy(); activePlayer = null; }
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function exportHtml() {
    var base = (project.name || "SunPaintAdvance").replace(/\.spa$/i, "");
    var html = RT.exportStandaloneHTML(project);
    downloadFile(base + ".html", html, "text/html");
    setStatus("Exported standalone <b>" + base + ".html</b>! Double-click it on Windows or Linux to play.");
  }

  /* ---------------- Menus & Button Wiring ---------------- */
  function closeMenus() {
    document.querySelectorAll(".spa-dropdown").forEach(function (d) { d.classList.add("hidden"); });
  }
  document.querySelectorAll(".spa-menu-btn").forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var target = document.getElementById("menu-" + btn.getAttribute("data-menu"));
      var wasHidden = target.classList.contains("hidden");
      closeMenus();
      if (wasHidden) target.classList.remove("hidden");
    });
  });
  document.addEventListener("click", closeMenus);

  document.querySelectorAll(".spa-tool-btn").forEach(function (btn) {
    btn.addEventListener("click", function () { setTool(btn.getAttribute("data-tool")); });
  });

  document.getElementById("act-new").addEventListener("click", function () { stopPlay(); editStack = []; project = Demos.createBlankProject(); RT.normalizeProject(project); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = []; renderAll(); });
  document.getElementById("act-demo-catcher").addEventListener("click", function () { stopPlay(); editStack = []; project = Demos.createSunflowerCatcherDemo(); RT.normalizeProject(project); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = []; renderAll(); setStatus("Loaded <b>Sunflower Catcher</b> — double-click the Sunflower Star or Play Button to see its inner timeline!"); });
  document.getElementById("act-demo-dressup").addEventListener("click", function () { stopPlay(); editStack = []; project = Demos.createDressUpDemo(); RT.normalizeProject(project); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = []; renderAll(); setStatus("Loaded <b>Dress-Up UI Mockup</b> — hit <b>▶ Test Movie</b>!"); });
  document.getElementById("act-save").addEventListener("click", function () {
    spaPrompt("Save SunPaint Advance project as:", project.name || "Untitled.spa", "Download .spa").then(function (name) {
      if (!name || !name.trim()) return;
      var clean = name.trim();
      if (!/\.spa$/i.test(clean)) clean += ".spa";
      project.name = clean;
      downloadFile(project.name, JSON.stringify(project, null, 2), "application/json");
      renderStage();
    });
  });
  var openInp = document.getElementById("open-spa-input");
  document.getElementById("act-open").addEventListener("click", function () { openInp.click(); });
  openInp.addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var parsed = JSON.parse(String(r.result || ""));
        if (!parsed || !Array.isArray(parsed.layers)) throw new Error("Invalid .spa file");
        stopPlay();
        editStack = [];
        project = RT.normalizeProject(parsed); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = [];
        RT.preloadProjectAudio(project, function () { renderTimeline(); renderProps(); });
        renderAll();
        setStatus("Opened <b>" + project.name + "</b>!");
      } catch (err) { setStatus("Could not open .spa: " + err.message); }
    };
    r.readAsText(f);
    openInp.value = "";
  });

  document.getElementById("act-exp-html").addEventListener("click", exportHtml);
  document.getElementById("btn-export-html").addEventListener("click", exportHtml);
  document.getElementById("act-exp-svg").addEventListener("click", function () {
    var base = (project.name || "Frame").replace(/\.spa$/i, "");
    var svg = Vec.exportFrameSVG(project, RT.evaluateFrameLayers(project, curFrame), curFrame);
    downloadFile(base + "_F" + curFrame + ".svg", svg, "image/svg+xml");
    setStatus("Exported crisp vector SVG for Frame " + curFrame + "!");
  });
  document.getElementById("act-exp-png").addEventListener("click", function () {
    var base = (project.name || "Frame").replace(/\.spa$/i, "");
    var ec = document.createElement("canvas");
    ec.width = project.width || 550;
    ec.height = project.height || 400;
    RT.renderCompositeFrame(ec.getContext("2d"), project, curFrame, { useCamera: true });
    ec.toBlob(function (blob) {
      if (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a"); a.href = url; a.download = base + "_F" + curFrame + ".png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      }
    });
  });

  document.getElementById("act-key").addEventListener("click", function () { insertKeyframe(false); });
  document.getElementById("act-blank").addEventListener("click", function () { insertKeyframe(true); });
  document.getElementById("act-tween").addEventListener("click", toggleTween);
  document.getElementById("act-sym-convert").addEventListener("click", function () { openSymbolModal("loop", false); });
  document.getElementById("act-sym-blank").addEventListener("click", function () { openSymbolModal("loop", true); });
  document.getElementById("act-add-layer").addEventListener("click", function () {
    var tl = getActiveTimeline();
    pushUndo();
    tl.layers.unshift({ id: Vec.uid("layer"), name: "Layer " + (tl.layers.length + 1), role: "normal", visible: true, locked: false, keyframes: [{ frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [] }] });
    activeLayerIdx = 0; renderAll();
  });
  document.getElementById("act-play").addEventListener("click", togglePlay);
  document.getElementById("act-test-movie").addEventListener("click", openTestMovie);
  document.getElementById("act-undo").addEventListener("click", undo);
  document.getElementById("act-redo").addEventListener("click", redo);
  document.getElementById("act-copy").addEventListener("click", copySelected);
  document.getElementById("act-cut").addEventListener("click", cutSelected);
  document.getElementById("act-paste").addEventListener("click", function () { pasteClipboard(false); });
  document.getElementById("act-paste-place").addEventListener("click", function () { pasteClipboard(true); });

  var btnUndoTop = document.getElementById("btn-undo");
  if (btnUndoTop) btnUndoTop.addEventListener("click", undo);
  var btnRedoTop = document.getElementById("btn-redo");
  if (btnRedoTop) btnRedoTop.addEventListener("click", redo);
  var btnCopyTop = document.getElementById("btn-copy");
  if (btnCopyTop) btnCopyTop.addEventListener("click", copySelected);
  var btnPasteTop = document.getElementById("btn-paste");
  if (btnPasteTop) btnPasteTop.addEventListener("click", function () { pasteClipboard(false); });

  if (strokeSwatchBtn) {
    strokeSwatchBtn.addEventListener("click", function () {
      openColorPicker(strokeColorVal, "Line / Stroke Color").then(function (c) {
        if (!c) return;
        strokeColorVal = c;
        if (strokeNoneEl) strokeNoneEl.checked = false;
        refreshColorSwatches();
        if (selectedIds.length) { pushUndo(); applyColorChangeToSelection({ strokeColor: c }); }
      });
    });
  }
  if (fillSwatchBtn) {
    fillSwatchBtn.addEventListener("click", function () {
      openColorPicker(fillColorVal, "Fill Color").then(function (c) {
        if (!c) return;
        fillColorVal = c;
        if (fillNoneEl) fillNoneEl.checked = false;
        refreshColorSwatches();
        if (selectedIds.length) { pushUndo(); applyColorChangeToSelection({ fillColor: c }); }
      });
    });
  }
  if (strokeNoneEl) {
    strokeNoneEl.addEventListener("change", function () {
      refreshColorSwatches();
      if (selectedIds.length) { pushUndo(); applyColorChangeToSelection({ strokeColor: strokeNoneEl.checked ? "none" : strokeColorVal }); }
    });
  }
  if (fillNoneEl) {
    fillNoneEl.addEventListener("change", function () {
      refreshColorSwatches();
      if (selectedIds.length) { pushUndo(); applyColorChangeToSelection({ fillColor: fillNoneEl.checked ? "none" : fillColorVal }); }
    });
  }
  if (strokeWidthEl) {
    strokeWidthEl.addEventListener("change", function () {
      if (selectedIds.length) { pushUndo(); applyColorChangeToSelection({ strokeWidth: Math.max(1, Number(strokeWidthEl.value) || 3) }); }
    });
  }

  document.getElementById("btn-test-movie").addEventListener("click", openTestMovie);
  document.getElementById("btn-test-close").addEventListener("click", closeTestMovie);
  document.getElementById("btn-test-restart").addEventListener("click", function () { if (activePlayer) activePlayer.restart(); });
  document.getElementById("btn-test-export").addEventListener("click", exportHtml);

  var btnPlayTl = document.getElementById("btn-play-tl");
  btnPlayTl.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    e.stopPropagation();
    togglePlay();
  });
  btnPlayTl.addEventListener("click", function (e) {
    // Keyboard activation (Enter/Space) fallback when pointerdown didn't fire
    if (e.detail === 0) togglePlay();
  });
  document.getElementById("btn-onion").addEventListener("click", function (e) { onionSkin = !onionSkin; e.currentTarget.classList.toggle("active", onionSkin); renderStage(); });
  document.getElementById("btn-scrub-audio").addEventListener("click", function (e) {
    scrubAudio = !scrubAudio;
    e.currentTarget.classList.toggle("active", scrubAudio);
    e.currentTarget.innerHTML = scrubAudio ? "&#128266; Scrub Audio" : "&#128263; Scrub Muted";
  });
  document.getElementById("btn-add-cam").addEventListener("click", addVCamLayer);
  document.getElementById("btn-cam-view").addEventListener("click", function (e) {
    camView = !camView;
    e.currentTarget.classList.toggle("active", camView);
    renderStage();
  });
  document.getElementById("btn-f6").addEventListener("click", function () { insertKeyframe(false); });
  document.getElementById("btn-f7").addEventListener("click", function () { insertKeyframe(true); });
  document.getElementById("btn-clear-kf").addEventListener("click", clearKeyframe);
  document.getElementById("btn-tween").addEventListener("click", toggleTween);
  document.getElementById("btn-make-symbol").addEventListener("click", function () { openSymbolModal(); });
  document.getElementById("btn-lib-folder").addEventListener("click", function () {
    spaPrompt("New Library folder name:", "Characters", "New Library Folder").then(function (name) {
      if (!name || !name.trim()) return;
      var clean = name.trim();
      project.libraryFolders = project.libraryFolders || [];
      if (project.libraryFolders.some(function (f) { return f.toLowerCase() === clean.toLowerCase(); })) {
        setStatus("Folder '" + clean + "' already exists!");
        return;
      }
      pushUndo();
      project.libraryFolders.push(clean);
      renderLibrary();
    });
  });
  document.getElementById("btn-sym-cancel").addEventListener("click", closeSymbolModal);
  document.getElementById("btn-sym-cancel-2").addEventListener("click", closeSymbolModal);
  document.getElementById("btn-sym-create").addEventListener("click", function () { confirmCreateSymbol(false); });
  document.getElementById("btn-sym-create-edit").addEventListener("click", function () { confirmCreateSymbol(true); });

  var openAudioInp = document.getElementById("open-audio-input");
  document.getElementById("btn-add-audio").addEventListener("click", function () { replaceAudioLayerRef = null; openAudioInp.click(); });
  document.getElementById("act-add-audio").addEventListener("click", function () { replaceAudioLayerRef = null; openAudioInp.click(); });
  openAudioInp.addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var dataUrl = String(r.result || "");
      pushUndo();
      var tlAud = getActiveTimeline();
      var targetLayer;
      if (replaceAudioLayerRef && tlAud.layers.indexOf(replaceAudioLayerRef) !== -1) {
        targetLayer = replaceAudioLayerRef;
        targetLayer.name = f.name.replace(/\.[^.]+$/, "") || targetLayer.name;
        targetLayer.audio = {
          name: f.name,
          dataUrl: dataUrl,
          startFrame: (targetLayer.audio && targetLayer.audio.startFrame) || curFrame,
          volume: (targetLayer.audio && targetLayer.audio.volume != null) ? targetLayer.audio.volume : 1,
          duration: 0,
          peaks: []
        };
      } else {
        targetLayer = {
          id: Vec.uid("aud"),
          name: f.name.replace(/\.[^.]+$/, "") || "Audio",
          role: "audio",
          visible: true,
          locked: false,
          keyframes: [],
          audio: {
            name: f.name,
            dataUrl: dataUrl,
            startFrame: curFrame,
            volume: 1,
            duration: 0,
            peaks: []
          }
        };
        tlAud.layers.unshift(targetLayer);
        activeLayerIdx = 0;
      }
      replaceAudioLayerRef = null;
      selectedIds = [];
      renderAll();
      setStatus("Loading audio <b>" + f.name + "</b>...");
      RT.decodeLayerAudio(targetLayer, function () {
        renderAll();
        var secs = targetLayer.audio.duration ? " (" + targetLayer.audio.duration.toFixed(2) + "s)" : "";
        setStatus("Imported Audio Layer <b>" + f.name + "</b>" + secs + " — press Play or drag the timeline with <b>Scrub Audio</b> on!");
      });
    };
    r.readAsDataURL(f);
    openAudioInp.value = "";
  });

  function addBitmapLayer() {
    var tl = getActiveTimeline();
    pushUndo();
    tl.layers.unshift({
      id: Vec.uid("bm"),
      name: "Bitmap " + (tl.layers.length + 1),
      role: "bitmap",
      visible: true,
      locked: false,
      keyframes: [{ id: Vec.uid("bkf"), frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [], bitmapDataUrl: null }]
    });
    activeLayerIdx = 0;
    selectedIds = [];
    renderAll();
    setStatus("Added lightweight <b>Bitmap Layer</b>! Great for smooth sketching on tablet.");
  }
  var btnAddBitmap = document.getElementById("btn-add-bitmap");
  if (btnAddBitmap) btnAddBitmap.addEventListener("click", addBitmapLayer);
  var actAddBitmap = document.getElementById("act-add-bitmap");
  if (actAddBitmap) actAddBitmap.addEventListener("click", addBitmapLayer);

  document.getElementById("btn-add-layer").addEventListener("click", function () { document.getElementById("act-add-layer").click(); });
  document.getElementById("btn-del-layer").addEventListener("click", function () {
    var tl = getActiveTimeline();
    if (tl.layers.length <= 1) { setStatus("Need at least 1 layer!"); return; }
    pushUndo(); tl.layers.splice(activeLayerIdx, 1); clampSelection(); renderAll();
  });
  fpsSelect.addEventListener("change", function () { project.fps = Number(fpsSelect.value) || 12; if (playing) startPlay(); });
  totalFramesInput.addEventListener("change", function () {
    var tl = getActiveTimeline();
    var minF = (isEditingSymbol() && getEditingSymbol().playMode === "button") ? 3 : 1;
    tl.totalFrames = Math.max(minF, Math.min(2000, Number(totalFramesInput.value) || (isEditingSymbol() ? 12 : 36)));
    clampSelection();
    renderAll();
  });
  document.getElementById("btn-zoom-in").addEventListener("click", function () {
    zoom = Math.round(zoom * 1.25 * 10000) / 10000;
    renderStage();
  });
  document.getElementById("btn-zoom-out").addEventListener("click", function () {
    zoom = Math.max(0.01, Math.round((zoom / 1.25) * 10000) / 10000);
    renderStage();
  });
  zoomLbl.addEventListener("click", function () {
    zoom = 1;
    renderStage();
    requestAnimationFrame(centerCanvasInViewport);
    setStatus("Zoom reset to <b>100%</b> and canvas centered!");
  });

  /* ---------------- Resizable Panel Splitters (All 5 Dividers) ---------------- */
  function wireSplitter(handleEl, axis, onStart, onDrag) {
    if (!handleEl) return;
    handleEl.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      var startPos = axis === "x" ? e.clientX : e.clientY;
      var baseVal = onStart();
      handleEl.classList.add("is-resizing");
      try { handleEl.setPointerCapture(e.pointerId); } catch (err) {}
      function onMove(ev) {
        var curPos = axis === "x" ? ev.clientX : ev.clientY;
        onDrag(baseVal, curPos - startPos);
      }
      function onUp() {
        handleEl.classList.remove("is-resizing");
        handleEl.removeEventListener("pointermove", onMove);
        handleEl.removeEventListener("pointerup", onUp);
        handleEl.removeEventListener("pointercancel", onUp);
      }
      handleEl.addEventListener("pointermove", onMove);
      handleEl.addEventListener("pointerup", onUp);
      handleEl.addEventListener("pointercancel", onUp);
    });
  }

  var tlPanelEl = document.querySelector(".spa-timeline-panel");
  var toolsEl = document.querySelector(".spa-tools");
  var rightPanelEl = document.querySelector(".spa-right-panel");
  var propsBoxEl = document.querySelector(".spa-props-box");

  wireSplitter(document.getElementById("split-layers"), "x", function () {
    return layerHeaders.getBoundingClientRect().width;
  }, function (startW, dx) {
    layerHeaders.style.width = Math.max(110, Math.min(420, Math.round(startW + dx))) + "px";
  });

  wireSplitter(document.getElementById("split-timeline"), "y", function () {
    return tlPanelEl ? tlPanelEl.getBoundingClientRect().height : 162;
  }, function (startH, dy) {
    if (tlPanelEl) tlPanelEl.style.height = Math.max(96, Math.min(460, Math.round(startH + dy))) + "px";
  });

  wireSplitter(document.getElementById("split-tools"), "x", function () {
    return toolsEl ? toolsEl.getBoundingClientRect().width : 82;
  }, function (startW, dx) {
    if (toolsEl) toolsEl.style.width = Math.max(64, Math.min(240, Math.round(startW + dx))) + "px";
  });

  wireSplitter(document.getElementById("split-right"), "x", function () {
    return rightPanelEl ? rightPanelEl.getBoundingClientRect().width : 248;
  }, function (startW, dx) {
    if (rightPanelEl) rightPanelEl.style.width = Math.max(160, Math.min(460, Math.round(startW - dx))) + "px";
  });

  wireSplitter(document.getElementById("split-props-lib"), "y", function () {
    return propsBoxEl ? propsBoxEl.getBoundingClientRect().height : 180;
  }, function (startH, dy) {
    if (!propsBoxEl || !rightPanelEl) return;
    var maxH = Math.max(80, rightPanelEl.clientHeight - 96);
    var nextH = Math.max(72, Math.min(maxH, Math.round(startH + dy)));
    propsBoxEl.style.flex = "0 0 " + nextH + "px";
  });

  // Classic Studio Keyboard Shortcuts
  document.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveToUltimaOS(false); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); openTestMovie(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") { e.preventDefault(); copySelected(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x") { e.preventDefault(); cutSelected(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") { e.preventDefault(); pasteClipboard(!!e.shiftKey); return; }
    if (e.key === "Escape") {
      var colMod = document.getElementById("spa-color-modal");
      if (colMod && !colMod.classList.contains("hidden")) { return; }
      var domMod = document.getElementById("drive-open-modal");
      if (domMod && !domMod.classList.contains("hidden")) { e.preventDefault(); domMod.classList.add("hidden"); return; }
      if (!symModal.classList.contains("hidden")) { e.preventDefault(); closeSymbolModal(); return; }
      if (!document.getElementById("test-modal").classList.contains("hidden")) { e.preventDefault(); closeTestMovie(); return; }
      if (isEditingSymbol()) { e.preventDefault(); exitOneLevel(); return; }
      return;
    }
    if (e.key === "F6") { e.preventDefault(); insertKeyframe(false); return; }
    if (e.key === "F7") { e.preventDefault(); insertKeyframe(true); return; }
    if (e.key === "F8") { e.preventDefault(); openSymbolModal(); return; }
    if (e.code === "Space") { e.preventDefault(); togglePlay(); return; }
    if (e.key === "Delete" || e.key === "Backspace") { if (selectedIds.length) { e.preventDefault(); deleteSelected(); } return; }
    var map = { v: "select", a: "subselect", b: "brush", w: "fillbrush", e: "eraser", n: "line", r: "rect", o: "oval", k: "fill", t: "text", i: "pick", h: "hand" };
    if (map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
  });

  // Wire UltimaOS Drive Save/Open + Auto+1 Controls
  var hasHostFS = !!getHostFS();
  ["sep-drive-top", "act-drive-save", "act-drive-saveas", "act-drive-open"].forEach(function (id) {
    var node = document.getElementById(id);
    if (node && !hasHostFS) node.classList.add("hidden");
  });
  var btnQuickSave = document.getElementById("btn-quick-save");
  if (btnQuickSave) {
    btnQuickSave.title = hasHostFS
      ? "Save to UltimaOS (syncs to Google Drive when connected) — Ctrl+S"
      : "Download .spa file to your device (Ctrl+S)";
    btnQuickSave.addEventListener("click", function () { saveToUltimaOS(false); });
  }
  var btnAutoBackup = document.getElementById("btn-auto-backup");
  if (btnAutoBackup) {
    btnAutoBackup.addEventListener("click", function () {
      autoBackupFile = !autoBackupFile;
      btnAutoBackup.classList.toggle("active", autoBackupFile);
      setStatus(autoBackupFile ? "<b>Auto+1</b> autosave ON (every 35s)." : "<b>Auto+1</b> autosave paused.");
    });
  }
  var actDS = document.getElementById("act-drive-save");
  if (actDS) actDS.addEventListener("click", function () { saveToUltimaOS(false); });
  var actDSA = document.getElementById("act-drive-saveas");
  if (actDSA) actDSA.addEventListener("click", function () { saveToUltimaOS(true); });
  var actDO = document.getElementById("act-drive-open");
  if (actDO) actDO.addEventListener("click", openDriveModal);
  var btnDOCancel = document.getElementById("btn-drive-open-cancel");
  if (btnDOCancel) {
    btnDOCancel.addEventListener("click", function () {
      document.getElementById("drive-open-modal").classList.add("hidden");
    });
  }

  function renderAll() {
    renderBreadcrumb();
    renderStage();
    renderTimeline();
    renderProps();
    renderLibrary();
  }

  renderAll();

  // Load ?fileId= from SunExplorer, or check for an autosave recovery snapshot
  var initialFileId = null;
  try {
    initialFileId = new URLSearchParams(window.location.search).get("fileId");
  } catch (e) {}
  if (initialFileId && hasHostFS) {
    loadProjectFromHostFile(initialFileId);
  } else {
    checkRecoverySnapshot();
  }

  // Rolling 35-second Blender-style autosave (recovery snapshot + _1.spa backup)
  autosaveTimer = setInterval(function () {
    if (!isDirty || playing) return;
    isDirty = false;
    writeRecoverySnapshot();
    if (autoBackupFile) saveBlenderBackupFile();
  }, 35000);
})();
