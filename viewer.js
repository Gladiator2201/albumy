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

  /* ---- muzyka na tablicy podarunkowej: playlista zestawu, katarynka, rozwijana lista utworów ---- */
  var giftTracks = [], giftSel = 0, giftStarted = false, giftYt = null, giftYtReady = null, giftWant = 0, giftHeld = false;
  var giftMenu = null, giftMenuOpen = false, giftWasPlaying = false, giftPlBtn = null;

  function giftList() {
    var res = A.resolveMusic(setMuz, null, null);
    var tracks = (res.tracks && res.tracks.length) ? res.tracks.slice() : (res.track ? [res.track] : []);
    if ((!res.src || res.src === "default") && A.catalogPlayable().length > 1) {
      var dk = tracks[0] ? A.musicKey(tracks[0]) : "";
      tracks = A.catalogPlayable().map(function (t) { return Object.assign({}, t); });
      var di = 0; tracks.forEach(function (t, i) { if (A.musicKey(t) === dk) di = i; });
      if (dk) { var d0 = tracks.splice(di, 1)[0]; tracks.unshift(d0); }
    }
    tracks.forEach(function (tr) {
      if (tr && !tr.t) A.fetchMusicTitle(tr).then(function (t) { if (t) { tr.t = t; if (giftMenuOpen) renderGiftMenu(); } });
    });
    return tracks;
  }
  function giftLabel(tr, i) {
    var t = tr && tr.t ? String(tr.t).trim() : "";
    if (!t || /^https?:/i.test(t) || /^[A-Za-z0-9_-]{11,}$/.test(t)) t = (tr && tr.k === "d" ? "Utwór z Dysku " : "Utwór ") + (i + 1);
    return t;
  }
  function paintGiftBtn() {
    if (!giftMuzBtn) return;
    giftMuzBtn.setAttribute("aria-pressed", giftMuzPlaying ? "true" : "false");
    giftMuzBtn.classList.toggle("on", giftMuzPlaying);
    if (giftMuzPlaying) giftMuzBtn.textContent = "♪ Muzyka gra (wył.)";
    else giftMuzBtn.textContent = giftStarted ? "♪ Muzyka (pauza) – włącz" : "♪ Włącz muzykę";
  }
  function ensureGiftYT() {
    if (giftYtReady) return giftYtReady;
    giftYtReady = new Promise(function (res) {
      if (window.YT && YT.Player) return res();
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () { if (typeof prev === "function") prev(); res(); };
      if (!document.querySelector('script[src*="iframe_api"]')) {
        var sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(sc);
      }
      if (window.YT && YT.Player) res();
    });
    return giftYtReady;
  }
  function stopGiftMusic() {
    closeGiftMenu(false);
    giftMuzPlaying = false; giftStarted = false; giftHeld = false; giftWant++;
    if (giftAudio) { try { giftAudio.pause(); giftAudio.removeAttribute("src"); giftAudio.load(); } catch (e) {} }
    if (giftYt) { try { giftYt.destroy(); } catch (e) {} giftYt = null; }
    if (giftYtWrap) giftYtWrap.innerHTML = "";
    if (giftMuzBtn) {
      giftMuzBtn.setAttribute("aria-pressed", "false");
      giftMuzBtn.classList.remove("on");
      giftMuzBtn.textContent = "♪ Włącz muzykę";
    }
  }
  function giftOnEnded() {
    if (!giftTracks.length) return;
    if (giftTracks.length === 1) {
      var tr = giftTracks[0];
      if (tr.k === "d" && giftAudio) { try { giftAudio.currentTime = 0; giftAudio.play(); } catch (e) {} }
      else if (giftYt) { try { giftYt.seekTo(0, true); giftYt.playVideo(); } catch (e) {} }
      return;
    }
    giftSel = (giftSel + 1) % giftTracks.length;   /* katarynka: po ostatnim od pierwszego */
    giftPlayCurrent();
  }
  function giftPlayCurrent() {
    var tr = giftTracks[giftSel]; if (!tr) return;
    var my = ++giftWant;
    giftStarted = true; giftHeld = false;
    giftMuzPlaying = true; paintGiftBtn();
    if (tr.k === "d") {
      if (giftYt) { try { giftYt.stopVideo(); } catch (e) {} }
      if (!giftAudio) {
        giftAudio = document.createElement("audio");
        giftAudio.preload = "none";
        document.body.appendChild(giftAudio);
      }
      giftAudio.loop = false;
      giftAudio.onended = function () { if (my === giftWant) giftOnEnded(); };
      var urls = A.driveStreamUrls(tr.id), ui = 0;
      function tryNext() {
        if (my !== giftWant || ui >= urls.length) return;
        giftAudio.src = urls[ui++];
        var p = giftAudio.play();
        if (p && p.catch) p.catch(function () { tryNext(); });
      }
      giftAudio.onerror = tryNext;
      tryNext();
      return;
    }
    if (giftAudio) { try { giftAudio.pause(); } catch (e) {} }
    if (!giftYtWrap) {
      giftYtWrap = document.createElement("div");
      giftYtWrap.className = "gift-yt-hidden";
      document.body.appendChild(giftYtWrap);
    }
    if (giftYt) { try { giftYt.destroy(); } catch (e) {} giftYt = null; }
    giftYtWrap.innerHTML = '<div id="gift-yt-host"></div>';
    ensureGiftYT().then(function () {
      if (my !== giftWant) return;
      giftYt = new YT.Player("gift-yt-host", {
        host: "https://www.youtube-nocookie.com",
        videoId: tr.id, width: 1, height: 1,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0, playsinline: 1, loop: giftTracks.length > 1 ? 0 : 1, playlist: tr.id, origin: location.origin },
        events: {
          onReady: function (e) { if (my !== giftWant) return; try { e.target.setVolume(70); if (!giftHeld) e.target.playVideo(); } catch (ex) {} },
          onStateChange: function (e) {
            if (my !== giftWant) return;
            if (e.data === 1) { if (giftHeld) { try { e.target.pauseVideo(); } catch (ex) {} return; } giftMuzPlaying = true; paintGiftBtn(); }
            else if (e.data === 0) giftOnEnded();
            else if (e.data === 2) { if (!giftHeld) { giftMuzPlaying = false; paintGiftBtn(); } }
          },
          onError: function () {
            if (my !== giftWant) return;
            if (giftTracks.length > 1) { giftSel = (giftSel + 1) % giftTracks.length; giftPlayCurrent(); }
          }
        }
      });
    });
  }
  function giftPauseKeep() {
    giftHeld = true;
    if (giftYt && giftYt.pauseVideo) try { giftYt.pauseVideo(); } catch (e) {}
    if (giftAudio && !giftAudio.paused) giftAudio.pause();
    giftMuzPlaying = false; paintGiftBtn();
  }
  function giftResumeKeep() {
    giftHeld = false;
    var tr = giftTracks[giftSel];
    if (!tr) return;
    giftMuzPlaying = true; paintGiftBtn();
    if (tr.k === "d") { if (giftAudio) { var p = giftAudio.play(); if (p && p.catch) p.catch(function () {}); } return; }
    if (giftYt && giftYt.playVideo) { try { giftYt.playVideo(); } catch (e) {} return; }
  }
  function toggleGiftMusic() {
    if (giftMenuOpen) closeGiftMenu(false);
    if (giftMuzPlaying) {   /* wyłączenie: pauza w miejscu */
      giftPauseKeep();
      return;
    }
    if (giftStarted) { giftResumeKeep(); return; }
    giftTracks = giftList();
    if (!giftTracks.length) return;
    if (giftSel >= giftTracks.length) giftSel = 0;
    giftPlayCurrent();
  }

  /* rozwijana playlista na tablicy */
  function ensureGiftMenu() {
    if (giftMenu) return;
    giftMenu = document.createElement("div");
    giftMenu.className = "plmenu plmenu-gift"; giftMenu.hidden = true;
    giftMenu.setAttribute("role", "listbox"); giftMenu.setAttribute("aria-label", "Lista utworów");
    document.body.appendChild(giftMenu);
    giftMenu.addEventListener("click", function (e) {
      var li = e.target.closest("[data-pl]"); if (li) chooseGiftTrack(+li.dataset.pl);
    });
    giftMenu.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { var li = e.target.closest("[data-pl]"); if (li) { e.preventDefault(); chooseGiftTrack(+li.dataset.pl); } }
    });
    document.addEventListener("pointerdown", function (e) {
      if (!giftMenuOpen) return;
      if (giftMenu.contains(e.target) || (giftPlBtn && giftPlBtn.contains(e.target))) return;
      closeGiftMenu(true);
    }, true);
    document.addEventListener("keydown", function (e) {
      if (giftMenuOpen && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeGiftMenu(true); }
    }, true);
    window.addEventListener("resize", function () { if (giftMenuOpen) placeGiftMenu(); });
    window.addEventListener("scroll", function () { if (giftMenuOpen) placeGiftMenu(); }, true);
  }
  function renderGiftMenu() {
    giftMenu.innerHTML = '<p class="plmenu-h">Wybierz muzykę</p><ol class="plmenu-list">' + giftTracks.map(function (tr, i) {
      var on = i === giftSel;
      return '<li role="option" data-pl="' + i + '" aria-selected="' + (on ? "true" : "false") + '" class="' + (on ? "on" : "") + '" tabindex="0">' +
        '<span class="plmenu-n">' + (on ? "♪" : (i + 1)) + '</span><span class="plmenu-t">' + esc(giftLabel(tr, i)) + '</span></li>';
    }).join("") + '</ol><p class="plmenu-f">Bez wyboru muzyka gra dalej od tego miejsca. Po ostatnim utworze zaczyna od pierwszego.</p>';
  }
  function placeGiftMenu() {
    var r = giftPlBtn.getBoundingClientRect();
    var mw = giftMenu.offsetWidth, mh = giftMenu.offsetHeight;
    var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    var left = Math.max(8, Math.min(vw - mw - 8, r.left + r.width / 2 - mw / 2));
    var top = r.bottom + 6;
    if (top + mh > vh - 8 && r.top - mh - 6 > 8) top = r.top - mh - 6;
    if (top + mh > vh - 8) top = Math.max(8, vh - mh - 8);
    giftMenu.style.left = left + "px"; giftMenu.style.top = top + "px";
  }
  function openGiftMenu() {
    ensureGiftMenu();
    if (!giftTracks.length) giftTracks = giftList();
    if (giftTracks.length < 2) return;
    giftWasPlaying = !!giftMuzPlaying;
    if (giftWasPlaying) giftPauseKeep();
    renderGiftMenu();
    giftMenu.hidden = false; giftMenuOpen = true;
    giftPlBtn.setAttribute("aria-expanded", "true");
    placeGiftMenu();
    var on = giftMenu.querySelector("li.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function closeGiftMenu(resume) {
    if (!giftMenuOpen) return;
    var was = giftWasPlaying;
    giftMenuOpen = false; giftMenu.hidden = true; giftWasPlaying = false;
    if (giftPlBtn) giftPlBtn.setAttribute("aria-expanded", "false");
    if (resume && was) giftResumeKeep();
  }
  function toggleGiftMenu() { if (giftMenuOpen) closeGiftMenu(true); else openGiftMenu(); }
  function chooseGiftTrack(i) {
    if (!giftMenuOpen || !giftTracks[i]) return;
    giftMenuOpen = false; giftMenu.hidden = true; giftWasPlaying = false;
    if (giftPlBtn) giftPlBtn.setAttribute("aria-expanded", "false");
    giftSel = i;
    giftPlayCurrent();
  }
  window.AlbumyGiftMusic = {
    state: function () {
      return { playing: giftMuzPlaying, started: giftStarted, index: giftSel, count: giftTracks.length,
        ids: giftTracks.map(function (t) { return t.id; }), menuOpen: giftMenuOpen,
        yt: giftYt && giftYt.getPlayerState ? giftYt.getPlayerState() : null,
        audioPaused: giftAudio ? giftAudio.paused : null };
    },
    ended: function () { giftOnEnded(); }
  };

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
      html += '<span class="gift-muz-row"><button type="button" class="gift-muz-btn" id="gift-muz-btn" aria-pressed="false">♪ Włącz muzykę</button>' +
        '<button type="button" class="gift-muz-btn gift-pl-btn" id="gift-pl-btn" aria-haspopup="listbox" aria-expanded="false" title="Lista utworów – wybierz muzykę">☰ Utwory ▾</button></span>';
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
    giftSel = 0; giftTracks = hasMuz ? giftList() : [];
    giftPlBtn = $("gift-pl-btn");
    if (giftPlBtn) {
      giftPlBtn.hidden = giftTracks.length < 2;
      giftPlBtn.addEventListener("click", function (e) { e.stopPropagation(); toggleGiftMenu(); });
    }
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
