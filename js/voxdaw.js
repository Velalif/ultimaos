/* =========================================================================
   UltimaOS VoxDAW Synth
   Multi-Track Piano Roll DAW + Formant Vocal Synth + Custom Voice Samples
   - Saves/opens .vox JSON projects in UltimaOS/Projects/
   - Exports real 16-bit stereo .wav audio to UltimaOS/Music/ (for BoomBox!)
   - Supports loading UTAU-style syllable .wav/.mp3/.ogg clips (e.g. a.wav, la.wav)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var MELODIC_TOP = 72;    // C5
  var MELODIC_BOTTOM = 48; // C3
  var DRUM_LANES = [
    { midi: 39, label: "Clap" },
    { midi: 42, label: "Hi-Hat" },
    { midi: 38, label: "Snare" },
    { midi: 36, label: "Kick" }
  ];

  var FORMANTS = {
    a: [730, 1090, 2440],
    i: [270, 2290, 3010],
    u: [300, 870, 2240],
    e: [530, 1840, 2480],
    o: [570, 840, 2410]
  };

  var TRACK_COLORS = {
    vocal: "#f5b82e",
    piano: "#4b94eb",
    chip: "#9b59b6",
    bass: "#4c9a42",
    pad: "#e884a4",
    drums: "#e05a47"
  };

  var TRACK_LABELS = {
    vocal: "Vocal",
    piano: "Piano",
    chip: "Chiptune",
    bass: "Bass",
    pad: "Soft Pad",
    drums: "Drums"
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
    return (prefix || "n") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function formatTime(totalSec) {
    var safe = Math.max(0, Number(totalSec) || 0);
    var totalMs = Math.round(safe * 1000);
    var mins = Math.floor(totalMs / 60000);
    var secs = Math.floor((totalMs % 60000) / 1000);
    var ms = totalMs % 1000;
    return mins + ":" + String(secs).padStart(2, "0") + "." + String(ms).padStart(3, "0");
  }

  function formatTimeShort(totalSec) {
    var safe = Math.max(0, Number(totalSec) || 0);
    var tenths = Math.round(safe * 10);
    var mins = Math.floor(tenths / 600);
    var secs = Math.floor((tenths % 600) / 10);
    var d = tenths % 10;
    return mins + ":" + String(secs).padStart(2, "0") + "." + d;
  }

  function midiToName(m) {
    var octave = Math.floor(m / 12) - 1;
    return NOTE_NAMES[m % 12] + octave;
  }

  function isBlackKey(m) {
    var n = m % 12;
    return n === 1 || n === 3 || n === 6 || n === 8 || n === 10;
  }

  function parseLyric(raw) {
    var s = String(raw || "la").trim().toLowerCase().replace(/[^a-z]/g, "");
    if (!s) return { raw: "la", consonant: "l", vowel: "a" };
    var vowelIdx = -1;
    for (var i = 0; i < s.length; i++) {
      if ("aiueo".indexOf(s[i]) !== -1) { vowelIdx = i; break; }
    }
    if (vowelIdx === -1) {
      return { raw: s, consonant: s, vowel: "a" };
    }
    return {
      raw: s,
      consonant: s.slice(0, vowelIdx),
      vowel: s[vowelIdx]
    };
  }

  function createNoiseBuffer(ctx, durationSec) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function scheduleNote(ctx, dest, noiseBuf, track, note, startTime, durationSec, voicebank) {
    var vol = Math.max(0.01, (track.volume != null ? track.volume : 0.8));
    var freq = midiToFreq(note.midi);
    var dur = Math.max(0.05, durationSec);

    if (track.type === "drums") {
      var nb = noiseBuf || createNoiseBuffer(ctx, 0.3);
      if (note.midi === 36) {
        // Kick
        var ko = ctx.createOscillator();
        var kg = ctx.createGain();
        ko.type = "sine";
        ko.frequency.setValueAtTime(145, startTime);
        ko.frequency.exponentialRampToValueAtTime(42, startTime + 0.14);
        kg.gain.setValueAtTime(vol * 0.72, startTime);
        kg.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);
        ko.connect(kg);
        kg.connect(dest);
        ko.start(startTime);
        ko.stop(startTime + 0.24);
      } else if (note.midi === 38) {
        // Snare
        var sn = ctx.createBufferSource();
        sn.buffer = nb;
        var sf = ctx.createBiquadFilter();
        sf.type = "bandpass";
        sf.frequency.setValueAtTime(1900, startTime);
        sf.Q.value = 0.8;
        var sg = ctx.createGain();
        sg.gain.setValueAtTime(vol * 0.42, startTime);
        sg.gain.exponentialRampToValueAtTime(0.001, startTime + 0.16);
        sn.connect(sf);
        sf.connect(sg);
        sg.connect(dest);
        sn.start(startTime);
        sn.stop(startTime + 0.18);

        var so = ctx.createOscillator();
        var sog = ctx.createGain();
        so.type = "triangle";
        so.frequency.setValueAtTime(210, startTime);
        so.frequency.exponentialRampToValueAtTime(110, startTime + 0.08);
        sog.gain.setValueAtTime(vol * 0.28, startTime);
        sog.gain.exponentialRampToValueAtTime(0.001, startTime + 0.1);
        so.connect(sog);
        sog.connect(dest);
        so.start(startTime);
        so.stop(startTime + 0.11);
      } else if (note.midi === 42) {
        // Hi-Hat
        var hh = ctx.createBufferSource();
        hh.buffer = nb;
        var hf = ctx.createBiquadFilter();
        hf.type = "highpass";
        hf.frequency.setValueAtTime(6500, startTime);
        var hg = ctx.createGain();
        hg.gain.setValueAtTime(vol * 0.24, startTime);
        hg.gain.exponentialRampToValueAtTime(0.001, startTime + 0.065);
        hh.connect(hf);
        hf.connect(hg);
        hg.connect(dest);
        hh.start(startTime);
        hh.stop(startTime + 0.08);
      } else {
        // Clap
        [0, 0.014, 0.028].forEach(function (off, idx) {
          var cl = ctx.createBufferSource();
          cl.buffer = nb;
          var cf = ctx.createBiquadFilter();
          cf.type = "bandpass";
          cf.frequency.setValueAtTime(1200 + idx * 250, startTime + off);
          cf.Q.value = 1.4;
          var cg = ctx.createGain();
          cg.gain.setValueAtTime(vol * 0.3, startTime + off);
          cg.gain.exponentialRampToValueAtTime(0.001, startTime + off + 0.09);
          cl.connect(cf);
          cf.connect(cg);
          cg.connect(dest);
          cl.start(startTime + off);
          cl.stop(startTime + off + 0.11);
        });
      }
      return;
    }

    if (track.type === "vocal") {
      var parsed = parseLyric(note.lyric);
      // 1) Custom loaded UTAU-style voice sample match
      if (voicebank && voicebank.samples) {
        var sampleBuf = voicebank.samples[parsed.raw] || voicebank.samples[parsed.vowel];
        if (sampleBuf) {
          var bs = ctx.createBufferSource();
          bs.buffer = sampleBuf;
          bs.playbackRate.setValueAtTime(freq / midiToFreq(voicebank.baseMidi || 60), startTime);
          var bg = ctx.createGain();
          bg.gain.setValueAtTime(0.001, startTime);
          bg.gain.linearRampToValueAtTime(vol * 0.72, startTime + 0.02);
          bg.gain.setValueAtTime(vol * 0.68, startTime + Math.max(0.03, dur - 0.05));
          bg.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.03);
          bs.connect(bg);
          bg.connect(dest);
          bs.start(startTime);
          bs.stop(startTime + dur + 0.05);
          return;
        }
      }

      // 2) Built-in Formant Vocal Synthesizer
      var fSet = FORMANTS[parsed.vowel] || FORMANTS.a;
      var masterG = ctx.createGain();
      masterG.gain.setValueAtTime(0.001, startTime);
      masterG.gain.linearRampToValueAtTime(vol * 0.52, startTime + 0.03);
      masterG.gain.setValueAtTime(vol * 0.48, startTime + Math.max(0.04, dur - 0.05));
      masterG.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.04);
      masterG.connect(dest);

      // Leading consonant noise burst
      if (parsed.consonant) {
        var isSharp = /^(sh|ch|s|f|h|t|k|p)/.test(parsed.consonant);
        var cDur = isSharp ? 0.048 : 0.026;
        var cn = ctx.createBufferSource();
        cn.buffer = noiseBuf || createNoiseBuffer(ctx, 0.12);
        var cf2 = ctx.createBiquadFilter();
        cf2.type = isSharp ? "highpass" : "lowpass";
        cf2.frequency.setValueAtTime(isSharp ? 2600 : 750, startTime);
        var cg2 = ctx.createGain();
        cg2.gain.setValueAtTime(vol * (isSharp ? 0.24 : 0.14), startTime);
        cg2.gain.exponentialRampToValueAtTime(0.001, startTime + cDur);
        cn.connect(cf2);
        cf2.connect(cg2);
        cg2.connect(dest);
        cn.start(startTime);
        cn.stop(startTime + cDur + 0.02);
      }

      // Warm glottal source + subtle 5.2 Hz vibrato
      var oscMain = ctx.createOscillator();
      var oscSub = ctx.createOscillator();
      oscMain.type = "sawtooth";
      oscSub.type = "triangle";
      oscMain.frequency.setValueAtTime(freq, startTime);
      oscSub.frequency.setValueAtTime(freq, startTime);

      var vib = ctx.createOscillator();
      var vibG = ctx.createGain();
      vib.frequency.setValueAtTime(5.2, startTime);
      vibG.gain.setValueAtTime(0, startTime);
      vibG.gain.linearRampToValueAtTime(Math.min(4.2, freq * 0.012), startTime + Math.min(0.28, dur * 0.6));
      vib.connect(vibG);
      vibG.connect(oscMain.frequency);
      vibG.connect(oscSub.frequency);

      var mix = ctx.createGain();
      var subG = ctx.createGain();
      subG.gain.value = 0.45;
      oscMain.connect(mix);
      oscSub.connect(subG);
      subG.connect(mix);

      var weights = [1.0, 0.65, 0.35];
      var qs = [5.5, 7.0, 8.0];
      fSet.forEach(function (ff, fi) {
        var bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(ff, startTime);
        bp.Q.value = qs[fi];
        var fg = ctx.createGain();
        fg.gain.value = weights[fi];
        mix.connect(bp);
        bp.connect(fg);
        fg.connect(masterG);
      });

      oscMain.start(startTime);
      oscSub.start(startTime);
      vib.start(startTime);
      var stopAt = startTime + dur + 0.06;
      oscMain.stop(stopAt);
      oscSub.stop(stopAt);
      vib.stop(stopAt);
      return;
    }

    if (track.type === "piano") {
      var po1 = ctx.createOscillator();
      var po2 = ctx.createOscillator();
      var pg = ctx.createGain();
      var pg2 = ctx.createGain();
      po1.type = "triangle";
      po2.type = "sine";
      po1.frequency.setValueAtTime(freq, startTime);
      po2.frequency.setValueAtTime(freq * 2, startTime);
      pg2.gain.value = 0.22;
      pg.gain.setValueAtTime(0.001, startTime);
      pg.gain.linearRampToValueAtTime(vol * 0.32, startTime + 0.01);
      pg.gain.exponentialRampToValueAtTime(vol * 0.14, startTime + Math.min(0.18, dur));
      pg.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.06);
      po1.connect(pg);
      po2.connect(pg2);
      pg2.connect(pg);
      pg.connect(dest);
      po1.start(startTime);
      po2.start(startTime);
      po1.stop(startTime + dur + 0.08);
      po2.stop(startTime + dur + 0.08);
      return;
    }

    if (track.type === "chip") {
      var co = ctx.createOscillator();
      var cg3 = ctx.createGain();
      co.type = "square";
      co.frequency.setValueAtTime(freq, startTime);
      cg3.gain.setValueAtTime(0.001, startTime);
      cg3.gain.linearRampToValueAtTime(vol * 0.14, startTime + 0.008);
      cg3.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.02);
      co.connect(cg3);
      cg3.connect(dest);
      co.start(startTime);
      co.stop(startTime + dur + 0.04);
      return;
    }

    if (track.type === "bass") {
      var bo = ctx.createOscillator();
      var bsub = ctx.createOscillator();
      var bf = ctx.createBiquadFilter();
      var bg2 = ctx.createGain();
      bo.type = "sawtooth";
      bsub.type = "sine";
      bo.frequency.setValueAtTime(freq, startTime);
      bsub.frequency.setValueAtTime(freq * 0.5, startTime);
      bf.type = "lowpass";
      bf.frequency.setValueAtTime(520, startTime);
      bg2.gain.setValueAtTime(0.001, startTime);
      bg2.gain.linearRampToValueAtTime(vol * 0.3, startTime + 0.015);
      bg2.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.04);
      bo.connect(bf);
      bsub.connect(bf);
      bf.connect(bg2);
      bg2.connect(dest);
      bo.start(startTime);
      bsub.start(startTime);
      bo.stop(startTime + dur + 0.06);
      bsub.stop(startTime + dur + 0.06);
      return;
    }

    // Soft Pad
    [-6, 6].forEach(function (det) {
      var pao = ctx.createOscillator();
      var pag = ctx.createGain();
      pao.type = "triangle";
      pao.frequency.setValueAtTime(freq, startTime);
      pao.detune.value = det;
      pag.gain.setValueAtTime(0.001, startTime);
      pag.gain.linearRampToValueAtTime(vol * 0.16, startTime + Math.min(0.14, dur * 0.4));
      pag.gain.exponentialRampToValueAtTime(0.001, startTime + dur + 0.18);
      pao.connect(pag);
      pag.connect(dest);
      pao.start(startTime);
      pao.stop(startTime + dur + 0.22);
    });
  }

  /* Pure-JS 16-bit PCM Stereo WAV Encoder */
  function encodeAudioBufferToWav(audioBuffer) {
    var numCh = Math.min(2, audioBuffer.numberOfChannels || 1);
    var sampleRate = audioBuffer.sampleRate || 44100;
    var numFrames = audioBuffer.length;
    var bytesPerSample = 2;
    var blockAlign = numCh * bytesPerSample;
    var dataSize = numFrames * blockAlign;
    var buf = new ArrayBuffer(44 + dataSize);
    var view = new DataView(buf);

    function writeStr(off, s) {
      for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    }

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numCh, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);

    var channels = [];
    for (var c = 0; c < numCh; c++) channels.push(audioBuffer.getChannelData(c));
    var offset = 44;
    for (var i = 0; i < numFrames; i++) {
      for (var ch = 0; ch < numCh; ch++) {
        var sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  function createDefaultProject() {
    return {
      title: "Sunflower Song.vox",
      bpm: 120,
      bars: 4,
      tracks: [
        { id: "t1", name: "Lead Vocals", type: "vocal", color: TRACK_COLORS.vocal, volume: 0.85, muted: false, solo: false, notes: [] },
        { id: "t2", name: "Sun Keys", type: "piano", color: TRACK_COLORS.piano, volume: 0.72, muted: false, solo: false, notes: [] },
        { id: "t3", name: "Meadow Bass", type: "bass", color: TRACK_COLORS.bass, volume: 0.75, muted: false, solo: false, notes: [] },
        { id: "t4", name: "Beat Box", type: "drums", color: TRACK_COLORS.drums, volume: 0.80, muted: false, solo: false, notes: [] }
      ]
    };
  }

  function createDemoProject() {
    var p = createDefaultProject();
    // Cute 4-bar C-major sunflower melody
    p.tracks[0].notes = [
      { id: uid(), midi: 64, step: 0, len: 2, lyric: "la" },
      { id: uid(), midi: 67, step: 2, len: 2, lyric: "la" },
      { id: uid(), midi: 69, step: 4, len: 4, lyric: "su" },
      { id: uid(), midi: 67, step: 8, len: 2, lyric: "n" },
      { id: uid(), midi: 64, step: 10, len: 2, lyric: "shi" },
      { id: uid(), midi: 62, step: 12, len: 4, lyric: "ne" },

      { id: uid(), midi: 60, step: 16, len: 2, lyric: "la" },
      { id: uid(), midi: 64, step: 18, len: 2, lyric: "la" },
      { id: uid(), midi: 67, step: 20, len: 4, lyric: "o" },
      { id: uid(), midi: 65, step: 24, len: 2, lyric: "mi" },
      { id: uid(), midi: 64, step: 26, len: 2, lyric: "so" },
      { id: uid(), midi: 62, step: 28, len: 4, lyric: "a" },

      { id: uid(), midi: 64, step: 32, len: 2, lyric: "la" },
      { id: uid(), midi: 67, step: 34, len: 2, lyric: "la" },
      { id: uid(), midi: 72, step: 36, len: 4, lyric: "hi" },
      { id: uid(), midi: 71, step: 40, len: 2, lyric: "sa" },
      { id: uid(), midi: 69, step: 42, len: 2, lyric: "ne" },
      { id: uid(), midi: 67, step: 44, len: 4, lyric: "o" },

      { id: uid(), midi: 69, step: 48, len: 4, lyric: "a" },
      { id: uid(), midi: 67, step: 52, len: 2, lyric: "e" },
      { id: uid(), midi: 64, step: 54, len: 2, lyric: "i" },
      { id: uid(), midi: 60, step: 56, len: 8, lyric: "o" }
    ];
    // Piano chords (C, Am, F, G)
    var chords = [
      { step: 0, midis: [60, 64, 67] },
      { step: 8, midis: [60, 64, 67] },
      { step: 16, midis: [57, 60, 64] },
      { step: 24, midis: [57, 60, 64] },
      { step: 32, midis: [53, 57, 60] },
      { step: 40, midis: [53, 57, 60] },
      { step: 48, midis: [55, 59, 62] },
      { step: 56, midis: [60, 64, 67] }
    ];
    chords.forEach(function (ch) {
      ch.midis.forEach(function (m) {
        p.tracks[1].notes.push({ id: uid(), midi: m, step: ch.step, len: 6, lyric: "" });
      });
    });
    // Bassline
    [
      [48, 0], [48, 4], [48, 8], [55, 12],
      [48, 16], [48, 20], [52, 24], [55, 28],
      [53, 32], [53, 36], [52, 40], [48, 44],
      [55, 48], [55, 52], [48, 56], [48, 60]
    ].forEach(function (b) {
      p.tracks[2].notes.push({ id: uid(), midi: b[0], step: b[1], len: 3, lyric: "" });
    });
    // Drums (Kick/Snare/Hi-Hat)
    for (var s = 0; s < 64; s += 2) {
      p.tracks[3].notes.push({ id: uid(), midi: 42, step: s, len: 1, lyric: "" });
      if (s % 8 === 0) p.tracks[3].notes.push({ id: uid(), midi: 36, step: s, len: 1, lyric: "" });
      if (s % 8 === 4) p.tracks[3].notes.push({ id: uid(), midi: 38, step: s, len: 1, lyric: "" });
      if (s % 16 === 14) p.tracks[3].notes.push({ id: uid(), midi: 39, step: s, len: 1, lyric: "" });
    }
    return p;
  }

  /* =====================================================================
     VOXDAW UI RENDERER
     ===================================================================== */
  function render(container, args) {
    var project = createDefaultProject();
    var activeFileId = (args && args.fileId) || null;
    var activeTrackId = project.tracks[0].id;
    var selectedNoteId = null;
    var defaultLen = 2;
    var defaultLyric = "la";
    var editMode = "draw"; // "draw" | "erase"
    var looping = true;
    var followPlayhead = true;
    var playing = false;
    var playheadStep = 0;
    var playTimer = null;
    var liveCtx = null;
    var liveNoise = null;
    var voicebank = { name: "Built-in Formant", baseMidi: 60, samples: {} };
    var STEP_W = 26;
    var ROW_H = 22;

    var sharedCtx = false;
    function ensureAudioCtx() {
      if (!liveCtx) {
        if (window.Ultima.Sound && typeof window.Ultima.Sound.getContext === "function") {
          liveCtx = window.Ultima.Sound.getContext();
          sharedCtx = !!liveCtx;
        }
        if (!liveCtx) {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          liveCtx = new AC();
          sharedCtx = false;
        }
        liveNoise = createNoiseBuffer(liveCtx, 0.35);
      }
      if (liveCtx.state === "suspended") liveCtx.resume().catch(function () {});
      return liveCtx;
    }

    function getAudioOut(ac) {
      return (window.Ultima.Sound && typeof window.Ultima.Sound.getMasterBus === "function" && window.Ultima.Sound.getMasterBus()) || ac.destination;
    }

    function getActiveTrack() {
      return project.tracks.find(function (t) { return t.id === activeTrackId; }) || project.tracks[0];
    }

    function getTotalSteps() {
      return (project.bars || 4) * 16;
    }

    function isTrackAudible(track) {
      var anySolo = project.tracks.some(function (t) { return t.solo; });
      if (anySolo) return !!track.solo;
      return !track.muted;
    }

    function previewNote(track, note) {
      var ac = ensureAudioCtx();
      if (!ac) return;
      var stepSec = 60 / (project.bpm || 120) / 4;
      scheduleNote(ac, getAudioOut(ac), liveNoise, track, note, ac.currentTime, Math.max(0.16, note.len * stepSec), voicebank);
    }

    function getStepSec() {
      return 60 / (project.bpm || 120) / 4;
    }

    function updateTimeReadout(stepOverride) {
      if (!timeReadoutEl) return;
      var stepSec = getStepSec();
      var totalSec = getTotalSteps() * stepSec;
      var curStep = stepOverride != null ? stepOverride : (playing ? playheadStep : 0);
      timeReadoutEl.textContent = formatTime(curStep * stepSec) + " / " + formatTime(totalSec);
    }

    function stopPlayback() {
      playing = false;
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      btnPlay.innerHTML = "&#9654; Play";
      playheadEl.classList.add("hidden");
      updateTimeReadout(0);
    }

    function startPlayback() {
      var ac = ensureAudioCtx();
      if (!ac) {
        window.Ultima.OS.toast("Web Audio is unavailable in this browser.");
        return;
      }
      stopPlayback();
      playing = true;
      playheadStep = 0;
      btnPlay.innerHTML = "&#9632; Stop";
      playheadEl.classList.remove("hidden");

      var stepSec = 60 / (project.bpm || 120) / 4;
      function tick() {
        if (!playing) return;
        var total = getTotalSteps();
        if (playheadStep >= total) {
          if (looping) playheadStep = 0;
          else { stopPlayback(); return; }
        }
        playheadEl.style.left = (playheadStep * STEP_W) + "px";
        updateTimeReadout(playheadStep);
        if (followPlayhead) {
          var playX = playheadStep * STEP_W;
          var visibleW = Math.max(120, rollScroll.clientWidth - 56);
          if (playheadStep === 0) {
            rollScroll.scrollLeft = 0;
          } else if (playX > rollScroll.scrollLeft + visibleW - 64 || playX < rollScroll.scrollLeft) {
            rollScroll.scrollLeft = Math.max(0, playX - Math.floor(visibleW * 0.25));
          }
        }
        var now = ac.currentTime;
        project.tracks.forEach(function (tr) {
          if (!isTrackAudible(tr)) return;
          tr.notes.forEach(function (n) {
            if (n.step === playheadStep) {
              scheduleNote(ac, getAudioOut(ac), liveNoise, tr, n, now, n.len * stepSec, voicebank);
            }
          });
        });
        playheadStep++;
      }

      tick();
      playTimer = setInterval(tick, stepSec * 1000);
    }

    /* ---------------- Top Transport Toolbar ---------------- */
    var titleInput = el("input", {
      class: "ui-input",
      type: "text",
      value: project.title,
      style: "width:140px;"
    });

    var btnPlay = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#9654; Play",
      onClick: function () { if (playing) stopPlayback(); else startPlayback(); }
    });

    var btnLoop = el("button", {
      type: "button",
      class: "ui-btn active",
      text: "Loop",
      onClick: function () {
        looping = !looping;
        btnLoop.classList.toggle("active", looping);
      }
    });

    var btnFollow = el("button", {
      type: "button",
      class: "ui-btn active",
      title: "Auto-scroll the piano roll to follow the playhead",
      text: "Follow",
      onClick: function () {
        followPlayhead = !followPlayhead;
        btnFollow.classList.toggle("active", followPlayhead);
      }
    });

    var bpmInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "60",
      max: "200",
      value: String(project.bpm),
      style: "width:54px;",
      onChange: function () {
        project.bpm = Math.max(60, Math.min(200, Math.round(Number(bpmInput.value) || 120)));
        bpmInput.value = String(project.bpm);
        updateTimeReadout();
        renderRoll();
        if (playing) startPlayback();
      }
    });

    function setBars(val) {
      var clamped = Math.max(1, Math.min(64, Math.round(Number(val) || 4)));
      project.bars = clamped;
      barsInput.value = String(clamped);
      updateTimeReadout();
      renderRoll();
    }

    var barsInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "1",
      max: "64",
      value: String(project.bars),
      style: "width:50px;",
      title: "Custom song length (1 to 64 bars)",
      onChange: function () { setBars(barsInput.value); }
    });

    var timeReadoutEl = el("span", {
      class: "vox-time-readout",
      text: "0:00.000 / 0:08.000",
      title: "Current position / Total song duration"
    });

    var btnSaveVox = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128190; Save .vox",
      onClick: function () {
        var existingInit = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
        var defFolder = (existingInit && existingInit.folder) || "Projects";
        var defName = titleInput.value.trim() || "Untitled.vox";
        window.Ultima.UI.saveFileDialog({
          title: "Save VoxDAW Project (.vox)",
          defaultFolder: defFolder,
          defaultName: defName,
          extension: ".vox",
          okLabel: "Save"
        }).then(function (res) {
          if (!res) return;
          var fname = res.name;
          if (!/\.vox$/i.test(fname)) fname += ".vox";
          titleInput.value = fname;
          project.title = fname;
          var existing = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
          var targetId = (existing && existing.folder === res.folder && existing.name.toLowerCase() === fname.toLowerCase()) ? activeFileId : null;
          window.Ultima.FS.writeAsync(res.folder, fname, "text", JSON.stringify(project, null, 2), targetId)
            .then(function (saved) {
              activeFileId = saved.id;
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Saved " + saved.name + " to " + (saved.folder || res.folder) + "/!");
            })
            .catch(function (err) { window.Ultima.OS.toast(err.message); });
        });
      }
    });

    var btnExportWav = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#127925; Export WAV",
      title: "Render song to real 16-bit .wav inside UltimaOS/Music/",
      onClick: function () {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OAC) {
          window.Ultima.OS.toast("OfflineAudioContext unavailable in this browser.");
          return;
        }
        btnExportWav.disabled = true;
        btnExportWav.textContent = "Rendering...";
        var sampleRate = 44100;
        var stepSec = 60 / (project.bpm || 120) / 4;
        var totalSec = getTotalSteps() * stepSec + 0.6;
        var offCtx = new OAC(2, Math.ceil(totalSec * sampleRate), sampleRate);
        var offNoise = createNoiseBuffer(offCtx, 0.35);

        project.tracks.forEach(function (tr) {
          if (!isTrackAudible(tr)) return;
          tr.notes.forEach(function (n) {
            scheduleNote(offCtx, offCtx.destination, offNoise, tr, n, n.step * stepSec, n.len * stepSec, voicebank);
          });
        });

        offCtx.startRendering().then(function (rendered) {
          var wavBlob = encodeAudioBufferToWav(rendered);
          var reader = new FileReader();
          reader.onload = function () {
            var base = (titleInput.value.trim() || "VoxDAW_Song").replace(/\.vox$/i, "");
            var fname = base + ".wav";
            window.Ultima.FS.writeAsync("Music", fname, "audio", reader.result, null)
              .then(function () {
                btnExportWav.disabled = false;
                btnExportWav.innerHTML = "&#127925; Export WAV";
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Exported " + fname + " to Music/! Open in BoomBox!");
              })
              .catch(function (err) {
                btnExportWav.disabled = false;
                btnExportWav.innerHTML = "&#127925; Export WAV";
                window.Ultima.OS.toast(err.message);
              });
          };
          reader.readAsDataURL(wavBlob);
        }).catch(function (err) {
          btnExportWav.disabled = false;
          btnExportWav.innerHTML = "&#127925; Export WAV";
          window.Ultima.OS.toast(err.message);
        });
      }
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      btnPlay,
      btnLoop,
      btnFollow,
      el("span", { text: "BPM:", style: "font-size:11px;font-weight:700;" }),
      bpmInput,
      el("span", { text: "Bars:", style: "font-size:11px;font-weight:700;" }),
      el("button", { type: "button", class: "ui-btn", text: "−", style: "padding:4px 7px;", onClick: function () { setBars(project.bars - 1); } }),
      barsInput,
      el("button", { type: "button", class: "ui-btn", text: "+", style: "padding:4px 7px;", onClick: function () { setBars(project.bars + 1); } }),
      timeReadoutEl,
      el("button", {
        type: "button",
        class: "ui-btn",
        text: "Demo",
        onClick: function () {
          stopPlayback();
          activeFileId = null;
          project = createDemoProject();
          activeTrackId = project.tracks[0].id;
          selectedNoteId = null;
          titleInput.value = project.title;
          bpmInput.value = String(project.bpm);
          barsInput.value = String(project.bars);
          updateTimeReadout(0);
          renderTracks();
          renderRoll();
          window.Ultima.Sound.click();
        }
      }),
      el("button", {
        type: "button",
        class: "ui-btn",
        text: "Open .vox",
        onClick: function () {
          window.Ultima.UI.openFileDialog({
            title: "Open VoxDAW Project (.vox)",
            startFolder: "Projects",
            filter: function (f) { return /\.vox$/i.test(f.name || ""); },
            okLabel: "Open"
          }).then(function (file) {
            if (!file) return;
            loadProjectFile(file.id);
          });
        }
      }),
      titleInput,
      btnSaveVox,
      btnExportWav
    ]);

    /* ---------------- Vocal / Voicebank Sub-Bar ---------------- */
    var lyricInput = el("input", {
      class: "ui-input",
      type: "text",
      value: defaultLyric,
      placeholder: "la / a / mi",
      style: "width:66px;",
      onInput: function () {
        defaultLyric = lyricInput.value || "la";
        var tr = getActiveTrack();
        if (selectedNoteId) {
          var n = tr.notes.find(function (x) { return x.id === selectedNoteId; });
          if (n) {
            n.lyric = defaultLyric;
            renderRoll();
          }
        }
      }
    });

    var lenSelect = el("select", {
      class: "ui-select",
      onChange: function () { defaultLen = Number(lenSelect.value) || 2; }
    }, [
      el("option", { value: "1", text: "1/16" }),
      el("option", { value: "2", text: "1/8", selected: "selected" }),
      el("option", { value: "4", text: "1/4" }),
      el("option", { value: "8", text: "1/2" })
    ]);

    var basePitchSelect = el("select", {
      class: "ui-select",
      title: "Root pitch of your uploaded vocal samples",
      onChange: function () { voicebank.baseMidi = Number(basePitchSelect.value) || 60; }
    }, [
      el("option", { value: "48", text: "Base: C3 (Tenor)" }),
      el("option", { value: "55", text: "Base: G3" }),
      el("option", { value: "60", text: "Base: C4 (Alto)", selected: "selected" })
    ]);

    var vbBadge = el("span", {
      class: "vox-vb-badge",
      text: "Voice: Built-in Formant"
    });

    var sampleInput = el("input", {
      type: "file",
      accept: "audio/*",
      multiple: "multiple",
      style: "display:none",
      onChange: function (e) {
        var ac = ensureAudioCtx();
        if (!ac) return;
        var list = Array.prototype.slice.call(e.target.files || []);
        if (!list.length) return;
        var loaded = 0;
        var chain = Promise.resolve();
        list.forEach(function (file) {
          chain = chain.then(function () {
            return file.arrayBuffer().then(function (ab) {
              return ac.decodeAudioData(ab);
            }).then(function (audioBuf) {
              var key = String(file.name || "").replace(/\.[^.]+$/, "").trim().toLowerCase();
              if (key) {
                voicebank.samples[key] = audioBuf;
                loaded++;
              }
            }).catch(function () {});
          });
        });
        chain.then(function () {
          var total = Object.keys(voicebank.samples).length;
          voicebank.name = total + " custom sample(s)";
          vbBadge.textContent = "Voice: " + voicebank.name;
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Loaded " + loaded + " vocal sample(s)! Use filename as note lyric (e.g. a, la, ka).");
        });
        sampleInput.value = "";
      }
    });

    var btnModeDraw = el("button", {
      type: "button",
      class: "ui-btn active",
      html: "&#9998; Draw",
      title: "Click empty grid cells to add notes",
      onClick: function () {
        editMode = "draw";
        btnModeDraw.classList.add("active");
        btnModeErase.classList.remove("active");
        window.Ultima.Sound.click();
      }
    });

    var btnModeErase = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#9003; Erase",
      title: "Tap/click any note to erase it",
      onClick: function () {
        editMode = "erase";
        btnModeErase.classList.add("active");
        btnModeDraw.classList.remove("active");
        window.Ultima.Sound.click();
      }
    });

    var subBar = el("div", { class: "vox-subbar" }, [
      btnModeDraw,
      btnModeErase,
      el("span", { text: "Lyric:", style: "font-weight:700;font-size:11px;" }),
      lyricInput,
      el("span", { text: "Len:", style: "font-weight:700;font-size:11px;" }),
      lenSelect,
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#127908; Load Voice Samples",
        title: "Upload CV syllable .wav/.mp3/.ogg clips named like a.wav, la.wav, ka.wav",
        onClick: function () { sampleInput.click(); }
      }),
      sampleInput,
      basePitchSelect,
      vbBadge
    ]);

    function deleteSelectedNote() {
      if (!selectedNoteId) return;
      var tr = getActiveTrack();
      tr.notes = tr.notes.filter(function (n) { return n.id !== selectedNoteId; });
      selectedNoteId = null;
      renderRoll();
      window.Ultima.Sound.close();
    }

    /* ---------------- Tracks Sidebar ---------------- */
    var tracksList = el("div", { class: "vox-tracks-list" });
    var addTypeSelect = el("select", { class: "ui-select", style: "flex:1;" }, [
      el("option", { value: "vocal", text: "Vocal" }),
      el("option", { value: "piano", text: "Piano" }),
      el("option", { value: "chip", text: "Chiptune" }),
      el("option", { value: "bass", text: "Bass" }),
      el("option", { value: "pad", text: "Soft Pad" }),
      el("option", { value: "drums", text: "Drums" })
    ]);
    var tracksSidebar = el("div", { class: "vox-sidebar" }, [
      el("div", { class: "vox-sidebar-head", text: "Tracks" }),
      el("div", { class: "vox-add-row" }, [
        addTypeSelect,
        el("button", {
          type: "button",
          class: "ui-btn ui-btn-primary",
          text: "+ Add",
          onClick: function () {
            var tType = addTypeSelect.value;
            var newT = {
              id: uid("t"),
              name: TRACK_LABELS[tType] + " " + (project.tracks.length + 1),
              type: tType,
              color: TRACK_COLORS[tType] || "#4b94eb",
              volume: 0.78,
              muted: false,
              solo: false,
              notes: []
            };
            project.tracks.push(newT);
            activeTrackId = newT.id;
            selectedNoteId = null;
            renderTracks();
            renderRoll();
            window.Ultima.Sound.click();
          }
        })
      ]),
      tracksList
    ]);

    function renderTracks() {
      tracksList.innerHTML = "";
      project.tracks.forEach(function (tr) {
        var row = el("div", {
          class: "vox-track-row" + (tr.id === activeTrackId ? " active" : ""),
          onClick: function () {
            activeTrackId = tr.id;
            selectedNoteId = null;
            renderTracks();
            renderRoll();
            window.Ultima.Sound.click();
          }
        }, [
          el("span", { class: "vox-track-dot", style: "background:" + tr.color }),
          el("div", { class: "vox-track-meta" }, [
            el("div", { class: "vox-track-name", text: tr.name }),
            el("div", { class: "vox-track-type", text: TRACK_LABELS[tr.type] || tr.type })
          ]),
          el("div", { class: "vox-track-btns" }, [
            el("button", {
              type: "button",
              class: "vox-mini-btn" + (tr.muted ? " is-mute" : ""),
              text: "M",
              title: "Mute",
              onClick: function (e) { e.stopPropagation(); tr.muted = !tr.muted; renderTracks(); renderRoll(); }
            }),
            el("button", {
              type: "button",
              class: "vox-mini-btn" + (tr.solo ? " is-solo" : ""),
              text: "S",
              title: "Solo",
              onClick: function (e) { e.stopPropagation(); tr.solo = !tr.solo; renderTracks(); renderRoll(); }
            }),
            el("button", {
              type: "button",
              class: "vox-mini-btn",
              text: "×",
              title: "Remove track",
              onClick: function (e) {
                e.stopPropagation();
                if (project.tracks.length <= 1) {
                  window.Ultima.OS.toast("Keep at least 1 track!");
                  return;
                }
                project.tracks = project.tracks.filter(function (x) { return x.id !== tr.id; });
                if (activeTrackId === tr.id) activeTrackId = project.tracks[0].id;
                renderTracks();
                renderRoll();
              }
            })
          ]),
          el("input", {
            type: "range",
            class: "vox-vol-slider",
            min: "0",
            max: "1",
            step: "0.05",
            value: String(tr.volume),
            onClick: function (e) { e.stopPropagation(); },
            onInput: function (e) { tr.volume = Number(e.target.value); }
          })
        ]);
        tracksList.appendChild(row);
      });
    }

    /* ---------------- Piano Roll Grid ---------------- */
    var keysCol = el("div", { class: "vox-keys-col" });
    var gridInner = el("div", { class: "vox-grid-inner" });
    var playheadEl = el("div", { class: "vox-playhead hidden" });
    var rollScroll = el("div", { class: "vox-roll-scroll" }, [
      el("div", { class: "vox-roll-body" }, [keysCol, gridInner])
    ]);

    function getRowsForTrack(tr) {
      if (tr.type === "drums") return DRUM_LANES;
      var out = [];
      for (var m = MELODIC_TOP; m >= MELODIC_BOTTOM; m--) {
        out.push({ midi: m, label: midiToName(m), black: isBlackKey(m) });
      }
      return out;
    }

    function renderRoll() {
      var tr = getActiveTrack();
      var rows = getRowsForTrack(tr);
      var totalSteps = getTotalSteps();
      var gridW = totalSteps * STEP_W;
      var gridH = rows.length * ROW_H;

      keysCol.innerHTML = "";
      keysCol.appendChild(el("div", { class: "vox-ruler-corner", text: tr.type === "drums" ? "Drum" : "Pitch" }));
      rows.forEach(function (r) {
        var key = el("button", {
          type: "button",
          class: "vox-key" + (r.black ? " is-black" : ""),
          text: r.label,
          onClick: function () {
            previewNote(tr, { midi: r.midi, len: 2, lyric: defaultLyric });
          }
        });
        keysCol.appendChild(key);
      });

      gridInner.innerHTML = "";
      gridInner.style.width = gridW + "px";
      gridInner.style.height = (gridH + 22) + "px";

      // Measure ruler with live timestamps (Bar N • M:SS.d)
      var ruler = el("div", { class: "vox-ruler" });
      var barSec = getStepSec() * 16;
      for (var b = 0; b < (project.bars || 4); b++) {
        ruler.appendChild(el("div", {
          class: "vox-ruler-bar",
          style: "left:" + (b * 16 * STEP_W) + "px;width:" + (16 * STEP_W) + "px;",
          text: "Bar " + (b + 1) + " • " + formatTimeShort(b * barSec)
        }));
      }
      ruler.appendChild(el("div", {
        class: "vox-ruler-end",
        style: "right:6px;",
        text: "End " + formatTime(getTotalSteps() * getStepSec())
      }));
      gridInner.appendChild(ruler);

      // Grid surface
      var surface = el("div", {
        class: "vox-grid-surface",
        style: "width:" + gridW + "px;height:" + gridH + "px;"
      });

      // Row stripes
      rows.forEach(function (r, ri) {
        surface.appendChild(el("div", {
          class: "vox-grid-row" + (r.black ? " is-black" : ""),
          style: "top:" + (ri * ROW_H) + "px;height:" + ROW_H + "px;"
        }));
      });

      // Ghost notes from other unmuted tracks (melodic only)
      if (tr.type !== "drums") {
        project.tracks.forEach(function (other) {
          if (other.id === tr.id || other.type === "drums" || !isTrackAudible(other)) return;
          other.notes.forEach(function (gn) {
            var rIdx = rows.findIndex(function (r) { return r.midi === gn.midi; });
            if (rIdx === -1) return;
            surface.appendChild(el("div", {
              class: "vox-ghost-note",
              style:
                "left:" + (gn.step * STEP_W) + "px;" +
                "top:" + (rIdx * ROW_H + 2) + "px;" +
                "width:" + (gn.len * STEP_W - 2) + "px;" +
                "height:" + (ROW_H - 4) + "px;" +
                "background:" + other.color + ";"
            }));
          });
        });
      }

      // Active track notes
      tr.notes.forEach(function (n) {
        var rIdx = rows.findIndex(function (r) { return r.midi === n.midi; });
        if (rIdx === -1) return;
        var noteEl = el("div", {
          class: "vox-note" + (n.id === selectedNoteId ? " selected" : ""),
          style:
            "left:" + (n.step * STEP_W + 1) + "px;" +
            "top:" + (rIdx * ROW_H + 1) + "px;" +
            "width:" + (Math.max(1, n.len) * STEP_W - 2) + "px;" +
            "height:" + (ROW_H - 2) + "px;" +
            "background:" + tr.color + ";",
          text: tr.type === "vocal" ? (n.lyric || "la") : "",
          onClick: function (e) {
            e.stopPropagation();
            if (editMode === "erase") {
              tr.notes = tr.notes.filter(function (x) { return x.id !== n.id; });
              if (selectedNoteId === n.id) selectedNoteId = null;
              renderRoll();
              window.Ultima.Sound.close();
              return;
            }
            selectedNoteId = n.id;
            if (tr.type === "vocal") lyricInput.value = n.lyric || "la";
            previewNote(tr, n);
            renderRoll();
          },
          onContextMenu: function (e) {
            e.preventDefault();
            e.stopPropagation();
            tr.notes = tr.notes.filter(function (x) { return x.id !== n.id; });
            if (selectedNoteId === n.id) selectedNoteId = null;
            renderRoll();
            window.Ultima.Sound.close();
          }
        });

        var resizeH = el("div", { class: "vox-note-resize" });
        resizeH.addEventListener("pointerdown", function (e) {
          e.stopPropagation();
          e.preventDefault();
          resizeH.setPointerCapture(e.pointerId);
          var startX = e.clientX;
          var startLen = n.len;
          function onMove(ev) {
            var deltaSteps = Math.round((ev.clientX - startX) / STEP_W);
            n.len = Math.max(1, Math.min(totalSteps - n.step, startLen + deltaSteps));
            noteEl.style.width = (n.len * STEP_W - 2) + "px";
          }
          function onUp() {
            resizeH.removeEventListener("pointermove", onMove);
            resizeH.removeEventListener("pointerup", onUp);
          }
          resizeH.addEventListener("pointermove", onMove);
          resizeH.addEventListener("pointerup", onUp);
        });
        noteEl.appendChild(resizeH);
        surface.appendChild(noteEl);
      });

      surface.addEventListener("click", function (e) {
        if (editMode === "erase") return;
        var rect = surface.getBoundingClientRect();
        var step = Math.floor((e.clientX - rect.left) / STEP_W);
        var rIdx = Math.floor((e.clientY - rect.top) / ROW_H);
        if (step < 0 || step >= totalSteps || rIdx < 0 || rIdx >= rows.length) return;
        var row = rows[rIdx];
        var len = tr.type === "drums" ? 1 : Math.min(defaultLen, totalSteps - step);
        var newNote = {
          id: uid(),
          midi: row.midi,
          step: step,
          len: Math.max(1, len),
          lyric: tr.type === "vocal" ? (lyricInput.value.trim() || "la") : ""
        };
        tr.notes.push(newNote);
        selectedNoteId = newNote.id;
        previewNote(tr, newNote);
        renderRoll();
      });

      surface.appendChild(playheadEl);
      gridInner.appendChild(surface);
    }

    function loadProjectFile(fileId) {
      window.Ultima.FS.readAsync(fileId).then(function (f) {
        if (!f || !f.content) return;
        var parsed = JSON.parse(f.content);
        if (!parsed || !Array.isArray(parsed.tracks) || !parsed.tracks.length) {
          throw new Error("Invalid .vox project file.");
        }
        stopPlayback();
        project = parsed;
        activeFileId = f.id;
        activeTrackId = project.tracks[0].id;
        selectedNoteId = null;
        titleInput.value = project.title || f.name;
        bpmInput.value = String(project.bpm || 120);
        barsInput.value = String(project.bars || 4);
        updateTimeReadout(0);
        renderTracks();
        renderRoll();
        window.Ultima.OS.toast("Opened " + f.name);
      }).catch(function (err) {
        window.Ultima.OS.toast("Could not open .vox: " + err.message);
      });
    }

    function onKeyDown(e) {
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNoteId) {
        var tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        deleteSelectedNote();
      }
    }
    document.addEventListener("keydown", onKeyDown);

    container.appendChild(
      el("div", { class: "vox-layout" }, [
        toolbar,
        subBar,
        el("div", { class: "vox-main" }, [tracksSidebar, rollScroll]),
        el("div", { class: "app-statusbar" }, [
          el("span", { text: "Draw mode adds notes • Erase mode removes notes • Drag note edge to stretch" }),
          el("span", { text: "VoxDAW Synth v2" })
        ])
      ])
    );

    updateTimeReadout(0);
    renderTracks();
    renderRoll();
    if (activeFileId) loadProjectFile(activeFileId);

    return function () {
      stopPlayback();
      document.removeEventListener("keydown", onKeyDown);
      if (liveCtx && !sharedCtx) {
        try { liveCtx.close(); } catch (e) {}
      }
      liveCtx = null;
    };
  }

  window.Ultima.VoxDAW = {
    render: render,
    encodeAudioBufferToWav: encodeAudioBufferToWav,
    midiToFreq: midiToFreq,
    formatTime: formatTime
  };
})();
