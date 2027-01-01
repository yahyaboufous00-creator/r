// ==JiruHubExtension==
// @name         DramaCafe AR
// @version      v1.2.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://ddramacafe-tv.onl/templates/Drama/img/favicon-32x32.png
// @package      ddramacafe-tv.casa
// @type         bangumi
// @webSite      https://ddramacafe-tv.onl
// @description  أفلام ومسلسلات وحلقات من دراما كافيه: جديد الأفلام، بحث، قوائم كل المواسم مدمجة (ترتيب موسم-حلقة لاستمرار التشغيل)، وتشغيل HLS عبر 1vid.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    // Domain moved: ddramacafe-tv.casa → ddramacafe-tv.onl (301)
    return "https://dramacafe-tv0.monster";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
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
    // The site rejects requests without a browser UA + Referer (nginx 403).
    if (!h["User-Agent"]) {
      h["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    }
    if (!h["Accept"]) {
      h["Accept"] = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    }
    if (!h["Accept-Language"]) {
      h["Accept-Language"] = "ar,en;q=0.9";
    }
    if (!h["Referer"]) {
      h["Referer"] = this._host() + "/";
    }
    // nginx on this host only serves page requests that look like a browser
    // navigation: without Sec-Fetch-Mode/Dest it answers 403.
    if (!h["Sec-Fetch-Mode"]) {
      h["Sec-Fetch-Mode"] = "navigate";
    }
    if (!h["Sec-Fetch-Dest"]) {
      h["Sec-Fetch-Dest"] = "document";
    }
    if (!h["Sec-Fetch-Site"]) {
      h["Sec-Fetch-Site"] = "same-origin";
    }
    if (!h["Sec-Fetch-User"]) {
      h["Sec-Fetch-User"] = "?1";
    }
    if (!h["Upgrade-Insecure-Requests"]) {
      h["Upgrade-Insecure-Requests"] = "1";
    }
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = urlOrPath;
      return this.request("", { headers: h });
    }
    return this.request(urlOrPath, { headers: h });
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

  _strip(s) {
    return String(s).replace(/<[^>]+>/g, "").trim();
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

  // Card: <a href=".../watch.php?vid=HEX" title="..."> + thumb data-echo or uploads/thumbs/{vid}-1.jpg
  _cards(html) {
    const out = [];
    const seen = {};
    const re = /href=["'](https?:\/\/[^"']*\/watch\.php\?vid=([A-Za-z0-9]+))["'][^>]*title=["']([^"']*)["']/g;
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
      out.push({
        url: this._host() + "/watch.php?vid=" + vid,
        cover: this._host() + "/uploads/thumbs/" + vid + "-1.jpg",
        title: title,
        update: epM ? "الحلقة " + epM[1] : ""
      });
    }
    // fallback: thumb before link (data-echo pattern)
    if (out.length === 0) {
      const re2 = /data-echo=["']([^"']*\/uploads\/thumbs\/([A-Za-z0-9]+)-1\.jpg)["']/g;
      while ((m = re2.exec(html)) !== null) {
        const vid = m[2];
        if (seen[vid]) {
          continue;
        }
        seen[vid] = 1;
        out.push({
          url: this._host() + "/watch.php?vid=" + vid,
          cover: this._host() + "/uploads/thumbs/" + vid + "-1.jpg",
          title: vid
        });
      }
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

  // Category catalog pages (paginated by &page=N) - the whole library.
  _catsFor(sel) {
    if (sel === "movie") {
      return ["aflam-dramacafe2", "aflam-agnaby", "aflam-araby2"];
    }
    if (sel === "anime") {
      return ["anime-arabic"];
    }
    if (sel === "series") {
      return ["dramacafe-series"];
    }
    return ["dramacafe-series", "aflam-dramacafe2", "anime-arabic"];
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
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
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
  // NOTE: detail() uses _cards directly (not this) so sibling grouping keeps working.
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

  // رقم الحلقة من العنوان: أرقام أولًا ثم كلمات ترتيبية (الاولي=1 … الثلاثون=30)
  _epNumDd(title) {
    const t = String(title).replace(/[٠-٩]/g, function (d) {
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

  // اسم المسلسل الأساسي من عنوان حلقة: "انمي Naruto … الحلقة 255 مترجمة"
  // → { head, query, lat[], ar[] }
  _seriesBase(title) {
    let t = String(title);
    t = t.replace(/^(انمي|مسلسل|فيلم|برنامج|مسرحية|مسرحيه)\s+/, "");
    const cut = t.search(/الحلقة|الحلقه|حلقة/);
    const head = (cut >= 0 ? t.slice(0, cut) : t).replace(/\s+/g, " ").trim();
    const lat = (head.match(/[A-Za-z]{3,}/g) || []).slice(0, 3);
    const stop = {
      مسلسل: 1, انمي: 1, فيلم: 1, مترجم: 1, مترجمه: 1, مترجمة: 1,
      مدبلج: 1, مدبلجه: 1, مدبلجة: 1, كامل: 1, كامله: 1, كاملة: 1,
      الموسم: 1, موسم: 1, الاول: 1, الاولي: 1, الثاني: 1, حلقات: 1
    };
    const ar = head
      .replace(/[A-Za-z0-9]/g, " ")
      .split(/\s+/)
      .filter(function (w) {
        return w.length >= 2 && !stop[w];
      })
      .slice(0, 3);
    const query = lat.length > 0 ? lat.join(" ") : ar.join(" ");
    return { head: head, query: query, lat: lat, ar: ar };
  }

  _matchBase(base, title) {
    const tl = String(title).toLowerCase();
    for (let i = 0; i < base.lat.length; i++) {
      if (tl.indexOf(base.lat[i].toLowerCase()) < 0) {
        return false;
      }
    }
    for (let j = 0; j < base.ar.length; j++) {
      if (String(title).indexOf(base.ar[j]) < 0) {
        return false;
      }
    }
    return true;
  }

  // رقم الموسم من العنوان: "الموسم 2" / "الموسم الثاني" / "Season 2" (‎-1 إن غير معروف)
  // مهم: لا نستخدم _arOrdinal على العنوان كاملًا — "الحلقة 24 الرابعة والعشرون"
  // كانت تُقرأ موسمًا24! نأخذ.Ordinal فقط إذا كان ملاصقًا لكلمة "الموسم".
  _seasonDd(title) {
    const t = String(title)
      .replace(/[٠-٩]/g, function (d) {
        return String(d.charCodeAt(0) - 1632);
      })
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه");
    let m = t.match(/(?:الموسم|موسم)\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/season\s*(\d+)/i);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(
      /(?:الموسم|موسم)\s+(الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الاولي|الثانيه|الثالثه|الرابعه|الخامسه|السادسه|السابعه|الثامنه|التاسعه|العاشره|عاشر|تاسع|ثامن|سابع|سادس|خامس|رابع|ثالث|ثاني|حادي)(?=\s|$|مترجم|مدبلج)/
    );
    if (m) {
      const map = {
        الاول: 1, الاولي: 1, حادي: 1,
        الثاني: 2, الثانيه: 2, ثاني: 2,
        الثالث: 3, الثالثه: 3, ثالث: 3,
        الرابع: 4, الرابعه: 4, رابع: 4,
        الخامس: 5, الخامسه: 5, خامس: 5,
        السادس: 6, السادسه: 6, سادس: 6,
        السابع: 7, السابعه: 7, سابع: 7,
        الثامن: 8, الثامنه: 8, ثامن: 8,
        التاسع: 9, التاسعه: 9, تاسع: 9,
        العاشر: 10, العاشره: 10, عاشر: 10
      };
      const v = map[m[1]];
      if (v) {
        return v;
      }
    }
    return -1;
  }

  // مطابقة صارمة لاسم المسلسل: أول كلمة لاتينية في العنوان = أول كلمة لاتينية
  // في الاسم الأساسي (تستبعد "Dear My Friends" و"My Best Friends Story" عند
  // البحث عن "Friends") + كل كلمات الاسم اللاتينية يجب أن تظهر.
  _matchCore(base, title) {
    const strip = function (s) {
      return String(s)
        .replace(/^(مسلسل|فيلم|انمي|أنمي|برنامج|مسرحية|مسرحيه)\s+/, "")
        .replace(/(?:الموسم|موسم)\s*[^\s]+/g, " ")
        .replace(/(?:الموسم|موسم)\s*(?:الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الاولي|الثانيه|الثالثه|الرابعه|الخامسه|السادسه|السابعه|الثامنه|التاسعه|العاشره)/g, " ")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    };
    const firstLat = function (s) {
      const mm = s.match(/[a-z]{3,}/);
      return mm ? mm[0] : "";
    };
    const th = strip(title);
    const hh = strip(base.head);
    const fh = firstLat(hh);
    const ft = firstLat(th);
    if (!fh || !ft) {
      // عنوان عربي خالص (بلا أي كلمة لاتينية ≥3): طابق بكلمات base.ar
      if (!fh && !ft && base.ar && base.ar.length > 0) {
        const norm = function (s) {
          return String(s)
            .replace(/[أإآ]/g, "ا")
            .replace(/ة/g, "ه")
            .replace(/ى/g, "ي");
        };
        const nt = norm(title);
        for (let j = 0; j < base.ar.length; j++) {
          if (nt.indexOf(norm(base.ar[j])) < 0) {
            return false;
          }
        }
        return true;
      }
      return false;
    }
    const words = hh.match(/[a-z]{3,}/g) || [];
    for (let i = 0; i < words.length; i++) {
      if (th.indexOf(words[i]) < 0) {
        return false;
      }
    }
    return true;
  }

  _single(title, cover, desc, url) {
    return {
      title: title,
      cover: cover,
      desc: desc,
      episodes: [
        {
          title: title || "مشاهدة",
          urls: [{ name: "مشاهدة", url: url }]
        }
      ]
    };
  }

  async detail(url) {
    const res = await this._safe(() => this._get(url));
    if (!res) {
      throw new Error("تعذّر فتح صفحة العمل — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);
    const title = this._meta(html, "og:title") || this._meta(html, "title") || "";
    const cover = this._meta(html, "og:image") || "";
    const desc = this._meta(html, "og:description") || this._meta(html, "description") || "";

    // فيلم (لا رقم حلقة): زر مشاهدة واحد
    const curNum = this._epNumDd(title);
    if (curNum < 0 && title.search(/الحلقة|الحلقه|حلقة/) < 0) {
      return this._single(title, cover, desc, url);
    }

    // حلقة: اجمع كل الأجزاء — بحث متعدد الصفحات + مطابقة صارمة باسم المسلسل،
    // ثم ترتيب (موسم، حلقة) حتى يمر التشغيل من الموسم الأول حتى الأخير بلا انقطاع.
    const base = this._seriesBase(title);
    if (!base.query) {
      return this._single(title, cover, desc, url);
    }
    const curSeason = this._seasonDd(title);
    const seen = {};
    const seenEp = {};
    const items = [];
    const curVid = (String(url).match(/vid=([A-Za-z0-9]+)/) || [])[1] || "";
    if (curVid) {
      seen[curVid] = 1;
      const cs0 = curSeason > 0 ? curSeason : 1;
      if (curNum > 0) {
        seenEp[cs0 + ":" + curNum] = 1;
      }
      items.push({
        name: curNum > 0 ? "الحلقة " + curNum : title,
        url: url,
        _s: cs0,
        _n: curNum > 0 ? curNum : 999999
      });
    }
    for (let page = 1; page <= 8; page++) {
      const pg = page > 1 ? "&page=" + page : "";
      const sres = await this._safe(() =>
        this._get("/search.php?keywords=" + encodeURIComponent(base.query) + pg)
      );
      const cs = sres ? this._cards(this._html(sres)) : [];
      let pageMatch = 0;
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        const vm = String(c.url).match(/vid=([A-Za-z0-9]+)/);
        const vid = vm ? vm[1] : "";
        if (!vid || seen[vid]) {
          continue;
        }
        if (!this._matchCore(base, c.title)) {
          continue;
        }
        const n = this._epNumDd(c.title);
        if (n < 0) {
          continue;
        }
        const s = this._seasonDd(c.title);
        const sEff = s > 0 ? s : (curSeason > 0 ? curSeason : 1);
        seen[vid] = 1;
        // استبعاد النسخ المكررة (مترجم/مدبلج أو رفع مكرر لنفس الحلقة)
        const key = sEff + ":" + n;
        if (seenEp[key]) {
          continue;
        }
        seenEp[key] = 1;
        pageMatch++;
        items.push({
          name: "الحلقة " + n,
          url: c.url,
          _s: sEff,
          _n: n
        });
      }
      if (cs.length === 0 || pageMatch === 0) {
        break;
      }
    }
    if (items.length < 2) {
      return this._single(title, cover, desc, url);
    }
    items.sort(function (a, b) {
      if (a._s !== b._s) {
        return a._s - b._s;
      }
      return a._n - b._n;
    });
    const sSeen = {};
    let sCount = 0;
    for (let i = 0; i < items.length; i++) {
      if (!sSeen[items[i]._s]) {
        sSeen[items[i]._s] = 1;
        sCount++;
      }
    }
    const multi = sCount > 1;
    const clean = [];
    for (let k = 0; k < items.length; k++) {
      const nm = multi ? items[k].name + " (الموسم " + items[k]._s + ")" : items[k].name;
      clean.push({ name: nm, url: items[k].url });
    }
    let outTitle = base.head || title;
    if (multi) {
      outTitle = outTitle
        .replace(/(?:الموسم|موسم)\s*[^\s]+/g, " ")
        .replace(/\s+/g, " ")
        .trim() || outTitle;
    }

    // قائمة واحدة فقط: مجموعات ?srv= الاصطناعية تُنتج روابطًا مختلفة عن
    // التاريخ المحفوظ فتكسر "متابعة من حيث توقفت". watch() يجرّب السيرفرات
    // تلقائيًا.
    const groups = [{ title: "الحلقات", urls: clean }];

    return {
      title: outTitle,
      cover: cover,
      desc: desc,
      episodes: groups
    };
  }

  // Extract server names from play.php HTML
  _serverNames(html) {
    const out = [];
    const re = /data-embed-url="[^"]+"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const n = m[1].trim().toLowerCase().replace(/[^a-z0-9.]/g, "");
      if (n && out.indexOf(n) < 0) {
        out.push(n);
      }
    }
    return out;
  }

  // Extract embed URL for a given server name from play.php
  _embedForServer(html, srvName) {
    const re =
      /data-embed-url="([^"]+)"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/g;
    let m;
    const lower = String(srvName).toLowerCase();
    while ((m = re.exec(html)) !== null) {
      const n = m[2].trim().toLowerCase();
      if (n.indexOf(lower) >= 0 || lower.indexOf(n.replace(/[^a-z0-9.]/g, "")) >= 0) {
        return m[1];
      }
    }
    return "";
  }

  // Resolve a known external embed host directly → {type,url,headers} or null
  async _resolveHost(embUrl) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    const originM = abs.match(/^(https?:\/\/[^\/]+)/);
    const ref = originM ? originM[1] + "/" : this._host() + "/";

    const embRes = await this._safe(() =>
      this._get(abs, { Referer: this._host() + "/" })
    );
    if (!embRes) {
      return null;
    }
    const emb = this._html(embRes);

    // VidHide packer (playmogo / morencius family)
    const un = this._unpackFromHtml(emb);
    if (un) {
      const fm = un.match(/file\s*:\s*["'](https?:[^"']+)["']/);
      if (fm) {
        const u = fm[1];
        const isHls = u.indexOf(".m3u8") >= 0;
        if ((await this._streamOk(u, { Referer: ref }))) {
          return {
            type: isHls ? "hls" : "mp4",
            url: u,
            headers: this._playHeaders(u, ref)
          };
        }
      }
      // VidHide links={hls2:...}
      const lm = un.match(/links=(\{[\s\S]*?\});/);
      if (lm) {
        let obj = null;
        try {
          obj = JSON.parse(lm[1]);
        } catch (e) {
          obj = null;
        }
        if (obj && (obj.hls2 || obj.hls4 || obj.hls3)) {
          const u = obj.hls2 || obj.hls4 || obj.hls3;
          if (await this._streamOk(u, { Referer: ref })) {
            return {
              type: "hls",
              url: u,
              headers: this._playHeaders(u, ref)
            };
          }
        }
      }
    }

    // Direct m3u8/mp4 on page (word-boundary so .mp4upload.com doesn't match)
    const direct = emb.match(
      /https?:\/\/[^"'\s<>]+?\.(?:m3u8|mp4)(?:[?#"'<>\s]|$)/i
    );
    if (direct) {
      const u = direct[0];
      const isHls = u.indexOf(".m3u8") >= 0;
      if ((await this._streamOk(u, { Referer: ref }))) {
        return {
          type: isHls ? "hls" : "mp4",
          url: u,
          headers: this._playHeaders(u, ref)
        };
      }
    }

    // ok.ru → hlsManifestUrl
    if (abs.indexOf("ok.ru") >= 0) {
      const hlsM =
        emb.match(
          /hlsManifestUrl&quot;:&quot;(https?:[^&]+\.m3u8[^&]*)&quot;/
        ) ||
        emb.match(
          /hlsManifestUrl["']?\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/
        );
      if (hlsM) {
        const u = hlsM[1]
          .replace(/&amp;/g, "&")
          .replace(/\\u0026/g, "&")
          .replace(/\\/g, "");
        if (await this._streamOk(u, { Referer: "https://ok.ru/" })) {
          return {
            type: "hls",
            url: u,
            headers: this._playHeaders(u, "https://ok.ru/")
          };
        }
      }
      return {
        type: "hls",
        url: abs,
        headers: this._playHeaders(abs, "https://ok.ru/")
      };
    }

    // mp4upload → player.src
    if (abs.indexOf("mp4upload") >= 0) {
      const fm = emb.match(
        /player\.src\(\{\s*type:\s*"video\/mp4",\s*src:\s*"([^"]+)"/
      );
      if (fm) {
        return {
          type: "mp4",
          url: fm[1],
          headers: this._playHeaders(fm[1], ref)
        };
      }
    }

    // file:"..." configs (vidmoly / uqload / vidspeed style)
    const fileM = emb.match(
      /["']file["']\s*:\s*["'](https?:[^"']+)["']/
    );
    if (fileM) {
      const u = fileM[1];
      const isHls = u.indexOf(".m3u8") >= 0;
      if ((await this._streamOk(u, { Referer: ref }))) {
        return {
          type: isHls ? "hls" : "mp4",
          url: u,
          headers: this._playHeaders(u, ref)
        };
      }
    }

    // nested iframe (vidmoly → often another layer)
    const nested = this._firstIframe(emb);
    if (nested) {
      const nAbs = nested.indexOf("//") === 0 ? "https:" + nested : nested;
      if (nAbs.indexOf("http") === 0 && nAbs !== abs) {
        return await this._safe(() => this._resolveHost(nAbs));
      }
    }

    return null;
  }

  // فك بكرة Dean Edwards (radix 36) — نفس أسلوب shaheid4u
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

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  // cdnz.quest / vsped-store: قاعدة قديمة (UA "node") تغيّرت — الآن UA "node" → 403
  // والـUA الحقيقي → 200. أُرسل UA المتصفح دائمًا مع Referer المضيف.
  _playHeaders(url, ref) {
    return { Referer: ref, "User-Agent": this._ua() };
  }

  _origin(url) {
    const m = String(url).match(/^(https?:\/\/[^\/]+)/);
    return m ? m[1] : "";
  }

  // Verify an HLS master is actually alive (dead files on old episodes spin forever).
  async _streamOk(u, headers) {
    const s = String(u || "");
    if (s.indexOf("http") !== 0) {
      return false;
    }
    const h = Object.assign({ Range: "bytes=0-1023" }, headers || {});
    if (!h["User-Agent"]) {
      h["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    }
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
        const tx = await r.text();
        return String(tx).indexOf("#EXTM3U") >= 0;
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
    const hdrs = headers || this._playHeaders(url, "");
    const r = await this._safe(() => this._get(url, hdrs));
    if (!r) {
      return false;
    }
    return this._html(r).indexOf("#EXTM3U") >= 0;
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

  // Ordered list of embed URLs from play.php (hint server first).
  _serversFromHtml(html, hint) {
    const re = /data-embed-url="([^"]+)"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/g;
    const first = [];
    const rest = [];
    const lower = String(hint || "").toLowerCase();
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = m[1];
      const n = this._decode(m[2]).trim().toLowerCase();
      if (lower && (n.indexOf(lower) >= 0 || lower.indexOf(n.replace(/[^a-z0-9.]/g, "")) >= 0)) {
        first.push(u);
      } else {
        rest.push(u);
      }
    }
    return first.concat(rest);
  }

  async watch(url) {
    const raw = String(url);
    let hint = "";
    const hm = raw.match(/[?&#]srv=([a-z0-9.]+)/i);
    if (hm) {
      hint = hm[1].toLowerCase();
    }
    // Remove ONLY srv param; keep ?vid= and other query params
    let cleanUrl = raw.replace(/[?&]srv=[a-z0-9.]+/i, "");
    if (cleanUrl.charAt(cleanUrl.length - 1) === "?") {
      cleanUrl = cleanUrl.slice(0, -1);
    }
    cleanUrl = cleanUrl.replace(/\?$/, "");

    // Every server the site offers lives on play.php: walk them in order
    // (?srv= hint first) and return the first one that actually streams.
    const vidM = String(cleanUrl).match(/vid=([A-Za-z0-9]+)/);
    const vid0 = vidM ? vidM[1] : "";
    if (vid0) {
      const pRes = await this._safe(() => this._get("/play.php?vid=" + vid0));
      if (pRes) {
        const srvList = this._serversFromHtml(this._html(pRes), hint);
        const seenEmb = {};
        for (let i = 0; i < srvList.length; i++) {
          const eu = srvList[i];
          if (seenEmb[eu]) {
            continue;
          }
          seenEmb[eu] = 1;
          const r = await this._safe(() => this._resolveHost(eu));
          if (r && r.url && (await this._streamOk(r.url, r.headers))) {
            return r;
          }
        }
      }
    }

    // 1) صفحة التشغيل → iframe embed.php
    const w = await this._safe(() => this._get(cleanUrl));
    if (!w) {
      throw new Error("تعذّر فتح صفحة التشغيل — أعد المحاولة بعد دقيقة");
    }
    let emb = this._firstIframe(this._html(w));
    if (!emb) {
      throw new Error("لم يُعثر على مشغّل الفيديو");
    }
    emb = this._abs(emb);

    // 2) embed.php → iframe المضيف الخارجي (1vid.xyz أو غيره)
    //    embed.php only answers when the Referer is the watch page itself.
    const e = await this._safe(() => this._get(emb, { Referer: cleanUrl }));
    if (!e) {
      throw new Error("تعذّر فتح صفحة التضمين");
    }
    let ext = this._firstIframe(this._html(e));
    if (ext) {
      ext = this._abs(ext);
      const extRef = this._origin(ext) + "/";
      const x = await this._safe(() => this._get(ext, { Referer: this._host() + "/" }));
      if (!x) {
        throw new Error("تعذّر فتح صفحة المضيف");
      }
      const xh = this._html(x);
      // مباشر m3u8/mp4
      const direct = xh.match(/https?:\/\/[^"'\s<>]+(?:\.m3u8|\.mp4)[^"'\s<>]*/i);
      if (direct) {
        const u = direct[0];
        const isHls = u.indexOf(".m3u8") >= 0;
        if ((await this._streamOk(u))) {
          return {
            type: isHls ? "hls" : "mp4",
            url: u,
            headers: this._playHeaders(u, extRef)
          };
        }
      }
      // بكرة packer → file:"..."
      const un = this._unpackFromHtml(xh);
      if (un) {
        const fm = un.match(/file\s*:\s*"([^"]+)"/);
        if (fm && fm[1].indexOf("http") === 0) {
          const u = fm[1];
          const isHls = u.indexOf(".m3u8") >= 0;
          if ((await this._streamOk(u))) {
            return {
              type: isHls ? "hls" : "mp4",
              url: u,
              headers: this._playHeaders(u, extRef)
            };
          }
        }
      }
      throw new Error("لم يُعثر على رابط فيديو يعمل — جرّب حلقة أخرى");
    }

    // لا يوجد iframe خارجي — قد يكون التضمين نفسه يحوي packer
    const embRef = this._origin(emb) + "/";
    const eh = this._html(e);
    const direct2 = eh.match(/https?:\/\/[^"'\s<>]+(?:\.m3u8|\.mp4)[^"'\s<>]*/i);
    if (direct2) {
      const u = direct2[0];
      const isHls = u.indexOf(".m3u8") >= 0;
      if ((await this._streamOk(u))) {
        return {
          type: isHls ? "hls" : "mp4",
          url: u,
          headers: this._playHeaders(u, embRef)
        };
      }
    }
    const un2 = this._unpackFromHtml(eh);
    if (un2) {
      const fm2 = un2.match(/file\s*:\s*"([^"]+)"/);
      if (fm2 && fm2[1].indexOf("http") === 0) {
        const u2 = fm2[1];
        const isHls2 = u2.indexOf(".m3u8") >= 0;
        if ((await this._streamOk(u2))) {
          return {
            type: isHls2 ? "hls" : "mp4",
            url: u2,
            headers: this._playHeaders(u2, embRef)
          };
        }
      }
    }
    throw new Error("تعذّر استخراج رابط فيديو يعمل — أعد المحاولة بعد دقيقة");
  }
}
