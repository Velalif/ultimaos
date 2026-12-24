/* =========================================================================
   UltimaOS v4 Arcade Games
   1. SunFlap  — Legally-distinct flappy sunbird vs. sunflower stalks!
   2. SunnyHop — 3-level sidescrolling platformer with Game Boy-style Mobile
                 controller deck (virtual circle joystick + A/B buttons!)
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

  /* =====================================================================
     GAME 1: SunFlap (Flappy Sunbird & Sunflower Stalks)
     ===================================================================== */
  function renderSunFlap(container) {
    var W = 420, H = 500;
    var BEST_KEY = "ultimaos_sunflap_best";
    var best = 0;
    try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch (e) {}

    var canvas = el("canvas", { width: String(W), height: String(H), class: "arc-canvas" });
    var ctx = canvas.getContext("2d");
    var scoreLbl = el("span", { class: "arc-pill", text: "Score: 0" });
    var bestLbl = el("span", { class: "arc-pill", text: "Best: " + best });

    var phase = "ready"; // ready | play | over
    var bird = { x: 108, y: H * 0.45, vy: 0, wing: 0 };
    var pipes = [];
    var coins = [];
    var score = 0;
    var spawnTimer = 0;
    var groundScroll = 0;
    var rafId = null;
    var lastTs = 0;

    function reset() {
      phase = "ready";
      bird = { x: 108, y: H * 0.45, vy: 0, wing: 0 };
      pipes = [];
      coins = [];
      score = 0;
      spawnTimer = 0;
      scoreLbl.textContent = "Score: 0";
      bestLbl.textContent = "Best: " + best;
    }

    function flap() {
      if (phase === "over") {
        reset();
        return;
      }
      if (phase === "ready") phase = "play";
      bird.vy = -315;
      bird.wing = 1;
      if (window.Ultima.Sound) window.Ultima.Sound.click();
    }

    function spawnPipe() {
      var gap = 148;
      var topH = 70 + Math.random() * (H - 250);
      pipes.push({ x: W + 30, topH: topH, botY: topH + gap, w: 54, scored: false });
      if (Math.random() > 0.35) {
        coins.push({ x: W + 57, y: topH + gap / 2, got: false });
      }
    }

    function drawFlowerHead(cx, cy) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = "#f7c948";
      ctx.strokeStyle = "#5c3818";
      ctx.lineWidth = 1.5;
      for (var i = 0; i < 10; i++) {
        var a = (i / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 18, Math.sin(a) * 18, 9, 5, a, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = "#5c3818";
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function step(dt) {
      if (phase === "ready") {
        bird.y = H * 0.45 + Math.sin(Date.now() * 0.005) * 10;
        groundScroll = (groundScroll + dt * 90) % 40;
      } else if (phase === "play") {
        groundScroll = (groundScroll + dt * 155) % 40;
        bird.vy += 860 * dt;
        bird.y += bird.vy * dt;
        bird.wing = Math.max(0, bird.wing - dt * 4);
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = 1.55;
          spawnPipe();
        }
        pipes.forEach(function (p) {
          p.x -= 155 * dt;
          if (!p.scored && p.x + p.w < bird.x - 10) {
            p.scored = true;
            score++;
            scoreLbl.textContent = "Score: " + score;
            if (window.Ultima.Sound) window.Ultima.Sound.click();
          }
          // Hitbox check
          if (bird.x + 13 > p.x && bird.x - 13 < p.x + p.w) {
            if (bird.y - 11 < p.topH || bird.y + 11 > p.botY) die();
          }
        });
        coins.forEach(function (c) {
          c.x -= 155 * dt;
          if (!c.got && Math.hypot(c.x - bird.x, c.y - bird.y) < 24) {
            c.got = true;
            score += 2;
            scoreLbl.textContent = "Score: " + score;
            if (window.Ultima.Sound) window.Ultima.Sound.save();
          }
        });
        pipes = pipes.filter(function (p) { return p.x + p.w > -60; });
        coins = coins.filter(function (c) { return !c.got && c.x > -30; });
        if (bird.y > H - 62 || bird.y < 10) die();
      }
    }

    function die() {
      if (phase === "over") return;
      phase = "over";
      if (score > best) {
        best = score;
        try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
        bestLbl.textContent = "Best: " + best;
      }
      if (window.Ultima.Sound) window.Ultima.Sound.error();
    }

    function draw() {
      // Sky
      var sky = ctx.createLinearGradient(0, 0, 0, H - 50);
      sky.addColorStop(0, "#4ea8f5");
      sky.addColorStop(1, "#d9f4ff");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      // Soft clouds
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      [[80, 90, 28], [260, 140, 34], [360, 75, 22]].forEach(function (cl) {
        ctx.beginPath(); ctx.arc(cl[0], cl[1], cl[2], 0, Math.PI * 2);
        ctx.arc(cl[0] + cl[2] * 0.8, cl[1] + 4, cl[2] * 0.72, 0, Math.PI * 2);
        ctx.fill();
      });
      // Sunflower Stalk Obstacles
      pipes.forEach(function (p) {
        ctx.fillStyle = "#3f8c30";
        ctx.strokeStyle = "#1d4f16";
        ctx.lineWidth = 2.5;
        ctx.fillRect(p.x + 8, 0, p.w - 16, p.topH);
        ctx.strokeRect(p.x + 8, -2, p.w - 16, p.topH + 2);
        ctx.fillRect(p.x + 8, p.botY, p.w - 16, H - 50 - p.botY);
        ctx.strokeRect(p.x + 8, p.botY, p.w - 16, H - 50 - p.botY);
        drawFlowerHead(p.x + p.w / 2, p.topH);
        drawFlowerHead(p.x + p.w / 2, p.botY);
      });
      // Pollen Coins
      coins.forEach(function (c) {
        ctx.fillStyle = "#ffe066";
        ctx.strokeStyle = "#8a5612";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(c.x, c.y, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
      // Ground
      ctx.fillStyle = "#5cb338";
      ctx.fillRect(0, H - 50, W, 14);
      ctx.fillStyle = "#a6703c";
      ctx.fillRect(0, H - 36, W, 36);
      ctx.fillStyle = "#48962a";
      for (var gx = -groundScroll; gx < W + 40; gx += 40) {
        ctx.fillRect(gx, H - 50, 20, 14);
      }
      // Sunbird Hero
      ctx.save();
      ctx.translate(bird.x, bird.y);
      ctx.rotate(Math.max(-0.55, Math.min(0.85, bird.vy / 480)));
      ctx.fillStyle = "#ffe066";
      ctx.strokeStyle = "#3c220c";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(0, 0, 16, 13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Wing
      ctx.fillStyle = "#fff5c2";
      ctx.beginPath(); ctx.ellipse(-4, 2 - bird.wing * 6, 8, 5, -0.3 - bird.wing * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Beak & eye
      ctx.fillStyle = "#f97316";
      ctx.beginPath(); ctx.moveTo(13, -3); ctx.lineTo(22, 1); ctx.lineTo(13, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#1f1b18";
      ctx.beginPath(); ctx.arc(7, -4, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ff85a2";
      ctx.beginPath(); ctx.arc(4, 3, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (phase === "ready") {
        ctx.fillStyle = "rgba(45,27,11,0.82)";
        ctx.fillRect(72, H * 0.64, W - 144, 56);
        ctx.fillStyle = "#ffe066";
        ctx.font = "bold 18px Tahoma, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("SunFlap!", W / 2, H * 0.64 + 24);
        ctx.fillStyle = "#ffffff";
        ctx.font = "12px Tahoma, sans-serif";
        ctx.fillText("Tap or press Space to flap", W / 2, H * 0.64 + 44);
      } else if (phase === "over") {
        ctx.fillStyle = "rgba(45,27,11,0.86)";
        ctx.fillRect(72, H * 0.36, W - 144, 108);
        ctx.fillStyle = "#ffe066";
        ctx.font = "bold 22px Tahoma, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Bonk!", W / 2, H * 0.36 + 34);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 14px Tahoma, sans-serif";
        ctx.fillText("Score: " + score + "  •  Best: " + best, W / 2, H * 0.36 + 62);
        ctx.font = "12px Tahoma, sans-serif";
        ctx.fillText("Tap or Space to fly again!", W / 2, H * 0.36 + 88);
      }
    }

    function loop(ts) {
      if (!lastTs) lastTs = ts;
      var dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      step(dt);
      draw();
      rafId = requestAnimationFrame(loop);
    }

    function onKey(e) {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        e.preventDefault();
        flap();
      }
    }
    canvas.addEventListener("pointerdown", function (e) { e.preventDefault(); flap(); });
    document.addEventListener("keydown", onKey);

    container.appendChild(el("div", { class: "arc-layout" }, [
      el("div", { class: "app-toolbar" }, [
        el("button", { type: "button", class: "ui-btn ui-btn-primary", text: "Restart", onClick: reset }),
        scoreLbl, bestLbl,
        el("span", { style: "margin-left:auto;font-size:11px;color:var(--text-muted);", text: "Tap / Space to Flap" })
      ]),
      el("div", { class: "arc-stage" }, canvas)
    ]));

    rafId = requestAnimationFrame(loop);
    return function () {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", onKey);
    };
  }

  /* =====================================================================
     GAME 2: SunnyHop (Sidescrolling Platformer + Game Boy Mobile Deck!)
     ===================================================================== */
  var LEVELS = [
    {
      name: "1. Sunny Meadow",
      skyTop: "#4aa3f0", skyBot: "#dcf3ff",
      width: 1500,
      platforms: [
        { x: 0, y: 230, w: 420, h: 50 },
        { x: 470, y: 205, w: 150, h: 24 },
        { x: 670, y: 230, w: 300, h: 50 },
        { x: 820, y: 165, w: 100, h: 18 },
        { x: 1020, y: 195, w: 130, h: 22 },
        { x: 1200, y: 230, w: 300, h: 50 }
      ],
      springs: [{ x: 355, y: 218 }],
      coins: [[170, 195], [220, 195], [520, 170], [560, 170], [855, 130], [885, 130], [1075, 160], [1260, 195], [1300, 195]],
      enemies: [{ x: 760, y: 212, minX: 685, maxX: 930, dir: 1 }],
      goalX: 1410, goalY: 230
    },
    {
      name: "2. Sky Bridges",
      skyTop: "#367be0", skyBot: "#fff0c2",
      width: 1600,
      platforms: [
        { x: 0, y: 230, w: 260, h: 50 },
        { x: 310, y: 195, w: 120, h: 20 },
        { x: 480, y: 160, w: 130, h: 20 },
        { x: 670, y: 195, w: 170, h: 22 },
        { x: 890, y: 155, w: 140, h: 20 },
        { x: 1080, y: 195, w: 180, h: 22 },
        { x: 1320, y: 230, w: 280, h: 50 }
      ],
      springs: [{ x: 695, y: 183 }, { x: 1120, y: 183 }],
      coins: [[345, 160], [385, 160], [525, 125], [565, 125], [935, 120], [975, 120], [1190, 160], [1380, 195]],
      enemies: [{ x: 720, y: 177, minX: 685, maxX: 815, dir: 1 }, { x: 1140, y: 177, minX: 1095, maxX: 1235, dir: -1 }],
      goalX: 1510, goalY: 230
    },
    {
      name: "3. Sunset Summit",
      skyTop: "#2c316e", skyBot: "#f5a65b",
      width: 1680,
      platforms: [
        { x: 0, y: 230, w: 240, h: 50 },
        { x: 290, y: 200, w: 110, h: 20 },
        { x: 450, y: 165, w: 110, h: 20 },
        { x: 610, y: 135, w: 140, h: 20 },
        { x: 810, y: 190, w: 170, h: 22 },
        { x: 1030, y: 150, w: 110, h: 20 },
        { x: 1190, y: 120, w: 110, h: 20 },
        { x: 1360, y: 230, w: 320, h: 50 }
      ],
      springs: [{ x: 860, y: 178 }],
      coins: [[330, 165], [490, 130], [660, 100], [695, 100], [1070, 115], [1230, 85], [1420, 195], [1460, 195]],
      enemies: [{ x: 640, y: 117, minX: 620, maxX: 725, dir: 1 }, { x: 840, y: 172, minX: 820, maxX: 955, dir: -1 }, { x: 1430, y: 212, minX: 1375, maxX: 1540, dir: 1 }],
      goalX: 1590, goalY: 230
    }
  ];

  function renderSunnyHop(container) {
    var W = 480, H = 270;
    var canvas = el("canvas", { width: String(W), height: String(H), class: "arc-canvas gb-screen-canvas" });
    var ctx = canvas.getContext("2d");

    var levelIdx = 0;
    var showPadForce = false;
    var lives = 3;
    var coinsScore = 0;
    var banner = "";
    var bannerTimer = 0;
    var camX = 0;
    var rafId = null;
    var lastTs = 0;

    var input = { left: false, right: false, joyX: 0, jump: false, jumpPressed: false, dash: false };
    var p = { x: 40, y: 180, w: 22, h: 26, vx: 0, vy: 0, onGround: false, coyote: 0, facing: 1 };
    var levelCoins = [];
    var levelEnemies = [];
    var level = LEVELS[0];

    var lvlSel = el("select", {
      class: "ui-select",
      onChange: function () { levelIdx = Number(lvlSel.value) || 0; loadLevel(levelIdx, true); }
    }, LEVELS.map(function (lv, i) {
      return el("option", { value: String(i), text: lv.name });
    }));
    var hudLbl = el("span", { class: "arc-pill", text: "♥ 3  •  ★ 0" });
    var btnPad = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#127918; Pad",
      title: "Show/hide Game Boy-style handheld controls",
      onClick: function () {
        showPadForce = !showPadForce;
        root.classList.toggle("show-pad", showPadForce);
        btnPad.classList.toggle("active", showPadForce);
      }
    });

    function loadLevel(idx, keepStats) {
      levelIdx = idx % LEVELS.length;
      lvlSel.value = String(levelIdx);
      level = LEVELS[levelIdx];
      if (!keepStats) { lives = 3; coinsScore = 0; }
      p = { x: 38, y: 170, w: 22, h: 26, vx: 0, vy: 0, onGround: false, coyote: 0, facing: 1 };
      camX = 0;
      levelCoins = level.coins.map(function (c) { return { x: c[0], y: c[1], got: false }; });
      levelEnemies = level.enemies.map(function (en) { return Object.assign({ alive: true }, en); });
      banner = level.name;
      bannerTimer = 1.4;
      updateHud();
    }

    function updateHud() {
      hudLbl.textContent = "♥ " + lives + "  •  ★ " + coinsScore;
    }

    function hurtPlayer() {
      lives--;
      if (window.Ultima.Sound) window.Ultima.Sound.error();
      if (lives <= 0) {
        banner = "Game Over! Resetting...";
        bannerTimer = 1.6;
        loadLevel(0, false);
      } else {
        banner = "Ouch! Try again";
        bannerTimer = 1.1;
        loadLevel(levelIdx, true);
      }
    }

    function step(dt) {
      if (bannerTimer > 0) bannerTimer -= dt;
      var move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (Math.abs(input.joyX) > 0.12) move = input.joyX;
      var maxSpeed = input.dash ? 225 : 155;
      p.vx = move * maxSpeed;
      if (move > 0.1) p.facing = 1;
      else if (move < -0.1) p.facing = -1;

      if (p.onGround) p.coyote = 0.11;
      else p.coyote = Math.max(0, p.coyote - dt);

      if (input.jumpPressed && p.coyote > 0) {
        p.vy = -345;
        p.onGround = false;
        p.coyote = 0;
        if (window.Ultima.Sound) window.Ultima.Sound.click();
      }
      input.jumpPressed = false;
      if (!input.jump && p.vy < -120) p.vy += 650 * dt; // variable jump cut

      p.vy = Math.min(540, p.vy + 900 * dt);

      // Horizontal move + collide
      p.x = Math.max(0, Math.min(level.width - p.w, p.x + p.vx * dt));
      level.platforms.forEach(function (pl) {
        if (p.x + p.w > pl.x && p.x < pl.x + pl.w && p.y + p.h > pl.y + 3 && p.y < pl.y + pl.h) {
          if (p.vx > 0) p.x = pl.x - p.w;
          else if (p.vx < 0) p.x = pl.x + pl.w;
        }
      });

      // Vertical move + collide
      var prevBottom = p.y + p.h;
      p.y += p.vy * dt;
      p.onGround = false;
      level.platforms.forEach(function (pl) {
        if (p.x + p.w > pl.x + 2 && p.x < pl.x + pl.w - 2 && p.y + p.h > pl.y && p.y < pl.y + pl.h) {
          if (p.vy >= 0 && prevBottom <= pl.y + 12) {
            p.y = pl.y - p.h;
            p.vy = 0;
            p.onGround = true;
          } else if (p.vy < 0 && p.y > pl.y) {
            p.y = pl.y + pl.h;
            p.vy = 0;
          }
        }
      });

      // Bouncy Mushrooms
      (level.springs || []).forEach(function (sp) {
        if (p.vy > 0 && p.x + p.w > sp.x && p.x < sp.x + 26 && p.y + p.h >= sp.y && p.y + p.h <= sp.y + 18) {
          p.vy = -465;
          p.onGround = false;
          if (window.Ultima.Sound) window.Ultima.Sound.save();
        }
      });

      // Coins
      levelCoins.forEach(function (c) {
        if (!c.got && Math.hypot(c.x - (p.x + p.w / 2), c.y - (p.y + p.h / 2)) < 20) {
          c.got = true;
          coinsScore++;
          updateHud();
          if (window.Ultima.Sound) window.Ultima.Sound.click();
        }
      });

      // Enemies (stomp from above!)
      levelEnemies.forEach(function (en) {
        if (!en.alive) return;
        en.x += en.dir * 52 * dt;
        if (en.x < en.minX) { en.x = en.minX; en.dir = 1; }
        if (en.x > en.maxX) { en.x = en.maxX; en.dir = -1; }
        if (p.x + p.w > en.x && p.x < en.x + 22 && p.y + p.h > en.y && p.y < en.y + 18) {
          if (p.vy > 0 && p.y + p.h - p.vy * dt <= en.y + 8) {
            en.alive = false;
            p.vy = -260;
            coinsScore += 3;
            updateHud();
            if (window.Ultima.Sound) window.Ultima.Sound.save();
          } else {
            hurtPlayer();
          }
        }
      });

      // Pit fall
      if (p.y > H + 40) hurtPlayer();

      // Goal Sunflower Flag!
      if (Math.abs((p.x + p.w / 2) - level.goalX) < 26 && Math.abs((p.y + p.h) - level.goalY) < 62) {
        if (window.Ultima.Sound) window.Ultima.Sound.save();
        if (levelIdx + 1 < LEVELS.length) {
          loadLevel(levelIdx + 1, true);
        } else {
          banner = "You Win! ★ " + coinsScore + " Coins!";
          bannerTimer = 2.4;
          loadLevel(0, false);
        }
      }

      camX = Math.max(0, Math.min(level.width - W, p.x - W * 0.38));
    }

    function draw() {
      var bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, level.skyTop);
      bg.addColorStop(1, level.skyBot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Parallax hills
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      for (var hx = 0; hx < level.width; hx += 220) {
        var px = hx - camX * 0.3;
        ctx.beginPath(); ctx.arc(px, H + 10, 120, Math.PI, 0); ctx.fill();
      }

      ctx.save();
      ctx.translate(-Math.round(camX), 0);

      // Platforms
      level.platforms.forEach(function (pl) {
        ctx.fillStyle = "#8a5a32";
        ctx.fillRect(pl.x, pl.y + 8, pl.w, pl.h - 8);
        ctx.fillStyle = "#4fa83b";
        ctx.fillRect(pl.x, pl.y, pl.w, 10);
        ctx.strokeStyle = "#2d1b0b";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pl.x, pl.y, pl.w, pl.h);
      });

      // Bouncy Mushrooms
      (level.springs || []).forEach(function (sp) {
        ctx.fillStyle = "#fff5dc"; ctx.fillRect(sp.x + 8, sp.y + 6, 10, 8);
        ctx.fillStyle = "#e03e36";
        ctx.beginPath(); ctx.ellipse(sp.x + 13, sp.y + 6, 14, 7, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(sp.x + 8, sp.y + 3, 2, 0, Math.PI * 2); ctx.arc(sp.x + 17, sp.y + 2, 2, 0, Math.PI * 2); ctx.fill();
      });

      // Coins
      var spin = Math.abs(Math.cos(Date.now() * 0.005));
      levelCoins.forEach(function (c) {
        if (c.got) return;
        ctx.fillStyle = "#ffe066";
        ctx.strokeStyle = "#8a5612";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(c.x, c.y, Math.max(3, 8 * spin), 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });

      // Enemies (Grumpy Beetles)
      levelEnemies.forEach(function (en) {
        if (!en.alive) return;
        ctx.fillStyle = "#6e3f8f";
        ctx.strokeStyle = "#241333";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(en.x + 11, en.y + 11, 11, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#ffe066";
        ctx.fillRect(en.x + (en.dir > 0 ? 14 : 4), en.y + 7, 3, 3);
      });

      // Goal Sunflower Flag
      ctx.fillStyle = "#3c8026";
      ctx.fillRect(level.goalX - 3, level.goalY - 58, 6, 58);
      ctx.fillStyle = "#f7c948";
      ctx.strokeStyle = "#5c3818";
      ctx.lineWidth = 1.5;
      for (var i = 0; i < 8; i++) {
        var a = (i / 8) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(level.goalX + Math.cos(a) * 11, level.goalY - 58 + Math.sin(a) * 11, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = "#5c3818";
      ctx.beginPath(); ctx.arc(level.goalX, level.goalY - 58, 7, 0, Math.PI * 2); ctx.fill();

      // Player (Sunny Sprout Hero!)
      ctx.save();
      ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
      ctx.scale(p.facing, 1);
      ctx.fillStyle = "#ffe066";
      ctx.strokeStyle = "#3c220c";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-10, -10, 20, 20, 6); ctx.fill(); ctx.stroke();
      // Cute green sprout leaf on head
      ctx.fillStyle = "#4fa83b";
      ctx.beginPath(); ctx.ellipse(4, -14, 6, 3, -0.5, 0, Math.PI * 2); ctx.fill();
      // Eyes
      ctx.fillStyle = "#1f1b18";
      ctx.fillRect(2, -4, 3, 4);
      ctx.fillRect(-5, -4, 3, 4);
      // Feet
      ctx.fillStyle = "#8a5612";
      ctx.fillRect(-8, 10, 6, 4);
      ctx.fillRect(2, 10, 6, 4);
      ctx.restore();

      ctx.restore();

      if (bannerTimer > 0) {
        ctx.fillStyle = "rgba(30, 24, 18, 0.72)";
        ctx.fillRect(W / 2 - 115, 16, 230, 30);
        ctx.fillStyle = "#ffe066";
        ctx.font = "bold 14px Tahoma, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(banner, W / 2, 36);
      }
    }

    function loop(ts) {
      if (!lastTs) lastTs = ts;
      var dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      step(dt);
      draw();
      rafId = requestAnimationFrame(loop);
    }

    function onKeyDown(e) {
      if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = true;
      if (e.code === "ArrowRight" || e.code === "KeyD") input.right = true;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyX") input.dash = true;
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW" || e.code === "KeyZ") {
        e.preventDefault();
        if (!input.jump) input.jumpPressed = true;
        input.jump = true;
      }
    }
    function onKeyUp(e) {
      if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = false;
      if (e.code === "ArrowRight" || e.code === "KeyD") input.right = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyX") input.dash = false;
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW" || e.code === "KeyZ") input.jump = false;
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);

    // ---- Game Boy-Style Bottom Controller Deck (Virtual Circle Joystick + A/B) ----
    var joyKnob = el("div", { class: "gb-joy-knob" });
    var joyBase = el("div", { class: "gb-joy-base" }, joyKnob);
    var joyPointerId = null;

    function updateJoystick(clientX, clientY) {
      var r = joyBase.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var maxR = r.width * 0.34;
      var dx = clientX - cx;
      var dy = clientY - cy;
      var dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
      joyKnob.style.transform = "translate(" + dx + "px, " + dy + "px)";
      input.joyX = dx / Math.max(1, maxR);
    }

    joyBase.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      joyPointerId = e.pointerId;
      try { joyBase.setPointerCapture(e.pointerId); } catch (err) {}
      updateJoystick(e.clientX, e.clientY);
    });
    joyBase.addEventListener("pointermove", function (e) {
      if (joyPointerId !== e.pointerId) return;
      updateJoystick(e.clientX, e.clientY);
    });
    function releaseJoy() {
      joyPointerId = null;
      input.joyX = 0;
      joyKnob.style.transform = "translate(0px, 0px)";
    }
    joyBase.addEventListener("pointerup", releaseJoy);
    joyBase.addEventListener("pointercancel", releaseJoy);

    var btnB = el("button", { type: "button", class: "gb-btn gb-btn-b", text: "B" });
    btnB.addEventListener("pointerdown", function (e) { e.preventDefault(); input.dash = true; btnB.classList.add("is-down"); });
    function relB() { input.dash = false; btnB.classList.remove("is-down"); }
    btnB.addEventListener("pointerup", relB);
    btnB.addEventListener("pointercancel", relB);

    var btnA = el("button", { type: "button", class: "gb-btn gb-btn-a", text: "A" });
    btnA.addEventListener("pointerdown", function (e) { e.preventDefault(); input.jumpPressed = true; input.jump = true; btnA.classList.add("is-down"); });
    function relA() { input.jump = false; btnA.classList.remove("is-down"); }
    btnA.addEventListener("pointerup", relA);
    btnA.addEventListener("pointercancel", relA);

    var deck = el("div", { class: "gb-deck" }, [
      el("div", { class: "gb-joy-wrap" }, [joyBase, el("span", { class: "gb-lbl", text: "MOVE" })]),
      el("div", { class: "gb-brand", text: "SUNBOY" }),
      el("div", { class: "gb-ab-wrap" }, [
        el("div", { class: "gb-ab-pair" }, [btnB, btnA]),
        el("span", { class: "gb-lbl", text: "B: DASH   A: JUMP" })
      ])
    ]);

    var root = el("div", { class: "arc-layout gb-shell" }, [
      el("div", { class: "app-toolbar" }, [
        lvlSel,
        el("button", { type: "button", class: "ui-btn", text: "Restart", onClick: function () { loadLevel(levelIdx, false); } }),
        hudLbl,
        btnPad
      ]),
      el("div", { class: "arc-stage gb-top-stage" }, canvas),
      deck
    ]);

    container.appendChild(root);
    loadLevel(0, false);
    rafId = requestAnimationFrame(loop);

    return function () {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
    };
  }

  window.Ultima.Arcade = {
    renderSunFlap: renderSunFlap,
    renderSunnyHop: renderSunnyHop
  };
})();
