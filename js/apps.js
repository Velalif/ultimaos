/* =========================================================================
   UltimaOS v2 Built-In Apps
   1. SunExplorer (File Manager + Drive Sync)
   2. SunNotes (File Dropdown Menu + Save As + Drive Async)
   3. SunPaint (Hard Pixel Mode + 4-Frame Flipnote + Real GIF89a Export!)
   4. SunView (Photo Viewer + Drive Lazy Download)
   5. BoomBox (Media Player + Drive Audio Support)
   6. Settings & Boot Lab (Google Drive Path B Wizard + Themes + Boot Lab)
   ========================================================================= */
(function () {
  window.Ultima = window.Ultima || {};

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") node.className = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k.indexOf("on") === 0 && typeof attrs[k] === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else {
          node.setAttribute(k, attrs[k]);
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

  function folderGlyph(name) {
    var map = {
      "Desktop": "&#128421;",
      "Documents": "&#128196;",
      "Pictures": "&#128444;",
      "Music": "&#127925;",
      "Projects": "&#128736;",
      "Recycle Bin": "&#128465;"
    };
    return map[name] || "&#128193;";
  }

  function fileGlyph(type) {
    if (type === "image") return "&#128444;";
    if (type === "synth" || type === "audio") return "&#127925;";
    if (type === "video") return "&#127910;";
    return "&#128196;";
  }

  var ICONS = {
    explorer:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M5 12c0-2 1.6-3.5 3.5-3.5h11l4 4.5H39.5c2 0 3.5 1.6 3.5 3.5V37c0 2-1.6 3.5-3.5 3.5H8.5C6.6 40.5 5 39 5 37V12z" fill="#f7c948" stroke="#5c3818" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M5 18h38v19c0 2-1.6 3.5-3.5 3.5H8.5C6.6 40.5 5 39 5 37V18z" fill="#ffe17d" stroke="#5c3818" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<circle cx="24" cy="29" r="5" fill="#5c3818"/><circle cx="24" cy="29" r="2" fill="#ffe17d"/>' +
      '</svg>',
    notes:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="9" y="6" width="30" height="36" rx="4" fill="#fffdf2" stroke="#5c3818" stroke-width="2.6"/>' +
      '<rect x="9" y="6" width="30" height="8" rx="3" fill="#4b94eb" stroke="#1e5799" stroke-width="2"/>' +
      '<line x1="15" y1="21" x2="33" y2="21" stroke="#b5a888" stroke-width="2.4" stroke-linecap="round"/>' +
      '<line x1="15" y1="27" x2="33" y2="27" stroke="#b5a888" stroke-width="2.4" stroke-linecap="round"/>' +
      '<line x1="15" y1="33" x2="26" y2="33" stroke="#f5b82e" stroke-width="2.6" stroke-linecap="round"/>' +
      '</svg>',
    paint:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M24 7C13 7 6 14.5 6 24c0 9 7.2 17 17.5 17 4.2 0 6.5-2.2 6.5-4.8 0-2.6-2-3.7-2-6 0-2.2 1.8-3.8 4.4-3.8H37c3.6 0 5.5-2.6 5.5-6C42.5 12.6 34.4 7 24 7z" fill="#fff4cf" stroke="#5c3818" stroke-width="2.6"/>' +
      '<circle cx="16" cy="19" r="3.4" fill="#e84a3c"/>' +
      '<circle cx="24" cy="14" r="3.4" fill="#f5b82e"/>' +
      '<circle cx="33" cy="17" r="3.4" fill="#4c9a42"/>' +
      '<circle cx="14" cy="28" r="3.4" fill="#3a8be8"/>' +
      '<circle cx="20" cy="34" r="2.6" fill="#5c3818"/>' +
      '</svg>',
    photos:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="9" width="36" height="30" rx="4" fill="#7ec4ff" stroke="#1e5799" stroke-width="2.6"/>' +
      '<circle cx="33" cy="18" r="4.5" fill="#ffe066" stroke="#c9880a" stroke-width="1.6"/>' +
      '<path d="M8 34l10-12 7 7 6-6 9 11v3H8v-3z" fill="#59ad38" stroke="#2d661a" stroke-width="2" stroke-linejoin="round"/>' +
      '</svg>',
    media:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="13" width="36" height="26" rx="5" fill="#33405c" stroke="#1b2233" stroke-width="2.6"/>' +
      '<circle cx="16" cy="27" r="7" fill="#1b2233" stroke="#f7c948" stroke-width="2.5"/>' +
      '<circle cx="32" cy="27" r="7" fill="#1b2233" stroke="#f7c948" stroke-width="2.5"/>' +
      '<circle cx="16" cy="27" r="2.2" fill="#f7c948"/>' +
      '<circle cx="32" cy="27" r="2.2" fill="#f7c948"/>' +
      '<rect x="15" y="8" width="18" height="6" rx="2" fill="none" stroke="#1b2233" stroke-width="3"/>' +
      '</svg>',
    voxdaw:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="5" y="10" width="38" height="28" rx="4" fill="#fffdf2" stroke="#5c3818" stroke-width="2.6"/>' +
      '<rect x="5" y="10" width="38" height="8" rx="3" fill="#f5b82e" stroke="#5c3818" stroke-width="2"/>' +
      '<line x1="14" y1="18" x2="14" y2="38" stroke="#c8bc9e" stroke-width="1.6"/>' +
      '<line x1="24" y1="18" x2="24" y2="38" stroke="#c8bc9e" stroke-width="1.6"/>' +
      '<line x1="34" y1="18" x2="34" y2="38" stroke="#c8bc9e" stroke-width="1.6"/>' +
      '<rect x="11" y="18" width="6" height="11" rx="1" fill="#2d1b0b"/>' +
      '<rect x="21" y="18" width="6" height="11" rx="1" fill="#2d1b0b"/>' +
      '<rect x="31" y="18" width="6" height="11" rx="1" fill="#2d1b0b"/>' +
      '<circle cx="15" cy="14" r="2" fill="#2d1b0b"/>' +
      '<circle cx="24" cy="14" r="2" fill="#4c9a42"/>' +
      '<circle cx="33" cy="14" r="2" fill="#4b94eb"/>' +
      '</svg>',
    minesweeper:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="6" y="6" width="36" height="36" rx="6" fill="#d9e0e8" stroke="#5c6b7a" stroke-width="2.6"/>' +
      '<circle cx="24" cy="24" r="10" fill="#2d1b0b"/>' +
      '<line x1="24" y1="10" x2="24" y2="38" stroke="#2d1b0b" stroke-width="3.2" stroke-linecap="round"/>' +
      '<line x1="10" y1="24" x2="38" y2="24" stroke="#2d1b0b" stroke-width="3.2" stroke-linecap="round"/>' +
      '<line x1="14" y1="14" x2="34" y2="34" stroke="#2d1b0b" stroke-width="2.8" stroke-linecap="round"/>' +
      '<line x1="34" y1="14" x2="14" y2="34" stroke="#2d1b0b" stroke-width="2.8" stroke-linecap="round"/>' +
      '<circle cx="20" cy="20" r="2.6" fill="#ffe066"/>' +
      '</svg>',
    solitaire:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="7" y="9" width="22" height="30" rx="3" fill="#fffdf2" stroke="#5c3818" stroke-width="2.2" transform="rotate(-10 18 24)"/>' +
      '<rect x="19" y="9" width="22" height="30" rx="3" fill="#ffffff" stroke="#5c3818" stroke-width="2.4" transform="rotate(8 30 24)"/>' +
      '<path d="M30 29c-5-4-7-7-7-10 0-2.5 2-4.2 4.2-4.2 1.4 0 2.4.7 2.8 1.6.4-.9 1.4-1.6 2.8-1.6 2.2 0 4.2 1.7 4.2 4.2 0 3-2 6-7 10z" fill="#d9382e"/>' +
      '</svg>',
    settings:
      '<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="24" cy="24" r="16" fill="#f7c948" stroke="#5c3818" stroke-width="2.6" stroke-dasharray="6 4"/>' +
      '<circle cx="24" cy="24" r="11" fill="#ffe484" stroke="#5c3818" stroke-width="2.4"/>' +
      '<circle cx="24" cy="24" r="5" fill="#5c3818"/>' +
      '</svg>'
  };

  function openFileInApp(file) {
    if (!file) return;
    if (/\.vox$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("voxdaw", { fileId: file.id });
    } else if (/\.sunpaint$/i.test(file.name || "")) {
      window.Ultima.OS.openApp("paint", { fileId: file.id });
    } else if (file.type === "text") {
      window.Ultima.OS.openApp("notes", { fileId: file.id });
    } else if (file.type === "image") {
      window.Ultima.OS.openApp("photos", { fileId: file.id });
    } else if (file.type === "synth" || file.type === "audio" || file.type === "video") {
      window.Ultima.OS.openApp("media", { fileId: file.id });
    }
  }

  /* =====================================================================
     APP 1: SunExplorer
     ===================================================================== */
  function renderExplorer(container, args) {
    var currentFolder = (args && args.folder) || "Documents";
    var selectedId = null;
    var thumbRequested = {};

    var sidebar = el("div", { class: "explorer-sidebar" });
    var grid = el("div", { class: "explorer-grid" });
    var main = el("div", { class: "explorer-main" }, grid);
    var statusLeft = el("span");
    var statusRight = el("span");

    var fileInput = el("input", {
      type: "file",
      style: "display:none",
      multiple: "multiple",
      onChange: function (e) {
        var list = Array.prototype.slice.call(e.target.files || []);
        list.forEach(function (bf) {
          var dest = currentFolder === "Recycle Bin" ? "Documents" : currentFolder;
          window.Ultima.FS.importBrowserFile(dest, bf, function (saved) {
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Saved " + saved.name + " to " + saved.folder + "/");
          });
        });
        fileInput.value = "";
      }
    });

    var btnSync = el("button", {
      class: "ui-btn",
      type: "button",
      html: "&#8635; Sync Drive",
      onClick: function () {
        if (window.Ultima.FS.getBackendMode() !== "drive") {
          window.Ultima.OS.openApp("settings", { tab: "drive" });
          return;
        }
        btnSync.textContent = "Syncing...";
        window.Ultima.FS.syncFromDrive()
          .then(function () {
            btnSync.innerHTML = "&#8635; Sync Drive";
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Synced with Google Drive!");
          })
          .catch(function (err) {
            btnSync.innerHTML = "&#8635; Sync Drive";
            window.Ultima.OS.toast(err.message);
          });
      }
    });

    var btnRestore = el("button", {
      class: "ui-btn hidden",
      type: "button",
      html: "&#8634; Restore",
      onClick: function () {
        if (!selectedId) return;
        window.Ultima.FS.restoreAsync(selectedId)
          .then(function () {
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("File restored!");
            selectedId = null;
            refresh();
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var btnDelete = el("button", {
      class: "ui-btn ui-btn-danger hidden",
      type: "button",
      html: "&#128465; Delete",
      onClick: function () {
        if (!selectedId) return;
        var f = window.Ultima.FS.read(selectedId);
        if (!f) return;
        window.Ultima.FS.softDeleteAsync(selectedId)
          .then(function () {
            window.Ultima.Sound.close();
            window.Ultima.OS.toast(
              currentFolder === "Recycle Bin"
                ? (window.Ultima.FS.getBackendMode() === "drive"
                    ? "Moved " + f.name + " to Google Drive Trash (30-day recovery)."
                    : "Deleted " + f.name + " permanently.")
                : "Moved " + f.name + " to Recycle Bin."
            );
            selectedId = null;
            refresh();
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var btnOpen = el("button", {
      class: "ui-btn ui-btn-primary hidden",
      type: "button",
      html: "Open &#9654;",
      onClick: function () {
        if (!selectedId) return;
        openFileInApp(window.Ultima.FS.read(selectedId));
      }
    });

    var btnEmpty = el("button", {
      class: "ui-btn ui-btn-danger hidden",
      type: "button",
      html: "Empty Bin",
      onClick: function () {
        window.Ultima.FS.emptyTrashAsync()
          .then(function () {
            window.Ultima.OS.toast("Recycle Bin emptied.");
            selectedId = null;
            refresh();
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      el("button", {
        class: "ui-btn",
        type: "button",
        html: "&#128221; New Note",
        onClick: function () {
          window.Ultima.OS.openApp("notes", { folder: currentFolder === "Recycle Bin" ? "Documents" : currentFolder });
        }
      }),
      el("button", {
        class: "ui-btn",
        type: "button",
        html: "&#128229; Import File",
        onClick: function () { fileInput.click(); }
      }),
      fileInput,
      btnSync,
      btnOpen,
      btnRestore,
      btnDelete,
      btnEmpty
    ]);

    function updateActionButtons() {
      var hasSel = !!selectedId && !!window.Ultima.FS.read(selectedId);
      btnOpen.classList.toggle("hidden", !hasSel || currentFolder === "Recycle Bin");
      btnRestore.classList.toggle("hidden", !hasSel || currentFolder !== "Recycle Bin");
      btnDelete.classList.toggle("hidden", !hasSel);
      btnDelete.innerHTML = currentFolder === "Recycle Bin" ? "&#10060; Delete" : "&#128465; Move to Bin";
      var trashItems = window.Ultima.FS.list("Recycle Bin");
      btnEmpty.classList.toggle("hidden", currentFolder !== "Recycle Bin" || trashItems.length === 0);
      var isDrive = window.Ultima.FS.getBackendMode() === "drive";
      btnSync.innerHTML = isDrive ? "&#8635; Sync Drive" : "&#9729; Connect Drive";
      statusRight.textContent = isDrive
        ? "Google Drive • UltimaOS/"
        : "Local Browser Storage (Drive Ready)";
    }

    function refresh() {
      sidebar.innerHTML = "";
      window.Ultima.FS.FOLDERS.forEach(function (fname) {
        var count = window.Ultima.FS.list(fname).length;
        var b = el("button", {
          type: "button",
          class: "explorer-folder-btn" + (fname === currentFolder ? " active" : ""),
          html: "<span>" + folderGlyph(fname) + "</span> <span>" + fname + (count ? " (" + count + ")" : "") + "</span>",
          onClick: function () {
            window.Ultima.Sound.click();
            currentFolder = fname;
            selectedId = null;
            refresh();
          }
        });
        sidebar.appendChild(b);
      });

      var items = window.Ultima.FS.list(currentFolder);
      grid.innerHTML = "";
      if (items.length === 0) {
        grid.style.display = "block";
        grid.appendChild(
          el("div", {
            class: "explorer-empty",
            html:
              currentFolder === "Recycle Bin"
                ? "Recycle Bin is empty. Deleted files rest safely here before removal!"
                : "No files in <b>UltimaOS/" + currentFolder + "/</b> yet.<br/>Drag &amp; drop files here from your computer or create a New Note!"
          })
        );
      } else {
        grid.style.display = "grid";
        items.forEach(function (item) {
          var thumb = el("div", { class: "file-tile-thumb" });
          if (item.type === "image" && item.content) {
            thumb.appendChild(el("img", { src: item.content, alt: item.name }));
          } else {
            thumb.innerHTML = fileGlyph(item.type);
            if (item.type === "image" && item.driveId && !item.contentLoaded && !thumbRequested[item.id]) {
              thumbRequested[item.id] = true;
              window.Ultima.FS.readAsync(item.id).catch(function () {});
            }
          }
          var tile = el("div", {
            class: "file-tile" + (item.id === selectedId ? " selected" : ""),
            onClick: function (e) {
              e.stopPropagation();
              window.Ultima.Sound.click();
              selectedId = item.id;
              refresh();
            },
            onDblClick: function () {
              if (currentFolder !== "Recycle Bin") openFileInApp(item);
            }
          }, [
            thumb,
            el("div", { class: "file-tile-name", text: item.name })
          ]);
          grid.appendChild(tile);
        });
      }

      statusLeft.textContent = "UltimaOS/" + currentFolder + "/ — " + items.length + " item(s)";
      updateActionButtons();
    }

    main.addEventListener("dragover", function (e) {
      e.preventDefault();
      main.classList.add("drag-over");
    });
    main.addEventListener("dragleave", function () {
      main.classList.remove("drag-over");
    });
    main.addEventListener("drop", function (e) {
      e.preventDefault();
      main.classList.remove("drag-over");
      var dropped = Array.prototype.slice.call(e.dataTransfer.files || []);
      dropped.forEach(function (bf) {
        var dest = currentFolder === "Recycle Bin" ? "Documents" : currentFolder;
        window.Ultima.FS.importBrowserFile(dest, bf, function (saved) {
          window.Ultima.Sound.save();
          window.Ultima.OS.toast("Saved " + saved.name + " into " + saved.folder + "/");
        });
      });
    });
    main.addEventListener("click", function () {
      selectedId = null;
      refresh();
    });

    window.addEventListener("ultima:fs-change", refresh);
    window.addEventListener("ultima:drive-change", refresh);

    container.appendChild(toolbar);
    container.appendChild(el("div", { class: "explorer-layout" }, [sidebar, main]));
    container.appendChild(el("div", { class: "app-statusbar" }, [statusLeft, statusRight]));
    refresh();

    return function () {
      window.removeEventListener("ultima:fs-change", refresh);
      window.removeEventListener("ultima:drive-change", refresh);
    };
  }

  /* =====================================================================
     APP 2: SunNotes (File Dropdown Menu + Open Picker + Save As)
     ===================================================================== */
  function renderNotes(container, args) {
    var activeId = (args && args.fileId) || null;
    var activeFolder = (args && args.folder) || "Documents";
    var dirty = false;

    var nameInput = el("input", {
      class: "ui-input",
      type: "text",
      placeholder: "Note name (e.g. ideas.txt)",
      value: "Untitled.txt",
      style: "width: 150px; flex: 1;"
    });

    var textarea = el("textarea", {
      class: "notes-textarea",
      placeholder: "Type something cozy..."
    });

    var pickerBar = el("div", { class: "notes-picker-bar hidden" });
    var countLabel = el("span");
    var folderLabel = el("span");
    var statusState = "";

    function updateLabels() {
      var val = textarea.value;
      var words = val.trim() ? val.trim().split(/\s+/).length : 0;
      countLabel.textContent = words + " words • " + val.length + " chars";
      var star = dirty ? " *" : "";
      folderLabel.textContent =
        "UltimaOS/" + activeFolder + "/" + (nameInput.value.trim() || "Untitled.txt") + star +
        (statusState ? " — " + statusState : "");
    }

    function loadFile(fileId) {
      if (!fileId) return;
      statusState = "Loading...";
      updateLabels();
      window.Ultima.FS.readAsync(fileId)
        .then(function (f) {
          if (!f) { statusState = ""; updateLabels(); return; }
          activeId = f.id;
          activeFolder = f.folder;
          nameInput.value = f.name;
          textarea.value = f.content || "";
          dirty = false;
          statusState = "";
          updateLabels();
        })
        .catch(function (err) {
          statusState = "";
          window.Ultima.OS.toast(err.message);
          updateLabels();
        });
    }

    function doNew() {
      if (dirty && !window.confirm("Start a new note? Unsaved changes in this note will be cleared.")) {
        return;
      }
      activeId = null;
      activeFolder = "Documents";
      nameInput.value = "Untitled.txt";
      textarea.value = "";
      dirty = false;
      pickerBar.classList.add("hidden");
      updateLabels();
      window.Ultima.Sound.click();
    }

    function doSave(forceSaveAs) {
      var fname = nameInput.value.trim() || "Untitled.txt";
      if (forceSaveAs) {
        var entered = window.prompt("Save note as (inside UltimaOS/" + activeFolder + "/):", fname);
        if (!entered) return;
        fname = entered.trim();
      }
      if (!/\.\w+$/.test(fname)) fname += ".txt";
      nameInput.value = fname;

      var targetId = forceSaveAs ? null : activeId;
      statusState = "Saving...";
      updateLabels();
      window.Ultima.FS.writeAsync(activeFolder, fname, "text", textarea.value, targetId)
        .then(function (saved) {
          activeId = saved.id;
          dirty = false;
          statusState = "Saved!";
          window.Ultima.Sound.save();
          window.Ultima.OS.toast(
            "Saved " + saved.name + " to " + activeFolder + "/" +
            (window.Ultima.FS.getBackendMode() === "drive" ? " (Drive)" : "")
          );
          updateLabels();
          setTimeout(function () {
            if (statusState === "Saved!") { statusState = ""; updateLabels(); }
          }, 1800);
        })
        .catch(function (err) {
          statusState = "Error";
          window.Ultima.Sound.error();
          window.Ultima.OS.toast(err.message);
          updateLabels();
        });
    }

    function showOpenPicker() {
      pickerBar.innerHTML = "";
      var docs = window.Ultima.FS.list("Documents").filter(function (f) { return f.type === "text"; });
      pickerBar.appendChild(el("span", { text: "Open:", style: "font-weight:700;font-size:11px;" }));
      if (!docs.length) {
        pickerBar.appendChild(el("span", { text: "No notes yet.", style: "font-size:11px;color:var(--text-muted);" }));
      } else {
        docs.forEach(function (d) {
          pickerBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: d.name,
            onClick: function () {
              if (dirty && !window.confirm("Discard unsaved changes and open " + d.name + "?")) return;
              pickerBar.classList.add("hidden");
              loadFile(d.id);
              window.Ultima.Sound.click();
            }
          }));
        });
      }
      pickerBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        style: "margin-left:auto;",
        text: "Close",
        onClick: function () { pickerBar.classList.add("hidden"); }
      }));
      pickerBar.classList.remove("hidden");
    }

    // File Dropdown Menu
    var dropdown = el("div", { class: "app-dropdown hidden" }, [
      el("button", { type: "button", class: "app-dropdown-item", text: "New", onClick: function () { closeMenu(); doNew(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Open...", onClick: function () { closeMenu(); showOpenPicker(); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Save", onClick: function () { closeMenu(); doSave(false); } }),
      el("button", { type: "button", class: "app-dropdown-item", text: "Save As...", onClick: function () { closeMenu(); doSave(true); } })
    ]);

    var fileMenuBtn = el("button", {
      type: "button",
      class: "ui-btn",
      html: "File &#9662;",
      onClick: function (e) {
        e.stopPropagation();
        dropdown.classList.toggle("hidden");
        window.Ultima.Sound.click();
      }
    });

    function closeMenu() {
      dropdown.classList.add("hidden");
    }

    function onDocClick(e) {
      if (!e.target.closest(".app-menu-wrap")) closeMenu();
    }
    document.addEventListener("click", onDocClick);

    textarea.addEventListener("input", function () {
      dirty = true;
      updateLabels();
    });
    nameInput.addEventListener("input", function () {
      dirty = true;
      updateLabels();
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      el("div", { class: "app-menu-wrap" }, [fileMenuBtn, dropdown]),
      nameInput,
      el("button", {
        class: "ui-btn ui-btn-primary",
        type: "button",
        html: "&#128190; Save",
        onClick: function () { doSave(false); }
      })
    ]);

    container.appendChild(toolbar);
    container.appendChild(pickerBar);
    container.appendChild(textarea);
    container.appendChild(el("div", { class: "app-statusbar" }, [folderLabel, countLabel]));

    if (activeId) loadFile(activeId);
    else updateLabels();

    return function () {
      document.removeEventListener("click", onDocClick);
    };
  }

  /* =====================================================================
     APP 3: SunPaint & Flipnote Mini (Hard Pixel Mode + Real GIF89a Export)
     ===================================================================== */
  function renderPaint(container, args) {
    var W = 256, H = 192; // Authentic Nintendo DSi Flipnote Studio default size
    var PALETTE = [
      "#2d1b0b", "#5c3818", "#d98d0b", "#f7c948", "#fff3b0",
      "#e03e36", "#ff8c42", "#4c9a42", "#2b83e3", "#7b52ab",
      "#ff77aa", "#ffffff"
    ];
    var SIZE_PRESETS = [
      { label: "Flipnote DSi (256×192)", w: 256, h: 192 },
      { label: "Flipnote 3D (320×240)", w: 320, h: 240 },
      { label: "Square (128×128)", w: 128, h: 128 },
      { label: "Wide (480×320)", w: 480, h: 320 }
    ];

    var tool = "pencil";
    var pixelMode = true; // Crisp aliased hard-pixel MS Paint default!
    var color = "#2d1b0b";
    var brushSize = 4;
    var activeFrame = 0;
    var activeLayer = 0;
    var layerVisible = [true, true, true];
    var onionSkin = true;
    var playing = false;
    var playTimer = null;
    var fps = 6;
    var drawing = false;
    var lastX = 0, lastY = 0;
    var MAX_FRAMES = 64;

    function createBlankLayer() {
      var c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      var g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      return c;
    }

    function createBlankFrame() {
      return { layers: [createBlankLayer(), createBlankLayer(), createBlankLayer()] };
    }

    function cloneFrame(frameObj) {
      return {
        layers: frameObj.layers.map(function (src) {
          var c = createBlankLayer();
          c.getContext("2d").drawImage(src, 0, 0);
          return c;
        })
      };
    }

    function getActiveLayerCanvas() {
      return frames[activeFrame].layers[activeLayer];
    }

    function compositeFrame(frameObj, targetCtx) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = "source-over";
      targetCtx.fillStyle = "#ffffff";
      targetCtx.fillRect(0, 0, W, H);
      for (var i = 0; i < 3; i++) {
        if (layerVisible[i] && frameObj.layers[i]) {
          targetCtx.drawImage(frameObj.layers[i], 0, 0);
        }
      }
      targetCtx.restore();
    }

    function flattenFrameToCanvas(frameObj) {
      var c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      var g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      compositeFrame(frameObj, g);
      return c;
    }

    var frames = [0, 1, 2, 3].map(createBlankFrame);
    var undoStack = [];
    var redoStack = [];
    var ZOOM_STEPS = [0.5, 0.75, 1, 1.5, 2, 3, 4];
    var zoom = 1;
    var activeProjectId = (args && args.fileId) || null;

    var mainCanvas = el("canvas", { width: W, height: H, class: "pixel-mode" });
    var onionCanvas = el("canvas", { width: W, height: H, class: "paint-onion-canvas pixel-mode" });
    var ctx = mainCanvas.getContext("2d");
    var oCtx = onionCanvas.getContext("2d");

    function updateSmoothingClasses() {
      mainCanvas.classList.toggle("pixel-mode", pixelMode);
      onionCanvas.classList.toggle("pixel-mode", pixelMode);
      ctx.imageSmoothingEnabled = !pixelMode;
      oCtx.imageSmoothingEnabled = !pixelMode;
    }

    function drawPixelDot(g, x, y, size, fill, isErase) {
      var half = Math.floor(size / 2);
      if (isErase) {
        g.clearRect(Math.round(x) - half, Math.round(y) - half, size, size);
      } else {
        g.fillStyle = fill;
        g.fillRect(Math.round(x) - half, Math.round(y) - half, size, size);
      }
    }

    function drawPixelLine(g, x0, y0, x1, y1, size, fill, isErase) {
      // Integer Bresenham line algorithm for razor-sharp pixel edges
      x0 = Math.round(x0); y0 = Math.round(y0);
      x1 = Math.round(x1); y1 = Math.round(y1);
      var dx = Math.abs(x1 - x0);
      var dy = Math.abs(y1 - y0);
      var sx = x0 < x1 ? 1 : -1;
      var sy = y0 < y1 ? 1 : -1;
      var err = dx - dy;
      while (true) {
        drawPixelDot(g, x0, y0, size, fill, isErase);
        if (x0 === x1 && y0 === y1) break;
        var e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += sx; }
        if (e2 < dx) { err += dx; y0 += sy; }
      }
    }

    function hexToRgb(hex) {
      var clean = String(hex || "#000000").replace("#", "");
      if (clean.length === 3) {
        clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
      }
      var num = parseInt(clean, 16) || 0;
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }

    function floodFill(canvas, startX, startY, hexColor, tol) {
      var sx = Math.max(0, Math.min(W - 1, Math.floor(startX)));
      var sy = Math.max(0, Math.min(H - 1, Math.floor(startY)));
      var g = canvas.getContext("2d");
      var img = g.getImageData(0, 0, W, H);
      var data = img.data;
      var rgb = hexToRgb(hexColor);
      var fr = rgb[0], fg = rgb[1], fb = rgb[2], fa = 255;

      var startOff = (sy * W + sx) * 4;
      var tr = data[startOff], tg = data[startOff + 1], tb = data[startOff + 2], ta = data[startOff + 3];

      if (
        Math.abs(tr - fr) <= 2 &&
        Math.abs(tg - fg) <= 2 &&
        Math.abs(tb - fb) <= 2 &&
        ta === fa
      ) {
        return false;
      }

      var visited = new Uint8Array(W * H);
      var stack = [sy * W + sx];
      visited[sy * W + sx] = 1;

      while (stack.length > 0) {
        var idx = stack.pop();
        var o = idx * 4;
        data[o] = fr;
        data[o + 1] = fg;
        data[o + 2] = fb;
        data[o + 3] = fa;

        var x = idx % W;
        var y = (idx - x) / W;

        var neighbors = [];
        if (x > 0) neighbors.push(idx - 1);
        if (x < W - 1) neighbors.push(idx + 1);
        if (y > 0) neighbors.push(idx - W);
        if (y < H - 1) neighbors.push(idx + W);

        for (var i = 0; i < neighbors.length; i++) {
          var n = neighbors[i];
          if (visited[n]) continue;
          var no = n * 4;
          if (
            Math.abs(data[no] - tr) <= tol &&
            Math.abs(data[no + 1] - tg) <= tol &&
            Math.abs(data[no + 2] - tb) <= tol &&
            Math.abs(data[no + 3] - ta) <= tol
          ) {
            visited[n] = 1;
            stack.push(n);
          }
        }
      }

      g.putImageData(img, 0, 0);
      return true;
    }

    function renderFrame() {
      ctx.imageSmoothingEnabled = !pixelMode;
      oCtx.imageSmoothingEnabled = !pixelMode;
      compositeFrame(frames[activeFrame], ctx);
      oCtx.clearRect(0, 0, W, H);
      if (onionSkin && !playing && activeFrame > 0) {
        compositeFrame(frames[activeFrame - 1], oCtx);
      }
      renderFrameStrip();
      updateLayerButtons();
    }

    function updateUndoRedoUI() {
      if (btnUndo) btnUndo.disabled = undoStack.length === 0;
      if (btnRedo) btnRedo.disabled = redoStack.length === 0;
    }

    function pushUndo() {
      var snap = createBlankLayer();
      snap.getContext("2d").drawImage(getActiveLayerCanvas(), 0, 0);
      undoStack.push({ frame: activeFrame, layer: activeLayer, canvas: snap });
      if (undoStack.length > 24) undoStack.shift();
      redoStack = [];
      updateUndoRedoUI();
    }

    function getPos(e) {
      var rect = mainCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * W,
        y: ((e.clientY - rect.top) / rect.height) * H
      };
    }

    mainCanvas.addEventListener("pointerdown", function (e) {
      if (playing) return;
      mainCanvas.setPointerCapture(e.pointerId);
      var p = getPos(e);
      var fc = getActiveLayerCanvas();
      if (tool === "bucket") {
        var fg = fc.getContext("2d");
        var sx = Math.max(0, Math.min(W - 1, Math.floor(p.x)));
        var sy = Math.max(0, Math.min(H - 1, Math.floor(p.y)));
        var px = fg.getImageData(sx, sy, 1, 1).data;
        var rgb = hexToRgb(color);
        if (
          Math.abs(px[0] - rgb[0]) <= 2 &&
          Math.abs(px[1] - rgb[1]) <= 2 &&
          Math.abs(px[2] - rgb[2]) <= 2 &&
          px[3] === 255
        ) {
          return;
        }
        pushUndo();
        var changed = floodFill(fc, p.x, p.y, color, pixelMode ? 8 : 34);
        if (changed) {
          renderFrame();
          window.Ultima.Sound.click();
        } else {
          undoStack.pop();
        }
        return;
      }
      pushUndo();
      drawing = true;
      lastX = p.x;
      lastY = p.y;
      var g = fc.getContext("2d");
      var isErase = tool === "eraser";
      if (pixelMode) {
        drawPixelDot(g, p.x, p.y, brushSize, color, isErase);
      } else {
        g.save();
        if (isErase) g.globalCompositeOperation = "destination-out";
        g.fillStyle = color;
        g.beginPath();
        g.arc(p.x, p.y, brushSize / 2, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      renderFrame();
    });

    mainCanvas.addEventListener("pointermove", function (e) {
      if (!drawing || playing) return;
      var p = getPos(e);
      var g = getActiveLayerCanvas().getContext("2d");
      var isErase = tool === "eraser";
      if (pixelMode) {
        drawPixelLine(g, lastX, lastY, p.x, p.y, brushSize, color, isErase);
      } else {
        g.save();
        if (isErase) g.globalCompositeOperation = "destination-out";
        g.strokeStyle = color;
        g.lineWidth = brushSize;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        g.moveTo(lastX, lastY);
        g.lineTo(p.x, p.y);
        g.stroke();
        g.restore();
      }
      lastX = p.x;
      lastY = p.y;
      renderFrame();
    });

    function endDraw() { drawing = false; }
    mainCanvas.addEventListener("pointerup", endDraw);
    mainCanvas.addEventListener("pointercancel", endDraw);

    var toolBtns = {};
    ["pencil", "eraser", "bucket"].forEach(function (t) {
      var label = t === "pencil" ? "&#9998; Draw" : t === "eraser" ? "&#9003; Erase" : "&#128167; Bucket";
      var tip = t === "bucket" ? "Flood-fill enclosed area" : "";
      toolBtns[t] = el("button", {
        type: "button",
        class: "ui-btn" + (t === tool ? " active" : ""),
        html: label,
        title: tip,
        onClick: function () {
          tool = t;
          Object.keys(toolBtns).forEach(function (k) {
            toolBtns[k].classList.toggle("active", k === t);
          });
          window.Ultima.Sound.click();
        }
      });
    });

    var widthInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "16",
      max: "1024",
      value: String(W),
      style: "width:62px;"
    });
    var heightInput = el("input", {
      type: "number",
      class: "ui-input",
      min: "16",
      max: "1024",
      value: String(H),
      style: "width:62px;"
    });

    var btnCanvasSize = el("button", {
      type: "button",
      class: "ui-btn",
      title: "Change canvas size",
      html: W + "&times;" + H + " &#9662;",
      onClick: function () {
        sizeBar.classList.toggle("hidden");
        window.Ultima.Sound.click();
      }
    });

    var sizeBar = el("div", { class: "paint-size-bar hidden" });
    var canvasStack = el("div", { class: "paint-canvas-stack" }, [mainCanvas, onionCanvas]);
    var stageWrap = el("div", { class: "paint-stage-wrap" }, [canvasStack]);

    function fitCanvasToStage() {
      var availW = Math.max(64, stageWrap.clientWidth - 20);
      var availH = Math.max(64, stageWrap.clientHeight - 20);
      var baseScale = Math.min(availW / W, availH / H);
      var scale = baseScale * zoom;
      canvasStack.style.width = Math.max(1, Math.floor(W * scale)) + "px";
      canvasStack.style.height = Math.max(1, Math.floor(H * scale)) + "px";
      if (btnZoomReset) btnZoomReset.textContent = Math.round(zoom * 100) + "%";
    }

    function stepZoom(delta) {
      var idx = ZOOM_STEPS.indexOf(zoom);
      if (idx === -1) idx = 2;
      idx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + delta));
      zoom = ZOOM_STEPS[idx];
      fitCanvasToStage();
      window.Ultima.Sound.click();
    }

    function serializeSunPaintProject() {
      return JSON.stringify({
        format: "sunpaint",
        version: 1,
        width: W,
        height: H,
        fps: fps,
        layerVisible: layerVisible.slice(),
        frames: frames.map(function (f) {
          return {
            layers: f.layers.map(function (l) { return l.toDataURL("image/png"); })
          };
        })
      });
    }

    function loadDataUrlImage(dataUrl) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error("Could not load image data.")); };
        img.src = dataUrl;
      });
    }

    function loadSunPaintProject(jsonStr) {
      var data;
      try { data = JSON.parse(jsonStr); } catch (e) {
        window.Ultima.OS.toast("Invalid .sunpaint file.");
        return Promise.resolve(false);
      }
      if (!data || !Array.isArray(data.frames) || !data.frames.length) {
        window.Ultima.OS.toast("Invalid .sunpaint project structure.");
        return Promise.resolve(false);
      }
      stopPlay();
      var nw = Math.max(16, Math.min(1024, Math.round(Number(data.width) || 256)));
      var nh = Math.max(16, Math.min(1024, Math.round(Number(data.height) || 192)));
      W = nw; H = nh;
      mainCanvas.width = W; mainCanvas.height = H;
      onionCanvas.width = W; onionCanvas.height = H;
      fps = Number(data.fps) || 6;
      fpsSelect.value = String(fps);
      layerVisible = Array.isArray(data.layerVisible) && data.layerVisible.length === 3
        ? data.layerVisible.map(Boolean)
        : [true, true, true];

      var loadAll = data.frames.slice(0, MAX_FRAMES).map(function (fr) {
        var layerUrls = Array.isArray(fr.layers) ? fr.layers : [];
        var layerPromises = [0, 1, 2].map(function (li) {
          var c = createBlankLayer();
          var url = layerUrls[li];
          if (!url) return Promise.resolve(c);
          return loadDataUrlImage(url).then(function (img) {
            c.getContext("2d").drawImage(img, 0, 0, W, H);
            return c;
          }).catch(function () { return c; });
        });
        return Promise.all(layerPromises).then(function (layers) { return { layers: layers }; });
      });

      return Promise.all(loadAll).then(function (newFrames) {
        frames = newFrames;
        activeFrame = 0;
        activeLayer = 0;
        undoStack = [];
        redoStack = [];
        updateUndoRedoUI();
        btnCanvasSize.innerHTML = W + "&times;" + H + " &#9662;";
        widthInput.value = String(W);
        heightInput.value = String(H);
        updateSmoothingClasses();
        fitCanvasToStage();
        renderFrame();
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Loaded .sunpaint project (" + frames.length + " frame(s), 3 layers)!");
        return true;
      });
    }

    function importImageOntoActiveLayer(dataUrl, label) {
      return loadDataUrlImage(dataUrl).then(function (img) {
        pushUndo();
        var g = getActiveLayerCanvas().getContext("2d");
        g.save();
        g.imageSmoothingEnabled = !pixelMode;
        var scale = Math.min(1, W / img.width, H / img.height);
        var dw = Math.round(img.width * scale);
        var dh = Math.round(img.height * scale);
        var dx = Math.floor((W - dw) / 2);
        var dy = Math.floor((H - dh) / 2);
        g.drawImage(img, dx, dy, dw, dh);
        g.restore();
        renderFrame();
        window.Ultima.Sound.save();
        window.Ultima.OS.toast("Imported " + (label || "image") + " onto L" + (activeLayer + 1) + "!");
      }).catch(function (err) {
        window.Ultima.OS.toast(err.message);
      });
    }

    function resizeCanvas(newW, newH) {
      stopPlay();
      var cw = Math.max(16, Math.min(1024, Math.round(Number(newW) || W)));
      var ch = Math.max(16, Math.min(1024, Math.round(Number(newH) || H)));
      if (cw === W && ch === H) {
        sizeBar.classList.add("hidden");
        return;
      }
      var oldW = W, oldH = H;
      W = cw;
      H = ch;
      mainCanvas.width = W;
      mainCanvas.height = H;
      onionCanvas.width = W;
      onionCanvas.height = H;
      frames = frames.map(function (oldFrame) {
        return {
          layers: oldFrame.layers.map(function (oldLayer) {
            var c = createBlankLayer();
            var g = c.getContext("2d");
            var dx = Math.floor((W - oldW) / 2);
            var dy = Math.floor((H - oldH) / 2);
            g.drawImage(oldLayer, dx, dy);
            return c;
          })
        };
      });
      undoStack = [];
      redoStack = [];
      updateUndoRedoUI();
      btnCanvasSize.innerHTML = W + "&times;" + H + " &#9662;";
      widthInput.value = String(W);
      heightInput.value = String(H);
      updateSmoothingClasses();
      fitCanvasToStage();
      renderFrame();
      sizeBar.classList.add("hidden");
      window.Ultima.Sound.save();
      window.Ultima.OS.toast("Canvas size set to " + W + "×" + H + "!");
    }

    SIZE_PRESETS.forEach(function (preset) {
      sizeBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        text: preset.label,
        onClick: function () { resizeCanvas(preset.w, preset.h); }
      }));
    });
    sizeBar.appendChild(el("div", { class: "paint-size-custom" }, [
      el("span", { text: "Custom:", style: "font-weight:700;" }),
      widthInput,
      el("span", { text: "×" }),
      heightInput,
      el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        text: "Apply",
        onClick: function () { resizeCanvas(widthInput.value, heightInput.value); }
      }),
      el("button", {
        type: "button",
        class: "ui-btn",
        text: "Close",
        onClick: function () { sizeBar.classList.add("hidden"); }
      })
    ]));

    var btnPixelMode = el("button", {
      type: "button",
      class: "ui-btn active",
      title: "Toggle between hard aliased Pixel brush and Smooth brush",
      text: "Pixel",
      onClick: function () {
        pixelMode = !pixelMode;
        btnPixelMode.classList.toggle("active", pixelMode);
        btnPixelMode.textContent = pixelMode ? "Pixel" : "Smooth";
        updateSmoothingClasses();
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var sizeSelect = el("select", {
      class: "ui-select",
      onChange: function () { brushSize = Number(sizeSelect.value) || 4; }
    }, [
      el("option", { value: "1", text: "1px" }),
      el("option", { value: "2", text: "2px" }),
      el("option", { value: "4", text: "4px", selected: "selected" }),
      el("option", { value: "8", text: "8px" }),
      el("option", { value: "16", text: "16px" })
    ]);

    var fpsSelect = el("select", {
      class: "ui-select",
      title: "Animation speed (frames per second)",
      onChange: function () {
        fps = Number(fpsSelect.value) || 6;
        if (playing) {
          stopPlay();
          startPlay();
        }
      }
    }, [
      el("option", { value: "4", text: "4 FPS" }),
      el("option", { value: "6", text: "6 FPS", selected: "selected" }),
      el("option", { value: "10", text: "10 FPS" }),
      el("option", { value: "12", text: "12 FPS" }),
      el("option", { value: "24", text: "24 FPS" })
    ]);

    var btnOnion = el("button", {
      type: "button",
      class: "ui-btn active",
      text: "Onion",
      onClick: function () {
        onionSkin = !onionSkin;
        btnOnion.classList.toggle("active", onionSkin);
        renderFrame();
      }
    });

    var btnPlay = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#9654; Play",
      onClick: function () {
        if (playing) stopPlay();
        else startPlay();
      }
    });

    function startPlay() {
      playing = true;
      btnPlay.innerHTML = "&#9632; Stop";
      playTimer = setInterval(function () {
        activeFrame = (activeFrame + 1) % frames.length;
        renderFrame();
      }, Math.round(1000 / fps));
    }

    function stopPlay() {
      playing = false;
      if (playTimer) {
        clearInterval(playTimer);
        playTimer = null;
      }
      btnPlay.innerHTML = "&#9654; Play";
      renderFrame();
    }

    var btnSaveGif = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#127902; Save GIF",
      title: "Export all frames as a looping animated GIF into Pictures/",
      onClick: function () {
        if (!window.Ultima.GIF) {
          window.Ultima.OS.toast("GIF encoder unavailable.");
          return;
        }
        btnSaveGif.disabled = true;
        btnSaveGif.textContent = "Encoding...";
        setTimeout(function () {
          try {
            var flatFrames = frames.map(flattenFrameToCanvas);
            var blob = window.Ultima.GIF.encodeFramesToBlob(flatFrames, fps);
            window.Ultima.GIF.blobToDataURL(blob, function (err, dataUrl) {
              if (err) {
                btnSaveGif.disabled = false;
                btnSaveGif.innerHTML = "&#127902; Save GIF";
                window.Ultima.OS.toast(err.message);
                return;
              }
              var fname = "Flipnote_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".gif";
              window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl)
                .then(function () {
                  btnSaveGif.disabled = false;
                  btnSaveGif.innerHTML = "&#127902; Save GIF";
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast(
                    "Saved animated " + fname + " to Pictures/!" +
                    (window.Ultima.FS.getBackendMode() === "drive" ? " (Drive)" : "")
                  );
                })
                .catch(function (saveErr) {
                  btnSaveGif.disabled = false;
                  btnSaveGif.innerHTML = "&#127902; Save GIF";
                  window.Ultima.OS.toast(saveErr.message);
                });
            });
          } catch (encErr) {
            btnSaveGif.disabled = false;
            btnSaveGif.innerHTML = "&#127902; Save GIF";
            window.Ultima.OS.toast(encErr.message);
          }
        }, 20);
      }
    });

    var btnZoomReset = el("button", {
      type: "button",
      class: "ui-btn",
      title: "Reset zoom to 100%",
      text: "100%",
      onClick: function () { zoom = 1; fitCanvasToStage(); window.Ultima.Sound.click(); }
    });

    var btnUndo = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Undo",
      disabled: "disabled",
      onClick: function () {
        var last = undoStack.pop();
        if (!last || !frames[last.frame] || last.canvas.width !== W || last.canvas.height !== H) {
          updateUndoRedoUI();
          return;
        }
        var currentSnap = createBlankLayer();
        currentSnap.getContext("2d").drawImage(frames[last.frame].layers[last.layer], 0, 0);
        redoStack.push({ frame: last.frame, layer: last.layer, canvas: currentSnap });
        activeFrame = last.frame;
        activeLayer = last.layer;
        var targetCtx = frames[activeFrame].layers[activeLayer].getContext("2d");
        targetCtx.clearRect(0, 0, W, H);
        targetCtx.drawImage(last.canvas, 0, 0);
        updateUndoRedoUI();
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var btnRedo = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Redo",
      disabled: "disabled",
      onClick: function () {
        var next = redoStack.pop();
        if (!next || !frames[next.frame] || next.canvas.width !== W || next.canvas.height !== H) {
          updateUndoRedoUI();
          return;
        }
        var currentSnap = createBlankLayer();
        currentSnap.getContext("2d").drawImage(frames[next.frame].layers[next.layer], 0, 0);
        undoStack.push({ frame: next.frame, layer: next.layer, canvas: currentSnap });
        activeFrame = next.frame;
        activeLayer = next.layer;
        var targetCtx = frames[activeFrame].layers[activeLayer].getContext("2d");
        targetCtx.clearRect(0, 0, W, H);
        targetCtx.drawImage(next.canvas, 0, 0);
        updateUndoRedoUI();
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var importBar = el("div", { class: "paint-import-bar hidden" });
    var pcImportInput = el("input", {
      type: "file",
      accept: ".sunpaint,application/json,image/*",
      style: "display:none",
      onChange: function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        var reader = new FileReader();
        if (/\.sunpaint$/i.test(f.name) || f.type === "application/json") {
          reader.onload = function () {
            loadSunPaintProject(String(reader.result || ""));
            importBar.classList.add("hidden");
          };
          reader.readAsText(f);
        } else {
          reader.onload = function () {
            importImageOntoActiveLayer(reader.result, f.name);
            importBar.classList.add("hidden");
          };
          reader.readAsDataURL(f);
        }
        pcImportInput.value = "";
      }
    });

    function refreshImportBar() {
      importBar.innerHTML = "";
      var projects = window.Ultima.FS.list("Projects").filter(function (f) { return /\.sunpaint$/i.test(f.name); });
      var pics = window.Ultima.FS.list("Pictures").filter(function (f) { return f.type === "image"; });

      importBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        html: "&#128193; From Computer (.sunpaint / PNG)",
        onClick: function () { pcImportInput.click(); }
      }));

      if (projects.length) {
        importBar.appendChild(el("span", { text: "Projects:", style: "font-weight:700;" }));
        projects.forEach(function (pr) {
          importBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: pr.name,
            onClick: function () {
              window.Ultima.FS.readAsync(pr.id).then(function (full) {
                if (!full || !full.content) return;
                activeProjectId = full.id;
                loadSunPaintProject(full.content);
                importBar.classList.add("hidden");
              });
            }
          }));
        });
      }

      if (pics.length) {
        importBar.appendChild(el("span", { text: "Pictures → L" + (activeLayer + 1) + ":", style: "font-weight:700;" }));
        pics.slice(0, 6).forEach(function (pic) {
          importBar.appendChild(el("button", {
            type: "button",
            class: "ui-btn",
            text: pic.name,
            onClick: function () {
              window.Ultima.FS.readAsync(pic.id).then(function (full) {
                if (!full || !full.content) return;
                importImageOntoActiveLayer(full.content, full.name);
                importBar.classList.add("hidden");
              });
            }
          }));
        });
      }

      importBar.appendChild(el("button", {
        type: "button",
        class: "ui-btn",
        style: "margin-left:auto;",
        text: "Close",
        onClick: function () { importBar.classList.add("hidden"); }
      }));
    }

    var btnSaveSunPaint = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128190; Save .sunpaint",
      title: "Save editable project with all frames & 3 layers to Projects/",
      onClick: function () {
        var defName = "Art_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".sunpaint";
        var entered = window.prompt("Save layered project as (inside UltimaOS/Projects/):", defName);
        if (!entered) return;
        var fname = entered.trim();
        if (!/\.sunpaint$/i.test(fname)) fname += ".sunpaint";
        window.Ultima.FS.writeAsync("Projects", fname, "text", serializeSunPaintProject(), activeProjectId)
          .then(function (saved) {
            activeProjectId = saved.id;
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Saved layered project " + saved.name + " to Projects/!");
          })
          .catch(function (err) { window.Ultima.OS.toast(err.message); });
      }
    });

    var toolbar = el("div", { class: "app-toolbar" }, [
      toolBtns.pencil,
      toolBtns.eraser,
      toolBtns.bucket,
      btnPixelMode,
      sizeSelect,
      btnCanvasSize,
      el("button", { type: "button", class: "ui-btn", title: "Zoom out", text: "−", onClick: function () { stepZoom(-1); } }),
      btnZoomReset,
      el("button", { type: "button", class: "ui-btn", title: "Zoom in", text: "+", onClick: function () { stepZoom(1); } }),
      btnUndo,
      btnRedo,
      el("button", {
        type: "button",
        class: "ui-btn",
        title: "Clear active layer",
        text: "Clear L",
        onClick: function () {
          pushUndo();
          getActiveLayerCanvas().getContext("2d").clearRect(0, 0, W, H);
          renderFrame();
        }
      }),
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#128229; Open / Import",
        onClick: function () {
          if (importBar.classList.contains("hidden")) {
            refreshImportBar();
            importBar.classList.remove("hidden");
          } else {
            importBar.classList.add("hidden");
          }
          window.Ultima.Sound.click();
        }
      }),
      pcImportInput,
      btnSaveSunPaint,
      el("button", {
        type: "button",
        class: "ui-btn",
        html: "&#128190; Save PNG",
        onClick: function () {
          var dataUrl = flattenFrameToCanvas(frames[activeFrame]).toDataURL("image/png");
          var fname = "Doodle_" + (new Date().toTimeString().slice(0, 8).replace(/:/g, "")) + ".png";
          window.Ultima.FS.writeAsync("Pictures", fname, "image", dataUrl)
            .then(function () {
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Saved " + fname + " to Pictures/!");
            })
            .catch(function (err) { window.Ultima.OS.toast(err.message); });
        }
      }),
      btnSaveGif
    ]);

    var swatches = el("div", { class: "paint-swatches" });
    var swatchBtns = PALETTE.map(function (hex) {
      var b = el("button", {
        type: "button",
        class: "paint-swatch" + (hex === color ? " active" : ""),
        style: "background:" + hex,
        title: hex,
        onClick: function () {
          color = hex;
          if (tool === "eraser") {
            tool = "pencil";
            toolBtns.pencil.classList.add("active");
            toolBtns.eraser.classList.remove("active");
          }
          swatchBtns.forEach(function (sb) { sb.classList.remove("active"); });
          b.classList.add("active");
        }
      });
      swatches.appendChild(b);
      return b;
    });

    var layerBtns = [];
    var eyeBtns = [];
    var layerBar = el("div", { class: "paint-layer-bar" }, [
      el("span", { text: "Layers:", style: "font-weight:800;font-size:11px;color:var(--text-muted);" })
    ]);
    [0, 1, 2].forEach(function (li) {
      var lBtn = el("button", {
        type: "button",
        class: "ui-btn" + (li === activeLayer ? " active" : ""),
        text: "L" + (li + 1),
        title: "Draw on Layer " + (li + 1) + (li === 0 ? " (Back)" : li === 2 ? " (Front)" : " (Middle)"),
        onClick: function () {
          activeLayer = li;
          updateLayerButtons();
          window.Ultima.Sound.click();
        }
      });
      var eBtn = el("button", {
        type: "button",
        class: "ui-btn paint-eye-btn",
        html: "&#128065;",
        title: "Toggle Layer " + (li + 1) + " visibility",
        onClick: function () {
          layerVisible[li] = !layerVisible[li];
          renderFrame();
          window.Ultima.Sound.click();
        }
      });
      layerBtns.push(lBtn);
      eyeBtns.push(eBtn);
      layerBar.appendChild(el("span", { class: "paint-layer-pair" }, [lBtn, eBtn]));
    });

    function updateLayerButtons() {
      layerBtns.forEach(function (b, idx) {
        b.classList.toggle("active", idx === activeLayer);
      });
      eyeBtns.forEach(function (b, idx) {
        b.classList.toggle("is-hidden", !layerVisible[idx]);
      });
    }

    var frameScroll = el("div", { class: "paint-frame-scroll" });
    var frameCounter = el("span", { class: "paint-frame-counter" });

    function renderFrameStrip() {
      frameScroll.innerHTML = "";
      frames.forEach(function (_, idx) {
        var b = el("button", {
          type: "button",
          class: "flip-frame-btn" + (idx === activeFrame ? " active" : ""),
          text: "F" + (idx + 1),
          onClick: function () {
            stopPlay();
            activeFrame = idx;
            renderFrame();
            window.Ultima.Sound.click();
          }
        });
        frameScroll.appendChild(b);
      });
      frameCounter.textContent = "F" + (activeFrame + 1) + "/" + frames.length;
    }

    var btnAddFrame = el("button", {
      type: "button",
      class: "ui-btn",
      text: "+ Frame",
      title: "Insert blank frame after current frame",
      onClick: function () {
        stopPlay();
        if (frames.length >= MAX_FRAMES) {
          window.Ultima.OS.toast("Max " + MAX_FRAMES + " frames reached.");
          return;
        }
        frames.splice(activeFrame + 1, 0, createBlankFrame());
        activeFrame = activeFrame + 1;
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var btnDupFrame = el("button", {
      type: "button",
      class: "ui-btn",
      text: "Dup",
      title: "Duplicate current frame (all 3 layers)",
      onClick: function () {
        stopPlay();
        if (frames.length >= MAX_FRAMES) {
          window.Ultima.OS.toast("Max " + MAX_FRAMES + " frames reached.");
          return;
        }
        frames.splice(activeFrame + 1, 0, cloneFrame(frames[activeFrame]));
        activeFrame = activeFrame + 1;
        renderFrame();
        window.Ultima.Sound.click();
      }
    });

    var btnDelFrame = el("button", {
      type: "button",
      class: "ui-btn",
      text: "− Frame",
      title: "Delete current frame",
      onClick: function () {
        stopPlay();
        if (frames.length <= 1) {
          window.Ultima.OS.toast("Need at least 1 frame!");
          return;
        }
        frames.splice(activeFrame, 1);
        activeFrame = Math.min(activeFrame, frames.length - 1);
        undoStack = [];
        renderFrame();
        window.Ultima.Sound.close();
      }
    });

    var flipStrip = el("div", { class: "flip-strip" }, [
      frameCounter,
      frameScroll,
      btnAddFrame,
      btnDupFrame,
      btnDelFrame,
      fpsSelect,
      btnOnion,
      btnPlay
    ]);

    container.appendChild(
      el("div", { class: "paint-layout" }, [
        toolbar,
        sizeBar,
        importBar,
        stageWrap,
        layerBar,
        el("div", { class: "paint-bottom" }, [swatches, flipStrip])
      ])
    );

    var resizeObserver = null;
    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(fitCanvasToStage);
      resizeObserver.observe(stageWrap);
    } else {
      window.addEventListener("resize", fitCanvasToStage);
    }

    updateSmoothingClasses();
    updateUndoRedoUI();
    renderFrame();
    requestAnimationFrame(fitCanvasToStage);

    if (activeProjectId) {
      window.Ultima.FS.readAsync(activeProjectId).then(function (full) {
        if (full && full.content) loadSunPaintProject(full.content);
      }).catch(function (err) {
        window.Ultima.OS.toast(err.message);
      });
    }

    return function () {
      stopPlay();
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", fitCanvasToStage);
    };
  }

  /* =====================================================================
     APP 4: SunView Photo Viewer
     ===================================================================== */
  function renderPhotos(container, args) {
    var activeId = (args && args.fileId) || null;
    var zoom = 1;

    var imgEl = el("img", { alt: "Preview" });
    var loaderEl = el("div", { html: window.Ultima.Logo.createSpinner(48), class: "hidden" });
    var stage = el("div", { class: "photos-stage" }, [loaderEl, imgEl]);
    var strip = el("div", { class: "photos-strip" });
    var titleLabel = el("span", { style: "font-weight:700;font-size:12px;" });

    function getImages() {
      return window.Ultima.FS.list("Pictures").filter(function (f) { return f.type === "image"; });
    }

    function step(delta) {
      var list = getImages();
      if (!list.length) return;
      var idx = list.findIndex(function (f) { return f.id === activeId; });
      if (idx === -1) idx = 0;
      idx = (idx + delta + list.length) % list.length;
      activeId = list[idx].id;
      zoom = 1;
      refresh();
      window.Ultima.Sound.click();
    }

    var toolbar = el("div", { class: "app-toolbar" }, [
      el("button", { type: "button", class: "ui-btn", html: "&larr; Prev", onClick: function () { step(-1); } }),
      el("button", { type: "button", class: "ui-btn", html: "Next &rarr;", onClick: function () { step(1); } }),
      el("button", { type: "button", class: "ui-btn", text: "Zoom -", onClick: function () { zoom = Math.max(0.5, zoom - 0.25); imgEl.style.transform = "scale(" + zoom + ")"; } }),
      el("button", { type: "button", class: "ui-btn", text: "Zoom +", onClick: function () { zoom = Math.min(2.5, zoom + 0.25); imgEl.style.transform = "scale(" + zoom + ")"; } }),
      el("button", {
        type: "button",
        class: "ui-btn ui-btn-primary",
        html: "&#128444; Set as Wallpaper",
        onClick: function () {
          if (!activeId) return;
          window.Ultima.FS.readAsync(activeId).then(function (f) {
            if (!f || !f.content) return;
            window.Ultima.OS.setCustomWallpaper(f.content);
            window.Ultima.Sound.save();
            window.Ultima.OS.toast("Wallpaper set! Default wallpapers stay safe in Settings.");
          });
        }
      }),
      titleLabel
    ]);

    function refresh() {
      var list = getImages();
      strip.innerHTML = "";
      if (!list.length) {
        imgEl.style.display = "none";
        loaderEl.classList.add("hidden");
        titleLabel.textContent = "No images in Pictures/";
        return;
      }
      var current = list.find(function (f) { return f.id === activeId; }) || list[0];
      activeId = current.id;
      titleLabel.textContent = current.name;

      if (current.content) {
        loaderEl.classList.add("hidden");
        imgEl.style.display = "block";
        imgEl.src = current.content;
        imgEl.style.transform = "scale(" + zoom + ")";
      } else {
        imgEl.style.display = "none";
        loaderEl.classList.remove("hidden");
        window.Ultima.FS.readAsync(current.id)
          .then(function () { refresh(); })
          .catch(function (err) {
            loaderEl.classList.add("hidden");
            window.Ultima.OS.toast(err.message);
          });
      }

      list.forEach(function (item) {
        var tb = el("button", {
          type: "button",
          class: "photos-thumb" + (item.id === activeId ? " active" : ""),
          title: item.name,
          onClick: function () {
            activeId = item.id;
            zoom = 1;
            refresh();
          }
        }, item.content ? el("img", { src: item.content, alt: item.name }) : el("span", { html: "&#128444;" }));
        strip.appendChild(tb);
      });
    }

    window.addEventListener("ultima:fs-change", refresh);
    container.appendChild(toolbar);
    container.appendChild(stage);
    container.appendChild(strip);
    refresh();

    return function () {
      window.removeEventListener("ultima:fs-change", refresh);
    };
  }

  /* =====================================================================
     APP 5: BoomBox Media Player
     ===================================================================== */
  function renderMedia(container, args) {
    var PLAYLIST_KEY = "ultimaos_playlists_v2";
    var activeId = (args && args.fileId) || null;
    var isPlaying = false;
    var audioEl = null;
    var vizRaf = null;
    var bars = new Array(24).fill(0.1);
    var loopMode = "all"; // "off" | "one" | "all"
    var shuffle = false;
    var activePlaylistId = "all";
    var playlists = loadPlaylists();

    function loadPlaylists() {
      try {
        var raw = localStorage.getItem(PLAYLIST_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {}
      return [];
    }

    function savePlaylists() {
      try { localStorage.setItem(PLAYLIST_KEY, JSON.stringify(playlists)); } catch (e) {}
    }

    var titleEl = el("div", { class: "media-track-title", text: "Select a track" });
    var subEl = el("div", { class: "media-track-sub", text: "Built-in synth demos & imported audio" });
    var vizCanvas = el("canvas", { class: "media-viz-canvas", width: 420, height: 68 });
    var vCtx = vizCanvas.getContext("2d");
    var playlistEl = el("div", { class: "media-playlist" });
    var plSelect = el("select", {
      class: "ui-select",
      onChange: function () {
        activePlaylistId = plSelect.value;
        renderPlaylist();
      }
    });
    var btnDelPl = el("button", {
      type: "button",
      class: "ui-btn ui-btn-danger hidden",
      text: "Del List",
      onClick: function () {
        if (activePlaylistId === "all") return;
        playlists = playlists.filter(function (p) { return p.id !== activePlaylistId; });
        activePlaylistId = "all";
        savePlaylists();
        renderPlaylistBar();
        renderPlaylist();
        window.Ultima.Sound.close();
      }
    });

    var btnLoopMode = el("button", {
      type: "button",
      class: "ui-btn active",
      html: "&#128257; Loop: All",
      onClick: function () {
        loopMode = loopMode === "off" ? "one" : loopMode === "one" ? "all" : "off";
        btnLoopMode.innerHTML = loopMode === "off" ? "&#128257; Loop: Off" : loopMode === "one" ? "&#128258; Loop: One" : "&#128257; Loop: All";
        btnLoopMode.classList.toggle("active", loopMode !== "off");
        window.Ultima.Sound.click();
      }
    });

    var btnShuffle = el("button", {
      type: "button",
      class: "ui-btn",
      html: "&#128256; Shuffle",
      onClick: function () {
        shuffle = !shuffle;
        btnShuffle.classList.toggle("active", shuffle);
        window.Ultima.Sound.click();
      }
    });

    var btnPlay = el("button", {
      type: "button",
      class: "ui-btn ui-btn-primary",
      html: "&#9654; Play",
      onClick: function () {
        if (isPlaying) stopAll();
        else startSelected();
      }
    });

    var volSlider = el("input", {
      type: "range",
      min: "0",
      max: "1",
      step: "0.05",
      value: String(window.Ultima.Sound.getVolume()),
      onInput: function () {
        var v = Number(volSlider.value);
        window.Ultima.Sound.setVolume(v);
        if (audioEl) audioEl.volume = v;
      }
    });

    function getAllTracks() {
      return window.Ultima.FS.list("Music").filter(function (f) {
        return f.type === "synth" || f.type === "audio" || f.type === "video";
      });
    }

    function getTracks() {
      var all = getAllTracks();
      if (activePlaylistId === "all") return all;
      var pl = playlists.find(function (p) { return p.id === activePlaylistId; });
      if (!pl) return all;
      return all.filter(function (t) { return pl.trackNames.indexOf(t.name) !== -1; });
    }

    function renderPlaylistBar() {
      plSelect.innerHTML = "";
      plSelect.appendChild(el("option", { value: "all", text: "All Music", selected: activePlaylistId === "all" ? "selected" : null }));
      playlists.forEach(function (pl) {
        plSelect.appendChild(el("option", {
          value: pl.id,
          text: pl.name + " (" + pl.trackNames.length + ")",
          selected: activePlaylistId === pl.id ? "selected" : null
        }));
      });
      btnDelPl.classList.toggle("hidden", activePlaylistId === "all");
    }

    function stopAll() {
      isPlaying = false;
      window.Ultima.Sound.stopSong();
      if (audioEl) {
        audioEl.pause();
        audioEl = null;
      }
      btnPlay.innerHTML = "&#9654; Play";
    }

    function pickNextTrackId(fromAutoEnd) {
      var tracks = getTracks();
      if (!tracks.length) return null;
      var idx = tracks.findIndex(function (t) { return t.id === activeId; });
      if (fromAutoEnd && loopMode === "one") return tracks[Math.max(0, idx)].id;
      if (shuffle && tracks.length > 1) {
        var choices = tracks.filter(function (t) { return t.id !== activeId; });
        return choices[Math.floor(Math.random() * choices.length)].id;
      }
      var nextIdx = idx + 1;
      if (nextIdx >= tracks.length) {
        if (fromAutoEnd && loopMode === "off") return null;
        nextIdx = 0;
      }
      return tracks[nextIdx].id;
    }

    function handleTrackEnded() {
      var nextId = pickNextTrackId(true);
      if (!nextId) {
        stopAll();
        return;
      }
      activeId = nextId;
      startSelected();
    }

    function startSelected() {
      var tracks = getTracks();
      if (!tracks.length) return;
      var trackMeta = tracks.find(function (t) { return t.id === activeId; }) || tracks[0];
      activeId = trackMeta.id;
      stopAll();
      titleEl.textContent = trackMeta.name;
      subEl.textContent = "Loading...";

      window.Ultima.FS.readAsync(trackMeta.id)
        .then(function (track) {
          if (!track) return;
          isPlaying = true;
          btnPlay.innerHTML = "&#9632; Stop";
          if (track.type === "synth") {
            subEl.textContent = "Playing chiptune synth demo (Web Audio)";
            window.Ultima.Sound.playSong(track.content, {
              loop: loopMode === "one",
              onEnded: handleTrackEnded
            });
          } else {
            subEl.textContent = "Playing media from UltimaOS/Music/";
            audioEl = new Audio(track.content);
            audioEl.volume = window.Ultima.Sound.getVolume();
            audioEl.loop = loopMode === "one";
            audioEl.onended = handleTrackEnded;
            audioEl.play().catch(function () {
              window.Ultima.OS.toast("Could not play this media format.");
              stopAll();
            });
          }
          renderPlaylist();
        })
        .catch(function (err) {
          subEl.textContent = "Error loading track.";
          window.Ultima.OS.toast(err.message);
        });
    }

    function renderPlaylist() {
      var tracks = getTracks();
      playlistEl.innerHTML = "";
      if (!tracks.length) {
        playlistEl.appendChild(el("div", {
          class: "explorer-empty",
          text: activePlaylistId === "all"
            ? "No tracks yet. Drop an MP3/WAV into UltimaOS/Music/ or export from VoxDAW!"
            : "This playlist is empty. Switch to All Music and click '+ PL' on any track!"
        }));
        return;
      }
      if (!activeId || !tracks.some(function (t) { return t.id === activeId; })) {
        activeId = tracks[0].id;
      }
      tracks.forEach(function (t) {
        var rowWrap = el("div", { class: "media-row-wrap" });
        var row = el("button", {
          type: "button",
          class: "media-track-row" + (t.id === activeId ? " active" : ""),
          onClick: function () {
            activeId = t.id;
            startSelected();
          }
        }, [
          el("span", { text: (t.type === "synth" ? "♪ " : "♫ ") + t.name }),
          el("span", { text: t.type === "synth" ? "Synth" : "File", style: "opacity:0.7;font-size:10px;" })
        ]);
        rowWrap.appendChild(row);

        if (activePlaylistId === "all" && playlists.length > 0) {
          rowWrap.appendChild(el("button", {
            type: "button",
            class: "media-row-act",
            text: "+ PL",
            title: "Add to playlist",
            onClick: function () {
              var names = playlists.map(function (p, i) { return (i + 1) + ". " + p.name; }).join("\n");
              var pick = window.prompt("Add '" + t.name + "' to which playlist?\n" + names, "1");
              var idx = parseInt(pick, 10) - 1;
              if (isNaN(idx) || !playlists[idx]) return;
              if (playlists[idx].trackNames.indexOf(t.name) === -1) {
                playlists[idx].trackNames.push(t.name);
                savePlaylists();
                renderPlaylistBar();
                window.Ultima.Sound.save();
                window.Ultima.OS.toast("Added to " + playlists[idx].name + "!");
              }
            }
          }));
        } else if (activePlaylistId !== "all") {
          rowWrap.appendChild(el("button", {
            type: "button",
            class: "media-row-act",
            text: "×",
            title: "Remove from playlist",
            onClick: function () {
              var pl = playlists.find(function (p) { return p.id === activePlaylistId; });
              if (!pl) return;
              pl.trackNames = pl.trackNames.filter(function (nm) { return nm !== t.name; });
              savePlaylists();
              renderPlaylistBar();
              renderPlaylist();
            }
          }));
        }
        playlistEl.appendChild(rowWrap);
      });
      var cur = tracks.find(function (t) { return t.id === activeId; });
      if (cur && !isPlaying) titleEl.textContent = cur.name;
    }

    function drawViz() {
      var w = vizCanvas.width, h = vizCanvas.height;
      vCtx.clearRect(0, 0, w, h);
      var energy = isPlaying ? Math.max(0.28, window.Ultima.Sound.getLevel() || 0.5) : 0.06;
      var bw = w / bars.length;
      for (var i = 0; i < bars.length; i++) {
        var target = isPlaying
          ? (0.18 + Math.abs(Math.sin(Date.now() * 0.006 + i * 0.55)) * energy * 0.82)
          : 0.06;
        bars[i] += (target - bars[i]) * 0.28;
        var bh = Math.max(4, bars[i] * (h - 6));
        var grad = vCtx.createLinearGradient(0, h - bh, 0, h);
        grad.addColorStop(0, "#ffe46b");
        grad.addColorStop(0.6, "#f5a623");
        grad.addColorStop(1, "#4c9a42");
        vCtx.fillStyle = grad;
        vCtx.fillRect(i * bw + 2, h - bh, bw - 4, bh);
      }
      vizRaf = requestAnimationFrame(drawViz);
    }

    container.appendChild(
      el("div", { class: "media-layout" }, [
        el("div", { class: "media-viz-wrap" }, [
          el("div", { class: "media-now-playing" }, [
            el("div", {}, [titleEl, subEl]),
            el("span", { html: "&#127925;", style: "font-size:22px;" })
          ]),
          vizCanvas
        ]),
        el("div", { class: "media-controls" }, [
          btnPlay,
          el("button", {
            type: "button",
            class: "ui-btn",
            html: "Next &#9654;&#9654;",
            onClick: function () {
              var nextId = pickNextTrackId(false);
              if (!nextId) return;
              activeId = nextId;
              startSelected();
            }
          }),
          btnLoopMode,
          btnShuffle,
          el("span", { text: "Vol:", style: "font-size:11px;margin-left:auto;" }),
          volSlider
        ]),
        el("div", { class: "media-pl-bar" }, [
          plSelect,
          el("button", {
            type: "button",
            class: "ui-btn",
            text: "+ New Playlist",
            onClick: function () {
              var name = window.prompt("New playlist name:", "Favorites");
              if (!name || !name.trim()) return;
              var pl = { id: "pl_" + Date.now().toString(36), name: name.trim(), trackNames: [] };
              playlists.push(pl);
              savePlaylists();
              activePlaylistId = "all";
              renderPlaylistBar();
              renderPlaylist();
              window.Ultima.Sound.save();
              window.Ultima.OS.toast("Created playlist '" + pl.name + "'! Click '+ PL' on tracks to add.");
            }
          }),
          btnDelPl
        ]),
        playlistEl
      ])
    );

    window.addEventListener("ultima:fs-change", renderPlaylist);
    renderPlaylistBar();
    renderPlaylist();
    drawViz();

    return function () {
      window.removeEventListener("ultima:fs-change", renderPlaylist);
      stopAll();
      if (vizRaf) cancelAnimationFrame(vizRaf);
    };
  }

  /* =====================================================================
     APP 6: Settings & Boot Lab (+ Live Google Drive Path B Setup)
     ===================================================================== */
  function renderSettings(container, args) {
    var activeTab = (args && args.tab) || "appearance";
    var body = el("div", { class: "settings-wrap" });

    var tabs = [
      { id: "appearance", label: "Appearance" },
      { id: "boot", label: "Boot Lab" },
      { id: "drive", label: "Google Drive" }
    ];

    var tabBar = el("div", { class: "settings-tabs" });

    function renderTabBar() {
      tabBar.innerHTML = "";
      tabs.forEach(function (t) {
        tabBar.appendChild(el("button", {
          type: "button",
          class: "ui-btn" + (t.id === activeTab ? " active" : ""),
          text: t.label,
          onClick: function () {
            activeTab = t.id;
            window.Ultima.Sound.click();
            renderTabBar();
            renderBody();
          }
        }));
      });
    }

    function renderBody() {
      body.innerHTML = "";
      var s = window.Ultima.OS.getSettings();

      if (activeTab === "appearance") {
        var themes = [
          { id: "sunflower-sky", name: "Sunflower Sky", bg: "linear-gradient(90deg, #2b83e3, #f7c948)" },
          { id: "golden-meadow", name: "Golden Meadow", bg: "linear-gradient(90deg, #4c9a42, #f4c14e)" },
          { id: "dsi-classic", name: "DSi Classic", bg: "linear-gradient(90deg, #edf2f7, #4ca3e3)" }
        ];
        var themeGrid = el("div", { class: "theme-grid" });
        themes.forEach(function (th) {
          themeGrid.appendChild(el("button", {
            type: "button",
            class: "choice-card" + (s.theme === th.id ? " active" : ""),
            onClick: function () {
              window.Ultima.OS.setTheme(th.id);
              window.Ultima.Sound.click();
              renderBody();
            }
          }, [
            el("div", { class: "choice-swatch", style: "background:" + th.bg }),
            el("div", { text: th.name })
          ]));
        });

        var wallpapers = [
          { id: "sunny-meadow", name: "Sunny Meadow", bg: "linear-gradient(180deg, #2b83e3, #8ed167)" },
          { id: "sunflower-grid", name: "Sunflower Grid", bg: "linear-gradient(135deg, #fff6dc, #ffd870)" },
          { id: "pixel-clouds", name: "Pixel Clouds", bg: "linear-gradient(180deg, #5eaef6, #ffe9b3)" },
          { id: "starry-dusk", name: "Starry Dusk", bg: "linear-gradient(180deg, #1b224f, #e8a45c)" }
        ];
        var wpGrid = el("div", { class: "theme-grid" });
        wallpapers.forEach(function (wp) {
          wpGrid.appendChild(el("button", {
            type: "button",
            class: "choice-card" + (s.wallpaper === wp.id && !s.customWallpaper ? " active" : ""),
            onClick: function () {
              window.Ultima.OS.setWallpaper(wp.id);
              window.Ultima.Sound.click();
              renderBody();
            }
          }, [
            el("div", { class: "choice-swatch", style: "background:" + wp.bg }),
            el("div", { text: wp.name })
          ]));
        });

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Window Theme" }),
          themeGrid
        ]));
        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Desktop Wallpaper" }),
          el("div", {
            style: "font-size:11px;color:var(--text-muted);",
            text: "All 4 built-in wallpapers are also saved as PNGs in Pictures/ so you can view them in SunView!"
          }),
          wpGrid,
          el("button", {
            type: "button",
            class: "ui-btn",
            style: "align-self:flex-start;",
            html: "&#128444; Save 4 Default Wallpapers to Pictures/",
            onClick: function () {
              window.Ultima.FS.saveDefaultWallpapersAsync()
                .then(function (res) {
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Added " + res.added + " wallpaper PNG(s) to Pictures/ (" + res.skipped + " already there).");
                })
                .catch(function (err) { window.Ultima.OS.toast(err.message); });
            }
          })
        ]));
        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Layout & Sound" }),
          el("div", { class: "settings-row" }, [
            el("span", { text: "Current OS Layout:" }),
            el("div", { style: "display:flex;gap:6px;" }, [
              el("button", {
                type: "button",
                class: "ui-btn" + (window.Ultima.OS.getMode() === "xp" ? " active" : ""),
                text: "XP Desktop",
                onClick: function () { window.Ultima.OS.setMode("xp"); }
              }),
              el("button", {
                type: "button",
                class: "ui-btn" + (window.Ultima.OS.getMode() === "dsi" ? " active" : ""),
                text: "DSi Handheld",
                onClick: function () { window.Ultima.OS.setMode("dsi"); }
              })
            ])
          ]),
          el("div", { class: "settings-row" }, [
            el("span", { text: "UI Sound Effects & Boot Chime:" }),
            el("button", {
              type: "button",
              class: "ui-btn" + (s.soundEnabled ? " active" : ""),
              text: s.soundEnabled ? "Sound: ON" : "Sound: OFF",
              onClick: function () {
                window.Ultima.OS.toggleSound();
                renderBody();
              }
            })
          ])
        ]));
      }

      if (activeTab === "boot") {
        var bc = s.bootConfig;
        var waveLbl = el("span", { text: bc.waveStepMs + " ms / petal" });
        var cycLbl = el("span", { text: bc.cycles + " loop(s)" });
        var holdLbl = el("span", { text: bc.sunburstHoldMs + " ms" });

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Star Boot Animation Timing Lab (from notes2.gif)" }),
          el("div", { style: "display:flex;align-items:center;gap:12px;" }, [
            el("div", { html: window.Ultima.Logo.createSpinner(60) }),
            el("div", {
              style: "font-size:12px;color:var(--text-muted);line-height:1.45;",
              text: "Tweak the clockwise octagon wave speed, number of loops, and sunburst pop hold time — then hit Preview to test it live!"
            })
          ]),
          el("div", { class: "settings-row" }, [
            el("label", { text: "Petal Wave Speed:" }),
            waveLbl
          ]),
          el("input", {
            type: "range", min: "55", max: "240", step: "5", value: String(bc.waveStepMs),
            onInput: function (e) {
              bc.waveStepMs = Number(e.target.value);
              waveLbl.textContent = bc.waveStepMs + " ms / petal";
              window.Ultima.OS.saveBootConfig(bc);
            }
          }),
          el("div", { class: "settings-row" }, [
            el("label", { text: "Loading Spin Loops:" }),
            cycLbl
          ]),
          el("input", {
            type: "range", min: "1", max: "4", step: "1", value: String(bc.cycles),
            onInput: function (e) {
              bc.cycles = Number(e.target.value);
              cycLbl.textContent = bc.cycles + " loop(s)";
              window.Ultima.OS.saveBootConfig(bc);
            }
          }),
          el("div", { class: "settings-row" }, [
            el("label", { text: "Sunburst Hold Time:" }),
            holdLbl
          ]),
          el("input", {
            type: "range", min: "450", max: "2200", step: "50", value: String(bc.sunburstHoldMs),
            onInput: function (e) {
              bc.sunburstHoldMs = Number(e.target.value);
              holdLbl.textContent = bc.sunburstHoldMs + " ms";
              window.Ultima.OS.saveBootConfig(bc);
            }
          }),
          el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;align-items:center;" }, [
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-primary",
              style: "padding:7px 14px;",
              html: "&#10024; Preview Boot Screen Now",
              onClick: function () { window.Ultima.OS.replayBoot(); }
            }),
            el("button", {
              type: "button",
              class: "ui-btn",
              style: "padding:7px 14px;",
              html: "&#9211; Test Full Power-On",
              onClick: function () { window.Ultima.OS.powerOff(); }
            })
          ])
        ]));
      }

      if (activeTab === "drive") {
        var drive = window.Ultima.Drive;
        var connected = drive && drive.isConnected();
        var supported = drive && drive.isSupportedOrigin();
        var user = connected ? drive.getUser() : { email: "" };

        var statusCard = el("div", { class: "settings-card" });
        statusCard.appendChild(el("div", { class: "settings-row" }, [
          el("h3", { text: "Google Drive Sandbox (Path B • drive.file)" }),
          el("span", {
            class: "drive-status-pill" + (connected ? " is-connected" : ""),
            html: connected ? "&#9679; Connected" : "&#9679; Local Mode"
          })
        ]));

        if (!supported) {
          statusCard.appendChild(el("div", {
            class: "drive-setup-banner",
            html:
              "<b>Heads up:</b> Google Sign-In doesn't work when opened directly via <code>file://</code>.<br/>" +
              "To connect your real Google Drive, double-click <b><code>Start UltimaOS (v2).bat</code></b> inside the <code>v2/</code> folder so it opens at <code>http://localhost:8080</code>!"
          }));
        }

        if (connected) {
          statusCard.appendChild(el("div", {
            style: "font-size:12px;line-height:1.5;color:var(--text-main);",
            html:
              "Signed in as <b>" + (user.email || "Google User") + "</b>.<br/>" +
              "Every file you create, save, or drop is stored safely inside your own Google Drive's <b><code>UltimaOS/</code></b> folder (" + window.Ultima.FS.count() + " synced file(s)). " +
              "Google blocks UltimaOS from seeing or touching anything else in your Drive!"
          }));

          var btnMigrate = el("button", {
            type: "button",
            class: "ui-btn ui-btn-primary",
            html: "&#9729; Upload Local Files to Drive",
            onClick: function () {
              btnMigrate.disabled = true;
              btnMigrate.textContent = "Uploading...";
              window.Ultima.FS.migrateLocalToDrive()
                .then(function (res) {
                  btnMigrate.disabled = false;
                  btnMigrate.innerHTML = "&#9729; Upload Local Files to Drive";
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Uploaded " + res.uploaded + " file(s) to Drive (" + res.skipped + " skipped).");
                  renderBody();
                })
                .catch(function (err) {
                  btnMigrate.disabled = false;
                  btnMigrate.innerHTML = "&#9729; Upload Local Files to Drive";
                  window.Ultima.OS.toast(err.message);
                });
            }
          });

          statusCard.appendChild(el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;" }, [
            el("button", {
              type: "button",
              class: "ui-btn",
              html: "&#8635; Sync Now",
              onClick: function () {
                window.Ultima.FS.syncFromDrive()
                  .then(function () {
                    window.Ultima.Sound.save();
                    window.Ultima.OS.toast("Drive synced!");
                    renderBody();
                  })
                  .catch(function (err) { window.Ultima.OS.toast(err.message); });
              }
            }),
            btnMigrate,
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-danger",
              text: "Sign Out",
              onClick: function () {
                drive.disconnect();
                window.Ultima.OS.toast("Signed out — back in Local Mode.");
                renderBody();
              }
            })
          ]));
        } else {
          var clientIdInput = el("input", {
            class: "ui-input",
            type: "text",
            placeholder: "Paste OAuth Client ID (e.g. 12345-abc.apps.googleusercontent.com)",
            value: drive ? drive.getSavedClientId() : "",
            style: "width:100%;"
          });
          var btnConnect = el("button", {
            type: "button",
            class: "ui-btn ui-btn-primary",
            style: "align-self:flex-start;padding:7px 14px;",
            html: "&#9729; Sign in with Google",
            onClick: function () {
              btnConnect.disabled = true;
              btnConnect.textContent = "Connecting...";
              drive.connect(clientIdInput.value)
                .then(function (info) {
                  return window.Ultima.FS.syncFromDrive().then(function () { return info; });
                })
                .then(function (info) {
                  window.Ultima.Sound.save();
                  window.Ultima.OS.toast("Connected to Google Drive" + (info.email ? " as " + info.email : "") + "!");
                  renderBody();
                })
                .catch(function (err) {
                  btnConnect.disabled = false;
                  btnConnect.innerHTML = "&#9729; Sign in with Google";
                  window.Ultima.Sound.error();
                  window.Ultima.OS.toast(err.message);
                });
            }
          });

          statusCard.appendChild(el("div", {
            style: "font-size:12px;line-height:1.45;color:var(--text-muted);",
            html: "Currently using <b>Local Browser Storage</b> (" + window.Ultima.FS.count() + " file(s)). Paste your free Google OAuth Client ID below to connect your real <code>UltimaOS/</code> Drive folder:"
          }));
          statusCard.appendChild(clientIdInput);
          statusCard.appendChild(el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;align-items:center;" }, [
            btnConnect,
            el("button", {
              type: "button",
              class: "ui-btn ui-btn-danger",
              text: "Reset Local Demo Files",
              onClick: function () {
                window.Ultima.FS.resetDemo();
                window.Ultima.OS.toast("Demo files restored!");
                renderBody();
              }
            })
          ]));
        }

        body.appendChild(statusCard);

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "One-Time Free Google Cloud Setup (5 Steps)" }),
          el("ol", {
            class: "drive-steps",
            html:
              "<li>Open <b>console.cloud.google.com</b> &rarr; create a free project named <code>UltimaOS</code>.</li>" +
              "<li>Go to <b>APIs &amp; Services &rarr; Library</b> &rarr; enable <b>Google Drive API</b>.</li>" +
              "<li>Go to <b>Google Auth Platform / OAuth consent screen</b> &rarr; choose <b>External</b>, fill app name + your email, add scope <code>.../auth/drive.file</code>, and add your own Google email under <b>Test users</b>.</li>" +
              "<li>Go to <b>Credentials &rarr; Create Credentials &rarr; OAuth client ID</b> &rarr; choose <b>Web application</b> &rarr; under <b>Authorized JavaScript origins</b> add <code>http://localhost:8080</code>.</li>" +
              "<li>Copy the generated <b>Client ID</b>, paste it above, and click <b>Sign in with Google</b>!</li>"
          })
        ]));

        body.appendChild(el("div", { class: "settings-card" }, [
          el("h3", { text: "Coming Soon — Big Studio Cartridges" }),
          el("div", { class: "roadmap-grid" }, [
            el("div", {
              class: "roadmap-card",
              html: "<b>&#127916; SunMovie Maker</b><br/>Timeline clip cutter, classic blue title cards, video export."
            }),
            el("div", {
              class: "roadmap-card",
              html: "<b>&#127929; VoxDAW Synth (LIVE!)</b><br/>Multi-track piano roll + formant &amp; custom vocal sample synth + WAV export!"
            }),
            el("div", {
              class: "roadmap-card",
              html: "<b>&#129482; PolyStudio 3D</b><br/>Scaled-back low-poly modeler &amp; MMD-style bone posing animator."
            })
          ])
        ]));
      }
    }

    container.appendChild(tabBar);
    container.appendChild(body);
    renderTabBar();
    renderBody();
  }

  window.Ultima.Apps = {
    explorer: {
      id: "explorer",
      name: "SunExplorer",
      tagline: "Browse & organize files inside your UltimaOS/ sandbox.",
      iconSvg: ICONS.explorer,
      defaultSize: { w: 660, h: 430 },
      render: renderExplorer
    },
    notes: {
      id: "notes",
      name: "SunNotes",
      tagline: "Notepad with File menu (New / Open / Save / Save As).",
      iconSvg: ICONS.notes,
      defaultSize: { w: 500, h: 360 },
      render: renderNotes
    },
    paint: {
      id: "paint",
      name: "SunPaint",
      tagline: "Flipnote 3-layer paint, bucket fill & GIF export!",
      iconSvg: ICONS.paint,
      defaultSize: { w: 660, h: 540 },
      render: renderPaint
    },
    voxdaw: {
      id: "voxdaw",
      name: "VoxDAW",
      tagline: "Multi-track piano roll DAW + vocal synth & WAV export!",
      iconSvg: ICONS.voxdaw,
      defaultSize: { w: 780, h: 520 },
      render: function (container, args) {
        return window.Ultima.VoxDAW.render(container, args);
      }
    },
    photos: {
      id: "photos",
      name: "SunView",
      tagline: "View drawings, animated GIFs & photos, or set wallpaper.",
      iconSvg: ICONS.photos,
      defaultSize: { w: 560, h: 430 },
      render: renderPhotos
    },
    media: {
      id: "media",
      name: "BoomBox",
      tagline: "Loop, shuffle, playlists & visualizer for your music!",
      iconSvg: ICONS.media,
      defaultSize: { w: 480, h: 430 },
      render: renderMedia
    },
    minesweeper: {
      id: "minesweeper",
      name: "SunSweeper",
      tagline: "Classic Minesweeper with safe first click & Flag Mode!",
      iconSvg: ICONS.minesweeper,
      defaultSize: { w: 460, h: 490 },
      render: function (container) {
        return window.Ultima.Games.renderMinesweeper(container);
      }
    },
    solitaire: {
      id: "solitaire",
      name: "SunSolitaire",
      tagline: "Cozy Klondike Solitaire with Undo & Auto-Foundation!",
      iconSvg: ICONS.solitaire,
      defaultSize: { w: 660, h: 520 },
      render: function (container) {
        return window.Ultima.Games.renderSolitaire(container);
      }
    },
    settings: {
      id: "settings",
      name: "Settings",
      tagline: "Google Drive sync, themes, wallpapers & Boot Lab!",
      iconSvg: ICONS.settings,
      defaultSize: { w: 540, h: 490 },
      render: renderSettings
    }
  };
})();
