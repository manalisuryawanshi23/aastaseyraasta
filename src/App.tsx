import React, { useState, useEffect, Suspense, lazy } from 'react';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { MobileStickyCTA } from './components/MobileStickyCTA';
import { PageTransition } from './components/PageTransition';
import { HomePage } from './pages/HomePage';
import { StoreService } from './services/store';
import { applyBrandColorPalette } from './utils/brandTheme';
import { useApiSync } from './hooks/useApiSync';

// Lazy-load secondary routes, admin workspace, and click/floating overlays to minimize initial mobile JS/TBT
const PoojaListingPage = lazy(() => import('./pages/PoojaListingPage').then((m) => ({ default: m.PoojaListingPage })));
const PoojaDetailPage = lazy(() => import('./pages/PoojaDetailPage').then((m) => ({ default: m.PoojaDetailPage })));
const TourListingPage = lazy(() => import('./pages/TourListingPage').then((m) => ({ default: m.TourListingPage })));
const TourDetailPage = lazy(() => import('./pages/TourDetailPage').then((m) => ({ default: m.TourDetailPage })));
const DestinationListingPage = lazy(() => import('./pages/DestinationListingPage').then((m) => ({ default: m.DestinationListingPage })));
const DestinationDetailPage = lazy(() => import('./pages/DestinationDetailPage').then((m) => ({ default: m.DestinationDetailPage })));
const BlogListingPage = lazy(() => import('./pages/BlogListingPage').then((m) => ({ default: m.BlogListingPage })));
const BlogDetailPage = lazy(() => import('./pages/BlogDetailPage').then((m) => ({ default: m.BlogDetailPage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const SavedItemsPage = lazy(() => import('./pages/SavedItemsPage').then((m) => ({ default: m.SavedItemsPage })));
const HTMLSitemapPage = lazy(() => import('./pages/HTMLSitemapPage').then((m) => ({ default: m.HTMLSitemapPage })));
const GalleryPage = lazy(() => import('./pages/GalleryPage').then((m) => ({ default: m.GalleryPage })));
const FAQPage = lazy(() => import('./pages/FAQPage').then((m) => ({ default: m.FAQPage })));
const TestimonialsPage = lazy(() => import('./pages/TestimonialsPage').then((m) => ({ default: m.TestimonialsPage })));
const LegalPolicyPage = lazy(() => import('./pages/LegalPolicyPage').then((m) => ({ default: m.LegalPolicyPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const BookingModal = lazy(() => import('./components/BookingModal').then((m) => ({ default: m.BookingModal })));
const SearchModal = lazy(() => import('./components/SearchModal').then((m) => ({ default: m.SearchModal })));
const SupportChatWidget = lazy(() => import('./components/SupportChatWidget').then((m) => ({ default: m.SupportChatWidget })));
const AmbientAudioPlayer = lazy(() => import('./components/AmbientAudioPlayer').then((m) => ({ default: m.AmbientAudioPlayer })));

const RouteFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="w-8 h-8 rounded-full border-2 border-amber-700 border-t-transparent animate-spin" aria-label="Loading page" />
  </div>
);

export default function App() {
  // Sync MySQL API data into localStorage on every page load
  useApiSync();

  const [currentPath, setCurrentPath] = useState<string>(
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingDefaultType, setBookingDefaultType] = useState<'Pooja' | 'Tour' | 'Destination' | 'General'>('Pooja');
  const [bookingDefaultName, setBookingDefaultName] = useState('');
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  useEffect(() => {
    // Apply persisted brand color palette on mount
    const settings = StoreService.getSettings();
    if (settings && settings.brandPalette) {
      applyBrandColorPalette(settings.brandPalette);
    }
  }, []);

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPath(window.location.pathname);
      window.scrollTo(0, 0);
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('aastha:locationchange', handleLocationChange);

    // Intercept client-side link clicks for smooth routing
    const handleLinkClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a');
      if (
        target &&
        target.href &&
        target.href.startsWith(window.location.origin) &&
        !target.getAttribute('target')
      ) {
        const url = new URL(target.href);
        let nextPathname = url.pathname;
        const coreHiRoutes = new Set(['/', '/pooja-services', '/faq']);
        const isHiRoute = currentPath === '/hi' || currentPath.startsWith('/hi/');
        const normalizedNext = nextPathname.length > 1 && nextPathname.endsWith('/') ? nextPathname.slice(0, -1) : nextPathname;
        const skipHiPrefix =
          nextPathname.startsWith('/hi') ||
          nextPathname.startsWith('/admin') ||
          nextPathname.startsWith('/dashboard') ||
          nextPathname.startsWith('/assets') ||
          !coreHiRoutes.has(normalizedNext);
        if (isHiRoute && !skipHiPrefix && !target.hasAttribute('data-no-hi-prefix')) {
          nextPathname = nextPathname === '/' ? '/hi' : `/hi${nextPathname}`;
        }
        if (nextPathname !== currentPath) {
          e.preventDefault();
          window.history.pushState({}, '', nextPathname + url.search);
          setCurrentPath(nextPathname);
          window.scrollTo(0, 0);
        }
      }
    };

    document.addEventListener('click', handleLinkClick);

    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('aastha:locationchange', handleLocationChange);
      document.removeEventListener('click', handleLinkClick);
    };
  }, [currentPath]);

  const handleOpenBooking = (type?: 'Pooja' | 'Tour' | 'Destination' | 'General', name?: string) => {
    if (type) setBookingDefaultType(type);
    if (name) setBookingDefaultName(name);
    else setBookingDefaultName('');
    setBookingModalOpen(true);
  };

  // Simple URL Route matching with canonical routing & 404 safety
  const renderCurrentView = () => {
    // Strip trailing slash and optional /hi language prefix
    const rawPath = currentPath.length > 1 && currentPath.endsWith('/')
      ? currentPath.slice(0, -1)
      : currentPath;
    const path = rawPath === '/hi' ? '/' : rawPath.startsWith('/hi/') ? rawPath.slice(3) : rawPath;

    if (path === '/' || path === '') {
      return (
        <HomePage
          onOpenBooking={handleOpenBooking}
          onOpenSearch={() => setSearchModalOpen(true)}
        />
      );
    }

    if (path === '/mool-shanti-pooja-ujjain' || path === '/pooja-services/mool-shanti-pooja' || path === '/pooja/mool-shanti-pooja') {
      return <PoojaDetailPage slug="mool-shanti-pooja-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/vish-yog-shanti-pooja-ujjain' || path === '/pooja-services/vish-yog-shanti-pooja' || path === '/pooja/vish-yog-shanti-pooja') {
      return <PoojaDetailPage slug="vish-yog-shanti-pooja-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/nakshatra-shanti-pooja-ujjain' || path === '/pooja-services/nakshatra-shanti-pooja' || path === '/pooja/nakshatra-shanti-pooja') {
      return <PoojaDetailPage slug="nakshatra-shanti-pooja-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/rudrabhishek-pooja-ujjain') {
      return <PoojaDetailPage slug="rudrabhishek-pooja-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/nagbali-pooja-ujjain') {
      return <PoojaDetailPage slug="nagbali-pooja-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/kumbh-vivah-ujjain') {
      return <PoojaDetailPage slug="kumbh-vivah-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/ark-vivah-ujjain') {
      return <PoojaDetailPage slug="ark-vivah-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/pitru-dosh-shanti-narayan-bali-ujjain' || path === '/narayan-bali-pooja-ujjain') {
      return <PoojaDetailPage slug="pitru-dosh-shanti-narayan-bali-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/guru-chandal-dosh-shanti-pooja-ujjain' || path === '/pooja-services/guru-chandal-dosh-shanti-pooja-ujjain' || path === '/pooja/guru-chandal-dosh-shanti-pooja-ujjain') {
      return <PoojaDetailPage slug="guru-chandal-dosh-shanti-pooja-ujjain" onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/pooja-services' || path === '/poojas' || path === '/pooja') {
      return <PoojaListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/pooja-services/')) {
      const slug = path.replace('/pooja-services/', '').trim();
      if (slug) return <PoojaDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <PoojaListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/pooja/')) {
      const rawSlug = path.replace('/pooja/', '').trim();
      const poojaAliases: Record<string, string> = {
        'bhat-pooja-mangalnath': 'bhat-pooja-mangalnath-ujjain',
        'angarak-dosh': 'angarak-dosh-pooja-ujjain',
        'bhat-pooja-angareshwar': 'bhat-pooja-angareshwar-ujjain',
      };
      const slug = poojaAliases[rawSlug] || rawSlug;
      if (slug) return <PoojaDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <PoojaListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/poojas/')) {
      const slug = path.replace('/poojas/', '').trim();
      if (slug) return <PoojaDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <PoojaListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/spiritual-tours' || path === '/tours' || path === '/tour') {
      return <TourListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/spiritual-tours/')) {
      const slug = path.replace('/spiritual-tours/', '').trim();
      if (slug) return <TourDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <TourListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/tours/')) {
      const slug = path.replace('/tours/', '').trim();
      if (slug) return <TourDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <TourListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/tour/')) {
      const slug = path.replace('/tour/', '').trim();
      if (slug) return <TourDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <TourListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/destinations') {
      return <DestinationListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path.startsWith('/destinations/')) {
      const slug = path.replace('/destinations/', '').trim();
      if (slug === 'varanasi') {
        return <TourDetailPage slug="varanasi-prayagraj-ayodhya-tour-package" onOpenBooking={handleOpenBooking} />;
      }
      if (slug) return <DestinationDetailPage slug={slug} onOpenBooking={handleOpenBooking} />;
      return <DestinationListingPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/blog') {
      return <BlogListingPage />;
    }

    if (path.startsWith('/blog/')) {
      const rawSlug = path.replace('/blog/', '').trim();
      const slug =
        rawSlug === 'mangalnath-bhat-pooja-ujjain-guide'
          ? 'mangalnath-bhat-pooja-mangal-dosh-remedy-guide'
          : rawSlug;
      if (slug) return <BlogDetailPage slug={slug} />;
      return <BlogListingPage />;
    }

    if (path === '/about-us' || path === '/why-choose-us') {
      return <AboutPage onOpenBooking={() => handleOpenBooking('General')} />;
    }

    if (path === '/contact') {
      return <ContactPage />;
    }

    if (path === '/faq') {
      return <FAQPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/testimonials') {
      return <TestimonialsPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/privacy-policy') {
      return <LegalPolicyPage defaultTab="privacy" />;
    }

    if (path === '/terms-and-conditions') {
      return <LegalPolicyPage defaultTab="terms" />;
    }

    if (path === '/disclaimer') {
      return <LegalPolicyPage defaultTab="disclaimer" />;
    }

    if (path === '/refund-cancellation-policy') {
      return <LegalPolicyPage defaultTab="refund" />;
    }

    if (path === '/how-it-works') {
      return <LegalPolicyPage defaultTab="how-it-works" />;
    }

    if (path === '/saved-items') {
      return <SavedItemsPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/gallery' || path === '/photos' || path === '/photo-gallery') {
      return <GalleryPage onOpenBooking={handleOpenBooking} />;
    }

    if (path === '/site-map' || path === '/sitemap') {
      return <HTMLSitemapPage />;
    }

    if (path.startsWith('/admin') || path.startsWith('/dashboard')) {
      return <AdminPage defaultPath={path} />;
    }

    // High-performance 404 handler to eliminate Soft 404 penalties
    return <NotFoundPage onOpenBooking={handleOpenBooking} />;
  };

  const isAdminRoute = currentPath.startsWith('/admin') || currentPath.startsWith('/dashboard');

  return (
    <ThemeProvider>
      <LanguageProvider>
        {isAdminRoute ? (
          // DEDICATED ADMIN WORKSPACE (No Public Header, Footer, Audio Player, or Chat Widget)
          <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-sans selection:bg-amber-200 dark:selection:bg-amber-900/60 selection:text-stone-900 dark:selection:text-amber-100">
            <Suspense fallback={<RouteFallback />}>
              {renderCurrentView()}
            </Suspense>
          </div>
        ) : (
          // PUBLIC WEBSITE LAYOUT (Navbar + Main Content + Footer + Interactive Modals)
          <div className="min-h-screen bg-[#F9F8F6] dark:bg-[#121110] text-[#121212] dark:text-[#F4F1EA] flex flex-col font-sans selection:bg-amber-200 dark:selection:bg-amber-900/60 selection:text-stone-900 dark:selection:text-amber-100 transition-colors duration-300">
            {/* Sticky Top Header Navigation */}
            <Navbar
              onOpenBooking={() => handleOpenBooking('General')}
              onOpenSearch={() => setSearchModalOpen(true)}
            />

            {/* Main Page Body */}
            <main className="flex-1 pb-16 lg:pb-0 overflow-x-hidden">
              <PageTransition routeKey={currentPath}>
                <Suspense fallback={<RouteFallback />}>
                  {renderCurrentView()}
                </Suspense>
              </PageTransition>
            </main>

            {/* Footer */}
            <Footer />

            {/* Sticky Mobile Navigation CTA bar */}
            <MobileStickyCTA onOpenBooking={() => handleOpenBooking('General')} />

            {/* Audio Atmosphere Player */}
            <Suspense fallback={null}>
              <AmbientAudioPlayer />
            </Suspense>

            {/* Modals (mounted on demand) */}
            {bookingModalOpen && (
              <Suspense fallback={null}>
                <BookingModal
                  isOpen={bookingModalOpen}
                  onClose={() => setBookingModalOpen(false)}
                  defaultServiceType={bookingDefaultType}
                  defaultServiceName={bookingDefaultName}
                />
              </Suspense>
            )}

            {searchModalOpen && (
              <Suspense fallback={null}>
                <SearchModal
                  isOpen={searchModalOpen}
                  onClose={() => setSearchModalOpen(false)}
                />
              </Suspense>
            )}

            {/* Floating Support Chat Widget */}
            <Suspense fallback={null}>
              <SupportChatWidget onOpenBooking={handleOpenBooking} />
            </Suspense>
          </div>
        )}
      </LanguageProvider>
    </ThemeProvider>
  );
}
