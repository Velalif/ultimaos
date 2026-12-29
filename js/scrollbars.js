/* =========================================================================
   SunScroll — Custom From-Scratch Retro Scrollbar Engine
   Replaces browser native scrollbars completely (including Firefox on Win11)
   while keeping native mouse-wheel, touch, keyboard & programmatic scrolling.
   ========================================================================= */
(function () {
  "use strict";

  if (window.SunScroll) return;

  var IGNORE_TAGS = {
    INPUT: 1, SELECT: 1, OPTION: 1, OPTGROUP: 1, IFRAME: 1,
    CANVAS: 1, SVG: 1, VIDEO: 1, AUDIO: 1, IMG: 1,
    SCRIPT: 1, STYLE: 1, LINK: 1, HR: 1, BR: 1
  };

  var ARROW_PATHS = {
    up: "M5 2 L9 8 L1 8 Z",
    down: "M1 2 L9 2 L5 8 Z",
    left: "M8 1 L8 9 L2 5 Z",
    right: "M2 1 L8 5 L2 9 Z"
  };

  var tracked = new Map(); // Element -> item
  var hosts = new Map();   // HostElement -> overlayDiv
  var rafId = 0;
  var scanNeeded = false;
  var resizeObserver = null;
  var mutationObserver = null;
  var activeDrag = null;
  var activeRepeat = null;

  function makeSvgArrow(dir) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ss-arrow");
    svg.setAttribute("viewBox", "0 0 10 10");
    svg.setAttribute("width", "9");
    svg.setAttribute("height", "9");
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", ARROW_PATHS[dir]);
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
    return svg;
  }

  function makeBtn(dir, label) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ss-btn ss-btn-" + dir;
    btn.setAttribute("tabindex", "-1");
    btn.setAttribute("aria-label", label);
    btn.appendChild(makeSvgArrow(dir));
    return btn;
  }

  function getHost(el) {
    return (
      el.closest(".spa-modal") ||
      el.closest(".xp-window") ||
      el.closest("#start-menu") ||
      el.closest("#dsi-app-modal") ||
      el.closest("#dsi-shell") ||
      el.closest(".spa-app") ||
      document.body
    );
  }

  function ensureOverlay(host) {
    var overlay = hosts.get(host);
    if (overlay && overlay.parentNode === host) return overlay;

    if (host !== document.body && getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }

    overlay = document.createElement("div");
    overlay.className = "ss-host";
    overlay.setAttribute("aria-hidden", "true");
    host.appendChild(overlay);
    hosts.set(host, overlay);
    return overlay;
  }

  function isOverflowScrollable(val) {
    return val === "auto" || val === "scroll";
  }

  function isOverflowClipping(val) {
    return val === "hidden" || val === "clip" || val === "auto" || val === "scroll";
  }

  function getOverflowInfo(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el === document.documentElement || el === document.body) return null;
    if (IGNORE_TAGS[el.tagName]) return null;
    if (el.closest(".ss-host")) return null;
    if (el.hasAttribute("data-ss-ignore") || el.closest("[data-ss-ignore]")) return null;
    if (el.classList.contains("taskbar-windows")) return null;

    var cs = getComputedStyle(el);
    var isTextarea = el.tagName === "TEXTAREA";
    var canV = isOverflowScrollable(cs.overflowY) || isTextarea;
    var canH = isOverflowScrollable(cs.overflowX);
    if (!canV && !canH) return null;

    return {
      cs: cs,
      canV: canV,
      canH: canH,
      alwaysV: cs.overflowY === "scroll",
      alwaysH: cs.overflowX === "scroll"
    };
  }

  function getVariant(el) {
    if (el.classList.contains("st-tile-grid") || el.classList.contains("st-canvas-scroll")) {
      return { size: 16, cls: "ss-theme-suntile", compact: false };
    }
    if (
      el.classList.contains("start-apps-list") ||
      el.classList.contains("start-menu-right") ||
      el.classList.contains("dsi-tile-grid")
    ) {
      return { size: 12, cls: "ss-compact", compact: true };
    }
    return { size: 15, cls: "", compact: false };
  }

  function stopRepeat() {
    if (!activeRepeat) return;
    clearTimeout(activeRepeat.delayTimer);
    clearInterval(activeRepeat.intervalTimer);
    activeRepeat = null;
  }

  function startRepeat(fn) {
    stopRepeat();
    fn();
    activeRepeat = {
      delayTimer: setTimeout(function () {
        if (!activeRepeat) return;
        activeRepeat.intervalTimer = setInterval(fn, 40);
      }, 320),
      intervalTimer: 0
    };
  }

  function createBarDom(isVertical, item) {
    var bar = document.createElement("div");
    bar.className = "ss-bar " + (isVertical ? "ss-bar-v" : "ss-bar-h") + (item.variant.cls ? " " + item.variant.cls : "");
    bar.style.display = "none";

    var btnPrev = makeBtn(isVertical ? "up" : "left", isVertical ? "Scroll up" : "Scroll left");
    var btnNext = makeBtn(isVertical ? "down" : "right", isVertical ? "Scroll down" : "Scroll right");
    var track = document.createElement("div");
    track.className = "ss-track";
    var thumb = document.createElement("div");
    thumb.className = "ss-thumb";
    track.appendChild(thumb);

    bar.appendChild(btnPrev);
    bar.appendChild(track);
    bar.appendChild(btnNext);

    function stepScroll(delta) {
      if (isVertical) item.el.scrollTop += delta;
      else item.el.scrollLeft += delta;
      syncItem(item);
    }

    function bindArrow(btn, dir) {
      btn.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        if (bar.classList.contains("is-disabled")) return;
        btn.classList.add("is-active");
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        startRepeat(function () {
          stepScroll(dir * 48);
        });
      });

      function endArrow() {
        btn.classList.remove("is-active");
        stopRepeat();
      }
      btn.addEventListener("pointerup", endArrow);
      btn.addEventListener("pointercancel", endArrow);
      btn.addEventListener("lostpointercapture", endArrow);
    }

    bindArrow(btnPrev, -1);
    bindArrow(btnNext, 1);

    // Track page-jump click/hold
    track.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target === thumb) return;
      e.preventDefault();
      if (bar.classList.contains("is-disabled")) return;
      try { track.setPointerCapture(e.pointerId); } catch (_) {}

      var pointerCoord = isVertical ? e.clientY : e.clientX;
      var doPage = function () {
        var tr = track.getBoundingClientRect();
        var th = thumb.getBoundingClientRect();
        var viewSize = isVertical ? item.el.clientHeight : item.el.clientWidth;
        var pageStep = Math.max(48, Math.round(viewSize * 0.85));
        if (isVertical) {
          if (pointerCoord < th.top) stepScroll(-pageStep);
          else if (pointerCoord > th.bottom) stepScroll(pageStep);
          else stopRepeat();
        } else {
          if (pointerCoord < th.left) stepScroll(-pageStep);
          else if (pointerCoord > th.right) stepScroll(pageStep);
          else stopRepeat();
        }
        // Keep fresh rect check bounded
        if (!tr.width && !tr.height) stopRepeat();
      };

      stopRepeat();
      doPage();
      activeRepeat = {
        delayTimer: setTimeout(function () {
          if (!activeRepeat) return;
          activeRepeat.intervalTimer = setInterval(doPage, 60);
        }, 320),
        intervalTimer: 0
      };
    });

    track.addEventListener("pointerup", stopRepeat);
    track.addEventListener("pointercancel", stopRepeat);
    track.addEventListener("lostpointercapture", stopRepeat);

    // Thumb drag (1:1 pointer capture)
    thumb.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      if (bar.classList.contains("is-disabled")) return;

      var trackSpan = isVertical ? track.clientHeight : track.clientWidth;
      var thumbSpan = isVertical ? thumb.offsetHeight : thumb.offsetWidth;
      var maxTrack = Math.max(1, trackSpan - thumbSpan);
      var maxScroll = isVertical
        ? Math.max(0, item.el.scrollHeight - item.el.clientHeight)
        : Math.max(0, item.el.scrollWidth - item.el.clientWidth);
      if (maxScroll <= 0) return;

      activeDrag = {
        item: item,
        isVertical: isVertical,
        thumb: thumb,
        startCoord: isVertical ? e.clientY : e.clientX,
        startScroll: isVertical ? item.el.scrollTop : item.el.scrollLeft,
        maxTrack: maxTrack,
        maxScroll: maxScroll
      };
      thumb.classList.add("is-dragging");
      try { thumb.setPointerCapture(e.pointerId); } catch (_) {}
    });

    thumb.addEventListener("pointermove", function (e) {
      if (!activeDrag || activeDrag.thumb !== thumb) return;
      var cur = isVertical ? e.clientY : e.clientX;
      var delta = cur - activeDrag.startCoord;
      var next = activeDrag.startScroll + (delta / activeDrag.maxTrack) * activeDrag.maxScroll;
      if (isVertical) item.el.scrollTop = next;
      else item.el.scrollLeft = next;
      syncItem(item);
    });

    function endDrag() {
      if (!activeDrag || activeDrag.thumb !== thumb) return;
      thumb.classList.remove("is-dragging");
      activeDrag = null;
      scheduleSync();
    }
    thumb.addEventListener("pointerup", endDrag);
    thumb.addEventListener("pointercancel", endDrag);
    thumb.addEventListener("lostpointercapture", endDrag);

    // Wheel forwarding on the scrollbar itself
    bar.addEventListener("wheel", function (e) {
      if (bar.classList.contains("is-disabled")) return;
      var modeMul = e.deltaMode === 1 ? 32 : (e.deltaMode === 2 ? (isVertical ? item.el.clientHeight : item.el.clientWidth) : 1);
      var dy = e.deltaY * modeMul;
      var dx = e.deltaX * modeMul;
      if (isVertical) {
        if (dy !== 0) {
          item.el.scrollTop += dy;
          e.preventDefault();
        }
      } else {
        var deltaH = dx !== 0 ? dx : dy;
        if (deltaH !== 0) {
          item.el.scrollLeft += deltaH;
          e.preventDefault();
        }
      }
      syncItem(item);
    }, { passive: false });

    return {
      bar: bar,
      track: track,
      thumb: thumb,
      btnPrev: btnPrev,
      btnNext: btnNext
    };
  }

  function createCorner(item) {
    var corner = document.createElement("div");
    corner.className = "ss-corner" + (item.variant.cls ? " " + item.variant.cls : "");
    corner.style.display = "none";
    return corner;
  }

  function attachItemToHost(item, host) {
    var overlay = ensureOverlay(host);
    if (item.host === host && item.overlay === overlay) return;
    item.host = host;
    item.overlay = overlay;
    overlay.appendChild(item.v.bar);
    overlay.appendChild(item.h.bar);
    overlay.appendChild(item.corner);
  }

  function trackElement(el) {
    var existing = tracked.get(el);
    if (existing) return existing;

    var info = getOverflowInfo(el);
    if (!info) return null;

    var variant = getVariant(el);
    var cs = info.cs;
    var item = {
      el: el,
      variant: variant,
      host: null,
      overlay: null,
      origPadR: parseFloat(cs.paddingRight) || 0,
      origPadB: parseFloat(cs.paddingBottom) || 0,
      origInlinePadR: el.style.paddingRight,
      origInlinePadB: el.style.paddingBottom,
      appliedPadR: null,
      appliedPadB: null,
      showV: false,
      showH: false,
      flipVAt: 0,
      flipHAt: 0,
      observedChild: null,
      v: null,
      h: null,
      corner: null
    };

    item.v = createBarDom(true, item);
    item.h = createBarDom(false, item);
    item.corner = createCorner(item);

    attachItemToHost(item, getHost(el));
    tracked.set(el, item);

    if (resizeObserver) {
      try { resizeObserver.observe(el); } catch (_) {}
      var firstChild = el.firstElementChild;
      if (firstChild && firstChild !== document.body) {
        item.observedChild = firstChild;
        try { resizeObserver.observe(firstChild); } catch (_) {}
      }
    }

    return item;
  }

  function destroyItem(item) {
    if (item.v && item.v.bar.parentNode) item.v.bar.parentNode.removeChild(item.v.bar);
    if (item.h && item.h.bar.parentNode) item.h.bar.parentNode.removeChild(item.h.bar);
    if (item.corner && item.corner.parentNode) item.corner.parentNode.removeChild(item.corner);

    if (item.el && item.el.isConnected) {
      if (item.appliedPadR !== null) item.el.style.paddingRight = item.origInlinePadR;
      if (item.appliedPadB !== null) item.el.style.paddingBottom = item.origInlinePadB;
    }

    if (resizeObserver) {
      try { resizeObserver.unobserve(item.el); } catch (_) {}
      if (item.observedChild) {
        try { resizeObserver.unobserve(item.observedChild); } catch (_) {}
      }
    }

    tracked.delete(item.el);
  }

  function hideBars(item) {
    item.v.bar.style.display = "none";
    item.h.bar.style.display = "none";
    item.corner.style.display = "none";
  }

  function updatePadding(item, showV, showH) {
    var desiredR = showV ? (item.origPadR + item.variant.size) : null;
    var desiredB = showH ? (item.origPadB + item.variant.size) : null;

    if (desiredR !== item.appliedPadR) {
      item.el.style.paddingRight = desiredR !== null ? (desiredR + "px") : item.origInlinePadR;
      item.appliedPadR = desiredR;
    }
    if (desiredB !== item.appliedPadB) {
      item.el.style.paddingBottom = desiredB !== null ? (desiredB + "px") : item.origInlinePadB;
      item.appliedPadB = desiredB;
    }
  }

  function syncItem(item) {
    var el = item.el;
    if (!el.isConnected) {
      destroyItem(item);
      return;
    }

    // Re-check host in case element moved
    var host = getHost(el);
    if (!host || !host.isConnected) {
      destroyItem(item);
      return;
    }
    if (item.host !== host || !item.overlay || !item.overlay.isConnected) {
      attachItemToHost(item, host);
    }

    // Track first child size changes (e.g. dynamic content growth)
    if (resizeObserver && el.firstElementChild !== item.observedChild) {
      if (item.observedChild) {
        try { resizeObserver.unobserve(item.observedChild); } catch (_) {}
      }
      item.observedChild = el.firstElementChild || null;
      if (item.observedChild) {
        try { resizeObserver.observe(item.observedChild); } catch (_) {}
      }
    }

    var cs = getComputedStyle(el);
    var isTextarea = el.tagName === "TEXTAREA";
    var canV = isOverflowScrollable(cs.overflowY) || isTextarea;
    var canH = isOverflowScrollable(cs.overflowX);
    if (!canV && !canH) {
      destroyItem(item);
      return;
    }

    var rect = el.getBoundingClientRect();
    if (
      rect.width < 20 || rect.height < 20 ||
      cs.display === "none" || cs.visibility === "hidden" ||
      parseFloat(cs.opacity) === 0
    ) {
      hideBars(item);
      return;
    }

    var alwaysV = cs.overflowY === "scroll";
    var alwaysH = cs.overflowX === "scroll";
    var barSize = item.variant.size;
    var now = performance.now();

    var maxV = Math.max(0, el.scrollHeight - el.clientHeight);
    var maxH = Math.max(0, el.scrollWidth - el.clientWidth);

    var wantV = canV && (alwaysV || maxV > 1);
    var wantH = canH && (alwaysH || maxH > 1) && rect.height >= 40;

    // Anti-oscillation latch when padding reservation sits right on the threshold
    if (item.showV && !wantV && (now - item.flipVAt) < 200) {
      wantV = true;
    } else if (item.showV !== wantV) {
      item.showV = wantV;
      item.flipVAt = now;
    }

    if (item.showH && !wantH && (now - item.flipHAt) < 200) {
      wantH = true;
    } else if (item.showH !== wantH) {
      item.showH = wantH;
      item.flipHAt = now;
    }

    updatePadding(item, wantV, wantH);

    // Re-read after padding update
    var clientH = el.clientHeight;
    var clientW = el.clientWidth;
    var scrollH = el.scrollHeight;
    var scrollW = el.scrollWidth;
    maxV = Math.max(0, scrollH - clientH);
    maxH = Math.max(0, scrollW - clientW);

    if (!wantV && !wantH) {
      hideBars(item);
      return;
    }

    // Inner border box of scrollable element
    var bTop = parseFloat(cs.borderTopWidth) || 0;
    var bRight = parseFloat(cs.borderRightWidth) || 0;
    var bBottom = parseFloat(cs.borderBottomWidth) || 0;
    var bLeft = parseFloat(cs.borderLeftWidth) || 0;

    var innerTop = rect.top + bTop;
    var innerLeft = rect.left + bLeft;
    var innerRight = rect.right - bRight;
    var innerBottom = rect.bottom - bBottom;

    // Intersect against clipping/scrolling ancestors strictly between el and host
    var visTop = innerTop;
    var visLeft = innerLeft;
    var visRight = innerRight;
    var visBottom = innerBottom;

    var p = el.parentElement;
    while (p && p !== host) {
      var pcs = getComputedStyle(p);
      if (pcs.display === "none" || pcs.visibility === "hidden") {
        hideBars(item);
        return;
      }
      var clipX = isOverflowClipping(pcs.overflowX);
      var clipY = isOverflowClipping(pcs.overflowY);
      if (clipX || clipY) {
        var pr = p.getBoundingClientRect();
        if (clipX) {
          visLeft = Math.max(visLeft, pr.left + (parseFloat(pcs.borderLeftWidth) || 0));
          visRight = Math.min(visRight, pr.right - (parseFloat(pcs.borderRightWidth) || 0));
        }
        if (clipY) {
          visTop = Math.max(visTop, pr.top + (parseFloat(pcs.borderTopWidth) || 0));
          visBottom = Math.min(visBottom, pr.bottom - (parseFloat(pcs.borderBottomWidth) || 0));
        }
      }
      p = p.parentElement;
    }

    var oRect = item.overlay.getBoundingClientRect();

    // Vertical scrollbar geometry
    var showVFinal = false;
    if (wantV) {
      var vTop = Math.max(innerTop, visTop);
      var vBottom = Math.min(wantH ? (innerBottom - barSize) : innerBottom, visBottom);
      var vHeight = vBottom - vTop;
      if (visRight >= innerRight - barSize + 4 && vHeight >= 20) {
        showVFinal = true;
        var vb = item.v.bar;
        vb.style.display = "flex";
        vb.style.left = Math.round(innerRight - barSize - oRect.left) + "px";
        vb.style.top = Math.round(vTop - oRect.top) + "px";
        vb.style.width = barSize + "px";
        vb.style.height = Math.round(vHeight) + "px";

        var disabledV = maxV <= 0;
        vb.classList.toggle("is-disabled", disabledV);
        if (!disabledV) {
          var vTrackSpan = item.v.track.clientHeight;
          if (vTrackSpan > 0) {
            var vThumbH = Math.min(vTrackSpan, Math.max(26, Math.round((clientH / Math.max(1, scrollH)) * vTrackSpan)));
            var vMaxOffset = Math.max(0, vTrackSpan - vThumbH);
            var vOffset = Math.round((Math.min(maxV, Math.max(0, el.scrollTop)) / maxV) * vMaxOffset);
            item.v.thumb.style.height = vThumbH + "px";
            item.v.thumb.style.width = "";
            item.v.thumb.style.transform = "translateY(" + vOffset + "px)";
          }
        }
      }
    }
    if (!showVFinal) item.v.bar.style.display = "none";

    // Horizontal scrollbar geometry
    var showHFinal = false;
    if (wantH) {
      var hLeft = Math.max(innerLeft, visLeft);
      var hRight = Math.min(wantV ? (innerRight - barSize) : innerRight, visRight);
      var hWidth = hRight - hLeft;
      if (visBottom >= innerBottom - barSize + 4 && hWidth >= 20) {
        showHFinal = true;
        var hb = item.h.bar;
        hb.style.display = "flex";
        hb.style.left = Math.round(hLeft - oRect.left) + "px";
        hb.style.top = Math.round(innerBottom - barSize - oRect.top) + "px";
        hb.style.width = Math.round(hWidth) + "px";
        hb.style.height = barSize + "px";

        var disabledH = maxH <= 0;
        hb.classList.toggle("is-disabled", disabledH);
        if (!disabledH) {
          var hTrackSpan = item.h.track.clientWidth;
          if (hTrackSpan > 0) {
            var hThumbW = Math.min(hTrackSpan, Math.max(26, Math.round((clientW / Math.max(1, scrollW)) * hTrackSpan)));
            var hMaxOffset = Math.max(0, hTrackSpan - hThumbW);
            var hOffset = Math.round((Math.min(maxH, Math.max(0, el.scrollLeft)) / maxH) * hMaxOffset);
            item.h.thumb.style.width = hThumbW + "px";
            item.h.thumb.style.height = "";
            item.h.thumb.style.transform = "translateX(" + hOffset + "px)";
          }
        }
      }
    }
    if (!showHFinal) item.h.bar.style.display = "none";

    // Corner cap
    if (showVFinal && showHFinal) {
      item.corner.style.display = "block";
      item.corner.style.left = Math.round(innerRight - barSize - oRect.left) + "px";
      item.corner.style.top = Math.round(innerBottom - barSize - oRect.top) + "px";
      item.corner.style.width = barSize + "px";
      item.corner.style.height = barSize + "px";
    } else {
      item.corner.style.display = "none";
    }
  }

  function scanTree(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.closest && root.closest(".ss-host")) return;
    if (getOverflowInfo(root)) trackElement(root);

    var els = root.querySelectorAll("*");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!tracked.has(el) && getOverflowInfo(el)) {
        trackElement(el);
      }
    }
  }

  function pruneDeadHosts() {
    hosts.forEach(function (overlay, host) {
      if (!host.isConnected || !overlay.isConnected) {
        hosts.delete(host);
      }
    });
  }

  function runSync() {
    rafId = 0;
    if (scanNeeded) {
      scanNeeded = false;
      scanTree(document.body);
    }
    pruneDeadHosts();
    tracked.forEach(function (item) {
      syncItem(item);
    });
  }

  function scheduleSync(withScan) {
    if (withScan) scanNeeded = true;
    if (rafId) return;
    rafId = requestAnimationFrame(runSync);
  }

  function onScroll(e) {
    var target = e.target;
    if (!target || target === document) return;
    var item = tracked.get(target);
    if (item) syncItem(item);
    scheduleSync(false);
  }

  function onInput(e) {
    var target = e.target;
    if (!target || target.tagName !== "TEXTAREA") return;
    var item = tracked.get(target);
    if (item) scheduleSync(false);
    else scheduleSync(true);
  }

  function init() {
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(function () {
        scheduleSync(false);
      });
    }

    if (typeof MutationObserver === "function") {
      mutationObserver = new MutationObserver(function (mutations) {
        var sawChild = false;
        var relevant = false;
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          var t = m.target;
          if (t && t.nodeType === 1 && t.closest && t.closest(".ss-host")) continue;
          if (m.type === "childList") {
            if (m.addedNodes.length || m.removedNodes.length) {
              sawChild = true;
              relevant = true;
            }
          } else {
            relevant = true;
          }
        }
        if (relevant) scheduleSync(sawChild);
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style"]
      });
    }

    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("input", onInput, true);
    window.addEventListener("resize", function () { scheduleSync(false); });
    window.addEventListener("pointermove", function (e) {
      if (e.buttons) scheduleSync(false);
    }, { passive: true });
    document.addEventListener("click", function () { scheduleSync(true); }, true);
    document.addEventListener("pointerup", function () { scheduleSync(false); }, true);

    scheduleSync(true);
    // Catch late-loaded fonts / layout settling
    setTimeout(function () { scheduleSync(true); }, 180);
    setTimeout(function () { scheduleSync(true); }, 700);
  }

  window.SunScroll = {
    refresh: function () {
      scheduleSync(true);
    },
    syncElement: function (el) {
      if (!el || el.nodeType !== 1) return;
      var item = tracked.get(el) || trackElement(el);
      if (item) syncItem(item);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
