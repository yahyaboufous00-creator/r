// ==JiruHubExtension==
// @name         Yalanime AR
// @version      v1.2.2
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://yalanime.com/wp-content/uploads/2024/06/cropped-fav-32x32.png
// @package      yalanime.com
// @type         bangumi
// @webSite      https://yalanime.com
// @description  Anime from Yalanime: latest episodes, search anime/movies via WP REST, episode lists with merged seasons (all seasons in one page), direct HLS playback (uqload).
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    return "https://yalanime.com";
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  _abs(path) {
    const p = String(path);
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  _enc(u) {
    return String(u).replace(/[^\x00-\x7F]/g, function (ch) {
      return encodeURIComponent(ch);
    });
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
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = this._enc(urlOrPath);
      return this.request("", { headers: h });
    }
    return this.request(this._enc(urlOrPath), { headers: h });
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

  _strip(s) {
    return String(s || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  _norm(s) {
    return String(s || "")
      .replace(/[''""`.:,!؟?:؛،\-–—_/()]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  _slugCore(slugRaw) {
    let s = decodeURIComponent(String(slugRaw));
    s = s.replace(/^أنمي-/, "");
    s = s.replace(/-مترجم-كامل-الحلقة-\d+.*$/, "");
    s = s.replace(/-مترجم-كامل.*$/, "");
    s = s.replace(/- الحلقة.*$/, "");
    s = s.replace(/-\d{4}$/, "");
    // Keep a trailing season/part number ("...-season-2") — it distinguishes
    // sibling seasons; only strip other trailing numbers.
    if (!/-(season|part)-\d+$/.test(s)) {
      s = s.replace(/-\d+$/, "");
    }
    return s.replace(/^-+|-+$/g, "");
  }

  async _wpSearch(restType, coreWords, fields, perPage, extra, page) {
    const all = String(coreWords).trim().split(/\s+/);
    const variants = [];
    variants.push(all.slice(0, 6).join(" "));
    if (all.length > 2) {
      variants.push(all.slice(0, 2).join(" "));
    }
    variants.push(all[0]);
    const tried = {};
    for (let v = 0; v < variants.length; v++) {
      const q = variants[v];
      if (!q || tried[q]) {
        continue;
      }
      tried[q] = 1;
      const url =
        this._host() +
        "/wp-json/wp/v2/" +
        restType +
        "?search=" +
        encodeURIComponent(q) +
        "&per_page=" +
        perPage +
        (page > 1 ? "&page=" + page : "") +
        "&_fields=" +
        fields +
        (extra || "");
      const r = await this._safe(() => this._get(url));
      const arr = this._json(r);
      if (arr && arr.length) {
        return { q: q, arr: arr };
      }
    }
    return { q: "", arr: [] };
  }

  _core(title) {
    let t = this._strip(title);
    t = t.replace(/^أنمي\s+/i, "");
    t = t.replace(/\s*مترجم.*$/i, "");
    t = t.replace(/\s*—\s*الحلقة.*$/i, "");
    t = t.replace(/\s*-\s*الحلقة.*$/i, "");
    t = t.replace(/\s*\(\d{4}\)\s*$/, "");
    t = t.replace(/\s*\d{4}\s*$/, "");
    t = t.replace(/[''""`.:,!؟?]/g, " ");
    t = t.replace(/\s+/g, " ").trim();
    return t;
  }

  _baseCore(c) {
    let t = this._strip(c).toLowerCase();
    // Drop ": Subtitle" season arcs so "Tokyo Revengers: Santen..." matches
    // the base "Tokyo Revengers" like its other seasons do.
    t = t.split(":")[0];
    t = t.replace(/^(أنمي|انمي|مسلسل|فيلم)\s+/i, " ");
    t = t.replace(/\bseason\s*\d+/g, " ");
    t = t.replace(/\bpart\s*\d+/g, " ");
    t = t.replace(/\bvol(ume)?\.?\s*\d+/g, " ");
    t = t.replace(/\b\d+\s*(st|nd|rd|th)\b/g, " ");
    t = t.replace(/\b(final|arabic|dubbed|subbed)\b/g, " ");
    t = t.replace(/\b(19|20)\d{2}\b/g, " ");
    t = t.replace(/\bالموسم\s*\d+/g, " ");
    t = t.replace(/\s+/g, " ").trim();
    return t;
  }

  _seasonNum(c) {
    const t = String(c).toLowerCase();
    let m = t.match(/season\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/part\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/الموسم\s*(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  }

  _epNum(s) {
    const m = String(s).match(/الحلقة[-\s]*(\d+)/);
    return m ? parseInt(m[1], 10) : -1;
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

  async _aliveHls(u, headers) {
    const r = await this._safe(() => this._get(u, headers));
    if (!r) {
      return false;
    }
    return this._html(r).indexOf("#EXTM3U") >= 0;
  }

  async _episodesForCore(core) {
    const words = String(core).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    const coreNorm = this._norm(words);
    if (!coreNorm) {
      return [];
    }
    const first = await this._wpSearch("posts", words, "id,slug,link,title", 100, "&orderby=date&order=asc", 1);
    const pages = [first.arr];
    if (first.q && first.arr.length === 100) {
      for (let pg = 2; pg <= 3; pg++) {
        const r = await this._safe(() =>
          this._get(
            this._host() +
              "/wp-json/wp/v2/posts?search=" +
              encodeURIComponent(first.q) +
              "&per_page=100&page=" +
              pg +
              "&orderby=date&order=asc&_fields=id,slug,link,title"
          )
        );
        const arr = this._json(r);
        if (!arr || !arr.length) {
          break;
        }
        pages.push(arr);
        if (arr.length < 100) {
          break;
        }
      }
    }
    const exact = [];
    const loose = [];
    for (let pg = 0; pg < pages.length; pg++) {
      const arr = pages[pg];
      for (const post of arr) {
        const t = this._strip(post.title.rendered);
        const n = this._epNum(t);
        if (n < 0) {
          continue;
        }
        const slugCoreNorm = this._norm(this._slugCore(post.slug).replace(/[-_]+/g, " "));
        const titleTxt = this._norm(t);
        const item = { name: "الحلقة " + n, url: post.link, _n: n };
        if (slugCoreNorm === coreNorm) {
          exact.push(item);
        } else if (slugCoreNorm.indexOf(coreNorm) >= 0 || titleTxt.indexOf(coreNorm) >= 0) {
          loose.push(item);
        }
      }
      if (arr.length < 100) {
        break;
      }
    }
    const src = exact.length ? exact : loose;
    src.sort(function (a, b) {
      return a._n - b._n;
    });
    const seen = {};
    const clean = [];
    for (let i = 0; i < src.length; i++) {
      if (seen[src[i]._n]) {
        continue;
      }
      seen[src[i]._n] = 1;
      clean.push({ name: src[i].name, url: src[i].url });
    }
    return clean;
  }

  async _siblingSeasons(core, currentTitle) {
    const out = [];
    try {
      // Base from the full title (keeps the ":" subtitle split intact).
      const base = this._baseCore(currentTitle || core);
      if (!base) {
        return out;
      }
      const curNorm = this._norm(String(core).replace(/[-_]+/g, " "));
      const baseNorm = this._norm(base);
      if (!baseNorm) {
        return out;
      }
      const sr = await this._wpSearch("anime", base, "id,slug,link,title", 20, "&orderby=date&order=asc");
      const arr = sr.arr || [];
      const sibs = [];
      for (const item of arr) {
        const sibCore = this._slugCore(item.slug);
        const sibNorm = this._norm(sibCore.replace(/[-_]+/g, " "));
        if (!sibNorm || sibNorm === curNorm) {
          continue;
        }
        if (this._baseCore(sibCore.replace(/[-_]+/g, " ")) !== baseNorm) {
          continue;
        }
        sibs.push({ core: sibCore, title: this._strip(item.title.rendered), num: this._seasonNum(sibCore) });
      }
      sibs.sort(function (a, b) {
        return (a.num || 99) - (b.num || 99);
      });
      for (let i = 0; i < sibs.length && i < 8; i++) {
        const eps = await this._episodesForCore(sibs[i].core);
        if (!eps.length) {
          continue;
        }
        let sn = this._seasonNum(sibs[i].core) || this._seasonNum(sibs[i].title);
        let label = "";
        if (sn) {
          label = /part/i.test(sibs[i].core) ? "الجزء " + sn : "الموسم " + sn;
        } else {
          label = sibs[i].title
            .replace(/^أنمي\s+/i, "")
            .replace(/\s*مترجم.*$/i, "")
            .replace(/\s*\d{4}\s*$/, "")
            .trim() || sibs[i].core;
        }
        out.push({ title: label, urls: eps });
      }
    } catch (e) {}
    return out;
  }

  async createFilter() {
    return {};
  }

  async latest(page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const url = p <= 1 ? this._host() + "/episodes/" : this._host() + "/episodes/page/" + p + "/";
    const r = await this._safe(() => this._get(url));
    const html = this._html(r);
    const out = [];
    const seen = {};
    const re = /<article class="ep-card">[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/article>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = m[1];
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      const inner = m[2];
      let cover = "";
      const im = inner.match(/data-img=["']([^"']+)["']/);
      if (im) {
        cover = im[1];
      }
      let title = "";
      const hm = inner.match(/ep-card__title[^>]*>([^<]+)</);
      if (hm) {
        title = this._strip(hm[1]);
      }
      if (!title) {
        const tm = m[0].match(/title=["']([^"']+)["']/);
        if (tm) {
          title = this._strip(tm[1]).replace(/\s*Yalanime\s*$/i, "");
        }
      }
      if (!title) {
        continue;
      }
      out.push({ url: u, title: title, cover: cover });
    }
    return out;
  }

  async search(kw, page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const q = encodeURIComponent(kw);
    const out = [];
    const r1 = await this._safe(() =>
      this._get(
        this._host() +
          "/wp-json/wp/v2/anime?search=" +
          q +
          "&per_page=20&page=" +
          p +
          "&_fields=id,slug,link,title,yoast_head_json,_embedded&_embed=wp:featuredmedia"
      )
    );
    const a1 = this._json(r1);
    if (a1 && a1.length) {
      for (const item of a1) {
        let cover = "";
        if (item._embedded && item._embedded["wp:featuredmedia"] && item._embedded["wp:featuredmedia"][0]) {
          cover = item._embedded["wp:featuredmedia"][0].source_url || "";
        }
        if (!cover && item.yoast_head_json && item.yoast_head_json.og_image && item.yoast_head_json.og_image[0]) {
          cover = item.yoast_head_json.og_image[0].url || "";
        }
        out.push({ url: item.link, title: this._strip(item.title.rendered), cover: cover });
      }
    }
    if (p === 1) {
      const r2 = await this._safe(() =>
        this._get(
          this._host() + "/wp-json/wp/v2/movies?search=" + q + "&per_page=10&_fields=id,slug,link,title,yoast_head_json,_embedded&_embed=wp:featuredmedia"
        )
      );
      const a2 = this._json(r2);
      if (a2 && a2.length) {
        for (const item of a2) {
          let cover = "";
          if (item._embedded && item._embedded["wp:featuredmedia"] && item._embedded["wp:featuredmedia"][0]) {
            cover = item._embedded["wp:featuredmedia"][0].source_url || "";
          }
          if (!cover && item.yoast_head_json && item.yoast_head_json.og_image && item.yoast_head_json.og_image[0]) {
            cover = item.yoast_head_json.og_image[0].url || "";
          }
          out.push({ url: item.link, title: this._strip(item.title.rendered), cover: cover });
        }
      }
    }
    return out;
  }

  async detail(url) {
    const abs = this._abs(String(url).split(/[?#]/)[0]);
    let title = "";
    let cover = "";
    let core = "";
    let isMovie = false;

    const isAnimePage = /\/anime\//.test(abs) || /\/movies\//.test(abs);
    if (isAnimePage) {
      isMovie = /\/movies\//.test(abs);
      const slugM = abs.match(/\/(?:anime|movies)\/([^\/]+)\/?$/);
      const slug = slugM ? slugM[1] : "";
      const restType = isMovie ? "movies" : "anime";
      const r = await this._safe(() =>
        this._get(this._host() + "/wp-json/wp/v2/" + restType + "?slug=" + slug + "&_fields=id,title,link,yoast_head_json,_embedded&_embed=wp:featuredmedia")
      );
      const arr = this._json(r);
      if (arr && arr.length) {
        title = this._strip(arr[0].title.rendered);
        if (arr[0]._embedded && arr[0]._embedded["wp:featuredmedia"] && arr[0]._embedded["wp:featuredmedia"][0]) {
          cover = arr[0]._embedded["wp:featuredmedia"][0].source_url || "";
        }
        if (!cover && arr[0].yoast_head_json && arr[0].yoast_head_json.og_image && arr[0].yoast_head_json.og_image[0]) {
          cover = arr[0].yoast_head_json.og_image[0].url || "";
        }
      }
      if (!title) {
        const pg = await this._safe(() => this._get(abs));
        const h = this._html(pg);
        const tm = h.match(/<title>([^<]+)<\/title>/);
        title = tm ? this._strip(tm[1]).replace(/\s*[|\-–].*Yalanime.*$/i, "") : "";
        const om = h.match(/og:image[^>]+content=["']([^"']+)["']/);
        cover = om ? om[1] : "";
      }
      core = this._core(title);
    } else {
      const slugM = abs.match(/\/([^\/]+)\/?$/);
      const slug = slugM ? slugM[1] : "";
      core = this._slugCore(slug);
      if (!core) {
        const r = await this._safe(() =>
          this._get(this._host() + "/wp-json/wp/v2/posts?slug=" + slug + "&_fields=id,title,link")
        );
        const arr = this._json(r);
        if (arr && arr.length) {
          core = this._core(this._strip(arr[0].title.rendered));
        }
      }
      if (!core) {
        throw new Error("تعذّر تحديد المسلسل");
      }
      const words = core.replace(/-/g, " ");
      const aR = await this._wpSearch("anime", words, "title,link,yoast_head_json", 1, "");
      const aA = aR.arr;
      if (aA && aA.length) {
        title = this._strip(aA[0].title.rendered);
        if (aA[0].yoast_head_json && aA[0].yoast_head_json.og_image && aA[0].yoast_head_json.og_image[0]) {
          cover = aA[0].yoast_head_json.og_image[0].url || "";
        }
      } else {
        title = words + " مترجم كامل";
      }
    }

    if (isMovie) {
      return {
        title: title,
        cover: cover,
        desc: "",
        episodes: [{ title: "الفيلم", urls: [{ name: "مشاهدة", url: abs.replace(/\/?$/, "/watch/") }] }]
      };
    }

    const clean = await this._episodesForCore(core);
    const groups = [];
    if (clean.length) {
      groups.push({ title: "الحلقات", urls: clean });
    }
    const sibs = await this._siblingSeasons(core, title);
    for (let i = 0; i < sibs.length; i++) {
      groups.push(sibs[i]);
    }
    return { title: title, cover: cover, desc: "", episodes: groups };
  }

  async _resolveServer(embUrl) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    if (/mega\.(nz|io)/.test(abs)) {
      return null;
    }
    const originM = abs.match(/^(https?:\/\/[^\/]+)/);
    const ref = originM ? originM[1] + "/" : this._host() + "/";
    const embRes = await this._safe(() => this._get(abs, { Referer: this._host() + "/" }));
    if (!embRes) {
      return null;
    }
    const emb = this._html(embRes);

    const direct = emb.match(/(https?:[^"'\\\s]+\.m3u8[^"'\\\s]*)/);
    if (direct) {
      const u = direct[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
      const ph = { Referer: ref, "User-Agent": this._ua() };
      if (await this._aliveHls(u, ph)) {
        return { type: "hls", url: u, headers: ph };
      }
    }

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
    const watchUrl = abs.replace(/\/?$/, "/watch/");
    const res = await this._safe(() => this._get(watchUrl, { Referer: abs }));
    const html = this._html(res);
    const servers = [];
    const seen = {};
    const re = /data-server=["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = m[1];
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      servers.push(u);
    }
    if (servers.length === 0) {
      const og = html.match(/og:video[^>]+content=["']([^"']+)["']/);
      if (og && !/mega\.(nz|io)/.test(og[1])) {
        servers.push(og[1]);
      }
    }
    if (servers.length === 0) {
      throw new Error("لا توجد سيرفرات لهذه الحلقة (mega غير مدعوم)");
    }
    servers.sort(function (a, b) {
      const pa = /mega\./.test(a) ? 1 : 0;
      const pb = /mega\./.test(b) ? 1 : 0;
      return pa - pb;
    });
    const dbg = [];
    for (let i = 0; i < servers.length; i++) {
      const r = await this._safe(() => this._resolveServer(servers[i]));
      if (r && r.url) {
        return r;
      }
      const om = servers[i].match(/^https?:\/\/([^\/]+)/);
      dbg.push(om ? om[1] : "srv" + i);
    }
    throw new Error("تعذّر استخراج رابط الفيديو — " + dbg.join(" | ").slice(0, 160));
  }

  async checkUpdate(url) {
    try {
      const det = await this.detail(url);
      if (det && det.episodes && det.episodes.length > 0) {
        const main = det.episodes[det.episodes.length - 1];
        if (main && main.urls && main.urls.length > 0) {
          return main.urls[main.urls.length - 1].name;
        }
        return main.title || "";
      }
    } catch (e) {}
    return "";
  }
}
