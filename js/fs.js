/* =========================================================================
   UltimaOS Filesystem (Dual Backend: Local Browser + Google Drive Sandbox)
   Mirrors the UltimaOS/ folder layout:
   Desktop / Documents / Pictures / Music / Projects / Recycle Bin
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var STORAGE_KEY = "ultimaos_fs_v1";
  var FOLDERS_KEY = "ultimaos_folders_v1";
  var DEFAULT_FOLDERS = ["Desktop", "Documents", "Pictures", "Music", "Projects", "Recycle Bin"];
  var customLocalFolders = loadLocalFolders();

  function loadLocalFolders() {
    try {
      var raw = localStorage.getItem(FOLDERS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(function (s) {
            return typeof s === "string" && s.trim() && s.toLowerCase() !== "recycle bin";
          });
        }
      }
    } catch (e) { }
    return [];
  }

  function saveLocalFolders() {
    try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(customLocalFolders)); } catch (e) { }
  }

  function insertFolderPath(list, pathStr) {
    if (list.some(function (f) { return f.toLowerCase() === pathStr.toLowerCase(); })) return;
    var slashIdx = pathStr.lastIndexOf("/");
    if (slashIdx !== -1) {
      var parentPath = pathStr.slice(0, slashIdx);
      var parentIdx = list.findIndex(function (f) { return f.toLowerCase() === parentPath.toLowerCase(); });
      if (parentIdx !== -1) {
        var prefix = list[parentIdx].toLowerCase() + "/";
        var insertAt = parentIdx + 1;
        while (insertAt < list.length && list[insertAt].toLowerCase().indexOf(prefix) === 0) {
          insertAt++;
        }
        list.splice(insertAt, 0, pathStr);
        return;
      }
    }
    var binIdx = list.indexOf("Recycle Bin");
    if (binIdx !== -1) list.splice(binIdx, 0, pathStr);
    else list.push(pathStr);
  }

  function getFolders() {
    if (isDriveMode() && window.Ultima.Drive.getFolders) {
      return window.Ultima.Drive.getFolders();
    }
    var list = DEFAULT_FOLDERS.slice();
    var sortedCustom = customLocalFolders.slice().sort(function (a, b) {
      var da = a.split("/").length;
      var db = b.split("/").length;
      return da !== db ? da - db : a.localeCompare(b);
    });
    sortedCustom.forEach(function (cf) {
      insertFolderPath(list, cf);
    });
    return list;
  }

  function getChildFolders(parentPath) {
    var all = getFolders();
    var p = String(parentPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (!p) {
      return all.filter(function (f) { return f.indexOf("/") === -1; });
    }
    var prefix = p.toLowerCase() + "/";
    return all.filter(function (f) {
      if (f.toLowerCase().indexOf(prefix) !== 0) return false;
      var rest = f.slice(prefix.length);
      return rest.length > 0 && rest.indexOf("/") === -1;
    }).sort(function (a, b) { return a.localeCompare(b); });
  }

  function sanitizeFolderName(raw, parentPath) {
    var clean = String(raw || "").trim();
    if (!clean) return { error: "Please enter a folder name." };
    if (/[\\\/]/.test(clean) || clean === "." || clean === "..") {
      return { error: "Folder name cannot contain slashes or '..'." };
    }
    if (clean.toLowerCase() === "recycle bin") {
      return { error: "'Recycle Bin' is reserved." };
    }
    if (clean.length > 48) return { error: "Folder name is too long (max 48 characters)." };
    var pPath = String(parentPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (pPath && (pPath.toLowerCase() === "recycle bin" || pPath.toLowerCase().indexOf("recycle bin/") === 0)) {
      return { error: "Cannot create folders inside Recycle Bin." };
    }
    var fullPath = pPath ? (pPath + "/" + clean) : clean;
    var existing = getFolders();
    if (existing.some(function (f) { return f.toLowerCase() === fullPath.toLowerCase(); })) {
      return { error: "A folder named '" + fullPath + "' already exists." };
    }
    return { name: clean, parentPath: pPath, fullPath: fullPath };
  }

  function createFolderAsync(rawName, parentPath) {
    var check = sanitizeFolderName(rawName, parentPath);
    if (check.error) return Promise.reject(new Error(check.error));
    if (isDriveMode() && window.Ultima.Drive.createSubfolder) {
      return window.Ultima.Drive.createSubfolder(check.name, check.parentPath).then(function (created) {
        emitChange();
        return created;
      });
    }
    customLocalFolders.push(check.fullPath);
    saveLocalFolders();
    emitChange();
    return Promise.resolve(check.fullPath);
  }

  function moveFileAsync(id, destFolder) {
    var item = files.find(function (f) { return f.id === id; });
    if (!item) return Promise.reject(new Error("File not found."));
    var validFolders = getFolders();
    if (validFolders.indexOf(destFolder) === -1 || destFolder === "Recycle Bin") {
      return Promise.reject(new Error("Invalid destination folder."));
    }
    if (item.folder === destFolder) return Promise.resolve(item);
    if (!isDriveMode()) {
      item.folder = destFolder;
      delete item.originalFolder;
      item.updatedAt = Date.now();
      persistLocal();
      return Promise.resolve(item);
    }
    if (!item.driveId) return Promise.reject(new Error("Missing Drive file ID."));
    return window.Ultima.Drive.moveFile(item.driveId, item.folder, destFolder, {
      ultimaType: item.type || "text",
      originalFolder: ""
    }).then(function () {
      item.folder = destFolder;
      delete item.originalFolder;
      item.updatedAt = Date.now();
      emitChange();
      return item;
    });
  }

  function renameFileAsync(id, newName) {
    var item = files.find(function (f) { return f.id === id; });
    if (!item) return Promise.reject(new Error("File not found."));
    if (item.folder === "Recycle Bin") {
      return Promise.reject(new Error("Restore this file from Recycle Bin before renaming it."));
    }
    var clean = String(newName || "").trim();
    if (!clean) return Promise.reject(new Error("Please enter a file name."));
    if (/[\\\/]/.test(clean)) return Promise.reject(new Error("File name cannot contain slashes."));
    if (clean.length > 120) return Promise.reject(new Error("File name is too long (max 120 characters)."));
    if (item.name === clean) return Promise.resolve(item);
    var dup = files.some(function (f) {
      return f.id !== id && f.folder === item.folder && String(f.name || "").toLowerCase() === clean.toLowerCase();
    });
    if (dup) return Promise.reject(new Error("A file named '" + clean + "' already exists in " + item.folder + "/."));
    if (!isDriveMode()) {
      item.name = clean;
      item.updatedAt = Date.now();
      persistLocal();
      return Promise.resolve(item);
    }
    if (!item.driveId) return Promise.reject(new Error("Missing Drive file ID."));
    return window.Ultima.Drive.renameFile(item.driveId, clean).then(function (saved) {
      item.name = (saved && saved.name) || clean;
      item.updatedAt = saved && saved.modifiedTime ? Date.parse(saved.modifiedTime) : Date.now();
      emitChange();
      return item;
    });
  }

  function isDefaultFolder(pathStr) {
    var low = String(pathStr || "").trim().toLowerCase();
    return DEFAULT_FOLDERS.some(function (f) { return f.toLowerCase() === low; });
  }

  function remapFilesSubtree(oldPath, newPath) {
    var prefix = oldPath + "/";
    files.forEach(function (f) {
      if (f.folder === oldPath) {
        f.folder = newPath;
        f.updatedAt = Date.now();
      } else if (f.folder && f.folder.indexOf(prefix) === 0) {
        f.folder = newPath + f.folder.slice(oldPath.length);
        f.updatedAt = Date.now();
      }
    });
  }

  function remapLocalFoldersSubtree(oldPath, newPath) {
    var prefix = oldPath + "/";
    customLocalFolders = customLocalFolders.map(function (cf) {
      if (cf === oldPath) return newPath;
      if (cf.indexOf(prefix) === 0) return newPath + cf.slice(oldPath.length);
      return cf;
    });
  }

  function renameFolderAsync(folderPath, newLeafName) {
    var pathStr = String(folderPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (!pathStr || getFolders().indexOf(pathStr) === -1) {
      return Promise.reject(new Error("Folder not found."));
    }
    if (isDefaultFolder(pathStr)) {
      return Promise.reject(new Error("Default system folders cannot be renamed."));
    }
    var slashIdx = pathStr.lastIndexOf("/");
    var parentPath = slashIdx !== -1 ? pathStr.slice(0, slashIdx) : "";
    var oldLeaf = slashIdx !== -1 ? pathStr.slice(slashIdx + 1) : pathStr;
    var trimmed = String(newLeafName || "").trim();
    if (trimmed === oldLeaf) return Promise.resolve(pathStr);
    var check = sanitizeFolderName(trimmed, parentPath);
    if (check.error) return Promise.reject(new Error(check.error));
    if (!isDriveMode()) {
      remapLocalFoldersSubtree(pathStr, check.fullPath);
      remapFilesSubtree(pathStr, check.fullPath);
      saveLocalFolders();
      persistLocal();
      return Promise.resolve(check.fullPath);
    }
    return window.Ultima.Drive.renameFolder(pathStr, check.name).then(function (newPath) {
      remapFilesSubtree(pathStr, newPath);
      emitChange();
      return newPath;
    });
  }

  function moveFolderAsync(folderPath, destParentPath) {
    var pathStr = String(folderPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (!pathStr || getFolders().indexOf(pathStr) === -1) {
      return Promise.reject(new Error("Folder not found."));
    }
    if (isDefaultFolder(pathStr)) {
      return Promise.reject(new Error("Default system folders cannot be moved."));
    }
    var dest = String(destParentPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (dest && (dest.toLowerCase() === "recycle bin" || dest.toLowerCase().indexOf("recycle bin/") === 0)) {
      return Promise.reject(new Error("Use Move to Bin to remove folders."));
    }
    if (dest === pathStr || (dest && dest.indexOf(pathStr + "/") === 0)) {
      return Promise.reject(new Error("Cannot move a folder into itself!"));
    }
    if (dest && getFolders().indexOf(dest) === -1) {
      return Promise.reject(new Error("Destination folder not found."));
    }
    var slashIdx = pathStr.lastIndexOf("/");
    var leaf = slashIdx !== -1 ? pathStr.slice(slashIdx + 1) : pathStr;
    var newPath = dest ? (dest + "/" + leaf) : leaf;
    if (newPath === pathStr) return Promise.resolve(pathStr);
    if (getFolders().some(function (f) { return f.toLowerCase() === newPath.toLowerCase(); })) {
      return Promise.reject(new Error("A folder named '" + newPath + "' already exists."));
    }
    if (!isDriveMode()) {
      remapLocalFoldersSubtree(pathStr, newPath);
      remapFilesSubtree(pathStr, newPath);
      saveLocalFolders();
      persistLocal();
      return Promise.resolve(newPath);
    }
    return window.Ultima.Drive.moveFolder(pathStr, dest).then(function (movedPath) {
      remapFilesSubtree(pathStr, movedPath);
      emitChange();
      return movedPath;
    });
  }

  function deleteFolderAsync(folderPath) {
    var pathStr = String(folderPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (!pathStr || getFolders().indexOf(pathStr) === -1) {
      return Promise.reject(new Error("Folder not found."));
    }
    if (isDefaultFolder(pathStr)) {
      return Promise.reject(new Error("Default system folders cannot be deleted."));
    }
    var prefix = pathStr + "/";
    var affected = files.filter(function (f) {
      return f.folder === pathStr || (f.folder && f.folder.indexOf(prefix) === 0);
    });
    var topSeg = pathStr.split("/")[0];
    var restoreFallback = (topSeg !== pathStr && DEFAULT_FOLDERS.indexOf(topSeg) !== -1 && topSeg !== "Recycle Bin")
      ? topSeg
      : "Documents";

    if (!isDriveMode()) {
      affected.forEach(function (f) {
        f.originalFolder = restoreFallback;
        f.folder = "Recycle Bin";
        f.updatedAt = Date.now();
      });
      customLocalFolders = customLocalFolders.filter(function (cf) {
        return cf !== pathStr && cf.indexOf(prefix) !== 0;
      });
      saveLocalFolders();
      persistLocal();
      return Promise.resolve({ movedFiles: affected.length });
    }

    var chain = Promise.resolve();
    affected.forEach(function (f) {
      if (!f.driveId) return;
      chain = chain.then(function () {
        var origFolder = f.folder;
        return window.Ultima.Drive.moveFile(f.driveId, origFolder, "Recycle Bin", {
          ultimaType: f.type || "text",
          originalFolder: restoreFallback
        }).then(function () {
          f.originalFolder = restoreFallback;
          f.folder = "Recycle Bin";
          f.updatedAt = Date.now();
        });
      });
    });
    return chain.then(function () {
      return window.Ultima.Drive.trashFolder(pathStr);
    }).then(function () {
      emitChange();
      return { movedFiles: affected.length };
    });
  }

  function uid() {
    return "f_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function isDriveMode() {
    return !!(window.Ultima.Drive && window.Ultima.Drive.isConnected());
  }

  function makeSunflowerPng() {
    var c = document.createElement("canvas");
    c.width = 240;
    c.height = 180;
    var g = c.getContext("2d");
    var bg = g.createLinearGradient(0, 0, 0, 180);
    bg.addColorStop(0, "#fff5cf");
    bg.addColorStop(1, "#ffd263");
    g.fillStyle = bg;
    g.fillRect(0, 0, 240, 180);

    var cx = 120, cy = 88, R = 60, deg = Math.PI / 180;
    var order = [0, 3, 6, 1, 4, 7, 2, 5];
    g.beginPath();
    order.forEach(function (k, idx) {
      var rad = (-112.5 + k * 45) * deg;
      var x = cx + R * Math.cos(rad);
      var y = cy + R * Math.sin(rad);
      if (idx === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.closePath();
    g.fillStyle = "#f7c948";
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = "#2d1b0b";
    g.stroke();

    var rOct = R * Math.tan(22.5 * deg);
    g.beginPath();
    for (var k = 0; k < 8; k++) {
      var r = (-112.5 + k * 45) * deg;
      var ox = cx + rOct * Math.cos(r);
      var oy = cy + rOct * Math.sin(r);
      if (k === 0) g.moveTo(ox, oy); else g.lineTo(ox, oy);
    }
    g.closePath();
    g.fillStyle = "#5c3818";
    g.fill();
    g.stroke();

    g.fillStyle = "#2d1b0b";
    g.font = "bold 14px Tahoma, sans-serif";
    g.textAlign = "center";
    g.fillText("UltimaOS Sunflower Emblem", 120, 168);
    return c.toDataURL("image/png");
  }

  function makeSunnyDayPng() {
    var c = document.createElement("canvas");
    c.width = 240;
    c.height = 180;
    var g = c.getContext("2d");
    var sky = g.createLinearGradient(0, 0, 0, 125);
    sky.addColorStop(0, "#3b95f0");
    sky.addColorStop(1, "#bfe6ff");
    g.fillStyle = sky;
    g.fillRect(0, 0, 240, 180);

    g.fillStyle = "#ffe066";
    g.beginPath();
    g.arc(190, 40, 22, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = "#ffffff";
    [
      [52, 46, 16], [68, 40, 20], [86, 46, 15],
      [130, 58, 12], [144, 54, 15], [156, 58, 12]
    ].forEach(function (cl) {
      g.beginPath();
      g.arc(cl[0], cl[1], cl[2], 0, Math.PI * 2);
      g.fill();
    });

    g.fillStyle = "#62b83a";
    g.beginPath();
    g.ellipse(70, 168, 130, 56, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#4c992b";
    g.beginPath();
    g.ellipse(190, 175, 130, 54, 0, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = "#2d6b18";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(96, 148);
    g.lineTo(96, 114);
    g.stroke();
    g.fillStyle = "#f7c948";
    for (var i = 0; i < 8; i++) {
      var a = (i * Math.PI) / 4;
      g.beginPath();
      g.arc(96 + Math.cos(a) * 10, 110 + Math.sin(a) * 10, 5.5, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#5c3818";
    g.beginPath();
    g.arc(96, 110, 6.5, 0, Math.PI * 2);
    g.fill();

    return c.toDataURL("image/png");
  }

  var WELCOME_TEXT =
    "Welcome to UltimaOS!\n" +
    "This was coded with AI, but there's no AI in the site itself. If I can get the courage, I'll probably upload the source code to GitHub so anybody can download and customize it.\n\n" +
    "This is a goofball project I'm asking Google Antigravity to help me code. It's intended to allow me to have \"my workspace\" be the same between different devices.\n\n" +
    "You can see some default items that Antigravity generated, but how my files are saved is like... if you click Start>Settings & Boot Lab, then click the Google Drive tab, I have an OAuth thing. This lets me save files to my Google Drive, but. I don't really have any immediate plans to make the OAuth thing public, so. If you understand how OAuth works, feel free to use that feature, otherwise just treat this as a goofy lil fake OS you can poke at. It should save stuff in your browser cache or something I think? But if you switch to a different device, the files you made on a previous device won't show up, just the default ones.\n\n" +
    "Uhhhh anyway, there's a Desktop/Mobile toggle so you can see what it looks like on other devices.\n";

  function makeWallpaperPng(kind) {
    var c = document.createElement("canvas");
    c.width = 640;
    c.height = 400;
    var g = c.getContext("2d");

    if (kind === "sunny-meadow") {
      var sky = g.createLinearGradient(0, 0, 0, 400);
      sky.addColorStop(0, "#2b83e3");
      sky.addColorStop(0.52, "#6cb8f7");
      sky.addColorStop(0.72, "#bfe6ff");
      sky.addColorStop(1, "#469424");
      g.fillStyle = sky;
      g.fillRect(0, 0, 640, 400);

      var sun = g.createRadialGradient(524, 80, 12, 524, 80, 180);
      sun.addColorStop(0, "rgba(255, 240, 150, 0.96)");
      sun.addColorStop(0.32, "rgba(255, 206, 68, 0.55)");
      sun.addColorStop(1, "rgba(255, 206, 68, 0)");
      g.fillStyle = sun;
      g.fillRect(0, 0, 640, 400);

      g.fillStyle = "rgba(255,255,255,0.78)";
      [[150, 96, 68, 22], [190, 86, 46, 24], [398, 66, 62, 18], [430, 58, 38, 18]].forEach(function (cl) {
        g.beginPath(); g.ellipse(cl[0], cl[1], cl[2], cl[3], 0, 0, Math.PI * 2); g.fill();
      });

      var h1 = g.createLinearGradient(0, 260, 0, 400);
      h1.addColorStop(0, "#75c643"); h1.addColorStop(1, "#4ea128");
      g.fillStyle = h1;
      g.beginPath(); g.ellipse(150, 412, 340, 132, 0, 0, Math.PI * 2); g.fill();

      var h2 = g.createLinearGradient(0, 248, 0, 400);
      h2.addColorStop(0, "#88d34f"); h2.addColorStop(1, "#58ad2e");
      g.fillStyle = h2;
      g.beginPath(); g.ellipse(500, 424, 360, 148, 0, 0, Math.PI * 2); g.fill();
    } else if (kind === "sunflower-grid") {
      g.fillStyle = "#fff6dc";
      g.fillRect(0, 0, 640, 400);

      var g1 = g.createRadialGradient(115, 88, 10, 115, 88, 210);
      g1.addColorStop(0, "rgba(247, 201, 72, 0.36)"); g1.addColorStop(1, "rgba(247, 201, 72, 0)");
      g.fillStyle = g1; g.fillRect(0, 0, 640, 400);

      var g2 = g.createRadialGradient(550, 296, 10, 550, 296, 220);
      g2.addColorStop(0, "rgba(242, 165, 22, 0.28)"); g2.addColorStop(1, "rgba(242, 165, 22, 0)");
      g.fillStyle = g2; g.fillRect(0, 0, 640, 400);

      g.strokeStyle = "rgba(212, 162, 56, 0.25)";
      g.lineWidth = 1;
      for (var x = 0; x <= 640; x += 32) {
        g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 400); g.stroke();
      }
      for (var y = 0; y <= 400; y += 32) {
        g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(640, y + 0.5); g.stroke();
      }
    } else if (kind === "pixel-clouds") {
      var pSky = g.createLinearGradient(0, 0, 0, 400);
      pSky.addColorStop(0, "#5eaef6"); pSky.addColorStop(0.62, "#9cd4ff"); pSky.addColorStop(1, "#ffe9b3");
      g.fillStyle = pSky; g.fillRect(0, 0, 640, 400);

      var psun = g.createRadialGradient(294, 72, 14, 294, 72, 110);
      psun.addColorStop(0, "rgba(255, 232, 128, 0.96)"); psun.addColorStop(1, "rgba(255, 232, 128, 0)");
      g.fillStyle = psun; g.fillRect(0, 0, 640, 400);

      g.fillStyle = "#ffffff";
      [
        [102, 96, 28], [128, 84, 36], [160, 96, 26],
        [448, 120, 24], [474, 108, 32], [500, 120, 22]
      ].forEach(function (cl) {
        g.beginPath(); g.arc(cl[0], cl[1], cl[2], 0, Math.PI * 2); g.fill();
      });
    } else {
      var dSky = g.createLinearGradient(0, 0, 0, 400);
      dSky.addColorStop(0, "#1b224f"); dSky.addColorStop(0.44, "#3a3269");
      dSky.addColorStop(0.74, "#824d6f"); dSky.addColorStop(1, "#e8a45c");
      g.fillStyle = dSky; g.fillRect(0, 0, 640, 400);

      var moon = g.createRadialGradient(474, 88, 10, 474, 88, 150);
      moon.addColorStop(0, "rgba(255, 208, 102, 0.48)"); moon.addColorStop(1, "rgba(255, 208, 102, 0)");
      g.fillStyle = moon; g.fillRect(0, 0, 640, 400);

      [
        [128, 80, 2.4, "#ffe894"], [243, 48, 2.0, "#fff5c8"], [410, 96, 2.6, "#ffe894"],
        [525, 64, 1.9, "#ffffff"], [77, 192, 1.8, "#fff5c8"], [499, 184, 2.3, "#ffe080"],
        [320, 152, 1.8, "#fff5c8"], [192, 140, 1.6, "#ffffff"], [585, 130, 2.0, "#ffe894"]
      ].forEach(function (st) {
        g.fillStyle = st[3];
        g.beginPath(); g.arc(st[0], st[1], st[2], 0, Math.PI * 2); g.fill();
      });
    }
    return c.toDataURL("image/png");
  }

  function getDefaultWallpaperEntries() {
    return [
      { name: "Wallpaper_Sunny_Meadow.png", kind: "sunny-meadow" },
      { name: "Wallpaper_Sunflower_Grid.png", kind: "sunflower-grid" },
      { name: "Wallpaper_Pixel_Clouds.png", kind: "pixel-clouds" },
      { name: "Wallpaper_Starry_Dusk.png", kind: "starry-dusk" }
    ];
  }

  function buildSeedFiles() {
    var now = Date.now();
    var seeds = [
      {
        id: uid(),
        folder: "Documents",
        name: "Welcome to UltimaOS.txt",
        type: "text",
        content: WELCOME_TEXT,
        contentLoaded: true,
        updatedAt: now
      },
      {
        id: uid(),
        folder: "Documents",
        name: "App Ideas.txt",
        type: "text",
        content:
          "UltimaOS Dream App Checklist\n" +
          "----------------------------\n" +
          "[x] SunExplorer (Sandboxed file manager + Recycle Bin)\n" +
          "[x] SunNotes (File menu: New / Open / Save / Save As)\n" +
          "[x] SunPaint (Hard Pixel mode + 4-frame Flipnote + GIF export!)\n" +
          "[x] SunView (Photo viewer + Set as Wallpaper)\n" +
          "[x] BoomBox (Media player + chiptune demos)\n" +
          "[x] Resizable XP windows + DSi handheld layout\n" +
          "[x] Google Drive Path B sync (drive.file strict sandbox!)\n\n" +
          "Coming Next (Phase 3):\n" +
          "[ ] SunMovie Maker + video export\n" +
          "[ ] VoxDAW Synth (piano roll + instruments + vocal/phoneme track)\n" +
          "[ ] PolyStudio 3D (baby Blender / MMD-style model & pose studio)\n" +
          "[ ] Custom UltimaOS Emoji Pack!\n",
        contentLoaded: true,
        updatedAt: now
      },
      {
        id: uid(),
        folder: "Pictures",
        name: "Sunflower_Logo.png",
        type: "image",
        content: makeSunflowerPng(),
        contentLoaded: true,
        updatedAt: now
      },
      {
        id: uid(),
        folder: "Pictures",
        name: "Sunny_Day.png",
        type: "image",
        content: makeSunnyDayPng(),
        contentLoaded: true,
        updatedAt: now
      },
      {
        id: uid(),
        folder: "Music",
        name: "Sunny Morning.synth",
        type: "synth",
        content: "sunny-morning",
        contentLoaded: true,
        updatedAt: now
      },
      {
        id: uid(),
        folder: "Music",
        name: "Starlight Meadow.synth",
        type: "synth",
        content: "starlight-meadow",
        contentLoaded: true,
        updatedAt: now
      }
    ];
    getDefaultWallpaperEntries().forEach(function (wp) {
      seeds.push({
        id: uid(),
        folder: "Pictures",
        name: wp.name,
        type: "image",
        content: makeWallpaperPng(wp.kind),
        contentLoaded: true,
        updatedAt: now
      });
    });
    return seeds;
  }

  var files = [];

  function emitChange() {
    window.dispatchEvent(new CustomEvent("ultima:fs-change"));
  }

  function readLocalRaw() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { }
    return null;
  }

  function persistLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
    } catch (err) {
      if (window.Ultima.OS && window.Ultima.OS.toast) {
        window.Ultima.OS.toast("Browser storage full! Connect Google Drive or empty Recycle Bin.");
      }
    }
    emitChange();
  }

  function ensureDefaultWallpapersLocal() {
    var added = 0;
    var now = Date.now();
    getDefaultWallpaperEntries().forEach(function (wp) {
      var exists = files.some(function (f) {
        return f.folder === "Pictures" && f.name.toLowerCase() === wp.name.toLowerCase();
      });
      if (!exists) {
        files.push({
          id: uid(),
          folder: "Pictures",
          name: wp.name,
          type: "image",
          content: makeWallpaperPng(wp.kind),
          contentLoaded: true,
          updatedAt: now
        });
        added++;
      }
    });
    if (added > 0) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(files)); } catch (e) { }
    }
    return added;
  }

  function loadLocal() {
    var existing = readLocalRaw();
    if (existing) {
      files = existing.map(function (f) {
        return Object.assign({ contentLoaded: true }, f);
      });
      ensureDefaultWallpapersLocal();
      return;
    }
    files = buildSeedFiles();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
    } catch (e) { }
  }

  function writeLocal(folder, name, type, content, existingId) {
    var validFolders = getFolders();
    var targetFolder = validFolders.indexOf(folder) !== -1 ? folder : "Documents";
    var cleanName = String(name || "Untitled").trim() || "Untitled";
    if (existingId) {
      var ex = files.find(function (f) { return f.id === existingId; });
      if (ex) {
        ex.name = cleanName;
        ex.folder = targetFolder;
        ex.type = type || ex.type;
        ex.content = content;
        ex.contentLoaded = true;
        ex.updatedAt = Date.now();
        persistLocal();
        return ex;
      }
    }
    var match = files.find(function (f) {
      return f.folder === targetFolder && f.name.toLowerCase() === cleanName.toLowerCase();
    });
    if (match) {
      match.content = content;
      match.type = type || match.type;
      match.contentLoaded = true;
      match.updatedAt = Date.now();
      persistLocal();
      return match;
    }
    var item = {
      id: uid(),
      folder: targetFolder,
      name: cleanName,
      type: type || "text",
      content: content,
      contentLoaded: true,
      updatedAt: Date.now()
    };
    files.push(item);
    persistLocal();
    return item;
  }

  function softDeleteLocal(id) {
    var item = files.find(function (f) { return f.id === id; });
    if (!item) return false;
    if (item.folder === "Recycle Bin") {
      files = files.filter(function (f) { return f.id !== id; });
    } else {
      item.originalFolder = item.folder;
      item.folder = "Recycle Bin";
      item.updatedAt = Date.now();
    }
    persistLocal();
    return true;
  }

  function restoreLocal(id) {
    var item = files.find(function (f) { return f.id === id; });
    if (!item || item.folder !== "Recycle Bin") return false;
    item.folder = item.originalFolder || "Documents";
    delete item.originalFolder;
    item.updatedAt = Date.now();
    persistLocal();
    return true;
  }

  function syncFromDrive() {
    if (!isDriveMode()) return Promise.resolve(files);
    var refreshP = window.Ultima.Drive.refreshFolders
      ? window.Ultima.Drive.refreshFolders().catch(function () { return null; })
      : Promise.resolve();
    return refreshP.then(function () {
      return window.Ultima.Drive.listAllFiles();
    }).then(function (remoteFiles) {
      if (remoteFiles.length === 0) {
        // First time connecting: seed a real Welcome note inside UltimaOS/Documents/
        return window.Ultima.Drive.uploadFile(
          "Documents",
          "Welcome to UltimaOS.txt",
          "text",
          WELCOME_TEXT,
          null
        ).then(function (welcome) {
          files = [welcome];
          emitChange();
          return files;
        });
      }
      // Preserve cached content for unchanged items
      var prevByDriveId = {};
      files.forEach(function (f) {
        if (f.driveId && f.contentLoaded) prevByDriveId[f.driveId] = f;
      });
      files = remoteFiles.map(function (rf) {
        var prev = prevByDriveId[rf.driveId];
        if (prev && prev.updatedAt === rf.updatedAt) {
          rf.content = prev.content;
          rf.contentLoaded = true;
        }
        return rf;
      });
      emitChange();
      return files;
    });
  }

  function readAsync(id) {
    var item = files.find(function (f) { return f.id === id; });
    if (!item) return Promise.resolve(null);
    if (!isDriveMode() || !item.driveId || item.contentLoaded) {
      return Promise.resolve(item);
    }
    return window.Ultima.Drive.downloadContent(item.driveId, item.type).then(function (content) {
      item.content = content;
      item.contentLoaded = true;
      emitChange();
      return item;
    });
  }

  function writeAsync(folder, name, type, content, existingId) {
    var validFolders = getFolders();
    var targetFolder = validFolders.indexOf(folder) !== -1 ? folder : "Documents";
    var cleanName = String(name || "Untitled").trim() || "Untitled";
    if (!isDriveMode()) {
      return Promise.resolve(writeLocal(targetFolder, cleanName, type, content, existingId));
    }

    var existing = existingId
      ? files.find(function (f) { return f.id === existingId; })
      : files.find(function (f) {
        return f.folder === targetFolder && f.name.toLowerCase() === cleanName.toLowerCase();
      });
    var existingDriveId = existing && existing.driveId ? existing.driveId : null;

    return window.Ultima.Drive.uploadFile(targetFolder, cleanName, type || "text", content, existingDriveId)
      .then(function (saved) {
        var idx = files.findIndex(function (f) { return f.driveId === saved.driveId || f.id === saved.id; });
        if (idx !== -1) files[idx] = saved;
        else files.push(saved);
        emitChange();
        return saved;
      });
  }

  function softDeleteAsync(id) {
    if (!isDriveMode()) return Promise.resolve(softDeleteLocal(id));
    var item = files.find(function (f) { return f.id === id; });
    if (!item || !item.driveId) return Promise.resolve(false);
    if (item.folder === "Recycle Bin") {
      return window.Ultima.Drive.trashFile(item.driveId).then(function () {
        files = files.filter(function (f) { return f.id !== id; });
        emitChange();
        return true;
      });
    }
    var orig = item.folder;
    return window.Ultima.Drive.moveFile(item.driveId, orig, "Recycle Bin", {
      ultimaType: item.type || "text",
      originalFolder: orig
    }).then(function () {
      item.originalFolder = orig;
      item.folder = "Recycle Bin";
      item.updatedAt = Date.now();
      emitChange();
      return true;
    });
  }

  function restoreAsync(id) {
    if (!isDriveMode()) return Promise.resolve(restoreLocal(id));
    var item = files.find(function (f) { return f.id === id; });
    if (!item || !item.driveId || item.folder !== "Recycle Bin") return Promise.resolve(false);
    var validFolders = getFolders();
    var dest = item.originalFolder && validFolders.indexOf(item.originalFolder) !== -1 ? item.originalFolder : "Documents";
    return window.Ultima.Drive.moveFile(item.driveId, "Recycle Bin", dest, {
      ultimaType: item.type || "text",
      originalFolder: ""
    }).then(function () {
      item.folder = dest;
      delete item.originalFolder;
      item.updatedAt = Date.now();
      emitChange();
      return true;
    });
  }

  function emptyTrashAsync() {
    if (!isDriveMode()) {
      files = files.filter(function (f) { return f.folder !== "Recycle Bin"; });
      persistLocal();
      return Promise.resolve();
    }
    var trashed = files.filter(function (f) { return f.folder === "Recycle Bin" && f.driveId; });
    return Promise.all(trashed.map(function (f) {
      return window.Ultima.Drive.trashFile(f.driveId);
    })).then(function () {
      files = files.filter(function (f) { return f.folder !== "Recycle Bin"; });
      emitChange();
    });
  }

  function migrateLocalToDrive() {
    if (!isDriveMode()) {
      return Promise.reject(new Error("Connect Google Drive first."));
    }
    var localFolders = loadLocalFolders().slice().sort(function (a, b) {
      return a.split("/").length - b.split("/").length;
    });
    var localList = readLocalRaw() || [];
    var uploaded = 0;
    var skipped = 0;
    var chain = Promise.resolve();
    localFolders.forEach(function (cf) {
      chain = chain.then(function () {
        if (window.Ultima.Drive.createSubfolder) {
          var slashIdx = cf.lastIndexOf("/");
          var pPath = slashIdx !== -1 ? cf.slice(0, slashIdx) : "";
          var leaf = slashIdx !== -1 ? cf.slice(slashIdx + 1) : cf;
          return window.Ultima.Drive.createSubfolder(leaf, pPath).catch(function () { });
        }
      });
    });
    localList.forEach(function (lf) {
      if (lf.folder === "Recycle Bin") { skipped++; return; }
      var exists = files.some(function (rf) {
        return rf.folder === lf.folder && rf.name.toLowerCase() === String(lf.name).toLowerCase();
      });
      if (exists) {
        skipped++;
        return;
      }
      chain = chain.then(function () {
        return writeAsync(lf.folder, lf.name, lf.type, lf.content, null).then(function () {
          uploaded++;
        });
      });
    });
    return chain.then(function () {
      return { uploaded: uploaded, skipped: skipped };
    });
  }

  function saveDefaultWallpapersAsync() {
    var entries = getDefaultWallpaperEntries();
    var added = 0;
    var skipped = 0;
    var chain = Promise.resolve();
    entries.forEach(function (wp) {
      var exists = files.some(function (f) {
        return f.folder === "Pictures" && f.name.toLowerCase() === wp.name.toLowerCase();
      });
      if (exists) {
        skipped++;
        return;
      }
      chain = chain.then(function () {
        return writeAsync("Pictures", wp.name, "image", makeWallpaperPng(wp.kind), null).then(function () {
          added++;
        });
      });
    });
    return chain.then(function () {
      return { added: added, skipped: skipped };
    });
  }

  // Reload local files cleanly whenever Drive disconnects
  window.addEventListener("ultima:drive-change", function () {
    if (!isDriveMode()) {
      loadLocal();
      emitChange();
    }
  });

  loadLocal();

  window.Ultima.FS = {
    FOLDERS: DEFAULT_FOLDERS,
    getFolders: getFolders,
    getChildFolders: getChildFolders,
    isDefaultFolder: isDefaultFolder,
    createFolderAsync: createFolderAsync,
    renameFolderAsync: renameFolderAsync,
    moveFolderAsync: moveFolderAsync,
    deleteFolderAsync: deleteFolderAsync,
    moveFileAsync: moveFileAsync,
    renameFileAsync: renameFileAsync,
    getBackendMode: function () { return isDriveMode() ? "drive" : "local"; },
    list: function (folder) {
      return files
        .filter(function (f) { return !folder || f.folder === folder; })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
    },
    read: function (id) {
      return files.find(function (f) { return f.id === id; }) || null;
    },
    readAsync: readAsync,
    write: function (folder, name, type, content, existingId) {
      if (!isDriveMode()) return writeLocal(folder, name, type, content, existingId);
      writeAsync(folder, name, type, content, existingId).catch(function (err) {
        if (window.Ultima.OS && window.Ultima.OS.toast) window.Ultima.OS.toast(err.message);
      });
      return null;
    },
    writeAsync: writeAsync,
    softDelete: function (id) {
      if (!isDriveMode()) return softDeleteLocal(id);
      softDeleteAsync(id);
      return true;
    },
    softDeleteAsync: softDeleteAsync,
    restore: function (id) {
      if (!isDriveMode()) return restoreLocal(id);
      restoreAsync(id);
      return true;
    },
    restoreAsync: restoreAsync,
    emptyTrash: function () {
      emptyTrashAsync();
    },
    emptyTrashAsync: emptyTrashAsync,
    syncFromDrive: syncFromDrive,
    migrateLocalToDrive: migrateLocalToDrive,
    saveDefaultWallpapersAsync: saveDefaultWallpapersAsync,
    importBrowserFile: function (folder, browserFile, cb) {
      var name = browserFile.name || "Imported File";
      var mime = browserFile.type || "";
      var reader = new FileReader();

      function finish(destFolder, type, data) {
        writeAsync(destFolder, name, type, data, null)
          .then(function (saved) { if (cb) cb(saved); })
          .catch(function (err) {
            if (window.Ultima.OS && window.Ultima.OS.toast) window.Ultima.OS.toast(err.message);
          });
      }

      if (mime.indexOf("image/") === 0 || /\.(png|jpe?g|gif|webp|svg)$/i.test(name)) {
        reader.onload = function () { finish(folder || "Pictures", "image", reader.result); };
        reader.readAsDataURL(browserFile);
      } else if (mime.indexOf("audio/") === 0 || /\.(mp3|wav|ogg|m4a)$/i.test(name)) {
        reader.onload = function () { finish(folder || "Music", "audio", reader.result); };
        reader.readAsDataURL(browserFile);
      } else if (mime.indexOf("video/") === 0 || /\.(mp4|webm|mov)$/i.test(name)) {
        reader.onload = function () { finish(folder || "Music", "video", reader.result); };
        reader.readAsDataURL(browserFile);
      } else {
        reader.onload = function () { finish(folder || "Documents", "text", String(reader.result || "")); };
        reader.readAsText(browserFile);
      }
    },
    resetDemo: function () {
      if (isDriveMode()) {
        if (window.Ultima.OS && window.Ultima.OS.toast) {
          window.Ultima.OS.toast("Reset Demo only affects Local Mode — your Google Drive files stay safe!");
        }
        return;
      }
      files = buildSeedFiles();
      persistLocal();
    },
    count: function () {
      return files.length;
    }
  };
})();
