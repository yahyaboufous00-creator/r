// ==JiruHubExtension==
// @name         OtakuArab AR
// @version      v1.2.0
// @author       OpenWork
// @lang         ar
// @license      MIT
// @icon         https://otakuarab.com/logo.png
// @package      otakuarab.com
// @type         bangumi
// @webSite      https://otakuarab.com
// @description  أنمي من OtakuArab: أحدث الحلقات من Firestore، بحث، كل حلقات المسلسل ومواسمه، وتشغيل عبر ok.ru وmp4upload.
// ==/JiruHubExtension==

export default class extends Extension {
  _base() {
    return "https://firestore.googleapis.com/v1/projects/test-738e8/databases/%28default%29/documents";
  }

  _host() {
    return "https://otakuarab.com";
  }

  _ua() {
    return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  }

  _enc(u) {
    return String(u).replace(/[^\x00-\x7F]/g, function (ch) {
      return encodeURIComponent(ch);
    });
  }

  async _safe(fn) {
    try {
      return await fn();
    } catch (e) {
      return null;
    }
  }

  async _get(urlOrPath, headers) {
    const h = {};
    const given = headers || {};
    for (const k in given) h[k] = given[k];
    if (!h["User-Agent"]) h["User-Agent"] = this._ua();
    const url = String(urlOrPath).indexOf("http") === 0 ? urlOrPath : this._base() + urlOrPath;
    h["Miru-Url"] = this._enc(url);
    return this.request("", { headers: h });
  }

  _post(urlOrPath, headers, body) {
    const h = {};
    const src = headers || {};
    for (const k in src) {
      if (Object.prototype.hasOwnProperty.call(src, k)) h[k] = src[k];
    }
    if (!h["User-Agent"]) h["User-Agent"] = this._ua();
    const data = body === undefined || body === null ? "" : String(body);
    const url = String(urlOrPath).indexOf("http") === 0 ? urlOrPath : this._base() + urlOrPath;
    h["Miru-Url"] = this._enc(url);
    return this.request("", { method: "post", headers: h, data: data });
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

  _proxyGet(url) {
    return this._get("https://r.jina.ai/" + url, { "X-Return-Format": "text" });
  }

  async _getJson(url) {
    this.__jlast = "";
    for (let i = 0; i < 3; i++) {
      let res = null;
      try {
        if (i === 0) {
          res = await this._get(url);
        } else {
          res = await this._proxyGet(url);
        }
      } catch (e1) {
        continue;
      }
      if (res !== null && typeof res === "object") {
        return res;
      }
      if (!res) {
        continue;
      }
      const body = String(res);
      this.__jlast = body.slice(0, 120);
      try {
        const j = JSON.parse(body);
        if (j !== null && typeof j === "object") {
          return j;
        }
      } catch (e) {}
    }
    return null;
  }

  _sv(v) {
    if (!v) return "";
    if (v.stringValue !== undefined) return v.stringValue;
    if (v.integerValue !== undefined) return String(v.integerValue);
    if (v.doubleValue !== undefined) return String(v.doubleValue);
    if (v.booleanValue !== undefined) return v.booleanValue ? "1" : "0";
    if (v.arrayValue && v.arrayValue.values) {
      const arr = [];
      for (const x of v.arrayValue.values) arr.push(this._sv(x));
      return arr.join(",");
    }
    return "";
  }

  _num(v, d) {
    const s = this._sv(v);
    const n = Number(s);
    return isNaN(n) ? (d === undefined ? 0 : d) : n;
  }

  _f(fields, key) {
    if (!fields) return "";
    return this._sv(fields[key]);
  }

  async _doc(path) {
    const j = await this._getJson(this._base() + path);
    if (j && j.fields) return j.fields;
    return null;
  }

  // Public catalogue lives in catalogue/chunk_000..N docs (the /animes
  // collection requires auth now). Each item carries imageUrl directly.
  async _walkAnimes() {
    const base = this._base() + "/catalogue";
    const out = [];
    let chunks = 0;
    const meta = await this._getJson(base + "/_meta");
    if (meta && meta.fields) chunks = this._num(meta.fields.chunks, 0);
    if (!chunks || chunks > 40) chunks = 8;
    for (let i = 0; i < chunks; i++) {
      const docId = "chunk_" + ("000" + i).slice(-3);
      const j = await this._getJson(base + "/" + docId);
      const arr =
        j && j.fields && j.fields.items && j.fields.items.arrayValue && j.fields.items.arrayValue.values;
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const it = arr[k];
        if (it && it.mapValue && it.mapValue.fields) out.push(it.mapValue.fields);
      }
    }
    return out;
  }

  async _catalogue() {
    const now = Date.now();
    if (this.__cat && this.__cat.docs && this.__cat.docs.length && now - this.__cat.ts < 600000) {
      return this.__cat.docs;
    }
    const docs = await this._walkAnimes();
    if (docs.length) {
      this.__cat = { docs: docs, ts: now };
    }
    return docs;
  }

  _animeTitle(f) {
    const ar = this._f(f, "AR_Title");
    const en = this._f(f, "EN_Title");
    return ar || en || this._f(f, "JP_Title") || "بدون عنوان";
  }

  _animeCover(f) {
    let u = this._f(f, "imageUrl");
    if (!u) {
      const th = this._f(f, "Thumbnail");
      if (th.indexOf("http") === 0) u = th;
    }
    if (!u) return "";
    const m = u.match(/kitsu-production-media\.s3\.[^/]+\.backblazeb2\.com\/([^?]+)/);
    if (m) return "https://media.kitsu.app/" + m[1];
    return u;
  }

  _animeId(f) {
    return this._f(f, "AnimeId") || this._f(f, "id") || this._f(f, "Id");
  }

  async _animeById(id) {
    if (!id) return null;
    let f = await this._doc("/animes/" + encodeURIComponent(id));
    if (f) return f;
    const docs = await this._catalogue();
    for (const d of docs) {
      if (this._animeId(d) === id) return d;
    }
    return null;
  }

  async _episodesOf(id) {
    if (!id) return [];
    const f = await this._doc("/episodes/" + encodeURIComponent(id));
    if (!f || !f.items || !f.items.arrayValue || !f.items.arrayValue.values) return [];
    const out = [];
    for (const it of f.items.arrayValue.values) {
      if (!it.mapValue || !it.mapValue.fields) continue;
      const ef = it.mapValue.fields;
      const epNum = this._num(ef.epNum, -1);
      const epLabel = this._f(ef, "Episode");
      out.push({
        epNum: epNum >= 0 ? epNum : Number(epLabel) || 0,
        label: epLabel,
        released: this._f(ef, "Released"),
        OKLink: this._f(ef, "OKLink"),
        MALink: this._f(ef, "MALink"),
        GDLink: this._f(ef, "GDLink"),
        FRLink: this._f(ef, "FRLink"),
        eId: this._f(ef, "eId")
      });
    }
    out.sort(function (a, b) {
      return a.epNum - b.epNum;
    });
    return out;
  }

  _parseId(url) {
    const u = decodeURIComponent(String(url));
    let m = u.match(/\/anime\/([^/?#]+)/);
    if (m) return m[1];
    m = u.match(/\/watch\/([^/?#]+)/);
    if (m) return m[1];
    if (u && u.indexOf("/") < 0 && u.indexOf("http") !== 0) return u;
    return "";
  }

  _parseWatch(url) {
    const u = decodeURIComponent(String(url));
    const m = u.match(/\/watch\/([^/?#]+)\/(\d+)/);
    if (m) return { id: m[1], ep: Number(m[2]) };
    return { id: this._parseId(url), ep: -1 };
  }

  async createFilter() {
    return {};
  }

  async _doc2(path) {
    let r = await this._doc(path);
    if (r) return r;
    return await this._doc(path);
  }

  async latest(page) {
    const items = [];
    const p = Math.max(1, parseInt(page, 10) || 1);
    if (p > 1) return await this._browsePage(p, 30);
    const ef = await this._doc2("/feeds/latestEpisodes");
    if (ef && ef.items && ef.items.arrayValue && ef.items.arrayValue.values) {
      for (const it of ef.items.arrayValue.values) {
        if (!it.mapValue || !it.mapValue.fields) continue;
        const row = it.mapValue.fields;
        const epN = this._num(row.episode, 0);
        const af = row.anime && row.anime.mapValue ? row.anime.mapValue.fields : null;
        if (!af) continue;
        const id = this._animeId(af);
        if (!id) continue;
        items.push({
          url: this._host() + "/watch/" + id + "/" + epN,
          title: this._animeTitle(af) + " — الحلقة " + epN,
          cover: this._animeCover(af)
        });
      }
    }
    const af = await this._doc2("/feeds/latestAnime");
    if (af && af.items && af.items.arrayValue && af.items.arrayValue.values) {
      const seen = {};
      for (const x of items) {
        const w = x.url.match(/\/watch\/([^/]+)\//);
        if (w) seen[w[1]] = 1;
      }
      for (const it of af.items.arrayValue.values) {
        if (!it.mapValue || !it.mapValue.fields) continue;
        const f = it.mapValue.fields;
        const id = this._animeId(f);
        if (!id || seen[id]) continue;
        seen[id] = 1;
        items.push({
          url: this._host() + "/anime/" + id,
          title: this._animeTitle(f),
          cover: this._animeCover(f)
        });
      }
    }
    if (!ef && !af) {
      throw new Error("تعذّر الوصول لموقع OtakuArab مؤقتًا — أعد المحاولة بعد دقيقة");
    }
    const need = [];
    const have = {};
    for (const x of items) {
      if (x.cover) continue;
      const m = x.url.match(/\/(?:watch|anime)\/([^/?#]+)/);
      const id = m ? m[1] : "";
      if (!id || have[id]) continue;
      have[id] = 1;
      need.push(id);
    }
    if (need.length) {
      const covers = await this._coversFor(need);
      for (const x of items) {
        if (x.cover) continue;
        const m = x.url.match(/\/(?:watch|anime)\/([^/?#]+)/);
        const id = m ? m[1] : "";
        if (id && covers[id]) x.cover = covers[id];
      }
    }
    return items;
  }

  async _coversFor(ids) {
    const map = {};
    if (!ids || !ids.length) return map;
    const want = {};
    for (let i = 0; i < ids.length; i++) want[ids[i]] = 1;
    const docs = await this._safe(() => this._catalogue());
    if (!docs) return map;
    for (const f of docs) {
      const id = this._animeId(f);
      if (id && want[id]) map[id] = this._animeCover(f);
    }
    return map;
  }

  _norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[̀-͒ـ]/g, "")
      .replace(/[^a-z0-9؀-ۿ\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Whole library: the Firestore catalogue holds every anime on the site.
  async _browsePage(page, per) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const docs = await this._catalogue();
    const start = (p - 1) * per;
    const slice = docs.slice(start, start + per);
    const out = [];
    for (const f of slice) {
      const id = this._animeId(f);
      if (!id) continue;
      out.push({
        url: this._host() + "/anime/" + id,
        title: this._animeTitle(f),
        cover: this._animeCover(f)
      });
    }
    return out;
  }

  async search(query, page, filters) {
    const q = String(query || "").trim();
    const out = [];
    const p = page || 1;
    if (!q) {
      return await this._browsePage(p, 30);
    }
    const per = 20;
    const docs = await this._catalogue();
    const needle = this._norm(q);
    const matched = [];
    for (const f of docs) {
      const hay = this._norm(
        [this._f(f, "EN_Title"), this._f(f, "AR_Title"), this._f(f, "JP_Title"), this._f(f, "Synonyms")].join(" ")
      );
      if (hay.indexOf(needle) >= 0) {
        matched.push({ f: f, hay: hay });
      }
    }
    matched.sort(function (a, b) {
      const aStart = a.hay.indexOf(needle) === 0 ? 0 : 1;
      const bStart = b.hay.indexOf(needle) === 0 ? 0 : 1;
      return aStart - bStart;
    });
    const start = (p - 1) * per;
    const slice = matched.slice(start, start + per);
    for (const row of slice) {
      const f = row.f;
      out.push({
        url: this._host() + "/anime/" + this._animeId(f),
        title: this._animeTitle(f),
        cover: this._animeCover(f)
      });
    }
    return out;
  }

  // Base series name without season/part/subtitle markers: "Tokyo Revengers:
  // Santen Sensou-hen" and "...: Tenjiku-hen" share base "Tokyo Revengers".
  _baseEn(title) {
    let t = String(title || "");
    t = t.split(":")[0];
    t = t.replace(/\(.*?\)/g, " ");
    t = t.replace(/\bseason\s*\d+/gi, " ");
    t = t.replace(/\bpart\s*\d+/gi, " ");
    t = t.replace(/\bvol(ume)?\.?\s*\d+/gi, " ");
    t = t.replace(/\b\d+\s*(st|nd|rd|th)\b/gi, " ");
    t = t.replace(/\b(final|arabic|dubbed|subbed)\b/gi, " ");
    t = t.replace(/\b(19|20)\d{2}\b/g, " ");
    t = t.replace(/\s+/g, " ").trim();
    return t;
  }

  _seasonEn(title) {
    const t = String(title || "").toLowerCase();
    let m = t.match(/season\s*(\d+)/);
    if (m) return parseInt(m[1], 10);
    m = t.match(/part\s*(\d+)/);
    if (m) return parseInt(m[1], 10);
    return 0;
  }

  async _siblingGroups(curId, curEn) {
    const out = [];
    try {
      const baseNorm = this._norm(this._baseEn(curEn));
      if (!baseNorm || baseNorm.length < 2) return out;
      const docs = await this._catalogue();
      const sibs = [];
      for (const f of docs) {
        const sid = this._animeId(f);
        if (!sid || sid === curId) continue;
        const en = this._f(f, "EN_Title") || "";
        if (this._norm(this._baseEn(en)) !== baseNorm) continue;
        sibs.push({ id: sid, en: en, num: this._seasonEn(en) });
      }
      sibs.sort(function (a, b) {
        return (a.num || 99) - (b.num || 99);
      });
      for (let i = 0; i < sibs.length && i < 8; i++) {
        const eps = await this._safe(() => this._episodesOf(sibs[i].id));
        if (!eps || !eps.length) continue;
        const urls = [];
        for (const e of eps) {
          const name = e.epNum > 0 ? "الحلقة " + e.epNum : e.label || "فيلم";
          urls.push({ name: name, url: this._host() + "/watch/" + sibs[i].id + "/" + e.epNum });
        }
        if (!urls.length) continue;
        let sn = this._seasonEn(sibs[i].en);
        if (!sn && this._seasonEn(curEn) > 0) sn = 1;
        const label = sn
          ? "الموسم " + sn
          : String(sibs[i].en).replace(/\s*\((19|20)\d{2}\)\s*$/, "").trim() || "الموسم 1";
        out.push({ title: label, urls: urls });
      }
    } catch (e) {}
    return out;
  }

  async detail(url) {
    const id = this._parseId(url);
    if (!id) throw new Error("تعذّر تحديد الأنمي من الرابط");
    const af = await this._safe(() => this._animeById(id));
    const eps = await this._safe(() => this._episodesOf(id));
    if (!af && (!eps || !eps.length)) throw new Error("الأنمي غير موجود");
    let title = "بدون عنوان";
    let cover = "";
    let desc = "";
    if (af) {
      title = this._animeTitle(af);
      cover = this._animeCover(af);
      desc = this._f(af, "plot") || this._f(af, "Plot") || "";
      const bits = [];
      const type = this._f(af, "Type");
      const st = this._f(af, "Status");
      const sc = this._f(af, "Score");
      const gen = this._f(af, "Genres");
      if (type) bits.push(type);
      if (st) bits.push(st);
      if (sc) bits.push("التقييم " + sc);
      if (gen) bits.push(gen);
      if (bits.length) desc = (desc ? desc + "\n" : "") + bits.join(" • ");
    }
    const urls = [];
    for (const e of eps) {
      const name = e.epNum > 0 ? "الحلقة " + e.epNum : e.label || "فيلم";
      urls.push({ name: name, url: this._host() + "/watch/" + id + "/" + e.epNum });
    }
    const groups = [];
    if (urls.length) {
      groups.push({ title: "الحلقات", urls: urls });
    }
    if (af) {
      const curEn = this._f(af, "EN_Title") || "";
      const sibs = await this._siblingGroups(id, curEn);
      for (let i = 0; i < sibs.length; i++) {
        groups.push(sibs[i]);
      }
    }
    return { title: title, cover: cover, desc: desc, episodes: groups };
  }

  async _alive(url, headers) {
    try {
      const r = await this._get(url, headers || {});
      return r !== null && r !== undefined && String(r).indexOf("403") < 0;
    } catch (e) {
      return false;
    }
  }

  async _resolveOkru(okId) {
    const page = await this._get("https://ok.ru/videoembed/" + encodeURIComponent(okId), {
      Referer: "https://ok.ru/"
    });
    const html = String(page || "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\\u0026/g, "&");
    const hm = html.match(/"ondemandHls":"(https:[^"]+\.m3u8[^"]*)"/);
    if (hm) {
      const u = hm[1];
      const headers = { Referer: "https://ok.ru/", "User-Agent": this._ua() };
      if (await this._alive(u, headers)) return { type: "hls", url: u, headers: headers };
    }
    const vm = html.match(/"videos":\[\{"name":"[^"]+","url":"(https:[^"]+)"/);
    if (vm) {
      const u = vm[1];
      const headers = { Referer: "https://ok.ru/", "User-Agent": this._ua() };
      return { type: "mp4", url: u, headers: headers };
    }
    return null;
  }

  _unpack(packed) {
    const tail = packed.match(/',(\d+),(\d+),'([\s\S]*)'\.split\('\|'\)\)+/);
    if (!tail) return "";
    const radix = parseInt(tail[1], 10);
    const count = parseInt(tail[2], 10);
    const dict = tail[3].split("|");
    const marker = "'," + tail[1] + "," + tail[2] + ",'";
    const start = packed.indexOf("}(");
    const srcStart = start < 0 ? -1 : packed.indexOf("'", start) + 1;
    const srcEnd = packed.indexOf(marker);
    if (srcStart <= 0 || srcEnd < 0) return "";
    let p2 = packed.slice(srcStart, srcEnd).replace(/\\'/g, "'");
    for (let c = count; c >= 0; c--) {
      const val = dict[c];
      if (val) {
        p2 = p2.split(new RegExp("\\b" + c.toString(radix) + "\\b")).join(val);
      }
    }
    return p2;
  }

  async _resolveMp4upload(frId) {
    const embUrl = "https://www.mp4upload.com/embed-" + frId + ".html";
    const embRes = await this._safe(() =>
      this._get(embUrl, { Referer: "https://mp4upload.com/", "User-Agent": this._ua() })
    );
    if (!embRes) return null;
    const emb = String(embRes);
    const headers = { Referer: "https://mp4upload.com/", "User-Agent": this._ua() };
    const dm = emb.match(/(https?:[^"'\\\s]+\.mp4(?:\?[^"'\\\s]*)?)/);
    if (dm) {
      return { type: "mp4", url: dm[1].replace(/\\\//g, "/"), headers: headers };
    }
    const pi = emb.indexOf("eval(function(p,a,c,k,e,d)");
    if (pi >= 0) {
      const un = this._unpack(emb.slice(pi));
      const fm = un.match(/https?:[^"'\\\s]+\.(?:mp4|m3u8)(?:\?[^"'\\\s]*)?/);
      if (fm) {
        const u = fm[0].replace(/\\\//g, "/");
        return { type: u.indexOf(".m3u8") >= 0 ? "hls" : "mp4", url: u, headers: headers };
      }
    }
    return null;
  }

  async watch(url) {
    const w = this._parseWatch(url);
    const id = w.id;
    if (!id) throw new Error("تعذّر تحديد الحلقة من الرابط");
    const eps = await this._safe(() => this._episodesOf(id));
    if (!eps || !eps.length) throw new Error("لا توجد حلقات لهذا الأنمي");
    let target = null;
    for (const e of eps) {
      if (w.ep >= 0 && e.epNum === w.ep) {
        target = e;
        break;
      }
    }
    if (!target) target = eps[eps.length - 1];
    const errors = [];
    if (target.OKLink) {
      const ok = await this._safe(() => this._resolveOkru(target.OKLink));
      if (ok && (await this._streamOk(ok.url, ok.headers))) return ok;
      errors.push("ok.ru:fail");
    }
    if (target.FRLink) {
      const mp = await this._safe(() => this._resolveMp4upload(target.FRLink));
      if (mp && (await this._streamOk(mp.url, mp.headers))) return mp;
      errors.push("mp4upload:fail");
    }
    if (target.MALink) errors.push("mega:skip");
    if (target.GDLink) errors.push("gdrive:skip");
    throw new Error("تعذّر استخراج رابط الفيديو — " + errors.join(" | "));
  }

  async _streamOk(u, headers) {
    const s = String(u || "");
    if (s.indexOf("http") !== 0) {
      return false;
    }
    const h = Object.assign({ Range: "bytes=0-1023" }, headers || {});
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
