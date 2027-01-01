// ==JiruHubExtension==
// @name         Akwam AR
// @version      v2.1.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://akw.cam/uploads/site/favicon_url-a3b19758371bca25.png
// @package      akwam.ss
// @type         bangumi
// @webSite      https://akw.cam
// @description  أفلام ومسلسلات من اكوام (akw.cam): أحدث الحلقات، بحث، قوائم حلقات المسلسلات، وتشغيل مباشر عبر سيرفرات doodstream/mixdrop وغيرها.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    // Live Akwam site after the akwam.ss Cloudflare block; the official
    // portal (akwam.it) lists akw.cam as the current mirror family.
    return "https://akw.cam";
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  _abs(path) {
    const p = String(path || "");
    if (p.indexOf("http") === 0) {
      return p;
    }
    return this._host() + (p.charAt(0) === "/" ? p : "/" + p);
  }

  async request(path, options) {
    const opts = options || {};
    let u = String(path);
    if (u.indexOf("http") !== 0) {
      u = this._abs(u);
    }
    // Unify every old Akwam mirror onto the current host.
    u = u.replace(/https?:\/\/(?:www\.)?akwam\.(?:ss|to|it|net|co|top|cc|xyz)\//i, this._host() + "/");
    u = u.replace(/https?:\/\/akwam\.ss\//i, this._host() + "/");
    const headers = {
      "User-Agent": this._ua(),
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
      "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
      "sec-ch-ua-mobile": "?0",
      "sec-ch-ua-platform": '"Windows"'
    };
    const h = opts.headers || {};
    for (const k in h) {
      if (h[k] && k !== "Miru-Url") {
        headers[k] = h[k];
      }
    }
    const res = await fetch(u, {
      method: opts.method || "get",
      headers: headers,
      redirect: "follow",
      body: opts.data || undefined
    });
    if (!res.ok) {
      throw new Error("HTTP " + res.status + " — " + u.slice(0, 80));
    }
    return await res.text();
  }

  _html(text) {
    return String(text || "");
  }

  async _safe(fn) {
    try {
      return await fn();
    } catch (e) {
      return null;
    }
  }

  async _get(path, headers) {
    return await this.request(path, { headers: headers });
  }

  _decode(s) {
    return String(s || "")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&nbsp;/g, " ")
      .replace(/&#(\d+);/g, function (m, n) {
        return String.fromCharCode(parseInt(n, 10));
      });
  }

  _strip(s) {
    return String(s || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  _meta(html, prop) {
    const re = new RegExp(
      "<meta[^>]*(?:property|name)=[\"']" + prop + "[\"'][^>]*content=[\"']([^\"']*)[\"']|<meta[^>]*content=[\"']([^\"']*)[\"'][^>]*(?:property|name)=[\"']" + prop + "[\"']",
      "i"
    );
    const m = html.match(re);
    return m ? this._decode(m[1] || m[2] || "") : "";
  }

  // Cards on akw.cam: <article class="br-card ak-card"><a class="br-card-link"
  // href=".../akdrama-...-s12/"><img src="...posters..."><h3 class="br-card-title">..</h3>
  _cards(html) {
    const out = [];
    const seen = {};
    const re = /<a href=["'](https?:\/\/[^"']*\/(?:akdrama-|akfilm-|series\/)[^"']+)["'][^>]*class=["'][^"']*br-card-link[^"']*["'][\s\S]*?<\/a>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const url = this._abs(m[1]);
      if (seen[url]) {
        continue;
      }
      seen[url] = 1;
      const block = m[0];
      let cover = "";
      const im = block.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (im) {
        cover = this._decode(im[1]);
      }
      let title = "";
      const hm = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      if (hm) {
        title = this._strip(this._decode(hm[1]));
      }
      if (!title) {
        const am = block.match(/<img[^>]+alt=["']([^"']+)["']/i);
        if (am) {
          title = this._strip(this._decode(am[1]));
        }
      }
      if (!title) {
        continue;
      }
      out.push({ title: title, url: url, cover: cover });
    }
    // Fallback: any akdrama/akfilm anchor (markup drift)
    if (out.length === 0) {
      const re2 = /<a href=["'](https?:\/\/[^"']*\/(?:akdrama-|akfilm-|series\/)[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      while ((m = re2.exec(html)) !== null) {
        const url = this._abs(m[1]);
        if (seen[url]) {
          continue;
        }
        seen[url] = 1;
        const block = m[0];
        const im = block.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i);
        const hm = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
        const title = hm ? this._strip(this._decode(hm[1])) : "";
        if (!title) {
          continue;
        }
        out.push({ title: title, url: url, cover: im ? this._decode(im[1]) : "" });
      }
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
          anime: "أنمي فقط",
          bangumi: "مسلسلات فقط",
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

  // Full catalog page: series + films merged (40 items per page), so
  // "Show all" walks the whole library instead of only the latest episodes.
  async _catalogPage(p) {
    const out = [];
    const seen = {};
    const srcs = ["/seriestv?page=" + p, "/films?page=" + p];
    for (let i = 0; i < srcs.length; i++) {
      const res = await this._safe(() => this._get(srcs[i]));
      const cards = this._cards(this._html(res || ""));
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
    const cards = await this._catalogPage(p);
    if (cards.length) {
      return cards;
    }
    if (p === 1) {
      throw new Error("تعذّر الوصول لموقع Akwam مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    return [];
  }

  async search(kw, page, filter) {
    const p = page || 1;
    const sel = this._filterSel(filter);
    const q = String(kw || "").trim();
    let path = "";
    if (q) {
      path = "/search?q=" + encodeURIComponent(q) + (p > 1 ? "&page=" + p : "");
    } else if (sel === "movie") {
      path = "/films?page=" + p;
    } else if (sel === "bangumi") {
      path = "/seriestv?page=" + p;
    } else if (sel === "anime") {
      path = "/category/" + encodeURIComponent("انمي") + "?page=" + p;
    } else {
      return await this.latest(p);
    }
    const html = this._html(await this._get(path));
    let out = this._cards(html);
    if (q && sel) {
      out = out.filter(function (c) {
        if (sel === "movie") {
          return c.url.indexOf("/akfilm-") >= 0;
        }
        if (sel === "bangumi") {
          return c.url.indexOf("/akdrama-") >= 0 || c.url.indexOf("/series/") >= 0;
        }
        if (sel === "anime") {
          return /انمي|انمى|anime/i.test(c.title);
        }
        return true;
      });
    }
    return out;
  }

  _epNumFrom(s) {
    const t = decodeURIComponent(String(s || ""));
    let m = t.match(/الحلقة\s*-?\s*(\d+)/);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/-e(\d+)(?:-|$)/i);
    if (m) {
      return parseInt(m[1], 10);
    }
    m = t.match(/-s(\d+)\/?$/i);
    if (m) {
      return parseInt(m[1], 10);
    }
    return -1;
  }

  // /series/<slug> page lists every season with its episodes:
  // <section class="br-series-season"><h3>الموسم N</h3>
  //   <a class="br-series-detail-card-link" href="...">...<h4>title</h4><span class="br-series-detail-epno">الحلقة 5</span>
  _seasonGroups(html) {
    const groups = [];
    const secRe = /<section[^>]*class=["'][^"']*br-series-season(?![-\w])[^"']*["'][^>]*>([\s\S]*?)<\/section>/gi;
    let sm;
    while ((sm = secRe.exec(html)) !== null) {
      const body = sm[1];
      const hm = body.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const seasonName = hm ? this._strip(this._decode(hm[1])) : "";
      const urls = [];
      const seen = {};
      const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
      let am;
      while ((am = aRe.exec(body)) !== null) {
        const attrs = am[1];
        if (attrs.indexOf("br-series-detail-card-link") < 0) {
          continue;
        }
        const hf = attrs.match(/href=["']([^"']+)["']/i);
        if (!hf) {
          continue;
        }
        const u = this._abs(hf[1]);
        if (seen[u]) {
          continue;
        }
        seen[u] = 1;
        const inner = am[2];
        let nm = "";
        const h4 = inner.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i);
        if (h4) {
          nm = this._strip(this._decode(h4[1]));
        }
        const epm = inner.match(/br-series-detail-epno[^>]*>([\s\S]*?)<\//i);
        if (epm) {
          nm = this._strip(this._decode(epm[1]));
        }
        if (!nm) {
          nm = (this._epNumFrom(u) > 0 ? "الحلقة " + this._epNumFrom(u) : u);
        }
        urls.push({ name: nm, url: u, _n: this._epNumFrom(u) });
      }
      if (urls.length) {
        urls.sort(function (a, b) {
          return a._n - b._n;
        });
        const clean = [];
        for (let i = 0; i < urls.length; i++) {
          clean.push({ name: urls[i].name, url: urls[i].url });
        }
        groups.push({ title: seasonName, urls: clean });
      }
    }
    return groups;
  }

  async detail(url) {
    const abs = this._abs(String(url).split(/[?#]/)[0]);
    // Stale favorites/history may point at an old Akwam homepage/domain root.
    // Treat that as the latest-episodes list instead of a dead single page.
    const pathPart = abs.replace(/^https?:\/\/[^\/]+/i, "");
    if (!pathPart || pathPart === "/") {
      const home = this._html((await this._safe(() => this._get("/episodestv"))) || "");
      const cards = this._cards(home);
      const urls = cards.map(function (c) {
        return { name: c.title, url: c.url };
      });
      return {
        title: "Akwam - أحدث الحلقات",
        cover: cards.length && cards[0].cover ? cards[0].cover : "",
        desc: "",
        episodes: [{ title: "", urls: urls }]
      };
    }
    const pageHtml = this._html(await this._get(abs));
    let title = this._meta(pageHtml, "og:title");
    if (!title) {
      const tm = pageHtml.match(/<title>([^<]+)<\/title>/i);
      title = tm ? this._strip(this._decode(tm[1])) : "";
    }
    title = title.replace(/\s*-\s*اكوام.*$/, "").replace(/\s*-\s*مشاهدة حلقات.*$/, "").replace(/\s*-\s*مشاهدة.*$/, "").trim();
    const cover = this._meta(pageHtml, "og:image");
    const desc = this._meta(pageHtml, "og:description") || this._meta(pageHtml, "description");

    // Film: single watch entry
    if (abs.indexOf("/akfilm-") >= 0) {
      return {
        title: title || "مشاهدة",
        cover: cover,
        desc: desc,
        episodes: [{ title: "", urls: [{ name: title || "مشاهدة مباشرة", url: abs }] }]
      };
    }

    // Series page (or an episode page's series): show every season + episodes.
    if (abs.indexOf("/series/") >= 0 || pageHtml.indexOf("br-series-season") >= 0) {
      let sh = pageHtml;
      if (pageHtml.indexOf("br-series-season") < 0) {
        const sUrl = pageHtml.match(/href=["'](https?:\/\/[^"']*\/series\/[^"']+)["']/i);
        if (sUrl) {
          sh = this._html((await this._safe(() => this._get(this._abs(sUrl[1])))) || "");
        }
      }
      const groups = this._seasonGroups(sh);
      if (groups.length) {
        const st = title.replace(/\s*الحلقة\s*\d+.*$/, "").replace(/\s*-\s*اكوام.*$/, "").trim();
        return { title: st || title, cover: cover, desc: desc, episodes: groups };
      }
    }

    // Episode page → series page holds the full episode list. Only links of
    // THIS series (same slug base) count — episode pages also carry unrelated
    // "recent" cards for other shows.
    const items = [];
    const seen = {};
    const baseOf = function (u) {
      const mm = String(u).match(/\/(?:akdrama-)?([^/?#]+?)(?:-e\d+-s\d+|-s\d+)?\/?$/);
      return mm ? mm[1] : "";
    };
    const curBase = baseOf(abs);
    const addLinks = function (html) {
      const re = /<a[^>]*href=["'](https?:\/\/[^"']*(?:akdrama-|الحلقة)[^"']*)["']/g;
      let m;
      while ((m = re.exec(html)) !== null) {
        const u = this._abs(m[1]);
        if (seen[u]) {
          continue;
        }
        seen[u] = 1;
        if (curBase && baseOf(u) !== curBase) {
          continue;
        }
        const n = this._epNumFrom(u);
        if (n > 0) {
          items.push({ name: "الحلقة " + n, url: u, _n: n });
        }
      }
    }.bind(this);

    const serM = pageHtml.match(/href=["'](https?:\/\/[^"']*\/series\/[^"']+)["']/i);
    if (serM) {
      const sh = this._html((await this._safe(() => this._get(this._abs(serM[1])))) || "");
      addLinks(sh);
    }
    if (!items.length) {
      addLinks(pageHtml);
    }

    items.sort(function (a, b) {
      return a._n - b._n;
    });
    const clean = [];
    const seenN = {};
    for (let i = 0; i < items.length; i++) {
      if (seenN[items[i]._n]) {
        continue;
      }
      seenN[items[i]._n] = 1;
      clean.push({ name: items[i].name, url: items[i].url });
    }
    if (clean.length) {
      const st = title.replace(/\s*الحلقة\s*\d+.*$/, "").replace(/\s*-\s*اكوام.*$/, "").trim();
      return {
        title: st || title,
        cover: cover,
        desc: desc,
        episodes: [{ title: "", urls: clean }]
      };
    }
    // Series page opened directly, or single episode without list
    return {
      title: title,
      cover: cover,
      desc: desc,
      episodes: [{ title: "", urls: [{ name: title || "مشاهدة", url: abs }] }]
    };
  }

  // Dean-Edwards packer unpack (mixdrop/lulustream)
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

  async _probe(url, headers) {
    try {
      const res = await fetch(url, { method: "HEAD", headers: headers, redirect: "follow", signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        return true;
      }
      const h = {};
      for (const k in headers) {
        h[k] = headers[k];
      }
      h.Range = "bytes=0-1";
      const res2 = await fetch(url, { method: "GET", headers: h, redirect: "follow", signal: AbortSignal.timeout(8000) });
      const ok = res2.ok;
      try {
        if (res2.body && res2.body.cancel) {
          await res2.body.cancel();
        }
      } catch (e) {}
      return ok;
    } catch (e) {
      return false;
    }
  }

  async _resolveEmbed(embUrl) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    const om = abs.match(/^(https?:\/\/[^\/]+)/);
    let origin = om ? om[1] : this._host();
    const ref = origin + "/";
    // Fetch directly so we keep the FINAL url: doodstream embeds redirect
    // (e.g. doodstream.com → my3cloud.com) and /pass_md5 must be requested
    // from the final origin, not the entry host.
    let emb = "";
    try {
      const r = await fetch(abs, {
        headers: { "User-Agent": this._ua(), Referer: this._host() + "/", Accept: "text/html,*/*" },
        redirect: "follow"
      });
      if (!r.ok) {
        return null;
      }
      emb = await r.text();
      const fm = String(r.url || "").match(/^(https?:\/\/[^\/]+)/);
      if (fm) {
        origin = fm[1];
      }
    } catch (e) {
      return null;
    }
    const ph = { Referer: origin + "/", "User-Agent": this._ua() };

    // doodstream family: $.get('/pass_md5/<hash>/<code>') → base + random + ?token=
    const pm = emb.match(/\$\.get\(['"](\/pass_md5\/[^'"]+)['"]/);
    if (pm) {
      const baseRes = await this._safe(() => this._get(origin + pm[1], { Referer: abs }));
      const base = baseRes ? this._html(baseRes).trim() : "";
      if (base && base.indexOf("http") === 0 && base !== "RELOAD") {
        const codeM = abs.match(/\/e\/([^/?#]+)/);
        const code = codeM ? codeM[1] : "";
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        let rnd = "";
        for (let i = 0; i < 10; i++) {
          rnd += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        const u = base + rnd + "?token=" + code + "&expiry=" + Date.now();
        return { type: "mp4", url: u, headers: ph };
      }
    }

    // Packed player (mixdrop/lulustream...) → unpacked file URL
    const pi = emb.indexOf("eval(function(p,a,c,k,e,d)");
    if (pi >= 0) {
      const j = emb.indexOf("</script>", pi);
      const un = this._unpack(emb.slice(pi, j < 0 ? emb.length : j));
      if (un) {
        const fm = un.match(/https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?/);
        if (fm) {
          let u = fm[0].replace(/\\\//g, "/").replace(/&amp;/g, "&");
          // mixdrop-style relative file fragments rebuild: protocol-relative
          if (u.indexOf("z://") === 0) {
            u = "https://" + u.slice(4);
          }
          const type = u.indexOf(".m3u8") >= 0 ? "hls" : "mp4";
          return { type: type, url: u, headers: ph };
        }
        const rel = un.match(/\/\/[^\s"'\\]+\.(?:m3u8|mp4)(?:\?[^\s"'\\]*)?/);
        if (rel) {
          const u = "https:" + rel[0].replace(/\\\//g, "/");
          return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: ph };
        }
      }
    }

    // Direct file on the embed page
    const dm = emb.match(/(https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)/);
    if (dm) {
      const u = dm[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
      return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: ph };
    }
    return null;
  }

  async watch(url) {
    const abs = this._abs(String(url).split(/[?#]/)[0]);
    // Episode/film page → its /watch/<slug>/servers page
    let serversUrl = abs;
    if (abs.indexOf("/watch/") < 0) {
      const slugM = abs.match(/\/(ak(?:drama|film)-[^/]+)\/?$/);
      if (!slugM) {
        throw new Error("رابط مشاهدة غير صالح");
      }
      serversUrl = this._host() + "/watch/" + slugM[1] + "/servers";
    }
    const wh = this._html(await this._get(serversUrl, { Referer: this._host() + "/" }));
    const embeds = [];
    const seen = {};
    const re = /data-src=["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(wh)) !== null) {
      const u = m[1];
      if (seen[u] || u.indexOf("http") !== 0) {
        continue;
      }
      seen[u] = 1;
      embeds.push(u);
    }
    if (embeds.length === 0) {
      // iframe fallback on the servers page
      const im = wh.match(/<iframe[^>]+src=["']([^"']+)["']/i);
      if (im) {
        embeds.push(im[1]);
      }
    }
    if (embeds.length === 0) {
      throw new Error("لم يُعثر على سيرفرات لهذه الحلقة");
    }
    const dbg = [];
    for (let i = 0; i < embeds.length; i++) {
      const r = await this._safe(() => this._resolveEmbed(embeds[i]));
      if (r && r.url) {
        // Probe the stream before returning it: if it does not respond, go on
        // to the next server automatically instead of handing the player a
        // dead link.
        if (await this._probe(r.url, r.headers)) {
          return r;
        }
        const om0 = embeds[i].match(/^https?:\/\/([^\/]+)/);
        dbg.push("dead:" + (om0 ? om0[1] : "srv" + i));
        continue;
      }
      const om = embeds[i].match(/^https?:\/\/([^\/]+)/);
      dbg.push(om ? om[1] : "srv" + i);
    }
    throw new Error("تعذّر استخراج رابط الفيديو من السيرفرات — " + dbg.slice(0, 8).join(" | "));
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
