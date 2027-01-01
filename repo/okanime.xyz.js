// ==JiruHubExtension==
// @name         OkAnime AR
// @version      v1.1.2
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://ww3.okanime.xyz/favicon.ico
// @package      okanime.xyz
// @type         bangumi
// @webSite      https://ww3.okanime.xyz
// @description  Anime from OkAnime: latest episode schedule, search, series with auto-chained seasons, direct mp4/HLS playback (streamruby/uqload/mp4upload).
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    return "https://ww3.okanime.xyz";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  _enc(s) {
    const str = String(s);
    if (!/[^\x00-\x7F]/.test(str)) {
      return str;
    }
    let out = "";
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 128) {
        out += str.charAt(i);
        continue;
      }
      let c = code;
      if (c >= 55296 && c <= 56319 && i + 1 < str.length) {
        const lo = str.charCodeAt(i + 1);
        if (lo >= 56320 && lo <= 57343) {
          c = 65536 + ((c - 55296) << 10) + (lo - 56320);
          i++;
        }
      }
      const bytes = [];
      if (c < 2048) {
        bytes.push(192 | (c >> 6), 128 | (c & 63));
      } else if (c < 65536) {
        bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
      } else {
        bytes.push(240 | (c >> 18), 128 | ((c >> 12) & 63), 128 | ((c >> 6) & 63), 128 | (c & 63));
      }
      for (let b = 0; b < bytes.length; b++) {
        let h = bytes[b].toString(16).toUpperCase();
        if (h.length < 2) {
          h = "0" + h;
        }
        out += "%" + h;
      }
    }
    return out;
  }

  _get(urlOrPath, headers) {
    const h = headers || {};
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = this._enc(urlOrPath);
      return this.request("", { headers: h });
    }
    return this.request(this._enc(urlOrPath), { headers: h });
  }

  async _safe(req) {
    try {
      return await req();
    } catch (e) {
      return null;
    }
  }

  _html(res) {
    if (typeof res === "string") {
      return res;
    }
    if (res === null || res === undefined) {
      return "";
    }
    try {
      const s = JSON.stringify(res);
      return s && s !== "null" ? s : "";
    } catch (e) {
      return "";
    }
  }

  _ensureHtml(res) {
    const html = this._html(res);
    if (!html) {
      throw new Error("تعذّر الوصول إلى OkAnime — الموقع قد يكون متوقفًا مؤقتًا، حاول لاحقًا");
    }
    if (/Error code 525|SSL handshake failed/i.test(html)) {
      throw new Error("موقع OkAnime متوقف مؤقتًا (Cloudflare 525) — حاول لاحقًا");
    }
    return html;
  }

  _normUrl(u) {
    let s = this._decode(String(u).trim());
    if (s.indexOf("//") === 0) {
      s = "https:" + s;
    }
    if (/^https?:\/\//i.test(s)) {
      return s;
    }
    return this._abs(s);
  }

  // Real cover from a card block, ignoring lazy-load placeholder gifs.
  _coverFrom(block) {
    const t = String(block || "");
    const bad = /(?:load|grey|gray|placeholder|spacer|blank|loading|no[-_]?image)[^"')\s]*\.(?:gif|png|svg)|assets\/images\/(?:load|grey|gray)\.(?:gif|png)/i;
    const pats = [
      /data-img=["']([^"']+)["']/i,
      /data-src=["']([^"']+)["']/i,
      /data-lazy-src=["']([^"']+)["']/i,
      /background-image:\s*url\(['"]?([^'")]+)/i,
      /<img[^>]+src=["']([^"']+)["']/i,
    ];
    for (let i = 0; i < pats.length; i++) {
      const m = t.match(pats[i]);
      if (m && m[1] && !bad.test(m[1])) {
        return this._normUrl(m[1]);
      }
    }
    return "";
  }

  _json(res) {
    if (res && typeof res === "object") {
      return res;
    }
    try {
      return JSON.parse(String(res));
    } catch (e) {
      return null;
    }
  }

  _decode(s) {
    return String(s)
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  _strip(s) {
    return this._decode(String(s).replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  _origin(url) {
    const m = String(url).match(/^(https?:\/\/[^\/]+)/);
    return m ? m[1] : "";
  }

  _epNum(s) {
    const m = String(s).match(/episode-(\d+)/);
    return m ? parseInt(m[1], 10) : -1;
  }

  // Dean-Edwards packer (streamruby / uqload family)
  _unpack(packed) {
    const tail = packed.match(/',(\d+),(\d+),'([\s\S]*)'\.split\('\|'\)\)+/);
    if (!tail) {
      return "";
    }
    const radix = parseInt(tail[1], 10);
    const count = parseInt(tail[2], 10);
    const dict = tail[3].split("|");
    const marker = "'," + tail[1] + "," + tail[2] + ",'";
    const start = packed.indexOf("}(");
    const srcStart = start < 0 ? -1 : packed.indexOf("'", start) + 1;
    const srcEnd = packed.indexOf(marker);
    if (srcStart <= 0 || srcEnd < 0) {
      return "";
    }
    let p2 = packed.slice(srcStart, srcEnd).replace(/\\'/g, "'");
    for (let c = count; c >= 0; c--) {
      const val = dict[c];
      if (val) {
        p2 = p2.split(new RegExp("\\b" + c.toString(radix) + "\\b")).join(val);
      }
    }
    return p2;
  }

  async _aliveHls(u, headers) {
    const h = {};
    const src = headers || {};
    for (const k in src) {
      if (Object.prototype.hasOwnProperty.call(src, k)) {
        h[k] = src[k];
      }
    }
    if (!h["User-Agent"]) {
      h["User-Agent"] = this._ua();
    }
    h["Miru-Url"] = this._enc(String(u));
    try {
      const r = await this.request("", { headers: h });
      const body = this._html(r);
      return body.indexOf("#EXTM3U") >= 0;
    } catch (e) {
      return false;
    }
  }

  async _aliveUrl(url, headers) {
    const h = {};
    const src = headers || {};
    for (const k in src) {
      if (Object.prototype.hasOwnProperty.call(src, k)) {
        h[k] = src[k];
      }
    }
    if (!h["User-Agent"]) {
      h["User-Agent"] = this._ua();
    }
    h["Miru-Url"] = this._enc(String(url));
    try {
      await this.request("", { method: "head", headers: h });
      return true;
    } catch (e) {
      return false;
    }
  }

  // Latest: home page schedule (sidebar "حلقات اليوم" + main grid cards)
  async createFilter() {
    return {};
  }

  // Catalog pages: /anime-list?page=N (30 anime-cards per page, covers lazy/static).
  _listCards(html) {
    const out = [];
    const seen = {};
    const split = html.split('<div class="anime-card');
    for (let i = 1; i < split.length; i++) {
      const block = split[i].slice(0, 2000);
      const uM = block.match(/href=["']((?:https?:\/\/[^\/"']+)?\/anime\/[^"']+)["']/);
      if (!uM) {
        continue;
      }
      const u = this._normUrl(uM[1]);
      if (seen[u]) {
        continue;
      }
      const altM = block.match(/alt=["']([^"']+)["']/);
      const tM = block.match(/title=["']([^"']+)["']/);
      let title = altM ? this._strip(altM[1]) : tM ? this._strip(tM[1]) : "";
      title = title.replace(/\s*\|\s*اوك انمي.*$/i, "").replace(/\s*\|\s*Okanime.*$/i, "");
      if (!title) {
        continue;
      }
      seen[u] = 1;
      out.push({ url: u, title: title, cover: this._coverFrom(block) });
    }
    // Fallback when the site renames card classes: still collect /anime/ cards.
    if (out.length === 0) {
      const re = /<a\b[^>]*href=["']((?:https?:\/\/[^\/"']+)?\/anime\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m;
      while ((m = re.exec(html)) !== null) {
        const u = this._normUrl(m[1]);
        if (seen[u]) {
          continue;
        }
        seen[u] = 1;
        const openEnd = m[0].indexOf(">") + 1;
        const attrs = m[0].slice(0, openEnd);
        const tm = attrs.match(/title=["']([^"']+)["']/i);
        const im = m[2].match(/alt=["']([^"']+)["']/i);
        const hm = m[2].match(/<h[1-5][^>]*>([\s\S]*?)<\/h[1-5]>/i);
        let title = tm ? this._strip(tm[1]) : im ? this._strip(im[1]) : hm ? this._strip(hm[1]) : "";
        if (!title) {
          title = this._decode(u.split("/").pop() || "").replace(/-/g, " ");
        }
        if (!title) {
          continue;
        }
        title = title.replace(/\s*\|\s*اوك انمي.*$/i, "").replace(/\s*\|\s*Okanime.*$/i, "");
        out.push({ url: u, title: title, cover: this._coverFrom(m[0]) });
      }
    }
    return out;
  }

  async latest(page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    // Page 1: homepage episode cards (freshest). Pages 2+: anime catalog.
    if (p > 1) {
      const res = await this._safe(() => this._get(this._host() + "/anime-list?page=" + p));
      return this._listCards(this._ensureHtml(res));
    }
    const res = await this._safe(() => this._get(this._host() + "/"));
    const html = this._ensureHtml(res);
    const out = [];
    const seen = {};
    let m;

    // 1) Main episode-cards (these carry poster covers): <div class="anime-card episode-card">
    const cardSplit = html.split('<div class="anime-card episode-card"');
    for (let ci = 1; ci < cardSplit.length; ci++) {
      const block = cardSplit[ci].slice(0, 2500);
      const uM = block.match(/href=["']((?:https?:\/\/[^\/"']+)?\/episode\/[^"']+)["']/);
      if (!uM) {
        continue;
      }
      const u = this._normUrl(uM[1]);
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      let title = "";
      const altM = block.match(/alt=["']([^"']+)["']/);
      const hM = block.match(/anime-title[\s\S]{0,200}?<h4[^>]*>[\s\S]{0,300}?<span[^>]*>([^<]+)<\/span>/);
      const hM2 = block.match(/<h4[^>]*>([\s\S]{0,300}?)<\/h4>/);
      if (hM) {
        title = this._strip(hM[1]);
      } else if (hM2) {
        title = this._strip(hM2[1]);
      } else if (altM) {
        title = this._strip(altM[1]);
      }
      const cover = this._coverFrom(block);
      if (!title) {
        continue;
      }
      title = title.replace(/\s*الحلقة\s*\d+.*$/i, "");
      const n = this._epNum(u);
      const label = n >= 0 ? title + " — الحلقة " + n : title;
      out.push({ url: u, title: label, cover: cover });
    }

    // 2) Generic <a href="/episode/"> fallback (if still missing)
    const cardRe2 = /<a\b[^>]*href=["']((?:https?:\/\/[^\/"']+)?\/episode\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = cardRe2.exec(html)) !== null) {
      const u = this._normUrl(m[1]);
      if (seen[u]) {
        continue;
      }
      const inner = m[2];
      let title = "";
      const hM = inner.match(/<h[23][^>]*>([^<]+)<\/h[23]>/);
      const altM = inner.match(/alt=["']([^"']+)["']/);
      if (hM) {
        title = this._strip(hM[1]);
      } else if (altM) {
        title = this._strip(altM[1]);
      }
      // Leave schedule-only anchors for pass 3 (they have no title/h2/img).
      if (!title && m[0].indexOf("sidebar-schedule-card") >= 0) {
        continue;
      }
      if (!title) {
        title = this._decode(u.split("/").pop() || "").replace(/-episode-\d+.*$/, "").replace(/-/g, " ");
      }
      if (!title) {
        continue;
      }
      seen[u] = 1;
      const cover = this._coverFrom(m[0]);
      const n = this._epNum(u);
      const label = n >= 0 ? title + " — الحلقة " + n : title;
      out.push({ url: u, title: label, cover: cover });
    }

    // 3) Sidebar "today schedule" cards (time/name spans, no <img>) — only
    //    for episodes not already listed; resolve poster via og:image (cap 5).
    const sideRe = /<a\b[^>]*href=["']((?:https?:\/\/[^\/"']+)?\/episode\/[^"']+)["'][^>]*class=["'][^"']*sidebar-schedule-card[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
    let ogLeft = 5;
    while ((m = sideRe.exec(html)) !== null) {
      const u = this._normUrl(m[1]);
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      const inner = m[2];
      let title = "";
      const nm = inner.match(/sidebar-schedule-name[^>]*>([^<]+)</);
      if (nm) {
        title = this._strip(nm[1]);
      }
      const n = this._epNum(u);
      if (!title) {
        title = this._decode(u.split("/").pop() || "").replace(/-episode-\d+.*$/, "").replace(/-/g, " ");
      }
      let cover = this._coverFrom(m[0]);
      if (ogLeft > 0) {
        ogLeft--;
        const ogRes = await this._safe(() => this._get(u));
        const ogHtml = this._html(ogRes);
        const ogM = ogHtml.match(/og:image[^>]+content=["']([^"']+)["']/);
        if (ogM) {
          cover = ogM[1];
        }
      }
      const label = n >= 0 ? title + " — الحلقة " + n : title;
      out.push({ url: u, title: label, cover: cover });
    }
    return out;
  }

  async search(kw, page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const res = await this._safe(() => this._get(this._host() + "/search?q=" + encodeURIComponent(kw) + (p > 1 ? "&page=" + p : "")));
    const html = this._ensureHtml(res);
    const out = [];
    const seen = {};
    const re = /<a\b[^>]*href=["']((?:https?:\/\/[^\/"']+)?\/anime\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = this._normUrl(m[1]);
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      const inner = m[2];
      let title = "";
      const altM = inner.match(/alt=["']([^"']+)["']/);
      const hM = inner.match(/<h[23][^>]*>([^<]+)<\/h[23]>/);
      const tM = m[0].match(/title=["']([^"']+)["']/);
      if (altM) {
        title = this._strip(altM[1]);
      } else if (hM) {
        title = this._strip(hM[1]);
      } else if (tM) {
        title = this._strip(tM[1]);
      }
      title = title
        .replace(/\s*\|\s*اوك انمي.*$/i, "")
        .replace(/\s*\|\s*Okanime.*$/i, "")
        .trim();
      const cover = this._coverFrom(m[0]);
      if (!title) {
        title = this._decode(u.split("/").pop() || "").replace(/-/g, " ");
      }
      out.push({ url: u, title: title, cover: cover });
    }
    return out;
  }

  async detail(url) {
    let abs = this._abs(String(url).split(/[?#]/)[0]);
    // If given an episode URL, resolve to the parent /anime/ page first
    if (/\/episode\//.test(abs)) {
      const epRes = await this._safe(() => this._get(abs));
      const epHtml = this._html(epRes);
      const aM = epHtml.match(/href=["']((?:https?:\/\/[^\/"']+)?\/anime\/[^"']+)["']/);
      if (aM) {
        abs = this._normUrl(aM[1]);
      } else {
        // Derive from slug: <anime>-episode-N → <anime>
        const slugM2 = abs.match(/\/episode\/(.+?)-episode-\d+/);
        if (slugM2) {
          abs = this._host() + "/anime/" + slugM2[1];
        }
      }
    }
    const res = await this._safe(() => this._get(abs));
    const html = this._ensureHtml(res);
    const slug = this._decode(abs.split("/").pop() || "");

    let title = "";
    const ogT = html.match(/og:title[^>]+content=["']([^"']+)["']/);
    const tM = html.match(/<title>([^<]+)<\/title>/);
    if (ogT) {
      title = this._strip(ogT[1]);
    } else if (tM) {
      title = this._strip(tM[1]);
    }
    title = title
      .replace(/\s*[|\-–]\s*OkAnime.*$/i, "")
      .replace(/\s*مترجم\s*-\s*جميع الحلقات.*$/i, "")
      .replace(/\s*مترجم.*$/i, "")
      .trim();

    let cover = "";
    const ogI = html.match(/og:image[^>]+content=["']([^"']+)["']/);
    if (ogI) {
      cover = ogI[1];
    }
    let desc = "";
    const ogD = html.match(/og:description[^>]+content=["']([^"']+)["']/);
    if (ogD) {
      desc = this._strip(ogD[1]);
    }

    // Own episodes: /episode/<slug>-episode-N
    const eps = [];
    const seenE = {};
    const epRe = /href=["']((?:https?:\/\/[^\/"']+)?\/episode\/[^"']+)["']/g;
    let m;
    while ((m = epRe.exec(html)) !== null) {
      const u = this._normUrl(m[1]);
      if (seenE[u]) {
        continue;
      }
      if (u.indexOf("/episode/" + slug) < 0) {
        continue;
      }
      // Prefix boundary: a base slug ("ao-ashi") also prefixes season slugs
      // ("ao-ashi-season-2-...") — drop other seasons' episodes.
      if (slug.indexOf("season") < 0 && /\/episode\/[^/]*season-\d/.test(u)) {
        continue;
      }
      seenE[u] = 1;
      const n = this._epNum(u);
      eps.push({ name: n >= 0 ? "الحلقة " + n : u.split("/").pop(), url: u, _n: n });
    }
    eps.sort(function (a, b) {
      return a._n - b._n;
    });

    // Related seasons: /anime/ links whose slug shares the base name
    const seasons = [];
    const seenS = {};
    const sRe = /href=["']((?:https?:\/\/[^\/"']+)?\/anime\/[^"']+)["']/g;
    while ((m = sRe.exec(html)) !== null) {
      const u = this._normUrl(m[1]);
      if (seenS[u]) {
        continue;
      }
      const sSlug = this._decode(u.split("/").pop() || "");
      if (sSlug === slug) {
        continue;
      }
      // Keep only links that share the first two hyphen-tokens with the current slug
      const a1 = slug.split("-");
      const a2 = sSlug.split("-");
      let shared = 0;
      const minLen = Math.min(2, a1.length, a2.length);
      for (let i = 0; i < minLen; i++) {
        if (a1[i] === a2[i]) {
          shared++;
        } else {
          break;
        }
      }
      if (shared < 2) {
        continue;
      }
      seenS[u] = 1;
      const sN = this._epNum(sSlug);
      seasons.push({ url: u, _s: sSlug });
    }

    const groups = [];
    if (eps.length > 0) {
      groups.push({ title: "الحلقات", urls: eps.map(function (e) { return { name: e.name, url: e.url }; }) });
    }
    // Fetch related seasons (cap 2 to keep it fast), labelled by their REAL
    // season number — never by list position (opening S2 must not rename S1).
    if (seasons.length > 0) {
      const self = this;
      seasons.sort(function (a, b) {
        return (self._seasonFromSlug(a._s) || 0) - (self._seasonFromSlug(b._s) || 0);
      });
      for (let i = 0; i < seasons.length && i < 2; i++) {
        const sRes = await this._safe(() => this._get(seasons[i].url));
        if (!sRes) {
          continue;
        }
        const sHtml = this._html(sRes);
        const sSlug = seasons[i]._s;
        const sEps = [];
        const seenSE = {};
        const sEpRe = /href=["']((?:https?:\/\/[^\/"']+)?\/episode\/[^"']+)["']/g;
        let sm;
        while ((sm = sEpRe.exec(sHtml)) !== null) {
          const u = this._normUrl(sm[1]);
          if (seenSE[u] || u.indexOf("/episode/" + sSlug) < 0) {
            continue;
          }
          // Same prefix boundary as above (sibling slug may be a base slug).
          if (sSlug.indexOf("season") < 0 && /\/episode\/[^/]*season-\d/.test(u)) {
            continue;
          }
          seenSE[u] = 1;
          const n = this._epNum(u);
          sEps.push({ name: n >= 0 ? "الحلقة " + n : u.split("/").pop(), url: u, _n: n });
        }
        sEps.sort(function (a, b) {
          return a._n - b._n;
        });
        if (sEps.length > 0) {
          groups.push({
            title: this._seasonLabel(sSlug, slug),
            urls: sEps.map(function (e) { return { name: e.name, url: e.url }; })
          });
        }
      }
    }

    return { title: title, cover: cover, desc: desc, episodes: groups };
  }

  // Season number from an anime slug: "ao-ashi-season-2" → 2, "86-...-3rd-season" → 3, else 0.
  _seasonFromSlug(s) {
    const t = String(s || "").toLowerCase();
    let m = t.match(/season-(\d+)/);
    if (m) return parseInt(m[1], 10);
    m = t.match(/-(\d+)(?:st|nd|rd|th)-season/);
    return m ? parseInt(m[1], 10) : 0;
  }

  // Label for a related season given its slug and the current page's slug.
  _seasonLabel(sibSlug, curSlug) {
    let n = this._seasonFromSlug(sibSlug);
    if (!n) {
      const curN = this._seasonFromSlug(curSlug);
      if (curN > 1) {
        n = 1; // markerless sibling of a numbered current season is season 1
      }
    }
    if (n) return "الموسم " + n;
    const words = String(sibSlug || "").replace(/-/g, " ").replace(/\s*\d{4}$/, "").trim();
    return words || "موسم إضافي";
  }

  // Resolve one embed URL → {type,url,headers} or null
  async _resolveHost(embUrl) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    // Skip hosts we cannot resolve
    if (/mega\.(nz|io)/.test(abs) || /share4max|vkvideo|ok\.ru/.test(abs)) {
      return null;
    }
    const ref = this._origin(abs) ? this._origin(abs) + "/" : this._host() + "/";
    const embRes = await this._safe(() => this._get(abs, { Referer: this._host() + "/" }));
    if (!embRes) {
      return null;
    }
    const emb = this._html(embRes);

    // Direct m3u8 on the embed page
    const direct = emb.match(/(https?:[^"'\\\s]+\.m3u8[^"'\\\s]*)/);
    if (direct) {
      const u = direct[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
      const ph = { Referer: ref, "User-Agent": this._ua() };
      if (await this._aliveHls(u, ph)) {
        return { type: "hls", url: u, headers: ph };
      }
    }

    // Dean-Edwards packer (streamruby / uqload)
    const pi = emb.indexOf("eval(function(p,a,c,k,e,d)");
    if (pi >= 0) {
      const j = emb.indexOf("</script>", pi);
      const packed = emb.slice(pi, j < 0 ? emb.length : j);
      const un = this._unpack(packed);
      if (un) {
        const fm = un.match(/file\s*:\s*["'](https?:[^"']+)["']/);
        if (fm) {
          const u = fm[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
          const ph = { Referer: ref, "User-Agent": this._ua() };
          if (u.indexOf(".m3u8") >= 0) {
            if (await this._aliveHls(u, ph)) {
              return { type: "hls", url: u, headers: ph };
            }
          } else {
            return { type: "mp4", url: u, headers: ph };
          }
        }
      }
    }

    // mp4upload: player.src direct mp4 (port :183 may be flaky — verify)
    if (abs.indexOf("mp4upload") >= 0) {
      const fm = emb.match(/player\.src\(\{\s*type:\s*"video\/mp4",\s*src:\s*"([^"]+)"/);
      if (fm && (await this._aliveUrl(fm[1], { Referer: ref }))) {
        return { type: "mp4", url: fm[1], headers: { Referer: ref, "User-Agent": this._ua() } };
      }
    }

    // Plain mp4 on page (require .mp4 as a real file extension, not "www.mp4upload.com")
    const mp4 = emb.match(/(https?:[^"'\\\s]+\/[^"'\\\s]*\.mp4(?:\?[^"'\\\s]*)?)(?=["'\\\s]|$)/);
    if (mp4) {
      const u = mp4[1].replace(/\\\//g, "/");
      if (!/\.(css|js|woff2?|png|jpg|gif)(\?|$)/i.test(u)) {
        return { type: "mp4", url: u, headers: { Referer: ref, "User-Agent": this._ua() } };
      }
    }
    return null;
  }

  async watch(url) {
    const abs = this._abs(String(url).split(/[?#]/)[0]);
    const res = await this._safe(() => this._get(abs));
    if (!res) {
      throw new Error("تعذّر فتح صفحة التشغيل — أعد المحاولة بعد دقيقة");
    }
    const html = this._ensureHtml(res);

    // Server list: setServer('https://...')
    const servers = [];
    const seen = {};
    const re = /setServer\(\s*['"](https?:[^'"]+)['"]\s*\)/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = m[1];
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      const om = u.match(/^https?:\/\/([^\/]+)/);
      servers.push({ url: u, host: om ? om[1] : "" });
    }

    // Fallback: JSON-LD embedUrl (often a different/better host)
    const ld = html.match(/"embedUrl"\s*:\s*"([^"]+)"/);
    if (ld) {
      const ldUrl = ld[1].replace(/\\\//g, "/");
      if (!seen[ldUrl]) {
        seen[ldUrl] = 1;
        const om = ldUrl.match(/^https?:\/\/([^\/]+)/);
        servers.push({ url: ldUrl, host: om ? om[1] : "ld" });
      }
    }
    if (servers.length === 0) {
      throw new Error("لا توجد سيرفرات لهذه الحلقة");
    }

    // Prefer working hosts: streamruby / rubyvidhub first, then uqload, then mp4upload
    const hostScore = function (h) {
      const s = String(h).toLowerCase();
      if (s.indexOf("streamruby") >= 0 || s.indexOf("rubyvid") >= 0) {
        return 0;
      }
      if (s.indexOf("uqload") >= 0) {
        return 1;
      }
      if (s.indexOf("mp4upload") >= 0) {
        return 2;
      }
      if (s.indexOf("mega") >= 0 || s.indexOf("share4max") >= 0 || s.indexOf("vkvideo") >= 0) {
        return 9;
      }
      return 5;
    };
    servers.sort(function (a, b) {
      return hostScore(a.host) - hostScore(b.host);
    });

    const dbg = [];
    for (let i = 0; i < servers.length; i++) {
      const r = await this._safe(() => this._resolveHost(servers[i].url));
      if (r && r.url) {
        return r;
      }
      dbg.push(servers[i].host + ":fail");
    }
    throw new Error("تعذّر استخراج رابط الفيديو — " + dbg.join(" | ").slice(0, 180));
  }

  async checkUpdate(url) {
    try {
      const det = await this.detail(url);
      if (det && det.episodes && det.episodes.length > 0) {
        const main = det.episodes[0];
        if (main && main.urls && main.urls.length > 0) {
          return main.urls[main.urls.length - 1].name;
        }
        return main.title || "";
      }
    } catch (e) {
      // ignore
    }
    return "";
  }
}
