/* =========================================================================
   SunPaint Advance — Vector & HTML5 Animation Studio Controller
   Cross-platform Windows & Linux, zero build step, zero external deps
   - 3-mode Vector Eraser (Up to Intersection / Touched / Whole Line)
   - Multi-Select (Shift+Click & click-drag marquee)
   - Drag-scrubbable Timeline + Scrub Audio toggle
   - Library Folders + Convert-to-Symbol (F8) modal (Graphic/MovieClip/Button)
   - Uncapped Stage Width & Height
   - V-Cam (camera box) & Layer Masking
   ========================================================================= */
(function () {
  var Vec = window.SPA.Vector;
  var RT = window.SPA.Runtime;
  var Demos = window.SPA.Demos;

  var project = Demos.createSunflowerCatcherDemo();
  var activeLayerIdx = 0;
  var curFrame = 1;
  var tool = "select"; // select | subselect | brush | eraser | line | rect | oval | fill | text | pick | hand
  var selectedIds = [];
  var selectedNodeIdx = -1;
  var zoom = 1;
  var currentRenderScale = 1;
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

  // DOM refs
  var stageCanvas = document.getElementById("stage-canvas");
  var stageCtx = stageCanvas.getContext("2d");
  var stageViewport = document.getElementById("stage-viewport");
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
  var strokeColorEl = document.getElementById("stroke-color");
  var fillColorEl = document.getElementById("fill-color");
  var fillNoneEl = document.getElementById("fill-none");
  var strokeNoneEl = document.getElementById("stroke-none");
  var strokeWidthEl = document.getElementById("stroke-width");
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

  function snapshot() {
    return JSON.stringify(project);
  }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 30) undoStack.shift();
    redoStack = [];
  }

  function undo() {
    if (!undoStack.length) return;
    RT.stopAudioPlayback();
    redoStack.push(snapshot());
    project = JSON.parse(undoStack.pop());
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
    clampSelection();
    RT.preloadProjectAudio(project, function () { renderTimeline(); renderProps(); });
    renderAll();
    setStatus("Redid action.");
  }

  function clampSelection() {
    if (activeLayerIdx >= project.layers.length) activeLayerIdx = Math.max(0, project.layers.length - 1);
    if (curFrame > project.totalFrames) curFrame = project.totalFrames;
    if (curFrame < 1) curFrame = 1;
  }

  function getActiveLayer() {
    return project.layers[activeLayerIdx] || project.layers[0];
  }

  function getExactKeyframe(layer, frame) {
    if (!layer) return null;
    return (layer.keyframes || []).find(function (k) { return k.frame === frame; }) || null;
  }

  function getOrCreateKeyframe(layer, frame, copyFromActive) {
    var ex = getExactKeyframe(layer, frame);
    if (ex) return ex;
    var items = [];
    if (copyFromActive) {
      items = Vec.clone(RT.evaluateLayerAtFrame(layer, frame));
    }
    var kf = { frame: frame, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: items };
    layer.keyframes.push(kf);
    layer.keyframes.sort(function (a, b) { return a.frame - b.frame; });
    return kf;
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
      var b = Vec.getItemBounds(it, project.library || {});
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
    for (var i = idx - 1; i >= 0; i--) {
      if (project.layers[i].role === "mask" && project.layers[i].visible) return project.layers[i];
      if (project.layers[i].role !== "masked") break;
    }
    return null;
  }

  /* ---------------- Stage Rendering ---------------- */
  var livePreviewItem = null;
  var marqueeRect = null;

  function applyZoom() {
    var w = project.width || 550;
    var h = project.height || 400;
    stageCanvas.style.width = Math.round(w * zoom) + "px";
    stageCanvas.style.height = Math.round(h * zoom) + "px";
    zoomLbl.textContent = Math.round(zoom * 100) + "%";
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
    var dpr = Math.min(3, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    var scale = Math.min(4, Math.max(1, dpr * zoom));
    if (w * scale > 4096) scale = Math.max(1, 4096 / w);
    if (h * scale > 4096) scale = Math.max(1, 4096 / h);
    currentRenderScale = scale;

    stageCanvas.width = Math.round(w * scale);
    stageCanvas.height = Math.round(h * scale);
    applyZoom();
    if (typeof stageCtx.setTransform === "function") {
      stageCtx.setTransform(scale, 0, 0, scale, 0, 0);
    }

    if (camView) {
      RT.renderCompositeFrame(stageCtx, project, curFrame, { useCamera: true });
      frameStatus.textContent = "Frame " + curFrame + " / " + (project.totalFrames || 36) + " (Cam View)";
      projPill.textContent = project.name || "Untitled.spa";
      fpsSelect.value = String(project.fps || 12);
      totalFramesInput.value = String(project.totalFrames || 36);
      return;
    }

    stageCtx.fillStyle = project.bgColor || "#ffffff";
    stageCtx.fillRect(0, 0, w, h);

    // Onion skin previous frame
    if (onionSkin && !playing && curFrame > 1) {
      stageCtx.save();
      stageCtx.globalAlpha = 0.25;
      RT.evaluateFrameLayers(project, curFrame - 1).forEach(function (it) {
        Vec.drawItem(stageCtx, it, project.library || {}, {});
      });
      stageCtx.restore();
    }

    // Draw layers bottom-to-top (showing masks semi-transparently & V-Cam as wireframe!)
    for (var i = project.layers.length - 1; i >= 0; i--) {
      var l = project.layers[i];
      if (!l.visible) continue;
      var items = RT.evaluateLayerAtFrame(l, curFrame);
      if (l.role === "camera") {
        items.forEach(function (it) { drawCameraOverlay(stageCtx, it); });
      } else if (l.role === "audio") {
        continue;
      } else if (l.role === "mask") {
        stageCtx.save();
        stageCtx.globalAlpha = 0.32;
        items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, {}); });
        stageCtx.restore();
      } else if (l.role === "masked") {
        var maskLayer = findMaskLayerAbove(i);
        if (maskLayer && Vec.traceMaskPaths) {
          stageCtx.save();
          if (Vec.traceMaskPaths(stageCtx, RT.evaluateLayerAtFrame(maskLayer, curFrame), project.library || {})) {
            stageCtx.clip();
          }
          items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, {}); });
          stageCtx.restore();
        } else {
          items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, {}); });
        }
      } else {
        items.forEach(function (it) { Vec.drawItem(stageCtx, it, project.library || {}, {}); });
      }
    }

    if (livePreviewItem) {
      Vec.drawItem(stageCtx, livePreviewItem, project.library || {}, {});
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

    // Selection bounding box & resize handles
    if (!playing && selectedIds.length) {
      var sels = getSelectedItems();
      if (sels.length === 1 && tool === "subselect" && (sels[0].type === "stroke" || sels[0].type === "fill")) {
        var sel0 = sels[0];
        var pts = sel0.type === "stroke" ? sel0.points : (sel0.contours && sel0.contours[0]) || [];
        pts.forEach(function (p, idx) {
          var sx = (sel0.x || 0) + p[0] * (sel0.scaleX != null ? sel0.scaleX : 1);
          var sy = (sel0.y || 0) + p[1] * (sel0.scaleY != null ? sel0.scaleY : 1);
          stageCtx.fillStyle = idx === selectedNodeIdx ? "#ff3b30" : "#ffffff";
          stageCtx.strokeStyle = "#1e5799";
          stageCtx.lineWidth = 1.5;
          stageCtx.fillRect(sx - 4, sy - 4, 8, 8);
          stageCtx.strokeRect(sx - 4, sy - 4, 8, 8);
        });
      } else if (sels.length) {
        var gb = getCombinedBounds(sels);
        if (gb) {
          stageCtx.save();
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

    if (sels.length > 1) {
            // Subtle individual outlines so multi-selection is crystal clear
            stageCtx.strokeStyle = "rgba(45, 110, 196, 0.5)";
            stageCtx.lineWidth = 1;
            sels.forEach(function (si) {
              var sb = Vec.getItemBounds(si, project.library || {});
              if (sb) stageCtx.strokeRect(sb.x - 1, sb.y - 1, sb.w + 2, sb.h + 2);
            });
          }
          stageCtx.strokeStyle = "#2d6ec4";
          stageCtx.lineWidth = 1.5;
          stageCtx.setLineDash([4, 3]);
          stageCtx.strokeRect(gb.x - 2, gb.y - 2, gb.w + 4, gb.h + 4);
          stageCtx.setLineDash([]);
          [
            [gb.x - 2, gb.y - 2],
            [gb.x + gb.w + 2, gb.y - 2],
            [gb.x - 2, gb.y + gb.h + 2],
            [gb.x + gb.w + 2, gb.y + gb.h + 2]
          ].forEach(function (pt) {
            stageCtx.fillStyle = "#ffe066";
            stageCtx.strokeStyle = "#2d1b0b";
            stageCtx.fillRect(pt[0] - 4, pt[1] - 4, 8, 8);
            stageCtx.strokeRect(pt[0] - 4, pt[1] - 4, 8, 8);
          });
          stageCtx.restore();
        }
      }
    }

    frameStatus.textContent = "Frame " + curFrame + " / " + (project.totalFrames || 36);
    projPill.textContent = project.name || "Untitled.spa";
    fpsSelect.value = String(project.fps || 12);
    totalFramesInput.value = String(project.totalFrames || 36);
  }

  /* ---------------- Timeline Rendering & Drag Scrubbing ---------------- */
  function scrubToFrame(fn) {
    var clamped = Math.max(1, Math.min(project.totalFrames || 36, fn));
    if (clamped === curFrame) return;
    curFrame = clamped;
    if (scrubAudio) RT.scrubAudioAtFrame(project, curFrame);
    renderStage();
    // Update playhead & ruler highlight fast without rebuilding entire grid mid-drag!
    var ph = tlGridInner.querySelector(".spa-playhead-line");
    if (ph) ph.style.left = ((curFrame - 1) * CELL_W + CELL_W / 2 - 1) + "px";
    var rcs = tlGridInner.querySelectorAll(".spa-ruler-cell");
    Array.prototype.forEach.call(rcs, function (rc, idx) {
      rc.classList.toggle("is-cur", idx + 1 === curFrame);
    });
  }

  function frameFromPointerEvent(e) {
    var r = tlGridInner.getBoundingClientRect();
    return Math.floor((e.clientX - r.left) / CELL_W) + 1;
  }

  function renderTimeline() {
    var total = project.totalFrames || 36;
    layerHeaders.innerHTML = "";
    tlGridInner.innerHTML = "";

    var lhRuler = document.createElement("div");
    lhRuler.className = "spa-lh-ruler";
    lhRuler.textContent = "Layers (Drag ruler to scrub)";
    layerHeaders.appendChild(lhRuler);

    var rulerRow = document.createElement("div");
    rulerRow.className = "spa-ruler-row";
    for (var f = 1; f <= total; f++) {
      var rc = document.createElement("div");
      rc.className = "spa-ruler-cell" + (f === curFrame ? " is-cur" : "");
      rc.textContent = (f === 1 || f % 5 === 0) ? String(f) : "";
      rc.title = "Drag to scrub • Frame " + f;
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

    project.layers.forEach(function (layer, lIdx) {
      var role = layer.role || "normal";
      var lh = document.createElement("div");
      lh.className = "spa-layer-row" + (lIdx === activeLayerIdx ? " active" : "");
      lh.draggable = true;
      lh.addEventListener("click", function () {
        activeLayerIdx = lIdx;
        selectedIds = [];
        renderAll();
      });

      // Drag-and-drop reordering for ALL layers (including Audio layers)
      lh.addEventListener("dragstart", function (e) {
        draggedLayerIdx = lIdx;
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", "layer:" + lIdx); // required for Firefox/Linux
        }
        lh.classList.add("is-dragging");
      });
      lh.addEventListener("dragover", function (e) {
        if (draggedLayerIdx === -1 || draggedLayerIdx === lIdx) return;
        e.preventDefault();
        var rect = lh.getBoundingClientRect();
        var before = e.clientY < rect.top + rect.height / 2;
        lh.classList.toggle("drop-before", before);
        lh.classList.toggle("drop-after", !before);
      });
      lh.addEventListener("dragleave", function () {
        lh.classList.remove("drop-before", "drop-after");
      });
      lh.addEventListener("drop", function (e) {
        if (draggedLayerIdx === -1 || draggedLayerIdx === lIdx) return;
        e.preventDefault();
        var rect = lh.getBoundingClientRect();
        var before = e.clientY < rect.top + rect.height / 2;
        var from = draggedLayerIdx;
        var insertAt = before ? lIdx : lIdx + 1;
        if (from < insertAt) insertAt--;
        lh.classList.remove("drop-before", "drop-after");
        if (from === insertAt) return;
        pushUndo();
        var activeRef = project.layers[activeLayerIdx];
        var moved = project.layers.splice(from, 1)[0];
        project.layers.splice(insertAt, 0, moved);
        activeLayerIdx = Math.max(0, project.layers.indexOf(activeRef));
        draggedLayerIdx = -1;
        renderAll();
        setStatus("Reordered layer <b>" + moved.name + "</b>.");
      });
      lh.addEventListener("dragend", function () {
        draggedLayerIdx = -1;
        lh.classList.remove("is-dragging", "drop-before", "drop-after");
        layerHeaders.querySelectorAll(".drop-before, .drop-after").forEach(function (el) {
          el.classList.remove("drop-before", "drop-after");
        });
      });

      var grip = document.createElement("span");
      grip.className = "spa-drag-grip";
      grip.textContent = "⋮⋮";
      grip.title = "Drag to reorder layer";

      var nm = document.createElement("span");
      nm.className = "spa-layer-name";
      nm.textContent = (role === "camera" ? "🎥 " : role === "audio" ? "🎵 " : role === "mask" ? "◧ " : role === "masked" ? "↳ " : "") + layer.name;
      nm.title = "Double-click to rename layer";
      nm.addEventListener("dblclick", function (e) {
        e.stopPropagation();
        var nn = window.prompt("Rename layer:", layer.name);
        if (nn && nn.trim()) { pushUndo(); layer.name = nn.trim(); renderTimeline(); }
      });

      // Layer role button (Normal / Mask / Masked; fixed C for V-Cam, A for Audio)
      var roleBtn = document.createElement("button");
      roleBtn.type = "button";
      roleBtn.className = "spa-layer-role" + (role === "mask" ? " is-mask" : role === "masked" ? " is-masked" : role === "camera" ? " is-cam" : role === "audio" ? " is-audio" : "");
      roleBtn.textContent = role === "camera" ? "C" : role === "audio" ? "A" : role === "mask" ? "M" : role === "masked" ? "↳" : "N";
      roleBtn.title = role === "camera"
        ? "V-Cam Layer (tells export where to center & zoom!)"
        : role === "audio"
          ? "Audio Layer — drag row to reorder"
          : "Layer Role: " + role.toUpperCase() + " (click to cycle Normal → Mask → Masked)";
      roleBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (layer.role === "camera" || layer.role === "audio") return;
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
            scrubbing = true;
            curFrame = frameNum;
            if (scrubAudio) RT.scrubAudioAtFrame(project, curFrame);
            renderAll();
            window.addEventListener("pointermove", onScrubMove);
            window.addEventListener("pointerup", onScrubUp);
            e.preventDefault();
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

    if (sels.length > 1) {
      propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, sels.length + " Items Selected"));
      var gHint = addEl("div", { class: "spa-hint" }, "Drag to move together, drag a corner handle to scale together, press F8 to bundle into a Symbol, or press Delete to remove.");
      propsBody.appendChild(gHint);
      var gRow = addEl("div", { class: "spa-prop-row" });
      var gbSym = addEl("button", { type: "button", class: "spa-btn spa-btn-gold" }, "F8 Group Symbol");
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

      if (sel.type === "fill" || sel.type === "rect" || sel.type === "oval") {
        var cRow = addEl("div", { class: "spa-prop-row" });
        var fi = addEl("input", { type: "color", value: sel.fillColor && sel.fillColor !== "none" ? sel.fillColor : "#f7c948" });
        fi.addEventListener("input", function () { sel.fillColor = fi.value; renderStage(); });
        cRow.appendChild(addEl("span", { class: "spa-prop-lbl" }, "Fill:"));
        cRow.appendChild(fi);
        propsBody.appendChild(cRow);
      }

      if (sel.type === "instance" && project.library[sel.symbolId]) {
        var sym = project.library[sel.symbolId];
        propsBody.appendChild(addEl("div", { class: "spa-prop-lbl" }, "Symbol: " + sym.name + " (" + sym.kind + ")"));
        if (sym.kind === "button") {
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
      }

      var actBtns = addEl("div", { class: "spa-prop-row" });
      var bSym = addEl("button", { type: "button", class: "spa-btn" }, "F8 Symbol");
      bSym.addEventListener("click", openSymbolModal);
      var bDel = addEl("button", { type: "button", class: "spa-btn spa-btn-red" }, "Delete");
      bDel.addEventListener("click", deleteSelected);
      actBtns.appendChild(bSym);
      actBtns.appendChild(bDel);
      propsBody.appendChild(actBtns);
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
    var bgInp = addEl("input", { type: "color", value: project.bgColor || "#ffffff" });
    bgInp.addEventListener("input", function () { project.bgColor = bgInp.value; renderStage(); });
    bgRow.appendChild(addEl("span", {}, "Stage BG:"));
    bgRow.appendChild(bgInp);
    propsBody.appendChild(bgRow);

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
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to draw or place symbols!");
      return;
    }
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
      action: sym.kind === "button" ? { kind: "addScore", targetFrame: 1, js: "" } : undefined
    };
    kf.items.push(inst);
    selectedIds = [inst.id];
    renderAll();
    setStatus("Placed instance of <b>" + sym.name + "</b>!");
  }

  function buildSymbolRow(sym) {
    var row = document.createElement("div");
    row.className = "spa-lib-row";
    row.draggable = true;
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
    var icon = sym.kind === "button" ? "🔘 " : sym.kind === "movieclip" ? "🎬 " : "🧩 ";
    nm.textContent = icon + sym.name;
    var kd = document.createElement("div");
    kd.className = "spa-lib-kind";
    kd.textContent = sym.kind;
    meta.appendChild(nm);
    meta.appendChild(kd);

    var bPlace = document.createElement("button");
    bPlace.type = "button";
    bPlace.className = "spa-btn spa-btn-mini";
    bPlace.textContent = "+ Place";
    bPlace.addEventListener("click", function () {
      placeSymbolInstance(sym, (project.width || 550) / 2, (project.height || 400) / 2);
    });
    top.appendChild(grip);
    top.appendChild(meta);
    top.appendChild(bPlace);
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
      empty.textContent = "No symbols yet! Select item(s) and click 'F8 New' to create a Graphic, MovieClip, or Button symbol.";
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

  /* ---------------- Convert to Symbol (F8) Dialog ---------------- */
  var symModal = document.getElementById("symbol-modal");
  var symNameInp = document.getElementById("sym-name-input");
  var symFolderSel = document.getElementById("sym-folder-select");

  function openSymbolModal(defaultKind) {
    var sels = getSelectedItems();
    if (!sels.length) {
      setStatus("Select one or more items on the stage first, then press <b>F8</b>!");
      return;
    }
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
    if (defaultKind) {
      var r = symModal.querySelector('input[name="sym-type"][value="' + defaultKind + '"]');
      if (r) r.checked = true;
    }
    symModal.classList.remove("hidden");
    symNameInp.focus();
  }

  function closeSymbolModal() {
    symModal.classList.add("hidden");
  }

  function confirmCreateSymbol() {
    var sels = getSelectedItems();
    if (!sels.length) { closeSymbolModal(); return; }
    var name = symNameInp.value.trim() || "My Symbol";
    var checked = symModal.querySelector('input[name="sym-type"]:checked');
    var kind = checked ? checked.value : "graphic";
    var folder = symFolderSel.value || "";

    pushUndo();
    var gb = getCombinedBounds(sels);
    var cx = gb ? gb.x + gb.w / 2 : (project.width || 550) / 2;
    var cy = gb ? gb.y + gb.h / 2 : (project.height || 400) / 2;
    var localItems = sels.map(function (it) {
      var c = Vec.clone(it);
      c.x = (c.x || 0) - cx;
      c.y = (c.y || 0) - cy;
      return c;
    });

    var symId = Vec.uid("sym");
    project.library[symId] = { id: symId, name: name, kind: kind, folder: folder, items: localItems };

    var kf = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
    var idsToRemove = sels.map(function (s) { return s.id; });
    kf.items = kf.items.filter(function (i) { return idsToRemove.indexOf(i.id) === -1; });
    var inst = {
      id: Vec.uid("inst"),
      type: "instance",
      symbolId: symId,
      instanceName: name.toLowerCase().replace(/[^a-z0-9]/g, "") || "sym",
      x: Math.round(cx), y: Math.round(cy), scaleX: 1, scaleY: 1, rotation: 0, opacity: 1,
      action: kind === "button" ? { kind: "gotoAndPlay", targetFrame: 1, js: "" } : undefined
    };
    kf.items.push(inst);
    selectedIds = [inst.id];
    closeSymbolModal();
    renderAll();
    setStatus("Created " + kind + " symbol <b>" + name + "</b>" + (folder ? " in 📁 " + folder : "") + "!");
  }

  function deleteSelected() {
    if (!selectedIds.length) return;
    pushUndo();
    var kf = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
    kf.items = kf.items.filter(function (i) { return selectedIds.indexOf(i.id) === -1; });
    selectedIds = [];
    renderAll();
  }

  /* ---------------- Stage Pointer Interaction ---------------- */
  var dragState = null;

  function toStage(e) {
    var r = stageCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / (r.width || 1)) * (project.width || 550),
      y: ((e.clientY - r.top) / (r.height || 1)) * (project.height || 400)
    };
  }

  function runEraseAt(p) {
    var layer = getActiveLayer();
    var kf = getOrCreateKeyframe(layer, curFrame, true);
    var allBoundary = [];
    if (eraserModeEl.value === "intersection") {
      for (var li = project.layers.length - 1; li >= 0; li--) {
        if (!project.layers[li].visible || project.layers[li].role === "camera") continue;
        RT.evaluateLayerAtFrame(project.layers[li], curFrame).forEach(function (it) { allBoundary.push(it); });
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
      var px = stageCtx.getImageData(
        Math.max(0, Math.min(stageCanvas.width - 1, Math.floor(p.x * currentRenderScale))),
        Math.max(0, Math.min(stageCanvas.height - 1, Math.floor(p.y * currentRenderScale))),
        1, 1
      ).data;
      var hex = "#" + [px[0], px[1], px[2]].map(function (n) { return n.toString(16).padStart(2, "0"); }).join("");
      fillColorEl.value = hex;
      strokeColorEl.value = hex;
      setStatus("Picked color <b>" + hex + "</b>!");
      return;
    }
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to draw or place symbols!");
      return;
    }
    if (layer.locked) { setStatus("This layer is locked — unlock it in the Timeline!"); return; }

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
      var boundaryItems = [];
      if (fillAllLayersEl.checked) {
        for (var li = project.layers.length - 1; li >= 0; li--) {
          if (project.layers[li].visible && project.layers[li].role !== "camera") {
            RT.evaluateLayerAtFrame(project.layers[li], curFrame).forEach(function (it) { boundaryItems.push(it); });
          }
        }
      } else {
        boundaryItems = RT.evaluateLayerAtFrame(layer, curFrame);
      }
      var res = Vec.computeVectorFill(boundaryItems, project.width || 550, project.height || 400, p.x, p.y, {
        fillColor: fillColorEl.value,
        gapClose: gapCloseEl.value,
        library: project.library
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
      var txt = window.prompt("Enter vector text:", "Hello!");
      if (!txt) return;
      pushUndo();
      var tKf = getOrCreateKeyframe(layer, curFrame, true);
      var tItem = {
        id: Vec.uid("txt"), type: "text", content: txt,
        fontFamily: "Tahoma, sans-serif", fontSize: 26, bold: true,
        color: fillColorEl.value, outlineColor: "none", opacity: 1,
        x: Math.round(p.x), y: Math.round(p.y), scaleX: 1, scaleY: 1, rotation: 0
      };
      tKf.items.push(tItem);
      selectedIds = [tItem.id];
      renderAll();
      return;
    }

    if (tool === "subselect") {
      var selN = getPrimarySelected();
      if (selN && (selN.type === "stroke" || selN.type === "fill")) {
        var pts = selN.type === "stroke" ? selN.points : (selN.contours && selN.contours[0]) || [];
        for (var ni = 0; ni < pts.length; ni++) {
          var wx = (selN.x || 0) + pts[ni][0] * (selN.scaleX != null ? selN.scaleX : 1);
          var wy = (selN.y || 0) + pts[ni][1] * (selN.scaleY != null ? selN.scaleY : 1);
          if (Math.hypot(wx - p.x, wy - p.y) <= 10) {
            pushUndo();
            selectedNodeIdx = ni;
            dragState = { mode: "node", item: selN, pts: pts, idx: ni };
            stageCanvas.setPointerCapture(e.pointerId);
            return;
          }
        }
      }
      var hitN = Vec.hitTestItems(getEditableItems(), project.library, p.x, p.y);
      selectedIds = hitN ? [hitN.id] : [];
      selectedNodeIdx = -1;
      renderAll();
      return;
    }

    if (tool === "select") {
      var curSels = getSelectedItems();
      if (curSels.length) {
        var gb = getCombinedBounds(curSels);
        if (gb && Math.hypot(p.x - (gb.x + gb.w + 2), p.y - (gb.y + gb.h + 2)) <= 12) {
          pushUndo();
          var sKf = getOrCreateKeyframe(layer, curFrame, true);
          var sTargets = sKf.items.filter(function (i) { return selectedIds.indexOf(i.id) !== -1; });
          dragState = {
            mode: "scale",
            targets: sTargets.map(function (it) {
              return { item: it, ox: it.x || 0, oy: it.y || 0, osX: it.scaleX != null ? it.scaleX : 1, osY: it.scaleY != null ? it.scaleY : 1 };
            }),
            gx: gb.x, gy: gb.y, ow: Math.max(10, gb.w), oh: Math.max(10, gb.h),
            sx: p.x, sy: p.y
          };
          stageCanvas.setPointerCapture(e.pointerId);
          return;
        }
      }

      var hit = Vec.hitTestItems(getEditableItems(), project.library, p.x, p.y);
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
    stageCanvas.setPointerCapture(e.pointerId);
    if (tool === "brush") {
      dragState = { mode: "brush", pts: [[Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]] };
      livePreviewItem = {
        id: "prev", type: "stroke", points: dragState.pts,
        strokeColor: strokeColorEl.value, strokeWidth: Number(strokeWidthEl.value) || 3,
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
    if (dragState.mode === "eraser") {
      if (runEraseAt(p)) dragState.changed = true;
      renderStage();
      return;
    }
    if (dragState.mode === "marquee") {
      marqueeRect = {
        x: Math.min(dragState.sx, p.x),
        y: Math.min(dragState.sy, p.y),
        w: Math.abs(p.x - dragState.sx),
        h: Math.abs(p.y - dragState.sy)
      };
      renderStage();
      return;
    }
    if (dragState.mode === "move") {
      var dx = p.x - dragState.sx;
      var dy = p.y - dragState.sy;
      dragState.targets.forEach(function (t) {
        t.item.x = Math.round(t.ox + dx);
        t.item.y = Math.round(t.oy + dy);
      });
      renderStage();
    } else if (dragState.mode === "scale") {
      var ratioX = Math.max(0.1, (dragState.ow + (p.x - dragState.sx)) / dragState.ow);
      var ratioY = Math.max(0.1, (dragState.oh + (p.y - dragState.sy)) / dragState.oh);
      dragState.targets.forEach(function (t) {
        t.item.scaleX = Math.max(0.1, Math.round(t.osX * ratioX * 100) / 100);
        t.item.scaleY = Math.max(0.1, Math.round(t.osY * ratioY * 100) / 100);
        if (dragState.targets.length > 1) {
          t.item.x = Math.round(dragState.gx + (t.ox - dragState.gx) * ratioX);
          t.item.y = Math.round(dragState.gy + (t.oy - dragState.gy) * ratioY);
        }
      });
      renderStage();
    } else if (dragState.mode === "node") {
      var it = dragState.item;
      dragState.pts[dragState.idx] = [
        Math.round(((p.x - (it.x || 0)) / (it.scaleX || 1)) * 10) / 10,
        Math.round(((p.y - (it.y || 0)) / (it.scaleY || 1)) * 10) / 10
      ];
      renderStage();
    } else if (dragState.mode === "brush") {
      var last = dragState.pts[dragState.pts.length - 1];
      if (Math.hypot(p.x - last[0], p.y - last[1]) >= 2) {
        dragState.pts.push([Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]);
        renderStage();
      }
    } else if (dragState.mode === "line") {
      dragState.cx = p.x; dragState.cy = p.y;
      livePreviewItem = {
        id: "prev", type: "line", x1: dragState.sx, y1: dragState.sy, x2: p.x, y2: p.y,
        strokeColor: strokeColorEl.value, strokeWidth: Number(strokeWidthEl.value) || 3,
        opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0
      };
      renderStage();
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
      renderStage();
    }
  });

  stageCanvas.addEventListener("pointerleave", function () {
    if (tool === "eraser") { eraserCursor = null; renderStage(); }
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
        var hits = getEditableItems().filter(function (it) {
          var b = Vec.getItemBounds(it, project.library || {});
          return b && rectIntersects(marqueeRect, b);
        }).map(function (it) { return it.id; });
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
    if (mode === "move" || mode === "scale" || mode === "node") {
      renderProps();
      return;
    }
    if (mode === "brush" && d.pts.length >= 2) {
      pushUndo();
      var simp = Vec.simplifyPoints(d.pts, 1.4);
      var kfB = getOrCreateKeyframe(getActiveLayer(), curFrame, true);
      var stroke = {
        id: Vec.uid("str"), type: "stroke", points: simp,
        strokeColor: strokeColorEl.value, strokeWidth: Number(strokeWidthEl.value) || 3,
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
    RT.startAudioPlayback(project, curFrame);
    playTimer = setInterval(function () {
      curFrame = curFrame >= (project.totalFrames || 36) ? 1 : curFrame + 1;
      if (curFrame === 1) RT.startAudioPlayback(project, 1);
      renderStage();
      renderTimeline();
    }, Math.round(1000 / Math.max(1, project.fps || 12)));
  }
  function stopPlay() {
    playing = false;
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    RT.stopAudioPlayback();
    RT.stopScrubAudio();
    document.getElementById("btn-play-tl").innerHTML = "&#9654; Play";
  }

  function insertKeyframe(blank) {
    stopPlay();
    var layer = getActiveLayer();
    if (layer.role === "audio") {
      setStatus("Audio layers hold sound only — select a Vector Layer to insert keyframes!");
      return;
    }
    pushUndo();
    var existing = getExactKeyframe(layer, curFrame);
    if (existing) {
      if (blank) existing.items = [];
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

  document.getElementById("act-new").addEventListener("click", function () { stopPlay(); project = Demos.createBlankProject(); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = []; renderAll(); });
  document.getElementById("act-demo-catcher").addEventListener("click", function () { stopPlay(); project = Demos.createSunflowerCatcherDemo(); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = []; renderAll(); setStatus("Loaded <b>Sunflower Catcher</b> — hit <b>▶ Test Movie</b>!"); });
  document.getElementById("act-demo-dressup").addEventListener("click", function () { stopPlay(); project = Demos.createDressUpDemo(); activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = []; renderAll(); setStatus("Loaded <b>Dress-Up UI Mockup</b> — hit <b>▶ Test Movie</b>!"); });
  document.getElementById("act-save").addEventListener("click", function () {
    var name = window.prompt("Save SunPaint Advance project as:", project.name || "Untitled.spa");
    if (!name) return;
    if (!/\.spa$/i.test(name.trim())) name = name.trim() + ".spa";
    project.name = name.trim();
    downloadFile(project.name, JSON.stringify(project, null, 2), "application/json");
    renderStage();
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
        project = parsed; activeLayerIdx = 0; curFrame = 1; selectedIds = []; undoStack = []; redoStack = [];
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
    var svg = Vec.exportFrameSVG(project, RT.evaluateFrameLayers(project, curFrame));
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
  document.getElementById("act-sym-graphic").addEventListener("click", function () { openSymbolModal("graphic"); });
  document.getElementById("act-sym-button").addEventListener("click", function () { openSymbolModal("button"); });
  document.getElementById("act-add-layer").addEventListener("click", function () {
    pushUndo();
    project.layers.unshift({ id: Vec.uid("layer"), name: "Layer " + (project.layers.length + 1), role: "normal", visible: true, locked: false, keyframes: [{ frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [] }] });
    activeLayerIdx = 0; renderAll();
  });
  document.getElementById("act-play").addEventListener("click", togglePlay);
  document.getElementById("act-test-movie").addEventListener("click", openTestMovie);
  document.getElementById("act-undo").addEventListener("click", undo);
  document.getElementById("act-redo").addEventListener("click", redo);

  document.getElementById("btn-test-movie").addEventListener("click", openTestMovie);
  document.getElementById("btn-test-close").addEventListener("click", closeTestMovie);
  document.getElementById("btn-test-restart").addEventListener("click", function () { if (activePlayer) activePlayer.restart(); });
  document.getElementById("btn-test-export").addEventListener("click", exportHtml);

  document.getElementById("btn-play-tl").addEventListener("click", togglePlay);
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
    var name = window.prompt("New Library folder name:", "Characters");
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
  document.getElementById("btn-sym-cancel").addEventListener("click", closeSymbolModal);
  document.getElementById("btn-sym-cancel-2").addEventListener("click", closeSymbolModal);
  document.getElementById("btn-sym-create").addEventListener("click", confirmCreateSymbol);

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
      var targetLayer;
      if (replaceAudioLayerRef && project.layers.indexOf(replaceAudioLayerRef) !== -1) {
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
        project.layers.unshift(targetLayer);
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

  document.getElementById("btn-add-layer").addEventListener("click", function () { document.getElementById("act-add-layer").click(); });
  document.getElementById("btn-del-layer").addEventListener("click", function () {
    if (project.layers.length <= 1) { setStatus("Need at least 1 layer!"); return; }
    pushUndo(); project.layers.splice(activeLayerIdx, 1); clampSelection(); renderAll();
  });
  fpsSelect.addEventListener("change", function () { project.fps = Number(fpsSelect.value) || 12; if (playing) startPlay(); });
  totalFramesInput.addEventListener("change", function () { project.totalFrames = Math.max(4, Math.min(2000, Number(totalFramesInput.value) || 36)); clampSelection(); renderAll(); });
  document.getElementById("btn-zoom-in").addEventListener("click", function () { zoom = Math.min(3, Math.round((zoom + 0.25) * 100) / 100); renderStage(); });
  document.getElementById("btn-zoom-out").addEventListener("click", function () { zoom = Math.max(0.5, Math.round((zoom - 0.25) * 100) / 100); renderStage(); });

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
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); openTestMovie(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if (e.key === "F6") { e.preventDefault(); insertKeyframe(false); return; }
    if (e.key === "F7") { e.preventDefault(); insertKeyframe(true); return; }
    if (e.key === "F8") { e.preventDefault(); openSymbolModal(); return; }
    if (e.code === "Space") { e.preventDefault(); togglePlay(); return; }
    if (e.key === "Delete" || e.key === "Backspace") { if (selectedIds.length) { e.preventDefault(); deleteSelected(); } return; }
    var map = { v: "select", a: "subselect", b: "brush", e: "eraser", n: "line", r: "rect", o: "oval", k: "fill", t: "text", i: "pick", h: "hand" };
    if (map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
  });

  function renderAll() {
    renderStage();
    renderTimeline();
    renderProps();
    renderLibrary();
  }

  renderAll();
})();
