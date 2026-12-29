(() => {
  "use strict";

  const STORAGE_KEY = "day-notes-state-v1";
  const COLORS = ["butter", "peach", "sage", "sky", "blush"];
  const TIME_SLOTS = [
    { id: "morning", label: "Morning" },
    { id: "afternoon", label: "Afternoon" },
    { id: "evening", label: "Evening" },
    { id: "anytime", label: "Anytime" },
  ];

  // App state
  let state = loadState();
  let activeTab = "wishlist";
  let selectedColor = "butter";
  let selectedSlot = "morning";
  let draggingNoteId = null;
  let pendingSharedNotes = null;
  let toastTimer = null;

  // DOM references
  const els = {
    todayDateLabel: document.getElementById("today-date-label"),
    sharePlanBtn: document.getElementById("share-plan-btn"),
    menuToggleBtn: document.getElementById("menu-toggle-btn"),
    appMenu: document.getElementById("app-menu"),
    rolloverBtn: document.getElementById("rollover-btn"),
    clearDoneBtn: document.getElementById("clear-done-btn"),
    resetAllBtn: document.getElementById("reset-all-btn"),

    shareBanner: document.getElementById("share-banner"),
    shareBannerText: document.getElementById("share-banner-text"),
    shareMergeBtn: document.getElementById("share-merge-btn"),
    shareReplaceBtn: document.getElementById("share-replace-btn"),
    shareDismissBtn: document.getElementById("share-dismiss-btn"),

    wishlistForm: document.getElementById("wishlist-form"),
    wishlistInput: document.getElementById("wishlist-input"),
    wishlistSwatches: document.getElementById("wishlist-swatches"),
    wishlistList: document.getElementById("wishlist-list"),

    todayForm: document.getElementById("today-form"),
    todayInput: document.getElementById("today-input"),
    todaySlotPicker: document.getElementById("today-slot-picker"),
    todaySections: document.getElementById("today-sections"),
    todayProgress: document.getElementById("today-progress"),

    backlogForm: document.getElementById("backlog-form"),
    backlogInput: document.getElementById("backlog-input"),
    backlogList: document.getElementById("backlog-list"),

    countWishlist: document.getElementById("count-wishlist"),
    countToday: document.getElementById("count-today"),
    countBacklog: document.getElementById("count-backlog"),

    badgeWishlist: document.getElementById("badge-wishlist"),
    badgeToday: document.getElementById("badge-today"),
    badgeBacklog: document.getElementById("badge-backlog"),

    lanes: {
      wishlist: document.getElementById("lane-wishlist"),
      today: document.getElementById("lane-today"),
      backlog: document.getElementById("lane-backlog"),
    },
    tabs: Array.from(document.querySelectorAll(".tab-btn")),
    toast: document.getElementById("toast"),
  };

  /* ------------------------------------------------------------------------
     State & Persistence
     ------------------------------------------------------------------------ */

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { notes: [] };
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.notes)) return { notes: [] };
      return { notes: parsed.notes.map(normalizeNote).filter(Boolean) };
    } catch {
      return { notes: [] };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("Could not save locally (storage full)");
    }
  }

  function normalizeNote(note) {
    if (!note || typeof note.text !== "string") return null;
    const text = note.text.trim();
    if (!text) return null;
    return {
      id: typeof note.id === "string" && note.id ? note.id : createId(),
      text,
      bucket: ["wishlist", "today", "backlog"].includes(note.bucket) ? note.bucket : "wishlist",
      slot: TIME_SLOTS.some((s) => s.id === note.slot) ? note.slot : "anytime",
      color: COLORS.includes(note.color) ? note.color : "butter",
      done: Boolean(note.done),
      createdAt: typeof note.createdAt === "number" ? note.createdAt : Date.now(),
    };
  }

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID().slice(0, 8);
    }
    return Math.random().toString(36).slice(2, 10);
  }

  /* ------------------------------------------------------------------------
     Mutations
     ------------------------------------------------------------------------ */

  function addNote(text, bucket, options = {}) {
    const clean = text.trim();
    if (!clean) return;

    const note = {
      id: createId(),
      text: clean,
      bucket,
      slot: options.slot || "anytime",
      color: options.color || selectedColor,
      done: false,
      createdAt: Date.now(),
    };

    state.notes.push(note);
    saveState();
    render();
  }

  function moveNote(id, targetBucket, targetSlot) {
    const idx = state.notes.findIndex((n) => n.id === id);
    if (idx === -1) return;

    const [note] = state.notes.splice(idx, 1);
    note.bucket = targetBucket;
    if (targetSlot) {
      note.slot = targetSlot;
    } else if (targetBucket === "today" && !note.slot) {
      note.slot = "anytime";
    }
    if (targetBucket !== "today") {
      note.done = false;
    }

    state.notes.push(note);
    saveState();
    render();

    const labels = { wishlist: "Wish List", today: "Today", backlog: "Tomorrow+" };
    showToast(`Moved to ${labels[targetBucket]}`);
  }

  function updateNoteSlot(id, newSlot) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    note.slot = newSlot;
    saveState();
    render();
  }

  function toggleNoteDone(id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    note.done = !note.done;
    saveState();
    render();
  }

  function updateNoteText(id, nextText) {
    const clean = nextText.trim();
    if (!clean) {
      deleteNote(id);
      return;
    }
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    note.text = clean;
    saveState();
    render();
  }

  function deleteNote(id) {
    state.notes = state.notes.filter((n) => n.id !== id);
    saveState();
    render();
  }

  function reorderNoteInGroup(id, direction) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;

    const siblings = state.notes.filter(
      (n) => n.bucket === note.bucket && (note.bucket !== "today" || n.slot === note.slot)
    );
    const pos = siblings.findIndex((n) => n.id === id);
    const swapPos = pos + direction;
    if (swapPos < 0 || swapPos >= siblings.length) return;

    const other = siblings[swapPos];
    const idxA = state.notes.indexOf(note);
    const idxB = state.notes.indexOf(other);
    state.notes[idxA] = other;
    state.notes[idxB] = note;
    saveState();
    render();
  }

  /* ------------------------------------------------------------------------
     Rendering
     ------------------------------------------------------------------------ */

  function render() {
    const wishlist = state.notes.filter((n) => n.bucket === "wishlist");
    const today = state.notes.filter((n) => n.bucket === "today");
    const backlog = state.notes.filter((n) => n.bucket === "backlog");

    // Counts & badges
    els.countWishlist.textContent = wishlist.length;
    els.countToday.textContent = today.length;
    els.countBacklog.textContent = backlog.length;

    els.badgeWishlist.textContent = wishlist.length || "";
    els.badgeToday.textContent = today.filter((n) => !n.done).length || "";
    els.badgeBacklog.textContent = backlog.length || "";

    const doneCount = today.filter((n) => n.done).length;
    els.todayProgress.textContent = today.length > 0 ? `${doneCount} / ${today.length} done` : "";

    renderWishlist(wishlist);
    renderToday(today);
    renderBacklog(backlog);
  }

  function renderWishlist(notes) {
    els.wishlistList.innerHTML = "";
    if (notes.length === 0) {
      els.wishlistList.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <strong>Your sticky pad is clear</strong>
          Write down everything you want to do first — then move the best ones into Today or Tomorrow+.
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();
    notes.forEach((note) => {
      const card = document.createElement("article");
      card.className = `sticky-note note-${note.color}`;
      card.draggable = true;
      card.dataset.noteId = note.id;

      card.addEventListener("dragstart", (e) => handleDragStart(e, note.id, card));
      card.addEventListener("dragend", () => handleDragEnd(card));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "note-delete-btn";
      delBtn.setAttribute("aria-label", "Delete note");
      delBtn.innerHTML = iconClose();
      delBtn.addEventListener("click", () => deleteNote(note.id));

      const textEl = document.createElement("div");
      textEl.className = "note-text";
      textEl.textContent = note.text;
      textEl.title = "Tap to edit";
      textEl.addEventListener("click", () => startInlineEdit(textEl, note));

      const actions = document.createElement("div");
      actions.className = "sticky-actions";

      const toTodayBtn = document.createElement("button");
      toTodayBtn.type = "button";
      toTodayBtn.className = "pill-action primary";
      toTodayBtn.textContent = "→ Today";
      toTodayBtn.addEventListener("click", () => moveNote(note.id, "today", selectedSlot));

      const toBacklogBtn = document.createElement("button");
      toBacklogBtn.type = "button";
      toBacklogBtn.className = "pill-action";
      toBacklogBtn.textContent = "→ Tomorrow+";
      toBacklogBtn.addEventListener("click", () => moveNote(note.id, "backlog"));

      actions.append(toTodayBtn, toBacklogBtn);
      card.append(delBtn, textEl, actions);
      fragment.appendChild(card);
    });

    els.wishlistList.appendChild(fragment);
  }

  function renderToday(notes) {
    els.todaySections.innerHTML = "";
    const fragment = document.createDocumentFragment();

    TIME_SLOTS.forEach((slot) => {
      const slotNotes = notes.filter((n) => n.slot === slot.id);
      const section = document.createElement("div");
      section.className = "time-section";
      section.dataset.bucket = "today";
      section.dataset.slot = slot.id;

      attachDropHandlers(section, "today", slot.id);

      const header = document.createElement("div");
      header.className = "time-section-header";
      header.innerHTML = `<span class="time-section-label">${slot.label}</span>`;
      if (slotNotes.length > 0) {
        const countSpan = document.createElement("span");
        countSpan.className = "lane-count";
        countSpan.textContent = slotNotes.length;
        header.appendChild(countSpan);
      }

      const list = document.createElement("div");
      list.className = "plan-list";

      if (slotNotes.length === 0) {
        const empty = document.createElement("div");
        empty.className = "slot-empty";
        empty.textContent = "Nothing planned here yet";
        list.appendChild(empty);
      } else {
        slotNotes.forEach((note, idx) => {
          list.appendChild(createTodayCard(note, idx, slotNotes.length));
        });
      }

      section.append(header, list);
      fragment.appendChild(section);
    });

    els.todaySections.appendChild(fragment);
  }

  function createTodayCard(note, idx, total) {
    const card = document.createElement("article");
    card.className = `plan-card${note.done ? " is-done" : ""}`;
    card.draggable = true;
    card.dataset.noteId = note.id;

    card.addEventListener("dragstart", (e) => handleDragStart(e, note.id, card));
    card.addEventListener("dragend", () => handleDragEnd(card));

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "check-btn";
    checkBtn.setAttribute("aria-label", note.done ? "Mark as not done" : "Mark as done");
    checkBtn.innerHTML = note.done ? iconCheck() : "";
    checkBtn.addEventListener("click", () => toggleNoteDone(note.id));

    const body = document.createElement("div");
    body.className = "plan-card-body";

    const top = document.createElement("div");
    top.className = "plan-card-top";

    const textEl = document.createElement("div");
    textEl.className = "plan-card-text";
    textEl.textContent = note.text;
    textEl.title = "Tap to edit";
    textEl.addEventListener("click", () => startInlineEdit(textEl, note));

    const dot = document.createElement("span");
    dot.className = `color-dot dot-${note.color}`;
    dot.setAttribute("aria-hidden", "true");

    top.append(textEl, dot);

    const controls = document.createElement("div");
    controls.className = "plan-card-controls";

    const moves = document.createElement("div");
    moves.className = "plan-card-moves";

    // Time slot dropdown for quick mobile reassignment
    const slotSelect = document.createElement("select");
    slotSelect.className = "slot-select";
    slotSelect.setAttribute("aria-label", "Change time of day");
    TIME_SLOTS.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.label;
      if (s.id === note.slot) opt.selected = true;
      slotSelect.appendChild(opt);
    });
    slotSelect.addEventListener("change", (e) => updateNoteSlot(note.id, e.target.value));

    const toBacklogBtn = document.createElement("button");
    toBacklogBtn.type = "button";
    toBacklogBtn.className = "pill-action";
    toBacklogBtn.textContent = "Tomorrow+";
    toBacklogBtn.title = "Move to Tomorrow+ backlog";
    toBacklogBtn.addEventListener("click", () => moveNote(note.id, "backlog"));

    const toWishBtn = document.createElement("button");
    toWishBtn.type = "button";
    toWishBtn.className = "pill-action";
    toWishBtn.textContent = "Wish List";
    toWishBtn.title = "Move back to Wish List";
    toWishBtn.addEventListener("click", () => moveNote(note.id, "wishlist"));

    moves.append(slotSelect, toBacklogBtn, toWishBtn);

    const orderBtns = document.createElement("div");
    orderBtns.className = "plan-card-moves";

    if (idx > 0) {
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "mini-icon-btn";
      upBtn.setAttribute("aria-label", "Move up");
      upBtn.innerHTML = iconArrowUp();
      upBtn.addEventListener("click", () => reorderNoteInGroup(note.id, -1));
      orderBtns.appendChild(upBtn);
    }

    if (idx < total - 1) {
      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "mini-icon-btn";
      downBtn.setAttribute("aria-label", "Move down");
      downBtn.innerHTML = iconArrowDown();
      downBtn.addEventListener("click", () => reorderNoteInGroup(note.id, 1));
      orderBtns.appendChild(downBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-icon-btn danger";
    delBtn.setAttribute("aria-label", "Delete note");
    delBtn.innerHTML = iconClose();
    delBtn.addEventListener("click", () => deleteNote(note.id));
    orderBtns.appendChild(delBtn);

    controls.append(moves, orderBtns);
    body.append(top, controls);
    card.append(checkBtn, body);
    return card;
  }

  function renderBacklog(notes) {
    els.backlogList.innerHTML = "";
    if (notes.length === 0) {
      els.backlogList.innerHTML = `
        <div class="empty-state">
          <strong>Tomorrow+ is empty</strong>
          Park overflow from Today here, or add things you want to tackle later.
        </div>
      `;
      return;
    }

    const fragment = document.createDocumentFragment();
    notes.forEach((note, idx) => {
      const card = document.createElement("article");
      card.className = "plan-card";
      card.draggable = true;
      card.dataset.noteId = note.id;

      card.addEventListener("dragstart", (e) => handleDragStart(e, note.id, card));
      card.addEventListener("dragend", () => handleDragEnd(card));

      const dot = document.createElement("span");
      dot.className = `color-dot dot-${note.color}`;
      dot.setAttribute("aria-hidden", "true");

      const body = document.createElement("div");
      body.className = "plan-card-body";

      const textEl = document.createElement("div");
      textEl.className = "plan-card-text";
      textEl.textContent = note.text;
      textEl.title = "Tap to edit";
      textEl.addEventListener("click", () => startInlineEdit(textEl, note));

      const controls = document.createElement("div");
      controls.className = "plan-card-controls";

      const moves = document.createElement("div");
      moves.className = "plan-card-moves";

      const toTodayBtn = document.createElement("button");
      toTodayBtn.type = "button";
      toTodayBtn.className = "pill-action primary";
      toTodayBtn.textContent = "← Today";
      toTodayBtn.addEventListener("click", () => moveNote(note.id, "today", selectedSlot));

      const toWishBtn = document.createElement("button");
      toWishBtn.type = "button";
      toWishBtn.className = "pill-action";
      toWishBtn.textContent = "Wish List";
      toWishBtn.addEventListener("click", () => moveNote(note.id, "wishlist"));

      moves.append(toTodayBtn, toWishBtn);

      const orderBtns = document.createElement("div");
      orderBtns.className = "plan-card-moves";

      if (idx > 0) {
        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.className = "mini-icon-btn";
        upBtn.setAttribute("aria-label", "Move up");
        upBtn.innerHTML = iconArrowUp();
        upBtn.addEventListener("click", () => reorderNoteInGroup(note.id, -1));
        orderBtns.appendChild(upBtn);
      }
      if (idx < notes.length - 1) {
        const downBtn = document.createElement("button");
        downBtn.type = "button";
        downBtn.className = "mini-icon-btn";
        downBtn.setAttribute("aria-label", "Move down");
        downBtn.innerHTML = iconArrowDown();
        downBtn.addEventListener("click", () => reorderNoteInGroup(note.id, 1));
        orderBtns.appendChild(downBtn);
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-icon-btn danger";
      delBtn.setAttribute("aria-label", "Delete note");
      delBtn.innerHTML = iconClose();
      delBtn.addEventListener("click", () => deleteNote(note.id));
      orderBtns.appendChild(delBtn);

      controls.append(moves, orderBtns);
      body.append(textEl, controls);
      card.append(dot, body);
      fragment.appendChild(card);
    });

    els.backlogList.appendChild(fragment);
  }

  /* ------------------------------------------------------------------------
     Inline Editing
     ------------------------------------------------------------------------ */

  function startInlineEdit(textEl, note) {
    if (textEl.querySelector("textarea")) return;

    const textarea = document.createElement("textarea");
    textarea.className = "note-edit-input";
    textarea.value = note.text;
    textarea.rows = Math.max(2, Math.ceil(note.text.length / 26));
    textarea.maxLength = 180;

    let finished = false;
    const commit = () => {
      if (finished) return;
      finished = true;
      updateNoteText(note.id, textarea.value);
    };

    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        finished = true;
        render();
      }
    });
    textarea.addEventListener("blur", commit);

    textEl.replaceWith(textarea);
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }

  /* ------------------------------------------------------------------------
     Drag and Drop (Desktop / iPad)
     ------------------------------------------------------------------------ */

  function handleDragStart(e, noteId, cardEl) {
    draggingNoteId = noteId;
    cardEl.classList.add("is-dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", noteId);
    }
  }

  function handleDragEnd(cardEl) {
    draggingNoteId = null;
    cardEl.classList.remove("is-dragging");
    document.querySelectorAll(".is-drag-over").forEach((el) => el.classList.remove("is-drag-over"));
  }

  function attachDropHandlers(zoneEl, bucket, slot) {
    zoneEl.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      zoneEl.classList.add("is-drag-over");
    });

    zoneEl.addEventListener("dragleave", (e) => {
      if (!zoneEl.contains(e.relatedTarget)) {
        zoneEl.classList.remove("is-drag-over");
      }
    });

    zoneEl.addEventListener("drop", (e) => {
      e.preventDefault();
      zoneEl.classList.remove("is-drag-over");
      const id = draggingNoteId || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
      if (id) {
        moveNote(id, bucket, slot);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Share / Import via URL Hash (Zero-Backend Sync Between Phones)
     ------------------------------------------------------------------------ */

  function encodePlanToHash(notes) {
    const compact = notes.map((n) => ({
      t: n.text,
      b: n.bucket[0], // w, t, b
      s: n.slot[0],   // m, a, e, n(anytime) -> use full short code
      sl: n.slot,
      c: n.color,
      d: n.done ? 1 : 0,
    }));
    const json = JSON.stringify(compact);
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodePlanFromHash(hash) {
    if (!hash || !hash.startsWith("#plan=")) return null;
    try {
      const encoded = hash.slice("#plan=".length);
      const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(b64);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const json = new TextDecoder().decode(bytes);
      const arr = JSON.parse(json);
      if (!Array.isArray(arr)) return null;

      const bucketMap = { w: "wishlist", t: "today", b: "backlog" };
      return arr
        .map((item) =>
          normalizeNote({
            id: createId(),
            text: item.t,
            bucket: bucketMap[item.b] || "wishlist",
            slot: item.sl || "anytime",
            color: item.c || "butter",
            done: Boolean(item.d),
          })
        )
        .filter(Boolean);
    } catch {
      return null;
    }
  }

  async function shareCurrentPlan() {
    if (state.notes.length === 0) {
      showToast("Add a few notes first to share");
      return;
    }

    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const shareUrl = `${baseUrl}#plan=${encodePlanToHash(state.notes)}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: "Our Day Notes",
          text: `Day plan (${state.notes.length} notes)`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Share link copied — send it to open on another iPhone");
    } catch {
      window.prompt("Copy this link to share your plan:", shareUrl);
    }
  }

  function checkIncomingSharedPlan() {
    const incoming = decodePlanFromHash(window.location.hash);
    if (!incoming || incoming.length === 0) return;

    pendingSharedNotes = incoming;
    els.shareBannerText.textContent = `Shared plan received with ${incoming.length} note${incoming.length === 1 ? "" : "s"}.`;
    els.shareBanner.hidden = false;
  }

  function clearShareHash() {
    pendingSharedNotes = null;
    els.shareBanner.hidden = true;
    if (window.location.hash) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  /* ------------------------------------------------------------------------
     UI Helpers & Icons
     ------------------------------------------------------------------------ */

  function setActiveTab(tabName) {
    activeTab = tabName;
    Object.entries(els.lanes).forEach(([name, laneEl]) => {
      laneEl.classList.toggle("is-active", name === tabName);
    });
    els.tabs.forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tabName);
    });
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, 2400);
  }

  function formatTodayDate() {
    const now = new Date();
    return now.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  }

  function iconClose() {
    return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  }

  function iconCheck() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
  }

  function iconArrowUp() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>`;
  }

  function iconArrowDown() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */

  function init() {
    els.todayDateLabel.textContent = formatTodayDate();

    // Mobile bottom tabs
    els.tabs.forEach((btn) => {
      btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
    });

    // Wish list color swatches
    els.wishlistSwatches.addEventListener("click", (e) => {
      const btn = e.target.closest(".swatch");
      if (!btn) return;
      selectedColor = btn.dataset.color;
      els.wishlistSwatches.querySelectorAll(".swatch").forEach((s) => {
        const active = s === btn;
        s.classList.toggle("is-selected", active);
        s.setAttribute("aria-checked", String(active));
      });
    });

    // Today inline slot picker
    els.todaySlotPicker.addEventListener("click", (e) => {
      const btn = e.target.closest(".slot-chip");
      if (!btn) return;
      selectedSlot = btn.dataset.slot;
      els.todaySlotPicker.querySelectorAll(".slot-chip").forEach((c) => {
        const active = c === btn;
        c.classList.toggle("is-selected", active);
        c.setAttribute("aria-checked", String(active));
      });
    });

    // Forms
    els.wishlistForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!els.wishlistInput.value.trim()) return;
      addNote(els.wishlistInput.value, "wishlist", { color: selectedColor });
      els.wishlistInput.value = "";
      els.wishlistInput.focus();
    });

    els.todayForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!els.todayInput.value.trim()) return;
      addNote(els.todayInput.value, "today", { slot: selectedSlot, color: selectedColor });
      els.todayInput.value = "";
      els.todayInput.focus();
    });

    els.backlogForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!els.backlogInput.value.trim()) return;
      addNote(els.backlogInput.value, "backlog", { color: selectedColor });
      els.backlogInput.value = "";
      els.backlogInput.focus();
    });

    // Drop zones for Wish List and Tomorrow+
    attachDropHandlers(els.lanes.wishlist, "wishlist");
    attachDropHandlers(els.lanes.backlog, "backlog");

    // Share button
    els.sharePlanBtn.addEventListener("click", shareCurrentPlan);

    // Popover menu
    els.menuToggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = els.appMenu.hidden;
      els.appMenu.hidden = !willOpen;
      els.menuToggleBtn.setAttribute("aria-expanded", String(willOpen));
    });

    document.addEventListener("click", (e) => {
      if (!els.appMenu.hidden && !els.appMenu.contains(e.target) && e.target !== els.menuToggleBtn) {
        els.appMenu.hidden = true;
        els.menuToggleBtn.setAttribute("aria-expanded", "false");
      }
    });

    // Menu actions
    els.rolloverBtn.addEventListener("click", () => {
      let moved = 0;
      state.notes.forEach((n) => {
        if (n.bucket === "today" && !n.done) {
          n.bucket = "backlog";
          moved++;
        }
      });
      els.appMenu.hidden = true;
      if (moved === 0) {
        showToast("No unfinished Today notes to move");
        return;
      }
      saveState();
      render();
      showToast(`Moved ${moved} unfinished note${moved === 1 ? "" : "s"} to Tomorrow+`);
    });

    els.clearDoneBtn.addEventListener("click", () => {
      const before = state.notes.length;
      state.notes = state.notes.filter((n) => !(n.bucket === "today" && n.done));
      const removed = before - state.notes.length;
      els.appMenu.hidden = true;
      if (removed === 0) {
        showToast("No completed notes to clear");
        return;
      }
      saveState();
      render();
      showToast(`Cleared ${removed} completed note${removed === 1 ? "" : "s"}`);
    });

    els.resetAllBtn.addEventListener("click", () => {
      els.appMenu.hidden = true;
      if (state.notes.length === 0) return;
      if (window.confirm("Clear all notes from Wish List, Today, and Tomorrow+?")) {
        state.notes = [];
        saveState();
        render();
        showToast("All notes cleared");
      }
    });

    // Incoming shared plan actions
    els.shareMergeBtn.addEventListener("click", () => {
      if (!pendingSharedNotes) return;
      const existingKeys = new Set(state.notes.map((n) => `${n.bucket}:${n.text.toLowerCase()}`));
      let added = 0;
      pendingSharedNotes.forEach((n) => {
        const key = `${n.bucket}:${n.text.toLowerCase()}`;
        if (!existingKeys.has(key)) {
          state.notes.push(n);
          existingKeys.add(key);
          added++;
        }
      });
      saveState();
      clearShareHash();
      render();
      showToast(`Merged ${added} new note${added === 1 ? "" : "s"}`);
    });

    els.shareReplaceBtn.addEventListener("click", () => {
      if (!pendingSharedNotes) return;
      state.notes = pendingSharedNotes;
      saveState();
      clearShareHash();
      render();
      showToast("Loaded shared plan");
    });

    els.shareDismissBtn.addEventListener("click", clearShareHash);

    window.addEventListener("hashchange", checkIncomingSharedPlan);

    render();
    checkIncomingSharedPlan();
  }

  init();
})();
