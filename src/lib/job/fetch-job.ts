import 'server-only';

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { optionalEnv } from '@/lib/env';

export type JobPlatform =
  | 'linkedin'
  | 'indeed'
  | 'jobberman'
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'smartrecruiters'
  | 'workable'
  | 'workday'
  | 'glassdoor'
  | 'ziprecruiter'
  | 'monster'
  | 'dice'
  | 'wellfound'
  | 'generic';

export type JobFetchResult = {
  url: string;
  text: string;
  title?: string;
  company?: string;
  location?: string;
  platform: JobPlatform;
  strategy: string;
};

type FetchErrorCode = 'INVALID_URL' | 'NOT_JOB' | 'BLOCKED' | 'FETCH_FAILED';

export class JobFetchError extends Error {
  status: number;
  code: FetchErrorCode;

  constructor(message: string, status = 400, code: FetchErrorCode = 'FETCH_FAILED') {
    super(message);
    this.name = 'JobFetchError';
    this.status = status;
    this.code = code;
  }
}

type Target = {
  /** URL we actually fetch. */
  url: string;
  /** Clean URL we store on the kit. */
  canonical: string;
  platform: JobPlatform;
  /** Job id / shortcode where the platform exposes one. */
  jobId?: string;
  /** ATS board or company slug. */
  companySlug?: string;
  /** Original host, used for region-specific retries. */
  originHost: string;
};

type RawJob = {
  title?: string;
  company?: string;
  location?: string;
  employmentType?: string;
  text: string;
  strategy: string;
};

type Attempt = {
  name: string;
  run: () => Promise<RawJob | null>;
};

const BROWSER_HEADERS: Record<string, string> = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'en-US,en;q=0.9',
  'cache-control': 'no-cache',
  'sec-ch-ua': '"Chromium";v="126", "Not.A/Brand";v="24", "Google Chrome";v="126"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
};

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'fbclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'refid',
  'referrer',
  'trackingid',
  'trk',
  'trkinfo',
  'originalSubdomain',
  'position',
  'pagenum',
  'from',
  'vjs',
  's_cid',
  'src',
  'source',
  'campaign',
  'si',
  'spm',
]);

const BLOCKED_MARKERS = [
  /just a moment/i,
  /security check/i,
  /enable javascript/i,
  /access denied/i,
  /attention required/i,
  /verify you are human/i,
  /bot detection/i,
  /authenticating\.\.\./i,
  /target url returned error (401|403|429)/i,
  /captcha/i,
  /checking if the site connection is secure/i,
];

const JOB_SIGNALS = [
  /responsibilit/i,
  /requirement/i,
  /qualification/i,
  /experience/i,
  /skills?/i,
  /about (the )?(role|job|team|company)/i,
  /what you('|’)?ll do/i,
  /who you are/i,
  /job description/i,
  /we are (looking|seeking|hiring)/i,
  /apply/i,
  /benefits/i,
];

const BOILERPLATE_LINE =
  /^(apply (for this job|now)|save (this )?job|share( this)? job|report (this )?job|easy apply|show (more|less)|read more|see more|create (a )?job alert|set alert|back to jobs|view all jobs|powered by .+|cookie(s)? (settings|policy)|accept all|decline all|log in and apply|continue with google|continue with linkedin)$/i;

const PLATFORM_LABELS: Record<JobPlatform, string> = {
  linkedin: 'LinkedIn',
  indeed: 'Indeed',
  jobberman: 'Jobberman',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  smartrecruiters: 'SmartRecruiters',
  workable: 'Workable',
  workday: 'Workday',
  glassdoor: 'Glassdoor',
  ziprecruiter: 'ZipRecruiter',
  monster: 'Monster',
  dice: 'Dice',
  wellfound: 'Wellfound',
  generic: 'careers page',
};

const cache = new Map<string, { expires: number; value: JobFetchResult }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function isHost(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

const INDEED_HOSTS = [
  'indeed.com',
  'indeed.co.uk',
  'indeed.ca',
  'indeed.com.au',
  'indeed.de',
  'indeed.fr',
  'indeed.ie',
  'indeed.co.in',
  'indeed.com.br',
  'indeed.com.mx',
  'indeed.com.sg',
  'indeed.ae',
  'indeed.com.pk',
  'indeed.com.ng',
  'indeed.co.za',
  'indeed.jp',
  'indeed.hk',
  'indeed.co.nz',
];

const JOBBERMAN_HOSTS = ['jobberman.com', 'jobberman.com.gh', 'jobberman.com.ke'];

function isIndeedHost(host: string) {
  return INDEED_HOSTS.some((domain) => isHost(host, domain));
}

function isJobbermanHost(host: string) {
  return JOBBERMAN_HOSTS.some((domain) => isHost(host, domain));
}

function normalizeUrl(input: string): URL {
  const raw = input.trim();
  if (!raw) throw new JobFetchError('Please enter a job URL.', 400, 'INVALID_URL');
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new JobFetchError('Please enter a valid job URL.', 400, 'INVALID_URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new JobFetchError('Only HTTP/HTTPS job URLs are supported.', 400, 'INVALID_URL');
  }
  return url;
}

function stripTracking(input: string): string {
  const url = new URL(input);
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
      url.searchParams.delete(key);
    }
  }
  url.hash = '';
  return url.toString();
}

function resolveTarget(input: string): Target {
  const url = normalizeUrl(input);
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  const canonical = stripTracking(url.toString());

  if (isHost(host, 'linkedin.com')) {
    const jobId =
      path.match(/\/jobs\/view\/(?:[^/?#]*-)?(\d{6,})/)?.[1] ??
      path.match(/\/jobPosting\/(\d+)/)?.[1] ??
      url.searchParams.get('currentJobId') ??
      url.searchParams.get('jobId');
    if (!jobId) {
      throw new JobFetchError(
        'That LinkedIn link is not a single job post. Open the job, then copy the URL that contains /jobs/view/.',
        422,
        'NOT_JOB',
      );
    }
    return {
      url: `https://www.linkedin.com/jobs/view/${jobId}`,
      canonical: `https://www.linkedin.com/jobs/view/${jobId}`,
      platform: 'linkedin',
      jobId,
      originHost: host,
    };
  }

  if (isIndeedHost(host)) {
    const jobId =
      url.searchParams.get('jk') ??
      url.searchParams.get('vjk') ??
      url.searchParams.get('jobKey') ??
      path.match(/\/viewjob\/([a-z0-9]+)/i)?.[1] ??
      path.match(/\/jk\/([a-z0-9]+)/i)?.[1];
    if (!jobId) {
      throw new JobFetchError(
        'That Indeed link is not a single job post. Open the job, then copy the URL that contains viewjob?jk=.',
        422,
        'NOT_JOB',
      );
    }
    return {
      url: `https://${host}/viewjob?jk=${jobId}`,
      canonical: `https://${host}/viewjob?jk=${jobId}`,
      platform: 'indeed',
      jobId,
      originHost: host,
    };
  }

  if (isJobbermanHost(host)) {
    return { url: canonical, canonical, platform: 'jobberman', originHost: host };
  }

  if (isHost(host, 'greenhouse.io')) {
    const companySlug =
      path.match(/^\/([^/]+)\/jobs\//)?.[1] ??
      url.searchParams.get('for') ??
      url.searchParams.get('company') ??
      undefined;
    const jobId =
      path.match(/\/jobs\/(\d+)/)?.[1] ??
      url.searchParams.get('token') ??
      url.searchParams.get('gh_jid') ??
      undefined;
    return {
      url: canonical,
      canonical,
      platform: 'greenhouse',
      companySlug,
      jobId,
      originHost: host,
    };
  }

  if (isHost(host, 'lever.co')) {
    const companySlug = path.match(/^\/([^/]+)\/[^/]+/)?.[1];
    const jobId = path.match(/^\/([^/]+)\/([^/?#]+)/)?.[2];
    return {
      url: canonical,
      canonical,
      platform: 'lever',
      companySlug,
      jobId,
      originHost: host,
    };
  }

  if (isHost(host, 'ashbyhq.com')) {
    const companySlug = path.match(/^\/([^/]+)/)?.[1];
    const jobId = path.match(/^\/([^/]+)\/([^/?#]+)/)?.[2];
    return {
      url: canonical,
      canonical,
      platform: 'ashby',
      companySlug,
      jobId,
      originHost: host,
    };
  }

  if (isHost(host, 'smartrecruiters.com')) {
    const companySlug = path.match(/^\/([^/]+)/)?.[1];
    const jobSegment = path.match(/^\/([^/]+)\/([^/?#]+)/)?.[2];
    // Public URLs look like /Company/744000147609728-product-designer while the
    // API expects only the numeric posting id.
    const jobId = jobSegment?.match(/^(\d{6,})/)?.[1] ?? jobSegment;
    return {
      url: canonical,
      canonical,
      platform: 'smartrecruiters',
      companySlug,
      jobId,
      originHost: host,
    };
  }

  if (isHost(host, 'workable.com')) {
    const applyMatch = path.match(/^\/([^/]+)\/(?:j|jobs\/view)\/([^/?#]+)/);
    const boardMatch = host.endsWith('.workable.com') && host !== 'apply.workable.com' && host !== 'jobs.workable.com';
    const companySlug = applyMatch?.[1] ?? (boardMatch ? host.replace(/\.workable\.com$/, '') : undefined);
    const jobId = applyMatch?.[2];
    return {
      url: canonical,
      canonical,
      platform: 'workable',
      companySlug,
      jobId,
      originHost: host,
    };
  }

  if (isHost(host, 'myworkdayjobs.com') || isHost(host, 'workday.com')) {
    return { url: canonical, canonical, platform: 'workday', originHost: host };
  }
  if (isHost(host, 'glassdoor.com') || isHost(host, 'glassdoor.co.uk')) {
    return { url: canonical, canonical, platform: 'glassdoor', originHost: host };
  }
  if (isHost(host, 'ziprecruiter.com')) {
    return { url: canonical, canonical, platform: 'ziprecruiter', originHost: host };
  }
  if (isHost(host, 'monster.com')) {
    return { url: canonical, canonical, platform: 'monster', originHost: host };
  }
  if (isHost(host, 'dice.com')) {
    return { url: canonical, canonical, platform: 'dice', originHost: host };
  }
  if (isHost(host, 'wellfound.com') || isHost(host, 'angel.co')) {
    return { url: canonical, canonical, platform: 'wellfound', originHost: host };
  }

  return { url: canonical, canonical, platform: 'generic', originHost: host };
}

function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase();
  if (ip.includes(':')) {
    return (
      ip === '::1' ||
      ip === '::' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe80')
    );
  }
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

async function assertSafeUrl(input: string) {
  const url = new URL(input);
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new JobFetchError('That job URL is not allowed.', 400, 'INVALID_URL');
  }
  if (isIP(host) && isPrivateAddress(host)) {
    throw new JobFetchError('That job URL is not allowed.', 400, 'INVALID_URL');
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new JobFetchError(
      'We could not resolve that job link. Check the URL or paste the job description instead.',
      422,
      'FETCH_FAILED',
    );
  }
  if (addresses.some((item) => isPrivateAddress(item.address))) {
    throw new JobFetchError('That job URL is not allowed.', 400, 'INVALID_URL');
  }
}

async function safeFetch(
  input: string,
  init: RequestInit = {},
  maxRedirects = 4,
): Promise<{ response: Response; finalUrl: string }> {
  let current = input;
  for (let index = 0; index <= maxRedirects; index += 1) {
    await assertSafeUrl(current);
    const response = await fetch(current, { ...init, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return { response, finalUrl: current };
      current = new URL(location, current).toString();
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new JobFetchError('That job link redirected too many times.', 422, 'FETCH_FAILED');
}

function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  eacute: 'é',
  egrave: 'è',
  aacute: 'á',
  agrave: 'à',
  oacute: 'ó',
  uacute: 'ú',
  iacute: 'í',
  ntilde: 'ñ',
  ccedil: 'ç',
  uuml: 'ü',
  ouml: 'ö',
  auml: 'ä',
  szlig: 'ß',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, code: string) => {
    if (code.startsWith('#')) {
      const hex = code[1]?.toLowerCase() === 'x';
      const value = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

function textFromHtml(html: string | undefined | null): string {
  if (!html) return '';
  return normalizeText(decodeEntities(html.replace(/<[^>]+>/g, ' ')));
}

function htmlToText(html: string): string {
  const text = html
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(header|footer|nav|aside)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|section|article|header|footer|tr|table|blockquote)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<h[1-6]\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');
  return normalizeText(decodeEntities(text));
}

function markdownToText(markdown: string): string {
  let text = markdown.replace(/\r\n?/g, '\n');
  const marker = text.indexOf('Markdown Content:');
  if (marker !== -1) text = text.slice(marker + 'Markdown Content:'.length);

  text = text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*\d+[.)]\s+/gm, '• ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-–—]{3,}\s*$/gm, '');

  return normalizeText(decodeEntities(text));
}

function cleanJobText(text: string): string {
  const lines = text.split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (BOILERPLATE_LINE.test(trimmed)) continue;
    if (/^(share on (whatsapp|linkedin|facebook|twitter)|share via sms)$/i.test(trimmed)) continue;
    if (/^cookie/i.test(trimmed) && trimmed.length < 120) continue;
    kept.push(line);
  }
  return normalizeText(kept.join('\n'));
}

function focusSection(text: string, starts: RegExp[], ends: RegExp[]): string {
  let out = text;
  for (const start of starts) {
    const match = out.match(start);
    if (match && match.index !== undefined && match.index < out.length * 0.65) {
      out = out.slice(match.index + match[0].length);
      break;
    }
  }
  for (const end of ends) {
    const match = out.match(end);
    if (match && match.index !== undefined) {
      out = out.slice(0, match.index);
      break;
    }
  }
  return out.trim();
}

function focusForPlatform(text: string, platform: JobPlatform): string {
  if (platform === 'jobberman') {
    return focusSection(
      text,
      [/Job descriptions?\s*&\s*requirements/i, /Job summary/i],
      [/Important safety tips/i, /Activate Notifications/i, /Stay Updated/i, /Log In and Apply/i],
    );
  }
  if (platform === 'linkedin') {
    return focusSection(
      text,
      [/About the job/i, /Job description/i],
      [/Similar jobs/i, /People also viewed/i, /Set alert/i, /Referrals increase/i],
    );
  }
  return focusSection(
    text,
    [],
    [
      /Similar jobs/i,
      /People also viewed/i,
      /Related jobs/i,
      /More jobs/i,
      /Apply for this job\s*$/im,
      /Powered by (?:Workable|Greenhouse|Lever)/i,
    ],
  );
}

function isBlockedText(text: string): boolean {
  if (text.length > 6000) return false;
  return BLOCKED_MARKERS.some((pattern) => pattern.test(text));
}

function hasJobSignals(text: string): boolean {
  let score = 0;
  for (const pattern of JOB_SIGNALS) {
    if (pattern.test(text)) score += 1;
    if (score >= 2) return true;
  }
  return false;
}

function isUsableJobText(text: string): boolean {
  return text.length >= 180 && !isBlockedText(text) && hasJobSignals(text);
}

function metaContent(html: string, key: string): string | undefined {
  const escaped = escapeRegExp(key);
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']*)`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${escaped}["']`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return decodeEntities(match[1]).trim();
  }
  return undefined;
}

function firstHtmlText(html: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const value = textFromHtml(match[1]);
      if (value) return value;
    }
  }
  return undefined;
}

function firstHtml(html: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]?.trim()) return match[1];
  }
  return undefined;
}

function parseTitleInfo(rawTitle: string): {
  title?: string;
  company?: string;
  location?: string;
} {
  let value = rawTitle.trim();
  value = value.replace(
    /\s*\|\s*(LinkedIn(?: Jobs)?|Indeed(?: Jobs)?|Jobberman|Glassdoor|ZipRecruiter|Monster|Dice|Workable|Greenhouse|Lever|Ashby|SmartRecruiters|Wellfound|Jobs)\s*$/i,
    '',
  );

  let company: string | undefined;
  let location: string | undefined;

  const atMatch = value.match(/^(.*?)\s+at\s+(.+)$/i);
  if (atMatch && atMatch[1].length > 2) {
    value = atMatch[1].trim();
    const rest = atMatch[2].trim();
    const dashMatch = rest.match(/^(.*?)\s+[—–-]\s+(.+)$/);
    if (dashMatch) {
      company = dashMatch[1].trim();
      location = dashMatch[2].trim();
    } else {
      company = rest;
    }
  }

  const inMatch = value.match(/^(.*?)\s+in\s+(.+)$/i);
  if (inMatch && inMatch[1].length > 2) {
    value = inMatch[1].trim();
    location = location ?? inMatch[2].trim();
  }

  return { title: value || undefined, company, location };
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const text = textFromHtml(value);
    return text || undefined;
  }
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    const parts = value.map(textValue).filter((item): item is string => Boolean(item));
    return parts.length ? [...new Set(parts)].join('; ') : undefined;
  }
  if (isObject(value)) {
    return textValue(value.name ?? value.label ?? value.value ?? value.text ?? value.title);
  }
  return undefined;
}

function locationValue(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return textValue(value);
  if (Array.isArray(value)) {
    const parts = value
      .map(locationValue)
      .filter((item): item is string => Boolean(item));
    return parts.length ? [...new Set(parts)].join('; ') : undefined;
  }
  if (isObject(value)) {
    if (value.address) {
      return locationValue(value.address) ?? textValue(value.name);
    }
    const parts = [value.addressLocality, value.addressRegion, value.addressCountry]
      .map(textValue)
      .filter((item): item is string => Boolean(item));
    if (parts.length) return [...new Set(parts)].join(', ');
    return textValue(value.name);
  }
  return undefined;
}

function salaryValue(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (!isObject(value)) return undefined;
  const amount = isObject(value.value) ? value.value : value;
  const min = textValue(amount.minValue);
  const max = textValue(amount.maxValue);
  const single = textValue(amount.value);
  const unit = textValue(amount.unitText);
  const currency = textValue(value.currency);
  const range = min && max ? `${min} – ${max}` : min ? `From ${min}` : max ? `Up to ${max}` : single;
  if (!range) return undefined;
  return [currency, range, unit].filter(Boolean).join(' ');
}

function indexJsonLdNodes(value: unknown, index: Map<string, JsonObject>, depth = 0) {
  if (depth > 10 || !value) return;
  if (Array.isArray(value)) {
    for (const item of value) indexJsonLdNodes(item, index, depth + 1);
    return;
  }
  if (!isObject(value)) return;
  const id = textValue(value['@id']);
  if (id) index.set(id, value);
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') indexJsonLdNodes(child, index, depth + 1);
  }
}

function resolveJsonLdRefs(job: JsonObject, index: Map<string, JsonObject>) {
  for (const key of ['hiringOrganization', 'jobLocation', 'estimatedSalary', 'identifier']) {
    const value = job[key];
    if (!isObject(value)) continue;
    const id = textValue(value['@id']);
    const resolved = id ? index.get(id) : undefined;
    if (resolved && resolved !== value) job[key] = { ...resolved, ...value };
  }
}

function extractJsonLdJobs(html: string): JsonObject[] {
  const jobs: JsonObject[] = [];
  const index = new Map<string, JsonObject>();
  const scripts = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const match of scripts) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      try {
        parsed = JSON.parse(decodeEntities(raw));
      } catch {
        continue;
      }
    }
    indexJsonLdNodes(parsed, index);
    collectJobPostings(parsed, jobs);
  }
  for (const job of jobs) resolveJsonLdRefs(job, index);
  return jobs;
}

function collectJobPostings(value: unknown, out: JsonObject[], depth = 0) {
  if (depth > 8 || !value) return;
  if (Array.isArray(value)) {
    for (const item of value) collectJobPostings(item, out, depth + 1);
    return;
  }
  if (!isObject(value)) return;
  const type = value['@type'];
  const types = Array.isArray(type) ? type : [type];
  if (types.some((item) => typeof item === 'string' && item.toLowerCase() === 'jobposting')) {
    out.push(value);
    return;
  }
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') collectJobPostings(child, out, depth + 1);
  }
}

function jobFromJsonLd(node: JsonObject): RawJob {
  const description = typeof node.description === 'string' ? htmlToText(node.description) : '';
  const parts: string[] = [];
  const add = (label: string, value: unknown) => {
    const text = Array.isArray(value)
      ? value
          .map((item) => (typeof item === 'string' ? htmlToText(item) : textValue(item)))
          .filter((item): item is string => Boolean(item))
          .join('\n')
      : typeof value === 'string'
        ? htmlToText(value)
        : textValue(value);
    if (!text) return;
    if (description.includes(text.slice(0, 80))) return;
    parts.push(`${label}\n${text}`);
  };

  if (description) parts.push(description);
  add('Responsibilities', node.responsibilities);
  add('Qualifications', node.qualifications);
  add('Experience requirements', node.experienceRequirements);
  add('Education requirements', node.educationRequirements);
  add('Skills', node.skills);
  add('Benefits', node.jobBenefits);

  const organization = isObject(node.hiringOrganization)
    ? textValue(node.hiringOrganization.name)
    : textValue(node.hiringOrganization);

  return {
    title: textValue(node.title ?? node.name),
    company: organization,
    location: locationValue(node.jobLocation) ?? textValue(node.jobLocationType),
    employmentType: textValue(node.employmentType),
    text: normalizeText(parts.join('\n\n')),
    strategy: 'json-ld',
  };
}

function extractLinkedInHtml(html: string): RawJob | null {
  const descriptionHtml = firstHtml(html, [
    /<section[^>]*class="[^"]*show-more-less-html[^"]*"[^>]*>([\s\S]*?)<\/section>/i,
    /<div[^>]*class="[^"]*description__text[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
  ]);
  const description = descriptionHtml ? htmlToText(descriptionHtml) : '';
  if (!description) return null;

  const company = firstHtmlText(html, [
    /<a[^>]*class="[^"]*topcard__org-name-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i,
    /<a[^>]*data-tracking-control-name="public_jobs_topcard-org-name"[^>]*>([\s\S]*?)<\/a>/i,
  ]);

  const flavors = [...html.matchAll(
    /<span[^>]*class="[^"]*topcard__flavor[^"]*"[^>]*>([\s\S]*?)<\/span>/gi,
  )]
    .map((match) => textFromHtml(match[1]))
    .filter(Boolean);
  const location =
    firstHtmlText(html, [
      /<span[^>]*class="[^"]*topcard__flavor--bullet[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    ]) ?? flavors.find((item) => item !== company);

  return {
    title: firstHtmlText(html, [
      /<h1[^>]*>([\s\S]*?)<\/h1>/i,
      /<h2[^>]*class="[^"]*top-card-layout__title[^"]*"[^>]*>([\s\S]*?)<\/h2>/i,
    ]),
    company,
    location,
    text: description,
    strategy: 'linkedin-html',
  };
}

function extractIndeedHtml(html: string): RawJob | null {
  let rootJob: JsonObject | null = null;
  const marker = 'window._rootProps = ';
  const markerIndex = html.indexOf(marker);
  if (markerIndex !== -1) {
    const parsed = parseJsonAfter(html, markerIndex + marker.length);
    rootJob = findIndeedJobInfo(parsed);
  }

  const rootDescription = rootJob
    ? textValue(
        rootJob.sanitizedJobDescription ??
          rootJob.jobDescription ??
          rootJob.description ??
          rootJob.jobDescriptionText,
      )
    : undefined;
  const rootTitle = rootJob ? textValue(rootJob.jobTitle ?? rootJob.title) : undefined;
  const rootCompany = rootJob
    ? textValue(rootJob.jobCompany ?? rootJob.companyName ?? rootJob.company)
    : undefined;
  const rootLocation = rootJob
    ? textValue(rootJob.jobLocation ?? rootJob.location)
    : undefined;

  const descriptionHtml = firstHtml(html, [
    /<div[^>]*id=["']jobDescriptionText["'][^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*data-testid=["']jobDescriptionText["'][^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class=["'][^"']*jobsearch-JobComponent-description[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
  ]);
  const description = descriptionHtml ? htmlToText(descriptionHtml) : rootDescription ?? '';
  if (!description) return null;

  return {
    title:
      firstHtmlText(html, [
        /<h1[^>]*>([\s\S]*?)<\/h1>/i,
        /<h2[^>]*data-testid=["']jobsearch-JobInfoHeader-title["'][^>]*>([\s\S]*?)<\/h2>/i,
      ]) ?? rootTitle,
    company:
      firstHtmlText(html, [
        /<a[^>]*data-testid=["']inlineHeader-companyName["'][^>]*>([\s\S]*?)<\/a>/i,
        /<div[^>]*data-testid=["']inlineHeader-companyName["'][^>]*>([\s\S]*?)<\/div>/i,
      ]) ?? rootCompany,
    location:
      firstHtmlText(html, [
        /<div[^>]*data-testid=["']inlineHeader-companyLocation["'][^>]*>([\s\S]*?)<\/div>/i,
      ]) ?? rootLocation,
    text: description,
    strategy: rootJob ? 'indeed-embedded-data' : 'indeed-html',
  };
}

function parseJsonAfter(text: string, start: number): unknown {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{' || char === '[') depth += 1;
    if (char === '}' || char === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function findIndeedJobInfo(value: unknown): JsonObject | null {
  if (!value || typeof value !== 'object') return null;
  if (isObject(value)) {
    if (isObject(value.jobInfoWrapperModel) && isObject(value.jobInfoWrapperModel.jobInfoModel)) {
      return value.jobInfoWrapperModel.jobInfoModel;
    }
    if (
      value.sanitizedJobDescription ||
      value.jobDescription ||
      (value.jobTitle && value.jobDescriptionText)
    ) {
      return value;
    }
    for (const child of Object.values(value)) {
      const found = findIndeedJobInfo(child);
      if (found) return found;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findIndeedJobInfo(item);
      if (found) return found;
    }
  }
  return null;
}

function extractGenericHtml(html: string, target: Target): RawJob | null {
  const descriptionHtml = firstHtml(html, [
    /<div[^>]*id=["']jobDescriptionText["'][^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*data-testid=["']jobDescriptionText["'][^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*id=["']job[-_]description["'][^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class=["'][^"']*(?:job[-_]?description|jobDescription|description-content|job-posting|posting-content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
    /<section[^>]*class=["'][^"']*(?:job[-_]?description|jobDescription|description-content|job-posting|posting-content)[^"']*["'][^>]*>([\s\S]*?)<\/section>/i,
    /<article[^>]*>([\s\S]*?)<\/article>/i,
    /<main[^>]*>([\s\S]*?)<\/main>/i,
  ]);

  let text = descriptionHtml ? htmlToText(descriptionHtml) : '';
  if (!isUsableJobText(text)) {
    const bodyHtml = firstHtml(html, [/<body[^>]*>([\s\S]*?)<\/body>/i]);
    const bodyText = bodyHtml ? htmlToText(bodyHtml) : '';
    const focused = focusForPlatform(bodyText, target.platform);
    if (isUsableJobText(focused)) text = focused;
  }

  if (!isUsableJobText(text)) return null;

  const rawTitle =
    firstHtmlText(html, [/<h1[^>]*>([\s\S]*?)<\/h1>/i]) ??
    metaContent(html, 'og:title') ??
    metaContent(html, 'twitter:title');
  const title = rawTitle ? parseTitleInfo(rawTitle).title : undefined;
  const company =
    firstHtmlText(html, [
      /<a[^>]*class=["'][^"']*(?:company|employer)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i,
      /<[^>]*data-testid=["'][^"']*(?:company|employer)[^"']*["'][^>]*>([\s\S]*?)<\//i,
    ]) ?? parseTitleInfo(rawTitle ?? '').company;

  return {
    title,
    company,
    location: metaContent(html, 'job:location'),
    text,
    strategy: 'html',
  };
}

function extractHtmlJob(html: string, target: Target, strategy: string): RawJob | null {
  const jsonLdJobs = extractJsonLdJobs(html);
  for (const node of jsonLdJobs) {
    const job = jobFromJsonLd(node);
    if (isUsableJobText(job.text)) {
      return { ...job, strategy: job.strategy === 'json-ld' ? strategy : job.strategy };
    }
  }

  if (target.platform === 'linkedin') {
    const linkedIn = extractLinkedInHtml(html);
    if (linkedIn && isUsableJobText(linkedIn.text)) return linkedIn;
  }

  if (target.platform === 'indeed') {
    const indeed = extractIndeedHtml(html);
    if (indeed && isUsableJobText(indeed.text)) return indeed;
  }

  const generic = extractGenericHtml(html, target);
  if (generic) return { ...generic, strategy };

  if (target.platform === 'jobberman') {
    const bodyHtml = firstHtml(html, [/<body[^>]*>([\s\S]*?)<\/body>/i]);
    const focused = focusForPlatform(htmlToText(bodyHtml ?? html), 'jobberman');
    if (isUsableJobText(focused)) {
      return {
        title: firstHtmlText(html, [/<h1[^>]*>([\s\S]*?)<\/h1>/i]),
        text: focused,
        strategy,
      };
    }
  }

  return null;
}

async function fetchDirect(target: Target): Promise<RawJob | null> {
  const { response } = await safeFetch(target.url, {
    headers: BROWSER_HEADERS,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) return null;

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    return null;
  }
  if (
    !contentType.includes('text/html') &&
    !contentType.includes('application/xhtml') &&
    !contentType.includes('text/plain')
  ) {
    return null;
  }

  const body = await response.text();
  if (isBlockedText(body)) return null;

  if (contentType.includes('text/plain')) {
    const titleRaw = body.match(/^Title:\s*(.+)$/m)?.[1];
    const info = titleRaw ? parseTitleInfo(titleRaw) : {};
    const text = focusForPlatform(markdownToText(body), target.platform);
    if (!isUsableJobText(text)) return null;
    return { ...info, text, strategy: 'direct-text' };
  }

  return extractHtmlJob(body, target, 'direct-html');
}

async function fetchLinkedIn(target: Target): Promise<RawJob | null> {
  const direct = await fetchDirect(target);
  if (direct) return direct;

  // Region-specific LinkedIn pages sometimes render when www is rate-limited.
  if (target.originHost && target.originHost !== 'www.linkedin.com') {
    const regional = await fetchDirect({
      ...target,
      url: `https://${target.originHost}/jobs/view/${target.jobId}`,
    });
    if (regional) return regional;
  }

  // Public guest endpoint used by LinkedIn's own embed widgets.
  try {
    const guestUrl = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${target.jobId}`;
    const { response } = await safeFetch(guestUrl, {
      headers: {
        ...BROWSER_HEADERS,
        'x-requested-with': 'XMLHttpRequest',
        referer: target.url,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const html = await response.text();
    const job = extractLinkedInHtml(html);
    if (job && isUsableJobText(job.text)) return { ...job, strategy: 'linkedin-guest-api' };
  } catch {
    // fall through to reader fallbacks
  }

  return null;
}

async function fetchWorkableMarkdown(target: Target): Promise<RawJob | null> {
  if (!target.companySlug || !target.jobId) return null;
  const markdownUrl = `https://apply.workable.com/${encodeURIComponent(
    target.companySlug,
  )}/jobs/view/${encodeURIComponent(target.jobId)}.md`;
  const { response } = await safeFetch(markdownUrl, {
    headers: { ...BROWSER_HEADERS, accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1' },
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) return null;
  const markdown = await response.text();
  const lines = markdown.split(/\r?\n/).map((line) => line.trim());
  const headingIndex = lines.findIndex((line) => /^#\s+/.test(line));
  const heading = headingIndex >= 0 ? lines[headingIndex].replace(/^#\s+/, '') : '';

  let titlePart = heading;
  let metaPart = '';
  if (heading.includes('>')) {
    const parts = heading.split(/\s*>\s*/, 2);
    titlePart = parts[0] ?? heading;
    metaPart = parts[1] ?? '';
  } else {
    const metaLine = lines
      .slice(headingIndex + 1, headingIndex + 5)
      .find((line) => line.startsWith('>') || line.includes('·'));
    metaPart = (metaLine ?? '').replace(/^>\s*/, '');
  }

  const meta = metaPart.split('·').map((item) => item.trim()).filter(Boolean);
  const text = focusForPlatform(markdownToText(markdown), target.platform);
  if (!isUsableJobText(text)) return null;
  return {
    title: titlePart.trim() || undefined,
    company: meta[0] ?? target.companySlug,
    location: meta[1]?.replace(/\(remote\)/i, '').trim(),
    employmentType: meta[2]?.replace(/^posted.*$/i, '').trim() || undefined,
    text,
    strategy: 'workable-markdown',
  };
}

async function getJson(url: string): Promise<JsonObject | null> {
  try {
    const { response } = await safeFetch(url, {
      headers: { ...BROWSER_HEADERS, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as unknown;
    return isObject(json) ? json : null;
  } catch {
    return null;
  }
}

async function fetchGreenhouse(target: Target): Promise<RawJob | null> {
  if (!target.companySlug || !target.jobId) return null;
  const json = await getJson(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(
      target.companySlug,
    )}/jobs/${encodeURIComponent(target.jobId)}?questions=false`,
  );
  if (!json) return null;
  const content = typeof json.content === 'string' ? decodeEntities(json.content) : '';
  const text = htmlToText(content);
  if (!isUsableJobText(text)) return null;
  const location = isObject(json.location) ? textValue(json.location.name) : textValue(json.location);
  return {
    title: textValue(json.title),
    company: textValue(json.company_name) ?? target.companySlug,
    location,
    text,
    strategy: 'greenhouse-api',
  };
}

async function fetchLever(target: Target): Promise<RawJob | null> {
  if (!target.companySlug || !target.jobId) return null;
  const json = await getJson(
    `https://api.lever.co/v0/postings/${encodeURIComponent(
      target.companySlug,
    )}/${encodeURIComponent(target.jobId)}`,
  );
  if (!json) return null;

  const description =
    typeof json.descriptionPlain === 'string' && json.descriptionPlain.trim()
      ? json.descriptionPlain
      : htmlToText(typeof json.description === 'string' ? json.description : '');
  const listText = Array.isArray(json.lists)
    ? json.lists
        .filter(isObject)
        .map((item) => {
          const heading = textValue(item.text) ?? '';
          const content = typeof item.content === 'string' ? htmlToText(item.content) : '';
          return [heading, content].filter(Boolean).join('\n');
        })
        .join('\n\n')
    : '';
  const text = normalizeText([description, listText, textValue(json.additionalPlain)]
    .filter(Boolean)
    .join('\n\n'));
  if (!isUsableJobText(text)) return null;

  const categories = isObject(json.categories) ? json.categories : {};
  return {
    title: textValue(json.text),
    company: target.companySlug,
    location: textValue(categories.location),
    employmentType: textValue(categories.commitment),
    text,
    strategy: 'lever-api',
  };
}

async function fetchAshby(target: Target): Promise<RawJob | null> {
  if (!target.companySlug || !target.jobId) return null;
  const json = await getJson(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(
      target.companySlug,
    )}?includeCompensation=true`,
  );
  const jobs = json && Array.isArray(json.jobs) ? json.jobs : [];
  const job = jobs.find((item) => isObject(item) && item.id === target.jobId);
  if (!isObject(job)) return null;

  const text = normalizeText(
    typeof job.descriptionHtml === 'string'
      ? htmlToText(job.descriptionHtml)
      : typeof job.descriptionPlain === 'string'
        ? job.descriptionPlain
        : '',
  );
  if (!isUsableJobText(text)) return null;
  return {
    title: textValue(job.title),
    company: target.companySlug,
    location: textValue(job.location),
    employmentType: textValue(job.employmentType),
    text,
    strategy: 'ashby-api',
  };
}

async function fetchSmartRecruiters(target: Target): Promise<RawJob | null> {
  if (!target.companySlug || !target.jobId) return null;
  const json = await getJson(
    `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(
      target.companySlug,
    )}/postings/${encodeURIComponent(target.jobId)}`,
  );
  if (!json) return null;

  const sections = isObject(json.jobAd) && isObject(json.jobAd.sections)
    ? json.jobAd.sections
    : {};

  const sectionText = (section: unknown): string => {
    if (typeof section === 'string') return htmlToText(section);
    if (!isObject(section)) return '';
    const heading = textValue(section.title) ?? '';
    const body = typeof section.text === 'string' ? htmlToText(section.text) : '';
    if (!body) return '';
    return heading ? `${heading}\n${body}` : body;
  };

  const text = normalizeText(
    [
      sections.companyDescription,
      sections.jobDescription,
      sections.qualifications,
      sections.additionalInformation,
    ]
      .map(sectionText)
      .filter(Boolean)
      .join('\n\n'),
  );
  if (!isUsableJobText(text)) return null;

  const company = isObject(json.company) ? textValue(json.company.name) : undefined;
  const location = isObject(json.location)
    ? [
        textValue(json.location.city),
        textValue(json.location.region),
        (textValue(json.location.country) ?? '').toUpperCase() || undefined,
      ]
        .filter(Boolean)
        .join(', ')
    : undefined;

  return {
    title: textValue(json.name),
    company: company ?? target.companySlug,
    location: location || undefined,
    employmentType: textValue(json.typeOfEmployment),
    text,
    strategy: 'smartrecruiters-api',
  };
}

async function fetchViaJina(target: Target): Promise<RawJob | null> {
  const base = (optionalEnv('JINA_READER_URL') ?? 'https://r.jina.ai/').replace(/\/?$/, '/');
  const apiKey = optionalEnv('JINA_API_KEY');
  const { response } = await safeFetch(`${base}${target.url}`, {
    headers: {
      accept: 'text/plain, text/markdown;q=0.9, */*;q=0.1',
      'x-return-format': 'markdown',
      'x-timeout': '30',
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(40_000),
  });
  if (!response.ok) return null;
  const body = await response.text();
  if (isBlockedText(body)) return null;

  const titleRaw = body.match(/^Title:\s*(.+)$/m)?.[1];
  const info = titleRaw ? parseTitleInfo(titleRaw) : {};
  const text = focusForPlatform(markdownToText(body), target.platform);
  if (!isUsableJobText(text)) return null;

  return {
    ...info,
    text,
    strategy: 'jina-reader',
  };
}

async function fetchViaFirecrawl(target: Target): Promise<RawJob | null> {
  const apiKey = optionalEnv('FIRECRAWL_API_KEY');
  if (!apiKey) return null;
  const endpoint = optionalEnv('FIRECRAWL_API_URL') ?? 'https://api.firecrawl.dev/v1/scrape';
  const { response } = await safeFetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      url: target.url,
      formats: ['markdown'],
      onlyMainContent: true,
      waitFor: 1500,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) return null;
  const json = (await response.json().catch(() => null)) as unknown;
  if (!isObject(json) || !isObject(json.data)) return null;
  const markdown = typeof json.data.markdown === 'string' ? json.data.markdown : '';
  if (!markdown) return null;
  const metadata = isObject(json.data.metadata) ? json.data.metadata : {};
  const titleRaw = textValue(metadata.title ?? metadata.ogTitle);
  const info = titleRaw ? parseTitleInfo(titleRaw) : {};
  const text = focusForPlatform(markdownToText(markdown), target.platform);
  if (!isUsableJobText(text)) return null;
  return { ...info, text, strategy: 'firecrawl' };
}

async function fetchViaScraperApi(target: Target): Promise<RawJob | null> {
  const apiKey = optionalEnv('SCRAPER_API_KEY');
  if (!apiKey) return null;
  const endpoint = new URL(optionalEnv('SCRAPER_API_URL') ?? 'https://api.scraperapi.com/');
  endpoint.searchParams.set('api_key', apiKey);
  endpoint.searchParams.set('url', target.url);
  endpoint.searchParams.set('render', 'true');
  const { response } = await safeFetch(endpoint.toString(), {
    headers: { accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1' },
    cache: 'no-store',
    signal: AbortSignal.timeout(70_000),
  });
  if (!response.ok) return null;
  const body = await response.text();
  if (isBlockedText(body)) return null;
  if (body.trim().startsWith('{')) {
    const json = (() => {
      try {
        return JSON.parse(body) as unknown;
      } catch {
        return null;
      }
    })();
    if (isObject(json)) {
      const html = typeof json.html === 'string' ? json.html : '';
      if (html) return extractHtmlJob(html, target, 'scraperapi');
    }
  }
  return extractHtmlJob(body, target, 'scraperapi');
}

async function fetchViaWayback(target: Target): Promise<RawJob | null> {
  try {
    const api = `https://archive.org/wayback/available?url=${encodeURIComponent(target.canonical)}`;
    const { response } = await safeFetch(api, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    const json = (await response.json().catch(() => null)) as unknown;
    if (!isObject(json) || !isObject(json.archived_snapshots)) return null;
    const closest = json.archived_snapshots.closest;
    if (!isObject(closest) || !closest.available) return null;
    const snapshotUrl = textValue(closest.url);
    if (!snapshotUrl) return null;
    const { response: snapshot } = await safeFetch(snapshotUrl.replace(/^http:/, 'https:'), {
      headers: BROWSER_HEADERS,
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
    });
    if (!snapshot.ok) return null;
    const html = await snapshot.text();
    return extractHtmlJob(html, target, 'wayback');
  } catch {
    return null;
  }
}

function buildAttempts(target: Target): Attempt[] {
  const attempts: Attempt[] = [];

  if (target.platform === 'linkedin') {
    attempts.push({ name: 'linkedin', run: () => fetchLinkedIn(target) });
  } else if (target.platform === 'indeed') {
    attempts.push({ name: 'indeed', run: () => fetchDirect(target) });
  } else if (target.platform === 'greenhouse') {
    attempts.push({ name: 'greenhouse-api', run: () => fetchGreenhouse(target) });
    attempts.push({ name: 'direct-html', run: () => fetchDirect(target) });
  } else if (target.platform === 'lever') {
    attempts.push({ name: 'lever-api', run: () => fetchLever(target) });
    attempts.push({ name: 'direct-html', run: () => fetchDirect(target) });
  } else if (target.platform === 'ashby') {
    // The public Ashby page embeds JSON-LD with the real company name, while the
    // posting API only exposes the board slug.
    attempts.push({ name: 'direct-html', run: () => fetchDirect(target) });
    attempts.push({ name: 'ashby-api', run: () => fetchAshby(target) });
  } else if (target.platform === 'smartrecruiters') {
    attempts.push({ name: 'smartrecruiters-api', run: () => fetchSmartRecruiters(target) });
    attempts.push({ name: 'direct-html', run: () => fetchDirect(target) });
  } else if (target.platform === 'workable') {
    attempts.push({ name: 'workable-markdown', run: () => fetchWorkableMarkdown(target) });
    attempts.push({ name: 'direct-html', run: () => fetchDirect(target) });
  } else {
    attempts.push({ name: 'direct-html', run: () => fetchDirect(target) });
  }

  attempts.push({ name: 'jina-reader', run: () => fetchViaJina(target) });
  attempts.push({ name: 'firecrawl', run: () => fetchViaFirecrawl(target) });
  attempts.push({ name: 'scraperapi', run: () => fetchViaScraperApi(target) });
  attempts.push({ name: 'wayback', run: () => fetchViaWayback(target) });

  return attempts;
}

function composeJobText(raw: RawJob): string {
  const header = [
    raw.title ? `Job title: ${raw.title}` : null,
    raw.company ? `Company: ${raw.company}` : null,
    raw.location ? `Location: ${raw.location}` : null,
    raw.employmentType ? `Employment type: ${raw.employmentType}` : null,
  ]
    .filter(Boolean)
    .join('\n');
  const body = cleanJobText(raw.text);
  const combined = header ? `${header}\n\n${body}` : body;
  return combined.slice(0, 30_000).trim();
}

function blockedMessage(target: Target): string {
  if (target.platform === 'linkedin') {
    return 'LinkedIn blocked automated access to that job. Open the post, copy the job description, and use the Paste description tab instead.';
  }
  if (target.platform === 'indeed') {
    return 'Indeed blocks automated readers. Copy the job description and use the Paste description tab. You can also add a FIRECRAWL_API_KEY or SCRAPER_API_KEY to enable Indeed links.';
  }
  if (target.platform === 'glassdoor') {
    return 'Glassdoor blocks automated readers. Copy the job description and use the Paste description tab instead.';
  }
  if (target.platform === 'workday') {
    return 'That Workday page did not expose the job text. Open the role, copy the description, and use the Paste description tab instead.';
  }
  return `We couldn't read that ${PLATFORM_LABELS[target.platform]} automatically. Copy the job description and use the Paste description tab instead.`;
}

function looksLikeSearchPage(target: Target): boolean {
  if (target.platform !== 'linkedin' && target.platform !== 'indeed') return false;
  try {
    const url = new URL(target.canonical);
    return url.pathname.includes('/search') || url.pathname === '/jobs' || url.pathname === '/m';
  } catch {
    return false;
  }
}

export async function fetchJobDescriptionFromUrl(input: string): Promise<JobFetchResult> {
  const target = resolveTarget(input);
  // Validate the destination once up front so reader/proxy fallbacks can never be
  // pointed at a private address.
  await assertSafeUrl(target.url);
  const cacheKey = target.canonical;
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.value;

  if (looksLikeSearchPage(target)) {
    throw new JobFetchError(
      target.platform === 'linkedin'
        ? 'That looks like a LinkedIn search page. Open a specific job, then copy its URL.'
        : 'That looks like an Indeed search page. Open a specific job, then copy its URL.',
      422,
      'NOT_JOB',
    );
  }

  const attempted: string[] = [];
  for (const attempt of buildAttempts(target)) {
    try {
      const raw = await attempt.run();
      attempted.push(attempt.name);
      if (!raw) continue;

      const text = composeJobText(raw);
      if (!isUsableJobText(text)) continue;

      const result: JobFetchResult = {
        url: target.canonical,
        text,
        title: raw.title?.slice(0, 160),
        company: raw.company?.slice(0, 120),
        location: raw.location?.slice(0, 120),
        platform: target.platform,
        strategy: raw.strategy ?? attempt.name,
      };

      cache.set(cacheKey, { expires: Date.now() + CACHE_TTL_MS, value: result });
      if (cache.size > 100) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      return result;
    } catch (error) {
      if (error instanceof JobFetchError && error.code === 'INVALID_URL') throw error;
      attempted.push(`${attempt.name}:error`);
    }
  }

  console.warn('Job fetch failed', { url: target.canonical, platform: target.platform, attempted });
  throw new JobFetchError(blockedMessage(target), 422, 'BLOCKED');
}
