/* Albumy – przeglądarka dla gości (tylko oglądanie) */
(function () {
  "use strict";
  var A = window.Albumy, esc = A.esc;
  var $ = function (id) { return document.getElementById(id); };
  var gallery = $("gallery"), bubble = $("bubble"), popup = $("popup");
  var list = [], payload = "", bubbleFor = null, lastPointer = "mouse", holdUntil = 0, setMuz = null;
  var giftTimers = [], giftMuzPlaying = false, giftAudio = null, giftYtWrap = null, giftMuzBtn = null;

  function stopGiftTimers() {
    giftTimers.forEach(function (id) { clearInterval(id); clearTimeout(id); });
    giftTimers = [];
  }

  function stopGiftMusic() {
    giftMuzPlaying = false;
    if (giftAudio) { try { giftAudio.pause(); giftAudio.removeAttribute("src"); giftAudio.load(); } catch (e) {} }
    if (giftYtWrap) giftYtWrap.innerHTML = "";
    if (giftMuzBtn) {
      giftMuzBtn.setAttribute("aria-pressed", "false");
      giftMuzBtn.classList.remove("on");
      giftMuzBtn.textContent = "♪ Włącz muzykę";
    }
  }

  function toggleGiftMusic() {
    if (giftMuzPlaying) { stopGiftMusic(); return; }
    var res = A.resolveMusic(setMuz, null, null);
    var tr = res && res.track;
    if (!tr) return;
    giftMuzPlaying = true;
    if (giftMuzBtn) {
      giftMuzBtn.setAttribute("aria-pressed", "true");
      giftMuzBtn.classList.add("on");
      giftMuzBtn.textContent = "♪ Muzyka gra (wył.)";
    }
    if (tr.k === "yt") {
      if (!giftYtWrap) {
        giftYtWrap = document.createElement("div");
        giftYtWrap.className = "gift-yt-hidden";
        document.body.appendChild(giftYtWrap);
      }
      var ids = (res.tracks || [tr]).filter(function (t) { return t.k === "yt"; }).map(function (t) { return t.id; });
      var pl = ids.length > 1 ? "&playlist=" + encodeURIComponent(ids.join(",")) : "&playlist=" + encodeURIComponent(tr.id);
      giftYtWrap.innerHTML = '<iframe width="1" height="1" allow="autoplay; encrypted-media" src="https://www.youtube.com/embed/' +
        encodeURIComponent(tr.id) + '?autoplay=1&loop=1' + pl + '&controls=0&playsinline=1" title="Muzyka"></iframe>';
    } else if (tr.k === "d") {
      if (!giftAudio) {
        giftAudio = document.createElement("audio");
        giftAudio.loop = true;
        giftAudio.preload = "none";
        document.body.appendChild(giftAudio);
      }
      var urls = A.driveStreamUrls(tr.id), ui = 0;
      function tryNext() {
        if (!giftMuzPlaying || ui >= urls.length) return;
        giftAudio.src = urls[ui++];
        var p = giftAudio.play();
        if (p && p.catch) p.catch(function () { tryNext(); });
      }
      giftAudio.onerror = tryNext;
      tryNext();
    }
  }

  function startLivingTiles(root, items) {
    var covers = items.map(function (a, i) { return { i: i, c: a.c, t: a.t }; }).filter(function (x) { return x.c; });
    if (!covers.length) return;
    root.querySelectorAll(".gift-live").forEach(function (tile, idx) {
      var imgA = tile.querySelector(".live-a"), imgB = tile.querySelector(".live-b");
      if (!imgA || !imgB) return;
      var cur = (idx * 3) % covers.length;
      var front = 0;
      function setInitial(k) {
        var it = covers[k];
        imgA.src = A.coverUrl(it.c, 400);
        imgA.classList.add("on");
        tile.dataset.i = String(it.i);
        tile.setAttribute("aria-label", "Żywy kafelek: " + it.t);
      }
      setInitial(cur);
      if (covers.length < 2) return;
      var delay = 2800 + (idx % 3) * 900;
      var t0 = setTimeout(function () {
        var iv = setInterval(function () {
          var next = cur;
          if (covers.length > 2) {
            var guard = 0;
            while (next === cur && guard++ < 6) next = Math.floor(Math.random() * covers.length);
          } else {
            next = (cur + 1) % covers.length;
          }
          cur = next;
          var it = covers[cur];
          var showEl = front === 0 ? imgB : imgA;
          var hideEl = front === 0 ? imgA : imgB;
          showEl.src = A.coverUrl(it.c, 400);
          showEl.classList.add("on");
          hideEl.classList.remove("on");
          front = 1 - front;
          tile.dataset.i = String(it.i);
          tile.setAttribute("aria-label", "Żywy kafelek: " + it.t);
        }, 3400);
        giftTimers.push(iv);
      }, delay);
      giftTimers.push(t0);
    });
  }

  function renderGiftBoard(set, cat) {
    stopGiftTimers();
    stopGiftMusic();
    var g = set.g;
    var theme = g.th || "grafit";
    document.body.classList.remove("gift-grafit", "gift-granat", "gift-bordo");
    document.body.classList.add("gift-mode", "gift-" + theme);
    $("years").innerHTML = "";
    $("dedication").hidden = true;
    $("count").textContent = "";

    var layout = A.computeGiftLayout(list.length, g.sh || "auto");
    var slots = A.giftSlotPositions(layout);
    var hasMuz = !!(A.resolveMusic(setMuz, null, null).tracks || []).length;
    var titleTxt = set.d || set.t || "Albumy rodzinne";
    var subTxt = g.sub || (set.d && set.t ? set.t : "");
    var countTxt = list.length + " " + A.plural(list.length, "album", "albumy", "albumów");

    var html = '<div class="gift-board" style="--g-cols:' + layout.cols + ';--g-rows:' + layout.rows + '">';
    // Center card ("namiot")
    html += '<section class="gift-center" style="grid-column:' + layout.colStart + ' / span ' + layout.cw +
      ';grid-row:' + layout.rowStart + ' / span ' + layout.ch + '">';
    if (g.ph) {
      html += '<div class="gift-portrait"><img referrerpolicy="no-referrer" alt="" src="' + esc(A.coverUrl(g.ph, 400)) + '"></div>';
    }
    html += '<p class="gift-kick">Wszystko co Nasze</p>';
    html += '<h2 class="gift-ded">' + esc(titleTxt) + '</h2>';
    if (subTxt) html += '<p class="gift-sub">' + esc(subTxt) + '</p>';
    html += '<p class="gift-meta">' + esc(countTxt) + '</p>';
    if (hasMuz) {
      html += '<button type="button" class="gift-muz-btn" id="gift-muz-btn" aria-pressed="false">♪ Włącz muzykę</button>';
    }
    html += '</section>';

    // Surrounding album tiles + fillers
    var ai = 0;
    slots.pos.forEach(function (cell, idx) {
      var style = ' style="grid-column:' + cell.c + ';grid-row:' + cell.r + '"';
      if (slots.fillerSet[idx] || ai >= list.length) {
        if (g.fill === "pad") {
          html += '<div class="gift-pad"' + style + ' aria-hidden="true"><span>✦</span></div>';
        } else {
          html += '<a class="tile gift-tile gift-live ok"' + style + ' role="button" tabindex="0" data-i="0" aria-label="Żywy kafelek">' +
            '<img class="live-a" loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer">' +
            '<img class="live-b" loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer">' +
            '<span class="live-badge" aria-hidden="true">✦</span></a>';
        }
        return;
      }
      var a = list[ai], i = ai;
      ai++;
      var c1 = A.coverUrl(a.c, 300), c2 = A.coverUrl(a.c, 600);
      var link = a.f > 0 ? 'role="button" tabindex="0"' : 'href="' + esc(a.u) + '" target="_blank" rel="noopener"';
      html += '<a class="tile gift-tile" ' + link + style + ' data-i="' + i + '" aria-label="' + esc(a.t) + '">' +
        (a.c ? '<img loading="lazy" decoding="async" alt="" src="' + esc(c1) + '"' + (c2 !== c1 ? ' srcset="' + esc(c1) + " 1x, " + esc(c2) + ' 2x"' : "") + ' referrerpolicy="no-referrer">' : "") +
        '<span class="ph">' + esc(a.t) + '</span></a>';
    });

    html += '</div>';
    gallery.innerHTML = html;

    gallery.querySelectorAll(".gift-tile:not(.gift-live) img").forEach(function (im) {
      im.addEventListener("error", function () { im.remove(); }, { once: true });
      im.addEventListener("load", function () { im.parentNode.classList.add("ok"); }, { once: true });
    });
    startLivingTiles(gallery, list);

    giftMuzBtn = $("gift-muz-btn");
    if (giftMuzBtn) giftMuzBtn.addEventListener("click", toggleGiftMusic);
  }

  function render(set, cat) {
    setMuz = set.muz || null;
    list = A.resolveSet(cat, set);
    if (set.t) { $("title").textContent = set.t; document.title = set.t + " · Wszystko co Nasze"; }
    if (set.d) { $("dedication").textContent = set.d; $("dedication").hidden = false; document.title = set.d + " · " + document.title; }
    $("count").textContent = list.length + " " + A.plural(list.length, "album", "albumy", "albumów");
    if (!list.length) { gallery.innerHTML = ""; $("empty-msg").hidden = false; return; }

    if (set.g && set.g.on) {
      renderGiftBoard(set, cat);
    } else {
      document.body.classList.remove("gift-mode", "gift-grafit", "gift-granat", "gift-bordo");
      var html = "", years = "", cur = null;
      list.forEach(function (a, i) {
        if (a.y !== cur) {
          if (cur !== null) html += "</div></section>";
          cur = a.y;
          var yid = "rok-" + String(a.y).replace(/\W+/g, "");
          html += '<section class="year" id="' + yid + '"><h2 class="ybadge">' + esc(a.y) + '</h2><div class="grid">';
          years += '<a href="#' + yid + '" class="chip">' + esc(a.y) + "</a>";
        }
        var c1 = A.coverUrl(a.c, 300), c2 = A.coverUrl(a.c, 600);
        var link = a.f > 0 ? 'role="button" tabindex="0"' : 'href="' + esc(a.u) + '" target="_blank" rel="noopener"';
        html += '<a class="tile" ' + link + ' data-i="' + i + '" aria-label="' + esc(a.t) + '">' +
          (a.c ? '<img loading="lazy" decoding="async" alt="" src="' + esc(c1) + '"' + (c2 !== c1 ? ' srcset="' + esc(c1) + " 1x, " + esc(c2) + ' 2x"' : "") + ' referrerpolicy="no-referrer">' : "") +
          '<span class="ph">' + esc(a.t) + "</span></a>";
      });
      html += "</div></section>";
      gallery.innerHTML = html;
      $("years").innerHTML = list.length > 24 ? years : "";
      gallery.querySelectorAll("img").forEach(function (im) {
        im.addEventListener("error", function () { im.remove(); }, { once: true });
        im.addEventListener("load", function () { im.parentNode.classList.add("ok"); }, { once: true });
      });
    }
    buildPopup();
    $("btn-list").hidden = false;
    $("btn-fb").hidden = false;
  }

  /* ---- dymek ---- */
  function showBubble(tile, touch) {
    var a = list[+tile.dataset.i];
    if (!a) return;
    bubbleFor = tile;
    bubble.querySelector(".b-title").textContent = (tile.classList.contains("gift-live") ? "✦ " : "") + a.t;
    bubble.querySelector(".b-hint").textContent = touch ? "Dotknij okładki jeszcze raz, aby otworzyć album" : "";
    bubble.hidden = false;
    bubble.classList.remove("below");
    var r = tile.getBoundingClientRect(), bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    var vw = document.documentElement.clientWidth, cx = r.left + r.width / 2;
    var left = Math.max(8, Math.min(vw - bw - 8, cx - bw / 2));
    var top = r.top - bh - 16;
    if (top < 8) { top = r.bottom + 16; bubble.classList.add("below"); }
    bubble.style.left = left + "px";
    bubble.style.top = top + "px";
    bubble.style.setProperty("--tail", Math.max(18, Math.min(bw - 18, cx - left)) + "px");
  }
  function hideBubble() { bubble.hidden = true; bubbleFor = null; }

  gallery.addEventListener("pointerover", function (e) {
    lastPointer = e.pointerType || "mouse";
    if (lastPointer !== "mouse" || Date.now() < holdUntil) return;
    var t = e.target.closest(".tile"); if (t && t !== bubbleFor) showBubble(t, false);
  });
  gallery.addEventListener("pointerout", function (e) {
    if ((e.pointerType || "mouse") !== "mouse") return;
    var t = e.target.closest(".tile");
    if (t && !t.contains(e.relatedTarget)) hideBubble();
  });
  gallery.addEventListener("pointerdown", function (e) { lastPointer = e.pointerType || "mouse"; });
  function hasPlayer(a) { return a && a.f > 0 && window.AlbumPlayer; }
  function openAlbum(i, from) {
    var a = list[i]; if (!hasPlayer(a)) return false;
    stopGiftMusic();
    hideBubble(); window.AlbumPlayer.open(a, from, { muz: setMuz }); return true;
  }
  gallery.addEventListener("click", function (e) {
    var t = e.target.closest(".tile"); if (!t) return;
    if (lastPointer !== "mouse" && bubbleFor !== t) { e.preventDefault(); showBubble(t, true); return; }
    if (hasPlayer(list[+t.dataset.i])) { e.preventDefault(); openAlbum(+t.dataset.i, t); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target.closest && e.target.closest('.tile[role="button"],.popen[role="button"]');
    if (t) { e.preventDefault(); t.click(); }
  });
  window.AlbumyOnPlayerClose = function (tile) {
    if (!tile) return;
    tile.classList.remove("flash"); void tile.offsetWidth; tile.classList.add("flash");
    setTimeout(function () { tile.classList.remove("flash"); }, 3000);
  };
  var kbd = false;
  document.addEventListener("keydown", function (e) { if (e.key === "Tab") kbd = true; }, true);
  document.addEventListener("pointerdown", function () { kbd = false; }, true);
  gallery.addEventListener("focusin", function (e) { var t = e.target.closest(".tile"); if (t && kbd) showBubble(t, false); });
  gallery.addEventListener("focusout", function () { if (kbd) hideBubble(); });
  window.addEventListener("scroll", function () {
    if (!bubbleFor) return;
    if (lastPointer === "mouse" && Date.now() > holdUntil) hideBubble();
    else showBubble(bubbleFor, lastPointer !== "mouse");
  }, { passive: true });
  window.addEventListener("resize", hideBubble);
  document.addEventListener("pointerdown", function (e) { if (bubbleFor && !e.target.closest(".tile")) hideBubble(); });

  /* ---- wyskakująca lista ---- */
  function buildPopup() {
    var html = "", cur = null;
    list.forEach(function (a, i) {
      if (a.y !== cur) { cur = a.y; html += '<li class="py">' + esc(a.y) + "</li>"; }
      html += '<li class="pi" data-i="' + i + '"><button type="button" class="pgo" data-i="' + i + '">' + esc(a.t) + '</button>' +
        '<a class="popen" data-i="' + i + '" ' + (a.f > 0 ? 'role="button" tabindex="0"' : 'href="' + esc(a.u) + '" target="_blank" rel="noopener"') + ' title="Otwórz album" aria-label="Otwórz album ' + esc(a.t) + '">↗</a></li>';
    });
    $("popup-list").innerHTML = html;
  }
  function openPopup() {
    hideBubble();
    popup.hidden = false;
    document.body.classList.add("noscroll");
    setTimeout(function () { $("popup-search").focus({ preventScroll: true }); }, 30);
  }
  function closePopup() { popup.hidden = true; document.body.classList.remove("noscroll"); }
  function goTo(i) {
    closePopup();
    var tile = gallery.querySelector('.tile:not(.gift-live)[data-i="' + i + '"]');
    if (!tile) return;
    var far = Math.abs(tile.getBoundingClientRect().top - innerHeight / 2) > innerHeight * 2;
    tile.scrollIntoView({ block: "center", behavior: far ? "auto" : "smooth" });
    gallery.querySelectorAll(".tile.flash").forEach(function (x) { x.classList.remove("flash"); });
    tile.classList.add("flash");
    holdUntil = Date.now() + 2500;
    var shown = false;
    function show() { if (shown) return; shown = true; holdUntil = Date.now() + 1200; showBubble(tile, lastPointer !== "mouse"); }
    window.addEventListener("scrollend", show, { once: true });
    setTimeout(show, 900);
    setTimeout(function () { tile.classList.remove("flash"); }, 4000);
  }
  $("btn-list").addEventListener("click", openPopup);
  $("popup-close").addEventListener("click", closePopup);
  popup.addEventListener("click", function (e) {
    if (e.target === popup) return closePopup();
    var b = e.target.closest(".pgo"); if (b) return goTo(+b.dataset.i);
    var o = e.target.closest(".popen");
    if (o) {
      closePopup();
      var i = +o.dataset.i;
      if (hasPlayer(list[i])) { e.preventDefault(); openAlbum(i, gallery.querySelector('.tile:not(.gift-live)[data-i="' + i + '"]')); }
    }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !popup.hidden) closePopup(); });
  window.AlbumyOpenAlbum = openAlbum;
  $("popup-search").addEventListener("input", function () {
    var q = this.value.trim().toLowerCase();
    var items = $("popup-list").children, lastY = null, anyInY = false;
    for (var i = 0; i < items.length; i++) {
      var li = items[i];
      if (li.classList.contains("py")) {
        if (lastY) lastY.hidden = !anyInY;
        lastY = li; anyInY = false;
        if (q && li.textContent.toLowerCase().indexOf(q) !== -1) { lastY.dataset.match = "1"; } else delete li.dataset.match;
        continue;
      }
      var hit = !q || li.textContent.toLowerCase().indexOf(q) !== -1 || (lastY && lastY.dataset.match);
      li.hidden = !hit; if (hit) anyInY = true;
    }
    if (lastY) lastY.hidden = !anyInY;
  });
  $("btn-fb").addEventListener("click", function () { A.openFacebook(payload); });

  /* ---- start ---- */
  payload = A.payloadFromLocation();
  Promise.all([A.loadCatalog(), A.decodeSet(payload), A.loadMusicCatalog()]).then(function (r) {
    var cat = r[0], set = r[1];
    if (!set) { gallery.innerHTML = ""; $("empty-msg").hidden = false; $("count").textContent = ""; return; }
    render(set, cat);
  }).catch(function (e) {
    gallery.innerHTML = '<p class="empty">Nie udało się wczytać albumów. Odśwież stronę.</p>';
    if (window.console) console.warn(e);
  });
})();
