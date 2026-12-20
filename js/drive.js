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
  var SUBFOLDERS = ["Desktop", "Documents", "Pictures", "Music", "Projects", "Recycle Bin"];
  var CLIENT_ID_KEY = "ultimaos_drive_client_id_v2";
  var API_BASE = "https://www.googleapis.com/drive/v3";
  var UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3";

  var accessToken = null;
  var tokenExpiry = 0;
  var connected = false;
  var userInfo = { email: "", displayName: "" };
  var rootFolderId = null;
  var folderIds = {};
  var gsiLoadingPromise = null;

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

  function authFetch(url, options) {
    if (!accessToken) {
      return Promise.reject(new Error("Not signed into Google Drive."));
    }
    if (tokenExpiry && Date.now() > tokenExpiry) {
      disconnect();
      return Promise.reject(new Error("Google Drive session expired. Please sign in again."));
    }
    var opts = options || {};
    opts.headers = Object.assign({ Authorization: "Bearer " + accessToken }, opts.headers || {});
    return fetch(url, opts).then(function (res) {
      if (res.status === 401) {
        disconnect();
        throw new Error("Google Drive session expired. Please sign in again.");
      }
      return res;
    });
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

  function ensureRootStructure() {
    return ensureFolder(ROOT_FOLDER_NAME, null).then(function (rootId) {
      rootFolderId = rootId;
      folderIds = {};
      var chain = Promise.resolve();
      SUBFOLDERS.forEach(function (subName) {
        chain = chain.then(function () {
          return ensureFolder(subName, rootId).then(function (id) {
            folderIds[subName] = id;
          });
        });
      });
      return chain.then(function () {
        return { rootFolderId: rootFolderId, folderIds: Object.assign({}, folderIds) };
      });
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
      return Promise.reject(new Error("Google Drive sign-in requires http://localhost:8080. Please launch via 'Start UltimaOS (v2).bat'!"));
    }
    var trimmed = String(clientId || getSavedClientId()).trim();
    if (!trimmed) {
      return Promise.reject(new Error("Please paste your Google OAuth Client ID first."));
    }
    saveClientId(trimmed);

    return ensureGsiLoaded().then(function () {
      return new Promise(function (resolve, reject) {
        var tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: trimmed,
          scope: SCOPE,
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
        tokenClient.requestAccessToken({ prompt: "consent" });
      });
    });
  }

  function disconnect() {
    if (accessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
      try { window.google.accounts.oauth2.revoke(accessToken, function () {}); } catch (e) {}
    }
    accessToken = null;
    tokenExpiry = 0;
    connected = false;
    userInfo = { email: "", displayName: "" };
    rootFolderId = null;
    folderIds = {};
    emitDriveChange();
  }

  function listAllFiles() {
    if (!connected) return Promise.resolve([]);
    var idToFolder = {};
    var parentClauses = [];
    SUBFOLDERS.forEach(function (name) {
      var id = folderIds[name];
      if (id) {
        idToFolder[id] = name;
        parentClauses.push("'" + escapeQueryVal(id) + "' in parents");
      }
    });
    if (!parentClauses.length) return Promise.resolve([]);

    var q =
      "(" + parentClauses.join(" or ") + ")" +
      " and mimeType!='application/vnd.google-apps.folder' and trashed=false";
    var url =
      API_BASE + "/files?q=" + encodeURIComponent(q) +
      "&fields=files(id,name,mimeType,modifiedTime,parents,appProperties)" +
      "&pageSize=200&spaces=drive";

    return authFetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("Failed to list UltimaOS Drive files.");
        return res.json();
      })
      .then(function (data) {
        var out = (data.files || []).map(function (f) {
          var pid = (f.parents && f.parents[0]) || "";
          var folder = idToFolder[pid] || "Documents";
          var type = inferType(f);
          return {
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
          };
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
    var targetFolder = SUBFOLDERS.indexOf(folderName) !== -1 ? folderName : "Documents";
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
    SUBFOLDERS: SUBFOLDERS,
    isSupportedOrigin: isSupportedOrigin,
    isConnected: function () { return connected; },
    getUser: function () { return Object.assign({}, userInfo); },
    getRootFolderId: function () { return rootFolderId; },
    getSavedClientId: getSavedClientId,
    saveClientId: saveClientId,
    connect: connect,
    disconnect: disconnect,
    ensureRootStructure: ensureRootStructure,
    listAllFiles: listAllFiles,
    downloadContent: downloadContent,
    uploadFile: uploadFile,
    moveFile: moveFile,
    trashFile: trashFile
  };
})();
