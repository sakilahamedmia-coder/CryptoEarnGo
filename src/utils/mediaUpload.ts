export async function compressProductImageFile(
  file: File,
  maxDimension = 1080,
  quality = 0.82
): Promise<{ blob: Blob; mimeType: string; fileName: string }> {
  const cleanBaseName =
    file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'product';

  // Keep small animated GIFs intact
  if (file.type === 'image/gif' && file.size <= 1_500_000) {
    return {
      blob: file,
      mimeType: 'image/gif',
      fileName: `${cleanBaseName}.gif`
    };
  }

  if (typeof document === 'undefined') {
    return {
      blob: file,
      mimeType: file.type || 'image/jpeg',
      fileName: `${cleanBaseName}.jpg`
    };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    const finishFallback = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({
        blob: file,
        mimeType: file.type || 'image/jpeg',
        fileName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || `${cleanBaseName}.jpg`
      });
    };

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (!width || !height) {
          finishFallback();
          return;
        }
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDimension) / width));
            width = maxDimension;
          } else {
            width = Math.max(1, Math.round((width * maxDimension) / height));
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finishFallback();
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (outBlob) => {
            URL.revokeObjectURL(objectUrl);
            if (!outBlob) {
              resolve({
                blob: file,
                mimeType: file.type || 'image/jpeg',
                fileName: `${cleanBaseName}.jpg`
              });
              return;
            }
            resolve({
              blob: outBlob,
              mimeType: 'image/jpeg',
              fileName: `${cleanBaseName}.jpg`
            });
          },
          'image/jpeg',
          quality
        );
      } catch {
        finishFallback();
      }
    };

    img.onerror = finishFallback;
    img.src = objectUrl;
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsDataURL(blob);
  });
}
