import dns from 'node:dns/promises';
import net from 'node:net';
import type { FoodCategory, WebRecipeCandidate } from '../src/types/diet.ts';
import { inferCategory } from './importParser.ts';

export type SearchProviderPreference = 'auto' | 'tavily' | 'searxng';
export type SearchProviderUsed = 'tavily' | 'searxng';

export interface SearchConfigStatus {
  tavilyConfigured: boolean;
  searxngConfigured: boolean;
  defaultProvider: SearchProviderPreference;
}

export interface SearchRecipesResult {
  summary: string;
  sources: WebRecipeCandidate[];
  providerUsed: SearchProviderUsed;
  fallbackUsed: boolean;
}

export interface ExtractedRecipeDetails {
  title?: string;
  description: string;
  prepMinutes?: number;
  ingredients: { name: string; quantity: number; unit: string; category: FoodCategory }[];
  steps: string[];
  providerUsed: 'json-ld' | 'tavily' | 'youtube-oembed' | 'meta';
}

const REQUEST_TIMEOUT_MS = 9000;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'NutriPianoWeb/1.0 (+https://localhost)';

function getTavilyApiKey(): string | null {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key || key === 'LA_TUA_CHIAVE_TAVILY') return null;
  return key;
}

function getSearxngBaseUrl(): string | null {
  const raw = process.env.SEARXNG_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function getDefaultProvider(): SearchProviderPreference {
  const raw = process.env.SEARCH_PROVIDER?.trim().toLowerCase();
  if (raw === 'tavily' || raw === 'searxng' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

export function getSearchStatus(): SearchConfigStatus {
  return {
    tavilyConfigured: Boolean(getTavilyApiKey()),
    searxngConfigured: Boolean(getSearxngBaseUrl()),
    defaultProvider: getDefaultProvider(),
  };
}

function isYoutubeUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
  } catch {
    return false;
  }
}

function cleanHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80:')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Sono consentiti solo link http o https.');
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Indirizzo locale o non consentito.');
  }
  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    throw new Error('Indirizzo di rete privata non consentito.');
  }
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (records.length === 0) {
      throw new Error('Impossibile risolvere il dominio indicato.');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Indirizzo di rete privata non consentito.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('non consentito')) {
      throw err;
    }
    throw new Error('Dominio non raggiungibile o non valido.');
  }
  return parsed;
}

// =========================================================================
// Tavily Search
// =========================================================================

async function searchWithTavily(params: {
  apiKey: string;
  query: string;
  mealType?: string;
  sourceFilter: 'all' | 'youtube' | 'web';
}): Promise<WebRecipeCandidate[]> {
  const parts = ['ricetta', params.query];
  if (params.mealType && !params.query.toLowerCase().includes(params.mealType.toLowerCase())) {
    parts.push(params.mealType);
  }
  if (params.sourceFilter === 'youtube' && !/video|youtube/i.test(params.query)) {
    parts.push('video');
  }
  const searchQuery = parts.join(' ').trim();

  const body: Record<string, unknown> = {
    api_key: params.apiKey,
    query: searchQuery,
    search_depth: 'basic',
    max_results: 8,
    include_answer: false,
  };
  if (params.sourceFilter === 'youtube') {
    body.include_domains = ['youtube.com', 'youtu.be'];
  } else if (params.sourceFilter === 'web') {
    body.exclude_domains = ['youtube.com', 'youtu.be'];
  }

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Tavily ha risposto con errore ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }

  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };

  const seen = new Set<string>();
  const sources: WebRecipeCandidate[] = [];
  for (const item of data.results ?? []) {
    const safeUrl = cleanHttpUrl(item.url);
    if (!safeUrl || seen.has(safeUrl)) continue;
    const isYt = isYoutubeUrl(safeUrl);
    if (params.sourceFilter === 'youtube' && !isYt) continue;
    if (params.sourceFilter === 'web' && isYt) continue;
    seen.add(safeUrl);
    sources.push({
      title: String(item.title || new URL(safeUrl).hostname.replace(/^www\./, '')).trim().slice(0, 140),
      url: safeUrl,
      sourceType: isYt ? 'youtube' : 'web',
      snippet: typeof item.content === 'string' ? item.content.replace(/\s+/g, ' ').trim().slice(0, 220) : undefined,
    });
  }
  return sources.slice(0, 8);
}

// =========================================================================
// SearXNG Search (self-hosted su Synology NAS)
// =========================================================================

async function searchWithSearxng(params: {
  baseUrl: string;
  query: string;
  mealType?: string;
  sourceFilter: 'all' | 'youtube' | 'web';
}): Promise<WebRecipeCandidate[]> {
  const parts = ['ricetta', params.query];
  if (params.mealType && !params.query.toLowerCase().includes(params.mealType.toLowerCase())) {
    parts.push(params.mealType);
  }
  if (params.sourceFilter === 'youtube') {
    parts.push('site:youtube.com');
  } else if (params.sourceFilter === 'web') {
    parts.push('-site:youtube.com');
  }
  const q = parts.join(' ').trim();

  const endpoint = new URL(`${params.baseUrl}/search`);
  endpoint.searchParams.set('q', q);
  endpoint.searchParams.set('format', 'json');
  endpoint.searchParams.set('language', 'it-IT');
  if (params.sourceFilter === 'youtube') {
    endpoint.searchParams.set('categories', 'videos,general');
  }

  const res = await fetch(endpoint.toString(), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`SearXNG ha risposto con errore ${res.status}. Verifica che formats: [html, json] sia attivo in searxng/settings.yml.`);
  }

  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };

  const seen = new Set<string>();
  const sources: WebRecipeCandidate[] = [];
  for (const item of data.results ?? []) {
    const safeUrl = cleanHttpUrl(item.url);
    if (!safeUrl || seen.has(safeUrl)) continue;
    const isYt = isYoutubeUrl(safeUrl);
    if (params.sourceFilter === 'youtube' && !isYt) continue;
    if (params.sourceFilter === 'web' && isYt) continue;
    seen.add(safeUrl);
    sources.push({
      title: String(item.title || new URL(safeUrl).hostname.replace(/^www\./, '')).trim().slice(0, 140),
      url: safeUrl,
      sourceType: isYt ? 'youtube' : 'web',
      snippet: typeof item.content === 'string' ? item.content.replace(/\s+/g, ' ').trim().slice(0, 220) : undefined,
    });
  }
  return sources.slice(0, 8);
}

// =========================================================================
// Orchestrazione ricerca con fallback automatico Tavily <-> SearXNG
// =========================================================================

export async function searchWebRecipes(params: {
  query: string;
  mealType?: string;
  sourceFilter?: 'all' | 'youtube' | 'web';
  provider?: SearchProviderPreference;
}): Promise<SearchRecipesResult> {
  const sourceFilter = params.sourceFilter ?? 'all';
  const requested = params.provider ?? getDefaultProvider();
  const tavilyKey = getTavilyApiKey();
  const searxngUrl = getSearxngBaseUrl();

  const order: SearchProviderUsed[] = [];
  if (requested === 'tavily') {
    if (!tavilyKey) {
      throw new Error('Tavily non è configurato: imposta TAVILY_API_KEY nel file .env del server.');
    }
    order.push('tavily');
  } else if (requested === 'searxng') {
    if (!searxngUrl) {
      throw new Error('SearXNG non è configurato: imposta SEARXNG_URL nel file .env (es. http://searxng:8080).');
    }
    order.push('searxng');
  } else {
    // Modalità automatica: prima Tavily (se configurato), poi fallback SearXNG
    if (tavilyKey) order.push('tavily');
    if (searxngUrl) order.push('searxng');
  }

  if (order.length === 0) {
    throw new Error(
      'Nessun motore di ricerca configurato. Imposta TAVILY_API_KEY e/o SEARXNG_URL nel file .env sul tuo Synology NAS.'
    );
  }

  const errors: string[] = [];
  for (let i = 0; i < order.length; i += 1) {
    const provider = order[i];
    try {
      const sources =
        provider === 'tavily'
          ? await searchWithTavily({
              apiKey: tavilyKey!,
              query: params.query,
              mealType: params.mealType,
              sourceFilter,
            })
          : await searchWithSearxng({
              baseUrl: searxngUrl!,
              query: params.query,
              mealType: params.mealType,
              sourceFilter,
            });

      if (sources.length > 0 || i === order.length - 1) {
        const label = provider === 'tavily' ? 'Tavily' : 'SearXNG';
        const fallbackNote =
          i > 0 ? ' (fallback automatico dopo indisponibilità del motore principale)' : '';
        return {
          summary:
            sources.length > 0
              ? `Trovati ${sources.length} risultati tramite ${label}${fallbackNote}.`
              : `Nessun risultato trovato tramite ${label} per questa ricerca.`,
          sources,
          providerUsed: provider,
          fallbackUsed: i > 0,
        };
      }
    } catch (err) {
      errors.push(`${provider}: ${(err as Error).message}`);
    }
  }

  throw new Error(
    errors.length > 0
      ? `Ricerca non riuscita (${errors.join(' · ')})`
      : 'Nessun motore di ricerca disponibile al momento.'
  );
}

// =========================================================================
// Estrazione dettagli ricetta (JSON-LD Schema.org / YouTube oEmbed / Tavily Extract)
// =========================================================================

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' '));
}

function parseIsoDurationMinutes(raw: unknown): number | undefined {
  if (typeof raw !== 'string') return undefined;
  const m = raw.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return undefined;
  const days = Number(m[1] || 0);
  const hours = Number(m[2] || 0);
  const mins = Number(m[3] || 0);
  const total = days * 1440 + hours * 60 + mins;
  return total > 0 ? total : undefined;
}

const KNOWN_UNITS = ['kg', 'gr', 'g', 'ml', 'cl', 'dl', 'l', 'cucchiai', 'cucchiaio', 'cucchiaini', 'cucchiaino', 'pz', 'fette', 'fetta', 'spicchi', 'spicchio', 'tazza', 'tazze', 'qb', 'q.b.'];

function parseIngredientLine(rawLine: string): {
  name: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
} | null {
  const line = stripTags(rawLine).replace(/^[-•*·]+\s*/, '').trim();
  if (!line || line.length > 180) return null;

  // Es. "150 g petto di pollo" oppure "2 cucchiai di olio evo"
  const m1 = line.match(/^(\d+(?:[.,]\d+)?)\s*(kg|gr\.?|g|ml|cl|dl|l|cucchiai|cucchiaio|cucchiaini|cucchiaino|pz|fette|fetta|spicchi|spicchio|tazza|tazze)\b\s*(?:di\s+)?(.+)$/i);
  if (m1) {
    const qty = Number(m1[1].replace(',', '.'));
    const unitRaw = m1[2].toLowerCase().replace(/\.$/, '');
    const unit = unitRaw === 'gr' ? 'g' : unitRaw;
    const name = m1[3].trim().slice(0, 140);
    if (name) {
      return {
        name,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        unit,
        category: inferCategory(name),
      };
    }
  }

  // Es. "Petto di pollo 150 g" oppure "Uova 2"
  const m2 = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(kg|gr\.?|g|ml|cl|dl|l|cucchiai|cucchiaio|cucchiaini|cucchiaino|pz)?$/i);
  if (m2) {
    const name = m2[1].trim().replace(/[,:;-]+$/, '').trim().slice(0, 140);
    const qty = Number(m2[2].replace(',', '.'));
    const unitRaw = (m2[3] || 'pz').toLowerCase().replace(/\.$/, '');
    const unit = KNOWN_UNITS.includes(unitRaw) ? (unitRaw === 'gr' ? 'g' : unitRaw) : 'pz';
    if (name && name.length >= 2) {
      return {
        name,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        unit,
        category: inferCategory(name),
      };
    }
  }

  // Es. "2 uova"
  const m3 = line.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/);
  if (m3) {
    const qty = Number(m3[1].replace(',', '.'));
    const name = m3[2].trim().slice(0, 140);
    if (name) {
      return {
        name,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
        unit: 'pz',
        category: inferCategory(name),
      };
    }
  }

  return {
    name: line.slice(0, 140),
    quantity: 1,
    unit: 'q.b.',
    category: inferCategory(line),
  };
}

function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeNode(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node !== 'object') return null;
  const obj = node as Record<string, unknown>;
  const rawType = obj['@type'];
  const types = Array.isArray(rawType) ? rawType : [rawType];
  if (types.some((t) => typeof t === 'string' && t.toLowerCase().includes('recipe'))) {
    return obj;
  }
  if (Array.isArray(obj['@graph'])) {
    return findRecipeNode(obj['@graph']);
  }
  return null;
}

function extractStepsFromInstructions(raw: unknown): string[] {
  const out: string[] = [];
  const visit = (item: unknown) => {
    if (!item) return;
    if (typeof item === 'string') {
      const cleaned = stripTags(item);
      if (cleaned.length >= 6) out.push(cleaned.slice(0, 500));
      return;
    }
    if (Array.isArray(item)) {
      for (const el of item) visit(el);
      return;
    }
    if (typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (typeof obj.text === 'string') {
        visit(obj.text);
      } else if (Array.isArray(obj.itemListElement)) {
        visit(obj.itemListElement);
      } else if (typeof obj.name === 'string' && obj.name.length > 20) {
        visit(obj.name);
      }
    }
  };
  visit(raw);
  return out.slice(0, 16);
}

function extractMeta(html: string, attrName: string, attrVal: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]*${attrName}=["']${attrVal}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const reRev = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${attrVal}["'][^>]*>`,
    'i'
  );
  const match = html.match(re) || html.match(reRev);
  return match?.[1] ? decodeHtmlEntities(match[1]) : undefined;
}

function parseRecipeFromHtml(html: string): {
  title?: string;
  description?: string;
  prepMinutes?: number;
  ingredients: { name: string; quantity: number; unit: string; category: FoodCategory }[];
  steps: string[];
  hasJsonLd: boolean;
} {
  const scriptRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const json = JSON.parse(match[1].trim());
      const recipe = findRecipeNode(json);
      if (recipe) {
        const ingredients = (Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient : [])
          .map((item) => (typeof item === 'string' ? parseIngredientLine(item) : null))
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .slice(0, 25);

        const steps = extractStepsFromInstructions(recipe.recipeInstructions);
        const totalMin = parseIsoDurationMinutes(recipe.totalTime);
        const prepMin = parseIsoDurationMinutes(recipe.prepTime);
        const cookMin = parseIsoDurationMinutes(recipe.cookTime);
        const prepMinutes = totalMin ?? (prepMin || cookMin ? (prepMin ?? 0) + (cookMin ?? 0) : undefined);

        return {
          title: typeof recipe.name === 'string' ? stripTags(recipe.name).slice(0, 150) : undefined,
          description:
            typeof recipe.description === 'string' ? stripTags(recipe.description).slice(0, 400) : undefined,
          prepMinutes,
          ingredients,
          steps,
          hasJsonLd: true,
        };
      }
    } catch {
      // ignora blocchi ld+json non validi
    }
  }

  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return {
    title: extractMeta(html, 'property', 'og:title') || (titleTag ? stripTags(titleTag).slice(0, 150) : undefined),
    description:
      extractMeta(html, 'property', 'og:description') ||
      extractMeta(html, 'name', 'description') ||
      undefined,
    ingredients: [],
    steps: [],
    hasJsonLd: false,
  };
}

function parseRecipeHeuristicallyFromText(rawText: string): {
  ingredients: { name: string; quantity: number; unit: string; category: FoodCategory }[];
  steps: string[];
  description?: string;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l.length < 400);

  const ingredients: { name: string; quantity: number; unit: string; category: FoodCategory }[] = [];
  const steps: string[] = [];
  let section: 'none' | 'ingredients' | 'steps' = 'none';

  for (const line of lines) {
    const clean = line.replace(/^#+\s*/, '').replace(/\*+/g, '').trim();
    if (/^ingredienti\b/i.test(clean)) {
      section = 'ingredients';
      continue;
    }
    if (/^(procedimento|preparazione|istruzioni|come preparar|step)\b/i.test(clean)) {
      section = 'steps';
      continue;
    }
    if (section === 'ingredients' && /^[-•*]|^\d/.test(line) && ingredients.length < 20) {
      const parsed = parseIngredientLine(clean);
      if (parsed) ingredients.push(parsed);
    } else if (section === 'steps' && clean.length >= 20 && steps.length < 12) {
      steps.push(clean.replace(/^\d+[.)]\s*/, '').slice(0, 500));
    }
  }

  const firstParagraph = lines.find((l) => l.length >= 40 && !/^#|^[-•*]/.test(l));
  return {
    ingredients,
    steps,
    description: firstParagraph ? firstParagraph.slice(0, 380) : undefined,
  };
}

async function fetchYoutubeOEmbed(url: string): Promise<{ title?: string; author?: string } | null> {
  try {
    const oembedUrl = new URL('https://www.youtube.com/oembed');
    oembedUrl.searchParams.set('url', url);
    oembedUrl.searchParams.set('format', 'json');
    const res = await fetch(oembedUrl.toString(), {
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': USER_AGENT },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: data.title?.trim().slice(0, 150),
      author: data.author_name?.trim().slice(0, 100),
    };
  } catch {
    return null;
  }
}

async function extractWithTavily(apiKey: string, url: string): Promise<string | null> {
  try {
    const res = await fetch('https://api.tavily.com/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, urls: [url] }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: Array<{ raw_content?: string }> };
    const text = data.results?.[0]?.raw_content;
    return typeof text === 'string' && text.trim() ? text : null;
  } catch {
    return null;
  }
}

export async function extractRecipeDetailsFromUrl(params: {
  url: string;
  title?: string;
}): Promise<ExtractedRecipeDetails> {
  const parsedUrl = await assertSafeExternalUrl(params.url);
  const safeUrl = parsedUrl.toString();

  // Caso 1: Video YouTube (oEmbed gratuito senza API key)
  if (isYoutubeUrl(safeUrl)) {
    const meta = await fetchYoutubeOEmbed(safeUrl);
    return {
      title: meta?.title || params.title,
      description: meta?.author
        ? `Video ricetta del canale ${meta.author} su YouTube.`
        : 'Video ricetta salvata da YouTube. Guarda il video per seguire il procedimento passo dopo passo.',
      ingredients: [],
      steps: [],
      providerUsed: 'youtube-oembed',
    };
  }

  // Caso 2: Pagina web di ricette -> lettura HTML sicura e parser JSON-LD Schema.org
  try {
    const res = await fetch(safeUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'it-IT,it;q=0.9,en;q=0.5',
      },
    });
    if (res.ok) {
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        const html = (await res.text()).slice(0, MAX_HTML_BYTES);
        const parsed = parseRecipeFromHtml(html);
        if (parsed.hasJsonLd && (parsed.ingredients.length > 0 || parsed.steps.length > 0)) {
          return {
            title: parsed.title || params.title,
            description: parsed.description || 'Ricetta importata automaticamente dalla pagina web.',
            prepMinutes: parsed.prepMinutes,
            ingredients: parsed.ingredients,
            steps: parsed.steps,
            providerUsed: 'json-ld',
          };
        }
        // Fallback Tavily Extract se configurato e la pagina non espone Schema.org JSON-LD
        const tavilyKey = getTavilyApiKey();
        if (tavilyKey) {
          const rawContent = await extractWithTavily(tavilyKey, safeUrl);
          if (rawContent) {
            const heur = parseRecipeHeuristicallyFromText(rawContent);
            return {
              title: parsed.title || params.title,
              description: heur.description || parsed.description || 'Dettagli estratti tramite Tavily.',
              ingredients: heur.ingredients,
              steps: heur.steps,
              providerUsed: 'tavily',
            };
          }
        }
        return {
          title: parsed.title || params.title,
          description: parsed.description || 'Anteprima importata dal link web.',
          ingredients: [],
          steps: [],
          providerUsed: 'meta',
        };
      }
    }
  } catch {
    // continua con eventuale fallback Tavily Extract
  }

  const tavilyKey = getTavilyApiKey();
  if (tavilyKey) {
    const rawContent = await extractWithTavily(tavilyKey, safeUrl);
    if (rawContent) {
      const heur = parseRecipeHeuristicallyFromText(rawContent);
      return {
        title: params.title,
        description: heur.description || 'Contenuto estratto tramite Tavily.',
        ingredients: heur.ingredients,
        steps: heur.steps,
        providerUsed: 'tavily',
      };
    }
  }

  throw new Error('Impossibile leggere automaticamente i dettagli da questo link.');
}
