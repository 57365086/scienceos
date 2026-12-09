import type { CourseProvider, ProviderMetadata, ProviderVideo } from './types.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

export class BilibiliProvider implements CourseProvider {
  readonly id = 'bilibili';
  readonly name = '哔哩哔哩 Bilibili';

  async resolve(url: string): Promise<{ external_id: string; page?: number } | null> {
    let u = url.trim();
    if (!u) return null;

    // Follow short links (b23.tv / bili2233.cn) to their final video URL.
    if (/^https?:\/\/(b23\.tv|bili2233\.cn)\//i.test(u)) {
      try {
        const res = await fetch(u, { method: 'HEAD', redirect: 'follow', headers: { 'User-Agent': UA } });
        u = res.url || u;
      } catch {
        return null;
      }
    }

    const m = u.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
    if (!m) return null;
    // BV ids are case-sensitive (base58); preserve exactly. av ids are numeric.
    const external_id = /^BV/i.test(m[1]) ? m[1] : m[1].toLowerCase();
    const result: { external_id: string; page?: number } = { external_id };
    const pageMatch = u.match(/[?&]p=(\d+)/i);
    if (pageMatch) result.page = parseInt(pageMatch[1], 10);
    return result;
  }

  async fetchMetadata(external_id: string): Promise<ProviderMetadata> {
    const param = external_id.startsWith('av') ? `aid=${external_id.slice(2)}` : `bvid=${external_id}`;
    const url = `https://api.bilibili.com/x/web-interface/view?${param}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Referer: 'https://www.bilibili.com/' },
    });
    if (!res.ok) throw new Error(`B站接口返回 HTTP ${res.status}`);
    const json = (await res.json()) as {
      code: number;
      message?: string;
      data?: {
        bvid: string;
        title?: string;
        desc?: string;
        pic?: string;
        owner?: { name?: string };
        pages?: { cid?: number; part?: string; duration?: number }[];
      };
    };
    if (json.code !== 0) {
      throw new Error(`B站返回错误：${json.message || json.code}`);
    }
    const d = json.data!;
    const videos: ProviderVideo[] = (d.pages ?? []).map((p, i) => ({
      page: i + 1,
      title: p.part ?? null,
      cid: typeof p.cid === 'number' ? String(p.cid) : null,
      duration_seconds: typeof p.duration === 'number' ? p.duration : null,
    }));
    return {
      provider: this.id,
      external_id: d.bvid, // canonical BV id
      title: d.title ?? '',
      description: d.desc ?? null,
      cover_url: d.pic ?? null,
      author: d.owner?.name ?? null,
      total_pages: videos.length || 1,
      embed_allowed: true, // public videos: embed via official iframe; the player itself reports per-video restrictions.
      videos,
      raw: json,
    };
  }

  buildEmbedUrl(external_id: string, page: number): string {
    return `https://player.bilibili.com/player.html?bvid=${external_id}&page=${page}&high_quality=1&danmaku=0`;
  }
}
