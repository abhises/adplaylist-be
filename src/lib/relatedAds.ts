// "More like this" and previous/next for an ad's page. Worked out here so the
// website gets the handful of ads it shows: it used to download the whole
// library (almost 4 MB) for every ad page, which ran it out of memory
// whenever crawlers came by (the 2026-12-30 outage).
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";
import { splitTags } from "./tags.js";

const RELATED_COUNT = 4;
// New or edited ads may take this long to show up as related.
const INDEX_TTL_MS = 60_000;

// What comparing ads needs, for every ad in library order.
interface IndexedAd {
  id: number;
  slug: string;
  tags: string[];
  categories: string[];
  markets: string[];
}

const strings = (value: Prisma.JsonValue | null, fallback: string) => {
  const list = Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string" && !!v)
    : [];
  return list.length ? list : [fallback];
};

async function loadIndex(): Promise<IndexedAd[]> {
  const ads = await prisma.ad.findMany({
    select: {
      id: true,
      slug: true,
      tags: true,
      category: true,
      categories: true,
      market: true,
      markets: true,
    },
    orderBy: { id: "asc" },
  });
  return ads.map((ad) => ({
    id: ad.id,
    slug: ad.slug,
    tags: splitTags(ad.tags).map((t) => t.toLowerCase()),
    categories: strings(ad.categories, ad.category),
    markets: strings(ad.markets, ad.market),
  }));
}

let cached: { index: Promise<IndexedAd[]>; expires: number } | null = null;

// Shared by requests that arrive together, so a burst loads it once.
function getIndex() {
  if (cached && cached.expires > Date.now()) return cached.index;
  const entry = { index: loadIndex(), expires: Date.now() + INDEX_TTL_MS };
  cached = entry;
  // A failed load isn't kept: the next request tries again.
  entry.index.catch(() => {
    if (cached === entry) cached = null;
  });
  return entry.index;
}

// The ads under "More … ads like this": the ones picked in the ad's CSV, else
// the most alike. Each shared tag counts 2, the same category and the same
// market 1 each. Ads with nothing in common beyond the market aren't "like
// this", so an automatic pick needs a shared tag or the same category.
export function pickRelated(ad: IndexedAd, all: IndexedAd[], pickedSlugs: string[]): IndexedAd[] {
  const picked = pickedSlugs
    .map((slug) => all.find((a) => a.slug === slug))
    .filter((a): a is IndexedAd => !!a && a.id !== ad.id);
  if (picked.length) return picked.slice(0, RELATED_COUNT);

  const tags = new Set(ad.tags);
  const candidates: { a: IndexedAd; score: number; shared: number }[] = [];
  for (const a of all) {
    if (a.id === ad.id) continue;
    const shared = a.tags.filter((t) => tags.has(t)).length;
    const sameCategory = a.categories.some((c) => ad.categories.includes(c));
    if (!shared && !sameCategory) continue;
    const sameMarket = a.markets.some((m) => ad.markets.includes(m));
    candidates.push({ a, shared, score: shared * 2 + (sameCategory ? 1 : 0) + (sameMarket ? 1 : 0) });
  }
  // On a tie, the ad sharing more tags wins: a tag is more specific than a
  // category or market.
  return candidates
    .sort((x, y) => y.score - x.score || y.shared - x.shared)
    .slice(0, RELATED_COUNT)
    .map(({ a }) => a);
}

// Ids only; the caller loads those ads. Null if the ad isn't in the library
// (or was added within the last minute).
export async function relatedAdIds(slug: string, pickedSlugs: string[]) {
  const all = await getIndex();
  const index = all.findIndex((a) => a.slug === slug);
  const ad = all[index];
  if (!ad) return null;
  return {
    prev: all[index - 1]?.id ?? null,
    next: all[index + 1]?.id ?? null,
    related: pickRelated(ad, all, pickedSlugs).map((a) => a.id),
  };
}
