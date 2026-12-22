/* =========================================================================
   UltimaOS Classic Games
   1. SunSweeper (Minesweeper - safe first click, Flag Mode, 3 difficulties)
   2. SunSolitaire (Klondike Solitaire - click/double-click, Undo, Auto)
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

  function pad3(n) {
    var s = String(Math.max(-99, Math.min(999, n)));
    if (n < 0) return "-" + String(Math.abs(n)).padStart(2, "0");
    return s.padStart(3, "0");
  }

  /* =====================================================================
     GAME 1: SunSweeper (Minesweeper)
     ===================================================================== */
  function renderMinesweeper(container) {
    var DIFFS = {
      mini: { label: "Mini (7×7)", rows: 7, cols: 7, mines: 7 },
      beginner: { label: "Beginner (9×9)", rows: 9, cols: 9, mines: 10 },
      intermediate: { label: "Intermediate (16×16)", rows: 16, cols: 16, mines: 40 }
    };

    var diffKey = "beginner";
    var rows = 9, cols = 9, totalMines = 10;
    var cells = [];
    var generated = false;
    var gameOver = false;
    var won = false;
    var flagMode = false;
    var seconds = 0;
    var timerId = null;

    var minesLed = el("span", { class: "ms-led", text: "010" });
    var timerLed = el("span", { class: "ms-led", text: "000" });
    var faceBtn = el("button", {
      type: "button",
      class: "ms-face-btn",
      html: "&#128578;",
      title: "New Game",
      onClick: function () { resetGame(); window.Ultima.Sound.click(); }
    });
    var diffSelect = el("select", {
      class: "ui-select",
      onChange: function () {
        diffKey = diffSelect.value;
        resetGame();
      }
    }, Object.keys(DIFFS).map(function (k) {
      return el("option", { value: k, text: DIFFS[k].label, selected: k === diffKey ? "selected" : null });
    }));
    var flagToggle = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128681; Flag Mode",
      title: "Toggle tap-to-flag for touchscreens",
      onClick: function () {
        flagMode = !flagMode;
        flagToggle.classList.toggle("active", flagMode);
        window.Ultima.Sound.click();
      }
    });

    var boardEl = el("div", { class: "ms-board" });
    var statusEl = el("span", { text: "Left-click reveal • Right-click (or Flag Mode) flag" });

    function stopTimer() {
      if (timerId) { clearInterval(timerId); timerId = null; }
    }

    function startTimer() {
      stopTimer();
      timerId = setInterval(function () {
        seconds++;
        timerLed.textContent = pad3(seconds);
      }, 1000);
    }

    function idxOf(r, c) { return r * cols + c; }

    function neighbors(r, c) {
      var out = [];
      for (var dr = -1; dr <= 1; dr++) {
        for (var dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          var nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) out.push([nr, nc]);
        }
      }
      return out;
    }

    function placeMines(safeR, safeC) {
      var excluded = {};
      excluded[idxOf(safeR, safeC)] = true;
      neighbors(safeR, safeC).forEach(function (n) { excluded[idxOf(n[0], n[1])] = true; });
      var pool = [];
      for (var i = 0; i < rows * cols; i++) {
        if (!excluded[i]) pool.push(i);
      }
      for (var m = 0; m < totalMines && pool.length > 0; m++) {
        var pick = Math.floor(Math.random() * pool.length);
        var cellIdx = pool.splice(pick, 1)[0];
        cells[cellIdx].mine = true;
      }
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var cell = cells[idxOf(r, c)];
          if (cell.mine) continue;
          var count = 0;
          neighbors(r, c).forEach(function (n) {
            if (cells[idxOf(n[0], n[1])].mine) count++;
          });
          cell.count = count;
        }
      }
      generated = true;
      startTimer();
    }

    function revealCell(r, c) {
      if (gameOver || won) return;
      var cell = cells[idxOf(r, c)];
      if (cell.revealed || cell.flagged) return;
      if (!generated) placeMines(r, c);

      if (cell.mine) {
        cell.revealed = true;
        cell.exploded = true;
        gameOver = true;
        stopTimer();
        cells.forEach(function (x) { if (x.mine) x.revealed = true; });
        faceBtn.innerHTML = "&#128565;";
        statusEl.textContent = "Boom! Click the face to try again.";
        window.Ultima.Sound.error();
        renderBoard();
        return;
      }

      var stack = [[r, c]];
      while (stack.length > 0) {
        var cur = stack.pop();
        var cc = cells[idxOf(cur[0], cur[1])];
        if (cc.revealed || cc.flagged) continue;
        cc.revealed = true;
        if (cc.count === 0) {
          neighbors(cur[0], cur[1]).forEach(function (n) {
            var nc = cells[idxOf(n[0], n[1])];
            if (!nc.revealed && !nc.flagged && !nc.mine) stack.push(n);
          });
        }
      }
      window.Ultima.Sound.click();
      checkWin();
      renderBoard();
    }

    function toggleFlag(r, c) {
      if (gameOver || won) return;
      var cell = cells[idxOf(r, c)];
      if (cell.revealed) return;
      cell.flagged = !cell.flagged;
      window.Ultima.Sound.click();
      updateLed();
      renderBoard();
    }

    function checkWin() {
      var safeLeft = cells.some(function (x) { return !x.mine && !x.revealed; });
      if (!safeLeft) {
        won = true;
        stopTimer();
        cells.forEach(function (x) { if (x.mine) x.flagged = true; });
        faceBtn.innerHTML = "&#128526;";
        statusEl.textContent = "Cleared in " + seconds + "s! You win!";
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("SunSweeper cleared in " + seconds + "s!");
        updateLed();
      }
    }

    function updateLed() {
      var flags = cells.filter(function (x) { return x.flagged; }).length;
      minesLed.textContent = pad3(totalMines - flags);
    }

    function renderBoard() {
      boardEl.innerHTML = "";
      boardEl.style.gridTemplateColumns = "repeat(" + cols + ", 26px)";
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          (function (rr, cc) {
            var cell = cells[idxOf(rr, cc)];
            var cls = "ms-cell";
            var content = "";
            if (cell.revealed) {
              cls += " revealed";
              if (cell.mine) {
                cls += cell.exploded ? " exploded" : "";
                content = "&#128163;";
              } else if (cell.count > 0) {
                cls += " n" + cell.count;
                content = String(cell.count);
              }
            } else if (cell.flagged) {
              content = "&#128681;";
            }
            var btn = el("button", {
              type: "button",
              class: cls,
              html: content,
              onClick: function () {
                if (flagMode) toggleFlag(rr, cc);
                else revealCell(rr, cc);
              },
              onContextMenu: function (e) {
                e.preventDefault();
                toggleFlag(rr, cc);
              }
            });
            boardEl.appendChild(btn);
          })(r, c);
        }
      }
    }

    function resetGame() {
      stopTimer();
      var d = DIFFS[diffKey];
      rows = d.rows; cols = d.cols; totalMines = d.mines;
      generated = false; gameOver = false; won = false; seconds = 0;
      cells = [];
      for (var i = 0; i < rows * cols; i++) {
        cells.push({ mine: false, revealed: false, flagged: false, exploded: false, count: 0 });
      }
      faceBtn.innerHTML = "&#128578;";
      timerLed.textContent = "000";
      statusEl.textContent = "Left-click reveal • Right-click (or Flag Mode) flag";
      updateLed();
      renderBoard();
    }

    container.appendChild(el("div", { class: "ms-layout" }, [
      el("div", { class: "app-toolbar" }, [diffSelect, flagToggle]),
      el("div", { class: "ms-hud" }, [minesLed, faceBtn, timerLed]),
      el("div", { class: "ms-board-wrap" }, [boardEl]),
      el("div", { class: "app-statusbar" }, [statusEl, el("span", { text: "SunSweeper" })])
    ]));

    resetGame();
    return stopTimer;
  }

  /* =====================================================================
     GAME 2: SunSolitaire (Klondike)
     ===================================================================== */
  function renderSolitaire(container) {
    var SUITS = [
      { id: "s", symbol: "♠", red: false },
      { id: "h", symbol: "♥", red: true },
      { id: "c", symbol: "♣", red: false },
      { id: "d", symbol: "♦", red: true }
    ];
    var RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

    var stock = [];
    var waste = [];
    var foundations = [[], [], [], []];
    var tableau = [[], [], [], [], [], [], []];
    var undoStack = [];
    var selection = null; // { zone: "waste"|"tab", col, idx }
    var moves = 0;
    var seconds = 0;
    var timerId = null;
    var won = false;
    var lastCardTap = null;
    var lastCardTapTime = 0;

    var movesLbl = el("span", { class: "sol-stat", text: "Moves: 0" });
    var timeLbl = el("span", { class: "sol-stat", text: "Time: 0s" });
    var tableEl = el("div", { class: "sol-table" });

    function cloneState() {
      function clonePile(p) {
        return p.map(function (c) { return { suit: c.suit, rank: c.rank, faceUp: c.faceUp }; });
      }
      return {
        stock: clonePile(stock),
        waste: clonePile(waste),
        foundations: foundations.map(clonePile),
        tableau: tableau.map(clonePile),
        moves: moves
      };
    }

    function pushUndo() {
      undoStack.push(cloneState());
      if (undoStack.length > 60) undoStack.shift();
    }

    function suitMeta(id) {
      return SUITS.find(function (s) { return s.id === id; });
    }

    function isRed(card) { return suitMeta(card.suit).red; }

    function canPlaceOnTableau(card, destCol) {
      if (!destCol.length) return card.rank === 13;
      var top = destCol[destCol.length - 1];
      return top.faceUp && isRed(card) !== isRed(top) && card.rank === top.rank - 1;
    }

    function canPlaceOnFoundation(card, fIdx) {
      var pile = foundations[fIdx];
      var expectedSuit = SUITS[fIdx].id;
      if (card.suit !== expectedSuit) return false;
      if (!pile.length) return card.rank === 1;
      return card.rank === pile[pile.length - 1].rank + 1;
    }

    function flipExposed() {
      tableau.forEach(function (col) {
        if (col.length && !col[col.length - 1].faceUp) {
          col[col.length - 1].faceUp = true;
        }
      });
    }

    function checkWin() {
      var total = foundations.reduce(function (acc, p) { return acc + p.length; }, 0);
      if (total === 52 && !won) {
        won = true;
        stopTimer();
        window.Ultima.Sound.bootChime();
        window.Ultima.OS.toast("SunSolitaire WON in " + moves + " moves!");
      }
    }

    function getSelectedCards() {
      if (!selection) return [];
      if (selection.zone === "waste") {
        return waste.length ? [waste[waste.length - 1]] : [];
      }
      if (selection.zone === "tab") {
        return tableau[selection.col].slice(selection.idx);
      }
      return [];
    }

    function removeSelected() {
      if (selection.zone === "waste") waste.pop();
      else if (selection.zone === "tab") tableau[selection.col].splice(selection.idx);
      selection = null;
      flipExposed();
    }

    function tryMoveToFoundation(zone, col) {
      var card = zone === "waste" ? waste[waste.length - 1] : tableau[col][tableau[col].length - 1];
      if (!card || !card.faceUp) return false;
      var fIdx = SUITS.findIndex(function (s) { return s.id === card.suit; });
      if (fIdx === -1 || !canPlaceOnFoundation(card, fIdx)) return false;
      pushUndo();
      if (zone === "waste") waste.pop();
      else tableau[col].pop();
      foundations[fIdx].push(card);
      selection = null;
      moves++;
      flipExposed();
      window.Ultima.Sound.save();
      checkWin();
      render();
      return true;
    }

    function autoFoundation() {
      var movedAny = false;
      var keepGoing = true;
      while (keepGoing) {
        keepGoing = false;
        if (waste.length) {
          var wc = waste[waste.length - 1];
          var wf = SUITS.findIndex(function (s) { return s.id === wc.suit; });
          if (wf !== -1 && canPlaceOnFoundation(wc, wf)) {
            if (!movedAny) pushUndo();
            foundations[wf].push(waste.pop());
            moves++;
            movedAny = true;
            keepGoing = true;
            continue;
          }
        }
        for (var c = 0; c < 7; c++) {
          var col = tableau[c];
          if (!col.length) continue;
          var tc = col[col.length - 1];
          if (!tc.faceUp) continue;
          var tf = SUITS.findIndex(function (s) { return s.id === tc.suit; });
          if (tf !== -1 && canPlaceOnFoundation(tc, tf)) {
            if (!movedAny) pushUndo();
            foundations[tf].push(col.pop());
            moves++;
            movedAny = true;
            keepGoing = true;
            flipExposed();
            break;
          }
        }
      }
      if (movedAny) {
        selection = null;
        window.Ultima.Sound.save();
        checkWin();
        render();
      } else {
        window.Ultima.Sound.click();
      }
    }

    function stopTimer() {
      if (timerId) { clearInterval(timerId); timerId = null; }
    }

    function startTimer() {
      stopTimer();
      timerId = setInterval(function () {
        seconds++;
        timeLbl.textContent = "Time: " + seconds + "s";
      }, 1000);
    }

    function newGame() {
      var deck = [];
      SUITS.forEach(function (s) {
        for (var r = 1; r <= 13; r++) deck.push({ suit: s.id, rank: r, faceUp: false });
      });
      for (var i = deck.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
      }
      foundations = [[], [], [], []];
      tableau = [[], [], [], [], [], [], []];
      waste = [];
      for (var col = 0; col < 7; col++) {
        for (var row = 0; row <= col; row++) {
          var card = deck.pop();
          card.faceUp = row === col;
          tableau[col].push(card);
        }
      }
      stock = deck;
      undoStack = [];
      selection = null;
      moves = 0;
      seconds = 0;
      won = false;
      timeLbl.textContent = "Time: 0s";
      startTimer();
      render();
    }

    function makeCardEl(card, isSelected, extraAttrs) {
      if (!card.faceUp) {
        return el("div", Object.assign({ class: "sol-card is-back" }, extraAttrs || {}), [
          el("span", { class: "sol-back-star", html: "&#10022;" })
        ]);
      }
      var sm = suitMeta(card.suit);
      return el("div", Object.assign({
        class: "sol-card" + (sm.red ? " is-red" : "") + (isSelected ? " is-selected" : "")
      }, extraAttrs || {}), [
        el("div", { class: "sol-card-corner", text: RANKS[card.rank] + sm.symbol }),
        el("div", { class: "sol-card-center", text: sm.symbol })
      ]);
    }

    function render() {
      movesLbl.textContent = "Moves: " + moves;
      tableEl.innerHTML = "";

      // Top row: Stock, Waste, spacer, 4 Foundations
      var topRow = el("div", { class: "sol-top-row" });

      var stockSlot = el("div", {
        class: "sol-slot",
        title: "Click to draw a card",
        onClick: function () {
          selection = null;
          pushUndo();
          if (stock.length) {
            var drawn = stock.pop();
            drawn.faceUp = true;
            waste.push(drawn);
            moves++;
            window.Ultima.Sound.click();
          } else if (waste.length) {
            while (waste.length) {
              var back = waste.pop();
              back.faceUp = false;
              stock.push(back);
            }
            moves++;
            window.Ultima.Sound.click();
          } else {
            undoStack.pop();
          }
          render();
        }
      }, stock.length ? makeCardEl({ faceUp: false }, false) : el("span", { class: "sol-slot-glyph", html: "&#8635;" }));

      var wasteSlot = el("div", { class: "sol-slot" });
      if (waste.length) {
        var wc = waste[waste.length - 1];
        var wSel = selection && selection.zone === "waste";
        wasteSlot.appendChild(makeCardEl(wc, wSel, {
          onClick: function (e) {
            e.stopPropagation();
            var now = Date.now();
            if (lastCardTap === "waste" && now - lastCardTapTime < 420) {
              lastCardTap = null;
              lastCardTapTime = 0;
              if (tryMoveToFoundation("waste", 0)) return;
            }
            lastCardTap = "waste";
            lastCardTapTime = now;
            selection = wSel ? null : { zone: "waste" };
            window.Ultima.Sound.click();
            render();
          }
        }));
      }

      topRow.appendChild(stockSlot);
      topRow.appendChild(wasteSlot);
      topRow.appendChild(el("div", { class: "sol-spacer" }));

      foundations.forEach(function (pile, fi) {
        var fSlot = el("div", {
          class: "sol-slot sol-foundation",
          title: SUITS[fi].symbol + " Foundation",
          onClick: function (e) {
            e.stopPropagation();
            if (!selection) return;
            var sel = getSelectedCards();
            if (sel.length === 1 && canPlaceOnFoundation(sel[0], fi)) {
              pushUndo();
              foundations[fi].push(sel[0]);
              removeSelected();
              moves++;
              window.Ultima.Sound.save();
              checkWin();
              render();
            } else {
              selection = null;
              render();
            }
          }
        });
        if (pile.length) {
          fSlot.appendChild(makeCardEl(pile[pile.length - 1], false));
        } else {
          fSlot.appendChild(el("span", { class: "sol-slot-glyph" + (SUITS[fi].red ? " is-red" : ""), text: SUITS[fi].symbol }));
        }
        topRow.appendChild(fSlot);
      });

      // Tableau row (7 columns)
      var tabRow = el("div", { class: "sol-tab-row" });
      tableau.forEach(function (col, ci) {
        var colEl = el("div", {
          class: "sol-col",
          onClick: function (e) {
            e.stopPropagation();
            if (!selection || col.length > 0) return;
            var sel = getSelectedCards();
            if (sel.length && canPlaceOnTableau(sel[0], col)) {
              pushUndo();
              col.push.apply(col, sel);
              removeSelected();
              moves++;
              window.Ultima.Sound.click();
              render();
            } else {
              selection = null;
              render();
            }
          }
        });

        var yOff = 0;
        col.forEach(function (card, idx) {
          var isSel = selection && selection.zone === "tab" && selection.col === ci && idx >= selection.idx;
          var cardEl = makeCardEl(card, isSel, {
            style: "position:absolute;left:0;top:" + yOff + "px;z-index:" + (idx + 1) + ";",
            onClick: function (e) {
              e.stopPropagation();
              if (!card.faceUp) return;
              var tapKey = "tab_" + ci + "_" + idx;
              var now = Date.now();
              if (idx === col.length - 1 && lastCardTap === tapKey && now - lastCardTapTime < 420) {
                lastCardTap = null;
                lastCardTapTime = 0;
                if (tryMoveToFoundation("tab", ci)) return;
              }
              lastCardTap = tapKey;
              lastCardTapTime = now;
              if (selection) {
                if (selection.zone === "tab" && selection.col === ci && selection.idx === idx) {
                  selection = null;
                  render();
                  return;
                }
                var sel = getSelectedCards();
                if (idx === col.length - 1 && sel.length && canPlaceOnTableau(sel[0], col)) {
                  pushUndo();
                  col.push.apply(col, sel);
                  removeSelected();
                  moves++;
                  window.Ultima.Sound.click();
                  render();
                  return;
                }
              }
              selection = { zone: "tab", col: ci, idx: idx };
              window.Ultima.Sound.click();
              render();
            }
          });
          colEl.appendChild(cardEl);
          yOff += card.faceUp ? 24 : 11;
        });

        colEl.style.minHeight = Math.max(110, yOff + 86) + "px";
        tabRow.appendChild(colEl);
      });

      if (won) {
        tableEl.appendChild(el("div", { class: "sol-win-banner", html: "&#127881; You Won in " + moves + " moves (" + seconds + "s)! &#127881;" }));
      }
      tableEl.appendChild(topRow);
      tableEl.appendChild(tabRow);
    }

    tableEl.addEventListener("click", function () {
      if (selection) { selection = null; render(); }
    });

    container.appendChild(el("div", { class: "sol-layout" }, [
      el("div", { class: "app-toolbar" }, [
        el("button", { type: "button", class: "ui-btn ui-btn-primary", text: "New Game", onClick: function () { newGame(); window.Ultima.Sound.click(); } }),
        el("button", {
          type: "button",
          class: "ui-btn",
          text: "Undo",
          onClick: function () {
            var prev = undoStack.pop();
            if (!prev) return;
            stock = prev.stock;
            waste = prev.waste;
            foundations = prev.foundations;
            tableau = prev.tableau;
            moves = prev.moves;
            selection = null;
            window.Ultima.Sound.click();
            render();
          }
        }),
        el("button", { type: "button", class: "ui-btn", html: "&#10024; Auto", title: "Move safe top cards to Foundation", onClick: autoFoundation }),
        movesLbl,
        timeLbl
      ]),
      tableEl,
      el("div", { class: "app-statusbar" }, [
        el("span", { text: "Click to select & move • Double-click top card to send to Foundation" }),
        el("span", { text: "SunSolitaire" })
      ])
    ]));

    newGame();
    return stopTimer;
  }

  window.Ultima.Games = {
    renderMinesweeper: renderMinesweeper,
    renderSolitaire: renderSolitaire
  };
})();
