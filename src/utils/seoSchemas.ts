export interface SchemaBreadcrumbItem {
  name: string;
  url: string;
}

export interface SchemaFAQItem {
  question: string;
  answer: string;
}

const DEFAULT_BASE_URL = 'https://aasthasaysrasta.com';
const ORGANIZATION_NAME = 'Aastha Sey Raasta Seva';
const LOGO_URL = 'https://aasthasaysrasta.com/assets/images/logo.png';

export function getBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }
  return DEFAULT_BASE_URL;
}

/**
 * Normalizes a canonical URL to the primary https://aasthasaysrasta.com domain
 * (correcting legacy aasthaserasta.com, http://, www., and trailing slashes).
 */
export function normalizeCanonicalUrl(url?: string | null, fallbackPath = ''): string {
  const cleanFallback = fallbackPath
    ? `${DEFAULT_BASE_URL}${fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`}`
    : DEFAULT_BASE_URL;
  const raw = (url || '').trim() || cleanFallback;

  let normalized = raw
    .replace(/^https?:\/\/(?:www\.)?aasthaserasta\.com/i, DEFAULT_BASE_URL)
    .replace(/^https?:\/\/(?:www\.)?aasthasaysrasta\.com/i, DEFAULT_BASE_URL);

  if (normalized.startsWith('/')) {
    normalized = `${DEFAULT_BASE_URL}${normalized}`;
  }

  if (normalized.length > `${DEFAULT_BASE_URL}/`.length && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }

  return normalized;
}

/**
 * Organization & LocalBusiness JSON-LD Schema
 */
export function buildLocalBusinessSchema(customSettings?: any) {
  const baseUrl = getBaseUrl();
  const phone = customSettings?.phone1 || '+91 9111099799';
  const altPhone = customSettings?.phone2 || '+91 9516355155';
  const email = customSettings?.email || 'aasthaserasta@gmail.com';
  const businessName = customSettings?.businessName || ORGANIZATION_NAME;
  const addressStr = customSettings?.address || '78 Manipark Way';
  const city = customSettings?.city || 'Ujjain';
  const state = customSettings?.state || 'Madhya Pradesh';
  const pincode = customSettings?.pincode || '456001';

  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${baseUrl}/#organization`,
    name: businessName,
    alternateName: [
      'Aastha Sey Raasta - Ujjain Temple Pooja & Yatra Seva Kendra',
      'Ujjain Mahakaleshwar Pandit Booking Kendra',
      'Aastha Sey Raasta Seva Foundation Ujjain',
    ],
    url: baseUrl,
    logo: LOGO_URL,
    image: [
      LOGO_URL,
      `${baseUrl}/assets/images/header_bg_spiritual_1786196057015.jpg`,
      `${baseUrl}/assets/images/pooja_rudrabhishek_1786196070818.jpg`,
    ],
    description:
      'Certified Gurukul Brahmins & Vedic Acharyas in Ujjain providing authentic Mahakaleshwar Rudrabhishek, Mangalnath Bhat Pooja, Kaal Sarp Dosh Shanti, Pitru Dosh Narayan Bali, Baglamukhi Havan at Nalkheda, and spiritual pilgrimage yatra packages across Madhya Pradesh.',
    telephone: phone,
    email: email,
    priceRange: '₹500 - ₹51000',
    currenciesAccepted: 'INR',
    paymentAccepted: 'Cash, UPI, Credit Card, Debit Card, Net Banking',
    address: {
      '@type': 'PostalAddress',
      streetAddress: addressStr,
      addressLocality: city,
      addressRegion: state,
      postalCode: pincode,
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: 23.1827,
      longitude: 75.7682,
    },
    hasMap: customSettings?.googleBusinessProfile || 'https://share.google/K9C4Q4j0IYF7hrtLj',
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday',
        ],
        opens: '00:00',
        closes: '23:59',
        description: '24/7 Helpline & Sankalp Booking Center for Ujjain Temple Poojas & Yatras',
      },
    ],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: phone,
        contactType: 'customer service',
        areaServed: 'IN',
        availableLanguage: ['Hindi', 'English', 'Sanskrit'],
      },
      {
        '@type': 'ContactPoint',
        telephone: altPhone,
        contactType: 'reservations',
        areaServed: 'IN',
        availableLanguage: ['Hindi', 'English'],
      },
    ],
    areaServed: [
      'Ujjain',
      'Omkareshwar',
      'Nalkheda',
      'Indore',
      'Madhya Pradesh',
      'India',
    ],
    knowsAbout: [
      'Ujjain Mahakaleshwar Temple',
      'Rudrabhishek Pooja Vidhi & Samagri',
      'Mangalnath & Angareshwar Bhat Pooja for Mangal Dosh Shanti',
      'Kaal Sarp Dosh Shanti Pooja Ujjain',
      'Pitru Dosh & Narayan Bali Pooja at Ramghat Ujjain',
      'Maa Baglamukhi Havan at Nalkheda',
      'Mahamrityunjaya Jaap & Chandi Path',
      '84 Mahadev Yatra Ujjain',
      'Ujjain Omkareshwar Tour Packages',
      'Char Dham Yatra Uttarakhand',
    ],
    sameAs: Array.from(
      new Set(
        [
          customSettings?.socialFacebook &&
          !customSettings.socialFacebook.includes('facebook.com/aasthaserasta')
            ? customSettings.socialFacebook
            : 'https://www.facebook.com/aasthaseyraasta',
          customSettings?.socialInstagram &&
          !customSettings.socialInstagram.includes('instagram.com/aasthaserasta')
            ? customSettings.socialInstagram
            : 'https://www.instagram.com/aasthaseyraasta',
          customSettings?.socialYoutube &&
          !customSettings.socialYoutube.includes('youtube.com/@aasthaserasta')
            ? customSettings.socialYoutube
            : 'https://www.youtube.com/@aasthaseyraasta',
          customSettings?.googleBusinessProfile || 'https://share.google/K9C4Q4j0IYF7hrtLj',
        ].filter(Boolean)
      )
    ),
  };
}

export function buildOrganizationSchema(customSettings?: any) {
  return buildLocalBusinessSchema(customSettings);
}

/**
 * WebSite Schema with Sitelinks Searchbox
 */
export function buildWebSiteSchema() {
  const baseUrl = getBaseUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${baseUrl}/#website`,
    url: baseUrl,
    name: 'Aastha Sey Raasta Seva',
    publisher: {
      '@id': `${baseUrl}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${baseUrl}/pooja-services?search={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

/**
 * BreadcrumbList Schema
 */
export function buildBreadcrumbSchema(items: SchemaBreadcrumbItem[]) {
  const baseUrl = getBaseUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${baseUrl}${item.url}`,
    })),
  };
}

/**
 * FAQPage Schema for Answer Engine Optimization (AEO & AI Search)
 */
export function buildFAQSchema(faqs: SchemaFAQItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: typeof f.answer === 'string' ? f.answer.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') : f.answer,
      },
    })),
  };
}

/**
 * Service / Event Schema for Poojas & Rituals with rich AEO & GEO metadata
 */
export function buildPoojaServiceSchema(
  pooja: {
    name: string;
    hindiName?: string;
    slug: string;
    shortDescription: string;
    description?: string;
    featuredImage?: string;
    templeName?: string;
    location?: string;
    city?: string;
    state?: string;
    duration?: string;
    categoryName?: string;
    price?: number | null;
    packages?: Array<{ name: string; price: number; description: string }>;
    faqs?: Array<{ question: string; answer: string }>;
  },
  customSettings?: any
) {
  const baseUrl = getBaseUrl();
  const pageUrl = `${baseUrl}/pooja/${pooja.slug}`;
  const phone = customSettings?.phone1 || '+91 9111099799';
  const addressStr = customSettings?.address || '78 Manipark Way';

  const defaultPrice = pooja.price || 3500;
  const minPrice = pooja.packages?.length
    ? Math.min(...pooja.packages.map((p) => p.price))
    : defaultPrice;
  const maxPrice = pooja.packages?.length
    ? Math.max(...pooja.packages.map((p) => p.price))
    : defaultPrice * 3;

  const image = pooja.featuredImage
    ? pooja.featuredImage.startsWith('http')
      ? pooja.featuredImage
      : `${baseUrl}${pooja.featuredImage}`
    : LOGO_URL;

  const temple = pooja.templeName || 'Sacred Temples & Teerth Kshetra, Ujjain';
  const cityName = pooja.city || 'Ujjain';

  const schema: any = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${pageUrl}/#service`,
    name: pooja.name,
    alternateName: pooja.hindiName,
    url: pageUrl,
    image,
    description: pooja.description || pooja.shortDescription,
    category: pooja.categoryName || 'Dosh Shanti & Vedic Poojas',
    serviceType: 'Vedic Pooja & Temple Remedial Ritual',
    provider: {
      '@type': 'LocalBusiness',
      name: 'Aastha Sey Raasta Seva',
      url: baseUrl,
      telephone: phone,
      priceRange: '₹1100 - ₹21000',
      address: {
        '@type': 'PostalAddress',
        streetAddress: addressStr,
        addressLocality: cityName,
        addressRegion: pooja.state || 'Madhya Pradesh',
        postalCode: '456001',
        addressCountry: 'IN',
      },
      geo: {
        '@type': 'GeoCoordinates',
        latitude: 23.1827,
        longitude: 75.7682,
      },
    },
    areaServed: {
      '@type': 'AdministrativeArea',
      name: `${temple}, ${cityName}, Madhya Pradesh, India`,
    },
    termsOfService: `${baseUrl}/terms-and-conditions`,
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'INR',
      lowPrice: minPrice,
      highPrice: maxPrice,
      offerCount: pooja.packages?.length || 1,
      availability: 'https://schema.org/InStock',
      seller: {
        '@type': 'Organization',
        name: 'Aastha Sey Raasta Seva',
        url: baseUrl,
      },
    },
  };

  return schema;
}

/**
 * HowTo Schema for Step-by-Step Vedic Rituals (AEO & AI Search)
 */
export function buildHowToSchema(pooja: {
  name: string;
  slug: string;
  shortDescription: string;
  duration?: string;
  procedureSteps?: string[];
  featuredImage?: string;
  templeName?: string;
  city?: string;
}) {
  const baseUrl = getBaseUrl();
  const pageUrl = `${baseUrl}/pooja/${pooja.slug}`;
  const steps = pooja.procedureSteps || [];

  if (steps.length === 0) return null;

  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    '@id': `${pageUrl}/#howto`,
    name: `Vedic Vidhi & Steps for ${pooja.name}`,
    description: `Complete step-by-step Vedic ritual process for ${pooja.name} conducted at ${pooja.templeName || 'sacred Vedic sanctums'} in ${pooja.city || 'Ujjain'}.`,
    totalTime: pooja.duration ? `PT3H` : 'PT3H',
    image: pooja.featuredImage
      ? pooja.featuredImage.startsWith('http')
        ? pooja.featuredImage
        : `${baseUrl}${pooja.featuredImage}`
      : LOGO_URL,
    step: steps.map((s, idx) => {
      const colonIdx = s.indexOf(':');
      const title = colonIdx > -1 ? s.substring(0, colonIdx).trim() : `Step ${idx + 1}`;
      const text = colonIdx > -1 ? s.substring(colonIdx + 1).trim() : s;
      return {
        '@type': 'HowToStep',
        position: idx + 1,
        name: title,
        text: text,
        url: `${pageUrl}#step-${idx + 1}`,
      };
    }),
  };
}

/**
 * TouristTrip / Trip / Product Schema for Spiritual Tours & Treks
 */
export function buildTourSchema(tour: {
  name: string;
  slug: string;
  shortDescription: string;
  description?: string;
  featuredImage?: string;
  duration?: string | null;
  startingPoint?: string;
  destinations?: string[];
  price?: number | null;
  packages?: Array<{ name: string; price: number; description: string }>;
  itinerary?: Array<{ dayNumber?: number; day?: number; title: string; description: string }>;
}) {
  const baseUrl = getBaseUrl();
  const pageUrl = `${baseUrl}/spiritual-tours/${tour.slug}`;

  const defaultPrice = tour.price || 2500;
  const minPrice = tour.packages?.length
    ? Math.min(...tour.packages.map((p) => p.price))
    : defaultPrice;
  const maxPrice = tour.packages?.length
    ? Math.max(...tour.packages.map((p) => p.price))
    : defaultPrice * 3;

  const image = tour.featuredImage
    ? tour.featuredImage.startsWith('http')
      ? tour.featuredImage
      : `${baseUrl}${tour.featuredImage}`
    : LOGO_URL;

  return {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    '@id': `${pageUrl}/#touristtrip`,
    name: tour.name,
    url: pageUrl,
    image,
    description: tour.description || tour.shortDescription,
    touristType: ['Pilgrimage', 'Spiritual Traveler', 'Trekker', 'Cultural Tourist'],
    itinerary: tour.itinerary && tour.itinerary.length > 0 ? {
      '@type': 'ItemList',
      numberOfItems: tour.itinerary.length,
      itemListElement: tour.itinerary.map((it, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `Day ${it.dayNumber || it.day || idx + 1}: ${it.title}`,
        description: it.description,
      })),
    } : undefined,
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'INR',
      lowPrice: minPrice,
      highPrice: maxPrice,
      offerCount: tour.packages?.length || 1,
      availability: 'https://schema.org/InStock',
      seller: {
        '@type': 'Organization',
        name: 'Aastha Sey Raasta Seva',
        url: baseUrl,
      },
    },
    provider: {
      '@type': 'TravelAgency',
      name: 'Aastha Sey Raasta Seva',
      url: baseUrl,
      telephone: '+91 9111099799',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '78 Manipark Way',
        addressLocality: 'Ujjain',
        addressRegion: 'Madhya Pradesh',
        postalCode: '456001',
        addressCountry: 'IN',
      },
    },
  };
}

/**
 * BlogPosting / Article Schema
 */
export function buildBlogSchema(post: {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  featuredImage?: string;
  featuredImageAlt?: string;
  author: string;
  publishedAt?: string;
  updatedAt?: string;
  category: string;
}) {
  const baseUrl = getBaseUrl();
  const pageUrl = `${baseUrl}/blog/${post.slug}`;

  const imageUrl = post.featuredImage
    ? post.featuredImage.startsWith('http')
      ? post.featuredImage
      : `${baseUrl}${post.featuredImage}`
    : LOGO_URL;

  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${pageUrl}/#article`,
    headline: post.title,
    url: pageUrl,
    description: post.excerpt,
    articleBody: post.content,
    image: {
      '@type': 'ImageObject',
      url: imageUrl,
      width: 1200,
      height: 675,
      caption: post.featuredImageAlt || post.title,
      representativeOfPage: true,
    },
    datePublished: post.publishedAt || new Date().toISOString(),
    dateModified: post.updatedAt || post.publishedAt || new Date().toISOString(),
    author: {
      '@type': 'Organization',
      name: post.author || 'Team Aastha Sey Raasta Seva',
      url: `${baseUrl}/blog`,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Aastha Sey Raasta Seva',
      logo: {
        '@type': 'ImageObject',
        url: LOGO_URL,
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': pageUrl,
    },
  };
}
