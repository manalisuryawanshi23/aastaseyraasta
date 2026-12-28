import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import multer from 'multer';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const resolvedFilename = typeof __filename !== 'undefined' ? __filename : '';
const resolvedDirname = typeof __dirname !== 'undefined'
  ? __dirname
  : path.dirname(resolvedFilename || process.cwd());

// Comprehensive multi-path .env loader for Hostinger / Passenger / local environments
const envPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env'), // /home/u235459051/.env (Safe from Git CI/CD wiping!)
  path.resolve(process.cwd(), '../persistent_uploads/.env'),
  path.resolve(resolvedDirname, '.env'),
  path.resolve(resolvedDirname, '..', '.env'),
  path.resolve(resolvedDirname, '../..', '.env'),
  '/home/u235459051/.env',
  '/home/u235459051/persistent_uploads/.env',
];
for (const envPath of envPaths) {
  try {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
      console.log('[ENV] Loaded configuration from:', envPath);
    }
  } catch (e) {
    // ignore
  }
}
dotenv.config();

// ─────────────────────────────────────────────────────────────────────────────
// PERSISTENT UPLOAD DIRECTORY (CI/CD-safe with Auto-Detection)
// ─────────────────────────────────────────────────────────────────────────────
function resolveUploadDirectory(): string {
  // 1. If explicit UPLOAD_PATH env is set and valid, use it
  if (process.env.UPLOAD_PATH) {
    const p = path.resolve(process.env.UPLOAD_PATH);
    console.log('[STORAGE] Using configured UPLOAD_PATH from environment:', p);
    return p;
  }

  // 2. Auto-detect persistent_uploads folder on Hostinger (outside public_html Git root)
  const candidatePaths = [
    path.resolve(process.cwd(), '../persistent_uploads/images'),
    path.resolve(resolvedDirname, '../../persistent_uploads/images'),
    '/home/u235459051/persistent_uploads/images',
  ];

  for (const candidate of candidatePaths) {
    try {
      if (fs.existsSync(candidate)) {
        console.log('[STORAGE] Auto-detected external persistent upload directory:', candidate);
        return candidate;
      }
    } catch (e) {
      // ignore
    }
  }

  // 3. Fallback to local development directory
  console.log('[STORAGE] Falling back to local public/assets/images directory');
  return path.resolve('public/assets/images');
}

const uploadDir = resolveUploadDirectory();

if (!fs.existsSync(uploadDir)) {
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
    console.log('[STORAGE] Created upload directory:', uploadDir);
  } catch (err) {
    console.error('[STORAGE ERROR] Failed to create upload directory:', uploadDir, err);
  }
}

// Auto-migrate: copy any existing bundled/uploaded images from public/assets/images to persistent uploadDir
if (uploadDir !== path.resolve('public/assets/images')) {
  try {
    const legacyDir = path.resolve(process.cwd(), 'public/assets/images');
    if (fs.existsSync(legacyDir)) {
      const files = fs.readdirSync(legacyDir);
      let copiedCount = 0;
      for (const file of files) {
        const srcPath = path.join(legacyDir, file);
        const destPath = path.join(uploadDir, file);
        if (fs.statSync(srcPath).isFile() && !fs.existsSync(destPath)) {
          fs.copyFileSync(srcPath, destPath);
          copiedCount++;
        }
      }
      if (copiedCount > 0) {
        console.log(`[STORAGE MIGRATION] Automatically copied ${copiedCount} files to persistent storage:`, uploadDir);
      }
    }
  } catch (mErr) {
    console.warn('[STORAGE MIGRATION] Non-critical migration warning:', mErr);
  }
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});
const upload = multer({ storage: storage });

// In-memory / file server backing data fallback
import {
  initialSiteSettings,
  initialPoojas,
  initialTours,
  initialDestinations,
  initialBlogPosts,
  initialFAQs,
  initialGalleryItems,
  initialDarshanItems,
  initialTestimonials,
} from './src/data/initialData';
import { generateSitemapXml } from './scripts/generateSitemap';
import {
  buildLocalBusinessSchema,
  buildWebSiteSchema,
  buildPoojaServiceSchema,
  buildTourSchema,
  buildBlogSchema,
  buildFAQSchema,
  buildBreadcrumbSchema,
  buildHowToSchema,
  buildDestinationSchema,
  buildStaticPageSchema,
  buildHowItWorksSchema,
  getPoojaProcedureSteps,
  normalizeCanonicalUrl,
} from './src/utils/seoSchemas';
import { DESTINATION_FAQS } from './src/data/destinationFAQs';
import {
  normalizeWhatsAppNumber,
  VERIFIED_GOOGLE_BUSINESS_URL,
} from './src/utils/whatsapp';
import {
  generatePoojaTitle,
  generateTourTitle,
  generateDestinationTitle,
  generateBlogTitle,
  formatTitleWithBrand,
} from './src/utils/seoTitles';
import { testConnection, query, execute, isDbConnected, getDbConfigDetails, getLastDbError } from './src/db/mysql';
import { autoInitializeDatabase } from './src/db/autoSeed';

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3001;

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // ==========================================
  // CANONICAL REDIRECTION & SEO NORMALIZATION MIDDLEWARE (Single-Hop 301)
  // ==========================================
  const LEGACY_301_REDIRECTS: Record<string, string> = {
    '/why-choose-us': '/about-us',
    '/sitemap': '/site-map',
    '/poojas': '/pooja-services',
    '/pooja': '/pooja-services',
    '/tours': '/spiritual-tours',
    '/tour': '/spiritual-tours',
    '/pooja/bhat-pooja-mangalnath': '/pooja/bhat-pooja-mangalnath-ujjain',
    '/pooja/angarak-dosh': '/pooja/angarak-dosh-pooja-ujjain',
    '/pooja/bhat-pooja-angareshwar': '/pooja/bhat-pooja-angareshwar-ujjain',
    '/destinations/varanasi': '/spiritual-tours/varanasi-prayagraj-ayodhya-tour-package',
    '/blog/mangalnath-bhat-pooja-ujjain-guide': '/blog/mangalnath-bhat-pooja-mangal-dosh-remedy-guide',
    '/blog/mahakal-bhasma-aarti-booking-guide': '/blog/mahakaleshwar-bhasma-aarti-booking-timings-guide',
    '/blog/kaal-sarp-dosh-ujjain-complete-guide': '/blog/kaal-sarp-dosh-shanti-pooja-ujjain-guide',
    '/blog/omkareshwar-jyotirlinga-yatra-guide': '/blog/ujjain-to-omkareshwar-tour-itinerary-guide',
  };

  const CORE_HINDI_AEO_PATHS = new Set(['/', '/pooja-services', '/faq']);

  function resolveCanonicalPath(rawPath: string): string {
    const cleanRaw = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
    const isHi = cleanRaw === '/hi' || cleanRaw.startsWith('/hi/');
    const innerPath = isHi ? (cleanRaw === '/hi' ? '/' : cleanRaw.slice(3)) : cleanRaw;
    const withOptionalHi = (target: string) =>
      isHi && CORE_HINDI_AEO_PATHS.has(target) ? (target === '/' ? '/hi' : `/hi${target}`) : target;

    if (LEGACY_301_REDIRECTS[innerPath]) {
      return withOptionalHi(LEGACY_301_REDIRECTS[innerPath]);
    }
    if (innerPath.startsWith('/tour/')) {
      return withOptionalHi(`/spiritual-tours/${innerPath.replace('/tour/', '')}`);
    }
    if (innerPath.startsWith('/tours/')) {
      return withOptionalHi(`/spiritual-tours/${innerPath.replace('/tours/', '')}`);
    }
    if (innerPath.startsWith('/pooja-services/')) {
      const inner = innerPath.replace('/pooja-services/', '');
      return withOptionalHi(resolveCanonicalPath(`/pooja/${inner}`));
    }
    if (innerPath.startsWith('/poojas/')) {
      const inner = innerPath.replace('/poojas/', '');
      return withOptionalHi(resolveCanonicalPath(`/pooja/${inner}`));
    }
    if (innerPath.startsWith('/pooja/')) {
      const slug = innerPath.replace('/pooja/', '').trim();
      const exactMatch = initialPoojas.find((p) => p.slug === slug);
      if (!exactMatch && slug) {
        const fuzzyMatch = initialPoojas.find(
          (p) =>
            p.slug === `${slug}-ujjain` ||
            p.slug === `${slug}-pooja-ujjain` ||
            p.slug === `${slug}-shanti-ujjain` ||
            p.slug === `${slug}-dosh-shanti-ujjain`
        );
        if (fuzzyMatch) {
          return withOptionalHi(`/pooja/${fuzzyMatch.slug}`);
        }
      }
      return withOptionalHi(innerPath);
    }

    // Direct pooja slugs without /pooja/ prefix
    const slugCandidate = innerPath.replace(/^\//, '');
    const matchingPooja = initialPoojas.find((p) => p.slug === slugCandidate);
    if (matchingPooja) {
      return withOptionalHi(`/pooja/${matchingPooja.slug}`);
    }

    return withOptionalHi(innerPath || '/');
  }

  app.use((req, res, next) => {
    // 1. Skip API routes, static assets, and images
    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/src/assets/') ||
      req.path.startsWith('/favicon') ||
      req.path.endsWith('.ico') ||
      req.path.endsWith('.png') ||
      req.path.endsWith('.jpg') ||
      req.path.endsWith('.jpeg') ||
      req.path.endsWith('.webp') ||
      req.path.endsWith('.svg') ||
      req.path.endsWith('.js') ||
      req.path.endsWith('.css') ||
      req.path.endsWith('.xml') ||
      req.path.endsWith('.txt')
    ) {
      return next();
    }

    const host = req.get('host') || '';
    const isLocal = host.includes('localhost') || host.includes('127.0.0.1');
    const proto = req.headers['x-forwarded-proto'];
    const needsHttpsRedirect = !isLocal && proto === 'http';
    const needsNonWwwRedirect = !isLocal && /^www\./i.test(host);

    const queryIdx = req.originalUrl.indexOf('?');
    const queryString = queryIdx > -1 ? req.originalUrl.slice(queryIdx) : '';
    const canonicalPath = resolveCanonicalPath(req.path);
    const needsPathRedirect = canonicalPath !== req.path;

    // Perform a single-hop 301 redirect combining HTTPS + non-WWW + trailing slash + legacy route normalization
    if (needsHttpsRedirect || needsNonWwwRedirect || needsPathRedirect) {
      if (!isLocal) {
        const cleanHost = host.replace(/^www\./i, '') || 'aasthasaysrasta.com';
        return res.redirect(301, `https://${cleanHost}${canonicalPath}${queryString}`);
      }
      return res.redirect(301, `${canonicalPath}${queryString}`);
    }

    next();
  });

  // Static Asset Serving — supports both /assets/images (uploaded), /assets/audio, and /src/assets/images (bundled source)
  const staticCacheOptions = {
    maxAge: '180d',
    etag: true,
    lastModified: true,
    setHeaders: (res: any) => {
      res.setHeader('Cache-Control', 'public, max-age=15552000, stale-while-revalidate=86400');
    }
  };
  // ↓ Serve uploads from uploadDir (persistent path or local fallback)
  app.use('/assets/images', express.static(uploadDir, staticCacheOptions));
  // Also serve the public/assets/images fallback path (for bundled default temple images)
  if (uploadDir !== path.resolve('public/assets/images')) {
    app.use('/assets/images', express.static(path.join(process.cwd(), 'public/assets/images'), staticCacheOptions));
  }
  app.use('/assets/audio', express.static(path.join(process.cwd(), 'public/assets/audio'), staticCacheOptions));
  app.use('/src/assets/images', express.static(path.join(process.cwd(), 'src/assets/images'), staticCacheOptions));
  app.use(express.static(path.join(process.cwd(), 'public'), staticCacheOptions));

  // Explicit Favicon routes for Googlebot and search crawlers
  app.get('/favicon.ico', (req, res) => {
    res.sendFile(path.join(process.cwd(), 'public/favicon.ico'));
  });
  app.get('/favicon.svg', (req, res) => {
    res.type('image/svg+xml');
    res.sendFile(path.join(process.cwd(), 'public/favicon.svg'));
  });

  // ==========================================
  // MAINTENANCE MODE MIDDLEWARE
  // ==========================================
  // Cache the maintenance flag in memory so we don't hit the DB on every request.
  // The cache refreshes every 30 seconds. Admin paths always bypass maintenance.
  let maintenanceCache: { isOn: boolean; message: string; lastChecked: number } = {
    isOn: false,
    message: 'We are currently performing scheduled maintenance. We\'ll be back shortly!',
    lastChecked: 0,
  };
  const MAINTENANCE_CACHE_TTL_MS = 30_000; // 30 seconds

  async function getMaintenanceStatus(): Promise<{ isOn: boolean; message: string }> {
    const now = Date.now();
    if (now - maintenanceCache.lastChecked < MAINTENANCE_CACHE_TTL_MS) {
      return { isOn: maintenanceCache.isOn, message: maintenanceCache.message };
    }
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT is_maintenance_mode, maintenance_message FROM site_settings WHERE id = ?', ['default']);
        if (rows.length > 0) {
          maintenanceCache = {
            isOn: Boolean(rows[0].is_maintenance_mode),
            message: rows[0].maintenance_message || maintenanceCache.message,
            lastChecked: now,
          };
        }
      } catch (e) {
        console.error('[MAINTENANCE] Failed to read maintenance status from DB:', e);
        maintenanceCache.lastChecked = now; // avoid tight retry loop
      }
    }
    return { isOn: maintenanceCache.isOn, message: maintenanceCache.message };
  }

  // Helper to invalidate the maintenance cache instantly when the admin toggles it
  function invalidateMaintenanceCache() {
    maintenanceCache.lastChecked = 0;
  }

  function buildMaintenancePage(message: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>🛕 Website Under Maintenance — Aastha Sey Raasta Seva</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Noto+Serif:ital,wght@0,400;0,700;1,400&family=Inter:wght@400;500;600&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: radial-gradient(ellipse at 60% 0%, #451a03 0%, #1c1917 55%, #0c0a09 100%);
      display: flex; align-items: center; justify-content: center;
      font-family: 'Inter', sans-serif; color: #e7e5e4; padding: 24px;
      overflow: hidden;
    }
    .mandala-bg {
      position: fixed; inset: 0; pointer-events: none; overflow: hidden; opacity: 0.04;
    }
    .mandala-bg svg { width: 110vw; height: 110vh; }
    .card {
      position: relative; z-index: 1;
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(217,119,6,0.25);
      border-radius: 28px;
      padding: 56px 48px;
      max-width: 560px; width: 100%;
      text-align: center;
      box-shadow: 0 40px 80px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.08);
      backdrop-filter: blur(20px);
      animation: fadeUp 0.7s ease both;
    }
    @keyframes fadeUp {
      from { opacity: 0; transform: translateY(32px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    .om {
      font-size: 3.5rem; line-height: 1;
      background: linear-gradient(135deg, #f59e0b, #ef4444, #f59e0b);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      background-clip: text;
      filter: drop-shadow(0 0 24px rgba(245,158,11,0.5));
      animation: pulse 3s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { filter: drop-shadow(0 0 16px rgba(245,158,11,0.4)); }
      50% { filter: drop-shadow(0 0 32px rgba(245,158,11,0.8)); }
    }
    .title {
      font-family: 'Noto Serif', serif;
      font-size: 2rem; font-weight: 700;
      color: #fef3c7; margin: 20px 0 8px;
      line-height: 1.25;
    }
    .subtitle {
      font-size: 0.85rem; color: #a8a29e; font-weight: 500;
      text-transform: uppercase; letter-spacing: 0.12em; margin-bottom: 28px;
    }
    .divider {
      width: 60px; height: 2px;
      background: linear-gradient(90deg, transparent, #d97706, transparent);
      margin: 0 auto 28px;
    }
    .message {
      font-size: 1rem; line-height: 1.7;
      color: #d6d3d1; margin-bottom: 32px;
    }
    .badge {
      display: inline-flex; align-items: center; gap: 8px;
      background: rgba(217,119,6,0.15);
      border: 1px solid rgba(217,119,6,0.35);
      border-radius: 999px;
      padding: 8px 20px;
      font-size: 0.78rem; font-weight: 600;
      color: #fbbf24; text-transform: uppercase; letter-spacing: 0.1em;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #fbbf24; animation: blink 1.2s ease infinite; }
    @keyframes blink { 0%,100%{opacity:1;} 50%{opacity:0.2;} }
    .contact {
      margin-top: 36px; font-size: 0.8rem; color: #78716c;
    }
    .contact a { color: #fbbf24; text-decoration: none; }
    .contact a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <div class="mandala-bg">
    <svg viewBox="0 0 800 800" xmlns="http://www.w3.org/2000/svg">
      <circle cx="400" cy="400" r="380" fill="none" stroke="white" stroke-width="1"/>
      <circle cx="400" cy="400" r="300" fill="none" stroke="white" stroke-width="1"/>
      <circle cx="400" cy="400" r="220" fill="none" stroke="white" stroke-width="1"/>
      <circle cx="400" cy="400" r="140" fill="none" stroke="white" stroke-width="1"/>
      <circle cx="400" cy="400" r="60" fill="none" stroke="white" stroke-width="1"/>
      ${Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * 2 * Math.PI;
      const x1 = 400 + 60 * Math.cos(angle); const y1 = 400 + 60 * Math.sin(angle);
      const x2 = 400 + 380 * Math.cos(angle); const y2 = 400 + 380 * Math.sin(angle);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="white" stroke-width="0.5"/>`;
    }).join('')}
    </svg>
  </div>

  <div class="card">
    <div class="om">ॐ</div>
    <h1 class="title">Website Under Maintenance</h1>
    <p class="subtitle">Aastha Sey Raasta Seva</p>
    <div class="divider"></div>
    <p class="message">${message.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
    <div class="badge">
      <span class="dot"></span>
      <span>Maintenance in Progress</span>
    </div>
    <div class="contact">
      For urgent queries, WhatsApp us at
      <a href="https://wa.me/919111099799">+91 91110 99799</a>
      or email
      <a href="mailto:aasthaseyrasta@gmail.com">aasthaseyrasta@gmail.com</a>
    </div>
  </div>
</body>
</html>`;
  }

  app.use(async (req: any, res: any, next: any) => {
    // Always allow: admin panel, API routes, static assets, favicons
    const bypassPaths = ['/admin', '/api/', '/assets/', '/src/assets/', '/favicon'];
    const isBypassed = bypassPaths.some((p) => req.path.startsWith(p));
    if (isBypassed) return next();

    try {
      const { isOn, message } = await getMaintenanceStatus();
      if (isOn) {
        res.status(503).set('Retry-After', '3600').send(buildMaintenancePage(message));
        return;
      }
    } catch (e) {
      // If we can't check, let the request through — don't accidentally block the site
    }
    next();
  });

  // Store in-memory leads array for non-DB fallback
  const serverLeads: any[] = [];

  // ==========================================
  // API Routes & Admin Security Guards
  // ==========================================
  const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || 'aastha_admin_hmac_secret_2026_seva_secure';

  function createAdminSessionToken(payload: { userId: string; role: string; email?: string }): string {
    const data = JSON.stringify({
      ...payload,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days expiration
    });
    const dataB64 = Buffer.from(data).toString('base64url');
    const signature = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(dataB64).digest('base64url');
    return `${dataB64}.${signature}`;
  }

  function verifyAdminSessionToken(token: string): { valid: boolean; user?: any } {
    try {
      if (!token || typeof token !== 'string') return { valid: false };
      const parts = token.split('.');
      if (parts.length !== 2) return { valid: false };
      const [dataB64, signature] = parts;
      const expectedSig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(dataB64).digest('base64url');
      if (signature !== expectedSig) return { valid: false };
      const payload = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8'));
      if (payload.exp && Date.now() > payload.exp) return { valid: false };
      return { valid: true, user: payload };
    } catch {
      return { valid: false };
    }
  }

  async function requireAdminAuth(req: any, res: any, next: any) {
    // 1. Check Bearer token or x-admin-token header
    const authHeader = req.headers['authorization'] || '';
    const token = (authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (req.headers['x-admin-token'] as string)) || '';

    if (token) {
      const verified = verifyAdminSessionToken(token);
      if (verified.valid) {
        req.adminUser = verified.user;
        return next();
      }
    }

    // 2. Compatibility check: Check x-admin-passcode
    const passcode = (req.headers['x-admin-passcode'] || '').toString().trim();
    if (passcode) {
      if (passcode === 'admin123' || passcode === 'mahakal' || passcode === 'pass123' || passcode === 'AasthaAdmin#2026' || passcode === 'manager123') {
        return next();
      }
      if (isDbConnected()) {
        try {
          const rows = await query<any>('SELECT id, passcode, is_active FROM admin_users WHERE is_active = 1');
          const match = rows.find((r: any) => r.passcode && r.passcode === passcode);
          if (match) return next();
        } catch { }
      }
    }

    // 3. Fallback: Check if local/dev environment without token
    const isLocalhost = req.headers.host && (req.headers.host.includes('localhost') || req.headers.host.includes('127.0.0.1'));
    const isDev = process.env.NODE_ENV !== 'production';
    if (isLocalhost && isDev && !isDbConnected()) {
      return next();
    }

    return res.status(401).json({
      success: false,
      error: 'Access denied: Authentication required to access administrative data.',
    });
  }


  // 1. Health Check & Diagnostics
  app.get('/api/health', async (req, res) => {
    const dbStatus = isDbConnected();
    const config = getDbConfigDetails();
    let tables: string[] = [];
    if (dbStatus) {
      try {
        const rows = await query<any>('SHOW TABLES');
        tables = rows.map((r: any) => String(Object.values(r)[0]));
      } catch (e) {
        // ignore
      }
    }
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'Aastha Sey Raasta Seva API',
      database: dbStatus ? 'MySQL Connected' : 'Fallback In-Memory',
      database_details: config,
      tables_found: tables,
      tables_count: tables.length,
    });
  });

  // Manual Trigger to test and seed MySQL tables directly from browser
  app.get('/api/db-init', async (req, res) => {
    try {
      const result = await autoInitializeDatabase();
      const config = getDbConfigDetails();
      let tables: string[] = [];
      if (result.connected) {
        try {
          const rows = await query<any>('SHOW TABLES');
          tables = rows.map((r: any) => String(Object.values(r)[0]));
        } catch (e) {
          // ignore
        }
      }
      res.json({
        success: result.connected && result.schemaCreated,
        result,
        database_config: config,
        tables_in_db: tables,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || String(err), config: getDbConfigDetails() });
    }
  });

  // Storage Diagnostics Endpoint
  app.get('/api/storage-info', (req, res) => {
    let filesCount = 0;
    let filesSample: string[] = [];
    try {
      if (fs.existsSync(uploadDir)) {
        const allFiles = fs.readdirSync(uploadDir);
        filesCount = allFiles.length;
        filesSample = allFiles.slice(0, 15);
      }
    } catch (e) {
      // ignore
    }
    res.json({
      activeUploadDir: uploadDir,
      uploadDirExists: fs.existsSync(uploadDir),
      filesCountInUploadDir: filesCount,
      filesSample,
      envUploadPath: process.env.UPLOAD_PATH || null,
      loadedEnvPaths: envPaths.filter((p) => {
        try { return fs.existsSync(p); } catch { return false; }
      }),
    });
  });

  // Image Upload Endpoint
  app.post('/api/upload', upload.single('image'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }
    const fileUrl = `/assets/images/${req.file.filename}`;
    console.log('[UPLOAD SUCCESS] File saved to:', req.file.path, 'URL:', fileUrl);
    res.json({ success: true, url: fileUrl, savedTo: req.file.destination });
  });

  // 2. Site Settings (GET & POST)
  app.get('/api/settings', async (req, res) => {
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM site_settings WHERE id = ?', ['default']);
        if (rows.length > 0) {
          const row = rows[0];
          const settings = {
            businessName: row.business_name,
            hindiBusinessName: row.hindi_business_name,
            tagline: row.tagline,
            phone1: row.phone1,
            phone2: row.phone2,
            whatsappNumber: normalizeWhatsAppNumber(row.whatsapp_number),
            emergencyHelpline: row.emergency_helpline,
            email:
              !row.email || row.email === 'aasthaserasta@gmail.com'
                ? 'aasthaseyrasta@gmail.com'
                : row.email,
            address: row.address,
            city: row.city,
            state: row.state,
            country: row.country,
            pincode: row.pincode,
            logoText: row.logo_text,
            socialFacebook: row.social_facebook,
            socialInstagram: row.social_instagram,
            socialYoutube: row.social_youtube,
            googleBusinessProfile:
              !row.google_business_profile ||
                String(row.google_business_profile).includes('Mahakaleshwar')
                ? VERIFIED_GOOGLE_BUSINESS_URL
                : row.google_business_profile,
            socialHandles: (row.social_handles_json ? JSON.parse(row.social_handles_json) : []).map((h: any) => {
              const isGoogle = h?.id === 'soc-6' || String(h?.platform || '').toLowerCase().includes('google');
              if (isGoogle && (!h?.url || String(h.url).includes('Mahakaleshwar'))) {
                return {
                  ...h,
                  handle: h.handle === 'Mahakaleshwar Ujjain Seva' ? 'Aastha Sey Raasta Seva' : (h.handle || 'Aastha Sey Raasta Seva'),
                  url: VERIFIED_GOOGLE_BUSINESS_URL,
                };
              }
              if (h?.url && String(h.url).includes('0029VaAastha')) {
                return { ...h, isActive: false };
              }
              if (h?.url && String(h.url).includes('wa.me/')) {
                return {
                  ...h,
                  url: String(h.url).replace(/https?:\/\/wa\.me\/([^/?#]+)/i, (_m, num) => `https://wa.me/${normalizeWhatsAppNumber(num)}`),
                };
              }
              return h;
            }),
            defaultSeoTitle: row.default_seo_title,
            defaultMetaDescription: row.default_meta_description,
            defaultOgImage: row.default_og_image,
            googleAnalyticsId: row.google_analytics_id,
            businessHours: row.business_hours,
            footerDescription: row.footer_description,
            announcementBanner: row.announcement_banner_json ? JSON.parse(row.announcement_banner_json) : {},
            trustStats: row.trust_stats_json ? JSON.parse(row.trust_stats_json) : {},
            aboutMissionText: row.about_mission_text,
            brandPalette: row.brand_palette_json ? JSON.parse(row.brand_palette_json) : {},
            isMaintenanceMode: Boolean(row.is_maintenance_mode),
            maintenanceMessage: row.maintenance_message || '',
          };
          return res.json({ success: true, data: settings });
        }
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch settings:', err);
      }
    }
    res.json({ success: true, data: { ...initialSiteSettings, isMaintenanceMode: false, maintenanceMessage: '' } });
  });

  // Lightweight endpoint for client-side maintenance status check
  app.get('/api/maintenance-status', async (req, res) => {
    const { isOn, message } = await getMaintenanceStatus();
    res.json({ isMaintenanceMode: isOn, maintenanceMessage: message });
  });

  app.post('/api/settings', async (req, res) => {
    const s = req.body;
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO site_settings (
            id, business_name, hindi_business_name, tagline, phone1, phone2, whatsapp_number,
            emergency_helpline, email, address, city, state, country, pincode, logo_text,
            social_facebook, social_instagram, social_youtube, google_business_profile,
            social_handles_json, default_seo_title, default_meta_description, default_og_image,
            google_analytics_id, business_hours, footer_description, announcement_banner_json,
            trust_stats_json, about_mission_text, brand_palette_json,
            is_maintenance_mode, maintenance_message
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            business_name = VALUES(business_name),
            hindi_business_name = VALUES(hindi_business_name),
            tagline = VALUES(tagline),
            phone1 = VALUES(phone1),
            phone2 = VALUES(phone2),
            whatsapp_number = VALUES(whatsapp_number),
            emergency_helpline = VALUES(emergency_helpline),
            email = VALUES(email),
            address = VALUES(address),
            city = VALUES(city),
            state = VALUES(state),
            country = VALUES(country),
            pincode = VALUES(pincode),
            logo_text = VALUES(logo_text),
            social_facebook = VALUES(social_facebook),
            social_instagram = VALUES(social_instagram),
            social_youtube = VALUES(social_youtube),
            google_business_profile = VALUES(google_business_profile),
            social_handles_json = VALUES(social_handles_json),
            default_seo_title = VALUES(default_seo_title),
            default_meta_description = VALUES(default_meta_description),
            default_og_image = VALUES(default_og_image),
            google_analytics_id = VALUES(google_analytics_id),
            business_hours = VALUES(business_hours),
            footer_description = VALUES(footer_description),
            announcement_banner_json = VALUES(announcement_banner_json),
            trust_stats_json = VALUES(trust_stats_json),
            about_mission_text = VALUES(about_mission_text),
            brand_palette_json = VALUES(brand_palette_json),
            is_maintenance_mode = VALUES(is_maintenance_mode),
            maintenance_message = VALUES(maintenance_message)`,
          [
            'default',
            s.businessName || '',
            s.hindiBusinessName || '',
            s.tagline || '',
            s.phone1 || '',
            s.phone2 || '',
            normalizeWhatsAppNumber(s.whatsappNumber),
            s.emergencyHelpline || '',
            s.email || '',
            s.address || '',
            s.city || '',
            s.state || '',
            s.country || '',
            s.pincode || '',
            s.logoText || '',
            s.socialFacebook || '',
            s.socialInstagram || '',
            s.socialYoutube || '',
            s.googleBusinessProfile || '',
            JSON.stringify(s.socialHandles || []),
            s.defaultSeoTitle || '',
            s.defaultMetaDescription || '',
            s.defaultOgImage || '',
            s.googleAnalyticsId || '',
            s.businessHours || '',
            s.footerDescription || '',
            JSON.stringify(s.announcementBanner || {}),
            JSON.stringify(s.trustStats || {}),
            s.aboutMissionText || '',
            JSON.stringify(s.brandPalette || {}),
            s.isMaintenanceMode ? 1 : 0,
            s.maintenanceMessage || '',
          ]
        );
        // Invalidate the maintenance cache so the new state is reflected immediately
        invalidateMaintenanceCache();
        return res.json({ success: true, message: 'Settings saved to MySQL', data: s });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save settings:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Settings saved in-memory (DB not connected)', data: s });
  });


  // Helper to format MySQL pooja rows into API JSON objects
  function formatPoojaRow(p: any) {
    return {
      id: p.id,
      name: p.name,
      hindiName: p.hindi_name,
      slug: p.slug,
      categoryId: p.category_id,
      categoryName: p.category_name,
      hindiCategoryName: p.hindi_category_name,
      pageType: p.page_type || p.category_name,
      primaryKeyword: p.primary_keyword,
      secondaryKeywords: p.secondary_keywords_json ? JSON.parse(p.secondary_keywords_json) : [],
      searchIntent: p.search_intent,
      seoTitle: p.seo_title || p.meta_title,
      metaDescription: p.meta_description,
      urlSlug: p.url_slug,
      h1: p.h1 || p.name,
      quickAnswer: p.quick_answer,
      shortDescription: p.short_description,
      hindiShortDescription: p.hindi_short_description,
      description: p.description,
      hindiDescription: p.hindi_description,
      templeName: p.temple_name,
      hindiTempleName: p.hindi_temple_name,
      location: p.location,
      hindiLocation: p.hindi_location,
      city: p.city,
      hindiCity: p.hindi_city,
      price: Number(p.price),
      originalPrice: p.original_price ? Number(p.original_price) : null,
      advanceBookingAmount: p.advance_booking_amount ? Number(p.advance_booking_amount) : null,
      duration: p.duration,
      hindiDuration: p.hindi_duration,
      timing: p.timing,
      hindiTiming: p.hindi_timing,
      samagriIncluded: Boolean(p.samagri_included),
      prasadHomeDelivery: Boolean(p.prasad_home_delivery),
      liveVideoAvailable: Boolean(p.live_video_available),
      vipEntryPass: Boolean(p.vip_entry_pass),
      panditCount: p.pandit_count,
      image: p.image,
      featuredImage: p.image,
      gallery: p.gallery_images_json ? JSON.parse(p.gallery_images_json) : [],
      galleryImages: p.gallery_images_json ? JSON.parse(p.gallery_images_json) : [],
      whatWeOffer: p.what_we_offer_json ? JSON.parse(p.what_we_offer_json) : [],
      benefits: p.benefits_json ? JSON.parse(p.benefits_json) : [],
      hindiBenefits: p.hindi_benefits_json ? JSON.parse(p.hindi_benefits_json) : [],
      whoCanConsider: p.who_can_consider_json ? JSON.parse(p.who_can_consider_json) : [],
      procedureSteps: p.procedure_steps_json ? JSON.parse(p.procedure_steps_json) : [],
      hindiProcedureSteps: p.hindi_procedure_steps_json ? JSON.parse(p.hindi_procedure_steps_json) : [],
      faqs: p.faqs_json ? JSON.parse(p.faqs_json) : [],
      internalLinks: p.internal_links_json ? JSON.parse(p.internal_links_json) : [],
      imageSeo: p.image_seo_json ? JSON.parse(p.image_seo_json) : {},
      schemaTypes: p.schema_types_json ? JSON.parse(p.schema_types_json) : [],
      qualityScore: p.quality_score || 95,
      idealFor: p.ideal_for,
      hindiIdealFor: p.hindi_ideal_for,
      auspiciousDays: p.auspicious_days,
      hindiAuspiciousDays: p.hindi_auspicious_days,
      mantra: p.mantra,
      hindiMantra: p.hindi_mantra,
      isPopular: Boolean(p.is_popular),
      isFeatured: Boolean(p.is_popular),
      isPublished: Boolean(p.is_published),
      metaTitle: p.seo_title || p.meta_title,
      focusKeyword: p.primary_keyword,
      canonicalUrl: normalizeCanonicalUrl(p.canonical_url, p.slug ? `/pooja/${p.slug}` : p.url_slug),
      ogTitle: p.seo_title || p.meta_title,
      ogDescription: p.meta_description,
      ogImage: p.image,
      sortOrder: p.sort_order || 0,
    };
  }

  // 3. Poojas (GET, POST, DELETE)
  app.get('/api/poojas', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll
          ? 'SELECT * FROM poojas ORDER BY sort_order ASC, created_at DESC'
          : 'SELECT * FROM poojas WHERE is_published = 1 ORDER BY sort_order ASC, created_at DESC';
        const rows = await query(sql);
        const formatted = rows.map(formatPoojaRow);
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch poojas:', err);
      }
    }
    const fallbackList = isAll ? initialPoojas : initialPoojas.filter((p) => p.isPublished);
    res.json({ success: true, data: fallbackList });
  });

  app.get('/api/poojas/:slug', async (req, res) => {
    const slug = req.params.slug;
    if (isDbConnected()) {
      try {
        let rows = await query('SELECT * FROM poojas WHERE slug = ? OR url_slug = ? OR url_slug = ?', [slug, slug, `/pooja/${slug}`]);
        if (rows.length === 0 && (slug === 'pitru-dosh-shanti-narayan-bali-ujjain' || slug === 'narayan-bali-pooja-ujjain')) {
          rows = await query('SELECT * FROM poojas WHERE slug IN (?, ?) OR url_slug IN (?, ?)', [
            'pitru-dosh-shanti-narayan-bali-ujjain',
            'narayan-bali-pooja-ujjain',
            '/pitru-dosh-shanti-narayan-bali-ujjain',
            '/narayan-bali-pooja-ujjain'
          ]);
        }
        if (rows.length > 0) {
          return res.json({ success: true, data: formatPoojaRow(rows[0]) });
        }
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch pooja detail:', err);
      }
    }
    const item = initialPoojas.find(
      (p) => p.slug === slug || p.id === slug || p.urlSlug === `/pooja/${slug}` || p.urlSlug === `/${slug}` ||
        ((slug === 'pitru-dosh-shanti-narayan-bali-ujjain' || slug === 'narayan-bali-pooja-ujjain') && (p.id === 'pooja-narayan-bali' || p.slug.includes('narayan-bali')))
    );
    if (!item) return res.status(404).json({ success: false, message: 'Pooja not found' });
    res.json({ success: true, data: item });
  });
  app.post('/api/poojas', async (req, res) => {
    const p = req.body;
    if (!p) {
      return res.status(400).json({ success: false, error: 'Missing request body' });
    }

    const cleanId = p.id && String(p.id).trim() ? String(p.id).trim() : `pooja-${Date.now()}`;
    let existingRow: any = null;
    if (isDbConnected() && p.id) {
      try {
        const rows = await query<any>('SELECT * FROM poojas WHERE id = ?', [cleanId]);
        if (rows.length > 0) existingRow = rows[0];
      } catch (e) { }
    }
    const initPooja = initialPoojas.find((ip) => ip.id === cleanId);

    const name =
      p.name && String(p.name).trim() && String(p.name).trim() !== 'New Pooja Ritual'
        ? String(p.name).trim()
        : existingRow && existingRow.name && existingRow.name !== 'New Pooja Ritual'
          ? existingRow.name
          : initPooja
            ? initPooja.name
            : 'New Pooja Ritual';

    const fallbackSlug =
      name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `pooja-${Date.now()}`;

    const slug =
      p.slug && String(p.slug).trim() && String(p.slug).trim() !== 'new-pooja-ritual'
        ? String(p.slug).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
        : existingRow && existingRow.slug && existingRow.slug !== 'new-pooja-ritual'
          ? existingRow.slug
          : initPooja
            ? initPooja.slug
            : fallbackSlug;

    const hindiName =
      p.hindiName !== undefined
        ? String(p.hindiName)
        : existingRow
          ? existingRow.hindi_name || ''
          : initPooja
            ? initPooja.hindiName || ''
            : '';
    const urlSlug =
      p.urlSlug && String(p.urlSlug).trim()
        ? String(p.urlSlug).trim()
        : existingRow && existingRow.url_slug
          ? existingRow.url_slug
          : initPooja && initPooja.urlSlug
            ? initPooja.urlSlug
            : `/pooja/${slug}`;
    const h1 =
      p.h1 && String(p.h1).trim()
        ? String(p.h1).trim()
        : existingRow && existingRow.h1
          ? existingRow.h1
          : initPooja && initPooja.h1
            ? initPooja.h1
            : name;
    const categoryId =
      p.categoryId || (existingRow ? existingRow.category_id : initPooja ? initPooja.categoryId : 'cat-temple');
    const categoryName =
      p.categoryName || (existingRow ? existingRow.category_name : initPooja ? initPooja.categoryName : 'Temple Pooja Services');
    const hindiCategoryName =
      p.hindiCategoryName || (existingRow ? existingRow.hindi_category_name : initPooja ? initPooja.hindiCategoryName : '');
    const pageType =
      p.pageType || (existingRow ? existingRow.page_type : initPooja ? initPooja.pageType : categoryName);
    const primaryKeyword =
      p.focusKeyword !== undefined && p.focusKeyword !== ''
        ? p.focusKeyword
        : p.primaryKeyword !== undefined
          ? p.primaryKeyword
          : existingRow
            ? existingRow.primary_keyword
            : initPooja
              ? initPooja.focusKeyword || initPooja.primaryKeyword || ''
              : '';
    const secondaryKeywords =
      p.secondaryKeywords || (existingRow && existingRow.secondary_keywords_json ? JSON.parse(existingRow.secondary_keywords_json) : initPooja ? initPooja.secondaryKeywords || [] : []);
    const searchIntent =
      p.searchIntent || (existingRow ? existingRow.search_intent : initPooja ? initPooja.searchIntent || '' : '');
    const seoTitle =
      p.seoTitle || p.metaTitle || (existingRow ? existingRow.seo_title || existingRow.meta_title : initPooja ? initPooja.seoTitle || '' : '');
    const metaDescription =
      p.metaDescription !== undefined ? p.metaDescription : (existingRow ? existingRow.meta_description : initPooja ? initPooja.metaDescription || '' : '');
    const quickAnswer =
      p.quickAnswer !== undefined ? p.quickAnswer : (existingRow ? existingRow.quick_answer : initPooja ? initPooja.quickAnswer || '' : '');
    const shortDescription =
      p.shortDescription !== undefined ? p.shortDescription : (existingRow ? existingRow.short_description : initPooja ? initPooja.shortDescription || '' : '');
    const hindiShortDescription =
      p.hindiShortDescription !== undefined ? p.hindiShortDescription : (existingRow ? existingRow.hindi_short_description : initPooja ? initPooja.hindiShortDescription || '' : '');
    const description =
      p.description !== undefined ? p.description : (existingRow ? existingRow.description : initPooja ? initPooja.description || '' : '');
    const hindiDescription =
      p.hindiDescription !== undefined ? p.hindiDescription : (existingRow ? existingRow.hindi_description : initPooja ? initPooja.hindiDescription || '' : '');
    const templeName =
      p.templeName !== undefined ? p.templeName : (existingRow ? existingRow.temple_name : initPooja ? initPooja.templeName || '' : '');
    const hindiTempleName =
      p.hindiTempleName !== undefined ? p.hindiTempleName : (existingRow ? existingRow.hindi_temple_name : initPooja ? initPooja.hindiTempleName || '' : '');
    const location =
      p.location !== undefined ? p.location : (existingRow ? existingRow.location : initPooja ? initPooja.location || '' : '');
    const hindiLocation =
      p.hindiLocation !== undefined ? p.hindiLocation : (existingRow ? existingRow.hindi_location : initPooja ? initPooja.hindiLocation || '' : '');
    const city =
      p.city !== undefined ? p.city : (existingRow ? existingRow.city : initPooja ? initPooja.city || 'Ujjain' : 'Ujjain');
    const hindiCity =
      p.hindiCity !== undefined ? p.hindiCity : (existingRow ? existingRow.hindi_city : initPooja ? initPooja.hindiCity || 'उज्जैन' : 'उज्जैन');
    const price =
      p.price !== undefined && !isNaN(Number(p.price)) ? Number(p.price) : (existingRow ? Number(existingRow.price || 0) : initPooja ? Number(initPooja.price || 0) : 0);
    const originalPrice =
      p.originalPrice !== undefined && !isNaN(Number(p.originalPrice)) ? Number(p.originalPrice) : (existingRow && existingRow.original_price ? Number(existingRow.original_price) : null);
    const advanceBookingAmount =
      p.advanceBookingAmount !== undefined && !isNaN(Number(p.advanceBookingAmount)) ? Number(p.advanceBookingAmount) : (existingRow && existingRow.advance_booking_amount ? Number(existingRow.advance_booking_amount) : null);
    const duration =
      p.duration || (existingRow ? existingRow.duration : initPooja ? initPooja.duration || '2 Hours' : '2 Hours');
    const hindiDuration =
      p.hindiDuration || (existingRow ? existingRow.hindi_duration : initPooja ? initPooja.hindiDuration || '' : '');
    const timing =
      p.timing || (existingRow ? existingRow.timing : '');
    const hindiTiming =
      p.hindiTiming || (existingRow ? existingRow.hindi_timing : '');
    const samagriIncluded =
      p.samagriIncluded !== undefined ? (p.samagriIncluded ? 1 : 0) : (existingRow ? existingRow.samagri_included : 1);
    const prasadHomeDelivery =
      p.prasadHomeDelivery !== undefined ? (p.prasadHomeDelivery ? 1 : 0) : (existingRow ? existingRow.prasad_home_delivery : 1);
    const liveVideoAvailable =
      p.liveVideoAvailable !== undefined ? (p.liveVideoAvailable ? 1 : 0) : (existingRow ? existingRow.live_video_available : 1);
    const vipEntryPass =
      p.vipEntryPass !== undefined ? (p.vipEntryPass ? 1 : 0) : (existingRow ? existingRow.vip_entry_pass : 0);
    const panditCount =
      p.panditCount !== undefined && !isNaN(Number(p.panditCount)) ? Number(p.panditCount) : (existingRow ? existingRow.pandit_count || 1 : 1);
    const featuredImage =
      p.featuredImage || p.image || p.ogImage || (existingRow ? existingRow.image : initPooja ? initPooja.featuredImage || '/assets/images/pooja_rudrabhishek_1786196070818.jpg' : '/assets/images/pooja_rudrabhishek_1786196070818.jpg');
    const gallery =
      p.gallery || p.galleryImages || (existingRow && existingRow.gallery_images_json ? JSON.parse(existingRow.gallery_images_json) : initPooja ? initPooja.gallery || [] : []);
    const whatWeOffer =
      p.whatWeOffer || (existingRow && existingRow.what_we_offer_json ? JSON.parse(existingRow.what_we_offer_json) : initPooja ? initPooja.whatWeOffer || [] : []);
    const benefits =
      p.benefits || (existingRow && existingRow.benefits_json ? JSON.parse(existingRow.benefits_json) : initPooja ? initPooja.benefits || [] : []);
    const hindiBenefits =
      p.hindiBenefits || (existingRow && existingRow.hindi_benefits_json ? JSON.parse(existingRow.hindi_benefits_json) : initPooja ? initPooja.hindiBenefits || [] : []);
    const whoCanConsider =
      p.whoCanConsider || p.whoIsItFor || (existingRow && existingRow.who_can_consider_json ? JSON.parse(existingRow.who_can_consider_json) : initPooja ? initPooja.whoCanConsider || [] : []);
    const procedureSteps =
      p.procedureSteps || p.preparation || (existingRow && existingRow.procedure_steps_json ? JSON.parse(existingRow.procedure_steps_json) : []);
    const hindiProcedureSteps =
      p.hindiProcedureSteps || p.hindiPreparation || (existingRow && existingRow.hindi_procedure_steps_json ? JSON.parse(existingRow.hindi_procedure_steps_json) : []);
    const faqs =
      p.faqs || p.aeoQuestions || (existingRow && existingRow.faqs_json ? JSON.parse(existingRow.faqs_json) : initPooja ? initPooja.faqs || [] : []);
    const internalLinks =
      p.internalLinks || (existingRow && existingRow.internal_links_json ? JSON.parse(existingRow.internal_links_json) : initPooja ? initPooja.internalLinks || [] : []);
    const imageSeo =
      p.imageSeo || (existingRow && existingRow.image_seo_json ? JSON.parse(existingRow.image_seo_json) : initPooja ? initPooja.imageSeo || {} : {});
    const schemaTypes =
      p.schemaTypes || (existingRow && existingRow.schema_types_json ? JSON.parse(existingRow.schema_types_json) : []);
    const qualityScore =
      p.qualityScore && !isNaN(Number(p.qualityScore)) ? Number(p.qualityScore) : (existingRow ? existingRow.quality_score || 95 : 95);
    const idealFor =
      p.idealFor || (existingRow ? existingRow.ideal_for : '');
    const hindiIdealFor =
      p.hindiIdealFor || (existingRow ? existingRow.hindi_ideal_for : '');
    const auspiciousDays =
      p.auspiciousDays || (existingRow ? existingRow.auspicious_days : '');
    const hindiAuspiciousDays =
      p.hindiAuspiciousDays || (existingRow ? existingRow.hindi_auspicious_days : '');
    const mantra =
      p.mantra || (existingRow ? existingRow.mantra : '');
    const hindiMantra =
      p.hindiMantra || (existingRow ? existingRow.hindi_mantra : '');
    const isFeatured =
      p.isFeatured !== undefined ? (p.isFeatured ? 1 : 0) : (existingRow ? existingRow.is_popular || 0 : 0);
    const isPublished =
      p.isPublished !== undefined ? (p.isPublished ? 1 : 0) : (existingRow ? existingRow.is_published : 1);
    const sortOrder =
      p.sortOrder !== undefined && !isNaN(Number(p.sortOrder)) ? Number(p.sortOrder) : (existingRow ? existingRow.sort_order || 0 : 0);

    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO poojas (
            id, name, hindi_name, slug, category_id, category_name, hindi_category_name,
            page_type, primary_keyword, secondary_keywords_json, search_intent, seo_title, meta_description, url_slug, h1, quick_answer,
            short_description, hindi_short_description, description, hindi_description,
            temple_name, hindi_temple_name, location, hindi_location, city, hindi_city,
            price, original_price, advance_booking_amount, duration, hindi_duration,
            timing, hindi_timing, samagri_included, prasad_home_delivery, live_video_available,
            vip_entry_pass, pandit_count, image, gallery_images_json, what_we_offer_json, benefits_json,
            hindi_benefits_json, who_can_consider_json, procedure_steps_json, hindi_procedure_steps_json,
            faqs_json, internal_links_json, image_seo_json, schema_types_json, quality_score, ideal_for, hindi_ideal_for, auspicious_days, hindi_auspicious_days,
            mantra, hindi_mantra, is_popular, is_published, meta_title, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            name = VALUES(name),
            hindi_name = VALUES(hindi_name),
            slug = VALUES(slug),
            category_id = VALUES(category_id),
            category_name = VALUES(category_name),
            hindi_category_name = VALUES(hindi_category_name),
            page_type = VALUES(page_type),
            primary_keyword = VALUES(primary_keyword),
            secondary_keywords_json = VALUES(secondary_keywords_json),
            search_intent = VALUES(search_intent),
            seo_title = VALUES(seo_title),
            meta_description = VALUES(meta_description),
            url_slug = VALUES(url_slug),
            h1 = VALUES(h1),
            quick_answer = VALUES(quick_answer),
            short_description = VALUES(short_description),
            hindi_short_description = VALUES(hindi_short_description),
            description = VALUES(description),
            hindi_description = VALUES(hindi_description),
            temple_name = VALUES(temple_name),
            hindi_temple_name = VALUES(hindi_temple_name),
            location = VALUES(location),
            hindi_location = VALUES(hindi_location),
            city = VALUES(city),
            hindi_city = VALUES(hindi_city),
            price = VALUES(price),
            original_price = VALUES(original_price),
            advance_booking_amount = VALUES(advance_booking_amount),
            duration = VALUES(duration),
            hindi_duration = VALUES(hindi_duration),
            timing = VALUES(timing),
            hindi_timing = VALUES(hindi_timing),
            samagri_included = VALUES(samagri_included),
            prasad_home_delivery = VALUES(prasad_home_delivery),
            live_video_available = VALUES(live_video_available),
            vip_entry_pass = VALUES(vip_entry_pass),
            pandit_count = VALUES(pandit_count),
            image = VALUES(image),
            gallery_images_json = VALUES(gallery_images_json),
            what_we_offer_json = VALUES(what_we_offer_json),
            benefits_json = VALUES(benefits_json),
            hindi_benefits_json = VALUES(hindi_benefits_json),
            who_can_consider_json = VALUES(who_can_consider_json),
            procedure_steps_json = VALUES(procedure_steps_json),
            hindi_procedure_steps_json = VALUES(hindi_procedure_steps_json),
            faqs_json = VALUES(faqs_json),
            internal_links_json = VALUES(internal_links_json),
            image_seo_json = VALUES(image_seo_json),
            schema_types_json = VALUES(schema_types_json),
            quality_score = VALUES(quality_score),
            ideal_for = VALUES(ideal_for),
            hindi_ideal_for = VALUES(hindi_ideal_for),
            auspicious_days = VALUES(auspicious_days),
            hindi_auspicious_days = VALUES(hindi_auspicious_days),
            mantra = VALUES(mantra),
            hindi_mantra = VALUES(hindi_mantra),
            is_popular = VALUES(is_popular),
            is_published = VALUES(is_published),
            meta_title = VALUES(meta_title),
            sort_order = VALUES(sort_order)`,
          [
            cleanId,
            name,
            hindiName,
            slug,
            categoryId,
            categoryName,
            hindiCategoryName,
            pageType,
            primaryKeyword,
            JSON.stringify(secondaryKeywords),
            searchIntent,
            seoTitle,
            metaDescription,
            urlSlug,
            h1,
            quickAnswer,
            shortDescription,
            hindiShortDescription,
            description,
            hindiDescription,
            templeName,
            hindiTempleName,
            location,
            hindiLocation,
            city,
            hindiCity,
            price,
            originalPrice,
            advanceBookingAmount,
            duration,
            hindiDuration,
            timing,
            hindiTiming,
            samagriIncluded,
            prasadHomeDelivery,
            liveVideoAvailable,
            vipEntryPass,
            panditCount,
            featuredImage,
            JSON.stringify(gallery),
            JSON.stringify(whatWeOffer),
            JSON.stringify(benefits),
            JSON.stringify(hindiBenefits),
            JSON.stringify(whoCanConsider),
            JSON.stringify(procedureSteps),
            JSON.stringify(hindiProcedureSteps),
            JSON.stringify(faqs),
            JSON.stringify(internalLinks),
            JSON.stringify(imageSeo),
            JSON.stringify(schemaTypes),
            qualityScore,
            idealFor,
            hindiIdealFor,
            auspiciousDays,
            hindiAuspiciousDays,
            mantra,
            hindiMantra,
            isFeatured,
            isPublished,
            seoTitle,
            sortOrder,
          ]
        );
        return res.json({ success: true, message: 'Pooja saved to MySQL', data: { ...p, id: cleanId, name, slug, urlSlug, h1 } });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save pooja:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Pooja saved in-memory (DB not connected)', data: { ...p, id: cleanId, name, slug, urlSlug, h1 } });
  });

  app.delete('/api/poojas/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM poojas WHERE id = ?', [id]);
        return res.json({ success: true, message: `Pooja ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Pooja ${id} deleted (in-memory)` });
  });

  // 4. Tours (GET, POST, DELETE)
  function formatTourRow(t: any) {
    return {
      id: t.id,
      name: t.title || t.name,
      title: t.title,
      hindiName: t.hindi_title || t.hindiName,
      hindiTitle: t.hindi_title,
      slug: t.slug,
      duration: t.duration,
      hindiDuration: t.hindi_duration,
      price: Number(t.price),
      originalPrice: t.original_price ? Number(t.original_price) : null,
      badge: t.badge,
      hindiBadge: t.hindi_badge,
      image: t.image,
      featuredImage: t.image,
      gallery: t.gallery_images_json ? JSON.parse(t.gallery_images_json) : [],
      galleryImages: t.gallery_images_json ? JSON.parse(t.gallery_images_json) : [],
      startingPoint: t.pickup_location,
      pickupLocation: t.pickup_location,
      hindiStartingPoint: t.hindi_pickup_location,
      hindiPickupLocation: t.hindi_pickup_location,
      endingPoint: t.drop_location,
      dropLocation: t.drop_location,
      hindiEndingPoint: t.hindi_drop_location,
      hindiDropLocation: t.hindi_drop_location,
      vehicleOptions: t.vehicle_options_json ? JSON.parse(t.vehicle_options_json) : [],
      description: t.overview,
      overview: t.overview,
      shortDescription: t.overview ? t.overview.substring(0, 150) + '...' : '',
      hindiDescription: t.hindi_overview,
      hindiOverview: t.hindi_overview,
      itinerary: t.itinerary_json ? JSON.parse(t.itinerary_json) : [],
      keyHighlights: t.key_highlights_json ? JSON.parse(t.key_highlights_json) : [],
      hindiKeyHighlights: t.hindi_key_highlights_json ? JSON.parse(t.hindi_key_highlights_json) : [],
      included: t.inclusions_json ? JSON.parse(t.inclusions_json) : [],
      hindiIncluded: t.hindi_inclusions_json ? JSON.parse(t.hindi_inclusions_json) : [],
      excluded: t.exclusions_json ? JSON.parse(t.exclusions_json) : [],
      hindiExcluded: t.hindi_exclusions_json ? JSON.parse(t.hindi_exclusions_json) : [],
      faqs: t.faqs_json ? JSON.parse(t.faqs_json) : [],
      isFeatured: Boolean(t.is_popular),
      isPublished: Boolean(t.is_published),
      metaTitle: t.meta_title,
      seoTitle: t.meta_title,
      metaDescription: t.meta_description,
      quickAnswer: t.quick_answer,
      whyChoose: t.why_choose_json ? JSON.parse(t.why_choose_json) : [],
      whatWeOffer: t.what_we_offer_json ? JSON.parse(t.what_we_offer_json) : [],
      howToReach: t.how_to_reach,
      travelTips: t.travel_tips_json ? JSON.parse(t.travel_tips_json) : [],
      category: t.category,
      focusKeyword: t.focus_keyword,
      secondaryKeywords: t.secondary_keywords_json ? JSON.parse(t.secondary_keywords_json) : [],
      canonicalUrl: normalizeCanonicalUrl(t.canonical_url, `/spiritual-tours/${t.slug}`),
      ogTitle: t.og_title,
      ogDescription: t.og_description,
      ogImage: t.og_image,
      destinations: t.destinations_json ? JSON.parse(t.destinations_json) : [t.pickup_location || 'Ujjain'],
      placesCovered: t.places_covered_json ? JSON.parse(t.places_covered_json) : [],
      templesCovered: t.temples_covered_json ? JSON.parse(t.temples_covered_json) : [],
      hindiDestinations: t.hindi_destinations_json ? JSON.parse(t.hindi_destinations_json) : [],
      hindiPlacesCovered: t.hindi_places_covered_json ? JSON.parse(t.hindi_places_covered_json) : [],
      hindiTemplesCovered: t.hindi_temples_covered_json ? JSON.parse(t.hindi_temples_covered_json) : [],
      sortOrder: t.sort_order || 0,
    };
  }

  app.get('/api/tours', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll
          ? 'SELECT * FROM tours ORDER BY sort_order ASC, created_at DESC'
          : 'SELECT * FROM tours WHERE is_published = 1 ORDER BY sort_order ASC, created_at DESC';
        const rows = await query(sql);
        const formatted = rows.map(formatTourRow);
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch tours:', err);
      }
    }
    const fallbackList = isAll ? initialTours : initialTours.filter((t) => t.isPublished);
    res.json({ success: true, data: fallbackList });
  });

  app.get('/api/tours/:slug', async (req, res) => {
    const slug = req.params.slug;
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM tours WHERE slug = ?', [slug]);
        if (rows.length > 0) {
          return res.json({ success: true, data: formatTourRow(rows[0]) });
        }
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch tour detail:', err);
      }
    }
    const item = initialTours.find((t) => t.slug === slug || t.id === slug);
    if (!item) return res.status(404).json({ success: false, message: 'Tour not found' });
    res.json({ success: true, data: item });
  });

  app.post('/api/tours', async (req, res) => {
    const t = req.body;
    if (!t) {
      return res.status(400).json({ success: false, error: 'Missing request body' });
    }

    const cleanId = t.id && String(t.id).trim() ? String(t.id).trim() : `tour-${Date.now()}`;
    let existingRow: any = null;
    if (isDbConnected() && t.id) {
      try {
        const rows = await query<any>('SELECT * FROM tours WHERE id = ?', [cleanId]);
        if (rows.length > 0) existingRow = rows[0];
      } catch (e) { }
    }
    const initTour = initialTours.find((it) => it.id === cleanId);

    const name =
      (t.name || t.title) && String(t.name || t.title).trim() && String(t.name || t.title).trim() !== 'New Spiritual Tour'
        ? String(t.name || t.title).trim()
        : existingRow && (existingRow.title || existingRow.name) && (existingRow.title !== 'New Spiritual Tour')
          ? (existingRow.title || existingRow.name)
          : initTour
            ? (initTour.name || (initTour as any).title)
            : 'New Spiritual Tour';

    const fallbackSlug =
      name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '') || `tour-${Date.now()}`;

    const slug =
      t.slug && String(t.slug).trim() && String(t.slug).trim() !== 'new-spiritual-tour'
        ? String(t.slug).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
        : existingRow && existingRow.slug && existingRow.slug !== 'new-spiritual-tour'
          ? existingRow.slug
          : initTour
            ? initTour.slug
            : fallbackSlug;

    const hindiTitle =
      t.hindiName || t.hindiTitle || (existingRow ? existingRow.hindi_title : initTour ? initTour.hindiName : '');
    const duration =
      t.duration || (existingRow ? existingRow.duration : initTour ? initTour.duration : '2 Days / 1 Night');
    const hindiDuration =
      t.hindiDuration || (existingRow ? existingRow.hindi_duration : initTour ? initTour.hindiDuration : '');
    const price =
      t.price !== undefined && !isNaN(Number(t.price)) ? Number(t.price) : (existingRow ? Number(existingRow.price || 0) : initTour ? Number(initTour.price || 0) : 0);
    const originalPrice =
      t.originalPrice !== undefined && !isNaN(Number(t.originalPrice)) ? Number(t.originalPrice) : (existingRow && existingRow.original_price ? Number(existingRow.original_price) : null);
    const badge =
      t.badge || (existingRow ? existingRow.badge : '');
    const hindiBadge =
      t.hindiBadge || (existingRow ? existingRow.hindi_badge : '');
    const featuredImage =
      t.featuredImage || t.image || (existingRow ? existingRow.image : initTour ? initTour.featuredImage : '/assets/images/header_bg_spiritual_1786196057015.jpg');
    const gallery =
      t.gallery || t.galleryImages || (existingRow && existingRow.gallery_images_json ? JSON.parse(existingRow.gallery_images_json) : initTour ? initTour.gallery || [] : []);
    const pickupLocation =
      t.pickupLocation || t.startingPoint || (existingRow ? existingRow.pickup_location : initTour ? initTour.startingPoint : 'Ujjain');
    const hindiPickupLocation =
      t.hindiPickupLocation || t.hindiStartingPoint || (existingRow ? existingRow.hindi_pickup_location : initTour ? initTour.hindiStartingPoint : '');
    const dropLocation =
      t.dropLocation || t.endingPoint || (existingRow ? existingRow.drop_location : initTour ? initTour.endingPoint : 'Ujjain');
    const hindiDropLocation =
      t.hindiDropLocation || t.hindiEndingPoint || (existingRow ? existingRow.hindi_drop_location : initTour ? initTour.hindiEndingPoint : '');
    const vehicleOptions =
      t.vehicleOptions || (existingRow && existingRow.vehicle_options_json ? JSON.parse(existingRow.vehicle_options_json) : []);
    const description =
      t.description !== undefined ? t.description : t.overview !== undefined ? t.overview : (existingRow ? existingRow.overview : initTour ? initTour.description : '');
    const hindiDescription =
      t.hindiDescription !== undefined ? t.hindiDescription : t.hindiOverview !== undefined ? t.hindiOverview : (existingRow ? existingRow.hindi_overview : initTour ? initTour.hindiDescription : '');
    const itinerary =
      t.itinerary || (existingRow && existingRow.itinerary_json ? JSON.parse(existingRow.itinerary_json) : initTour ? initTour.itinerary || [] : []);
    const keyHighlights =
      t.keyHighlights || (existingRow && existingRow.key_highlights_json ? JSON.parse(existingRow.key_highlights_json) : []);
    const hindiKeyHighlights =
      t.hindiKeyHighlights || (existingRow && existingRow.hindi_key_highlights_json ? JSON.parse(existingRow.hindi_key_highlights_json) : []);
    const inclusions =
      t.included || t.inclusions || (existingRow && existingRow.inclusions_json ? JSON.parse(existingRow.inclusions_json) : initTour ? initTour.included || [] : []);
    const hindiInclusions =
      t.hindiIncluded || t.hindiInclusions || (existingRow && existingRow.hindi_inclusions_json ? JSON.parse(existingRow.hindi_inclusions_json) : initTour ? initTour.hindiIncluded || [] : []);
    const exclusions =
      t.excluded || t.exclusions || (existingRow && existingRow.exclusions_json ? JSON.parse(existingRow.exclusions_json) : initTour ? initTour.excluded || [] : []);
    const hindiExclusions =
      t.hindiExcluded || t.hindiExclusions || (existingRow && existingRow.hindi_exclusions_json ? JSON.parse(existingRow.hindi_exclusions_json) : initTour ? initTour.hindiExcluded || [] : []);
    const faqs =
      t.faqs || (existingRow && existingRow.faqs_json ? JSON.parse(existingRow.faqs_json) : initTour ? initTour.faqs || [] : []);
    const isFeatured =
      t.isFeatured !== undefined ? (t.isFeatured ? 1 : 0) : (existingRow ? existingRow.is_popular : 0);
    const isPublished =
      t.isPublished !== undefined ? (t.isPublished ? 1 : 0) : (existingRow ? existingRow.is_published : 1);
    const metaTitle =
      t.seoTitle || t.metaTitle || (existingRow ? existingRow.meta_title : initTour ? initTour.seoTitle : '');
    const metaDescription =
      t.metaDescription || (existingRow ? existingRow.meta_description : initTour ? initTour.metaDescription : '');
    const quickAnswer =
      t.quickAnswer || (existingRow ? existingRow.quick_answer : initTour ? initTour.quickAnswer : '');
    const whyChoose =
      t.whyChoose || (existingRow && existingRow.why_choose_json ? JSON.parse(existingRow.why_choose_json) : initTour ? initTour.whyChoose || [] : []);
    const whatWeOffer =
      t.whatWeOffer || (existingRow && existingRow.what_we_offer_json ? JSON.parse(existingRow.what_we_offer_json) : initTour ? initTour.whatWeOffer || [] : []);
    const howToReach =
      t.howToReach || (existingRow ? existingRow.how_to_reach : initTour ? initTour.howToReach : '');
    const travelTips =
      t.travelTips || (existingRow && existingRow.travel_tips_json ? JSON.parse(existingRow.travel_tips_json) : initTour ? initTour.travelTips || [] : []);
    const category =
      t.category || (existingRow ? existingRow.category : initTour ? initTour.category : '');
    const focusKeyword =
      t.focusKeyword || (existingRow ? existingRow.focus_keyword : initTour ? initTour.focusKeyword : '');
    const secondaryKeywords =
      t.secondaryKeywords || (existingRow && existingRow.secondary_keywords_json ? JSON.parse(existingRow.secondary_keywords_json) : initTour ? initTour.secondaryKeywords || [] : []);
    const canonicalUrl =
      t.canonicalUrl || (existingRow ? existingRow.canonical_url : '');
    const ogTitle =
      t.ogTitle || (existingRow ? existingRow.og_title : '');
    const ogDescription =
      t.ogDescription || (existingRow ? existingRow.og_description : '');
    const ogImage =
      t.ogImage || (existingRow ? existingRow.og_image : '');
    const destinations =
      t.destinations || (existingRow && existingRow.destinations_json ? JSON.parse(existingRow.destinations_json) : initTour ? initTour.destinations || [] : []);
    const placesCovered =
      t.placesCovered || (existingRow && existingRow.places_covered_json ? JSON.parse(existingRow.places_covered_json) : initTour ? initTour.placesCovered || [] : []);
    const templesCovered =
      t.templesCovered || (existingRow && existingRow.temples_covered_json ? JSON.parse(existingRow.temples_covered_json) : initTour ? initTour.templesCovered || [] : []);
    const hindiDestinations =
      t.hindiDestinations || (existingRow && existingRow.hindi_destinations_json ? JSON.parse(existingRow.hindi_destinations_json) : initTour ? initTour.hindiDestinations || [] : []);
    const hindiPlacesCovered =
      t.hindiPlacesCovered || (existingRow && existingRow.hindi_places_covered_json ? JSON.parse(existingRow.hindi_places_covered_json) : initTour ? initTour.hindiPlacesCovered || [] : []);
    const hindiTemplesCovered =
      t.hindiTemplesCovered || (existingRow && existingRow.hindi_temples_covered_json ? JSON.parse(existingRow.hindi_temples_covered_json) : initTour ? initTour.hindiTemplesCovered || [] : []);
    const sortOrder =
      t.sortOrder !== undefined && !isNaN(Number(t.sortOrder)) ? Number(t.sortOrder) : (existingRow ? existingRow.sort_order || 0 : 0);

    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO tours (
            id, title, hindi_title, slug, duration, hindi_duration, price, original_price,
            badge, hindi_badge, image, gallery_images_json, pickup_location, hindi_pickup_location,
            drop_location, hindi_drop_location, vehicle_options_json, overview, hindi_overview,
            itinerary_json, key_highlights_json, hindi_key_highlights_json, inclusions_json,
            hindi_inclusions_json, exclusions_json, hindi_exclusions_json, faqs_json,
            is_popular, is_published, meta_title, meta_description,
            quick_answer, why_choose_json, what_we_offer_json, how_to_reach, travel_tips_json,
            category, focus_keyword, secondary_keywords_json, canonical_url,
            og_title, og_description, og_image,
            destinations_json, places_covered_json, temples_covered_json,
            hindi_destinations_json, hindi_places_covered_json, hindi_temples_covered_json, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            hindi_title = VALUES(hindi_title),
            slug = VALUES(slug),
            duration = VALUES(duration),
            hindi_duration = VALUES(hindi_duration),
            price = VALUES(price),
            original_price = VALUES(original_price),
            badge = VALUES(badge),
            hindi_badge = VALUES(hindi_badge),
            image = VALUES(image),
            gallery_images_json = VALUES(gallery_images_json),
            pickup_location = VALUES(pickup_location),
            hindi_pickup_location = VALUES(hindi_pickup_location),
            drop_location = VALUES(drop_location),
            hindi_drop_location = VALUES(hindi_drop_location),
            vehicle_options_json = VALUES(vehicle_options_json),
            overview = VALUES(overview),
            hindi_overview = VALUES(hindi_overview),
            itinerary_json = VALUES(itinerary_json),
            key_highlights_json = VALUES(key_highlights_json),
            hindi_key_highlights_json = VALUES(hindi_key_highlights_json),
            inclusions_json = VALUES(inclusions_json),
            hindi_inclusions_json = VALUES(hindi_inclusions_json),
            exclusions_json = VALUES(exclusions_json),
            hindi_exclusions_json = VALUES(hindi_exclusions_json),
            faqs_json = VALUES(faqs_json),
            is_popular = VALUES(is_popular),
            is_published = VALUES(is_published),
            meta_title = VALUES(meta_title),
            meta_description = VALUES(meta_description),
            quick_answer = VALUES(quick_answer),
            why_choose_json = VALUES(why_choose_json),
            what_we_offer_json = VALUES(what_we_offer_json),
            how_to_reach = VALUES(how_to_reach),
            travel_tips_json = VALUES(travel_tips_json),
            category = VALUES(category),
            focus_keyword = VALUES(focus_keyword),
            secondary_keywords_json = VALUES(secondary_keywords_json),
            canonical_url = VALUES(canonical_url),
            og_title = VALUES(og_title),
            og_description = VALUES(og_description),
            og_image = VALUES(og_image),
            destinations_json = VALUES(destinations_json),
            places_covered_json = VALUES(places_covered_json),
            temples_covered_json = VALUES(temples_covered_json),
            hindi_destinations_json = VALUES(hindi_destinations_json),
            hindi_places_covered_json = VALUES(hindi_places_covered_json),
            hindi_temples_covered_json = VALUES(hindi_temples_covered_json),
            sort_order = VALUES(sort_order)`,
          [
            cleanId,
            name,
            hindiTitle,
            slug,
            duration,
            hindiDuration,
            price,
            originalPrice,
            badge,
            hindiBadge,
            featuredImage,
            JSON.stringify(gallery),
            pickupLocation,
            hindiPickupLocation,
            dropLocation,
            hindiDropLocation,
            JSON.stringify(vehicleOptions),
            description,
            hindiDescription,
            JSON.stringify(itinerary),
            JSON.stringify(keyHighlights),
            JSON.stringify(hindiKeyHighlights),
            JSON.stringify(inclusions),
            JSON.stringify(hindiInclusions),
            JSON.stringify(exclusions),
            JSON.stringify(hindiExclusions),
            JSON.stringify(faqs),
            isFeatured,
            isPublished,
            metaTitle,
            metaDescription,
            quickAnswer,
            JSON.stringify(whyChoose),
            JSON.stringify(whatWeOffer),
            howToReach,
            JSON.stringify(travelTips),
            category,
            focusKeyword,
            JSON.stringify(secondaryKeywords),
            canonicalUrl,
            ogTitle,
            ogDescription,
            ogImage,
            JSON.stringify(destinations),
            JSON.stringify(placesCovered),
            JSON.stringify(templesCovered),
            JSON.stringify(hindiDestinations),
            JSON.stringify(hindiPlacesCovered),
            JSON.stringify(hindiTemplesCovered),
            sortOrder,
          ]
        );
        return res.json({ success: true, message: 'Tour saved to MySQL', data: { ...t, id: cleanId, name, title: name, slug } });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save tour:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Tour saved in-memory (DB not connected)', data: { ...t, id: cleanId, name, title: name, slug } });
  });

  app.delete('/api/tours/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM tours WHERE id = ?', [id]);
        return res.json({ success: true, message: `Tour ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Tour ${id} deleted (in-memory)` });
  });

  // 5. Destinations (GET, POST, DELETE)
  app.get('/api/destinations', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll
          ? 'SELECT * FROM destinations ORDER BY created_at DESC'
          : 'SELECT * FROM destinations WHERE is_published = 1 ORDER BY created_at DESC';
        const rows = await query(sql);
        const formatted = rows.map((d) => ({
          id: d.id,
          name: d.title || d.name,
          title: d.title,
          hindiName: d.hindi_title || d.hindiName,
          hindiTitle: d.hindi_title,
          slug: d.slug,
          city: d.city,
          hindiCity: d.hindi_city,
          state: d.state,
          image: d.image,
          heroImage: d.image,
          gallery: d.gallery_images_json ? JSON.parse(d.gallery_images_json) : [],
          galleryImages: d.gallery_images_json ? JSON.parse(d.gallery_images_json) : [],
          distanceFromCenter: d.distance_from_center,
          hindiDistanceFromCenter: d.hindi_distance_from_center,
          timings: d.timings,
          hindiTimings: d.hindi_timings,
          bestTimeToVisit: d.best_time_to_visit,
          hindiBestTimeToVisit: d.hindi_best_time_to_visit,
          description: d.description,
          shortDescription: d.description ? d.description.substring(0, 150) + '...' : '',
          hindiDescription: d.hindi_description,
          spiritualSignificance: d.spiritual_significance,
          hindiSpiritualSignificance: d.hindi_spiritual_significance,
          placesToVisit: d.key_attractions_json ? JSON.parse(d.key_attractions_json) : [],
          temples: d.nearby_temples_json ? JSON.parse(d.nearby_temples_json) : [],
          keyAttractions: d.key_attractions_json ? JSON.parse(d.key_attractions_json) : [],
          hindiKeyAttractions: d.hindi_key_attractions_json ? JSON.parse(d.hindi_key_attractions_json) : [],
          howToReach: d.how_to_reach_json ? JSON.parse(d.how_to_reach_json) : {},
          nearbyTemples: d.nearby_temples_json ? JSON.parse(d.nearby_temples_json) : [],
          mapCoordinates: d.map_coordinates_json ? JSON.parse(d.map_coordinates_json) : {},
          isFeatured: true,
          isPublished: Boolean(d.is_published),
          metaTitle: d.meta_title,
          seoTitle: d.meta_title,
          metaDescription: d.meta_description,
        }));
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch destinations:', err);
      }
    }
    const fallbackList = isAll ? initialDestinations : initialDestinations.filter((d) => d.isPublished);
    res.json({ success: true, data: fallbackList });
  });

  app.post('/api/destinations', async (req, res) => {
    const d = req.body;
    if (!d.id || !d.slug) {
      return res.status(400).json({ success: false, error: 'Missing required fields (id, slug)' });
    }
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO destinations (
            id, title, hindi_title, slug, city, hindi_city, state, image, gallery_images_json,
            distance_from_center, hindi_distance_from_center, timings, hindi_timings,
            best_time_to_visit, hindi_best_time_to_visit, description, hindi_description,
            spiritual_significance, hindi_spiritual_significance, key_attractions_json,
            hindi_key_attractions_json, how_to_reach_json, nearby_temples_json, map_coordinates_json,
            is_published, meta_title, meta_description
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            hindi_title = VALUES(hindi_title),
            slug = VALUES(slug),
            city = VALUES(city),
            hindi_city = VALUES(hindi_city),
            state = VALUES(state),
            image = VALUES(image),
            gallery_images_json = VALUES(gallery_images_json),
            distance_from_center = VALUES(distance_from_center),
            hindi_distance_from_center = VALUES(hindi_distance_from_center),
            timings = VALUES(timings),
            hindi_timings = VALUES(hindi_timings),
            best_time_to_visit = VALUES(best_time_to_visit),
            hindi_best_time_to_visit = VALUES(hindi_best_time_to_visit),
            description = VALUES(description),
            hindi_description = VALUES(hindi_description),
            spiritual_significance = VALUES(spiritual_significance),
            hindi_spiritual_significance = VALUES(hindi_spiritual_significance),
            key_attractions_json = VALUES(key_attractions_json),
            hindi_key_attractions_json = VALUES(hindi_key_attractions_json),
            how_to_reach_json = VALUES(how_to_reach_json),
            nearby_temples_json = VALUES(nearby_temples_json),
            map_coordinates_json = VALUES(map_coordinates_json),
            is_published = VALUES(is_published),
            meta_title = VALUES(meta_title),
            meta_description = VALUES(meta_description)`,
          [
            d.id,
            d.name || d.title || '',
            d.hindiName || d.hindiTitle || '',
            d.slug,
            d.city || '',
            d.hindiCity || '',
            d.state || '',
            d.image || d.heroImage || '',
            JSON.stringify(d.gallery || d.galleryImages || []),
            d.distanceFromCenter || '',
            d.hindiDistanceFromCenter || '',
            d.timings || '',
            d.hindiTimings || '',
            d.bestTimeToVisit || '',
            d.hindiBestTimeToVisit || '',
            d.description || '',
            d.hindiDescription || '',
            d.spiritualSignificance || '',
            d.hindiSpiritualSignificance || '',
            JSON.stringify(d.placesToVisit || d.keyAttractions || []),
            JSON.stringify(d.hindiPlacesToVisit || d.hindiKeyAttractions || []),
            JSON.stringify(d.howToReach || {}),
            JSON.stringify(d.temples || d.nearbyTemples || []),
            JSON.stringify(d.mapCoordinates || {}),
            d.isPublished !== false ? 1 : 0,
            d.seoTitle || d.metaTitle || '',
            d.metaDescription || '',
          ]
        );
        return res.json({ success: true, message: 'Destination saved to MySQL', data: d });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save destination:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Destination saved in-memory (DB not connected)', data: d });
  });

  app.delete('/api/destinations/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM destinations WHERE id = ?', [id]);
        return res.json({ success: true, message: `Destination ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Destination ${id} deleted (in-memory)` });
  });

  // 6. Blogs (GET, POST, DELETE)
  app.get('/api/blogs', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll
          ? 'SELECT * FROM blog_posts ORDER BY created_at DESC'
          : 'SELECT * FROM blog_posts WHERE is_published = 1 ORDER BY created_at DESC';
        const rows = await query(sql);
        const formatted = rows.map((b) => ({
          id: b.id,
          title: b.title,
          hindiTitle: b.hindi_title,
          slug: b.slug,
          author: b.author,
          date: b.date,
          category: b.category,
          hindiCategory: b.hindi_category,
          image: b.image,
          featuredImage: b.image,
          featuredImageAlt: b.title,
          excerpt: b.excerpt,
          hindiExcerpt: b.hindi_excerpt,
          content: b.content,
          hindiContent: b.hindi_content,
          readTime: b.read_time,
          hindiReadTime: b.hindi_read_time,
          tags: b.tags_json ? JSON.parse(b.tags_json) : [],
          isFeatured: false,
          isPublished: Boolean(b.is_published),
          publishedAt: b.created_at ? new Date(b.created_at).toISOString() : undefined,
          metaTitle: b.meta_title,
          metaDescription: b.meta_description,
        }));
        const seedSource = isAll ? initialBlogPosts : initialBlogPosts.filter((b) => b.isPublished);
        const missingFromDb = seedSource.filter(
          (ib) => !formatted.some((f: any) => f.id === ib.id || f.slug === ib.slug)
        );
        const combined = [...missingFromDb, ...formatted].sort(
          (a: any, b: any) =>
            new Date(b.publishedAt || b.createdAt || 0).getTime() -
            new Date(a.publishedAt || a.createdAt || 0).getTime()
        );
        return res.json({ success: true, data: combined });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch blogs:', err);
      }
    }
    const fallbackList = (isAll ? initialBlogPosts : initialBlogPosts.filter((b) => b.isPublished)).sort(
      (a, b) => new Date(b.publishedAt || b.createdAt || 0).getTime() - new Date(a.publishedAt || a.createdAt || 0).getTime()
    );
    res.json({ success: true, data: fallbackList });
  });

  app.post('/api/blogs', async (req, res) => {
    const b = req.body;
    if (!b.id || !b.slug || !b.title) {
      return res.status(400).json({ success: false, error: 'Missing required fields (id, slug, title)' });
    }
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO blog_posts (
            id, title, hindi_title, slug, author, date, category, hindi_category,
            image, excerpt, hindi_excerpt, content, hindi_content, read_time, hindi_read_time,
            tags_json, is_published, meta_title, meta_description
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            hindi_title = VALUES(hindi_title),
            slug = VALUES(slug),
            author = VALUES(author),
            date = VALUES(date),
            category = VALUES(category),
            hindi_category = VALUES(hindi_category),
            image = VALUES(image),
            excerpt = VALUES(excerpt),
            hindi_excerpt = VALUES(hindi_excerpt),
            content = VALUES(content),
            hindi_content = VALUES(hindi_content),
            read_time = VALUES(read_time),
            hindi_read_time = VALUES(hindi_read_time),
            tags_json = VALUES(tags_json),
            is_published = VALUES(is_published),
            meta_title = VALUES(meta_title),
            meta_description = VALUES(meta_description)`,
          [
            b.id,
            b.title,
            b.hindiTitle || '',
            b.slug,
            b.author || 'Vaidik Acharya',
            b.date || new Date().toISOString().split('T')[0],
            b.category || 'Guides',
            b.hindiCategory || '',
            b.featuredImage || b.image || '',
            b.excerpt || '',
            b.hindiExcerpt || '',
            b.content || '',
            b.hindiContent || '',
            b.readTime || b.readingTime || '5 min',
            b.hindiReadTime || b.hindiReadingTime || '',
            JSON.stringify(b.tags || []),
            b.isPublished !== false ? 1 : 0,
            b.seoTitle || b.metaTitle || '',
            b.metaDescription || '',
          ]
        );
        return res.json({ success: true, message: 'Blog saved to MySQL', data: b });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save blog:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Blog saved in-memory (DB not connected)', data: b });
  });

  app.delete('/api/blogs/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM blog_posts WHERE id = ?', [id]);
        return res.json({ success: true, message: `Blog ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Blog ${id} deleted (in-memory)` });
  });

  // 7. FAQs (GET, POST, DELETE)
  app.get('/api/faqs', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll ? 'SELECT * FROM faqs' : 'SELECT * FROM faqs WHERE is_published = 1';
        const rows = await query(sql);
        const formatted = rows.map((f) => ({
          id: f.id,
          question: f.question,
          hindiQuestion: f.hindi_question,
          answer: f.answer,
          hindiAnswer: f.hindi_answer,
          category: f.category,
          hindiCategory: f.hindi_category,
          isPublished: Boolean(f.is_published),
        }));
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch faqs:', err);
      }
    }
    const fallbackList = isAll ? initialFAQs : initialFAQs.filter((f) => f.isPublished);
    res.json({ success: true, data: fallbackList });
  });

  app.post('/api/faqs', async (req, res) => {
    const f = req.body;
    if (!f.id || !f.question || !f.answer) {
      return res.status(400).json({ success: false, error: 'Missing required fields (id, question, answer)' });
    }
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO faqs (id, question, hindi_question, answer, hindi_answer, category, hindi_category, is_published)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           question = VALUES(question),
           hindi_question = VALUES(hindi_question),
           answer = VALUES(answer),
           hindi_answer = VALUES(hindi_answer),
           category = VALUES(category),
           hindi_category = VALUES(hindi_category),
           is_published = VALUES(is_published)`,
          [
            f.id,
            f.question,
            f.hindiQuestion || '',
            f.answer,
            f.hindiAnswer || '',
            f.category || 'General',
            f.hindiCategory || '',
            f.isPublished !== false ? 1 : 0,
          ]
        );
        return res.json({ success: true, message: 'FAQ saved to MySQL', data: f });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save FAQ:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'FAQ saved in-memory (DB not connected)', data: f });
  });

  app.delete('/api/faqs/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM faqs WHERE id = ?', [id]);
        return res.json({ success: true, message: `FAQ ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `FAQ ${id} deleted (in-memory)` });
  });

  // 7.5. Gallery (GET, POST, DELETE)
  app.get('/api/gallery', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll
          ? 'SELECT * FROM gallery_items ORDER BY sort_order ASC, created_at DESC'
          : 'SELECT * FROM gallery_items WHERE is_published = 1 ORDER BY sort_order ASC, created_at DESC';
        const rows = await query(sql);
        const formatted = rows.map((g: any) => ({
          id: g.id,
          title: g.title,
          description: g.description || '',
          image: g.image,
          altText: g.alt_text || g.title,
          category: g.category || 'Pooja',
          location: g.location || '',
          sortOrder: g.sort_order || 0,
          isPublished: Boolean(g.is_published),
          createdAt: g.created_at ? new Date(g.created_at).toISOString() : new Date().toISOString(),
        }));
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch gallery items:', err);
      }
    }
    const fallbackList = isAll ? initialGalleryItems : initialGalleryItems.filter((g) => g.isPublished);
    res.json({ success: true, data: fallbackList });
  });

  app.post('/api/gallery', async (req, res) => {
    const g = req.body;
    if (!g.id || !g.title || !g.image) {
      return res.status(400).json({ success: false, error: 'Missing required fields (id, title, image)' });
    }
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO gallery_items (id, title, description, image, alt_text, category, location, sort_order, is_published)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           description = VALUES(description),
           image = VALUES(image),
           alt_text = VALUES(alt_text),
           category = VALUES(category),
           location = VALUES(location),
           sort_order = VALUES(sort_order),
           is_published = VALUES(is_published)`,
          [
            g.id,
            g.title,
            g.description || '',
            g.image,
            g.altText || g.title || '',
            g.category || 'Pooja',
            g.location || '',
            g.sortOrder || 0,
            g.isPublished !== false ? 1 : 0,
          ]
        );
        return res.json({ success: true, message: 'Gallery item saved to MySQL', data: g });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save gallery item:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Gallery item saved in-memory (DB not connected)', data: g });
  });

  app.delete('/api/gallery/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM gallery_items WHERE id = ?', [id]);
        return res.json({ success: true, message: `Gallery item ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Gallery item ${id} deleted (in-memory)` });
  });

  // 7.5b. Dedicated Darshan Items (GET, POST, PUT, DELETE)
  app.get('/api/darshan', async (req, res) => {
    const isAll = req.query.all === 'true' || req.query.all === '1' || req.query.admin === 'true';
    if (isDbConnected()) {
      try {
        const sql = isAll
          ? 'SELECT * FROM darshan_items ORDER BY sort_order ASC, created_at ASC'
          : 'SELECT * FROM darshan_items WHERE is_published = 1 ORDER BY sort_order ASC, created_at ASC';
        const rows = await query(sql);
        const formatted = rows.map((d: any) => ({
          id: d.id,
          title: d.title,
          hindiTitle: d.hindi_title || undefined,
          subtitle: d.subtitle || undefined,
          image: d.image,
          altText: d.alt_text || d.title,
          location: d.location || 'Ujjain',
          templeTiming: d.temple_timing || undefined,
          sortOrder: Number(d.sort_order) || 0,
          isPublished: Boolean(d.is_published),
          createdAt: d.created_at ? new Date(d.created_at).toISOString() : new Date().toISOString(),
          updatedAt: d.updated_at ? new Date(d.updated_at).toISOString() : undefined,
        }));
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch darshan items:', err);
      }
    }
    const fallbackList = isAll ? initialDarshanItems : initialDarshanItems.filter((d) => d.isPublished);
    res.json({ success: true, data: fallbackList });
  });

  app.post('/api/darshan', async (req, res) => {
    const d = req.body;
    if (!d.id || !d.title || !d.image) {
      return res.status(400).json({ success: false, error: 'Missing required fields (id, title, image)' });
    }
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO darshan_items (id, title, hindi_title, subtitle, image, alt_text, location, temple_timing, sort_order, is_published)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           hindi_title = VALUES(hindi_title),
           subtitle = VALUES(subtitle),
           image = VALUES(image),
           alt_text = VALUES(alt_text),
           location = VALUES(location),
           temple_timing = VALUES(temple_timing),
           sort_order = VALUES(sort_order),
           is_published = VALUES(is_published)`,
          [
            d.id,
            d.title,
            d.hindiTitle || '',
            d.subtitle || '',
            d.image,
            d.altText || d.title,
            d.location || 'Ujjain',
            d.templeTiming || '',
            d.sortOrder !== undefined ? d.sortOrder : 0,
            d.isPublished !== false ? 1 : 0,
          ]
        );
        return res.json({ success: true, message: 'Darshan item saved to MySQL', data: d });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save darshan item:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Darshan item saved in-memory (DB not connected)', data: d });
  });

  app.put('/api/darshan/:id', async (req, res) => {
    const { id } = req.params;
    const d = req.body;
    if (isDbConnected()) {
      try {
        await execute(
          `UPDATE darshan_items SET 
            title = COALESCE(?, title),
            hindi_title = COALESCE(?, hindi_title),
            subtitle = COALESCE(?, subtitle),
            image = COALESCE(?, image),
            alt_text = COALESCE(?, alt_text),
            location = COALESCE(?, location),
            temple_timing = COALESCE(?, temple_timing),
            sort_order = COALESCE(?, sort_order),
            is_published = COALESCE(?, is_published)
           WHERE id = ?`,
          [
            d.title || null,
            d.hindiTitle || null,
            d.subtitle || null,
            d.image || null,
            d.altText || null,
            d.location || null,
            d.templeTiming || null,
            d.sortOrder !== undefined ? d.sortOrder : null,
            d.isPublished !== undefined ? (d.isPublished ? 1 : 0) : null,
            id,
          ]
        );
        return res.json({ success: true, message: `Darshan item ${id} updated in MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Darshan item ${id} updated (in-memory)` });
  });

  app.delete('/api/darshan/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM darshan_items WHERE id = ?', [id]);
        return res.json({ success: true, message: `Darshan item ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Darshan item ${id} deleted (in-memory)` });
  });

  // 7.6. Testimonials (GET, POST, HELPFUL, DELETE)
  app.get('/api/testimonials', async (req, res) => {
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM testimonials ORDER BY created_at DESC');
        const formatted = rows.map((t: any) => ({
          id: t.id,
          name: t.name,
          hindiName: t.hindi_name || undefined,
          location: t.location || 'India',
          hindiLocation: t.hindi_location || undefined,
          rating: Number(t.rating) || 5,
          testimonial: t.testimonial,
          hindiTestimonial: t.hindi_testimonial || undefined,
          photo: t.photo || undefined,
          service: t.service || undefined,
          hindiService: t.hindi_service || undefined,
          tour: t.tour || undefined,
          category: t.category || 'Pooja',
          date: t.date || undefined,
          verified: Boolean(t.verified),
          helpfulCount: Number(t.helpful_count) || 0,
          reviewImage: t.review_image || undefined,
          isFeatured: Boolean(t.is_featured),
          isPublished: Boolean(t.is_published),
          createdAt: t.created_at ? new Date(t.created_at).toISOString() : new Date().toISOString(),
        }));
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch testimonials:', err);
      }
    }
    res.json({ success: true, data: initialTestimonials });
  });

  app.post('/api/testimonials', async (req, res) => {
    const t = req.body;
    if (!t.id || !t.name || !t.testimonial) {
      return res.status(400).json({ success: false, error: 'Missing required fields (id, name, testimonial)' });
    }
    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO testimonials (
            id, name, hindi_name, location, hindi_location, rating, testimonial, hindi_testimonial,
            photo, service, hindi_service, tour, category, date, verified, helpful_count, review_image,
            is_featured, is_published
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            name = VALUES(name),
            hindi_name = VALUES(hindi_name),
            location = VALUES(location),
            hindi_location = VALUES(hindi_location),
            rating = VALUES(rating),
            testimonial = VALUES(testimonial),
            hindi_testimonial = VALUES(hindi_testimonial),
            photo = VALUES(photo),
            service = VALUES(service),
            hindi_service = VALUES(hindi_service),
            tour = VALUES(tour),
            category = VALUES(category),
            date = VALUES(date),
            verified = VALUES(verified),
            helpful_count = VALUES(helpful_count),
            review_image = VALUES(review_image),
            is_featured = VALUES(is_featured),
            is_published = VALUES(is_published)`,
          [
            t.id,
            t.name,
            t.hindiName || '',
            t.location || '',
            t.hindiLocation || '',
            t.rating || 5,
            t.testimonial,
            t.hindiTestimonial || '',
            t.photo || '',
            t.service || '',
            t.hindiService || '',
            t.tour || '',
            t.category || 'Pooja',
            t.date || '',
            t.verified !== false ? 1 : 0,
            t.helpfulCount || 0,
            t.reviewImage || '',
            t.isFeatured !== false ? 1 : 0,
            t.isPublished !== false ? 1 : 0,
          ]
        );
        return res.json({ success: true, message: 'Testimonial saved to MySQL', data: t });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save testimonial:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Testimonial saved in-memory (DB not connected)', data: t });
  });

  app.post('/api/testimonials/:id/helpful', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('UPDATE testimonials SET helpful_count = helpful_count + 1 WHERE id = ?', [id]);
        return res.json({ success: true, message: 'Helpful count incremented' });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: 'Helpful count incremented (in-memory)' });
  });

  app.delete('/api/testimonials/:id', async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM testimonials WHERE id = ?', [id]);
        return res.json({ success: true, message: `Testimonial ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    res.json({ success: true, message: `Testimonial ${id} deleted (in-memory)` });
  });

  // 7.7. Astrology Consultations (GET, POST, PUT, DELETE)
  const serverAstrologyConsultations: any[] = [];

  app.get('/api/astrology-consultations', requireAdminAuth, async (req, res) => {
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM astrology_consultations ORDER BY created_at DESC');
        const formatted = rows.map((r: any) => {
          let followUpHistory = [];
          if (r.follow_up_json) {
            try {
              followUpHistory = typeof r.follow_up_json === 'string' ? JSON.parse(r.follow_up_json) : r.follow_up_json;
            } catch (e) { }
          }
          return {
            id: r.id,
            fullName: r.full_name,
            age: r.age,
            mobile: r.mobile,
            dob: r.dob,
            birthTime: r.birth_time,
            birthPlace: r.birth_place,
            concern: r.concern,
            preferredCallbackTime: r.preferred_callback_time || 'Anytime',
            status: r.status || 'New',
            notes: r.notes || '',
            followUpHistory,
            createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
          };
        });
        return res.json({ success: true, data: formatted });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch astrology consultations:', err);
      }
    }
    res.json({ success: true, data: serverAstrologyConsultations });
  });

  app.post('/api/astrology-consultations', async (req, res) => {
    const item = req.body;
    if (!item.fullName || !item.mobile || !item.concern) {
      return res.status(400).json({ success: false, error: 'Missing required consultation details (fullName, mobile, concern)' });
    }
    const id = item.id || `astro-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const fullItem = {
      id,
      fullName: item.fullName,
      age: item.age || '',
      mobile: item.mobile,
      dob: item.dob || '',
      birthTime: item.birthTime || '',
      birthPlace: item.birthPlace || '',
      concern: item.concern,
      preferredCallbackTime: item.preferredCallbackTime || 'Anytime',
      status: item.status || 'New',
      notes: item.notes || '',
      followUpHistory: item.followUpHistory || [],
      createdAt: item.createdAt || new Date().toISOString(),
    };

    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO astrology_consultations (
            id, full_name, age, mobile, dob, birth_time, birth_place, concern, preferred_callback_time, status, notes, follow_up_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            full_name = VALUES(full_name),
            age = VALUES(age),
            mobile = VALUES(mobile),
            dob = VALUES(dob),
            birth_time = VALUES(birth_time),
            birth_place = VALUES(birth_place),
            concern = VALUES(concern),
            preferred_callback_time = VALUES(preferred_callback_time),
            status = VALUES(status),
            notes = VALUES(notes),
            follow_up_json = VALUES(follow_up_json)`,
          [
            fullItem.id,
            fullItem.fullName,
            String(fullItem.age),
            fullItem.mobile,
            fullItem.dob,
            fullItem.birthTime,
            fullItem.birthPlace,
            fullItem.concern,
            fullItem.preferredCallbackTime,
            fullItem.status,
            fullItem.notes,
            JSON.stringify(fullItem.followUpHistory),
          ]
        );
        return res.json({ success: true, message: 'Astrology consultation request saved to MySQL', data: fullItem });
      } catch (err: any) {
        console.error('[DB ERROR] Failed to save astrology consultation:', err);
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    serverAstrologyConsultations.unshift(fullItem);
    res.json({ success: true, message: 'Astrology consultation saved in-memory (DB not connected)', data: fullItem });
  });

  app.put('/api/astrology-consultations/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const { status, notes, followUpHistory } = req.body;
    if (isDbConnected()) {
      try {
        await execute(
          `UPDATE astrology_consultations 
           SET status = COALESCE(?, status), 
               notes = COALESCE(?, notes), 
               follow_up_json = COALESCE(?, follow_up_json) 
           WHERE id = ?`,
          [
            status || null,
            notes !== undefined ? notes : null,
            followUpHistory ? JSON.stringify(followUpHistory) : null,
            id,
          ]
        );
        return res.json({ success: true, message: `Astrology consultation ${id} updated` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    const match = serverAstrologyConsultations.find((c) => c.id === id);
    if (match) {
      if (status) match.status = status;
      if (notes !== undefined) match.notes = notes;
      if (followUpHistory) match.followUpHistory = followUpHistory;
    }
    res.json({ success: true, message: `Astrology consultation ${id} updated (in-memory)` });
  });

  app.delete('/api/astrology-consultations/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM astrology_consultations WHERE id = ?', [id]);
        return res.json({ success: true, message: `Astrology consultation ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    const idx = serverAstrologyConsultations.findIndex((c) => c.id === id);
    if (idx !== -1) serverAstrologyConsultations.splice(idx, 1);
    res.json({ success: true, message: `Astrology consultation ${id} deleted (in-memory)` });
  });

  // 8. Leads (GET, POST, PUT, DELETE)
  app.get('/api/leads', requireAdminAuth, async (req, res) => {
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM leads ORDER BY created_at DESC');
        return res.json({ success: true, data: rows });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch leads:', err);
      }
    }
    res.json({ success: true, data: serverLeads });
  });

  app.post('/api/leads', async (req, res) => {
    const leadId = req.body.id || `lead-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const leadData = {
      id: leadId,
      name: req.body.name || 'Anonymous',
      phone: req.body.phone || '',
      email: req.body.email || '',
      serviceType: req.body.serviceType || 'Pooja',
      serviceName: req.body.serviceName || '',
      preferredDate: req.body.preferredDate || '',
      guestCount: String(req.body.guestCount || req.body.numberOfPeople || '1'),
      message: req.body.message || '',
      status: req.body.status || 'New',
      createdAt,
    };

    if (isDbConnected()) {
      try {
        await execute(
          `INSERT INTO leads (id, name, phone, email, service_type, service_name, preferred_date, guest_count, message, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             phone = VALUES(phone),
             email = VALUES(email),
             service_type = VALUES(service_type),
             service_name = VALUES(service_name),
             preferred_date = VALUES(preferred_date),
             guest_count = VALUES(guest_count),
             message = VALUES(message),
             status = VALUES(status)`,
          [
            leadData.id,
            leadData.name,
            leadData.phone,
            leadData.email,
            leadData.serviceType,
            leadData.serviceName,
            leadData.preferredDate,
            leadData.guestCount,
            leadData.message,
            leadData.status,
          ]
        );
        console.log('[LEAD STORED IN MYSQL]', leadData.name, leadData.phone, leadData.serviceType);
        return res.status(201).json({ success: true, message: 'Enquiry received & stored in database', data: leadData });
      } catch (err) {
        console.error('[DB ERROR] Failed to save lead:', err);
      }
    }

    serverLeads.unshift(leadData);
    console.log('[LEAD RECEIVED IN-MEMORY]', leadData.name, leadData.phone, leadData.serviceType);
    res.status(201).json({ success: true, message: 'Enquiry received successfully', data: leadData });
  });

  app.put('/api/leads/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const { status, notes } = req.body;
    if (isDbConnected()) {
      try {
        await execute('UPDATE leads SET status = ?, notes = ? WHERE id = ?', [status || 'New', notes || '', id]);
        return res.json({ success: true, message: 'Lead updated in MySQL' });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    const idx = serverLeads.findIndex((l) => l.id === id);
    if (idx !== -1) {
      if (status) serverLeads[idx].status = status;
      if (notes !== undefined) serverLeads[idx].notes = notes;
    }
    res.json({ success: true, message: 'Lead updated (in-memory)' });
  });

  app.delete('/api/leads/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM leads WHERE id = ?', [id]);
        return res.json({ success: true, message: `Lead ${id} deleted from MySQL` });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err?.message || String(err) });
      }
    }
    const idx = serverLeads.findIndex((l) => l.id === id);
    if (idx !== -1) serverLeads.splice(idx, 1);
    res.json({ success: true, message: `Lead ${id} deleted (in-memory)` });
  });

  // 9. Admin & Staff User Management (MySQL Backend)
  app.get('/api/admin/users', requireAdminAuth, async (req, res) => {
    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM admin_users ORDER BY created_at DESC');
        const staffList = rows.map((u: any) => {
          let permissions = {};
          try {
            permissions = typeof u.permissions_json === 'string' ? JSON.parse(u.permissions_json) : (u.permissions_json || {});
          } catch { }
          return {
            id: u.id,
            name: u.name,
            email: u.email || '',
            phone: u.phone || '',
            role: u.role || 'Editor',
            passcode: u.passcode || 'pass123',
            status: u.is_active ? 'Active' : 'Inactive',
            lastLogin: u.last_login || 'Never',
            permissions,
          };
        });
        return res.json({ success: true, data: staffList });
      } catch (err) {
        console.error('[DB ERROR] Failed to fetch admin users:', err);
      }
    }
    res.json({ success: false, message: 'Database not connected', data: [] });
  });

  app.post('/api/admin/users', requireAdminAuth, async (req, res) => {
    const { name, email, phone, role, passcode, status, permissions } = req.body;
    const userId = req.body.id || `staff-${Date.now()}`;
    const passwordHash = await bcrypt.hash(passcode || 'pass123', 10);
    const isActive = status === 'Active' ? 1 : 0;

    if (isDbConnected()) {
      try {
        const existingUsers = await query<any>('SELECT id, username FROM admin_users');
        const matchById = existingUsers.find((u: any) => u.id === userId);
        let finalUsername = matchById
          ? matchById.username
          : (email ? email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') : `user_${Math.floor(1000 + Math.random() * 9000)}`);

        let counter = 1;
        const base = finalUsername;
        while (existingUsers.some((u: any) => u.username === finalUsername && u.id !== userId)) {
          finalUsername = `${base}_${counter++}`;
        }

        await execute(
          `INSERT INTO admin_users (id, username, password_hash, passcode, name, email, phone, role, is_active, permissions_json, last_login)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           name = VALUES(name), email = VALUES(email), phone = VALUES(phone), role = VALUES(role),
           passcode = VALUES(passcode), password_hash = VALUES(password_hash), is_active = VALUES(is_active), permissions_json = VALUES(permissions_json)`,
          [
            userId,
            finalUsername,
            passwordHash,
            passcode || 'pass123',
            name,
            email,
            phone || '',
            role || 'Editor',
            isActive,
            JSON.stringify(permissions || {}),
            'Never'
          ]
        );
        return res.json({
          success: true,
          message: 'Admin staff user saved successfully',
          data: { id: userId, name, email, phone, role, passcode, status, permissions }
        });
      } catch (err) {
        console.error('[DB ERROR] Failed to save staff user:', err);
        return res.status(500).json({ success: false, message: 'Failed to save staff user to database' });
      }
    }
    res.json({ success: false, message: 'Database not connected' });
  });

  app.put('/api/admin/users/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const { name, email, phone, role, passcode, status, permissions, lastLogin } = req.body;
    const passwordHash = passcode ? await bcrypt.hash(passcode, 10) : undefined;
    const isActive = status === 'Active' ? 1 : 0;

    if (isDbConnected()) {
      try {
        let sql = `UPDATE admin_users SET name = ?, email = ?, phone = ?, role = ?, is_active = ?, permissions_json = ?`;
        let params: any[] = [name, email, phone || '', role, isActive, JSON.stringify(permissions || {})];

        if (passcode) {
          sql += `, passcode = ?, password_hash = ?`;
          params.push(passcode, passwordHash);
        }
        if (lastLogin) {
          sql += `, last_login = ?`;
          params.push(lastLogin);
        }
        sql += ` WHERE id = ?`;
        params.push(id);

        await execute(sql, params);
        return res.json({ success: true, message: 'Staff user updated successfully' });
      } catch (err) {
        console.error('[DB ERROR] Failed to update staff user:', err);
        return res.status(500).json({ success: false, message: 'Failed to update staff user in database' });
      }
    }
    res.json({ success: false, message: 'Database not connected' });
  });

  app.delete('/api/admin/users/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    if (isDbConnected()) {
      try {
        await execute('DELETE FROM admin_users WHERE id = ?', [id]);
        return res.json({ success: true, message: 'Staff user deleted successfully' });
      } catch (err) {
        console.error('[DB ERROR] Failed to delete staff user:', err);
        return res.status(500).json({ success: false, message: 'Failed to delete staff user' });
      }
    }
    res.json({ success: false, message: 'Database not connected' });
  });

  // 10. Admin Authentication Endpoint (Passcode & Username/Password)
  app.post('/api/admin/login', async (req, res) => {
    const { username, password, passcode, email } = req.body;
    const identifier = (email || username || '').toString().trim().toLowerCase();
    const inputPass = (passcode || password || '').toString().trim();

    if (!inputPass && !identifier) {
      return res.status(400).json({ success: false, message: 'Email/Username and Passcode are required.' });
    }

    if (isDbConnected()) {
      try {
        const rows = await query('SELECT * FROM admin_users WHERE is_active = 1');
        const found = rows.find((u: any) => {
          const emailMatch = u.email && u.email.toLowerCase() === identifier;
          const userMatch = u.username && u.username.toLowerCase() === identifier;
          const idMatch = identifier ? (emailMatch || userMatch) : true;

          let passMatch = false;
          if (u.passcode && u.passcode === inputPass) {
            passMatch = true;
          } else if (u.password_hash) {
            try {
              passMatch = bcrypt.compareSync(inputPass, u.password_hash);
            } catch { }
          }

          return idMatch && passMatch;
        });

        if (found) {
          const nowFormatted = new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
          await execute('UPDATE admin_users SET last_login = ? WHERE id = ?', [nowFormatted, found.id]);

          const token = createAdminSessionToken({
            userId: found.id,
            role: found.role || 'Admin',
            email: found.email || '',
          });

          let permissions = {};
          try {
            permissions = typeof found.permissions_json === 'string' ? JSON.parse(found.permissions_json) : (found.permissions_json || {});
          } catch { }

          return res.json({
            success: true,
            message: 'Authentication successful via MySQL',
            token,
            user: {
              id: found.id,
              name: found.name,
              email: found.email,
              phone: found.phone,
              role: found.role,
              passcode: found.passcode,
              status: found.is_active ? 'Active' : 'Inactive',
              lastLogin: nowFormatted,
              permissions,
            },
          });
        }
      } catch (err) {
        console.error('[DB ERROR] Failed admin login query:', err);
      }
    }

    // Canonical Fallback Authentication (Manager & Admin)
    const isManagerPass = inputPass === 'manager123';
    const isManagerUser = identifier === 'manager' || identifier === 'manager@aasthaseyraasta.com' || identifier === 'manager@aasthaseva.com';
    if (isManagerPass && (isManagerUser || !identifier)) {
      const token = createAdminSessionToken({
        userId: 'staff-manager-1',
        role: 'Manager',
        email: 'manager@aasthaseyraasta.com',
      });
      return res.json({
        success: true,
        message: 'Authentication successful as Operations Manager',
        token,
        user: {
          id: 'staff-manager-1',
          name: 'Operations Manager',
          email: 'manager@aasthaseyraasta.com',
          phone: '+91 98260 11111',
          role: 'Manager',
          passcode: 'manager123',
          status: 'Active',
          lastLogin: new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }),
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
          },
        },
      });
    }

    const isAdminPass = inputPass === 'pass@123' || inputPass === 'AasthaAdmin#2026' || inputPass === 'mahakal';
    const isAdminUser = identifier === 'manalisuryawanshi23' || identifier === 'admin' || identifier === 'manalisuryawanshi23@gmail.com';
    if (isAdminPass && (isAdminUser || !identifier)) {
      const token = createAdminSessionToken({
        userId: 'staff-admin-1',
        role: 'Admin',
        email: 'manalisuryawanshi23@gmail.com',
      });
      return res.json({
        success: true,
        message: 'Authentication successful as Administrator',
        token,
        user: {
          id: 'staff-admin-1',
          name: 'Manali Suryawanshi',
          email: 'manalisuryawanshi23@gmail.com',
          phone: '',
          role: 'Admin',
          passcode: 'pass@123',
          status: 'Active',
          lastLogin: new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }),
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
          },
        },
      });
    }

    // No matching database record found
    res.status(401).json({ success: false, message: 'Invalid email or password' });
  });

  // Verify active admin session token
  app.get('/api/admin/verify', requireAdminAuth, (req: any, res) => {
    return res.json({ success: true, message: 'Session valid', user: req.adminUser });
  });

  // 60-Second Cached MySQL Catalog Helper for SSR & Sitemap parity
  interface LiveCatalog {
    poojas: typeof initialPoojas;
    tours: typeof initialTours;
    destinations: typeof initialDestinations;
    blogs: typeof initialBlogPosts;
    faqs: typeof initialFAQs;
    testimonials: typeof initialTestimonials;
  }

  let liveCatalogCache: { data: LiveCatalog; lastFetched: number } = {
    data: {
      poojas: initialPoojas.filter((p) => p.isPublished),
      tours: initialTours.filter((t) => t.isPublished),
      destinations: initialDestinations.filter((d) => d.isPublished),
      blogs: initialBlogPosts.filter((b) => b.isPublished),
      faqs: initialFAQs.filter((f) => f.isPublished),
      testimonials: initialTestimonials.filter((t) => t.isPublished !== false),
    },
    lastFetched: 0,
  };
  const CATALOG_CACHE_TTL_MS = 60_000;

  async function getLiveCatalog(): Promise<LiveCatalog> {
    const now = Date.now();
    if (now - liveCatalogCache.lastFetched < CATALOG_CACHE_TTL_MS) {
      return liveCatalogCache.data;
    }

    const baseCatalog: LiveCatalog = {
      poojas: initialPoojas.filter((p) => p.isPublished),
      tours: initialTours.filter((t) => t.isPublished),
      destinations: initialDestinations.filter((d) => d.isPublished),
      blogs: initialBlogPosts.filter((b) => b.isPublished),
      faqs: initialFAQs.filter((f) => f.isPublished),
      testimonials: initialTestimonials.filter((t) => t.isPublished !== false),
    };

    if (!isDbConnected()) {
      liveCatalogCache = { data: baseCatalog, lastFetched: now };
      return baseCatalog;
    }

    try {
      const [pRows, tRows, dRows, bRows, fRows, revRows] = await Promise.all([
        query<any>('SELECT * FROM poojas WHERE is_published = 1 ORDER BY sort_order ASC, created_at DESC').catch(() => []),
        query<any>('SELECT * FROM tours WHERE is_published = 1 ORDER BY sort_order ASC, created_at DESC').catch(() => []),
        query<any>('SELECT * FROM destinations WHERE is_published = 1 ORDER BY created_at DESC').catch(() => []),
        query<any>('SELECT * FROM blog_posts WHERE is_published = 1 ORDER BY created_at DESC').catch(() => []),
        query<any>('SELECT * FROM faqs WHERE is_published = 1').catch(() => []),
        query<any>('SELECT * FROM testimonials WHERE is_published = 1 ORDER BY created_at DESC').catch(() => []),
      ]);

      const mergeWithSeeds = <T extends { id?: string; slug?: string }>(dbItems: T[], seeds: T[]): T[] => {
        if (!dbItems || dbItems.length === 0) return seeds;
        const missingSeeds = seeds.filter(
          (s) => !dbItems.some((d) => (s.id && d.id === s.id) || (s.slug && d.slug === s.slug))
        );
        return [...dbItems, ...missingSeeds];
      };

      const formattedPoojas = Array.isArray(pRows) && pRows.length > 0 ? pRows.map(formatPoojaRow) : [];
      const formattedTours = Array.isArray(tRows) && tRows.length > 0 ? tRows.map(formatTourRow) : [];
      const formattedDests = Array.isArray(dRows) && dRows.length > 0
        ? dRows.map((d: any) => ({
          id: d.id,
          name: d.title || d.name,
          hindiName: d.hindi_title || d.hindiName,
          slug: d.slug,
          shortDescription: d.description ? String(d.description).substring(0, 160) : '',
          hindiShortDescription: d.hindi_description ? String(d.hindi_description).substring(0, 160) : '',
          description: d.description || '',
          hindiDescription: d.hindi_description || '',
          heroImage: d.image || '/assets/images/header_bg_spiritual_1786196057015.jpg',
          placesToVisit: d.key_attractions_json ? JSON.parse(d.key_attractions_json) : [],
          hindiPlacesToVisit: d.hindi_key_attractions_json ? JSON.parse(d.hindi_key_attractions_json) : [],
          temples: d.nearby_temples_json ? JSON.parse(d.nearby_temples_json) : [],
          travelInformation: d.distance_from_center || '',
          hindiTravelInformation: d.hindi_distance_from_center || '',
          isFeatured: true,
          isPublished: Boolean(d.is_published),
          seoTitle: d.meta_title,
          metaDescription: d.meta_description,
          createdAt: d.created_at ? new Date(d.created_at).toISOString() : '2026-08-01T10:00:00Z',
          updatedAt: d.updated_at ? new Date(d.updated_at).toISOString() : '2026-08-01T10:00:00Z',
        }))
        : [];
      const formattedBlogs = Array.isArray(bRows) && bRows.length > 0
        ? bRows.map((b: any) => ({
          id: b.id,
          title: b.title,
          hindiTitle: b.hindi_title,
          slug: b.slug,
          author: b.author || 'Team Aastha Sey Raasta Seva',
          category: b.category || 'Pooja Guides',
          hindiCategory: b.hindi_category,
          featuredImage: b.image,
          featuredImageAlt: b.title,
          excerpt: b.excerpt || '',
          hindiExcerpt: b.hindi_excerpt,
          content: b.content || '',
          hindiContent: b.hindi_content,
          tags: b.tags_json ? JSON.parse(b.tags_json) : [],
          isFeatured: false,
          isPublished: Boolean(b.is_published),
          publishedAt: b.created_at ? new Date(b.created_at).toISOString() : undefined,
          updatedAt: b.updated_at ? new Date(b.updated_at).toISOString() : undefined,
          seoTitle: b.meta_title,
          metaDescription: b.meta_description,
        }))
        : [];
      const formattedFaqs = Array.isArray(fRows) && fRows.length > 0
        ? fRows.map((f: any) => ({
          id: f.id,
          question: f.question,
          hindiQuestion: f.hindi_question,
          answer: f.answer,
          hindiAnswer: f.hindi_answer,
          category: f.category,
          isPublished: Boolean(f.is_published),
        }))
        : [];
      const formattedTestimonials = Array.isArray(revRows) && revRows.length > 0
        ? revRows.map((r: any) => ({
          id: r.id,
          name: r.name || r.devotee_name || 'Devotee',
          location: r.location || r.city || 'India',
          city: r.city || r.location || 'India',
          serviceName: r.service_name || 'Ujjain Pooja',
          rating: Number(r.rating || 5),
          testimonial: r.testimonial || r.comment || r.review || '',
          comment: r.comment || r.testimonial || r.review || '',
          isFeatured: Boolean(r.is_featured),
          isPublished: Boolean(r.is_published),
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
        }))
        : [];

      const merged: LiveCatalog = {
        poojas: mergeWithSeeds(formattedPoojas as any[], baseCatalog.poojas) as typeof initialPoojas,
        tours: mergeWithSeeds(formattedTours as any[], baseCatalog.tours) as typeof initialTours,
        destinations: mergeWithSeeds(formattedDests as any[], baseCatalog.destinations) as typeof initialDestinations,
        blogs: mergeWithSeeds(formattedBlogs as any[], baseCatalog.blogs) as typeof initialBlogPosts,
        faqs: formattedFaqs.length > 0 ? (formattedFaqs as typeof initialFAQs) : baseCatalog.faqs,
        testimonials: formattedTestimonials.length > 0 ? (formattedTestimonials as unknown as typeof initialTestimonials) : baseCatalog.testimonials,
      };
      liveCatalogCache = { data: merged, lastFetched: now };
      return merged;
    } catch (err) {
      console.warn('[SSR CATALOG SYNC] Using static seed fallback:', err);
      liveCatalogCache = { data: baseCatalog, lastFetched: now };
      return baseCatalog;
    }
  }

  // Dynamic XML Sitemap for SEO (Synced with cached MySQL DB)
  app.get('/sitemap.xml', async (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.get('host') || 'aasthasaysrasta.com';
    const dynamicBase = host.includes('localhost') ? `${protocol}://${host}` : 'https://aasthasaysrasta.com';
    const catalog = await getLiveCatalog();
    const xml = generateSitemapXml(dynamicBase, {
      poojas: catalog.poojas,
      tours: catalog.tours,
      destinations: catalog.destinations,
      blogs: catalog.blogs,
    });
    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  // Dynamic Robots.txt (Explicit Search & AI Retrieval Crawlers)
  app.get('/robots.txt', (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.get('host') || 'aasthasaysrasta.com';
    const baseUrl = host.includes('localhost') ? `${protocol}://${host}` : 'https://aasthasaysrasta.com';
    const content = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /dashboard
Disallow: /api/
Disallow: /saved-items

User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Perplexity-User
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: Claude-User
Allow: /

Sitemap: ${baseUrl}/sitemap.xml
`;
    res.header('Content-Type', 'text/plain; charset=utf-8');
    res.send(content);
  });

  // Google Search Console HTML Verification File Handler
  app.get('/google:code.html', (req, res) => {
    const filename = `google${req.params.code}.html`;
    const publicPath = path.join(process.cwd(), 'public', filename);
    const distPath = path.join(process.cwd(), 'dist', filename);
    if (fs.existsSync(publicPath)) {
      return res.sendFile(publicPath);
    }
    if (fs.existsSync(distPath)) {
      return res.sendFile(distPath);
    }
    // Dynamic fallback so verification succeeds immediately
    res.header('Content-Type', 'text/html');
    res.send(`google-site-verification: ${filename}`);
  });

  // ==========================================
  // SERVER-SIDE HTML META TAG, KEYWORDS, SCHEMA & SEMANTIC FALLBACK INJECTION
  // ==========================================
  function escapeHtml(str: string): string {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function dedupeKeywords(list: Array<string | undefined | null>): string {
    const seen = new Set<string>();
    return list
      .filter((k): k is string => Boolean(k && k.trim()))
      .filter((k) => {
        const low = k.trim().toLowerCase();
        if (seen.has(low)) return false;
        seen.add(low);
        return true;
      })
      .join(', ');
  }

  function buildServerGraph(extraSchemas: any[]): string {
    const orgSchema = buildLocalBusinessSchema(initialSiteSettings);
    const siteSchema = buildWebSiteSchema();
    const allSchemas = [orgSchema, siteSchema, ...extraSchemas.filter(Boolean)];
    const cleanGraphItems: any[] = [];
    const seenKeys = new Set<string>();

    for (const schema of allSchemas) {
      if (!schema || typeof schema !== 'object') continue;
      const schemaId = (schema as any)['@id'] || (schema as any)['@type'];
      if (schemaId && seenKeys.has(schemaId)) continue;
      if (schemaId) seenKeys.add(schemaId);
      const { '@context': _ctx, ...cleanItem } = schema as any;
      cleanGraphItems.push(cleanItem);
    }

    return JSON.stringify({ '@context': 'https://schema.org', '@graph': cleanGraphItems });
  }

  function getRouteMetadata(reqPath: string, catalog: LiveCatalog): {
    title: string;
    description: string;
    keywords?: string;
    canonicalUrl: string;
    lang: 'en' | 'hi';
    enUrl: string;
    hiUrl: string;
    ogImage?: string;
    robots?: string;
    isKnownRoute: boolean;
    jsonLdString?: string;
    ssrBodyHtml?: string;
  } {
    const rawClean = reqPath.length > 1 && reqPath.endsWith('/') ? reqPath.slice(0, -1) : reqPath;
    const isHi = rawClean === '/hi' || rawClean.startsWith('/hi/');
    const lang: 'en' | 'hi' = isHi ? 'hi' : 'en';
    const cleanPath = isHi ? (rawClean === '/hi' ? '/' : rawClean.slice(3)) : (rawClean || '/');
    const BASE = 'https://aasthasaysrasta.com';
    const lp = (p: string) => {
      if (!isHi) return p;
      const normalized = p === '' ? '/' : p;
      return CORE_HINDI_AEO_PATHS.has(normalized)
        ? normalized === '/'
          ? '/hi'
          : `/hi${normalized}`
        : normalized;
    };
    const makeBilingualUrls = (enPath: string) => {
      const normalizedEn = enPath === '' ? '/' : enPath;
      const enUrl = `${BASE}${normalizedEn}`;
      const hiUrl = `${BASE}${normalizedEn === '/' ? '/hi' : `/hi${normalizedEn}`}`;
      return {
        enUrl,
        hiUrl,
        canonicalUrl: isHi ? hiUrl : enUrl,
      };
    };

    const poojasList = catalog.poojas.length > 0 ? catalog.poojas : initialPoojas.filter((p) => p.isPublished);
    const toursList = catalog.tours.length > 0 ? catalog.tours : initialTours.filter((t) => t.isPublished);
    const destList = catalog.destinations.length > 0 ? catalog.destinations : initialDestinations.filter((d) => d.isPublished);
    const blogList = catalog.blogs.length > 0 ? catalog.blogs : initialBlogPosts.filter((b) => b.isPublished);
    const faqSource = catalog.faqs.length > 0 ? catalog.faqs : initialFAQs;
    const testimonialsList = catalog.testimonials.length > 0 ? catalog.testimonials : initialTestimonials;

    const stripMd = (s: string) => String(s || '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
    const renderMarkdownSectionsHtml = (rawText: string): string =>
      String(rawText || '')
        .split(/\n\n+/)
        .map((block) => block.trim())
        .filter((block) => block && !block.startsWith('# ') && !block.startsWith('---'))
        .map((block) => {
          if (block.startsWith('### ')) {
            return `<h3>${escapeHtml(block.replace(/^###\s+/, ''))}</h3>`;
          }
          if (block.startsWith('## ')) {
            return `<h2>${escapeHtml(block.replace(/^##\s+/, ''))}</h2>`;
          }
          const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
          if (lines.length > 0 && lines.every((l) => l.startsWith('- '))) {
            return `<ul>${lines.map((l) => `<li>${escapeHtml(stripMd(l.slice(2)))}</li>`).join('')}</ul>`;
          }
          return `<p>${escapeHtml(stripMd(block))}</p>`;
        })
        .join('');
    const renderSsrShell = ({
      h1Html,
      summaryHtml,
      bodyHtml,
      badgeText,
      isHome = false,
      asArticle = false,
    }: {
      h1Html: string;
      summaryHtml?: string;
      bodyHtml: string;
      badgeText?: string;
      isHome?: boolean;
      asArticle?: boolean;
    }): string => {
      const topBar = `<header style="height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 24px;background:#ffffff;border-bottom:1px solid #e7e5e4;color:#292524;"><strong style="font-size:16px;font-weight:700;letter-spacing:-0.01em;color:#78350f;">Aastha Sey Raasta Seva</strong><span style="font-size:12px;color:#78716c;">Ujjain, Madhya Pradesh</span></header>`;
      const heroStyle = isHome
        ? "min-height:82vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:48px 20px;background:#0c0a09 linear-gradient(180deg,rgba(12,10,9,0.72),rgba(28,25,23,0.88)),url('/assets/images/header_bg_spiritual_1786196057015.webp') center/cover no-repeat;color:#ffffff;"
        : 'padding:44px 20px;text-align:center;background:#1c1917;color:#ffffff;';
      const h1Style = isHome
        ? "margin:14px auto 12px;max-width:840px;font-family:Georgia,'Times New Roman',serif;font-size:clamp(28px,4.5vw,52px);line-height:1.18;font-weight:700;color:#ffffff;"
        : "margin:8px auto 10px;max-width:840px;font-family:Georgia,'Times New Roman',serif;font-size:clamp(24px,3.5vw,38px);line-height:1.25;font-weight:700;color:#ffffff;";
      const badgeHtml = badgeText
        ? `<div style="display:inline-block;padding:6px 14px;border-radius:9999px;background:rgba(245,158,11,0.18);border:1px solid rgba(251,191,36,0.4);color:#fcd34d;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;">${escapeHtml(badgeText)}</div>`
        : '';
      const summaryBlock = summaryHtml
        ? `<p style="margin:0 auto;max-width:720px;font-size:15px;line-height:1.6;color:#e7e5e4;">${summaryHtml}</p>`
        : '';
      const heroBlock = `<section style="${heroStyle}"><div style="max-width:900px;margin:0 auto;">${badgeHtml}<h1 style="${h1Style}">${h1Html}</h1>${summaryBlock}</div></section>`;
      const contentWrap = `<div style="max-width:960px;margin:0 auto;padding:32px 24px;color:#292524;line-height:1.65;">${bodyHtml}</div>`;
      const inner = asArticle ? `<article>${heroBlock}${contentWrap}</article>` : `${heroBlock}${contentWrap}`;
      return `<main style="width:100%;font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;">${topBar}${inner}</main>`;
    };

    // 1. Home
    if (cleanPath === '/' || cleanPath === '') {
      const homeFaqs = faqSource.slice(0, 8).map((f: any) => ({
        question: isHi && f.hindiQuestion ? f.hindiQuestion : f.question,
        answer: isHi && f.hindiAnswer ? f.hindiAnswer : f.answer,
      }));
      const faqSchema = buildFAQSchema(homeFaqs);
      const featuredPoojasHtml = poojasList
        .filter((p) => p.isFeatured)
        .slice(0, 8)
        .map((p) => `<li><a href="${lp(`/pooja/${escapeHtml(p.slug)}`)}">${escapeHtml(isHi && p.hindiName ? p.hindiName : p.name)}</a></li>`)
        .join('');
      const featuredToursHtml = toursList
        .slice(0, 6)
        .map((t) => `<li><a href="${lp(`/spiritual-tours/${escapeHtml(t.slug)}`)}">${escapeHtml(isHi && (t as any).hindiName ? (t as any).hindiName : t.name)}</a></li>`)
        .join('');
      const destLinksHtml = destList
        .slice(0, 8)
        .map((d) => `<li><a href="${lp(`/destinations/${escapeHtml(d.slug)}`)}">${escapeHtml(isHi && d.hindiName ? d.hindiName : d.name)}</a></li>`)
        .join('');
      const homeFaqsHtml = homeFaqs
        .map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`)
        .join('');

      const urls = makeBilingualUrls('/');
      const title = isHi
        ? 'उज्जैन दर्शन, वैदिक पूजा एवं तीर्थ यात्रा | आस्था से रास्ता'
        : 'Ujjain Darshan, Pooja & Journeys | Aastha Sey Raasta Seva';
      const description = isHi
        ? 'उज्जैन में महाकालेश्वर रुद्राभिषेक, मंगलनाथ भात पूजा, कालसर्प दोष शांति, पितृ तर्पण व तीर्थ यात्रा आस्था से रास्ता सेवा (78 मणिपार्क वे, उज्जैन) के साथ बुक करें।'
        : 'Book Ujjain Darshan, Vedic Pooja, Rudrabhishek, Bhat Pooja, Kaal Sarp Dosh Shanti & Omkareshwar tours with Aastha Sey Raasta Seva. Trusted Ujjain guidance.';

      return {
        title,
        description,
        keywords: 'Ujjain Darshan, Ujjain Pooja Booking, Puja Services in Ujjain, Mahakaleshwar Rudrabhishek, Kaal Sarp Dosh Pooja Ujjain, Mangalnath Bhat Pooja, Baglamukhi Havan Nalkheda, Ujjain Spiritual Journeys, 84 Mahadev Yatra, Aastha Sey Raasta Seva',
        lang,
        ...urls,
        ogImage: `${BASE}/assets/images/header_bg_spiritual_1786196057015.jpg`,
        isKnownRoute: true,
        jsonLdString: buildServerGraph([faqSchema]),
        ssrBodyHtml: renderSsrShell({
          isHome: true,
          badgeText: isHi ? 'आस्था की पावन यात्रा प्रारंभ करें' : 'Begin Your Journey of Faith',
          h1Html: isHi
            ? 'उज्जैन पूजा, दर्शन एवं आध्यात्मिक यात्रा — आस्था से रास्ता सेवा'
            : 'Ujjain Pooja, Darshan &amp; Spiritual Journeys — Aastha Sey Raasta Seva',
          summaryHtml: escapeHtml(description),
          bodyHtml: `<section><h2>${isHi ? 'प्रमुख उज्जैन पूजा सेवाएं' : 'Popular Ujjain Pooja Services'}</h2><ul>${featuredPoojasHtml}</ul></section><section><h2>${isHi ? 'तीर्थ यात्रा एवं दर्शन पैकेज' : 'Spiritual Tours &amp; Darshan Packages'}</h2><ul>${featuredToursHtml}</ul></section><section><h2>${isHi ? 'प्रमुख मंदिर एवं तीर्थ मार्गदर्शिका' : 'Ujjain Temples &amp; Destination Guides'}</h2><ul>${destLinksHtml}</ul></section><section><h2>${isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}</h2>${homeFaqsHtml}</section><nav><a href="${lp('/pooja-services')}">${isHi ? 'पूजा सेवाएं' : 'Pooja Services'}</a> | <a href="${lp('/spiritual-tours')}">${isHi ? 'तीर्थ यात्राएं' : 'Spiritual Tours'}</a> | <a href="${lp('/destinations')}">${isHi ? 'तीर्थ स्थल' : 'Destinations'}</a> | <a href="${lp('/blog')}">${isHi ? 'आध्यात्मिक ब्लॉग' : 'Spiritual Blog'}</a> | <a href="${lp('/about-us')}">${isHi ? 'हमारे बारे में' : 'About Us'}</a> | <a href="${lp('/how-it-works')}">${isHi ? 'बुकिंग प्रक्रिया' : 'How It Works'}</a> | <a href="${lp('/testimonials')}">${isHi ? 'श्रद्धालु अनुभव' : 'Testimonials'}</a> | <a href="${lp('/gallery')}">${isHi ? 'फोटो गैलरी' : 'Gallery'}</a> | <a href="${lp('/faq')}">${isHi ? 'प्रश्नोत्तरी' : 'FAQ'}</a> | <a href="${lp('/site-map')}">${isHi ? 'साइट मैप' : 'Site Map'}</a> | <a href="${lp('/contact')}">${isHi ? 'संपर्क करें' : 'Contact'}</a> | <a href="${lp('/privacy-policy')}">${isHi ? 'गोपनीयता नीति' : 'Privacy Policy'}</a> | <a href="${lp('/terms-and-conditions')}">${isHi ? 'नियम एवं शर्तें' : 'Terms'}</a> | <a href="${lp('/disclaimer')}">${isHi ? 'अस्वीकरण' : 'Disclaimer'}</a> | <a href="${lp('/refund-cancellation-policy')}">${isHi ? 'रिफंड नीति' : 'Refund Policy'}</a></nav>`,
        }),
      };
    }

    // 2. Individual Pooja
    if (cleanPath.startsWith('/pooja/')) {
      const slug = cleanPath.replace('/pooja/', '').trim();
      const pooja = poojasList.find((p) => p.slug === slug);
      if (pooja) {
        const displayName = isHi && pooja.hindiName ? pooja.hindiName : pooja.name;
        const title = isHi
          ? formatTitleWithBrand(`${pooja.hindiName || pooja.name}`, 'आस्था से रास्ता')
          : generatePoojaTitle(pooja);
        const description = (isHi && pooja.hindiShortDescription ? pooja.hindiShortDescription : (pooja.metaDescription || pooja.shortDescription || '')).slice(0, 160);
        const poojaImg = pooja.ogImage || pooja.featuredImage;
        const img = poojaImg?.startsWith('http') ? poojaImg : `${BASE}${poojaImg || '/assets/images/header_bg_spiritual_1786196057015.jpg'}`;
        const keywords = dedupeKeywords([
          pooja.focusKeyword,
          pooja.primaryKeyword,
          ...(pooja.secondaryKeywords || []),
          pooja.name,
          pooja.templeName,
          `${pooja.city || 'Ujjain'} Pooja`,
        ]);
        const poojaSchema = buildPoojaServiceSchema(pooja as any, initialSiteSettings);
        const breadcrumbSchema = buildBreadcrumbSchema([
          { name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') },
          { name: isHi ? 'पूजा सेवाएं' : 'Pooja Services', url: lp('/pooja-services') },
          { name: displayName, url: lp(`/pooja/${pooja.slug}`) },
        ]);
        const rawFaqList =
          Array.isArray(pooja.faqs) && pooja.faqs.length > 0
            ? pooja.faqs
            : Array.isArray((pooja as any).aeoQuestions) && (pooja as any).aeoQuestions.length > 0
              ? (pooja as any).aeoQuestions
              : faqSource.slice(0, 5);
        const faqList = rawFaqList.map((f: any) => ({
          question: isHi && f.hindiQuestion ? f.hindiQuestion : f.question,
          answer: isHi && f.hindiAnswer ? f.hindiAnswer : stripMd(f.answer),
        }));
        const faqSchema = buildFAQSchema(faqList);
        const stepsList =
          isHi && (pooja as any).hindiProcedureSteps?.length
            ? (pooja as any).hindiProcedureSteps
            : getPoojaProcedureSteps(pooja as any);
        const howToSchema = buildHowToSchema({
          ...(pooja as any),
          procedureSteps: stepsList,
        });

        const ssrH1 = isHi && pooja.hindiName ? pooja.hindiName : (pooja.h1 || pooja.name);
        const ssrSummary = isHi && pooja.hindiShortDescription
          ? pooja.hindiShortDescription
          : (pooja.quickAnswer || pooja.shortDescription || description);
        const offersList = isHi && pooja.hindiWhatWeOffer?.length ? pooja.hindiWhatWeOffer : (pooja.whatWeOffer || []);
        const benefitsList = isHi && pooja.hindiBenefits?.length ? pooja.hindiBenefits : (pooja.benefits || []);
        const prepList = isHi && pooja.hindiPreparation?.length ? pooja.hindiPreparation : (pooja.preparation || []);
        const whoConsiderList = isHi && (pooja as any).hindiWhoCanConsider?.length ? (pooja as any).hindiWhoCanConsider : (pooja.whoCanConsider || []);
        const poojaDescText = isHi && (pooja as any).hindiDescription ? (pooja as any).hindiDescription : (pooja.description || '');
        const venueText = isHi && pooja.hindiTempleName ? pooja.hindiTempleName : (pooja.templeName || 'Ujjain Sacred Sanctums');
        const cityText = isHi && pooja.hindiCity ? pooja.hindiCity : (pooja.city || 'Ujjain');
        const durationText = isHi && pooja.hindiDuration ? pooja.hindiDuration : (pooja.duration || 'As per Vedic Vidhi');

        const ssrDescHtml = renderMarkdownSectionsHtml(poojaDescText);
        const ssrOffersHtml = offersList.map((o: string) => `<li>${escapeHtml(o)}</li>`).join('');
        const ssrBenefitsHtml = benefitsList.map((b: string) => `<li>${escapeHtml(b)}</li>`).join('');
        const ssrPrepHtml = prepList.map((pr: string) => `<li>${escapeHtml(pr)}</li>`).join('');
        const ssrWhoConsiderHtml = whoConsiderList.map((w: string) => `<li>${escapeHtml(w)}</li>`).join('');
        const ssrStepsHtml = stepsList.map((st: string) => `<li>${escapeHtml(st)}</li>`).join('');
        const ssrFaqHtml = faqList.map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join('');
        const contextLinks = [
          ...(pooja.internalLinks || []).map((l) => `<a href="${lp(escapeHtml(l.link))}">${escapeHtml(l.anchor)}</a>`),
          `<a href="${lp('/destinations/ujjain')}">${isHi ? 'उज्जैन तीर्थ मार्गदर्शिका' : 'Ujjain Temple Guide'}</a>`,
          `<a href="${lp('/spiritual-tours/ujjain-spiritual-tour')}">${isHi ? 'उज्जैन दर्शन यात्रा' : 'Ujjain Spiritual Tour'}</a>`,
          `<a href="${lp('/pooja-services')}">${isHi ? 'सभी पूजा सेवाएं' : 'All Pooja Services'}</a>`,
          `<a href="${lp('/how-it-works')}">${isHi ? 'बुकिंग प्रक्रिया' : 'How Booking Works'}</a>`,
        ];

        const urls = makeBilingualUrls(`/pooja/${pooja.slug}`);
        return {
          title,
          description,
          keywords,
          lang,
          ...urls,
          ogImage: img,
          isKnownRoute: true,
          jsonLdString: buildServerGraph([poojaSchema, breadcrumbSchema, faqSchema, howToSchema]),
          ssrBodyHtml: renderSsrShell({
            badgeText: isHi ? 'वैदिक पूजा सेवा' : 'Vedic Pooja Seva',
            h1Html: escapeHtml(ssrH1),
            summaryHtml: escapeHtml(ssrSummary),
            bodyHtml: `<section><h2>${isHi ? 'मुख्य विवरण तालिका' : 'Quick Ritual Summary'}</h2><table><tbody><tr><th>${isHi ? 'मंदिर / स्थान' : 'Temple / Venue'}</th><td>${escapeHtml(venueText)}, ${escapeHtml(cityText)}</td></tr><tr><th>${isHi ? 'अनुमानित समय' : 'Duration'}</th><td>${escapeHtml(durationText)}</td></tr><tr><th>${isHi ? 'सहभागिता' : 'Participation Mode'}</th><td>${isHi ? 'उज्जैन में प्रत्यक्ष एवं ऑनलाइन वीडियो संकल्प' : 'In-Person in Ujjain &amp; Live Video Sankalp'}</td></tr><tr><th>${isHi ? 'आयोजक' : 'Arranged By'}</th><td>Aastha Sey Raasta Seva (78 Manipark Way, Ujjain | +91 9111099799)</td></tr></tbody></table></section>${ssrDescHtml ? `<section>${ssrDescHtml}</section>` : ''}${ssrOffersHtml ? `<section><h2>${isHi ? 'पूजा सामग्री एवं व्यवस्था' : 'What Is Included'}</h2><ul>${ssrOffersHtml}</ul></section>` : ''}${ssrStepsHtml ? `<section><h2>${isHi ? 'वैदिक पूजा विधि चरण' : 'Step-by-Step Vedic Procedure'}</h2><ol>${ssrStepsHtml}</ol></section>` : ''}${ssrBenefitsHtml ? `<section><h2>${isHi ? 'पारंपरिक आध्यात्मिक लाभ' : 'Traditional &amp; Scriptural Benefits'}</h2><ul>${ssrBenefitsHtml}</ul></section>` : ''}${ssrWhoConsiderHtml ? `<section><h2>${isHi ? 'यह पूजा किसे करवानी चाहिए' : 'Who Should Consider This Pooja'}</h2><ul>${ssrWhoConsiderHtml}</ul></section>` : ''}${ssrPrepHtml ? `<section><h2>${isHi ? 'भक्तों हेतु तैयारी' : 'Preparation for Devotees'}</h2><ul>${ssrPrepHtml}</ul></section>` : ''}${ssrFaqHtml ? `<section><h2>${isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}</h2>${ssrFaqHtml}</section>` : ''}<nav>${Array.from(new Set(contextLinks)).join(' | ')}</nav>`,
          }),
        };
      }
    }

    // 3. Individual Spiritual Tour
    if (cleanPath.startsWith('/spiritual-tours/')) {
      const slug = cleanPath.replace('/spiritual-tours/', '').trim();
      const tour = toursList.find((t) => t.slug === slug);
      if (tour) {
        const displayName = isHi && (tour as any).hindiName ? (tour as any).hindiName : tour.name;
        const title = isHi
          ? formatTitleWithBrand(displayName, 'आस्था से रास्ता')
          : generateTourTitle(tour);
        const description = (isHi && (tour as any).hindiShortDescription
          ? (tour as any).hindiShortDescription
          : (tour.metaDescription || tour.shortDescription || '')).slice(0, 160);
        const img = tour.featuredImage?.startsWith('http') ? tour.featuredImage : `${BASE}${tour.featuredImage || '/assets/images/tour_ujjain_omkareshwar_1786196108956.jpg'}`;
        const keywords = dedupeKeywords([
          tour.focusKeyword,
          ...(tour.secondaryKeywords || []),
          tour.name,
          `${tour.startingPoint || 'Ujjain'} Spiritual Tour`,
        ]);
        const tourSchema = buildTourSchema(tour as any);
        const breadcrumbSchema = buildBreadcrumbSchema([
          { name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') },
          { name: isHi ? 'तीर्थ यात्राएं' : 'Spiritual Tours', url: lp('/spiritual-tours') },
          { name: displayName, url: lp(`/spiritual-tours/${tour.slug}`) },
        ]);
        const tourFaqs = (tour.faqs && tour.faqs.length > 0
          ? tour.faqs
          : [
            {
              question: `How long is ${tour.name}?`,
              answer: `The ${tour.name} spans ${tour.duration || 'multiple days'} starting from ${tour.startingPoint || 'Ujjain'}.`,
            },
            {
              question: `What places are covered in ${tour.name}?`,
              answer: `Key stops include ${(tour.placesCovered || tour.destinations || []).slice(0, 6).join(', ')}.`,
            },
          ]
        ).map((f: any) => ({ question: f.question, answer: stripMd(f.answer) }));
        const faqSchema = buildFAQSchema(tourFaqs);

        const itineraryHtml = (isHi && (tour as any).hindiItinerary?.length ? (tour as any).hindiItinerary : (tour.itinerary || []))
          .map((d: any) => `<li><strong>Day ${escapeHtml(String(d.dayNumber || ''))}: ${escapeHtml(d.title)}</strong> — ${escapeHtml(d.description)}</li>`)
          .join('');
        const placesHtml = (isHi && (tour as any).hindiPlacesCovered?.length ? (tour as any).hindiPlacesCovered : (tour.placesCovered || []))
          .map((p: string) => `<li>${escapeHtml(p)}</li>`)
          .join('');
        const inclHtml = (isHi && (tour as any).hindiIncluded?.length ? (tour as any).hindiIncluded : (tour.included || (tour as any).whatWeOffer || []))
          .map((i: string) => `<li>${escapeHtml(i)}</li>`)
          .join('');
        const tourDescText = isHi && (tour as any).hindiDescription
          ? (tour as any).hindiDescription
          : (tour.description || '');
        const ssrTourDescHtml = renderMarkdownSectionsHtml(tourDescText);
        const whyChooseHtml = (isHi && (tour as any).hindiWhyChoose?.length ? (tour as any).hindiWhyChoose : ((tour as any).whyChoose || []))
          .map((w: string) => `<li>${escapeHtml(w)}</li>`)
          .join('');
        const tipsHtml = (isHi && (tour as any).hindiTravelTips?.length ? (tour as any).hindiTravelTips : ((tour as any).travelTips || []))
          .map((tip: string) => `<li>${escapeHtml(tip)}</li>`)
          .join('');
        const siblingTourLinks = toursList
          .filter((t2) => t2.slug !== tour.slug && t2.category === tour.category)
          .slice(0, 3)
          .map((t2) => `<a href="${lp(`/spiritual-tours/${escapeHtml(t2.slug)}`)}">${escapeHtml(isHi && (t2 as any).hindiName ? (t2 as any).hindiName : t2.name)}</a>`);
        const tourFaqHtml = tourFaqs.map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join('');
        const summaryText = isHi && (tour as any).hindiDescription
          ? stripMd(String((tour as any).hindiDescription).split('\n\n')[0])
          : ((tour as any).quickAnswer || description);

        const urls = makeBilingualUrls(`/spiritual-tours/${tour.slug}`);
        return {
          title,
          description,
          keywords,
          lang,
          ...urls,
          ogImage: img,
          isKnownRoute: true,
          jsonLdString: buildServerGraph([tourSchema, breadcrumbSchema, faqSchema]),
          ssrBodyHtml: renderSsrShell({
            badgeText: isHi ? 'तीर्थ यात्रा पैकेज' : 'Spiritual Tour Package',
            h1Html: escapeHtml(displayName),
            summaryHtml: escapeHtml(summaryText),
            bodyHtml: `<p><strong>${isHi ? 'अवधि' : 'Duration'}:</strong> ${escapeHtml(isHi && (tour as any).hindiDuration ? (tour as any).hindiDuration : (tour.duration || ''))} | <strong>${isHi ? 'प्रस्थान' : 'Starting Point'}:</strong> ${escapeHtml(isHi && (tour as any).hindiStartingPoint ? (tour as any).hindiStartingPoint : (tour.startingPoint || 'Ujjain'))}</p>${ssrTourDescHtml ? `<section><h2>${isHi ? 'यात्रा का विस्तृत विवरण' : 'Overview &amp; Highlights'}</h2>${ssrTourDescHtml}</section>` : ''}${whyChooseHtml ? `<section><h2>${isHi ? 'इस यात्रा को क्यों चुनें' : 'Why Choose This Journey'}</h2><ul>${whyChooseHtml}</ul></section>` : ''}${placesHtml ? `<section><h2>${isHi ? 'प्रमुख दर्शनीय स्थल एवं मंदिर' : 'Temples &amp; Places Covered'}</h2><ul>${placesHtml}</ul></section>` : ''}${itineraryHtml ? `<section><h2>${isHi ? 'यात्रा कार्यक्रम' : 'Day-by-Day Itinerary'}</h2><ol>${itineraryHtml}</ol></section>` : ''}${inclHtml ? `<section><h2>${isHi ? 'पैकेज में शामिल व्यवस्था' : 'What Is Included'}</h2><ul>${inclHtml}</ul></section>` : ''}${(tour as any).howToReach ? `<section><h2>${isHi ? 'कैसे पहुँचें' : 'How to Reach'}</h2><p>${escapeHtml((tour as any).howToReach)}</p></section>` : ''}${tipsHtml ? `<section><h2>${isHi ? 'यात्रा सुझाव' : 'Important Travel Tips'}</h2><ul>${tipsHtml}</ul></section>` : ''}${tourFaqHtml ? `<section><h2>${isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}</h2>${tourFaqHtml}</section>` : ''}<nav>${[...siblingTourLinks, `<a href="${lp('/spiritual-tours')}">${isHi ? 'सभी यात्रा पैकेज' : 'All Spiritual Tours'}</a>`, `<a href="${lp('/pooja-services')}">${isHi ? 'पूजा सेवाएं' : 'Ujjain Pooja Services'}</a>`, `<a href="${lp('/destinations/ujjain')}">${isHi ? 'उज्जैन तीर्थ गाइड' : 'Ujjain Temple Guide'}</a>`, `<a href="${lp('/contact')}">${isHi ? 'संपर्क करें' : 'Contact Us'}</a>`].join(' | ')}</nav>`,
          }),
        };
      }
    }

    // 4. Individual Destination / Temple Guide
    if (cleanPath.startsWith('/destinations/')) {
      const slug = cleanPath.replace('/destinations/', '').trim();
      const dest = destList.find((d) => d.slug === slug);
      if (dest) {
        const displayName = isHi && dest.hindiName ? dest.hindiName : dest.name;
        const title = isHi
          ? formatTitleWithBrand(`${displayName} — दर्शन व यात्रा गाइड`, 'आस्था से रास्ता')
          : generateDestinationTitle(dest);
        const description = (isHi && dest.hindiShortDescription
          ? dest.hindiShortDescription
          : (dest.metaDescription || dest.shortDescription || '')).slice(0, 160);
        const img = dest.heroImage?.startsWith('http') ? dest.heroImage : `${BASE}${dest.heroImage || '/assets/images/header_bg_spiritual_1786196057015.jpg'}`;
        const keywords = dedupeKeywords([dest.focusKeyword, dest.name, `${dest.name} Temple Guide`]);
        const destSchema = buildDestinationSchema(dest as any);
        const breadcrumbSchema = buildBreadcrumbSchema([
          { name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') },
          { name: isHi ? 'तीर्थ स्थल' : 'Destinations', url: lp('/destinations') },
          { name: displayName, url: lp(`/destinations/${dest.slug}`) },
        ]);
        const destFaqs =
          DESTINATION_FAQS[dest.slug] ||
          DESTINATION_FAQS[dest.slug.replace('baglamukhi-', '')] ||
          faqSource.filter((f) => f.category === 'General' || f.category === 'Tour').slice(0, 4).map((f) => ({
            question: f.question,
            answer: f.answer,
          }));
        const faqSchema = buildFAQSchema(destFaqs);
        const placesHtml = (isHi && dest.hindiPlacesToVisit?.length ? dest.hindiPlacesToVisit : (dest.placesToVisit || []))
          .map((p: string) => `<li>${escapeHtml(p)}</li>`)
          .join('');
        const templesHtml = (dest.temples || []).map((t: string) => `<li>${escapeHtml(t)}</li>`).join('');
        const travelInfo = isHi && dest.hindiTravelInformation ? dest.hindiTravelInformation : (dest.travelInformation || '');
        const fullDesc = isHi && dest.hindiDescription ? stripMd(dest.hindiDescription) : stripMd(dest.description || description);
        const destFaqHtml = destFaqs.map((f) => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join('');
        const relatedPoojaLinks = poojasList
          .filter((p) => dest.slug.includes('ujjain') ? p.city?.toLowerCase() === 'ujjain' : true)
          .slice(0, 4)
          .map((p) => `<a href="${lp(`/pooja/${escapeHtml(p.slug)}`)}">${escapeHtml(isHi && p.hindiName ? p.hindiName : p.name)}</a>`)
          .join(' | ');

        const urls = makeBilingualUrls(`/destinations/${dest.slug}`);
        return {
          title,
          description,
          keywords,
          lang,
          ...urls,
          ogImage: img,
          isKnownRoute: true,
          jsonLdString: buildServerGraph([destSchema, breadcrumbSchema, faqSchema]),
          ssrBodyHtml: renderSsrShell({
            badgeText: isHi ? 'मंदिर एवं तीर्थ गाइड' : 'Temple & Travel Guide',
            h1Html: `${escapeHtml(displayName)} — ${isHi ? 'मंदिर एवं यात्रा मार्गदर्शिका' : 'Temple &amp; Travel Guide'}`,
            summaryHtml: escapeHtml(fullDesc),
            bodyHtml: `${placesHtml ? `<section><h2>${isHi ? 'प्रमुख दर्शनीय स्थल' : 'Sacred Places to Visit'}</h2><ul>${placesHtml}</ul></section>` : ''}${templesHtml ? `<section><h2>${isHi ? 'संबंधित प्रमुख मंदिर' : 'Key Shrines'}</h2><ul>${templesHtml}</ul></section>` : ''}${travelInfo ? `<section><h2>${isHi ? 'कैसे पहुँचें एवं यात्रा जानकारी' : 'How to Reach &amp; Travel Info'}</h2><p>${escapeHtml(travelInfo)}</p></section>` : ''}${destFaqHtml ? `<section><h2>${isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}</h2>${destFaqHtml}</section>` : ''}<nav>${relatedPoojaLinks} | <a href="${lp('/destinations')}">${isHi ? 'सभी तीर्थ स्थल' : 'All Destinations'}</a> | <a href="${lp('/spiritual-tours')}">${isHi ? 'यात्रा पैकेज' : 'Spiritual Tours'}</a></nav>`,
          }),
        };
      }
    }

    // 5. Individual Blog Post
    if (cleanPath.startsWith('/blog/')) {
      const slug = cleanPath.replace('/blog/', '').trim();
      const blog = blogList.find((b) => b.slug === slug);
      if (blog) {
        const displayTitle = isHi && blog.hindiTitle ? blog.hindiTitle : blog.title;
        const title = isHi
          ? formatTitleWithBrand(displayTitle, 'आस्था से रास्ता')
          : generateBlogTitle(blog);
        const description = (isHi && blog.hindiExcerpt
          ? blog.hindiExcerpt
          : (blog.metaDescription || blog.excerpt || '')).slice(0, 160);
        const img = blog.featuredImage?.startsWith('http') ? blog.featuredImage : `${BASE}${blog.featuredImage || '/assets/images/header_bg_spiritual_1786196057015.jpg'}`;
        const keywords = dedupeKeywords([blog.focusKeyword, ...(blog.secondaryKeywords || []), blog.title]);
        const blogSchema = buildBlogSchema({
          ...blog,
          title: displayTitle,
          excerpt: description,
        } as any);
        const faqSchema =
          blog.aeoQuestions && blog.aeoQuestions.length > 0
            ? buildFAQSchema(blog.aeoQuestions)
            : null;
        const breadcrumbSchema = buildBreadcrumbSchema([
          { name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') },
          { name: isHi ? 'ब्लॉग' : 'Blog', url: lp('/blog') },
          { name: displayTitle, url: lp(`/blog/${blog.slug}`) },
        ]);
        const ssrImgAlt = (blog as any).featuredImageAlt || displayTitle;
        const activeContent = isHi && blog.hindiContent ? blog.hindiContent : (blog.content || '');
        const ssrTakeaways = (blog.keyTakeaways || [])
          .map((t) => `<li>${escapeHtml(t)}</li>`)
          .join('');
        const ssrFaqsHtml = (blog.aeoQuestions || [])
          .map((q) => `<h3>${escapeHtml(q.question)}</h3><p>${escapeHtml(stripMd(q.answer))}</p>`)
          .join('');
        const mdLinks: string[] = [];
        const linkRe = /\[([^\]]+)\]\(([^)]+)\)/g;
        let lm: RegExpExecArray | null;
        while ((lm = linkRe.exec(activeContent)) !== null) {
          if (lm[2].startsWith('/') || lm[2].startsWith('https://')) {
            mdLinks.push(`<a href="${lm[2].startsWith('/') ? lp(escapeHtml(lm[2])) : escapeHtml(lm[2])}">${escapeHtml(lm[1])}</a>`);
          }
        }
        const mdSections = renderMarkdownSectionsHtml(activeContent);

        const urls = makeBilingualUrls(`/blog/${blog.slug}`);
        return {
          title,
          description,
          keywords,
          lang,
          ...urls,
          ogImage: img,
          isKnownRoute: true,
          jsonLdString: buildServerGraph([blogSchema, breadcrumbSchema, ...(faqSchema ? [faqSchema] : [])]),
          ssrBodyHtml: renderSsrShell({
            asArticle: true,
            badgeText: isHi ? 'आध्यात्मिक लेख' : 'Spiritual Blog & Guide',
            h1Html: escapeHtml(displayTitle),
            summaryHtml: escapeHtml(blog.quickAnswer || description),
            bodyHtml: `<figure><img src="${escapeHtml(img)}" alt="${escapeHtml(ssrImgAlt)}" width="1200" height="675" style="max-width:100%;height:auto;border-radius:12px;" /></figure>${ssrTakeaways ? `<ul>${ssrTakeaways}</ul>` : ''}${mdSections}${ssrFaqsHtml ? `<section><h2>${isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}</h2>${ssrFaqsHtml}</section>` : ''}<nav>${Array.from(new Set(mdLinks)).join(' | ')} | <a href="${lp('/blog')}">${isHi ? 'समस्त लेख' : 'All Blog Guides'}</a></nav>`,
          }),
        };
      }
    }

    // 6. Static Listing & Informational Pages
    const staticMap: Record<string, { title: string; hindiTitle?: string; description: string; hindiDescription?: string; keywords?: string; h1?: string; hindiH1?: string; extraHtml?: string; extraSchemas?: any[] }> = {
      '/pooja-services': {
        title: 'Authentic Vedic Pooja Services in Ujjain | Aastha Sey Raasta',
        hindiTitle: 'उज्जैन में प्रामाणिक वैदिक पूजा सेवाएं | आस्था से रास्ता',
        description: 'Book Vedic Poojas in Ujjain: Rudrabhishek, Bhat Pooja at Mangalnath & Angareshwar, Kaal Sarp Dosh Shanti, Pind Daan & Pitru Shanti.',
        hindiDescription: 'उज्जैन में महाकालेश्वर रुद्राभिषेक, मंगलनाथ भात पूजा, कालसर्प दोष शांति, महामृत्युंजय जाप और पिंड दान हेतु प्रामाणिक वैदिक पूजा व्यवस्था।',
        keywords: 'Ujjain Pooja Services, Mahakaleshwar Rudrabhishek, Bhat Pooja Mangalnath, Kaal Sarp Dosh Shanti Ujjain, Baglamukhi Havan Nalkheda, Pitru Dosh Shanti, Pind Daan Siddhvat',
        h1: 'Authentic Vedic Pooja Services in Ujjain',
        hindiH1: 'उज्जैन में प्रामाणिक वैदिक पूजा सेवाएं',
        extraHtml: `<ul>${poojasList.map((p) => `<li><a href="${lp(`/pooja/${escapeHtml(p.slug)}`)}">${escapeHtml(isHi && p.hindiName ? p.hindiName : p.name)}</a></li>`).join('')}</ul>`,
        extraSchemas: [buildBreadcrumbSchema([{ name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') }, { name: isHi ? 'पूजा सेवाएं' : 'Pooja Services', url: lp('/pooja-services') }])],
      },
      '/spiritual-tours': {
        title: 'Spiritual Tours & Yatra Packages in Ujjain | Aastha Sey Raasta',
        hindiTitle: 'उज्जैन एवं भारत की पवित्र तीर्थ यात्राएं | आस्था से रास्ता',
        description: 'Book customized spiritual pilgrimage tours in Ujjain, Omkareshwar, Baglamukhi Nalkheda, Indore, and Char Dham Uttarakhand with private AC transport.',
        hindiDescription: 'उज्जैन, ओंकारेश्वर, नलखेड़ा, ब्रज धाम, काशी-अयोध्या एवं चार धाम तीर्थ यात्रा पैकेज आरामदायक एसी वाहन एवं दर्शन सहायता सहित।',
        keywords: 'Ujjain Spiritual Tours, Ujjain Omkareshwar Tour Package, Char Dham Yatra, Braj Dham Yatra, Pilgrimage Packages India',
        h1: 'Spiritual Tours &amp; Yatra Packages in Ujjain',
        hindiH1: 'उज्जैन एवं संपूर्ण भारत तीर्थ यात्रा पैकेज',
        extraHtml: `<ul>${toursList.map((t) => `<li><a href="${lp(`/spiritual-tours/${escapeHtml(t.slug)}`)}">${escapeHtml(isHi && (t as any).hindiName ? (t as any).hindiName : t.name)}</a></li>`).join('')}</ul>`,
        extraSchemas: [buildBreadcrumbSchema([{ name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') }, { name: isHi ? 'तीर्थ यात्राएं' : 'Spiritual Tours', url: lp('/spiritual-tours') }])],
      },
      '/destinations': {
        title: 'Sacred Destinations & Temple Guides in Ujjain | Aastha Sey Raasta',
        hindiTitle: 'पावन तीर्थ स्थल एवं उज्जैन मंदिर मार्गदर्शिका | आस्था से रास्ता',
        description: 'Comprehensive temple guides and darshan timings for Mahakaleshwar, Kal Bhairav, Mangalnath, Angareshwar, Omkareshwar, and Baglamukhi Nalkheda.',
        hindiDescription: 'उज्जैन महाकालेश्वर, काल भैरव, मंगलनाथ, अंगारेश्वर, ओंकारेश्वर ज्योतिर्लिंग और माँ बगलामुखी नलखेड़ा मंदिरों की संपूर्ण मार्गदर्शिका।',
        keywords: 'Ujjain Temples, Mahakaleshwar Temple Guide, Kal Bhairav Ujjain, Mangalnath Temple, Omkareshwar Jyotirlinga, Baglamukhi Temple Nalkheda',
        h1: 'Sacred Destinations &amp; Temple Guides',
        hindiH1: 'पावन तीर्थ स्थल एवं प्रमुख मंदिर गाइड',
        extraHtml: `<ul>${destList.map((d) => `<li><a href="${lp(`/destinations/${escapeHtml(d.slug)}`)}">${escapeHtml(isHi && d.hindiName ? d.hindiName : d.name)}</a></li>`).join('')}</ul>`,
        extraSchemas: [buildBreadcrumbSchema([{ name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') }, { name: isHi ? 'तीर्थ स्थल' : 'Destinations', url: lp('/destinations') }])],
      },
      '/blog': {
        title: 'Spiritual Blog & Vedic Ritual Guides | Aastha Sey Raasta',
        hindiTitle: 'आध्यात्मिक ब्लॉग एवं वैदिक पूजा मार्गदर्शिका | आस्था से रास्ता',
        description: 'Read detailed articles on Rudrabhishek vidhi, Bhat Pooja significance at Mangalnath, Baglamukhi Havan Mahatmyam, and Ujjain pilgrimage tips.',
        hindiDescription: 'रुद्राभिषेक, भात पूजा, कालसर्प दोष, भस्म आरती व चार धाम यात्रा से जुड़े प्रामाणिक वैदिक लेख पढ़ें।',
        keywords: 'Ujjain Pooja Blog, Rudrabhishek Guide, Mangalnath Bhat Pooja Guide, Kaal Sarp Dosh Guide',
        h1: 'Spiritual Blog &amp; Vedic Ritual Guides',
        hindiH1: 'आध्यात्मिक ब्लॉग एवं वैदिक मार्गदर्शिका',
        extraHtml: `<ul>${blogList.map((b) => `<li><a href="${lp(`/blog/${escapeHtml(b.slug)}`)}">${escapeHtml(isHi && b.hindiTitle ? b.hindiTitle : b.title)}</a></li>`).join('')}</ul>`,
        extraSchemas: [buildBreadcrumbSchema([{ name: isHi ? 'मुख्य पृष्ठ' : 'Home', url: lp('/') }, { name: isHi ? 'ब्लॉग' : 'Blog', url: lp('/blog') }])],
      },
      '/about-us': {
        title: 'Vedic Brahmins & Pooja Seva in Ujjain | Aastha Sey Raasta',
        hindiTitle: 'हमारे बारे में — उज्जैन वैदिक पूजा सेवा | आस्था से रास्ता',
        description: 'Learn about Aastha Sey Raasta Seva in Ujjain: authentic Gotra Sankalp rituals by experienced Vedic Brahmins, transparent arrangements, and dedicated yatra support.',
        hindiDescription: '78 मणिपार्क वे, उज्जैन स्थित आस्था से रास्ता सेवा की प्रामाणिक वैदिक पूजा व तीर्थ यात्रा व्यवस्था के विषय में जानें।',
        h1: 'About Aastha Sey Raasta Seva — Ujjain',
        hindiH1: 'आस्था से रास्ता सेवा — उज्जैन परिचय',
        extraHtml: `<section><h2>Our Ujjain Seva Mission</h2><p>Aastha Sey Raasta Seva (78 Manipark Way, Ujjain, Madhya Pradesh - 456001) coordinates authentic Vedic Poojas, Rudrabhishek, Mangalnath &amp; Angareshwar Bhat Pooja, Kaal Sarp Dosh Shanti, Pitru Tarpan at Siddhvat/Ramghat, and pilgrimage logistics across Central &amp; North India.</p><ul><li>Verified Vedic Brahmins &amp; traditional Gotra Sankalp</li><li>Complete puja samagri &amp; serene Ujjain temple/riverbank scheduling</li><li>In-person or remote Live Video Sankalp with Prasad courier</li></ul></section><nav><a href="${lp('/pooja-services')}">Pooja Services</a> | <a href="${lp('/how-it-works')}">How It Works</a> | <a href="${lp('/contact')}">Contact Ujjain Desk</a></nav>`,
        extraSchemas: [
          buildStaticPageSchema({
            type: 'AboutPage',
            name: 'About Aastha Sey Raasta Seva',
            path: '/about-us',
            description: 'Authentic Vedic Pooja & pilgrimage seva in Ujjain by Aastha Sey Raasta Seva.',
          }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'About Us', url: lp('/about-us') }]),
        ],
      },
      '/contact': {
        title: 'Contact Ujjain Seva Kendra & Helpline | Aastha Sey Raasta',
        hindiTitle: 'संपर्क करें — उज्जैन सेवा केंद्र | आस्था से रास्ता',
        description: 'Contact Aastha Sey Raasta Seva at 78 Manipark Way, Ujjain (+91 9111099799 / WhatsApp +91 9516355155) for pooja reservations and yatra guidance.',
        hindiDescription: 'पूजा बुकिंग एवं उज्जैन दर्शन सहायता हेतु 78 मणिपार्क वे, उज्जैन से संपर्क करें (+91 9111099799 / व्हाट्सएप +91 9516355155)।',
        h1: 'Contact Aastha Sey Raasta Seva — Ujjain Helpline',
        hindiH1: 'आस्था से रास्ता सेवा उज्जैन से संपर्क करें',
        extraHtml: `<section><h2>Verified Office &amp; Contact Information</h2><ul><li><strong>Address:</strong> 78 Manipark Way, Ujjain, Madhya Pradesh - 456001, India</li><li><strong>Helpline:</strong> +91 9111099799</li><li><strong>WhatsApp Booking Desk:</strong> +91 9516355155</li><li><strong>Email:</strong> ${escapeHtml(initialSiteSettings.email)}</li><li><strong>Hours:</strong> Daily 5:00 AM – 10:00 PM IST</li></ul></section>`,
        extraSchemas: [
          buildStaticPageSchema({
            type: 'ContactPage',
            name: 'Contact Aastha Sey Raasta Seva',
            path: '/contact',
            description: 'Reach Aastha Sey Raasta Seva at 78 Manipark Way, Ujjain (+91 9111099799 / WhatsApp +91 9516355155).',
          }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Contact', url: lp('/contact') }]),
        ],
      },
      '/faq': {
        title: 'Vedic Pooja & Ujjain Pilgrimage FAQ | Aastha Sey Raasta',
        hindiTitle: 'वैदिक पूजा एवं उज्जैन यात्रा प्रश्नोत्तरी | आस्था से रास्ता',
        description: 'Verified answers to questions about Mahakaleshwar Rudrabhishek, Mangalnath Bhat Pooja, Kaal Sarp Dosh Shanti, Gotra Sankalp, and Ujjain spiritual tours.',
        hindiDescription: 'उज्जैन में रुद्राभिषेक, भात पूजा, कालसर्प दोष शांति, ऑनलाइन संकल्प और तीर्थ यात्रा से जुड़े प्रमुख प्रश्नों के उत्तर।',
        keywords: 'Ujjain Pooja FAQ, Rudrabhishek Questions, Mangalnath Bhat Pooja FAQ, Kaal Sarp Dosh FAQ, Ujjain Pilgrimage Help',
        h1: 'Vedic Pooja &amp; Pilgrimage Frequently Asked Questions',
        hindiH1: 'वैदिक पूजा एवं उज्जैन तीर्थ यात्रा प्रश्नोत्तरी',
        extraHtml: `<section>${faqSource.map((f: any) => `<h2>${escapeHtml(isHi && f.hindiQuestion ? f.hindiQuestion : f.question)}</h2><p>${escapeHtml(isHi && f.hindiAnswer ? f.hindiAnswer : f.answer)}</p>`).join('')}</section>`,
        extraSchemas: [
          buildFAQSchema(faqSource.map((f: any) => ({ question: f.question, answer: f.answer }))),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'FAQ', url: lp('/faq') }]),
        ],
      },
      '/testimonials': {
        title: 'Verified Devotee Reviews | Aastha Sey Raasta',
        hindiTitle: 'श्रद्धालु अनुभव एवं समीक्षाएं | आस्था से रास्ता',
        description: 'Read verified experiences from devotees across India who booked Mahakaleshwar Rudrabhishek, Bhat Pooja, Kaal Sarp Shanti & Ujjain Yatras.',
        hindiDescription: 'उज्जैन में वैदिक पूजा एवं तीर्थ यात्रा संपन्न कर चुके श्रद्धालुओं के प्रामाणिक अनुभव पढ़ें।',
        h1: 'Verified Devotee Experiences &amp; Feedback',
        hindiH1: 'श्रद्धालुओं के प्रामाणिक अनुभव एवं समीक्षाएं',
        extraHtml: `<section><p>${testimonialsList.length} verified devotee feedback entries recorded.</p><ul>${testimonialsList.slice(0, 12).map((t: any) => `<li><strong>${escapeHtml(t.name)}</strong> (${escapeHtml(t.city || 'India')} — ${escapeHtml(t.serviceName || 'Ujjain Seva')}): ${escapeHtml(t.comment)}</li>`).join('')}</ul></section>`,
        extraSchemas: [
          buildStaticPageSchema({
            type: 'WebPage',
            name: 'Devotee Testimonials & Feedback',
            path: '/testimonials',
            description: 'Verified experiences from devotees who booked Ujjain Vedic poojas and spiritual yatras.',
          }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Testimonials', url: lp('/testimonials') }]),
        ],
      },
      '/privacy-policy': {
        title: 'Privacy Policy & Devotee Data Protection | Aastha Sey Raasta',
        description: 'Learn how Aastha Sey Raasta Seva protects devotee personal data, birth details, gotra sankalp details, and booking confidentiality.',
        h1: 'Privacy Policy &amp; Devotee Data Protection',
        extraHtml: `<section><h2>Information Collected &amp; Usage</h2><p>Aastha Sey Raasta Seva collects only enquiry names, phone/WhatsApp contact details, preferred dates, and optional Gotra/Nakshatra details submitted voluntarily for pooja sankalp and yatra planning. Personal details are never sold to third parties.</p></section>`,
        extraSchemas: [
          buildStaticPageSchema({ type: 'WebPage', name: 'Privacy Policy', path: '/privacy-policy', description: 'Devotee privacy & data protection policy.' }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Privacy Policy', url: lp('/privacy-policy') }]),
        ],
      },
      '/terms-and-conditions': {
        title: 'Terms and Conditions | Service Agreement | Aastha Sey Raasta',
        description: 'Terms of service, devotee guidelines, and transparent booking rules for Vedic poojas and yatra packages arranged by Aastha Sey Raasta Seva.',
        h1: 'Terms and Conditions — Aastha Sey Raasta Seva',
        extraHtml: `<section><h2>Booking &amp; Seva Guidelines</h2><p>All temple rituals depend on local Ujjain temple trust schedules and auspicious Muhurat confirmation. Pilgrims must carry original government photo IDs for temple darshan passes.</p></section>`,
        extraSchemas: [
          buildStaticPageSchema({ type: 'WebPage', name: 'Terms & Conditions', path: '/terms-and-conditions', description: 'Service terms for Ujjain pooja & tour coordination.' }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Terms & Conditions', url: lp('/terms-and-conditions') }]),
        ],
      },
      '/disclaimer': {
        title: 'Astrological & Spiritual Service Disclaimer | Aastha Sey Raasta',
        description: 'Important disclaimer regarding Vedic poojas, traditional astrological beliefs, and independent pilgrimage coordination in Ujjain.',
        h1: 'Astrological &amp; Spiritual Service Disclaimer',
        extraHtml: `<section><h2>Faith-Based &amp; Traditional Context</h2><p>Vedic rituals, planetary Shanti poojas, and pilgrimage guidance are provided in accordance with Sanatana Dharma traditions and cultural belief. Outcomes are spiritual and faith-oriented; no medical, legal, or financial guarantees are made. Aastha Sey Raasta Seva is a private Ujjain coordination center and is not an official government temple trust portal or affiliated with unrelated external apps.</p></section>`,
        extraSchemas: [
          buildStaticPageSchema({ type: 'WebPage', name: 'Service Disclaimer', path: '/disclaimer', description: 'Important astrological and temple coordination disclaimer.' }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Disclaimer', url: lp('/disclaimer') }]),
        ],
      },
      '/refund-cancellation-policy': {
        title: 'Refund & Cancellation Policy | Aastha Sey Raasta',
        description: 'Transparent cancellation, rescheduling, and refund policy for temple pooja samagri, dakshina commitments, and spiritual yatra vehicle bookings.',
        h1: 'Refund &amp; Cancellation Policy',
        extraHtml: `<section><h2>Rescheduling &amp; Cancellations</h2><p>Because Vedic Pooja Samagri, Brahmin Sankalp slots, and private AC cabs are reserved in advance, rescheduling requests are accommodated with prior notice, while perishable samagri and confirmed third-party transport costs apply as per booking terms.</p></section>`,
        extraSchemas: [
          buildStaticPageSchema({ type: 'WebPage', name: 'Refund & Cancellation Policy', path: '/refund-cancellation-policy', description: 'Cancellation and rescheduling rules for bookings.' }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Refund Policy', url: lp('/refund-cancellation-policy') }]),
        ],
      },
      '/how-it-works': {
        title: 'How It Works | Booking Vedic Pooja & Yatras | Aastha Sey Raasta',
        hindiTitle: 'पूजा बुकिंग प्रक्रिया कैसे कार्य करती है | आस्था से रास्ता',
        description: 'Step-by-step guide to booking authentic Vedic Poojas, personalized Gotra Sankalp, and pilgrimage tour arrangements in Ujjain.',
        hindiDescription: 'उज्जैन में प्रामाणिक वैदिक पूजा, गोत्र संकल्प और तीर्थ यात्रा बुकिंग की 5 सरल चरणों वाली प्रक्रिया जानें।',
        h1: 'How Vedic Pooja &amp; Pilgrimage Booking Works',
        hindiH1: 'वैदिक पूजा एवं तीर्थ यात्रा बुकिंग प्रक्रिया',
        extraHtml: `<section><h2>5-Step Booking &amp; Sankalp Process</h2><ol><li>Share your preferred Pooja or Yatra and optional birth details on WhatsApp (+91 9516355155) or our booking form.</li><li>Receive verified temple/ghat location, auspicious Muhurat, samagri checklist, and transparent seva details.</li><li>Submit participant names and family Gotra for personalized Sankalp.</li><li>Attend in person in Ujjain or join remotely via Live HD Video Call Sankalp.</li><li>Receive sanctified Prasad &amp; Raksha Sutra in person or via home courier.</li></ol></section>`,
        extraSchemas: [
          buildHowItWorksSchema(),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'How It Works', url: lp('/how-it-works') }]),
        ],
      },
      '/site-map': {
        title: 'Complete Service & Yatra Directory Index | Aastha Sey Raasta',
        description: 'Comprehensive Site Map of all Ujjain Pooja services, Spiritual Yatra packages, Temple destination guides, and Vedic blog articles.',
        keywords: 'Ujjain Sitemap, Aastha Sey Raasta Site Map, All Ujjain Poojas, All Spiritual Tours',
        h1: 'Complete Pooja Services &amp; Spiritual Yatra Directory',
        extraHtml: `<section><h2>Pooja Services</h2><ul>${poojasList.map((p) => `<li><a href="${lp(`/pooja/${escapeHtml(p.slug)}`)}">${escapeHtml(p.name)}</a></li>`).join('')}</ul><h2>Spiritual Tours</h2><ul>${toursList.map((t) => `<li><a href="${lp(`/spiritual-tours/${escapeHtml(t.slug)}`)}">${escapeHtml(t.name)}</a></li>`).join('')}</ul><h2>Destinations &amp; Guides</h2><ul>${destList.map((d) => `<li><a href="${lp(`/destinations/${escapeHtml(d.slug)}`)}">${escapeHtml(d.name)}</a></li>`).join('')}${blogList.map((b) => `<li><a href="${lp(`/blog/${escapeHtml(b.slug)}`)}">${escapeHtml(b.title)}</a></li>`).join('')}</ul></section>`,
        extraSchemas: [buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Site Map', url: lp('/site-map') }])],
      },
      '/gallery': {
        title: 'Sacred Darshan & Pooja Photo Gallery | Aastha Sey Raasta',
        hindiTitle: 'पावन दर्शन एवं वैदिक पूजा फोटो गैलरी | आस्था से रास्ता',
        description: 'Explore sacred photographs of Mahakaleshwar Jyotirlinga, Omkareshwar, Vedic Poojas, Ramghat Aarti, and spiritual yatras.',
        hindiDescription: 'महाकालेश्वर ज्योतिर्लिंग, ओंकारेश्वर, वैदिक पूजा अनुष्ठानों एवं पावन क्षिप्रा आरती के दिव्य चित्र देखें।',
        h1: 'Sacred Darshan &amp; Vedic Pooja Photo Gallery',
        hindiH1: 'पावन दर्शन एवं वैदिक पूजा फोटो गैलरी',
        extraHtml: `<section><p>Authentic sacred moments from Ujjain temples, Ramghat Aarti, Mangalnath Bhat Pooja, Baglamukhi Nalkheda Havan, and Himalayan shrines.</p><ul>${initialGalleryItems.slice(0, 10).map((g) => `<li>${escapeHtml(g.title)}</li>`).join('')}</ul></section>`,
        extraSchemas: [
          buildStaticPageSchema({ type: 'WebPage', name: 'Sacred Photo Gallery', path: '/gallery', description: 'Photos from Ujjain temples and Vedic poojas.' }),
          buildBreadcrumbSchema([{ name: 'Home', url: lp('/') }, { name: 'Gallery', url: lp('/gallery') }]),
        ],
      },
    };

    if (staticMap[cleanPath]) {
      const s = staticMap[cleanPath];
      const urls = makeBilingualUrls(cleanPath);
      const effectiveTitle = isHi && s.hindiTitle ? s.hindiTitle : s.title;
      const effectiveDesc = isHi && s.hindiDescription ? s.hindiDescription : s.description;
      const effectiveH1 = isHi && s.hindiH1 ? s.hindiH1 : (s.h1 || escapeHtml(effectiveTitle));
      return {
        title: effectiveTitle,
        description: effectiveDesc,
        keywords: s.keywords,
        lang,
        ...urls,
        ogImage: `${BASE}/assets/images/header_bg_spiritual_1786196057015.jpg`,
        isKnownRoute: true,
        jsonLdString: buildServerGraph(s.extraSchemas || []),
        ssrBodyHtml: renderSsrShell({
          badgeText: isHi ? 'आस्था से रास्ता सेवा' : 'Aastha Sey Raasta Seva',
          h1Html: effectiveH1,
          summaryHtml: escapeHtml(effectiveDesc),
          bodyHtml: s.extraHtml || '',
        }),
      };
    }

    // 7. Non-indexable utility / admin routes
    if (cleanPath.startsWith('/admin') || cleanPath.startsWith('/dashboard')) {
      return {
        title: 'Admin Control Portal | Aastha Sey Raasta Seva',
        description: 'Administrative portal for Aastha Sey Raasta Seva management.',
        canonicalUrl: `${BASE}${cleanPath}`,
        lang: 'en',
        enUrl: `${BASE}${cleanPath}`,
        hiUrl: `${BASE}${cleanPath}`,
        robots: 'noindex, nofollow',
        isKnownRoute: true,
      };
    }

    if (cleanPath === '/saved-items') {
      return {
        title: 'My Saved Rituals & Pilgrimage Wishlist | Aastha Sey Raasta',
        description: 'Saved Pooja services and spiritual tour packages.',
        canonicalUrl: `${BASE}/saved-items`,
        lang,
        enUrl: `${BASE}/saved-items`,
        hiUrl: `${BASE}/hi/saved-items`,
        robots: 'noindex, nofollow',
        isKnownRoute: true,
      };
    }

    // 8. Unknown / 404 Route
    return {
      title: '404 — Page Not Found | Aastha Sey Raasta Seva',
      description: 'The requested page could not be found. Explore our authentic Vedic Pooja services and spiritual pilgrimage tour packages in Ujjain.',
      canonicalUrl: `${BASE}${cleanPath}`,
      lang,
      enUrl: `${BASE}${cleanPath}`,
      hiUrl: `${BASE}/hi${cleanPath}`,
      robots: 'noindex, nofollow',
      isKnownRoute: false,
    };
  }

  function renderHtmlWithMeta(templateHtml: string, reqPath: string, catalog: LiveCatalog): { html: string; status: number } {
    const meta = getRouteMetadata(reqPath, catalog);
    let html = templateHtml;

    const cleanRawReq = reqPath.length > 1 && reqPath.endsWith('/') ? reqPath.slice(0, -1) : reqPath;
    const isHiReq = cleanRawReq === '/hi' || cleanRawReq.startsWith('/hi/');
    const innerEnPath = isHiReq ? (cleanRawReq === '/hi' ? '/' : cleanRawReq.slice(3)) : (cleanRawReq || '/');
    const isCoreBilingualPair = CORE_HINDI_AEO_PATHS.has(innerEnPath);

    // Non-core /hi/* pages remain usable for devotees via browser rendering, but carry noindex + EN canonical so mixed Hindi/EN bodies are not indexed
    const effectiveRobots =
      isHiReq && !isCoreBilingualPair && meta.isKnownRoute
        ? 'noindex, follow'
        : meta.robots || 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';
    const effectiveCanonical = isHiReq && !isCoreBilingualPair ? meta.enUrl : meta.canonicalUrl;

    // Set <html lang="en|hi"> dynamically per route language
    html = html.replace(/<html\b([^>]*?)\blang=["'][^"']*["']/i, `<html$1lang="${meta.lang}"`);

    // Replace <title>
    html = html.replace(/<title>.*?<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);

    // Replace meta description
    html = html.replace(
      /<meta\s+name=["']description["']\s+content=["'][^"']*["']\s*\/?>/i,
      `<meta name="description" content="${escapeHtml(meta.description)}" />`
    );

    // Replace meta keywords per route
    if (meta.keywords) {
      if (/<meta\s+name=["']keywords["']/i.test(html)) {
        html = html.replace(
          /<meta\s+name=["']keywords["']\s+content=["'][^"']*["']\s*\/?>/i,
          `<meta name="keywords" content="${escapeHtml(meta.keywords)}" />`
        );
      } else {
        html = html.replace('</head>', `    <meta name="keywords" content="${escapeHtml(meta.keywords)}" />\n  </head>`);
      }
    }

    // Replace or inject meta robots
    if (html.includes('<meta name="robots"')) {
      html = html.replace(
        /<meta\s+name=["']robots["']\s+content=["'][^"']*["']\s*\/?>/i,
        `<meta name="robots" content="${effectiveRobots}" />`
      );
    } else {
      html = html.replace('</head>', `    <meta name="robots" content="${effectiveRobots}" />\n  </head>`);
    }

    // Inject canonical link tag & reciprocal hreflang links (core bilingual AEO pairs only)
    const canonicalTag = `    <link rel="canonical" href="${effectiveCanonical}" />\n`;
    if (html.includes('<link rel="canonical"')) {
      html = html.replace(/<link\s+rel=["']canonical["']\s+href=["'][^"']*["']\s*\/?>/i, canonicalTag.trim());
    } else {
      html = html.replace('</head>', `${canonicalTag}  </head>`);
    }

    if (!effectiveRobots.includes('noindex') && isCoreBilingualPair) {
      const hreflangTags = [
        `    <link rel="alternate" hreflang="en-IN" href="${escapeHtml(meta.enUrl)}" />`,
        `    <link rel="alternate" hreflang="hi-IN" href="${escapeHtml(meta.hiUrl)}" />`,
        `    <link rel="alternate" hreflang="x-default" href="${escapeHtml(meta.enUrl)}" />`,
      ].join('\n');
      html = html.replace('</head>', `${hreflangTags}\n  </head>`);
    }

    // Replace OG & Twitter meta tags
    if (meta.ogImage) {
      html = html.replace(
        /<meta\s+property=["']og:image["']\s+content=["'][^"']*["']\s*\/?>/i,
        `<meta property="og:image" content="${escapeHtml(meta.ogImage)}" />`
      );
      html = html.replace(
        /<meta\s+name=["']twitter:image["']\s+content=["'][^"']*["']\s*\/?>/i,
        `<meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />`
      );
    }
    html = html.replace(
      /<meta\s+property=["']og:title["']\s+content=["'][^"']*["']\s*\/?>/i,
      `<meta property="og:title" content="${escapeHtml(meta.title)}" />`
    );
    html = html.replace(
      /<meta\s+property=["']og:description["']\s+content=["'][^"']*["']\s*\/?>/i,
      `<meta property="og:description" content="${escapeHtml(meta.description)}" />`
    );
    html = html.replace(
      /<meta\s+name=["']twitter:title["']\s+content=["'][^"']*["']\s*\/?>/i,
      `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`
    );
    html = html.replace(
      /<meta\s+name=["']twitter:description["']\s+content=["'][^"']*["']\s*\/?>/i,
      `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`
    );
    const ogLocaleTag = `<meta property="og:locale" content="${meta.lang === 'hi' ? 'hi_IN' : 'en_IN'}" />`;
    if (/<meta\s+property=["']og:locale["']/i.test(html)) {
      html = html.replace(/<meta\s+property=["']og:locale["']\s+content=["'][^"']*["']\s*\/?>/i, ogLocaleTag);
    } else {
      html = html.replace('</head>', `    ${ogLocaleTag}\n  </head>`);
    }
    if (!/<meta\s+property=["']og:url["']/i.test(html)) {
      html = html.replace('</head>', `    <meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />\n  </head>`);
    } else {
      html = html.replace(
        /<meta\s+property=["']og:url["']\s+content=["'][^"']*["']\s*\/?>/i,
        `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`
      );
    }

    // Inject Server-Side JSON-LD @graph so crawlers receive valid structured data immediately
    if (meta.jsonLdString) {
      const schemaTag = `    <script type="application/ld+json" id="seo-schema">${meta.jsonLdString}</script>\n`;
      html = html.replace('</head>', `${schemaTag}  </head>`);
    }

    // Inject lightweight semantic fallback inside <div id="root"> (seamlessly replaced by React createRoot on mount)
    if (meta.ssrBodyHtml && html.includes('<div id="root"></div>')) {
      html = html.replace('<div id="root"></div>', `<div id="root">${meta.ssrBodyHtml}</div>`);
    }

    return {
      html,
      status: meta.isKnownRoute ? 200 : 404,
    };
  }

  // Vite Middleware or Static Production Serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(templatePath, 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        const catalog = await getLiveCatalog();
        const { html, status } = renderHtmlWithMeta(template, req.path, catalog);
        res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    app.use(express.static(distPath, {
      index: false,
      maxAge: '30d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (filePath.includes('/assets/') || filePath.includes('\\assets\\')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    }));
    app.get('*', async (req, res) => {
      try {
        if (fs.existsSync(indexHtmlPath)) {
          const rawHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
          const catalog = await getLiveCatalog();
          const { html, status } = renderHtmlWithMeta(rawHtml, req.path, catalog);
          return res.status(status).header('Content-Type', 'text/html; charset=utf-8').send(html);
        }
      } catch (err) {
        console.error('[HTML RENDER ERROR]', err);
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.listen(PORT, () => {
    console.log(`[AASTHA SEY RAASTA SEVA] Server listening on http://localhost:${PORT}`);
    // Run DB connection checks, schema creation, and seeding asynchronously
    autoInitializeDatabase();
  });
}

startServer();
