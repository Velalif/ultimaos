/* =========================================================================
   Meadow3D — Low-Poly 3D Modeler & Baby-MMD Animator for UltimaOS v3
   Pure-JS software 3D canvas renderer (zero external deps, zero build step):
   - 7 low-poly primitives (Cube, Sphere, Cylinder, Cone, Pyramid, Plane, Star)
   - Parent-child hierarchy so limbs pose/rotate together (like MMD bones!)
   - Direct viewport Orbit, Pan, Move, Rotate & Vertex sculpting
   - 30-frame keyframe timeline with linear pose interpolation
   - Save/Open .m3d in UltimaOS/Projects/ + Export PNG, GIF & Wavefront .OBJ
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

  function uid(prefix) {
    return (prefix || "m3d") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* ---------------- 3D Vector & 4x4 Matrix Math ---------------- */
  var DEG = Math.PI / 180;

  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vNorm(a) {
    var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  function matIdentity() {
    return [1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1];
  }

  function matMul(a, b) {
    var out = new Array(16);
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 4; c++) {
        out[r * 4 + c] =
          a[r * 4 + 0] * b[0 * 4 + c] +
          a[r * 4 + 1] * b[1 * 4 + c] +
          a[r * 4 + 2] * b[2 * 4 + c] +
          a[r * 4 + 3] * b[3 * 4 + c];
      }
    }
    return out;
  }

  function matTRS(pos, rotDeg, scale) {
    var px = pos[0] || 0, py = pos[1] || 0, pz = pos[2] || 0;
    var sx = scale[0] != null ? scale[0] : 1;
    var sy = scale[1] != null ? scale[1] : 1;
    var sz = scale[2] != null ? scale[2] : 1;
    var rx = (rotDeg[0] || 0) * DEG;
    var ry = (rotDeg[1] || 0) * DEG;
    var rz = (rotDeg[2] || 0) * DEG;

    var cx = Math.cos(rx), sxr = Math.sin(rx);
    var cy = Math.cos(ry), syr = Math.sin(ry);
    var cz = Math.cos(rz), szr = Math.sin(rz);

    // Rotation order: Ry * Rx * Rz (intuitive for character posing!)
    var mT = [1, 0, 0, px,  0, 1, 0, py,  0, 0, 1, pz,  0, 0, 0, 1];
    var mRy = [cy, 0, syr, 0,  0, 1, 0, 0,  -syr, 0, cy, 0,  0, 0, 0, 1];
    var mRx = [1, 0, 0, 0,  0, cx, -sxr, 0,  0, sxr, cx, 0,  0, 0, 0, 1];
    var mRz = [cz, -szr, 0, 0,  szr, cz, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1];
    var mS = [sx, 0, 0, 0,  0, sy, 0, 0,  0, 0, sz, 0,  0, 0, 0, 1];

    return matMul(matMul(matMul(matMul(mT, mRy), mRx), mRz), mS);
  }

  function transformPoint(m, p) {
    return [
      m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
      m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
      m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]
    ];
  }

  function findObj(objects, id) {
    if (!id) return null;
    for (var i = 0; i < objects.length; i++) {
      if (objects[i].id === id) return objects[i];
    }
    return null;
  }

  function isDescendant(objects, maybeChildId, ancestorId) {
    if (!maybeChildId || !ancestorId) return false;
    var cur = findObj(objects, maybeChildId);
    var seen = {};
    while (cur && cur.parentId) {
      if (cur.parentId === ancestorId) return true;
      if (seen[cur.id]) return false;
      seen[cur.id] = true;
      cur = findObj(objects, cur.parentId);
    }
    return false;
  }

  function getWorldMatrix(obj, objects, visited) {
    var seen = visited || {};
    if (!obj || seen[obj.id]) return matIdentity();
    seen[obj.id] = true;
    var local = matTRS(obj.pos || [0, 0, 0], obj.rot || [0, 0, 0], obj.scale || [1, 1, 1]);
    if (obj.parentId) {
      var parent = findObj(objects, obj.parentId);
      if (parent && !seen[parent.id]) {
        return matMul(getWorldMatrix(parent, objects, seen), local);
      }
    }
    return local;
  }

  /* ---------------- Low-Poly Primitives ---------------- */
  function buildPrimitive(kind) {
    var verts = [];
    var faces = [];
    var i, r, s, a, y, rad;

    if (kind === "cube") {
      verts = [
        [-0.5, -0.5,  0.5], [ 0.5, -0.5,  0.5], [ 0.5,  0.5,  0.5], [-0.5,  0.5,  0.5],
        [-0.5, -0.5, -0.5], [ 0.5, -0.5, -0.5], [ 0.5,  0.5, -0.5], [-0.5,  0.5, -0.5]
      ];
      faces = [
        [0, 1, 2, 3], // front
        [5, 4, 7, 6], // back
        [4, 0, 3, 7], // left
        [1, 5, 6, 2], // right
        [3, 2, 6, 7], // top
        [4, 5, 1, 0]  // bottom
      ];
    } else if (kind === "pyramid") {
      verts = [
        [-0.5, -0.5,  0.5], [ 0.5, -0.5,  0.5], [ 0.5, -0.5, -0.5], [-0.5, -0.5, -0.5],
        [ 0.0,  0.5,  0.0]
      ];
      faces = [
        [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4],
        [3, 2, 1, 0]
      ];
    } else if (kind === "cylinder") {
      var cSegs = 8;
      for (i = 0; i < cSegs; i++) {
        a = (i / cSegs) * Math.PI * 2;
        verts.push([Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5]);
      }
      for (i = 0; i < cSegs; i++) {
        a = (i / cSegs) * Math.PI * 2;
        verts.push([Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5]);
      }
      var topCap = [];
      var botCap = [];
      for (i = 0; i < cSegs; i++) {
        var ni = (i + 1) % cSegs;
        faces.push([i, cSegs + i, cSegs + ni, ni]);
        topCap.push(cSegs + (cSegs - 1 - i));
        botCap.push(i);
      }
      faces.push(topCap);
      faces.push(botCap);
    } else if (kind === "cone") {
      var kSegs = 8;
      for (i = 0; i < kSegs; i++) {
        a = (i / kSegs) * Math.PI * 2;
        verts.push([Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5]);
      }
      verts.push([0, 0.5, 0]);
      var apex = kSegs;
      var base = [];
      for (i = 0; i < kSegs; i++) {
        var nki = (i + 1) % kSegs;
        faces.push([i, apex, nki]);
        base.push(i);
      }
      faces.push(base);
    } else if (kind === "sphere") {
      var segs = 8;
      var rings = 5;
      verts.push([0, 0.5, 0]); // top pole = 0
      for (r = 1; r < rings; r++) {
        var phi = (r / rings) * Math.PI;
        y = Math.cos(phi) * 0.5;
        rad = Math.sin(phi) * 0.5;
        for (s = 0; s < segs; s++) {
          var th = (s / segs) * Math.PI * 2;
          verts.push([Math.cos(th) * rad, y, Math.sin(th) * rad]);
        }
      }
      var botPole = verts.length;
      verts.push([0, -0.5, 0]);

      // top cap
      for (s = 0; s < segs; s++) {
        faces.push([0, 1 + ((s + 1) % segs), 1 + s]);
      }
      // middle quads
      for (r = 0; r < rings - 2; r++) {
        var rowA = 1 + r * segs;
        var rowB = rowA + segs;
        for (s = 0; s < segs; s++) {
          var ns = (s + 1) % segs;
          faces.push([rowA + s, rowA + ns, rowB + ns, rowB + s]);
        }
      }
      // bottom cap
      var lastRow = 1 + (rings - 2) * segs;
      for (s = 0; s < segs; s++) {
        faces.push([lastRow + s, lastRow + ((s + 1) % segs), botPole]);
      }
    } else if (kind === "plane") {
      verts = [
        [-0.75, 0,  0.75],
        [ 0.75, 0,  0.75],
        [ 0.75, 0, -0.75],
        [-0.75, 0, -0.75]
      ];
      faces = [[0, 1, 2, 3]];
    } else if (kind === "star") {
      // Extruded 3D 8-point UltimaOS sunflower star!
      var pts = 16;
      var outerR = 0.65;
      var innerR = 0.34;
      var halfD = 0.14;
      for (i = 0; i < pts; i++) {
        a = (i / pts) * Math.PI * 2 - Math.PI / 2;
        rad = (i % 2 === 0) ? outerR : innerR;
        verts.push([Math.cos(a) * rad, Math.sin(a) * rad, halfD]); // front 0..15
      }
      for (i = 0; i < pts; i++) {
        a = (i / pts) * Math.PI * 2 - Math.PI / 2;
        rad = (i % 2 === 0) ? outerR : innerR;
        verts.push([Math.cos(a) * rad, Math.sin(a) * rad, -halfD]); // back 16..31
      }
      var fCenter = verts.length; verts.push([0, 0, halfD + 0.08]);
      var bCenter = verts.length; verts.push([0, 0, -halfD - 0.08]);
      for (i = 0; i < pts; i++) {
        var nsi = (i + 1) % pts;
        // front fan (CCW facing +Z)
        faces.push([fCenter, i, nsi]);
        // back fan (CCW facing -Z)
        faces.push([bCenter, pts + nsi, pts + i]);
        // side rim quad
        faces.push([i, pts + i, pts + nsi, nsi]);
      }
    } else {
      return buildPrimitive("cube");
    }

    return { verts: verts, faces: faces };
  }

  function makePart(opts) {
    var prim = buildPrimitive(opts.kind || "cube");
    return {
      id: opts.id || uid("part"),
      name: opts.name || "Part",
      kind: opts.kind || "cube",
      parentId: opts.parentId || "",
      color: opts.color || "#f5b82e",
      pos: opts.pos ? opts.pos.slice() : [0, 0.5, 0],
      rot: opts.rot ? opts.rot.slice() : [0, 0, 0],
      scale: opts.scale ? opts.scale.slice() : [1, 1, 1],
      visible: opts.visible !== false,
      verts: prim.verts,
      faces: prim.faces
    };
  }

  function capturePose(objects) {
    var pose = {};
    objects.forEach(function (o) {
      pose[o.id] = {
        pos: o.pos.slice(),
        rot: o.rot.slice(),
        scale: o.scale.slice()
      };
    });
    return pose;
  }

  function createScenePreset(presetName) {
    if (presetName === "blank") {
      return {
        version: 1,
        name: "Untitled.m3d",
        totalFrames: 30,
        fps: 12,
        objects: [],
        keyframes: []
      };
    }

    if (presetName === "cube") {
      var cube = makePart({ id: "sun_cube", name: "Sun Cube", kind: "cube", color: "#f7c948", pos: [0, 0.5, 0], scale: [1, 1, 1] });
      return {
        version: 1,
        name: "Sun Cube.m3d",
        totalFrames: 30,
        fps: 12,
        objects: [cube],
        keyframes: []
      };
    }

    if (presetName === "sunflower") {
      var pot = makePart({ id: "sf_pot", name: "Pot Base", kind: "cylinder", color: "#c96a38", pos: [0, 0.35, 0], scale: [0.95, 0.7, 0.95] });
      var stem = makePart({ id: "sf_stem", name: "Stem", kind: "cylinder", parentId: "sf_pot", color: "#4c9a42", pos: [0, 1.05, 0], scale: [0.18, 1.5, 0.18] });
      var head = makePart({ id: "sf_head", name: "Sunflower Star", kind: "star", parentId: "sf_stem", color: "#f7c948", pos: [0, 0.78, 0], scale: [1.3, 1.3, 1.1] });
      var core = makePart({ id: "sf_core", name: "Seed Center", kind: "sphere", parentId: "sf_head", color: "#5c3818", pos: [0, 0, 0.08], scale: [0.55, 0.55, 0.42] });
      // Taper pot bottom slightly for cuter look
      pot.verts.forEach(function (v) { if (v[1] < 0) { v[0] *= 0.78; v[2] *= 0.78; } });
      return {
        version: 1,
        name: "Sunflower.m3d",
        totalFrames: 30,
        fps: 12,
        objects: [pot, stem, head, core],
        keyframes: [
          { frame: 1, poses: { sf_head: { pos: [0, 0.78, 0], rot: [0, -12, -8], scale: [1.3, 1.3, 1.1] } } },
          { frame: 15, poses: { sf_head: { pos: [0, 0.78, 0], rot: [0, 12, 8], scale: [1.3, 1.3, 1.1] } } },
          { frame: 30, poses: { sf_head: { pos: [0, 0.78, 0], rot: [0, -12, -8], scale: [1.3, 1.3, 1.1] } } }
        ]
      };
    }

    // Default: "buddy" — cute posable low-poly Blocky Buddy with parented limbs + gentle wave!
    var torso = makePart({ id: "b_torso", name: "Torso", kind: "cube", color: "#f5b82e", pos: [0, 1.15, 0], scale: [0.78, 0.92, 0.48] });
    var head = makePart({ id: "b_head", name: "Head", kind: "cube", parentId: "b_torso", color: "#ffe7c2", pos: [0, 0.85, 0], scale: [0.72, 0.68, 0.78] });
    var hat = makePart({ id: "b_hat", name: "Hat", kind: "cone", parentId: "b_head", color: "#4c9a42", pos: [0, 0.82, 0], scale: [0.98, 0.72, 0.98] });
    var lArm = makePart({ id: "b_larm", name: "L Arm", kind: "cube", parentId: "b_torso", color: "#ffd97d", pos: [-0.66, 0.08, 0], scale: [0.28, 0.78, 0.34] });
    var rArm = makePart({ id: "b_rarm", name: "R Arm", kind: "cube", parentId: "b_torso", color: "#ffd97d", pos: [0.66, 0.08, 0], scale: [0.28, 0.78, 0.34] });
    var lLeg = makePart({ id: "b_lleg", name: "L Leg", kind: "cube", parentId: "b_torso", color: "#3b75c4", pos: [-0.22, -0.84, 0], scale: [0.34, 0.72, 0.44] });
    var rLeg = makePart({ id: "b_rleg", name: "R Leg", kind: "cube", parentId: "b_torso", color: "#3b75c4", pos: [0.22, -0.84, 0], scale: [0.34, 0.72, 0.44] });
    var objs = [torso, head, hat, lArm, rArm, lLeg, rLeg];

    var pose1 = capturePose(objs);
    pose1.b_rarm.rot = [0, 0, -25];
    var pose15 = capturePose(objs);
    pose15.b_torso.pos = [0, 1.24, 0];
    pose15.b_head.rot = [0, 10, 6];
    pose15.b_rarm.rot = [0, 0, -135];
    pose15.b_larm.rot = [0, 0, 22];
    pose15.b_lleg.rot = [12, 0, 0];
    pose15.b_rleg.rot = [-12, 0, 0];
    var pose30 = clone(pose1);

    return {
      version: 1,
      name: "Blocky Buddy.m3d",
      totalFrames: 30,
      fps: 12,
      objects: objs,
      keyframes: [
        { frame: 1, poses: pose1 },
        { frame: 15, poses: pose15 },
        { frame: 30, poses: pose30 }
      ]
    };
  }

  /* ---------------- Color Shading Helper ---------------- */
  function shadeHex(hex, factor) {
    var clean = String(hex || "#f5b82e").replace("#", "");
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    var num = parseInt(clean, 16);
    if (isNaN(num)) num = 0xf5b82e;
    var r = clamp(Math.round(((num >> 16) & 255) * factor), 0, 255);
    var g = clamp(Math.round(((num >> 8) & 255) * factor), 0, 255);
    var b = clamp(Math.round((num & 255) * factor), 0, 255);
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  /* ---------------- Wavefront .OBJ Exporter ---------------- */
  function exportOBJ(objects, projectName) {
    var lines = ["# Exported from Meadow3D (UltimaOS v3)", "# Project: " + (projectName || "Scene.m3d"), ""];
    var vOffset = 1;
    (objects || []).forEach(function (obj) {
      if (obj.visible === false) return;
      var safeName = String(obj.name || obj.kind || "Part").replace(/[^a-zA-Z0-9_-]/g, "_");
      lines.push("o " + safeName);
      var wm = getWorldMatrix(obj, objects);
      obj.verts.forEach(function (v) {
        var wp = transformPoint(wm, v);
        lines.push("v " + wp[0].toFixed(4) + " " + wp[1].toFixed(4) + " " + wp[2].toFixed(4));
      });
      obj.faces.forEach(function (f) {
        lines.push("f " + f.map(function (idx) { return idx + vOffset; }).join(" "));
      });
      lines.push("");
      vOffset += obj.verts.length;
    });
    return lines.join("\n");
  }

  /* ---------------- Point-in-Polygon (for Viewport Picking) ---------------- */
  function pointInPoly(px, py, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i].x, yi = pts[i].y;
      var xj = pts[j].x, yj = pts[j].y;
      var intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-6) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  /* ---------------- Main App Render ---------------- */
  function render(container, args) {
    var scene = createScenePreset("blank");
    var activeFileId = (args && args.fileId) || null;
    var selectedId = scene.objects[0] ? scene.objects[0].id : null;
    var selectedVertIdx = 0;
    var tool = "orbit"; // orbit | pan | move | rotate | vertices
    var shadeMode = "edges"; // shaded | edges | wire
    var showGrid = true;
    var turntable = false;
    var currentFrame = 1;
    var playing = false;
    var rafId = null;
    var lastFrameTs = 0;
    var frameAccum = 0;
    var undoStack = [];
    var redoStack = [];
    var exporting = false;
    var hitFaces = [];
    var projectedVerts = []; // for vertex edit picking

    var cam = { yaw: 0.55, pitch: 0.34, dist: 5.4, target: [0, 1.0, 0] };
    var sunDir = vNorm([0.5, 0.85, 0.6]);

    var canvas = el("canvas", { width: "560", height: "420", class: "m3d-canvas" });
    var ctx = canvas.getContext("2d");

    function getSelected() {
      return findObj(scene.objects, selectedId);
    }

    function snapshot() {
      return JSON.stringify({
        name: scene.name,
        totalFrames: scene.totalFrames,
        fps: scene.fps,
        objects: scene.objects,
        keyframes: scene.keyframes
      });
    }

    function pushUndo() {
      undoStack.push(snapshot());
      if (undoStack.length > 25) undoStack.shift();
      redoStack = [];
      updateUndoRedoUI();
    }

    function applySnapshot(json) {
      var data = JSON.parse(json);
      scene.name = data.name || scene.name;
      scene.totalFrames = data.totalFrames || 30;
      scene.fps = data.fps || 12;
      scene.objects = data.objects || [];
      scene.keyframes = data.keyframes || [];
      if (!findObj(scene.objects, selectedId)) {
        selectedId = scene.objects[0] ? scene.objects[0].id : null;
      }
      renderAll();
    }

    function updateUndoRedoUI() {
      btnUndo.disabled = undoStack.length === 0;
      btnRedo.disabled = redoStack.length === 0;
    }

    /* ---------------- Camera & Projection ---------------- */
    function getCamBasis() {
      var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      var eye = [
        cam.target[0] + cam.dist * cp * sy,
        cam.target[1] + cam.dist * sp,
        cam.target[2] + cam.dist * cp * cy
      ];
      var fwd = vNorm(vSub(cam.target, eye));
      var right = vNorm(vCross(fwd, [0, 1, 0]));
      var up = vCross(right, fwd);
      return { eye: eye, fwd: fwd, right: right, up: up };
    }

    function project(p, basis, cw, ch, fovScale) {
      var rel = vSub(p, basis.eye);
      var x = vDot(rel, basis.right);
      var y = vDot(rel, basis.up);
      var z = vDot(rel, basis.fwd);
      if (z <= 0.12) return null;
      var k = fovScale / z;
      return { x: cw / 2 + x * k, y: ch / 2 - y * k, z: z };
    }

    /* ---------------- Software 3D Renderer ---------------- */
    function renderViewport(targetCtx, cw, ch, opts) {
      var o = opts || {};
      var recordHits = !!o.recordHits;
      var basis = getCamBasis();
      var fovScale = Math.min(cw, ch) * 1.15;

      // Meadow sky-to-horizon backdrop
      var bg = targetCtx.createLinearGradient(0, 0, 0, ch);
      bg.addColorStop(0, "#7ec4ff");
      bg.addColorStop(0.58, "#d9f0ff");
      bg.addColorStop(0.62, "#bfe3a2");
      bg.addColorStop(1, "#7ab85d");
      targetCtx.fillStyle = bg;
      targetCtx.fillRect(0, 0, cw, ch);

      // Floor grid + RGB axes
      if (showGrid && !o.hideOverlay) {
        targetCtx.lineWidth = 1;
        for (var g = -4; g <= 4; g++) {
          var p1 = project([g, 0, -4], basis, cw, ch, fovScale);
          var p2 = project([g, 0, 4], basis, cw, ch, fovScale);
          if (p1 && p2) {
            targetCtx.strokeStyle = g === 0 ? "rgba(40,95,180,0.65)" : "rgba(45,68,38,0.22)";
            targetCtx.beginPath(); targetCtx.moveTo(p1.x, p1.y); targetCtx.lineTo(p2.x, p2.y); targetCtx.stroke();
          }
          var q1 = project([-4, 0, g], basis, cw, ch, fovScale);
          var q2 = project([4, 0, g], basis, cw, ch, fovScale);
          if (q1 && q2) {
            targetCtx.strokeStyle = g === 0 ? "rgba(195,55,55,0.65)" : "rgba(45,68,38,0.22)";
            targetCtx.beginPath(); targetCtx.moveTo(q1.x, q1.y); targetCtx.lineTo(q2.x, q2.y); targetCtx.stroke();
          }
        }
        // Y axis
        var ya = project([0, 0, 0], basis, cw, ch, fovScale);
        var yb = project([0, 1.5, 0], basis, cw, ch, fovScale);
        if (ya && yb) {
          targetCtx.strokeStyle = "rgba(38,145,45,0.7)";
          targetCtx.lineWidth = 1.5;
          targetCtx.beginPath(); targetCtx.moveTo(ya.x, ya.y); targetCtx.lineTo(yb.x, yb.y); targetCtx.stroke();
        }
      }

      // Build face list across all visible objects
      var drawFaces = [];
      if (recordHits) projectedVerts = [];

      scene.objects.forEach(function (obj) {
        if (obj.visible === false) return;
        var wm = getWorldMatrix(obj, scene.objects);
        var wVerts = obj.verts.map(function (v) { return transformPoint(wm, v); });
        var pVerts = wVerts.map(function (wv) { return project(wv, basis, cw, ch, fovScale); });
        var isSel = !o.hideOverlay && obj.id === selectedId;

        if (recordHits && isSel && tool === "vertices") {
          pVerts.forEach(function (pv, vi) {
            if (pv) projectedVerts.push({ idx: vi, x: pv.x, y: pv.y, z: pv.z });
          });
        }

        obj.faces.forEach(function (face) {
          var pts2 = [];
          var zSum = 0;
          var ok = true;
          for (var fi = 0; fi < face.length; fi++) {
            var pv = pVerts[face[fi]];
            if (!pv) { ok = false; break; }
            pts2.push(pv);
            zSum += pv.z;
          }
          if (!ok || pts2.length < 3) return;

          // Compute world-space normal for lighting & backface culling
          var a = wVerts[face[0]];
          var b = wVerts[face[1]];
          var c = wVerts[face[2]];
          var n = vNorm(vCross(vSub(b, a), vSub(c, a)));
          var center = [
            (a[0] + b[0] + c[0]) / 3,
            (a[1] + b[1] + c[1]) / 3,
            (a[2] + b[2] + c[2]) / 3
          ];
          var toEye = vNorm(vSub(basis.eye, center));
          var facing = vDot(n, toEye);
          if (shadeMode !== "wire" && obj.kind !== "plane" && facing < -0.05) return;

          var lightN = facing < 0 ? [-n[0], -n[1], -n[2]] : n;
          var lambert = clamp(vDot(lightN, sunDir), 0, 1);
          var shade = 0.50 + 0.60 * lambert;

          drawFaces.push({
            objId: obj.id,
            isSel: isSel,
            pts: pts2,
            depth: zSum / pts2.length,
            fill: shadeHex(obj.color, shade)
          });
        });
      });

      // Painter's algorithm: furthest faces first
      drawFaces.sort(function (a, b) { return b.depth - a.depth; });
      if (recordHits) hitFaces = drawFaces.slice().reverse();

      drawFaces.forEach(function (f) {
        targetCtx.beginPath();
        targetCtx.moveTo(f.pts[0].x, f.pts[0].y);
        for (var i = 1; i < f.pts.length; i++) targetCtx.lineTo(f.pts[i].x, f.pts[i].y);
        targetCtx.closePath();

        if (shadeMode !== "wire") {
          targetCtx.fillStyle = f.fill;
          targetCtx.fill();
        }
        if (shadeMode === "wire") {
          targetCtx.strokeStyle = f.isSel ? "#ffe066" : "#223344";
          targetCtx.lineWidth = f.isSel ? 1.8 : 1.1;
          targetCtx.stroke();
        } else if (shadeMode === "edges" || f.isSel) {
          targetCtx.strokeStyle = f.isSel ? "#ffe066" : "rgba(45,27,11,0.52)";
          targetCtx.lineWidth = f.isSel ? 1.8 : 1.0;
          targetCtx.stroke();
        }
      });

      // Draw vertex handles in Vertex Edit mode
      if (!o.hideOverlay && tool === "vertices" && recordHits) {
        projectedVerts.forEach(function (pv) {
          var isActive = pv.idx === selectedVertIdx;
          targetCtx.beginPath();
          targetCtx.arc(pv.x, pv.y, isActive ? 6 : 4, 0, Math.PI * 2);
          targetCtx.fillStyle = isActive ? "#ff4b4b" : "#ffe066";
          targetCtx.fill();
          targetCtx.strokeStyle = "#2d1b0b";
          targetCtx.lineWidth = 1.5;
          targetCtx.stroke();
        });
      }
    }

    function draw() {
      renderViewport(ctx, canvas.width, canvas.height, { recordHits: true });
    }

    /* ---------------- Keyframe Interpolation & Playback ---------------- */
    function hasKeyframeAt(frame) {
      return scene.keyframes.some(function (k) { return k.frame === frame; });
    }

    function lerpArr(a, b, t) {
      return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t
      ];
    }

    function applyPoseAtFrame(frame) {
      if (!scene.keyframes.length) return;
      var sorted = scene.keyframes.slice().sort(function (a, b) { return a.frame - b.frame; });
      scene.objects.forEach(function (obj) {
        var prev = null;
        var next = null;
        for (var i = 0; i < sorted.length; i++) {
          var kf = sorted[i];
          if (kf.poses && kf.poses[obj.id]) {
            if (kf.frame <= frame) prev = kf;
            if (kf.frame >= frame && !next) next = kf;
          }
        }
        if (prev && next && prev !== next) {
          var t = (frame - prev.frame) / Math.max(0.001, next.frame - prev.frame);
          var pa = prev.poses[obj.id];
          var pb = next.poses[obj.id];
          if (pa.pos && pb.pos) obj.pos = lerpArr(pa.pos, pb.pos, t);
          if (pa.rot && pb.rot) obj.rot = lerpArr(pa.rot, pb.rot, t);
          if (pa.scale && pb.scale) obj.scale = lerpArr(pa.scale, pb.scale, t);
        } else {
          var single = prev || next;
          if (single && single.poses[obj.id]) {
            var sp = single.poses[obj.id];
            if (sp.pos) obj.pos = sp.pos.slice();
            if (sp.rot) obj.rot = sp.rot.slice();
            if (sp.scale) obj.scale = sp.scale.slice();
          }
        }
      });
    }

    function setFrame(f) {
      currentFrame = clamp(Math.round(f), 1, scene.totalFrames || 30);
      applyPoseAtFrame(currentFrame);
      draw();
      renderTimeline();
      if (!playing) renderInspector();
    }

    function setKeyframe() {
      pushUndo();
      var pose = capturePose(scene.objects);
      var existing = scene.keyframes.find(function (k) { return k.frame === currentFrame; });
      if (existing) existing.poses = pose;
      else scene.keyframes.push({ frame: currentFrame, poses: pose });
      scene.keyframes.sort(function (a, b) { return a.frame - b.frame; });
      window.Ultima.Sound.save();
      window.Ultima.OS.toast("Keyframed pose on Frame " + currentFrame + "!");
      renderTimeline();
    }

    function deleteKeyframe() {
      if (!hasKeyframeAt(currentFrame)) return;
      pushUndo();
      scene.keyframes = scene.keyframes.filter(function (k) { return k.frame !== currentFrame; });
      window.Ultima.Sound.click();
      renderTimeline();
    }

    function updateLoopState() {
      var needLoop = playing || turntable;
      if (needLoop && !rafId) {
        lastFrameTs = performance.now();
        frameAccum = 0;
        rafId = requestAnimationFrame(loopStep);
      } else if (!needLoop && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function loopStep(now) {
      if (!playing && !turntable) { rafId = null; return; }
      var dt = Math.min(0.1, (now - lastFrameTs) / 1000);
      lastFrameTs = now;
      if (turntable) {
        cam.yaw += dt * 0.85;
      }
      if (playing) {
        var stepDur = 1 / Math.max(1, scene.fps || 12);
        frameAccum += dt;
        if (frameAccum >= stepDur) {
          frameAccum -= stepDur;
          var nextF = currentFrame + 1;
          if (nextF > (scene.totalFrames || 30)) nextF = 1;
          currentFrame = nextF;
          applyPoseAtFrame(currentFrame);
          renderTimeline();
        }
      }
      draw();
      rafId = requestAnimationFrame(loopStep);
    }

    function togglePlay() {
      playing = !playing;
      btnPlay.innerHTML = playing ? "&#9208;" : "&#9654;";
      updateLoopState();
      if (!playing) renderInspector();
    }

    function stopAllMotion() {
      playing = false;
      turntable = false;
      btnPlay.innerHTML = "&#9654;";
      btnTurn.classList.remove("active");
      updateLoopState();
    }

    /* ---------------- Scene Actions ---------------- */
    function addPrimitive(kind, label) {
      pushUndo();
      var part = makePart({
        name: label || (kind.charAt(0).toUpperCase() + kind.slice(1)),
        kind: kind,
        color: kind === "star" ? "#f7c948" : kind === "plane" ? "#7ac74f" : "#6ea8fe",
        pos: [0, kind === "plane" ? 0.02 : 0.6, 0]
      });
      scene.objects.push(part);
      selectedId = part.id;
      selectedVertIdx = 0;
      window.Ultima.Sound.open();
      renderAll();
    }

    function duplicateObject(obj, mirrorX) {
      if (!obj) return;
      pushUndo();
      var copy = clone(obj);
      copy.id = uid("part");
      copy.name = obj.name + (mirrorX ? " (Mirror)" : " Copy");
      if (mirrorX) {
        copy.pos[0] = -copy.pos[0];
        copy.rot[1] = -copy.rot[1];
        copy.rot[2] = -copy.rot[2];
        copy.verts = copy.verts.map(function (v) { return [-v[0], v[1], v[2]]; });
        copy.faces = copy.faces.map(function (f) { return f.slice().reverse(); });
      } else {
        copy.pos[0] += 0.45;
      }
      scene.objects.push(copy);
      selectedId = copy.id;
      window.Ultima.Sound.click();
      renderAll();
    }

    function deleteObject(objId) {
      var target = findObj(scene.objects, objId);
      if (!target) return;
      pushUndo();
      scene.objects.forEach(function (o) {
        if (o.parentId === objId) o.parentId = target.parentId || "";
      });
      scene.objects = scene.objects.filter(function (o) { return o.id !== objId; });
      if (selectedId === objId) selectedId = scene.objects[0] ? scene.objects[0].id : null;
      window.Ultima.Sound.close();
      renderAll();
    }

    function loadPreset(presetName) {
      stopAllMotion();
      pushUndo();
      scene = createScenePreset(presetName);
      activeFileId = null;
      currentFrame = 1;
      selectedId = scene.objects[0] ? scene.objects[0].id : null;
      selectedVertIdx = 0;
      applyPoseAtFrame(1);
      window.Ultima.Sound.open();
      renderAll();
    }

    /* ---------------- Save / Open .m3d ---------------- */
    var openPickerBar = el("div", { class: "m3d-picker-bar hidden" });
    function showOpenPicker() {
      window.Ultima.UI.openFileDialog({
        title: "Open Meadow3D Scene (.m3d)",
        startFolder: "Projects",
        filter: function (f) { return /\.m3d$/i.test(f.name || ""); },
        okLabel: "Open"
      }).then(function (file) {
        if (!file) return;
        openPickerBar.classList.add("hidden");
        loadProjectFile(file.id);
      });
    }

    function saveProject() {
      var existingInit = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
      var defFolder = (existingInit && existingInit.folder) || "Projects";
      window.Ultima.UI.saveFileDialog({
        title: "Save Meadow3D Scene (.m3d)",
        defaultFolder: defFolder,
        defaultName: scene.name || "Scene.m3d",
        extension: ".m3d",
        okLabel: "Save"
      }).then(function (res) {
        if (!res) return;
        var fname = res.name;
        if (!/\.m3d$/i.test(fname)) fname += ".m3d";
        scene.name = fname;
        var existing = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
        var targetId = (existing && existing.folder === res.folder && existing.name.toLowerCase() === fname.toLowerCase()) ? activeFileId : null;
        window.Ultima.FS.writeAsync(res.folder, fname, "text", snapshot(), targetId).then(function (saved) {
          activeFileId = saved.id;
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Saved " + saved.name + " to " + (saved.folder || res.folder) + "/!");
        }).catch(function (err) { window.Ultima.OS.toast(err.message); });
      });
    }

    function loadProjectFile(fileId) {
      window.Ultima.FS.readAsync(fileId).then(function (f) {
        if (!f || !f.content) return;
        var data = JSON.parse(f.content);
        if (!data || !Array.isArray(data.objects)) throw new Error("Invalid .m3d scene file.");
        stopAllMotion();
        activeFileId = f.id;
        scene = {
          version: 1,
          name: data.name || f.name,
          totalFrames: data.totalFrames || 30,
          fps: data.fps || 12,
          objects: data.objects,
          keyframes: data.keyframes || []
        };
        currentFrame = 1;
        selectedId = scene.objects[0] ? scene.objects[0].id : null;
        selectedVertIdx = 0;
        applyPoseAtFrame(1);
        renderAll();
        window.Ultima.OS.toast("Opened " + f.name);
      }).catch(function (err) {
        window.Ultima.OS.toast("Could not open .m3d: " + err.message);
      });
    }

    /* ---------------- Exports (PNG, GIF, .OBJ) ---------------- */
    function exportPng() {
      var ec = document.createElement("canvas");
      ec.width = 480;
      ec.height = 360;
      renderViewport(ec.getContext("2d"), ec.width, ec.height, { hideOverlay: true });
      var dataUrl = ec.toDataURL("image/png");
      var fname = (scene.name.replace(/\.m3d$/i, "") || "Meadow3D") + ".png";
      window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl).then(function () {
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Saved " + fname + " to Pictures/!");
      }).catch(function (err) { window.Ultima.OS.toast(err.message); });
    }

    function exportGif() {
      if (exporting || !window.Ultima.GIF) return;
      stopAllMotion();
      exporting = true;
      var origYaw = cam.yaw;
      var origFrame = currentFrame;
      var useAnim = scene.keyframes.length >= 2;
      var count = useAnim ? (scene.totalFrames || 30) : 24;
      var fps = useAnim ? (scene.fps || 12) : 12;
      var gw = 320, gh = 240;
      var frames = [];

      for (var i = 0; i < count; i++) {
        if (useAnim) applyPoseAtFrame(i + 1);
        else cam.yaw = origYaw + (i / count) * Math.PI * 2;
        var fc = document.createElement("canvas");
        fc.width = gw; fc.height = gh;
        renderViewport(fc.getContext("2d"), gw, gh, { hideOverlay: true });
        frames.push(fc);
      }
      cam.yaw = origYaw;
      applyPoseAtFrame(origFrame);
      draw();

      try {
        var blob = window.Ultima.GIF.encodeFramesToBlob(frames, fps);
        window.Ultima.GIF.blobToDataURL(blob, function (err, dataUrl) {
          exporting = false;
          if (err) { window.Ultima.OS.toast(err.message); return; }
          var fname = (scene.name.replace(/\.m3d$/i, "") || "Meadow3D") + ".gif";
          window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl).then(function () {
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Exported " + fname + " to Pictures/!");
          }).catch(function (e2) { window.Ultima.OS.toast(e2.message); });
        });
      } catch (encErr) {
        exporting = false;
        window.Ultima.OS.toast(encErr.message);
      }
    }

    function downloadObj() {
      var objText = exportOBJ(scene.objects, scene.name);
      var blob = new Blob([objText], { type: "text/plain" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = (scene.name.replace(/\.m3d$/i, "") || "Meadow3D") + ".obj";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      window.Ultima.Sound.save();
      window.Ultima.OS.toast("Downloaded " + a.download + "!");
    }

    /* ---------------- Dropdown Menus & Toolbar ---------------- */
    var sceneDrop = el("div", { class: "app-dropdown hidden" }, [
      el("button", { type: "button", class: "app-dropdown-item", text: "New (Cube)", onClick: function () { closeMenus(); loadPreset("cube"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Load Blocky Buddy (Posable)", onClick: function () { closeMenus(); loadPreset("buddy"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Load Low-Poly Sunflower", onClick: function () { closeMenus(); loadPreset("sunflower"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Open .m3d...", onClick: function () { closeMenus(); showOpenPicker(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Save .m3d", onClick: function () { closeMenus(); saveProject(); } })
    ]);

    var addDrop = el("div", { class: "app-dropdown hidden" }, [
      el("button", { type: "button", class: "app-dropdown-item", text: "Cube", onClick: function () { closeMenus(); addPrimitive("cube", "Cube"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Sphere", onClick: function () { closeMenus(); addPrimitive("sphere", "Sphere"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Cylinder", onClick: function () { closeMenus(); addPrimitive("cylinder", "Cylinder"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Cone", onClick: function () { closeMenus(); addPrimitive("cone", "Cone"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Pyramid", onClick: function () { closeMenus(); addPrimitive("pyramid", "Pyramid"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Plane", onClick: function () { closeMenus(); addPrimitive("plane", "Plane"); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Sunflower Star", onClick: function () { closeMenus(); addPrimitive("star", "Sunflower Star"); } })
    ]);

    var exportDrop = el("div", { class: "app-dropdown hidden" }, [
      el("button", { type: "button", class: "app-dropdown-item", text: "📸 Export PNG (Pictures/)", onClick: function () { closeMenus(); exportPng(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "🎞 Export GIF (Pictures/)", onClick: function () { closeMenus(); exportGif(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "📦 Download .OBJ", onClick: function () { closeMenus(); downloadObj(); } })
    ]);

    function closeMenus() {
      sceneDrop.classList.add("hidden");
      addDrop.classList.add("hidden");
      exportDrop.classList.add("hidden");
    }

    function makeMenu(labelHtml, dropEl) {
      return el("div", { class: "app-menu-wrap" }, [
        el("button", {
          type: "button", class: "ui-btn", html: labelHtml,
          onClick: function (e) {
            e.stopPropagation();
            var wasHidden = dropEl.classList.contains("hidden");
            closeMenus();
            if (wasHidden) dropEl.classList.remove("hidden");
            window.Ultima.Sound.click();
          }
        }),
        dropEl
      ]);
    }

    function onDocClick(e) {
      if (!e.target || !e.target.closest || !e.target.closest(".app-menu-wrap")) closeMenus();
    }
    document.addEventListener("click", onDocClick);

    var toolBtns = {};
    function setTool(t) {
      tool = t;
      Object.keys(toolBtns).forEach(function (k) { toolBtns[k].classList.toggle("active", k === t); });
      draw();
      renderInspector();
      window.Ultima.Sound.click();
    }
    [["orbit", "Orbit"], ["pan", "Pan"], ["move", "Move"], ["rotate", "Rotate"], ["vertices", "Vertices"]].forEach(function (pair) {
      toolBtns[pair[0]] = el("button", {
        type: "button", class: "ui-btn" + (tool === pair[0] ? " active" : ""),
        text: pair[1], onClick: function () { setTool(pair[0]); }
      });
    });

    var shadeBtns = {};
    function setShade(m) {
      shadeMode = m;
      Object.keys(shadeBtns).forEach(function (k) { shadeBtns[k].classList.toggle("active", k === m); });
      draw();
    }
    [["shaded", "Shaded"], ["edges", "Edges"], ["wire", "Wire"]].forEach(function (pair) {
      shadeBtns[pair[0]] = el("button", {
        type: "button", class: "ui-btn" + (shadeMode === pair[0] ? " active" : ""),
        text: pair[1], onClick: function () { setShade(pair[0]); }
      });
    });

    var btnUndo = el("button", {
      type: "button", class: "ui-btn", text: "Undo", disabled: "disabled",
      onClick: function () {
        if (!undoStack.length) return;
        redoStack.push(snapshot());
        applySnapshot(undoStack.pop());
        updateUndoRedoUI();
      }
    });
    var btnRedo = el("button", {
      type: "button", class: "ui-btn", text: "Redo", disabled: "disabled",
      onClick: function () {
        if (!redoStack.length) return;
        undoStack.push(snapshot());
        applySnapshot(redoStack.pop());
        updateUndoRedoUI();
      }
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      makeMenu("Scene &#9662;", sceneDrop),
      makeMenu("+ Add &#9662;", addDrop),
      toolBtns.orbit, toolBtns.pan, toolBtns.move, toolBtns.rotate, toolBtns.vertices,
      shadeBtns.shaded, shadeBtns.edges, shadeBtns.wire,
      btnUndo, btnRedo,
      makeMenu("Export &#9662;", exportDrop)
    ]);

    /* ---------------- Left Outliner (Hierarchy) ---------------- */
    var outlinerList = el("div", { class: "m3d-outliner-list" });
    var outlinerPanel = el("div", { class: "m3d-outliner" }, [
      el("div", { class: "m3d-pane-head", text: "Parts (Hierarchy)" }),
      outlinerList
    ]);

    function renderOutliner() {
      outlinerList.innerHTML = "";
      var added = {};
      function addRow(obj, depth) {
        if (!obj || added[obj.id]) return;
        added[obj.id] = true;
        var indent = depth * 12;
        var row = el("div", {
          class: "m3d-part-row" + (obj.id === selectedId ? " active" : ""),
          style: "padding-left:" + (6 + indent) + "px;",
          onClick: function () { selectedId = obj.id; selectedVertIdx = 0; renderAll(); window.Ultima.Sound.click(); }
        }, [
          el("span", { class: "m3d-swatch", style: "background:" + (obj.color || "#f5b82e") + ";" }),
          el("span", { class: "m3d-part-name", text: (depth > 0 ? "└ " : "") + obj.name }),
          el("div", { class: "m3d-part-acts" }, [
            el("button", {
              type: "button", class: "vox-mini-btn" + (obj.visible === false ? " is-mute" : ""), html: "&#128065;", title: "Show/Hide",
              onClick: function (e) { e.stopPropagation(); obj.visible = obj.visible === false; draw(); renderOutliner(); }
            }),
            el("button", {
              type: "button", class: "vox-mini-btn", text: "D", title: "Duplicate",
              onClick: function (e) { e.stopPropagation(); duplicateObject(obj, false); }
            }),
            el("button", {
              type: "button", class: "vox-mini-btn", text: "M", title: "Mirror X",
              onClick: function (e) { e.stopPropagation(); duplicateObject(obj, true); }
            }),
            el("button", {
              type: "button", class: "vox-mini-btn", text: "×", title: "Delete",
              onClick: function (e) { e.stopPropagation(); deleteObject(obj.id); }
            })
          ])
        ]);
        outlinerList.appendChild(row);
        scene.objects.forEach(function (ch) {
          if (ch.parentId === obj.id) addRow(ch, depth + 1);
        });
      }
      scene.objects.forEach(function (o) {
        if (!o.parentId || !findObj(scene.objects, o.parentId)) addRow(o, 0);
      });
      scene.objects.forEach(function (o) { if (!added[o.id]) addRow(o, 0); });
    }

    /* ---------------- Center Viewport + Camera Bar ---------------- */
    var btnGrid = el("button", {
      type: "button", class: "ui-btn active", text: "Grid",
      onClick: function () { showGrid = !showGrid; btnGrid.classList.toggle("active", showGrid); draw(); }
    });
    var btnTurn = el("button", {
      type: "button", class: "ui-btn", text: "Turntable",
      onClick: function () { turntable = !turntable; btnTurn.classList.toggle("active", turntable); updateLoopState(); }
    });

    var viewportPanel = el("div", { class: "m3d-viewport" }, [
      el("div", { class: "m3d-canvas-wrap" }, [canvas]),
      el("div", { class: "m3d-cam-bar" }, [
        el("button", { type: "button", class: "ui-btn", text: "Reset Cam", onClick: function () { cam = { yaw: 0.55, pitch: 0.34, dist: 5.4, target: [0, 1.0, 0] }; draw(); } }),
        btnGrid,
        el("button", { type: "button", class: "ui-btn", text: "Zoom −", onClick: function () { cam.dist = clamp(cam.dist * 1.18, 1.6, 16); draw(); } }),
        el("button", { type: "button", class: "ui-btn", text: "Zoom +", onClick: function () { cam.dist = clamp(cam.dist * 0.84, 1.6, 16); draw(); } }),
        btnTurn
      ])
    ]);

    // Viewport Pointer Interaction
    var drag = null;
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      cam.dist = clamp(cam.dist * (e.deltaY > 0 ? 1.1 : 0.9), 1.6, 16);
      draw();
    }, { passive: false });

    canvas.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      var rect = canvas.getBoundingClientRect();
      var sx = (e.clientX - rect.left) * (canvas.width / (rect.width || 1));
      var sy = (e.clientY - rect.top) * (canvas.height / (rect.height || 1));

      if (tool === "vertices") {
        var best = null;
        var bestD = 18;
        projectedVerts.forEach(function (pv) {
          var d = Math.hypot(pv.x - sx, pv.y - sy);
          if (d < bestD) { bestD = d; best = pv; }
        });
        if (best) {
          selectedVertIdx = best.idx;
          var selV = getSelected();
          if (selV && selV.verts[selectedVertIdx]) {
            pushUndo();
            drag = {
              mode: "vertex", obj: selV, vIdx: selectedVertIdx,
              sx: e.clientX, sy: e.clientY, moved: false,
              origV: selV.verts[selectedVertIdx].slice()
            };
            canvas.setPointerCapture(e.pointerId);
            draw();
            renderInspector();
            return;
          }
        }
      }

      var effectiveMode = (e.button === 2 || e.shiftKey) ? "pan" : tool;
      var sel = getSelected();
      if ((effectiveMode === "move" || effectiveMode === "rotate") && sel) {
        pushUndo();
        drag = {
          mode: effectiveMode, obj: sel,
          sx: e.clientX, sy: e.clientY, clickX: sx, clickY: sy, moved: false,
          origPos: sel.pos.slice(), origRot: sel.rot.slice()
        };
      } else {
        drag = {
          mode: effectiveMode === "pan" ? "pan" : "orbit",
          sx: e.clientX, sy: e.clientY, clickX: sx, clickY: sy, moved: false,
          origYaw: cam.yaw, origPitch: cam.pitch, origTarget: cam.target.slice()
        };
      }
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.sx;
      var dy = e.clientY - drag.sy;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      var basis = getCamBasis();

      if (drag.mode === "orbit") {
        cam.yaw = drag.origYaw - dx * 0.01;
        cam.pitch = clamp(drag.origPitch + dy * 0.01, -1.25, 1.35);
      } else if (drag.mode === "pan") {
        var panScale = cam.dist * 0.0022;
        cam.target = [
          drag.origTarget[0] - basis.right[0] * dx * panScale + basis.up[0] * dy * panScale,
          drag.origTarget[1] - basis.right[1] * dx * panScale + basis.up[1] * dy * panScale,
          drag.origTarget[2] - basis.right[2] * dx * panScale + basis.up[2] * dy * panScale
        ];
      } else if (drag.mode === "move" && drag.obj) {
        var moveScale = cam.dist * 0.003;
        drag.obj.pos = [
          drag.origPos[0] + basis.right[0] * dx * moveScale - basis.up[0] * dy * moveScale,
          drag.origPos[1] + basis.right[1] * dx * moveScale - basis.up[1] * dy * moveScale,
          drag.origPos[2] + basis.right[2] * dx * moveScale - basis.up[2] * dy * moveScale
        ];
      } else if (drag.mode === "rotate" && drag.obj) {
        drag.obj.rot = [
          Math.round(drag.origRot[0] + dy * 0.7),
          Math.round(drag.origRot[1] + dx * 0.7),
          drag.origRot[2]
        ];
      } else if (drag.mode === "vertex" && drag.obj && drag.obj.verts[drag.vIdx]) {
        var vScale = cam.dist * 0.0024;
        drag.obj.verts[drag.vIdx] = [
          drag.origV[0] + basis.right[0] * dx * vScale - basis.up[0] * dy * vScale,
          drag.origV[1] + basis.right[1] * dx * vScale - basis.up[1] * dy * vScale,
          drag.origV[2] + basis.right[2] * dx * vScale - basis.up[2] * dy * vScale
        ];
      }
      draw();
    });

    canvas.addEventListener("pointerup", function () {
      if (!drag) return;
      var wasClick = !drag.moved && drag.clickX != null;
      var cx = drag.clickX, cy = drag.clickY;
      var wasEditing = drag.moved && (drag.mode === "move" || drag.mode === "rotate" || drag.mode === "vertex");
      drag = null;

      if (wasClick) {
        for (var i = 0; i < hitFaces.length; i++) {
          if (pointInPoly(cx, cy, hitFaces[i].pts)) {
            selectedId = hitFaces[i].objId;
            selectedVertIdx = 0;
            window.Ultima.Sound.click();
            renderAll();
            return;
          }
        }
      } else if (wasEditing) {
        renderInspector();
      }
    });
    canvas.addEventListener("pointercancel", function () { drag = null; });

    /* ---------------- Right Inspector ---------------- */
    var inspectorBody = el("div", { class: "m3d-inspector-body" });
    var inspectorPanel = el("div", { class: "m3d-inspector" }, [
      el("div", { class: "m3d-pane-head", text: "Inspector" }),
      inspectorBody
    ]);

    function addVecSliders(label, arr, min, max, step, onChange) {
      inspectorBody.appendChild(el("div", { class: "m3d-lbl", text: label }));
      ["X", "Y", "Z"].forEach(function (axis, idx) {
        var valSpan = el("span", { class: "m3d-val", text: Number(arr[idx]).toFixed(step < 1 ? 2 : 0) });
        var slider = el("input", {
          type: "range", min: String(min), max: String(max), step: String(step), value: String(arr[idx]),
          onInput: function (e) {
            var v = Number(e.target.value);
            arr[idx] = v;
            valSpan.textContent = v.toFixed(step < 1 ? 2 : 0);
            if (onChange) onChange();
            draw();
          }
        });
        inspectorBody.appendChild(el("div", { class: "m3d-slider-row" }, [
          el("span", { class: "m3d-axis", text: axis }),
          slider,
          valSpan
        ]));
      });
    }

    function renderInspector() {
      inspectorBody.innerHTML = "";
      var obj = getSelected();
      if (!obj) {
        inspectorBody.appendChild(el("div", { class: "m3d-empty", text: "Select a part or click + Add ▾ to begin sculpting!" }));
        return;
      }

      if (tool === "vertices") {
        inspectorBody.appendChild(el("div", { class: "m3d-lbl", text: "Vertex Edit: " + obj.name }));
        inspectorBody.appendChild(el("div", {
          class: "m3d-hint",
          text: "Tap any yellow dot on the 3D model and drag, or tweak Vertex #" + selectedVertIdx + " below."
        }));
        var v = obj.verts[selectedVertIdx] || obj.verts[0];
        if (v) addVecSliders("Vertex #" + selectedVertIdx, v, -2, 2, 0.05);
        inspectorBody.appendChild(el("button", {
          type: "button", class: "ui-btn", text: "Reset Mesh",
          onClick: function () {
            pushUndo();
            var fresh = buildPrimitive(obj.kind);
            obj.verts = fresh.verts;
            obj.faces = fresh.faces;
            selectedVertIdx = 0;
            draw();
            renderInspector();
          }
        }));
        return;
      }

      inspectorBody.appendChild(el("div", { class: "m3d-lbl", text: "Part Name" }));
      inspectorBody.appendChild(el("input", {
        class: "ui-input", type: "text", value: obj.name || "",
        onInput: function (e) { obj.name = e.target.value; renderOutliner(); }
      }));

      inspectorBody.appendChild(el("div", { class: "m3d-row" }, [
        el("span", { class: "m3d-lbl", text: "Color:" }),
        el("input", {
          type: "color", value: obj.color || "#f5b82e",
          onInput: function (e) { obj.color = e.target.value; draw(); renderOutliner(); }
        })
      ]));

      inspectorBody.appendChild(el("div", { class: "m3d-lbl", text: "Parent Part (Bone)" }));
      var parentOpts = [el("option", { value: "", text: "(None / Root)", selected: !obj.parentId ? "selected" : null })];
      scene.objects.forEach(function (cand) {
        if (cand.id === obj.id) return;
        if (isDescendant(scene.objects, cand.id, obj.id)) return;
        parentOpts.push(el("option", { value: cand.id, text: cand.name, selected: obj.parentId === cand.id ? "selected" : null }));
      });
      inspectorBody.appendChild(el("select", {
        class: "ui-select",
        onChange: function (e) { pushUndo(); obj.parentId = e.target.value; renderAll(); }
      }, parentOpts));

      addVecSliders("Position", obj.pos, -4, 4, 0.05);
      addVecSliders("Rotation (deg)", obj.rot, -180, 180, 1);
      addVecSliders("Scale", obj.scale, 0.1, 4, 0.05);

      inspectorBody.appendChild(el("div", { class: "m3d-lbl", text: "Quick Sculpt" }));
      inspectorBody.appendChild(el("div", { class: "m3d-row" }, [
        el("button", {
          type: "button", class: "ui-btn", text: "Taper Top",
          onClick: function () {
            pushUndo();
            obj.verts.forEach(function (v) { if (v[1] > 0.05) { v[0] *= 0.8; v[2] *= 0.8; } });
            draw();
          }
        }),
        el("button", {
          type: "button", class: "ui-btn", text: "Widen Top",
          onClick: function () {
            pushUndo();
            obj.verts.forEach(function (v) { if (v[1] > 0.05) { v[0] *= 1.25; v[2] *= 1.25; } });
            draw();
          }
        }),
        el("button", {
          type: "button", class: "ui-btn", text: "Reset Pose",
          onClick: function () {
            pushUndo();
            obj.rot = [0, 0, 0];
            obj.scale = [1, 1, 1];
            draw();
            renderInspector();
          }
        })
      ]));
    }

    /* ---------------- Bottom Keyframe Timeline ---------------- */
    var btnPlay = el("button", { type: "button", class: "ui-btn ui-btn-primary", html: "&#9654;", title: "Play / Pause", onClick: togglePlay });
    var frameLbl = el("span", { class: "m3d-frame-lbl", text: "Frame 1 / 30" });
    var fpsSelect = el("select", {
      class: "ui-select",
      onChange: function (e) { scene.fps = Number(e.target.value) || 12; }
    }, [6, 10, 12, 24].map(function (f) {
      return el("option", { value: String(f), text: f + " FPS", selected: (scene.fps || 12) === f ? "selected" : null });
    }));
    var frameBar = el("div", { class: "m3d-frame-bar" });

    function renderTimeline() {
      var total = scene.totalFrames || 30;
      frameLbl.textContent = "Frame " + currentFrame + " / " + total;
      frameBar.innerHTML = "";
      for (var f = 1; f <= total; f++) {
        (function (fn) {
          var isKey = hasKeyframeAt(fn);
          var isCur = fn === currentFrame;
          frameBar.appendChild(el("button", {
            type: "button",
            class: "m3d-frame-cell" + (isCur ? " active" : "") + (isKey ? " has-key" : ""),
            title: "Frame " + fn + (isKey ? " (Keyframed)" : ""),
            text: isKey ? "◆" : (fn % 5 === 0 || fn === 1 ? String(fn) : ""),
            onClick: function () { setFrame(fn); }
          }));
        })(f);
      }
    }

    var timelinePanel = el("div", { class: "m3d-timeline" }, [
      el("div", { class: "m3d-tl-controls" }, [
        btnPlay,
        el("button", { type: "button", class: "ui-btn", html: "&#9664;", onClick: function () { setFrame(currentFrame - 1); } }),
        el("button", { type: "button", class: "ui-btn", html: "&#9654;", onClick: function () { setFrame(currentFrame + 1); } }),
        frameLbl,
        fpsSelect,
        el("button", { type: "button", class: "ui-btn ui-btn-primary", text: "◆ Set Key", onClick: setKeyframe }),
        el("button", { type: "button", class: "ui-btn", text: "Del Key", onClick: deleteKeyframe })
      ]),
      frameBar
    ]);

    function renderAll() {
      renderOutliner();
      renderInspector();
      renderTimeline();
      draw();
      updateUndoRedoUI();
    }

    container.appendChild(el("div", { class: "m3d-layout" }, [
      toolbar,
      openPickerBar,
      el("div", { class: "m3d-top" }, [outlinerPanel, viewportPanel, inspectorPanel]),
      timelinePanel,
      el("div", { class: "app-statusbar" }, [
        el("span", { text: "Drag to Orbit • Shift+Drag to Pan • Click part to select • Set Key on frames to animate!" }),
        el("span", { text: "Meadow3D (UltimaOS v3)" })
      ])
    ]));

    applyPoseAtFrame(1);
    renderAll();
    if (activeFileId) loadProjectFile(activeFileId);

    return function () {
      stopAllMotion();
      document.removeEventListener("click", onDocClick);
    };
  }

  window.Ultima.Meadow3D = {
    render: render,
    buildPrimitive: buildPrimitive,
    exportOBJ: exportOBJ
  };
})();
