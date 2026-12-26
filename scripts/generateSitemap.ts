import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  initialPoojas,
  initialTours,
  initialDestinations,
  initialBlogPosts,
} from '../src/data/initialData';

const getDirname = () => {
  if (typeof __dirname !== 'undefined') {
    return __dirname;
  }
  return process.cwd();
};
const _dirname = getDirname();

const BASE_URL = process.env.APP_URL || 'https://aasthasaysrasta.com';
const TODAY = new Date().toISOString().split('T')[0];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface SitemapUrl {
  loc: string;
  lastmod: string;
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority: string;
}

export interface SitemapOverrides {
  poojas?: typeof initialPoojas;
  tours?: typeof initialTours;
  destinations?: typeof initialDestinations;
  blogs?: typeof initialBlogPosts;
}

export function generateSitemapXml(customBaseUrl?: string, overrides?: SitemapOverrides): string {
  let effectiveBaseUrl = (customBaseUrl || process.env.APP_URL || 'https://aasthasaysrasta.com').replace(/\/$/, '');
  if (!effectiveBaseUrl.includes('localhost')) {
    effectiveBaseUrl = 'https://aasthasaysrasta.com';
  }
  const BASE_URL = effectiveBaseUrl;
  const TODAY = new Date().toISOString().split('T')[0];

  const poojasSource = overrides?.poojas && overrides.poojas.length > 0 ? overrides.poojas : initialPoojas;
  const toursSource = overrides?.tours && overrides.tours.length > 0 ? overrides.tours : initialTours;
  const destinationsSource = overrides?.destinations && overrides.destinations.length > 0 ? overrides.destinations : initialDestinations;
  const blogsSource = overrides?.blogs && overrides.blogs.length > 0 ? overrides.blogs : initialBlogPosts;

  const baseEntries: Array<{
    path: string;
    lastmod: string;
    changefreq: SitemapUrl['changefreq'];
    priority: string;
  }> = [
    // Core Primary Routes
    { path: '/', lastmod: TODAY, changefreq: 'daily', priority: '1.0' },
    { path: '/pooja-services', lastmod: TODAY, changefreq: 'daily', priority: '0.9' },
    { path: '/spiritual-tours', lastmod: TODAY, changefreq: 'daily', priority: '0.9' },
    { path: '/destinations', lastmod: TODAY, changefreq: 'weekly', priority: '0.8' },
    { path: '/blog', lastmod: TODAY, changefreq: 'daily', priority: '0.8' },
    { path: '/site-map', lastmod: TODAY, changefreq: 'weekly', priority: '0.8' },

    // Static Informational Routes
    { path: '/about-us', lastmod: TODAY, changefreq: 'monthly', priority: '0.7' },
    { path: '/how-it-works', lastmod: TODAY, changefreq: 'monthly', priority: '0.7' },
    { path: '/testimonials', lastmod: TODAY, changefreq: 'weekly', priority: '0.7' },
    { path: '/gallery', lastmod: TODAY, changefreq: 'weekly', priority: '0.7' },
    { path: '/faq', lastmod: TODAY, changefreq: 'weekly', priority: '0.7' },
    { path: '/contact', lastmod: TODAY, changefreq: 'monthly', priority: '0.7' },
    { path: '/privacy-policy', lastmod: TODAY, changefreq: 'yearly', priority: '0.4' },
    { path: '/terms-and-conditions', lastmod: TODAY, changefreq: 'yearly', priority: '0.4' },
    { path: '/disclaimer', lastmod: TODAY, changefreq: 'yearly', priority: '0.4' },
    { path: '/refund-cancellation-policy', lastmod: TODAY, changefreq: 'yearly', priority: '0.4' },
  ];

  // Dynamically add all published Pooja Services
  poojasSource.forEach((p) => {
    if (p.isPublished) {
      baseEntries.push({
        path: `/pooja/${p.slug}`,
        lastmod: p.updatedAt ? String(p.updatedAt).split('T')[0] : TODAY,
        changefreq: 'weekly',
        priority: '0.9',
      });
    }
  });

  // Dynamically add all published Spiritual Tours
  toursSource.forEach((t) => {
    if (t.isPublished) {
      baseEntries.push({
        path: `/spiritual-tours/${t.slug}`,
        lastmod: t.updatedAt ? String(t.updatedAt).split('T')[0] : TODAY,
        changefreq: 'weekly',
        priority: '0.9',
      });
    }
  });

  // Dynamically add all published Destinations
  destinationsSource.forEach((d) => {
    if (d.isPublished) {
      baseEntries.push({
        path: `/destinations/${d.slug}`,
        lastmod: d.updatedAt ? String(d.updatedAt).split('T')[0] : TODAY,
        changefreq: 'monthly',
        priority: '0.8',
      });
    }
  });

  // Dynamically add all published Blog Posts
  blogsSource.forEach((b) => {
    if (b.isPublished) {
      baseEntries.push({
        path: `/blog/${b.slug}`,
        lastmod: b.updatedAt ? String(b.updatedAt).split('T')[0] : TODAY,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  });

  // Only include core Hindi AEO hubs that have verified full Hindi SSR content (/hi, /hi/pooja-services, /hi/faq).
  // Remaining pages stay accessible in Hindi for users via UI language toggle without inflating sitemap with mixed-language URLs.
  const CORE_HINDI_AEO_PATHS = new Set(['/', '/pooja-services', '/faq']);

  // Dedupe paths and emit clean canonical sitemap entries
  const seen = new Set<string>();
  const urls: SitemapUrl[] = [];
  for (const entry of baseEntries) {
    if (seen.has(entry.path)) continue;
    seen.add(entry.path);
    urls.push({
      loc: `${BASE_URL}${entry.path}`,
      lastmod: entry.lastmod,
      changefreq: entry.changefreq,
      priority: entry.priority,
    });
    if (CORE_HINDI_AEO_PATHS.has(entry.path)) {
      const hiPath = entry.path === '/' ? '/hi' : `/hi${entry.path}`;
      urls.push({
        loc: `${BASE_URL}${hiPath}`,
        lastmod: entry.lastmod,
        changefreq: entry.changefreq,
        priority: entry.priority === '1.0' ? '0.9' : entry.priority,
      });
    }
  }

  // Build Google Search Console compliant XML document
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<urlset\n`;
  xml += `  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`;
  xml += `  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n`;
  xml += `  xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">\n`;

  urls.forEach((u) => {
    xml += `  <url>\n`;
    xml += `    <loc>${escapeXml(u.loc)}</loc>\n`;
    xml += `    <lastmod>${u.lastmod}</lastmod>\n`;
    xml += `    <changefreq>${u.changefreq}</changefreq>\n`;
    xml += `    <priority>${u.priority}</priority>\n`;
    xml += `  </url>\n`;
  });

  xml += `</urlset>`;

  console.log(`[Sitemap Generator] Processed ${urls.length} URLs for sitemap.xml`);
  return xml;
}

export function writeSitemapFile(): void {
  const xmlContent = generateSitemapXml();

  const rootDir = process.cwd();
  // Save to public directory
  const publicDir = path.resolve(rootDir, 'public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  const publicSitemapPath = path.join(publicDir, 'sitemap.xml');
  fs.writeFileSync(publicSitemapPath, xmlContent, 'utf-8');
  console.log(`[Sitemap Generator] Successfully written sitemap to: ${publicSitemapPath}`);

  // Also save to dist directory if dist folder exists (for production build artifact)
  const distDir = path.resolve(rootDir, 'dist');
  if (fs.existsSync(distDir)) {
    const distSitemapPath = path.join(distDir, 'sitemap.xml');
    fs.writeFileSync(distSitemapPath, xmlContent, 'utf-8');
    console.log(`[Sitemap Generator] Successfully written sitemap to: ${distSitemapPath}`);
  }
}

// Execute generator script if invoked directly
if (process.argv[1] && process.argv[1].endsWith('generateSitemap.ts')) {
  writeSitemapFile();
}
