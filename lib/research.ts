export const EU_CATEGORIES = ['RIA','IA','CSA','ERC-STG','ERC-COG','ERC-ADG','ERC-SYG','MSCA-IF','MSCA-ITN','HORIZON-RIA','HORIZON-IA','HORIZON-CSA','HORIZON-ERC','HORIZON-ERC-POC','HORIZON-EIC','HORIZON-EIC-ACC','HORIZON-TMA-MSCA-PF-EF','HORIZON-TMA-MSCA-PF-GF','HORIZON-TMA-MSCA-DN'];
export const UKRI_COUNCILS = ['AHRC', 'BBSRC', 'EPSRC', 'ESRC', 'MRC', 'NERC', 'STFC', 'INNOVATE UK'] as const;
export type UkriCouncil = typeof UKRI_COUNCILS[number];
export type FundingSource = 'epsrc' | 'ukri' | 'eu' | 'aria';
export function isUkriSource(source?: FundingSource): source is 'epsrc' | 'ukri' {
  return source === 'epsrc' || source === 'ukri';
}
export type Award = {
  fundingSource?: FundingSource; funder?: string; currency?: 'GBP' | 'EUR'; programme?: string; acronym?: string; country?: string; coordinatorId?: string | null;
  id: string; title: string; reference: string; organisation: string; investigator: string;
  investigatorId: string | null; investigatorUrl: string | null; participantRole: string; organisationRole?: string;
  category: string; status: string; amount: number | null; start: string; end: string; url: string;
};
export type Filters = { query: string; category: string; status: string; from: number; to: number; sort: string; page: number; person: string; source?: FundingSource; funder?: UkriCouncil | ''; programme?: string; organisation?: string; institution?: string };
export type Researcher = { id: string; name: string; url: string };
export type DirectoryEntry = Researcher & { region: string; reference: string };
export type DirectoryResult = { items: DirectoryEntry[]; total: number; page: number; pages: number };
export type InvestigatorGroup = { key: string; id: string | null; name: string; kind: 'person' | 'organisation'; awards: Award[] };
export function groupByInvestigator(awards: Award[]): InvestigatorGroup[] {
  const groups = new Map<string, InvestigatorGroup>();
  for (const award of awards) {
    const kind = award.fundingSource === 'eu' ? 'organisation' : 'person';
    const id = (kind === 'organisation' ? award.coordinatorId : award.fundingSource === 'aria' ? null : award.investigatorId) || null;
    const key = id ? kind + ':' + id.toLowerCase() : 'award:' + award.id;
    if (!groups.has(key)) groups.set(key, { key, id, kind, name: (kind === 'organisation' ? award.organisation : award.investigator) || '负责人未公开', awards: [] });
    groups.get(key)!.awards.push(award);
  }
  return [...groups.values()];
}
export type YearCount = { year: number; count: number; baseline: number; share: number | null; partial: boolean };
export type SearchResult = {
  awards: Award[]; total: number; pages: number; page: number; refresh: string;
  series: YearCount[]; filters: Filters; source: string; fetchedAt: string;
  statisticsBasis?: 'start-year' | 'unavailable'; programmes?: string[]; categories?: string[];
  researcher: Researcher | null; organisation?: Researcher | null;
};
export type Outcome = { title: string; type: string; description: string; url: string; date: string; detail: string };
export type Detail = { award: Award; abstract: string; technical: string; impact: string; scheme: string; call: string;
  participants?: {id:string;name:string;country:string;role:string}[];
  classifications: string[]; outcomes: Outcome[]; outcomeTotal: number; outcomesError: boolean; refresh: string; transferred: boolean };
export const TOPICS = [
  ['全部主题', ''], ['人工智能', 'artificial intelligence'], ['材料', 'materials'], ['能源', 'energy'],
  ['量子', 'quantum'], ['机器人', 'robotics'], ['工程', 'engineering'], ['医疗技术', 'healthcare'],
  ['通信', 'communications'], ['数学', 'mathematics'], ['物理', 'physics'], ['可持续制造', 'manufacturing'],
  ['安全与韧性', 'security'], ['基础设施', 'infrastructure'],
] as const;
export const CATEGORIES = ['Research Grant', 'Fellowship', 'Research and Innovation', 'Training Grant', 'Studentship'];
export function money(n: number | null, currency: 'GBP' | 'EUR' = 'GBP') {
  if (n === null) return '金额未公开';
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 0, notation: n >= 1e6 ? 'compact' : 'standard' }).format(n);
}
export function csv(awards: Award[]) {
  const rows: (string | number | null)[][] = [
    ['Funding source', 'Grant reference', 'Title', 'Organisation', 'Coordinator ID (EU)', 'Country', 'Investigator', 'Investigator UKRI ID', 'Investigator source', 'Filtered researcher role', 'Filtered organisation role', 'Category', 'Programme', 'Status', 'Start', 'End', 'Funded amount (not expenditure)', 'Currency', 'Source', 'UKRI funder'],
    ...awards.map(a => {
      const source = a.fundingSource || 'epsrc';
      const funder = isUkriSource(source) ? a.funder || (source === 'epsrc' ? 'EPSRC' : '') : '';
      return [source, a.reference, a.title, a.organisation, a.coordinatorId || null, a.country || '', a.investigator, a.investigatorId, a.investigatorUrl, a.participantRole, a.organisationRole || '', a.category, a.programme || '', a.status, a.start, a.end, a.amount, a.currency || 'GBP', a.url, funder];
    }),
  ];
  return '\uFEFF' + rows.map(row => row.map(v => {
    let s = String(v ?? '');
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}
