/* =========================================================================
   UltimaOS Pure-JS Animated GIF89a Encoder (Zero External Dependencies)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  // Fixed 256-color Global Color Table:
  // 0..15: Exact SunPaint palette + useful extras
  // 16..231: 6x6x6 RGB cube
  // 232..255: 24 grayscale steps
  var FIXED_COLORS = [
    [0x2d, 0x1b, 0x0b], // #2d1b0b
    [0x5c, 0x38, 0x18], // #5c3818
    [0xd9, 0x8d, 0x0b], // #d98d0b
    [0xf7, 0xc9, 0x48], // #f7c948
    [0xff, 0xf3, 0xb0], // #fff3b0
    [0xe0, 0x3e, 0x36], // #e03e36
    [0xff, 0x8c, 0x42], // #ff8c42
    [0x4c, 0x9a, 0x42], // #4c9a42
    [0x2b, 0x83, 0xe3], // #2b83e3
    [0x7b, 0x52, 0xab], // #7b52ab
    [0xff, 0x77, 0xaa], // #ff77aa
    [0xff, 0xff, 0xff], // #ffffff
    [0x00, 0x00, 0x00], // #000000
    [0x88, 0x88, 0x88], // #888888
    [0xcc, 0xe6, 0xff], // #cce6ff
    [0x8e, 0xd1, 0x67]  // #8ed167
  ];

  function buildPalette() {
    var pal = [];
    var i;
    for (i = 0; i < FIXED_COLORS.length; i++) {
      pal.push(FIXED_COLORS[i]);
    }
    var levels = [0, 51, 102, 153, 204, 255];
    for (var r = 0; r < 6; r++) {
      for (var g = 0; g < 6; g++) {
        for (var b = 0; b < 6; b++) {
          pal.push([levels[r], levels[g], levels[b]]);
        }
      }
    }
    for (i = 0; i < 24; i++) {
      var v = Math.round((i / 23) * 255);
      pal.push([v, v, v]);
    }
    return pal;
  }

  var GLOBAL_PALETTE = buildPalette();

  function nearestColorIndex(r, g, b, cache, maxIdx) {
    var limit = maxIdx || 256;
    var key = ((r << 16) | (g << 8) | b) + (limit << 24);
    if (cache.has(key)) return cache.get(key);
    var bestIdx = 0;
    var bestDist = Infinity;
    for (var i = 0; i < limit; i++) {
      var p = GLOBAL_PALETTE[i];
      var dr = r - p[0];
      var dg = g - p[1];
      var db = b - p[2];
      var dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        if (dist === 0) break;
      }
    }
    cache.set(key, bestIdx);
    return bestIdx;
  }

  function writeU16(out, val) {
    out.push(val & 0xff, (val >> 8) & 0xff);
  }

  function writeAscii(out, str) {
    for (var i = 0; i < str.length; i++) {
      out.push(str.charCodeAt(i) & 0xff);
    }
  }

  function lzwCompress(indices, minCodeSize) {
    var clearCode = 1 << minCodeSize;
    var eoiCode = clearCode + 1;
    var codeSize = minCodeSize + 1;
    var nextCode = eoiCode + 1;
    var dict = new Map();

    var bitBuf = 0;
    var bitLen = 0;
    var subBlock = [];
    var out = [minCodeSize];

    function flushSubBlock() {
      if (subBlock.length > 0) {
        out.push(subBlock.length);
        for (var i = 0; i < subBlock.length; i++) out.push(subBlock[i]);
        subBlock = [];
      }
    }

    function emit(code) {
      bitBuf |= code << bitLen;
      bitLen += codeSize;
      while (bitLen >= 8) {
        subBlock.push(bitBuf & 0xff);
        if (subBlock.length === 255) flushSubBlock();
        bitBuf >>= 8;
        bitLen -= 8;
      }
    }

    function resetDict() {
      dict.clear();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    }

    emit(clearCode);
    if (indices.length > 0) {
      var prefix = indices[0];
      for (var i = 1; i < indices.length; i++) {
        var k = indices[i];
        var key = (prefix << 8) | k;
        var hit = dict.get(key);
        if (hit !== undefined) {
          prefix = hit;
        } else {
          emit(prefix);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
          } else {
            emit(clearCode);
            resetDict();
          }
          prefix = k;
        }
      }
      emit(prefix);
    }

    emit(eoiCode);
    if (bitLen > 0) {
      subBlock.push(bitBuf & 0xff);
    }
    flushSubBlock();
    out.push(0x00); // Block terminator
    return out;
  }

  function encodeFramesToBlob(canvases, fps, options) {
    if (!canvases || !canvases.length) {
      throw new Error("No frames to encode.");
    }
    var transparent = !!(options && options.transparent);
    var maxPalIdx = transparent ? 255 : 256;
    var width = canvases[0].width;
    var height = canvases[0].height;
    var delayCs = Math.max(2, Math.round(100 / (Number(fps) || 6)));
    var cache = new Map();
    var bytes = [];

    // Header
    writeAscii(bytes, "GIF89a");

    // Logical Screen Descriptor
    writeU16(bytes, width);
    writeU16(bytes, height);
    bytes.push(0xf7, transparent ? 0xff : 0x0b, 0x00); // Global Color Table (256 colors), bg=transparent(255) or white(11), aspect=0

    // Global Color Table (768 bytes)
    for (var p = 0; p < 256; p++) {
      bytes.push(GLOBAL_PALETTE[p][0], GLOBAL_PALETTE[p][1], GLOBAL_PALETTE[p][2]);
    }

    // NETSCAPE2.0 Application Extension (infinite loop)
    bytes.push(0x21, 0xff, 0x0b);
    writeAscii(bytes, "NETSCAPE2.0");
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

    for (var f = 0; f < canvases.length; f++) {
      var c = canvases[f];
      var ctx = c.getContext("2d");
      var imgData = ctx.getImageData(0, 0, width, height).data;
      var pixelCount = width * height;
      var indices = new Uint8Array(pixelCount);

      for (var i = 0; i < pixelCount; i++) {
        var o = i * 4;
        var a = imgData[o + 3];
        if (a < 128) {
          indices[i] = transparent ? 255 : 11; // reserve 255 for transparent GIFs
        } else {
          indices[i] = nearestColorIndex(imgData[o], imgData[o + 1], imgData[o + 2], cache, maxPalIdx);
        }
      }

      // Graphic Control Extension
      if (transparent) {
        bytes.push(0x21, 0xf9, 0x04, 0x09); // Disposal=2 (restore to bg) + transparent flag
        writeU16(bytes, delayCs);
        bytes.push(0xff, 0x00);
      } else {
        bytes.push(0x21, 0xf9, 0x04, 0x00);
        writeU16(bytes, delayCs);
        bytes.push(0x00, 0x00);
      }

      // Image Descriptor
      bytes.push(0x2c);
      writeU16(bytes, 0);
      writeU16(bytes, 0);
      writeU16(bytes, width);
      writeU16(bytes, height);
      bytes.push(0x00);

      // LZW Image Data
      var compressed = lzwCompress(indices, 8);
      for (var j = 0; j < compressed.length; j++) {
        bytes.push(compressed[j]);
      }
    }

    // Trailer
    bytes.push(0x3b);
    var u8 = new Uint8Array(bytes);
    return new Blob([u8], { type: "image/gif" });
  }

  function blobToDataURL(blob, cb) {
    var reader = new FileReader();
    reader.onload = function () { cb(null, reader.result); };
    reader.onerror = function () { cb(new Error("Could not convert GIF blob to data URL.")); };
    reader.readAsDataURL(blob);
  }

  window.Ultima.GIF = {
    encodeFramesToBlob: encodeFramesToBlob,
    blobToDataURL: blobToDataURL
  };
})();
