/* =========================================================================
   SunSoft Movie Maker (SSMM) — Browser-Native Video Editor for UltimaOS v3
   Inspired by MovieMakerXP (Games/VideoEditor), with notes.txt fixes:
   - Jump to playhead when pressing Play
   - Zoom timeline centered on playhead
   - Direct import from device OR UltimaOS/ (SunPaint GIFs/PNGs & VoxDAW WAVs)
   - Classic Blue Title Cards, Text Overlays, Clip FX, Motion & Transitions
   - Export Animated GIF (to Pictures/) and WebM Video (download + optional save)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var ASPECT_SIZES = {
    "16:9": { w: 640, h: 360 },
    "4:3": { w: 512, h: 384 },
    "1:1": { w: 420, h: 420 },
    "9:16": { w: 360, h: 640 }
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

  function uid(prefix) {
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function formatTimecode(sec) {
    var safe = Math.max(0, Number(sec) || 0);
    var totalCs = Math.round(safe * 100);
    var mins = Math.floor(totalCs / 6000);
    var secs = Math.floor((totalCs % 6000) / 100);
    var cs = totalCs % 100;
    return mins + ":" + String(secs).padStart(2, "0") + "." + String(cs).padStart(2, "0");
  }

  function defaultTracks() {
    return [
      { id: "v2", name: "Video 2", type: "video", muted: false, hidden: false, volume: 1.0 },
      { id: "v1", name: "Video 1", type: "video", muted: false, hidden: false, volume: 1.0 },
      { id: "t1", name: "Text 1", type: "text", muted: false, hidden: false, volume: 1.0 },
      { id: "a1", name: "Audio 1", type: "audio", muted: false, hidden: false, volume: 1.0 },
      { id: "a2", name: "Audio 2", type: "audio", muted: false, hidden: false, volume: 1.0 }
    ];
  }

  function defaultTransform() {
    return { scale: 1.0, offsetX: 0, offsetY: 0, rotation: 0, flipH: false, flipV: false, opacity: 1.0 };
  }

  function defaultEffects() {
    return {
      motion: "none",
      motionIntensity: 1.0,
      transitionIn: "none",
      transitionInDuration: 0.5,
      transitionOut: "none",
      transitionOutDuration: 0.5
    };
  }

  function defaultTextStyle(isTitleCard) {
    if (isTitleCard) {
      return {
        content: "My Movie Title",
        fontFamily: "Tahoma, sans-serif",
        fontSize: 42,
        bold: true,
        italic: false,
        color: "#ffffff",
        outlineEnabled: false,
        outlineColor: "#000000",
        outlineWidth: 3,
        boxEnabled: false,
        boxColor: "#000000",
        boxOpacity: 0.65,
        align: "center",
        x: 0.5,
        y: 0.5,
        fadeIn: 0,
        fadeOut: 0,
        bgCardColor: "#0b3d91"
      };
    }
    return {
      content: "Your Text Here",
      fontFamily: "Impact, Arial Black, sans-serif",
      fontSize: 42,
      bold: false,
      italic: false,
      color: "#ffffff",
      outlineEnabled: true,
      outlineColor: "#000000",
      outlineWidth: 4,
      boxEnabled: false,
      boxColor: "#000000",
      boxOpacity: 0.65,
      align: "center",
      x: 0.5,
      y: 0.82,
      fadeIn: 0,
      fadeOut: 0,
      bgCardColor: ""
    };
  }

  function createEmptyProject() {
    return {
      version: 1,
      name: "Untitled.ssmm",
      settings: { width: 640, height: 360, fps: 24, aspectRatio: "16:9", snapEnabled: true },
      media: [],
      tracks: defaultTracks(),
      clips: []
    };
  }

  function clipDuration(clip) {
    return Math.max(0.1, (clip.sourceEnd || 0) - (clip.sourceStart || 0));
  }

  function evaluateMotionAndTransitions(clip, localT, dur) {
    var fx = clip.effects || defaultEffects();
    var p = dur > 0 ? Math.max(0, Math.min(1, localT / dur)) : 0;
    var intensity = fx.motionIntensity != null ? fx.motionIntensity : 1;
    var scaleMul = 1;
    var dx = 0;
    var dy = 0;
    var rot = 0;
    var alpha = 1;

    // Motion presets
    if (fx.motion === "zoom_in") scaleMul *= 1 + 0.18 * intensity * p;
    else if (fx.motion === "zoom_out") scaleMul *= 1 + 0.18 * intensity * (1 - p);
    else if (fx.motion === "pan_left") dx += (0.08 - 0.16 * p) * intensity;
    else if (fx.motion === "pan_right") dx += (-0.08 + 0.16 * p) * intensity;
    else if (fx.motion === "spin") rot += 360 * intensity * p;
    else if (fx.motion === "shake") {
      dx += Math.sin(localT * 42) * 0.02 * intensity;
      dy += Math.cos(localT * 37) * 0.016 * intensity;
      rot += Math.sin(localT * 29) * 2.5 * intensity;
    }

    // Transition In
    var tInDur = Math.max(0, Math.min(dur * 0.5, Number(fx.transitionInDuration) || 0));
    if (fx.transitionIn && fx.transitionIn !== "none" && tInDur > 0 && localT < tInDur) {
      var u = localT / tInDur;
      if (fx.transitionIn === "fade") alpha *= u;
      else if (fx.transitionIn === "zoom_pop") { scaleMul *= 0.25 + 0.75 * u; alpha *= u; }
      else if (fx.transitionIn === "slide_left") dx += (1 - u) * 0.55;
      else if (fx.transitionIn === "slide_up") dy += (1 - u) * 0.45;
      else if (fx.transitionIn === "spin") { rot += (1 - u) * -180; scaleMul *= 0.3 + 0.7 * u; alpha *= u; }
    }

    // Transition Out
    var tOutDur = Math.max(0, Math.min(dur * 0.5, Number(fx.transitionOutDuration) || 0));
    var rem = dur - localT;
    if (fx.transitionOut && fx.transitionOut !== "none" && tOutDur > 0 && rem < tOutDur) {
      var v = Math.max(0, rem / tOutDur);
      if (fx.transitionOut === "fade") alpha *= v;
      else if (fx.transitionOut === "zoom_pop") { scaleMul *= 0.25 + 0.75 * v; alpha *= v; }
      else if (fx.transitionOut === "slide_left") dx -= (1 - v) * 0.55;
      else if (fx.transitionOut === "slide_up") dy -= (1 - v) * 0.45;
      else if (fx.transitionOut === "spin") { rot += (1 - v) * 180; scaleMul *= 0.3 + 0.7 * v; alpha *= v; }
    }

    return { scaleMul: scaleMul, dx: dx, dy: dy, rot: rot, alpha: alpha };
  }

  function render(container, args) {
    var project = createEmptyProject();
    var activeFileId = (args && args.fileId) || null;
    var selectedClipId = project.clips[0] ? project.clips[0].id : null;
    var selectedMediaId = null;
    var tool = "select"; // "select" | "razor"
    var playhead = 0;
    var playing = false;
    var rafId = null;
    var lastFrameTs = 0;
    var pxPerSec = 90;
    var masterMuted = false;
    var exporting = false;
    var undoStack = [];
    var redoStack = [];
    var createdUrls = [];
    var mediaEls = {}; // mediaId -> HTMLMediaElement / HTMLImageElement
    var dragClip = null;
    var dragPreview = null;

    var previewCanvas = el("canvas", {
      width: project.settings.width,
      height: project.settings.height,
      class: "ssmm-preview-canvas"
    });
    var pCtx = previewCanvas.getContext("2d");

    function snapshotProjectData() {
      return JSON.stringify({
        version: project.version,
        name: project.name,
        settings: project.settings,
        tracks: project.tracks,
        clips: project.clips,
        media: project.media.map(function (m) {
          return {
            id: m.id,
            name: m.name,
            type: m.type,
            duration: m.duration,
            width: m.width,
            height: m.height,
            fsFolder: m.fsFolder || "",
            fsName: m.fsName || "",
            url: (m.url && m.url.indexOf("data:") === 0) ? m.url : ""
          };
        })
      });
    }

    function pushUndo() {
      undoStack.push(JSON.stringify(project.clips));
      if (undoStack.length > 35) undoStack.shift();
      redoStack = [];
      updateUndoRedoUI();
    }

    function updateUndoRedoUI() {
      btnUndo.disabled = undoStack.length === 0;
      btnRedo.disabled = redoStack.length === 0;
    }

    function getTotalDuration() {
      var maxEnd = 5;
      project.clips.forEach(function (c) {
        var end = c.timelineStart + clipDuration(c);
        if (end > maxEnd) maxEnd = end;
      });
      return maxEnd;
    }

    function getSelectedClip() {
      return project.clips.find(function (c) { return c.id === selectedClipId; }) || null;
    }

    function getTrack(id) {
      return project.tracks.find(function (t) { return t.id === id; }) || null;
    }

    function getMedia(id) {
      return project.media.find(function (m) { return m.id === id; }) || null;
    }

    function ensureMediaElement(item) {
      if (!item || !item.url) return null;
      if (mediaEls[item.id]) return mediaEls[item.id];
      var elem = null;
      if (item.type === "image") {
        elem = new Image();
        elem.src = item.url;
        elem.onload = function () { drawPreview(); };
      } else if (item.type === "video") {
        elem = document.createElement("video");
        elem.src = item.url;
        elem.playsInline = true;
        elem.preload = "auto";
        elem.onloadeddata = function () { drawPreview(); };
      } else if (item.type === "audio") {
        elem = new Audio(item.url);
        elem.preload = "auto";
      }
      if (elem) mediaEls[item.id] = elem;
      return elem;
    }

    function registerMedia(item) {
      project.media.push(item);
      ensureMediaElement(item);
      renderCollections();
    }

    function importBrowserFile(file) {
      var mime = file.type || "";
      var name = file.name || "Media";
      var url = URL.createObjectURL(file);
      createdUrls.push(url);

      if (mime.indexOf("image/") === 0 || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name)) {
        var img = new Image();
        img.onload = function () {
          var item = { id: uid("med"), name: name, type: "image", url: url, duration: 4.0, width: img.width, height: img.height };
          mediaEls[item.id] = img;
          registerMedia(item);
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Added image: " + name);
        };
        img.src = url;
      } else if (mime.indexOf("video/") === 0 || /\.(mp4|webm|mov|mkv)$/i.test(name)) {
        var vid = document.createElement("video");
        vid.preload = "metadata";
        vid.playsInline = true;
        vid.onloadedmetadata = function () {
          var item = {
            id: uid("med"), name: name, type: "video", url: url,
            duration: Math.max(0.5, vid.duration || 5),
            width: vid.videoWidth || 640, height: vid.videoHeight || 360
          };
          mediaEls[item.id] = vid;
          registerMedia(item);
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Added video: " + name);
        };
        vid.src = url;
      } else if (mime.indexOf("audio/") === 0 || /\.(mp3|wav|ogg|m4a)$/i.test(name)) {
        var aud = new Audio();
        aud.preload = "metadata";
        aud.onloadedmetadata = function () {
          var item = {
            id: uid("med"), name: name, type: "audio", url: url,
            duration: Math.max(0.5, aud.duration || 5),
            width: 0, height: 0
          };
          mediaEls[item.id] = aud;
          registerMedia(item);
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Added audio: " + name);
        };
        aud.src = url;
      } else {
        window.Ultima.OS.toast("Unsupported media format: " + name);
      }
    }

    function renderSynthToAudioUrl(songKey) {
      var song = window.Ultima.Sound && window.Ultima.Sound.SONGS && window.Ultima.Sound.SONGS[songKey];
      var OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!song) return Promise.reject(new Error("Built-in synth track not found: " + songKey));
      if (!OfflineCtx) return Promise.reject(new Error("Offline audio rendering is not supported in this browser."));
      if (!window.Ultima.VoxDAW || !window.Ultima.VoxDAW.encodeAudioBufferToWav) {
        return Promise.reject(new Error("WAV encoder unavailable."));
      }

      var sampleRate = 44100;
      var stepSec = 60 / song.bpm / 2;
      var totalSteps = song.notes.length * 2;
      var totalDur = totalSteps * stepSec + 0.5;
      var frameCount = Math.ceil(totalDur * sampleRate);
      var offCtx = new OfflineCtx(2, frameCount, sampleRate);
      var master = offCtx.createGain();
      master.gain.value = 0.24;
      master.connect(offCtx.destination);

      for (var step = 0; step < totalSteps; step++) {
        var t = step * stepSec;
        var note = song.notes[step % song.notes.length];
        var b = song.bass[step % song.bass.length];

        if (note > 0) {
          var o = offCtx.createOscillator();
          var g = offCtx.createGain();
          o.type = song.wave || "triangle";
          o.frequency.setValueAtTime(note, t);
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.55, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 1.4);
          o.connect(g);
          g.connect(master);
          o.start(t);
          o.stop(t + stepSec * 1.5);
        }

        if (b > 0) {
          var ob = offCtx.createOscillator();
          var gb = offCtx.createGain();
          ob.type = "sine";
          ob.frequency.setValueAtTime(b, t);
          gb.gain.setValueAtTime(0.001, t);
          gb.gain.linearRampToValueAtTime(0.45, t + 0.02);
          gb.gain.exponentialRampToValueAtTime(0.001, t + stepSec * 2.2);
          ob.connect(gb);
          gb.connect(master);
          ob.start(t);
          ob.stop(t + stepSec * 2.3);
        }
      }

      return offCtx.startRendering().then(function (rendered) {
        var blob = window.Ultima.VoxDAW.encodeAudioBufferToWav(rendered);
        var url = URL.createObjectURL(blob);
        createdUrls.push(url);
        return { url: url, duration: totalSteps * stepSec };
      });
    }

    function importFromUltimaFS(fsItem) {
      window.Ultima.FS.readAsync(fsItem.id).then(function (full) {
        if (!full || !full.content) return;
        if (full.type === "image") {
          var img = new Image();
          img.onload = function () {
            var item = {
              id: uid("med"), name: full.name, type: "image", url: full.content,
              duration: 4.0, width: img.width, height: img.height,
              fsFolder: full.folder, fsName: full.name
            };
            mediaEls[item.id] = img;
            registerMedia(item);
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Imported " + full.name + " from UltimaOS/!");
          };
          img.onerror = function () {
            window.Ultima.OS.toast("Could not load image: " + full.name);
          };
          img.src = full.content;
        } else if (full.type === "synth") {
          window.Ultima.OS.toast("Rendering " + full.name + " to audio...");
          renderSynthToAudioUrl(full.content).then(function (res) {
            var item = {
              id: uid("med"), name: full.name, type: "audio", url: res.url,
              duration: Math.max(0.5, res.duration), width: 0, height: 0,
              fsFolder: full.folder, fsName: full.name
            };
            mediaEls[item.id] = new Audio(res.url);
            mediaEls[item.id].preload = "auto";
            registerMedia(item);
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Imported " + full.name + " from UltimaOS/!");
          }).catch(function (err) {
            window.Ultima.OS.toast("Could not render synth track: " + err.message);
          });
        } else if (full.type === "audio" || full.type === "video") {
          var elMedia = full.type === "video" ? document.createElement("video") : new Audio();
          if (full.type === "video") elMedia.playsInline = true;
          elMedia.preload = "metadata";
          elMedia.onloadedmetadata = function () {
            var item = {
              id: uid("med"), name: full.name, type: full.type, url: full.content,
              duration: Math.max(0.5, elMedia.duration || 5),
              width: elMedia.videoWidth || 0, height: elMedia.videoHeight || 0,
              fsFolder: full.folder, fsName: full.name
            };
            mediaEls[item.id] = elMedia;
            registerMedia(item);
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Imported " + full.name + " from UltimaOS/!");
          };
          elMedia.onerror = function () {
            window.Ultima.OS.toast("Could not load " + full.type + ": " + full.name);
          };
          elMedia.src = full.content;
        }
      }).catch(function (err) {
        window.Ultima.OS.toast(err.message);
      });
    }

    function addMediaClipToTimeline(mediaItem, atTime) {
      if (!mediaItem) return;
      pushUndo();
      var trackId = mediaItem.type === "audio" ? "a1" : "v1";
      var start = atTime != null ? Math.max(0, atTime) : playhead;
      var clip = {
        id: uid("clip"),
        kind: "media",
        mediaId: mediaItem.id,
        trackId: trackId,
        timelineStart: Math.round(start * 100) / 100,
        sourceStart: 0,
        sourceEnd: Math.max(0.5, mediaItem.duration || 4),
        volume: 1.0,
        muted: false,
        label: mediaItem.name,
        transform: defaultTransform(),
        effects: defaultEffects()
      };
      project.clips.push(clip);
      selectedClipId = clip.id;
      window.Ultima.Sound.open();
      renderAll();
    }

    function addTextClip(isTitleCard) {
      pushUndo();
      var clip = {
        id: uid("clip"),
        kind: "text",
        mediaId: "",
        trackId: "t1",
        timelineStart: Math.round(playhead * 100) / 100,
        sourceStart: 0,
        sourceEnd: 3.0,
        volume: 1.0,
        muted: false,
        label: isTitleCard ? "Blue Title Card" : "Text Overlay",
        text: defaultTextStyle(!!isTitleCard),
        transform: defaultTransform(),
        effects: defaultEffects()
      };
      project.clips.push(clip);
      selectedClipId = clip.id;
      window.Ultima.Sound.open();
      renderAll();
    }

    function splitAtPlayhead() {
      var target = getSelectedClip();
      if (!target || playhead <= target.timelineStart + 0.05 || playhead >= target.timelineStart + clipDuration(target) - 0.05) {
        target = project.clips.find(function (c) {
          return playhead > c.timelineStart + 0.05 && playhead < c.timelineStart + clipDuration(c) - 0.05;
        });
      }
      if (!target) {
        window.Ultima.OS.toast("Move the playhead inside a clip to split.");
        return;
      }
      splitClipAt(target.id, playhead);
    }

    function splitClipAt(clipId, timeSec) {
      var idx = project.clips.findIndex(function (c) { return c.id === clipId; });
      if (idx === -1) return;
      var orig = project.clips[idx];
      var offset = timeSec - orig.timelineStart;
      if (offset <= 0.08 || offset >= clipDuration(orig) - 0.08) return;
      pushUndo();
      var clone = JSON.parse(JSON.stringify(orig));
      clone.id = uid("clip");
      orig.sourceEnd = orig.sourceStart + offset;
      clone.timelineStart = timeSec;
      clone.sourceStart = orig.sourceEnd;
      project.clips.push(clone);
      selectedClipId = clone.id;
      window.Ultima.Sound.click();
      renderAll();
    }

    function deleteSelectedClip(ripple) {
      if (!selectedClipId) return;
      var clip = getSelectedClip();
      if (!clip) return;
      pushUndo();
      var gapStart = clip.timelineStart;
      var gapLen = clipDuration(clip);
      var trackId = clip.trackId;
      project.clips = project.clips.filter(function (c) { return c.id !== selectedClipId; });
      if (ripple) {
        project.clips.forEach(function (c) {
          if (c.trackId === trackId && c.timelineStart >= gapStart + 0.01) {
            c.timelineStart = Math.max(0, c.timelineStart - gapLen);
          }
        });
      }
      selectedClipId = null;
      window.Ultima.Sound.close();
      renderAll();
    }

    /* ---------------- Compositor ---------------- */
    function renderFrameAt(timeSec, ctx, cw, ch) {
      ctx.save();
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, cw, ch);

      // Render video tracks bottom-to-top: v1 then v2, then text t1
      var drawOrder = ["v1", "v2", "t1"];
      drawOrder.forEach(function (tid) {
        var tr = getTrack(tid);
        if (!tr || tr.hidden) return;
        project.clips.forEach(function (clip) {
          if (clip.trackId !== tid) return;
          var dur = clipDuration(clip);
          if (timeSec < clip.timelineStart || timeSec >= clip.timelineStart + dur) return;
          var localT = timeSec - clip.timelineStart;
          var fx = evaluateMotionAndTransitions(clip, localT, dur);

          if (clip.kind === "text" && clip.text) {
            var ts = clip.text;
            var alpha = Math.max(0, Math.min(1, fx.alpha));

            ctx.save();
            ctx.globalAlpha = alpha;
            if (ts.bgCardColor) {
              ctx.fillStyle = ts.bgCardColor;
              ctx.fillRect(0, 0, cw, ch);
            }
            var tx = (ts.x != null ? ts.x : 0.5) * cw + fx.dx * cw;
            var ty = (ts.y != null ? ts.y : 0.82) * ch + fx.dy * ch;
            var fontSize = Math.max(10, Math.round((ts.fontSize || 42) * (ch / 360)));
            ctx.translate(tx, ty);
            ctx.rotate(((fx.rot || 0) * Math.PI) / 180);
            ctx.scale(fx.scaleMul || 1, fx.scaleMul || 1);
            ctx.font = (ts.italic ? "italic " : "") + (ts.bold ? "bold " : "") + fontSize + "px " + (ts.fontFamily || "Tahoma, sans-serif");
            ctx.textAlign = ts.align || "center";
            ctx.textBaseline = "middle";
            var lines = String(ts.content || "").split("\n");
            var lineH = fontSize * 1.18;
            var startY = -((lines.length - 1) * lineH) / 2;

            if (ts.boxEnabled) {
              var maxW = 0;
              lines.forEach(function (ln) { maxW = Math.max(maxW, ctx.measureText(ln).width); });
              ctx.save();
              ctx.globalAlpha = alpha * (ts.boxOpacity != null ? ts.boxOpacity : 0.65);
              ctx.fillStyle = ts.boxColor || "#000000";
              ctx.fillRect(-maxW / 2 - 14, startY - fontSize * 0.7, maxW + 28, lines.length * lineH + 10);
              ctx.restore();
            }

            lines.forEach(function (ln, li) {
              var ly = startY + li * lineH;
              if (ts.outlineEnabled) {
                ctx.strokeStyle = ts.outlineColor || "#000000";
                ctx.lineWidth = Math.max(1, (ts.outlineWidth || 4) * (ch / 360));
                ctx.lineJoin = "round";
                ctx.strokeText(ln, 0, ly);
              }
              ctx.fillStyle = ts.color || "#ffffff";
              ctx.fillText(ln, 0, ly);
            });
            ctx.restore();
          } else if (clip.kind === "media") {
            var m = getMedia(clip.mediaId);
            if (!m) return;
            var elem = ensureMediaElement(m);
            if (!elem) return;
            if (m.type === "video") {
              if (elem.readyState < 2) return;
            } else if (m.type === "image") {
              if (!elem.complete || !elem.naturalWidth) return;
            } else {
              return;
            }
            var trf = clip.transform || defaultTransform();
            var natW = m.type === "video" ? (elem.videoWidth || cw) : (elem.naturalWidth || cw);
            var natH = m.type === "video" ? (elem.videoHeight || ch) : (elem.naturalHeight || ch);
            var fitScale = Math.min(cw / natW, ch / natH);
            var dw = natW * fitScale;
            var dh = natH * fitScale;

            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, (trf.opacity != null ? trf.opacity : 1) * fx.alpha));
            ctx.translate(
              cw / 2 + ((trf.offsetX || 0) + fx.dx) * cw,
              ch / 2 + ((trf.offsetY || 0) + fx.dy) * ch
            );
            ctx.rotate((((trf.rotation || 0) + fx.rot) * Math.PI) / 180);
            var sx = (trf.scale || 1) * fx.scaleMul * (trf.flipH ? -1 : 1);
            var sy = (trf.scale || 1) * fx.scaleMul * (trf.flipV ? -1 : 1);
            ctx.scale(sx, sy);
            ctx.drawImage(elem, -dw / 2, -dh / 2, dw, dh);
            ctx.restore();
          }
        });
      });
      ctx.restore();
    }

    function syncMediaElements(doPlay) {
      var activeIds = {};
      project.clips.forEach(function (clip) {
        if (clip.kind !== "media") return;
        var m = getMedia(clip.mediaId);
        if (!m || m.type === "image") return;
        var tr = getTrack(clip.trackId);
        var elem = ensureMediaElement(m);
        if (!elem) return;
        var dur = clipDuration(clip);
        var isActive = playhead >= clip.timelineStart && playhead < clip.timelineStart + dur;
        if (isActive) {
          activeIds[m.id] = true;
          var targetT = clip.sourceStart + (playhead - clip.timelineStart);
          var muted = masterMuted || clip.muted || (tr && tr.muted);
          elem.muted = !!muted;
          elem.volume = Math.max(0, Math.min(1, (clip.volume != null ? clip.volume : 1) * ((tr && tr.volume != null) ? tr.volume : 1)));
          if (Math.abs((elem.currentTime || 0) - targetT) > (doPlay ? 0.25 : 0.04)) {
            try { elem.currentTime = Math.max(0, Math.min(elem.duration || targetT, targetT)); } catch (e) {}
          }
          if (doPlay && elem.paused) {
            elem.play().catch(function () {});
          } else if (!doPlay && !elem.paused) {
            elem.pause();
          }
        }
      });

      Object.keys(mediaEls).forEach(function (mid) {
        if (!activeIds[mid]) {
          var e = mediaEls[mid];
          if (e && typeof e.pause === "function" && !e.paused) e.pause();
        }
      });
    }

    function drawPreview() {
      renderFrameAt(playhead, pCtx, previewCanvas.width, previewCanvas.height);
      timeLbl.textContent = formatTimecode(playhead) + " / " + formatTimecode(getTotalDuration());
      playheadLine.style.left = (playhead * pxPerSec) + "px";
    }

    /* ---------------- Playback & notes.txt Scroll Fixes ---------------- */
    function scrollToPlayhead(center) {
      var x = playhead * pxPerSec;
      var viewW = Math.max(100, tlScroll.clientWidth - 96);
      if (center) {
        tlScroll.scrollLeft = Math.max(0, x - viewW / 2);
      } else if (x < tlScroll.scrollLeft || x > tlScroll.scrollLeft + viewW - 40) {
        tlScroll.scrollLeft = Math.max(0, x - viewW * 0.2);
      }
    }

    function stopPlayback() {
      playing = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      Object.keys(mediaEls).forEach(function (mid) {
        var e = mediaEls[mid];
        if (e && typeof e.pause === "function") e.pause();
      });
      btnPlay.innerHTML = "&#9654;";
    }

    function startPlayback() {
      if (playing) { stopPlayback(); return; }
      var total = getTotalDuration();
      if (playhead >= total - 0.02) playhead = 0;
      playing = true;
      btnPlay.innerHTML = "&#9208;";
      lastFrameTs = performance.now();
      // Fix from VideoEditor/notes.txt: jump timeline view to playhead immediately!
      scrollToPlayhead(false);
      syncMediaElements(true);

      function step(now) {
        if (!playing) return;
        var dt = Math.min(0.1, (now - lastFrameTs) / 1000);
        lastFrameTs = now;
        playhead += dt;
        var dur = getTotalDuration();
        if (playhead >= dur) {
          playhead = dur;
          drawPreview();
          stopPlayback();
          return;
        }
        syncMediaElements(true);
        drawPreview();
        scrollToPlayhead(false);
        rafId = requestAnimationFrame(step);
      }
      rafId = requestAnimationFrame(step);
    }

    function zoomTimeline(factor) {
      // Fix from VideoEditor/notes.txt: keep viewport centered on the playhead!
      var viewW = Math.max(100, tlScroll.clientWidth - 96);
      pxPerSec = Math.max(20, Math.min(260, Math.round(pxPerSec * factor)));
      zoomLbl.textContent = pxPerSec + " px/s";
      renderTimeline();
      tlScroll.scrollLeft = Math.max(0, playhead * pxPerSec - viewW / 2);
    }

    /* ---------------- File Inputs & UltimaOS Picker ---------------- */
    var inputVideo = el("input", { type: "file", accept: "video/*", multiple: "multiple", style: "display:none", onChange: function (e) { Array.prototype.slice.call(e.target.files || []).forEach(importBrowserFile); inputVideo.value = ""; } });
    var inputImage = el("input", { type: "file", accept: "image/*", multiple: "multiple", style: "display:none", onChange: function (e) { Array.prototype.slice.call(e.target.files || []).forEach(importBrowserFile); inputImage.value = ""; } });
    var inputAudio = el("input", { type: "file", accept: "audio/*", multiple: "multiple", style: "display:none", onChange: function (e) { Array.prototype.slice.call(e.target.files || []).forEach(importBrowserFile); inputAudio.value = ""; } });

    var fsPickerBar = el("div", { class: "ssmm-picker-bar hidden" });
    function refreshFsPicker(category) {
      var cat = category || "image";
      fsPickerBar.innerHTML = "";
      var allFiles = window.Ultima.FS.list().filter(function (f) { return f.folder !== "Recycle Bin"; });
      var primaryFolder = cat === "image" ? "Pictures" : "Music";
      var headerText = cat === "audio"
        ? "Import Audio from UltimaOS/:"
        : cat === "video"
          ? "Import Video from UltimaOS/:"
          : "Import Image / GIF from UltimaOS/:";
      var icon = cat === "audio" ? "🎵" : cat === "video" ? "🎬" : "🖼";

      var matched = allFiles.filter(function (f) {
        if (cat === "audio") return f.type === "audio" || f.type === "synth";
        if (cat === "video") return f.type === "video";
        return f.type === "image";
      }).sort(function (a, b) {
        var aPri = a.folder === primaryFolder ? 0 : 1;
        var bPri = b.folder === primaryFolder ? 0 : 1;
        if (aPri !== bPri) return aPri - bPri;
        if (a.folder !== b.folder) return a.folder.localeCompare(b.folder);
        return a.name.localeCompare(b.name);
      });

      fsPickerBar.appendChild(el("span", { text: headerText, style: "font-weight:800;" }));
      if (!matched.length) {
        var emptyMsg = cat === "audio"
          ? "No audio files yet — export a .wav from VoxDAW or upload audio in SunExplorer!"
          : cat === "video"
            ? "No videos in UltimaOS/ yet — use Open from Device -> Video!"
            : "No images found in UltimaOS/ yet.";
        fsPickerBar.appendChild(el("span", { text: emptyMsg }));
      } else {
        matched.slice(0, 24).forEach(function (f) {
          var label = f.folder === primaryFolder ? f.name : (f.folder + "/" + f.name);
          fsPickerBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: icon + " " + label,
            onClick: function () { importFromUltimaFS(f); }
          }));
        });
      }
      fsPickerBar.appendChild(el("button", { type: "button", class: "ui-btn", style: "margin-left:auto;", text: "Close", onClick: function () { fsPickerBar.classList.add("hidden"); } }));
    }

    /* ---------------- Exports (GIF & WebM) ---------------- */
    var btnExportGif = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#127902; Export GIF",
      onClick: function () {
        if (exporting || !window.Ultima.GIF) return;
        stopPlayback();
        exporting = true;
        btnExportGif.disabled = true;
        btnExportGif.textContent = "Rendering...";
        var fps = 10;
        var dur = Math.min(12, getTotalDuration());
        var totalFrames = Math.max(1, Math.round(dur * fps));
        var gw = 320;
        var gh = Math.round(gw * (previewCanvas.height / previewCanvas.width));
        var frameCanvases = [];
        for (var i = 0; i < totalFrames; i++) {
          var fc = document.createElement("canvas");
          fc.width = gw;
          fc.height = gh;
          renderFrameAt(i / fps, fc.getContext("2d"), gw, gh);
          frameCanvases.push(fc);
        }
        try {
          var blob = window.Ultima.GIF.encodeFramesToBlob(frameCanvases, fps);
          window.Ultima.GIF.blobToDataURL(blob, function (err, dataUrl) {
            exporting = false;
            btnExportGif.disabled = false;
            btnExportGif.innerHTML = "&#127902; Export GIF";
            if (err) { window.Ultima.OS.toast(err.message); return; }
            var fname = (project.name.replace(/\.ssmm$/i, "") || "SSMM_Export") + ".gif";
            window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl).then(function () {
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Exported " + fname + " to Pictures/!");
            }).catch(function (e2) { window.Ultima.OS.toast(e2.message); });
          });
        } catch (encErr) {
          exporting = false;
          btnExportGif.disabled = false;
          btnExportGif.innerHTML = "&#127902; Export GIF";
          window.Ultima.OS.toast(encErr.message);
        }
      }
    });

    var btnExportWebm = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#127916; Export WebM",
      onClick: function () {
        if (exporting) return;
        if (typeof MediaRecorder === "undefined" || !previewCanvas.captureStream) {
          window.Ultima.OS.toast("WebM recording is not supported in this browser.");
          return;
        }
        stopPlayback();
        exporting = true;
        btnExportWebm.disabled = true;
        btnExportWebm.textContent = "Recording...";
        var stream = previewCanvas.captureStream(24);
        var chunks = [];
        var rec;
        try {
          rec = new MediaRecorder(stream, { mimeType: "video/webm" });
        } catch (e) {
          rec = new MediaRecorder(stream);
        }
        rec.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        rec.onstop = function () {
          exporting = false;
          btnExportWebm.disabled = false;
          btnExportWebm.innerHTML = "&#127916; Export WebM";
          var blob = new Blob(chunks, { type: "video/webm" });
          var dlUrl = URL.createObjectURL(blob);
          var a = document.createElement("a");
          a.href = dlUrl;
          a.download = (project.name.replace(/\.ssmm$/i, "") || "SSMM_Movie") + ".webm";
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(dlUrl); }, 4000);
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Downloaded " + a.download + "!");
        };

        playhead = 0;
        drawPreview();
        rec.start();
        var dur = getTotalDuration();
        var startTs = performance.now();
        function recStep(now) {
          var t = (now - startTs) / 1000;
          if (t >= dur) {
            playhead = dur;
            drawPreview();
            rec.stop();
            return;
          }
          playhead = t;
          syncMediaElements(true);
          drawPreview();
          requestAnimationFrame(recStep);
        }
        requestAnimationFrame(recStep);
      }
    });

    /* ---------------- Top Toolbar ---------------- */
    var btnSelect = el("button", { type: "button", class: "ui-btn active", html: "Select (V)", onClick: function () { setTool("select"); } });
    var btnRazor = el("button", { type: "button", class: "ui-btn", html: "&#9986; Razor (C)", onClick: function () { setTool("razor"); } });
    var btnUndo = el("button", {
      type: "button", class: "ui-btn", text: "Undo", disabled: "disabled",
      onClick: function () {
        if (!undoStack.length) return;
        redoStack.push(JSON.stringify(project.clips));
        project.clips = JSON.parse(undoStack.pop());
        updateUndoRedoUI();
        renderAll();
      }
    });
    var btnRedo = el("button", {
      type: "button", class: "ui-btn", text: "Redo", disabled: "disabled",
      onClick: function () {
        if (!redoStack.length) return;
        undoStack.push(JSON.stringify(project.clips));
        project.clips = JSON.parse(redoStack.pop());
        updateUndoRedoUI();
        renderAll();
      }
    });

    function setTool(t) {
      tool = t;
      btnSelect.classList.toggle("active", t === "select");
      btnRazor.classList.toggle("active", t === "razor");
      window.Ultima.Sound.click();
    }

    var devDropdown = el("div", { class: "app-dropdown hidden" }, [
      el("button", { type: "button", class: "app-dropdown-item", text: "🎬 Video...", onClick: function () { closeImportMenus(); inputVideo.click(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "🖼️ Image / GIF...", onClick: function () { closeImportMenus(); inputImage.click(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "🎵 Audio...", onClick: function () { closeImportMenus(); inputAudio.click(); } })
    ]);

    var osDropdown = el("div", { class: "app-dropdown hidden" }, [
      el("button", {
        type: "button", class: "app-dropdown-item", text: "🖼️ Image / GIF...",
        onClick: function () {
          closeImportMenus();
          window.Ultima.UI.openFileDialog({
            title: "Import Image / GIF from UltimaOS",
            startFolder: "Pictures",
            filter: function (f) { return f.type === "image"; },
            okLabel: "Import"
          }).then(function (file) { if (file) importFromUltimaFS(file); });
        }
      }),
      el("button", {
        type: "button", class: "app-dropdown-item", text: "🎵 Audio...",
        onClick: function () {
          closeImportMenus();
          window.Ultima.UI.openFileDialog({
            title: "Import Audio from UltimaOS",
            startFolder: "Music",
            filter: function (f) { return f.type === "audio" || f.type === "synth"; },
            okLabel: "Import"
          }).then(function (file) { if (file) importFromUltimaFS(file); });
        }
      }),
      el("button", {
        type: "button", class: "app-dropdown-item", text: "🎬 Video...",
        onClick: function () {
          closeImportMenus();
          window.Ultima.UI.openFileDialog({
            title: "Import Video from UltimaOS",
            startFolder: "Pictures",
            filter: function (f) { return f.type === "video" || /\.(webm|mp4|mov|ogv|m4v)$/i.test(f.name || ""); },
            okLabel: "Import"
          }).then(function (file) { if (file) importFromUltimaFS(file); });
        }
      })
    ]);

    function closeImportMenus() {
      devDropdown.classList.add("hidden");
      osDropdown.classList.add("hidden");
    }

    function onDocClick(e) {
      if (!e.target || !e.target.closest || !e.target.closest(".app-menu-wrap")) closeImportMenus();
    }
    document.addEventListener("click", onDocClick);

    var devMenuWrap = el("div", { class: "app-menu-wrap" }, [
      el("button", {
        type: "button", class: "ui-btn", html: "Open from Device &#9662;",
        onClick: function (e) {
          e.stopPropagation();
          var wasHidden = devDropdown.classList.contains("hidden");
          closeImportMenus();
          if (wasHidden) devDropdown.classList.remove("hidden");
          window.Ultima.Sound.click();
        }
      }),
      devDropdown
    ]);

    var osMenuWrap = el("div", { class: "app-menu-wrap" }, [
      el("button", {
        type: "button", class: "ui-btn", html: "Import from UltimaOS &#9662;",
        onClick: function (e) {
          e.stopPropagation();
          var wasHidden = osDropdown.classList.contains("hidden");
          closeImportMenus();
          if (wasHidden) osDropdown.classList.remove("hidden");
          window.Ultima.Sound.click();
        }
      }),
      osDropdown
    ]);

    var toolbar = el("div", { class: "app-toolbar" }, [
      devMenuWrap,
      osMenuWrap,
      el("button", { type: "button", class: "ui-btn", text: "+ Text", onClick: function () { addTextClip(false); } }),
      el("button", { type: "button", class: "ui-btn", text: "Blue Title", onClick: function () { addTextClip(true); } }),
      btnSelect, btnRazor,
      el("button", { type: "button", class: "ui-btn", text: "Split", onClick: splitAtPlayhead }),
      el("button", { type: "button", class: "ui-btn ui-btn-danger", text: "Del", onClick: function () { deleteSelectedClip(false); } }),
      el("button", { type: "button", class: "ui-btn", text: "Ripple", title: "Delete clip & close gap", onClick: function () { deleteSelectedClip(true); } }),
      btnUndo, btnRedo,
      el("button", {
        type: "button", class: "ui-btn", html: "&#128190; Save .ssmm",
        onClick: function () {
          var existingInit = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
          var defFolder = (existingInit && existingInit.folder) || "Projects";
          window.Ultima.UI.saveFileDialog({
            title: "Save SSMM Project (.ssmm)",
            defaultFolder: defFolder,
            defaultName: project.name || "Project.ssmm",
            extension: ".ssmm",
            okLabel: "Save"
          }).then(function (res) {
            if (!res) return;
            var fname = res.name;
            if (!/\.ssmm$/i.test(fname)) fname += ".ssmm";
            project.name = fname;
            var existing = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
            var targetId = (existing && existing.folder === res.folder && existing.name.toLowerCase() === fname.toLowerCase()) ? activeFileId : null;
            window.Ultima.FS.writeAsync(res.folder, fname, "text", snapshotProjectData(), targetId).then(function (saved) {
              activeFileId = saved.id;
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Saved " + saved.name + " to " + (saved.folder || res.folder) + "/!");
            }).catch(function (err) { window.Ultima.OS.toast(err.message); });
          });
        }
      }),
      btnExportGif,
      btnExportWebm,
      inputVideo, inputImage, inputAudio
    ]);

    /* ---------------- Collections Bin ---------------- */
    var binList = el("div", { class: "ssmm-bin-list" });
    var binPanel = el("div", { class: "ssmm-bin" }, [
      el("div", { class: "ssmm-pane-head", text: "Collections (Drop Files)" }),
      binList
    ]);
    binPanel.addEventListener("dragover", function (e) { e.preventDefault(); binPanel.classList.add("drag-over"); });
    binPanel.addEventListener("dragleave", function () { binPanel.classList.remove("drag-over"); });
    binPanel.addEventListener("drop", function (e) {
      e.preventDefault();
      binPanel.classList.remove("drag-over");
      Array.prototype.slice.call(e.dataTransfer.files || []).forEach(importBrowserFile);
    });

    function renderCollections() {
      binList.innerHTML = "";
      if (!project.media.length) {
        binList.appendChild(el("div", { class: "ssmm-empty", html: "Drag &amp; drop videos, images, GIFs, or audio here — or use <b>Open from Device &#9662;</b> or <b>Import from UltimaOS &#9662;</b>!" }));
        return;
      }
      project.media.forEach(function (m) {
        var icon = m.type === "video" ? "🎬" : m.type === "audio" ? "🎵" : "🖼";
        var card = el("div", {
          class: "ssmm-media-card" + (m.id === selectedMediaId ? " active" : ""),
          onClick: function () { selectedMediaId = m.id; renderCollections(); }
        }, [
          el("div", { class: "ssmm-media-title", text: icon + " " + m.name }),
          el("div", { class: "ssmm-media-sub", text: formatTimecode(m.duration) }),
          el("div", { class: "ssmm-media-acts" }, [
            el("button", { type: "button", class: "ui-btn ui-btn-primary", text: "+ Timeline", onClick: function (e) { e.stopPropagation(); addMediaClipToTimeline(m); } }),
            el("button", {
              type: "button", class: "ui-btn", text: "Rename",
              onClick: function (e) {
                e.stopPropagation();
                window.Ultima.UI.prompt("Project alias for this file:", m.name, {
                  title: "Rename Clip",
                  okLabel: "Rename"
                }).then(function (nn) {
                  if (nn && nn.trim()) { m.name = nn.trim(); renderCollections(); }
                });
              }
            })
          ])
        ]);
        binList.appendChild(card);
      });
    }

    /* ---------------- Preview Monitor ---------------- */
    var aspectSelect = el("select", {
      class: "ui-select",
      onChange: function () {
        var ar = aspectSelect.value;
        var sz = ASPECT_SIZES[ar] || ASPECT_SIZES["16:9"];
        project.settings.aspectRatio = ar;
        project.settings.width = sz.w;
        project.settings.height = sz.h;
        previewCanvas.width = sz.w;
        previewCanvas.height = sz.h;
        drawPreview();
      }
    }, Object.keys(ASPECT_SIZES).map(function (k) {
      return el("option", { value: k, text: k, selected: k === project.settings.aspectRatio ? "selected" : null });
    }));

    var btnPlay = el("button", { type: "button", class: "ui-btn ui-btn-primary", html: "&#9654;", title: "Play / Pause (Space)", onClick: startPlayback });
    var btnMute = el("button", {
      type: "button", class: "ui-btn", html: "&#128266;", title: "Mute preview",
      onClick: function () {
        masterMuted = !masterMuted;
        btnMute.innerHTML = masterMuted ? "&#128263;" : "&#128266;";
        syncMediaElements(playing);
      }
    });
    var timeLbl = el("span", { class: "ssmm-time-lbl", text: "0:00.00 / 0:05.00" });

    // Drag directly on preview canvas to reposition selected clip or text overlay!
    previewCanvas.addEventListener("pointerdown", function (e) {
      var clip = getSelectedClip();
      if (!clip) return;
      var rect = previewCanvas.getBoundingClientRect();
      dragPreview = {
        clip: clip,
        sx: e.clientX, sy: e.clientY,
        rw: rect.width || 1, rh: rect.height || 1,
        origX: clip.kind === "text" ? (clip.text.x || 0.5) : ((clip.transform && clip.transform.offsetX) || 0),
        origY: clip.kind === "text" ? (clip.text.y || 0.82) : ((clip.transform && clip.transform.offsetY) || 0)
      };
      previewCanvas.setPointerCapture(e.pointerId);
    });
    previewCanvas.addEventListener("pointermove", function (e) {
      if (!dragPreview) return;
      var dx = (e.clientX - dragPreview.sx) / dragPreview.rw;
      var dy = (e.clientY - dragPreview.sy) / dragPreview.rh;
      if (dragPreview.clip.kind === "text") {
        dragPreview.clip.text.x = Math.max(0.05, Math.min(0.95, dragPreview.origX + dx));
        dragPreview.clip.text.y = Math.max(0.05, Math.min(0.95, dragPreview.origY + dy));
      } else {
        dragPreview.clip.transform = dragPreview.clip.transform || defaultTransform();
        dragPreview.clip.transform.offsetX = Math.max(-0.8, Math.min(0.8, dragPreview.origX + dx));
        dragPreview.clip.transform.offsetY = Math.max(-0.8, Math.min(0.8, dragPreview.origY + dy));
      }
      drawPreview();
    });
    previewCanvas.addEventListener("pointerup", function () { dragPreview = null; });
    previewCanvas.addEventListener("pointercancel", function () { dragPreview = null; });

    var monitorPanel = el("div", { class: "ssmm-monitor" }, [
      el("div", { class: "ssmm-pane-head" }, [
        el("span", { text: "Preview Monitor" }),
        aspectSelect
      ]),
      el("div", { class: "ssmm-canvas-wrap" }, [previewCanvas]),
      el("div", { class: "ssmm-transport" }, [
        el("button", { type: "button", class: "ui-btn", html: "&#9198;", title: "Jump to start", onClick: function () { stopPlayback(); playhead = 0; drawPreview(); scrollToPlayhead(true); } }),
        el("button", { type: "button", class: "ui-btn", text: "-1f", onClick: function () { stopPlayback(); playhead = Math.max(0, playhead - 1 / 24); syncMediaElements(false); drawPreview(); } }),
        btnPlay,
        el("button", { type: "button", class: "ui-btn", text: "+1f", onClick: function () { stopPlayback(); playhead = Math.min(getTotalDuration(), playhead + 1 / 24); syncMediaElements(false); drawPreview(); } }),
        btnMute,
        timeLbl
      ])
    ]);

    /* ---------------- Right Inspector (Clip FX / Text) ---------------- */
    var inspectorBody = el("div", { class: "ssmm-inspector-body" });
    var inspectorPanel = el("div", { class: "ssmm-inspector" }, [
      el("div", { class: "ssmm-pane-head", text: "Clip FX / Text" }),
      inspectorBody
    ]);

    function renderInspector() {
      inspectorBody.innerHTML = "";
      var clip = getSelectedClip();
      if (!clip) {
        inspectorBody.appendChild(el("div", { class: "ssmm-empty", text: "Select a clip on the timeline to edit transforms, motion, transitions, or text." }));
        return;
      }

      inspectorBody.appendChild(el("label", { class: "ssmm-lbl", text: "Clip Label" }));
      inspectorBody.appendChild(el("input", {
        class: "ui-input", type: "text", value: clip.label || "",
        onInput: function (e) { clip.label = e.target.value; renderTimeline(); }
      }));

      if (clip.kind === "text" && clip.text) {
        var ts = clip.text;
        inspectorBody.appendChild(el("label", { class: "ssmm-lbl", text: "Text Content" }));
        var ta = el("textarea", { class: "ui-input", rows: "2", style: "width:100%;resize:vertical;" });
        ta.value = ts.content || "";
        ta.addEventListener("input", function () { ts.content = ta.value; drawPreview(); });
        inspectorBody.appendChild(ta);

        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("span", { text: "Size:" }),
          el("input", { type: "range", min: "14", max: "96", value: String(ts.fontSize || 42), onInput: function (e) { ts.fontSize = Number(e.target.value); drawPreview(); } })
        ]));
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("span", { text: "Color:" }),
          el("input", { type: "color", value: ts.color || "#ffffff", onInput: function (e) { ts.color = e.target.value; drawPreview(); } }),
          el("span", { text: "Card BG:" }),
          el("input", { type: "color", value: ts.bgCardColor || "#0b3d91", onInput: function (e) { ts.bgCardColor = e.target.value; drawPreview(); } })
        ]));
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("button", { type: "button", class: "ui-btn" + (ts.bgCardColor ? " active" : ""), text: "Toggle Card BG", onClick: function () { ts.bgCardColor = ts.bgCardColor ? "" : "#0b3d91"; drawPreview(); renderInspector(); } }),
          el("button", { type: "button", class: "ui-btn" + (ts.boxEnabled ? " active" : ""), text: "Box", onClick: function () { ts.boxEnabled = !ts.boxEnabled; drawPreview(); renderInspector(); } }),
          el("button", { type: "button", class: "ui-btn" + (ts.outlineEnabled ? " active" : ""), text: "Outline", onClick: function () { ts.outlineEnabled = !ts.outlineEnabled; drawPreview(); renderInspector(); } })
        ]));
      } else {
        clip.transform = clip.transform || defaultTransform();
        var trf = clip.transform;
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("span", { text: "Scale:" }),
          el("input", { type: "range", min: "0.2", max: "3", step: "0.05", value: String(trf.scale), onInput: function (e) { trf.scale = Number(e.target.value); drawPreview(); } })
        ]));
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("span", { text: "Rotate:" }),
          el("input", { type: "range", min: "-180", max: "180", step: "1", value: String(trf.rotation), onInput: function (e) { trf.rotation = Number(e.target.value); drawPreview(); } })
        ]));
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("span", { text: "Opacity:" }),
          el("input", { type: "range", min: "0", max: "1", step: "0.05", value: String(trf.opacity), onInput: function (e) { trf.opacity = Number(e.target.value); drawPreview(); } })
        ]));
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("span", { text: "Volume:" }),
          el("input", { type: "range", min: "0", max: "1", step: "0.05", value: String(clip.volume != null ? clip.volume : 1), onInput: function (e) { clip.volume = Number(e.target.value); syncMediaElements(playing); } })
        ]));
        inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
          el("button", { type: "button", class: "ui-btn" + (trf.flipH ? " active" : ""), text: "Flip H", onClick: function () { trf.flipH = !trf.flipH; drawPreview(); renderInspector(); } }),
          el("button", { type: "button", class: "ui-btn" + (trf.flipV ? " active" : ""), text: "Flip V", onClick: function () { trf.flipV = !trf.flipV; drawPreview(); renderInspector(); } }),
          el("button", { type: "button", class: "ui-btn", text: "Reset", onClick: function () { clip.transform = defaultTransform(); drawPreview(); renderInspector(); } })
        ]));
      }

      clip.effects = clip.effects || defaultEffects();
      var fx = clip.effects;
      inspectorBody.appendChild(el("label", { class: "ssmm-lbl", text: "Motion Preset" }));
      inspectorBody.appendChild(el("select", {
        class: "ui-select",
        onChange: function (e) { fx.motion = e.target.value; drawPreview(); }
      }, [
        ["none", "None"], ["zoom_in", "Zoom In"], ["zoom_out", "Zoom Out"],
        ["pan_left", "Pan Left"], ["pan_right", "Pan Right"], ["spin", "Spin"], ["shake", "AMV Shake"]
      ].map(function (o) {
        return el("option", { value: o[0], text: o[1], selected: fx.motion === o[0] ? "selected" : null });
      })));

      inspectorBody.appendChild(el("label", { class: "ssmm-lbl", text: "Transition In / Out" }));
      inspectorBody.appendChild(el("div", { class: "ssmm-row" }, [
        el("select", {
          class: "ui-select", style: "flex:1;",
          onChange: function (e) { fx.transitionIn = e.target.value; drawPreview(); }
        }, [["none", "In: None"], ["fade", "Fade"], ["zoom_pop", "Zoom Pop"], ["slide_left", "Slide L"], ["slide_up", "Slide Up"], ["spin", "Spin"]].map(function (o) {
          return el("option", { value: o[0], text: o[1], selected: fx.transitionIn === o[0] ? "selected" : null });
        })),
        el("select", {
          class: "ui-select", style: "flex:1;",
          onChange: function (e) { fx.transitionOut = e.target.value; drawPreview(); }
        }, [["none", "Out: None"], ["fade", "Fade"], ["zoom_pop", "Zoom Pop"], ["slide_left", "Slide L"], ["slide_up", "Slide Up"], ["spin", "Spin"]].map(function (o) {
          return el("option", { value: o[0], text: o[1], selected: fx.transitionOut === o[0] ? "selected" : null });
        }))
      ]));
    }

    /* ---------------- Timeline ---------------- */
    var zoomLbl = el("span", { class: "ssmm-zoom-lbl", text: pxPerSec + " px/s" });
    var btnSnap = el("button", {
      type: "button", class: "ui-btn active", text: "Snap",
      onClick: function () { project.settings.snapEnabled = !project.settings.snapEnabled; btnSnap.classList.toggle("active", project.settings.snapEnabled); }
    });
    var tlHeaders = el("div", { class: "ssmm-tl-headers" });
    var tlInner = el("div", { class: "ssmm-tl-inner" });
    var playheadLine = el("div", { class: "ssmm-playhead" });
    var tlScroll = el("div", { class: "ssmm-tl-scroll" }, [tlInner]);

    function renderTimeline() {
      var totalSec = Math.max(12, Math.ceil(getTotalDuration() + 4));
      var totalW = totalSec * pxPerSec;

      tlHeaders.innerHTML = "";
      tlHeaders.appendChild(el("div", { class: "ssmm-ruler-corner", text: "Tracks" }));
      project.tracks.forEach(function (tr) {
        tlHeaders.appendChild(el("div", { class: "ssmm-track-hdr" }, [
          el("span", { class: "ssmm-track-name", text: tr.name }),
          el("div", { class: "ssmm-track-ctrls" }, [
            tr.type !== "audio" ? el("button", {
              type: "button", class: "vox-mini-btn" + (tr.hidden ? " is-mute" : ""), html: "&#128065;", title: "Hide/Show",
              onClick: function () { tr.hidden = !tr.hidden; drawPreview(); renderTimeline(); }
            }) : null,
            tr.type !== "text" ? el("button", {
              type: "button", class: "vox-mini-btn" + (tr.muted ? " is-mute" : ""), text: "M", title: "Mute",
              onClick: function () { tr.muted = !tr.muted; syncMediaElements(playing); renderTimeline(); }
            }) : null
          ])
        ]));
      });

      tlInner.innerHTML = "";
      tlInner.style.width = totalW + "px";

      // Scrubbable ruler
      var ruler = el("div", { class: "ssmm-ruler" });
      var stepSec = pxPerSec >= 110 ? 1 : 2;
      for (var s = 0; s <= totalSec; s += stepSec) {
        ruler.appendChild(el("div", {
          class: "ssmm-ruler-tick",
          style: "left:" + (s * pxPerSec) + "px;",
          text: formatTimecode(s).replace(/\.00$/, "")
        }));
      }
      function scrubFromEvent(e) {
        var rect = ruler.getBoundingClientRect();
        playhead = Math.max(0, Math.min(totalSec, (e.clientX - rect.left) / pxPerSec));
        syncMediaElements(false);
        drawPreview();
      }
      ruler.addEventListener("pointerdown", function (e) {
        stopPlayback();
        ruler.setPointerCapture(e.pointerId);
        scrubFromEvent(e);
        function onM(ev) { scrubFromEvent(ev); }
        function onU() { ruler.removeEventListener("pointermove", onM); ruler.removeEventListener("pointerup", onU); }
        ruler.addEventListener("pointermove", onM);
        ruler.addEventListener("pointerup", onU);
      });
      tlInner.appendChild(ruler);

      // Lanes
      project.tracks.forEach(function (tr) {
        var lane = el("div", { class: "ssmm-lane lane-" + tr.type });
        project.clips.forEach(function (clip) {
          if (clip.trackId !== tr.id) return;
          var dur = clipDuration(clip);
          var clipEl = el("div", {
            class: "ssmm-clip clip-" + tr.type + (clip.id === selectedClipId ? " selected" : ""),
            style: "left:" + (clip.timelineStart * pxPerSec) + "px;width:" + Math.max(18, dur * pxPerSec) + "px;",
            text: clip.label || (clip.kind === "text" ? clip.text.content : "Clip"),
            onClick: function (e) {
              e.stopPropagation();
              if (tool === "razor") {
                var rect = tlInner.getBoundingClientRect();
                var cutT = (e.clientX - rect.left) / pxPerSec;
                splitClipAt(clip.id, cutT);
                return;
              }
              selectedClipId = clip.id;
              renderInspector();
              renderTimeline();
              window.Ultima.Sound.click();
            }
          });

          // Move clip drag
          clipEl.addEventListener("pointerdown", function (e) {
            if (tool === "razor" || e.target.classList.contains("ssmm-trim")) return;
            e.stopPropagation();
            selectedClipId = clip.id;
            renderInspector();
            pushUndo();
            dragClip = { clip: clip, sx: e.clientX, origStart: clip.timelineStart };
            clipEl.setPointerCapture(e.pointerId);
            function onM(ev) {
              if (!dragClip) return;
              var nt = Math.max(0, dragClip.origStart + (ev.clientX - dragClip.sx) / pxPerSec);
              if (project.settings.snapEnabled) nt = Math.round(nt * 4) / 4;
              dragClip.clip.timelineStart = nt;
              clipEl.style.left = (nt * pxPerSec) + "px";
              drawPreview();
            }
            function onU() {
              dragClip = null;
              clipEl.removeEventListener("pointermove", onM);
              clipEl.removeEventListener("pointerup", onU);
              renderTimeline();
            }
            clipEl.addEventListener("pointermove", onM);
            clipEl.addEventListener("pointerup", onU);
          });

          // Right trim/stretch handle
          var trimR = el("div", { class: "ssmm-trim ssmm-trim-r" });
          trimR.addEventListener("pointerdown", function (e) {
            e.stopPropagation();
            e.preventDefault();
            pushUndo();
            var sx = e.clientX;
            var origEnd = clip.sourceEnd;
            trimR.setPointerCapture(e.pointerId);
            function onM(ev) {
              var newEnd = Math.max(clip.sourceStart + 0.2, origEnd + (ev.clientX - sx) / pxPerSec);
              clip.sourceEnd = Math.round(newEnd * 20) / 20;
              clipEl.style.width = Math.max(18, clipDuration(clip) * pxPerSec) + "px";
              drawPreview();
            }
            function onU() {
              trimR.removeEventListener("pointermove", onM);
              trimR.removeEventListener("pointerup", onU);
              renderTimeline();
            }
            trimR.addEventListener("pointermove", onM);
            trimR.addEventListener("pointerup", onU);
          });
          clipEl.appendChild(trimR);
          lane.appendChild(clipEl);
        });
        tlInner.appendChild(lane);
      });

      playheadLine.style.left = (playhead * pxPerSec) + "px";
      tlInner.appendChild(playheadLine);
    }

    function renderAll() {
      renderCollections();
      renderInspector();
      renderTimeline();
      drawPreview();
    }

    function loadProjectFile(fileId) {
      window.Ultima.FS.readAsync(fileId).then(function (f) {
        if (!f || !f.content) return;
        var data = JSON.parse(f.content);
        if (!data || !Array.isArray(data.tracks) || !Array.isArray(data.clips)) {
          throw new Error("Invalid .ssmm project file.");
        }
        stopPlayback();
        activeFileId = f.id;
        project = data;
        project.media = (data.media || []).map(function (m) { return Object.assign({}, m); });
        project.media.forEach(function (m) { if (m.url) ensureMediaElement(m); });
        selectedClipId = project.clips[0] ? project.clips[0].id : null;
        aspectSelect.value = (project.settings && project.settings.aspectRatio) || "16:9";
        previewCanvas.width = (project.settings && project.settings.width) || 640;
        previewCanvas.height = (project.settings && project.settings.height) || 360;
        renderAll();
        window.Ultima.OS.toast("Opened " + f.name);
      }).catch(function (err) {
        window.Ultima.OS.toast("Could not open .ssmm: " + err.message);
      });
    }

    function onKeyDown(e) {
      if (!container.isConnected) return;
      var tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") { e.preventDefault(); startPlayback(); }
      else if (e.key === "t" || e.key === "T") addTextClip(false);
      else if (e.key === "s" || e.key === "S") splitAtPlayhead();
      else if (e.key === "v" || e.key === "V") setTool("select");
      else if (e.key === "c" || e.key === "C") setTool("razor");
      else if (e.key === "Delete") deleteSelectedClip(e.shiftKey);
      else if (e.key === ",") { stopPlayback(); playhead = Math.max(0, playhead - 1 / 24); syncMediaElements(false); drawPreview(); }
      else if (e.key === ".") { stopPlayback(); playhead = Math.min(getTotalDuration(), playhead + 1 / 24); syncMediaElements(false); drawPreview(); }
    }
    document.addEventListener("keydown", onKeyDown);

    container.appendChild(el("div", { class: "ssmm-layout" }, [
      toolbar,
      fsPickerBar,
      el("div", { class: "ssmm-top" }, [binPanel, monitorPanel, inspectorPanel]),
      el("div", { class: "ssmm-tl-wrap" }, [
        el("div", { class: "ssmm-tl-bar" }, [
          el("span", { text: "Timeline", style: "font-weight:800;font-size:11px;" }),
          btnSnap,
          el("button", { type: "button", class: "ui-btn", text: "Zoom −", onClick: function () { zoomTimeline(0.75); } }),
          zoomLbl,
          el("button", { type: "button", class: "ui-btn", text: "Zoom +", onClick: function () { zoomTimeline(1.33); } })
        ]),
        el("div", { class: "ssmm-tl-body" }, [tlHeaders, tlScroll])
      ]),
      el("div", { class: "app-statusbar" }, [
        el("span", { text: "Space: Play • V: Select • C: Razor • S: Split • Drag preview to move clip/text" }),
        el("span", { text: "SunSoft Movie Maker (SSMM)" })
      ])
    ]));

    renderAll();
    if (activeFileId) loadProjectFile(activeFileId);

    return function () {
      stopPlayback();
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onDocClick);
      createdUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    };
  }

  window.Ultima.SSMM = {
    render: render,
    formatTimecode: formatTimecode
  };
})();
