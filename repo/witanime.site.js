// ==JiruHubExtension==
// @name         Witanime AR
// @version      v2.4.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://witanime.site/favicon.ico
// @package      witanime.site
// @type         bangumi
// @webSite      https://witanime.site
// @description  أنمي من ويتاينم: أحدث الحلقات، بحث، كل حلقات المسلسل ومواسمه، وتشغيل عبر سيرفرات الموقع.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    return "https://witanime.site";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  _enc(s) {
    return String(s).replace(/[^\x00-\x7F]/g, function (ch) {
      return encodeURIComponent(ch);
    });
  }

  _ua() {
    // IMPORTANT: the host blocks every request that sends the full Chrome UA
    // (it answers 403). Only this short UA is allowed through. Verified live.
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0";
  }

  _clientHints(h) {
    if (!h["sec-ch-ua"]) {
      h["sec-ch-ua"] = '"Chromium";v="131", "Not_A Brand";v="24"';
    }
    if (!h["sec-ch-ua-mobile"]) {
      h["sec-ch-ua-mobile"] = "?0";
    }
    if (!h["sec-ch-ua-platform"]) {
      h["sec-ch-ua-platform"] = '"Windows"';
    }
    return h;
  }

  _get(urlOrPath, headers) {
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
    this._clientHints(h);
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = this._enc(urlOrPath);
      return this.request("", { headers: h });
    }
    return this.request(this._enc(urlOrPath), { headers: h });
  }

  _post(urlOrPath, headers, body) {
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
    this._clientHints(h);
    const data = body === undefined || body === null ? "" : String(body);
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = this._enc(urlOrPath);
      return this.request("", { method: "post", headers: h, data: data });
    }
    return this.request("", { method: "post", headers: h, data: this._enc(String(urlOrPath)) + "\n@@@\n" + data });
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

  _stripTags(s) {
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

  // Cards: <a class="@container group ..." href=".../anime|watch|movie/...">
  // with <img src="posters/...jpg" alt="TITLE"> inside.
  _parseCards(html) {
    const out = [];
    const seen = {};
    const re = /<a[^>]+href="([^"]+\/(?:anime|movie|watch)\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const href = m[1];
      if (seen[href]) {
        continue;
      }
      seen[href] = 1;
      const block = m[2];
      let cover = "";
      const im = block.match(/<img[^>]+src="([^"]+)"/i);
      if (im) {
        cover = this._decode(im[1]);
      }
      let title = "";
      const am = block.match(/<img[^>]+alt="([^"]*)"/i);
      if (am) {
        title = this._decode(am[1]).trim();
      }
      if (!title) {
        const hm = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || block.match(/text-base[^>]*>([\s\S]*?)<\//i);
        if (hm) {
          title = this._stripTags(this._decode(hm[1]));
        }
      }
      if (!title) {
        continue;
      }
      out.push({ href: href, title: title, img: cover });
    }
    return out;
  }

  _detailPath(href) {
    const h = String(href || "");
    const wm = h.match(/\/(?:watch|anime|movie)\/((?:movie\/)?[a-z0-9\-]+)/);
    if (!wm) {
      return "";
    }
    return h.indexOf("/movie/") >= 0 ? "/movie/" + wm[1].replace(/^movie\//, "") : "/anime/" + wm[1].replace(/^movie\//, "");
  }

  _sliceSection(html, marker) {
    const i = html.indexOf(marker);
    if (i < 0) {
      return html;
    }
    const rest = html.slice(i);
    const next = rest.slice(marker.length).search(/<h2[^>]*>/);
    return next > 0 ? rest.slice(0, marker.length + next) : rest;
  }

  _cardType(title, url) {
    const u = String(url || "");
    if (u.indexOf("/movie/") >= 0) {
      return "movie";
    }
    if (/فيلم/.test(String(title || ""))) {
      return "movie";
    }
    return "bangumi";
  }

  _filterSel(filter) {
    if (!filter || !filter.type) {
      return "";
    }
    const t = filter.type;
    if (typeof t === "string") {
      return t;
    }
    if (t.length !== undefined && t.length > 0) {
      return t[0];
    }
    return "";
  }

  _filterByType(out, sel) {
    if (!sel) {
      return out;
    }
    return out.filter((c) => this._cardType(c.title, c.url) === sel);
  }

  _cleanCards(cards) {
    const out = [];
    const seen = {};
    for (const c of cards) {
      const d = this._detailPath(c.href);
      if (!d || seen[d + "|" + c.title]) {
        continue;
      }
      seen[d + "|" + c.title] = 1;
      const wm = c.href.match(/\/watch\/(?:movie\/)?([a-z0-9\-]+)(?:\/(\d+))?/);
      const ep = wm && wm[2] ? " — الحلقة " + wm[2] : "";
      out.push({ title: c.title + ep, url: d, cover: c.img || "" });
    }
    return out;
  }

  async createFilter() {
    return {
      type: {
        title: "التصنيف",
        max: 1,
        min: 0,
        default: "",
        options: {
          "": "الكل",
          bangumi: "مسلسلات فقط",
          movie: "أفلام فقط"
        }
      }
    };
  }

  // The site guards /browse and /movies behind a UA check: only the short
  // Chrome UA below passes (full UA / mobile UA get 403). Verified live.
  _catHeaders() {
    return {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "ar,en;q=0.9"
    };
  }

  // Full library: /browse/page/N (anime series catalog) + /movies/page/N
  // merged, 18 + 18 per page, paginated to the end of the site.
  async _catalog(p, sel) {
    const out = [];
    const seen = {};
    const suffix = p > 1 ? "/page/" + p : "";
    const bases = [];
    if (sel === "movie") {
      bases.push("/movies");
    } else if (sel === "bangumi") {
      bases.push("/browse");
    } else {
      bases.push("/browse");
      bases.push("/movies");
    }
    for (let i = 0; i < bases.length; i++) {
      const res = await this._safe(() => this._get(bases[i] + suffix, this._catHeaders()));
      const cards = this._cleanCards(this._parseCards(this._html(res || "")));
      for (let j = 0; j < cards.length; j++) {
        if (seen[cards[j].url]) {
          continue;
        }
        seen[cards[j].url] = 1;
        out.push(cards[j]);
      }
    }
    return out;
  }

  async latest(page) {
    const p = page && page > 0 ? page : 1;
    const cards = await this._catalog(p, "");
    if (cards.length) {
      return cards;
    }
    if (p === 1) {
      throw new Error("????? ?????? ????? Witanime ?????? ? ??? ???????? ??? ?????");
    }
    return [];
  }

  async search(kw, page, filter) {
    const sel = this._filterSel(filter);
    const p = page && page > 1 ? page : 1;
    if (!kw) {
      return await this._catalog(p, sel);
    }
    const path = "/search?q=" + encodeURIComponent(kw) + (p > 1 ? "&page=" + p : "");
    const res = await this._safe(() => this._get(path));
    if (!res) {
      throw new Error("تعذّر البحث مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    return this._filterByType(this._cleanCards(this._parseCards(this._html(res))), sel);
  }

  async detail(url) {
    let path = String(url);
    if (path.indexOf("/watch/") >= 0) {
      const w = path.match(/\/watch\/(?:movie\/)?([a-z0-9\-]+)(?:\/(\d+))?/);
      const isMovie = path.indexOf("/movie/") >= 0;
      path = (isMovie ? "/movie/" : "/anime/") + (w ? w[1] : "");
    } else if (!/^\/(anime|movie)\//.test(path) && path.indexOf("://") >= 0) {
      const dp = this._detailPath(path);
      if (dp) {
        path = dp;
      }
    } else if (!/^\/(anime|movie)\//.test(path)) {
      const dp = this._detailPath(path);
      if (dp) {
        path = dp;
      }
    }
    const res = await this._safe(() => this._get(path));
    if (!res) {
      throw new Error("تعذّر الوصول لويتاينم مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);

    let title = "";
    const h1M = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (h1M) {
      title = this._decode(this._stripTags(h1M[1]));
    }
    if (!title) {
      const ogT = this._meta(html, "og:title");
      if (ogT) {
        title = ogT
          .replace(/^جميع حلقات انمي\s+/, "")
          .replace(/\s+مترجمة اون لاين.*$/, "")
          .replace(/\s+—\s+WitAnime.*$/, "");
      }
    }
    if (!title) {
      title = path;
    }

    let cover = "";
    const postM = html.match(/https:\/\/images\.witanime\.site\/posters\/[a-z0-9]+\.jpg/);
    if (postM) {
      cover = postM[0];
    } else {
      cover = this._meta(html, "og:image");
    }
    const desc = this._meta(html, "og:description");

    const slugM = path.match(/\/(anime|movie)\/([a-z0-9\-]+)/);
    const kind = slugM ? slugM[1] : "anime";
    const slug = slugM ? slugM[2] : "";

    if (kind === "movie") {
      let mUrl = "";
      const re1 = new RegExp('href="([^"]*\\/watch\\/movie\\/' + slug + ')"');
      const m1 = html.match(re1);
      if (m1) {
        mUrl = m1[1];
      } else {
        const re2 = new RegExp('href="([^"]*\\/watch\\/' + slug + ')(?:\\/\\d+)?"');
        const m2 = html.match(re2);
        if (m2) {
          mUrl = m2[1];
        }
      }
      if (!mUrl) {
        mUrl = "/watch/movie/" + slug;
      }
      return {
        title: title,
        cover: cover,
        desc: desc,
        episodes: [{ title: "الفيلم", urls: [{ name: "مشاهدة الفيلم", url: mUrl }] }]
      };
    }

    const eps = {};
    const epRe = new RegExp('href="[^"]*\\/watch\\/' + slug + '\\/(\\d+)"', "g");
    let em;
    while ((em = epRe.exec(html)) !== null) {
      eps[em[1]] = true;
    }
    const nums = Object.keys(eps)
      .map(function (n) {
        return parseInt(n, 10);
      })
      .sort(function (a, b) {
        return a - b;
      });
    const urls = [];
    for (let i = 0; i < nums.length; i++) {
      urls.push({ name: "الحلقة " + nums[i], url: "/watch/" + slug + "/" + nums[i] });
    }
    if (urls.length === 0) {
      throw new Error("لم يتم العثور على حلقات لهذه المدونة");
    }
    const groups = [{ title: "الحلقات", urls: urls }];
    // كل المواسم: أجزاء السلسلة الأخرى (نفس الاسم قبل ":") كمجموعات إضافية
    if (!this.__noSib) {
      try {
        const cleanBase = function (t) {
          return String(t || "")
            .split(":")[0]
            .replace(/\b(season|part)\s*\d+/gi, " ")
            .replace(/\b\d+\s*(st|nd|rd|th)\b/gi, " ")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();
        };
        const base = cleanBase(title);
        if (base && base.length >= 3) {
          const res2 = await this._safe(() => this.search(base, 1, null));
          const cands = res2 || [];
          this.__noSib = true;
          for (let i = 0; i < cands.length && groups.length < 10; i++) {
            const c = cands[i];
            const cm = String(c.url).match(/\/anime\/([a-z0-9\-]+)/);
            if (!cm || cm[1] === slug) {
              continue;
            }
            if (cleanBase(c.title) !== base) {
              continue;
            }
            const sd = await this._safe(() => this.detail(c.url));
            if (sd && sd.episodes && sd.episodes.length) {
              for (let g = 0; g < sd.episodes.length; g++) {
                groups.push({ title: c.title, urls: sd.episodes[g].urls });
              }
            }
          }
          this.__noSib = false;
        }
      } catch (e) {
        this.__noSib = false;
      }
    }
    return { title: title, cover: cover, desc: desc, episodes: groups };
  }

  _csrf(html) {
    const m = String(html || "").match(/name="csrf-token"\s+content="([^"]+)"/);
    return m ? m[1] : "";
  }

  // Check a stream link before returning it: if the server is dead the player
  // should get the next server instead.
  async _alive(u, headers) {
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
      if (/\\.m3u8/i.test(s)) {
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

  async watch(url) {
    let path = String(url).split(/[?#]/)[0];
    if (path.indexOf("/watch/") < 0) {
      const dp = this._detailPath(path);
      path = this._abs(dp || path);
    } else if (path.indexOf("http") !== 0) {
      path = this._abs(path);
    }
    const pageRes = await this._safe(() => this._get(path));
    if (!pageRes) {
      throw new Error("تعذّر فتح صفحة المشاهدة — أعد المحاولة بعد دقيقة");
    }
    const pageHtml = this._html(pageRes);
    const csrf = this._csrf(pageHtml);

    // Server list: GET /watch/<slug>/<ep>/sources (JSON, needs CSRF header)
    const sourcesPath = path.replace(/([^/])$/, "$1") + "/sources";
    const srcRes = await this._safe(() =>
      this._get(sourcesPath, {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "X-CSRF-TOKEN": csrf,
        Referer: path
      })
    );
    const srcJson = this._json(srcRes);
    const servers = [];
    const collect = function (node) {
      if (!node) {
        return;
      }
      if (Array.isArray(node)) {
        node.forEach(collect);
        return;
      }
      if (typeof node === "object") {
        const tok = node.token || node.key || node.id || "";
        const nm = node.name || node.label || node.server || "";
        if (tok) {
          servers.push({ token: String(tok), name: String(nm || tok) });
        }
        for (const k in node) {
          collect(node[k]);
        }
      }
    };
    collect(srcJson && (srcJson.servers || srcJson.data || srcJson));
    if (servers.length === 0) {
      const re = /(?:token|key)["']?\s*[:=]\s*["']([A-Za-z0-9_\-]{8,})["']/g;
      let m;
      const txt = this._html(srcRes);
      while ((m = re.exec(txt)) !== null) {
        servers.push({ token: m[1], name: m[1] });
      }
    }
    if (servers.length === 0) {
      throw new Error("لم يُعثر على سيرفرات لهذه الحلقة");
    }

    const names = [];
    for (let i = 0; i < servers.length; i++) {
      const tok = servers[i].token;
      names.push(servers[i].name);
      // بوابة المشاهدة: GET /watch/stream-gate/<token> ترد برابط ملف مباشر أو تحويل له عند عملها
      const gateRes = await this._safe(() =>
        this._get("/watch/stream-gate/" + tok, { Referer: path, Accept: "application/json,text/html,*/*" })
      );
      if (!gateRes) {
        continue;
      }
      const gateHtml = this._html(gateRes);
      const fm = gateHtml.match(/(https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)/);
      if (fm) {
        const u = fm[1].replace(/\\\//g, "/");
        const hd = { Referer: this._host() + "/", "User-Agent": this._ua() };
        if (await this._alive(u, hd)) {
          return {
            type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4",
            url: u,
            headers: hd
          };
        }
        continue;
      }
      const gj = this._json(gateRes);
      const gu = gj && (gj.url || gj.src || gj.file || "");
      if (gu && String(gu).indexOf("http") === 0) {
        const u = String(gu);
        const hd2 = { Referer: this._host() + "/", "User-Agent": this._ua() };
        if (await this._alive(u, hd2)) {
          return {
            type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4",
            url: u,
            headers: hd2
          };
        }
        continue;
      }
    }
    throw new Error(
      "تعذّر تشغيل الفيديو — بوابة المشاهدة في الموقع لا ترد برابط مباشر حاليًا (السيرفرات: " +
        names.slice(0, 6).join("، ") +
        ")"
    );
  }

  async checkUpdate(url) {
    try {
      const det = await this.detail(url);
      if (det && det.episodes && det.episodes.length > 0) {
        for (let i = det.episodes.length - 1; i >= 0; i--) {
          const g = det.episodes[i];
          if (g && g.urls && g.urls.length > 0) {
            return g.urls[g.urls.length - 1].name;
          }
        }
      }
    } catch (e) {}
    return "";
  }
}
