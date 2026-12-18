/* Albumy – wspólne funkcje (katalog, okładki, łącza do udostępniania) */
(function (global) {
  "use strict";
  var VER = "20261218b";
  var CANONICAL = "https://gladiator2201.github.io/albumy/";
  var LH3 = "https://lh3.googleusercontent.com/pw/";
  var catalog = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* Okładka w wymuszonym kwadratowym rozmiarze (miniatura). */
  function coverUrl(c, size) {
    c = String(c || "");
    if (!c) return "";
    size = size || 400;
    if (c.charAt(0) === "~") c = LH3 + c.slice(1);
    if (/^https:\/\/lh\d\.googleusercontent\.com\//.test(c)) {
      return c.replace(/=[^\/]*$/, "") + "=w" + size + "-h" + size + "-c";
    }
    return c;
  }
  function packCover(c) {
    c = String(c || "").trim();
    if (c.indexOf(LH3) === 0) return "~" + c.slice(LH3.length).replace(/=[^\/]*$/, "");
    return c;
  }

  function afId(u) {
    var m = String(u || "").match(/photos\.google\.com\/(?:u\/\d+\/)?share\/(AF1Qip[A-Za-z0-9_-]+)/);
    return m ? m[1] : "";
  }
  function shortCode(u) {
    var m = String(u || "").match(/goo\.gl\/(?:photos\/)?([A-Za-z0-9]+)\/?(?:[?#].*)?$/);
    return m ? m[1] : "";
  }
  function normUrl(u) {
    return String(u || "").trim().replace(/[.,;:!?)\]]+$/, "");
  }
  function linkKind(u) {
    u = normUrl(u);
    if (/photos\.app\.goo\.gl\/|goo\.gl\/photos\/|photos\.google\.com\//.test(u)) return "gphotos";
    if (/^https?:\/\/gladiator2201\.github\.io\//i.test(u)) return "gh";
    if (/^https?:\/\//i.test(u)) return "www";
    return "";
  }
  function extractLinks(text) {
    var out = [], seen = {}, m, re = /https?:\/\/[^\s<>"']+/gi;
    while ((m = re.exec(String(text || "")))) {
      var u = normUrl(m[0]);
      if (!seen[u]) { seen[u] = 1; out.push(u); }
    }
    return out;
  }

  function loadCatalog() {
    if (catalog) return Promise.resolve(catalog);
    return fetch((global.ALBUMY_BASE || "") + "catalog.json?v=" + VER).then(function (r) {
      if (!r.ok) throw new Error("katalog " + r.status);
      return r.json();
    }).then(function (j) {
      var c = { albums: j.albums, byN: {}, byShort: {}, byAf: {}, byUrl: {}, maxN: 0, years: [] };
      var yrs = {};
      j.albums.forEach(function (a) {
        c.byN[a.n] = a;
        c.byUrl[a.u] = a;
        if (a.s) c.byShort[a.s] = a;
        var f = afId(a.u); if (f) c.byAf[f] = a;
        if (a.n > c.maxN) c.maxN = a.n;
        if (!yrs[a.y]) { yrs[a.y] = 1; c.years.push(a.y); }
      });
      catalog = c;
      return c;
    });
  }
  function findInCatalog(c, u) {
    u = normUrl(u);
    if (c.byUrl[u]) return c.byUrl[u];
    var s = shortCode(u); if (s && c.byShort[s]) return c.byShort[s];
    var f = afId(u); if (f && c.byAf[f]) return c.byAf[f];
    var g = u.replace(/index\.html$/, "").replace(/\/?$/, "/");
    if (c.byUrl[g]) return c.byUrl[g];
    return null;
  }

  /* base64url */
  function b64e(bytes) {
    var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64d(str) {
    str = String(str).replace(/-/g, "+").replace(/_/g, "/");
    while (str.length % 4) str += "=";
    var s = atob(str), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  function idsToMask(ids) {
    var max = -1; ids.forEach(function (n) { if (n > max) max = n; });
    var b = new Uint8Array(Math.floor(max / 8) + 1);
    ids.forEach(function (n) { b[n >> 3] |= 1 << (n & 7); });
    return b64e(b);
  }
  function maskToIds(m) {
    var b = b64d(m), out = [];
    for (var i = 0; i < b.length; i++) for (var k = 0; k < 8; k++) if (b[i] & (1 << k)) out.push(i * 8 + k);
    return out;
  }
  function pipe(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (a) { return new Uint8Array(a); });
  }


  /* ---- muzyka (YouTube / Dysk Google) ---- */
  function parseYtId(s) {
    s = String(s || "").trim();
    var m = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    return "";
  }
  function parseDriveId(s) {
    s = String(s || "").trim();
    if (/^d:/.test(s)) s = s.slice(2);
    var m = s.match(/\/file\/d\/([A-Za-z0-9_-]+)/) || s.match(/[?&#]id=([A-Za-z0-9_-]+)/);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{16,}$/.test(s) && !/^https?:/i.test(s)) return s;
    return "";
  }
  function parseMusicLink(u) {
    u = normUrl(u);
    if (!u) return null;
    if (/youtu(\.be|be\.com|be-nocookie\.com)/i.test(u) || /^[A-Za-z0-9_-]{11}$/.test(u)) {
      var y = parseYtId(u); return y ? { k: "yt", id: y } : null;
    }
    if (/drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com|^d:/.test(u) || /^[A-Za-z0-9_-]{16,}$/.test(u)) {
      var d = parseDriveId(u); return d ? { k: "d", id: d } : null;
    }
    return null;
  }
  function musicParam(tr) {
    if (Array.isArray(tr)) return tr.map(musicParam).filter(Boolean).join(",");
    if (!tr) return "";
    return tr.k === "d" ? "d:" + tr.id : tr.id;
  }
  function parseOneMusicParam(m) {
    m = String(m || "").trim();
    if (!m) return null;
    if (/^d:/.test(m)) return { k: "d", id: m.slice(2) };
    if (/^yt:/.test(m)) return { k: "yt", id: m.slice(3) };
    return parseMusicLink(m);
  }
  function parseMusicParam(m) {
    m = String(m || "").trim();
    if (!m) return null;
    var parts = m.split(",").map(function (p) { return parseOneMusicParam(p.trim()); }).filter(Boolean);
    if (!parts.length) return null;
    if (parts.length === 1) return parts[0];
    return { k: parts[0].k, id: parts[0].id, t: parts[0].t || "", tracks: parts };
  }
  function musicKey(tr) { return (tr.k || "yt") + ":" + tr.id; }
  function driveStreamUrls(id) {
    id = encodeURIComponent(id);
    return [
      "https://drive.usercontent.google.com/download?id=" + id + "&export=download",
      "https://drive.google.com/uc?export=download&id=" + id,
      "https://docs.google.com/uc?export=download&id=" + id
    ];
  }
  function drivePreviewUrl(id) { return "https://drive.google.com/file/d/" + encodeURIComponent(id) + "/preview"; }
  function fmtDur(s) {
    s = Math.round(+s || 0); if (!s) return "";
    var m = Math.floor(s / 60), sec = s % 60;
    return m + ":" + (sec < 10 ? "0" : "") + sec;
  }
  function fetchMusicTitle(tr) {
    if (tr.k === "yt") {
      var url = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + tr.id);
      return fetch(url).then(function (r) { if (!r.ok) throw new Error("oembed " + r.status); return r.json(); })
        .then(function (j) { return (j && j.title) || ""; })
        .catch(function () { return ""; });
    }
    if (tr.k === "d") {
      function cleanName(name) {
        name = String(name || "").trim();
        name = name.replace(/\s*[-–—]\s*Google Drive\s*$/i, "");
        return name.replace(/\.(mp3|m4a|wav|ogg|aac|flac)$/i, "").trim();
      }
      return fetch("https://api.microlink.io/?url=" + encodeURIComponent("https://drive.google.com/file/d/" + tr.id + "/view")).then(function (r) { return r.json(); }).then(function (j) {
        return cleanName((j && j.data && j.data.title) || "");
      }).catch(function () { return ""; });
    }
    return Promise.resolve("");
  }

  var musicCat = null;
  function normTrack(t) {
    if (!t) return null;
    if (Array.isArray(t)) t = { k: t[0], id: t[1], t: t[2], n: t[3] };
    if (!t.k || !t.id) {
      var p = parseMusicLink(t.u || t.url || t.id); if (!p) return null;
      t = { k: p.k, id: p.id, t: t.t || t.tytul || "", n: t.n || t.album };
    }
    var out = { k: t.k, id: String(t.id), t: t.t || "" };
    if (t.s) out.s = +t.s;
    if (t.w) out.w = t.w;
    if (t.embed === 0 || t.embed === false) out.embed = 0;
    if (t.short) out.short = 1;
    if (t.n) out.n = +t.n;
    return out;
  }
  function loadMusicCatalog() {
    if (musicCat) return Promise.resolve(musicCat);
    return fetch((global.ALBUMY_BASE || "") + "data/muzyka.json?v=" + VER).then(function (r) {
      if (!r.ok) throw new Error("muzyka " + r.status);
      return r.json();
    }).then(function (j) {
      var tracks = (j.tracks || []).map(normTrack).filter(Boolean);
      musicCat = { zrodlo: j.zrodlo || j.channel || "", tracks: tracks, byKey: {}, domyslny: null };
      tracks.forEach(function (t) { musicCat.byKey[musicKey(t)] = t; });
      var d = normTrack(j.domyslny || j.default);
      if (d && musicCat.byKey[musicKey(d)]) {
        var hit = musicCat.byKey[musicKey(d)];
        if (!d.t) d.t = hit.t;
        if (!d.s && hit.s) d.s = hit.s;
      }
      musicCat.domyslny = d || null;
      return musicCat;
    }).catch(function () {
      musicCat = { zrodlo: "", tracks: [], byKey: {}, domyslny: null };
      return musicCat;
    });
  }
  function catalogPlayable() {
    return ((musicCat && musicCat.tracks) || []).filter(function (t) { return t.embed !== 0; });
  }
  function packMusicList(list) {
    return unpackMusicList(list).map(function (t) {
      var a = [t.k, t.id, t.t || ""];
      if (t.n) a.push(+t.n);
      return a;
    });
  }
  function unpackMusicList(x) { return (x || []).map(normTrack).filter(Boolean); }
  function packOneTrack(tr) {
    tr = normTrack(tr);
    return tr ? [tr.k, tr.id, tr.t || ""] : null;
  }
  function tracksOf(x) {
    if (!x) return [];
    if (Array.isArray(x) && (x[0] === "yt" || x[0] === "d") && typeof x[1] === "string") {
      var one = normTrack(x); return one ? [one] : [];
    }
    if (Array.isArray(x)) return unpackMusicList(x);
    if (x.tracks) return tracksOf(x.tracks);
    if (x.track) return tracksOf(x.track);
    var t = normTrack(x); return t ? [t] : [];
  }
  function packTrackOrList(x) {
    var list = tracksOf(x).map(packOneTrack).filter(Boolean);
    if (!list.length) return null;
    return list.length === 1 ? list[0] : list;
  }
  /* muz w zestawie: jeden utwór [k,id,t], lista utworów albo {t, am}.
     Stare pliki: pełny katalog = brak wyboru; {off,x} = lista z x albo pierwszy nieodznaczony. */
  function packSetMusic(muz) {
    if (!muz) return undefined;
    var tracks = muz.tracks, albums = muz.albums || {};
    if ((!tracks || !tracks.length) && !muz.track && !Object.keys(albums).length && (muz.off || muz.x || muz.explicit || Array.isArray(muz))) {
      muz = unpackSetMusic(muz) || {};
      tracks = muz.tracks; albums = muz.albums || {};
    }
    if ((!tracks || !tracks.length) && muz.track) tracks = [muz.track];
    var t = packTrackOrList(tracks), am = {};
    Object.keys(albums).forEach(function (n) {
      var p = packTrackOrList(albums[n]); if (p) am[n] = p;
    });
    if (t && !Object.keys(am).length) return t;
    var o = {};
    if (t) o.t = t;
    if (Object.keys(am).length) o.am = am;
    return Object.keys(o).length ? o : undefined;
  }
  function looksLikeFullCatalog(list) {
    var cat = catalogPlayable();
    if (!list || !cat.length) return false;
    if (list.length < Math.max(20, cat.length - 5)) return false;
    var keys = {};
    list.forEach(function (t) { t = normTrack(t); if (t) keys[musicKey(t)] = 1; });
    var hit = 0;
    cat.forEach(function (t) { if (keys[musicKey(t)]) hit++; });
    return hit >= Math.min(list.length, cat.length) - 2;
  }
  function unpackSetMusic(p) {
    if (p == null) return null;
    function wrap(list, albums) {
      list = (list || []).map(normTrack).filter(Boolean);
      return { track: list[0] || null, tracks: list, albums: albums || {} };
    }
    function listFrom(v) { return tracksOf(v); }
    if (Array.isArray(p) && (p[0] === "yt" || p[0] === "d") && typeof p[1] === "string") return wrap([normTrack(p)]);
    if (Array.isArray(p)) {
      if (looksLikeFullCatalog(p)) return wrap([]);
      return wrap(unpackMusicList(p));
    }
    if (typeof p !== "object") return null;
    if (p.t || p.am || p.track || p.tracks || p.albums) {
      var albums = {}, src = p.am || p.albums || {};
      Object.keys(src).forEach(function (n) {
        var list = listFrom(src[n]);
        if (list.length) albums[n] = list.length === 1 ? list[0] : list;
      });
      var list = listFrom(p.t || p.tracks || p.track);
      if (looksLikeFullCatalog(list) || (Array.isArray(p.t) && looksLikeFullCatalog(p.t))) list = [];
      return wrap(list, albums);
    }
    if (p.off || p.x || p.explicit) {
      var extras = unpackMusicList(p.x);
      if (extras.length) return wrap(extras);
      if ((p.off || [])[0] !== "*") {
        var off = {};
        (p.off || []).forEach(function (id) { off[id] = 1; });
        var kept = catalogPlayable().filter(function (t) { return !off[t.id] && !off[musicKey(t)]; });
        if (looksLikeFullCatalog(kept)) return wrap([]);
        return wrap(kept);
      }
      return wrap([]);
    }
    return wrap(listFrom(p));
  }
  function enrichTitles(list) {
    return (list || []).map(function (t) {
      t = normTrack(t);
      if (t && !t.t && musicCat && musicCat.byKey[musicKey(t)]) t.t = musicCat.byKey[musicKey(t)].t;
      return t;
    }).filter(Boolean);
  }
  function resolveMusic(setMuz, albumN, mParam) {
    var muz = setMuz;
    if (muz && !muz.track && !muz.tracks && !muz.albums && (muz.off || muz.x || muz.explicit || Array.isArray(muz))) muz = unpackSetMusic(muz);
    var tracks = [], src = "";
    if (mParam && (mParam.tracks || mParam.id)) {
      tracks = enrichTitles(mParam.tracks || [mParam]);
      src = "param";
    } else if (muz && albumN != null && muz.albums && muz.albums[albumN]) {
      tracks = enrichTitles(tracksOf(muz.albums[albumN]));
      src = "album";
    } else if (muz && ((muz.tracks && muz.tracks.length) || muz.track)) {
      tracks = enrichTitles((muz.tracks && muz.tracks.length) ? muz.tracks : [muz.track]);
      src = "set";
    } else if (musicCat && musicCat.domyslny) {
      tracks = enrichTitles([musicCat.domyslny]);
      src = "default";
    }
    return { track: tracks[0] || null, tracks: tracks, sel: 0, src: tracks.length ? src : "" };
  }


  /* ---- indeks twarzy (opcjonalny, gdy Stach opisze karty) ---- */
  var facesIndex = null;
  function loadFacesIndex() {
    if (facesIndex) return Promise.resolve(facesIndex);
    return fetch((global.ALBUMY_BASE || "") + "faces_index.json?v=" + VER).then(function (r) {
      if (!r.ok) return {};
      return r.json();
    }).then(function (j) {
      facesIndex = (j && typeof j === "object") ? j : {};
      return facesIndex;
    }).catch(function () { facesIndex = {}; return facesIndex; });
  }

  /* ---- automatyczna dedykacja po imieniu ---- */
  function autoDedication(name) {
    name = String(name || "").trim();
    if (!name) return "";
    // Imiona z dopiskiem (np. "Halina z Płakowic"): odmieniamy samo imię, resztę zostawiamy
    var parts = name.split(/\s+/);
    if (parts.length > 1 && /^(z|ze|od|w)$/i.test(parts[1])) {
      var first = autoDedication(parts[0]).replace(/^Dla /, "").replace(/ — wspomnienia z naszych albumów$/, "");
      return "Dla " + first + " " + parts.slice(1).join(" ") + " — wspomnienia z naszych albumów";
    }
    var low = name.toLowerCase();
    var known = {
      "stanisław": "Stanisława", "stanislaw": "Stanisława", "stanisława": "Stanisławy", "stanislawa": "Stanisławy",
      "michał": "Michała", "michal": "Michała", "ryszard": "Ryszarda", "kamil": "Kamila", "krystian": "Krystiana",
      "sylwia": "Sylwii", "selena": "Seleny", "mateusz": "Mateusza", "ada": "Ady", "roman": "Romana",
      "radosław": "Radosława", "radoslaw": "Radosława", "artur": "Artura", "bożena": "Bożeny", "bozena": "Bożeny",
      "ludwika": "Ludwiki", "zofia": "Zofii",
      "monika": "Moniki", "danusia": "Danusi", "danuta": "Danuty",
      "oliwia": "Oliwii", "paulina": "Pauliny", "paulinka": "Paulinki",
      "kornel": "Kornela", "stach": "Stacha", "stachu": "Stacha",
      "ania": "Ani", "anna": "Anny", "dorota": "Doroty",
      "karolinka": "Karolinki", "karolina": "Karoliny", "malgosia": "Malgosi",
      "małgosia": "Małgosi", "bronia": "Broni", "marian": "Mariana",
      "tomasz": "Tomasza", "tomek": "Tomka", "andrzej": "Andrzeja",
      "krzysztof": "Krzysztofa", "krzysiek": "Krzyśka", "janusz": "Janusza",
      "zosia": "Zosi", "kasia": "Kasi", "basia": "Basi", "ela": "Eli",
      "ala": "Ali", "ola": "Oli", "ewa": "Ewy", "magda": "Magdy",
      "halina": "Haliny", "irena": "Ireny", "teresa": "Teresy"
    };
    var gen = known[low];
    if (!gen) {
      if (/[kg]a$/i.test(name)) gen = name.slice(0, -1) + "i";
      else if (/ia$/i.test(name)) gen = name.slice(0, -1) + "i";
      else if (/a$/i.test(name)) gen = name.slice(0, -1) + "y";
      else if (/[bcdfghjklmnpqrstvwxzłńśźż]$/i.test(name)) gen = name + "a";
      else gen = name;
    }
    return "Dla " + gen + " — wspomnienia z naszych albumów";
  }

  /* ---- geometria Tablicy podarunkowej ("żołnierze wokół namiotu") ---- */
  function computeGiftLayout(N, shapePref) {
    shapePref = shapePref || "auto";
    N = Math.max(0, Math.floor(+N || 0));
    if (N === 0) return { cols: 3, rows: 3, cw: 1, ch: 1, colStart: 2, rowStart: 2, slots: 8, fillers: 8 };
    if (N === 1) return { cols: 3, rows: 1, cw: 1, ch: 1, colStart: 2, rowStart: 1, slots: 2, fillers: 1 };
    if (N === 2) return { cols: 3, rows: 1, cw: 1, ch: 1, colStart: 2, rowStart: 1, slots: 2, fillers: 0 };
    if (N === 3) return { cols: 3, rows: 2, cw: 1, ch: 2, colStart: 2, rowStart: 1, slots: 4, fillers: 1 };
    if (N === 4) return { cols: 3, rows: 2, cw: 1, ch: 2, colStart: 2, rowStart: 1, slots: 4, fillers: 0 };
    if (N === 5) return { cols: 4, rows: 3, cw: 2, ch: 3, colStart: 2, rowStart: 1, slots: 6, fillers: 1 };
    if (N === 6) return { cols: 4, rows: 3, cw: 2, ch: 3, colStart: 2, rowStart: 1, slots: 6, fillers: 0 };

    var best = null, bestScore = 1e9;
    var maxCols = Math.min(10, Math.max(7, Math.ceil(Math.sqrt(N + 9)) + 3));
    var maxRows = Math.min(16, Math.max(6, Math.ceil(Math.sqrt(N + 9)) + 4));

    for (var cols = 3; cols <= maxCols; cols++) {
      for (var rows = 3; rows <= maxRows; rows++) {
        var ratio = cols / rows;
        if (N <= 40 && (ratio < 0.72 || ratio > 1.85)) continue;
        if (N > 40 && (ratio < 0.45 || ratio > 2.2)) continue;
        for (var cw = 1; cw <= Math.min(4, cols - 2); cw++) {
          if ((cols - cw) % 2 !== 0) continue;
          for (var ch = 1; ch <= Math.min(3, rows - 2); ch++) {
            if ((rows - ch) % 2 !== 0) continue;
            if (ch > cw + 1 || cw > ch + 2) continue;
            var slots = cols * rows - cw * ch;
            if (slots < N) continue;
            var fillers = slots - N;
            if (fillers > 2) continue;
            var score = fillers * 12;
            var idealCenter = N <= 10 ? 1.5 : (N <= 20 ? 4 : 6);
            score += Math.abs(cw * ch - idealCenter) * 1.1;
            if (shapePref === "sq") {
              score += Math.abs(cols - rows) * 6;
            } else if (shapePref === "rect") {
              score += Math.abs(ratio - 1.45) * 6 + (cols <= rows ? 4 : 0);
            } else {
              score += (cols < rows ? 4.5 : 0) + Math.abs(ratio - 1.25) * 2.5;
            }
            score += (cols * rows) * 0.12;
            if (score < bestScore) {
              bestScore = score;
              best = {
                cols: cols, rows: rows, cw: cw, ch: ch,
                colStart: (cols - cw) / 2 + 1,
                rowStart: (rows - ch) / 2 + 1,
                slots: slots, fillers: fillers
              };
            }
          }
        }
      }
    }
    if (!best) {
      var c = 6, cw2 = 2, ch2 = 2;
      var r = Math.max(4, Math.ceil((N + cw2 * ch2) / c));
      if ((r - ch2) % 2 !== 0) r++;
      var sl = c * r - cw2 * ch2;
      best = { cols: c, rows: r, cw: cw2, ch: ch2, colStart: (c - cw2) / 2 + 1, rowStart: (r - ch2) / 2 + 1, slots: sl, fillers: sl - N };
    }
    return best;
  }

  /* Współrzędne (1-based) wszystkich wolnych kafelków wokół środka + indeksy dla dopełnień */
  function giftSlotPositions(layout) {
    var pos = [];
    var c1 = layout.colStart, c2 = layout.colStart + layout.cw - 1;
    var r1 = layout.rowStart, r2 = layout.rowStart + layout.ch - 1;
    for (var r = 1; r <= layout.rows; r++) {
      for (var c = 1; c <= layout.cols; c++) {
        if (c >= c1 && c <= c2 && r >= r1 && r <= r2) continue;
        pos.push({ r: r, c: c });
      }
    }
    var fillerSet = {};
    var f = layout.fillers || 0;
    if (f === 1) {
      // Symetrycznie na dole pośrodku (albo w połowie listy)
      var midC = Math.ceil(layout.cols / 2), pick = -1;
      for (var i = pos.length - 1; i >= 0; i--) {
        if (pos[i].r === layout.rows && pos[i].c === midC) { pick = i; break; }
      }
      if (pick < 0) pick = Math.floor(pos.length / 2);
      fillerSet[pick] = true;
    } else if (f > 1) {
      for (var k = 0; k < f; k++) {
        var idx = Math.floor((k + 0.5) * pos.length / f);
        while (fillerSet[idx] && idx < pos.length - 1) idx++;
        fillerSet[idx] = true;
      }
    }
    return { pos: pos, fillerSet: fillerSet };
  }

  function packGift(g) {
    if (!g || !g.on) return undefined;
    var o = { on: 1 };
    if (g.th && g.th !== "grafit") o.th = g.th;
    if (g.fill && g.fill !== "gif") o.fill = g.fill;
    if (g.sh && g.sh !== "auto") o.sh = g.sh;
    if (g.ph) o.ph = packCover(g.ph);
    if (g.sub) o.sub = String(g.sub).slice(0, 120);
    return o;
  }
  function unpackGift(g) {
    if (!g || !g.on) return null;
    return {
      on: true,
      th: (g.th === "granat" || g.th === "bordo") ? g.th : "grafit",
      fill: g.fill === "pad" ? "pad" : "gif",
      sh: (g.sh === "sq" || g.sh === "rect") ? g.sh : "auto",
      ph: g.ph || "",
      sub: g.sub || ""
    };
  }

  /* zestaw: {d: dedykacja, t: tytuł, ids: [numery z katalogu], x: [{u,t,c}] dodane spoza katalogu} */
  function encodeSet(set) {
    var p = { v: 1, d: set.d || "", t: set.t || "", m: idsToMask(set.ids || []) };
    if (set.x && set.x.length) p.x = set.x.map(function (a) { return [a.u, a.t || "", packCover(a.c)]; });
    var muz = packSetMusic(set.muz);
    if (muz) p.muz = muz;
    var g = packGift(set.g);
    if (g) p.g = g;
    var bytes = new TextEncoder().encode(JSON.stringify(p));
    var plain = "j." + b64e(bytes);
    if (typeof CompressionStream === "undefined") return Promise.resolve(plain);
    return pipe(bytes, new CompressionStream("deflate-raw")).then(function (z) {
      return z.length < bytes.length ? "z." + b64e(z) : plain;
    }, function () { return plain; });
  }
  function decodeSet(raw) {
    raw = String(raw || "").replace(/^#/, "").trim();
    var step;
    try {
      if (raw.indexOf("z.") === 0) step = pipe(b64d(raw.slice(2)), new DecompressionStream("deflate-raw"));
      else if (raw.indexOf("j.") === 0) step = Promise.resolve(b64d(raw.slice(2)));
      else return Promise.resolve(null);
    } catch (e) { return Promise.resolve(null); }
    return step.then(function (b) {
      var p = JSON.parse(new TextDecoder().decode(b));
      return {
        d: p.d || "", t: p.t || "",
        ids: p.m ? maskToIds(p.m) : [],
        x: (p.x || []).map(function (a) { return { u: a[0], t: a[1], c: a[2] }; }),
        muz: unpackSetMusic(p.muz),
        g: unpackGift(p.g)
      };
    }).catch(function () { return null; });
  }
  function payloadFromLocation() {
    try {
      var q = new URLSearchParams(location.search).get("z");
      if (q) return /^[zj]\./.test(q) ? q : "z." + q;
    } catch (e) {}
    return String(location.hash || "").replace(/^#/, "");
  }
  function albumUrl(n) { return CANONICAL + "a/" + n; }
  function shareUrl(hashPart) { return CANONICAL + "?z=" + hashPart; }
  function facebookUrl(hashPart) {
    return "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(shareUrl(hashPart));
  }
  function openFacebook(hashPart) {
    var w = 640, h = 680, l = Math.max(0, (screen.width - w) / 2), t = Math.max(0, (screen.height - h) / 2);
    var win = global.open(facebookUrl(hashPart), "fbshare", "width=" + w + ",height=" + h + ",left=" + l + ",top=" + t + ",scrollbars=yes,resizable=yes");
    if (win) try { win.opener = null; } catch (e) {}
  }
  function yearOf(a) {
    if (a.y) return a.y;
    var m = String(a.t || "").match(/^((?:19|20)\d\d)\b/);
    return m ? m[1] : "Dodane";
  }
  /* Albumy zestawu w kolejności: lata rosnąco, pokazy, dodane */
  function resolveSet(c, set) {
    var list = [];
    (set.ids || []).forEach(function (n) { if (c.byN[n]) list.push(c.byN[n]); });
    (set.x || []).forEach(function (a, i) { list.push({ n: "x" + i, y: yearOf(a), t: a.t || a.u, u: a.u, c: a.c, extra: true }); });
    function rank(y) { return /^\d{4}$/.test(y) ? 0 : (y === "Flog Danusi" ? 1 : y === "Pokazy" ? 2 : 3); }
    list.sort(function (a, b) {
      return (rank(a.y) - rank(b.y)) || String(a.y).localeCompare(String(b.y)) ||
        String(a.t).localeCompare(String(b.t), "pl", { numeric: true });
    });
    return list;
  }
  function plural(n, one, few, many) {
    var d = n % 10, dd = n % 100;
    if (n === 1) return one;
    if (d >= 2 && d <= 4 && !(dd >= 12 && dd <= 14)) return few;
    return many;
  }

  global.Albumy = {
    VER: VER, CANONICAL: CANONICAL, esc: esc, coverUrl: coverUrl, packCover: packCover,
    afId: afId, shortCode: shortCode, linkKind: linkKind, extractLinks: extractLinks, normUrl: normUrl,
    loadCatalog: loadCatalog, findInCatalog: findInCatalog,
    idsToMask: idsToMask, maskToIds: maskToIds, encodeSet: encodeSet, decodeSet: decodeSet,
    payloadFromLocation: payloadFromLocation, shareUrl: shareUrl, albumUrl: albumUrl, facebookUrl: facebookUrl, openFacebook: openFacebook,
    resolveSet: resolveSet, yearOf: yearOf, plural: plural,
    parseYtId: parseYtId, parseDriveId: parseDriveId, parseMusicLink: parseMusicLink,
    musicParam: musicParam, parseMusicParam: parseMusicParam, musicKey: musicKey,
    driveStreamUrls: driveStreamUrls, drivePreviewUrl: drivePreviewUrl, fmtDur: fmtDur,
    fetchMusicTitle: fetchMusicTitle, loadMusicCatalog: loadMusicCatalog, catalogPlayable: catalogPlayable,
    packSetMusic: packSetMusic, unpackSetMusic: unpackSetMusic, resolveMusic: resolveMusic, tracksOf: tracksOf,
    packMusicList: packMusicList, unpackMusicList: unpackMusicList, packOneTrack: packOneTrack, looksLikeFullCatalog: looksLikeFullCatalog, normTrack: normTrack,
    loadFacesIndex: loadFacesIndex, autoDedication: autoDedication, computeGiftLayout: computeGiftLayout, giftSlotPositions: giftSlotPositions, packGift: packGift, unpackGift: unpackGift
  };
})(window);
