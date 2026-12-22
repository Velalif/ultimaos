/* =========================================================================
   UltimaOS Sound Engine (Pure Web Audio API - Zero External Files)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var ctx = null;
  var enabled = true;
  var activeSongTimer = null;
  var activeSongId = null;
  var activeGain = null;
  var songAnalyser = null;
  var masterBus = null;
  var recDest = null;
  var masterVolume = 0.45;
  var songLevel = 0;

  function ensureContext() {
    if (!ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (!masterBus) {
      masterBus = ctx.createGain();
      masterBus.gain.value = 1;
      masterBus.connect(ctx.destination);
      if (typeof ctx.createMediaStreamDestination === "function") {
        try {
          recDest = ctx.createMediaStreamDestination();
          masterBus.connect(recDest);
        } catch (e) {
          recDest = null;
        }
      }
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function playTone(freq, duration, type, volume, delay, endFreq) {
    if (!enabled) return;
    var ac = ensureContext();
    if (!ac) return;
    var now = ac.currentTime + (delay || 0);
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    var v = (volume || 0.14) * masterVolume;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(v, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(masterBus || ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  var SONGS = {
    "sunny-morning": {
      title: "Sunny Morning.synth",
      artist: "UltimaOS Chiptune Box",
      bpm: 118,
      notes: [
        523.25, 659.25, 783.99, 659.25, 880.00, 783.99, 659.25, 587.33,
        523.25, 587.33, 659.25, 783.99, 1046.50, 987.77, 783.99, 0,
        440.00, 523.25, 659.25, 880.00, 783.99, 659.25, 587.33, 523.25,
        587.33, 659.25, 783.99, 587.33, 523.25, 0, 523.25, 0
      ],
      bass: [
        261.63, 0, 261.63, 0, 220.00, 0, 220.00, 0,
        174.61, 0, 174.61, 0, 196.00, 0, 196.00, 0
      ],
      wave: "triangle"
    },
    "starlight-meadow": {
      title: "Starlight Meadow.synth",
      artist: "UltimaOS Chiptune Box",
      bpm: 96,
      notes: [
        659.25, 0, 587.33, 523.25, 493.88, 0, 392.00, 0,
        440.00, 523.25, 659.25, 0, 783.99, 659.25, 587.33, 0,
        523.25, 0, 659.25, 783.99, 880.00, 0, 783.99, 659.25,
        587.33, 493.88, 440.00, 392.00, 523.25, 0, 0, 0
      ],
      bass: [
        196.00, 0, 196.00, 0, 164.81, 0, 164.81, 0,
        174.61, 0, 174.61, 0, 196.00, 0, 130.81, 0
      ],
      wave: "sine"
    }
  };

  function stopSong() {
    if (activeSongTimer) {
      clearInterval(activeSongTimer);
      activeSongTimer = null;
    }
    activeSongId = null;
    songLevel = 0;
  }

  function playSong(songKey, options) {
    stopSong();
    var song = SONGS[songKey];
    if (!song) return false;
    var ac = ensureContext();
    if (!ac) return false;
    var opts = options || {};
    var shouldLoop = opts.loop !== false;
    var onEnded = typeof opts.onEnded === "function" ? opts.onEnded : null;
    var maxSteps = song.notes.length * 2;
    activeSongId = songKey;
    var stepMs = (60 / song.bpm / 2) * 1000;
    var step = 0;

    function tick() {
      if (!activeSongId) return;
      if (!shouldLoop && step >= maxSteps) {
        stopSong();
        if (onEnded) onEnded();
        return;
      }
      var note = song.notes[step % song.notes.length];
      var b = song.bass[step % song.bass.length];
      var now = ac.currentTime;
      if (!activeGain) {
        activeGain = ac.createGain();
        if (typeof ac.createAnalyser === "function") {
          songAnalyser = ac.createAnalyser();
          songAnalyser.fftSize = 256;
          songAnalyser.smoothingTimeConstant = 0.78;
          activeGain.connect(songAnalyser);
          songAnalyser.connect(masterBus || ac.destination);
        } else {
          activeGain.connect(masterBus || ac.destination);
        }
      }
      activeGain.gain.setValueAtTime(masterVolume * 0.24, now);

      if (note > 0 && enabled) {
        var o = ac.createOscillator();
        var g = ac.createGain();
        o.type = song.wave;
        o.frequency.setValueAtTime(note, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.55, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + (stepMs / 1000) * 1.4);
        o.connect(g);
        g.connect(activeGain);
        o.start(now);
        o.stop(now + (stepMs / 1000) * 1.5);
        songLevel = 0.55 + Math.random() * 0.45;
      } else {
        songLevel = Math.max(0.1, songLevel * 0.65);
      }

      if (b > 0 && enabled) {
        var ob = ac.createOscillator();
        var gb = ac.createGain();
        ob.type = "sine";
        ob.frequency.setValueAtTime(b, now);
        gb.gain.setValueAtTime(0.001, now);
        gb.gain.linearRampToValueAtTime(0.45, now + 0.02);
        gb.gain.exponentialRampToValueAtTime(0.001, now + (stepMs / 1000) * 2.2);
        ob.connect(gb);
        gb.connect(activeGain);
        ob.start(now);
        ob.stop(now + (stepMs / 1000) * 2.3);
      }
      step++;
    }

    tick();
    activeSongTimer = setInterval(tick, stepMs);
    return true;
  }

  window.Ultima.Sound = {
    isEnabled: function () { return enabled; },
    setEnabled: function (val) {
      enabled = !!val;
      if (!enabled) songLevel = 0;
    },
    setVolume: function (v) {
      masterVolume = Math.max(0, Math.min(1, v));
    },
    getVolume: function () { return masterVolume; },
    unlock: function () { ensureContext(); },
    click: function () {
      playTone(760, 0.05, "triangle", 0.14, 0, 980);
    },
    open: function () {
      playTone(523.25, 0.09, "triangle", 0.16, 0);
      playTone(783.99, 0.14, "sine", 0.16, 0.055);
    },
    close: function () {
      playTone(587.33, 0.08, "triangle", 0.12, 0);
      playTone(392.00, 0.12, "sine", 0.12, 0.05);
    },
    save: function () {
      playTone(659.25, 0.09, "sine", 0.16, 0);
      playTone(880.00, 0.11, "sine", 0.16, 0.06);
      playTone(1046.50, 0.18, "triangle", 0.16, 0.12);
    },
    error: function () {
      playTone(220, 0.12, "sawtooth", 0.09, 0, 165);
    },
    tick: function (idx) {
      var scale = [523.25, 587.33, 659.25, 783.99, 880.00, 987.77, 1046.50, 1174.66];
      playTone(scale[idx % scale.length], 0.06, "sine", 0.055, 0);
    },
    powerOn: function () {
      // Crisp tactile switch click + warm rising wake tone
      playTone(1150, 0.032, "triangle", 0.18, 0, 420);
      playTone(220, 0.24, "triangle", 0.15, 0.03, 440);
      playTone(440, 0.22, "sine", 0.09, 0.06, 659.25);
    },
    powerOff: function () {
      // Cozy descending 3-note standby chime
      playTone(587.33, 0.14, "triangle", 0.14, 0);
      playTone(493.88, 0.14, "triangle", 0.13, 0.09);
      playTone(392.00, 0.28, "sine", 0.14, 0.18);
    },
    bootChime: function () {
      // Warm sunflower major-9th bell arpeggio
      var chord = [
        { f: 392.00, d: 0.00, t: 0.55 },
        { f: 493.88, d: 0.09, t: 0.55 },
        { f: 587.33, d: 0.18, t: 0.60 },
        { f: 739.99, d: 0.27, t: 0.65 },
        { f: 880.00, d: 0.36, t: 0.78 },
        { f: 1174.66, d: 0.45, t: 0.90 }
      ];
      chord.forEach(function (n) {
        playTone(n.f, n.t, "triangle", 0.15, n.d);
        playTone(n.f * 2, n.t * 0.6, "sine", 0.06, n.d);
      });
    },
    SONGS: SONGS,
    playSong: playSong,
    stopSong: stopSong,
    getActiveSong: function () { return activeSongId; },
    getLevel: function () { return songLevel; },
    getContext: ensureContext,
    getAnalyser: function () { return songAnalyser; },
    getMasterBus: function () { ensureContext(); return masterBus; },
    getAudioStream: function () { ensureContext(); return recDest ? recDest.stream : null; }
  };
})();
