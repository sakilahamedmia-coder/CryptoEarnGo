import React, { useRef, useState } from 'react';
import {
  Upload,
  ImagePlus,
  Video,
  X,
  ArrowLeft,
  ArrowRight,
  Star,
  Loader2,
  Link2,
  ChevronDown,
  ChevronUp,
  AlertCircle
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  PRODUCT_IMAGE_PRESETS,
  resolveProductImage,
  resolveProductMediaUrl
} from '../../utils/productImages';

interface ProductMediaUploaderProps {
  images: string[];
  video?: string | null;
  onChange: (next: { images: string[]; video: string | null }) => void;
  onUploadingChange?: (uploading: boolean) => void;
}

const MAX_IMAGES = 8;

export const ProductMediaUploader: React.FC<ProductMediaUploaderProps> = ({
  images,
  video,
  onChange,
  onUploadingChange
}) => {
  const { uploadAdminMedia, addToast } = useApp();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const [imageUploadStatus, setImageUploadStatus] = useState<{
    current: number;
    total: number;
    percent: number;
  } | null>(null);
  const [videoUploadPercent, setVideoUploadPercent] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showFallbackTools, setShowFallbackTools] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState('');

  const updateUploadingFlag = (imgBusy: boolean, vidBusy: boolean) => {
    onUploadingChange?.(imgBusy || vidBusy);
  };

  const handleImageFilesSelected = async (fileList: FileList | File[]) => {
    const picked = Array.from(fileList).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name));
    if (picked.length === 0) {
      setUploadError('Please select valid image files (JPG, PNG, WEBP, or GIF).');
      return;
    }

    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      addToast(`Maximum ${MAX_IMAGES} photos allowed per product.`, 'info');
      return;
    }

    const batch = picked.slice(0, remainingSlots);
    if (picked.length > remainingSlots) {
      addToast(`Only the first ${remainingSlots} image(s) were added (max ${MAX_IMAGES}).`, 'info');
    }

    setUploadError(null);
    updateUploadingFlag(true, videoUploadPercent !== null);
    let nextImages = [...images];

    try {
      for (let i = 0; i < batch.length; i += 1) {
        const file = batch[i];
        setImageUploadStatus({ current: i + 1, total: batch.length, percent: 5 });
        const result = await uploadAdminMedia(file, (pct) => {
          setImageUploadStatus({ current: i + 1, total: batch.length, percent: pct });
        });
        if (result.success && result.url) {
          if (!nextImages.includes(result.url)) {
            nextImages = [...nextImages, result.url].slice(0, MAX_IMAGES);
            onChange({ images: nextImages, video: video ?? null });
          }
        } else {
          setUploadError(result.error || `Failed to upload ${file.name}`);
          addToast(result.error || `Failed to upload ${file.name}`, 'error');
        }
      }
    } finally {
      setImageUploadStatus(null);
      updateUploadingFlag(false, videoUploadPercent !== null);
    }
  };

  const handleVideoFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|ogg)$/i.test(file.name)) {
      setUploadError('Please select a valid video file (MP4, WebM, or MOV).');
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      setUploadError('Video file must be under 30 MB.');
      addToast('Video file is too large (max 30 MB).', 'error');
      return;
    }

    setUploadError(null);
    setVideoUploadPercent(1);
    updateUploadingFlag(imageUploadStatus !== null, true);

    try {
      const result = await uploadAdminMedia(file, (pct) => {
        setVideoUploadPercent(pct);
      });
      if (result.success && result.url) {
        onChange({ images, video: result.url });
        addToast('Product video uploaded!', 'success');
      } else {
        setUploadError(result.error || 'Video upload failed.');
        addToast(result.error || 'Video upload failed.', 'error');
      }
    } finally {
      setVideoUploadPercent(null);
      updateUploadingFlag(imageUploadStatus !== null, false);
    }
  };

  const handleRemoveImage = (index: number) => {
    const next = images.filter((_, idx) => idx !== index);
    onChange({ images: next, video: video ?? null });
  };

  const handleMoveImage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({ images: next, video: video ?? null });
  };

  const handleMakeCover = (index: number) => {
    if (index <= 0 || index >= images.length) return;
    const next = [...images];
    const [picked] = next.splice(index, 1);
    next.unshift(picked);
    onChange({ images: next, video: video ?? null });
  };

  const handleAddExternalUrl = () => {
    const cleaned = customUrlInput.trim();
    if (!cleaned) return;
    if (images.length >= MAX_IMAGES) {
      addToast(`Maximum ${MAX_IMAGES} images allowed.`, 'info');
      return;
    }
    if (!images.includes(cleaned)) {
      onChange({ images: [...images, cleaned], video: video ?? null });
    }
    setCustomUrlInput('');
  };

  const handleSelectPreset = (presetKey: string) => {
    if (images.includes(presetKey)) {
      const idx = images.indexOf(presetKey);
      handleMakeCover(idx);
      return;
    }
    if (images.length >= MAX_IMAGES) {
      const next = [presetKey, ...images.slice(0, MAX_IMAGES - 1)];
      onChange({ images: next, video: video ?? null });
      return;
    }
    onChange({ images: [presetKey, ...images], video: video ?? null });
  };

  const resolvedVideoSrc = video ? resolveProductMediaUrl(video) : '';

  return (
    <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
            <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
            <span>Product Photos &amp; Video (Direct Phone Upload)</span>
          </span>
          <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
            {images.length}/{MAX_IMAGES} photos {video ? '· 1 video attached' : '· Optional product video'}
          </p>
        </div>
      </div>

      {/* Hidden Multiple Photo Input & Single Video Input */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/*"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImageFilesSelected(e.target.files);
          }
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          void handleVideoFileSelected(picked);
        }}
        className="hidden"
      />

      {/* Daraz-style Multi-Photo Dropzone + Grid */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingImages(true);
        }}
        onDragLeave={() => setIsDraggingImages(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingImages(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            void handleImageFilesSelected(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed p-3 transition-colors space-y-3 ${
          isDraggingImages
            ? 'border-amber-400 bg-amber-500/10'
            : 'border-slate-700 bg-slate-900/60'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-[11px] text-slate-300">
            Select multiple photos at once from phone gallery or drop them here.
          </div>
          <button
            type="button"
            disabled={imageUploadStatus !== null || images.length >= MAX_IMAGES}
            onClick={() => imageInputRef.current?.click()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-[11px] flex items-center justify-center gap-1.5 shrink-0 transition-colors"
          >
            {imageUploadStatus ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">
                  Uploading {imageUploadStatus.current}/{imageUploadStatus.total} ({imageUploadStatus.percent}%)
                </span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>Add Photos ({images.length}/{MAX_IMAGES})</span>
              </>
            )}
          </button>
        </div>

        {/* Uploaded Image Thumbnail Grid */}
        {images.length > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {images.map((imgUrl, idx) => {
              const isCover = idx === 0;
              return (
                <div
                  key={`${imgUrl}-${idx}`}
                  className={`relative rounded-xl overflow-hidden border bg-slate-950 aspect-square group ${
                    isCover ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-slate-800'
                  }`}
                >
                  <img
                    src={resolveProductImage(imgUrl)}
                    alt={`Product photo ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />

                  {isCover && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black uppercase tracking-wide flex items-center gap-0.5 shadow">
                      <Star className="w-2.5 h-2.5 fill-slate-950" />
                      <span>Cover</span>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRemoveImage(idx)}
                    aria-label="Remove photo"
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-950/90 hover:bg-rose-600 text-white flex items-center justify-center border border-slate-700 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>

                  {/* Bottom Reorder / Make Cover Bar */}
                  <div className="absolute inset-x-0 bottom-0 bg-slate-950/85 backdrop-blur-xs px-1 py-1 flex items-center justify-between gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveImage(idx, -1)}
                      aria-label="Move left"
                      className="p-1 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>

                    {!isCover ? (
                      <button
                        type="button"
                        onClick={() => handleMakeCover(idx)}
                        className="text-[9px] font-bold text-amber-400 hover:underline px-1 truncate"
                      >
                        Set Cover
                      </button>
                    ) : (
                      <span className="text-[9px] font-semibold text-slate-400">Main</span>
                    )}

                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => handleMoveImage(idx, 1)}
                      aria-label="Move right"
                      className="p-1 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Product Video Picker + Live Preview */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Video className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-white truncate">
                Product Video (Optional · Max 30 MB)
              </div>
              <div className="text-[10px] text-slate-400">
                MP4, WebM or phone recording directly from gallery
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={videoUploadPercent !== null}
            onClick={() => videoInputRef.current?.click()}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sky-300 border border-slate-700 font-bold text-[11px] flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {videoUploadPercent !== null ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">{videoUploadPercent}%</span>
              </>
            ) : (
              <>
                <Video className="w-3.5 h-3.5" />
                <span>{video ? 'Replace Video' : 'Select Video'}</span>
              </>
            )}
          </button>
        </div>

        {videoUploadPercent !== null && (
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-150"
              style={{ width: `${Math.min(100, Math.max(5, videoUploadPercent))}%` }}
            />
          </div>
        )}

        {resolvedVideoSrc && (
          <div className="relative rounded-xl overflow-hidden bg-black border border-slate-800">
            <video
              key={resolvedVideoSrc}
              src={resolvedVideoSrc}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-44 object-contain"
            />
            <button
              type="button"
              onClick={() => onChange({ images, video: null })}
              className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-slate-950/90 hover:bg-rose-600 text-white text-[10px] font-bold border border-slate-700 flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              <span>Remove</span>
            </button>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 text-[11px] text-rose-300">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Optional Collapsed Studio Presets / URL Drawer */}
      <div className="pt-1 border-t border-slate-800/80">
        <button
          type="button"
          onClick={() => setShowFallbackTools((v) => !v)}
          className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 flex items-center gap-1"
        >
          <Link2 className="w-3 h-3" />
          <span>Studio Presets &amp; Manual URL (Optional)</span>
          {showFallbackTools ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>

        {showFallbackTools && (
          <div className="mt-2.5 space-y-2">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={customUrlInput}
                onChange={(e) => setCustomUrlInput(e.target.value)}
                placeholder="https://... (optional external photo URL)"
                className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={handleAddExternalUrl}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-[11px]"
              >
                Add
              </button>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {PRODUCT_IMAGE_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleSelectPreset(preset.key)}
                  className={`shrink-0 rounded-lg border p-1 flex items-center space-x-1.5 text-[10px] transition-colors ${
                    images[0] === preset.key
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <img
                    src={preset.preview}
                    alt={preset.label}
                    className="w-5 h-5 rounded object-cover"
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
