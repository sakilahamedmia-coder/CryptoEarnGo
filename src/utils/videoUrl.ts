export const DEFAULT_VIDEO_THUMBNAIL = '/assets/aistudio/1796299890357_ba019587.jpg';

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts the 11-character YouTube video ID from standard watch links,
 * youtu.be short links, Shorts, Live, Embed, or music.youtube URLs.
 */
export function extractYouTubeVideoId(rawUrl?: string | null): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;

  if (YOUTUBE_ID_REGEX.test(raw)) {
    return raw;
  }

  let normalized = raw;
  if (/^(www\.)?(youtube\.com|m\.youtube\.com|music\.youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return YOUTUBE_ID_REGEX.test(seg) ? seg : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam.trim())) {
        return vParam.trim();
      }

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0].toLowerCase())) {
        const candidate = parts[1];
        if (YOUTUBE_ID_REGEX.test(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // Fallback regex extraction for partial or malformed URLs
    const match = raw.match(
      /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
    );
    if (match?.[1] && YOUTUBE_ID_REGEX.test(match[1])) {
      return match[1];
    }
  }

  return null;
}

export function isYouTubeUrl(rawUrl?: string | null): boolean {
  return extractYouTubeVideoId(rawUrl) !== null;
}

export function getYouTubeEmbedUrl(rawUrl?: string | null, autoplay = true): string | null {
  const id = extractYouTubeVideoId(rawUrl);
  if (!id) return null;
  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    rel: '0',
    playsinline: '1',
    modestbranding: '1'
  });
  return `https://www.youtube.com/embed/${id}?${params.toString()}`;
}

export function getYouTubeThumbnailUrl(rawUrl?: string | null): string | null {
  const id = extractYouTubeVideoId(rawUrl);
  if (!id) return null;
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function resolveVideoThumbnailUrl(
  videoUrl?: string | null,
  customThumbnail?: string | null
): string {
  const trimmedThumb = String(customThumbnail || '').trim();
  const ytThumb = getYouTubeThumbnailUrl(videoUrl);

  if (
    trimmedThumb &&
    trimmedThumb !== DEFAULT_VIDEO_THUMBNAIL
  ) {
    // If thumbnail was auto-generated from another YouTube URL and doesn't match the current video, prefer current YouTube thumb
    if (ytThumb && /^https:\/\/img\.youtube\.com\/vi\/[a-zA-Z0-9_-]{11}\//i.test(trimmedThumb)) {
      return ytThumb;
    }
    return trimmedThumb;
  }

  if (ytThumb) {
    return ytThumb;
  }

  return trimmedThumb || DEFAULT_VIDEO_THUMBNAIL;
}
