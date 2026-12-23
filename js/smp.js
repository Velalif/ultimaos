/* =========================================================================
   Sunflower Media Player (SMP) — Windows Media Player-Style Video Player
   for UltimaOS v3
   - Plays recorded Sunscreen .webm, Timelapse .webm, SSMM exports & .mp4/.mov
   - Scans all non-Recycle-Bin folders in UltimaOS/ automatically
   - Import Video -> Videos/ and Export Video -> your device
   - Routes audio cleanly through UltimaOS master bus when available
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

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var s = Math.floor(sec);
    var m = Math.floor(s / 60);
    return m + ":" + String(s % 60).padStart(2, "0");
  }

  function isVideoFile(f) {
    if (!f) return false;
    return f.type === "video" || /\.(webm|mp4|mov|ogv|m4v)$/i.test(f.name || "");
  }

  function dataUrlToBlob(dataUrl, fallbackMime) {
    var parts = String(dataUrl || "").split(",");
    var header = parts[0] || "";
    var b64 = parts[1] || "";
    var mimeMatch = header.match(/data:([^;]+)/i);
    var mime = (mimeMatch && mimeMatch[1]) || fallbackMime || "video/webm";
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function render(container, args) {
    var activeId = (args && args.fileId) || null;
    var activeFile = null;
    var activeBlobUrl = null;
    var seeking = false;
    var loopEnabled = false;
    var mediaSource = null;

    var videoEl = el("video", {
      class: "smp-video hidden",
      playsinline: "playsinline",
      preload: "metadata"
    });
    var emptyState = el("div", {
      class: "smp-empty",
      html:
        "<div class='smp-empty-icon'>&#127916;</div>" +
        "<div class='smp-empty-title'>Sunflower Media Player</div>" +
        "<div class='smp-empty-sub'>Select a video on the right, record with Sunscreen, or click <b>+ Import Video</b>!</div>"
    });
    var nowPlayingBadge = el("span", { class: "smp-file-badge", text: "No video loaded" });
    var timeLabel = el("span", { class: "smp-time", text: "0:00 / 0:00" });
    var seekSlider = el("input", {
      type: "range",
      class: "smp-seek",
      min: "0",
      max: "1000",
      value: "0"
    });
    var listEl = el("div", { class: "smp-list" });
    var statusLeft = el("span", { text: "Ready" });

    var btnPlay = el("button", {
      type: "button",
      class: "ui-btn smp-btn-play",
      html: "&#9654; Play",
      onClick: togglePlay
    });
    var btnStop = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#9632;",
      title: "Stop",
      onClick: function () {
        videoEl.pause();
        videoEl.currentTime = 0;
        btnPlay.innerHTML = "&#9654; Play";
      }
    });
    var btnBack5 = el("button", {
      type: "button",
      class: "ui-btn",
      text: "-5s",
      title: "Jump back 5 seconds",
      onClick: function () { videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - 5); }
    });
    var btnFwd5 = el("button", {
      type: "button",
      class: "ui-btn",
      text: "+5s",
      title: "Jump forward 5 seconds",
      onClick: function () {
        var dur = videoEl.duration || 0;
        videoEl.currentTime = dur ? Math.min(dur, (videoEl.currentTime || 0) + 5) : (videoEl.currentTime || 0) + 5;
      }
    });
    var speedSelect = el("select", {
      class: "ui-select",
      title: "Playback speed",
      onChange: function () { videoEl.playbackRate = Number(speedSelect.value) || 1; }
    }, [
      el("option", { value: "0.5", text: "0.5×" }),
      el("option", { value: "1", text: "1×", selected: "selected" }),
      el("option", { value: "1.5", text: "1.5×" }),
      el("option", { value: "2", text: "2×" })
    ]);
    var btnLoop = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128257; Loop",
      title: "Toggle loop",
      onClick: function () {
        loopEnabled = !loopEnabled;
        videoEl.loop = loopEnabled;
        btnLoop.classList.toggle("active", loopEnabled);
      }
    });
    var btnMute = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128266;",
      title: "Mute / Unmute",
      onClick: function () {
        videoEl.muted = !videoEl.muted;
        btnMute.innerHTML = videoEl.muted ? "&#128263;" : "&#128266;";
      }
    });
    var volSlider = el("input", {
      type: "range",
      class: "smp-vol",
      min: "0",
      max: "1",
      step: "0.05",
      value: String(window.Ultima.Sound ? window.Ultima.Sound.getVolume() : 0.8),
      onInput: function () {
        videoEl.volume = Number(volSlider.value);
        if (videoEl.volume > 0 && videoEl.muted) {
          videoEl.muted = false;
          btnMute.innerHTML = "&#128266;";
        }
      }
    });

    var importInput = el("input", {
      type: "file",
      accept: "video/*,.webm,.mp4,.mov,.ogv,.m4v",
      style: "display:none",
      onChange: function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        statusLeft.textContent = "Importing " + f.name + "...";
        window.Ultima.FS.importBrowserFile("Videos", f, function (saved) {
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Imported " + saved.name + " into UltimaOS/" + saved.folder + "/");
          activeId = saved.id;
          loadVideo(saved.id);
          refreshList();
        });
        importInput.value = "";
      }
    });

    var btnExport = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#11015; Export Video",
      disabled: "disabled",
      onClick: function () {
        if (!activeFile || !activeFile.content) return;
        var blob;
        if (/^data:/i.test(activeFile.content)) {
          blob = dataUrlToBlob(activeFile.content, "video/webm");
        } else {
          blob = new Blob([activeFile.content], { type: "video/webm" });
        }
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = activeFile.name || "video.webm";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Exported " + activeFile.name + " to your device!");
      }
    });

    function connectMasterAudio() {
      if (mediaSource) return;
      try {
        var ac = window.Ultima.Sound && window.Ultima.Sound.getContext && window.Ultima.Sound.getContext();
        var bus = window.Ultima.Sound && window.Ultima.Sound.getMasterBus && window.Ultima.Sound.getMasterBus();
        if (ac && typeof ac.createMediaElementSource === "function" && bus) {
          mediaSource = ac.createMediaElementSource(videoEl);
          mediaSource.connect(bus);
        }
      } catch (e) {
        mediaSource = null;
      }
    }

    function togglePlay() {
      if (!activeFile) return;
      if (videoEl.paused || videoEl.ended) {
        connectMasterAudio();
        videoEl.play().catch(function () {
          window.Ultima.OS.toast("Could not start playback for this video.");
        });
      } else {
        videoEl.pause();
      }
    }

    function revokeBlobUrl() {
      if (activeBlobUrl) {
        try { URL.revokeObjectURL(activeBlobUrl); } catch (e) {}
        activeBlobUrl = null;
      }
    }

    function getAllVideos() {
      var all = window.Ultima.FS.list ? window.Ultima.FS.list() : [];
      return all.filter(function (f) {
        return f.folder !== "Recycle Bin" && isVideoFile(f);
      });
    }

    function loadVideo(fileId) {
      if (!fileId) return;
      statusLeft.textContent = "Loading video...";
      window.Ultima.FS.readAsync(fileId).then(function (full) {
        if (!full || !full.content) {
          statusLeft.textContent = "Could not load video content.";
          return;
        }
        activeId = full.id;
        activeFile = full;
        revokeBlobUrl();
        var srcUrl = full.content;
        if (/^data:/i.test(srcUrl)) {
          try {
            var blob = dataUrlToBlob(srcUrl, "video/webm");
            activeBlobUrl = URL.createObjectURL(blob);
            srcUrl = activeBlobUrl;
          } catch (e) {}
        }
        videoEl.src = srcUrl;
        videoEl.playbackRate = Number(speedSelect.value) || 1;
        videoEl.loop = loopEnabled;
        videoEl.classList.remove("hidden");
        emptyState.classList.add("hidden");
        nowPlayingBadge.textContent = full.name;
        btnExport.disabled = false;
        statusLeft.textContent = "UltimaOS/" + (full.folder || "Videos") + "/" + full.name;
        refreshList();
        connectMasterAudio();
        videoEl.play().catch(function () {});
      }).catch(function (err) {
        statusLeft.textContent = "Error: " + (err && err.message ? err.message : "Failed to load");
        window.Ultima.OS.toast(err.message);
      });
    }

    function refreshList() {
      var vids = getAllVideos();
      listEl.innerHTML = "";
      if (!vids.length) {
        listEl.appendChild(el("div", {
          class: "smp-list-empty",
          text: "No videos yet. Record with Sunscreen or click + Import Video!"
        }));
        return;
      }
      vids.forEach(function (v) {
        var row = el("button", {
          type: "button",
          class: "smp-list-item" + (v.id === activeId ? " active" : ""),
          onClick: function () { loadVideo(v.id); }
        }, [
          el("span", { class: "smp-list-icon", html: "&#127910;" }),
          el("span", { class: "smp-list-info" }, [
            el("span", { class: "smp-list-name", text: v.name }),
            el("span", { class: "smp-list-folder", text: v.folder + "/" })
          ])
        ]);
        listEl.appendChild(row);
      });
    }

    videoEl.addEventListener("play", function () { btnPlay.innerHTML = "&#10074;&#10074; Pause"; });
    videoEl.addEventListener("pause", function () { btnPlay.innerHTML = "&#9654; Play"; });
    videoEl.addEventListener("ended", function () { btnPlay.innerHTML = "&#9654; Play"; });
    videoEl.addEventListener("click", togglePlay);
    videoEl.addEventListener("loadedmetadata", function () {
      timeLabel.textContent = formatTime(videoEl.currentTime) + " / " + formatTime(videoEl.duration);
    });
    videoEl.addEventListener("timeupdate", function () {
      var dur = videoEl.duration || 0;
      timeLabel.textContent = formatTime(videoEl.currentTime) + " / " + formatTime(dur);
      if (!seeking && dur > 0) {
        seekSlider.value = String(Math.round((videoEl.currentTime / dur) * 1000));
      }
    });

    seekSlider.addEventListener("input", function () {
      seeking = true;
      var dur = videoEl.duration || 0;
      if (dur > 0) {
        var target = (Number(seekSlider.value) / 1000) * dur;
        timeLabel.textContent = formatTime(target) + " / " + formatTime(dur);
      }
    });
    seekSlider.addEventListener("change", function () {
      var dur = videoEl.duration || 0;
      if (dur > 0) videoEl.currentTime = (Number(seekSlider.value) / 1000) * dur;
      seeking = false;
    });

    var toolbar = el("div", { class: "app-toolbar smp-toolbar" }, [
      el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        html: "+ Import Video",
        onClick: function () { importInput.click(); }
      }),
      importInput,
      btnExport,
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#127916; Edit in SSMM",
        onClick: function () { window.Ultima.OS.openApp("ssmm"); }
      }),
      nowPlayingBadge
    ]);

    var transport = el("div", { class: "smp-transport" }, [
      el("div", { class: "smp-seek-row" }, [seekSlider, timeLabel]),
      el("div", { class: "smp-ctrl-row" }, [
        btnPlay, btnStop, btnBack5, btnFwd5,
        speedSelect, btnLoop,
        el("div", { class: "smp-vol-wrap" }, [btnMute, volSlider])
      ])
    ]);

    var body = el("div", { class: "smp-body" }, [
      el("div", { class: "smp-stage-col" }, [
        el("div", { class: "smp-stage" }, [emptyState, videoEl]),
        transport
      ]),
      el("aside", { class: "smp-sidebar" }, [
        el("div", { class: "smp-sidebar-head", text: "Videos Library" }),
        listEl
      ])
    ]);

    container.appendChild(el("div", { class: "smp-layout" }, [toolbar, body, el("div", { class: "app-statusbar" }, [statusLeft, el("span", { text: "SMP • WebM / MP4 / MOV" })])]));

    window.addEventListener("ultima:fs-change", refreshList);
    refreshList();

    if (activeId) {
      loadVideo(activeId);
    } else {
      var existing = getAllVideos();
      if (existing.length) {
        statusLeft.textContent = existing.length + " video(s) ready in library.";
      }
    }

    return function () {
      window.removeEventListener("ultima:fs-change", refreshList);
      try { videoEl.pause(); } catch (e) {}
      if (mediaSource) {
        try { mediaSource.disconnect(); } catch (e) {}
        mediaSource = null;
      }
      revokeBlobUrl();
    };
  }

  window.Ultima.SMP = { render: render };
})();
