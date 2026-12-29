/* =========================================================================
   UltimaOS Google Drive Module (Path B: Strict drive.file Sandbox)
   - Only sees/touches files & folders created by UltimaOS itself
   - All files live inside a dedicated UltimaOS/ root folder in Google Drive
   - Never permanently deletes (moves to Recycle Bin, then Drive 30-day Trash)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var SCOPE = "https://www.googleapis.com/auth/drive.file";
  var ROOT_FOLDER_NAME = "UltimaOS";
  var DEFAULT_SUBFOLDERS = ["Desktop", "Documents", "Pictures", "Music", "Projects", "Recycle Bin"];
  var CLIENT_ID_KEY = "ultimaos_drive_client_id_v2";
  var SESSION_KEY = "ultimaos_drive_session_v1";
  var API_BASE = "https://www.googleapis.com/drive/v3";
  var UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";

  var accessToken = null;
  var tokenExpiry = 0;
  var connected = false;
  var userInfo = { email: "", displayName: "" };
  var rootFolderId = null;
  var folderIds = {};
  var folderNames = DEFAULT_SUBFOLDERS.slice();
  var gsiLoadingPromise = null;
  var refreshTimer = null;
  var refreshInFlight = null;

  function saveSession() {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        accessToken: accessToken,
        tokenExpiry: tokenExpiry,
        userInfo: userInfo,
        rootFolderId: rootFolderId,
        folderIds: folderIds,
        folderNames: folderNames
      }));
    } catch (e) {}
  }

  function clearSession() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function scheduleRefresh() {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (!connected || !tokenExpiry) return;
    var delay = Math.max(15000, tokenExpiry - Date.now() - 5 * 60 * 1000);
    refreshTimer = setTimeout(function () {
      refreshTimer = null;
      if (connected) silentRefresh().catch(function () {});
    }, delay);
  }

  function silentRefresh() {
    if (refreshInFlight) return refreshInFlight;
    var cid = getSavedClientId();
    if (!isSupportedOrigin() || !cid) {
      return Promise.reject(new Error("Drive session paused — reconnect in Settings -> Google Drive."));
    }
    refreshInFlight = ensureGsiLoaded().then(function () {
      return new Promise(function (resolve, reject) {
        var settled = false;
        function finishOk(tok) {
          if (settled) return;
          settled = true;
          resolve(tok);
        }
        function finishErr(err) {
          if (settled) return;
          settled = true;
          reject(err);
        }
        var timer = setTimeout(function () {
          finishErr(new Error("Silent Drive token refresh timed out."));
        }, 12000);
        try {
          var tc = window.google.accounts.oauth2.initTokenClient({
            client_id: cid,
            scope: SCOPE,
            hint: (userInfo && userInfo.email) || undefined,
            callback: function (resp) {
              clearTimeout(timer);
              if (!resp || resp.error || !resp.access_token) {
                finishErr(new Error((resp && (resp.error_description || resp.error)) || "Drive refresh needs sign-in."));
                return;
              }
              accessToken = resp.access_token;
              tokenExpiry = Date.now() + Math.max(60, Number(resp.expires_in) || 3500) * 1000;
              connected = true;
              saveSession();
              scheduleRefresh();
              emitDriveChange();
              finishOk(accessToken);
            },
            error_callback: function (err) {
              clearTimeout(timer);
              finishErr(new Error((err && err.message) || "Silent Drive refresh was blocked."));
            }
          });
          tc.requestAccessToken({ prompt: "" });
        } catch (e) {
          clearTimeout(timer);
          finishErr(e);
        }
      });
    }).then(function (tok) {
      refreshInFlight = null;
      return tok;
    }, function (err) {
      refreshInFlight = null;
      throw err;
    });
    return refreshInFlight;
  }

  function restoreSession() {
    var raw = null;
    try { raw = localStorage.getItem(SESSION_KEY); } catch (e) {}
    if (!raw) return false;
    var restored = false;
    try {
      var saved = JSON.parse(raw);
      if (!saved || !saved.accessToken || !saved.rootFolderId) return false;
      if (saved.tokenExpiry && saved.tokenExpiry > Date.now() + 30000) {
        accessToken = saved.accessToken;
        tokenExpiry = saved.tokenExpiry;
        userInfo = saved.userInfo || { email: "", displayName: "" };
        rootFolderId = saved.rootFolderId;
        folderIds = saved.folderIds || {};
        folderNames = Array.isArray(saved.folderNames) && saved.folderNames.length
          ? saved.folderNames.slice()
          : DEFAULT_SUBFOLDERS.slice();
        connected = true;
        scheduleRefresh();
        emitDriveChange();
        restored = true;
      } else if (saved.userInfo) {
        // Remember user email hint for smoother one-click reconnect
        userInfo = saved.userInfo;
      }
    } catch (e) {
      return false;
    }
    if (restored && window.Ultima.FS && typeof window.Ultima.FS.syncFromDrive === "function") {
      try {
        Promise.resolve(window.Ultima.FS.syncFromDrive()).catch(function () {});
      } catch (e) {}
    }
    return restored;
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && connected && tokenExpiry && Date.now() > tokenExpiry - 6 * 60 * 1000) {
        silentRefresh().catch(function () {});
      }
    });
  }

  function registerFolderName(name) {
    var clean = String(name || "").trim();
    if (!clean) return;
    var exists = folderNames.some(function (f) { return f.toLowerCase() === clean.toLowerCase(); });
    if (exists) return;

    // Place nested subfolders right underneath their parent (sorted cleanly)
    var slashIdx = clean.lastIndexOf("/");
    if (slashIdx !== -1) {
      var parentPath = clean.slice(0, slashIdx);
      var parentIdx = folderNames.findIndex(function (f) { return f.toLowerCase() === parentPath.toLowerCase(); });
      if (parentIdx !== -1) {
        var prefix = folderNames[parentIdx].toLowerCase() + "/";
        var insertAt = parentIdx + 1;
        while (insertAt < folderNames.length && folderNames[insertAt].toLowerCase().indexOf(prefix) === 0) {
          insertAt++;
        }
        folderNames.splice(insertAt, 0, clean);
        return;
      }
    }

    var binIdx = folderNames.indexOf("Recycle Bin");
    if (binIdx !== -1) folderNames.splice(binIdx, 0, clean);
    else folderNames.push(clean);
  }

  function emitDriveChange() {
    window.dispatchEvent(new CustomEvent("ultima:drive-change"));
  }

  function isSupportedOrigin() {
    return location.protocol === "http:" || location.protocol === "https:";
  }

  function getSavedClientId() {
    try { return localStorage.getItem(CLIENT_ID_KEY) || ""; } catch (e) { return ""; }
  }

  function saveClientId(id) {
    try { localStorage.setItem(CLIENT_ID_KEY, String(id || "").trim()); } catch (e) {}
  }

  function ensureGsiLoaded() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (gsiLoadingPromise) return gsiLoadingPromise;
    gsiLoadingPromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
      if (existing) {
        var tries = 0;
        var timer = setInterval(function () {
          tries++;
          if (window.google && window.google.accounts && window.google.accounts.oauth2) {
            clearInterval(timer);
            resolve();
          } else if (tries > 40) {
            clearInterval(timer);
            gsiLoadingPromise = null;
            reject(new Error("Google Sign-In library could not load. Check your internet connection."));
          }
        }, 150);
        return;
      }
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.defer = true;
      s.onload = function () {
        if (window.google && window.google.accounts && window.google.accounts.oauth2) resolve();
        else {
          gsiLoadingPromise = null;
          reject(new Error("Google Sign-In library loaded without oauth2 support."));
        }
      };
      s.onerror = function () {
        gsiLoadingPromise = null;
        reject(new Error("Could not load Google Sign-In library (are you offline?)."));
      };
      document.head.appendChild(s);
    });
    return gsiLoadingPromise;
  }

  function authFetch(url, options, _retried) {
    function doFetch() {
      var opts = Object.assign({}, options || {});
      opts.headers = Object.assign({ Authorization: "Bearer " + accessToken }, opts.headers || {});
      return fetch(url, opts).then(function (res) {
        if (res.status === 401 && !_retried) {
          return silentRefresh().then(function () {
            return authFetch(url, options, true);
          }, function () {
            if (window.Ultima.OS && window.Ultima.OS.toast) {
              window.Ultima.OS.toast("Drive session paused — click Drive Sync in the taskbar to refresh (your open work is safe!).");
            }
            throw new Error("Drive session paused — click Drive Sync to refresh.");
          });
        }
        return res;
      });
    }

    if (!accessToken || (tokenExpiry && Date.now() > tokenExpiry - 15000)) {
      if (!_retried && connected) {
        return silentRefresh().then(doFetch, function () {
          if (window.Ultima.OS && window.Ultima.OS.toast) {
            window.Ultima.OS.toast("Drive session paused — click Drive Sync in the taskbar to refresh (your open work is safe!).");
          }
          throw new Error("Drive session paused — click Drive Sync to refresh.");
        });
      }
      return Promise.reject(new Error("Not signed into Google Drive."));
    }
    return doFetch();
  }

  function escapeQueryVal(str) {
    return String(str).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }

  function findFolder(name, parentId) {
    var q =
      "name='" + escapeQueryVal(name) + "'" +
      " and mimeType='application/vnd.google-apps.folder' and trashed=false";
    if (parentId) {
      q += " and '" + escapeQueryVal(parentId) + "' in parents";
    } else {
      q += " and 'root' in parents";
    }
    var url =
      API_BASE + "/files?q=" + encodeURIComponent(q) +
      "&fields=files(id,name)&pageSize=10&spaces=drive";
    return authFetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("Failed to query Drive folder: " + name);
        return res.json();
      })
      .then(function (data) {
        if (data.files && data.files.length > 0) return data.files[0].id;
        // Fallback query without 'root' in parents in case user moved UltimaOS/ inside Drive
        if (!parentId) {
          var qAny =
            "name='" + escapeQueryVal(name) + "'" +
            " and mimeType='application/vnd.google-apps.folder' and trashed=false";
          return authFetch(API_BASE + "/files?q=" + encodeURIComponent(qAny) + "&fields=files(id,name)&pageSize=5")
            .then(function (r) { return r.json(); })
            .then(function (d) { return (d.files && d.files.length > 0) ? d.files[0].id : null; });
        }
        return null;
      });
  }

  function createFolder(name, parentId) {
    var meta = {
      name: name,
      mimeType: "application/vnd.google-apps.folder"
    };
    if (parentId) meta.parents = [parentId];
    return authFetch(API_BASE + "/files?fields=id,name", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(meta)
    })
      .then(function (res) {
        if (!res.ok) throw new Error("Failed to create Drive folder: " + name);
        return res.json();
      })
      .then(function (data) {
        if (!data.id) throw new Error("Drive did not return folder ID for " + name);
        return data.id;
      });
  }

  function ensureFolder(name, parentId) {
    return findFolder(name, parentId).then(function (existingId) {
      if (existingId) return existingId;
      return createFolder(name, parentId);
    });
  }

  function listChildFolders(parentId) {
    var q =
      "'" + escapeQueryVal(parentId) + "' in parents" +
      " and mimeType='application/vnd.google-apps.folder' and trashed=false";
    var url = API_BASE + "/files?q=" + encodeURIComponent(q) + "&fields=files(id,name)&pageSize=100&spaces=drive";
    return authFetch(url)
      .then(function (res) { return res.ok ? res.json() : { files: [] }; })
      .then(function (data) { return data.files || []; })
      .catch(function () { return []; });
  }

  function ensureRootStructure() {
    return ensureFolder(ROOT_FOLDER_NAME, null).then(function (rootId) {
      rootFolderId = rootId;
      folderIds = {};
      folderNames = DEFAULT_SUBFOLDERS.slice();
      var chain = Promise.resolve();
      DEFAULT_SUBFOLDERS.forEach(function (subName) {
        chain = chain.then(function () {
          return ensureFolder(subName, rootId).then(function (id) {
            folderIds[subName] = id;
          });
        });
      });
      return chain.then(function () {
        // BFS discover custom top-level & nested subfolders (up to depth 5)
        var queue = [];
        return listChildFolders(rootId).then(function (topChildren) {
          topChildren.forEach(function (f) {
            if (!f || !f.name || !f.id) return;
            registerFolderName(f.name);
            folderIds[f.name] = f.id;
            if (f.name.toLowerCase() !== "recycle bin") {
              queue.push({ path: f.name, id: f.id, depth: 1 });
            }
          });
          // Also scan default folders (except Recycle Bin) for nested subfolders
          DEFAULT_SUBFOLDERS.forEach(function (dn) {
            if (dn === "Recycle Bin" || !folderIds[dn]) return;
            if (!queue.some(function (q) { return q.path === dn; })) {
              queue.push({ path: dn, id: folderIds[dn], depth: 1 });
            }
          });

          function drainQueue() {
            if (!queue.length) {
              return Promise.resolve({
                rootFolderId: rootFolderId,
                folderIds: Object.assign({}, folderIds),
                folders: folderNames.slice()
              });
            }
            var cur = queue.shift();
            if (cur.depth >= 5) return drainQueue();
            return listChildFolders(cur.id).then(function (children) {
              children.forEach(function (ch) {
                if (!ch || !ch.name || !ch.id) return;
                if (/[\\\/]/.test(ch.name)) return;
                var fullPath = cur.path + "/" + ch.name;
                registerFolderName(fullPath);
                folderIds[fullPath] = ch.id;
                queue.push({ path: fullPath, id: ch.id, depth: cur.depth + 1 });
              });
              return drainQueue();
            });
          }

          return drainQueue();
        }).catch(function () {
          return { rootFolderId: rootFolderId, folderIds: Object.assign({}, folderIds), folders: folderNames.slice() };
        });
      });
    });
  }

  function refreshFolders() {
    if (!connected) return Promise.resolve(folderNames.slice());
    if (!rootFolderId) return ensureRootStructure().then(function () { return folderNames.slice(); });

    var nextIds = {};
    var nextNames = DEFAULT_SUBFOLDERS.slice();

    function reg(name) {
      var clean = String(name || "").trim();
      if (!clean) return;
      if (nextNames.some(function (f) { return f.toLowerCase() === clean.toLowerCase(); })) return;
      var slashIdx = clean.lastIndexOf("/");
      if (slashIdx !== -1) {
        var parentPath = clean.slice(0, slashIdx);
        var parentIdx = nextNames.findIndex(function (f) { return f.toLowerCase() === parentPath.toLowerCase(); });
        if (parentIdx !== -1) {
          var prefix = nextNames[parentIdx].toLowerCase() + "/";
          var insertAt = parentIdx + 1;
          while (insertAt < nextNames.length && nextNames[insertAt].toLowerCase().indexOf(prefix) === 0) {
            insertAt++;
          }
          nextNames.splice(insertAt, 0, clean);
          return;
        }
      }
      var binIdx = nextNames.indexOf("Recycle Bin");
      if (binIdx !== -1) nextNames.splice(binIdx, 0, clean);
      else nextNames.push(clean);
    }

    return listChildFolders(rootFolderId).then(function (topChildren) {
      var queue = [];
      topChildren.forEach(function (f) {
        if (!f || !f.name || !f.id || /[\\\/]/.test(f.name)) return;
        reg(f.name);
        nextIds[f.name] = f.id;
        if (f.name.toLowerCase() !== "recycle bin") {
          queue.push({ path: f.name, id: f.id, depth: 1 });
        }
      });

      // Ensure default folders exist if missing from top-level scan
      var ensureChain = Promise.resolve();
      DEFAULT_SUBFOLDERS.forEach(function (dn) {
        if (nextIds[dn]) {
          if (dn !== "Recycle Bin" && !queue.some(function (q) { return q.path === dn; })) {
            queue.push({ path: dn, id: nextIds[dn], depth: 1 });
          }
          return;
        }
        ensureChain = ensureChain.then(function () {
          return ensureFolder(dn, rootFolderId).then(function (id) {
            nextIds[dn] = id;
            if (dn !== "Recycle Bin") queue.push({ path: dn, id: id, depth: 1 });
          });
        });
      });

      return ensureChain.then(function () {
        function drainQueue() {
          if (!queue.length) {
            folderIds = nextIds;
            folderNames = nextNames;
            saveSession();
            emitDriveChange();
            return Promise.resolve({
              rootFolderId: rootFolderId,
              folderIds: Object.assign({}, folderIds),
              folders: folderNames.slice()
            });
          }
          var cur = queue.shift();
          if (cur.depth >= 5) return drainQueue();
          return listChildFolders(cur.id).then(function (children) {
            children.forEach(function (ch) {
              if (!ch || !ch.name || !ch.id || /[\\\/]/.test(ch.name)) return;
              var fullPath = cur.path + "/" + ch.name;
              reg(fullPath);
              nextIds[fullPath] = ch.id;
              queue.push({ path: fullPath, id: ch.id, depth: cur.depth + 1 });
            });
            return drainQueue();
          });
        }
        return drainQueue();
      });
    }).catch(function () {
      return { rootFolderId: rootFolderId, folderIds: Object.assign({}, folderIds), folders: folderNames.slice() };
    });
  }

  function createSubfolder(name, parentPath) {
    if (!connected || !rootFolderId) {
      return Promise.reject(new Error("Connect Google Drive first."));
    }
    var clean = String(name || "").trim();
    if (!clean || /[\\\/]/.test(clean) || clean === "." || clean === ".." || clean.toLowerCase() === "recycle bin") {
      return Promise.reject(new Error("Invalid folder name."));
    }
    var pPath = String(parentPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (pPath && (pPath.toLowerCase() === "recycle bin" || pPath.toLowerCase().indexOf("recycle bin/") === 0)) {
      return Promise.reject(new Error("Cannot create folders inside Recycle Bin."));
    }
    var parentId = rootFolderId;
    if (pPath) {
      parentId = folderIds[pPath];
      if (!parentId) return Promise.reject(new Error("Parent folder not found: " + pPath));
    }
    var fullPath = pPath ? (pPath + "/" + clean) : clean;
    var dup = folderNames.some(function (f) { return f.toLowerCase() === fullPath.toLowerCase(); });
    if (dup && folderIds[fullPath]) {
      return Promise.resolve(fullPath);
    }
    if (dup) {
      return Promise.reject(new Error("Folder '" + fullPath + "' already exists."));
    }
    return ensureFolder(clean, parentId).then(function (id) {
      folderIds[fullPath] = id;
      registerFolderName(fullPath);
      emitDriveChange();
      saveSession();
      return fullPath;
    });
  }

  function isDefaultSubfolder(pathStr) {
    var low = String(pathStr || "").toLowerCase();
    return DEFAULT_SUBFOLDERS.some(function (f) { return f.toLowerCase() === low; });
  }

  function remapDriveFolderTree(oldPath, newPath) {
    var oldPrefix = oldPath + "/";
    var nextIds = {};
    Object.keys(folderIds).forEach(function (k) {
      if (k === oldPath) nextIds[newPath] = folderIds[k];
      else if (k.indexOf(oldPrefix) === 0) nextIds[newPath + k.slice(oldPath.length)] = folderIds[k];
      else nextIds[k] = folderIds[k];
    });
    folderIds = nextIds;

    var rebuilt = DEFAULT_SUBFOLDERS.slice();
    var others = folderNames.map(function (fn) {
      if (fn === oldPath) return newPath;
      if (fn.indexOf(oldPrefix) === 0) return newPath + fn.slice(oldPath.length);
      return fn;
    }).filter(function (fn) {
      return !isDefaultSubfolder(fn);
    }).sort(function (a, b) {
      var da = a.split("/").length, db = b.split("/").length;
      return da !== db ? da - db : a.localeCompare(b);
    });
    folderNames = rebuilt;
    others.forEach(registerFolderName);
  }

  function renameFolder(folderPath, newLeafName) {
    if (!connected || !rootFolderId) return Promise.reject(new Error("Connect Google Drive first."));
    if (!folderIds[folderPath]) return Promise.reject(new Error("Folder not found: " + folderPath));
    if (isDefaultSubfolder(folderPath)) return Promise.reject(new Error("Default system folders cannot be renamed."));
    var clean = String(newLeafName || "").trim();
    if (!clean || /[\\\/]/.test(clean) || clean === "." || clean === ".." || clean.toLowerCase() === "recycle bin") {
      return Promise.reject(new Error("Invalid folder name."));
    }
    var slashIdx = folderPath.lastIndexOf("/");
    var parentPath = slashIdx !== -1 ? folderPath.slice(0, slashIdx) : "";
    var newPath = parentPath ? (parentPath + "/" + clean) : clean;
    if (newPath === folderPath) return Promise.resolve(folderPath);
    if (folderNames.some(function (f) { return f.toLowerCase() === newPath.toLowerCase(); })) {
      return Promise.reject(new Error("A folder named '" + newPath + "' already exists."));
    }
    return authFetch(API_BASE + "/files/" + encodeURIComponent(folderIds[folderPath]) + "?fields=id,name", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clean })
    }).then(function (res) {
      if (!res.ok) throw new Error("Failed to rename folder in Google Drive.");
      remapDriveFolderTree(folderPath, newPath);
      saveSession();
      emitDriveChange();
      return newPath;
    });
  }

  function moveFolder(folderPath, destParentPath) {
    if (!connected || !rootFolderId) return Promise.reject(new Error("Connect Google Drive first."));
    if (!folderIds[folderPath]) return Promise.reject(new Error("Folder not found: " + folderPath));
    if (isDefaultSubfolder(folderPath)) return Promise.reject(new Error("Default system folders cannot be moved."));
    var dest = String(destParentPath || "").trim().replace(/^\/+|\/+$/g, "");
    if (dest && (dest.toLowerCase() === "recycle bin" || dest.toLowerCase().indexOf("recycle bin/") === 0)) {
      return Promise.reject(new Error("Use Move to Bin to remove folders."));
    }
    if (dest === folderPath || (dest && dest.indexOf(folderPath + "/") === 0)) {
      return Promise.reject(new Error("Cannot move a folder into itself."));
    }
    var slashIdx = folderPath.lastIndexOf("/");
    var oldParentPath = slashIdx !== -1 ? folderPath.slice(0, slashIdx) : "";
    var leaf = slashIdx !== -1 ? folderPath.slice(slashIdx + 1) : folderPath;
    var newPath = dest ? (dest + "/" + leaf) : leaf;
    if (newPath === folderPath) return Promise.resolve(folderPath);
    if (folderNames.some(function (f) { return f.toLowerCase() === newPath.toLowerCase(); })) {
      return Promise.reject(new Error("A folder named '" + newPath + "' already exists."));
    }
    var addId = dest ? folderIds[dest] : rootFolderId;
    var removeId = oldParentPath ? folderIds[oldParentPath] : rootFolderId;
    if (!addId) return Promise.reject(new Error("Destination folder not found: " + dest));
    var qs = "addParents=" + encodeURIComponent(addId);
    if (removeId && removeId !== addId) qs += "&removeParents=" + encodeURIComponent(removeId);
    qs += "&fields=id,parents";
    return authFetch(API_BASE + "/files/" + encodeURIComponent(folderIds[folderPath]) + "?" + qs, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    }).then(function (res) {
      if (!res.ok) throw new Error("Failed to move folder in Google Drive.");
      remapDriveFolderTree(folderPath, newPath);
      saveSession();
      emitDriveChange();
      return newPath;
    });
  }

  function trashFolder(folderPath) {
    if (!connected || !rootFolderId) return Promise.reject(new Error("Connect Google Drive first."));
    if (!folderIds[folderPath]) return Promise.reject(new Error("Folder not found: " + folderPath));
    if (isDefaultSubfolder(folderPath)) return Promise.reject(new Error("Default system folders cannot be deleted."));
    var prefix = folderPath + "/";
    return trashFile(folderIds[folderPath]).then(function () {
      Object.keys(folderIds).forEach(function (k) {
        if (k === folderPath || k.indexOf(prefix) === 0) delete folderIds[k];
      });
      folderNames = folderNames.filter(function (fn) {
        return fn !== folderPath && fn.indexOf(prefix) !== 0;
      });
      saveSession();
      emitDriveChange();
      return true;
    });
  }

  function inferType(fileMeta) {
    if (fileMeta.appProperties && fileMeta.appProperties.ultimaType) {
      return fileMeta.appProperties.ultimaType;
    }
    var mime = fileMeta.mimeType || "";
    var name = (fileMeta.name || "").toLowerCase();
    if (name.endsWith(".synth")) return "synth";
    if (mime.indexOf("image/") === 0 || /\.(png|jpe?g|gif|webp|svg)$/.test(name)) return "image";
    if (mime.indexOf("audio/") === 0 || /\.(mp3|wav|ogg|m4a)$/.test(name)) return "audio";
    if (mime.indexOf("video/") === 0 || /\.(mp4|webm|mov)$/.test(name)) return "video";
    return "text";
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(",");
    var mimeMatch = parts[0].match(/:(.*?);/);
    var mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
    var bin = atob(parts[1] || "");
    var len = bin.length;
    var u8 = new Uint8Array(len);
    for (var i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }

  function guessMimeType(name, type) {
    var lower = String(name || "").toLowerCase();
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".gif")) return "image/gif";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".svg")) return "image/svg+xml";
    if (lower.endsWith(".mp3")) return "audio/mpeg";
    if (lower.endsWith(".wav")) return "audio/wav";
    if (lower.endsWith(".ogg")) return "audio/ogg";
    if (lower.endsWith(".mp4")) return "video/mp4";
    if (lower.endsWith(".webm")) return "video/webm";
    if (type === "image") return "image/png";
    if (type === "audio") return "audio/mpeg";
    if (type === "video") return "video/mp4";
    return "text/plain;charset=utf-8";
  }

  function contentToBlob(content, name, type) {
    if (typeof content === "string" && content.indexOf("data:") === 0) {
      return dataUrlToBlob(content);
    }
    return new Blob([String(content == null ? "" : content)], { type: guessMimeType(name, type) });
  }

  function buildMultipartBody(metadata, fileBlob) {
    var boundary = "-------ultimaos_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    var head =
      "--" + boundary + "\r\n" +
      "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(metadata) + "\r\n" +
      "--" + boundary + "\r\n" +
      "Content-Type: " + (fileBlob.type || "application/octet-stream") + "\r\n\r\n";
    var tail = "\r\n--" + boundary + "--";
    return {
      boundary: boundary,
      body: new Blob([head, fileBlob, tail], { type: "multipart/related; boundary=" + boundary })
    };
  }

  function connect(clientId) {
    if (!isSupportedOrigin()) {
      return Promise.reject(new Error("Google Drive sign-in requires http://localhost:8080. Please launch via 'Start UltimaOS (v3).bat'!"));
    }
    var trimmed = String(clientId || getSavedClientId()).trim();
    if (!trimmed) {
      return Promise.reject(new Error("Please paste your Google OAuth Client ID first."));
    }
    var prevClientId = getSavedClientId();
    saveClientId(trimmed);

    return ensureGsiLoaded().then(function () {
      return new Promise(function (resolve, reject) {
        var tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: trimmed,
          scope: SCOPE,
          hint: (userInfo && userInfo.email) || undefined,
          callback: function (resp) {
            if (!resp || resp.error) {
              reject(new Error((resp && (resp.error_description || resp.error)) || "Sign-in was cancelled."));
              return;
            }
            accessToken = resp.access_token;
            tokenExpiry = Date.now() + Math.max(60, Number(resp.expires_in) || 3500) * 1000;

            var userReq = authFetch(API_BASE + "/about?fields=user(displayName,emailAddress)")
              .then(function (r) { return r.ok ? r.json() : {}; })
              .then(function (d) {
                if (d && d.user) {
                  userInfo = {
                    email: d.user.emailAddress || "",
                    displayName: d.user.displayName || ""
                  };
                }
              })
              .catch(function () {});

            Promise.all([userReq, ensureRootStructure()])
              .then(function () {
                connected = true;
                saveSession();
                scheduleRefresh();
                emitDriveChange();
                resolve({
                  email: userInfo.email,
                  displayName: userInfo.displayName,
                  rootFolderId: rootFolderId,
                  folderIds: Object.assign({}, folderIds)
                });
              })
              .catch(function (err) {
                disconnect();
                reject(err);
              });
          },
          error_callback: function (err) {
            reject(new Error((err && err.message) || "Google Sign-In popup closed or blocked."));
          }
        });
        tokenClient.requestAccessToken({
          prompt: (prevClientId === trimmed && userInfo && userInfo.email) ? "" : "select_account"
        });
      });
    });
  }

  function disconnect() {
    clearSession();
    if (accessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
      try { window.google.accounts.oauth2.revoke(accessToken, function () {}); } catch (e) {}
    }
    accessToken = null;
    tokenExpiry = 0;
    connected = false;
    userInfo = { email: "", displayName: "" };
    rootFolderId = null;
    folderIds = {};
    folderNames = DEFAULT_SUBFOLDERS.slice();
    emitDriveChange();
  }

  function listAllFiles() {
    if (!connected) return Promise.resolve([]);
    var idToFolder = {};
    var parentClauses = [];
    folderNames.forEach(function (name) {
      var id = folderIds[name];
      if (id) {
        idToFolder[id] = name;
        parentClauses.push("'" + escapeQueryVal(id) + "' in parents");
      }
    });
    if (!parentClauses.length) return Promise.resolve([]);

    // Query in chunks of 20 folders to stay safely under Drive query length limits
    var chunks = [];
    for (var ci = 0; ci < parentClauses.length; ci += 20) {
      chunks.push(parentClauses.slice(ci, ci + 20));
    }

    return Promise.all(chunks.map(function (chunk) {
      var q =
        "(" + chunk.join(" or ") + ")" +
        " and mimeType!='application/vnd.google-apps.folder' and trashed=false";
      var url =
        API_BASE + "/files?q=" + encodeURIComponent(q) +
        "&fields=files(id,name,mimeType,modifiedTime,parents,appProperties)" +
        "&pageSize=200&spaces=drive";
      return authFetch(url).then(function (res) {
        if (!res.ok) throw new Error("Failed to list UltimaOS Drive files.");
        return res.json();
      });
    })).then(function (results) {
      var seen = {};
      var out = [];
      results.forEach(function (data) {
        (data.files || []).forEach(function (f) {
          if (!f || !f.id || seen[f.id]) return;
          seen[f.id] = true;
          var pid = (f.parents && f.parents[0]) || "";
          var folder = idToFolder[pid] || "Documents";
          var type = inferType(f);
          out.push({
            id: "drv_" + f.id,
            driveId: f.id,
            folder: folder,
            originalFolder: (f.appProperties && f.appProperties.originalFolder) || undefined,
            name: f.name,
            type: type,
            mimeType: f.mimeType || "",
            content: "",
            contentLoaded: false,
            updatedAt: f.modifiedTime ? Date.parse(f.modifiedTime) : Date.now()
          });
        });
      });
      return out;
    });
  }

  function downloadContent(driveId, type) {
    var url = API_BASE + "/files/" + encodeURIComponent(driveId) + "?alt=media";
    return authFetch(url).then(function (res) {
      if (!res.ok) throw new Error("Could not download file from Google Drive.");
      if (type === "text" || type === "synth") {
        return res.text();
      }
      return res.blob().then(function (blob) {
        return new Promise(function (resolve, reject) {
          var reader = new FileReader();
          reader.onload = function () { resolve(reader.result); };
          reader.onerror = function () { reject(new Error("Could not decode downloaded Drive file.")); };
          reader.readAsDataURL(blob);
        });
      });
    });
  }

  function uploadFile(folderName, name, type, content, existingDriveId) {
    var targetFolder = folderNames.indexOf(folderName) !== -1 ? folderName : "Documents";
    var parentId = folderIds[targetFolder];
    if (!parentId) return Promise.reject(new Error("Drive folder not initialized: " + targetFolder));

    var fileBlob = contentToBlob(content, name, type);
    var meta = {
      name: name,
      appProperties: { ultimaType: type || "text" }
    };
    var url;
    var method;
    if (existingDriveId) {
      method = "PATCH";
      url =
        UPLOAD_BASE + "/files/" + encodeURIComponent(existingDriveId) +
        "?uploadType=multipart&fields=id,name,mimeType,modifiedTime,parents,appProperties";
    } else {
      method = "POST";
      meta.parents = [parentId];
      url =
        UPLOAD_BASE + "/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,parents,appProperties";
    }

    var mp = buildMultipartBody(meta, fileBlob);
    return authFetch(url, {
      method: method,
      headers: { "Content-Type": "multipart/related; boundary=" + mp.boundary },
      body: mp.body
    })
      .then(function (res) {
        if (!res.ok) {
          return res.text().then(function (txt) {
            throw new Error("Drive upload failed (" + res.status + "): " + txt.slice(0, 140));
          });
        }
        return res.json();
      })
      .then(function (saved) {
        if (!saved || !saved.id) {
          throw new Error("Drive upload verification failed (missing file ID).");
        }
        return {
          id: "drv_" + saved.id,
          driveId: saved.id,
          folder: targetFolder,
          name: saved.name || name,
          type: type || inferType(saved),
          mimeType: saved.mimeType || fileBlob.type,
          content: content,
          contentLoaded: true,
          updatedAt: saved.modifiedTime ? Date.parse(saved.modifiedTime) : Date.now()
        };
      });
  }

  function moveFile(driveId, fromFolder, toFolder, extraAppProps) {
    var addId = folderIds[toFolder];
    var removeId = folderIds[fromFolder];
    if (!addId) return Promise.reject(new Error("Unknown destination folder: " + toFolder));
    var qs = "addParents=" + encodeURIComponent(addId);
    if (removeId && removeId !== addId) {
      qs += "&removeParents=" + encodeURIComponent(removeId);
    }
    qs += "&fields=id,parents,appProperties";
    var body = extraAppProps ? JSON.stringify({ appProperties: extraAppProps }) : "{}";
    return authFetch(API_BASE + "/files/" + encodeURIComponent(driveId) + "?" + qs, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: body
    }).then(function (res) {
      if (!res.ok) throw new Error("Failed to move file inside Google Drive.");
      return res.json();
    });
  }

  function renameFile(driveId, newName) {
    var clean = String(newName || "").trim();
    if (!clean || /[\\\/]/.test(clean)) {
      return Promise.reject(new Error("Invalid file name."));
    }
    return authFetch(API_BASE + "/files/" + encodeURIComponent(driveId) + "?fields=id,name,modifiedTime", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clean })
    }).then(function (res) {
      if (!res.ok) throw new Error("Failed to rename file in Google Drive.");
      return res.json();
    });
  }

  function trashFile(driveId) {
    return authFetch(API_BASE + "/files/" + encodeURIComponent(driveId), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trashed: true })
    }).then(function (res) {
      if (!res.ok) throw new Error("Failed to move Drive file to Google Trash.");
      return res.json();
    });
  }

  window.Ultima.Drive = {
    SCOPE: SCOPE,
    ROOT_FOLDER_NAME: ROOT_FOLDER_NAME,
    SUBFOLDERS: DEFAULT_SUBFOLDERS,
    getFolders: function () { return folderNames.slice(); },
    createSubfolder: createSubfolder,
    renameFolder: renameFolder,
    moveFolder: moveFolder,
    trashFolder: trashFolder,
    isSupportedOrigin: isSupportedOrigin,
    isConnected: function () { return connected; },
    getUser: function () { return Object.assign({}, userInfo); },
    getRootFolderId: function () { return rootFolderId; },
    getSavedClientId: getSavedClientId,
    saveClientId: saveClientId,
    connect: connect,
    disconnect: disconnect,
    restoreSession: restoreSession,
    silentRefresh: silentRefresh,
    ensureRootStructure: ensureRootStructure,
    refreshFolders: refreshFolders,
    listAllFiles: listAllFiles,
    downloadContent: downloadContent,
    uploadFile: uploadFile,
    moveFile: moveFile,
    renameFile: renameFile,
    trashFile: trashFile
  };
})();
