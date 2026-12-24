/* =========================================================================
   SunCursor — Custom Glitter Cursor & 32x32 Pixel Cursor Editor (UltimaOS v4)
   - 5 built-in presets (System, Sunflower Pointer, Star Wand, Pastel Heart, Cat Paw)
   - Live 32x32 pixel editor with Pen, Erase, Fill, Hotspot picker, Flip H, Clear
   - Global twinkling glitter/sparkle trail (4 themes, 3 densities, auto-idle RAF)
   - Saves config to localStorage & exports PNGs to UltimaOS/Pictures/
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var STORAGE_KEY = "ultimaos_cursor_v1";
  var SIZE = 32;

  var DEFAULT_STATE = {
    presetId: "sunflower",
    customDataUrl: null,
    hotspotX: 2,
    hotspotY: 2,
    glitterEnabled: true,
    glitterTheme: "sunflower", // sunflower | rainbow | galaxy | hearts
    glitterDensity: "sparkly"  // gentle | sparkly | chaos
  };

  var state = loadState();
  var particles = [];
  var glitterCanvas = null;
  var glitterCtx = null;
  var glitterRaf = null;
  var lastSpawn = 0;
  var initialized = false;

  var GLITTER_THEMES = {
    sunflower: { colors: ["#ffe066", "#fff5b8", "#f5a623", "#ffffff"], shape: "star" },
    rainbow:   { colors: ["#ff85a2", "#ffd166", "#8ce99a", "#74c0fc", "#d0bfff"], shape: "star" },
    galaxy:    { colors: ["#b197fc", "#66d9e8", "#ffe066", "#e5dbff"], shape: "star" },
    hearts:    { colors: ["#ff6b8b", "#ff9bb3", "#ffd6e0", "#ffffff"], shape: "heart" }
  };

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

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        return {
          presetId: p.presetId || DEFAULT_STATE.presetId,
          customDataUrl: p.customDataUrl || null,
          hotspotX: Number(p.hotspotX) || 0,
          hotspotY: Number(p.hotspotY) || 0,
          glitterEnabled: p.glitterEnabled !== false,
          glitterTheme: p.glitterTheme || DEFAULT_STATE.glitterTheme,
          glitterDensity: p.glitterDensity || DEFAULT_STATE.glitterDensity
        };
      }
    } catch (e) {}
    return Object.assign({}, DEFAULT_STATE);
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------------- 5 Built-in 32x32 Preset Generators ---------------- */
  function drawPresetCanvas(presetId) {
    var c = document.createElement("canvas");
    c.width = SIZE;
    c.height = SIZE;
    var g = c.getContext("2d");
    if (!g) return c;
    g.clearRect(0, 0, SIZE, SIZE);

    if (presetId === "sunflower") {
      // Classic crisp arrow + cute golden sunflower star charm
      g.beginPath();
      g.moveTo(2, 2); g.lineTo(2, 22); g.lineTo(7, 17); g.lineTo(11, 25);
      g.lineTo(14, 23); g.lineTo(10, 15); g.lineTo(17, 15); g.closePath();
      g.fillStyle = "#fff8dc";
      g.fill();
      g.strokeStyle = "#3c220c";
      g.lineWidth = 2;
      g.stroke();
      // Mini sunflower charm
      g.fillStyle = "#f7c948";
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.arc(23 + Math.cos(a) * 5, 22 + Math.sin(a) * 5, 2.4, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#5c3818";
      g.beginPath();
      g.arc(23, 22, 3.2, 0, Math.PI * 2);
      g.fill();
    } else if (presetId === "wand") {
      // Diagonal pixel star wand
      g.strokeStyle = "#4a2c0a";
      g.lineWidth = 5;
      g.lineCap = "round";
      g.beginPath(); g.moveTo(10, 10); g.lineTo(28, 28); g.stroke();
      g.strokeStyle = "#f5b82e";
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(10, 10); g.lineTo(28, 28); g.stroke();
      // Star tip
      g.fillStyle = "#ffe066";
      g.strokeStyle = "#5c3818";
      g.lineWidth = 1.6;
      g.beginPath();
      for (var s = 0; s < 10; s++) {
        var r = s % 2 === 0 ? 8 : 3.5;
        var ang = (s / 10) * Math.PI * 2 - Math.PI / 2;
        var px = 10 + Math.cos(ang) * r;
        var py = 10 + Math.sin(ang) * r;
        if (s === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#ffffff";
      g.fillRect(8, 7, 2, 2);
    } else if (presetId === "heart") {
      g.fillStyle = "#ff7aa2";
      g.strokeStyle = "#6e1b35";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(16, 28);
      g.bezierCurveTo(4, 20, 2, 10, 9, 6);
      g.bezierCurveTo(13, 4, 16, 8, 16, 10);
      g.bezierCurveTo(16, 8, 19, 4, 23, 6);
      g.bezierCurveTo(30, 10, 28, 20, 16, 28);
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = "#ffd6e3";
      g.fillRect(8, 9, 3, 3);
      g.fillRect(10, 8, 2, 2);
    } else if (presetId === "paw") {
      g.fillStyle = "#fff8ee";
      g.strokeStyle = "#4a2c1d";
      g.lineWidth = 2;
      // Main pad
      g.beginPath(); g.ellipse(16, 21, 8, 6.5, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      // 4 toes
      [[8, 12], [13, 7], [19, 7], [24, 12]].forEach(function (t) {
        g.beginPath(); g.ellipse(t[0], t[1], 3.3, 4, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      });
      g.fillStyle = "#ff9bb3";
      g.beginPath(); g.ellipse(16, 21, 5, 3.8, 0, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  var PRESETS = [
    { id: "system", name: "System Default", hx: 0, hy: 0 },
    { id: "sunflower", name: "Sunflower", hx: 2, hy: 2 },
    { id: "wand", name: "Star Wand", hx: 9, hy: 9 },
    { id: "heart", name: "Pastel Heart", hx: 16, hy: 6 },
    { id: "paw", name: "Cat Paw", hx: 13, hy: 6 }
  ];

  /* ---------------- Global Cursor CSS Injector ---------------- */
  function apply() {
    var styleEl = document.getElementById("ultima-custom-cursor-style");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "ultima-custom-cursor-style";
      if (document.head) document.head.appendChild(styleEl);
    }

    var dataUrl = null;
    if (state.presetId === "custom" && state.customDataUrl) {
      dataUrl = state.customDataUrl;
    } else if (state.presetId && state.presetId !== "system") {
      dataUrl = drawPresetCanvas(state.presetId).toDataURL("image/png");
    }

    if (dataUrl) {
      var hx = Math.max(0, Math.min(31, Math.round(state.hotspotX || 0)));
      var hy = Math.max(0, Math.min(31, Math.round(state.hotspotY || 0)));
      document.body.classList.add("has-custom-cursor");
      styleEl.textContent =
        "body.has-custom-cursor, body.has-custom-cursor .desktop-shell, body.has-custom-cursor .xp-window, body.has-custom-cursor .dsi-shell { " +
        'cursor: url("' + dataUrl + '") ' + hx + " " + hy + ", auto; }\n" +
        "body.has-custom-cursor .paint-canvas-stack canvas, body.has-custom-cursor .st-canvas { cursor: crosshair; }\n" +
        "body.has-custom-cursor input[type='text'], body.has-custom-cursor input[type='search'], body.has-custom-cursor textarea { cursor: text; }";
    } else {
      document.body.classList.remove("has-custom-cursor");
      styleEl.textContent = "";
    }
    saveState();
  }

  /* ---------------- Glitter Sparkle Particle Overlay ---------------- */
  function ensureGlitterCanvas() {
    if (glitterCanvas && glitterCanvas.parentNode) return;
    glitterCanvas = document.createElement("canvas");
    glitterCanvas.id = "ultima-glitter-canvas";
    glitterCanvas.className = "ultima-glitter-canvas";
    document.body.appendChild(glitterCanvas);
    glitterCtx = glitterCanvas.getContext("2d");
    resizeGlitter();
    window.addEventListener("resize", resizeGlitter);
  }

  function resizeGlitter() {
    if (!glitterCanvas) return;
    glitterCanvas.width = window.innerWidth || 1024;
    glitterCanvas.height = window.innerHeight || 768;
  }

  function spawnSparkles(x, y, count) {
    if (!state.glitterEnabled || !glitterCtx) return;
    var theme = GLITTER_THEMES[state.glitterTheme] || GLITTER_THEMES.sunflower;
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = 0.25 + Math.random() * 1.1;
      particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + 0.35,
        size: 3 + Math.random() * 4.5,
        life: 1,
        decay: 0.025 + Math.random() * 0.025,
        color: theme.colors[Math.floor(Math.random() * theme.colors.length)],
        shape: theme.shape,
        rot: Math.random() * Math.PI
      });
    }
    if (particles.length > 160) particles.splice(0, particles.length - 160);
    if (!glitterRaf) glitterRaf = requestAnimationFrame(stepGlitter);
  }

  function drawStar(ctx, size) {
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.quadraticCurveTo(0, 0, size, 0);
    ctx.quadraticCurveTo(0, 0, 0, size);
    ctx.quadraticCurveTo(0, 0, -size, 0);
    ctx.quadraticCurveTo(0, 0, 0, -size);
    ctx.fill();
  }

  function drawHeart(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.65);
    ctx.bezierCurveTo(-s, 0, -s, -s * 0.85, 0, -s * 0.25);
    ctx.bezierCurveTo(s, -s * 0.85, s, 0, 0, s * 0.65);
    ctx.fill();
  }

  function stepGlitter() {
    if (!glitterCtx || !glitterCanvas) { glitterRaf = null; return; }
    glitterCtx.clearRect(0, 0, glitterCanvas.width, glitterCanvas.height);
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.rot += 0.07;
      p.life -= p.decay;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      glitterCtx.save();
      glitterCtx.globalAlpha = p.life;
      glitterCtx.translate(p.x, p.y);
      glitterCtx.rotate(p.rot);
      glitterCtx.fillStyle = p.color;
      if (p.shape === "heart") drawHeart(glitterCtx, p.size);
      else drawStar(glitterCtx, p.size);
      glitterCtx.restore();
    }
    if (particles.length > 0) {
      glitterRaf = requestAnimationFrame(stepGlitter);
    } else {
      glitterRaf = null;
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;
    ensureGlitterCanvas();
    apply();

    document.addEventListener("pointermove", function (e) {
      if (!state.glitterEnabled) return;
      var gap = state.glitterDensity === "chaos" ? 18 : (state.glitterDensity === "gentle" ? 75 : 38);
      var count = state.glitterDensity === "chaos" ? 3 : 1;
      var now = Date.now();
      if (now - lastSpawn >= gap) {
        lastSpawn = now;
        spawnSparkles(e.clientX, e.clientY, count);
      }
    });
    document.addEventListener("pointerdown", function (e) {
      if (!state.glitterEnabled) return;
      var burst = state.glitterDensity === "chaos" ? 10 : (state.glitterDensity === "gentle" ? 4 : 6);
      spawnSparkles(e.clientX, e.clientY, burst);
    });
  }

  /* ---------------- SunCursor 32x32 Pixel Editor UI ---------------- */
  function render(container) {
    init();
    var workCanvas = document.createElement("canvas");
    workCanvas.width = SIZE;
    workCanvas.height = SIZE;
    var wCtx = workCanvas.getContext("2d");

    var viewCanvas = el("canvas", { width: "256", height: "256", class: "cur-editor-canvas pixel-mode" });
    var vCtx = viewCanvas.getContext("2d");

    var tool = "pen"; // pen | erase | fill | hotspot
    var color = "#f7c948";
    var hx = state.hotspotX || 2;
    var hy = state.hotspotY || 2;
    var drawing = false;
    var SWATCHES = ["#2d1b0b", "#5c3818", "#f7c948", "#fff8dc", "#ff6b8b", "#ffd6e3", "#4b94eb", "#74c0fc", "#59b04a", "#b197fc", "#ffffff", "#000000"];

    function loadSourceIntoEditor() {
      wCtx.clearRect(0, 0, SIZE, SIZE);
      if (state.presetId === "custom" && state.customDataUrl) {
        var img = new Image();
        img.onload = function () { wCtx.drawImage(img, 0, 0, SIZE, SIZE); renderEditor(); };
        img.src = state.customDataUrl;
      } else if (state.presetId && state.presetId !== "system") {
        wCtx.drawImage(drawPresetCanvas(state.presetId), 0, 0);
      }
      renderEditor();
    }

    function renderEditor() {
      var zoom = 8;
      vCtx.clearRect(0, 0, 256, 256);
      for (var y = 0; y < SIZE; y++) {
        for (var x = 0; x < SIZE; x++) {
          vCtx.fillStyle = (x + y) % 2 === 0 ? "#eceff4" : "#d6dce6";
          vCtx.fillRect(x * zoom, y * zoom, zoom, zoom);
        }
      }
      vCtx.imageSmoothingEnabled = false;
      vCtx.drawImage(workCanvas, 0, 0, 256, 256);
      // Grid lines
      vCtx.strokeStyle = "rgba(45,27,11,0.14)";
      vCtx.lineWidth = 1;
      vCtx.beginPath();
      for (var i = 0; i <= SIZE; i++) {
        vCtx.moveTo(i * zoom + 0.5, 0); vCtx.lineTo(i * zoom + 0.5, 256);
        vCtx.moveTo(0, i * zoom + 0.5); vCtx.lineTo(256, i * zoom + 0.5);
      }
      vCtx.stroke();
      // Hotspot crosshair
      vCtx.strokeStyle = "#dc2626";
      vCtx.lineWidth = 2;
      vCtx.strokeRect(hx * zoom + 0.5, hy * zoom + 0.5, zoom - 1, zoom - 1);
      vCtx.beginPath();
      vCtx.moveTo(hx * zoom + zoom / 2, Math.max(0, hy * zoom - 4));
      vCtx.lineTo(hx * zoom + zoom / 2, Math.min(256, (hy + 1) * zoom + 4));
      vCtx.moveTo(Math.max(0, hx * zoom - 4), hy * zoom + zoom / 2);
      vCtx.lineTo(Math.min(256, (hx + 1) * zoom + 4), hy * zoom + zoom / 2);
      vCtx.stroke();
      hotspotLbl.textContent = "Hotspot: (" + hx + ", " + hy + ")";
    }

    function floodFill(sx, sy, hex) {
      var img = wCtx.getImageData(0, 0, SIZE, SIZE);
      var d = img.data;
      var startIdx = (sy * SIZE + sx) * 4;
      var tr = d[startIdx], tg = d[startIdx + 1], tb = d[startIdx + 2], ta = d[startIdx + 3];
      var clean = hex.replace("#", "");
      var n = parseInt(clean, 16) || 0;
      var fr = (n >> 16) & 255, fg = (n >> 8) & 255, fb = n & 255;
      if (tr === fr && tg === fg && tb === fb && ta === 255) return;
      var stack = [[sx, sy]];
      while (stack.length) {
        var pt = stack.pop();
        var x = pt[0], y = pt[1];
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        var o = (y * SIZE + x) * 4;
        if (d[o] !== tr || d[o + 1] !== tg || d[o + 2] !== tb || d[o + 3] !== ta) continue;
        d[o] = fr; d[o + 1] = fg; d[o + 2] = fb; d[o + 3] = 255;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      wCtx.putImageData(img, 0, 0);
    }

    function paintAt(e, isDown) {
      var r = viewCanvas.getBoundingClientRect();
      var x = Math.max(0, Math.min(SIZE - 1, Math.floor(((e.clientX - r.left) / (r.width || 1)) * SIZE)));
      var y = Math.max(0, Math.min(SIZE - 1, Math.floor(((e.clientY - r.top) / (r.height || 1)) * SIZE)));
      if (tool === "hotspot") {
        hx = x; hy = y;
        renderEditor();
        return;
      }
      if (tool === "pen") {
        wCtx.fillStyle = color;
        wCtx.fillRect(x, y, 1, 1);
      } else if (tool === "erase") {
        wCtx.clearRect(x, y, 1, 1);
      } else if (tool === "fill" && isDown) {
        floodFill(x, y, color);
      }
      renderEditor();
    }

    viewCanvas.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      drawing = true;
      try { viewCanvas.setPointerCapture(e.pointerId); } catch (err) {}
      paintAt(e, true);
    });
    viewCanvas.addEventListener("pointermove", function (e) { if (drawing) paintAt(e, false); });
    viewCanvas.addEventListener("pointerup", function () { drawing = false; });
    viewCanvas.addEventListener("pointercancel", function () { drawing = false; });

    var hotspotLbl = el("span", { class: "cur-hotspot-lbl", text: "Hotspot: (2, 2)" });
    var toolBtns = {};
    var toolRow = el("div", { class: "cur-row" });
    [["pen", "Pen"], ["erase", "Erase"], ["fill", "Fill"], ["hotspot", "🎯 Hotspot"]].forEach(function (def) {
      var b = el("button", {
        type: "button", class: "ui-btn" + (tool === def[0] ? " active" : ""), text: def[1],
        onClick: function () {
          tool = def[0];
          Object.keys(toolBtns).forEach(function (k) { toolBtns[k].classList.toggle("active", k === tool); });
        }
      });
      toolBtns[def[0]] = b;
      toolRow.appendChild(b);
    });
    toolRow.appendChild(el("button", {
      type: "button", class: "ui-btn", text: "Flip H",
      onClick: function () {
        var tmp = document.createElement("canvas"); tmp.width = SIZE; tmp.height = SIZE;
        var tg = tmp.getContext("2d");
        tg.translate(SIZE, 0); tg.scale(-1, 1); tg.drawImage(workCanvas, 0, 0);
        wCtx.clearRect(0, 0, SIZE, SIZE); wCtx.drawImage(tmp, 0, 0);
        renderEditor();
      }
    }));
    toolRow.appendChild(el("button", {
      type: "button", class: "ui-btn", text: "Clear",
      onClick: function () { wCtx.clearRect(0, 0, SIZE, SIZE); renderEditor(); }
    }));

    var colorPicker = el("input", {
      type: "color", value: color, class: "paint-custom-color",
      onInput: function () { color = colorPicker.value; }
    });
    var swatchRow = el("div", { class: "cur-swatches" }, [colorPicker]);
    SWATCHES.forEach(function (hex) {
      swatchRow.appendChild(el("button", {
        type: "button", class: "paint-swatch", style: "background:" + hex,
        onClick: function () { color = hex; colorPicker.value = hex; if (tool === "erase") toolBtns.pen.click(); }
      }));
    });

    var presetGrid = el("div", { class: "cur-presets" });
    PRESETS.forEach(function (pr) {
      var prev = pr.id === "system" ? el("span", { text: "↖", style: "font-size:18px;" }) : el("img", { src: drawPresetCanvas(pr.id).toDataURL("image/png"), width: "26", height: "26", style: "image-rendering:pixelated;" });
      presetGrid.appendChild(el("button", {
        type: "button", class: "cur-preset-btn" + (state.presetId === pr.id ? " active" : ""),
        onClick: function () {
          state.presetId = pr.id;
          hx = pr.hx; hy = pr.hy;
          state.hotspotX = hx; state.hotspotY = hy;
          presetGrid.querySelectorAll(".cur-preset-btn").forEach(function (b) { b.classList.remove("active"); });
          this.classList.add("active");
          loadSourceIntoEditor();
          apply();
          window.Ultima.Sound.click();
        }
      }, [prev, el("span", { text: pr.name })]));
    });

    var chkGlitter = el("input", {
      type: "checkbox", checked: state.glitterEnabled ? "checked" : null,
      onChange: function () { state.glitterEnabled = !!chkGlitter.checked; saveState(); }
    });
    var selTheme = el("select", {
      class: "ui-select",
      onChange: function () { state.glitterTheme = selTheme.value; saveState(); }
    }, Object.keys(GLITTER_THEMES).map(function (k) {
      return el("option", { value: k, text: k[0].toUpperCase() + k.slice(1), selected: state.glitterTheme === k ? "selected" : null });
    }));
    var selDensity = el("select", {
      class: "ui-select",
      onChange: function () { state.glitterDensity = selDensity.value; saveState(); }
    }, [
      el("option", { value: "gentle", text: "Gentle", selected: state.glitterDensity === "gentle" ? "selected" : null }),
      el("option", { value: "sparkly", text: "Sparkly", selected: state.glitterDensity === "sparkly" ? "selected" : null }),
      el("option", { value: "chaos", text: "Chaos!", selected: state.glitterDensity === "chaos" ? "selected" : null })
    ]);

    var btnApply = el("button", {
      type: "button", class: "ui-btn ui-btn-primary", html: "&#10003; Apply Cursor",
      onClick: function () {
        state.presetId = "custom";
        state.customDataUrl = workCanvas.toDataURL("image/png");
        state.hotspotX = hx;
        state.hotspotY = hy;
        apply();
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Custom cursor applied across UltimaOS!");
      }
    });
    var btnReset = el("button", {
      type: "button", class: "ui-btn", text: "Reset Default",
      onClick: function () {
        state.presetId = "system";
        state.customDataUrl = null;
        state.hotspotX = 0; state.hotspotY = 0;
        hx = 0; hy = 0;
        apply();
        loadSourceIntoEditor();
        window.Ultima.Sound.close();
      }
    });
    var btnSavePng = el("button", {
      type: "button", class: "ui-btn", html: "&#128190; Save PNG",
      onClick: function () {
        var url = workCanvas.toDataURL("image/png");
        var fname = "Cursor_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".png";
        window.Ultima.FS.writeAsync("Pictures", fname, "image", url, null).then(function () {
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Saved " + fname + " to Pictures/!");
        }).catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    container.appendChild(el("div", { class: "cur-layout" }, [
      el("div", { class: "cur-left" }, [
        el("div", { class: "cur-section-title", text: "32×32 Cursor Canvas" }),
        viewCanvas,
        toolRow,
        swatchRow,
        hotspotLbl
      ]),
      el("div", { class: "cur-right" }, [
        el("div", { class: "cur-card" }, [
          el("div", { class: "cur-section-title", text: "Presets (Click to Load)" }),
          presetGrid
        ]),
        el("div", { class: "cur-card" }, [
          el("div", { class: "cur-section-title", text: "✨ Glitter Sparkle Trail" }),
          el("label", { class: "cur-check" }, [chkGlitter, el("span", { text: "Enable sparkle trail on mouse move & click" })]),
          el("div", { class: "cur-row" }, [el("span", { text: "Theme:" }), selTheme, el("span", { text: "Amount:" }), selDensity])
        ]),
        el("div", { class: "cur-test-pad", html: "✨ <b>Test Pad</b><br/>Move &amp; click around here to preview your cursor &amp; glitter!" }),
        el("div", { class: "cur-row" }, [btnApply, btnReset, btnSavePng])
      ])
    ]));

    loadSourceIntoEditor();
  }

  window.Ultima.Cursor = {
    init: init,
    apply: apply,
    render: render,
    getState: function () { return Object.assign({}, state); },
    PRESETS: PRESETS
  };
})();
