// ==JiruHubExtension==
// @name         RistoAnime AR
// @version      v1.2.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://ristoanime.cc/favicon.ico
// @package      ristoanime.me
// @type         bangumi
// @webSite      https://ristoanime.cc
// @description  أنمي من RistoAnime: أحدث الحلقات، بحث، كل حلقات المسلسل مجمّعة حسب الموسم عبر كل صفحات السلسلة، وتشغيل عبر سيرفرات الموقع.
// ==/JiruHubExtension==

export default class extends Extension {
  _host() {
    return "https://ristoanime.cc";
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

  _enc(s) {
    return String(s).replace(/[^\x00-\x7F]/g, function (ch) {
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
    if (String(urlOrPath).indexOf("http") === 0) {
      h["Miru-Url"] = this._enc(urlOrPath);
      return this.request("", { method: "post", headers: h, data: body || "" });
    }
    return this.request(this._enc(urlOrPath), { method: "post", headers: h, data: body || "" });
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

  _cleanTitle(t) {
    return this._strip(this._decode(t))
      .replace(/\s*\|\s*RistoAnime.*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  _epNum(s) {
    const m = String(s).match(/الحلقة[-\s]*(\d+)/);
    return m ? parseInt(m[1], 10) : -1;
  }

  _aliveHls(u, headers) {
    const self = this;
    return (async function () {
      const r = await self._safe(() => self._get(u, headers));
      if (!r) {
        return false;
      }
      return self._html(r).indexOf("#EXTM3U") >= 0;
    })();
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

  // Cards: <div class="MovieItem|SlideItem"><a href="..."><div class="poster"
  // data-style="background-image: url(...)">...<div class="title"><h4>T</h4>
  _cards(html, cls) {
    const out = [];
    const seen = {};
    const re = new RegExp(
      '<div class="' + cls + '">\\s*<a href="([^"]+)"[^>]*>([\\s\\S]*?)</a></div>',
      "g"
    );
    let m;
    while ((m = re.exec(html)) !== null) {
      const href = m[1];
      if (seen[href]) {
        continue;
      }
      seen[href] = 1;
      const block = m[2];
      let cover = "";
      const pm = block.match(/data-style="background-image:\s*url\(([^)]+)\)/i);
      if (pm) {
        cover = pm[1];
      }
      let title = "";
      const hm = block.match(/<h4>([\s\S]*?)<\/h4>/i);
      if (hm) {
        title = this._strip(this._decode(hm[1]));
      }
      if (!title) {
        const tm = block.match(/<div class="title">([\s\S]*?)<\/div>/i);
        if (tm) {
          title = this._strip(this._decode(tm[1]));
        }
      }
      if (!title) {
        continue;
      }
      out.push({ url: href, title: title, cover: cover });
    }
    return out;
  }

  // Scope to the EpisodesList block: flat <a> list, ends at first </div>
  _epList(html) {
    const i = String(html).indexOf('class="EpisodesList"');
    if (i < 0) {
      return [];
    }
    const seg = String(html).slice(i);
    const end = seg.indexOf("</div>");
    const block = end > 100 ? seg.slice(0, end) : seg.slice(0, 80000);
    const eps = [];
    const re = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(block)) !== null) {
      const txt = this._strip(m[2]);
      const n = this._epNum(txt);
      if (n < 0) {
        continue;
      }
      const url = this._abs(m[1]);
      if (url.indexOf("/series/") >= 0) {
        continue;
      }
      eps.push({ name: "الحلقة " + n, url: url, _n: n });
    }
    return eps;
  }

  async createFilter() {
    return {};
  }

  async latest(page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    // Full library: WordPress search with an empty query returns every series
    // in the site, paginated (20 per page). /page/N/ always serves the home
    // page on this theme, so it cannot be used for browsing.
    const url = this._host() + "/?s=" + (p > 1 ? "&paged=" + p : "");
    const r = await this._safe(() => this._get(url, { Referer: this._host() + "/" }));
    const html = this._html(r);
    if (!html || html.length < 5000) {
      throw new Error("تعذّر الوصول للموقع مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    let out = this._cards(html, "MovieItem");
    if (out.length === 0) {
      out = this._cards(html, "SlideItem");
    }
    return out;
  }

  async search(kw, page) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const q = encodeURIComponent(String(kw).trim());
    const r = await this._safe(() => this._get(this._host() + "/?s=" + q + (p > 1 ? "&paged=" + p : ""), { Referer: this._host() + "/" }));
    const html = this._html(r);
    let out = [];
    if (html) {
      out = this._cards(html, "MovieItem");
      if (out.length === 0) {
        out = this._cards(html, "SlideItem");
      }
    }
    if (out.length === 0 && p === 1) {
      // Generic fallback: any h1-linked result blocks
      const re = /<h1><a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a><\/h1>/g;
      let m;
      const seen = {};
      while ((m = re.exec(html)) !== null) {
        if (seen[m[1]]) {
          continue;
        }
        seen[m[1]] = 1;
        out.push({ url: this._abs(m[1]), title: this._strip(m[2]), cover: "" });
      }
    }
    return out;
  }

  _seasonNumFrom(text) {
    const m = String(text || "").match(/الموسم[\s\-]*(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  }

  async detail(url) {
    let u = this._abs(String(url).split(/[?#]/)[0]);
    u = u.replace(/\/+$/, "");
    u = u.replace(/\/(watch|download)$/, "");

    const r1 = await this._safe(() => this._get(u, { Referer: this._host() + "/" }));
    let html = this._html(r1);
    if (!html || html.length < 5000) {
      throw new Error("تعذّر فتح صفحة العمل");
    }

    // Prefer the series page (full episode list) linked from the episode page
    let pageUrl = u;
    const sm = html.match(/href=["'](https?:\/\/[^"']*\/series\/[^"']{8,})["']/);
    if (sm && !/\/series\/?$/.test(sm[1])) {
      pageUrl = sm[1];
      const r2 = await this._safe(() => this._get(pageUrl, { Referer: u }));
      const h2 = this._html(r2);
      if (h2 && h2.length > 5000) {
        html = h2;
      } else {
        pageUrl = u;
      }
    }

    let title = "";
    const tm = html.match(/<title>([^<]+)<\/title>/);
    if (tm) {
      title = this._cleanTitle(tm[1]);
    }
    if (!title) {
      const om = html.match(/og:title[^>]+content=["']([^"']+)["']/);
      title = om ? this._strip(om[1]) : "عمل غير معروف";
    }

    let cover = "";
    const cm = html.match(/class=["']singleCover["'][\s\S]{0,600}?url\((https?:[^)]+)\)/);
    if (cm) {
      cover = cm[1];
    }

    let desc = "";
    const dm = html.match(/og:description[^>]+content=["']([^"']+)["']/);
    if (dm) {
      desc = this._decode(dm[1]);
    }

    // Episodes: collect EVERY series page (older seasons sit on later
    // /page/N/ pages) and group by season from the episode slug.
    const seasonOf = function (url2) {
      const d = decodeURIComponent(String(url2 || ""));
      const m = d.match(/الموسم[\s\-]*(\d+)/);
      if (m) {
        return parseInt(m[1], 10);
      }
      const m2 = d.match(/season[\s\-]*(\d+)/i);
      return m2 ? parseInt(m2[1], 10) : 1;
    };
    let eps = this._epList(html);
    const seenUrl = {};
    for (let i = 0; i < eps.length; i++) {
      seenUrl[eps[i].url] = 1;
      eps[i]._s = seasonOf(eps[i].url);
    }
    const isSeries = pageUrl.indexOf("/series/") >= 0;
    // Seasons AJAX: the series page embeds SeasonsList (data-season ids) and
    // loads each season's episodes from Ajaxt/Single/Episodes.php — fetch ALL
    // seasons so opening any season shows the whole series.
    const seasonIds = [];
    {
      const sre = /data-season="(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
      let sm2;
      while ((sm2 = sre.exec(html)) !== null) {
        const lbl = this._strip(sm2[2]);
        const sn = this._seasonNumFrom(lbl) || seasonIds.length + 1;
        seasonIds.push({ id: sm2[1], num: sn, label: lbl });
      }
    }
    const ajaxBase = (html.match(/var AjaxtURL\s*=\s*"([^"]+)"/) || [])[1] || this._host() + "/wp-content/themes/TopAnime/Ajaxt/";
    const postId = (html.match(/post_id:\s*'(\d+)'/) || html.match(/data-stats-post-id="(\d+)"/) || [])[1] || "";
    if (isSeries && seasonIds.length && postId) {
      for (let si = 0; si < seasonIds.length; si++) {
        const sid = seasonIds[si];
        const body = "season=" + encodeURIComponent(sid.id) + "&post_id=" + encodeURIComponent(postId);
        const sr = await this._safe(() =>
          this._post(ajaxBase + "Single/Episodes.php", {
            Referer: pageUrl,
            "Content-Type": "application/x-www-form-urlencoded"
          }, body)
        );
        const sh = this._html(sr);
        if (!sh) {
          continue;
        }
        const re = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(sh)) !== null) {
          const url = this._abs(m[1]);
          if (seenUrl[url] || url.indexOf("/series/") >= 0) {
            continue;
          }
          let n = this._epNum(this._strip(m[2]));
          if (n < 0) {
            n = this._epNum(decodeURIComponent(url));
          }
          if (n < 0) {
            continue;
          }
          seenUrl[url] = 1;
          eps.push({ name: "الحلقة " + n, url: url, _n: n, _s: sid.num });
        }
      }
    }
    if (isSeries && eps.length <= 30) {
      // Fallback: classic pagination for themes without the seasons AJAX.
      for (let pg = 2; pg <= 12; pg++) {
        const base = pageUrl.replace(/\/+$/, "");
        const pr = await this._safe(() => this._get(base + "/page/" + pg + "/", { Referer: pageUrl }));
        const ph = this._html(pr);
        if (!ph || ph.length < 5000) {
          break;
        }
        const more = this._epList(ph);
        if (more.length === 0) {
          break;
        }
        let added = 0;
        for (let k = 0; k < more.length; k++) {
          if (seenUrl[more[k].url]) {
            continue;
          }
          seenUrl[more[k].url] = 1;
          eps.push(more[k]);
          added++;
        }
        if (added === 0) {
          break;
        }
      }
    }

    for (let i = 0; i < eps.length; i++) {
      eps[i]._s = seasonOf(eps[i].url);
    }
    eps.sort(function (a, b) {
      if (a._s !== b._s) {
        return a._s - b._s;
      }
      return a._n - b._n;
    });
    const seasonSet = {};
    for (let i = 0; i < eps.length; i++) {
      seasonSet[eps[i]._s] = 1;
    }
    const multi = Object.keys(seasonSet).length > 1;
    const groups = [];
    const bySeason = {};
    for (let i = 0; i < eps.length; i++) {
      const s = eps[i]._s;
      if (!bySeason[s]) {
        bySeason[s] = [];
      }
      bySeason[s].push({
        name: multi ? "الحلقة " + eps[i]._n + " (الموسم " + s + ")" : eps[i].name,
        url: eps[i].url
      });
    }
    const seasonNums = Object.keys(bySeason)
      .map(function (n) {
        return parseInt(n, 10);
      })
      .sort(function (a, b) {
        return a - b;
      });
    for (let i = 0; i < seasonNums.length; i++) {
      groups.push({
        title: multi ? "الموسم " + seasonNums[i] : "الحلقات",
        urls: bySeason[seasonNums[i]]
      });
    }

    if (groups.length === 0) {
      const gw = html.match(/href=["']([^"']+\/watch)["']/);
      const wurl = gw ? this._abs(gw[1]) : u + "/watch";
      groups.push({ title: "الحلقات", urls: [{ name: "مشاهدة", url: wurl }] });
    }

    return { title: title, cover: cover, desc: desc, episodes: groups };
  }

  async _resolveHost(embUrl) {
    const abs = embUrl.indexOf("//") === 0 ? "https:" + embUrl : embUrl;
    if (/mega\.(nz|io)/.test(abs)) {
      return null;
    }
    const originM = abs.match(/^(https?:\/\/[^\/]+)/);
    const ref = originM ? originM[1] + "/" : this._host() + "/";
    const ph = { Referer: ref, "User-Agent": this._ua() };

    const embRes = await this._safe(() => this._get(abs, { Referer: this._host() + "/" }));
    if (!embRes) {
      return null;
    }
    const emb = this._html(embRes);

    // doodstream family: $.get('/pass_md5/<hash>/<code>') → base + random + ?token=
    const pm = emb.match(/\$\.get\(['"](\/pass_md5\/[^'"]+)['"]/);
    if (pm && originM) {
      const baseRes = await this._safe(() => this._get(originM[1] + pm[1], { Referer: abs }));
      const base = baseRes ? this._html(baseRes).trim() : "";
      if (base && base.indexOf("http") === 0 && base !== "RELOAD") {
        const codeM = abs.match(/\/e\/([^/?#]+)/);
        const code = codeM ? codeM[1] : "";
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        let rnd = "";
        for (let i = 0; i < 10; i++) {
          rnd += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return { type: "mp4", url: base + rnd + "?token=" + code + "&expiry=" + Date.now(), headers: ph };
      }
    }

    const direct = emb.match(/(https?:[^"'\\\s]+\.m3u8[^"'\\\s]*)/);
    if (direct) {
      const u = direct[1].replace(/\\\//g, "/").replace(/&amp;/g, "&");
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
          if (u.indexOf(".m3u8") >= 0) {
            if (await this._aliveHls(u, ph)) {
              return { type: "hls", url: u, headers: ph };
            }
          } else {
            return { type: "mp4", url: u, headers: ph };
          }
        }
        const fm2 = un.match(/https?:[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?/);
        if (fm2) {
          const u = fm2[0].replace(/\\\//g, "/").replace(/&amp;/g, "&");
          return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: ph };
        }
      }
    }

    const mp4 = emb.match(/(https?:[^"'\\\s]+\.mp4[^"'\\\s]*)/);
    if (mp4) {
      const u = mp4[1].replace(/\\\//g, "/");
      return { type: "mp4", url: u, headers: ph };
    }
    return null;
  }

  async watch(url) {
    let epUrl = this._abs(String(url).split(/[?#]/)[0]).replace(/\/+$/, "");
    if (!/\/watch$/.test(epUrl)) {
      epUrl += "/watch";
    }
    const res = await this._safe(() => this._get(epUrl, { Referer: this._host() + "/" }));
    if (!res) {
      throw new Error("تعذّر فتح صفحة المشاهدة — أعد المحاولة بعد دقيقة");
    }
    const html = this._html(res);

    const embeds = [];
    const seen = {};
    const re = /data-watch=["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      const u = m[1];
      if (seen[u]) {
        continue;
      }
      seen[u] = 1;
      embeds.push(u);
    }
    if (embeds.length === 0) {
      const im = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
      if (im) {
        embeds.push(im[1]);
      }
    }
    if (embeds.length === 0) {
      throw new Error("لا توجد سيرفرات لهذه الحلقة");
    }

    const score = function (u) {
      if (/vidmoly/.test(u)) return 0;
      if (/uqload/.test(u)) return 1;
      if (/sendvid|videa/.test(u)) return 2;
      if (/mp4upload/.test(u)) return 3;
      if (/voe|hgcloud|dood/.test(u)) return 4;
      if (/mega\./.test(u)) return 9;
      return 5;
    };
    embeds.sort(function (a, b) {
      return score(a) - score(b);
    });

    const tried = [];
    for (let i = 0; i < embeds.length && i < 10; i++) {
      const om = embeds[i].match(/^https?:\/\/([^\/]+)/);
      tried.push(om ? om[1] : "srv" + i);
      const r = await this._safe(() => this._resolveHost(embeds[i]));
      if (r && r.url) {
        // Only return a link that actually answers; otherwise try next server.
        if (await this._streamOk(r.url, r.headers)) {
          return r;
        }
        tried.push("dead");
        continue;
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
