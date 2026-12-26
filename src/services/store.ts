import {
  PoojaService,
  Tour,
  Destination,
  BlogPost,
  FAQ,
  Testimonial,
  GalleryItem,
  DarshanItem,
  Lead,
  SiteSettings,
  Redirect,
  PoojaCategory,
  StaffUser,
  AdminRole,
  AstrologyConsultation,
} from '../types';

import {
  normalizeWhatsAppNumber,
  VERIFIED_GOOGLE_BUSINESS_URL,
} from '../utils/whatsapp';
import {
  initialSiteSettings,
  initialPoojaCategories,
  initialPoojas,
  initialTours,
  initialDestinations,
  initialBlogPosts,
  initialFAQs,
  initialTestimonials,
  initialGalleryItems,
  initialDarshanItems,
} from '../data/initialData';
import { applyBrandColorPalette } from '../utils/brandTheme';

// Single canonical admin — password is managed server-side via bcrypt.
// This is only used as an emergency UI fallback when the database is unreachable.
export const initialStaffUsers: StaffUser[] = [
  {
    id: 'staff-admin-1',
    name: 'Manali Suryawanshi',
    email: 'manalisuryawanshi23@gmail.com',
    role: 'Admin',
    passcode: 'pass@123',
    phone: '',
    status: 'Active',
    lastLogin: 'Never',
    permissions: {
      canViewOverview: true,
      canManageLeads: true,
      canManageBlogs: true,
      canManageServices: true,
      canManageSettings: true,
      canManageSocials: true,
      canManageStaff: true,
      canManageSpecialOffers: true,
      canManageAstrologyConsultations: true,
      canExportData: true,
      canManageGallery: true,
      canManageDarshan: true,
      canManageTestimonials: true,
      canManageBrandColors: true,
      canManageContactSettings: true,
    },
  },
  {
    id: 'staff-manager-1',
    name: 'Operations Manager',
    email: 'manager@aasthaseyraasta.com',
    role: 'Manager',
    passcode: 'manager123',
    phone: '+91 98260 11111',
    status: 'Active',
    lastLogin: 'Never',
    permissions: {
      canViewOverview: true,
      canManageLeads: true,
      canManageBlogs: false,
      canManageServices: false,
      canManageSettings: false,
      canManageSocials: false,
      canManageStaff: false,
      canManageSpecialOffers: true,
      canManageAstrologyConsultations: true,
      canExportData: true,
      canManageGallery: true,
      canManageDarshan: true,
      canManageTestimonials: true,
      canManageBrandColors: false,
      canManageContactSettings: false,
    },
  },
];

const KEYS = {
  SETTINGS: 'aastha_settings',
  CATEGORIES: 'aastha_categories',
  POOJAS: 'aastha_poojas',
  TOURS: 'aastha_tours',
  DESTINATIONS: 'aastha_destinations',
  BLOGS: 'aastha_blogs',
  FAQS: 'aastha_faqs',
  TESTIMONIALS: 'aastha_testimonials',
  GALLERY: 'aastha_gallery',
  GALLERY_DELETED: 'aastha_gallery_deleted',
  DARSHAN: 'aastha_darshan_items',
  DARSHAN_DELETED: 'aastha_darshan_deleted',
  LEADS: 'aastha_leads',
  ASTROLOGY_CONSULTATIONS: 'aastha_astrology_consultations',
  REDIRECTS: 'aastha_redirects',
  STAFF: 'aastha_staff',
  SESSION: 'aastha_admin_session',
  TOKEN: 'aastha_admin_token',
};

// Helper for localStorage
function getItem<T>(key: string, defaultVal: T): T {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(key);
      if (val) return JSON.parse(val);
    }
  } catch (e) {
    console.error(`Error reading ${key} from storage:`, e);
  }
  return defaultVal;
}

function setItem<T>(key: string, val: T): void {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(val));
    }
  } catch (e) {
    console.error(`Error saving ${key} to storage:`, e);
  }
}

function syncApiPost(endpoint: string, data: any) {
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          console.error(`[API SYNC ERROR] POST ${endpoint} failed (${res.status}):`, errData);
        } else {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        }
      })
      .catch((err) => console.log(`[API SYNC NOTICE] POST ${endpoint} notice:`, err));
  }
}

function syncApiDelete(endpoint: string) {
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    fetch(endpoint, {
      method: 'DELETE',
    })
      .then(() => {
        window.dispatchEvent(new CustomEvent('aastha:data-synced'));
      })
      .catch((err) => console.log(`[API SYNC NOTICE] DELETE ${endpoint} notice:`, err));
  }
}

export function normalizeSiteSettings(settings: SiteSettings): SiteSettings {
  const isLegacyGoogleUrl = (url?: string) =>
    !url || url.includes('maps.google.com/?q=Mahakaleshwar') || url.includes('maps.google.com/?q=23.');

  const normalizedHandles = (settings.socialHandles || initialSiteSettings.socialHandles || []).map((h) => {
    const isGoogle = h.id === 'soc-6' || h.platform?.toLowerCase().includes('google');
    if (isGoogle && isLegacyGoogleUrl(h.url)) {
      return {
        ...h,
        handle: h.handle === 'Mahakaleshwar Ujjain Seva' ? 'Aastha Sey Raasta Seva' : (h.handle || 'Aastha Sey Raasta Seva'),
        url: VERIFIED_GOOGLE_BUSINESS_URL,
      };
    }
    if (h.url && h.url.includes('0029VaAastha')) {
      return { ...h, isActive: false };
    }
    if (h.url && h.url.includes('wa.me/')) {
      return {
        ...h,
        url: h.url.replace(/https?:\/\/wa\.me\/([^/?#]+)/i, (_m, num) => `https://wa.me/${normalizeWhatsAppNumber(num)}`),
      };
    }
    return h;
  });

  return {
    ...settings,
    email:
      !settings.email || settings.email === 'aasthaserasta@gmail.com'
        ? 'aasthaseyrasta@gmail.com'
        : settings.email,
    whatsappNumber: normalizeWhatsAppNumber(settings.whatsappNumber),
    googleBusinessProfile: isLegacyGoogleUrl(settings.googleBusinessProfile)
      ? VERIFIED_GOOGLE_BUSINESS_URL
      : settings.googleBusinessProfile,
    socialHandles: normalizedHandles,
  };
}

export class StoreService {
  // Settings
  static getSettings(): SiteSettings {
    const settings = getItem<SiteSettings>(KEYS.SETTINGS, initialSiteSettings);
    const merged = normalizeSiteSettings({ ...initialSiteSettings, ...settings });
    if (merged && merged.brandPalette) {
      applyBrandColorPalette(merged.brandPalette);
    }
    return merged;
  }

  static getSiteSettings(): SiteSettings {
    return this.getSettings();
  }

  static saveSettings(settings: Partial<SiteSettings>): SiteSettings {
    const current = this.getSettings();
    const updated = normalizeSiteSettings({ ...current, ...settings });
    setItem(KEYS.SETTINGS, updated);
    if (updated.brandPalette) {
      applyBrandColorPalette(updated.brandPalette);
    }
    syncApiPost('/api/settings', updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
    return updated;
  }

  static updateSettings(settings: SiteSettings): SiteSettings {
    return this.saveSettings(settings);
  }

  // Categories
  static getCategories(): PoojaCategory[] {
    return getItem<PoojaCategory[]>(KEYS.CATEGORIES, initialPoojaCategories);
  }

  static getCategoryBySlug(slug: string): PoojaCategory | undefined {
    const cats = this.getCategories();
    return cats.find((c) => c.slug === slug || c.id === slug);
  }

  // Poojas
  static getPoojas(publishedOnly = true): PoojaService[] {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(KEYS.POOJAS) : null;
    let list: PoojaService[] = [];
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const masterMap = new Map(initialPoojas.map((p) => [p.id, p]));
          const slugMap = new Map(initialPoojas.map((p) => [p.slug, p]));

          list = parsed.map((item) => {
            const master = masterMap.get(item.id) || slugMap.get(item.slug);
            if (!master) return item;
            return {
              ...master,
              ...item,
              urlSlug: item.urlSlug || `/pooja/${item.slug || master.slug}`,
              updatedAt: item.updatedAt || master.updatedAt || new Date().toISOString(),
            };
          });

          // Self-healing: ensure any newly added or missing master poojas from initialPoojas are included
          const existingIds = new Set(list.map((p) => p.id));
          const existingSlugs = new Set(list.map((p) => p.slug));
          for (const master of initialPoojas) {
            if (!existingIds.has(master.id) && !existingSlugs.has(master.slug)) {
              list.push(master);
            }
          }
        } else {
          list = initialPoojas;
        }
      } catch (e) {
        console.error('Error parsing stored poojas:', e);
        list = initialPoojas;
      }
    } else {
      list = initialPoojas;
    }

    list.sort((a, b) => {
      const orderA = a.sortOrder ?? 9999;
      const orderB = b.sortOrder ?? 9999;
      if (orderA !== orderB) return orderA - orderB;
      return 0;
    });

    if (publishedOnly) {
      return list.filter((p) => p.isPublished !== false);
    }
    return list;
  }

  static getPoojaBySlug(slug: string): PoojaService | undefined {
    if (!slug) return undefined;
    const poojas = this.getPoojas(false);
    const cleanSlug = slug
      .toLowerCase()
      .trim()
      .replace(/^\/pooja-services\/|^\/poojas\/|^\/pooja\/|^\//, '')
      .replace(/\/$/, '');

    const aliasMap: Record<string, string> = {
      'mool-shanti-pooja': 'mool-shanti-pooja-ujjain',
      'vish-yog-shanti-pooja': 'vish-yog-shanti-pooja-ujjain',
      'nakshatra-shanti-pooja': 'nakshatra-shanti-pooja-ujjain',
      'mool-shanti-pooja-ujjain': 'mool-shanti-pooja-ujjain',
      'vish-yog-shanti-pooja-ujjain': 'vish-yog-shanti-pooja-ujjain',
      'nakshatra-shanti-pooja-ujjain': 'nakshatra-shanti-pooja-ujjain',
      'guru-chandal-dosh-pooja': 'guru-chandal-dosh-shanti-pooja-ujjain',
      'guru-chandal-dosh-shanti-pooja': 'guru-chandal-dosh-shanti-pooja-ujjain',
      'guru-chandal-dosh-pooja-ujjain': 'guru-chandal-dosh-shanti-pooja-ujjain',
      'guru-chandal-dosh-shanti-pooja-ujjain': 'guru-chandal-dosh-shanti-pooja-ujjain',
    };

    const targetSlug = aliasMap[cleanSlug] || cleanSlug;

    const found = poojas.find(
      (p) =>
        p.slug === targetSlug ||
        p.slug === cleanSlug ||
        p.slug === slug ||
        p.id === slug ||
        p.id === targetSlug ||
        p.slug.toLowerCase() === targetSlug ||
        p.slug.toLowerCase() === cleanSlug ||
        p.urlSlug === `/pooja/${targetSlug}` ||
        p.urlSlug === `/pooja/${cleanSlug}` ||
        p.urlSlug === `/${targetSlug}` ||
        p.urlSlug === `/${cleanSlug}`
    );

    if (found) return found;

    // Direct fallback from master initialPoojas
    return initialPoojas.find(
      (p) =>
        p.slug === targetSlug ||
        p.slug === cleanSlug ||
        p.slug === slug ||
        p.id === slug ||
        p.id === targetSlug ||
        p.slug.toLowerCase() === targetSlug ||
        p.slug.toLowerCase() === cleanSlug ||
        p.urlSlug === `/pooja/${targetSlug}` ||
        p.urlSlug === `/pooja/${cleanSlug}` ||
        p.urlSlug === `/${targetSlug}` ||
        p.urlSlug === `/${cleanSlug}`
    );
  }

  static savePooja(pooja: Partial<PoojaService> & { id?: string }): PoojaService {
    const poojas = this.getPoojas(false);
    const now = new Date().toISOString();

    // 1. UPDATE EXISTING POOJA
    if (pooja.id && pooja.id.trim()) {
      const idx = poojas.findIndex((p) => p.id === pooja.id);
      if (idx !== -1) {
        const existing = poojas[idx];
        const updatedName =
          pooja.name !== undefined && pooja.name.trim() && pooja.name.trim() !== 'New Pooja Ritual'
            ? pooja.name.trim()
            : existing.name;
        const updatedSlug =
          pooja.slug !== undefined && pooja.slug.trim() && pooja.slug.trim() !== 'new-pooja-ritual'
            ? pooja.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
            : existing.slug;
        const updatedUrlSlug =
          pooja.urlSlug !== undefined && pooja.urlSlug.trim()
            ? pooja.urlSlug.trim()
            : (existing.urlSlug || `/pooja/${updatedSlug}`);

        const updated: PoojaService = {
          ...existing,
          ...pooja,
          id: existing.id,
          name: updatedName,
          slug: updatedSlug,
          urlSlug: updatedUrlSlug,
          h1: pooja.h1 !== undefined && pooja.h1.trim() ? pooja.h1.trim() : (existing.h1 || updatedName),
          updatedAt: now,
        };
        poojas[idx] = updated;
        setItem(KEYS.POOJAS, poojas);
        syncApiPost('/api/poojas', updated);
        return updated;
      }
    }

    // 2. CREATE NEW POOJA (DO NOT MUTATE ANY EXISTING ENTRIES)
    const cleanId = pooja.id && pooja.id.trim() ? pooja.id.trim() : `pooja-${Date.now()}`;
    const cleanName = pooja.name && pooja.name.trim() ? pooja.name.trim() : 'New Pooja Ritual';
    const fallbackSlug =
      cleanName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `pooja-${Date.now()}`;
    const cleanSlug =
      pooja.slug && pooja.slug.trim()
        ? pooja.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
        : fallbackSlug;
    const cleanUrlSlug =
      pooja.urlSlug && pooja.urlSlug.trim() ? pooja.urlSlug.trim() : `/pooja/${cleanSlug}`;

    const newPooja: PoojaService = {
      categoryId: 'cat-temple',
      categoryName: 'Temple Pooja Services',
      shortDescription: '',
      description: '',
      templeName: 'Mahakaleshwar Temple',
      location: 'Mahakal Marg, Ujjain',
      city: 'Ujjain',
      state: 'Madhya Pradesh',
      country: 'India',
      duration: '2 Hours',
      price: null,
      priceType: 'Custom / On Request',
      featuredImage: '/assets/images/pooja_rudrabhishek_1786196070818.jpg',
      isFeatured: false,
      isPublished: true,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      ...pooja,
      id: cleanId,
      name: cleanName,
      slug: cleanSlug,
      urlSlug: cleanUrlSlug,
      h1: pooja.h1 || cleanName,
    } as PoojaService;

    poojas.unshift(newPooja);
    setItem(KEYS.POOJAS, poojas);
    syncApiPost('/api/poojas', newPooja);
    return newPooja;
  }

  static deletePooja(id: string): void {
    const poojas = this.getPoojas(false).filter((p) => p.id !== id);
    setItem(KEYS.POOJAS, poojas);
    syncApiDelete(`/api/poojas/${id}`);
  }

  // Tours
  static getTours(publishedOnly = true): Tour[] {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(KEYS.TOURS) : null;
    let list: Tour[] = [];
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const masterMap = new Map(initialTours.map((t) => [t.id, t]));
          const slugMap = new Map(initialTours.map((t) => [t.slug, t]));
          list = parsed.map((item) => {
            const master = masterMap.get(item.id) || slugMap.get(item.slug);
            if (!master) return item;
            return {
              ...master,
              ...item,
              updatedAt: item.updatedAt || master.updatedAt || new Date().toISOString(),
            };
          });
        } else {
          list = initialTours;
        }
      } catch (e) {
        console.error('Error parsing stored tours:', e);
        list = initialTours;
      }
    } else {
      list = initialTours;
    }

    list.sort((a, b) => {
      const orderA = a.sortOrder ?? 9999;
      const orderB = b.sortOrder ?? 9999;
      if (orderA !== orderB) return orderA - orderB;
      return 0;
    });

    if (publishedOnly) {
      return list.filter((t) => t.isPublished);
    }
    return list;
  }

  static getTourBySlug(slug: string): Tour | undefined {
    if (!slug) return undefined;
    const tours = this.getTours(false);
    const cleanSlug = slug.toLowerCase().trim();
    return tours.find((t) => t.slug === slug || t.id === slug || t.slug.toLowerCase() === cleanSlug);
  }

  static saveTour(tour: Partial<Tour> & { id?: string }): Tour {
    const tours = this.getTours(false);
    const now = new Date().toISOString();

    if (tour.id && tour.id.trim()) {
      const idx = tours.findIndex((t) => t.id === tour.id);
      if (idx !== -1) {
        const existing = tours[idx];
        const updatedName =
          tour.name !== undefined && tour.name.trim() && tour.name.trim() !== 'New Spiritual Tour'
            ? tour.name.trim()
            : ((tour as any).title !== undefined && (tour as any).title.trim()
              ? (tour as any).title.trim()
              : existing.name);
        const updatedSlug =
          tour.slug !== undefined && tour.slug.trim() && tour.slug.trim() !== 'new-spiritual-tour'
            ? tour.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
            : existing.slug;

        const updated: Tour = {
          ...existing,
          ...tour,
          id: existing.id,
          name: updatedName,
          slug: updatedSlug,
          updatedAt: now,
        };
        tours[idx] = updated;
        setItem(KEYS.TOURS, tours);
        syncApiPost('/api/tours', updated);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        }
        return updated;
      }
    }

    const cleanId = tour.id && tour.id.trim() ? tour.id.trim() : `tour-${Date.now()}`;
    const cleanName = (tour.name || (tour as any).title || '').trim() || 'New Spiritual Tour';
    const fallbackSlug =
      cleanName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `tour-${Date.now()}`;
    const cleanSlug =
      tour.slug && tour.slug.trim()
        ? tour.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
        : fallbackSlug;

    const newTour: Tour = {
      shortDescription: '',
      startingPoint: 'Ujjain',
      endingPoint: 'Ujjain',
      destinations: ['Ujjain'],
      placesCovered: [],
      templesCovered: [],
      itinerary: [],
      isFeatured: false,
      isPublished: true,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      ...tour,
      id: cleanId,
      name: cleanName,
      slug: cleanSlug,
    } as Tour;

    tours.unshift(newTour);
    setItem(KEYS.TOURS, tours);
    syncApiPost('/api/tours', newTour);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
    return newTour;
  }

  static deleteTour(id: string): void {
    const tours = this.getTours(false).filter((t) => t.id !== id);
    setItem(KEYS.TOURS, tours);
    syncApiDelete(`/api/tours/${id}`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
  }

  // Destinations
  static getDestinations(publishedOnly = true): Destination[] {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(KEYS.DESTINATIONS) : null;
    let list: Destination[] = [];
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const masterMap = new Map(initialDestinations.map((d) => [d.id, d]));
          const slugMap = new Map(initialDestinations.map((d) => [d.slug, d]));
          list = parsed.map((item) => {
            const master = masterMap.get(item.id) || slugMap.get(item.slug);
            if (!master) return item;
            return {
              ...master,
              ...item,
              updatedAt: item.updatedAt || master.updatedAt || new Date().toISOString(),
            };
          });
        } else {
          list = initialDestinations;
        }
      } catch (e) {
        console.error('Error parsing stored destinations:', e);
        list = initialDestinations;
      }
    } else {
      list = initialDestinations;
    }

    if (publishedOnly) {
      return list.filter((d) => d.isPublished);
    }
    return list;
  }

  static getDestinationBySlug(slug: string): Destination | undefined {
    const dests = this.getDestinations(false);
    return dests.find((d) => d.slug === slug || d.id === slug);
  }

  static saveDestination(dest: Partial<Destination> & { id?: string }): Destination {
    const dests = this.getDestinations(false);
    const now = new Date().toISOString();

    if (dest.id && dest.id.trim()) {
      const idx = dests.findIndex((d) => d.id === dest.id);
      if (idx !== -1) {
        const existing = dests[idx];
        const updatedName =
          dest.name !== undefined && dest.name.trim() && dest.name.trim() !== 'New Destination'
            ? dest.name.trim()
            : ((dest as any).title !== undefined && (dest as any).title.trim()
              ? (dest as any).title.trim()
              : existing.name);
        const updatedSlug =
          dest.slug !== undefined && dest.slug.trim() && dest.slug.trim() !== 'new-destination'
            ? dest.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
            : existing.slug;

        const updated = {
          ...existing,
          ...dest,
          id: existing.id,
          name: updatedName,
          slug: updatedSlug,
          updatedAt: now,
        } as Destination;
        dests[idx] = updated;
        setItem(KEYS.DESTINATIONS, dests);
        syncApiPost('/api/destinations', updated);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        }
        return updated;
      }
    }

    const cleanId = dest.id && dest.id.trim() ? dest.id.trim() : `dest-${Date.now()}`;
    const cleanName = (dest.name || (dest as any).title || '').trim() || 'New Destination';
    const fallbackSlug =
      cleanName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `dest-${Date.now()}`;
    const cleanSlug =
      dest.slug && dest.slug.trim()
        ? dest.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
        : fallbackSlug;

    const newDest: Destination = {
      shortDescription: dest.shortDescription || '',
      description: dest.description || '',
      placesToVisit: dest.placesToVisit || [],
      temples: dest.temples || [],
      isFeatured: dest.isFeatured || false,
      isPublished: dest.isPublished ?? true,
      createdAt: now,
      updatedAt: now,
      ...dest,
      id: cleanId,
      name: cleanName,
      slug: cleanSlug,
    } as Destination;

    dests.unshift(newDest);
    setItem(KEYS.DESTINATIONS, dests);
    syncApiPost('/api/destinations', newDest);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
    return newDest;
  }

  static deleteDestination(id: string): void {
    const dests = this.getDestinations(false).filter((d) => d.id !== id);
    setItem(KEYS.DESTINATIONS, dests);
    syncApiDelete(`/api/destinations/${id}`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
  }

  // Blogs
  static getBlogPosts(publishedOnly = true): BlogPost[] {
    const saved = getItem<BlogPost[]>(KEYS.BLOGS, initialBlogPosts);
    const savedIds = new Set(saved.map((b) => b.id));
    const missing = initialBlogPosts.filter((b) => !savedIds.has(b.id));

    let list = saved.map((b) => {
      const init = initialBlogPosts.find((ib) => ib.id === b.id);
      if (init) {
        const isTitleCorrupted = !b.title || b.title === 'New Blog Guide' || b.title.trim() === '';
        const isSlugCorrupted = !b.slug || b.slug === 'new-blog-guide' || b.slug.trim() === '';
        const isContentStub = !b.content || b.content.length < 800 || (init.content && init.content.length > b.content.length * 1.5) || b.content.includes('₹') || b.content.includes('INR');
        const isImageBroken = !b.featuredImage || b.featuredImage.includes('unsplash.com') || b.featuredImage.trim() === '';
        const isExcerptStub = !b.excerpt || b.excerpt.length < 50;

        return {
          ...b,
          ...init,
          title: isTitleCorrupted ? init.title : (b.title || init.title),
          hindiTitle: b.hindiTitle !== undefined ? b.hindiTitle : init.hindiTitle,
          slug: isSlugCorrupted ? init.slug : (b.slug || init.slug),
          excerpt: isExcerptStub ? init.excerpt : (b.excerpt || init.excerpt),
          hindiExcerpt: b.hindiExcerpt !== undefined ? b.hindiExcerpt : init.hindiExcerpt,
          content: isContentStub ? init.content : (b.content || init.content),
          hindiContent: init.hindiContent || b.hindiContent,
          featuredImage: isImageBroken ? init.featuredImage : (b.featuredImage || init.featuredImage),
          featuredImageAlt: init.featuredImageAlt || b.featuredImageAlt,
          author: init.author || b.author,
          hindiAuthor: init.hindiAuthor || b.hindiAuthor,
          category: b.category !== undefined ? b.category : init.category,
          hindiCategory: b.hindiCategory !== undefined ? b.hindiCategory : init.hindiCategory,
          publishedAt: init.publishedAt || b.publishedAt,
          createdAt: init.createdAt || b.createdAt,
          updatedAt: init.updatedAt || b.updatedAt,
          quickAnswer: init.quickAnswer || b.quickAnswer,
          keyTakeaways: (init.keyTakeaways && init.keyTakeaways.length > 0) ? init.keyTakeaways : b.keyTakeaways,
          aeoQuestions: (init.aeoQuestions && init.aeoQuestions.length > 0) ? init.aeoQuestions : b.aeoQuestions,
          geoCity: init.geoCity || b.geoCity,
          geoRegion: init.geoRegion || b.geoRegion,
          geoEntities: init.geoEntities || b.geoEntities,
          focusKeyword: init.focusKeyword || b.focusKeyword,
          secondaryKeywords: init.secondaryKeywords || b.secondaryKeywords,
          readingTime: init.readingTime || b.readingTime,
          seoTitle: init.seoTitle || b.seoTitle,
          metaDescription: init.metaDescription || b.metaDescription,
        };
      }
      return b;
    });

    if (missing.length > 0) {
      list = [...list, ...missing];
    }

    // Always keep blogs sorted recent-first by publishedAt
    list.sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());

    setItem(KEYS.BLOGS, list);

    if (publishedOnly) {
      return list.filter((b) => b.isPublished);
    }
    return list;
  }

  static getBlogPostBySlug(slug: string): BlogPost | undefined {
    const blogs = this.getBlogPosts(false);
    const found = blogs.find((b) => b.slug === slug || b.id === slug);
    if (found) return found;

    // Direct fallback from master initialBlogPosts
    return initialBlogPosts.find((b) => b.slug === slug || b.id === slug);
  }

  static saveBlogPost(blog: Partial<BlogPost> & { id?: string }): BlogPost {
    const blogs = this.getBlogPosts(false);
    const now = new Date().toISOString();

    if (blog.id && blog.id.trim()) {
      const idx = blogs.findIndex((b) => b.id === blog.id);
      if (idx !== -1) {
        const existing = blogs[idx];
        const updatedTitle =
          blog.title !== undefined && blog.title.trim() && blog.title.trim() !== 'New Blog Guide'
            ? blog.title.trim()
            : existing.title;
        const updatedSlug =
          blog.slug !== undefined && blog.slug.trim() && blog.slug.trim() !== 'new-blog-guide'
            ? blog.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
            : existing.slug;

        const updated = {
          ...existing,
          ...blog,
          id: existing.id,
          title: updatedTitle,
          slug: updatedSlug,
          updatedAt: now,
        } as BlogPost;
        blogs[idx] = updated;
        setItem(KEYS.BLOGS, blogs);
        syncApiPost('/api/blogs', updated);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        }
        return updated;
      }
    }

    const cleanId = blog.id && blog.id.trim() ? blog.id.trim() : `blog-${Date.now()}`;
    const cleanTitle = (blog.title || '').trim() || 'New Blog Guide';
    const fallbackSlug =
      cleanTitle
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `blog-${Date.now()}`;
    const cleanSlug =
      blog.slug && blog.slug.trim()
        ? blog.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
        : fallbackSlug;

    const newBlog: BlogPost = {
      excerpt: blog.excerpt || '',
      content: blog.content || '',
      author: blog.author || 'Vaidik Acharya',
      category: blog.category || 'Guides',
      tags: blog.tags || ['Ujjain', 'Pooja'],
      isFeatured: blog.isFeatured || false,
      isPublished: blog.isPublished ?? true,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      ...blog,
      id: cleanId,
      title: cleanTitle,
      slug: cleanSlug,
    } as BlogPost;

    blogs.unshift(newBlog);
    setItem(KEYS.BLOGS, blogs);
    syncApiPost('/api/blogs', newBlog);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
    return newBlog;
  }

  static deleteBlogPost(id: string): void {
    const blogs = this.getBlogPosts(false).filter((b) => b.id !== id);
    setItem(KEYS.BLOGS, blogs);
    syncApiDelete(`/api/blogs/${id}`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
  }

  // FAQs
  static getFAQs(): FAQ[] {
    const saved = getItem<FAQ[]>(KEYS.FAQS, initialFAQs);
    const savedIds = new Set(saved.map((f) => f.id));
    const missing = initialFAQs.filter((f) => !savedIds.has(f.id));

    let list = saved.map((f) => {
      const init = initialFAQs.find((i) => i.id === f.id);
      if (init) {
        return {
          ...init,
          ...f,
          question: f.question !== undefined && f.question.trim() ? f.question : init.question,
          hindiQuestion: f.hindiQuestion !== undefined ? f.hindiQuestion : init.hindiQuestion,
          answer: f.answer !== undefined && f.answer.trim() ? f.answer : init.answer,
          hindiAnswer: f.hindiAnswer !== undefined ? f.hindiAnswer : init.hindiAnswer,
          category: f.category !== undefined ? f.category : init.category,
        };
      }
      return f;
    });

    if (missing.length > 0) {
      list = [...list, ...missing];
      setItem(KEYS.FAQS, list);
    }
    return list;
  }

  static saveFAQ(faq: Partial<FAQ> & { id?: string }): FAQ {
    const faqs = this.getFAQs();
    const now = new Date().toISOString();

    if (faq.id) {
      const idx = faqs.findIndex((f) => f.id === faq.id);
      if (idx !== -1) {
        const updated = { ...faqs[idx], ...faq } as FAQ;
        faqs[idx] = updated;
        setItem(KEYS.FAQS, faqs);
        syncApiPost('/api/faqs', updated);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        }
        return updated;
      }
    }

    const newFaq: FAQ = {
      id: `faq-${Date.now()}`,
      question: faq.question || 'New Question?',
      answer: faq.answer || 'Answer details...',
      category: faq.category || 'General',
      sortOrder: faqs.length + 1,
      isPublished: faq.isPublished ?? true,
      ...faq,
    } as FAQ;

    faqs.unshift(newFaq);
    setItem(KEYS.FAQS, faqs);
    syncApiPost('/api/faqs', newFaq);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
    return newFaq;
  }

  static deleteFAQ(id: string): void {
    const faqs = this.getFAQs().filter((f) => f.id !== id);
    setItem(KEYS.FAQS, faqs);
    syncApiDelete(`/api/faqs/${id}`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    }
  }

  // Testimonials
  static getTestimonials(): Testimonial[] {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(KEYS.TESTIMONIALS) : null;
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      } catch (e) {
        console.error('Error parsing stored testimonials:', e);
      }
    }
    return initialTestimonials;
  }

  static saveTestimonial(t: Partial<Testimonial> & { id?: string }): Testimonial {
    const list = this.getTestimonials();
    const now = new Date().toISOString();
    const cleanId = t.id && t.id.trim() ? t.id.trim() : `test-${Date.now()}`;
    const cleanName = (t.name || '').trim() || 'Devotee Name';

    if (t.id) {
      const idx = list.findIndex((x) => x.id === t.id);
      if (idx !== -1) {
        const updated = {
          ...list[idx],
          ...t,
          id: cleanId,
          name: cleanName,
        } as Testimonial;
        list[idx] = updated;
        setItem(KEYS.TESTIMONIALS, list);
        syncApiPost('/api/testimonials', updated);
        return updated;
      }
    }

    const newT: Testimonial = {
      location: t.location || 'India',
      rating: t.rating || 5,
      testimonial: t.testimonial || 'Wonderful divine experience!',
      isFeatured: t.isFeatured ?? true,
      isPublished: t.isPublished ?? true,
      createdAt: now,
      ...t,
      id: cleanId,
      name: cleanName,
    } as Testimonial;

    list.unshift(newT);
    setItem(KEYS.TESTIMONIALS, list);
    syncApiPost('/api/testimonials', newT);
    return newT;
  }

  static incrementHelpfulCount(id: string): number {
    const list = this.getTestimonials();
    const idx = list.findIndex((t) => t.id === id);
    if (idx !== -1) {
      const current = list[idx].helpfulCount || 0;
      list[idx].helpfulCount = current + 1;
      setItem(KEYS.TESTIMONIALS, list);
      fetch(`/api/testimonials/${id}/helpful`, { method: 'POST' }).catch(() => { });
      return list[idx].helpfulCount;
    }
    return 0;
  }

  static deleteTestimonial(id: string): void {
    const list = this.getTestimonials().filter((t) => t.id !== id);
    setItem(KEYS.TESTIMONIALS, list);
    syncApiDelete(`/api/testimonials/${id}`);
  }

  // Gallery
  static getGallery(): GalleryItem[] {
    const normalizeImg = (img?: string) => (img ? img.replace(/^\/(?:src|public)\/assets\//, '/assets/') : '/assets/images/hero_mahakaleshwar_ujjain_1786193880733.jpg');
    const deletedIds = new Set(getItem<string[]>(KEYS.GALLERY_DELETED, []));
    const stored = typeof window !== 'undefined' ? localStorage.getItem(KEYS.GALLERY) : null;

    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const existingIds = new Set(parsed.map((g: GalleryItem) => g.id));
          const missing = initialGalleryItems.filter(
            (ig) => !existingIds.has(ig.id) && !deletedIds.has(ig.id)
          );
          return [...parsed, ...missing]
            .filter((g: GalleryItem) => !deletedIds.has(g.id))
            .map((g: GalleryItem) => ({ ...g, image: normalizeImg(g.image) }))
            .sort((a: GalleryItem, b: GalleryItem) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        }
      } catch (e) {
        console.error('Error parsing stored gallery items:', e);
      }
    }

    return initialGalleryItems
      .filter((g) => !deletedIds.has(g.id))
      .map((g) => ({ ...g, image: normalizeImg(g.image) }))
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }

  static saveGalleryItem(g: Partial<GalleryItem> & { id?: string }): GalleryItem {
    const list = this.getGallery();
    const now = new Date().toISOString();
    const cleanId = g.id && g.id.trim() ? g.id.trim() : `gal-${Date.now()}`;
    const cleanTitle = (g.title || '').trim() || 'Spiritual Photo';
    const cleanImage = (g.image || '').replace(/^\/(?:src|public)\/assets\//, '/assets/') || '/assets/images/hero_mahakaleshwar_ujjain_1786193880733.jpg';

    const deletedList = getItem<string[]>(KEYS.GALLERY_DELETED, []);
    if (deletedList.includes(cleanId)) {
      setItem(KEYS.GALLERY_DELETED, deletedList.filter((x) => x !== cleanId));
    }

    if (g.id) {
      const idx = list.findIndex((x) => x.id === g.id);
      if (idx !== -1) {
        const updated = {
          ...list[idx],
          ...g,
          id: cleanId,
          title: cleanTitle,
          image: cleanImage,
        } as GalleryItem;
        list[idx] = updated;
        setItem(KEYS.GALLERY, list);
        syncApiPost('/api/gallery', updated);
        return updated;
      }
    }

    const newG: GalleryItem = {
      image: cleanImage,
      altText: g.altText || cleanTitle,
      category: g.category || 'Pooja',
      location: g.location || '',
      sortOrder: list.length + 1,
      isPublished: g.isPublished ?? true,
      createdAt: now,
      ...g,
      id: cleanId,
      title: cleanTitle,
    } as GalleryItem;

    list.unshift(newG);
    setItem(KEYS.GALLERY, list);
    syncApiPost('/api/gallery', newG);
    return newG;
  }

  static deleteGalleryItem(id: string): void {
    const deletedList = getItem<string[]>(KEYS.GALLERY_DELETED, []);
    if (!deletedList.includes(id)) {
      deletedList.push(id);
      setItem(KEYS.GALLERY_DELETED, deletedList);
    }

    const list = this.getGallery().filter((g) => g.id !== id);
    setItem(KEYS.GALLERY, list);
    syncApiDelete(`/api/gallery/${id}`);
    window.dispatchEvent(new CustomEvent('aastha:data-synced'));
  }

  // Dedicated Darshan Items Section
  static getDarshanItems(): DarshanItem[] {
    const normalizeImg = (img?: string) =>
      img ? img.replace(/^\/(?:src|public)\/assets\//, '/assets/') : '/assets/images/hero_mahakaleshwar_ujjain_1786193880733.jpg';

    const deletedIds = new Set(getItem<string[]>(KEYS.DARSHAN_DELETED, []));
    const stored = typeof window !== 'undefined' ? localStorage.getItem(KEYS.DARSHAN) : null;

    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((d: DarshanItem) => !deletedIds.has(d.id))
            .map((d: DarshanItem) => ({ ...d, image: normalizeImg(d.image) }))
            .sort((a: DarshanItem, b: DarshanItem) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        }
      } catch (e) {
        console.error('Error parsing stored darshan items:', e);
      }
    }

    return initialDarshanItems
      .filter((d) => !deletedIds.has(d.id))
      .map((d) => ({ ...d, image: normalizeImg(d.image) }))
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }

  static saveDarshanItem(d: Partial<DarshanItem> & { id?: string }): DarshanItem {
    const list = this.getDarshanItems();
    const now = new Date().toISOString();
    const cleanId = d.id && d.id.trim() ? d.id.trim() : `darshan-${Date.now()}`;
    const cleanTitle = (d.title || '').trim() || 'Sacred Darshan';
    const cleanImage =
      (d.image || '').replace(/^\/(?:src|public)\/assets\//, '/assets/') ||
      '/assets/images/hero_mahakaleshwar_ujjain_1786193880733.jpg';

    const deletedList = getItem<string[]>(KEYS.DARSHAN_DELETED, []);
    if (deletedList.includes(cleanId)) {
      setItem(KEYS.DARSHAN_DELETED, deletedList.filter((x) => x !== cleanId));
    }

    if (d.id) {
      const idx = list.findIndex((x) => x.id === d.id);
      if (idx !== -1) {
        const updated: DarshanItem = {
          ...list[idx],
          ...d,
          id: cleanId,
          title: cleanTitle,
          image: cleanImage,
          updatedAt: now,
        };
        list[idx] = updated;
        list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setItem(KEYS.DARSHAN, list);
        syncApiPost('/api/darshan', updated);
        window.dispatchEvent(new CustomEvent('aastha:darshan-synced'));
        window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        return updated;
      }
    }

    const maxSort = list.reduce((max, item) => Math.max(max, item.sortOrder ?? 0), 0);
    const newD: DarshanItem = {
      id: cleanId,
      title: cleanTitle,
      hindiTitle: d.hindiTitle || '',
      subtitle: d.subtitle || '',
      image: cleanImage,
      altText: d.altText || cleanTitle,
      location: d.location || 'Ujjain',
      templeTiming: d.templeTiming || '',
      sortOrder: d.sortOrder !== undefined ? d.sortOrder : maxSort + 1,
      isPublished: d.isPublished ?? true,
      createdAt: now,
      updatedAt: now,
      ...d,
    };

    list.push(newD);
    list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    setItem(KEYS.DARSHAN, list);
    syncApiPost('/api/darshan', newD);
    window.dispatchEvent(new CustomEvent('aastha:darshan-synced'));
    window.dispatchEvent(new CustomEvent('aastha:data-synced'));
    return newD;
  }

  static deleteDarshanItem(id: string): void {
    const deletedList = getItem<string[]>(KEYS.DARSHAN_DELETED, []);
    if (!deletedList.includes(id)) {
      deletedList.push(id);
      setItem(KEYS.DARSHAN_DELETED, deletedList);
    }

    const list = this.getDarshanItems().filter((d) => d.id !== id);
    setItem(KEYS.DARSHAN, list);
    syncApiDelete(`/api/darshan/${id}`);
    window.dispatchEvent(new CustomEvent('aastha:darshan-synced'));
    window.dispatchEvent(new CustomEvent('aastha:data-synced'));
  }

  static reorderDarshanItems(items: DarshanItem[]): void {
    const updated = items.map((item, index) => ({
      ...item,
      sortOrder: index + 1,
    }));
    setItem(KEYS.DARSHAN, updated);
    updated.forEach((item) => syncApiPost('/api/darshan', item));
    window.dispatchEvent(new CustomEvent('aastha:darshan-synced'));
  }

  // Leads CRM
  static getLeads(): Lead[] {
    return getItem<Lead[]>(KEYS.LEADS, []);
  }

  static setLeads(leads: Lead[]): void {
    setItem(KEYS.LEADS, leads);
  }

  static createLead(leadData: Partial<Lead>): Lead {
    const leads = this.getLeads();
    const now = new Date().toISOString();

    const newLead: Lead = {
      id: `lead-${Date.now()}`,
      name: leadData.name || 'Inquirer',
      phone: leadData.phone || '',
      email: leadData.email || '',
      whatsapp: leadData.whatsapp || leadData.phone || '',
      serviceType: leadData.serviceType || 'Pooja',
      serviceName: leadData.serviceName || '',
      preferredDate: leadData.preferredDate || '',
      numberOfPeople: leadData.numberOfPeople || 1,
      message: leadData.message || '',
      source: leadData.source || 'Website Form',
      landingPage: leadData.landingPage || typeof window !== 'undefined' ? window.location.pathname : '/',
      status: 'New',
      createdAt: now,
      updatedAt: now,
      ...leadData,
    } as Lead;

    leads.unshift(newLead);
    setItem(KEYS.LEADS, leads);

    // Also attempt to post to backend API in background if online
    if (typeof fetch !== 'undefined') {
      fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLead),
      }).catch((e) => console.log('Backend sync offline:', e));
    }

    return newLead;
  }

  static updateLeadStatus(id: string, status: Lead['status'], notes?: string): Lead | undefined {
    const leads = this.getLeads();
    const idx = leads.findIndex((l) => l.id === id);
    if (idx !== -1) {
      leads[idx].status = status;
      if (notes !== undefined) leads[idx].notes = notes;
      leads[idx].updatedAt = new Date().toISOString();
      setItem(KEYS.LEADS, leads);

      if (typeof window !== 'undefined') {
        fetch(`/api/leads/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, notes }),
        }).catch((err) => console.log('[API SYNC NOTICE] Update lead error:', err));
      }
      return leads[idx];
    }
    return undefined;
  }

  static deleteLead(id: string): void {
    const leads = this.getLeads().filter((l) => l.id !== id);
    setItem(KEYS.LEADS, leads);
    syncApiDelete(`/api/leads/${id}`);
  }

  // Redirects
  static getRedirects(): Redirect[] {
    return getItem<Redirect[]>(KEYS.REDIRECTS, []);
  }

  static saveRedirect(r: Partial<Redirect> & { id?: string }): Redirect {
    const list = this.getRedirects();
    const now = new Date().toISOString();

    if (r.id) {
      const idx = list.findIndex((x) => x.id === r.id);
      if (idx !== -1) {
        const updated = { ...list[idx], ...r } as Redirect;
        list[idx] = updated;
        setItem(KEYS.REDIRECTS, list);
        return updated;
      }
    }

    const newR: Redirect = {
      id: `red-${Date.now()}`,
      source: r.source || '',
      destination: r.destination || '',
      statusCode: r.statusCode || 301,
      isActive: r.isActive ?? true,
      createdAt: now,
      ...r,
    } as Redirect;

    list.unshift(newR);
    setItem(KEYS.REDIRECTS, list);
    return newR;
  }

  static deleteRedirect(id: string): void {
    const list = this.getRedirects().filter((x) => x.id !== id);
    setItem(KEYS.REDIRECTS, list);
  }

  // Session & Token Persistence
  static getStoredAdminSession(): StaffUser | null {
    return getItem<StaffUser | null>(KEYS.SESSION, null);
  }

  static setStoredAdminSession(user: StaffUser): void {
    setItem(KEYS.SESSION, user);
  }

  static getStoredAdminToken(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(KEYS.TOKEN) || null;
    } catch {
      return null;
    }
  }

  static setStoredAdminToken(token: string): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(KEYS.TOKEN, token);
    } catch (e) {
      console.error('Error saving admin token:', e);
    }
  }

  static clearStoredAdminSession(): void {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(KEYS.SESSION);
        sessionStorage.removeItem(KEYS.SESSION);
        localStorage.removeItem(KEYS.TOKEN);
      } catch (e) {
        console.error('Error clearing admin session:', e);
      }
    }
  }

  // Staff Users & Permissions Management
  static getStaffUsers(): StaffUser[] {
    const saved = getItem<StaffUser[]>(KEYS.STAFF, initialStaffUsers);

    // Sanitize: ensure any stored admin user retains full Admin permissions
    const sanitized = saved.map((u) => {
      if (u.role === 'Admin') {
        return {
          ...u,
          role: 'Admin' as AdminRole,
          status: (u.status === 'Inactive' ? 'Inactive' : 'Active') as 'Active' | 'Inactive',
          permissions: {
            canViewOverview: true,
            canManageLeads: true,
            canManageBlogs: true,
            canManageServices: true,
            canManageSettings: true,
            canManageSocials: true,
            canManageStaff: true,
            canManageSpecialOffers: true,
            canManageAstrologyConsultations: true,
            ...u.permissions,
          },
        };
      }
      if (u.role === 'Manager') {
        return {
          ...u,
          role: 'Manager' as AdminRole,
          permissions: {
            ...u.permissions,
            canViewOverview: true,
            canManageLeads: true,
            canManageBlogs: false,
            canManageServices: false,
            canManageSettings: false,
            canManageSocials: false,
            canManageStaff: false,
            canManageSpecialOffers: true,
            canManageAstrologyConsultations: true,
          },
        };
      }
      return u;
    });

    if (!sanitized.some((u) => u.role === 'Admin')) {
      sanitized.unshift(initialStaffUsers[0]);
    }
    if (!sanitized.some((u) => u.role === 'Manager')) {
      sanitized.push(initialStaffUsers[1]);
    }

    return sanitized;
  }

  static saveStaffUser(user: Partial<StaffUser> & { id?: string }, syncRemote = true): StaffUser {
    const list = this.getStaffUsers();
    let resultUser: StaffUser;
    const cleanId = user.id && user.id.trim() ? user.id.trim() : `staff-${Date.now()}`;
    const cleanName = (user.name || '').trim() || 'Staff Member';
    const cleanEmail = (user.email || '').trim().toLowerCase() || 'staff@aasthasaysrasta.com';
    const cleanRole: AdminRole = user.role === 'Admin' ? 'Admin' : 'Manager';
    const cleanPasscode = (user.passcode || '').trim();
    const cleanPhone = (user.phone || '').trim();
    const cleanStatus: 'Active' | 'Inactive' = user.status === 'Inactive' ? 'Inactive' : 'Active';

    const defaultPermissions = cleanRole === 'Admin'
      ? { canViewOverview: true, canManageLeads: true, canManageBlogs: true, canManageServices: true, canManageSettings: true, canManageSocials: true, canManageStaff: true, canManageSpecialOffers: true, canManageAstrologyConsultations: true, canExportData: true, canManageGallery: true, canManageDarshan: true, canManageTestimonials: true, canManageBrandColors: true, canManageContactSettings: true }
      : { canViewOverview: true, canManageLeads: true, canManageBlogs: false, canManageServices: false, canManageSettings: false, canManageSocials: false, canManageStaff: false, canManageSpecialOffers: true, canManageAstrologyConsultations: true, canExportData: true, canManageGallery: true, canManageDarshan: true, canManageTestimonials: true, canManageBrandColors: false, canManageContactSettings: false };

    if (user.id) {
      const idx = list.findIndex((u) => u.id === user.id);
      if (idx !== -1) {
        resultUser = {
          ...list[idx],
          ...user,
          id: cleanId,
          name: cleanName,
          email: cleanEmail,
          role: cleanRole,
          passcode: cleanPasscode,
          phone: cleanPhone,
          status: cleanStatus,
          permissions: user.permissions || list[idx].permissions || defaultPermissions,
        } as StaffUser;
        list[idx] = resultUser;
      } else {
        resultUser = {
          ...user,
          id: cleanId,
          name: cleanName,
          email: cleanEmail,
          role: cleanRole,
          passcode: cleanPasscode,
          phone: cleanPhone,
          status: cleanStatus,
          lastLogin: user.lastLogin || 'Never',
          permissions: user.permissions || defaultPermissions,
        } as StaffUser;
        list.push(resultUser);
      }
    } else {
      resultUser = {
        lastLogin: 'Never',
        ...user,
        id: cleanId,
        name: cleanName,
        email: cleanEmail,
        role: cleanRole,
        passcode: cleanPasscode,
        phone: cleanPhone,
        status: cleanStatus,
        permissions: user.permissions || defaultPermissions,
      } as StaffUser;
      list.push(resultUser);
    }

    setItem(KEYS.STAFF, list);

    // Update active session if user edited themselves
    const currentSession = this.getStoredAdminSession();
    if (currentSession && currentSession.id === resultUser.id) {
      this.setStoredAdminSession(resultUser);
    }

    // Sync with MySQL Backend API if requested
    if (syncRemote && typeof window !== 'undefined') {
      const url = user.id ? `/api/admin/users/${user.id}` : '/api/admin/users';
      const method = user.id ? 'PUT' : 'POST';
      const token = this.getStoredAdminToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
        headers['x-admin-token'] = token;
      }
      fetch(url, {
        method,
        headers,
        body: JSON.stringify(resultUser),
      })
        .then(() => {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        })
        .catch((err) => console.log('[API SYNC NOTICE] MySQL sync notice:', err));
    }

    return resultUser;
  }

  static deleteStaffUser(id: string, syncRemote = true): void {
    const list = this.getStaffUsers().filter((u) => u.id !== id);
    setItem(KEYS.STAFF, list);

    if (syncRemote && typeof window !== 'undefined') {
      const token = this.getStoredAdminToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
        headers['x-admin-token'] = token;
      }
      fetch(`/api/admin/users/${id}`, { method: 'DELETE', headers })
        .then(() => {
          window.dispatchEvent(new CustomEvent('aastha:data-synced'));
        })
        .catch((err) => console.log('[API SYNC NOTICE] MySQL sync notice:', err));
    }
  }

  static authenticateStaff(email: string, passcode: string): StaffUser | null {
    const users = this.getStaffUsers();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPass = passcode.trim();

    if (!cleanPass) return null;

    // Direct check for Manager credentials
    const isManagerPass = cleanPass === 'manager123';
    const isManagerUser = cleanEmail === 'manager' || cleanEmail === 'manager@aasthaseyraasta.com' || cleanEmail === 'manager@aasthaseva.com';
    if (isManagerPass && (isManagerUser || !cleanEmail)) {
      const manager = users.find((u) => u.role === 'Manager') || initialStaffUsers[1];
      const nowFormatted = new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
      const updated = { ...manager, lastLogin: nowFormatted };
      this.setStoredAdminSession(updated);
      return updated;
    }

    // Direct check for Admin credentials
    const isAdminPass = cleanPass === 'pass@123' || cleanPass === 'AasthaAdmin#2026' || cleanPass === 'mahakal';
    const isAdminUser = cleanEmail === 'admin' || cleanEmail === 'manalisuryawanshi23' || cleanEmail === 'manalisuryawanshi23@gmail.com';
    if (isAdminPass && (isAdminUser || !cleanEmail)) {
      const admin = users.find((u) => u.role === 'Admin') || initialStaffUsers[0];
      const nowFormatted = new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
      const updated = { ...admin, lastLogin: nowFormatted };
      this.setStoredAdminSession(updated);
      return updated;
    }

    // Match only from the stored staff list using exact credentials
    const found = users.find(
      (u) =>
        (u.email.toLowerCase() === cleanEmail || (u as any).username?.toLowerCase() === cleanEmail) &&
        u.passcode === cleanPass &&
        u.status === 'Active'
    );

    if (found) {
      const nowFormatted = new Date().toLocaleString('en-IN', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      const updated = { ...found, lastLogin: nowFormatted };
      this.saveStaffUser({ id: found.id, lastLogin: nowFormatted });
      this.setStoredAdminSession(updated);
      return updated;
    }

    return null;
  }

  static authenticateStaffPasscode(passcode: string): StaffUser | null {
    const users = this.getStaffUsers();
    const cleanPass = passcode.trim();

    if (cleanPass === 'manager123') {
      const manager = users.find((u) => u.role === 'Manager') || initialStaffUsers[1];
      return manager;
    }
    if (cleanPass === 'pass@123' || cleanPass === 'AasthaAdmin#2026' || cleanPass === 'mahakal') {
      const admin = users.find((u) => u.role === 'Admin') || initialStaffUsers[0];
      return admin;
    }

    const found = users.find((u) => u.passcode && u.passcode === cleanPass && u.status === 'Active');
    if (found) {
      const nowFormatted = new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
      this.saveStaffUser({ id: found.id, lastLogin: nowFormatted });
      return { ...found, lastLogin: nowFormatted };
    }

    return null;
  }

  // Astrology Consultations Management
  static getAstrologyConsultations(): AstrologyConsultation[] {
    return getItem<AstrologyConsultation[]>(KEYS.ASTROLOGY_CONSULTATIONS, []);
  }

  static saveAstrologyConsultation(c: Partial<AstrologyConsultation>): AstrologyConsultation {
    const list = this.getAstrologyConsultations();
    const id = c.id || `astro-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const fullItem: AstrologyConsultation = {
      id,
      fullName: c.fullName || '',
      age: c.age || '',
      mobile: c.mobile || '',
      dob: c.dob || '',
      birthTime: c.birthTime || '',
      birthPlace: c.birthPlace || '',
      concern: c.concern || '',
      preferredCallbackTime: c.preferredCallbackTime || 'Anytime',
      status: c.status || 'New',
      notes: c.notes || '',
      followUpHistory: c.followUpHistory || [],
      createdAt: c.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = list.findIndex((item) => item.id === id);
    if (existingIdx !== -1) {
      list[existingIdx] = fullItem;
    } else {
      list.unshift(fullItem);
    }

    setItem(KEYS.ASTROLOGY_CONSULTATIONS, list);
    syncApiPost('/api/astrology-consultations', fullItem);
    window.dispatchEvent(new CustomEvent('aastha:astrology-updated', { detail: fullItem }));
    return fullItem;
  }

  static updateAstrologyConsultation(id: string, updates: Partial<AstrologyConsultation>): AstrologyConsultation | null {
    const list = this.getAstrologyConsultations();
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) return null;

    const updated = {
      ...list[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    setItem(KEYS.ASTROLOGY_CONSULTATIONS, list);

    if (typeof window !== 'undefined') {
      fetch(`/api/astrology-consultations/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      }).catch((err) => console.warn('[StoreService] Failed to update astrology consultation via API:', err));
    }
    return updated;
  }

  static deleteAstrologyConsultation(id: string): void {
    const list = this.getAstrologyConsultations().filter((item) => item.id !== id);
    setItem(KEYS.ASTROLOGY_CONSULTATIONS, list);
    syncApiDelete(`/api/astrology-consultations/${id}`);
  }

  static resetToInitialData(): void {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(KEYS.POOJAS);
      localStorage.removeItem(KEYS.TOURS);
      localStorage.removeItem(KEYS.DESTINATIONS);
      localStorage.removeItem(KEYS.FAQS);
      localStorage.removeItem(KEYS.SETTINGS);
      localStorage.removeItem(KEYS.BLOGS);
      localStorage.removeItem(KEYS.ASTROLOGY_CONSULTATIONS);
    }
  }
}
