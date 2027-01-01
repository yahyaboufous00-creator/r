// ==JiruHubExtension==
// @name         Egibest AR
// @version      v1.4.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://egybesttv.net/favicon.ico
// @package      egibest.cyou
// @type         bangumi
// @webSite      https://egybesttv.net
// @description  أفلام ومسلسلات وحلقات من إيجي بست: جديد الأفلام والمسلسلات، بحث، قوائم حلقات، وتشغيل HLS/MP4 عبر vidmoly وuqload و1vid وvidspeed مع تبديل السيرفر تلقائيًا.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    // egibest.cyou → egibest.life → egybesttv.net (current canonical host;
    // all card/episode hrefs on the site point there now).
    return "https://egybesttv.net";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  // Percent-encode non-ASCII (Arabic slugs) so Dio never chokes.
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
      if (c < 128) {
        out += "%" + c.toString(16).toUpperCase();
      } else if (c < 2048) {
        const b1 = 192 | (c >> 6);
        const b2 = 128 | (c & 63);
        out += "%" + b1.toString(16).toUpperCase() + "%" + b2.toString(16).toUpperCase();
      } else if (c < 65536) {
        const b1 = 224 | (c >> 12);
        const b2 = 128 | ((c >> 6) & 63);
        const b3 = 128 | (c & 63);
        out += "%" + b1.toString(16).toUpperCase() + "%" + b2.toString(16).toUpperCase() + "%" + b3.toString(16).toUpperCase();
      } else {
        const b1 = 240 | (c >> 18);
        const b2 = 128 | ((c >> 12) & 63);
        const b3 = 128 | ((c >> 6) & 63);
        const b4 = 128 | (c & 63);
        out += "%" + b1.toString(16).toUpperCase() + "%" + b2.toString(16).toUpperCase() + "%" + b3.toString(16).toUpperCase() + "%" + b4.toString(16).toUpperCase();
      }
    }
    return out;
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
      h["User-Agent"] = this._ua();
    }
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
      '<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + prop + '["\'][^>]*>',
      "i"
    );
    m = html.match(re);
    return m ? this._decode(m[1]) : "";
  }

  async _aliveHls(url, headers) {
    const r = await this._safe(() => this._get(url, headers));
    if (!r) {
      return false;
    }
    return this._html(r).indexOf("#EXTM3U") >= 0;
  }

  // Dean-Edwards packer used by uqload / 1vid / vidspeed embeds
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

  // Cards: <a class="postBlock..." href="URL" title="TITLE"> + img data-img
  _cards(html) {
    const out = [];
    const seen = {};
    const re = /<a[^>]+class="[^"]*postBlock(?:Col)?[^"]*"[^>]+href="([^"]+)"[^>]+title="([^"]+)"/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const url = m[1];
      if (seen[url]) {
        continue;
      }
      seen[url] = 1;
      const title = this._decode(m[2]).replace(/\s+/g, " ").trim();
      if (!title) {
        continue;
      }
      // cover: data-img near this anchor
      let cover = "";
      const idx = re.lastIndex;
      const near = html.slice(idx, idx + 800);
      const im = near.match(/data-img="([^"]+)"/) || near.match(/<img[^>]+src="([^"]+)"/);
      if (im) {
        cover = this._decode(im[1]);
      }
      out.push({ url: url, cover: cover, title: title });
    }
    return out;
  }

  _epNum(s) {
    const m = String(s).match(/الحلقة[-\s]*(\d+)/);
    return m ? parseInt(m[1], 10) : -1;
  }

  // رقم ترتيبي عربي → رقم (حتى العشرين)
  _arNumEg(word) {
    const w = String(word)
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه");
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
      العاشر: 10, العاشره: 10, عاشر: 10,
      "الحادي عشر": 11, "الثاني عشر": 12, "الثالث عشر": 13,
      "الرابع عشر": 14, "الخامس عشر": 15, "السادس عشر": 16,
      "السابع عشر": 17, "الثامن عشر": 18, "التاسع عشر": 19,
      العشرين: 20, العشرون: 20
    };
    if (map[w]) {
      return map[w];
    }
    return -1;
  }

  // رقم الموسم من "الموسم الثاني" / "الموسم 2" (‎-1 إن غير معروف)
  _seasonEg(text) {
    const t = String(text || "")
      .replace(/[٠-٩]/g, function (d) {
        return String(d.charCodeAt(0) - 1632);
      })
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه");
    let m = t.match(/(?:الموسم|موسم)[\s\-]+(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/season[\s\-]+(\d+)/i);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(
      /(?:الموسم|موسم)[\s\-]+(الحادي[\s\-]?عشر|الثاني[\s\-]?عشر|الثالث[\s\-]?عشر|الرابع[\s\-]?عشر|الخامس[\s\-]?عشر|السادس[\s\-]?عشر|السابع[\s\-]?عشر|الثامن[\s\-]?عشر|التاسع[\s\-]?عشر|العاشره|العاشر|الاوله|الاول|الثانيه|الثاني|الثالثه|الثالث|الرابعه|الرابع|الخامسه|الخامس|السادسه|السادس|السابعه|السابع|الثامنه|الثامن|التاسعه|التاسع|عشرون|عشرين|عاشر|تاسع|ثامن|سابع|سادس|خامس|رابع|ثالث|ثاني|حادي)(?=$|[\s,\-|./]|مترجم|مدبلج|الحلقة)/
    );
    if (m) {
      const n = this._arNumEg(String(m[1]).replace(/-/g, " "));
      if (n > 0) {
        return n;
      }
    }
    return -1;
  }

  // إزالة عبارة الموسم من العنوان
  _stripSeasonEg(title) {
    return String(title || "")
      .replace(/(?:الموسم|موسم)[\s\-]+(?:\d+|الحادي[\s\-]?عشر|الثاني[\s\-]?عشر|الثالث[\s\-]?عشر|الرابع[\s\-]?عشر|الخامس[\s\-]?عشر|السادس[\s\-]?عشر|السابع[\s\-]?عشر|الثامن[\s\-]?عشر|التاسع[\s\-]?عشر|العاشره|العاشر|الاوله|الاول|الثانيه|الثاني|الثالثه|الثالث|الرابعه|الرابع|الخامسه|الخامس|السادسه|السادس|السابعه|السابع|الثامنه|الثامن|التاسعه|التاسع|عشرون|عشرين|عاشر|تاسع|ثامن|سابع|سادس|خامس|رابع|ثالث|ثاني|حادي)(?=$|[\s,\-|./]|مترجم|مدبلج|الحلقة)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // نواة الاسم للمقارنة: أول كلمة لاتينية + كل الكلمات اللاتينية، أو تضمين عربي
  // ملاحظة: نزيل النطاق (https://host) إن وُجد، والنقطتين ":" بدون مسافة ("Re:Zero" → "rezero")، ونحوّل "- _ ." إلى مسافة
  _coreOfEg(title) {
    const s = this._stripSeasonEg(title)
      .replace(/^https?:\/\/[^\/\s]+/g, "")
      .replace(/^(مسلسل|فيلم|برنامج|أنمي|انمي)\s+/i, "")
      .toLowerCase()
      .replace(/:/g, "")
      .replace(/[-_.]/g, " ")
      .replace(/[^a-z0-9\s؀-ۿ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return s;
  }

  _firstLatEg(s) {
    const m = String(s).match(/[a-z]{3,}/);
    return m ? m[0] : "";
  }

  _matchCoreEg(core, title) {
    const cc = this._coreOfEg(core);
    const tt = this._coreOfEg(title);
    if (!cc || !tt) {
      return false;
    }
    const fc = this._firstLatEg(cc);
    const ft = this._firstLatEg(tt);
    if (fc) {
      if (!ft || fc !== ft) {
        return false;
      }
      const words = cc.match(/[a-z]{3,}/g) || [];
      for (let i = 0; i < words.length; i++) {
        if (tt.indexOf(words[i]) < 0) {
          return false;
        }
      }
      return true;
    }
    return tt.indexOf(cc) >= 0;
  }

  // حلقات صفحة موسم (روابط /الموسم-...-الحلقة-.../) — تُرجع مع رقم الموسم والحلقة
  // coreFilter: نواة اسم العمل لاستبعاد روابط الأنواع الأخرى (cross-promo في الشريط الجانبي)
  _episodesFromPage(html, fallbackSeason, coreFilter) {
    const out = [];
    const seen = {};
    const linkRe = /<a[^>]+href="(https?:\/\/[^\/"]+\/[^"]+)"/g;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
      let dec = m[1];
      try {
        dec = decodeURIComponent(m[1]);
      } catch (e) {
        dec = m[1];
      }
      // رابط حلقة: يكفي "الحلقة" (بعض المسلسلات بلا "الموسم" في الرابط) — الفلترة بالنواة تمنع أعمال أخرى
      if (dec.indexOf("الحلقة") < 0) {
        continue;
      }
      // استبعاد أعمال أخرى إن وُجدت نواة مطابقة
      if (coreFilter && !this._matchCoreEg(coreFilter, dec)) {
        continue;
      }
      if (seen[dec]) {
        continue;
      }
      seen[dec] = 1;
      const n = this._epNum(dec);
      if (n < 0) {
        continue;
      }
      const s = this._seasonEg(dec) > 0 ? this._seasonEg(dec) : fallbackSeason;
      out.push({ url: dec, _s: s > 0 ? s : 1, _n: n });
    }
    return out;
  }

  // Filter dialog: الكل / انمي فقط / مسلسلات فقط / أفلام فقط.
  async createFilter(filter) {
    return {
      type: {
        title: "التصنيف",
        max: 1,
        min: 0,
        default: "",
        options: {
          "": "الكل",
          anime: "انمي فقط",
          series: "مسلسلات فقط",
          movie: "أفلام فقط"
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
    if (/فيلم|فلم/.test(t)) {
      return "movie";
    }
    if (/انمي|انمى/.test(t)) {
      return "anime";
    }
    // "مسلسل X ..." and "برنامج X ..." (and bare episode pages) are series.
    return "series";
  }

  _filterByType(out, sel) {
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

  // Category pages: /movies/, /series/, /category/anime/ (WP-style /page/N/).
  async _categoryList(kind, p) {
    const base = kind === "movie" ? "/movies/" : kind === "anime" ? "/category/anime/" : "/series/";
    const path = p && p > 1 ? base + "page/" + p + "/" : base;
    const res = await this._safe(() => this._get(path));
    if (!res) {
      return [];
    }
    return this._cards(this._html(res));
  }

  async latest(page) {
    const p = page && page > 1 ? page : 1;
    // صفحات لاحقة: كتالوج المسلسلات والأفلام بنمط المسار /page/N/
    // (?page=N متجاهل من الموقع — تم التحقق حتى series/page/84 و movies/page/17)
    if (p > 1) {
      const a = this._html(await this._safe(() => this._get("/series/page/" + p + "/")) || "");
      const items = this._cards(a);
      const b = this._html(await this._safe(() => this._get("/movies/page/" + p + "/")) || "");
      return items.concat(this._cards(b));
    }
    const res = await this._safe(() => this._get("/"));
    if (!res) {
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    const cards = this._cards(this._html(res));
    if (cards.length === 0) {
      throw new Error("لا توجد نتائج جديدة");
    }
    return cards;
  }

  async search(kw, page, filter) {
    const sel = this._filterSel(filter);
    const p = page && page > 0 ? page : 1;
    if (!kw) {
      // Browse by category without a keyword.
      if (sel) {
        const out = await this._categoryList(sel, p);
        if (out.length === 0 && p > 1) {
          return [];
        }
        return out;
      }
      return this.latest(p);
    }
    const pg = p > 1 ? "&page=" + p : "";
    const res = await this._safe(() => this._get("/?s=" + encodeURIComponent(kw) + pg));
    if (!res) {
      throw new Error("تعذّر البحث — أعد المحاولة بعد دقيقة");
    }
    return this._filterByType(this._cards(this._html(res)), sel);
  }

  async detail(url) {
    const pageUrl = this._abs(url);
    const res = await this._safe(() => this._get(pageUrl));
    if (!res) {
      throw new Error("تعذّر فتح صفحة العمل — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);
    const title = this._meta(html, "og:title") || this._decode(((html.match(/<title>([^<]*)<\/title>/) || [])[1] || "")).replace(/\s+/g, " ").trim();
    const cover = this._meta(html, "og:image");
    const desc = this._meta(html, "og:description") || this._meta(html, "description");

    const hasServers = html.indexOf("watch-servers-list") >= 0;
    const isMovie = title.indexOf("فيلم") >= 0;

    // رقم الموسم الحالي من العنوان أو الرابط (يشمل الصيغة "بيت بابا 2 الحلقة..")
    let curSeason = this._seasonEg(title + " " + decodeURIComponent(pageUrl));
    if (curSeason < 1) {
      const dm = title.match(/(\d+)\s+الحلقة/);
      if (dm) {
        curSeason = parseInt(dm[1], 10);
      }
    }
    // نواة اسم العمل لاستبعاد روابط الأنواع الأخرى من الصفحة
    const seriesCore = this._stripSeasonEg(title.replace(/الحلقة\s*\d+.*$/, "")) || title;

    // اجمع حلقات الموسم الحالي من الصفحة (روابط /الموسم-...-الحلقة-.../)
    const items = [];
    const seenEp = {};
    const curEps = this._episodesFromPage(html, curSeason > 0 ? curSeason : 1, seriesCore);
    for (let i = 0; i < curEps.length; i++) {
      const e = curEps[i];
      const key = e._s + ":" + e._n;
      if (seenEp[key]) {
        continue;
      }
      seenEp[key] = 1;
      items.push(e);
    }

    // دمج باقي المواسم عبر البحث — حتى لو كانت الصفحة بلا رقم موسم صريح
    if (!isMovie) {
      const core = seriesCore;
      const seenSeries = {};
      let selfBase = "";
      try {
        selfBase = decodeURIComponent(pageUrl).replace(/^https?:\/\/[^\/]+/, "").replace(/-الحلقة-\d+.*$/, "");
      } catch (e2) {
        selfBase = "";
      }
      if (selfBase) {
        seenSeries[selfBase] = 1;
      }
      // بحث بعدة صفحات عن مواسم أخرى لنفس العمل
      for (let page = 1; page <= 6; page++) {
        const q = encodeURIComponent(core);
        const sres = await this._safe(() =>
          this._get("/?s=" + q + (page > 1 ? "&paged=" + page : ""))
        );
        const cards = sres ? this._cards(this._html(sres)) : [];
        let newFound = 0;
        for (let c = 0; c < cards.length; c++) {
          const card = cards[c];
          let dec = card.url;
          try {
            dec = decodeURIComponent(card.url);
          } catch (e) {
            dec = card.url;
          }
          if (dec.indexOf("الحلقة") < 0) {
            continue;
          }
          // طابق بالاسم الكامل أو بنواة بلا رقم الجزء ("بيت بابا 2" ← "بيت بابا")
          const coreBase = this._stripSeasonEg(core).replace(/\s*\d+\s*$/, "").trim();
          if (!this._matchCoreEg(core, dec) && !this._matchCoreEg(coreBase, dec)) {
            continue;
          }
          let s = this._seasonEg(dec);
          if (s < 1) {
            const sm = dec.match(/-(\d+)-الحلقة/);
            s = sm ? parseInt(sm[1], 10) : 1;
          }
          const b = dec.replace(/^https?:\/\/[^\/]+/, "").replace(/-الحلقة-\d+.*$/, "");
          if (seenSeries[b]) {
            continue;
          }
          seenSeries[b] = 1;
          newFound++;
          // افتح صفحة هذه الحلقة واجمع كل حلقات موسمها
          const sh = await this._safe(() => this._get(dec));
          if (!sh) {
            continue;
          }
          const eps = this._episodesFromPage(this._html(sh), s, coreBase);
          for (let e = 0; e < eps.length; e++) {
            const ep = eps[e];
            const key = ep._s + ":" + ep._n;
            if (seenEp[key]) {
              continue;
            }
            seenEp[key] = 1;
            items.push(ep);
          }
          if (items.length > 500) {
            break;
          }
        }
        if (items.length > 500 || (page >= 2 && newFound === 0)) {
          break;
        }
      }
    }

    items.sort(function (a, b) {
      if (a._s !== b._s) {
        return a._s - b._s;
      }
      return a._n - b._n;
    });

    // تعدد المواسم؟
    const sSeen = {};
    let sCount = 0;
    for (let i = 0; i < items.length; i++) {
      if (!sSeen[items[i]._s]) {
        sSeen[items[i]._s] = 1;
        sCount++;
      }
    }
    const multi = sCount > 1;

    // عنوان العرض: بلا "الحلقة N" (وشيل "الموسم" عند التعدد)
    let displayTitle = title;
    if (!isMovie) {
      displayTitle = title.replace(/الحلقة\s*\d+.*$/, "").replace(/\s+/g, " ").trim() || title;
      if (multi) {
        displayTitle = this._stripSeasonEg(displayTitle).replace(/\s*\d+\s*$/, "").trim() || displayTitle;
      }
    }

    const groups = [];
    if (isMovie) {
      const path = pageUrl.replace(/^https?:\/\/[^\/]+/, "");
      groups.push({
        title: "الفيلم",
        urls: [{ name: "مشاهدة الفيلم", url: this._enc(path) }]
      });
    } else if (items.length >= 1) {
      const clean = [];
      for (let q = 0; q < items.length; q++) {
        const nm = multi
          ? "الحلقة " + items[q]._n + " (الموسم " + items[q]._s + ")"
          : "الحلقة " + items[q]._n;
        clean.push({ name: nm, url: this._enc(items[q].url.replace(/^https?:\/\/[^\/]+/, "")) });
      }
      groups.push({ title: multi ? "كل المواسم" : "الحلقات", urls: clean });
    } else if (hasServers) {
      const path = pageUrl.replace(/^https?:\/\/[^\/]+/, "");
      groups.push({
        title: "الحلقة",
        urls: [{ name: "مشاهدة الحلقة", url: this._enc(path) }]
      });
    }

    if (groups.length === 0) {
      const path = pageUrl.replace(/^https?:\/\/[^\/]+/, "");
      groups.push({
        title: "الحلقة",
        urls: [{ name: "مشاهدة", url: this._enc(path) }]
      });
    }

    return { title: displayTitle, cover: cover, desc: desc, episodes: groups };
  }

  // Resolve one embed URL → {type,url,headers} or null
  async _resolveHost(embUrl) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    const originM = abs.match(/^(https?:\/\/[^\/]+)/);
    const ref = originM ? originM[1] + "/" : this._host() + "/";

    const embRes = await this._safe(() => this._get(abs, { Referer: this._host() + "/" }));
    if (!embRes) {
      return null;
    }
    const emb = this._html(embRes);

    // 1) Direct m3u8 on the embed page (vidmoly)
    const direct = emb.match(/(https?:[^"'\\\s]+\.m3u8[^"'\\\s]*)/);
    if (direct) {
      const u = direct[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
      const ph = this._playHeaders(u, ref);
      if (await this._aliveHls(u, ph)) {
        return { type: "hls", url: u, headers: ph };
      }
    }

    // 2) Dean-Edwards packer (uqload / 1vid / vidspeed) → jwplayer sources file
    const pi = emb.indexOf("eval(function(p,a,c,k,e,d)");
    if (pi >= 0) {
      const j = emb.indexOf("</script>", pi);
      const packed = emb.slice(pi, j < 0 ? emb.length : j);
      const un = this._unpack(packed);
      if (un) {
        const fm = un.match(/file\s*:\s*["'](https?:[^"']+)["']/);
        if (fm) {
          const u = fm[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
          const ph = this._playHeaders(u, ref);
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

    // 3) Plain mp4 on page
    const mp4 = emb.match(/(https?:[^"'\\\s]+\.mp4[^"'\\\s]*)/);
    if (mp4) {
      const u = mp4[1].replace(/\\\//g, "/");
      return { type: "mp4", url: u, headers: this._playHeaders(u, ref) };
    }

    return null;
  }

  async watch(url) {
    const pageUrl = this._abs(String(url).split(/[?#]/)[0]);
    const res = await this._safe(() => this._get(pageUrl));
    if (!res) {
      throw new Error("تعذّر فتح صفحة التشغيل — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);

    // Server list: onclick="loadIframe(this, 'https://egibest.cyou/watch/?url=BASE64');"
    const servers = [];
    const seen = {};
    const re = /onclick="loadIframe\(this,\s*'([^']+)'\)[^"]*"[^>]*>[\s\S]*?fa-play"><\/i>\s*([^<]+)/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const encParam = (m[1].match(/[?&]url=([^&"']+)/) || [])[1];
      if (!encParam || seen[encParam]) {
        continue;
      }
      seen[encParam] = 1;
      const name = m[2].trim().toLowerCase();
      servers.push({ enc: encParam, host: name });
    }

    if (servers.length === 0) {
      // fallback: JSON-LD embedUrl
      const ld = html.match(/"embedUrl"\s*:\s*"([^"]+)"/);
      if (ld) {
        const r = await this._resolveHost(ld[1].replace(/\\\//g, "/"));
        if (r) {
          return r;
        }
      }
      throw new Error("لا توجد سيرفرات لهذه الحلقة");
    }

    // Prefer working hosts: vidmoly, uqload, 1vid, vidspeed first
    const pref = ["vidmoly", "uqload", "1vid", "vidspeed"];
    servers.sort(function (a, b) {
      const ia = pref.indexOf(a.host);
      const ib = pref.indexOf(b.host);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    const tried = {};
    const limit = servers.length > 8 ? 8 : servers.length;
    for (let i = 0; i < limit; i++) {
      const s = servers[i];
      if (tried[s.host + s.enc]) {
        continue;
      }
      tried[s.host + s.enc] = 1;
      // base64-decode the url param (URL-decode first: %3D → =)
      let b64 = s.enc;
      try {
        b64 = decodeURIComponent(s.enc);
      } catch (e) {
        b64 = s.enc;
      }
      let embUrl = "";
      try {
        embUrl = this._b64d(b64);
      } catch (e) {
        embUrl = "";
      }
      if (!embUrl || embUrl.indexOf("http") !== 0) {
        continue;
      }
      const r = await this._resolveHost(embUrl);
      if (r && r.url) {
        // Probe before returning: skip dead servers, keep going to the next.
        if (await this._streamOk(r.url, r.headers)) {
          return r;
        }
        continue;
      }
    }
    throw new Error("تعذّر استخراج رابط الفيديو — أعد المحاولة بعد دقيقة");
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

  // QuickJS-safe base64 decode (returns ASCII/UTF-8 string)
  _b64d(s) {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
    let str = String(s).replace(/[^A-Za-z0-9+/=]/g, "");
    let output = "";
    let i = 0;
    while (i < str.length) {
      const enc1 = chars.indexOf(str.charAt(i++));
      const enc2 = chars.indexOf(str.charAt(i++));
      const enc3 = chars.indexOf(str.charAt(i++));
      const enc4 = chars.indexOf(str.charAt(i++));
      const chr1 = (enc1 << 2) | (enc2 >> 4);
      const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
      const chr3 = ((enc3 & 3) << 6) | enc4;
      output += String.fromCharCode(chr1);
      if (enc3 !== 64) {
        output += String.fromCharCode(chr2);
      }
      if (enc4 !== 64) {
        output += String.fromCharCode(chr3);
      }
    }
    // UTF-8 → JS string (URLs are ASCII so this is mostly a no-op)
    try {
      let out = "";
      let i2 = 0;
      while (i2 < output.length) {
        const c = output.charCodeAt(i2);
        if (c < 128) {
          out += output.charAt(i2);
          i2++;
        } else if (c < 224) {
          out += String.fromCharCode(((c & 31) << 6) | (output.charCodeAt(i2 + 1) & 63));
          i2 += 2;
        } else {
          out += String.fromCharCode(((c & 15) << 12) | ((output.charCodeAt(i2 + 1) & 63) << 6) | (output.charCodeAt(i2 + 2) & 63));
          i2 += 3;
        }
      }
      return out;
    } catch (e) {
      return output;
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
    } catch (e) {
      // ignore
    }
    return "";
  }
}
