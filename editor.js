/* Albumy – edytor zestawów (tylko dla Stacha, adres ukryty) */
(function () {
  "use strict";
  var A = window.Albumy, esc = A.esc;
  var $ = function (id) { return document.getElementById(id); };
  var K_SETS = "albumy.zestawy.v1", K_WORK = "albumy.robocze.v1", K_LIB = "albumy.dodane.v1";
  var cat = null, sel = new Set(), lib = [], xon = new Set(), payload = "", loadedKey = "";
  var muzCat = null, muzTracks = [], muzAlbums = {};
  var facesIdx = {}, lastAutoDed = "", giftPreviewTimers = [];
  var lower = {}, rendered = {};

  function status(id, msg, err) { var el = $(id); if (!el) return; el.textContent = msg || ""; el.classList.toggle("err", !!err); }
  function explainStore(e) {
    var n = (e && e.name) || "", m = (e && e.message) || "", t = n + " " + m;
    if (/QuotaExceeded|NS_ERROR_DOM_QUOTA|QUOTA/i.test(t) || (e && (e.code === 22 || e.code === 1014)))
      return "w tej przeglądarce zabrakło miejsca na automatyczny zapis. Użyj przycisku „Zapisz (JSON)”, żeby nie stracić zestawu.";
    if (/SecurityError|insecure|Access is denied|private/i.test(t))
      return "ta przeglądarka nie pozwala zapisać pracy (tryb prywatny albo zablokowany zapis). Użyj przycisku „Zapisz (JSON)”, żeby nie stracić zestawu.";
    return "nie mogę zapisać pracy w tej przeglądarce" + (m ? " (" + m + ")" : "") + ". Użyj przycisku „Zapisz (JSON)”, żeby nie stracić zestawu.";
  }
  function showStoreWarn(msg) {
    var el = $("store-warn");
    if (el) { el.hidden = false; el.textContent = "Uwaga: " + msg; }
  }
  function hideStoreWarn() { var el = $("store-warn"); if (el) { el.hidden = true; el.textContent = ""; } }
  function probeStore() {
    try {
      var k = "albumy.__t";
      localStorage.setItem(k, "1");
      if (localStorage.getItem(k) !== "1") throw new Error("odczyt nie zgadza się z zapisem");
      localStorage.removeItem(k);
      hideStoreWarn();
      return true;
    } catch (e) { showStoreWarn(explainStore(e)); return false; }
  }
  function jget(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      hideStoreWarn();
      return true;
    } catch (e) { showStoreWarn(explainStore(e)); return false; }
  }
  function ded() { return $("in-ded").value.trim(); }
  function ttl() { return $("in-title").value.trim(); }
  function xList() { return lib.filter(function (a) { return xon.has(a.u); }).map(function (a) { return { u: a.u, t: a.t, c: a.c }; }); }

  function curGift() {
    var on = $("gift-on") && $("gift-on").checked;
    var urlPh = $("gift-photo-url") ? $("gift-photo-url").value.trim() : "";
    var pickPh = $("gift-photo-pick") ? $("gift-photo-pick").value : "";
    return {
      on: !!on,
      th: ($("gift-theme") && $("gift-theme").value) || "grafit",
      sh: ($("gift-shape") && $("gift-shape").value) || "auto",
      fill: ($("gift-fill") && $("gift-fill").value) || "gif",
      ph: urlPh || pickPh || ""
    };
  }
  function applyGiftUi(g) {
    g = g || {};
    if ($("gift-on")) $("gift-on").checked = !!g.on;
    if ($("gift-theme")) $("gift-theme").value = (g.th === "granat" || g.th === "bordo") ? g.th : "grafit";
    if ($("gift-shape")) $("gift-shape").value = (g.sh === "sq" || g.sh === "rect") ? g.sh : "auto";
    if ($("gift-fill")) $("gift-fill").value = g.fill === "pad" ? "pad" : "gif";
    if ($("gift-photo-url")) $("gift-photo-url").value = g.ph ? A.coverUrl(g.ph, 600) : "";
    refreshGiftPhotoPicker(g.ph || "");
  }
  function refreshGiftPhotoPicker(selectedPh) {
    var selEl = $("gift-photo-pick");
    if (!selEl || !cat) return;
    var prev = selectedPh !== undefined ? selectedPh : selEl.value;
    var list = A.resolveSet(cat, curSet());
    var html = '<option value="">— bez zdjęcia (sama dedykacja) —</option>';
    list.slice(0, 80).forEach(function (a) {
      if (!a.c) return;
      var val = a.c;
      var label = (a.y ? a.y + " · " : "") + a.t;
      html += '<option value="' + esc(val) + '"' + (val === prev ? " selected" : "") + '>' + esc(label.slice(0, 72)) + '</option>';
    });
    selEl.innerHTML = html;
  }
  function foldTxt(s) {
    s = String(s || "").toLowerCase().replace(/ł/g, "l");
    try { s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); } catch (e) {}
    return s;
  }
  function faceIds(person) {
    var v = facesIdx ? facesIdx[person] : null;
    if (Array.isArray(v)) return v;
    if (v && Array.isArray(v.albums)) return v.albums;
    return [];
  }
  /* Osoby z indeksu twarzy pasujące do zapytania (bez polskich znaków też działa).
     Gdy zapytanie to dokładnie jedno imię (np. "Paulina"), bierzemy tylko tę osobę,
     a nie osoby z dopiskiem ("Paulina z Austrii"). */
  function matchedPersons(q) {
    var fq = foldTxt(String(q || "").trim());
    if (!fq) return [];
    var names = Object.keys(facesIdx || {});
    var exact = names.filter(function (p) { return foldTxt(p) === fq; });
    if (exact.length) return exact;
    return names.filter(function (p) {
      var pl = foldTxt(p);
      return pl.indexOf(fq) !== -1 || (pl.length >= 3 && fq.indexOf(pl) !== -1);
    });
  }
  function findByPersonOrKeyword(q) {
    q = String(q || "").trim().toLowerCase();
    if (!q || !cat) return { ids: [], byTitle: 0, byFace: 0, persons: [] };
    var idSet = new Set(), byTitle = 0, byFace = 0;
    // 1. Title / year / tags match (bez rozróżniania polskich znaków)
    var words = foldTxt(q).split(/\s+/).filter(Boolean);
    cat.albums.forEach(function (a) {
      var hay = foldTxt(lower[a.n] || "");
      if (words.every(function (w) { return hay.indexOf(w) !== -1; })) {
        idSet.add(a.n); byTitle++;
      }
    });
    // 2. faces_index.json match (person name -> album IDs)
    var persons = matchedPersons(q);
    persons.forEach(function (person) {
      {
        faceIds(person).forEach(function (n) {
          if (cat.byN[n] && !idSet.has(n)) byFace++;
          if (cat.byN[n]) idSet.add(n);
        });
      }
    });
    return { ids: Array.from(idSet), byTitle: byTitle, byFace: byFace, persons: persons };
  }
  function updatePersonHits() {
    var el = $("person-hits");
    if (!el || !$("in-person")) return;
    var q = $("in-person").value.trim();
    if (!q) { el.textContent = ""; return; }
    var res = findByPersonOrKeyword(q);
    var n = res.ids.length;
    if (!n) { el.textContent = "Brak pasujących albumów dla „" + q + "”."; return; }
    var extra = res.byFace ? " (w tym " + res.byFace + " z indeksu twarzy" + (res.persons.length ? ": " + res.persons.join(", ") : "") + ")" : "";
    el.textContent = "Znaleziono: " + n + " " + A.plural(n, "album", "albumy", "albumów") + extra;
  }
  function stopGiftPreviewTimers() {
    giftPreviewTimers.forEach(function (id) { clearInterval(id); clearTimeout(id); });
    giftPreviewTimers = [];
  }
  function renderGiftPreview() {
    stopGiftPreviewTimers();
    var wrap = $("gift-preview-wrap"), stage = $("gift-preview"), info = $("gift-layout-info");
    if (!wrap || !stage || !cat) return;
    var g = curGift();
    if (!g.on) {
      wrap.hidden = true;
      stage.innerHTML = "";
      if (info) info.textContent = "Tablica podarunkowa wyłączona — strona pokaże klasyczną listę albumów po latach.";
      return;
    }
    var list = A.resolveSet(cat, curSet());
    var N = list.length;
    if (!N) {
      wrap.hidden = true;
      stage.innerHTML = "";
      if (info) info.textContent = "Zaznacz przynajmniej jeden album, żeby zobaczyć podgląd tablicy.";
      return;
    }
    if (N > 60) {
      wrap.hidden = true;
      stage.innerHTML = "";
      if (info) info.textContent = "Zaznaczono " + N + " albumów — Tablica podarunkowa najlepiej wygląda dla 4–40 albumów (np. po wyszukaniu osoby). Podgląd włączony od 60 albumów w dół, ale na stronie gościa zadziała.";
      return;
    }
    wrap.hidden = false;
    stage.className = "gift-preview-stage gift-mode gift-" + g.th;
    var layout = A.computeGiftLayout(N, g.sh);
    var slots = A.giftSlotPositions(layout);
    var fillTxt = layout.fillers === 0
      ? "idealny prostokąt bez dopełnień"
      : (layout.fillers + " " + (g.fill === "pad" ? "kontrastowa zaślepka" : "żywy kafelek (losowe fotki)"));
    if (info) {
      info.textContent = "Układ: " + layout.cols + "×" + layout.rows + " (środek " + layout.cw + "×" + layout.ch + ") · " +
        N + " " + A.plural(N, "album", "albumy", "albumów") + " · " + fillTxt + " — zero sierotek!";
    }
    var titleTxt = ded() || ttl() || "Albumy rodzinne";
    var html = '<div class="gift-board gift-board-sm" style="--g-cols:' + layout.cols + ';--g-rows:' + layout.rows + '">';
    html += '<div class="gift-center" style="grid-column:' + layout.colStart + ' / span ' + layout.cw + ';grid-row:' + layout.rowStart + ' / span ' + layout.ch + '">';
    if (g.ph) html += '<div class="gift-portrait"><img referrerpolicy="no-referrer" alt="" src="' + esc(A.coverUrl(g.ph, 300)) + '"></div>';
    html += '<p class="gift-kick">Wszystko co Nasze</p>';
    html += '<h3 class="gift-ded">' + esc(titleTxt) + '</h3>';
    html += '<p class="gift-meta">' + N + " " + A.plural(N, "album", "albumy", "albumów") + '</p>';
    if (muzTracks.length || (muzCat && muzCat.domyslny)) html += '<span class="gift-muz-btn">♪ Włącz muzykę</span>';
    html += '</div>';
    var ai = 0;
    slots.pos.forEach(function (cell, idx) {
      var st = ' style="grid-column:' + cell.c + ';grid-row:' + cell.r + '"';
      if (slots.fillerSet[idx] || ai >= N) {
        if (g.fill === "pad") {
          html += '<div class="gift-pad"' + st + '><span>✦</span></div>';
        } else {
          html += '<div class="tile gift-tile gift-live ok"' + st + '><img class="live-a" alt="" referrerpolicy="no-referrer"><img class="live-b" alt="" referrerpolicy="no-referrer"><span class="live-badge">✦</span></div>';
        }
        return;
      }
      var a = list[ai++];
      html += '<div class="tile gift-tile ok"' + st + ' title="' + esc(a.t) + '">' +
        (a.c ? '<img loading="lazy" alt="" referrerpolicy="no-referrer" src="' + esc(A.coverUrl(a.c, 220)) + '">' : '<span class="ph">' + esc(a.t) + '</span>') + '</div>';
    });
    html += '</div>';
    stage.innerHTML = html;

    // Animate living GIF tiles in preview
    var covers = list.map(function (a) { return a.c; }).filter(Boolean);
    if (covers.length) {
      stage.querySelectorAll(".gift-live").forEach(function (tile, idx) {
        var imgA = tile.querySelector(".live-a"), imgB = tile.querySelector(".live-b");
        if (!imgA || !imgB) return;
        var cur = (idx * 2) % covers.length, front = 0;
        imgA.src = A.coverUrl(covers[cur], 220); imgA.classList.add("on");
        if (covers.length < 2) return;
        var iv = setInterval(function () {
          cur = (cur + 1) % covers.length;
          var showEl = front === 0 ? imgB : imgA, hideEl = front === 0 ? imgA : imgB;
          showEl.src = A.coverUrl(covers[cur], 220);
          showEl.classList.add("on"); hideEl.classList.remove("on");
          front = 1 - front;
        }, 2600 + (idx % 3) * 600);
        giftPreviewTimers.push(iv);
      });
    }
  }

  function curSet() { return { d: ded(), t: ttl(), ids: Array.from(sel).sort(function (a, b) { return a - b; }), x: xList(), muz: { track: muzTracks[0] || null, tracks: muzTracks.slice(), albums: Object.assign({}, muzAlbums) }, g: curGift() }; }

  /* ---------- zapis roboczy i łącze ---------- */
  var tmr = null;
  function changed() {
    $("dedication").textContent = ded(); $("dedication").hidden = !ded();
    updateSum();
    clearTimeout(tmr);
    tmr = setTimeout(function () {
      var s = curSet();
      jset(K_WORK, { d: s.d, t: s.t, m: A.idsToMask(s.ids), xon: Array.from(xon), key: loadedKey, muz: s.muz, g: s.g });
      renderGiftPreview();
      A.encodeSet(s).then(function (p) { payload = p; $("share-link").value = A.shareUrl(p); });
    }, 120);
  }
  function updateSum() {
    var n = sel.size, all = cat ? cat.albums.length : 0, x = xList().length;
    $("sum").textContent = "Zaznaczone: " + n + " z " + all + (lib.length ? " · dodane: " + x + " z " + lib.length : "");
    if (muzCat) renderMuzAlbums();
    refreshGiftPhotoPicker();
  }

  /* ---------- lata i kafelki ---------- */
  function buildYears() {
    var html = "";
    cat.years.forEach(function (y) {
      html += '<details class="ey" data-y="' + esc(y) + '"><summary><input type="checkbox" class="ych" aria-label="Cały rok ' + esc(y) + '">' +
        "<span>" + esc(y) + '</span><span class="yc"></span></summary><div class="egrid"></div></details>';
    });
    $("years").innerHTML = html;
    cat.albums.forEach(function (a) { lower[a.n] = (a.t + " " + a.y).toLowerCase(); });
    refreshYearHeads();
  }
  function yearAlbums(y) { return cat.albums.filter(function (a) { return a.y === y; }); }
  function renderYear(det) {
    var y = det.dataset.y;
    if (rendered[y]) return;
    rendered[y] = true;
    det.querySelector(".egrid").innerHTML = yearAlbums(y).map(function (a) {
      return '<div class="et' + (sel.has(a.n) ? "" : " off") + '" data-n="' + a.n + '" title="' + esc(a.t) + '" role="checkbox" tabindex="0" aria-checked="' + sel.has(a.n) + '">' +
        '<div class="sq"><img loading="lazy" alt="" referrerpolicy="no-referrer" src="' + esc(A.coverUrl(a.c, 200)) + '"><span class="ck">' + (sel.has(a.n) ? "✓" : "✕") + "</span>" +
        (a.f > 0 ? '<button type="button" class="et-play" title="Obejrzyj album / udostępnij" aria-label="Obejrzyj album">▶</button>' : "") + "</div>" +
        '<div class="cap">' + esc(a.t) + "</div></div>";
    }).join("");
    applySearch();
  }
  function paintTile(el) {
    var on = sel.has(+el.dataset.n);
    el.classList.toggle("off", !on); el.setAttribute("aria-checked", on);
    el.querySelector(".ck").textContent = on ? "✓" : "✕";
  }
  function refreshYearHeads() {
    document.querySelectorAll("details.ey").forEach(function (det) {
      var al = yearAlbums(det.dataset.y), on = al.filter(function (a) { return sel.has(a.n); }).length;
      var ch = det.querySelector(".ych");
      ch.checked = on === al.length && on > 0; ch.indeterminate = on > 0 && on < al.length;
      det.querySelector(".yc").textContent = on + " z " + al.length;
    });
  }
  function repaintAll() {
    document.querySelectorAll(".et").forEach(paintTile);
    refreshYearHeads(); renderExtras(); changed();
  }
  $("years").addEventListener("toggle", function (e) { if (e.target.open) renderYear(e.target); }, true);
  $("years").addEventListener("click", function (e) {
    var ch = e.target.closest(".ych");
    if (ch) {
      e.stopPropagation();
      var y = ch.closest("details").dataset.y, on = ch.checked;
      yearAlbums(y).forEach(function (a) { on ? sel.add(a.n) : sel.delete(a.n); });
      ch.closest("details").querySelectorAll(".et").forEach(paintTile);
      refreshYearHeads(); changed();
      return;
    }
    var pl = e.target.closest(".et-play");
    if (pl) { e.stopPropagation(); var et = pl.closest(".et"); window.AlbumPlayer.open(cat.byN[+et.dataset.n], pl, { muz: curSet().muz }); return; }
    var t = e.target.closest(".et");
    if (t) toggleTile(t);
  });
  $("years").addEventListener("keydown", function (e) {
    var t = e.target.closest(".et");
    if (e.target.closest(".et-play")) return;
    if (t && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggleTile(t); }
  });
  function toggleTile(t) {
    var n = +t.dataset.n;
    sel.has(n) ? sel.delete(n) : sel.add(n);
    paintTile(t); refreshYearHeads(); changed();
  }

  /* ---------- wyszukiwanie i hurtowe zaznaczanie ---------- */
  function query() { return $("in-search").value.trim().toLowerCase(); }
  function matches(n, q) { return !q || q.split(/\s+/).every(function (w) { return lower[n].indexOf(w) !== -1; }); }
  function applySearch() {
    var q = query();
    document.querySelectorAll("details.ey").forEach(function (det) {
      var any = yearAlbums(det.dataset.y).some(function (a) { return matches(a.n, q); });
      det.hidden = !any;
      if (q && any && !det.open) { det.open = true; renderYear(det); }
      det.querySelectorAll(".et").forEach(function (el) { el.hidden = !matches(+el.dataset.n, q); });
    });
  }
  var stmr = null;
  $("in-search").addEventListener("input", function () { clearTimeout(stmr); stmr = setTimeout(applySearch, 200); });
  $("btn-all").addEventListener("click", function () { cat.albums.forEach(function (a) { sel.add(a.n); }); lib.forEach(function (a) { xon.add(a.u); }); repaintAll(); });
  $("btn-none").addEventListener("click", function () { sel.clear(); xon.clear(); repaintAll(); });
  function bulkVisible(on) {
    var q = query();
    if (!q) return status("st-set", "Najpierw wpisz coś w polu „Szukaj” – te przyciski dotyczą tylko znalezionych albumów.", true);
    var c = 0;
    cat.albums.forEach(function (a) { if (matches(a.n, q)) { on ? sel.add(a.n) : sel.delete(a.n); c++; } });
    status("st-set", (on ? "Zaznaczyłem " : "Odznaczyłem ") + c + " " + A.plural(c, "album", "albumy", "albumów") + " pasujących do „" + q + "”.");
    repaintAll();
  }
  $("btn-vis-on").addEventListener("click", function () { bulkVisible(true); });
  $("btn-vis-off").addEventListener("click", function () { bulkVisible(false); });

  /* ---------- dodane linki ---------- */
  function saveLib() { jset(K_LIB, lib); }
  function renderExtras() {
    if (!lib.length) { $("extra-list").innerHTML = ""; return; }
    $("extra-list").innerHTML = '<p class="note">Dodane linki (odznacz, jeśli mają nie wejść do tego zestawu; tytuł i okładkę możesz poprawić):</p>' +
      lib.map(function (a, i) {
        return '<div class="xrow" data-i="' + i + '"><input type="checkbox" class="xon"' + (xon.has(a.u) ? " checked" : "") + ' aria-label="W zestawie">' +
          '<img alt="" referrerpolicy="no-referrer" src="' + esc(A.coverUrl(a.c, 200)) + '">' +
          '<div class="xf"><input class="inp xt" value="' + esc(a.t) + '" placeholder="Tytuł albumu">' +
          '<input class="inp xc" value="' + esc(A.coverUrl(a.c, 600)) + '" placeholder="Adres okładki (obrazka) – można wkleić ręcznie">' +
          '<span class="xurl">' + esc(a.u) + '</span><span class="xb"><button type="button" class="btn ghost xre">Pobierz okładkę jeszcze raz</button>' +
          '<button type="button" class="btn warn xdel">Usuń z listy</button></span></div></div>';
      }).join("");
  }
  $("extra-list").addEventListener("change", function (e) {
    var row = e.target.closest(".xrow"); if (!row) return;
    var a = lib[+row.dataset.i];
    if (e.target.classList.contains("xon")) { e.target.checked ? xon.add(a.u) : xon.delete(a.u); }
    else if (e.target.classList.contains("xt")) { a.t = e.target.value.trim(); saveLib(); }
    else if (e.target.classList.contains("xc")) { a.c = A.packCover(e.target.value); saveLib(); row.querySelector("img").src = A.coverUrl(a.c, 200); }
    changed();
  });
  $("extra-list").addEventListener("click", function (e) {
    var row = e.target.closest(".xrow"); if (!row) return;
    var a = lib[+row.dataset.i];
    if (e.target.classList.contains("xdel")) {
      if (!confirm("Usunąć z listy dodanych: " + (a.t || a.u) + "?")) return;
      lib.splice(+row.dataset.i, 1); xon.delete(a.u); saveLib(); renderExtras(); changed();
    } else if (e.target.classList.contains("xre")) {
      status("st-add", "Pobieram okładkę: " + a.u + " …");
      fetchMeta(a.u).then(function (m) {
        if (m.c) a.c = m.c; if (m.t && !a.t) a.t = m.t;
        saveLib(); renderExtras(); changed();
        status("st-add", m.c ? "Okładka pobrana." : "Nie udało się pobrać okładki" + (m.err ? " (" + m.err + ")" : "") + ". Wklej adres obrazka ręcznie.", !m.c);
      });
    }
  });

  function cleanTitle(t, u) {
    t = String(t || "").split(" · ")[0].replace(/\s*📸\s*$/, "").trim();
    if (!t || t === A.shortCode(u) || /^(Google Photos|Zdjęcia Google)$/i.test(t)) return "";
    return t;
  }
  function parseHtmlMeta(html, base) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    function meta(p) { var m = doc.querySelector('meta[property="' + p + '"],meta[name="' + p + '"]'); return m ? m.getAttribute("content") : ""; }
    var t = meta("og:title") || (doc.querySelector("title") || {}).textContent || "";
    var img = meta("og:image");
    if (!img) { var im = doc.querySelector("img[src]"); if (im) img = im.getAttribute("src"); }
    if (img) try { img = new URL(img, base).href; } catch (e) {}
    return { t: t.trim(), c: img || "" };
  }
  function microlink(u) {
    return fetch("https://api.microlink.io/?url=" + encodeURIComponent(u)).then(function (r) {
      if (r.status === 429) throw new Error("dzienny limit darmowego pobierania okładek wyczerpany");
      return r.json();
    }).then(function (j) {
      if (j.status !== "success") throw new Error(j.message || "brak odpowiedzi");
      var d = j.data || {};
      return { t: d.title || "", c: (d.image && d.image.url) || "", url: d.url || u };
    });
  }
  /* Tytuł i okładka dla nowego linku. Google Foto nie pozwala przeglądarce czytać swoich stron,
     więc korzystamy z darmowej usługi microlink.io (ok. 50 zapytań dziennie). */
  function fetchMeta(u) {
    var kind = A.linkKind(u);
    if (kind === "gh") {
      return fetch(u).then(function (r) { if (!r.ok) throw new Error("strona " + r.status); return r.text(); })
        .then(function (h) { return parseHtmlMeta(h, u); })
        .catch(function (e) { return { t: "", c: "", err: e.message }; });
    }
    return microlink(u).then(function (m) {
      if (!m.c && m.url && m.url !== u) return microlink(m.url).then(function (m2) { m2.url = m2.url || m.url; return m2; });
      return m;
    }).then(function (m) { return { t: cleanTitle(m.t, u), c: A.packCover(m.c), url: m.url }; })
      .catch(function (e) { return { t: "", c: "", err: e.message }; });
  }
  function libFind(u) {
    var s = A.shortCode(u), f = A.afId(u);
    return lib.filter(function (a) { return a.u === u || (s && A.shortCode(a.u) === s) || (f && (A.afId(a.u) === f || a.f === f)); })[0];
  }
  function addLinks(links) {
    var msgs = [], chain = Promise.resolve();
    links.forEach(function (u) {
      chain = chain.then(function () {
        var hit = A.findInCatalog(cat, u);
        if (hit) { sel.add(hit.n); msgs.push("✓ jest w katalogu (" + hit.y + "): " + hit.t + " – zaznaczony"); return; }
        var ex = libFind(u);
        if (ex) { xon.add(ex.u); msgs.push("✓ już dodany wcześniej: " + (ex.t || ex.u)); return; }
        status("st-add", msgs.concat("… pobieram tytuł i okładkę: " + u).join("\n"));
        return fetchMeta(u).then(function (m) {
          var hit2 = m.url && A.findInCatalog(cat, m.url);
          if (hit2) { sel.add(hit2.n); msgs.push("✓ jest w katalogu (" + hit2.y + "): " + hit2.t + " – zaznaczony"); return; }
          var a = { u: u, t: m.t || "", c: m.c || "" };
          if (m.url && A.afId(m.url)) a.f = A.afId(m.url);
          lib.push(a); xon.add(u);
          msgs.push((m.c ? "✓ dodany z okładką: " : "! dodany bez okładki – wpisz tytuł/okładkę niżej: ") + (a.t || u) + (m.err ? " (" + m.err + ")" : ""));
        });
      });
    });
    return chain.then(function () {
      saveLib(); repaintAll();
      status("st-add", msgs.join("\n") || "Nie znalazłem żadnego linku (adres musi zaczynać się od https://).", !msgs.length);
    });
  }
  $("btn-add").addEventListener("click", function () {
    var links = A.extractLinks($("in-links").value);
    if (!links.length) return status("st-add", "Nie znalazłem żadnego linku (adres musi zaczynać się od https://).", true);
    $("btn-add").disabled = true;
    addLinks(links).then(function () { $("in-links").value = ""; $("btn-add").disabled = false; });
  });

  /* ---------- zapisane zestawy ---------- */
  function sets() { return jget(K_SETS, {}); }
  function fillSetList(selectKey) {
    var s = sets(), keys = Object.keys(s).sort(function (a, b) { return a.localeCompare(b, "pl"); });
    $("set-list").innerHTML = '<option value="">— wybierz zapisany zestaw —</option>' + keys.map(function (k) {
      var n = A.maskToIds(s[k].m || "").length + (s[k].x || []).length;
      return '<option value="' + esc(k) + '">' + esc(k) + " (" + n + ")</option>";
    }).join("");
    $("set-list").value = selectKey || "";
  }
  function applySet(o, key) {
    $("in-ded").value = o.d || ""; $("in-title").value = o.t || "";
    sel = new Set((o.ids || A.maskToIds(o.m || "")).filter(function (n) { return cat.byN[n]; }));
    xon = new Set();
    (o.x || []).forEach(function (a) {
      var ex = libFind(a.u);
      if (!ex) { ex = { u: a.u, t: a.t || "", c: a.c || "" }; lib.push(ex); }
      xon.add(ex.u);
    });
    applyMuz(o.muz);
    saveLib();
    loadedKey = key || "";
    renderMuz();
    repaintAll();
  }
  $("set-list").addEventListener("change", function () {
    var k = this.value; if (!k) return;
    var o = sets()[k]; if (!o) return;
    applySet(o, k);
    status("st-set", "Wczytany zestaw „" + k + "”.");
  });
  $("btn-save").addEventListener("click", function () {
    var key = ded() || ttl();
    if (!key) { $("in-ded").focus(); return status("st-set", "Wpisz najpierw, dla kogo jest zestaw (np. Dla Zosi).", true); }
    var s = sets(), c = curSet();
    if (!c.ids.length && !c.x.length && !confirm("Zestaw nie ma żadnego albumu. Zapisać pusty?")) return;
    if (s[key] && key !== loadedKey && !confirm("Zestaw „" + key + "” już jest. Zastąpić go?")) return;
    s[key] = { d: c.d, t: c.t, m: A.idsToMask(c.ids), x: c.x, muz: c.muz, g: c.g, saved: new Date().toISOString() };
    if (!jset(K_SETS, s)) return;
    loadedKey = key; fillSetList(key); changed();
    status("st-set", "Zapisany zestaw „" + key + "”: " + (c.ids.length + c.x.length) + " " + A.plural(c.ids.length + c.x.length, "album", "albumy", "albumów") + ".");
  });
  $("btn-new").addEventListener("click", function () {
    if (!confirm("Wyczyścić bieżącą pracę i zacząć od pełnej listy (wszystko zaznaczone)? Zapisane zestawy zostaną.")) return;
    $("in-ded").value = ""; $("in-title").value = ""; $("in-search").value = "";
    sel = new Set(cat.albums.map(function (a) { return a.n; }));
    xon = new Set(lib.map(function (a) { return a.u; }));
    muzTracks = []; muzAlbums = {}; renderMuz();
    loadedKey = ""; fillSetList(""); applySearch(); repaintAll();
    status("st-set", "Nowy zestaw: wszystkie albumy zaznaczone. Odznacz te, których ma nie być.");
  });
  $("btn-del").addEventListener("click", function () {
    var k = $("set-list").value || loadedKey;
    if (!k || !sets()[k]) return status("st-set", "Wybierz z listy „Zapisane zestawy” ten, który mam usunąć.", true);
    if (!confirm("Usunąć zapis „" + k + "” z tej przeglądarki?")) return;
    var s = sets(); delete s[k]; jset(K_SETS, s);
    if (loadedKey === k) loadedKey = "";
    fillSetList(""); changed();
    status("st-set", "Usunięty zapis „" + k + "”. Bieżąca praca została na ekranie.");
  });

  /* ---------- plik JSON ---------- */
  function slug(s) {
    return String(s || "zestaw").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "zestaw";
  }
  function todayStamp() {
    var d = new Date(), p = function (n) { return n < 10 ? "0" + n : "" + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function packAlbums(c) {
    return c.ids.map(function (n) { var a = cat.byN[n]; return { n: a.n, rok: a.y, tytul: a.t, link: a.u, okladka: A.coverUrl(a.c, 600) }; })
      .concat(c.x.map(function (a) { return { rok: A.yearOf(a), tytul: a.t, link: a.u, okladka: A.coverUrl(a.c, 600) }; }));
  }
  function jsonOneOrList(x) {
    var list = A.tracksOf(x);
    if (!list.length) return null;
    if (list.length === 1) return { k: list[0].k, id: list[0].id, t: list[0].t || "" };
    return list.map(function (t) { return { k: t.k, id: t.id, t: t.t || "" }; });
  }
  function packMuzJson(muz) {
    var u = A.unpackSetMusic(muz) || muz || {};
    var o = {}, packed = jsonOneOrList(u.tracks && u.tracks.length ? u.tracks : u.track);
    if (packed) o.muzyka = packed;
    var am = u.albums || {}, keys = Object.keys(am);
    if (keys.length) {
      o.muzykaAlbumow = {};
      keys.forEach(function (n) { var v = jsonOneOrList(am[n]); if (v) o.muzykaAlbumow[n] = v; });
    }
    return o;
  }
  function parseAlbumsFromJson(j) {
    var albums = Array.isArray(j) ? j : (j.albumy || j.albums || (j.biezacy && (j.biezacy.albumy || j.biezacy.albums)) || []);
    var links = (j.linki || j.links || (j.biezacy && (j.biezacy.linki || j.biezacy.links)) || []).slice();
    var newSel = [], x = [], seen = {};
    albums.forEach(function (a) {
      if (typeof a === "string") { links.push(a); return; }
      var u = a.link || a.u || a.url; if (!u) return;
      seen[u] = 1;
      var hit = (a.n != null && cat.byN[a.n] && cat.byN[a.n].u === u) ? cat.byN[a.n] : A.findInCatalog(cat, u);
      if (hit) newSel.push(hit.n);
      else x.push({ u: u, t: a.tytul || a.t || "", c: A.packCover(a.okladka || a.c || "") });
    });
    var rest = links.filter(function (u) { return !seen[u]; });
    return { ids: newSel, x: x, rest: rest };
  }
  function muzFromJson(j) {
    if (!j) return null;
    if (j.muzykaAlbumow || j.am || j.muzyka || j.muz) {
      return importMuz({ t: j.muzyka, am: j.muzykaAlbumow || j.am, tracks: j.muzyka, muz: j.muz });
    }
    return importMuz(j.muzyka || j.muz);
  }
  function stripBom(t) { return String(t || "").replace(/^\uFEFF/, ""); }
  function parseBackup(txt) {
    txt = stripBom(txt).trim();
    if (!txt) throw new Error("empty");
    var j;
    try { j = JSON.parse(txt); } catch (e) { throw new Error("not-json"); }
    if (j == null || (typeof j !== "object" && !Array.isArray(j))) throw new Error("unknown");
    if (Array.isArray(j)) return { kind: "v1", data: { format: "albumy-zestaw", v: 1, albumy: j } };
    var fmt = j.format || "";
    if (fmt === "albumy-zestawy" || j.zestawy || j.biezacy) return { kind: "v2", data: j };
    if (fmt === "albumy-zestaw" || j.albumy || j.albums || j.linki || j.links || j.dla || j.d) return { kind: "v1", data: j };
    throw new Error("unknown");
  }
  function countMsg(nAlb, nX, muz) {
    var t = nAlb + " " + A.plural(nAlb, "album", "albumy", "albumów");
    if (nX) t += " + " + nX + " " + A.plural(nX, "dodany", "dodane", "dodanych");
    var tracks = muz ? A.tracksOf(muz.tracks && muz.tracks.length ? muz.tracks : muz.track || muz) : [];
    if (tracks.length === 1) t += ", muzyka: " + trackLabel(tracks[0]);
    else if (tracks.length > 1) t += ", muzyka: " + tracks.length + " " + A.plural(tracks.length, "utwór", "utwory", "utworów");
    else t += ", bez muzyki";
    var na = muz && muz.albums ? Object.keys(muz.albums).length : 0;
    if (na) t += " (+ " + na + " " + A.plural(na, "album z własnym utworem", "albumy z własnym utworem", "albumów z własnym utworem") + ")";
    return t;
  }
  function parseSavedSets(raw) {
    if (!raw) return {};
    var out = {}, list = Array.isArray(raw) ? raw : Object.keys(raw).map(function (k) {
      var o = raw[k] || {}; if (!o.d && !o.dla && !o.t && !o.tytul) o = Object.assign({ d: k }, o);
      return o;
    });
    if (!Array.isArray(raw)) {
      Object.keys(raw).forEach(function (k) {
        var o = raw[k] || {}, c = parseAlbumsFromJson(o);
        out[k] = {
          d: o.d || o.dla || k, t: o.t || o.tytul || "",
          m: o.m || A.idsToMask(o.ids || c.ids), x: o.x || c.x,
          muz: muzFromJson(o) || (o.muz ? importMuz(o.muz) : null),
          saved: o.saved || o.zapisano || ""
        };
      });
      return out;
    }
    list.forEach(function (o) {
      var c = parseAlbumsFromJson(o);
      var key = o.d || o.dla || o.t || o.tytul || o.nazwa; if (!key) return;
      out[key] = {
        d: o.d || o.dla || "", t: o.t || o.tytul || "",
        m: o.m || A.idsToMask(o.ids || c.ids), x: o.x || c.x,
        muz: muzFromJson(o) || (o.muz ? importMuz(o.muz) : null),
        saved: o.saved || o.zapisano || ""
      };
    });
    return out;
  }

  $("btn-export").addEventListener("click", function () {
    var c = curSet(), albums = packAlbums(c), saved = sets(), savedKeys = Object.keys(saved).sort(function (a, b) { return a.localeCompare(b, "pl"); });
    var muzJ = packMuzJson(c.muz);
    var zestawy = {};
    savedKeys.forEach(function (k) {
      var o = saved[k], ids = A.maskToIds(o.m || ""), xx = o.x || [];
      var rec = { dla: o.d || "", tytul: o.t || "", zapisano: o.saved || "", m: o.m || "", x: xx,
        albumy: ids.map(function (n) { var a = cat.byN[n]; return a ? { n: a.n, rok: a.y, tytul: a.t, link: a.u, okladka: A.coverUrl(a.c, 600) } : null; }).filter(Boolean)
          .concat(xx.map(function (a) { return { rok: A.yearOf(a), tytul: a.t, link: a.u, okladka: A.coverUrl(a.c, 600) }; })),
        linki: ids.map(function (n) { return cat.byN[n] && cat.byN[n].u; }).filter(Boolean).concat(xx.map(function (a) { return a.u; }))
      };
      var mj = packMuzJson(o.muz); if (mj.muzyka) rec.muzyka = mj.muzyka; if (mj.muzykaAlbumow) rec.muzykaAlbumow = mj.muzykaAlbumow;
      zestawy[k] = rec;
    });
    var data = {
      format: "albumy-zestawy", v: 2, zapisano: new Date().toISOString(),
      dla: c.d, tytul: c.t, lacze: $("share-link").value,
      albumy: albums, linki: albums.map(function (a) { return a.link; }),
      zestawy: zestawy, dodane: lib.slice()
    };
    if (muzJ.muzyka) data.muzyka = muzJ.muzyka;
    if (muzJ.muzykaAlbumow) data.muzykaAlbumow = muzJ.muzykaAlbumow;
    if (c.g && c.g.on) data.tablica = A.packGift(c.g);
    var name = "albumy-" + slug(c.d || c.t || "zestawy") + "-" + todayStamp() + ".json";
    var blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    var msg = "Zapisany plik „" + name + "”: " + countMsg(c.ids.length, c.x.length, c.muz);
    if (savedKeys.length) msg += " Oraz " + savedKeys.length + " " + A.plural(savedKeys.length, "zapisany zestaw", "zapisane zestawy", "zapisanych zestawów") + " z tej przeglądarki (" + savedKeys.join(", ") + ").";
    status("st-set", msg);
  });
  $("btn-import").addEventListener("click", function () { $("import-file").value = ""; $("import-file").click(); });
  $("import-file").addEventListener("change", function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (txt) {
      var parsed;
      try { parsed = parseBackup(txt); }
      catch (e) {
        var why = e.message === "not-json" ? "to nie jest poprawny plik JSON (może zły plik albo uszkodzony zapis)."
          : e.message === "empty" ? "plik jest pusty."
          : "to nie jest plik zestawu Albumy (oczekuję formatu „albumy-zestaw” albo „albumy-zestawy”).";
        return status("st-set", "Nie wczytałem „" + f.name + "”: " + why, true);
      }
      var j = parsed.data, src = j.biezacy || j;
      var parsedCur = parseAlbumsFromJson(src);
      var muz = muzFromJson(src);
      var nAlb = parsedCur.ids.length + parsedCur.x.length;
      var savedIn = parseSavedSets(j.zestawy);
      var savedNames = Object.keys(savedIn);
      var who = (src.dla || src.d || src.tytul || src.t || "").trim();
      var lines = "Wczytam plik „" + f.name + "”:\n• bieżąca praca" + (who ? " „" + who + "”" : "") + ": " + countMsg(parsedCur.ids.length, parsedCur.x.length, muz);
      if (savedNames.length) lines += "\n• zapisane zestawy: " + savedNames.length + " (" + savedNames.join(", ") + ")\nTo zastąpi bieżącą pracę i zapisane zestawy w tej przeglądarce. Kontynuować?";
      else lines += "\nTo zastąpi bieżącą pracę. Zapisane zestawy w przeglądarce zostaną. Kontynuować?";
      if (!confirm(lines)) return status("st-set", "Anulowane – nic nie zmieniłem.");
      if (j.dodane && j.dodane.length) {
        (j.dodane || []).forEach(function (a) {
          if (!a || !a.u || libFind(a.u)) return;
          lib.push({ u: a.u, t: a.t || "", c: a.c || "" });
        });
        saveLib();
      }
      applySet({ d: src.dla || src.d || "", t: src.tytul || src.t || "", ids: parsedCur.ids, x: parsedCur.x, muz: muz }, "");
      if (savedNames.length) {
        if (!jset(K_SETS, savedIn)) return;
        fillSetList("");
      } else fillSetList("");
      var msg = "Wczytany plik „" + f.name + "”: " + countMsg(parsedCur.ids.length, parsedCur.x.length, muz) + ".";
      if (savedNames.length) msg += " Przywróciłem też " + savedNames.length + " " + A.plural(savedNames.length, "zapisany zestaw", "zapisane zestawy", "zapisanych zestawów") + ".";
      else msg += " Zapisane zestawy w przeglądarce zostawiłem bez zmian.";
      status("st-set", msg);
      if (parsedCur.rest.length) return addLinks(parsedCur.rest);
    }).catch(function (e) { status("st-set", "Nie umiem odczytać tego pliku: " + e.message, true); });
  });

  /* ---------- muzyka ---------- */
  function applyMuz(muz) {
    var u = A.unpackSetMusic(muz) || { track: null, tracks: [], albums: {} };
    muzTracks = (u.tracks && u.tracks.length) ? u.tracks.slice() : (u.track ? [u.track] : []);
    muzAlbums = u.albums || {};
  }
  function importMuz(raw) {
    if (raw == null) return null;
    if (Array.isArray(raw) && A.looksLikeFullCatalog(raw)) return null;
    return A.unpackSetMusic(raw);
  }
  function trackLabel(t) {
    if (!t) return "";
    var src = t.k === "d" ? "Dysk Google" : "YouTube";
    return (t.t || (t.k === "d" ? "Plik z Dysku" : "Film z YouTube")) + " (" + src + ")";
  }
  function muzQuery() { return $("in-muz-search").value.trim().toLowerCase(); }
  function muzMatch(t, q) {
    if (!q) return true;
    return (t.t + " " + (t.w || "") + " " + t.id).toLowerCase().indexOf(q) !== -1;
  }
  function renderMuz() {
    if (!muzCat) { $("muz-cat").innerHTML = ""; return; }
    var ch = $("muz-chosen"), clr = $("btn-muz-clear");
    if (muzTracks.length) {
      var labels = muzTracks.map(function (t, i) { return (i + 1) + ". " + trackLabel(t); }).join(" · ");
      ch.innerHTML = "Muzyka tego zestawu (" + muzTracks.length + "): <b>" + A.esc(labels) + "</b>. Gość usłyszy " + (muzTracks.length > 1 ? "te utwory po kolei, w pętli" : "ten utwór w pętli") + " i może tylko włączyć albo wyłączyć.";
      ch.classList.add("on");
      if (clr) clr.hidden = false;
    } else {
      ch.textContent = muzCat.domyslny
        ? ("Nie wybrano jeszcze utworu dla tego zestawu – gość usłyszy utwór domyślny strony: " + trackLabel(muzCat.domyslny) + ". Może go tylko włączyć albo wyłączyć.")
        : "Nie wybrano jeszcze utworu dla tego zestawu – gość nie zobaczy przycisku muzyki.";
      ch.classList.remove("on");
      if (clr) clr.hidden = true;
    }
    var q = muzQuery(), years = {}, order = [];
    muzCat.tracks.forEach(function (t) {
      var y = (t.w || "").slice(0, 4) || "Inne";
      if (!years[y]) { years[y] = []; order.push(y); }
      years[y].push(t);
    });
    var html = "", shown = 0;
    order.forEach(function (y) {
      var vis = years[y].filter(function (t) { return muzMatch(t, q); });
      if (!vis.length) return;
      html += '<details class="mz-year" open data-y="' + A.esc(y) + '"><summary><span>' + A.esc(y) + "</span><span class=\"yc\">" + vis.length + "</span></summary>";
      vis.forEach(function (t) {
        var dis = t.embed === 0, ix = !dis ? trackIndex(t) : -1, on = ix >= 0;
        var meta = [];
        if (t.s) meta.push(A.fmtDur(t.s));
        if (t.short) meta.push("short");
        if (dis) meta.push("YouTube nie pozwala osadzić tego filmu na innej stronie");
        html += '<button type="button" class="mzrow' + (on ? " pick" : "") + (dis ? " noembed" : "") + '" data-id="' + A.esc(t.id) + '"' + (dis ? " disabled" : "") + ">" +
          (on ? '<span class="mz-num">' + (ix + 1) + "</span>" : "") +
          '<span class="mt">' + A.esc(t.t) + (meta.length ? '<span class="md">' + A.esc(meta.join(" · ")) + "</span>" : "") + "</span></button>";
        shown++;
      });
      html += "</details>";
    });
    $("muz-cat").innerHTML = html || '<p class="note">Brak utworów pasujących do wyszukiwania.</p>';
    $("muz-sum").textContent = muzCat.tracks.length + " " + A.plural(muzCat.tracks.length, "utwór", "utwory", "utworów") + " z kanału @niepale" + (q ? " · pokazuję " + shown : "");
    renderMuzAlbums();
  }
  function albumOptions() {
    var ids = Array.from(sel).sort(function (a, b) { return a - b; });
    return ids.map(function (n) { return cat.byN[n]; }).filter(Boolean);
  }
  function renderMuzAlbums() {
    var selEl = $("muz-alb-n");
    if (!selEl) return;
    var cur = selEl.value;
    selEl.innerHTML = '<option value="">— wybierz album —</option>' + albumOptions().map(function (a) {
      return '<option value="' + a.n + '">' + A.esc(a.t) + " (nr " + a.n + ")</option>";
    }).join("");
    if (cur && selEl.querySelector('option[value="' + cur + '"]')) selEl.value = cur;
    var keys = Object.keys(muzAlbums).sort(function (a, b) { return a - b; });
    $("muz-alb-list").innerHTML = keys.map(function (n) {
      var a = cat.byN[+n], list = A.tracksOf(muzAlbums[n]);
      var lab = list.length > 1 ? (list.length + " utwory: " + list.map(trackLabel).join(", ")) : (list[0] ? trackLabel(list[0]) : "");
      return '<div class="mz-alb-row" data-n="' + A.esc(n) + '"><span>' + A.esc(a ? a.t : ("Album nr " + n)) + " — " + A.esc(lab) +
        '</span><button type="button" class="btn warn mz-alb-del">Usuń</button></div>';
    }).join("");
  }
  function trackIndex(tr) {
    var k = A.musicKey(tr);
    for (var i = 0; i < muzTracks.length; i++) if (A.musicKey(muzTracks[i]) === k) return i;
    return -1;
  }
  function toggleTrack(tr, msg) {
    tr = A.normTrack(tr); if (!tr) return;
    var i = trackIndex(tr);
    if (i >= 0) muzTracks.splice(i, 1);
    else muzTracks.push(tr);
    renderMuz(); changed();
    if (msg) status("st-muz", msg);
  }
  function addTrack(tr, msg) {
    tr = A.normTrack(tr); if (!tr) return;
    if (trackIndex(tr) < 0) muzTracks.push(tr);
    renderMuz(); changed();
    if (msg) status("st-muz", msg);
  }
  $("muz-cat").addEventListener("click", function (e) {
    var row = e.target.closest(".mzrow"); if (!row || row.disabled || row.classList.contains("noembed")) return;
    var t = muzCat.tracks.filter(function (x) { return x.id === row.dataset.id; })[0];
    if (!t || t.embed === 0) return;
    var was = trackIndex(t) >= 0;
    toggleTrack(t, was
      ? ("Usunąłem z listy: " + trackLabel(t) + ".")
      : ("Dodany jako " + muzTracks.length + ": " + trackLabel(t) + "."));
  });
  var mzQ = null;
  $("in-muz-search").addEventListener("input", function () { clearTimeout(mzQ); mzQ = setTimeout(function () { renderMuz(); }, 150); });
  $("btn-muz-clear").addEventListener("click", function () {
    muzTracks = []; renderMuz(); changed();
    status("st-muz", "Usunąłem muzykę zestawu. Gość usłyszy utwór domyślny strony (jeśli jest), chyba że album ma własne utwory.");
  });
  $("btn-muz-add").addEventListener("click", function () {
    var links = A.extractLinks($("in-muz").value);
    if (!links.length) return status("st-muz", "Nie znalazłem żadnego linku (adres musi zaczynać się od https://).", true);
    var u = links[0], p = A.parseMusicLink(u);
    if (!p) return status("st-muz", "Nie rozpoznaję tego linku (potrzebny YouTube albo plik z Dysku Google).", true);
    var hit = muzCat && muzCat.byKey[A.musicKey(p)];
    if (hit && hit.embed === 0) return status("st-muz", "Ten film jest w katalogu, ale YouTube nie pozwala go osadzić: " + hit.t, true);
    $("btn-muz-add").disabled = true;
    var base = hit || { k: p.k, id: p.id, t: "" };
    (hit ? Promise.resolve(hit.t) : A.fetchMusicTitle(base)).then(function (t) {
      if (t) base.t = t;
      $("in-muz").value = ""; $("btn-muz-add").disabled = false;
      addTrack(base, "Dodany do listy: " + trackLabel(base) + (t ? "." : " (wpisz albo popraw tytuł, jeśli trzeba)."));
    });
  });
  $("btn-muz-alb").addEventListener("click", function () {
    var n = $("muz-alb-n").value;
    if (!n) return status("st-muz", "Najpierw wybierz album z listy.", true);
    if (!muzTracks.length) return status("st-muz", "Najpierw wybierz utwory (kliknij w katalogu albo wklej link).", true);
    muzAlbums[n] = muzTracks.length === 1
      ? { k: muzTracks[0].k, id: muzTracks[0].id, t: muzTracks[0].t || "" }
      : muzTracks.map(function (t) { return { k: t.k, id: t.id, t: t.t || "" }; });
    renderMuz(); changed();
    var a = cat.byN[+n];
    status("st-muz", "Album „" + (a ? a.t : n) + "” będzie miał " + (muzTracks.length > 1 ? (muzTracks.length + " utwory") : "utwór") + ": " + muzTracks.map(trackLabel).join(", ") + ".");
  });
  $("muz-alb-list").addEventListener("click", function (e) {
    if (!e.target.classList.contains("mz-alb-del")) return;
    var row = e.target.closest(".mz-alb-row"); if (!row) return;
    delete muzAlbums[row.dataset.n];
    renderMuz(); changed();
  });
  $("btn-muz-default").addEventListener("click", function () {
    if (muzTracks.length !== 1) return status("st-muz", "Do utworu domyślnego na stronie zaznacz dokładnie jeden utwór (kliknij nadmiarowe, żeby je odznaczyć).", true);
    var def = muzTracks[0];
    var tracks = (muzCat ? muzCat.tracks : []).map(function (t) {
      var o = { k: t.k, id: t.id, t: t.t }; if (t.s) o.s = t.s; if (t.w) o.w = t.w; if (t.short) o.short = 1; if (t.embed === 0) o.embed = 0; return o;
    });
    var data = { v: 1, zrodlo: (muzCat && muzCat.zrodlo) || "https://www.youtube.com/@niepale",
      domyslny: { k: def.k, id: def.id, t: def.t || "" }, tracks: tracks };
    var blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "muzyka.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    status("st-muz", "Zapisałem plik muzyka.json z domyślnym utworem „" + (def.t || def.id) + "”. Żeby zaczął obowiązywać na stronie, wgraj go do folderu data/ w repozytorium (zastępując dotychczasowy plik) albo wyślij mi ten plik, a ja go wgram i opublikuję.");
  });

  /* ---------- udostępnianie ---------- */
  function previewUrl() { return location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "") + "?z=" + payload; }
  $("btn-preview").addEventListener("click", function () { window.open(previewUrl(), "_blank", "noopener"); });
  $("btn-copy").addEventListener("click", function () {
    var t = $("share-link").value;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
      status("st-share", "Łącze skopiowane – wklej je w wiadomości (Ctrl+V).");
    }, function () { $("share-link").select(); document.execCommand("copy"); status("st-share", "Łącze zaznaczone i skopiowane."); });
  });
  $("btn-fb").addEventListener("click", function () { A.openFacebook(payload); });
  $("in-ded").addEventListener("input", changed);
  $("in-title").addEventListener("input", changed);

  window.__albumyTest = { fetchMeta: fetchMeta, fetchMusicTitle: A.fetchMusicTitle, parseMusicLink: A.parseMusicLink, parseBackup: parseBackup, probeStore: probeStore };

  /* ---------- start ---------- */

  /* ---------- zdarzenia Tablicy podarunkowej ---------- */
  ["gift-on", "gift-theme", "gift-shape", "gift-fill"].forEach(function (id) {
    if ($(id)) $(id).addEventListener("change", function () { changed(); });
  });
  if ($("gift-photo-pick")) {
    $("gift-photo-pick").addEventListener("change", function () {
      if (this.value && $("gift-photo-url")) $("gift-photo-url").value = "";
      changed();
    });
  }
  if ($("gift-photo-url")) {
    $("gift-photo-url").addEventListener("input", function () {
      if (this.value.trim() && $("gift-photo-pick")) $("gift-photo-pick").value = "";
      changed();
    });
  }
  if ($("in-person")) {
    $("in-person").addEventListener("input", updatePersonHits);
    $("in-person").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if ($("btn-person-set")) $("btn-person-set").click(); }
    });
  }
  function renderPersonChips() {
    var box = $("person-chips");
    if (!box) return;
    var names = Object.keys(facesIdx || {}).filter(function (p) { return faceIds(p).length; });
    names.sort(function (a, b) { return (faceIds(b).length - faceIds(a).length) || a.localeCompare(b, "pl"); });
    if (!names.length) { box.innerHTML = ""; box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<span class="chips-label">Osoby z kart twarzy (kliknij, żeby ułożyć tablicę):</span>' +
      '<label class="multi-toggle" title="Gdy zaznaczone, kolejne kliknięte osoby są dokładane do tablicy zamiast ją zastępować"><input type="checkbox" id="person-multi"> Łącz kilka osób (dodawaj zamiast zastępować)</label>' +
      names.map(function (p) {
      return '<button type="button" class="pchip" data-p="' + esc(p) + '" title="Ułóż tablicę dla: ' + esc(p) + '">' + esc(p) + ' <b>(' + faceIds(p).length + ')</b></button>';
    }).join("");
  }
  var multiPeople = [];
  function multiOn() { return !!($("person-multi") && $("person-multi").checked); }
  function joinNames(list) {
    if (list.length <= 1) return list.join("");
    return list.slice(0, -1).join(", ") + " i " + list[list.length - 1];
  }
  function multiDedication(list) {
    var gens = list.map(function (p) {
      return A.autoDedication(p).replace(/^Dla /, "").replace(/ — wspomnienia z naszych albumów$/, "");
    });
    return "Dla " + joinNames(gens) + " — wspomnienia z naszych albumów";
  }
  function paintMultiChips() {
    document.querySelectorAll(".pchip").forEach(function (x) { x.classList.toggle("active", multiPeople.indexOf(x.dataset.p) !== -1); });
  }
  /* Po odświeżeniu strony lastAutoDed jest puste; dedykację w stylu "Dla … — wspomnienia z naszych albumów" uznajemy za automatyczną. */
  function dedIsAuto() {
    var d = ded();
    return !d || d === lastAutoDed || /^Dla .+ — wspomnienia z naszych albumów$/.test(d);
  }
  function applyMultiPerson(name) {
    var res = findByPersonOrKeyword(name);
    var at = multiPeople.indexOf(name);
    if (at !== -1) {
      // ponowne kliknięcie tej samej osoby zdejmuje ją z tablicy (zostają albumy pozostałych wybranych osób)
      multiPeople.splice(at, 1);
      var keep = {};
      multiPeople.forEach(function (p) { findByPersonOrKeyword(p).ids.forEach(function (n) { keep[n] = 1; }); });
      res.ids.forEach(function (n) { if (!keep[n]) sel.delete(n); });
    } else {
      // pierwsza osoba w trybie łączenia zaczyna nową tablicę (zamiast dokładać do wszystkich albumów)
      if (!multiPeople.length) { sel.clear(); xon.clear(); }
      multiPeople.push(name);
      res.ids.forEach(function (n) { sel.add(n); });
    }
    if ($("gift-on")) $("gift-on").checked = true;
    var label = joinNames(multiPeople);
    if ($("in-person")) $("in-person").value = label;
    var curD = ded();
    if (dedIsAuto() && multiPeople.length) {
      var autoD = multiPeople.length === 1 ? A.autoDedication(multiPeople[0]) : multiDedication(multiPeople);
      $("in-ded").value = autoD;
      lastAutoDed = autoD;
    }
    if (multiPeople.length && (!ttl() || /^Albumy dla: /.test(ttl()))) $("in-title").value = "Albumy dla: " + label;
    repaintAll();
    renderGiftPreview();
    paintMultiChips();
    updatePersonHits();
    var total = sel.size + xList().length;
    status("st-set", (at !== -1 ? "Zdjąłem z tablicy: " : "Dołożyłem do tablicy: ") + name + ". Wybrane osoby: " + (label || "brak") +
      ". W zestawie: " + total + " " + A.plural(total, "album", "albumy", "albumów") + ".");
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".pchip");
    if (!b) return;
    if (multiOn()) { applyMultiPerson(b.dataset.p); return; }
    multiPeople = [b.dataset.p];
    if ($("in-person")) $("in-person").value = b.dataset.p;
    updatePersonHits();
    applyPersonSelection(true);
    document.querySelectorAll(".pchip").forEach(function (x) { x.classList.toggle("active", x === b); });
  });
  document.addEventListener("change", function (e) {
    if (!e.target || e.target.id !== "person-multi") return;
    if (e.target.checked) {
      var act = document.querySelector(".pchip.active");
      multiPeople = act ? [act.dataset.p] : [];
      status("st-set", "Łączenie osób włączone: klikaj kolejne osoby, a ich albumy będą dokładane do tablicy. Ponowne kliknięcie osoby ją zdejmuje. Własna dedykacja zostaje bez zmian.");
    } else {
      multiPeople = [];
    }
  });
  function applyPersonSelection(replace) {
    var q = $("in-person") ? $("in-person").value.trim() : "";
    if (!q) return status("gift-layout-info", "Najpierw wpisz imię lub hasło (np. Monika, Lwówek).", true);
    var res = findByPersonOrKeyword(q);
    if (!res.ids.length) return status("gift-layout-info", "Nie znalazłem albumów dla „" + q + "”.", true);
    if (replace) { sel.clear(); xon.clear(); }
    res.ids.forEach(function (n) { sel.add(n); });
    if ($("gift-on")) $("gift-on").checked = true;
    // Auto-fill dedication if empty or previously auto-filled
    var curD = ded();
    if (!curD || curD === lastAutoDed) {
      var mp = matchedPersons(q);
      var autoD = A.autoDedication(mp.length === 1 && foldTxt(mp[0]) === foldTxt(q) ? mp[0] : q);
      $("in-ded").value = autoD;
      lastAutoDed = autoD;
    }
    if (!ttl()) $("in-title").value = "Albumy dla: " + q;
    repaintAll();
    renderGiftPreview();
    status("st-set", (replace ? "Ułożyłem tablicę: " : "Dodałem do zestawu: ") + res.ids.length + " " + A.plural(res.ids.length, "album", "albumy", "albumów") + " dla „" + q + "”.");
  }
  if ($("btn-person-set")) $("btn-person-set").addEventListener("click", function () { applyPersonSelection(true); });
  if ($("btn-person-add")) $("btn-person-add").addEventListener("click", function () { applyPersonSelection(false); });

  Promise.all([A.loadCatalog(), A.loadMusicCatalog(), A.loadFacesIndex()]).then(function (r) {
    facesIdx = r[2] || {};
    var fCount = Object.keys(facesIdx).length;
    if ($("faces-status")) $("faces-status").textContent = fCount ? " (w tym indeks twarzy: " + fCount + " osób)" : " (tytuły albumów; po opisaniu kart dojdzie indeks twarzy)";
    renderPersonChips();
    cat = r[0];
    muzCat = r[1];
    probeStore();
    lib = jget(K_LIB, []);
    buildYears();
    var w = jget(K_WORK, null);
    if (w && w.m != null) {
      $("in-ded").value = w.d || ""; $("in-title").value = w.t || "";
      sel = new Set(A.maskToIds(w.m || "").filter(function (n) { return cat.byN[n]; }));
      xon = new Set((w.xon || []).filter(function (u) { return libFind(u); }));
      loadedKey = w.key || "";
      applyMuz(w.muz);
      applyGiftUi(w.g);
    } else {
      sel = new Set(cat.albums.map(function (a) { return a.n; }));
      xon = new Set(lib.map(function (a) { return a.u; }));
      muzTracks = []; muzAlbums = {};
    }
    renderMuz();
    fillSetList(loadedKey && sets()[loadedKey] ? loadedKey : "");
    repaintAll();
  }).catch(function (e) { status("st-set", "Nie udało się wczytać katalogu albumów: " + e.message, true); });
})();
