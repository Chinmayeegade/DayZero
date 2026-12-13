import { z } from "zod";
import { MarketSnapshotSchema, type MarketSnapshot } from "@/engine/market-evidence";
import { readProviderJson, withProviderQuota } from "@/lib/provider-guard";

const Body = z.strictObject({ topic: z.string().trim().min(2).max(80).regex(/^[\p{L}\p{N} &'’.,()+/-]+$/u) });
const id = /^Q[1-9]\d{0,14}$/;
const endpoint = "https://www.wikidata.org/w/api.php";
const ttl = 60 * 60 * 1000;
const cache = new Map<string, MarketSnapshot>();

interface Entity {
  labels?: { en?: { value?: string } };
  descriptions?: { en?: { value?: string } };
  claims?: Record<string, { rank?: string; mainsnak?: { datavalue?: { value?: unknown } } }[]>;
}

async function request<T>(params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ ...params, format: "json", maxlag: "5" }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": "DAYZERO/1.0 (https://dayzero-sim.netlify.app/)", Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (!response.ok) throw new Error("Public catalog unavailable");
  const data = await response.json();
  if (!data || data.error) throw new Error("Public catalog response unavailable");
  return data as T;
}

function values(entity: Entity, property: string) {
  const claims = (entity.claims?.[property] ?? []).filter((claim) => claim.rank !== "deprecated");
  const preferred = claims.filter((claim) => claim.rank === "preferred");
  return (preferred.length ? preferred : claims).map((claim) => claim.mainsnak?.datavalue?.value);
}

function linked(value: unknown) {
  const item = value as { id?: unknown } | null;
  return typeof item?.id === "string" && id.test(item.id) ? item.id : undefined;
}

async function discover(topic: string, signal: AbortSignal): Promise<MarketSnapshot> {
  const cleaned = topic.replace(/[^\p{L}\p{N}\s]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return { topic, profiles: [], retrievedAt: new Date().toISOString() };
  const result = await request<{ search?: { id: string; label: string }[] }>({ action: "wbsearchentities", search: cleaned, language: "en", limit: "3" }, signal);
  const industry = result.search?.find((item) => id.test(item.id) && item.label.toLowerCase() === cleaned.toLowerCase())?.id;
  const search = (srsearch: string) => request<{ query?: { search?: { title: string }[] } }>({ action: "query", list: "search", srsearch, srnamespace: "0", srlimit: "8", srprop: "", uselang: "en" }, signal);
  const byIndustry = industry ? await search(`haswbstatement:P452=${industry} haswbstatement:P856`) : undefined;
  const industryIds = byIndustry?.query?.search?.map(({ title }) => title).filter((key) => id.test(key)) ?? [];
  const isIndustry = industryIds.length > 0;
  const entries = isIndustry ? industryIds : (await search(`${cleaned} haswbstatement:P856`)).query?.search?.map(({ title }) => title).filter((key) => id.test(key)) ?? [];
  const getEntities = (ids: string[], props: string) => request<{ entities: Record<string, Entity> }>({ action: "wbgetentities", ids: ids.join("|"), props, languages: "en" }, signal);
  const { entities } = entries.length ? await getEntities(entries, "labels|descriptions|claims") : { entities: {} as Record<string, Entity> };
  const lookupIds = [...new Set(Object.values(entities).flatMap((entity) => [...values(entity, "P159").slice(0, 1), ...values(entity, "P112").slice(0, 4)].flatMap((value) => linked(value) ?? [])))].slice(0, 40);
  const locations = lookupIds.length ? (await getEntities(lookupIds, "labels")).entities : {} as Record<string, Entity>;
  const labelFor = (value: unknown) => {
    const key = linked(value);
    return key ? locations[key]?.labels?.en?.value?.slice(0, 100) : undefined;
  };
  const profiles = entries.flatMap((key) => {
    const entity = entities[key];
    const name = entity?.labels?.en?.value;
    if (!entity || !name) return [];
    const description = entity.descriptions?.en?.value ?? "";
    if (/^(academic |scientific )?journal\b|\bwikimedia (list|category)\b/i.test(description)) return [];
    const website = values(entity, "P856").find((value): value is string => typeof value === "string" && /^https?:\/\//i.test(value));
    const date = values(entity, "P571")[0] as { time?: string } | undefined;
    const inception = date?.time?.match(/^\+(\d{4})-/)?.[1];
    const parsed = MarketSnapshotSchema.shape.profiles.element.safeParse({
      id: key, name: name.slice(0, 120), description: description.slice(0, 300), website,
      match: isIndustry && values(entity, "P452").some((value) => linked(value) === industry) ? "industry" : "keyword",
      inception: inception ? Number(inception) : undefined,
      headquarters: labelFor(values(entity, "P159")[0]),
      founders: values(entity, "P112").slice(0, 4).flatMap((value) => labelFor(value) ?? []),
    });
    return parsed.success ? [parsed.data] : [];
  });
  return { topic, profiles, retrievedAt: new Date().toISOString() };
}

export async function POST(req: Request) {
  const raw = await readProviderJson(req, 600);
  if ("response" in raw) return raw.response;
  const body = Body.safeParse(raw.data);
  if (!body.success) return Response.json({ error: "Use a short public market term, such as appointment scheduling." }, { status: 400 });
  return withProviderQuota(req, async (signal) => {
    const key = body.data.topic.toLowerCase();
    const found = cache.get(key);
    if (found && Date.now() - Date.parse(found.retrievedAt) < ttl) return Response.json({ snapshot: found, cached: true });
    try {
      const snapshot = await discover(body.data.topic, AbortSignal.any([signal, AbortSignal.timeout(9_000)]));
      if (cache.size >= 64) cache.delete(cache.keys().next().value!);
      cache.set(key, snapshot);
      return Response.json({ snapshot, cached: false });
    } catch {
      if (found) return Response.json({ snapshot: found, cached: true, stale: true });
      return Response.json({ error: "The public catalog is temporarily unavailable. Your approved evidence is still available." }, { status: 503 });
    }
  });
}
