import { Product } from '../types';
import { resolveProductImage } from './productImages';

export interface PreparedVisualImage {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
}

export interface VisualSearchResult {
  previewUrl: string;
  detectedProduct: string;
  matchedProductIds: string[];
  matchSummary: string;
}

/**
 * Resizes and compresses any uploaded or camera-captured image on canvas
 * so visual search stays fast and lightweight across web & mobile APK.
 */
export function prepareImageForVisualSearch(file: File): Promise<PreparedVisualImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Invalid image data.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.onload = () => {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round((img.width || 320) * scale));
        const targetH = Math.max(1, Math.round((img.height || 320) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        resolve({
          dataUrl,
          base64,
          mimeType: 'image/jpeg'
        });
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

interface ImageSignature {
  dhash: number[];
  rgbBuckets: number[];
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

async function computeImageSignature(src: string): Promise<ImageSignature | null> {
  try {
    const img = await loadImageElement(src);
    const w = 17;
    const h = 16;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const grays: number[] = [];
    const rgbBuckets = new Array(27).fill(0); // 3x3x3 quantized RGB histogram
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        grays.push(0.299 * r + 0.587 * g + 0.114 * b);

        const rb = Math.min(2, Math.floor(r / 86));
        const gb = Math.min(2, Math.floor(g / 86));
        const bb = Math.min(2, Math.floor(b / 86));
        rgbBuckets[rb * 9 + gb * 3 + bb] += 1;
      }
    }

    const dhash: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w - 1; x++) {
        const left = grays[y * w + x];
        const right = grays[y * w + x + 1];
        dhash.push(left > right ? 1 : 0);
      }
    }

    const norm = Math.sqrt(rgbBuckets.reduce((acc, v) => acc + v * v, 0)) || 1;
    return {
      dhash,
      rgbBuckets: rgbBuckets.map((v) => v / norm)
    };
  } catch {
    return null;
  }
}

function compareSignatures(a: ImageSignature, b: ImageSignature): number {
  let matchingBits = 0;
  for (let i = 0; i < a.dhash.length; i++) {
    if (a.dhash[i] === b.dhash[i]) matchingBits++;
  }
  const hashSim = matchingBits / Math.max(1, a.dhash.length);

  let dot = 0;
  for (let i = 0; i < a.rgbBuckets.length; i++) {
    dot += a.rgbBuckets[i] * b.rgbBuckets[i];
  }
  return hashSim * 0.65 + dot * 0.35;
}

/**
 * Offline APK visual matcher using canvas perceptual dHash + RGB color histogram.
 * Used exclusively when the native Android APK is running in offline local mode.
 */
export async function matchCatalogVisuallyOffline(
  queryDataUrl: string,
  catalog: Product[]
): Promise<Omit<VisualSearchResult, 'previewUrl'>> {
  const querySig = await computeImageSignature(queryDataUrl);
  if (!querySig) {
    return {
      detectedProduct: 'Uploaded Image',
      matchedProductIds: [],
      matchSummary: 'Could not analyze image pixels offline.'
    };
  }

  const scored: { id: string; title: string; score: number }[] = [];
  for (const product of catalog) {
    const sig = await computeImageSignature(resolveProductImage(product.image));
    if (!sig) continue;
    const score = compareSignatures(querySig, sig);
    if (score >= 0.72) {
      scored.push({ id: product.id, title: product.title, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const matchedProductIds = scored.slice(0, 6).map((s) => s.id);

  return {
    detectedProduct: scored[0]?.title || 'Uploaded Photo',
    matchedProductIds,
    matchSummary:
      matchedProductIds.length > 0
        ? `Found ${matchedProductIds.length} visually matching product(s) in our catalog.`
        : 'No matching product found in our store catalog.'
  };
}
