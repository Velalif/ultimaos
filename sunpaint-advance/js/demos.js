/* =========================================================================
   SunPaint Advance — Built-In Blank Project + 2 Playable Tutorial Mini-Games
   1. Sunflower Catcher!  (Title screen, Play button, Motion Tween, Score!)
   2. Dress-Up UI Mockup  (Vector fills, Scene buttons, Dance tween loop!)
   ========================================================================= */
(function () {
  window.SPA = window.SPA || {};

  function starContours(outerR, innerR, pts) {
    var loop = [];
    for (var i = 0; i < pts * 2; i++) {
      var a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
      var r = i % 2 === 0 ? outerR : innerR;
      loop.push([Math.round(Math.cos(a) * r * 10) / 10, Math.round(Math.sin(a) * r * 10) / 10]);
    }
    return [loop];
  }

  function createBlankProject() {
    return {
      version: 1,
      name: "Untitled.spa",
      width: 550,
      height: 400,
      fps: 12,
      totalFrames: 48,
      bgColor: "#ffffff",
      library: {},
      layers: [
        {
          id: "layer_1",
          name: "Vector Art",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [] }
          ]
        }
      ]
    };
  }

  function makeStaticSym(id, name, playMode, items, totalFrames) {
    return {
      id: id,
      name: name,
      playMode: playMode,
      kind: playMode === "button" ? "button" : "symbol",
      totalFrames: totalFrames || (playMode === "button" ? 3 : 1),
      layers: [
        {
          id: id + "_l1",
          name: "Art",
          role: "normal",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: items }
          ]
        }
      ]
    };
  }

  function createSunflowerCatcherDemo() {
    var library = {
      sym_play_btn: {
        id: "sym_play_btn",
        name: "Play Button",
        playMode: "button",
        kind: "button",
        totalFrames: 3,
        layers: [
          {
            id: "pb_l1",
            name: "Button States",
            role: "normal",
            visible: true,
            locked: false,
            keyframes: [
              {
                frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "pb_r", type: "rect", x: 0, y: 0, w: 150, h: 48, radius: 12, fillColor: "#f5b82e", strokeColor: "#2d1b0b", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "pb_t", type: "text", x: 0, y: 1, content: "▶ PLAY", fontFamily: "Tahoma, sans-serif", fontSize: 22, bold: true, color: "#2d1b0b", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              },
              {
                frame: 2, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "pb_r2", type: "rect", x: 0, y: 0, w: 158, h: 52, radius: 13, fillColor: "#ffe37a", strokeColor: "#b45309", strokeWidth: 3.5, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "pb_t2", type: "text", x: 0, y: 1, content: "▶ PLAY!", fontFamily: "Tahoma, sans-serif", fontSize: 23, bold: true, color: "#2d1b0b", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              },
              {
                frame: 3, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "pb_r3", type: "rect", x: 0, y: 2, w: 146, h: 45, radius: 11, fillColor: "#d99316", strokeColor: "#2d1b0b", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "pb_t3", type: "text", x: 0, y: 3, content: "▶ PLAY", fontFamily: "Tahoma, sans-serif", fontSize: 21, bold: true, color: "#fff8db", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              }
            ]
          }
        ]
      },
      sym_menu_btn: makeStaticSym("sym_menu_btn", "Menu Button", "button", [
        { id: "mb_r", type: "rect", x: 0, y: 0, w: 76, h: 28, radius: 7, fillColor: "#e8f1fb", strokeColor: "#1e5799", strokeWidth: 2, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        { id: "mb_t", type: "text", x: 0, y: 1, content: "Menu", fontFamily: "Tahoma, sans-serif", fontSize: 13, bold: true, color: "#1e5799", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
      ], 3),
      sym_sunflower: {
        id: "sym_sunflower",
        name: "Sunflower Star",
        playMode: "loop",
        kind: "symbol",
        totalFrames: 8,
        layers: [
          {
            id: "sf_eyes",
            name: "Face",
            role: "normal",
            visible: true,
            locked: false,
            keyframes: [
              {
                frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "sf_el", type: "oval", x: -6, y: -3, w: 5, h: 6, fillColor: "#fff3b0", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "sf_er", type: "oval", x: 6, y: -3, w: 5, h: 6, fillColor: "#fff3b0", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              },
              {
                frame: 6, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "sf_elb", type: "oval", x: -6, y: -2, w: 6, h: 2, fillColor: "#fff3b0", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "sf_erb", type: "oval", x: 6, y: -2, w: 6, h: 2, fillColor: "#fff3b0", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              },
              {
                frame: 7, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "sf_el2", type: "oval", x: -6, y: -3, w: 5, h: 6, fillColor: "#fff3b0", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "sf_er2", type: "oval", x: 6, y: -3, w: 5, h: 6, fillColor: "#fff3b0", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              }
            ]
          },
          {
            id: "sf_body",
            name: "Petals",
            role: "normal",
            visible: true,
            locked: false,
            keyframes: [
              {
                frame: 1, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "sf_petals", type: "fill", contours: starContours(38, 22, 8), fillColor: "#f7c948", opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
                  { id: "sf_ring", type: "oval", x: 0, y: 0, w: 32, h: 32, fillColor: "#5c3818", strokeColor: "#2d1b0b", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              },
              {
                frame: 5, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "sf_petals", type: "fill", contours: starContours(38, 22, 8), fillColor: "#f7c948", opacity: 1, x: 0, y: 0, scaleX: 1.07, scaleY: 1.07, rotation: 22.5 },
                  { id: "sf_ring", type: "oval", x: 0, y: 0, w: 32, h: 32, fillColor: "#5c3818", strokeColor: "#2d1b0b", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              },
              {
                frame: 8, tween: "none", action: { kind: "none", targetFrame: 1, js: "" },
                items: [
                  { id: "sf_petals", type: "fill", contours: starContours(38, 22, 8), fillColor: "#f7c948", opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 45 },
                  { id: "sf_ring", type: "oval", x: 0, y: 0, w: 32, h: 32, fillColor: "#5c3818", strokeColor: "#2d1b0b", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
                ]
              }
            ]
          }
        ]
      }
    };

    var bgItems = [
      { id: "bg_sky", type: "rect", x: 275, y: 145, w: 550, h: 290, fillColor: "#8ed1fc", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
      { id: "bg_sun", type: "oval", x: 475, y: 68, w: 80, h: 80, fillColor: "#ffe066", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
      { id: "bg_hill1", type: "oval", x: 150, y: 345, w: 460, h: 170, fillColor: "#78c850", strokeColor: "#3e7a22", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
      { id: "bg_hill2", type: "oval", x: 430, y: 358, w: 440, h: 170, fillColor: "#5aa835", strokeColor: "#2e5f18", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
    ];

    function flowerAt(x, y, rot) {
      return {
        id: "hero_flower",
        type: "instance",
        symbolId: "sym_sunflower",
        instanceName: "sunflower",
        x: x, y: y, scaleX: 1, scaleY: 1, rotation: rot, opacity: 1,
        action: { kind: "dodgeScore", targetFrame: 2, js: "" }
      };
    }

    return {
      version: 1,
      name: "Sunflower Catcher.spa",
      width: 550,
      height: 400,
      fps: 12,
      totalFrames: 36,
      bgColor: "#8ed1fc",
      library: library,
      layers: [
        {
          id: "l_actions",
          name: "Actions & UI",
          visible: true,
          locked: false,
          keyframes: [
            {
              frame: 1,
              tween: "none",
              action: { kind: "stop", targetFrame: 1, js: "" },
              items: [
                { id: "ttl", type: "text", x: 275, y: 120, content: "Sunflower Catcher!", fontFamily: "Tahoma, sans-serif", fontSize: 38, bold: true, color: "#fff7cf", outlineColor: "#5c3818", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                { id: "sub", type: "text", x: 275, y: 170, content: "Click the gliding sunflower to score points!\n(Made with Symbols, Buttons & Motion Tweens)", fontFamily: "Tahoma, sans-serif", fontSize: 15, bold: true, color: "#2d1b0b", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                { id: "btn_start", type: "instance", symbolId: "sym_play_btn", instanceName: "playBtn", x: 275, y: 245, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndPlay", targetFrame: 2, js: "" } }
              ]
            },
            {
              frame: 2,
              tween: "none",
              action: { kind: "none", targetFrame: 1, js: "" },
              items: [
                { id: "btn_menu", type: "instance", symbolId: "sym_menu_btn", instanceName: "menuBtn", x: 500, y: 24, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndStop", targetFrame: 1, js: "" } }
              ]
            },
            {
              frame: 36,
              tween: "none",
              action: { kind: "gotoAndPlay", targetFrame: 2, js: "" },
              items: [
                { id: "btn_menu", type: "instance", symbolId: "sym_menu_btn", instanceName: "menuBtn", x: 500, y: 24, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndStop", targetFrame: 1, js: "" } }
              ]
            }
          ]
        },
        {
          id: "l_flower",
          name: "Sunflower Tween",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [] },
            { frame: 2, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 1, js: "" }, items: [flowerAt(95, 130, -15)] },
            { frame: 14, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 1, js: "" }, items: [flowerAt(445, 120, 20)] },
            { frame: 25, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 1, js: "" }, items: [flowerAt(310, 285, -25)] },
            { frame: 36, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [flowerAt(95, 130, -15)] }
          ]
        },
        {
          id: "l_bg",
          name: "Meadow BG",
          visible: true,
          locked: true,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: bgItems }
          ]
        }
      ]
    };
  }

  function createDressUpDemo() {
    function makeTabBtn(id, label, bg) {
      return makeStaticSym(id, label + " Button", "button", [
        { id: id + "_r", type: "rect", x: 0, y: 0, w: 108, h: 34, radius: 8, fillColor: bg, strokeColor: "#2d1b0b", strokeWidth: 2.5, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        { id: id + "_t", type: "text", x: 0, y: 1, content: label, fontFamily: "Tahoma, sans-serif", fontSize: 14, bold: true, color: "#2d1b0b", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
      ], 3);
    }

    var library = {
      btn_base: makeTabBtn("btn_base", "Base", "#ffffff"),
      btn_hat: makeTabBtn("btn_hat", "Sun Hat", "#ffe08a"),
      btn_crown: makeTabBtn("btn_crown", "Star Crown", "#ffd1dc"),
      btn_dance: makeTabBtn("btn_dance", "Dance!", "#b7f0ad"),
      sym_buddy: makeStaticSym("sym_buddy", "Vector Buddy", "single", [
        // Torso (vector fill + vector stroke on top!)
        { id: "bd_fill", type: "fill", contours: [[[-34, 18], [34, 18], [42, 86], [-42, 86]]], fillColor: "#f5b82e", opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        { id: "bd_line", type: "stroke", points: [[-34, 18], [34, 18], [42, 86], [-42, 86], [-34, 18]], strokeColor: "#2d1b0b", strokeWidth: 3.5, opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        // Head
        { id: "hd", type: "oval", x: 0, y: -16, w: 82, h: 74, fillColor: "#ffe8c8", strokeColor: "#2d1b0b", strokeWidth: 3.5, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        { id: "el", type: "oval", x: -15, y: -20, w: 10, h: 12, fillColor: "#2d1b0b", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        { id: "er", type: "oval", x: 15, y: -20, w: 10, h: 12, fillColor: "#2d1b0b", strokeColor: "none", strokeWidth: 0, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
        { id: "sm", type: "stroke", points: [[-10, -4], [0, 5], [10, -4]], strokeColor: "#5c3818", strokeWidth: 3, opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }
      ], 1)
    };

    var navItems = [
      { id: "t1", type: "instance", symbolId: "btn_base", instanceName: "b1", x: 110, y: 356, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndStop", targetFrame: 1, js: "" } },
      { id: "t2", type: "instance", symbolId: "btn_hat", instanceName: "b2", x: 222, y: 356, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndStop", targetFrame: 2, js: "" } },
      { id: "t3", type: "instance", symbolId: "btn_crown", instanceName: "b3", x: 334, y: 356, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndStop", targetFrame: 3, js: "" } },
      { id: "t4", type: "instance", symbolId: "btn_dance", instanceName: "b4", x: 446, y: 356, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, action: { kind: "gotoAndPlay", targetFrame: 5, js: "" } }
    ];

    function buddy(x, y, rot) {
      return { id: "buddy", type: "instance", symbolId: "sym_buddy", instanceName: "buddy", x: x, y: y, scaleX: 1.15, scaleY: 1.15, rotation: rot, opacity: 1 };
    }

    return {
      version: 1,
      name: "Dress-Up UI Mockup.spa",
      width: 550,
      height: 400,
      fps: 12,
      totalFrames: 20,
      bgColor: "#fff8e6",
      library: library,
      layers: [
        {
          id: "l_ui",
          name: "UI Buttons & Script",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "stop", targetFrame: 1, js: "" }, items: navItems.concat([{ id: "cap", type: "text", x: 275, y: 36, content: "Scene Switcher Mockup — Frame 1 (Base)", fontFamily: "Tahoma, sans-serif", fontSize: 18, bold: true, color: "#5c3818", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }]) },
            { frame: 2, tween: "none", action: { kind: "stop", targetFrame: 2, js: "" }, items: navItems.concat([{ id: "cap", type: "text", x: 275, y: 36, content: "Frame 2 — Sun Hat Outfit!", fontFamily: "Tahoma, sans-serif", fontSize: 18, bold: true, color: "#5c3818", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }]) },
            { frame: 3, tween: "none", action: { kind: "stop", targetFrame: 3, js: "" }, items: navItems.concat([{ id: "cap", type: "text", x: 275, y: 36, content: "Frame 3 — Star Crown!", fontFamily: "Tahoma, sans-serif", fontSize: 18, bold: true, color: "#5c3818", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }]) },
            { frame: 5, tween: "none", action: { kind: "none", targetFrame: 5, js: "" }, items: navItems.concat([{ id: "cap", type: "text", x: 275, y: 36, content: "Dance Loop! (Motion Tween F5–F20)", fontFamily: "Tahoma, sans-serif", fontSize: 18, bold: true, color: "#2e7d32", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }]) },
            { frame: 20, tween: "none", action: { kind: "gotoAndPlay", targetFrame: 5, js: "" }, items: navItems.concat([{ id: "cap", type: "text", x: 275, y: 36, content: "Dance Loop! (Motion Tween F5–F20)", fontFamily: "Tahoma, sans-serif", fontSize: 18, bold: true, color: "#2e7d32", outlineColor: "none", opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }]) }
          ]
        },
        {
          id: "l_hats",
          name: "Hats",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [] },
            {
              frame: 2, tween: "none", action: { kind: "none", targetFrame: 2, js: "" },
              items: [
                { id: "brim", type: "oval", x: 275, y: 146, w: 140, h: 32, fillColor: "#f7c948", strokeColor: "#5c3818", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 },
                { id: "top", type: "oval", x: 275, y: 128, w: 72, h: 46, fillColor: "#ffe08a", strokeColor: "#5c3818", strokeWidth: 3, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
              ]
            },
            {
              frame: 3, tween: "none", action: { kind: "none", targetFrame: 3, js: "" },
              items: [
                { id: "crown", type: "fill", contours: starContours(36, 17, 5), fillColor: "#ffe066", opacity: 1, x: 275, y: 128, scaleX: 1.1, scaleY: 0.9, rotation: 0 },
                { id: "gem", type: "oval", x: 275, y: 130, w: 14, h: 14, fillColor: "#ff5c8a", strokeColor: "#2d1b0b", strokeWidth: 2, opacity: 1, scaleX: 1, scaleY: 1, rotation: 0 }
              ]
            },
            { frame: 5, tween: "none", action: { kind: "none", targetFrame: 5, js: "" }, items: [] }
          ]
        },
        {
          id: "l_char",
          name: "Character",
          visible: true,
          locked: false,
          keyframes: [
            { frame: 1, tween: "none", action: { kind: "none", targetFrame: 1, js: "" }, items: [buddy(275, 210, 0)] },
            { frame: 5, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 5, js: "" }, items: [buddy(235, 212, -12)] },
            { frame: 12, tween: "motion", ease: "inOut", action: { kind: "none", targetFrame: 12, js: "" }, items: [buddy(315, 195, 12)] },
            { frame: 20, tween: "none", action: { kind: "none", targetFrame: 20, js: "" }, items: [buddy(235, 212, -12)] }
          ]
        }
      ]
    };
  }

  window.SPA.Demos = {
    createBlankProject: createBlankProject,
    createSunflowerCatcherDemo: createSunflowerCatcherDemo,
    createDressUpDemo: createDressUpDemo
  };
})();
