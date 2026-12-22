/* =========================================================================
   Sunscreen Capture — In-Page Screen Recorder for UltimaOS v3
   - Records ONLY inside UltimaOS (never bookmarks, other tabs, Discord, Steam)
   - Captures ONLY internal UltimaOS Web Audio (never mic or desktop apps)
   - Auto-saves recorded .webm straight to UltimaOS/Videos/ (Google Drive!)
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

  function findActiveAppCanvas(excludeNode) {
    var list = document.querySelectorAll(".xp-window canvas, .dsi-modal-body canvas");
    var best = null;
    var bestScore = -1;
    Array.prototype.forEach.call(list, function (c) {
      if (excludeNode && excludeNode.contains(c)) return;
      if (!c.width || !c.height) return;
      var rect = c.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      var area = rect.width * rect.height;
      var win = c.closest(".xp-window");
      var z = win ? (parseInt(win.style.zIndex, 10) || 1) : 100;
      var score = z * 10000 + area;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    });
    return best;
  }

  function render(container) {
    var hasDisplayMedia = !!(typeof navigator !== "undefined" && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function");
    var mode = hasDisplayMedia ? "tab" : "canvas";
    var recordAudio = true;
    var fps = 24;
    var autoHide = true;

    var recording = false;
    var recorder = null;
    var videoStream = null;
    var mirrorRaf = null;
    var mirrorCanvas = null;
    var timerId = null;
    var startTs = 0;
    var chunks = [];
    var lastBlob = null;
    var lastBlobUrl = null;
    var lastFileName = "";
    var recPill = null;
    var pillTimerSpan = null;
    var hiddenWinEl = null;

    var statusText = el("div", {
      class: "sunscreen-status",
      text: "Ready to capture inside UltimaOS!"
    });
    var timerLbl = el("span", { class: "sunscreen-timer", text: "0:00" });

    var modeSelect = el("select", {
      class: "ui-select",
      style: "flex:1;",
      onChange: function () { mode = modeSelect.value; }
    }, [
      el("option", {
        value: "tab",
        text: "UltimaOS Webpage (This Tab Only)",
        selected: mode === "tab" ? "selected" : null,
        disabled: !hasDisplayMedia ? "disabled" : null
      }),
      el("option", {
        value: "canvas",
        text: "Active App Canvas (No Popup)",
        selected: mode === "canvas" ? "selected" : null
      })
    ]);

    var fpsSelect = el("select", {
      class: "ui-select",
      onChange: function () { fps = Number(fpsSelect.value) || 24; }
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
    var btnOpenSsmm = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#127916; Open SSMM",
      onClick: function () { window.Ultima.OS.openApp("ssmm"); }
    });
    previewWrap.appendChild(previewVideo);
    previewWrap.appendChild(el("div", { class: "sunscreen-preview-acts" }, [btnSaveCopy, btnDownload, btnOpenSsmm]));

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
      if (mirrorRaf) { cancelAnimationFrame(mirrorRaf); mirrorRaf = null; }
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
        statusText.textContent = "Recorded " + (blob.size / 1048576).toFixed(1) + " MB! Too big for browser Local Mode — click Download .webm or connect Google Drive!";
        if (isAuto) window.Ultima.OS.toast("Video ready! Click Download .webm (or connect Drive for auto-save).");
        return;
      }
      statusText.textContent = isDrive ? "Saving directly to Google Drive UltimaOS/Videos/..." : "Saving to UltimaOS/Videos/...";
      ensureVideosFolder().then(function (folderName) {
        return blobToDataURL(blob).then(function (dataUrl) {
          return window.Ultima.FS.writeAsync(folderName, fname, "video", dataUrl, null);
        });
      }).then(function (saved) {
        window.Ultima.Sound.save();
        statusText.textContent = "Saved " + saved.name + " to UltimaOS/" + saved.folder + "/" + (isDrive ? " (Google Drive!)" : "!");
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
        recorder = mime ? new MediaRecorder(combinedStream, { mimeType: mime }) : new MediaRecorder(combinedStream);
      } catch (e) {
        recorder = new MediaRecorder(combinedStream);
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
      statusText.textContent = "Recording inside UltimaOS...";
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
          audio: false, // STRICT: never grab mic, Discord, Steam, or OS audio!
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
        // Active App Canvas mode — zero popup, works on mobile/iPad too!
        mirrorCanvas = document.createElement("canvas");
        mirrorCanvas.width = 640;
        mirrorCanvas.height = 480;
        var mCtx = mirrorCanvas.getContext("2d");

        function drawMirror() {
          if (!mirrorCanvas) return;
          mCtx.fillStyle = "#1b2838";
          mCtx.fillRect(0, 0, mirrorCanvas.width, mirrorCanvas.height);
          var src = findActiveAppCanvas(container);
          if (src) {
            var scale = Math.min(mirrorCanvas.width / src.width, mirrorCanvas.height / src.height);
            var dw = src.width * scale;
            var dh = src.height * scale;
            mCtx.drawImage(src, (mirrorCanvas.width - dw) / 2, (mirrorCanvas.height - dh) / 2, dw, dh);
          } else {
            mCtx.fillStyle = "#ffe28a";
            mCtx.font = "bold 22px Tahoma, sans-serif";
            mCtx.textAlign = "center";
            mCtx.fillText("UltimaOS Sunscreen Capture", mirrorCanvas.width / 2, mirrorCanvas.height / 2 - 12);
            mCtx.fillStyle = "#cfe4ff";
            mCtx.font = "14px Tahoma, sans-serif";
            mCtx.fillText("Open SunPaint, Meadow3D, SSMM, or BoomBox!", mirrorCanvas.width / 2, mirrorCanvas.height / 2 + 18);
          }
          mirrorRaf = requestAnimationFrame(drawMirror);
        }
        drawMirror();

        if (!mirrorCanvas.captureStream) {
          cleanupStreams();
          window.Ultima.OS.toast("Canvas capture is not supported in this browser.");
          return;
        }
        videoStream = mirrorCanvas.captureStream(fps);
        var combinedCanvas = new MediaStream();
        videoStream.getVideoTracks().forEach(function (t) { combinedCanvas.addTrack(t); });
        attachInternalAudio(combinedCanvas);
        beginMediaRecorder(combinedCanvas);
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
        el("div", { class: "sunscreen-privacy-badge", html: "&#128274; Page-only video &bull; Internal UltimaOS audio only &bull; Never hears mic or other apps" }),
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
        el("span", { text: "Auto-saves to UltimaOS/Videos/ (straight to Google Drive when signed in!)" }),
        el("span", { text: "Sunscreen Capture" })
      ])
    ]));

    return function () {
      stopRecording();
      removeRecPill();
      if (lastBlobUrl) { try { URL.revokeObjectURL(lastBlobUrl); } catch (e) {} }
    };
  }

  window.Ultima.Sunscreen = {
    render: render
  };
})();
