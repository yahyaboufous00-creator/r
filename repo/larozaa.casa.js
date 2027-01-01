// ==JiruHubExtension==
// @name         Laroza AR
// @version      v1.1.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://laroza0.lat/favicons/favicon.ico
// @package      larozaa.casa
// @type         bangumi
// @webSite      https://laroza0.lat
// @description  مسلسلات وأفلام من فيديو لاروزا: جديد الحلقات، بحث، قوائم حلقات المسلسلات، وتشغيل HLS عبر okhd.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    // Mirrors rotate (larozaa.casa → larooza.net → laroza0.lat). The old
    // hosts now redirect here, so request the live canonical host directly.
    return "https://laroza0.lat";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  _get(urlOrPath, headers) {
    const h = {};
    if (headers) {
      for (const k in headers) h[k] = headers[k];
    }
    if (!h["User-Agent"]) h["User-Agent"] = this._ua();
    if (!h["Accept"]) h["Accept"] = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    if (!h["Accept-Language"]) h["Accept-Language"] = "ar,en-US;q=0.9,en;q=0.8";
    const u = String(urlOrPath).indexOf("http") === 0 ? String(urlOrPath) : this._abs(urlOrPath);
    h["Miru-Url"] = u;
    return this.request("", { headers: h });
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

  _decode(s) {
    return String(s)
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  _meta(html, prop) {
    let re = new RegExp(
      '<meta[^>]+(?:property|name)=["\']' + prop + '["\'][^>]+content=["\']([^"\']*)["\']',
      "i"
    );
    let m = html.match(re);
    if (m) {
      return this._decode(m[1]);
    }
    re = new RegExp(
      '<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + prop + '["\']',
      "i"
    );
    m = html.match(re);
    return m ? this._decode(m[1]) : "";
  }

  _origin(url) {
    const m = String(url).match(/^(https?:\/\/[^\/]+)/);
    return m ? m[1] : "";
  }

  // Verify an HLS master is actually alive (dead files on old episodes spin forever).
  // CDN needs the embed Referer — without it many hosts return 403.
  async _aliveHls(url, headers) {
    const r = await this._safe(() => this._get(url, headers || {}));
    if (!r) {
      return false;
    }
    return this._html(r).indexOf("#EXTM3U") >= 0;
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

  _cards(html) {
    const out = [];
    const seen = {};
    const re = /href=["'](https?:\/\/[^"']*\/video\.php\?vid=([A-Za-z0-9]+))["'][^>]*title=["']([^"']*)["']/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const vid = m[2];
      if (seen[vid]) {
        continue;
      }
      seen[vid] = 1;
      const title = this._decode(m[3]);
      if (!title) {
        continue;
      }
      const epM = title.match(/الحلقة\s*(\d+)/);
      // Real thumb lives in the card's data-echo / data-original-thumbnail
      // (cache-busted ?thumbv= URL, sometimes keyed by a different vid —
      // guessing {vid}-1.jpg 404s for many cards).
      const region = html.slice(m.index, m.index + 700);
      const imgM = region.match(/(?:data-echo|data-original-thumbnail)=["']([^"']+)["']/);
      let cover = imgM ? this._decode(imgM[1]) : "";
      if (cover.indexOf("//") === 0) {
        cover = "https:" + cover;
      }
      if (!cover) {
        cover = this._host() + "/uploads/thumbs/" + vid + "-1.jpg";
      }
      out.push({
        url: this._host() + "/video.php?vid=" + vid,
        cover: cover,
        title: title,
        update: epM ? "الحلقة " + epM[1] : ""
      });
    }
    return out;
  }

  async createFilter(filter) {
    return {
      type: {
        title: "التصنيف",
        max: 1,
        min: 0,
        default: "",
        options: {
          "": "الكل",
          "anime": "انمي فقط",
          "series": "مسلسلات فقط",
          "movie": "افلام فقط"
        }
      }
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

  _cardType(title) {
    const t = String(title);
    if (/فيلم/.test(t)) {
      return "movie";
    }
    if (/انمي|انمى/.test(t)) {
      return "anime";
    }
    return "series";
  }

  // Category catalog pages. Each category is paginated (&page=N) and holds the
  // whole archive of the site (arabic series has 800+ pages), so browsing the
  // merged categories walks the full library instead of only newest episodes.
  _catsFor(sel) {
    if (sel === "movie") {
      return ["all_movies_13"];
    }
    if (sel === "anime") {
      return ["6-anime-series"];
    }
    if (sel === "series") {
      return ["arabic-series46", "english-series10", "11indian-series", "6-asya", "6-anime-series"];
    }
    return ["arabic-series46", "english-series10", "11indian-series", "6-asya", "6-anime-series", "all_movies_13"];
  }

  async _catalog(p, sel) {
    const cats = this._catsFor(sel);
    const out = [];
    const seen = {};
    for (let i = 0; i < cats.length; i++) {
      const path = "/category.php?cat=" + cats[i] + (p > 1 ? "&page=" + p : "");
      const res = await this._safe(() => this._get(path));
      const cards = this._cleanCards(this._cards(this._html(res || "")));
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
    const p = page && page > 1 ? page : 1;
    const cards = await this._catalog(p, "");
    if (cards.length) {
      return cards;
    }
    if (p === 1) {
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    return [];
  }

  async search(kw, page, filter) {
    const sel = this._filterSel(filter);
    const p = page && page > 1 ? page : 1;
    // بدون كلمة بحث: تصفح كتالوج الأقسام الكامل (كل المكتبة مرقّمة)
    if (!kw) {
      return await this._catalog(p, sel);
    }
    if (p > 1) {
      return [];
    }
    const res = await this._safe(() =>
      this._get("/search.php?keywords=" + encodeURIComponent(String(kw || "")))
    );
    if (!res) {
      throw new Error("تعذّر البحث مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    const out = this._cleanCards(this._cards(this._html(res)));
    if (!sel) {
      return out;
    }
    const fo = [];
    for (let i = 0; i < out.length; i++) {
      if (this._cardType(out[i].title) === sel) {
        fo.push(out[i]);
      }
    }
    return fo;
  }

  // Home-grid cleanup: one (newest) card per series + type badge.
  _seriesKeyTitle(title) {
    const t = String(title);
    if (t.search(/الحلقة|الحلقه|حلقة/) < 0) {
      return "";
    }
    const head = t.split(/الحلقة|الحلقه|حلقة/)[0].replace(/\s+/g, " ").trim();
    return head ? "ser:" + head : "";
  }

  _typeTag(title) {
    const t = String(title);
    if (/فيلم/.test(t)) {
      return "🎬 ";
    }
    if (/انمي|انمى/.test(t)) {
      return "🎌 ";
    }
    return "📺 ";
  }

  _cleanCards(cards) {
    const out = [];
    const seen = {};
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      if (seen[c.url]) {
        continue;
      }
      seen[c.url] = true;
      const key = this._seriesKeyTitle(c.title);
      if (key) {
        if (seen[key]) {
          continue;
        }
        seen[key] = true;
      }
      out.push({ title: this._typeTag(c.title) + c.title, url: c.url, cover: c.cover });
    }
    return out;
  }

  _strip(s) {
    return String(s).replace(/<[^>]+>/g, "").trim();
  }

  // Arabic ordinal words → number (الأولى=1 … الثلاثون=30), -1 if none.
  // QuickJS-safe: padded indexOf whole-word matching (no \b issues).
  // NOTE: compound forms (21-29, 11-19) checked BEFORE single ones.
  _arOrdinal(text) {
    let s = String(text)
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/\s+/g, " ")
      .trim();
    s = " " + s + " ";
    const has = function (k) {
      return s.indexOf(" " + k + " ") >= 0 || s.indexOf(" " + k) === 0;
    };
    // 21-29 first (contain single-unit words inside them)
    const units21 = ["حادي", "ثاني", "ثالث", "رابع", "خامس", "سادس", "سابع", "ثامن", "تاسع", "واحد"];
    for (let u = 0; u < units21.length; u++) {
      const n = 21 + u;
      if (n > 29) {
        break;
      }
      const forms = [
        "ال" + units21[u] + " والعشرون", "ال" + units21[u] + " والعشرين",
        "ال" + units21[u] + "ه والعشرون", "ال" + units21[u] + "ه والعشرين"
      ];
      for (let f = 0; f < forms.length; f++) {
        if (has(forms[f])) {
          return n;
        }
      }
    }
    // 11-19
    const units = ["حادي", "ثاني", "ثالث", "رابع", "خامس", "سادس", "سابع", "ثامن", "تاسع"];
    for (let u = 0; u < units.length; u++) {
      const forms = [
        "ال" + units[u] + " عشر", "ال" + units[u] + " عشره",
        "ال" + units[u] + "ه عشر", "ال" + units[u] + "ه عشره"
      ];
      for (let f = 0; f < forms.length; f++) {
        if (has(forms[f])) {
          return 11 + u;
        }
      }
    }
    if (has("العشرون") || has("العشرين") || has("عشرون") || has("عشرين")) {
      return 20;
    }
    if (has("الثلاثون") || has("الثلاثين") || has("ثلاثون") || has("ثلاثين")) {
      return 30;
    }
    const ones = [
      ["الاول", 1], ["الاولي", 1],
      ["الثاني", 2], ["الثانيه", 2],
      ["الثالث", 3], ["الثالثه", 3],
      ["الرابع", 4], ["الرابعه", 4],
      ["الخامس", 5], ["الخامسه", 5],
      ["السادس", 6], ["السادسه", 6],
      ["السابع", 7], ["السابعه", 7],
      ["الثامن", 8], ["الثامنه", 8],
      ["التاسع", 9], ["التاسعه", 9],
      ["العاشر", 10], ["العاشره", 10]
    ];
    for (let i = 0; i < ones.length; i++) {
      if (has(ones[i][0])) {
        return ones[i][1];
      }
    }
    return -1;
  }

  _epNumLz(text) {
    const t = String(text).replace(/[٠-٩]/g, function (d) {
      return String(d.charCodeAt(0) - 1632);
    });
    let m = t.match(/الحلقة\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/(?:episode|ep)\s*(\d+)/i);
    if (m) {
      return parseInt(m[1], 10);
    }
    return this._arOrdinal(t);
  }

  _shortName(name) {
    const s = String(name).trim();
    return s.length > 34 ? s.slice(0, 34) + "..." : s;
  }

  // Parse a view-serie1.php page → numbered episode urls (ascending).
  _parseSerieEps(html) {
    const out = [];
    const seen = {};
    const re = /href=["']((?:https?:\/\/[^"']*\/)?video\.php\?vid=([A-Za-z0-9]+))["'][^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const vid = m[2];
      if (seen[vid]) {
        continue;
      }
      seen[vid] = 1;
      let t = this._decode(this._strip(m[3])).replace(/▶/g, " ").replace(/\s+/g, " ").trim();
      out.push({ vid: vid, text: t, n: -1 });
    }
    let mx = 0;
    for (let i = 0; i < out.length; i++) {
      out[i].n = this._epNumLz(out[i].text);
      if (out[i].n > mx) {
        mx = out[i].n;
      }
    }
    for (let i = 0; i < out.length; i++) {
      if (out[i].n < 0 && out[i].text.indexOf("آخر حلقة") >= 0) {
        out[i].n = mx + 1;
        if (out[i].n > mx) {
          mx = out[i].n;
        }
      }
      if (out[i].n < 0) {
        out[i].n = 999999;
      }
    }
    out.sort(function (a, b) {
      return a.n - b.n;
    });
    const urls = [];
    for (let i = 0; i < out.length; i++) {
      urls.push({
        name: out[i].n < 999999 ? "الحلقة " + out[i].n : (out[i].text || "الحلقة"),
        url: this._host() + "/video.php?vid=" + out[i].vid
      });
    }
    return urls;
  }

  _serieTitle(html, fallback) {
    const m = html.match(/<title>([\s\S]*?)<\/title>/i);
    if (m) {
      const t = this._decode(this._strip(m[1])).replace(/\s+/g, " ").trim()
        .replace(/\s*[-–|]\s*فيديو لاروزا\s*$/i, "")
        .replace(/\s*[-–|]\s*لاروزا\s*$/i, "")
        .replace(/\s*[-–|]\s*لاروزا\s*ستاد\s*$/i, "");
      if (t) {
        return t;
      }
    }
    return fallback || "";
  }

  // Meta-refresh redirect (larozaa.casa → larozza.study) or tiny stub page.
  _refreshUrl(html) {
    if (String(html).length > 4000) {
      return "";
    }
    const m = String(html).match(/URL=([^"'>\s]+)/i);
    return m ? m[1] : "";
  }

  // Melody theme: episode list lives in <select id="MSeason1">
  // <option value='video.php?vid=XXXX'> الحلقة N</option>
  _selectEps(html) {
    const out = [];
    const seen = {};
    const re = /<option[^>]+value=["'](?:https?:\/\/[^"']*\/)?video\.php\?vid=([A-Za-z0-9]+)["'][^>]*>([^<]*)<\/option>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const vid = m[1];
      if (seen[vid]) {
        continue;
      }
      seen[vid] = 1;
      const label = this._decode(m[2]).replace(/\s+/g, " ").trim();
      if (label.indexOf("قائمه") >= 0 || label.indexOf("قائمة") >= 0 || label.indexOf("select") >= 0) {
        continue;
      }
      out.push({ vid: vid, text: label, n: -1 });
    }
    if (out.length === 0) {
      return [];
    }
    let mx = 0;
    for (let i = 0; i < out.length; i++) {
      out[i].n = this._epNumLz(out[i].text);
      if (out[i].n > mx) {
        mx = out[i].n;
      }
    }
    for (let i = 0; i < out.length; i++) {
      if (out[i].n < 0 && /آخر|الأخيرة/.test(out[i].text)) {
        out[i].n = mx + 1;
      }
      if (out[i].n < 0) {
        out[i].n = 999999;
      }
    }
    out.sort(function (a, b) {
      return a.n - b.n;
    });
    const urls = [];
    for (let i = 0; i < out.length; i++) {
      urls.push({
        name: out[i].n < 999999 ? "الحلقة " + out[i].n : (out[i].text || "الحلقة"),
        url: this._host() + "/video.php?vid=" + out[i].vid
      });
    }
    return urls;
  }

  async detail(url) {
    let res = await this._safe(() => this._get(url));
    if (!res) {
      throw new Error("تعذّر فتح صفحة العمل — أعد المحاولة بعد دقيقة");
    }
    let html = this._html(res);
    let finalUrl = url;
    // Domain moved (larozaa.casa → larozza.study): follow meta-refresh stubs
    const rf = this._refreshUrl(html);
    if (rf) {
      const next = this._abs(rf);
      const res2 = await this._safe(() => this._get(next));
      if (res2) {
        html = this._html(res2);
        finalUrl = next;
      }
    }
    const title = this._meta(html, "og:title") || "";
    const cover = this._meta(html, "og:image") || "";
    const desc = this._meta(html, "og:description") || this._meta(html, "description") || "";

    // 1) قائمة الحلقات في <select> (الموضوع الأساسي الآن)
    const selUrls = this._selectEps(html);
    if (selUrls.length > 0) {
      let st = this._serieTitle(html, title);
      if (selUrls.length > 1) {
        st = st
          .replace(/\s*الحلقة\s*\d+.*$/i, "")
          .replace(/\s+/g, " ")
          .trim();
      }
      return {
        title: st || title,
        cover: cover,
        desc: desc,
        episodes: [{ title: "الحلقات", urls: selUrls }]
      };
    }

    // 2) صفحة مسلسل: view-serie1.php?ser= → قائمة حلقات مرقمة
    if (finalUrl.indexOf("view-serie1.php") >= 0) {
      const urls = this._parseSerieEps(html);
      const groups = [];
      if (urls.length > 0) {
        groups.push({ title: "الحلقات", urls: urls });
      }
      return { title: this._serieTitle(html, title), cover: cover, desc: desc, episodes: groups };
    }

    // 3) اتبع رابط المسلسل إن وُجد
    const serM = html.match(/href=["']((?:https:\/\/[^"']*\/)?view-serie1\.php\?ser=[A-Za-z0-9]+)["']/);
    if (serM) {
      const sres = await this._safe(() => this._get(this._abs(serM[1])));
      if (sres) {
        const sh = this._html(sres);
        const urls = this._selectEps(sh).length > 0 ? this._selectEps(sh) : this._parseSerieEps(sh);
        if (urls.length > 1) {
          return {
            title: this._serieTitle(sh, title),
            cover: cover,
            desc: desc,
            episodes: [{ title: "الحلقات", urls: urls }]
          };
        }
      }
    }

    // 4) فيلم أو حلقة مفردة بلا مسلسل
    return {
      title: title,
      cover: cover,
      desc: desc,
      episodes: [
        {
          title: title || "مشاهدة",
          urls: [{ name: "مشاهدة", url: finalUrl }]
        }
      ]
    };
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  _toBase(n, b) {
    const digs = "0123456789abcdefghijklmnopqrstuvwxyz";
    if (n === 0) {
      return "0";
    }
    let s = "";
    let x = n;
    while (x > 0) {
      s = digs.charAt(x % b) + s;
      x = Math.floor(x / b);
    }
    return s;
  }

  // فك بكرة Dean Edwards — نفس أسلوب shaheid4u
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
        p2 = p2.split(new RegExp("\\b" + this._toBase(c, radix) + "\\b")).join(val);
      }
    }
    return p2;
  }

  _unpackFromHtml(html) {
    const i = html.indexOf("eval(function(p,a,c,k,e,d)");
    if (i < 0) {
      return "";
    }
    const j = html.indexOf("</script>", i);
    return this._unpack(html.slice(i, j < 0 ? html.length : j));
  }

  _firstIframe(html) {
    const m = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    return m ? m[1] : "";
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
    // 1) صفحة الفيديو → iframe embed.php (اتبع meta-refresh إن وُجد)
    let w = await this._safe(() => this._get(url));
    if (!w) {
      throw new Error("تعذّر فتح صفحة التشغيل — أعد المحاولة بعد دقيقة");
    }
    let wh = this._html(w);
    const rf = this._refreshUrl(wh);
    if (rf) {
      const res2 = await this._safe(() => this._get(this._abs(rf)));
      if (res2) {
        wh = this._html(res2);
      }
    }
    let emb = this._firstIframe(wh);
    if (!emb) {
      // قد يكون الرابط هو embed.php مباشرة
      const alt = url.replace(/video\.php/, "embed.php");
      emb = alt;
    }
    emb = this._abs(emb);

    // 2) embed.php → iframe المضيف الخارجي (يحتاج Referer من لاروزا)
    const e = await this._safe(() => this._get(emb, { Referer: this._host() + "/" }));
    if (!e) {
      throw new Error("تعذّر فتح صفحة التضمين");
    }
    const eh = this._html(e);
    let ext = this._firstIframe(eh);
    if (!ext) {
      throw new Error("لم يُعثر على مشغّل الفيديو");
    }
    ext = this._abs(ext);
    const embOrigin = this._origin(ext);

    // 3) صفحة المضيف الخارجي (Referer من المضيف نفسه لتجاوز حماية CDN)
    const x = await this._safe(() => this._get(ext, { Referer: embOrigin + "/" }));
    if (!x) {
      throw new Error("تعذّر فتح صفحة المضيف");
    }
    const xh = this._html(x);

    const direct = xh.match(/https?:\/\/[^"'\s<>]+(?:\.m3u8|\.mp4)[^"'\s<>]*/i);
    if (direct) {
      const u = direct[0];
      const isHls = u.indexOf(".m3u8") >= 0;
      const hlsOk = { Referer: embOrigin + "/", "User-Agent": this._ua() };
      if (await this._streamOk(u, hlsOk)) {
        return {
          type: isHls ? "hls" : "mp4",
          url: u,
          headers: hlsOk
        };
      }
    }

    const un = this._unpackFromHtml(xh);
    if (un) {
      const fm = un.match(/file\s*:\s*"([^"]+)"/);
      if (fm && fm[1].indexOf("http") === 0) {
        const u = fm[1];
        const isHls = u.indexOf(".m3u8") >= 0;
        const hlsOk = { Referer: embOrigin + "/", "User-Agent": this._ua() };
        if (await this._streamOk(u, hlsOk)) {
          return {
            type: isHls ? "hls" : "mp4",
            url: u,
            headers: hlsOk
          };
        }
      }
    }
    throw new Error("تعذّر استخراج رابط فيديو يعمل — أعد المحاولة بعد دقيقة");
  }
}
