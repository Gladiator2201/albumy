/* Albumy – odtwarzacz albumu w oknie (zdjęcia bez wychodzenia do Google Foto) */
(function (global) {
  "use strict";
  var A = global.Albumy, esc = A.esc;
  var LH3 = "https://lh3.googleusercontent.com/pw/";
  var caps = null, el = null, album = null, photos = [], cur = 0, timer = null, pushed = false, opener = null, reqId = 0, opts = {};
  var BASE = global.ALBUMY_BASE || "";
  var SLIDE_MS = 4000;

  function full(u) { return /^https?:/.test(u) ? u : LH3 + u; }
  /* size() – wymiar pod scenę, zdefiniowany przy odtwarzaczu zdjęć */
  function isG(p) { return !/^https?:/.test(p[0]) || /googleusercontent\.com\//.test(p[0]); }
  function big(p) { return isG(p) ? full(p[0]).replace(/=[^\/]*$/, "") + size() : p[0]; }
  function thumb(p) { return isG(p) ? full(p[0]).replace(/=[^\/]*$/, "") + "=w160-h160-c" : p[0].replace("/media/foto/", "/media/foto_mini/"); }
  function videoUrl(p) {
    if (!album || !album.u) return "";
    return album.u.replace(/(\/share\/[^\/?#]+)/, "$1/photo/" + encodeURIComponent(p[4]));
  }

  function build() {
    el = document.createElement("div");
    el.id = "player"; el.className = "player"; el.hidden = true;
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Odtwarzacz albumu");
    el.innerHTML =
      '<div class="pl-top"><h2 class="pl-title"></h2><span class="pl-count" aria-live="polite"></span>' +
      '<div class="pl-tools"><button type="button" class="pl-btn pl-play" aria-pressed="false" title="Pokaz slajdów (spacja)">▶<span class="t"> Pokaz</span></button>' +
      '<button type="button" class="pl-btn pl-fs" title="Pełny ekran (F)" aria-label="Pełny ekran">⛶<span class="t"> Pełny ekran</span></button>' +
      '<button type="button" class="pl-btn pl-order" hidden title="Zmień kolejność zdjęć">⇅<span class="t"> Od najnowszych</span></button>' +
      '<button type="button" class="pl-btn pl-muz" hidden aria-pressed="false" title="Włącz lub wyłącz muzykę">♪<span class="t"> Muzyka wył.</span></button>' +
      '<button type="button" class="pl-btn pl-plist" hidden aria-haspopup="listbox" aria-expanded="false" title="Lista utworów – wybierz muzykę">☰<span class="t"> Utwory</span> ▾</button>' +
      '<button type="button" class="pl-btn pl-fb" title="Udostępnij ten album na Facebooku">f<span class="t"> Facebook</span></button>' +
      '<button type="button" class="pl-btn pl-share" title="Link i kod QR do tego albumu">⤴<span class="t"> Udostępnij</span></button>' +
      '<button type="button" class="pl-btn pl-close" title="Zamknij (Esc)" aria-label="Zamknij">✕<span class="t"> Zamknij</span></button></div></div>' +
      '<div class="pl-stage"><div class="pl-pics" aria-hidden="true">' +
      '<img class="pl-img pl-img-a" alt="" referrerpolicy="no-referrer" draggable="false">' +
      '<img class="pl-img pl-img-b" alt="" referrerpolicy="no-referrer" draggable="false"></div>' +
      '<a class="pl-video" target="_blank" rel="noopener" hidden>▶ Film – obejrzyj w Google Foto</a>' +
      '<p class="pl-msg" hidden></p>' +
      '<div class="pl-cap" hidden><b class="c-t"></b> <span class="c-d"></span><span class="c-o"></span></div>' +
      '<button type="button" class="pl-nav pl-prev" aria-label="Poprzednie zdjęcie (strzałka w lewo)">‹</button>' +
      '<button type="button" class="pl-nav pl-next" aria-label="Następne zdjęcie (strzałka w prawo)">›</button></div>' +
      '<div class="pl-strip" role="listbox" aria-label="Miniatury"></div>' +
      '<div class="pl-sharebox" hidden role="dialog" aria-label="Udostępnij album"><div class="sb-card">' +
      '<div class="sb-head"><h3>Udostępnij album</h3><button type="button" class="x sb-x" aria-label="Zamknij">✕</button></div>' +
      '<p class="sb-t"></p><canvas class="sb-qr" width="300" height="300" aria-label="Kod QR"></canvas>' +
      '<a class="sb-link" target="_blank" rel="noopener"></a>' +
      '<div class="sb-btns"><button type="button" class="btn sb-copy">Kopiuj link</button>' +
      '<button type="button" class="btn ghost sb-cqr">Kopiuj QR</button>' +
      '<button type="button" class="btn fb sb-fb">Facebook</button>' +
      '<button type="button" class="btn ghost sb-png">Pobierz QR</button></div>' +
      '<p class="sb-msg" aria-live="polite"></p><p class="sb-note">Ten link pokazuje tylko ten album – bez możliwości zmian.</p></div></div>' +
      '<div class="mz-yt" hidden></div><audio class="mz-audio" preload="none" loop></audio>' +
      '<iframe class="mz-iframe" hidden allow="autoplay" title="Podgląd pliku z Dysku"></iframe>';
    document.body.appendChild(el);
    var q = function (s) { return el.querySelector(s); };
    q(".pl-prev").addEventListener("click", function () { stopShow(); go(cur - 1); });
    q(".pl-next").addEventListener("click", function () { stopShow(); go(cur + 1); });
    q(".pl-close").addEventListener("click", function () { close(); });
    q(".pl-play").addEventListener("click", toggleShow);
    q(".pl-share").addEventListener("click", openShare);
    q(".pl-fb").addEventListener("click", shareFb);
    q(".pl-order").addEventListener("click", function () {
      stopShow();
      photos.reverse(); if (caps) caps.reverse();
      newestFirst = !newestFirst;
      q(".pl-order .t").textContent = newestFirst ? " Od najstarszych" : " Od najnowszych";
      buildStrip(); go(0);
    });
    q(".pl-muz").addEventListener("click", function (e) { e.stopPropagation(); toggleMuz(); });
    q(".pl-plist").addEventListener("click", function (e) { e.stopPropagation(); togglePlMenu(); });
    el.appendChild(plMenu);
    plMenu.addEventListener("click", function (e) {
      e.stopPropagation();
      var li = e.target.closest("[data-pl]"); if (li) choosePlTrack(+li.dataset.pl);
    });
    document.addEventListener("pointerdown", function (e) {
      if (!plMenuOpen) return;
      if (plMenu.contains(e.target) || e.target.closest(".pl-plist")) return;
      closePlMenu(true);
    }, true);
    global.addEventListener("resize", function () { if (plMenuOpen) placePlMenu(); });
    q(".sb-x").addEventListener("click", closeShare);
    q(".pl-sharebox").addEventListener("click", function (e) { if (e.target === this) closeShare(); });
    q(".sb-copy").addEventListener("click", function () {
      var inp = q(".sb-link"), b = this, done = function () { b.textContent = "Skopiowany ✓"; setTimeout(function () { b.textContent = "Kopiuj link"; }, 2000); };
      (navigator.clipboard ? navigator.clipboard.writeText(albumLink()) : Promise.reject()).then(done, function () {
        var r = document.createRange(); r.selectNodeContents(inp); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
        try { document.execCommand("copy"); } catch (e) {} done();
      });
    });
    q(".sb-fb").addEventListener("click", shareFb);
    q(".sb-png").addEventListener("click", downloadQr);
    q(".sb-cqr").addEventListener("click", copyQr);
    q(".pl-fs").addEventListener("click", toggleFs);
    q(".pl-strip").addEventListener("click", function (e) {
      var t = e.target.closest(".pl-th"); if (t) { stopShow(); go(+t.dataset.i); }
    });
    q(".pl-stage").addEventListener("dblclick", function (e) {
      if (e.target.closest("button,a,.pl-cap")) return;
      toggleFs();
    });
    // przesuwanie palcem / myszą
    var sx = 0, sy = 0, st = 0, down = false;
    var stage = q(".pl-stage");
    stage.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button,a")) return;
      down = true; sx = e.clientX; sy = e.clientY; st = Date.now();
    });
    stage.addEventListener("pointerup", function (e) {
      if (!down) return; down = false;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2 && Date.now() - st < 1200) { stopShow(); go(cur + (dx < 0 ? 1 : -1)); }
    });
    stage.addEventListener("pointercancel", function () { down = false; });
    stage.addEventListener("wheel", function (e) {
      if (Math.abs(e.deltaX) > 30 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); stopShow(); go(cur + (e.deltaX > 0 ? 1 : -1)); }
    }, { passive: false });
    document.addEventListener("keydown", function (e) {
      if (!el || el.hidden) return;
      var k = e.key;
      if (!el.querySelector(".pl-sharebox").hidden) { if (k === "Escape") { e.preventDefault(); closeShare(); } return; }
      if (plMenuOpen && k === "Escape") { e.preventDefault(); e.stopPropagation(); closePlMenu(true); return; }
      if (k === "ArrowRight" || k === "PageDown") { e.preventDefault(); stopShow(); go(cur + 1); }
      else if (k === "ArrowLeft" || k === "PageUp") { e.preventDefault(); stopShow(); go(cur - 1); }
      else if (k === "Home") { e.preventDefault(); go(0); }
      else if (k === "End") { e.preventDefault(); go(photos.length - 1); }
      else if (k === " ") { if (!e.target.closest("button,a,input,textarea,label")) { e.preventDefault(); toggleShow(); } }
      else if (k === "f" || k === "F") { if (!e.target.closest("input,textarea")) toggleFs(); }
      else if (k === "Escape") { if (!document.fullscreenElement) { e.preventDefault(); close(); } }
    });
    document.addEventListener("fullscreenchange", function () {
      var on = !!document.fullscreenElement;
      el.classList.toggle("fs", on);
      el.querySelector(".pl-fs .t").textContent = on ? " Zwykły widok" : " Pełny ekran";
      if (photos.length) show(false);
    });
    global.addEventListener("popstate", function () { if (el && !el.hidden && pushed) { pushed = false; close(true); } });
    var rt = null;
    global.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (el && !el.hidden && photos.length) show(false); }, 250); });
    if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) q(".pl-fs").hidden = true;
  }

  function open(a, fromEl, o) {
    if (!el) build();
    opts = o || {};
    album = a; photos = []; caps = null; cur = 0; opener = fromEl || null; newestFirst = false;
    el.querySelector(".pl-order").hidden = true;
    el.querySelector(".pl-order .t").textContent = " Od najnowszych";
    el.querySelector(".pl-cap").hidden = true;
    el.classList.toggle("single", !!opts.single);
    el.querySelector(".pl-sharebox").hidden = true;
    stopMuz(true); hidePlMenu();
    muzTrack = null; muzTracks = []; muzSel = 0; muzSrc = ""; muzParam = A.parseMusicParam(opts.m || opts.mParam || "");
    prepareMusic(a, opts);
    armMuzGesture();
    var my = ++reqId;
    el.querySelector(".pl-title").textContent = a.t;
    el.querySelector(".pl-strip").innerHTML = "";
    resetPics();
    el.querySelector(".pl-count").textContent = "";
    msg("Ładuję zdjęcia…");
    el.hidden = false; el.classList.add("loading");
    document.body.classList.add("noscroll");
    if (!pushed && !opts.single) { try { history.pushState({ albumPlayer: 1 }, ""); pushed = true; } catch (e) {} }
    el.querySelector(".pl-close").focus({ preventScroll: true });
    return fetch(BASE + "data/a/" + a.n + ".json?v=" + A.VER).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      if (my !== reqId) return;
      photos = (j.p || []).slice();
      caps = j.cap ? j.cap.slice() : null;
      if (!photos.length) throw new Error("pusty album");
      msg("");
      el.querySelector(".pl-order").hidden = !j.d;
      buildStrip();
      go(0);
    }).catch(function () {
      if (my !== reqId) return;
      el.classList.remove("loading");
      el.querySelector(".pl-msg").innerHTML = 'Nie udało się wczytać zdjęć tego albumu.<br><a href="' + esc(a.u) + '" target="_blank" rel="noopener">Otwórz go w Google Foto ↗</a>';
      el.querySelector(".pl-msg").hidden = false;
    });
  }
  var newestFirst = false;
  function buildStrip() {
    el.querySelector(".pl-strip").innerHTML = photos.map(function (p, i) {
      var c = caps && caps[i];
      return '<button type="button" class="pl-th' + (p[3] === "v" ? " vid" : "") + '" data-i="' + i + '" role="option" aria-label="Zdjęcie ' + (i + 1) + (c && c[0] ? ": " + esc(c[0]) : "") + '">' +
        '<img loading="lazy" alt="" referrerpolicy="no-referrer" src="' + esc(thumb(p)) + '"></button>';
    }).join("");
  }
  function shareFb() {
    stopShow();
    var u = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(albumLink());
    var w = global.open(u, "fbshare", "width=640,height=680,scrollbars=yes,resizable=yes"); if (w) try { w.opener = null; } catch (e) {}
  }
  function msg(t) { var m = el.querySelector(".pl-msg"); m.textContent = t; m.hidden = !t; }

  var FADE_S = 0.9, imgCache = {}, imgOrder = [], front = 0, showGen = 0, shownSrc = "", playing = false;

  function pics() { return el ? [el.querySelector(".pl-img-a"), el.querySelector(".pl-img-b")] : []; }
  function visImg() { return el && (el.querySelector(".pl-img.on") || pics()[front]); }
  function resetPics() {
    showGen++; shownSrc = ""; front = 0;
    imgCache = {}; imgOrder = [];
    pics().forEach(function (im) {
      if (!im) return;
      im.classList.remove("on");
      im.removeAttribute("src");
      im.alt = "";
    });
    if (el) el.classList.remove("has-pic");
  }
  function size() {
    var dpr = Math.min(global.devicePixelRatio || 1, 3);
    var st = el && el.querySelector(".pl-stage");
    var w = (st && st.clientWidth) || innerWidth;
    var h = (st && st.clientHeight) || innerHeight;
    var pw = Math.min(2560, Math.max(640, Math.round(w * dpr / 100) * 100));
    var ph = Math.min(1920, Math.max(480, Math.round(h * dpr / 100) * 100));
    return "=w" + pw + "-h" + ph;
  }
  function loadDecoded(url) {
    if (!url) return Promise.reject(new Error("empty"));
    var hit = imgCache[url];
    if (hit) {
      imgOrder = imgOrder.filter(function (u) { return u !== url; });
      imgOrder.push(url);
      return hit;
    }
    var im = new Image();
    im.referrerPolicy = "no-referrer";
    im.decoding = "async";
    var ready = new Promise(function (res, rej) {
      function ok() {
        var d = im.decode ? im.decode() : Promise.resolve();
        d.then(function () { res(im); }, function () { res(im); });
      }
      im.onload = ok;
      im.onerror = function () { delete imgCache[url]; imgOrder = imgOrder.filter(function (u) { return u !== url; }); rej(new Error("img")); };
      im.src = url;
      if (im.complete && im.naturalWidth) ok();
    });
    imgCache[url] = ready;
    imgOrder.push(url);
    while (imgOrder.length > 16) {
      var drop = imgOrder.shift();
      if (drop !== shownSrc && drop !== url) delete imgCache[drop];
    }
    return ready;
  }
  function preloadAround(i) {
    var n = photos.length; if (!n) return;
    [0, 1, 2, 3, -1].forEach(function (off) {
      var k = (i + off + n * 4) % n;
      if (off !== 0 && k === i) return;
      loadDecoded(big(photos[k])).catch(function () {});
    });
  }
  function snapFade() {
    pics().forEach(function (im) { if (im) im.style.transition = "none"; });
    if (el) void el.offsetWidth;
    pics().forEach(function (im) { if (im) im.style.transition = ""; });
  }
  function applyLayer(src, alt) {
    var pair = pics(), vis = pair[front], hid = pair[1 - front];
    if (!vis || !hid) return;
    if (vis.classList.contains("on") && vis.getAttribute("src") === src) {
      vis.alt = alt || vis.alt;
      el.classList.remove("loading");
      el.classList.add("has-pic");
      return;
    }
    hid.alt = alt || "";
    if (hid.getAttribute("src") !== src) hid.src = src;
    function commit(instant) {
      if (instant) pics().forEach(function (im) { if (im) im.style.transition = "none"; });
      hid.classList.add("on");
      vis.classList.remove("on");
      front = 1 - front;
      shownSrc = src;
      el.classList.remove("loading");
      el.classList.add("has-pic");
      if (instant) {
        if (el) void el.offsetWidth;
        pics().forEach(function (im) { if (im) im.style.transition = ""; });
      }
    }
    var instant = !shownSrc || !vis.classList.contains("on");
    if (hid.decode) hid.decode().then(function () { commit(instant); }, function () { commit(instant); });
    else commit(instant);
  }
  function paintChrome(scrollStrip) {
    var p = photos[cur], c = caps && caps[cur], cap = el.querySelector(".pl-cap");
    var alt = (c && c[0]) || (album.t + " – zdjęcie " + (cur + 1));
    pics().forEach(function (im) { if (im && im.classList.contains("on")) im.alt = alt; });
    if (c && (c[0] || c[1])) {
      cap.querySelector(".c-t").textContent = c[0] || "";
      cap.querySelector(".c-d").textContent = c[1] ? "· " + c[1].slice(0, 10) : "";
      cap.querySelector(".c-o").textContent = c[2] || "";
      cap.hidden = false;
    } else cap.hidden = true;
    var v = el.querySelector(".pl-video");
    if (p[3] === "v") { v.hidden = false; v.href = videoUrl(p); } else v.hidden = true;
    el.querySelector(".pl-count").textContent = (cur + 1) + " / " + photos.length;
    var strip = el.querySelector(".pl-strip"), old = strip.querySelector(".on");
    if (old) { old.classList.remove("on"); old.setAttribute("aria-selected", "false"); }
    var th = strip.children[cur];
    if (th) {
      th.classList.add("on"); th.setAttribute("aria-selected", "true");
      if (scrollStrip !== false) strip.scrollTo({ left: th.offsetLeft - strip.clientWidth / 2 + th.offsetWidth / 2, behavior: "smooth" });
    }
    return alt;
  }
  function go(i) {
    if (!photos.length) return;
    if (i < 0) i = photos.length - 1;
    if (i >= photos.length) i = 0;
    cur = i; show(true);
  }
  function show(scrollStrip) {
    if (!photos.length || !el) return;
    var p = photos[cur], src = big(p), alt = paintChrome(scrollStrip), my = ++showGen;
    preloadAround(cur);
    if (!shownSrc) el.classList.add("loading");
    loadDecoded(src).then(function () {
      if (my !== showGen || !el || el.hidden) return;
      applyLayer(src, alt);
    }, function () {
      if (my !== showGen || !el || el.hidden) return;
      if (!shownSrc) {
        var im = pics()[front];
        if (im) { im.src = src; im.alt = alt; im.classList.add("on"); }
        el.classList.remove("loading");
      }
    });
  }

  function toggleShow() { playing ? stopShow() : startShow(); }
  function armSlide() {
    clearTimeout(timer);
    if (!playing) return;
    timer = setTimeout(advanceSlide, SLIDE_MS);
  }
  function advanceSlide() {
    if (!playing || !photos.length) return;
    var next = (cur + 1) % photos.length, src = big(photos[next]);
    loadDecoded(src).then(function () {
      if (!playing || el.hidden) return;
      cur = next;
      show(true);
      armSlide();
    }, function () {
      if (!playing || el.hidden) return;
      cur = next;
      show(true);
      armSlide();
    });
  }
  function startShow() {
    if (!photos.length) return;
    playing = true;
    var b = el.querySelector(".pl-play"); b.innerHTML = '❚❚<span class="t"> Zatrzymaj</span>'; b.setAttribute("aria-pressed", "true");
    armSlide();
  }
  function stopShow() {
    playing = false;
    if (timer) { clearTimeout(timer); timer = null; }
    var b = el.querySelector(".pl-play"); if (b) { b.innerHTML = '▶<span class="t"> Pokaz</span>'; b.setAttribute("aria-pressed", "false"); }
  }
  function toggleFs() {
    var d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    var r = el.requestFullscreen || el.webkitRequestFullscreen;
    if (r) { var pr = r.call(el); if (pr && pr.catch) pr.catch(function () {}); }
  }
  function close(fromPop) {
    if (!el || el.hidden) return;
    stopShow(); reqId++; closeShare(); hidePlMenu(); stopMuz(true); disarmMuzGesture();
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    el.hidden = true;
    document.body.classList.remove("noscroll");
    if (pushed && !fromPop) { pushed = false; history.back(); }
    if (opener) { try { opener.focus({ preventScroll: true }); } catch (e) {} }
    if (opts.onClose) opts.onClose();
    else if (global.AlbumyOnPlayerClose) global.AlbumyOnPlayerClose(opener);
  }
  /* ---- udostępnianie: link + kod QR ---- */
  function albumLink() {
    var u = A.albumUrl(album.n);
    if (muzTracks.length && muzSrc && muzSrc !== "default") u += "?m=" + A.musicParam(muzTracks);
    return u;
  }

  /* ---- muzyka w tle: jeden wybrany utwór, pętla, przełącznik wł./wył. ---- */
  var muzTrack = null, muzTracks = [], muzSel = 0, muzSrc = "", muzPlaying = false, muzParam = null, ytPlayer = null, ytReady = null, muzVol = 70, muzWant = 0, muzArmed = false;
  function muzPreferredOn() {
    try { return localStorage.getItem("albumy.muzyka.on") === "1"; } catch (e) { return false; }
  }
  function setMuzPreferred(on) {
    try { localStorage.setItem("albumy.muzyka.on", on ? "1" : "0"); } catch (e) {}
  }
  function prepareMusic(a, o) {
    A.loadMusicCatalog().then(function () {
      var r = A.resolveMusic(o.muz != null ? o.muz : null, a && a.n, muzParam);
      muzTracks = (r.tracks && r.tracks.length) ? r.tracks.slice() : (r.track ? [r.track] : []);
      if ((!r.src || r.src === "default") && A.catalogPlayable().length > 1) {
        /* zestaw bez własnej listy utworów: playlista = wszystkie utwory z kanału, zaczynamy od domyślnego */
        var dk = muzTracks[0] ? A.musicKey(muzTracks[0]) : "";
        muzTracks = A.catalogPlayable().map(function (t) { return Object.assign({}, t); });
        var di = 0; muzTracks.forEach(function (t, i) { if (A.musicKey(t) === dk) di = i; });
        if (dk) { var d0 = muzTracks.splice(di, 1)[0]; muzTracks.unshift(d0); }
      }
      muzSel = 0;
      muzTrack = muzTracks[0] || null;
      muzSrc = r.src || "";
      muzTracks.forEach(function (tr, i) {
        if (tr && !tr.t) {
          A.fetchMusicTitle(tr).then(function (t) { if (t && muzTracks[i]) { muzTracks[i].t = t; if (muzSel === i) muzTrack = muzTracks[i]; paintMuzBtn(); } });
        }
      });
      paintMuzBtn();
    });
  }
  function paintMuzBtn() {
    if (!el) return;
    var b = el.querySelector(".pl-muz");
    var pb = el.querySelector(".pl-plist");
    if (!muzTrack) { b.hidden = true; b.setAttribute("aria-pressed", "false"); if (pb) pb.hidden = true; hidePlMenu(); return; }
    b.hidden = false;
    if (pb) { pb.hidden = muzTracks.length < 2; if (muzTracks.length < 2) hidePlMenu(); }
    if (plMenuOpen) renderPlMenu();
    var on = muzPlaying || (muzPreferredOn() && !muzPlaying && muzArmed);
    /* przycisk pokazuje stan docelowy: włączona, jeśli gra albo ma wystartować po pierwszym stuknięciu */
    var want = muzPlaying || muzPreferredOn();
    b.setAttribute("aria-pressed", want ? "true" : "false");
    var label = muzTrack && muzTrack.t ? muzTrack.t : "";
    if (muzTracks.length > 1) label = (muzSel + 1) + "/" + muzTracks.length + (label ? " " + label : "");
    b.title = (label ? label + " – " : "") + (want ? "Wyłącz muzykę" : "Włącz muzykę");
    var t = b.querySelector(".t");
    if (t) t.textContent = want ? " Muzyka wł." : " Muzyka wył.";
    b.setAttribute("aria-label", want ? "Muzyka włączona" : "Muzyka wyłączona");
  }
  function armMuzGesture() {
    disarmMuzGesture();
    if (!el) return;
    muzArmed = true;
    el.addEventListener("pointerdown", onMuzGesture, true);
    el.addEventListener("keydown", onMuzGesture, true);
  }
  function disarmMuzGesture() {
    muzArmed = false;
    if (el) {
      el.removeEventListener("pointerdown", onMuzGesture, true);
      el.removeEventListener("keydown", onMuzGesture, true);
    }
  }
  function onMuzGesture(e) {
    if (!muzTrack || muzPlaying || !muzPreferredOn()) return;
    if (e.type === "keydown" && e.key === "Escape") return;
    if (e.target && e.target.closest && e.target.closest(".pl-muz,.pl-plist,.plmenu,.pl-close")) return;
    startMuz();
  }
  function toggleMuz() {
    if (!muzTrack) return;
    if (muzPreferredOn() || muzPlaying || muzWant) {
      setMuzPreferred(false);
      pauseMuz();
    } else {
      setMuzPreferred(true);
      startMuz();
    }
    paintMuzBtn();
  }
  function pauseMuz() {
    muzHeld = false; muzWant = 0; muzPlaying = false;
    if (ytPlayer && ytPlayer.pauseVideo) try { ytPlayer.pauseVideo(); } catch (e) {}
    var a = el && el.querySelector(".mz-audio"); if (a && !a.paused) a.pause();
    paintMuzBtn();
  }
  function stopMuz(destroy) {
    muzWant = 0; muzPlaying = false;
    if (ytPlayer) {
      try { ytPlayer.stopVideo(); } catch (e) {}
      if (destroy) {
        try { ytPlayer.destroy(); } catch (e) {}
        ytPlayer = null;
        var h = el && el.querySelector(".mz-yt"); if (h) h.innerHTML = "";
      }
    }
    var a = el && el.querySelector(".mz-audio");
    if (a) { try { a.pause(); a.removeAttribute("src"); a.load(); } catch (e) {} }
    var f = el && el.querySelector(".mz-iframe");
    if (f) { f.hidden = true; f.removeAttribute("src"); }
    if (el) paintMuzBtn();
  }
  function ensureYT() {
    if (ytReady) return ytReady;
    ytReady = new Promise(function (res) {
      if (global.YT && YT.Player) return res();
      var prev = global.onYouTubeIframeAPIReady;
      global.onYouTubeIframeAPIReady = function () { if (typeof prev === "function") prev(); res(); };
      if (!document.querySelector('script[src*="iframe_api"]')) {
        var s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
      }
      if (global.YT && YT.Player) res();
    });
    return ytReady;
  }
  function startMuz() {
    if (!muzTracks.length) return;
    muzTrack = muzTracks[muzSel] || muzTracks[0];
    if (!muzTrack) return;
    var my = ++muzWant, tr = muzTrack;
    if (tr.k === "d") playDrive(tr, my);
    else playYT(tr, my);
    paintMuzBtn();
  }
  function nextMuzTrack() {
    if (!muzTracks.length) return;
    muzSel = (muzSel + 1) % muzTracks.length;
    muzTrack = muzTracks[muzSel];
    startMuz();
  }
  function onTrackEnded() {
    if (muzTracks.length > 1) nextMuzTrack();
    else if (muzTrack && muzTrack.k === "d") {
      var a = el && el.querySelector(".mz-audio");
      if (a) { try { a.currentTime = 0; a.play(); } catch (e) {} }
    } else if (ytPlayer) loopYT(ytPlayer);
  }
  function loopYT(player) {
    try { player.seekTo(0, true); player.playVideo(); } catch (e) {}
  }
  /* ---- rozwijana playlista (tylko w odtwarzaczu) ---- */
  var plMenu = document.createElement("div"), plMenuOpen = false, plWasPlaying = false, muzHeld = false;
  plMenu.className = "plmenu plmenu-player"; plMenu.hidden = true;
  plMenu.setAttribute("role", "listbox"); plMenu.setAttribute("aria-label", "Lista utworów");
  function trackLabel(tr, i) {
    var t = tr && tr.t ? String(tr.t).trim() : "";
    if (!t || /^https?:/i.test(t) || /^[A-Za-z0-9_-]{11,}$/.test(t)) t = (tr && tr.k === "d" ? "Utwór z Dysku " : "Utwór ") + (i + 1);
    return t;
  }
  function renderPlMenu() {
    plMenu.innerHTML = '<p class="plmenu-h">Wybierz muzykę</p><ol class="plmenu-list">' + muzTracks.map(function (tr, i) {
      var on = i === muzSel;
      return '<li role="option" data-pl="' + i + '" aria-selected="' + (on ? "true" : "false") + '" class="' + (on ? "on" : "") + '" tabindex="0">' +
        '<span class="plmenu-n">' + (on ? "♪" : (i + 1)) + '</span><span class="plmenu-t">' + esc(trackLabel(tr, i)) + '</span></li>';
    }).join("") + '</ol><p class="plmenu-f">Bez wyboru muzyka gra dalej od tego miejsca. Po ostatnim utworze zaczyna od pierwszego.</p>';
  }
  function placePlMenu() {
    var b = el.querySelector(".pl-plist"), r = b.getBoundingClientRect(), pr = el.getBoundingClientRect();
    var mw = plMenu.offsetWidth, mh = plMenu.offsetHeight;
    var left = Math.max(8, Math.min(pr.width - mw - 8, r.right - pr.left - mw));
    var top = r.bottom - pr.top + 6;
    if (top + mh > pr.height - 8 && r.top - pr.top - mh - 6 > 8) top = r.top - pr.top - mh - 6;
    plMenu.style.left = left + "px"; plMenu.style.top = top + "px";
  }
  function pauseMuzKeep() {
    muzHeld = true;
    if (ytPlayer && ytPlayer.pauseVideo) try { ytPlayer.pauseVideo(); } catch (e) {}
    var a = el && el.querySelector(".mz-audio"); if (a && !a.paused) a.pause();
    var f = el && el.querySelector(".mz-iframe"); if (f && !f.hidden) { f.dataset.src = f.src; f.removeAttribute("src"); }
    muzPlaying = false; paintMuzBtn();
  }
  function resumeMuzKeep() {
    muzHeld = false;
    var f = el && el.querySelector(".mz-iframe");
    if (f && !f.hidden && f.dataset.src) { f.src = f.dataset.src; muzPlaying = true; paintMuzBtn(); return; }
    if (muzTrack && muzTrack.k !== "d" && ytPlayer && ytPlayer.playVideo) {
      try { ytPlayer.playVideo(); } catch (e) {}
      paintMuzBtn(); return;
    }
    var a = el && el.querySelector(".mz-audio");
    if (muzTrack && muzTrack.k === "d" && a && a.getAttribute("src")) {
      var p = a.play(); if (p && p.catch) p.catch(function () {});
      paintMuzBtn(); return;
    }
    startMuz();
  }
  function openPlMenu() {
    if (muzTracks.length < 2) return;
    plWasPlaying = !!(muzPlaying || muzWant);
    if (plWasPlaying) pauseMuzKeep();
    renderPlMenu();
    plMenu.hidden = false; plMenuOpen = true;
    el.querySelector(".pl-plist").setAttribute("aria-expanded", "true");
    placePlMenu();
    var on = plMenu.querySelector("li.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  function hidePlMenu() {
    plMenuOpen = false; plMenu.hidden = true; plWasPlaying = false;
    var b = el && el.querySelector(".pl-plist"); if (b) b.setAttribute("aria-expanded", "false");
  }
  function closePlMenu(resume) {
    if (!plMenuOpen) return;
    var was = plWasPlaying;
    hidePlMenu();
    if (resume && was) resumeMuzKeep();
    else if (resume) muzHeld = false;
  }
  function togglePlMenu() { if (plMenuOpen) closePlMenu(true); else openPlMenu(); }
  function choosePlTrack(i) {
    if (!plMenuOpen || !muzTracks[i]) return;
    hidePlMenu(); muzHeld = false;
    muzSel = i; muzTrack = muzTracks[i];
    setMuzPreferred(true);
    startMuz();
  }
  plMenu.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") { var li = e.target.closest("[data-pl]"); if (li) { e.preventDefault(); choosePlTrack(+li.dataset.pl); } }
  });

  function playYT(tr, my) {
    var a = el.querySelector(".mz-audio"); if (a) { try { a.pause(); a.removeAttribute("src"); } catch (e) {} }
    var f = el.querySelector(".mz-iframe"); if (f) { f.hidden = true; f.removeAttribute("src"); }
    if (ytPlayer) { try { ytPlayer.destroy(); } catch (e) {} ytPlayer = null; }
    var host = el.querySelector(".mz-yt");
    host.hidden = false; host.innerHTML = '<div id="pl-yt-host"></div>';
    ensureYT().then(function () {
      if (my !== muzWant || !el) return;
      ytPlayer = new YT.Player("pl-yt-host", {
        host: "https://www.youtube-nocookie.com",
        videoId: tr.id,
        width: 1, height: 1,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0, playsinline: 1, loop: muzTracks.length > 1 ? 0 : 1, playlist: tr.id, origin: location.origin },
        events: {
          onReady: function (e) { if (my !== muzWant) return; try { e.target.setVolume(muzVol); if (!muzHeld) e.target.playVideo(); } catch (ex) {} },
          onStateChange: function (e) {
            if (my !== muzWant) return;
            if (e.data === 1) { if (muzHeld) { try { e.target.pauseVideo(); } catch (ex) {} return; } muzPlaying = true; paintMuzBtn(); }
            else if (e.data === 0) onTrackEnded();
            else if (e.data === 2) { muzPlaying = false; paintMuzBtn(); }
          },
          onError: function (e) {
            if (my !== muzWant) return;
            muzPlaying = false;
            var code = e && e.data, m = { 2: "Niepoprawny identyfikator filmu.", 5: "Błąd odtwarzacza YouTube.", 100: "Nie ma takiego filmu.", 101: "Właściciel filmu nie pozwala go osadzić na innej stronie.", 150: "Właściciel filmu nie pozwala go osadzić na innej stronie." };
            paintMuzBtn();
            if (window.console) console.warn(m[code] || ("YouTube zgłosił błąd " + code));
            if (muzTracks.length > 1) nextMuzTrack();
          }
        }
      });
    });
  }
  function playDrive(tr, my) {
    if (ytPlayer) { try { ytPlayer.stopVideo(); } catch (e) {} }
    var audio = el.querySelector(".mz-audio"), urls = A.driveStreamUrls(tr.id), i = 0;
    var f = el.querySelector(".mz-iframe"); if (f) { f.hidden = true; f.removeAttribute("src"); }
    function ok() { if (my !== muzWant) return; muzPlaying = true; paintMuzBtn(); }
    function fail() {
      if (my !== muzWant) return;
      muzPlaying = false;
      paintMuzBtn();
      if (f) { f.hidden = false; f.src = A.drivePreviewUrl(tr.id); muzPlaying = true; paintMuzBtn(); }
    }
    audio.loop = muzTracks.length <= 1;
    audio.onended = function () { if (my === muzWant) onTrackEnded(); };
    audio.onplay = ok;
    audio.onplaying = ok;
    audio.onerror = function () {
      i++;
      if (i < urls.length) { audio.src = urls[i]; var p = audio.play(); if (p && p.catch) p.catch(function () {}); }
      else fail();
    };
    audio.volume = muzVol / 100;
    audio.src = urls[0];
    var pr = audio.play();
    if (pr && pr.catch) pr.catch(function () {});
  }

  function wrapLines(c, text, maxW, byChar, maxLines) {
    var parts = byChar ? String(text).split(/(?<=[\/?=&.-])/) : String(text).split(/\s+/);
    var lines = [], line = "";
    parts.forEach(function (p) {
      var cand = line ? line + (byChar ? "" : " ") + p : p;
      if (c.measureText(cand).width <= maxW || !line) { line = cand; }
      else { lines.push(line); line = p; }
      while (c.measureText(line).width > maxW && line.length > 1) {   // za długi kawałek – tniemy po znakach
        var k = line.length; while (k > 1 && c.measureText(line.slice(0, k)).width > maxW) k--;
        lines.push(line.slice(0, k)); line = line.slice(k);
      }
    });
    if (line) lines.push(line);
    if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…"); }
    return lines;
  }
  /* Kod QR z białym marginesem, a pod nim tytuł albumu i link (czytelny tekst). */
  function drawQr(canvas, text, scale, caption) {
    var qr = qrcode(0, "M"); qr.addData(text); qr.make();
    var n = qr.getModuleCount(), quiet = 4, side = (n + quiet * 2) * scale;
    var c = canvas.getContext("2d");
    var W = Math.max(side, 48 * scale), off = Math.round((W - side) / 2), pad = scale * 3, maxW = W - pad * 2;
    var tf = "bold " + Math.round(scale * 2.6) + "px Arial, Helvetica, sans-serif", lf = Math.round(scale * 2) + "px Arial, Helvetica, sans-serif";
    var tl = Math.round(scale * 3.3), ll = Math.round(scale * 2.6);
    c.font = tf; var tLines = caption ? wrapLines(c, caption, maxW, false, 3) : [];
    c.font = lf; var lLines = wrapLines(c, text.replace(/^https:\/\//, ""), maxW, true, 3);
    var capH = tLines.length * tl + lLines.length * ll + scale * 3;
    canvas.width = W; canvas.height = side + capH;
    c = canvas.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "#000";
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (qr.isDark(r, k)) c.fillRect(off + (k + quiet) * scale, (r + quiet) * scale, scale, scale);
    c.textAlign = "center"; c.textBaseline = "top";
    var y = side - scale;
    c.font = tf; c.fillStyle = "#000";
    tLines.forEach(function (t) { c.fillText(t, W / 2, y); y += tl; });
    y += Math.round(scale * 0.6);
    c.font = lf; c.fillStyle = "#1b4f8a";
    lLines.forEach(function (t) { c.fillText(t, W / 2, y); y += ll; });
    return canvas;
  }
  function openShare() {
    if (!album || typeof qrcode !== "function") return;
    stopShow();
    var box = el.querySelector(".pl-sharebox");
    el.querySelector(".sb-t").textContent = album.t;
    var sl = el.querySelector(".sb-link"); sl.href = albumLink(); sl.textContent = albumLink();
    drawQr(el.querySelector(".sb-qr"), albumLink(), 8, album.t);
    box.hidden = false;
    el.querySelector(".sb-copy").focus({ preventScroll: true });
  }
  function closeShare() { if (el) el.querySelector(".pl-sharebox").hidden = true; }
  function qrBlob() {
    var cv = drawQr(document.createElement("canvas"), albumLink(), 12, album.t);
    return new Promise(function (res, rej) { cv.toBlob(function (b) { b ? res(b) : rej(new Error("brak obrazka")); }, "image/png"); });
  }
  function sbMsg(t) { var m = el.querySelector(".sb-msg"); m.textContent = t; clearTimeout(sbMsg.t); sbMsg.t = setTimeout(function () { m.textContent = ""; }, 6000); }
  function htmlFor(blob) {
    return new Promise(function (res) {
      var fr = new FileReader();
      fr.onload = function () {
        var u = albumLink();
        res('<div><img src="' + fr.result + '" alt="Kod QR: ' + esc(album.t) + '" width="288"><br>' +
          '<b>' + esc(album.t) + '</b><br><a href="' + esc(u) + '">' + esc(u) + '</a></div>');
      };
      fr.readAsDataURL(blob);
    });
  }
  /* Kopiuj QR: obrazek PNG + HTML (obrazek, tytuł, klikalny link) + zwykły tekst z linkiem */
  function copyQr() {
    var b = el.querySelector(".sb-cqr"), u = albumLink();
    if (!(navigator.clipboard && navigator.clipboard.write && global.ClipboardItem)) return fallback();
    var png = qrBlob();
    var html = png.then(htmlFor).then(function (h) { return new Blob([h], { type: "text/html" }); });
    var txt = new Blob([u], { type: "text/plain" });
    var full;
    try { full = new ClipboardItem({ "image/png": png, "text/html": html, "text/plain": txt }); } catch (e) { full = null; }
    (full ? navigator.clipboard.write([full]) : Promise.reject())
      .catch(function () { return navigator.clipboard.write([new ClipboardItem({ "image/png": qrBlob() })]); })
      .then(function () {
        b.textContent = "Skopiowany ✓"; setTimeout(function () { b.textContent = "Kopiuj QR"; }, 2000);
        sbMsg("Kod QR z linkiem jest w schowku – wklej go (Ctrl+V) w wiadomości albo dokumencie.");
      }, fallback);
    function fallback() {
      downloadQr();
      sbMsg("Ta przeglądarka nie pozwala skopiować obrazka – zapisałem kod QR jako plik PNG.");
    }
  }
  function downloadQr() {
    qrBlob().then(function (b) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "album-" + album.n + "-qr.png";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    });
  }

  global.AlbumPlayer = { open: open, close: close, isOpen: function () { return !!el && !el.hidden; }, index: function () { return cur; }, count: function () { return photos.length; },
    imageState: function () {
      var vis = el && el.querySelector(".pl-img.on");
      var op = vis ? parseFloat(getComputedStyle(vis).opacity) : 0;
      return {
        layers: el ? el.querySelectorAll(".pl-img").length : 0,
        src: vis ? vis.currentSrc || vis.src : "",
        visible: !!(el && Array.prototype.some.call(el.querySelectorAll(".pl-img"), function (im) {
          return im.naturalWidth > 0 && parseFloat(getComputedStyle(im).opacity) > 0.2;
        })),
        opacity: op,
        width: vis ? vis.naturalWidth : 0,
        preloaded: imgOrder.length,
        shown: shownSrc
      };
    },
    musicState: function () {
      var t = muzTrack;
      return {
        hidden: !t,
        src: muzSrc || "",
        preferred: muzPreferredOn(),
        playing: !!muzPlaying,
        kind: t ? t.k : "",
        id: t ? t.id : "",
        title: t ? t.t : "",
        index: muzSel,
        count: muzTracks.length,
        ids: muzTracks.map(function (x) { return x.id; }),
        param: muzTracks.length ? A.musicParam(muzTracks) : "",
        ytState: ytPlayer && ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : null
      };
    },
    skipTrack: function () { if (muzTracks.length) nextMuzTrack(); }
  };
})(window);
