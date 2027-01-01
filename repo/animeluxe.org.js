// ==JiruHubExtension==
// @name         AnimeLuxe AR
// @version      v1.5.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://vip.animeluxe.org/favicon.ico
// @package      animeluxe.org
// @type         bangumi
// @webSite      https://vip.animeluxe.org
// @description  Anime from AnimeLuxe: latest, search, episode lists with all seasons chained (previous + next parts), direct playback via the site's resolve API (vidmoly/uqload/dood...).
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    // Canonical catalogue host kept in stored URLs (resume/history matching).
    return "https://vip.animeluxe.org";
  }

  _siteUrl(u) {
    // Live host for actual requests: vip.animeluxe.org is dead/522.
    return String(u || "").replace(
      /^https?:\/\/(?:www\.)?vip\.animeluxe\.org/i,
      "https://ww1.animeluxe.com"
    );
  }

  _canon(u) {
    return String(u || "").replace(
      /^https?:\/\/(?:www\.)?(?:ww1\.)?animeluxe\.(?:com|org)/i,
      "https://vip.animeluxe.org"
    );
  }

  _origin(u) {
    const m = String(u || "").match(/^(https?:\/\/[^\/]+)/);
    return m ? m[1] : "";
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  _enc(s) {
    return String(s).replace(/[^\x00-\x7F]/g, function (ch) {
      return encodeURIComponent(ch);
    });
  }

  _siteHeaders(headers) {
    const h = {
      "User-Agent": this._ua(),
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      "Accept-Language": "ar,en;q=0.9",
      "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
      "sec-ch-ua-mobile": "?0",
      "sec-ch-ua-platform": '"Windows"'
    };
    const src = headers || {};
    for (const k in src) {
      if (src[k] !== undefined && src[k] !== null) {
        h[k] = src[k];
      }
    }
    return h;
  }

  _get(u, headers) {
    const siteU = this._siteUrl(
      String(u).indexOf("http") === 0 ? String(u) : this._host() + (String(u).charAt(0) === "/" ? String(u) : "/" + String(u))
    );
    const h = this._siteHeaders(headers);
    h["Miru-Url"] = this._enc(siteU);
    return this.request("", { headers: h });
  }

  _post(u, headers, body) {
    const siteU = this._siteUrl(
      String(u).indexOf("http") === 0 ? String(u) : this._host() + (String(u).charAt(0) === "/" ? String(u) : "/" + String(u))
    );
    const h = this._siteHeaders(headers);
    h["Miru-Url"] = this._enc(siteU);
    return this.request("", { method: "post", headers: h, data: body || "" });
  }

  async _safe(fn) {
    try {
      return await fn();
    } catch (e) {
      return null;
    }
  }

  _html(res) {
    if (typeof res === "string") {
      return res;
    }
    try {
      return JSON.stringify(res);
    } catch (e) {
      return "";
    }
  }

  _json(res) {
    if (res !== null && typeof res === "object") {
      return res;
    }
    try {
      return JSON.parse(String(res));
    } catch (e) {
      return null;
    }
  }

  _decode(s) {
    return String(s || "")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  _strip(s) {
    return String(s || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  _meta(html, prop) {
    const re = new RegExp(
      'property="[^"]*' + prop + '[^"]*"[^>]*content="([^"]*)"|name="[^"]*' + prop + '[^"]*"[^>]*content="([^"]*)"',
      "i"
    );
    const m = html.match(re);
    return m ? this._decode(m[1] || m[2] || "") : "";
  }

  // Cards: anchors to /anime/ or /episodes/ wrapping poster <img alt="title">
  _cards(html) {
    const out = [];
    const seen = {};
    const re = /<a[^>]+href="(https?:\/\/[^"]*animeluxe\.(?:org|com)\/(anime|episodes)\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const raw = m[1];
      const key = raw + "|" + m[2];
      if (seen[key]) {
        continue;
      }
      seen[key] = 1;
      const block = m[3];
      let cover = "";
      let title = "";
      const im = block.match(/<img[^>]+src="([^"]+)"/i);
      if (im) {
        cover = this._decode(im[1]);
      }
      const am = block.match(/<img[^>]+alt="([^"]*)"/i);
      if (am) {
        title = this._decode(am[1]).trim();
      }
      if (!title) {
        const hm = block.match(/<(?:h3|strong)[^>]*>([\s\S]*?)<\/(?:h3|strong)>/i);
        if (hm) {
          title = this._strip(this._decode(hm[1]));
        }
      }
      if (!title) {
        continue;
      }
      out.push({ url: this._canon(raw), title: title, cover: cover });
    }
    return out;
  }

  _seriesName(html, fallback) {
    const og = this._meta(html, "og:title");
    let t = og || fallback || "";
    t = t
      .replace(/^مشاهدة\s+/i, "")
      .replace(/^جميع حلقات\s+/i, "")
      .replace(/\s*-\s*AnimeLuxe.*$/i, "")
      .replace(/\s+مترجم.*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
    return t || this._strip(fallback || "");
  }

  _poster(html) {
    const og = this._meta(html, "og:image");
    if (og && og.indexOf("logo") < 0) {
      return og;
    }
    const m = html.match(/<img[^>]+src="([^"]*mirai-anime-\d+-backdrop-[^"]+)"/i);
    return m ? this._decode(m[1]) : og || "";
  }

  _epNum(s) {
    const m = String(s).match(/الحلقة[-\s]*(\d+)/);
    return m ? parseInt(m[1], 10) : -1;
  }

  _animeEpisodes(html) {
    const out = [];
    const seen = {};
    const re = /<a[^>]+href="(https?:\/\/[^"]*animeluxe\.(?:org|com)\/episodes\/[^"]+)"/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      let dec = m[1];
      try {
        dec = decodeURIComponent(m[1]);
      } catch (e) {}
      if (seen[dec]) {
        continue;
      }
      seen[dec] = 1;
      const n = this._epNum(dec);
      if (n < 0) {
        continue;
      }
      out.push({ name: "الحلقة " + n, url: this._canon(dec), _n: n });
    }
    out.sort(function (a, b) {
      return a._n - b._n;
    });
    return out.map(function (e) {
      return { name: e.name, url: e.url };
    });
  }

  _franchiseUrl(html, relation) {
    const re = /<a[^>]+href="(https:\/\/[^"]*animeluxe\.(?:org|com)\/anime\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      if (m[2].indexOf(relation) >= 0) {
        return this._canon(m[1]);
      }
    }
    return "";
  }

  _nextWorkUrl(html) {
    return this._franchiseUrl(html, "عمل لاحق");
  }

  _prevWorkUrl(html) {
    return this._franchiseUrl(html, "عمل سابق");
  }

  _partLabel(html, fallback) {
    const t = this._meta(html, "og:title") || "";
    let m = t.match(/(\d+)(?:st|nd|rd|th)\s*Season/i);
    if (m) {
      return "الجزء " + m[1];
    }
    m = t.match(/(?:الجزء|الموسم)\s*(\d+)/);
    if (m) {
      return "الجزء " + m[1];
    }
    const s = this._seriesName(html, t);
    return s || fallback || "الجزء التالي";
  }

  async createFilter() {
    return {};
  }

  async latest(page) {
    const p = page && page > 1 ? page : 1;
    // The root page only carries a few hero cards; the real latest-episodes
    // archive lives at /episodes/ (paginated /episodes/page/N/).
    const path = p > 1 ? "/episodes/page/" + p + "/" : "/episodes/";
    const res = await this._safe(() => this._get(path));
    if (!res) {
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    let cards = this._cards(this._html(res));
    if (cards.length === 0) {
      const r2 = await this._safe(() => this._get("/home/"));
      cards = r2 ? this._cards(this._html(r2)) : [];
    }
    return cards;
  }

  async search(kw, page) {
    const p = page && page > 1 ? page : 1;
    if (!kw) {
      return this.latest(p);
    }
    const res = await this._safe(() => this._get("/?s=" + encodeURIComponent(kw)));
    if (!res) {
      throw new Error("تعذّر البحث مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    return this._cards(this._html(res));
  }

  async detail(url) {
    let pageUrl = String(url);
    let res = await this._safe(() => this._get(pageUrl));
    if (!res) {
      throw new Error("تعذّر فتح صفحة العمل — أعد المحاولة بعد دقيقة");
    }
    let html = this._html(res);
    if (pageUrl.indexOf("/episodes/") >= 0) {
      const am = html.match(/href="(https:\/\/[^"]*animeluxe\.(?:org|com)\/anime\/[^"#]+)[^"]*"/);
      let seriesUrl = am ? am[1] + "/" : "";
      if (!seriesUrl) {
        const em = pageUrl.match(/\/episodes\/(.+?)-الحلقة-\d+/);
        if (em) {
          const origin = pageUrl.match(/^(https?:\/\/[^\/]+)/);
          seriesUrl = (origin ? origin[1] : "https://vip.animeluxe.org") + "/anime/" + em[1] + "/";
        }
      }
      if (seriesUrl) {
        const ares = await this._safe(() => this._get(seriesUrl));
        if (ares) {
          html = this._html(ares);
          pageUrl = seriesUrl;
        }
      }
    }
    const title = this._seriesName(html, this._meta(html, "og:title"));
    const cover = this._poster(html);
    const desc = this._meta(html, "description") || this._meta(html, "og:description") || "";

    const curUrls = this._animeEpisodes(html);
    const visited = {};
    visited[this._canon(pageUrl)] = true;

    // كل الأجزاء: «عمل سابق» أولًا (الأقدم)، ثم الحالي، ثم «عمل لاحق».
    const prevParts = [];
    let curHtml = html;
    for (let hop = 0; hop < 6; hop++) {
      const prevUrl = this._prevWorkUrl(curHtml);
      if (!prevUrl || visited[prevUrl]) {
        break;
      }
      visited[prevUrl] = true;
      const pres = await this._safe(() => this._get(prevUrl));
      if (!pres) {
        break;
      }
      const phtml = this._html(pres);
      const pUrls = this._animeEpisodes(phtml);
      if (pUrls.length === 0) {
        break;
      }
      prevParts.unshift({ label: this._partLabel(phtml, "الجزء السابق"), urls: pUrls });
      curHtml = phtml;
    }

    const urls = [];
    for (let pi = 0; pi < prevParts.length; pi++) {
      for (let i = 0; i < prevParts[pi].urls.length; i++) {
        urls.push({ name: prevParts[pi].urls[i].name + " (" + prevParts[pi].label + ")", url: prevParts[pi].urls[i].url });
      }
    }
    for (let i = 0; i < curUrls.length; i++) {
      urls.push(curUrls[i]);
    }

    curHtml = html;
    for (let hop = 0; hop < 6; hop++) {
      const nextUrl = this._nextWorkUrl(curHtml);
      if (!nextUrl || visited[nextUrl]) {
        break;
      }
      visited[nextUrl] = true;
      const nres = await this._safe(() => this._get(nextUrl));
      if (!nres) {
        break;
      }
      const nhtml = this._html(nres);
      const nUrls = this._animeEpisodes(nhtml);
      if (nUrls.length === 0) {
        break;
      }
      const label = this._partLabel(nhtml, "الجزء التالي");
      for (let i = 0; i < nUrls.length; i++) {
        urls.push({ name: nUrls[i].name + " (" + label + ")", url: nUrls[i].url });
      }
      if (urls.length > 1500) {
        break;
      }
      curHtml = nhtml;
    }

    const groups = [];
    if (urls.length > 1) {
      groups.push({ title: "الحلقات", urls: urls });
    } else if (urls.length === 1) {
      const nm = /فيلم/.test(title) ? "مشاهدة" : urls[0].name;
      groups.push({ title: urls[0].name, urls: [{ name: nm, url: urls[0].url }] });
    }
    return { title: title, cover: cover, desc: desc, episodes: groups };
  }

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

  async _resolveEmbed(embUrl, ref) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    if (/mega\.(nz|io)/.test(abs)) {
      return null;
    }
    const embRes = await this._safe(() => this._get(abs, { Referer: ref || this._host() + "/" }));
    if (!embRes) {
      return null;
    }
    const emb = this._html(embRes);
    const originM = abs.match(/^(https?:\/\/[^\/]+)/);
    const ph = { Referer: originM ? originM[1] + "/" : ref || this._host() + "/", "User-Agent": this._ua() };
    const dm = emb.match(/(https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)/);
    if (dm) {
      const u = dm[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
      return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: ph };
    }
    const pi = emb.indexOf("eval(function(p,a,c,k,e,d)");
    if (pi >= 0) {
      const un = this._unpack(emb.slice(pi));
      const fm = un.match(/https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?/);
      if (fm) {
        const u = fm[0].replace(/\\\//g, "/").replace(/&amp;/g, "&");
        return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: ph };
      }
    }
    return null;
  }

  async watch(url) {
    const raw = String(url);
    const pageUrl = this._siteUrl(raw.split(/[?#]/)[0]);
    const res = await this._safe(() => this._get(pageUrl));
    if (!res) {
      throw new Error("تعذّر فتح صفحة التشغيل — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);
    const idM = html.match(/data-episode-id="(\d+)"/);
    if (!idM) {
      throw new Error("تعذّر تحديد الحلقة");
    }
    const episodeId = idM[1];

    let apiBase = this._origin(pageUrl) || "https://ww1.animeluxe.com";
    const cfgM = html.match(/"rest"\s*:\s*"(https?:[^"]+mirai-signal[^"]*v1[^"]*)"/);
    if (cfgM) {
      apiBase = cfgM[1].replace(/\\\//g, "/").replace(/\/+$/, "").replace(/\/wp-json\/.*$/, "");
    }
    apiBase = this._siteUrl(apiBase);

    const servers = [];
    const btnRe = /<button[^>]*data-source-index="(\d+)"[^>]*>([\s\S]*?)<\/button>/g;
    let bm;
    while ((bm = btnRe.exec(html)) !== null) {
      const inner = bm[2];
      const qm = inner.match(/<strong>([^<]*)<\/strong>/);
      const hm = inner.match(/<small>([^<]*)<\/small>/);
      servers.push({
        index: bm[1],
        quality: qm ? this._strip(qm[1]) : "",
        host: hm ? this._strip(hm[1]).toLowerCase() : ""
      });
    }
    if (servers.length === 0) {
      // Fallback: direct file in page
      const dm = html.match(/(https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)/);
      if (dm) {
        const u = dm[1].replace(/\\\//g, "/");
        return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: { Referer: this._host() + "/", "User-Agent": this._ua() } };
      }
      throw new Error("لا توجد سيرفرات لهذه الحلقة");
    }

    const score = function (h) {
      if (h.indexOf("vidmoly") >= 0) return 0;
      if (h.indexOf("uqload") >= 0) return 1;
      if (h.indexOf("dood") >= 0) return 2;
      if (h.indexOf("mp4upload") >= 0) return 3;
      if (h.indexOf("mega") >= 0) return 9;
      return 5;
    };
    servers.sort(function (a, b) {
      return score(a.host) - score(b.host);
    });

    const tried = [];
    for (let i = 0; i < servers.length && i < 10; i++) {
      const s = servers[i];
      tried.push(s.host || "srv" + s.index);
      const apiUrl = apiBase + "/wp-json/mirai-signal/v1/episodes/" + episodeId + "/player/" + s.index + "/resolve";
      const payloadRes = await this._safe(() =>
        this._post(apiUrl, { Accept: "application/json", Referer: pageUrl }, "")
      );
      const payload = this._json(payloadRes);
      if (payload && payload.streams && payload.streams.length) {
        const st = payload.streams[0];
        const u = this._siteUrl(String(st.url || "").replace(/\\\//g, "/"));
        if (u) {
          const hd = { Referer: pageUrl, "User-Agent": this._ua() };
          if (await this._streamOk(u, hd)) {
            return {
              type: u.indexOf(".mp4") >= 0 ? "mp4" : "hls",
              url: u,
              headers: hd
            };
          }
          continue;
        }
      }
      const fb = payload && payload.fallback && payload.fallback.url ? String(payload.fallback.url).replace(/\\\//g, "/") : "";
      if (fb) {
        const r = await this._safe(() => this._resolveEmbed(fb, pageUrl));
        if (r && r.url) {
          if (await this._streamOk(r.url, r.headers)) {
            return r;
          }
        }
      }
    }
    throw new Error("تعذّر استخراج رابط الفيديو — " + tried.slice(0, 8).join(" | "));
  }

  async _streamOk(u, headers) {
    const s = String(u || "");
    if (s.indexOf("http") !== 0) {
      return false;
    }
    const h = Object.assign({ "User-Agent": this._ua(), Range: "bytes=0-1023" }, headers || {});
    try {
      const r = await fetch(s, { headers: h, method: "GET", redirect: "follow" });
      if (!r || !r.ok) {
        return false;
      }
      const ct = String((r.headers && r.headers.get && r.headers.get("content-type")) || "").toLowerCase();
      if (ct.indexOf("text/html") === 0) {
        return false;
      }
      if (/\.m3u8/i.test(s)) {
        const t = await r.text();
        return String(t).indexOf("#EXTM3U") >= 0;
      }
      try {
        if (r.body && r.body.cancel) {
          await r.body.cancel();
        }
      } catch (e) {}
      return true;
    } catch (e) {
      return false;
    }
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
    } catch (e) {}
    return "";
  }
}
