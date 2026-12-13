import { z } from "zod";

const httpUrl = z.url({ protocol: /^https?$/ }).max(500).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
});

export const MarketSnapshotSchema = z.strictObject({
  topic: z.string().trim().min(2).max(80),
  retrievedAt: z.iso.datetime(),
  profiles: z.array(z.strictObject({
    id: z.string().regex(/^Q[1-9]\d{0,14}$/),
    name: z.string().min(1).max(120),
    description: z.string().max(300),
    website: httpUrl,
    match: z.enum(["industry", "keyword"]),
    inception: z.number().int().min(1700).max(2100).optional(),
    headquarters: z.string().max(100).optional(),
    founders: z.array(z.string().max(100)).max(4),
  })).max(8),
});

export type MarketSnapshot = z.infer<typeof MarketSnapshotSchema>;
export const marketSourceUrl = (id: string) => `https://www.wikidata.org/wiki/${encodeURIComponent(id)}`;
