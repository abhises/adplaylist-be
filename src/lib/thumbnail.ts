import crypto from "node:crypto";
import sharp from "sharp";
import { prisma } from "./prisma.js";
import { uploadFile } from "./storage.js";

// Cards (home page, library, saved…) show ads at a few hundred pixels, but the
// uploads are full-size PNGs of 1–5 MB. Each ad gets a 600px WebP copy
// (~50 KB) for those; ad pages and downloads keep using the original.

const THUMB_WIDTH = 600;

// One image at a time: the server has 1 GB of RAM, shared with another site.
sharp.concurrency(1);

export async function makeThumbnail(input: Buffer) {
  return sharp(input, { animated: false })
    .rotate()
    .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
}

// Makes and saves the ad's thumbnail. Returns its URL, or null when the ad
// has no image.
export async function thumbnailOf(ad: { id: number; photoUrl: string | null; thumbUrl: string | null }) {
  if (ad.thumbUrl) return ad.thumbUrl;
  if (!ad.photoUrl) return null;
  const res = await fetch(ad.photoUrl);
  if (!res.ok) throw new Error(`Couldn't fetch the creative (${res.status})`);
  const buffer = await makeThumbnail(Buffer.from(await res.arrayBuffer()));
  const key = `thumbs/${crypto.randomBytes(8).toString("hex")}.webp`;
  const url = await uploadFile(key, buffer, "image/webp");
  // Only if the image hasn't changed meanwhile (an admin re-uploading it).
  await prisma.ad.updateMany({
    where: { id: ad.id, photoUrl: ad.photoUrl },
    data: { thumbUrl: url },
  });
  return url;
}

// Ads whose thumbnail failed this run, so the worker doesn't retry them in a
// loop (a broken or missing original). Cleared on restart.
const failed = new Set<number>();
let running = false;

// Works through every ad without a thumbnail, one at a time with a short
// pause between, until none are left. Started on boot and after an ad is
// saved; a second call while it runs does nothing.
export function startThumbnailWorker() {
  if (running) return;
  running = true;
  (async () => {
    try {
      for (;;) {
        const ads = await prisma.ad.findMany({
          where: {
            photoUrl: { not: null },
            thumbUrl: null,
            ...(failed.size && { id: { notIn: [...failed] } }),
          },
          select: { id: true, slug: true, photoUrl: true, thumbUrl: true },
          orderBy: [{ featured: "desc" }, { heroPlatforms: "desc" }, { id: "desc" }],
          take: 20,
        });
        if (!ads.length) break;
        for (const ad of ads) {
          try {
            await thumbnailOf(ad);
          } catch (err) {
            failed.add(ad.id);
            console.error(`Thumbnail failed for ${ad.slug}:`, (err as Error).message);
          }
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    } catch (err) {
      console.error("Thumbnail worker stopped:", err);
    } finally {
      running = false;
    }
  })();
}
