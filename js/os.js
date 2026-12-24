/* =========================================================================
   UltimaOS Shell Manager (XP Desktop + DSi Handheld + Boot Sequence)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var SETTINGS_KEY = "ultimaos_settings_v1";
  var DESKTOP_PINS_KEY = "ultimaos_desktop_pins_v1";
  var DESKTOP_LAYOUT_KEY = "ultimaos_desktop_layout_v1";
  var APP_ORDER = ["explorer", "notes", "paint", "sunpaintadv", "suntile", "photos", "media", "smp", "voxdaw", "ssmm", "meadow3d", "sunscreen", "cursor", "minesweeper", "solitaire", "sunflap", "sunnyhop", "settings"];
  var DEFAULT_DESKTOP_IDS = ["explorer", "notes", "paint", "photos", "media", "settings", "recycle-bin"];

  var DEFAULT_SETTINGS = {
    theme: "sunflower-sky",
    wallpaper: "sunny-meadow",
    customWallpaper: null,
    modeOverride: null, // null = auto (<=768px -> dsi, >768px -> xp)
    soundEnabled: true,
    bootConfig: {
      waveStepMs: 105,
      cycles: 2,
      sunburstHoldMs: 950
    }
  };

  var settings = loadSettings();
  var windows = [];
  var zCounter = 10;
  var winCounter = 0;
  var activeWinId = null;
  var dsiSelectedAppId = null;
  var dsiModalCleanup = null;
  var welcomeOpened = false;

  function loadSettings() {
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return {
          theme: parsed.theme || DEFAULT_SETTINGS.theme,
          wallpaper: parsed.wallpaper || DEFAULT_SETTINGS.wallpaper,
          customWallpaper: parsed.customWallpaper || null,
          modeOverride: parsed.modeOverride || null,
          soundEnabled: parsed.soundEnabled !== false,
          bootConfig: {
            waveStepMs: (parsed.bootConfig && parsed.bootConfig.waveStepMs) || 105,
            cycles: (parsed.bootConfig && parsed.bootConfig.cycles) || 2,
            sunburstHoldMs: (parsed.bootConfig && parsed.bootConfig.sunburstHoldMs) || 950
          }
        };
      }
    } catch (e) {}
    return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {}
  }

  function getMode() {
    if (settings.modeOverride === "xp" || settings.modeOverride === "dsi") {
      return settings.modeOverride;
    }
    return window.innerWidth <= 768 ? "dsi" : "xp";
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", settings.theme);
  }

  function applyWallpaper() {
    var wpClasses = [
      "wallpaper-sunny-meadow",
      "wallpaper-sunflower-grid",
      "wallpaper-pixel-clouds",
      "wallpaper-starry-dusk"
    ];
    wpClasses.forEach(function (c) { document.body.classList.remove(c); });
    var layer = document.getElementById("wallpaper-layer");
    if (settings.customWallpaper) {
      if (layer) layer.style.backgroundImage = "url('" + settings.customWallpaper + "')";
    } else {
      if (layer) layer.style.backgroundImage = "";
      document.body.classList.add("wallpaper-" + (settings.wallpaper || "sunny-meadow"));
    }
  }

  function applyMode() {
    var m = getMode();
    document.body.classList.toggle("mode-xp", m === "xp");
    document.body.classList.toggle("mode-dsi", m === "dsi");
    var trayMode = document.getElementById("tray-mode-toggle");
    if (trayMode) trayMode.textContent = m === "xp" ? "Mobile" : "Desktop";
    closeStartMenu();
  }

  function applyDriveBadgeUI() {
    var connected = !!(window.Ultima.Drive && window.Ultima.Drive.isConnected());
    var trayBadge = document.getElementById("tray-sandbox");
    var trayLbl = document.getElementById("tray-sandbox-label");
    if (trayBadge) {
      trayBadge.classList.toggle("is-drive", connected);
      trayBadge.classList.toggle("is-local", !connected);
      trayBadge.title = connected
        ? "Connected to Google Drive (UltimaOS/ sandbox)"
        : "Local browser storage — click to connect Google Drive";
    }
    if (trayLbl) trayLbl.textContent = connected ? "Drive Sync" : "Local Mode";
    var dsiDrive = document.getElementById("dsi-drive-btn");
    if (dsiDrive) {
      dsiDrive.classList.toggle("is-drive", connected);
      dsiDrive.textContent = connected ? "Drive ✓" : "Local";
    }
  }

  function applySoundUI() {
    window.Ultima.Sound.setEnabled(settings.soundEnabled);
    var icon = settings.soundEnabled ? "&#128266;" : "&#128263;";
    var traySound = document.getElementById("tray-sound-toggle");
    var dsiSound = document.getElementById("dsi-sound-toggle");
    var bootChime = document.getElementById("boot-chime-btn");
    var standbySound = document.getElementById("standby-sound-toggle");
    if (traySound) traySound.innerHTML = icon;
    if (dsiSound) dsiSound.innerHTML = icon;
    if (bootChime) bootChime.innerHTML = settings.soundEnabled ? "&#128266; Sound ON" : "&#128263; Sound OFF";
    if (standbySound) standbySound.innerHTML = settings.soundEnabled ? "&#128266; Sound ON" : "&#128263; Sound OFF";
  }

  function toast(msg) {
    var container = document.getElementById("toast-container");
    if (!container) return;
    var node = document.createElement("div");
    node.className = "toast";
    node.textContent = msg;
    container.appendChild(node);
    setTimeout(function () {
      node.style.opacity = "0";
      node.style.transition = "opacity 0.25s ease";
      setTimeout(function () { node.remove(); }, 280);
    }, 2600);
  }

  /* =====================================================================
     CLOCK
     ===================================================================== */
  function updateClock() {
    var now = new Date();
    var h = now.getHours();
    var m = String(now.getMinutes()).padStart(2, "0");
    var ampm = h >= 12 ? "PM" : "AM";
    var h12 = h % 12 || 12;
    var clockEl = document.getElementById("tray-clock");
    if (clockEl) clockEl.textContent = h12 + ":" + m + " " + ampm;
    var dsiClock = document.getElementById("dsi-clock");
    if (dsiClock) dsiClock.textContent = h12 + ":" + m;
    var dsiDate = document.getElementById("dsi-date");
    if (dsiDate) dsiDate.textContent = (now.getMonth() + 1) + "/" + now.getDate();
  }

  /* =====================================================================
     XP START MENU & DESKTOP ICONS
     ===================================================================== */
  function loadDesktopPins() {
    try {
      var raw = localStorage.getItem(DESKTOP_PINS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          var clean = parsed.filter(function (id) {
            return id === "recycle-bin" || (window.Ultima.Apps && window.Ultima.Apps[id]);
          });
          if (clean.indexOf("recycle-bin") === -1) clean.push("recycle-bin");
          return clean;
        }
      }
    } catch (e) {}
    return DEFAULT_DESKTOP_IDS.slice();
  }

  function saveDesktopPins(pins) {
    try { localStorage.setItem(DESKTOP_PINS_KEY, JSON.stringify(pins)); } catch (e) {}
  }

  function loadDesktopLayout() {
    try {
      var raw = localStorage.getItem(DESKTOP_LAYOUT_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (e) {}
    return {};
  }

  function saveDesktopLayout(layout) {
    try { localStorage.setItem(DESKTOP_LAYOUT_KEY, JSON.stringify(layout)); } catch (e) {}
  }

  function getDesktopBounds() {
    var w = Math.max(240, window.innerWidth || 1024);
    var h = Math.max(200, (window.innerHeight || 768) - 38);
    return { w: w, h: h };
  }

  function clampIconPos(x, y) {
    var b = getDesktopBounds();
    return {
      x: Math.max(8, Math.min(Math.max(8, b.w - 90), Math.round(x))),
      y: Math.max(8, Math.min(Math.max(8, b.h - 94), Math.round(y)))
    };
  }

  function getDefaultDesktopPos(id, idx) {
    var b = getDesktopBounds();
    if (id === "recycle-bin") {
      return clampIconPos(b.w - 102, b.h - 104);
    }
    var step = 92;
    var rows = Math.max(1, Math.floor((b.h - 28) / step));
    var col = Math.floor(idx / rows);
    var row = idx % rows;
    return clampIconPos(14 + col * 92, 14 + row * step);
  }

  function getShortcutMeta(id) {
    if (id === "recycle-bin") {
      var binIcon = (window.Ultima.Icons && window.Ultima.Icons.recycleBin) ||
        '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><rect x="13" y="13" width="22" height="28" rx="3" fill="#e8f1f8" stroke="#2d1b0b" stroke-width="2.4"/><rect x="10" y="9" width="28" height="5" rx="2" fill="#b7d2eb" stroke="#2d1b0b" stroke-width="2.2"/></svg>';
      return { id: "recycle-bin", name: "Recycle Bin", iconSvg: binIcon };
    }
    var app = window.Ultima.Apps[id];
    if (!app) return null;
    return { id: id, name: app.name, iconSvg: app.iconSvg };
  }

  function launchDesktopShortcut(id) {
    if (id === "recycle-bin") openApp("explorer", { folder: "Recycle Bin" });
    else openApp(id);
  }

  function renderDesktopIcons() {
    var iconsEl = document.getElementById("desktop-icons");
    if (!iconsEl) return;
    iconsEl.innerHTML = "";
    var pins = loadDesktopPins();
    var layout = loadDesktopLayout();
    var lastIconTapId = null;
    var lastIconTapTime = 0;
    var appIdx = 0;

    pins.forEach(function (id) {
      var meta = getShortcutMeta(id);
      if (!meta) return;
      var saved = layout[id];
      var pos = saved && typeof saved.x === "number" && typeof saved.y === "number"
        ? clampIconPos(saved.x, saved.y)
        : getDefaultDesktopPos(id, id === "recycle-bin" ? 0 : appIdx);
      if (id !== "recycle-bin") appIdx++;

      var iconBtn = document.createElement("button");
      iconBtn.type = "button";
      iconBtn.className = "desktop-icon";
      iconBtn.setAttribute("data-shortcut-id", id);
      iconBtn.style.left = pos.x + "px";
      iconBtn.style.top = pos.y + "px";
      iconBtn.innerHTML =
        '<span class="desktop-icon-glyph">' + meta.iconSvg + "</span>" +
        '<span class="desktop-icon-label">' + meta.name + "</span>";

      var dragging = false;
      var wasDragged = false;
      var sx = 0, sy = 0, origX = pos.x, origY = pos.y;

      iconBtn.addEventListener("pointerdown", function (e) {
        if (e.button && e.button !== 0) return;
        e.stopPropagation();
        dragging = true;
        wasDragged = false;
        sx = e.clientX;
        sy = e.clientY;
        origX = parseFloat(iconBtn.style.left) || pos.x;
        origY = parseFloat(iconBtn.style.top) || pos.y;
        try { iconBtn.setPointerCapture(e.pointerId); } catch (err) {}
      });

      iconBtn.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        var dx = e.clientX - sx;
        var dy = e.clientY - sy;
        if (!wasDragged && Math.hypot(dx, dy) > 5) {
          wasDragged = true;
          iconBtn.classList.add("is-dragging");
        }
        if (wasDragged) {
          var next = clampIconPos(origX + dx, origY + dy);
          iconBtn.style.left = next.x + "px";
          iconBtn.style.top = next.y + "px";
        }
      });

      function endIconDrag() {
        if (!dragging) return;
        dragging = false;
        iconBtn.classList.remove("is-dragging");
        if (wasDragged) {
          var snapped = clampIconPos(
            Math.round((parseFloat(iconBtn.style.left) || origX) / 16) * 16,
            Math.round((parseFloat(iconBtn.style.top) || origY) / 16) * 16
          );
          iconBtn.style.left = snapped.x + "px";
          iconBtn.style.top = snapped.y + "px";
          var curLayout = loadDesktopLayout();
          curLayout[id] = snapped;
          saveDesktopLayout(curLayout);
        }
      }
      iconBtn.addEventListener("pointerup", endIconDrag);
      iconBtn.addEventListener("pointercancel", endIconDrag);

      iconBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (wasDragged) {
          wasDragged = false;
          return;
        }
        var now = Date.now();
        if (lastIconTapId === id && now - lastIconTapTime < 450) {
          lastIconTapId = null;
          lastIconTapTime = 0;
          launchDesktopShortcut(id);
          return;
        }
        lastIconTapId = id;
        lastIconTapTime = now;
        var all = iconsEl.querySelectorAll(".desktop-icon");
        all.forEach(function (el) { el.classList.remove("selected"); });
        iconBtn.classList.add("selected");
        window.Ultima.Sound.click();
      });

      iconsEl.appendChild(iconBtn);
    });
  }

  function clampAllDesktopIcons() {
    var iconsEl = document.getElementById("desktop-icons");
    if (!iconsEl) return;
    iconsEl.querySelectorAll(".desktop-icon").forEach(function (el) {
      var x = parseFloat(el.style.left);
      var y = parseFloat(el.style.top);
      if (isNaN(x) || isNaN(y)) return;
      var c = clampIconPos(x, y);
      el.style.left = c.x + "px";
      el.style.top = c.y + "px";
    });
  }

  function toggleDesktopPin(appId) {
    if (!appId || !window.Ultima.Apps[appId]) return;
    var pins = loadDesktopPins();
    var idx = pins.indexOf(appId);
    if (idx !== -1) {
      pins.splice(idx, 1);
      toast("Removed " + window.Ultima.Apps[appId].name + " from Desktop.");
    } else {
      var binIdx = pins.indexOf("recycle-bin");
      if (binIdx !== -1) pins.splice(binIdx, 0, appId);
      else pins.push(appId);
      toast("Pinned " + window.Ultima.Apps[appId].name + " to Desktop!");
    }
    saveDesktopPins(pins);
    renderDesktopIcons();
    var searchEl = document.getElementById("start-search-input");
    renderStartMenuList(searchEl ? searchEl.value : "");
    window.Ultima.Sound.click();
  }

  function resetDesktopLayout() {
    try { localStorage.removeItem(DESKTOP_LAYOUT_KEY); } catch (e) {}
    renderDesktopIcons();
    toast("Desktop icon positions reset!");
    window.Ultima.Sound.click();
  }

  function renderStartMenuList(query) {
    var startApps = document.getElementById("start-apps-list");
    if (!startApps) return;
    startApps.innerHTML = "";
    var q = String(query || "").trim().toLowerCase();
    var pins = loadDesktopPins();
    var anyRendered = false;

    APP_ORDER.forEach(function (id) {
      var app = window.Ultima.Apps[id];
      if (!app) return;
      if (q && app.name.toLowerCase().indexOf(q) === -1 && (app.tagline || "").toLowerCase().indexOf(q) === -1) {
        return;
      }
      anyRendered = true;
      var isPinned = pins.indexOf(id) !== -1;
      var row = document.createElement("div");
      row.className = "start-item-row";

      var b = document.createElement("button");
      b.type = "button";
      b.className = "start-item start-result-btn";
      b.innerHTML =
        '<span class="start-item-icon">' + app.iconSvg + "</span>" +
        '<span class="start-item-text">' + app.name +
        '<span class="start-item-sub">' + app.tagline + "</span></span>";
      b.addEventListener("click", function () {
        closeStartMenu();
        openApp(id);
      });

      var pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = "start-pin-btn" + (isPinned ? " is-pinned" : "");
      pinBtn.title = isPinned ? "Unpin from Desktop" : "Pin to Desktop";
      pinBtn.innerHTML = "&#128204;";
      pinBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleDesktopPin(id);
      });

      row.appendChild(b);
      row.appendChild(pinBtn);
      startApps.appendChild(row);
    });

    if (q && window.Ultima.FS && typeof window.Ultima.FS.list === "function") {
      var files = window.Ultima.FS.list().filter(function (f) {
        return f.folder !== "Recycle Bin" &&
          (String(f.name || "").toLowerCase().indexOf(q) !== -1 ||
           String(f.folder || "").toLowerCase().indexOf(q) !== -1);
      }).slice(0, 12);

      if (files.length) {
        var hdr = document.createElement("div");
        hdr.className = "start-section-label";
        hdr.style.marginTop = "6px";
        hdr.textContent = "Files";
        startApps.appendChild(hdr);

        files.forEach(function (file) {
          anyRendered = true;
          var fb = document.createElement("button");
          fb.type = "button";
          fb.className = "start-item start-result-btn";
          var glyph = file.type === "image" ? "&#128444;" :
            (file.type === "audio" || file.type === "synth") ? "&#127925;" :
            file.type === "video" ? "&#127910;" : "&#128196;";
          fb.innerHTML =
            '<span class="start-item-icon">' + glyph + "</span>" +
            '<span class="start-item-text">' + file.name +
            '<span class="start-item-sub">UltimaOS/' + file.folder + "/</span></span>";
          fb.addEventListener("click", function () {
            closeStartMenu();
            if (typeof window.Ultima.openFile === "function") window.Ultima.openFile(file);
            else openApp("explorer", { folder: file.folder });
          });
          startApps.appendChild(fb);
        });
      }
    }

    if (!anyRendered) {
      var empty = document.createElement("div");
      empty.className = "start-search-empty";
      empty.textContent = "No matching apps or files.";
      startApps.appendChild(empty);
    }
  }

  function toggleStartMenu() {
    var menu = document.getElementById("start-menu");
    var btn = document.getElementById("start-btn");
    if (!menu || !btn) return;
    var isHidden = menu.classList.contains("hidden");
    menu.classList.toggle("hidden", !isHidden);
    btn.classList.toggle("open", isHidden);
    btn.setAttribute("aria-expanded", String(isHidden));
    if (isHidden) {
      var searchEl = document.getElementById("start-search-input");
      if (searchEl) searchEl.value = "";
      renderStartMenuList("");
      if (searchEl && getMode() === "xp") {
        setTimeout(function () { try { searchEl.focus(); } catch (e) {} }, 20);
      }
    }
    window.Ultima.Sound.click();
  }

  function closeStartMenu() {
    var menu = document.getElementById("start-menu");
    var btn = document.getElementById("start-btn");
    if (!menu || !btn) return;
    menu.classList.add("hidden");
    btn.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
  }

  function buildDesktopAndMenus() {
    var startLogo = document.getElementById("start-btn-logo");
    if (startLogo) startLogo.innerHTML = window.Ultima.Logo.createStaticSVG(22);

    var avatar = document.getElementById("start-user-avatar");
    if (avatar) avatar.innerHTML = window.Ultima.Logo.createStaticSVG(34);

    var dsiLogo = document.getElementById("dsi-top-logo");
    if (dsiLogo) dsiLogo.innerHTML = window.Ultima.Logo.createStaticSVG(62);

    renderDesktopIcons();
    renderStartMenuList("");

    // DSi tile grid
    var dsiGrid = document.getElementById("dsi-tile-grid");
    if (dsiGrid) {
      dsiGrid.innerHTML = "";
      APP_ORDER.forEach(function (id) {
        var app = window.Ultima.Apps[id];
        var tile = document.createElement("button");
        tile.type = "button";
        tile.className = "dsi-tile";
        tile.setAttribute("data-app", id);
        tile.innerHTML =
          '<span class="dsi-tile-icon">' + app.iconSvg + "</span>" +
          '<span class="dsi-tile-label">' + app.name + "</span>";
        tile.addEventListener("click", function () {
          window.Ultima.Sound.click();
          if (dsiSelectedAppId === id) {
            openApp(id);
          } else {
            selectDsiTile(id);
          }
        });
        dsiGrid.appendChild(tile);
      });
    }
  }

  function selectDsiTile(appId) {
    dsiSelectedAppId = appId;
    var app = window.Ultima.Apps[appId];
    if (!app) return;
    document.querySelectorAll(".dsi-tile").forEach(function (t) {
      t.classList.toggle("selected", t.getAttribute("data-app") === appId);
    });
    var logo = document.getElementById("dsi-top-logo");
    var title = document.getElementById("dsi-preview-title");
    var tag = document.getElementById("dsi-preview-tagline");
    var openBtn = document.getElementById("dsi-open-selected-btn");
    if (logo) logo.innerHTML = app.iconSvg;
    if (title) title.textContent = app.name;
    if (tag) tag.textContent = app.tagline + " (Tap tile again or press Open!)";
    if (openBtn) openBtn.classList.remove("hidden");
  }

  /* =====================================================================
     WINDOW MANAGER (XP Mode) & MODAL (DSi Mode)
     ===================================================================== */
  function openApp(appId, args) {
    var app = window.Ultima.Apps[appId];
    if (!app) return;
    window.Ultima.Sound.open();

    if (getMode() === "dsi") {
      openDsiModal(app, args);
      return;
    }

    // Reuse existing window for explorer/notes/settings? Allow fresh window for notes unless same fileId
    if (!args && (appId === "settings" || appId === "media" || appId === "paint" || appId === "photos" || appId === "voxdaw" || appId === "ssmm" || appId === "meadow3d" || appId === "sunscreen" || appId === "minesweeper" || appId === "solitaire")) {
      var existing = windows.find(function (w) { return w.appId === appId; });
      if (existing) {
        existing.minimized = false;
        existing.el.classList.remove("minimized");
        focusWindow(existing.id);
        return;
      }
    }

    var layer = document.getElementById("windows-layer");
    if (!layer) return;

    var id = "win_" + (++winCounter);
    var offset = (windows.length % 6) * 26;
    var w = Math.min(app.defaultSize.w, Math.max(300, window.innerWidth - 36));
    var h = Math.min(app.defaultSize.h, Math.max(240, window.innerHeight - 66));
    var left = Math.max(12, Math.min(window.innerWidth - w - 12, 92 + offset));
    var top = Math.max(12, Math.min(window.innerHeight - h - 54, 28 + offset));

    var winEl = document.createElement("div");
    winEl.className = "xp-window";
    winEl.id = id;
    winEl.style.width = w + "px";
    winEl.style.height = h + "px";
    winEl.style.left = left + "px";
    winEl.style.top = top + "px";

    var titleBar = document.createElement("div");
    titleBar.className = "xp-titlebar";
    titleBar.innerHTML =
      '<div class="xp-title-left">' +
      '<span class="xp-title-icon">' + app.iconSvg + "</span>" +
      '<span class="xp-title-text">' + app.name + "</span>" +
      "</div>" +
      '<div class="xp-window-controls">' +
      '<button type="button" class="xp-ctrl-btn xp-ctrl-min" title="Minimize">_</button>' +
      '<button type="button" class="xp-ctrl-btn xp-ctrl-max" title="Maximize">&#9633;</button>' +
      '<button type="button" class="xp-ctrl-btn xp-ctrl-close" title="Close">&times;</button>' +
      "</div>";

    var bodyEl = document.createElement("div");
    bodyEl.className = "xp-window-body";

    winEl.appendChild(titleBar);
    winEl.appendChild(bodyEl);

    // 8-direction resize handles (edges & corners)
    ["n", "s", "e", "w", "ne", "nw", "se", "sw"].forEach(function (dir) {
      var handle = document.createElement("div");
      handle.className = "xp-resize-handle xp-resize-" + dir;
      handle.setAttribute("data-resize", dir);
      var resizing = false;
      var sx = 0, sy = 0, sl = 0, st = 0, sw = 0, sh = 0;

      handle.addEventListener("pointerdown", function (e) {
        if (winObj.maximized) return;
        e.stopPropagation();
        e.preventDefault();
        resizing = true;
        handle.setPointerCapture(e.pointerId);
        sx = e.clientX;
        sy = e.clientY;
        sl = parseFloat(winEl.style.left) || 0;
        st = parseFloat(winEl.style.top) || 0;
        sw = winEl.offsetWidth;
        sh = winEl.offsetHeight;
        focusWindow(id);
      });
      handle.addEventListener("pointermove", function (e) {
        if (!resizing) return;
        var dx = e.clientX - sx;
        var dy = e.clientY - sy;
        var minW = 300, minH = 220;
        var maxW = window.innerWidth - 16;
        var maxH = window.innerHeight - 46;
        var nl = sl, nt = st, nw = sw, nh = sh;

        if (dir.indexOf("e") !== -1) nw = Math.max(minW, Math.min(maxW - sl, sw + dx));
        if (dir.indexOf("s") !== -1) nh = Math.max(minH, Math.min(maxH - st, sh + dy));
        if (dir.indexOf("w") !== -1) {
          var newW = Math.max(minW, Math.min(sl + sw - 4, sw - dx));
          nl = sl + (sw - newW);
          nw = newW;
        }
        if (dir.indexOf("n") !== -1) {
          var newH = Math.max(minH, Math.min(st + sh - 4, sh - dy));
          nt = st + (sh - newH);
          nh = newH;
        }
        winEl.style.left = nl + "px";
        winEl.style.top = nt + "px";
        winEl.style.width = nw + "px";
        winEl.style.height = nh + "px";
      });
      function endResize() { resizing = false; }
      handle.addEventListener("pointerup", endResize);
      handle.addEventListener("pointercancel", endResize);
      winEl.appendChild(handle);
    });

    layer.appendChild(winEl);

    var winObj = {
      id: id,
      appId: appId,
      title: app.name,
      iconSvg: app.iconSvg,
      el: winEl,
      minimized: false,
      maximized: false,
      cleanup: null
    };
    windows.push(winObj);

    // Controls FIRST (so an app render error can NEVER create a stuck, unclosable window!)
    var controlsWrap = titleBar.querySelector(".xp-window-controls");
    controlsWrap.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    titleBar.querySelector(".xp-ctrl-min").addEventListener("click", function (e) {
      e.stopPropagation();
      winObj.minimized = true;
      winEl.classList.add("minimized");
      window.Ultima.Sound.click();
      renderTaskbar();
    });
    titleBar.querySelector(".xp-ctrl-max").addEventListener("click", function (e) {
      e.stopPropagation();
      winObj.maximized = !winObj.maximized;
      winEl.classList.toggle("maximized", winObj.maximized);
      window.Ultima.Sound.click();
    });
    titleBar.querySelector(".xp-ctrl-close").addEventListener("click", function (e) {
      e.stopPropagation();
      closeWindow(id);
    });
    winEl.addEventListener("pointerdown", function () {
      if (activeWinId !== id) focusWindow(id);
    });

    // Dragging (mouse + touch)
    var dragging = false, startX = 0, startY = 0, origL = 0, origT = 0;
    titleBar.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".xp-window-controls") || winObj.maximized) return;
      dragging = true;
      try { titleBar.setPointerCapture(e.pointerId); } catch (err) {}
      startX = e.clientX;
      startY = e.clientY;
      origL = parseFloat(winEl.style.left) || 0;
      origT = parseFloat(winEl.style.top) || 0;
      focusWindow(id);
    });
    titleBar.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var nx = origL + (e.clientX - startX);
      var ny = origT + (e.clientY - startY);
      nx = Math.max(-w + 80, Math.min(window.innerWidth - 60, nx));
      ny = Math.max(0, Math.min(window.innerHeight - 68, ny));
      winEl.style.left = nx + "px";
      winEl.style.top = ny + "px";
    });
    function endDrag() { dragging = false; }
    titleBar.addEventListener("pointerup", endDrag);
    titleBar.addEventListener("pointercancel", endDrag);

    focusWindow(id);

    // Mount app safely
    try {
      var cleanup = app.render(bodyEl, args);
      if (typeof cleanup === "function") winObj.cleanup = cleanup;
    } catch (err) {
      bodyEl.innerHTML = "";
      var errBox = document.createElement("div");
      errBox.className = "app-error-box";
      errBox.textContent = "Could not open " + app.name + ": " + (err && err.message ? err.message : String(err)) + " (Try hard-refreshing with Ctrl+Shift+R!)";
      bodyEl.appendChild(errBox);
    }
  }

  function focusWindow(id) {
    var target = windows.find(function (w) { return w.id === id; });
    if (activeWinId === id && target && !target.minimized) return;
    activeWinId = id;
    windows.forEach(function (w) {
      var isActive = w.id === id && !w.minimized;
      w.el.classList.toggle("inactive", !isActive);
      if (w.id === id) {
        w.el.style.zIndex = String(++zCounter);
      }
    });
    renderTaskbar();
  }

  function closeWindow(id) {
    var idx = windows.findIndex(function (w) { return w.id === id; });
    if (idx === -1) return;
    var winObj = windows[idx];
    if (winObj.cleanup) {
      try { winObj.cleanup(); } catch (e) {}
    }
    winObj.el.remove();
    windows.splice(idx, 1);
    if (activeWinId === id) {
      activeWinId = windows.length ? windows[windows.length - 1].id : null;
      if (activeWinId) focusWindow(activeWinId);
    }
    window.Ultima.Sound.close();
    renderTaskbar();
  }

  function renderTaskbar() {
    var tabsEl = document.getElementById("taskbar-tabs");
    if (!tabsEl) return;
    tabsEl.innerHTML = "";
    windows.forEach(function (w) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "taskbar-tab" + (w.id === activeWinId && !w.minimized ? " active" : "");
      b.innerHTML = w.iconSvg + " <span>" + w.title + "</span>";
      b.addEventListener("click", function () {
        if (w.minimized) {
          w.minimized = false;
          w.el.classList.remove("minimized");
          focusWindow(w.id);
        } else if (activeWinId === w.id) {
          w.minimized = true;
          w.el.classList.add("minimized");
          activeWinId = null;
          renderTaskbar();
        } else {
          focusWindow(w.id);
        }
        window.Ultima.Sound.click();
      });
      tabsEl.appendChild(b);
    });
  }

  function openDsiModal(app, args) {
    closeDsiModal(true);
    var modal = document.getElementById("dsi-app-modal");
    var body = document.getElementById("dsi-modal-body");
    var title = document.getElementById("dsi-modal-title");
    var icon = document.getElementById("dsi-modal-icon");
    if (!modal || !body) return;
    title.textContent = app.name;
    icon.innerHTML = app.iconSvg;
    body.innerHTML = "";
    try {
      var cleanup = app.render(body, args);
      if (typeof cleanup === "function") dsiModalCleanup = cleanup;
    } catch (err) {
      body.innerHTML = "";
      var errBox = document.createElement("div");
      errBox.className = "app-error-box";
      errBox.textContent = "Could not open " + app.name + ": " + (err && err.message ? err.message : String(err)) + " (Try refreshing the page!)";
      body.appendChild(errBox);
    }
    modal.classList.remove("hidden");
  }

  function closeDsiModal(silent) {
    var modal = document.getElementById("dsi-app-modal");
    var body = document.getElementById("dsi-modal-body");
    if (dsiModalCleanup) {
      try { dsiModalCleanup(); } catch (e) {}
      dsiModalCleanup = null;
    }
    if (body) body.innerHTML = "";
    if (modal) modal.classList.add("hidden");
    if (!silent) window.Ultima.Sound.close();
  }

  /* =====================================================================
     STANDBY POWER & BOOT SCREEN CONTROL
     ===================================================================== */
  var warmupTimer = null;

  function clearWarmup() {
    if (warmupTimer) {
      clearTimeout(warmupTimer);
      warmupTimer = null;
    }
  }

  function showPowerScreen(playOffSound) {
    clearWarmup();
    window.Ultima.Logo.stopBootSequence();
    closeStartMenu();
    closeDsiModal(true);
    var bootScreen = document.getElementById("boot-screen");
    if (bootScreen) {
      bootScreen.classList.remove("hidden", "boot-fade-out");
      bootScreen.classList.add("is-standby");
    }
    applySoundUI();
    if (playOffSound && window.Ultima.Sound) {
      window.Ultima.Sound.powerOff();
    }
  }

  function powerOnAndBoot() {
    var bootScreen = document.getElementById("boot-screen");
    if (!bootScreen || !bootScreen.classList.contains("is-standby") || warmupTimer) return;
    window.Ultima.Sound.unlock();
    if (window.Ultima.Sound.powerOn) window.Ultima.Sound.powerOn();
    bootScreen.classList.remove("hidden", "boot-fade-out", "is-standby");
    var stage = document.getElementById("boot-logo-stage");
    if (stage) stage.innerHTML = "";
    warmupTimer = setTimeout(function () {
      warmupTimer = null;
      startBoot();
    }, 260);
  }

  function startBoot() {
    clearWarmup();
    var bootScreen = document.getElementById("boot-screen");
    var stage = document.getElementById("boot-logo-stage");
    if (!bootScreen || !stage) return;

    bootScreen.classList.remove("hidden", "boot-fade-out", "is-standby");
    window.Ultima.Logo.runBootSequence(stage, settings.bootConfig, function () {
      finishBoot();
    });
  }

  function finishBoot() {
    clearWarmup();
    window.Ultima.Logo.stopBootSequence();
    var bootScreen = document.getElementById("boot-screen");
    if (bootScreen && !bootScreen.classList.contains("boot-fade-out")) {
      bootScreen.classList.add("boot-fade-out");
      setTimeout(function () {
        bootScreen.classList.add("hidden");
      }, 560);
    }
    if (!welcomeOpened && getMode() === "xp" && windows.length === 0) {
      welcomeOpened = true;
      var docs = window.Ultima.FS.list("Documents");
      var welcome = docs.find(function (f) { return f.name.indexOf("Welcome") === 0; });
      if (welcome) openApp("notes", { fileId: welcome.id });
    }
  }

  /* =====================================================================
     INIT & EVENT WIRING
     ===================================================================== */
  function init() {
    applyTheme();
    applyWallpaper();
    applyMode();
    applySoundUI();
    if (window.Ultima.Cursor && typeof window.Ultima.Cursor.init === "function") {
      window.Ultima.Cursor.init();
    }
    applyDriveBadgeUI();
    window.addEventListener("ultima:drive-change", applyDriveBadgeUI);
    buildDesktopAndMenus();
    updateClock();
    setInterval(updateClock, 15000);

    // Unlock Web Audio on first user interaction
    document.addEventListener("pointerdown", function unlockOnce() {
      window.Ultima.Sound.unlock();
      document.removeEventListener("pointerdown", unlockOnce);
    });

    // Standby & Boot buttons
    var powerBtn = document.getElementById("power-on-btn");
    if (powerBtn) powerBtn.addEventListener("click", powerOnAndBoot);
    var standbySoundBtn = document.getElementById("standby-sound-toggle");
    if (standbySoundBtn) standbySoundBtn.addEventListener("click", function () {
      window.Ultima.Sound.unlock();
      settings.soundEnabled = !settings.soundEnabled;
      saveSettings();
      applySoundUI();
      if (settings.soundEnabled) window.Ultima.Sound.click();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var bootScreen = document.getElementById("boot-screen");
      if (bootScreen && !bootScreen.classList.contains("hidden") && bootScreen.classList.contains("is-standby")) {
        if (e.target && e.target.id === "standby-sound-toggle") return;
        e.preventDefault();
        powerOnAndBoot();
      }
    });

    var skipBtn = document.getElementById("boot-skip-btn");
    if (skipBtn) skipBtn.addEventListener("click", finishBoot);
    var chimeBtn = document.getElementById("boot-chime-btn");
    if (chimeBtn) chimeBtn.addEventListener("click", function () {
      window.Ultima.Sound.unlock();
      settings.soundEnabled = !settings.soundEnabled;
      saveSettings();
      applySoundUI();
      if (settings.soundEnabled) window.Ultima.Sound.click();
    });

    // Start menu & Taskbar
    var startBtn = document.getElementById("start-btn");
    if (startBtn) startBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      toggleStartMenu();
    });
    var startSearch = document.getElementById("start-search-input");
    if (startSearch) {
      startSearch.addEventListener("input", function () {
        renderStartMenuList(startSearch.value);
      });
      startSearch.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          var first = document.querySelector("#start-apps-list .start-result-btn");
          if (first) {
            e.preventDefault();
            first.click();
          }
        }
      });
    }
    document.addEventListener("click", function (e) {
      var menu = document.getElementById("start-menu");
      if (menu && !menu.classList.contains("hidden") && !e.target.closest("#start-menu") && !e.target.closest("#start-btn")) {
        closeStartMenu();
      }
      if (!e.target.closest(".desktop-icon")) {
        document.querySelectorAll(".desktop-icon").forEach(function (el) { el.classList.remove("selected"); });
      }
    });

    document.querySelectorAll(".start-place").forEach(function (btn) {
      var folder = btn.getAttribute("data-folder");
      if (folder) {
        btn.addEventListener("click", function () {
          closeStartMenu();
          openApp("explorer", { folder: folder });
        });
      }
    });

    var startAll = document.getElementById("start-all-explorer");
    if (startAll) startAll.addEventListener("click", function () { closeStartMenu(); openApp("explorer"); });
    var startSet = document.getElementById("start-open-settings");
    if (startSet) startSet.addEventListener("click", function () { closeStartMenu(); openApp("settings"); });
    var startDsi = document.getElementById("start-switch-dsi");
    if (startDsi) startDsi.addEventListener("click", function () { setMode("dsi"); });
    var startReplay = document.getElementById("start-replay-boot");
    if (startReplay) startReplay.addEventListener("click", function () { closeStartMenu(); startBoot(); });
    var startClose = document.getElementById("start-close-btn");
    if (startClose) startClose.addEventListener("click", function () { showPowerScreen(true); });

    // Tray buttons
    var traySandbox = document.getElementById("tray-sandbox");
    if (traySandbox) traySandbox.addEventListener("click", function () {
      openApp("settings", { tab: "drive" });
    });
    var dsiDriveBtn = document.getElementById("dsi-drive-btn");
    if (dsiDriveBtn) dsiDriveBtn.addEventListener("click", function () {
      openApp("settings", { tab: "drive" });
    });
    var trayMode = document.getElementById("tray-mode-toggle");
    if (trayMode) trayMode.addEventListener("click", function () {
      setMode(getMode() === "xp" ? "dsi" : "xp");
    });
    var traySound = document.getElementById("tray-sound-toggle");
    if (traySound) traySound.addEventListener("click", toggleSound);

    // DSi controls
    var dsiSound = document.getElementById("dsi-sound-toggle");
    if (dsiSound) dsiSound.addEventListener("click", toggleSound);
    var dsiMode = document.getElementById("dsi-mode-toggle");
    if (dsiMode) dsiMode.addEventListener("click", function () { setMode("xp"); });
    var dsiModalXp = document.getElementById("dsi-modal-xp-btn");
    if (dsiModalXp) dsiModalXp.addEventListener("click", function () { closeDsiModal(true); setMode("xp"); });
    var dsiHome = document.getElementById("dsi-home-btn");
    if (dsiHome) dsiHome.addEventListener("click", function () { closeDsiModal(false); });
    var dsiOpenSel = document.getElementById("dsi-open-selected-btn");
    if (dsiOpenSel) dsiOpenSel.addEventListener("click", function () {
      if (dsiSelectedAppId) openApp(dsiSelectedAppId);
    });
    var dsiBoot = document.getElementById("dsi-boot-btn");
    if (dsiBoot) dsiBoot.addEventListener("click", function () { showPowerScreen(true); });
    var dsiSet = document.getElementById("dsi-settings-btn");
    if (dsiSet) dsiSet.addEventListener("click", function () { openApp("settings"); });

    window.addEventListener("resize", function () {
      if (!settings.modeOverride) applyMode();
      clampAllDesktopIcons();
    });

    // Restore any active Google Drive session silently so you stay signed in!
    if (window.Ultima.Drive && typeof window.Ultima.Drive.restoreSession === "function") {
      window.Ultima.Drive.restoreSession();
    }

    // Start on the standby Power Button screen so Web Audio unlocks before boot!
    showPowerScreen(false);
  }

  function setTheme(themeId) {
    settings.theme = themeId;
    saveSettings();
    applyTheme();
  }

  function setWallpaper(wpId) {
    settings.wallpaper = wpId;
    settings.customWallpaper = null;
    saveSettings();
    applyWallpaper();
  }

  function setCustomWallpaper(dataUrl) {
    settings.customWallpaper = dataUrl;
    saveSettings();
    applyWallpaper();
  }

  function setMode(mode) {
    if (mode === "xp") closeDsiModal(true);
    settings.modeOverride = mode;
    saveSettings();
    applyMode();
    window.Ultima.Sound.click();
    toast(mode === "dsi" ? "Switched to Mobile Mode!" : "Switched to Desktop Mode!");
  }

  function toggleSound() {
    settings.soundEnabled = !settings.soundEnabled;
    saveSettings();
    applySoundUI();
    if (settings.soundEnabled) window.Ultima.Sound.click();
  }

  function saveBootConfig(bc) {
    settings.bootConfig = {
      waveStepMs: Number(bc.waveStepMs) || 105,
      cycles: Number(bc.cycles) || 2,
      sunburstHoldMs: Number(bc.sunburstHoldMs) || 950
    };
    saveSettings();
  }

  window.Ultima.OS = {
    openApp: openApp,
    getSettings: function () { return settings; },
    getMode: getMode,
    setTheme: setTheme,
    setWallpaper: setWallpaper,
    setCustomWallpaper: setCustomWallpaper,
    setMode: setMode,
    toggleSound: toggleSound,
    saveBootConfig: saveBootConfig,
    replayBoot: startBoot,
    powerOff: function () { showPowerScreen(true); },
    resetDesktopLayout: resetDesktopLayout,
    toast: toast
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
