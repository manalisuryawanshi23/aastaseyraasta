export const DEFAULT_WHATSAPP_NUMBER = '919516355155';
export const VERIFIED_GOOGLE_BUSINESS_URL = 'https://share.google/K9C4Q4j0IYF7hrtLj';

/**
 * Normalizes a phone/WhatsApp number for wa.me links by stripping formatting
 * and ensuring the India country code (91) prefix for 10-digit numbers.
 */
export function normalizeWhatsAppNumber(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) {
    return DEFAULT_WHATSAPP_NUMBER;
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Formats a WhatsApp number for human-readable UI display (e.g. +91 9516355155).
 */
export function formatWhatsAppDisplay(raw?: string | null): string {
  const normalized = normalizeWhatsAppNumber(raw);
  if (normalized.startsWith('91') && normalized.length === 12) {
    return `+91 ${normalized.slice(2)}`;
  }
  return `+${normalized}`;
}

export interface BuildWhatsAppUrlOptions {
  phone?: string | null;
  text?: string | null;
  encodedText?: string | null;
  serviceName?: string | null;
  serviceType?: string | null;
  language?: 'en' | 'hi';
}

/**
 * Builds a compliant https://wa.me/<countrycode><number> URL, preserving any
 * explicit ?text= message or prefilling the selected service name when given.
 */
export function buildWhatsAppUrl(options: BuildWhatsAppUrlOptions = {}): string {
  const phone = normalizeWhatsAppNumber(options.phone);
  const baseUrl = `https://wa.me/${phone}`;

  const rawText = options.text?.trim();
  if (rawText) {
    return `${baseUrl}?text=${encodeURIComponent(rawText)}`;
  }

  const preEncoded = options.encodedText?.trim();
  if (preEncoded) {
    return `${baseUrl}?text=${preEncoded}`;
  }

  const serviceName = options.serviceName?.trim();
  if (serviceName) {
    const typeLabel = options.serviceType?.trim();
    const message =
      options.language === 'hi'
        ? `नमस्ते, मुझे ${serviceName}${typeLabel ? ` (${typeLabel})` : ''} के बारे में बुकिंग जानकारी चाहिए।`
        : `Namaste, I want to enquire about booking ${serviceName}${typeLabel ? ` (${typeLabel})` : ''}.`;
    return `${baseUrl}?text=${encodeURIComponent(message)}`;
  }

  return baseUrl;
}
