/* =========================================================================
   UltimaOS Logo & Boot Sequence (Exact {8/3} Woven Star Geometry)
   Matches user's notes1.png & notes2.gif
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  var SVG_NS = "http://www.w3.org/2000/svg";
  var CX = 100;
  var CY = 100;
  var R_OUTER = 82;
  var DEG = Math.PI / 180;
  var TAN225 = Math.tan(22.5 * DEG);
  var SIN225 = Math.sin(22.5 * DEG);
  var R_OCT = R_OUTER * TAN225; // ~33.966 (exact inner octagon circumradius)
  var R_IN = R_OUTER * SIN225;  // ~31.380 (exact inner octagon apothem)

  function fmt(n) { return n.toFixed(2); }

  function starVertex(k, radius) {
    var rad = (-112.5 + k * 45) * DEG;
    return [CX + radius * Math.cos(rad), CY + radius * Math.sin(rad)];
  }

  function facePoint(angleDeg, dist, tangentOffset) {
    var rad = angleDeg * DEG;
    var tx = -Math.sin(rad);
    var ty = Math.cos(rad);
    return [
      CX + dist * Math.cos(rad) + (tangentOffset || 0) * tx,
      CY + dist * Math.sin(rad) + (tangentOffset || 0) * ty
    ];
  }

  function getOctagonPoints(radius) {
    var pts = [];
    for (var k = 0; k < 8; k++) {
      var p = starVertex(k, radius);
      pts.push(fmt(p[0]) + "," + fmt(p[1]));
    }
    return pts.join(" ");
  }

  function getStarSegmentsMarkup() {
    var lines = [];
    for (var k = 0; k < 8; k++) {
      var p1 = starVertex(k, R_OUTER);
      var p2 = starVertex((k + 3) % 8, R_OUTER);
      lines.push(
        '<line x1="' + fmt(p1[0]) + '" y1="' + fmt(p1[1]) +
        '" x2="' + fmt(p2[0]) + '" y2="' + fmt(p2[1]) + '" />'
      );
    }
    return lines.join("");
  }

  function getStarOutlinePolygonsMarkup() {
    // Exact single-path {8/3} woven star polygon (fill-rule="nonzero")
    var order = [0, 3, 6, 1, 4, 7, 2, 5];
    var pts = [];
    for (var i = 0; i < order.length; i++) {
      var p = starVertex(order[i], R_OUTER);
      pts.push(fmt(p[0]) + "," + fmt(p[1]));
    }
    return (
      '<polygon points="' + pts.join(" ") +
      '" fill="url(#ultima-petal-grad)" fill-rule="nonzero" stroke="#2d1b0b" stroke-width="3.2" stroke-linejoin="round" />'
    );
  }

  function getWavePetalsMarkup(className) {
    // 8 small clockwise peek-a-boo triangles peeking out from behind each flat octagon edge
    var halfBase = R_OCT * Math.sin(22.5 * DEG) * 0.96;
    var peekHeight = 20;
    var petals = [];
    for (var m = 0; m < 8; m++) {
      var angle = -90 + m * 45;
      var left = facePoint(angle, R_IN - 4, -halfBase);
      var right = facePoint(angle, R_IN - 4, halfBase);
      var tip = facePoint(angle, R_IN + peekHeight, 0);
      petals.push(
        '<polygon class="' + className + '" data-petal="' + m + '" ' +
        (className === "spin-petal" ? 'style="animation-delay:' + (m * 0.12) + 's" ' : "") +
        'points="' +
        fmt(left[0]) + "," + fmt(left[1]) + " " +
        fmt(tip[0]) + "," + fmt(tip[1]) + " " +
        fmt(right[0]) + "," + fmt(right[1]) +
        '" fill="#f7c948" stroke="#2d1b0b" stroke-width="3.4" stroke-linejoin="round" />'
      );
    }
    return petals.join("");
  }

  function createDefs(idSuffix) {
    return (
      '<defs>' +
      '<radialGradient id="ultima-core-grad-' + idSuffix + '" cx="42%" cy="38%" r="65%">' +
      '<stop offset="0%" stop-color="#8c5726" />' +
      '<stop offset="65%" stop-color="#5c3818" />' +
      '<stop offset="100%" stop-color="#3c220c" />' +
      '</radialGradient>' +
      '<linearGradient id="ultima-petal-grad" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#ffe77a" />' +
      '<stop offset="55%" stop-color="#f7c948" />' +
      '<stop offset="100%" stop-color="#e3920e" />' +
      '</linearGradient>' +
      '</defs>'
    );
  }

  function createStaticSVG(size) {
    var s = size || 32;
    return (
      '<svg width="' + s + '" height="' + s + '" viewBox="0 0 200 200" xmlns="' + SVG_NS + '" aria-hidden="true">' +
      createDefs("st") +
      '<g>' + getStarOutlinePolygonsMarkup() + '</g>' +
      '<g fill="none" stroke="#2d1b0b" stroke-width="3.5" stroke-linejoin="round">' +
      getStarSegmentsMarkup() +
      '</g>' +
      '<polygon points="' + getOctagonPoints(R_OCT) + '" fill="url(#ultima-core-grad-st)" stroke="#2d1b0b" stroke-width="4" stroke-linejoin="round" />' +
      '<polygon points="' + getOctagonPoints(R_OCT * 0.72) + '" fill="none" stroke="#f7c948" stroke-width="2.2" opacity="0.65" />' +
      '</svg>'
    );
  }

  function createSpinner(size) {
    var s = size || 36;
    return (
      '<svg class="ultima-spinner" width="' + s + '" height="' + s + '" viewBox="0 0 200 200" xmlns="' + SVG_NS + '" aria-label="Loading">' +
      createDefs("sp") +
      '<g>' + getWavePetalsMarkup("spin-petal") + '</g>' +
      '<polygon points="' + getOctagonPoints(R_OCT) + '" fill="url(#ultima-core-grad-sp)" stroke="#2d1b0b" stroke-width="5" stroke-linejoin="round" />' +
      '</svg>'
    );
  }

  var bootTimer = null;

  function stopBootSequence() {
    if (bootTimer) {
      clearTimeout(bootTimer);
      bootTimer = null;
    }
  }

  function runBootSequence(containerEl, options, onDone) {
    stopBootSequence();
    var opts = options || {};
    var waveStepMs = Math.max(55, Math.min(280, Number(opts.waveStepMs) || 105));
    var cycles = Math.max(1, Math.min(5, Number(opts.cycles) || 2));
    var sunburstHoldMs = Math.max(400, Math.min(2500, Number(opts.sunburstHoldMs) || 950));
    var progressBar = document.getElementById("boot-progress-bar");
    var statusText = document.getElementById("boot-status-text");

    var svgHtml =
      '<svg class="ultima-boot-svg" width="200" height="200" viewBox="0 0 200 200" xmlns="' + SVG_NS + '">' +
      createDefs("bt") +
      '<circle class="boot-burst-ring" cx="100" cy="100" r="82" fill="none" stroke="#ffbe26" stroke-width="8" />' +
      '<g class="boot-star-burst">' +
      getStarOutlinePolygonsMarkup() +
      '<g fill="none" stroke="#2d1b0b" stroke-width="3.4" stroke-linejoin="round">' +
      getStarSegmentsMarkup() +
      '</g>' +
      '</g>' +
      '<g class="boot-wave-group">' +
      getWavePetalsMarkup("boot-petal") +
      '</g>' +
      '<g class="boot-oct-core">' +
      '<polygon points="' + getOctagonPoints(R_OCT) + '" fill="url(#ultima-core-grad-bt)" stroke="#2d1b0b" stroke-width="4.5" stroke-linejoin="round" />' +
      '<polygon points="' + getOctagonPoints(R_OCT * 0.72) + '" fill="none" stroke="#f7c948" stroke-width="2.2" opacity="0.6" />' +
      '</g>' +
      '</svg>';

    containerEl.innerHTML = svgHtml;
    var svgEl = containerEl.querySelector("svg");
    var petals = svgEl.querySelectorAll(".boot-petal");
    var totalSteps = cycles * 8;
    var step = 0;

    if (progressBar) progressBar.style.width = "0%";
    if (statusText) statusText.innerHTML = 'Loading<span class="boot-dots"></span>';

    function advance() {
      if (step < totalSteps) {
        var active = step % 8;
        var prev = (active + 7) % 8;
        for (var i = 0; i < petals.length; i++) {
          if (i === active) {
            petals[i].style.opacity = "1";
          } else if (i === prev && step > 0) {
            petals[i].style.opacity = "0.28";
          } else {
            petals[i].style.opacity = "0";
          }
        }
        var pct = Math.round(((step + 1) / totalSteps) * 100);
        if (progressBar) progressBar.style.width = pct + "%";
        if (window.Ultima.Sound && opts.playTicks !== false) {
          window.Ultima.Sound.tick(active);
        }
        step++;
        bootTimer = setTimeout(advance, waveStepMs);
      } else {
        // Trigger SUNBURST finish!
        if (progressBar) progressBar.style.width = "100%";
        if (statusText) statusText.textContent = "Welcome!";
        svgEl.classList.add("is-sunburst");
        if (window.Ultima.Sound) {
          window.Ultima.Sound.bootChime();
        }
        bootTimer = setTimeout(function () {
          bootTimer = null;
          if (typeof onDone === "function") onDone();
        }, sunburstHoldMs);
      }
    }

    advance();
  }

  window.Ultima.Logo = {
    createStaticSVG: createStaticSVG,
    createSpinner: createSpinner,
    runBootSequence: runBootSequence,
    stopBootSequence: stopBootSequence
  };
})();
