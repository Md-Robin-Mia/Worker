export const NEWS_SUBMISSION_CATEGORIES = [
  'National',
  'Politics',
  'Economy & Business',
  'International',
  'Sports',
  'Entertainment',
  'Technology',
] as const;

export type NewsSubmissionCategory = (typeof NEWS_SUBMISSION_CATEGORIES)[number];

export interface NewspaperCandidate {
  _id: string;
  name?: string;
  websiteUrl?: string;
}

const TECHNICAL_PREFIXES = /^(?:www\d*|m|mobile|amp|wap)\./i;

const MULTI_PART_TLDS = new Set([
  'com.bd',
  'org.bd',
  'net.bd',
  'edu.bd',
  'gov.bd',
  'ac.bd',
  'info.bd',
  'tv.bd',
  'co.uk',
  'org.uk',
  'co.in',
  'net.in',
  'org.in',
  'co.jp',
  'com.au',
  'net.au',
  'org.au',
  'com.sg',
  'com.pk',
  'com.my',
  'com.tr',
  'co.za',
  'com.br',
]);

const SHARED_HOST_BASES = new Set([
  'blogspot.com',
  'wordpress.com',
  'wixsite.com',
  'weebly.com',
  'netlify.app',
  'vercel.app',
  'github.io',
  'herokuapp.com',
  'onrender.com',
  'medium.com',
  'substack.com',
  'tumblr.com',
  'pages.dev',
  'web.app',
  'firebaseapp.com',
  'facebook.com',
  'fb.com',
  'fb.watch',
  'youtube.com',
  'youtu.be',
]);

const GENERIC_SUBDOMAIN_TOKENS = new Set([
  'news',
  'blog',
  'post',
  'live',
  'info',
  'online',
  'portal',
  'daily',
  'bangla',
  'bn',
  'en',
  'english',
  'epaper',
  'e-paper',
  'paper',
  'sports',
  'sport',
  'tech',
  'video',
  'videos',
  'media',
  'archive',
  'edition',
  'today',
  'home',
  'web',
  'app',
]);

function parseUrlSafely(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed;
  } catch {
    return null;
  }
}

function unwrapRedirectUrl(rawUrl: string): string {
  let current = rawUrl.trim();
  for (let depth = 0; depth < 3; depth += 1) {
    const parsed = parseUrlSafely(current);
    if (!parsed) break;
    const host = parsed.hostname.toLowerCase();

    if (
      (host === 'l.facebook.com' ||
        host === 'lm.facebook.com' ||
        host === 'm.facebook.com' ||
        host === 'www.facebook.com') &&
      parsed.pathname === '/l.php'
    ) {
      const target = parsed.searchParams.get('u');
      if (target) {
        current = target;
        continue;
      }
    }

    if (
      (host === 'www.google.com' || host === 'google.com') &&
      parsed.pathname === '/url'
    ) {
      const target = parsed.searchParams.get('q') || parsed.searchParams.get('url');
      if (target) {
        current = target;
        continue;
      }
    }

    if (host.endsWith('.cdn.ampproject.org')) {
      const ampMatch = parsed.pathname.match(/^\/[cv]\/s\/([^/]+)(.*)$/i);
      if (ampMatch) {
        current = `https://${ampMatch[1]}${ampMatch[2] || ''}`;
        continue;
      }
      const ampHttpMatch = parsed.pathname.match(/^\/[cv]\/([^/]+)(.*)$/i);
      if (ampHttpMatch) {
        current = `https://${ampHttpMatch[1]}${ampHttpMatch[2] || ''}`;
        continue;
      }
    }

    break;
  }
  return current;
}

function stripTechnicalSubdomains(hostname: string): string {
  let host = hostname.toLowerCase().trim().replace(/\.+$/, '');
  while (TECHNICAL_PREFIXES.test(host)) {
    host = host.replace(TECHNICAL_PREFIXES, '');
  }
  return host;
}

function getRegistrableDomain(host: string): string {
  const labels = host.split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
  if (MULTI_PART_TLDS.has(lastTwo) && labels.length >= 3) {
    return labels.slice(-3).join('.');
  }
  return lastTwo;
}

function getFirstSubdomainLabel(host: string): string | null {
  const base = getRegistrableDomain(host);
  if (host === base) return null;
  const prefix = host.slice(0, host.length - base.length - 1);
  if (!prefix) return null;
  return prefix.split('.')[0] || null;
}

function normalizeSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripLeadingPortalWords(name: string): string {
  return name.replace(/^(?:the|daily|dainik)\s+/i, '').trim();
}

function normalizePath(pathname: string): string {
  const trimmed = pathname.toLowerCase().replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export interface MatchNewspaperOptions {
  canonicalUrl?: string;
  siteName?: string;
  title?: string;
}

function scoreNewspaperAgainstUrl(
  np: NewspaperCandidate,
  parsedUrl: URL,
): number {
  if (!np.websiteUrl) return 0;
  const parsedNp = parseUrlSafely(np.websiteUrl);
  if (!parsedNp) return 0;

  const urlHost = stripTechnicalSubdomains(parsedUrl.hostname);
  const urlBase = getRegistrableDomain(urlHost);
  const urlFirstSub = getFirstSubdomainLabel(urlHost);
  const urlFirstLabel = urlHost.split('.')[0] || '';
  const urlPath = normalizePath(parsedUrl.pathname);

  const npHost = stripTechnicalSubdomains(parsedNp.hostname);
  const npBase = getRegistrableDomain(npHost);
  const npFirstSub = getFirstSubdomainLabel(npHost);
  const npFirstLabel = npHost.split('.')[0] || '';
  const npPath = normalizePath(parsedNp.pathname);
  const npNameSlug = normalizeSlug(np.name || '');
  const npCoreNameSlug = normalizeSlug(stripLeadingPortalWords(np.name || ''));
  const isSharedHost = SHARED_HOST_BASES.has(urlBase);

  if (npHost === urlHost) {
    if (npPath !== '/' && (urlPath === npPath || urlPath.startsWith(`${npPath}/`))) {
      return 1000 + npPath.length;
    }
    if (isSharedHost && npPath !== '/') {
      return 0;
    }
    if (npPath === '/') {
      return 920;
    }
    return 880;
  }

  if (urlBase === npBase) {
    if (urlFirstSub && npFirstSub && urlFirstSub === npFirstSub) {
      return 860;
    }
    if (urlHost.endsWith(`.${npHost}`)) {
      if (isSharedHost) return 0;
      let score = 700;
      if (urlFirstSub) {
        if (
          (npPath !== '/' && (npPath === `/${urlFirstSub}` || npPath.startsWith(`/${urlFirstSub}/`))) ||
          (npNameSlug && npNameSlug.includes(normalizeSlug(urlFirstSub)))
        ) {
          score += 140;
        }
      }
      return score;
    }
    if (npHost.endsWith(`.${urlHost}`)) {
      return isSharedHost ? 0 : 620;
    }
    if (!isSharedHost && (!urlFirstSub || !npFirstSub)) {
      return 520;
    }
    if (!isSharedHost) {
      return 420;
    }
    return 0;
  }

  const npFirstSlug = normalizeSlug(npFirstLabel);
  if (urlFirstSub && urlFirstLabel.length >= 3 && !GENERIC_SUBDOMAIN_TOKENS.has(urlFirstLabel)) {
    const firstSlug = normalizeSlug(urlFirstLabel);
    if (
      firstSlug &&
      (firstSlug === npFirstSlug ||
        firstSlug === npNameSlug ||
        (npCoreNameSlug.length >= 4 && firstSlug === npCoreNameSlug))
    ) {
      return 380;
    }
  }

  const urlPrimarySlug = normalizeSlug(urlFirstSub ? urlBase.split('.')[0] || '' : urlFirstLabel);
  if (
    urlPrimarySlug.length >= 4 &&
    npFirstSlug.length >= 4 &&
    !GENERIC_SUBDOMAIN_TOKENS.has(npFirstLabel) &&
    urlPrimarySlug === npFirstSlug
  ) {
    return 340;
  }

  const hostSlug = normalizeSlug(urlHost);
  if (npNameSlug.length >= 4 && hostSlug.includes(npNameSlug)) {
    return 260;
  }
  if (npCoreNameSlug.length >= 4 && hostSlug.includes(npCoreNameSlug)) {
    return 240;
  }

  return 0;
}

function scoreNewspaperAgainstSignals(
  np: NewspaperCandidate,
  options?: MatchNewspaperOptions,
): number {
  const npNameSlug = normalizeSlug(np.name || '');
  const npCoreNameSlug = normalizeSlug(stripLeadingPortalWords(np.name || ''));
  if (npNameSlug.length < 4 && npCoreNameSlug.length < 4) return 0;

  const siteSlug = normalizeSlug(options?.siteName || '');
  if (siteSlug.length >= 4) {
    if (siteSlug === npNameSlug || (npCoreNameSlug.length >= 4 && siteSlug === npCoreNameSlug)) {
      return 220;
    }
    if (
      (npNameSlug.length >= 5 && siteSlug.includes(npNameSlug)) ||
      (npCoreNameSlug.length >= 5 && siteSlug.includes(npCoreNameSlug))
    ) {
      return 200;
    }
  }

  const title = (options?.title || '').trim();
  if (title) {
    const segments = title.split(/\s*[|–—-]\s*/).map((part) => part.trim()).filter(Boolean);
    const trailing = segments.length > 1 ? segments[segments.length - 1] : '';
    const trailingSlug = normalizeSlug(trailing);
    if (
      trailingSlug.length >= 4 &&
      (trailingSlug === npNameSlug || (npCoreNameSlug.length >= 4 && trailingSlug === npCoreNameSlug))
    ) {
      return 180;
    }
  }

  return 0;
}

/**
 * Matches a news article URL against registered newspaper portals.
 * Prioritizes exact host/path matches, then subdomain first-label matches
 * (so subdomains like `sub.portal.com` or `portal.blogspot.com` select by
 * their first part), then parent/base domain, slug, and metadata site-name matches.
 */
export function matchNewspaperByUrl<T extends NewspaperCandidate>(
  rawUrl: string,
  newspapers: T[],
  options?: MatchNewspaperOptions,
): T | null {
  if (!Array.isArray(newspapers) || newspapers.length === 0) {
    return null;
  }

  const candidateUrls = [rawUrl, options?.canonicalUrl]
    .filter((value): value is string => Boolean(value && value.trim()))
    .map((value) => parseUrlSafely(unwrapRedirectUrl(value)))
    .filter((parsed): parsed is URL => parsed !== null);

  let bestMatch: T | null = null;
  let bestScore = 0;

  for (const np of newspapers) {
    let score = 0;
    for (const parsedUrl of candidateUrls) {
      const urlScore = scoreNewspaperAgainstUrl(np, parsedUrl);
      if (urlScore > score) score = urlScore;
    }
    if (score === 0 && options) {
      score = scoreNewspaperAgainstSignals(np, options);
    }

    if (score > bestScore) {
      bestScore = score;
      bestMatch = np;
    }
  }

  return bestMatch;
}

interface CategoryRule {
  category: NewsSubmissionCategory;
  sectionPatterns: RegExp[];
  urlPatterns: RegExp[];
  textKeywords: string[];
}

const CATEGORY_RULES: CategoryRule[] = [
  {
    category: 'Sports',
    sectionPatterns: [/\bsports?\b/i, /\bcricket\b/i, /\bfootball\b/i, /খেলা/i, /ক্রিকেট/i, /ফুটবল/i],
    urlPatterns: [
      /(?:^|[/.=-])(sports?|khela|cricket|football|soccer|fifa|icc|bpl|ipl|tennis|badminton|olympics?)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'cricket',
      'football',
      'soccer',
      'fifa',
      'icc',
      'bpl',
      'ipl',
      't20',
      'odi',
      'test match',
      'world cup',
      'premier league',
      'champions league',
      'olympic',
      'shakib',
      'tamim',
      'liton',
      'messi',
      'ronaldo',
      'mbappe',
      'tournament',
      'trophy',
      'wicket',
      'innings',
      'century',
      'coach',
      'stadium',
      'match',
      'ক্রিকেট',
      'ফুটবল',
      'খেলা',
      'বিশ্বকাপ',
      'বিপিএল',
      'আইপিএল',
      'সাকিব',
      'তামিম',
      'লিটন',
      'ম্যাচ',
      'অধিনায়ক',
      'উইকেট',
      'সেঞ্চুরি',
      'গোল',
      'টুর্নামেন্ট',
      'শিরোপা',
      'স্টেডিয়াম',
    ],
  },
  {
    category: 'Entertainment',
    sectionPatterns: [
      /\bentertainment\b/i,
      /\bshowbiz\b/i,
      /\bculture\b/i,
      /\bcinema\b/i,
      /\bmusic\b/i,
      /বিনোদন/i,
      /সিনেমা/i,
      /নাটক/i,
    ],
    urlPatterns: [
      /(?:^|[/.=-])(entertainment|binodon|showbiz|cinema|movies?|film|music|drama|natok|celebrity|bollywood|hollywood|dhallywood|lifestyle-entertainment)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'entertainment',
      'movie',
      'film',
      'cinema',
      'actor',
      'actress',
      'singer',
      'music',
      'song',
      'drama',
      'natok',
      'netflix',
      'bollywood',
      'hollywood',
      'dhallywood',
      'shakib khan',
      'celebrity',
      'oscar',
      'box office',
      'trailer',
      'teaser',
      'web series',
      'বিনোদন',
      'সিনেমা',
      'চলচ্চিত্র',
      'নাটক',
      'গান',
      'অভিনেতা',
      'অভিনেত্রী',
      'নায়ক',
      'নায়িকা',
      'গায়ক',
      'শাকিব খান',
      'ওটিটি',
      'বলিউড',
      'হলিউড',
      'ঢালিউড',
      'অ্যালবাম',
      'অ্যাওয়ার্ড',
      'ওয়েব সিরিজ',
    ],
  },
  {
    category: 'Technology',
    sectionPatterns: [
      /\btech(?:nology)?\b/i,
      /\bscience\b/i,
      /\bict\b/i,
      /\bgadgets?\b/i,
      /প্রযুক্তি/i,
      /তথ্যপ্রযুক্তি/i,
      /বিজ্ঞান/i,
    ],
    urlPatterns: [
      /(?:^|[/.=-])(tech|technology|science|ict|prozukti|gadget|gadgets|cyber|ai|telecom|digital)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'technology',
      'artificial intelligence',
      'chatgpt',
      'openai',
      'smartphone',
      'iphone',
      'android',
      'samsung',
      'google',
      'apple',
      'microsoft',
      'meta',
      'tesla',
      'spacex',
      'nasa',
      'cyber',
      'cybersecurity',
      'hacker',
      'software',
      'laptop',
      'gadget',
      '5g',
      'robot',
      'robotics',
      'semiconductor',
      'satellite',
      'প্রযুক্তি',
      'তথ্যপ্রযুক্তি',
      'কৃত্রিম বুদ্ধিমত্তা',
      'স্মার্টফোন',
      'আইফোন',
      'অ্যান্ড্রয়েড',
      'সাইবার',
      'হ্যাক',
      'সফটওয়্যার',
      'গ্যাজেট',
      'রোবট',
      'নাসা',
      'গুগল',
      'অ্যাপল',
      'স্যাটেলাইট',
      'ইন্টারনেট',
    ],
  },
  {
    category: 'Economy & Business',
    sectionPatterns: [
      /\beconom(?:y|ic)\b/i,
      /\bbusiness\b/i,
      /\bfinance\b/i,
      /\bmarket\b/i,
      /\btrade\b/i,
      /অর্থনীতি/i,
      /বাণিজ্য/i,
      /ব্যবসা/i,
    ],
    urlPatterns: [
      /(?:^|[/.=-])(economy|economics|business|finance|market|trade|bank|banking|sharemarket|stock|orthoniti|banijjo|commerce)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'economy',
      'economic',
      'business',
      'bank',
      'bangladesh bank',
      'central bank',
      'gdp',
      'inflation',
      'stock market',
      'share market',
      'dse',
      'remittance',
      'export',
      'import',
      'garment',
      'rmg',
      'budget',
      'tax',
      'vat',
      'revenue',
      'loan',
      'investment',
      'forex',
      'reserve',
      'imf',
      'world bank',
      'trade',
      'dollar',
      'taka',
      'gold price',
      'অর্থনীতি',
      'বাণিজ্য',
      'ব্যবসা',
      'ব্যাংক',
      'বাংলাদেশ ব্যাংক',
      'শেয়ারবাজার',
      'রেমিট্যান্স',
      'রপ্তানি',
      'আমদানি',
      'বাজেট',
      'মূল্যস্ফীতি',
      'গার্মেন্টস',
      'বিনিয়োগ',
      'রিজার্ভ',
      'ডলার',
      'রাজস্ব',
      'ঋণ',
      'ভ্যাট',
    ],
  },
  {
    category: 'Politics',
    sectionPatterns: [/\bpolitics?\b/i, /\belection\b/i, /রাজনীতি/i, /নির্বাচন/i],
    urlPatterns: [
      /(?:^|[/.=-])(politics|political|rajniti|election|parliament|govt)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'politics',
      'political',
      'election',
      'parliament',
      'prime minister',
      'chief adviser',
      'cabinet',
      'bnp',
      'awami league',
      'jamaat',
      'ncp',
      'opposition',
      'rally',
      'protest',
      'constitution',
      'reform',
      'voting',
      'ballot',
      'mp',
      'minister',
      'রাজনীতি',
      'রাজনৈতিক',
      'নির্বাচন',
      'সংসদ',
      'বিএনপি',
      'আওয়ামী লীগ',
      'জামায়াত',
      'প্রধান উপদেষ্টা',
      'উপদেষ্টা',
      'প্রধানমন্ত্রী',
      'মন্ত্রী',
      'সমাবেশ',
      'ভোট',
      'বিরোধী দল',
      'সংবিধান',
      'সংস্কার',
    ],
  },
  {
    category: 'International',
    sectionPatterns: [
      /\binternational\b/i,
      /\bworld\b/i,
      /\bglobal\b/i,
      /\bforeign\b/i,
      /আন্তর্জাতিক/i,
      /বিশ্ব/i,
      /বিদেশ/i,
    ],
    urlPatterns: [
      /(?:^|[/.=-])(international|world|global|foreign|antarjatik|bissho|asia|europe|usa|america|middle-east|india|china)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'international',
      'world',
      'united nations',
      'usa',
      'united states',
      'america',
      'trump',
      'biden',
      'white house',
      'russia',
      'ukraine',
      'putin',
      'china',
      'beijing',
      'india',
      'delhi',
      'modi',
      'pakistan',
      'israel',
      'gaza',
      'palestine',
      'iran',
      'middle east',
      'europe',
      'london',
      'uk',
      'nato',
      'আন্তর্জাতিক',
      'বিশ্ব',
      'যুক্তরাষ্ট্র',
      'আমেরিকা',
      'ট্রাম্প',
      'হোয়াইট হাউস',
      'ভারত',
      'দিল্লি',
      'মোদি',
      'চীন',
      'রাশিয়া',
      'ইউক্রেন',
      'পুতিন',
      'ইসরায়েল',
      'গাজা',
      'ফিলিস্তিন',
      'ইরান',
      'জাতিসংঘ',
      'পাকিস্তান',
      'মধ্যপ্রাচ্য',
      'ইউরোপ',
      'লন্ডন',
    ],
  },
  {
    category: 'National',
    sectionPatterns: [
      /\bnational\b/i,
      /\bbangladesh\b/i,
      /\bcountry\b/i,
      /\bcrime\b/i,
      /\beducation\b/i,
      /জাতীয়/i,
      /বাংলাদেশ/i,
      /সারাদেশ/i,
    ],
    urlPatterns: [
      /(?:^|[/.=-])(national|bangladesh|country|dhaka|jatio|desh|saradesh|district|crime|education|health|environment)(?:$|[/.=-])/i,
    ],
    textKeywords: [
      'national',
      'bangladesh',
      'dhaka',
      'chattogram',
      'chittagong',
      'sylhet',
      'rajshahi',
      'khulna',
      'barishal',
      'rangpur',
      'mymensingh',
      'police',
      'rab',
      'dmp',
      'high court',
      'supreme court',
      'accident',
      'flood',
      'weather',
      'bmd',
      'education',
      'university',
      'ssc',
      'hsc',
      'hospital',
      'dengue',
      'জাতীয়',
      'বাংলাদেশ',
      'ঢাকা',
      'চট্টগ্রাম',
      'সিলেট',
      'রাজশাহী',
      'খুলনা',
      'বরিশাল',
      'রংপুর',
      'ময়মনসিংহ',
      'পুলিশ',
      'র‍্যাব',
      'আদালত',
      'হাইকোর্ট',
      'দুর্ঘটনা',
      'আবহাওয়া',
      'বন্যা',
      'শিক্ষা',
      'বিশ্ববিদ্যালয়',
      'হাসপাতাল',
      'ডেঙ্গু',
      'সারাদেশ',
    ],
  },
];

export interface CategoryDetectionInput {
  url?: string;
  title?: string;
  section?: string;
  description?: string;
}

export interface CategoryDetectionResult {
  category: NewsSubmissionCategory;
  detected: boolean;
  confidence: number;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(haystack: string, keyword: string): boolean {
  // Use word boundaries for ASCII words so e.g. "ai" doesn't match inside "fair",
  // and plain includes for non-ASCII (Bangla) phrases.
  if (/^[\x00-\x7F]+$/.test(keyword)) {
    const regex = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, 'i');
    return regex.test(haystack);
  }
  return haystack.includes(keyword);
}

/**
 * Classifies a news article into one of the supported submission categories
 * using article section metadata, URL path/subdomain segments, headline, and description
 * (supports both English and Bangla).
 */
export function detectNewsCategory(input: CategoryDetectionInput): CategoryDetectionResult {
  const section = (input.section || '').trim();
  const title = (input.title || '').trim();
  const description = (input.description || '').trim();
  const parsedUrl = input.url ? parseUrlSafely(input.url) : null;
  const urlTarget = parsedUrl ? `${parsedUrl.hostname} ${parsedUrl.pathname}` : (input.url || '').trim();

  const scores = new Map<NewsSubmissionCategory, number>();
  for (const cat of NEWS_SUBMISSION_CATEGORIES) {
    scores.set(cat, 0);
  }

  for (const rule of CATEGORY_RULES) {
    let score = 0;

    if (section) {
      for (const pattern of rule.sectionPatterns) {
        if (pattern.test(section)) {
          score += 12;
          break;
        }
      }
    }

    if (urlTarget) {
      for (const pattern of rule.urlPatterns) {
        if (pattern.test(urlTarget)) {
          score += 8;
          break;
        }
      }
    }

    if (title) {
      const lowerTitle = title.toLowerCase();
      let titleHits = 0;
      for (const kw of rule.textKeywords) {
        if (matchesKeyword(lowerTitle, kw)) {
          titleHits += 1;
        }
      }
      score += Math.min(titleHits, 4) * 5;
    }

    if (description) {
      const lowerDesc = description.toLowerCase();
      let descHits = 0;
      for (const kw of rule.textKeywords) {
        if (matchesKeyword(lowerDesc, kw)) {
          descHits += 1;
        }
      }
      score += Math.min(descHits, 4) * 2;
    }

    scores.set(rule.category, score);
  }

  let bestCategory: NewsSubmissionCategory = 'National';
  let bestScore = 0;

  for (const rule of CATEGORY_RULES) {
    const score = scores.get(rule.category) || 0;
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  return {
    category: bestCategory,
    detected: bestScore > 0,
    confidence: bestScore,
  };
}
