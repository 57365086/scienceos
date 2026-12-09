import { BilibiliProvider } from './bilibili.js';
import type { CourseProvider } from './types.js';

const providers: CourseProvider[] = [new BilibiliProvider()];

export function listProviders(): { id: string; name: string }[] {
  return providers.map((p) => ({ id: p.id, name: p.name }));
}

export function getProvider(id: string): CourseProvider | undefined {
  return providers.find((p) => p.id === id);
}

export async function detectProvider(url: string): Promise<CourseProvider | null> {
  for (const p of providers) {
    try {
      if (await p.resolve(url)) return p;
    } catch {
      /* try next provider */
    }
  }
  return null;
}
