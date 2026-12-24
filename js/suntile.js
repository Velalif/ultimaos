/* =========================================================================
   SunTile — Dual-Pane Tile & Map Editor for UltimaOS v3
   - Indexed palette-swapping tile pixel art (slot 0 = transparent)
   - Live palette color editing (updates Tile, Thumbnails & Map immediately!)
   - Default 32x32 resolution (project-locked on File > New: 8/16/32/custom)
   - Solid (Wall) collision flag per tile
   - Doors linking maps together with target coordinates
   - Transparent PNG exports (Tile, Tile Sheet, Current Map, All Maps)
   - Direct Godot .tscn + tilesheet.png export (4.0-4.2, 4.3+, and 3.x)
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
    return (prefix || "st") + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function safeFileStem(name) {
    return String(name || "map").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "map";
  }

  function safeNodeName(name) {
    var s = String(name || "Node").replace(/[^a-zA-Z0-9_]/g, "_");
    if (/^[0-9]/.test(s)) s = "_" + s;
    return s || "Node";
  }

  var DEFAULT_PALETTE_COLORS = [
    "#00000000", // 0: transparent
    "#189c00",   // 1: meadow green
    "#0b6e00",   // 2: dark grass
    "#1c86c4",   // 3: water blue
    "#8fd3ff",   // 4: water ripple
    "#b86f00",   // 5: dirt ochre
    "#e6b85c",   // 6: dirt highlight
    "#8a7a63",   // 7: stone tan
    "#5c4a32",   // 8: brown wall
    "#6b6068",   // 9: slate grey
    "#4d4859",   // 10: dark slate
    "#9bc0d1",   // 11: sky / door blue
    "#9ed1b5",   // 12: mint
    "#d1b396",   // 13: warm sand
    "#c2cf95",   // 14: moss
    "#d99ea5"    // 15: rosy pink floor
  ];

  function createEmptyPixels(w, h, fillIdx) {
    var arr = new Array(w * h);
    var v = fillIdx || 0;
    for (var i = 0; i < arr.length; i++) arr[i] = v;
    return arr;
  }

  function fillRectPx(px, w, h, x0, y0, x1, y1, idx) {
    for (var y = Math.max(0, y0); y < Math.min(h, y1); y++) {
      for (var x = Math.max(0, x0); x < Math.min(w, x1); x++) {
        px[y * w + x] = idx;
      }
    }
  }

  function makeStarterTile(id, name, paletteId, w, h, baseIdx, solid, decorFn) {
    var px = createEmptyPixels(w, h, baseIdx);
    if (typeof decorFn === "function") decorFn(px, w, h);
    return {
      id: id,
      name: name,
      paletteId: paletteId,
      solid: !!solid,
      pixels: px
    };
  }

  function createStarterProject() {
    var w = 32, h = 32;
    var palId = "pal_meadow";
    var palettes = [
      { id: palId, name: "Meadow", colors: DEFAULT_PALETTE_COLORS.slice() }
    ];

    var tiles = [
      makeStarterTile("t_grass", "Grass", palId, w, h, 1, false, function (px, tw, th) {
        // Subtle grass tufts
        var tufts = [[6, 8], [18, 12], [11, 23], [24, 24]];
        tufts.forEach(function (t) {
          for (var i = 0; i < 4; i++) {
            var x = clamp(t[0] + i, 0, tw - 1);
            var y = clamp(t[1] - (i % 2), 0, th - 1);
            px[y * tw + x] = 2;
          }
        });
      }),
      makeStarterTile("t_water", "Water", palId, w, h, 3, true, function (px, tw, th) {
        for (var y = 0; y < th; y++) {
          for (var x = 0; x < tw; x++) {
            if ((x + y) % 11 === 0 || (x - y + tw) % 13 === 0) px[y * tw + x] = 4;
          }
        }
      }),
      makeStarterTile("t_dirt", "Dirt", palId, w, h, 5, false, function (px, tw, th) {
        [[7, 9], [22, 18], [14, 26]].forEach(function (t) {
          px[t[1] * tw + t[0]] = 6;
          if (t[0] + 1 < tw) px[t[1] * tw + t[0] + 1] = 6;
        });
      }),
      makeStarterTile("t_stone", "Stone", palId, w, h, 7, false),
      makeStarterTile("t_wall", "Brown Wall", palId, w, h, 8, true, function (px, tw, th) {
        fillRectPx(px, tw, th, 0, 0, tw, 2, 10);
        fillRectPx(px, tw, th, 0, th - 2, tw, th, 10);
      }),
      makeStarterTile("t_slate", "Slate Wall", palId, w, h, 9, true),
      makeStarterTile("t_dwall", "Dark Wall", palId, w, h, 10, true),
      makeStarterTile("t_door", "Door", palId, w, h, 11, false, function (px, tw, th) {
        fillRectPx(px, tw, th, 2, 2, tw - 2, th - 2, 11);
        fillRectPx(px, tw, th, 0, 0, tw, 2, 10);
        fillRectPx(px, tw, th, 0, 0, 2, th, 10);
        fillRectPx(px, tw, th, tw - 2, 0, tw, th, 10);
        fillRectPx(px, tw, th, tw - 8, Math.floor(th / 2) - 2, tw - 4, Math.floor(th / 2) + 2, 6);
      }),
      makeStarterTile("t_mint", "Mint Floor", palId, w, h, 12, false),
      makeStarterTile("t_sand", "Sand", palId, w, h, 13, false),
      makeStarterTile("t_moss", "Moss", palId, w, h, 14, false),
      makeStarterTile("t_pink", "Pink Floor", palId, w, h, 15, false)
    ];

    // Map 1: Overworld (20 x 14) with a cozy room outline & door matching MapEditor.png!
    var owCols = 20, owRows = 14;
    var owCells = new Array(owCols * owRows).fill("");
    for (var gy = 0; gy < owRows; gy++) {
      for (var gx = 0; gx < owCols; gx++) {
        if (gx >= 6 && gx <= 13 && gy >= 4 && gy <= 8) {
          if (gx === 6 || gx === 13 || gy === 4 || gy === 8) owCells[gy * owCols + gx] = "t_wall";
          else owCells[gy * owCols + gx] = "t_pink";
        }
      }
    }
    owCells[8 * owCols + 9] = "t_door";
    owCells[5 * owCols + 13] = "t_door";

    // Map 2: Cozy Room (12 x 9)
    var rmCols = 12, rmRows = 9;
    var rmCells = new Array(rmCols * rmRows).fill("t_pink");
    for (var ry = 0; ry < rmRows; ry++) {
      for (var rx = 0; rx < rmCols; rx++) {
        if (rx === 0 || rx === rmCols - 1 || ry === 0 || ry === rmRows - 1) {
          rmCells[ry * rmCols + rx] = "t_wall";
        }
      }
    }
    rmCells[(rmRows - 1) * rmCols + 5] = "t_door";

    return {
      format: "suntile",
      version: 1,
      name: "Meadow Village.suntile",
      tileW: w,
      tileH: h,
      palettes: palettes,
      tiles: tiles,
      maps: [
        {
          id: "m_overworld",
          name: "Overworld",
          cols: owCols,
          rows: owRows,
          cells: owCells,
          doors: [
            { id: "d_1", name: "Front Door", set: "Set A", x: 9, y: 8, targetMapId: "m_room", targetX: 5, targetY: 7 },
            { id: "d_2", name: "Side Door", set: "Set B", x: 13, y: 5, targetMapId: "m_room", targetX: 2, targetY: 2 }
          ]
        },
        {
          id: "m_room",
          name: "Cozy Room",
          cols: rmCols,
          rows: rmRows,
          cells: rmCells,
          doors: [
            { id: "d_3", name: "Front Door", set: "Set A", x: 5, y: 8, targetMapId: "m_overworld", targetX: 9, targetY: 9 }
          ]
        }
      ]
    };
  }

  function createBlankProject(name, tileW, tileH, cols, rows) {
    var tw = clamp(Math.round(Number(tileW) || 32), 4, 128);
    var th = clamp(Math.round(Number(tileH) || 32), 4, 128);
    var mc = clamp(Math.round(Number(cols) || 20), 2, 128);
    var mr = clamp(Math.round(Number(rows) || 14), 2, 128);
    var palId = "pal_default";
    return {
      format: "suntile",
      version: 1,
      name: name ? (/\.suntile$/i.test(name) ? name : name + ".suntile") : "Untitled.suntile",
      tileW: tw,
      tileH: th,
      palettes: [{ id: palId, name: "Default", colors: DEFAULT_PALETTE_COLORS.slice() }],
      tiles: [
        makeStarterTile(uid("t"), "Tile 1", palId, tw, th, 1, false),
        makeStarterTile(uid("t"), "Wall 1", palId, tw, th, 8, true)
      ],
      maps: [
        { id: uid("m"), name: "Map 1", cols: mc, rows: mr, cells: new Array(mc * mr).fill(""), doors: [] }
      ]
    };
  }

  function getPalette(project, paletteId) {
    var pals = (project && project.palettes) || [];
    for (var i = 0; i < pals.length; i++) {
      if (pals[i].id === paletteId) return pals[i];
    }
    return pals[0] || { id: "pal_fallback", name: "Fallback", colors: DEFAULT_PALETTE_COLORS };
  }

  function getTileById(project, tileId) {
    if (!tileId) return null;
    var tiles = (project && project.tiles) || [];
    for (var i = 0; i < tiles.length; i++) {
      if (tiles[i].id === tileId) return tiles[i];
    }
    return null;
  }

  function getMapById(project, mapId) {
    var maps = (project && project.maps) || [];
    for (var i = 0; i < maps.length; i++) {
      if (maps[i].id === mapId) return maps[i];
    }
    return maps[0] || null;
  }

  /* ---------------- Canvas Renderers (Transparent PNG Support!) ---------------- */
  function renderTileToCanvas(tile, project) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var c = document.createElement("canvas");
    c.width = tw;
    c.height = th;
    var g = c.getContext("2d");
    if (!g) return c;
    g.clearRect(0, 0, tw, th);
    if (!tile) return c;
    var pal = getPalette(project, tile.paletteId);
    var px = tile.pixels || [];
    for (var y = 0; y < th; y++) {
      for (var x = 0; x < tw; x++) {
        var idx = px[y * tw + x] || 0;
        if (idx <= 0) continue;
        var col = pal.colors[idx];
        if (!col || col === "#00000000" || col === "transparent") continue;
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  function renderTileSheetToCanvas(project) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var tiles = project.tiles || [];
    var sheetCols = Math.min(8, Math.max(1, tiles.length));
    var sheetRows = Math.max(1, Math.ceil(tiles.length / sheetCols));
    var c = document.createElement("canvas");
    c.width = sheetCols * tw;
    c.height = sheetRows * th;
    var g = c.getContext("2d");
    if (!g) return c;
    g.clearRect(0, 0, c.width, c.height);
    tiles.forEach(function (tile, i) {
      var col = i % sheetCols;
      var row = Math.floor(i / sheetCols);
      g.drawImage(renderTileToCanvas(tile, project), col * tw, row * th);
    });
    return c;
  }

  function renderMapToCanvas(map, project) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var cols = map.cols || 20;
    var rows = map.rows || 14;
    var c = document.createElement("canvas");
    c.width = cols * tw;
    c.height = rows * th;
    var g = c.getContext("2d");
    if (!g) return c;
    g.clearRect(0, 0, c.width, c.height);
    var cache = {};
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var tid = map.cells[y * cols + x];
        if (!tid) continue;
        if (!cache[tid]) {
          var t = getTileById(project, tid);
          cache[tid] = t ? renderTileToCanvas(t, project) : null;
        }
        if (cache[tid]) g.drawImage(cache[tid], x * tw, y * th);
      }
    }
    return c;
  }

  /* ---------------- Godot .tscn Exporters (4.0-4.2, 4.3+, 3.x) ---------------- */
  function buildTileAtlasMap(project) {
    var tiles = project.tiles || [];
    var sheetCols = Math.min(8, Math.max(1, tiles.length));
    var byId = {};
    tiles.forEach(function (t, i) {
      byId[t.id] = { index: i, ax: i % sheetCols, ay: Math.floor(i / sheetCols), tile: t };
    });
    return { sheetCols: sheetCols, byId: byId };
  }

  function buildDoorsBlockG4(map, project) {
    var doors = map.doors || [];
    if (!doors.length) return "";
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var lines = ['[node name="Doors" type="Node2D" parent="."]'];
    doors.forEach(function (d, idx) {
      var target = getMapById(project, d.targetMapId);
      var targetName = target ? target.name : "";
      var cx = (d.x + 0.5) * tw;
      var cy = (d.y + 0.5) * th;
      var dName = "Door_" + (idx + 1) + "_" + safeNodeName(targetName || "Exit");
      lines.push("");
      lines.push('[node name="' + dName + '" type="Area2D" parent="Doors"]');
      lines.push("position = Vector2(" + cx + ", " + cy + ")");
      lines.push('metadata/door_name = "' + String(d.name || dName).replace(/"/g, '\\"') + '"');
      lines.push('metadata/door_set = "' + String(d.set || "").replace(/"/g, '\\"') + '"');
      lines.push('metadata/target_map = "' + targetName.replace(/"/g, '\\"') + '"');
      lines.push("metadata/target_x = " + (Number(d.targetX) || 0));
      lines.push("metadata/target_y = " + (Number(d.targetY) || 0));
      lines.push('[node name="CollisionShape2D" type="CollisionShape2D" parent="Doors/' + dName + '"]');
      lines.push('shape = SubResource("RectangleShape2D_door")');
    });
    return lines.join("\n");
  }

  function buildGodot4TileSetSubResources(project, atlas) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var hw = tw / 2;
    var hh = th / 2;
    var out = [];
    out.push('[sub_resource type="TileSetAtlasSource" id="TileSetAtlasSource_1"]');
    out.push('texture = ExtResource("1_sheet")');
    out.push("texture_region_size = Vector2i(" + tw + ", " + th + ")");
    (project.tiles || []).forEach(function (t) {
      var a = atlas.byId[t.id];
      out.push(a.ax + ":" + a.ay + "/0 = 0");
      if (t.solid) {
        out.push(
          a.ax + ":" + a.ay + "/0/physics_layer_0/polygon_0/points = PackedVector2Array(" +
          (-hw) + ", " + (-hh) + ", " + hw + ", " + (-hh) + ", " + hw + ", " + hh + ", " + (-hw) + ", " + hh + ")"
        );
      }
    });
    out.push("");
    out.push('[sub_resource type="TileSet" id="TileSet_1"]');
    out.push("tile_size = Vector2i(" + tw + ", " + th + ")");
    out.push("physics_layer_0/collision_layer = 1");
    out.push('sources/0 = SubResource("TileSetAtlasSource_1")');
    return out.join("\n");
  }

  // Godot 4.0 - 4.2 (uses TileMap with layer_0/tile_data = PackedInt32Array)
  function exportGodot42(project, map, sheetFilename) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var atlas = buildTileAtlasMap(project);
    var tileInts = [];
    var cols = map.cols || 20;
    var rows = map.rows || 14;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var tid = map.cells[y * cols + x];
        var a = atlas.byId[tid];
        if (!a) continue;
        var cellPacked = ((y & 0xFFFF) << 16) | (x & 0xFFFF);
        var srcAtlasX = ((a.ax & 0xFFFF) << 16) | 0; // source_id = 0
        var atlasYAlt = a.ay & 0xFFFF;               // alt_tile = 0
        tileInts.push(cellPacked | 0, srcAtlasX | 0, atlasYAlt | 0);
      }
    }
    var hasDoors = (map.doors || []).length > 0;
    var loadSteps = hasDoors ? 4 : 3;
    var lines = [
      "[gd_scene load_steps=" + loadSteps + " format=3]",
      "",
      '[ext_resource type="Texture2D" path="res://' + sheetFilename + '" id="1_sheet"]',
      "",
      buildGodot4TileSetSubResources(project, atlas)
    ];
    if (hasDoors) {
      lines.push("");
      lines.push('[sub_resource type="RectangleShape2D" id="RectangleShape2D_door"]');
      lines.push("size = Vector2(" + tw + ", " + th + ")");
    }
    lines.push("");
    lines.push('[node name="' + safeNodeName(map.name) + '" type="Node2D"]');
    lines.push("");
    lines.push('[node name="TileMap" type="TileMap" parent="."]');
    lines.push('tile_set = SubResource("TileSet_1")');
    lines.push("format = 2");
    lines.push("layer_0/tile_data = PackedInt32Array(" + tileInts.join(", ") + ")");
    if (hasDoors) {
      lines.push("");
      lines.push(buildDoorsBlockG4(map, project));
    }
    return lines.join("\n") + "\n";
  }

  // Godot 4.3+ (uses TileMapLayer with tile_map_data = PackedByteArray)
  function exportGodot43(project, map, sheetFilename) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var atlas = buildTileAtlasMap(project);
    var bytes = [0, 0]; // version header uint16 LE = 0
    function pushU16(v) {
      var u = v & 0xFFFF;
      bytes.push(u & 0xFF, (u >> 8) & 0xFF);
    }
    var cols = map.cols || 20;
    var rows = map.rows || 14;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var tid = map.cells[y * cols + x];
        var a = atlas.byId[tid];
        if (!a) continue;
        pushU16(x);
        pushU16(y);
        pushU16(0);    // source_id
        pushU16(a.ax); // atlas X
        pushU16(a.ay); // atlas Y
        pushU16(0);    // alternative tile
      }
    }
    var hasDoors = (map.doors || []).length > 0;
    var loadSteps = hasDoors ? 4 : 3;
    var lines = [
      "[gd_scene load_steps=" + loadSteps + " format=3]",
      "",
      '[ext_resource type="Texture2D" path="res://' + sheetFilename + '" id="1_sheet"]',
      "",
      buildGodot4TileSetSubResources(project, atlas)
    ];
    if (hasDoors) {
      lines.push("");
      lines.push('[sub_resource type="RectangleShape2D" id="RectangleShape2D_door"]');
      lines.push("size = Vector2(" + tw + ", " + th + ")");
    }
    lines.push("");
    lines.push('[node name="' + safeNodeName(map.name) + '" type="Node2D"]');
    lines.push("");
    lines.push('[node name="TileMapLayer" type="TileMapLayer" parent="."]');
    lines.push("tile_map_data = PackedByteArray(" + bytes.join(", ") + ")");
    lines.push('tile_set = SubResource("TileSet_1")');
    if (hasDoors) {
      lines.push("");
      lines.push(buildDoorsBlockG4(map, project));
    }
    return lines.join("\n") + "\n";
  }

  // Godot 3.x (format=2, classic TileMap with PoolIntArray)
  function exportGodot3(project, map, sheetFilename) {
    var tw = project.tileW || 32;
    var th = project.tileH || 32;
    var atlas = buildTileAtlasMap(project);
    var tileInts = [];
    var cols = map.cols || 20;
    var rows = map.rows || 14;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var tid = map.cells[y * cols + x];
        var a = atlas.byId[tid];
        if (!a) continue;
        tileInts.push(y * 65536 + x, a.index, 0);
      }
    }
    var lines = [
      "[gd_scene load_steps=3 format=2]",
      "",
      '[ext_resource path="res://' + sheetFilename + '" type="Texture" id=1]',
      "",
      '[sub_resource type="TileSet" id=1]'
    ];
    (project.tiles || []).forEach(function (t, idx) {
      var a = atlas.byId[t.id];
      var rx = a.ax * tw, ry = a.ay * th;
      lines.push(idx + '/name = "' + t.name.replace(/"/g, '\\"') + '"');
      lines.push(idx + "/texture = ExtResource( 1 )");
      lines.push(idx + "/tex_offset = Vector2( 0, 0 )");
      lines.push(idx + "/region = Rect2( " + rx + ", " + ry + ", " + tw + ", " + th + " )");
      lines.push(idx + "/tile_mode = 0");
      lines.push(idx + "/shapes = [  ]");
      lines.push(idx + "/z_index = 0");
    });
    lines.push("");
    lines.push('[node name="' + safeNodeName(map.name) + '" type="Node2D"]');
    lines.push("");
    lines.push('[node name="TileMap" type="TileMap" parent="."]');
    lines.push("tile_set = SubResource( 1 )");
    lines.push("cell_size = Vector2( " + tw + ", " + th + " )");
    lines.push("format = 1");
    lines.push("tile_data = PoolIntArray( " + tileInts.join(", ") + " )");
    var doors = map.doors || [];
    if (doors.length) {
      lines.push("");
      lines.push('[node name="Doors" type="Node2D" parent="."]');
      doors.forEach(function (d, idx) {
        var target = getMapById(project, d.targetMapId);
        var cx = (d.x + 0.5) * tw;
        var cy = (d.y + 0.5) * th;
        lines.push("");
        lines.push('[node name="Door_' + (idx + 1) + '" type="Position2D" parent="Doors"]');
        lines.push("position = Vector2( " + cx + ", " + cy + " )");
        lines.push('__meta__ = { "door_name": "' + String(d.name || ("Door " + (idx + 1))).replace(/"/g, '\\"') + '", "door_set": "' + String(d.set || "").replace(/"/g, '\\"') + '", "target_map": "' + (target ? target.name : "").replace(/"/g, '\\"') + '", "target_x": ' + (Number(d.targetX) || 0) + ', "target_y": ' + (Number(d.targetY) || 0) + " }");
      });
    }
    return lines.join("\n") + "\n";
  }

  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ---------------- Main UI Render ---------------- */
  function render(container, args) {
    var project = createStarterProject();
    var activeFileId = (args && args.fileId) || null;
    var activeMapId = project.maps[0].id;
    var activeTileId = project.tiles[0].id;
    var topTab = "tiles";       // "tiles" | "doors"
    var editMode = "map";       // "map" | "tile"
    var mapTool = "stamp";      // "stamp" | "erase" | "fill" | "door" | "pan"
    var tileTool = "pencil";    // "pencil" | "erase" | "fill" | "pick" | "pan"
    var activeColorIdx = 1;     // palette slot 1..N (0 = transparent)
    var deleteColorMode = false;
    var tiledPreview = false;
    var selectedDoorId = null;
    var showGrid = true;
    var mapZoom = 1;            // multiplied by base tile display size
    var tileZoom = 8;           // px per pixel in Tile Edit Mode
    var painting = false;
    var panDrag = null;

    var EXTRA_PAL_COLORS = ["#ff6b6b", "#ffa94d", "#ffd43b", "#74c0fc", "#b197fc", "#f783ac", "#63e6be", "#ffffff", "#212529"];

    function findLinkedDoorMapNames(door, currentMapId) {
      var s = String((door && door.set) || "").trim().toLowerCase();
      if (!s) return [];
      var names = [];
      project.maps.forEach(function (mm) {
        if (mm.id === currentMapId) return;
        if ((mm.doors || []).some(function (od) { return String(od.set || "").trim().toLowerCase() === s; })) {
          names.push(mm.name);
        }
      });
      return names;
    }

    function curMap() { return getMapById(project, activeMapId) || project.maps[0]; }
    function curTile() { return getTileById(project, activeTileId) || project.tiles[0]; }

    function ensureFolder(folderName) {
      var list = window.Ultima.FS.getFolders ? window.Ultima.FS.getFolders() : [];
      if (list.indexOf(folderName) !== -1) return Promise.resolve(folderName);
      if (window.Ultima.FS.createFolderAsync) {
        return window.Ultima.FS.createFolderAsync(folderName).catch(function () { return "Documents"; });
      }
      return Promise.resolve("Documents");
    }

    function saveProject(forceSaveAs) {
      var fname = project.name || "Untitled.suntile";
      if (forceSaveAs) {
        var inp = window.prompt("Save SunTile project as (inside UltimaOS/Projects/):", fname);
        if (!inp) return;
        fname = inp.trim();
      }
      if (!/\.suntile$/i.test(fname)) fname += ".suntile";
      project.name = fname;
      var existing = activeFileId ? window.Ultima.FS.read(activeFileId) : null;
      var targetId = (!forceSaveAs && existing && existing.name.toLowerCase() === fname.toLowerCase()) ? activeFileId : null;
      window.Ultima.FS.writeAsync("Projects", fname, "text", JSON.stringify(project, null, 2), targetId)
        .then(function (saved) {
          activeFileId = saved.id;
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Saved " + saved.name + " to Projects/!");
          updateStatus();
        })
        .catch(function (err) { window.Ultima.OS.toast(err.message); });
    }

    function loadProjectJSON(str, fileId) {
      try {
        var parsed = JSON.parse(str);
        if (!parsed || !Array.isArray(parsed.tiles) || !Array.isArray(parsed.maps) || !parsed.maps.length) {
          throw new Error("Invalid .suntile file.");
        }
        project = parsed;
        activeFileId = fileId || null;
        activeMapId = project.maps[0].id;
        activeTileId = project.tiles[0] ? project.tiles[0].id : null;
        refreshAll();
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Loaded " + project.name + " (" + project.tileW + "×" + project.tileH + " tiles)!");
      } catch (err) {
        window.Ultima.OS.toast("Could not open .suntile: " + err.message);
      }
    }

    function saveCanvasPng(canvas, filename, downloadToo) {
      var dataUrl = canvas.toDataURL("image/png");
      if (downloadToo) {
        if (canvas.toBlob) {
          canvas.toBlob(function (b) { if (b) downloadBlob(filename, b); }, "image/png");
        }
      }
      return ensureFolder("Pictures").then(function (folder) {
        return window.Ultima.FS.writeAsync(folder, filename, "image", dataUrl, null);
      });
    }

    function exportGodot(ver) {
      var m = curMap();
      if (!m) return;
      var stem = safeFileStem(m.name);
      var sheetFile = stem + "_tilesheet.png";
      var sceneFile = stem + ".tscn";
      var sheetCanvas = renderTileSheetToCanvas(project);
      var tscn = ver === "43"
        ? exportGodot43(project, m, sheetFile)
        : ver === "3"
          ? exportGodot3(project, m, sheetFile)
          : exportGodot42(project, m, sheetFile);

      // Download both files straight to device
      if (sheetCanvas.toBlob) {
        sheetCanvas.toBlob(function (b) { if (b) downloadBlob(sheetFile, b); }, "image/png");
      }
      setTimeout(function () {
        downloadBlob(sceneFile, new Blob([tscn], { type: "text/plain;charset=utf-8" }));
      }, 220);

      // Also save inside UltimaOS/Projects/
      var sheetUrl = sheetCanvas.toDataURL("image/png");
      Promise.all([
        window.Ultima.FS.writeAsync("Projects", sheetFile, "image", sheetUrl, null),
        window.Ultima.FS.writeAsync("Projects", sceneFile, "text", tscn, null)
      ]).then(function () {
        window.Ultima.Sound.save();
        var vLabel = ver === "43" ? "Godot 4.3+" : ver === "3" ? "Godot 3.x" : "Godot 4.0–4.2";
        window.Ultima.OS.toast("Exported " + sceneFile + " + " + sheetFile + " (" + vLabel + ")! Drop both in res://.");
      }).catch(function () {});
    }

    /* ---------------- Top Menu & Inline Panels ---------------- */
    var statusLeft = el("span");
    var statusRight = el("span");
    var menuOpen = false;
    var dropdown = el("div", { class: "st-dropdown hidden" });
    var newBar = el("div", { class: "st-inline-bar hidden" });
    var openBar = el("div", { class: "st-inline-bar hidden" });
    var openFileInp = el("input", {
      type: "file",
      accept: ".suntile,application/json",
      style: "display:none",
      onChange: function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        var r = new FileReader();
        r.onload = function () { loadProjectJSON(String(r.result || ""), null); openBar.classList.add("hidden"); };
        r.readAsText(f);
        openFileInp.value = "";
      }
    });

    function closeMenus() {
      menuOpen = false;
      dropdown.classList.add("hidden");
    }

    function addMenuItem(label, fn) {
      dropdown.appendChild(el("button", {
        type: "button",
        class: "st-dd-item",
        text: label,
        onClick: function () { closeMenus(); fn(); }
      }));
    }

    addMenuItem("New Project...", function () { showNewProjectBar(); });
    addMenuItem("Open...", function () { showOpenBar(); });
    addMenuItem("Save", function () { saveProject(false); });
    addMenuItem("Save As...", function () { saveProject(true); });
    dropdown.appendChild(el("div", { class: "st-dd-sep" }));
    dropdown.appendChild(el("div", { class: "st-dd-lbl", text: "Export PNG (Transparent)" }));
    addMenuItem("  Tile", function () {
      var t = curTile();
      if (!t) return;
      var fn = safeFileStem(t.name) + ".png";
      saveCanvasPng(renderTileToCanvas(t, project), fn, true).then(function () {
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Exported transparent tile " + fn + "!");
      });
    });
    addMenuItem("  Tile Sheet", function () {
      var fn = safeFileStem(project.name) + "_tilesheet.png";
      saveCanvasPng(renderTileSheetToCanvas(project), fn, true).then(function () {
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Exported transparent tile sheet " + fn + "!");
      });
    });
    addMenuItem("  Current Map", function () {
      var m = curMap();
      if (!m) return;
      var fn = safeFileStem(m.name) + ".png";
      saveCanvasPng(renderMapToCanvas(m, project), fn, true).then(function () {
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Exported transparent map " + fn + "!");
      });
    });
    addMenuItem("  All Maps", function () {
      Promise.all(project.maps.map(function (m) {
        return saveCanvasPng(renderMapToCanvas(m, project), safeFileStem(m.name) + ".png", true);
      })).then(function () {
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Exported all " + project.maps.length + " map PNGs!");
      });
    });
    dropdown.appendChild(el("div", { class: "st-dd-sep" }));
    dropdown.appendChild(el("div", { class: "st-dd-lbl", text: "Export to Godot (.tscn + .png)" }));
    addMenuItem("  Godot 4.0–4.2 (TileMap)", function () { exportGodot("42"); });
    addMenuItem("  Godot 4.3+ (TileMapLayer)", function () { exportGodot("43"); });
    addMenuItem("  Godot 3.x (Classic)", function () { exportGodot("3"); });

    function showNewProjectBar() {
      openBar.classList.add("hidden");
      newBar.innerHTML = "";
      var nmInp = el("input", { class: "ui-input", type: "text", value: "New World", style: "width:110px;" });
      var resSel = el("select", { class: "ui-select" }, [
        el("option", { value: "8", text: "8×8" }),
        el("option", { value: "16", text: "16×16" }),
        el("option", { value: "32", text: "32×32 (Default)", selected: "selected" }),
        el("option", { value: "custom", text: "Custom..." })
      ]);
      var cwInp = el("input", { class: "ui-input", type: "number", min: "4", max: "128", value: "32", style: "width:50px;" });
      var chInp = el("input", { class: "ui-input", type: "number", min: "4", max: "128", value: "32", style: "width:50px;" });
      var mcInp = el("input", { class: "ui-input", type: "number", min: "2", max: "128", value: "20", style: "width:50px;" });
      var mrInp = el("input", { class: "ui-input", type: "number", min: "2", max: "128", value: "14", style: "width:50px;" });
      resSel.addEventListener("change", function () {
        if (resSel.value !== "custom") { cwInp.value = resSel.value; chInp.value = resSel.value; }
      });
      newBar.appendChild(el("span", { text: "New:", style: "font-weight:800;" }));
      newBar.appendChild(nmInp);
      newBar.appendChild(el("span", { text: "Tile:" }));
      newBar.appendChild(resSel);
      newBar.appendChild(cwInp);
      newBar.appendChild(el("span", { text: "×" }));
      newBar.appendChild(chInp);
      newBar.appendChild(el("span", { text: "Map:" }));
      newBar.appendChild(mcInp);
      newBar.appendChild(el("span", { text: "×" }));
      newBar.appendChild(mrInp);
      newBar.appendChild(el("button", {
        type: "button", class: "ui-btn ui-btn-primary", text: "Create",
        onClick: function () {
          project = createBlankProject(nmInp.value.trim(), cwInp.value, chInp.value, mcInp.value, mrInp.value);
          activeFileId = null;
          activeMapId = project.maps[0].id;
          activeTileId = project.tiles[0].id;
          newBar.classList.add("hidden");
          refreshAll();
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Created " + project.name + " (" + project.tileW + "×" + project.tileH + " tiles)!");
        }
      }));
      newBar.appendChild(el("button", { type: "button", class: "ui-btn", text: "Cancel", onClick: function () { newBar.classList.add("hidden"); } }));
      newBar.classList.remove("hidden");
    }

    function showOpenBar() {
      newBar.classList.add("hidden");
      openBar.innerHTML = "";
      openBar.appendChild(el("button", {
        type: "button", class: "ui-btn ui-btn-primary", text: "From Computer (.suntile)",
        onClick: function () { openFileInp.click(); }
      }));
      var saved = (window.Ultima.FS.list("Projects") || []).filter(function (f) { return /\.suntile$/i.test(f.name); });
      if (saved.length) {
        saved.forEach(function (sf) {
          openBar.appendChild(el("button", {
            type: "button", class: "ui-btn", text: sf.name,
            onClick: function () {
              window.Ultima.FS.readAsync(sf.id).then(function (full) {
                if (full && full.content) loadProjectJSON(full.content, full.id);
                openBar.classList.add("hidden");
              });
            }
          }));
        });
      } else {
        openBar.appendChild(el("span", { text: "No saved .suntile files in Projects/ yet.", style: "font-size:11px;opacity:0.8;" }));
      }
      openBar.appendChild(el("button", { type: "button", class: "ui-btn", style: "margin-left:auto;", text: "Close", onClick: function () { openBar.classList.add("hidden"); } }));
      openBar.classList.remove("hidden");
    }

    /* ---------------- Top Pane Header & Content ---------------- */
    var btnFile = el("button", {
      type: "button", class: "st-pill", html: "File &#9662;",
      onClick: function (e) {
        e.stopPropagation();
        menuOpen = !menuOpen;
        dropdown.classList.toggle("hidden", !menuOpen);
      }
    });
    var btnTabTiles = el("button", {
      type: "button", class: "st-pill active", text: "Tiles",
      onClick: function () { topTab = "tiles"; refreshTopPane(); }
    });
    var btnTabDoors = el("button", {
      type: "button", class: "st-pill", text: "Doors",
      onClick: function () { topTab = "doors"; refreshTopPane(); }
    });
    var mapSelect = el("select", {
      class: "st-pill-select",
      title: "Switch active map",
      onChange: function () { activeMapId = mapSelect.value; refreshAll(); }
    });
    var btnAddMap = el("button", {
      type: "button", class: "st-pill", text: "+Map", title: "Add a new map",
      onClick: function () {
        var name = window.prompt("New map name:", "Map " + (project.maps.length + 1));
        if (!name || !name.trim()) return;
        var m = curMap();
        var nm = { id: uid("m"), name: name.trim(), cols: m.cols || 20, rows: m.rows || 14, cells: new Array((m.cols || 20) * (m.rows || 14)).fill(""), doors: [] };
        project.maps.push(nm);
        activeMapId = nm.id;
        refreshAll();
        window.Ultima.Sound.save();
      }
    });
    var btnNewTile = el("button", {
      type: "button", class: "st-pill st-pill-accent", text: "+New",
      title: "Create a new blank tile & switch to Tile Edit Mode",
      onClick: function () {
        var t = {
          id: uid("t"),
          name: "Tile " + (project.tiles.length + 1),
          paletteId: (project.palettes[0] && project.palettes[0].id) || "pal_meadow",
          solid: false,
          pixels: createEmptyPixels(project.tileW, project.tileH, 0)
        };
        project.tiles.push(t);
        activeTileId = t.id;
        topTab = "tiles";
        editMode = "tile";
        refreshAll();
        window.Ultima.Sound.click();
      }
    });

    var topBody = el("div", { class: "st-top-body" });
    var topPane = el("div", { class: "st-top-pane" }, [
      el("div", { class: "st-pane-head" }, [
        el("div", { class: "st-menu-wrap" }, [btnFile, dropdown]),
        btnTabTiles,
        btnTabDoors,
        mapSelect,
        btnAddMap,
        el("div", { style: "flex:1;" }),
        btnNewTile
      ]),
      newBar,
      openBar,
      openFileInp,
      topBody
    ]);

    function refreshMapSelect() {
      mapSelect.innerHTML = "";
      project.maps.forEach(function (m) {
        mapSelect.appendChild(el("option", { value: m.id, text: m.name, selected: m.id === activeMapId ? "selected" : null }));
      });
    }

    function refreshTopPane() {
      btnTabTiles.classList.toggle("active", topTab === "tiles");
      btnTabDoors.classList.toggle("active", topTab === "doors");
      topBody.innerHTML = "";

      if (topTab === "tiles") {
        var grid = el("div", { class: "st-tile-grid" });
        project.tiles.forEach(function (t) {
          var tc = renderTileToCanvas(t, project);
          tc.className = "st-tile-thumb-canvas";
          var card = el("button", {
            type: "button",
            class: "st-tile-card" + (t.id === activeTileId ? " active" : ""),
            title: t.name + (t.solid ? " (Solid/Wall)" : ""),
            onClick: function () {
              activeTileId = t.id;
              if (editMode === "map") mapTool = "stamp";
              refreshTopPane();
              refreshBottomToolbar();
              renderBottomCanvas();
              window.Ultima.Sound.click();
            }
          }, [
            tc,
            t.solid ? el("span", { class: "st-solid-badge", text: "🧱" }) : null
          ]);
          grid.appendChild(card);
        });
        topBody.appendChild(grid);

        var sel = curTile();
        if (sel) {
          var tNameInp = el("input", {
            class: "st-mini-input", type: "text", value: sel.name,
            onChange: function () { sel.name = tNameInp.value.trim() || sel.name; refreshTopPane(); }
          });
          var solidChk = el("input", {
            type: "checkbox", checked: sel.solid ? "checked" : null,
            onChange: function () { sel.solid = !!solidChk.checked; refreshTopPane(); refreshBottomToolbar(); }
          });
          topBody.appendChild(el("div", { class: "st-sel-strip" }, [
            el("span", { text: "Tile:", style: "font-weight:800;" }),
            tNameInp,
            el("label", { class: "st-inline-chk" }, [solidChk, el("span", { text: "Solid/Wall" })]),
            el("button", {
              type: "button", class: "st-mini-btn", text: "Edit Art",
              onClick: function () { editMode = "tile"; refreshBottomPane(); }
            }),
            el("button", {
              type: "button", class: "st-mini-btn", text: "Dup",
              onClick: function () {
                var dup = { id: uid("t"), name: sel.name + " Copy", paletteId: sel.paletteId, solid: sel.solid, pixels: sel.pixels.slice() };
                project.tiles.push(dup);
                activeTileId = dup.id;
                refreshTopPane();
                renderBottomCanvas();
              }
            }),
            el("button", {
              type: "button", class: "st-mini-btn st-btn-del", text: "Del",
              onClick: function () {
                if (project.tiles.length <= 1) { window.Ultima.OS.toast("Need at least 1 tile!"); return; }
                var rmId = sel.id;
                project.tiles = project.tiles.filter(function (x) { return x.id !== rmId; });
                project.maps.forEach(function (m) {
                  for (var i = 0; i < m.cells.length; i++) if (m.cells[i] === rmId) m.cells[i] = "";
                });
                activeTileId = project.tiles[0].id;
                refreshAll();
              }
            })
          ]));
        }
      } else {
        // Doors view!
        var m = curMap();
        var doorHead = el("div", { class: "st-door-head" }, [
          el("span", { text: "Doors on " + m.name + " (" + m.doors.length + "):" }),
          el("button", {
            type: "button",
            class: "st-mini-btn" + (editMode === "map" && mapTool === "door" ? " active" : ""),
            text: "+ Place Door on Map",
            onClick: function () {
              editMode = "map";
              mapTool = "door";
              refreshBottomPane();
              window.Ultima.OS.toast("Click any tile on the map grid to place/edit a Door!");
            }
          })
        ]);
        topBody.appendChild(doorHead);

        var dList = el("div", { class: "st-door-list" });
        if (!m.doors.length) {
          dList.appendChild(el("div", { class: "st-door-empty", text: "No doors on this map yet. Click '+ Place Door on Map' and click a grid cell!" }));
        } else {
          m.doors.forEach(function (d) {
            var linkedMaps = findLinkedDoorMapNames(d, m.id);
            var isSelDoor = d.id === selectedDoorId;
            var nameInp = el("input", {
              class: "st-mini-input",
              type: "text",
              placeholder: "Door name",
              value: d.name || "",
              title: "Name for this door",
              style: "width:78px;",
              onClick: function (e) { e.stopPropagation(); },
              onChange: function () { d.name = nameInp.value.trim(); renderBottomCanvas(); }
            });
            var setInp = el("input", {
              class: "st-mini-input",
              type: "text",
              placeholder: "Set A",
              value: d.set || "",
              title: "Door Set name (matching sets link across maps!)",
              style: "width:54px;",
              onClick: function (e) { e.stopPropagation(); },
              onChange: function () { d.set = setInp.value.trim(); refreshTopPane(); renderBottomCanvas(); }
            });
            var tgtSel = el("select", {
              class: "st-mini-select",
              onClick: function (e) { e.stopPropagation(); },
              onChange: function () { d.targetMapId = tgtSel.value; renderBottomCanvas(); }
            }, project.maps.map(function (mm) {
              return el("option", { value: mm.id, text: mm.name, selected: mm.id === d.targetMapId ? "selected" : null });
            }));
            var txInp = el("input", {
              class: "st-mini-num", type: "number", min: "0", value: String(d.targetX || 0),
              onClick: function (e) { e.stopPropagation(); },
              onChange: function () { d.targetX = Math.max(0, Number(txInp.value) || 0); }
            });
            var tyInp = el("input", {
              class: "st-mini-num", type: "number", min: "0", value: String(d.targetY || 0),
              onClick: function (e) { e.stopPropagation(); },
              onChange: function () { d.targetY = Math.max(0, Number(tyInp.value) || 0); }
            });
            var row = el("div", {
              class: "st-door-row" + (isSelDoor ? " active" : ""),
              onClick: function () {
                selectedDoorId = d.id;
                editMode = "map";
                refreshTopPane();
                refreshBottomPane();
                // Scroll highlighted door into view
                var cellPx = Math.max(12, Math.round(28 * mapZoom));
                canvasScroll.scrollLeft = Math.max(0, (d.x + 0.5) * cellPx - canvasScroll.clientWidth / 2);
                canvasScroll.scrollTop = Math.max(0, (d.y + 0.5) * cellPx - canvasScroll.clientHeight / 2);
              }
            }, [
              el("span", { class: "st-door-coord", text: "(" + d.x + "," + d.y + ")" }),
              nameInp,
              el("span", { text: "Set:" }), setInp,
              el("span", { text: "→" }),
              tgtSel,
              el("span", { text: "X:" }), txInp,
              el("span", { text: "Y:" }), tyInp,
              linkedMaps.length ? el("span", { class: "st-door-link", text: "↔ " + linkedMaps.join(", ") }) : null,
              el("button", {
                type: "button", class: "st-mini-btn", text: "Go →",
                onClick: function (e) {
                  e.stopPropagation();
                  if (!d.targetMapId) return;
                  var prevSet = String(d.set || "").trim().toLowerCase();
                  activeMapId = d.targetMapId;
                  var dest = curMap();
                  var match = (dest.doors || []).find(function (od) {
                    return (prevSet && String(od.set || "").trim().toLowerCase() === prevSet) ||
                      (od.x === Number(d.targetX) && od.y === Number(d.targetY));
                  });
                  selectedDoorId = match ? match.id : null;
                  refreshAll();
                }
              }),
              el("button", {
                type: "button", class: "st-mini-btn st-btn-del", text: "×",
                onClick: function (e) {
                  e.stopPropagation();
                  m.doors = m.doors.filter(function (x) { return x.id !== d.id; });
                  if (selectedDoorId === d.id) selectedDoorId = null;
                  refreshTopPane();
                  renderBottomCanvas();
                }
              })
            ]);
            dList.appendChild(row);
          });
        }
        topBody.appendChild(dList);
      }
    }

    /* ---------------- Bottom Pane (Map Edit / Tile Edit Toggle!) ---------------- */
    var btnModeToggle = el("button", {
      type: "button", class: "st-pill st-pill-mode", text: "Map Edit Mode",
      title: "Toggle between Map Edit Mode and Tile Edit Mode",
      onClick: function () {
        editMode = editMode === "map" ? "tile" : "map";
        refreshBottomPane();
        window.Ultima.Sound.click();
      }
    });
    var bottomToolbar = el("div", { class: "st-bottom-toolbar" });
    var canvas = el("canvas", { class: "st-canvas pixel-mode" });
    var cCtx = canvas.getContext("2d");
    var canvasScroll = el("div", { class: "st-canvas-scroll" }, canvas);
    var bottomPane = el("div", { class: "st-bottom-pane" }, [
      el("div", { class: "st-pane-head" }, [btnModeToggle, bottomToolbar]),
      canvasScroll
    ]);

    function refreshBottomToolbar() {
      bottomToolbar.innerHTML = "";
      btnModeToggle.textContent = editMode === "map" ? "Map Edit Mode" : "Tile Edit Mode";
      btnModeToggle.classList.toggle("is-tile-mode", editMode === "tile");
      var isPan = (editMode === "map" && mapTool === "pan") || (editMode === "tile" && tileTool === "pan");
      canvas.classList.toggle("is-panning", isPan);

      if (editMode === "map") {
        [["stamp", "Stamp"], ["erase", "Erase"], ["fill", "Fill"], ["door", "Door"], ["pan", "Pan"]].forEach(function (def) {
          bottomToolbar.appendChild(el("button", {
            type: "button",
            class: "st-mini-btn" + (mapTool === def[0] ? " active" : ""),
            text: def[1],
            onClick: function () { mapTool = def[0]; refreshBottomToolbar(); }
          }));
        });
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn" + (showGrid ? " active" : ""), text: "# Grid",
          onClick: function () { showGrid = !showGrid; refreshBottomToolbar(); renderBottomCanvas(); }
        }));
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn", text: "−",
          onClick: function () { mapZoom = Math.max(0.5, Math.round((mapZoom - 0.25) * 100) / 100); renderBottomCanvas(); }
        }));
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn", text: "+",
          onClick: function () { mapZoom = Math.min(3, Math.round((mapZoom + 0.25) * 100) / 100); renderBottomCanvas(); }
        }));

        var m = curMap();
        var colInp = el("input", { class: "st-mini-num", type: "number", min: "2", max: "128", value: String(m.cols) });
        var rowInp = el("input", { class: "st-mini-num", type: "number", min: "2", max: "128", value: String(m.rows) });
        bottomToolbar.appendChild(el("span", { text: "W:", style: "font-size:10px;font-weight:800;" }));
        bottomToolbar.appendChild(colInp);
        bottomToolbar.appendChild(el("span", { text: "H:", style: "font-size:10px;font-weight:800;" }));
        bottomToolbar.appendChild(rowInp);
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn", text: "Resize",
          onClick: function () {
            var nc = clamp(Math.round(Number(colInp.value) || m.cols), 2, 128);
            var nr = clamp(Math.round(Number(rowInp.value) || m.rows), 2, 128);
            var next = new Array(nc * nr).fill("");
            for (var y = 0; y < Math.min(nr, m.rows); y++) {
              for (var x = 0; x < Math.min(nc, m.cols); x++) {
                next[y * nc + x] = m.cells[y * m.cols + x];
              }
            }
            m.cols = nc; m.rows = nr; m.cells = next;
            m.doors = m.doors.filter(function (d) { return d.x < nc && d.y < nr; });
            renderBottomCanvas();
            updateStatus();
          }
        }));
      } else {
        // Tile Edit Mode toolbar + LIVE editable palette swatches!
        var t = curTile();
        var pal = getPalette(project, t.paletteId);
        [["pencil", "Pen"], ["erase", "Erase"], ["fill", "Fill"], ["pick", "Pick"], ["pan", "Pan"]].forEach(function (def) {
          bottomToolbar.appendChild(el("button", {
            type: "button",
            class: "st-mini-btn" + (tileTool === def[0] ? " active" : ""),
            text: def[1],
            onClick: function () { tileTool = def[0]; deleteColorMode = false; refreshBottomToolbar(); }
          }));
        });
        bottomToolbar.appendChild(el("button", {
          type: "button",
          class: "st-mini-btn" + (tiledPreview ? " active" : ""),
          text: "Tiled",
          title: "Toggle 3×3 seamless tiled preview (edit any copy!)",
          onClick: function () { tiledPreview = !tiledPreview; refreshBottomToolbar(); renderBottomCanvas(); }
        }));
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn", text: "Flip H",
          onClick: function () {
            var tw = project.tileW, th = project.tileH, next = t.pixels.slice();
            for (var y = 0; y < th; y++) {
              for (var x = 0; x < tw; x++) next[y * tw + x] = t.pixels[y * tw + (tw - 1 - x)];
            }
            t.pixels = next;
            refreshTopPane(); renderBottomCanvas();
          }
        }));
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn", text: "Clear",
          onClick: function () { t.pixels = createEmptyPixels(project.tileW, project.tileH, 0); refreshTopPane(); renderBottomCanvas(); }
        }));
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn" + (showGrid ? " active" : ""), text: "#",
          title: "Toggle pixel grid",
          onClick: function () { showGrid = !showGrid; refreshBottomToolbar(); renderBottomCanvas(); }
        }));
        var palSel = el("select", {
          class: "st-mini-select",
          title: "Tile color palette",
          onChange: function () {
            t.paletteId = palSel.value;
            refreshTopPane(); refreshBottomToolbar(); renderBottomCanvas();
          }
        }, project.palettes.map(function (p) {
          return el("option", { value: p.id, text: p.name, selected: p.id === t.paletteId ? "selected" : null });
        }));
        bottomToolbar.appendChild(palSel);
        bottomToolbar.appendChild(el("button", {
          type: "button", class: "st-mini-btn", text: "+Pal",
          title: "Create a new customizable palette",
          onClick: function () {
            var name = window.prompt("New palette name:", "Palette " + (project.palettes.length + 1));
            if (!name || !name.trim()) return;
            var np = { id: uid("pal"), name: name.trim(), colors: pal.colors.slice() };
            project.palettes.push(np);
            t.paletteId = np.id;
            refreshBottomToolbar(); refreshTopPane(); renderBottomCanvas();
            window.Ultima.Sound.save();
          }
        }));

        // Live editable color slot picker!
        var slotWrap = el("div", { class: "st-palette-strip" });
        var editColorInp = el("input", {
          type: "color",
          class: "st-pal-edit",
          value: (activeColorIdx > 0 && /^#[0-9a-f]{6}$/i.test(pal.colors[activeColorIdx] || "")) ? pal.colors[activeColorIdx] : "#189c00",
          disabled: activeColorIdx === 0 ? "disabled" : null,
          title: "Edit selected palette slot color (updates tile live!)",
          onInput: function () {
            if (activeColorIdx <= 0) return;
            pal.colors[activeColorIdx] = editColorInp.value;
            var sw = slotWrap.querySelector('[data-slot="' + activeColorIdx + '"]');
            if (sw) sw.style.background = editColorInp.value;
            refreshTopPane();
            renderBottomCanvas();
          }
        });
        slotWrap.appendChild(editColorInp);
        for (var si = 0; si < pal.colors.length; si++) {
          (function (slotIdx) {
            var isZero = slotIdx === 0;
            var sw = el("button", {
              type: "button",
              class: "st-swatch" + (slotIdx === activeColorIdx ? " active" : "") + (isZero ? " is-transp" : "") + (deleteColorMode && !isZero ? " is-del-mode" : ""),
              style: isZero ? "" : "background:" + pal.colors[slotIdx],
              "data-slot": String(slotIdx),
              title: isZero
                ? "Slot 0 (Transparent / Eraser)"
                : (deleteColorMode ? "Click to DELETE slot " + slotIdx : "Slot " + slotIdx + " (" + pal.colors[slotIdx] + ")"),
              onClick: function () {
                if (deleteColorMode) {
                  if (isZero) { window.Ultima.OS.toast("Slot 0 (Transparent) can't be deleted."); return; }
                  if (pal.colors.length <= 2) { window.Ultima.OS.toast("Need at least 1 color in the palette!"); return; }
                  pal.colors.splice(slotIdx, 1);
                  // Remap pixel indices on every tile using this palette!
                  project.tiles.forEach(function (tl) {
                    if (tl.paletteId !== pal.id) return;
                    for (var pi = 0; pi < tl.pixels.length; pi++) {
                      if (tl.pixels[pi] === slotIdx) tl.pixels[pi] = 0;
                      else if (tl.pixels[pi] > slotIdx) tl.pixels[pi]--;
                    }
                  });
                  activeColorIdx = Math.min(activeColorIdx, pal.colors.length - 1);
                  if (activeColorIdx < 1) activeColorIdx = 1;
                  refreshTopPane();
                  refreshBottomToolbar();
                  renderBottomCanvas();
                  window.Ultima.Sound.close();
                  return;
                }
                activeColorIdx = slotIdx;
                if (isZero) tileTool = "erase";
                else if (tileTool === "erase" || tileTool === "pan") tileTool = "pencil";
                refreshBottomToolbar();
              }
            });
            slotWrap.appendChild(sw);
          })(si);
        }
        slotWrap.appendChild(el("button", {
          type: "button",
          class: "st-mini-btn",
          text: "+ Color",
          title: "Add a new color slot to this palette",
          onClick: function () {
            deleteColorMode = false;
            var nextCol = EXTRA_PAL_COLORS[pal.colors.length % EXTRA_PAL_COLORS.length];
            pal.colors.push(nextCol);
            activeColorIdx = pal.colors.length - 1;
            if (tileTool === "erase" || tileTool === "pan") tileTool = "pencil";
            refreshBottomToolbar();
            window.Ultima.Sound.click();
          }
        }));
        slotWrap.appendChild(el("button", {
          type: "button",
          class: "st-mini-btn st-btn-del" + (deleteColorMode ? " active" : ""),
          text: deleteColorMode ? "Deleting..." : "Del Color",
          title: "Toggle delete mode — click a color swatch to remove it from this palette",
          onClick: function () {
            deleteColorMode = !deleteColorMode;
            refreshBottomToolbar();
            if (deleteColorMode) window.Ultima.OS.toast("Click any color swatch to delete it (click 'Deleting...' again when done).");
          }
        }));
        bottomToolbar.appendChild(slotWrap);
      }
    }

    function renderBottomCanvas() {
      if (editMode === "map") {
        var m = curMap();
        var cellPx = Math.max(12, Math.round(28 * mapZoom));
        var cw = m.cols * cellPx;
        var ch = m.rows * cellPx;
        canvas.width = cw;
        canvas.height = ch;
        canvas.style.width = cw + "px";
        canvas.style.height = ch + "px";
        cCtx.imageSmoothingEnabled = false;
        cCtx.fillStyle = "#8a95a2";
        cCtx.fillRect(0, 0, cw, ch);

        var tileCache = {};
        for (var y = 0; y < m.rows; y++) {
          for (var x = 0; x < m.cols; x++) {
            var tid = m.cells[y * m.cols + x];
            if (!tid) continue;
            if (!tileCache[tid]) {
              var t = getTileById(project, tid);
              tileCache[tid] = t ? renderTileToCanvas(t, project) : null;
            }
            if (tileCache[tid]) {
              cCtx.drawImage(tileCache[tid], x * cellPx, y * cellPx, cellPx, cellPx);
            }
          }
        }
        if (showGrid) {
          cCtx.strokeStyle = "rgba(25, 36, 52, 0.35)";
          cCtx.lineWidth = 1;
          cCtx.beginPath();
          for (var gx = 0; gx <= m.cols; gx++) {
            var px = gx * cellPx + 0.5;
            cCtx.moveTo(px, 0); cCtx.lineTo(px, ch);
          }
          for (var gy = 0; gy <= m.rows; gy++) {
            var py = gy * cellPx + 0.5;
            cCtx.moveTo(0, py); cCtx.lineTo(cw, py);
          }
          cCtx.stroke();
        }
        // Door markers (selected door gets bright cyan + gold highlight + label!)
        (m.doors || []).forEach(function (d) {
          var isSel = d.id === selectedDoorId;
          var dx = d.x * cellPx, dy = d.y * cellPx;
          if (isSel) {
            cCtx.fillStyle = "rgba(56, 189, 248, 0.36)";
            cCtx.fillRect(dx, dy, cellPx, cellPx);
            cCtx.strokeStyle = "#38bdf8";
            cCtx.lineWidth = 3;
            cCtx.strokeRect(dx + 1, dy + 1, cellPx - 2, cellPx - 2);
            cCtx.strokeStyle = "#ffe066";
            cCtx.lineWidth = 1.5;
            cCtx.strokeRect(dx + 4, dy + 4, Math.max(2, cellPx - 8), Math.max(2, cellPx - 8));
            var tag = d.set || d.name || "Door";
            cCtx.font = "bold 10px Tahoma, sans-serif";
            var twTag = cCtx.measureText(tag).width + 8;
            var tagY = dy > 16 ? dy - 14 : dy + cellPx + 2;
            cCtx.fillStyle = "#0f172a";
            cCtx.fillRect(dx, tagY, twTag, 13);
            cCtx.fillStyle = "#ffe066";
            cCtx.fillText(tag, dx + 4, tagY + 10);
          } else {
            cCtx.strokeStyle = "#ffe066";
            cCtx.lineWidth = 2;
            cCtx.strokeRect(dx + 2, dy + 2, cellPx - 4, cellPx - 4);
            cCtx.fillStyle = "rgba(30, 58, 138, 0.78)";
            cCtx.fillRect(dx + 2, dy + 2, 12, 11);
            cCtx.fillStyle = "#ffe066";
            cCtx.font = "bold 9px Tahoma, sans-serif";
            cCtx.fillText("D", dx + 5, dy + 11);
          }
        });
      } else {
        // Tile Edit Mode canvas (single centered OR 3x3 seamless Tiled preview!)
        var t = curTile();
        var tw = project.tileW || 32;
        var th = project.tileH || 32;
        var reps = tiledPreview ? 3 : 1;
        tileZoom = tiledPreview
          ? (tw <= 16 ? 7 : (tw <= 32 ? 4 : 2))
          : (tw <= 16 ? 14 : (tw <= 32 ? 8 : 4));
        var wPx = tw * tileZoom * reps;
        var hPx = th * tileZoom * reps;
        canvas.width = wPx;
        canvas.height = hPx;
        canvas.style.width = wPx + "px";
        canvas.style.height = hPx + "px";
        var pal = getPalette(project, t.paletteId);

        var single = renderTileToCanvas(t, project);
        for (var ry = 0; ry < th * reps; ry++) {
          for (var rx = 0; rx < tw * reps; rx++) {
            var even = (rx + ry) % 2 === 0;
            cCtx.fillStyle = even ? "#e6e9ef" : "#cfd5df";
            cCtx.fillRect(rx * tileZoom, ry * tileZoom, tileZoom, tileZoom);
          }
        }
        cCtx.imageSmoothingEnabled = false;
        for (var ty = 0; ty < reps; ty++) {
          for (var tx = 0; tx < reps; tx++) {
            cCtx.drawImage(single, tx * tw * tileZoom, ty * th * tileZoom, tw * tileZoom, th * tileZoom);
          }
        }
        if (showGrid && tileZoom >= 4) {
          cCtx.strokeStyle = "rgba(35, 45, 60, 0.22)";
          cCtx.lineWidth = 1;
          cCtx.beginPath();
          for (var gx2 = 0; gx2 <= tw * reps; gx2++) {
            cCtx.moveTo(gx2 * tileZoom + 0.5, 0); cCtx.lineTo(gx2 * tileZoom + 0.5, hPx);
          }
          for (var gy2 = 0; gy2 <= th * reps; gy2++) {
            cCtx.moveTo(0, gy2 * tileZoom + 0.5); cCtx.lineTo(wPx, gy2 * tileZoom + 0.5);
          }
          cCtx.stroke();
        }
        if (tiledPreview) {
          // Subtle tile seam lines + gold outline around center tile
          cCtx.save();
          cCtx.strokeStyle = "rgba(30, 41, 59, 0.45)";
          cCtx.lineWidth = 1.5;
          for (var sx = 1; sx < 3; sx++) {
            cCtx.beginPath(); cCtx.moveTo(sx * tw * tileZoom + 0.5, 0); cCtx.lineTo(sx * tw * tileZoom + 0.5, hPx); cCtx.stroke();
            cCtx.beginPath(); cCtx.moveTo(0, sx * th * tileZoom + 0.5); cCtx.lineTo(wPx, sx * th * tileZoom + 0.5); cCtx.stroke();
          }
          cCtx.strokeStyle = "#ffe066";
          cCtx.lineWidth = 2;
          cCtx.setLineDash([5, 3]);
          cCtx.strokeRect(tw * tileZoom + 1, th * tileZoom + 1, tw * tileZoom - 2, th * tileZoom - 2);
          cCtx.restore();
        }
        void pal;
      }
      updateStatus();
    }

    function floodFillArray(arr, w, h, sx, sy, nextVal) {
      var target = arr[sy * w + sx];
      if (target === nextVal) return false;
      var stack = [[sx, sy]];
      while (stack.length) {
        var pt = stack.pop();
        var x = pt[0], y = pt[1];
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        var i = y * w + x;
        if (arr[i] !== target) continue;
        arr[i] = nextVal;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      return true;
    }

    function applyCanvasPointer(e, isDown) {
      var rect = canvas.getBoundingClientRect();
      var nx = (e.clientX - rect.left) / (rect.width || 1);
      var ny = (e.clientY - rect.top) / (rect.height || 1);

      if (editMode === "map") {
        var m = curMap();
        var gx = Math.floor(nx * m.cols);
        var gy = Math.floor(ny * m.rows);
        if (gx < 0 || gy < 0 || gx >= m.cols || gy >= m.rows) return;
        if (mapTool === "door") {
          if (!isDown) return;
          var existing = m.doors.find(function (d) { return d.x === gx && d.y === gy; });
          if (existing) {
            selectedDoorId = existing.id;
          } else {
            var other = project.maps.find(function (mm) { return mm.id !== m.id; }) || m;
            var newDoor = {
              id: uid("d"),
              name: "Door " + (m.doors.length + 1),
              set: "Set " + String.fromCharCode(65 + (m.doors.length % 26)),
              x: gx, y: gy, targetMapId: other.id, targetX: 0, targetY: 0
            };
            m.doors.push(newDoor);
            selectedDoorId = newDoor.id;
            window.Ultima.Sound.save();
          }
          topTab = "doors";
          refreshTopPane();
          renderBottomCanvas();
          return;
        }
        if (mapTool === "stamp") {
          m.cells[gy * m.cols + gx] = activeTileId || "";
        } else if (mapTool === "erase") {
          m.cells[gy * m.cols + gx] = "";
        } else if (mapTool === "fill" && isDown) {
          floodFillArray(m.cells, m.cols, m.rows, gx, gy, activeTileId || "");
        }
        renderBottomCanvas();
      } else {
        var t = curTile();
        var tw = project.tileW, th = project.tileH;
        var reps = tiledPreview ? 3 : 1;
        var px = ((Math.floor(nx * tw * reps) % tw) + tw) % tw;
        var py = ((Math.floor(ny * th * reps) % th) + th) % th;
        if (tileTool === "pick") {
          if (!isDown) return;
          var sampled = t.pixels[py * tw + px] || 0;
          activeColorIdx = sampled;
          tileTool = sampled === 0 ? "erase" : "pencil";
          refreshBottomToolbar();
          return;
        }
        if (tileTool === "pencil") {
          t.pixels[py * tw + px] = activeColorIdx;
        } else if (tileTool === "erase") {
          t.pixels[py * tw + px] = 0;
        } else if (tileTool === "fill" && isDown) {
          floodFillArray(t.pixels, tw, th, px, py, activeColorIdx);
        }
        renderBottomCanvas();
        refreshTopPane();
      }
    }

    canvas.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      var isPan = (editMode === "map" && mapTool === "pan") || (editMode === "tile" && tileTool === "pan");
      if (isPan) {
        panDrag = { startX: e.clientX, startY: e.clientY, sl: canvasScroll.scrollLeft, st: canvasScroll.scrollTop };
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
      painting = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      applyCanvasPointer(e, true);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (panDrag) {
        canvasScroll.scrollLeft = panDrag.sl - (e.clientX - panDrag.startX);
        canvasScroll.scrollTop = panDrag.st - (e.clientY - panDrag.startY);
        return;
      }
      if (!painting) return;
      applyCanvasPointer(e, false);
    });
    function endPaint() { painting = false; panDrag = null; }
    canvas.addEventListener("pointerup", endPaint);
    canvas.addEventListener("pointercancel", endPaint);

    function refreshBottomPane() {
      refreshBottomToolbar();
      renderBottomCanvas();
    }

    function updateStatus() {
      var m = curMap();
      var t = curTile();
      statusLeft.textContent = project.name + " • Tiles: " + project.tileW + "×" + project.tileH + " • Map: " + m.name + " (" + m.cols + "×" + m.rows + ")";
      statusRight.textContent = editMode === "tile" && t ? ("Editing: " + t.name + (t.solid ? " [Solid]" : "")) : ("Doors: " + m.doors.length);
    }

    function refreshAll() {
      refreshMapSelect();
      refreshTopPane();
      refreshBottomPane();
      updateStatus();
    }

    function onDocClick(e) {
      if (!e.target.closest(".st-menu-wrap")) closeMenus();
    }
    document.addEventListener("click", onDocClick);

    container.appendChild(el("div", { class: "st-layout" }, [
      topPane,
      bottomPane,
      el("div", { class: "app-statusbar" }, [statusLeft, statusRight])
    ]));

    refreshAll();

    if (activeFileId) {
      window.Ultima.FS.readAsync(activeFileId).then(function (full) {
        if (full && full.content) loadProjectJSON(full.content, full.id);
      }).catch(function (err) { window.Ultima.OS.toast(err.message); });
    }

    return function () {
      document.removeEventListener("click", onDocClick);
    };
  }

  window.Ultima.SunTile = {
    render: render,
    createStarterProject: createStarterProject,
    renderTileToCanvas: renderTileToCanvas,
    renderTileSheetToCanvas: renderTileSheetToCanvas,
    renderMapToCanvas: renderMapToCanvas,
    exportGodot42: exportGodot42,
    exportGodot43: exportGodot43,
    exportGodot3: exportGodot3
  };
})();
