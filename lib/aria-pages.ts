import type { Detail } from './research';

const origin = 'https://aria.org.uk';
const portfolioPath = /^\/opportunity-spaces\/([a-z0-9-]+)\/(?:([a-z0-9-]+)\/funded-projects|opportunity-seeds)\/?$/;
const entities: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', pound: '£', quot: '"', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', shy: '' };
type Item = Record<string, unknown>;

function decodeEntities(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] !== '#') return Object.hasOwn(entities, name.toLowerCase()) ? entities[name.toLowerCase()] : entity;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : entity;
  });
}

function text(value: unknown): string {
  if (typeof value !== 'string') return '';
  return decodeEntities(value.replace(/<(?:br\b[^>]*|\/(?:p|li|h[2-6]|div))>/gi, '\n').replace(/<[^>]*>/g, ''))
    .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

function record(value: unknown): Item | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Item : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function officialUrl(value: string): URL | undefined {
  try {
    const url = new URL(value, origin);
    if (url.origin === origin && !url.username && !url.password) return url;
  } catch {
    return undefined;
  }
}

export function discoverAriaPages(xml: string): string[] {
  if (!/<urlset(?:\s|>)/i.test(xml)) throw new Error('ARIA sitemap does not contain a URL set.');
  const urls = new Set<string>();
  for (const match of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
    if (!/^https:\/\//i.test(match[1])) continue;
    const url = officialUrl(decodeEntities(match[1]));
    if (url && portfolioPath.test(url.pathname)) urls.add(origin + url.pathname.replace(/\/$/, ''));
  }
  if (!urls.size) throw new Error('ARIA sitemap does not list recognised project portfolios.');
  return [...urls];
}

function pageData(html: string, pathname: string): Item {
  const json = html.match(/<script\b[^>]*\bid\s*=\s*["']__NUXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!json) throw new Error('ARIA portfolio page does not contain public project data.');
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error('ARIA portfolio page returned an unexpected data format.');
  const table: unknown[] = parsed;

  // Nuxt's devalue payload stores each object property or array element as an index in this table.
  const decoded = new Map<number, unknown>();
  const resolving = new Set<number>();
  function resolve(index: unknown): unknown {
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= table.length || resolving.has(index)) return undefined;
    if (decoded.has(index)) return decoded.get(index);
    resolving.add(index);
    const value: unknown = table[index];
    const object = record(value);
    let result = value;
    if (object) result = Object.fromEntries(Object.entries(object).map(([key, next]) => [key, resolve(next)]));
    if (Array.isArray(value)) {
      const [wrapper, target] = value;
      result = typeof wrapper === 'string' && /^(?:Shallow)?(?:Reactive|Ref)$/.test(wrapper) ? resolve(target) : value.map(resolve);
    }
    resolving.delete(index);
    decoded.set(index, result);
    return result;
  }

  const root = record(resolve(0));
  if (typeof root?.path !== 'string' || root.path.replace(/\/$/, '') !== pathname.replace(/\/$/, '')) {
    throw new Error('ARIA returned data for a different page.');
  }
  const body = record(root.body);
  if (!body || !Array.isArray(body.modules)) throw new Error('ARIA portfolio page returned no recognised content modules.');
  return body;
}

function slug(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function shortHash(value: string) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  return (hash >>> 0).toString(36);
}

function splitLead(value: string) {
  const investigator: string[] = [];
  const organisation: string[] = [];
  for (const affiliation of value.replace(/^(?:project|team) lead\s*:\s*/i, '').split(/\s*[;|]\s*/)) {
    if (!affiliation) continue;
    const separator = affiliation.lastIndexOf(',');
    investigator.push(separator < 0 ? affiliation : affiliation.slice(0, separator).trim());
    if (separator >= 0) organisation.push(affiliation.slice(separator + 1).trim());
  }
  return { investigator: investigator.join('; '), organisation: [...new Set(organisation)].join('; ') };
}

function awardAmount(value: string) {
  const match = value.match(/\bAward\s*:\s*(?:(?:c\.|circa|approx\.?|approximately)\s*)?£\s*([\d,]+(?:\.\d+)?)\s*(million|thousand|m\b|k\b)?/i);
  if (!match) return null;
  const unit = match[2]?.toLowerCase()[0];
  const amount = Number(match[1].replaceAll(',', '')) * (unit === 'm' ? 1e6 : unit === 'k' ? 1e3 : 1);
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
}

type Project = { title: string; sourceId?: string; lead: string; status: string; body: string; description?: string; team?: string; url?: string };

function projectCard(value: unknown): Project | undefined {
  const card = record(value);
  if (!card) return undefined;
  const title = text(card.title);
  if (!title) return undefined;
  const status = text(card.label);
  return { title, sourceId: text(card.cardId), lead: text(card.teamLead), status: status === 'Complete' ? 'Completed' : status, body: text(card.text), description: text(card.description), team: text(card.team) };
}

function richTextProject(value: unknown): Project | undefined {
  if (typeof value !== 'string') return undefined;
  const title = text(value.match(/<span\b[^>]*class=["'][^"']*\bh7\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]);
  const body = text(value);
  if (!title || awardAmount(body) === null) return undefined;
  const lead = body.match(/(?:^|\n)Project Lead:\s*(.*?)(?=Award\s*:|\n|$)/i)?.[1]?.trim() || '';
  const agreement = value.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>\s*(?:<[^>]+>\s*)*here\s*(?:<\/[^>]+>\s*)*<\/a>/i)?.[1];
  const source = agreement ? officialUrl(decodeEntities(agreement)) : undefined;
  return { title, lead, status: '', body, url: source?.pathname.toLowerCase().endsWith('.pdf') ? source.href : undefined };
}

export function parseAriaProjects(html: string, url: string): Detail[] {
  const page = officialUrl(url);
  const match = page?.pathname.match(portfolioPath);
  if (!page || !match) throw new Error('Unrecognised ARIA portfolio URL.');
  const portfolioUrl = page.href;
  const body = pageData(html, page.pathname);
  const modules = list(body.modules);
  const header = modules.map(record).find(section => section?.type === 'header');
  const programme = text(header?.title);
  if (!programme) throw new Error('ARIA portfolio is missing its programme or opportunity space title.');
  const space = text(record(body.opportunitySpacesMenu)?.title);
  const isSeed = !match[2];
  const category = isSeed ? 'Opportunity seed' : 'Programme project';
  const portfolio = isSeed ? `${match[1]}-seeds` : match[2];
  const projects = new Map<string, Detail>();

  function visit(next: unknown[], topic = '') {
    for (const value of next) {
      const section = record(value);
      const content = record(section?.data) || section;
      if (section?.type === 'tabs') {
        if (!Array.isArray(content?.tabs)) throw new Error('Unrecognised ARIA project tabs.');
        for (const tab of list(content?.tabs)) {
          const item = record(tab);
          visit(list(item?.modules), text(item?.title));
        }
      }
      if (section?.type === 'creator-cards' && !Array.isArray(content?.items)) throw new Error('Unrecognised ARIA project cards.');
      const award = section?.type === 'rich-text-content' ? richTextProject(content?.text) : undefined;
      const entries = section?.type === 'creator-cards' ? list(content?.items).map(projectCard) : [award];
      for (const entry of entries) {
        if (!entry) continue;
        const key = entry.sourceId || entry.title;
        const id = `aria-${slug(portfolio).slice(0, 45)}-${slug(key).slice(0, 66) || 'project'}-${shortHash(key)}`;
        const amount = awardAmount(entry.body);
        const { investigator, organisation } = splitLead(entry.lead);
        const paragraphs = entry.body.split('\n');
        const abstract = [entry.description, ...paragraphs.filter(line => line !== entry.title && !/^(?:Project Lead|Team Lead|Award|Team|Key team members)\s*:/i.test(line))].filter(Boolean).join('\n\n');
        const technical = [...new Set([entry.lead, entry.team, ...paragraphs.filter(line => /\bAward\s*:|^(?:Team|Key team members)\b/i.test(line))].filter(Boolean))].join('\n');
        projects.set(id, {
          award: {
            fundingSource: 'aria', currency: 'GBP', id, title: entry.title, reference: entry.sourceId || id,
            programme, investigator, organisation, investigatorId: null, investigatorUrl: null, participantRole: '',
            category, status: entry.status, amount, start: '', end: '', url: entry.url || portfolioUrl,
          },
          abstract, technical, impact: '', scheme: programme, call: '', classifications: [...new Set([space, topic].filter(Boolean))],
          outcomes: [], outcomeTotal: 0, outcomesError: false, refresh: '', transferred: false,
        });
      }
    }
  }

  visit(modules);
  return [...projects.values()];
}
