import { PoojaService } from '../types';
import {
  initialSiteSettings,
  initialPoojaCategories,
  initialPoojasPart1,
} from './initialCoreAndPoojas1';
import { initialPoojasPart2 } from './initialPoojasPart2';
import { initialTours } from './initialToursData';
import {
  initialDestinations,
  initialBlogPosts,
  initialFAQs,
  initialTestimonials,
  initialGalleryItems,
  initialDarshanItems,
} from './initialGuidesAndBlogs';

export const initialPoojas: PoojaService[] = [
  ...initialPoojasPart1,
  ...initialPoojasPart2,
];

export {
  initialSiteSettings,
  initialPoojaCategories,
  initialTours,
  initialDestinations,
  initialBlogPosts,
  initialFAQs,
  initialTestimonials,
  initialGalleryItems,
  initialDarshanItems,
};
