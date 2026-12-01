import { discoverAriaPages, parseAriaProjects } from './aria-pages';
import { RequestError } from './gtr';
import type { Detail, Filters, SearchResult } from './research';

const INDEX_URL = 'https://aria.org.uk/sitemap.xml';
const PORTFOLIO_URL = 'https://aria.org.uk/opportunity-spaces';
const PAGE_SIZE = 20;
const CACHE_DURATION = 30 * 60 * 1000;
const FETCH_CONCURRENCY = 6;
const CATEGORIES = ['', 'Programme project', 'Opportunity seed'];
const STATUSES = ['', 'Active', 'Completed', 'Boosted', 'Closed'];

type Directory = {
  projects: Map<string, Detail>;
  programmes: string[];
  fetchedAt: string;
  validUntil: number;
};

let cachedDirectory: Directory | undefined;
let directoryRequest: Promise<Directory> | undefined;

export function parseAriaFilters(params: URLSearchParams): Filters {
  const query = (params.get('q') || '').trim();
  const programme = (params.get('programme') || '').trim();
  const category = params.get('category') || '';
  const status = params.get('status') || '';
  const sort = params.get('sort') || 'relevance';
  const page = Number(params.get('page') || 1);

  if (query.length > 240 || programme.length > 160 || !Number.isInteger(page) || page < 1 || page > 500) {
    throw new RequestError('检索条件超出范围。');
  }
  if (!CATEGORIES.includes(category) || !STATUSES.includes(status) || !['relevance', 'value'].includes(sort) ||
      params.get('person') || params.get('organisation') || params.get('institution')) {
    throw new RequestError('ARIA 筛选条件无效。');
  }
  return {
    source: 'aria', query, programme, category, status, sort, page,
    from: 2023, to: new Date().getUTCFullYear(), person: '', organisation: '', institution: '',
  };
}

async function download(url: string, accept: string): Promise<string> {
  const response = await fetch(url, {
    headers: { Accept: accept },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`ARIA returned HTTP ${response.status} for ${url}`);
  return response.text();
}

async function loadDirectory(): Promise<Directory> {
  try {
    const pages = discoverAriaPages(await download(INDEX_URL, 'application/xml, text/xml'));
    if (pages.length === 0) throw new Error('ARIA sitemap has no project pages');

    const projects = new Map<string, Detail>();
    for (let offset = 0; offset < pages.length; offset += FETCH_CONCURRENCY) {
      const batch = await Promise.all(pages.slice(offset, offset + FETCH_CONCURRENCY).map(async (url) =>
        parseAriaProjects(await download(url, 'text/html'), url),
      ));
      for (const project of batch.flat()) {
        if (!validAriaId(project.award.id)) throw new Error(`Invalid ARIA project ID: ${project.award.id}`);
        projects.set(project.award.id, project);
      }
    }
    if (projects.size === 0) throw new Error('ARIA project pages contain no projects');

    const programmes = [...new Set([...projects.values()].flatMap(({ award }) => award.programme ? [award.programme] : []))];
    programmes.sort((a, b) => a.localeCompare(b, 'en'));
    return { projects, programmes, fetchedAt: new Date().toISOString(), validUntil: Date.now() + CACHE_DURATION };
  } catch (error) {
    console.warn('Unable to load ARIA project directory', error);
    throw new RequestError('ARIA 项目目录暂时无法读取，请稍后重试。', 502);
  }
}

function directory(): Promise<Directory> {
  if (cachedDirectory && Date.now() < cachedDirectory.validUntil) return Promise.resolve(cachedDirectory);
  directoryRequest ??= loadDirectory()
    .then((loaded) => (cachedDirectory = loaded))
    .finally(() => { directoryRequest = undefined; });
  return directoryRequest;
}

export function validAriaId(id: unknown): id is string {
  return typeof id === 'string' && /^aria-[a-z0-9][a-z0-9-]{0,127}$/.test(id);
}

export async function detailAria(id: string): Promise<Detail> {
  const project = (await directory()).projects.get(id);
  if (!project) throw new RequestError('未找到该 ARIA 项目。', 404);
  return project;
}

export async function searchAria(filters: Filters): Promise<SearchResult> {
  const { projects, programmes, fetchedAt } = await directory();
  const words = filters.query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = [...projects.values()].flatMap(({ award, abstract }) => {
    if ((filters.programme && award.programme !== filters.programme) ||
        (filters.category && award.category !== filters.category) ||
        (filters.status && award.status !== filters.status)) return [];

    const title = award.title.toLowerCase();
    const labels = [title, award.programme, award.organisation, award.investigator].join(' ').toLowerCase();
    const searchable = `${labels} ${abstract.toLowerCase()}`;
    if (!words.every((word) => searchable.includes(word))) return [];

    const score = words.reduce((sum, word) => sum + (title.includes(word) ? 3 : labels.includes(word) ? 1 : 0), 0);
    return [{ award, score }];
  });

  matches.sort((a, b) => {
    if (filters.sort === 'value') {
      const difference = (b.award.amount ?? -1) - (a.award.amount ?? -1);
      if (difference) return difference;
    }
    return b.score - a.score || a.award.title.localeCompare(b.award.title, 'en') || a.award.id.localeCompare(b.award.id);
  });

  const total = matches.length;
  const pages = Math.ceil(total / PAGE_SIZE);
  const page = Math.min(filters.page, pages || 1);
  const offset = (page - 1) * PAGE_SIZE;
  return {
    awards: matches.slice(offset, offset + PAGE_SIZE).map(({ award }) => award),
    total, pages, page, filters, programmes, refresh: '', fetchedAt,
    source: PORTFOLIO_URL, researcher: null, organisation: null, series: [], statisticsBasis: 'unavailable',
  };
}
