import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { PRODUCT_IMAGE_PRESETS, resolveProductImage, getProductGalleryImages } from '../../utils/productImages';
import { ProductMediaUploader } from './ProductMediaUploader';
import {
  ShoppingBag,
  Plus,
  Edit2,
  Trash2,
  X,
  Search,
  Truck,
  Save,
  MessageSquare,
  Star,
  CheckCircle,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Video,
  Images
} from 'lucide-react';
import { Product, ProductCustomOptionGroup } from '../../types';

interface OptionDraftRow {
  name: string;
  valuesText: string;
}

export const AdminProducts: React.FC = () => {
  const {
    products,
    productComments,
    settings,
    saveProduct,
    deleteProduct,
    deleteProductComment,
    updateSettings,
    addToast
  } = useApp();

  const [search, setSearch] = useState('');
  const [editingProduct, setEditingProduct] = useState<
    (Omit<Partial<Product>, 'deliveryCharge' | 'originalPrice' | 'video'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
      video?: string | null;
    }) | null
  >(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [originalPriceInput, setOriginalPriceInput] = useState<string>('');
  const [deliveryChargeInput, setDeliveryChargeInput] = useState<string>('');
  const [featuresInput, setFeaturesInput] = useState<string>('');
  const [customOptionsDraft, setCustomOptionsDraft] = useState<OptionDraftRow[]>([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [viewingCommentsProduct, setViewingCommentsProduct] = useState<Product | null>(null);

  const [globalDeliveryCharge, setGlobalDeliveryCharge] = useState<string>(
    settings?.productDeliveryCharge !== undefined ? String(settings.productDeliveryCharge) : '2'
  );
  const [isSavingGlobalDelivery, setIsSavingGlobalDelivery] = useState(false);

  useEffect(() => {
    if (settings?.productDeliveryCharge !== undefined) {
      setGlobalDeliveryCharge(String(settings.productDeliveryCharge));
    }
  }, [settings?.productDeliveryCharge]);

  const filteredProducts = products.filter(
    (p) =>
      !p.sellerId &&
      (p.title.toLowerCase().includes(search.toLowerCase()) ||
        p.category.toLowerCase().includes(search.toLowerCase()))
  );

  const openEditModal = (product: Product) => {
    const galleryImages = getProductGalleryImages(product);
    setEditingProduct({
      ...product,
      images: galleryImages,
      image: galleryImages[0] || product.image,
      video: product.video || null
    });
    setIsUploadingMedia(false);
    setOriginalPriceInput(
      typeof product.originalPrice === 'number' &&
        Number.isFinite(product.originalPrice) &&
        product.originalPrice > product.price
        ? String(product.originalPrice)
        : ''
    );
    setDeliveryChargeInput(
      typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge)
        ? String(product.deliveryCharge)
        : ''
    );
    setFeaturesInput(Array.isArray(product.features) ? product.features.join('\n') : '');
    setCustomOptionsDraft(
      Array.isArray(product.customOptions)
        ? product.customOptions.map((g) => ({
            name: g.name,
            valuesText: g.values.join(', ')
          }))
        : []
    );
  };

  const handleOpenAdd = () => {
    setEditingProduct({
      title: '',
      description: '',
      price: 25,
      category: 'Electronics',
      stock: 50,
      image: PRODUCT_IMAGE_PRESETS[0].key,
      images: [PRODUCT_IMAGE_PRESETS[0].key],
      video: null,
      isAvailable: true,
      features: ['Premium Quality', 'Home Delivery Available', 'Verified Warranty']
    });
    setIsUploadingMedia(false);
    setOriginalPriceInput('35');
    setDeliveryChargeInput('');
    setFeaturesInput('Premium Quality\nHome Delivery Available\nVerified Warranty');
    setCustomOptionsDraft([
      { name: 'Color', valuesText: 'Black, Silver, Blue' },
      { name: 'Size', valuesText: 'Standard, Large' }
    ]);
  };

  const handleAddOptionGroup = () => {
    if (customOptionsDraft.length >= 6) {
      addToast('Maximum 6 custom option groups allowed per product.', 'info');
      return;
    }
    setCustomOptionsDraft((prev) => [...prev, { name: '', valuesText: '' }]);
  };

  const handleUpdateOptionRow = (idx: number, field: 'name' | 'valuesText', val: string) => {
    setCustomOptionsDraft((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row))
    );
  };

  const handleRemoveOptionRow = (idx: number) => {
    setCustomOptionsDraft((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveGlobalDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.max(0, Math.min(10000, parseFloat(globalDeliveryCharge) || 0));
    setIsSavingGlobalDelivery(true);
    await updateSettings({ productDeliveryCharge: Number(parsed.toFixed(2)) });
    setIsSavingGlobalDelivery(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    if (isUploadingMedia) {
      addToast('Please wait for photos or video upload to finish.', 'info');
      return;
    }
    if (!editingProduct.title || !editingProduct.price) {
      addToast('Title and price are required', 'error');
      return;
    }

    const cleanImages = Array.isArray(editingProduct.images)
      ? editingProduct.images.filter((url) => typeof url === 'string' && url.trim().length > 0)
      : editingProduct.image
        ? [editingProduct.image]
        : [];

    if (cleanImages.length === 0) {
      addToast('Please upload or select at least 1 product photo.', 'error');
      return;
    }

    const parsedFeatures = featuresInput
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const parsedCustomOptions: ProductCustomOptionGroup[] = customOptionsDraft
      .map((row) => {
        const name = row.name.trim();
        const values = Array.from(
          new Set(
            row.valuesText
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
          )
        );
        return { name, values };
      })
      .filter((g) => g.name.length > 0 && g.values.length > 0);

    const trimmedDelivery = deliveryChargeInput.trim();
    const deliveryValue: number | null =
      trimmedDelivery === ''
        ? null
        : Math.max(0, Math.min(10000, Number((parseFloat(trimmedDelivery) || 0).toFixed(2))));

    const trimmedOriginal = originalPriceInput.trim();
    const originalPriceVal: number | null =
      trimmedOriginal === ''
        ? null
        : Number((parseFloat(trimmedOriginal) || 0).toFixed(2));

    await saveProduct({
      ...editingProduct,
      image: cleanImages[0],
      images: cleanImages,
      video: editingProduct.video ? editingProduct.video : null,
      features: parsedFeatures,
      customOptions: parsedCustomOptions,
      originalPrice: originalPriceVal,
      deliveryCharge: deliveryValue
    } as Partial<Product>);
    setEditingProduct(null);
  };

  const handleDelete = async (id: string) => {
    await deleteProduct(id);
    setDeleteConfirmId(null);
  };

  const defaultDeliveryVal =
    typeof settings?.productDeliveryCharge === 'number' && Number.isFinite(settings.productDeliveryCharge)
      ? settings.productDeliveryCharge
      : 2;

  const activeCommentsList = viewingCommentsProduct
    ? productComments.filter((c) => c.productId === viewingCommentsProduct.id)
    : [];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center space-x-2">
            <ShoppingBag className="w-6 h-6 text-amber-400" />
            <span>E-Commerce Catalog, Custom Options &amp; Delivery</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Manage product pricing, discount MRP, custom selectable options (color/size/edition), delivery charges, and customer reviews.
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center space-x-2 transition-all self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Product</span>
        </button>
      </div>

      {/* Global Delivery Charge Control */}
      <form
        onSubmit={handleSaveGlobalDelivery}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 shadow-lg"
      >
        <div className="flex items-start space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white">
              Global Product Delivery Charge (USDT)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Default delivery fee for <span className="text-slate-200 font-semibold">Full Payment</span> and{' '}
              <span className="text-slate-200 font-semibold">Delivery Charge Only (COD)</span> orders unless customized per product.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <div className="relative">
            <input
              type="number"
              min="0"
              max="10000"
              step="0.1"
              required
              value={globalDeliveryCharge}
              onChange={(e) => setGlobalDeliveryCharge(e.target.value)}
              className="w-32 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-black text-amber-400 tabular-nums focus:outline-none focus:border-amber-500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-500">
              USDT
            </span>
          </div>
          <button
            type="submit"
            disabled={isSavingGlobalDelivery}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center space-x-1.5 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSavingGlobalDelivery ? 'Saving...' : 'Save Delivery Charge'}</span>
          </button>
        </div>
      </form>

      {/* Search */}
      <div className="relative w-full sm:w-80">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products by title or category..."
          className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
        />
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredProducts.map((product) => {
          const effectiveDelivery =
            typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge)
              ? product.deliveryCharge
              : defaultDeliveryVal;
          const isCustomDelivery =
            typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge);
          const commentsForProduct = productComments.filter((c) => c.productId === product.id);
          const optionsList = Array.isArray(product.customOptions) ? product.customOptions : [];

          return (
            <div
              key={product.id}
              className={`bg-slate-900 border rounded-2xl overflow-hidden shadow-lg p-4 flex flex-col justify-between space-y-3 ${
                product.isAvailable === false ? 'border-rose-500/40 opacity-80' : 'border-slate-800'
              }`}
            >
              <div>
                <div className="relative h-40 w-full rounded-xl overflow-hidden bg-slate-950 mb-3">
                  <img
                    src={resolveProductImage(product.image)}
                    alt={product.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-950/90 text-amber-400 border border-amber-500/30">
                    {product.category}
                  </span>
                  <span
                    className={`absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      product.isAvailable === false
                        ? 'bg-rose-950/90 text-rose-300 border border-rose-500/40'
                        : 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
                    }`}
                  >
                    {product.isAvailable === false ? 'Hidden' : 'Active'}
                  </span>
                  {(getProductGalleryImages(product).length > 1 || product.video) && (
                    <span className="absolute bottom-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-950/85 text-slate-200 flex items-center gap-1.5 tabular-nums">
                      {getProductGalleryImages(product).length > 1 && (
                        <span className="flex items-center gap-1">
                          <Images className="w-3 h-3 text-amber-400" />
                          <span>{getProductGalleryImages(product).length}</span>
                        </span>
                      )}
                      {product.video && (
                        <span className="flex items-center gap-1 text-sky-300">
                          <Video className="w-3 h-3" />
                          <span>Video</span>
                        </span>
                      )}
                    </span>
                  )}
                  <span className="absolute bottom-2 right-2 text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900/90 text-slate-300">
                    Stock: {product.stock}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-white leading-snug">{product.title}</h3>
                <p className="text-xs text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                  {product.description}
                </p>

                {optionsList.length > 0 && (
                  <div className="mt-2 text-[11px] text-slate-400 space-y-0.5">
                    {optionsList.map((grp) => (
                      <div key={grp.name} className="truncate">
                        <span className="text-slate-300 font-semibold">{grp.name}:</span>{' '}
                        {grp.values.join(', ')}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2 tabular-nums">
                  <div>
                    <span className="text-slate-400 block text-[10px]">
                      {isCustomDelivery ? 'Delivery (Custom)' : 'Delivery (Global)'}
                    </span>
                    <span className="font-bold text-cyan-400">${effectiveDelivery.toFixed(2)} USDT</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 block text-[10px]">Custom Options</span>
                    <span className="font-bold text-white">{optionsList.length} group(s)</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] text-slate-400 block font-medium">Price (USDT)</span>
                    <div className="flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-base font-black text-amber-400">
                        ${product.price.toFixed(2)}
                      </span>
                      {typeof product.originalPrice === 'number' &&
                        product.originalPrice > product.price && (
                          <span className="text-xs text-slate-500 line-through">
                            ${product.originalPrice.toFixed(2)}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <button
                      onClick={() => setViewingCommentsProduct(product)}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors flex items-center space-x-1 border border-slate-700"
                      title="View & Moderate Reviews"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="tabular-nums">{commentsForProduct.length}</span>
                    </button>
                    <button
                      onClick={() => openEditModal(product)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors flex items-center space-x-1 border border-slate-700"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                      <span>Edit</span>
                    </button>
                    <button
                      onClick={() => setDeleteConfirmId(product.id)}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 transition-colors"
                      title="Delete Product"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* EDIT / ADD MODAL */}
      {editingProduct &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl flex flex-col max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-black text-white">
                {editingProduct.id ? 'Edit Product, Custom Options & Delivery' : 'Add New Product'}
              </h3>
              <button
                onClick={() => setEditingProduct(null)}
                className="text-slate-400 hover:text-white p-1 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Product Title
                </label>
                <input
                  type="text"
                  required
                  value={editingProduct.title || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, title: e.target.value })}
                  placeholder="e.g. AMOLED Smart Watch Pro"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    Sale Price (USDT)
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.01"
                    required
                    value={editingProduct.price || 0}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, price: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-amber-400 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    Original Price (Opt)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={originalPriceInput}
                    onChange={(e) => setOriginalPriceInput(e.target.value)}
                    placeholder="e.g. 39.00"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    Delivery (USDT)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={deliveryChargeInput}
                    onChange={(e) => setDeliveryChargeInput(e.target.value)}
                    placeholder={`Global ($${defaultDeliveryVal.toFixed(2)})`}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-cyan-400 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.category || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, category: e.target.value })
                    }
                    placeholder="e.g. Electronics"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    Stock Qty
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editingProduct.stock ?? 0}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        stock: parseInt(e.target.value) || 0
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    Store Status
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingProduct({
                        ...editingProduct,
                        isAvailable: editingProduct.isAvailable === false ? true : false
                      })
                    }
                    className={`w-full py-2 px-2 rounded-xl border text-xs font-bold flex items-center justify-center space-x-1 transition-colors ${
                      editingProduct.isAvailable === false
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    {editingProduct.isAvailable === false ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hidden</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Active</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Daraz-style Multi-Photo & Video Phone Uploader */}
              <ProductMediaUploader
                images={
                  Array.isArray(editingProduct.images)
                    ? editingProduct.images
                    : editingProduct.image
                      ? [editingProduct.image]
                      : []
                }
                video={editingProduct.video ?? null}
                onChange={({ images: nextImgs, video: nextVid }) =>
                  setEditingProduct((prev) =>
                    prev
                      ? {
                          ...prev,
                          images: nextImgs,
                          image: nextImgs[0] || '',
                          video: nextVid
                        }
                      : prev
                  )
                }
                onUploadingChange={setIsUploadingMedia}
              />

              {/* Custom Options / Variants Builder */}
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 flex items-center space-x-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                    <span>Custom Selectable Options (Color, Size, Model)</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleAddOptionGroup}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-[10px] flex items-center space-x-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Option</span>
                  </button>
                </div>

                {customOptionsDraft.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    No custom option groups configured. Add e.g. Color or Size so buyers can choose variants before ordering.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {customOptionsDraft.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => handleUpdateOptionRow(idx, 'name', e.target.value)}
                          placeholder="Option (e.g. Color)"
                          className="col-span-4 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          value={row.valuesText}
                          onChange={(e) => handleUpdateOptionRow(idx, 'valuesText', e.target.value)}
                          placeholder="Choices (comma separated)"
                          className="col-span-7 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveOptionRow(idx)}
                          className="col-span-1 p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 flex items-center justify-center"
                          title="Remove Option"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Product Description
                </label>
                <textarea
                  rows={3}
                  required
                  value={editingProduct.description || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, description: e.target.value })
                  }
                  placeholder="Describe specs, warranty, material, or delivery details..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  Highlights / Specifications (one per line)
                </label>
                <textarea
                  rows={3}
                  value={featuresInput}
                  onChange={(e) => setFeaturesInput(e.target.value)}
                  placeholder="Waterproof Design&#10;Cash on Delivery Available&#10;1 Year Replacement Warranty"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingMedia}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black shadow-md shadow-amber-500/20"
                >
                  {isUploadingMedia ? 'Uploading Media...' : 'Save & Sync to Store'}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}

      {/* PRODUCT COMMENTS MODERATION MODAL */}
      {viewingCommentsProduct &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white flex items-center space-x-2">
                  <MessageSquare className="w-4 h-4 text-cyan-400" />
                  <span>Reviews — {viewingCommentsProduct.title}</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {activeCommentsList.length} review{activeCommentsList.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                onClick={() => setViewingCommentsProduct(null)}
                className="text-slate-400 hover:text-white p-1 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5">
              {activeCommentsList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No customer reviews on this product yet.
                </div>
              ) : (
                activeCommentsList.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="rounded-xl bg-slate-950 border border-slate-800 p-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center space-x-2 flex-wrap">
                        <span className="text-xs font-bold text-white">{cmt.userName}</span>
                        {cmt.isVerified && <CheckCircle className="w-3.5 h-3.5 text-sky-400" />}
                        <span className="text-[10px] font-mono text-slate-500">{cmt.userId}</span>
                        <span className="text-[10px] text-amber-400 flex items-center space-x-0.5">
                          <Star className="w-3 h-3 fill-amber-400" />
                          <span>{cmt.rating}/5</span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed break-words">
                        {cmt.comment}
                      </p>
                      <div className="text-[10px] text-slate-500">
                        {new Date(cmt.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      onClick={() => deleteProductComment(cmt.id)}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 shrink-0"
                      title="Delete Review"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmId &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white">Delete Product?</h3>
            <p className="text-xs text-slate-400">
              Are you sure you want to delete this product? It will immediately disappear from the store.
            </p>
            <div className="flex space-x-2">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="flex-1 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs shadow-md"
              >
                Delete
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
