// ==JiruHubExtension==
// @name         Asia TV Drama AR
// @version      v1.3.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://astvdrama.net/wp-content/uploads/2026/10/cropped-icon2-32x32.png
// @package      as1tv.com
// @type         bangumi
// @webSite      https://astvdrama.net
// @description  دراما آسيوية مترجمة من astvdrama.net (أسيا دراما — انتقل من astvd/as1tv): أحدث المسلسلات، بحث، فئات، قوائم حلقات، وسيرفرات تشغيل عبر asiawiki.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    return "https://astvdrama.net";
  }

  _wiki() {
    return "https://asiawiki.me";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  // Percent-encode non-ASCII so Dio never chokes. QuickJS-safe manual UTF-8.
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
        bytes.push(
          240 | (c >> 18),
          128 | ((c >> 12) & 63),
          128 | ((c >> 6) & 63),
          128 | (c & 63)
        );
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

  _dec(s) {
    try {
      return decodeURIComponent(String(s));
    } catch (e) {
      return String(s);
    }
  }

  _get(urlOrPath, headers) {
    // Clone so we never mutate the caller's headers object (Miru-Url is internal-only).
    const h = {};
    const src = headers || {};
    for (const k in src) {
      if (Object.prototype.hasOwnProperty.call(src, k)) {
        h[k] = src[k];
      }
    }
    if (!h["User-Agent"]) {
      h["User-Agent"] =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    }
    if (!h["Accept-Language"]) {
      h["Accept-Language"] = "ar,ar-SA;q=0.9,en;q=0.8";
    }
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = urlOrPath;
      return this.request("", { headers: h });
    }
    return this.request(urlOrPath, { headers: h });
  }

  _postJson(urlOrPath, extraHeaders, bodyStr) {
    const h = {};
    for (const k in extraHeaders || {}) {
      h[k] = extraHeaders[k];
    }
    h["User-Agent"] = this._ua();
    const data = typeof bodyStr === "string" ? bodyStr : "";
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = this._enc(urlOrPath);
      return this.request("", { method: "post", headers: h, data: data });
    }
    return this.request(this._enc(urlOrPath), {
      method: "post",
      headers: h,
      data: data,
    });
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
    try {
      return JSON.stringify(res);
    } catch (e) {
      return "";
    }
  }

  _json(res) {
    if (!res) {
      return null;
    }
    if (typeof res === "object") {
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
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ");
  }

  _strip(s) {
    return this._decode(String(s).replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
  }

  _path(urlOrPath) {
    const p = String(urlOrPath);
    if (p.indexOf("http") !== 0) {
      return p;
    }
    try {
      const u = p.replace(/^https?:\/\/[^\/]+/, "");
      return u || "/";
    } catch (e) {
      return p;
    }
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

  async _aliveHls(url, headers) {
    const r = await this._safe(() => this._get(url, headers));
    if (!r) {
      return false;
    }
    return this._html(r).indexOf("#EXTM3U") >= 0;
  }

  // Pick a real poster URL from an HTML fragment (ignore lazy-load placeholders).
  _coverIn(text, pickLast) {
    if (!text) {
      return "";
    }
    const t = String(text);
    const bad = /(?:load|grey|gray|placeholder|spacer|blank|loading|default|no[-_]?image)[^"')\s]*\.(?:gif|png|svg)|assets\/images\/(?:load|grey|gray)\.(?:gif|png)/i;
    const pats = [
      /data-img=["']([^"']+)["']/gi,
      /data-src=["']([^"']+)["']/gi,
      /data-lazy-src=["']([^"']+)["']/gi,
      /background-image:\s*url\(['"]?([^'")]+)/gi,
      /<img[^>]+src=["']([^"']+)["']/gi,
    ];
    let best = "";
    let bestIdx = -1;
    for (let p = 0; p < pats.length; p++) {
      const re = pats[p];
      let m;
      while ((m = re.exec(t)) !== null) {
        let u = this._decode(m[1]).trim();
        if (u.indexOf("//") === 0) {
          u = "https:" + u;
        }
        if (!/^https?:\/\//i.test(u) || bad.test(u)) {
          continue;
        }
        if (!pickLast) {
          return u;
        }
        if (m.index > bestIdx) {
          bestIdx = m.index;
          best = u;
        }
      }
    }
    return best;
  }

  // Home / search / types → unique drama cards
  _cards(html) {
    const out = [];
    const byHref = {};
    const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const attrs = m[1];
      const hm = attrs.match(/\bhref=["']([^"']+)["']/i);
      if (!hm) {
        continue;
      }
      const href = this._decode(hm[1]).trim();
      if (!/^https?:\/\/[^\/"']+\/drama\/[^"'?#]+/i.test(href)) {
        continue;
      }
      const inner = m[2];
      let title = "";
      const tm = attrs.match(/\btitle=["']([^"']+)["']/i);
      if (tm) {
        title = this._strip(tm[1]);
      }
      if (!title) {
        const tb = inner.match(
          /<(?:div|span|h[1-4])[^>]*class=["'][^"']*(?:blockTitle|title)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|h[1-4])>/i
        );
        if (tb) {
          title = this._strip(tb[1]);
        }
      }
      if (!title) {
        title = this._strip(inner);
      }
      let cover = this._coverIn(m[0], false);
      if (!cover) {
        // Slider heading anchors carry no image of their own; take the nearest
        // poster just before them instead of discarding a real cover.
        const pre = html.slice(Math.max(0, m.index - 1200), m.index);
        cover = this._coverIn(pre, true);
      }
      if (byHref[href] !== undefined) {
        const cur = out[byHref[href]];
        if (!cur.cover && cover) {
          cur.cover = cover;
        }
        if ((!cur.title || cur.title === "شاهد الان") && title && title !== "شاهد الان") {
          cur.title = title;
        }
        continue;
      }
      if (!title || title === "شاهد الان") {
        continue;
      }
      byHref[href] = out.length;
      out.push({
        title: title,
        url: this._path(href),
        cover: cover,
        href: href,
        update: this._updateFromCard(title + " " + href),
      });
    }
    return out;
  }

  // Extract episode badge text from card title/url ("الحلقة 3", ح3, ep3...)
  _updateFromCard(s) {
    const t = String(s);
    let m = t.match(/الحلقة\s*(?:رقم\s*:\s*)?(\d+)/);
    if (m) {
      return "الحلقة " + m[1];
    }
    m = t.match(/(?:^|[^a-z0-9])ep(?:isode)?[-\s]?(\d+)/i);
    if (m) {
      return "الحلقة " + m[1];
    }
    m = t.match(/الحلقة-(\d+)/);
    if (m) {
      return "الحلقة " + m[1];
    }
    return "";
  }

  async createFilter(filter) {
    return {
      type: {
        title: "النوع",
        max: 1,
        min: 0,
        default: "الكل",
        options: {
          الكل: "الكل",
          كوري: "دراما كورية",
          صيني: "دراما صينية",
          تايلندي: "دراما تايلاندية",
          تايواني: "دراما تايوانية",
          ياباني: "دراما يابانية",
          افلام: "أفلام آسيوية",
        },
      },
    };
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

  _typePath(sel) {
    if (sel === "كوري") {
      return "/types/" + this._enc("الدراما-الكورية") + "/";
    }
    if (sel === "صيني") {
      return "/types/" + this._enc("الدراما-الصينية") + "/";
    }
    if (sel === "تايلندي") {
      return "/types/" + this._enc("الدراما-التايلاندية") + "/";
    }
    if (sel === "تايواني") {
      return "/types/" + this._enc("الدراما-التايوانية") + "/";
    }
    if (sel === "ياباني") {
      return "/types/" + this._enc("الدراما-اليابانية") + "/";
    }
    if (sel === "افلام") {
      return "/types/" + this._enc("افلام-اسيوية") + "/";
    }
    return "";
  }

  _pagePath(base, page) {
    if (!page || page <= 1) {
      return base;
    }
    // /home/ is a fixed list (no real pagination) — stay on page 1.
    if (base.indexOf("/home/") === 0) {
      return base;
    }
    // types use /page/N/ style (verified working on astvd.com)
    if (base.indexOf("/types/") === 0 || base.indexOf("/type/") === 0) {
      return base.replace(/\/+$/, "") + "/page/" + page + "/";
    }
    return base;
  }

  async latest(page) {
    const p = page && page > 1 ? page : 1;
    // Whole library, paginated by WordPress: /?s=&paged=N walks every drama
    // (~87 pages). The /home/ list is fixed and never changes page.
    const path = p > 1 ? "/?s=&paged=" + p : "/?s=";
    const res = await this._safe(() => this._get(path));
    if (!res) {
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    return this._cards(this._html(res));
  }

  async search(kw, page, filter) {
    const sel = this._filterSel(filter);
    const typePath = this._typePath(sel);
    if (kw) {
      // WP search pagination is ?paged=N (verified: "الصفحة 2 من 27")
      const p = page && page > 1 ? "&paged=" + page : "";
      const res = await this._safe(() =>
        this._get("/?s=" + encodeURIComponent(kw) + p)
      );
      if (!res) {
        throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
      }
      return this._cards(this._html(res));
    }
    // browse by type without keyword
    if (typePath) {
      const p = this._pagePath(typePath, page);
      const res = await this._safe(() => this._get(p));
      if (!res) {
        throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
      }
      return this._cards(this._html(res));
    }
    return this.latest(page || 1);
  }

  // "الحلقة رقم : 3" → 3 ; also ح3 / الحلقة-3 in URL
  _epNum(name, url) {
    let m = String(name).match(/الحلقة\s*رقم\s*:\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = String(name).match(/الحلقة\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = this._dec(url).match(/(?:الحلقة|الحلقه)-(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = this._dec(url).match(/ح(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = String(url).match(/%d8%ad(\d+)/i);
    if (m) {
      return parseInt(m[1], 10);
    }
    return -1;
  }

  async detail(url) {
    const path = this._path(url);
    // opened a single episode → resolve via its series/season link
    if (path.indexOf("/episodes/") === 0 || path.indexOf("/episode/") === 0) {
      const epRes = await this._safe(() => this._get(this._enc(path)));
      let eh = "";
      if (epRes) {
        eh = this._html(epRes);
        // series link: absolute (any domain) or relative /drama/ (old theme) or /season/ (current theme)
        const sm = eh.match(/<a[^>]+href="((?:https?:\/\/[^\/"']+)?\/(?:drama|season)\/[^"]+)"/);
        if (sm) {
          return this.detail(sm[1]);
        }
      }
      const nm = this._dec(path).match(/(.+?)-ح\d+/);
      let title = nm && nm[1].length > 2 ? nm[1].replace(/-/g, " ") : "";
      if (!title) {
        const et = eh.match(/<title>([^<]+)<\/title>/);
        if (et) {
          title = this._strip(et[1]);
        }
      }
      if (!title) {
        title = path;
      }
      return {
        title: title,
        cover: "",
        desc: "",
        episodes: [
          {
            title: "الحلقة",
            urls: [{ name: "مشاهدة", url: this._enc(path) }],
          },
        ],
      };
    }

    const res = await this._safe(() => this._get(this._enc(path)));
    if (!res) {
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);

    let title = "";
    const h1 = html.match(/<h1[^>]*class="title"[^>]*>([\s\S]*?)<\/h1>/);
    if (h1) {
      title = this._strip(h1[1]);
    }
    if (!title) {
      const ogT = html.match(/<title>([^<]+)<\/title>/);
      title = ogT ? this._decode(ogT[1]) : path;
    }

    let cover = "";
    const ogI = html.match(/property=["']og:image["'][^>]+content=["']([^"']+)/) ||
      html.match(/content=["']([^"']+)["'][^>]+property=["']og:image/);
    if (ogI) {
      cover = this._decode(ogI[1]);
    }
    if (!cover) {
      const bg = html.match(/background-image:\s*url\(['"]?([^'")]+)/);
      if (bg) {
        cover = bg[1];
      }
    }
    if (!cover) {
      const im = html.match(/<img[^>]+src="(https?:\/\/[^\/"']+\/wp-content\/uploads\/[^"]+)"/);
      cover = im ? im[1] : "";
    }

    let desc = "";
    const od = html.match(/class="single_description"[^>]*>([\s\S]*?)<\//);
    if (od) {
      desc = this._strip(od[1]);
    }
    if (!desc) {
      const pdesc = html.match(/itemprop="description"[^>]*>([\s\S]*?)<\//);
      desc = pdesc ? this._strip(pdesc[1]) : "";
    }
    if (!desc) {
      const ogD = html.match(/property=["']og:description["'][^>]+content=["']([^"']*)/) ||
        html.match(/name=["']description["'][^>]+content=["']([^"']*)/);
      desc = ogD ? this._strip(ogD[1]) : "";
    }

    // Episode anchors (old theme: /episodes/…, current theme: /episode/<id>/)
    const items = [];
    const seen = {};
    const re = /<a[^>]+href="((?:https?:\/\/[^\/"']+)?\/episodes\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const href = m[1];
      if (seen[href]) {
        continue;
      }
      seen[href] = 1;
      const raw = this._strip(m[2]);
      items.push({ url: href, name: raw || href });
    }
    const reNew = /<a[^>]+href="((?:https?:\/\/[^\/"']+)?\/episode\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    while ((m = reNew.exec(html)) !== null) {
      const href = m[1];
      if (seen[href]) {
        continue;
      }
      seen[href] = 1;
      const raw = this._strip(m[2]);
      items.push({ url: href, name: raw || href });
    }
    // encoded fallback
    if (items.length === 0) {
      const re2 = /href="((?:https?:\/\/[^\/"']+)?\/episodes?\/[^"]+)"/g;
      while ((m = re2.exec(html)) !== null) {
        if (seen[m[1]]) {
          continue;
        }
        seen[m[1]] = 1;
        items.push({ url: m[1], name: this._dec(m[1]) });
      }
    }

    items.sort(
      function (a, b) {
        let na = this._epNum(a.name, a.url);
        let nb = this._epNum(b.name, b.url);
        if (na < 0) {
          na = 999999;
        }
        if (nb < 0) {
          nb = 999999;
        }
        return na - nb;
      }.bind(this)
    );

    const urls = [];
    for (let i = 0; i < items.length; i++) {
      const num = this._epNum(items[i].name, items[i].url);
      urls.push({
        name: num > 0 ? "الحلقة " + num : "الحلقة",
        url: this._path(items[i].url),
        _n: num < 0 ? 999999 : num,
      });
    }

    if (urls.length === 0) {
      throw new Error("لا توجد حلقات لهذه المسلسلة");
    }

    // قائمة واحدة فقط: مجموعات ?srv= الاصطناعية تُنتج روابطًا مختلفة عن
    // التاريخ المحفوظ فتكسر "متابعة من حيث توقفت". watch() يجرّب السيرفرات
    // تلقائيًا بالأولوية الصحيحة.
    const groups = [{ title: "الحلقات", urls: urls }];

    return {
      title: title,
      cover: cover,
      desc: desc,
      episodes: groups,
    };
  }

  // VidHide-style packer (earnvids / playmogo family)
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

  _vidhideUrl(emb) {
    const i = emb.indexOf("eval(function(p,a,c,k,e,d)");
    if (i < 0) {
      return "";
    }
    const j = emb.indexOf("</script>", i);
    const src = this._unpack(emb.slice(i, j < 0 ? emb.length : j));
    if (!src) {
      return "";
    }
    // VidHide links={hls2:...}
    const lm = src.match(/links=(\{[\s\S]*?\});/);
    if (lm) {
      let obj = null;
      try {
        obj = JSON.parse(lm[1]);
      } catch (e) {
        obj = null;
      }
      if (obj) {
        if (obj.hls2) {
          return obj.hls2;
        }
        if (obj.hls4) {
          return obj.hls4;
        }
        if (obj.hls3) {
          return obj.hls3;
        }
      }
    }
    // LuluVdo / JWPlayer: sources:[{file:"https://...m3u8..."}]
    const jm = src.match(/file\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/);
    if (jm) {
      return jm[1];
    }
    return "";
  }

  _iframeSrc(embedHtml) {
    const m = String(embedHtml).match(/src=["']([^"']+)["']/i);
    if (m) {
      return m[1];
    }
    const m2 = String(embedHtml).match(/SRC=["']?([^"'\s>]+)/i);
    return m2 ? m2[1] : "";
  }

  // Collect every m3u8/mp4 URL in a page (packed pages hide several candidates).
  _streamCands(html) {
    const out = [];
    const seen = {};
    const re = /(https?:\/\/[^"'\s<>\\]+\.(?:m3u8|mp4)[^"'\s<>\\]*)/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = m[1];
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      out.push(u);
    }
    return out;
  }

  async _resolveEmbed(embedUrl, name) {
    const embUrl =
      embedUrl.indexOf("//") === 0 ? "https:" + embedUrl : embedUrl;
    const originM = embUrl.match(/^(https?:\/\/[^\/]+)/);
    const ref = originM ? originM[1] + "/" : this._host() + "/";

    // VidHide-family hosts block bare fetches without a browser-ish chain
    let emb = "";
    const embRes = await this._safe(() =>
      this._get(embUrl, { Referer: this._wiki() + "/" })
    );
    if (embRes) {
      emb = this._html(embRes);
    }

    // 1) VidHide packer (earnvids / morencius / luluvdo / fastvid family)
    const vh = emb ? this._vidhideUrl(emb) : "";
    if (vh) {
      const vhH = this._playHeaders(vh, ref);
      const vr = await this._safe(() => this._get(vh, vhH));
      if (vr && this._html(vr).indexOf("#EXTM3U") >= 0) {
        return {
          type: "hls",
          url: vh,
          headers: vhH,
          name: name,
        };
      }
    }

    // 2) every direct m3u8 / mp4 on the page
    const cands = this._streamCands(emb);
    for (let i = 0; i < cands.length && i < 6; i++) {
      const u = cands[i];
      const isHls = u.indexOf(".m3u8") >= 0;
      const ph = this._playHeaders(u, ref);
      if (isHls) {
        const alive = await this._safe(() => this._get(u, ph));
        if (alive && this._html(alive).indexOf("#EXTM3U") >= 0) {
          return {
            type: "hls",
            url: u,
            headers: ph,
            name: name,
          };
        }
      } else {
        return {
          type: "mp4",
          url: u,
          headers: ph,
          name: name,
        };
      }
    }

    // 3) file: / sources: JSON-ish configs
    const fileM =
      emb.match(/["']file["']\s*:\s*["'](https?:[^"']+)["']/) ||
      emb.match(/["']src["']\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/);
    if (fileM) {
      const u = fileM[1];
      const ph = this._playHeaders(u, ref);
      if (u.indexOf(".m3u8") >= 0) {
        const alive = await this._safe(() => this._get(u, ph));
        if (alive && this._html(alive).indexOf("#EXTM3U") >= 0) {
          return {
            type: "hls",
            url: u,
            headers: ph,
            name: name,
          };
        }
      } else {
        return {
          type: "mp4",
          url: u,
          headers: ph,
          name: name,
        };
      }
    }

    // 4) Vidara → POST /api/stream JSON
    if (
      embUrl.indexOf("vidara.") >= 0 ||
      embUrl.indexOf("gosbagotui.") >= 0
    ) {
      const fcM = embUrl.match(/\/e\/([A-Za-z0-9]+)/);
      if (fcM) {
        const body = JSON.stringify({
          filecode: fcM[1],
          device: "web",
          codecs: [],
        });
        const apiRes = await this._safe(() =>
          this._postJson(
            "https://vidara.to/api/stream",
            {
              "Content-Type": "application/json",
              Referer: embUrl,
            },
            body
          )
        );
        if (apiRes) {
          const sj = this._json(apiRes);
          if (sj && sj.streaming_url) {
            const alive = await this._safe(() =>
              this._get(sj.streaming_url, { Referer: "https://vidara.to/" })
            );
            if (alive && this._html(alive).indexOf("#EXTM3U") >= 0) {
              return {
                type: "hls",
                url: sj.streaming_url,
                headers: this._playHeaders(sj.streaming_url, "https://vidara.to/"),
                name: name,
              };
            }
          }
        }
      }
    }

    // 5) ok.ru → extract tokenized hlsManifestUrl from data-options
    if (embUrl.indexOf("ok.ru") >= 0) {
      // hlsManifestUrl is HTML-encoded inside data-options JSON
      const hlsM = emb.match(
        /hlsManifestUrl&quot;:&quot;(https?:[^&]+\.m3u8[^&]*)&quot;/
      ) || emb.match(
        /hlsManifestUrl["']?\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/
      );
      if (hlsM) {
        const u = hlsM[1]
          .replace(/&amp;/g, "&")
          .replace(/\\u0026/g, "&")
          .replace(/\\/g, "");
        const alive = await this._safe(() =>
          this._get(u, { Referer: "https://ok.ru/" })
        );
        if (alive && this._html(alive).indexOf("#EXTM3U") >= 0) {
          return {
            type: "hls",
            url: u,
            headers: this._playHeaders(u, "https://ok.ru/"),
            name: name,
          };
        }
      }
      // videos[] direct mp4 URLs
      const mp4M = emb.match(
        /&quot;url&quot;:&quot;(https:\/\/vd\d*\.okcdn\.ru\/\?[^&]+)&quot;/
      );
      if (mp4M) {
        const u = mp4M[1].replace(/&amp;/g, "&").replace(/\\u0026/g, "&");
        return {
          type: "mp4",
          url: u,
          headers: this._playHeaders(u, "https://ok.ru/"),
          name: name,
        };
      }
      // fallback: let WebView open the embed player
      return {
        type: "hls",
        url: embUrl,
        headers: { Referer: "https://ok.ru/", "User-Agent": this._ua() },
        name: name,
      };
    }

    return null;
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  // cdnz.quest / vsped-store / *.urlset CDN only accepts User-Agent exactly "node"
  // (real browser/player UAs get 403). Keep Referer — it works fine with node UA.
  _playHeaders(url, ref) {
    const u = String(url);
    if (
      u.indexOf("cdnz.quest") >= 0 ||
      u.indexOf("vsped-store") >= 0 ||
      u.indexOf(".urlset") >= 0
    ) {
      return { "User-Agent": "node", Referer: ref, Accept: "*/*" };
    }
    return { Referer: ref, "User-Agent": this._ua() };
  }

  // Preferred server order: hosts proven to yield HLS via packer/direct/API
  _serverOrder() {
    return [
      "earnvids",
      "vidmoly",
      "vidara",
      "ok.ru",
      "luluvdo",
      "vinovo",
      "streamhg",
      "byse",
      "doodstream",
      "dood",
      "veo",
    ];
  }

  _rankServer(name) {
    const n = String(name).toLowerCase();
    const order = this._serverOrder();
    for (let i = 0; i < order.length; i++) {
      if (n.indexOf(order[i]) >= 0) {
        return i;
      }
    }
    return order.length;
  }

  // Miru API: checkUpdate → latest episode name (update badge / new-episode check)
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

  async watch(url) {
    const raw = String(url);
    let hint = "";
    const hm = raw.match(/[?&#]srv=([a-z0-9]+)/i);
    if (hm) {
      hint = hm[1].toLowerCase();
    }
    let path = this._path(raw.split(/[?#]/)[0]);
    if (path.indexOf("/episodes/") !== 0 && path.indexOf("/episode/") !== 0) {
      throw new Error("رابط حلقة غير صالح");
    }

    // Prefer id baked into the URL by detail() harvest
    let epId = "";
    const hashM = raw.match(/#id=(\d+)/);
    if (hashM) {
      epId = hashM[1];
    }

    // 1) Episode page → epwatch post id (site sometimes 301s to parking — retry)
    if (!epId) {
      let html = "";
      for (let attempt = 0; attempt < 3; attempt++) {
        const refs = [
          this._host() + "/",
          this._host() + "/home/",
          "",
        ];
        const rh = {};
        if (refs[attempt]) {
          rh["Referer"] = refs[attempt];
        }
        const pageRes = await this._safe(() => this._get(this._enc(path), rh));
        if (pageRes) {
          const t = this._html(pageRes);
          if (t.indexOf("epwatch") >= 0 || t.indexOf("vo_postID") >= 0) {
            html = t;
            break;
          }
        }
      }
      if (!html) {
        throw new Error("تعذّر فتح صفحة الحلقة — أعد المحاولة بعد دقيقة");
      }
      const idM =
        html.match(/name=["']epwatch["']\s+value=["'](\d+)["']/) ||
        html.match(/vo_postID\s*=\s*["']?(\d+)/);
      if (!idM) {
        throw new Error("لم يتم العثور على معرّف الحلقة");
      }
      epId = idM[1];
    }

    // 2) asiawiki AJAX → servers + embeds
    const api =
      this._wiki() +
      "/wp-admin/admin-ajax.php?action=fetch_episode&id=" +
      epId;
    const apiRes = await this._safe(() =>
      this._get(api, { Referer: this._wiki() + "/" })
    );
    const data = this._json(apiRes);
    if (!data || !data.servers) {
      throw new Error("لا توجد سيرفرات لهذه الحلقة");
    }

    const names = [];
    for (const k in data.servers) {
      if (Object.prototype.hasOwnProperty.call(data.servers, k)) {
        names.push(k);
      }
    }
    if (names.length === 0) {
      throw new Error("لا توجد سيرفرات لهذه الحلقة");
    }

    names.sort(
      function (a, b) {
        if (hint) {
          const ha = String(a).toLowerCase().indexOf(hint) >= 0 ? -1 : 0;
          const hb = String(b).toLowerCase().indexOf(hint) >= 0 ? -1 : 0;
          if (ha !== hb) {
            return ha - hb;
          }
        }
        return this._rankServer(a) - this._rankServer(b);
      }.bind(this)
    );

    // Try servers in order; return first working stream (single object — JiruHub API).
    // ?srv= hint puts that server first for manual switching from detail groups.
    const tried = {};
    const limit = names.length > 8 ? 8 : names.length;
    for (let i = 0; i < limit; i++) {
      const sname = names[i];
      const embedHtml = data.servers[sname];
      const src = this._iframeSrc(embedHtml);
      if (!src) {
        continue;
      }
      const abs = src.indexOf("//") === 0 ? "https:" + src : src;
      if (tried[abs]) {
        continue;
      }
      tried[abs] = true;
      const resolved = await this._safe(() => this._resolveEmbed(abs, sname));
      if (resolved && resolved.url) {
        // Probe the stream first: a dead server must not stop playback —
        // move on to the next server until one actually responds.
        if (await this._streamOk(resolved.url, resolved.headers)) {
          // Return single stream object (not array — JiruHub Map API)
          return {
            type: resolved.type,
            url: resolved.url,
            headers: resolved.headers,
          };
        }
        continue;
      }
    }

    // No server produced a playable stream (an embed HTML page cannot be played
    // by the native player, so never return one).
    throw new Error("تعذّر استخراج رابط التشغيل — جارٍ تجربة سيرفرات أخرى، أعد المحاولة");
  }
}
