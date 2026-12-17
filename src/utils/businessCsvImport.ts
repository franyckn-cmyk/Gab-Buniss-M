import type {
  Agency,
  Business,
  BusinessCategory,
  ProvinceCode
} from '../types/index.ts';

export interface CsvBusinessRowInput {
  name: string;
  category?: string;
  subcategory?: string;
  city?: string;
  province?: string;
  phone?: string;
  email?: string;
  website?: string;
  bp_address?: string;
  address?: string;
  description?: string;
  lat?: number | string;
  lng?: number | string;
  status?: Business['status'];
}

export interface CompactCsvRecord {
  n: string;   // name
  c: string;   // csv category
  sc?: string; // subcategory
  ct?: string; // city
  p?: string;  // phone
  e?: string;  // email
  w?: string;  // website
  a?: string;  // bp_address
}

interface CityGeoInfo {
  city: string;
  province: string;
  provinceCode: ProvinceCode;
  lat: number;
  lng: number;
}

const CITY_GEO_MAP: Array<{ keys: string[]; info: CityGeoInfo }> = [
  {
    keys: ['libreville', 'lbv'],
    info: { city: 'Libreville', province: 'Estuaire', provinceCode: 'estuaire', lat: 0.3901, lng: 9.4544 }
  },
  {
    keys: ['owendo'],
    info: { city: 'Owendo', province: 'Estuaire', provinceCode: 'estuaire', lat: 0.2982, lng: 9.5034 }
  },
  {
    keys: ['akanda'],
    info: { city: 'Akanda', province: 'Estuaire', provinceCode: 'estuaire', lat: 0.4892, lng: 9.4352 }
  },
  {
    keys: ['ntoum', 'nkok'],
    info: { city: 'Ntoum', province: 'Estuaire', provinceCode: 'estuaire', lat: 0.3821, lng: 9.7612 }
  },
  {
    keys: ['kango'],
    info: { city: 'Kango', province: 'Estuaire', provinceCode: 'estuaire', lat: 0.1931, lng: 10.1042 }
  },
  {
    keys: ['port-gentil', 'port gentil', 'pog'],
    info: { city: 'Port-Gentil', province: 'Ogooué-Maritime', provinceCode: 'ogooue_maritime', lat: -0.7193, lng: 8.7815 }
  },
  {
    keys: ['gamba'],
    info: { city: 'Gamba', province: 'Ogooué-Maritime', provinceCode: 'ogooue_maritime', lat: -2.6502, lng: 10.0005 }
  },
  {
    keys: ['omboue', 'omboué'],
    info: { city: 'Omboué', province: 'Ogooué-Maritime', provinceCode: 'ogooue_maritime', lat: -1.5742, lng: 9.2614 }
  },
  {
    keys: ['franceville', 'fcv'],
    info: { city: 'Franceville', province: 'Haut-Ogooué', provinceCode: 'haut_ogooue', lat: -1.6333, lng: 13.5833 }
  },
  {
    keys: ['moanda'],
    info: { city: 'Moanda', province: 'Haut-Ogooué', provinceCode: 'haut_ogooue', lat: -1.5665, lng: 13.1987 }
  },
  {
    keys: ['mounana'],
    info: { city: 'Mounana', province: 'Haut-Ogooué', provinceCode: 'haut_ogooue', lat: -1.4085, lng: 13.1585 }
  },
  {
    keys: ['lambarene', 'lambaréné'],
    info: { city: 'Lambaréné', province: 'Moyen-Ogooué', provinceCode: 'moyen_ogooue', lat: -0.7001, lng: 10.2300 }
  },
  {
    keys: ['ndjole', 'ndjolé'],
    info: { city: 'Ndjolé', province: 'Moyen-Ogooué', provinceCode: 'moyen_ogooue', lat: -0.1782, lng: 10.7641 }
  },
  {
    keys: ['mouila'],
    info: { city: 'Mouila', province: 'Ngounié', provinceCode: 'ngounie', lat: -1.8685, lng: 11.0559 }
  },
  {
    keys: ['ndende', 'ndendé'],
    info: { city: 'Ndendé', province: 'Ngounié', provinceCode: 'ngounie', lat: -2.4002, lng: 11.3582 }
  },
  {
    keys: ['tchibanga'],
    info: { city: 'Tchibanga', province: 'Nyanga', provinceCode: 'nyanga', lat: -2.8500, lng: 11.0333 }
  },
  {
    keys: ['mayumba'],
    info: { city: 'Mayumba', province: 'Nyanga', provinceCode: 'nyanga', lat: -3.4322, lng: 10.6552 }
  },
  {
    keys: ['makokou'],
    info: { city: 'Makokou', province: 'Ogooué-Ivindo', provinceCode: 'ogooue_ivindo', lat: 0.5739, lng: 12.8642 }
  },
  {
    keys: ['koulamoutou'],
    info: { city: 'Koulamoutou', province: 'Ogooué-Lolo', provinceCode: 'ogooue_lolo', lat: -1.1333, lng: 12.4833 }
  },
  {
    keys: ['lastoursville'],
    info: { city: 'Lastoursville', province: 'Ogooué-Lolo', provinceCode: 'ogooue_lolo', lat: -0.8167, lng: 12.7083 }
  },
  {
    keys: ['oyem'],
    info: { city: 'Oyem', province: 'Woleu-Ntem', provinceCode: 'woleu_ntem', lat: 1.5995, lng: 11.5793 }
  },
  {
    keys: ['bitam'],
    info: { city: 'Bitam', province: 'Woleu-Ntem', provinceCode: 'woleu_ntem', lat: 2.0762, lng: 11.5002 }
  }
];

const VALID_CATEGORIES = new Set<BusinessCategory>([
  'banque_finance',
  'energie_mines',
  'hotellerie_tourisme',
  'restauration_bars',
  'commerce_distribution',
  'sante_pharmacie',
  'btp_immobilier',
  'telecoms_tech',
  'transport_logistique',
  'agroalimentaire_foret',
  'services_conseil',
  'automobile_mecanique'
]);

const EXACT_CSV_CATEGORY_MAP: Record<string, BusinessCategory> = {
  'tourisme & loisirs': 'hotellerie_tourisme',
  'professions liberales': 'services_conseil',
  'materiaux de construction & industries chimiques': 'btp_immobilier',
  'immobilier': 'btp_immobilier',
  'secteur medical': 'sante_pharmacie',
  'banques & assurances': 'banque_finance',
  'enseignement': 'services_conseil',
  'energie & eau': 'energie_mines',
  'telecommunications & poste': 'telecoms_tech',
  'presse - edition - publicite': 'services_conseil',
  'petrole - mines & carrieres': 'energie_mines',
  'automobiles': 'automobile_mecanique',
  'transport - transit & fret': 'transport_logistique'
};

function stripAccents(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function slugifyBusinessName(input: string): string {
  const base = stripAccents(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'entreprise-gabon';
}

function fnv1aHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mapCsvCategoryToBusinessCategory(
  rawCategory?: string,
  rawSubCategory?: string
): BusinessCategory {
  const rawTrim = String(rawCategory || '').trim() as BusinessCategory;
  if (VALID_CATEGORIES.has(rawTrim)) {
    return rawTrim;
  }

  const normCat = stripAccents(rawCategory || '');
  if (EXACT_CSV_CATEGORY_MAP[normCat]) {
    return EXACT_CSV_CATEGORY_MAP[normCat];
  }

  const combined = `${normCat} ${stripAccents(rawSubCategory || '')}`;
  if (/banque|assurance|microfinance|courtage|finance/.test(combined)) return 'banque_finance';
  if (/petrole|mine|carriere|energie|eau|electricit|hydrocarb/.test(combined)) return 'energie_mines';
  if (/tourisme|hotel|loisir|voyage|billetterie|lodge|heberg/.test(combined)) return 'hotellerie_tourisme';
  if (/restaurant|gastronom|bar|cafe|boulanger|traiteur/.test(combined)) return 'restauration_bars';
  if (/sante|medical|clinique|hopital|pharmacie|laboratoire|medecin|optique|dentaire/.test(combined)) return 'sante_pharmacie';
  if (/telecom|informatique|poste|internet|logiciel|reseau|numerique/.test(combined)) return 'telecoms_tech';
  if (/transport|transit|fret|logistique|aerien|maritime|demenag|livraison/.test(combined)) return 'transport_logistique';
  if (/automobile|garage|mecanique|pneu|concessionnaire|vehicule/.test(combined)) return 'automobile_mecanique';
  if (/btp|construction|immobilier|architect|beton|genie civil|travaux|chimique/.test(combined)) return 'btp_immobilier';
  if (/agro|foret|bois|agriculture|elevage|peche|alimentaire/.test(combined)) return 'agroalimentaire_foret';
  if (/commerce|supermarche|magasin|boutique|distribution|import-export|quincaillerie/.test(combined)) return 'commerce_distribution';

  return 'services_conseil';
}

function resolveCityGeoFromToken(token: string): CityGeoInfo | null {
  const norm = stripAccents(token);
  if (!norm) return null;
  for (const entry of CITY_GEO_MAP) {
    for (const key of entry.keys) {
      if (norm.includes(key)) {
        return entry.info;
      }
    }
  }
  return null;
}

function resolveLocationsFromCsv(
  rawCity: string,
  rawAddress: string
): { primary: CityGeoInfo; secondaryCities: CityGeoInfo[] } {
  const cityStr = String(rawCity || '').trim();
  const addrStr = String(rawAddress || '').trim();

  const found: CityGeoInfo[] = [];
  const seenCities = new Set<string>();

  // Split multi-city strings such as "Libreville & Port-Gentil", "Libreville / Port-Gentil / Moanda", "Libreville (Owendo)"
  if (cityStr) {
    const tokens = cityStr
      .split(/[\/&,;()]+/)
      .map(t => t.trim())
      .filter(Boolean);

    for (const tok of tokens) {
      const geo = resolveCityGeoFromToken(tok);
      if (geo && !seenCities.has(geo.city)) {
        seenCities.add(geo.city);
        found.push(geo);
      }
    }
  }

  // Fallback inspection on bp_address when city is empty or unrecognized
  if (found.length === 0 && addrStr) {
    const addrParts = addrStr.split(/[;\/,()]+/).map(t => t.trim()).filter(Boolean);
    for (const part of addrParts) {
      const geo = resolveCityGeoFromToken(part);
      if (geo && !seenCities.has(geo.city)) {
        seenCities.add(geo.city);
        found.push(geo);
      }
    }
  }

  if (found.length === 0) {
    found.push({
      city: 'Libreville',
      province: 'Estuaire',
      provinceCode: 'estuaire',
      lat: 0.3901,
      lng: 9.4544
    });
  }

  return {
    primary: found[0],
    secondaryCities: found.slice(1)
  };
}

function spreadCoordinates(
  baseLat: number,
  baseLng: number,
  seedKey: string
): { lat: number; lng: number } {
  const h1 = fnv1aHash(`${seedKey}::lat`);
  const h2 = fnv1aHash(`${seedKey}::lng`);
  // Golden-angle / ring micro-spread (~0.004 to ~0.025 deg, ~0.4km to ~2.7km around city center)
  const angle = ((h1 % 3600) / 3600) * Math.PI * 2;
  const radius = 0.004 + ((h2 % 1000) / 1000) * 0.021;
  const lat = Math.round((baseLat + Math.sin(angle) * radius * 0.85) * 1000000) / 1000000;
  const lng = Math.round((baseLng + Math.cos(angle) * radius) * 1000000) / 1000000;
  return { lat, lng };
}

function extractContacts(rawPhone?: string, rawEmail?: string, rawWebsite?: string): {
  phone: string;
  phoneSecondary?: string;
  whatsapp?: string;
  email: string;
  website?: string;
} {
  const phoneInput = String(rawPhone || '').trim();
  let whatsapp: string | undefined;
  let phone = '';
  let phoneSecondary: string | undefined;

  if (phoneInput) {
    const waMatch = phoneInput.match(/whatsapp\s*:?\s*(\+?[\d\s.-]{6,})/i);
    if (waMatch && waMatch[1]) {
      whatsapp = waMatch[1].replace(/\s+/g, ' ').trim();
    }

    const parts = phoneInput
      .split(/[\/;]+/)
      .map(part =>
        part
          .replace(/whatsapp\s*:?/gi, '')
          .replace(/\([^)]*\)/g, '')
          .trim()
      )
      .filter(p => /\d{4,}/.test(p));

    if (parts.length > 0) {
      phone = parts[0];
    }
    if (parts.length > 1 && parts[1] !== phone) {
      phoneSecondary = parts[1];
    }
  }

  if (!phone) {
    phone = '+241 11 00 00 00';
  }

  let email = '';
  if (rawEmail && String(rawEmail).trim()) {
    const candidates = String(rawEmail)
      .split(/[\/;,\s]+/)
      .map(s => s.trim().toLowerCase())
      .filter(s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
    if (candidates.length > 0) {
      email = candidates[0];
    }
  }

  let website: string | undefined;
  if (rawWebsite && String(rawWebsite).trim()) {
    const firstSite = String(rawWebsite)
      .split(/[\/;\s]+/)
      .map(s => s.trim())
      .find(Boolean);

    if (firstSite) {
      const lower = firstSite.toLowerCase();
      if (!lower.startsWith('javascript:') && !lower.startsWith('data:') && !lower.startsWith('vbscript:')) {
        const candidateUrl = /^https?:\/\//i.test(firstSite) ? firstSite : `https://${firstSite}`;
        try {
          const parsed = new URL(candidateUrl);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            website = parsed.toString().replace(/\/$/, '');
          }
        } catch {
          // ignore malformed website
        }
      }
    }
  }

  return { phone, phoneSecondary, whatsapp, email, website };
}

function buildServicesList(category: BusinessCategory, rawSubCategory?: string): string[] {
  const fromSub = String(rawSubCategory || '')
    .split(/[\/,;]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 2);
  if (fromSub.length > 0) {
    return Array.from(new Set(fromSub)).slice(0, 6);
  }

  switch (category) {
    case 'banque_finance': return ['Services bancaires', 'Assurances', 'Conseil financier'];
    case 'energie_mines': return ['Énergie', 'Hydrocarbures', 'Industrie & Mines'];
    case 'hotellerie_tourisme': return ['Hébergement', 'Tourisme', 'Voyages & Billetterie'];
    case 'restauration_bars': return ['Restauration', 'Gastronomie', 'Traiteur'];
    case 'commerce_distribution': return ['Distribution', 'Commerce général', 'Vente au détail'];
    case 'sante_pharmacie': return ['Santé', 'Soins médicaux', 'Pharmacie'];
    case 'btp_immobilier': return ['BTP & Construction', 'Matériaux', 'Immobilier'];
    case 'telecoms_tech': return ['Télécommunications', 'Solutions IT', 'Connectivité'];
    case 'transport_logistique': return ['Transport', 'Transit & Douane', 'Logistique & Fret'];
    case 'agroalimentaire_foret': return ['Agro-industrie', 'Bois & Forêt', 'Transformation'];
    case 'automobile_mecanique': return ['Automobile', 'Entretien & Mécanique', 'Pièces détachées'];
    default: return ['Conseil aux entreprises', 'Prestations de services', 'Expertise professionnelle'];
  }
}

export function parseCsvText(csvText: string): CsvBusinessRowInput[] {
  const cleanText = String(csvText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) return [];

  // Detect delimiter (, or ;) from the header line outside quotes
  let commaCount = 0;
  let semiCount = 0;
  let inQuotesHeader = false;
  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (ch === '"') inQuotesHeader = !inQuotesHeader;
    else if (!inQuotesHeader) {
      if (ch === '\n' || ch === '\r') break;
      if (ch === ',') commaCount++;
      if (ch === ';') semiCount++;
    }
  }
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n') || ch === '\r') {
        if (ch === '\r' && next === '\n') i++;
        row.push(cell);
        if (row.some(c => c.trim().length > 0)) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some(c => c.trim().length > 0)) {
      rows.push(row);
    }
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map(h => stripAccents(h).replace(/\s+/g, '_'));
  const findIdx = (...names: string[]) => headers.findIndex(h => names.includes(h));

  const nameIdx = findIdx('name', 'nom', 'entreprise', 'raison_sociale');
  const catIdx = findIdx('category', 'categorie', 'secteur');
  const subCatIdx = findIdx('subcategory', 'sub_category', 'sous_categorie', 'activite');
  const cityIdx = findIdx('city', 'ville');
  const provIdx = findIdx('province', 'province_code');
  const phoneIdx = findIdx('phone', 'telephone', 'tel');
  const emailIdx = findIdx('email', 'courriel', 'mail');
  const webIdx = findIdx('website', 'site_web', 'site', 'url');
  const addrIdx = findIdx('bp_address', 'address', 'adresse', 'quartier');
  const descIdx = findIdx('description', 'desc');
  const latIdx = findIdx('lat', 'latitude');
  const lngIdx = findIdx('lng', 'lon', 'longitude');
  const statusIdx = findIdx('status', 'statut');

  if (nameIdx === -1) return [];

  const parsed: CsvBusinessRowInput[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const name = String(r[nameIdx] || '').trim();
    if (!name) continue;

    parsed.push({
      name,
      category: catIdx >= 0 ? String(r[catIdx] || '').trim() : undefined,
      subcategory: subCatIdx >= 0 ? String(r[subCatIdx] || '').trim() : undefined,
      city: cityIdx >= 0 ? String(r[cityIdx] || '').trim() : undefined,
      province: provIdx >= 0 ? String(r[provIdx] || '').trim() : undefined,
      phone: phoneIdx >= 0 ? String(r[phoneIdx] || '').trim() : undefined,
      email: emailIdx >= 0 ? String(r[emailIdx] || '').trim() : undefined,
      website: webIdx >= 0 ? String(r[webIdx] || '').trim() : undefined,
      bp_address: addrIdx >= 0 ? String(r[addrIdx] || '').trim() : undefined,
      description: descIdx >= 0 ? String(r[descIdx] || '').trim() : undefined,
      lat: latIdx >= 0 ? String(r[latIdx] || '').trim() : undefined,
      lng: lngIdx >= 0 ? String(r[lngIdx] || '').trim() : undefined,
      status: statusIdx >= 0 ? (String(r[statusIdx] || '').trim() as Business['status']) : undefined
    });
  }

  return parsed;
}

export function normalizeCsvRowToBusiness(
  input: CsvBusinessRowInput,
  index: number,
  options?: {
    usedSlugs?: Set<string>;
    usedIds?: Set<string>;
    defaultStatus?: Business['status'];
    idPrefix?: string;
    createdAtIso?: string;
  }
): Business {
  const cleanName = String(input.name || '').trim();
  const category = mapCsvCategoryToBusinessCategory(input.category, input.subcategory);
  const subCategory = String(input.subcategory || input.category || '').trim() || undefined;
  const rawAddress = String(input.bp_address || input.address || '').trim();
  const rawCity = String(input.city || '').trim();

  const { primary, secondaryCities } = resolveLocationsFromCsv(rawCity, rawAddress);

  const parsedLat = Number(input.lat);
  const parsedLng = Number(input.lng);
  const hasExplicitCoords =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat !== 0 &&
    parsedLng !== 0 &&
    parsedLat >= -6 &&
    parsedLat <= 4 &&
    parsedLng >= 7 &&
    parsedLng <= 16;

  const coords = hasExplicitCoords
    ? {
        lat: Math.round(parsedLat * 1000000) / 1000000,
        lng: Math.round(parsedLng * 1000000) / 1000000
      }
    : spreadCoordinates(primary.lat, primary.lng, `${cleanName}::${category}::${primary.city}::${index}`);

  const baseSlug = slugifyBusinessName(cleanName);
  let slug = baseSlug;
  if (options?.usedSlugs?.has(slug)) {
    const catSlug = `${baseSlug}-${category.replace(/_/g, '-')}`;
    if (!options.usedSlugs.has(catSlug)) {
      slug = catSlug;
    } else {
      let n = 2;
      while (options.usedSlugs.has(`${baseSlug}-${n}`)) n++;
      slug = `${baseSlug}-${n}`;
    }
  }
  options?.usedSlugs?.add(slug);

  const prefix = options?.idPrefix || 'imp';
  const shortHash = fnv1aHash(`${cleanName}|${category}|${primary.city}|${index}`).toString(36);
  let id = `${prefix}-${slug.slice(0, 42)}-${shortHash}`;
  if (options?.usedIds?.has(id)) {
    id = `${id}-${index}`;
  }
  options?.usedIds?.add(id);

  const contacts = extractContacts(input.phone, input.email, input.website);
  const cleanAddress = rawAddress || `${primary.city}, ${primary.province}`;
  const validStatuses: Business['status'][] = ['verified', 'pending', 'unverified', 'suspended', 'draft', 'rejected'];
  const status: Business['status'] =
    input.status && validStatuses.includes(input.status)
      ? input.status
      : options?.defaultStatus || 'verified';

  const descParts: string[] = [];
  if (input.description && input.description.trim()) {
    descParts.push(input.description.trim());
  } else {
    const sectorLabel = subCategory || input.category || 'Services professionnels';
    descParts.push(`${cleanName} — ${sectorLabel} basé à ${primary.city} (${primary.province}), Gabon.`);
    if (rawAddress) {
      descParts.push(`Adresse postale / localisation : ${rawAddress}.`);
    }
    if (input.phone && input.phone.includes('/')) {
      descParts.push(`Lignes téléphoniques : ${input.phone.trim()}.`);
    }
  }

  const createdAt = options?.createdAtIso || '2026-01-15T09:00:00Z';

  const branches: Agency[] = secondaryCities.map((sec, idx) => {
    const branchCoords = spreadCoordinates(sec.lat, sec.lng, `${id}::branch::${sec.city}::${idx}`);
    return {
      id: `${id}-br-${idx + 1}`,
      businessId: id,
      name: `Agence ${cleanName} - ${sec.city}`,
      isMainBranch: false,
      status: 'open',
      gpsPrecision: 'approximate',
      location: {
        province: sec.province,
        provinceCode: sec.provinceCode,
        city: sec.city,
        district: '',
        address: rawAddress || sec.city,
        coordinates: branchCoords
      },
      contact: {
        phone: contacts.phoneSecondary || contacts.phone,
        email: contacts.email || undefined,
        whatsapp: contacts.whatsapp
      },
      openingHours: {
        'Lundi - Vendredi': '08:00 - 17:00'
      },
      services: buildServicesList(category, subCategory),
      createdAt
    };
  });

  // Deterministic subtle rating between 4.2 and 4.9 based on name hash so listings look balanced
  const ratingSteps = [4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8];
  const rating = ratingSteps[fnv1aHash(id) % ratingSteps.length];

  return {
    id,
    name: cleanName,
    legalName: cleanName,
    slug,
    category,
    subCategory,
    description: descParts.join(' '),
    logo: '',
    coverImage: '',
    images: [],
    status,
    featured: false,
    gpsPrecision: hasExplicitCoords ? 'exact' : 'approximate',
    rating,
    reviewsCount: 0,
    location: {
      province: primary.province,
      provinceCode: primary.provinceCode,
      city: primary.city,
      district: rawCity && rawCity !== primary.city ? rawCity : '',
      address: cleanAddress,
      coordinates: coords
    },
    contact: {
      phone: contacts.phone,
      phoneSecondary: contacts.phoneSecondary,
      email: contacts.email,
      website: contacts.website,
      whatsapp: contacts.whatsapp
    },
    details: {
      openingHours: {
        'Lundi - Vendredi': '08:00 - 17:00'
      },
      paymentMethods: ['Airtel Money', 'Moov Money', 'Espèces'],
      services: buildServicesList(category, subCategory),
      facilities: []
    },
    stats: {
      views: 0,
      phoneClicks: 0,
      whatsappClicks: 0,
      routeClicks: 0,
      favorites: 0
    },
    branches: branches.length > 0 ? branches : undefined,
    agencies: branches.length > 0 ? branches : undefined,
    createdAt,
    claimed: false
  };
}

export function hydrateCompactCsvDirectory(
  records: CompactCsvRecord[],
  existingSlugs: Iterable<string> = [],
  existingIds: Iterable<string> = []
): Business[] {
  const usedSlugs = new Set<string>(existingSlugs);
  const usedIds = new Set<string>(existingIds);

  return records.map((rec, idx) =>
    normalizeCsvRowToBusiness(
      {
        name: rec.n,
        category: rec.c,
        subcategory: rec.sc,
        city: rec.ct,
        phone: rec.p,
        email: rec.e,
        website: rec.w,
        bp_address: rec.a
      },
      idx,
      {
        usedSlugs,
        usedIds,
        defaultStatus: 'verified',
        idPrefix: 'imp'
      }
    )
  );
}
