import smartwatchImg from '../assets/images/ecommerce_smartwatch_pro_1796305014620.jpg';
import earbudsImg from '../assets/images/ecommerce_earbuds_anc_1796305014448.jpg';
import backpackImg from '../assets/images/ecommerce_urban_backpack_1796305015127.jpg';
import sneakersImg from '../assets/images/ecommerce_running_sneakers_1796305015830.jpg';
import keyboardImg from '../assets/images/ecommerce_mechanical_keyboard_1796305015528.jpg';
import { getRemoteApiBaseUrl, isCapacitorNative } from './apiTransport';
import { Product } from '../types';

const GENERATED_IMAGE_MAP: Record<string, string> = {
  '/src/assets/images/ecommerce_smartwatch_pro_1796305014620.jpg': smartwatchImg,
  '/src/assets/images/ecommerce_earbuds_anc_1796305014448.jpg': earbudsImg,
  '/src/assets/images/ecommerce_urban_backpack_1796305015127.jpg': backpackImg,
  '/src/assets/images/ecommerce_running_sneakers_1796305015830.jpg': sneakersImg,
  '/src/assets/images/ecommerce_mechanical_keyboard_1796305015528.jpg': keyboardImg
};

export const PRODUCT_IMAGE_PRESETS = [
  {
    label: 'AMOLED Smartwatch',
    key: '/src/assets/images/ecommerce_smartwatch_pro_1796305014620.jpg',
    preview: smartwatchImg
  },
  {
    label: 'ANC Wireless Earbuds',
    key: '/src/assets/images/ecommerce_earbuds_anc_1796305014448.jpg',
    preview: earbudsImg
  },
  {
    label: 'Urban Laptop Backpack',
    key: '/src/assets/images/ecommerce_urban_backpack_1796305015127.jpg',
    preview: backpackImg
  },
  {
    label: 'Running Sneakers',
    key: '/src/assets/images/ecommerce_running_sneakers_1796305015830.jpg',
    preview: sneakersImg
  },
  {
    label: 'Mechanical Keyboard',
    key: '/src/assets/images/ecommerce_mechanical_keyboard_1796305015528.jpg',
    preview: keyboardImg
  }
];

export function resolveProductMediaUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/uploads/') && isCapacitorNative()) {
    const base = getRemoteApiBaseUrl();
    if (base) return `${base}${trimmed}`;
  }
  return trimmed;
}

export function resolveProductImage(rawUrl?: string): string {
  if (!rawUrl) return smartwatchImg;
  const trimmed = rawUrl.trim();
  if (GENERATED_IMAGE_MAP[trimmed]) {
    return GENERATED_IMAGE_MAP[trimmed];
  }
  return resolveProductMediaUrl(trimmed) || smartwatchImg;
}

export function getProductGalleryImages(product?: Pick<Product, 'image' | 'images'> | null): string[] {
  if (!product) return [];
  const rawList: string[] = [];
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      if (typeof img === 'string' && img.trim()) {
        rawList.push(img.trim());
      }
    }
  }
  if (typeof product.image === 'string' && product.image.trim() && !rawList.includes(product.image.trim())) {
    rawList.unshift(product.image.trim());
  }
  return Array.from(new Set(rawList)).slice(0, 8);
}
