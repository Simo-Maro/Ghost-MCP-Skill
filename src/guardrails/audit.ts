import type { GhostClient } from '../ghost/client.js';
import type { GhostAuthor, GhostPage, GhostPost, GhostTag } from '../ghost/types.js';
import { SERVER_NAME, SERVER_VERSION } from '../version.js';

export type AuditSeverity = 'blocker' | 'warning' | 'info';

export interface AuditFinding {
  code: string;
  severity: AuditSeverity;
  message: string;
  count?: number;
  examples?: string[];
}

export interface LiveEndpointProbe {
  endpoint: string;
  status: number | null;
  ok: boolean;
  note: string;
}

export interface ReadinessAuditReport {
  site: {
    title: string;
    url: string;
    version: string;
    https: boolean;
  };
  summary: {
    publishedPosts: number;
    draftPosts: number;
    publishedPages: number;
    publicTags: number;
    blockers: number;
    warnings: number;
    infos: number;
  };
  findings: AuditFinding[];
  liveEndpointProbes: {
    checked: boolean;
    results: LiveEndpointProbe[];
  };
}

export interface AuditOptions {
  checkLiveEndpoints?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const MAX_EXAMPLES = 10;
const DEFAULT_PROBE_TIMEOUT_MS = 5000;
const MAX_PROBE_REDIRECTS = 3;
const MAX_PROBE_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

interface RobotsGroup {
  agents: string[];
  allows: string[];
  disallows: string[];
}

function normalizeMatchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const PRIVACY_PAGE_TERMS = [
  'privacy',
  'confidentialite',
  'vie-privee',
  'vie privee',
  'donnees-personnelles',
  'donnees personnelles',
  'privacidad',
  'privacidade',
  'datenschutz',
  'privacybeleid',
  'riservatezza',
  'الخصوصية',
  'خصوصية',
  'الخصوصيه',
];

const ABOUT_PAGE_TERMS = [
  'about',
  'a-propos',
  'a propos',
  'qui-sommes-nous',
  'qui sommes-nous',
  'qui sommes nous',
  'acerca',
  'sobre',
  'chi-siamo',
  'chi siamo',
  'uber-uns',
  'uber uns',
  'ueber-uns',
  'over-ons',
  'over ons',
  'من-نحن',
  'من نحن',
  'عن-الموقع',
  'عن الموقع',
  'حول',
  'نبذة',
];

const CONTACT_PAGE_TERMS = [
  'contact',
  'contacter',
  'nous-joindre',
  'nous joindre',
  'contacto',
  'contato',
  'contatti',
  'kontakt',
  'اتصل-بنا',
  'اتصل بنا',
  'تواصل-معنا',
  'تواصل معنا',
  'التواصل',
  'تواصل',
  'اتصال',
];

const COOKIE_DISCLOSURE_TERMS = [
  'cookie',
  'temoin',
  'ملفات تعريف الارتباط',
  'ملف تعريف الارتباط',
  'كوكيز',
  'الكوكيز',
];

const THIRD_PARTY_DISCLOSURE_TERMS = [
  'google',
  'third-party',
  'third party',
  'tiers',
  'terceros',
  'drittanbieter',
  'terze parti',
  'derden',
  'طرف ثالث',
  'الطرف الثالث',
  'الجهات الخارجية',
  'جهات خارجية',
  'طرف خارجي',
  'غوغل',
  'جوجل',
  'قوقل',
];

function matchesAnyTerm(normalizedText: string, terms: string[]): boolean {
  return terms.some((term) => normalizedText.includes(term));
}

function pageMatchesTerms(page: GhostPage, terms: string[]): boolean {
  const slug = normalizeMatchText(page.slug);
  const title = normalizeMatchText(page.title);
  return matchesAnyTerm(slug, terms) || matchesAnyTerm(title, terms);
}

function compileRobotsRulePattern(rulePath: string): RegExp {
  const hasEndAnchor = rulePath.endsWith('$');
  const core = hasEndAnchor ? rulePath.slice(0, -1) : rulePath;
  const escaped = core.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${hasEndAnchor ? '$' : ''}`);
}

function isPathBlockedByGroups(groups: RobotsGroup[], testPath: string): boolean {
  let longestAllow = -1;
  let longestDisallow = -1;

  for (const group of groups) {
    for (const pattern of group.allows) {
      if (compileRobotsRulePattern(pattern).test(testPath)) {
        longestAllow = Math.max(longestAllow, pattern.length);
      }
    }
    for (const pattern of group.disallows) {
      if (compileRobotsRulePattern(pattern).test(testPath)) {
        longestDisallow = Math.max(longestDisallow, pattern.length);
      }
    }
  }

  // RFC 9309: longest match wins; on equal length, Allow takes precedence
  return longestDisallow > longestAllow;
}

export function isRobotsBlockingAgent(robotsTxt: string, userAgent: string): boolean {
  const lines = robotsTxt.split(/\r?\n/);
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let sawRuleInGroup = false;

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      if (!current || sawRuleInGroup) {
        current = { agents: [], allows: [], disallows: [] };
        groups.push(current);
        sawRuleInGroup = false;
      }
      current.agents.push(value.toLowerCase());
    } else if (current && (directive === 'disallow' || directive === 'allow')) {
      sawRuleInGroup = true;
      if (directive === 'disallow' && value !== '') {
        current.disallows.push(value);
      } else if (directive === 'allow' && value !== '') {
        current.allows.push(value);
      }
    }
  }

  const target = userAgent.toLowerCase();
  const specificGroups = groups.filter((g) => g.agents.includes(target));
  const applicable =
    specificGroups.length > 0 ? specificGroups : groups.filter((g) => g.agents.includes('*'));

  if (applicable.length === 0) {
    return false;
  }

  // Check both root "/" and a representative content path "/sample-post/"
  return (
    isPathBlockedByGroups(applicable, '/') ||
    isPathBlockedByGroups(applicable, '/sample-post/')
  );
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '::' ||
    host === '0.0.0.0'
  ) {
    return true;
  }

  // IPv6 ULA (fc00::/7), link-local (fe80::/10), IPv4-mapped loopback/private
  if (host.includes(':')) {
    if (
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb')
    ) {
      return true;
    }
    const mappedV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(host);
    if (mappedV4?.[1]) {
      return isPrivateOrLoopbackHost(mappedV4[1]);
    }
    return false;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4Match) {
    return false;
  }
  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isAllowedProbeRedirect(initialUrl: URL, nextUrl: URL): boolean {
  if (nextUrl.protocol !== 'http:' && nextUrl.protocol !== 'https:') {
    return false;
  }

  const sameOrigin = nextUrl.origin === initialUrl.origin;
  const sameHostHttpsUpgrade =
    initialUrl.protocol === 'http:' &&
    nextUrl.protocol === 'https:' &&
    nextUrl.hostname.toLowerCase() === initialUrl.hostname.toLowerCase() &&
    (nextUrl.port === '' || nextUrl.port === '443');

  if (!sameOrigin && !sameHostHttpsUpgrade) {
    return false;
  }

  // Block redirects to private/loopback/link-local hosts unless the initial URL itself used that host
  if (
    isPrivateOrLoopbackHost(nextUrl.hostname) &&
    nextUrl.hostname.toLowerCase() !== initialUrl.hostname.toLowerCase()
  ) {
    return false;
  }

  return true;
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  const contentLength = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error(`Response body exceeds ${maxBytes} byte probe limit`);
  }

  if (!res.body) {
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error(`Response body exceeds ${maxBytes} byte probe limit`);
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new Error(`Response body exceeds ${maxBytes} byte probe limit`);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString('utf8');
}

async function probeEndpoint(
  baseUrl: string,
  path: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<{ status: number | null; text: string; error?: string }> {
  let initialUrl: URL;
  try {
    initialUrl = new URL(`${baseUrl.replace(/\/+$/, '')}${path}`);
  } catch (err) {
    return { status: null, text: '', error: err instanceof Error ? err.message : String(err) };
  }

  if (initialUrl.protocol !== 'http:' && initialUrl.protocol !== 'https:') {
    return { status: null, text: '', error: `Unsupported probe protocol "${initialUrl.protocol}"` };
  }

  let currentUrl = initialUrl;

  try {
    for (let hop = 0; hop <= MAX_PROBE_REDIRECTS; hop += 1) {
      const res = await fetchImpl(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'text/plain, application/xml, text/xml, */*',
          'User-Agent': `${SERVER_NAME}/${SERVER_VERSION}`,
        },
      });

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers.get('location');
        if (!location) {
          return { status: res.status, text: '' };
        }
        if (hop === MAX_PROBE_REDIRECTS) {
          return {
            status: null,
            text: '',
            error: `Exceeded maximum of ${MAX_PROBE_REDIRECTS} redirects`,
          };
        }
        let nextUrl: URL;
        try {
          nextUrl = new URL(location, currentUrl);
        } catch {
          return { status: null, text: '', error: `Invalid redirect Location "${location}"` };
        }
        if (!isAllowedProbeRedirect(initialUrl, nextUrl)) {
          return {
            status: null,
            text: '',
            error: `Blocked cross-origin or unsafe redirect to "${nextUrl.origin}"`,
          };
        }
        currentUrl = nextUrl;
        continue;
      }

      const text = await readBoundedText(res, MAX_PROBE_BODY_BYTES);
      return { status: res.status, text };
    }

    return { status: null, text: '', error: `Exceeded maximum of ${MAX_PROBE_REDIRECTS} redirects` };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: null, text: '', error: message };
  }
}

export async function runSiteReadinessAudit(
  client: GhostClient,
  options: AuditOptions = {},
): Promise<ReadinessAuditReport> {
  const checkLiveEndpoints = options.checkLiveEndpoints ?? true;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  const fetchImpl = options.fetch ?? globalThis.fetch;

  const [site, postsResult, pagesResult, tagsResult] = await Promise.all([
    client.getSiteInfo(),
    client.fetchAllPages<GhostPost>(async (page) => {
      const res = await client.listPosts({
        page,
        limit: 100,
        include: 'tags,authors',
        formats: 'html',
      });
      return { items: res.posts, pagination: res.pagination };
    }),
    client.fetchAllPages<GhostPage>(async (page) => {
      const res = await client.listPages({
        page,
        limit: 100,
        include: 'tags,authors',
        formats: 'html',
      });
      return { items: res.pages, pagination: res.pagination };
    }),
    client.fetchAllPages<GhostTag>(async (page) => {
      const res = await client.listTags({
        page,
        limit: 100,
        include: 'count.posts',
      });
      return { items: res.tags, pagination: res.pagination };
    }),
  ]);

  const posts = postsResult.items;
  const pages = pagesResult.items;
  const tags = tagsResult.items;

  const findings: AuditFinding[] = [];
  const publishedPosts = posts.filter((p) => p.status === 'published');
  const draftPosts = posts.filter((p) => p.status === 'draft');
  const publishedPages = pages.filter((p) => p.status === 'published');
  const publicTags = tags.filter((t) => t.visibility === 'public' && !t.name.startsWith('#'));
  const isHttps = site.url.toLowerCase().startsWith('https://');

  // 0. Report pagination truncation if any collection exceeded the 50-page (5,000-item) cap
  const truncatedDetails: string[] = [];
  if (postsResult.truncated) {
    truncatedDetails.push(`Posts (${posts.length}/${postsResult.total})`);
  }
  if (pagesResult.truncated) {
    truncatedDetails.push(`Pages (${pages.length}/${pagesResult.total})`);
  }
  if (tagsResult.truncated) {
    truncatedDetails.push(`Tags (${tags.length}/${tagsResult.total})`);
  }
  if (truncatedDetails.length > 0) {
    findings.push({
      code: 'AUDIT_DATA_TRUNCATED',
      severity: 'warning',
      message: `Readiness Audit hit the 50-page (5,000-item) fetch cap for: ${truncatedDetails.join(', ')}. Counts and duplicate/metadata findings reflect only the fetched subset.`,
      examples: truncatedDetails,
    });
  }

  // 0b. HTTPS check (independent of live HTTP endpoint probes)
  if (!isHttps) {
    findings.push({
      code: 'SITE_NOT_HTTPS',
      severity: 'blocker',
      message: `Site URL "${site.url}" does not use HTTPS. Serve your public Site over HTTPS for Search and AdSense.`,
    });
  }

  // 1. Privacy Policy Page & mandatory Google AdSense disclosures
  const privacyPage = publishedPages.find((p) => pageMatchesTerms(p, PRIVACY_PAGE_TERMS));
  if (!privacyPage) {
    findings.push({
      code: 'MISSING_PRIVACY_POLICY',
      severity: 'blocker',
      message:
        'No published Privacy Policy Page found. AdSense requires a Privacy Policy disclosing third-party/Google cookie ad serving and user opt-out links.',
    });
  } else {
    const htmlNormalized = normalizeMatchText(privacyPage.html ?? '');
    const htmlLower = (privacyPage.html ?? '').toLowerCase();
    const hasCookieDisclosure =
      matchesAnyTerm(htmlNormalized, COOKIE_DISCLOSURE_TERMS) &&
      matchesAnyTerm(htmlNormalized, THIRD_PARTY_DISCLOSURE_TERMS);

    const hasGoogleAdsOptOut =
      htmlLower.includes('google.com/settings/ads') ||
      htmlLower.includes('adssettings.google.com') ||
      htmlLower.includes('myadcenter.google.com');
    const hasThirdPartyOptOut =
      htmlLower.includes('aboutads.info') ||
      htmlLower.includes('youronlinechoices.eu') ||
      htmlLower.includes('youronlinechoices.com') ||
      htmlLower.includes('youradchoices.com') ||
      htmlLower.includes('optout.networkadvertising.org');
    const hasGooglePartnerDisclosure =
      htmlLower.includes('google.com/policies/privacy/partners') ||
      htmlLower.includes('policies.google.com/technologies/partner-sites');

    const missingRequirements: string[] = [];
    if (!hasCookieDisclosure) missingRequirements.push('third-party/Google cookie disclosure');
    if (!hasGoogleAdsOptOut) missingRequirements.push('Google Ads Settings link (google.com/settings/ads)');
    if (!hasThirdPartyOptOut) missingRequirements.push('third-party opt-out link (aboutads.info/choices/)');
    if (!hasGooglePartnerDisclosure) {
      missingRequirements.push('Google Partner Sites link (google.com/policies/privacy/partners/)');
    }

    if (missingRequirements.length > 0) {
      findings.push({
        code: 'INCOMPLETE_PRIVACY_POLICY',
        severity: 'blocker',
        message: `Privacy Policy Page is missing required Google AdSense disclosure(s): ${missingRequirements.join(', ')}.`,
        examples: [privacyPage.slug],
      });
    }
  }

  // 2. Trust / E-E-A-T Pages (About & Contact)
  const hasAbout = publishedPages.some((p) => pageMatchesTerms(p, ABOUT_PAGE_TERMS));
  if (!hasAbout) {
    findings.push({
      code: 'MISSING_ABOUT_PAGE',
      severity: 'warning',
      message:
        'No published About Page found. Add an About Page explaining who runs the Site and your editorial standards (E-E-A-T).',
    });
  }

  const hasContact = publishedPages.some((p) => pageMatchesTerms(p, CONTACT_PAGE_TERMS));
  if (!hasContact) {
    findings.push({
      code: 'MISSING_CONTACT_PAGE',
      severity: 'warning',
      message:
        'No published Contact Page found. Add a Contact Page so readers and reviewers can reach the Site owner.',
    });
  }

  // 3. Duplicate & missing meta_title / meta_description across published Posts & Pages
  const publishedAll = [...publishedPosts, ...publishedPages];
  const metaTitleMap = new Map<string, string[]>();
  const metaDescMap = new Map<string, string[]>();
  const missingMetaTitleSlugs: string[] = [];
  const missingMetaDescSlugs: string[] = [];

  for (const item of publishedAll) {
    const mt = item.meta_title?.trim();
    if (mt) {
      const key = mt.toLowerCase();
      metaTitleMap.set(key, [...(metaTitleMap.get(key) ?? []), item.slug]);
    } else {
      missingMetaTitleSlugs.push(item.slug);
    }
    const md = item.meta_description?.trim();
    if (md) {
      const key = md.toLowerCase();
      metaDescMap.set(key, [...(metaDescMap.get(key) ?? []), item.slug]);
    } else {
      missingMetaDescSlugs.push(item.slug);
    }
  }

  const dupTitles = Array.from(metaTitleMap.values()).filter((slugs) => slugs.length > 1);
  if (dupTitles.length > 0) {
    findings.push({
      code: 'DUPLICATE_META_TITLE',
      severity: 'warning',
      message: `Found ${dupTitles.length} duplicate meta_title group(s) across published content.`,
      count: dupTitles.length,
      examples: dupTitles.flat().slice(0, MAX_EXAMPLES),
    });
  }

  const dupDescs = Array.from(metaDescMap.values()).filter((slugs) => slugs.length > 1);
  if (dupDescs.length > 0) {
    findings.push({
      code: 'DUPLICATE_META_DESCRIPTION',
      severity: 'warning',
      message: `Found ${dupDescs.length} duplicate meta_description group(s) across published content.`,
      count: dupDescs.length,
      examples: dupDescs.flat().slice(0, MAX_EXAMPLES),
    });
  }

  if (missingMetaTitleSlugs.length > 0) {
    findings.push({
      code: 'PUBLISHED_MISSING_META_TITLE',
      severity: 'info',
      message: `${missingMetaTitleSlugs.length} published Post(s)/Page(s) are missing a custom meta_title.`,
      count: missingMetaTitleSlugs.length,
      examples: missingMetaTitleSlugs.slice(0, MAX_EXAMPLES),
    });
  }

  if (missingMetaDescSlugs.length > 0) {
    findings.push({
      code: 'PUBLISHED_MISSING_META_DESCRIPTION',
      severity: 'info',
      message: `${missingMetaDescSlugs.length} published Post(s)/Page(s) are missing a custom meta_description.`,
      count: missingMetaDescSlugs.length,
      examples: missingMetaDescSlugs.slice(0, MAX_EXAMPLES),
    });
  }

  // 4. Thin public Tags (<= 1 post)
  const thinTags = publicTags.filter((t) => (t.count?.posts ?? 0) <= 1);
  if (thinTags.length > 0) {
    findings.push({
      code: 'THIN_PUBLIC_TAGS',
      severity: 'warning',
      message: `Found ${thinTags.length} public Tag(s) with 0-1 Posts. Consolidate thin public Tags or convert them to #internal Tags to avoid thin archive pages.`,
      count: thinTags.length,
      examples: thinTags.map((t) => t.slug).slice(0, MAX_EXAMPLES),
    });
  }

  // 5. Author E-E-A-T profile completeness via Posts include=authors
  const authorMap = new Map<string, GhostAuthor>();
  for (const post of publishedPosts) {
    for (const author of post.authors ?? []) {
      authorMap.set(author.id, author);
    }
    if (post.primary_author) {
      authorMap.set(post.primary_author.id, post.primary_author);
    }
  }
  const incompleteAuthors = Array.from(authorMap.values()).filter(
    (a) => !a.bio?.trim() || !a.profile_image?.trim(),
  );
  if (incompleteAuthors.length > 0) {
    findings.push({
      code: 'INCOMPLETE_AUTHOR_PROFILES',
      severity: 'warning',
      message: `${incompleteAuthors.length} published author(s) are missing a bio or profile image (strengthens E-E-A-T).`,
      count: incompleteAuthors.length,
      examples: incompleteAuthors.map((a) => a.slug || a.name).slice(0, MAX_EXAMPLES),
    });
  }

  // 6. Optional live public HTTP probes (/robots.txt, /sitemap.xml, /ads.txt)
  const probeResults: LiveEndpointProbe[] = [];
  if (checkLiveEndpoints) {
    const [robots, sitemap, adsTxt] = await Promise.all([
      probeEndpoint(site.url, '/robots.txt', timeoutMs, fetchImpl),
      probeEndpoint(site.url, '/sitemap.xml', timeoutMs, fetchImpl),
      probeEndpoint(site.url, '/ads.txt', timeoutMs, fetchImpl),
    ]);

    if (robots.error) {
      probeResults.push({
        endpoint: '/robots.txt',
        status: null,
        ok: false,
        note: `Probe failed: ${robots.error}`,
      });
      findings.push({
        code: 'ROBOTS_TXT_UNREACHABLE',
        severity: 'warning',
        message: `Could not fetch /robots.txt (${robots.error}).`,
      });
    } else if (robots.status !== 200) {
      probeResults.push({
        endpoint: '/robots.txt',
        status: robots.status,
        ok: false,
        note: `HTTP ${robots.status}`,
      });
      findings.push({
        code: 'ROBOTS_TXT_MISSING',
        severity: 'warning',
        message: `/robots.txt returned HTTP ${robots.status}.`,
      });
    } else {
      const blocksGooglebot = isRobotsBlockingAgent(robots.text, 'Googlebot');
      const blocksMediapartners = isRobotsBlockingAgent(robots.text, 'Mediapartners-Google');
      const ok = !blocksGooglebot && !blocksMediapartners;
      probeResults.push({
        endpoint: '/robots.txt',
        status: 200,
        ok,
        note: ok
          ? 'Reachable; Googlebot and Mediapartners-Google allowed.'
          : 'Disallows Googlebot or Mediapartners-Google!',
      });
      if (!ok) {
        findings.push({
          code: 'ROBOTS_BLOCKS_GOOGLE',
          severity: 'blocker',
          message:
            '/robots.txt disallows Googlebot or Mediapartners-Google. Unblock Google crawlers for indexing and AdSense.',
        });
      }
    }

    if (sitemap.error || sitemap.status !== 200) {
      const detail = sitemap.error ?? `HTTP ${sitemap.status}`;
      probeResults.push({
        endpoint: '/sitemap.xml',
        status: sitemap.status,
        ok: false,
        note: `Unavailable (${detail})`,
      });
      findings.push({
        code: 'SITEMAP_UNAVAILABLE',
        severity: 'warning',
        message: `/sitemap.xml is not reachable (${detail}).`,
      });
    } else {
      probeResults.push({
        endpoint: '/sitemap.xml',
        status: 200,
        ok: true,
        note: 'Reachable.',
      });
    }

    if (adsTxt.error || adsTxt.status !== 200) {
      const detail = adsTxt.error ?? `HTTP ${adsTxt.status}`;
      probeResults.push({
        endpoint: '/ads.txt',
        status: adsTxt.status,
        ok: false,
        note: `Not found (${detail})`,
      });
      findings.push({
        code: 'ADS_TXT_MISSING',
        severity: 'info',
        message:
          '/ads.txt is not currently served. After AdSense approval, place ads.txt in your active Ghost theme root or serve it via your reverse proxy/CDN.',
      });
    } else {
      probeResults.push({
        endpoint: '/ads.txt',
        status: 200,
        ok: true,
        note: 'Reachable.',
      });
    }
  }

  return {
    site: {
      title: site.title,
      url: site.url,
      version: site.version,
      https: isHttps,
    },
    summary: {
      publishedPosts: publishedPosts.length,
      draftPosts: draftPosts.length,
      publishedPages: publishedPages.length,
      publicTags: publicTags.length,
      blockers: findings.filter((f) => f.severity === 'blocker').length,
      warnings: findings.filter((f) => f.severity === 'warning').length,
      infos: findings.filter((f) => f.severity === 'info').length,
    },
    findings,
    liveEndpointProbes: {
      checked: checkLiveEndpoints,
      results: probeResults,
    },
  };
}
