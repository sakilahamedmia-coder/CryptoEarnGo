import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  PRODUCT_IMAGE_PRESETS,
  resolveProductImage,
  resolveProductMediaUrl,
  getProductGalleryImages
} from '../../utils/productImages';
import { apiFetch, isUsingLocalNativeBackend } from '../../utils/apiTransport';
import {
  prepareImageForVisualSearch,
  matchCatalogVisuallyOffline,
  VisualSearchResult
} from '../../utils/visualSearch';
import {
  Search,
  ShoppingBag,
  CheckCircle,
  Package,
  ArrowRight,
  ArrowLeft,
  X,
  Layers,
  Truck,
  MapPin,
  Phone,
  User as UserIcon,
  MessageSquare,
  Star,
  Send,
  ShieldCheck,
  Wallet,
  Minus,
  Plus,
  Store,
  Clock,
  XCircle,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Camera,
  Upload,
  Loader2,
  AlertCircle,
  Copy,
  Check,
  ZoomIn,
  Mail,
  FileText,
  ChevronLeft,
  ChevronRight,
  Play,
  Video
} from 'lucide-react';
import { Product, OrderPaymentMode, ProductCustomOptionGroup } from '../../types';

async function copySellerTextReliably(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

interface OptionDraftRow {
  name: string;
  valuesText: string;
}

export const MobileProducts: React.FC = () => {
  const {
    products,
    focusedProductId,
    setFocusedProductId,
    userOrders,
    sellerOrders,
    productComments,
    settings,
    currentUser,
    buyProduct,
    addProductComment,
    fetchProductComments,
    fetchSellerOrders,
    saveSellerProduct,
    deleteSellerProduct,
    resolveSellerOrder,
    setIsAuthModalOpen,
    addToast,
    t,
    tr
  } = useApp();

  const isVerifiedSeller = Boolean(currentUser?.isVerified && currentUser?.status === 'active');

  const [activeTab, setActiveTab] = useState<'catalog' | 'orders' | 'seller'>('catalog');
  const [sellerSubTab, setSellerSubTab] = useState<'orders' | 'products'>('orders');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeMediaIndex, setActiveMediaIndex] = useState<number>(0);
  const [modalTab, setModalTab] = useState<'details' | 'checkout'>('details');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Custom options & quantity
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState<number>(1);

  // Checkout state
  const [paymentMode, setPaymentMode] = useState<OrderPaymentMode>('full');
  const [shippingFullName, setShippingFullName] = useState('');
  const [shippingPhone, setShippingPhone] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingPostalCode, setShippingPostalCode] = useState('');
  const [shippingNote, setShippingNote] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [isBuying, setIsBuying] = useState(false);
  const buyInFlightRef = useRef(false);
  const checkoutAttemptKeyRef = useRef('');

  const createCheckoutAttemptKey = () =>
    `ordreq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  // Review / comment state
  const [commentText, setCommentText] = useState('');
  const [commentRating, setCommentRating] = useState(5);
  const [commentError, setCommentError] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  // Verified Seller Hub state (strictly gated on isVerifiedSeller)
  const [editingSellerProduct, setEditingSellerProduct] = useState<
    (Omit<Partial<Product>, 'deliveryCharge' | 'originalPrice'> & {
      deliveryCharge?: number | null;
      originalPrice?: number | null;
    }) | null
  >(null);
  const [sellerOriginalPriceInput, setSellerOriginalPriceInput] = useState('');
  const [sellerDeliveryChargeInput, setSellerDeliveryChargeInput] = useState('');
  const [sellerFeaturesInput, setSellerFeaturesInput] = useState('');
  const [sellerCustomOptionsDraft, setSellerCustomOptionsDraft] = useState<OptionDraftRow[]>([]);
  const [isSavingSellerProduct, setIsSavingSellerProduct] = useState(false);
  const [deleteSellerConfirmId, setDeleteSellerConfirmId] = useState<string | null>(null);
  const [orderActionConfirm, setOrderActionConfirm] = useState<{
    orderId: string;
    action: 'complete' | 'cancel';
  } | null>(null);
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [copiedSellerField, setCopiedSellerField] = useState<string | null>(null);
  const [failedSellerImgIds, setFailedSellerImgIds] = useState<Record<string, boolean>>({});
  const [previewSellerOrderImg, setPreviewSellerOrderImg] = useState<{
    image: string;
    title: string;
    orderId: string;
  } | null>(null);

  const handleCopySellerField = async (key: string, value: string, label: string) => {
    if (!value) {
      addToast(tr(`${label} is empty.`, `${label} খালি আছে।`), 'warning');
      return;
    }
    const ok = await copySellerTextReliably(value);
    if (ok) {
      setCopiedSellerField(key);
      addToast(tr(`${label} copied!`, `${label} কপি হয়েছে!`), 'success');
      setTimeout(() => setCopiedSellerField((prev) => (prev === key ? null : prev)), 1800);
    } else {
      addToast(
        tr('Could not copy automatically. Please copy manually.', 'স্বয়ংক্রিয়ভাবে কপি করা যায়নি। অনুগ্রহ করে ম্যানুয়ালি কপি করুন।'),
        'warning'
      );
    }
  };

  // Daraz-style Visual Image Search state
  const [isVisualSearchOpen, setIsVisualSearchOpen] = useState(false);
  const [isVisualSearching, setIsVisualSearching] = useState(false);
  const [visualSearchPreview, setVisualSearchPreview] = useState<string | null>(null);
  const [visualSearchError, setVisualSearchError] = useState<string | null>(null);
  const [visualSearchResult, setVisualSearchResult] = useState<VisualSearchResult | null>(null);
  const visualCameraInputRef = useRef<HTMLInputElement>(null);
  const visualGalleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isVerifiedSeller && activeTab === 'seller') {
      setActiveTab('catalog');
      setEditingSellerProduct(null);
    }
  }, [isVerifiedSeller, activeTab]);

  useEffect(() => {
    if (isVerifiedSeller && activeTab === 'seller') {
      void fetchSellerOrders();
    }
  }, [isVerifiedSeller, activeTab, fetchSellerOrders]);

  useEffect(() => {
    if (!focusedProductId) return;
    const target = products.find((p) => p.id === focusedProductId && p.isAvailable !== false);
    if (target) {
      setActiveTab('catalog');
      const defaults: Record<string, string> = {};
      if (Array.isArray(target.customOptions)) {
        for (const grp of target.customOptions) {
          if (grp.name && Array.isArray(grp.values) && grp.values.length > 0) {
            defaults[grp.name] = grp.values[0];
          }
        }
      }
      setSelectedProduct(target);
      setActiveMediaIndex(0);
      setModalTab('details');
      setSelectedOptions(defaults);
      setQuantity(1);
      setPaymentMode('full');
      setShippingFullName(currentUser?.name || '');
      setShippingPhone('');
      setShippingCity('');
      setShippingAddress('');
      setShippingPostalCode('');
      setShippingNote('');
      setCheckoutError('');
      checkoutAttemptKeyRef.current = createCheckoutAttemptKey();
      setCommentText('');
      setCommentRating(5);
      setCommentError('');
      void fetchProductComments(target.id);
    }
    setFocusedProductId(null);
  }, [focusedProductId, products, currentUser?.name, fetchProductComments, setFocusedProductId]);

  useEffect(() => {
    setSelectedProduct((prev) => {
      if (!prev) return prev;
      const latest = products.find((p) => p.id === prev.id);
      if (!latest) return prev;
      if (
        latest.updatedAt === prev.updatedAt &&
        latest.price === prev.price &&
        latest.originalPrice === prev.originalPrice &&
        latest.stock === prev.stock &&
        latest.isAvailable === prev.isAvailable &&
        latest.title === prev.title &&
        latest.description === prev.description &&
        latest.image === prev.image &&
        latest.video === prev.video &&
        latest.deliveryCharge === prev.deliveryCharge &&
        (latest.images?.length || 0) === (prev.images?.length || 0)
      ) {
        return prev;
      }
      return latest;
    });
  }, [products]);

  const globalDeliveryCharge =
    typeof settings?.productDeliveryCharge === 'number' && Number.isFinite(settings.productDeliveryCharge)
      ? Math.max(0, settings.productDeliveryCharge)
      : 2;

  const getProductDeliveryCharge = (product: Product): number => {
    if (typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge)) {
      return Math.max(0, Number(product.deliveryCharge.toFixed(2)));
    }
    return Number(globalDeliveryCharge.toFixed(2));
  };

  const getDiscountPercent = (product: Product): number | null => {
    if (
      typeof product.originalPrice === 'number' &&
      Number.isFinite(product.originalPrice) &&
      product.originalPrice > product.price
    ) {
      return Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
    }
    return null;
  };

  const visibleProducts = useMemo(
    () => products.filter((p) => p.isAvailable !== false),
    [products]
  );

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(visibleProducts.map((p) => p.category)))],
    [visibleProducts]
  );

  const filteredProducts = useMemo(() => {
    if (visualSearchResult) {
      const rankMap = new Map(visualSearchResult.matchedProductIds.map((id, idx) => [id, idx]));
      return visibleProducts
        .filter((p) => rankMap.has(p.id))
        .filter((p) => {
          const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
          const q = searchQuery.toLowerCase();
          const matchesSearch =
            !q ||
            p.title.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q);
          return matchesCategory && matchesSearch;
        })
        .sort((a, b) => (rankMap.get(a.id) ?? 999) - (rankMap.get(b.id) ?? 999));
    }

    return visibleProducts.filter((p) => {
      const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [visibleProducts, visualSearchResult, selectedCategory, searchQuery]);

  const handleVisualFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setVisualSearchError(tr('Please select an image under 10 MB.', 'অনুগ্রহ করে ১০ মেগাবাইটের কম সাইজের ছবি দিন।'));
      return;
    }

    setVisualSearchError(null);
    setIsVisualSearching(true);
    try {
      const prepared = await prepareImageForVisualSearch(file);
      setVisualSearchPreview(prepared.dataUrl);

      if (isUsingLocalNativeBackend()) {
        const offlineRes = await matchCatalogVisuallyOffline(prepared.dataUrl, visibleProducts);
        setVisualSearchResult({
          previewUrl: prepared.dataUrl,
          ...offlineRes
        });
        setSelectedCategory('All');
        setSearchQuery('');
        setIsVisualSearchOpen(false);
        return;
      }

      const res = await apiFetch('/api/products/visual-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setVisualSearchError(
          data?.error || tr('Could not scan this photo right now.', 'এই ছবিটি স্ক্যান করা যায়নি। আবার চেষ্টা করুন।')
        );
        return;
      }

      setVisualSearchResult({
        previewUrl: prepared.dataUrl,
        detectedProduct: data?.detectedProduct || 'Uploaded Item',
        matchedProductIds: Array.isArray(data?.matchedProductIds) ? data.matchedProductIds : [],
        matchSummary: data?.matchSummary || ''
      });
      setSelectedCategory('All');
      setSearchQuery('');
      setIsVisualSearchOpen(false);
    } catch (err: any) {
      setVisualSearchError(
        err?.message || tr('Could not process this photo.', 'ছবিটি প্রসেস করা যায়নি।')
      );
    } finally {
      setIsVisualSearching(false);
    }
  };

  const markImageFailed = (key: string) => {
    setFailedImages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const openProductModal = (product: Product, initialTab: 'details' | 'checkout' = 'details') => {
    const defaults: Record<string, string> = {};
    if (Array.isArray(product.customOptions)) {
      for (const grp of product.customOptions) {
        if (grp.name && Array.isArray(grp.values) && grp.values.length > 0) {
          defaults[grp.name] = grp.values[0];
        }
      }
    }
    setSelectedProduct(product);
    setActiveMediaIndex(0);
    setModalTab(initialTab);
    setSelectedOptions(defaults);
    setQuantity(1);
    setPaymentMode('full');
    setShippingFullName(currentUser?.name || '');
    setShippingPhone('');
    setShippingCity('');
    setShippingAddress('');
    setShippingPostalCode('');
    setShippingNote('');
    setCheckoutError('');
    checkoutAttemptKeyRef.current = createCheckoutAttemptKey();
    setCommentText('');
    setCommentRating(5);
    setCommentError('');
    void fetchProductComments(product.id);
  };

  const handleSelectOption = (groupName: string, value: string) => {
    setSelectedOptions((prev) => ({ ...prev, [groupName]: value }));
  };

  const updateQuantity = (delta: number) => {
    if (!selectedProduct) return;
    const maxAllowed = Math.max(1, Math.min(20, selectedProduct.stock));
    setQuantity((prev) => Math.max(1, Math.min(maxAllowed, prev + delta)));
  };

  const handlePurchase = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedProduct || buyInFlightRef.current || isBuying) return;

    if (!currentUser) {
      setIsAuthModalOpen(true);
      return;
    }

    const cleanName = shippingFullName.trim();
    const cleanPhone = shippingPhone.trim();
    const cleanCity = shippingCity.trim();
    const cleanAddress = shippingAddress.trim();

    if (cleanName.length < 2) {
      setCheckoutError(tr('Please enter recipient full name.', 'অনুগ্রহ করে প্রাপকের পূর্ণ নাম লিখুন।'));
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 6) {
      setCheckoutError(
        tr('Please enter a valid mobile number.', 'অনুগ্রহ করে একটি সঠিক মোবাইল নম্বর লিখুন।')
      );
      return;
    }
    if (cleanCity.length < 2) {
      setCheckoutError(tr('Please enter your city or district.', 'অনুগ্রহ করে আপনার শহর বা জেলার নাম লিখুন।'));
      return;
    }
    if (cleanAddress.length < 5) {
      setCheckoutError(
        tr('Please provide your full delivery address.', 'অনুগ্রহ করে সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন।')
      );
      return;
    }

    const effectiveDelivery = getProductDeliveryCharge(selectedProduct);
    const subtotal = Number((selectedProduct.price * quantity).toFixed(2));
    const payableNow =
      paymentMode === 'delivery_only'
        ? effectiveDelivery
        : Number((subtotal + effectiveDelivery).toFixed(2));

    if (currentUser.balance < payableNow) {
      setCheckoutError(
        tr(
          `Insufficient USDT balance. Required $${payableNow.toFixed(2)} USDT, available $${currentUser.balance.toFixed(2)} USDT.`,
          `পর্যাপ্ত USDT ব্যালেন্স নেই। প্রয়োজন $${payableNow.toFixed(2)} USDT, আপনার আছে $${currentUser.balance.toFixed(2)} USDT।`
        )
      );
      return;
    }

    if (!checkoutAttemptKeyRef.current) {
      checkoutAttemptKeyRef.current = createCheckoutAttemptKey();
    }
    const requestKey = checkoutAttemptKeyRef.current;

    buyInFlightRef.current = true;
    setCheckoutError('');
    setIsBuying(true);
    try {
      const res = await buyProduct(selectedProduct.id, {
        paymentMode,
        quantity,
        selectedOptions,
        clientRequestId: requestKey,
        shippingInfo: {
          fullName: cleanName,
          phone: cleanPhone,
          city: cleanCity,
          address: cleanAddress,
          ...(shippingPostalCode.trim() ? { postalCode: shippingPostalCode.trim() } : {}),
          ...(shippingNote.trim() ? { note: shippingNote.trim() } : {})
        }
      });

      if (res.success) {
        checkoutAttemptKeyRef.current = '';
        setShippingNote('');
        setQuantity(1);
        setModalTab('details');
        setSelectedProduct(null);
        setActiveTab('orders');
      } else if (res.error) {
        setCheckoutError(res.error);
      }
    } finally {
      buyInFlightRef.current = false;
      setIsBuying(false);
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;

    if (!currentUser) {
      setIsAuthModalOpen(true);
      return;
    }

    const trimmed = commentText.trim();
    if (trimmed.length < 2) {
      setCommentError(
        tr('Please write at least 2 characters for your review.', 'অনুগ্রহ করে কমপক্ষে ২ অক্ষরের একটি মতামত লিখুন।')
      );
      return;
    }

    setCommentError('');
    setIsSubmittingComment(true);
    const res = await addProductComment(selectedProduct.id, trimmed, commentRating);
    setIsSubmittingComment(false);

    if (res.success) {
      setCommentText('');
      setCommentRating(5);
    } else if (res.error) {
      setCommentError(res.error);
    }
  };

  const sellerProducts = useMemo(() => {
    if (!isVerifiedSeller || !currentUser) return [];
    return products.filter((p) => p.sellerId === currentUser.id);
  }, [products, isVerifiedSeller, currentUser]);

  const pendingSellerOrdersCount = useMemo(
    () => sellerOrders.filter((o) => o.status === 'processing').length,
    [sellerOrders]
  );

  const totalSellerRevenue = useMemo(
    () =>
      sellerOrders
        .filter((o) => o.status === 'completed')
        .reduce((sum, o) => sum + Number(o.paidAmount ?? o.productPrice ?? 0), 0),
    [sellerOrders]
  );

  const openAddSellerProduct = () => {
    if (!isVerifiedSeller) return;
    setEditingSellerProduct({
      title: '',
      description: '',
      price: 15,
      category: 'Electronics',
      stock: 20,
      image: PRODUCT_IMAGE_PRESETS[0].key,
      isAvailable: true
    });
    setSellerOriginalPriceInput('');
    setSellerDeliveryChargeInput('');
    setSellerFeaturesInput('');
    setSellerCustomOptionsDraft([{ name: 'Color', valuesText: 'Black, White' }]);
  };

  const openEditSellerProduct = (product: Product) => {
    if (!isVerifiedSeller) return;
    setEditingSellerProduct({ ...product });
    setSellerOriginalPriceInput(
      typeof product.originalPrice === 'number' &&
        Number.isFinite(product.originalPrice) &&
        product.originalPrice > product.price
        ? String(product.originalPrice)
        : ''
    );
    setSellerDeliveryChargeInput(
      typeof product.deliveryCharge === 'number' && Number.isFinite(product.deliveryCharge)
        ? String(product.deliveryCharge)
        : ''
    );
    setSellerFeaturesInput(Array.isArray(product.features) ? product.features.join('\n') : '');
    setSellerCustomOptionsDraft(
      Array.isArray(product.customOptions)
        ? product.customOptions.map((g) => ({
            name: g.name,
            valuesText: g.values.join(', ')
          }))
        : []
    );
  };

  const handleSaveSellerProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSellerProduct || !isVerifiedSeller) return;
    const cleanTitle = String(editingSellerProduct.title || '').trim();
    const numericPrice = Number(editingSellerProduct.price);
    if (cleanTitle.length < 2) {
      addToast(tr('Product title must be at least 2 characters.', 'পণ্যের নাম কমপক্ষে ২ অক্ষরের হতে হবে।'), 'error');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice < 0.1) {
      addToast(tr('Price must be at least $0.10 USDT.', 'পণ্যের দাম কমপক্ষে $0.10 USDT হতে হবে।'), 'error');
      return;
    }

    const parsedFeatures = sellerFeaturesInput
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const parsedCustomOptions: ProductCustomOptionGroup[] = sellerCustomOptionsDraft
      .map((row) => ({
        name: row.name.trim(),
        values: Array.from(
          new Set(
            row.valuesText
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
          )
        )
      }))
      .filter((g) => g.name.length > 0 && g.values.length > 0);

    const trimmedDelivery = sellerDeliveryChargeInput.trim();
    const deliveryValue: number | null =
      trimmedDelivery === ''
        ? null
        : Math.max(0, Math.min(10000, Number((parseFloat(trimmedDelivery) || 0).toFixed(2))));

    const trimmedOriginal = sellerOriginalPriceInput.trim();
    const originalPriceVal: number | null =
      trimmedOriginal === ''
        ? null
        : Number((parseFloat(trimmedOriginal) || 0).toFixed(2));

    setIsSavingSellerProduct(true);
    const res = await saveSellerProduct({
      ...editingSellerProduct,
      title: cleanTitle,
      price: Number(numericPrice.toFixed(2)),
      features: parsedFeatures,
      customOptions: parsedCustomOptions,
      originalPrice: originalPriceVal,
      deliveryCharge: deliveryValue
    });
    setIsSavingSellerProduct(false);
    if (res.success) {
      setEditingSellerProduct(null);
      setSellerSubTab('products');
    }
  };

  const handleSellerPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingSellerProduct) return;
    if (file.size > 1_500_000) {
      addToast(tr('Please pick an image under 1.5 MB.', 'অনুগ্রহ করে ১.৫ মেগাবাইটের কম সাইজের ছবি দিন।'), 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditingSellerProduct((prev) => (prev ? { ...prev, image: reader.result as string } : null));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmOrderAction = async (orderId: string, action: 'complete' | 'cancel') => {
    setProcessingOrderId(orderId);
    await resolveSellerOrder(orderId, action);
    setProcessingOrderId(null);
    setOrderActionConfirm(null);
  };

  const totalOrderValue = userOrders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + Number(o.paidAmount ?? o.productPrice ?? 0), 0);

  const selectedProductComments = useMemo(() => {
    if (!selectedProduct) return [];
    return productComments.filter((c) => c.productId === selectedProduct.id);
  }, [productComments, selectedProduct]);

  const selectedEffectiveDelivery = selectedProduct ? getProductDeliveryCharge(selectedProduct) : 0;
  const selectedSubtotal = selectedProduct
    ? Number((selectedProduct.price * quantity).toFixed(2))
    : 0;
  const fullPaymentTotal = Number((selectedSubtotal + selectedEffectiveDelivery).toFixed(2));
  const payableNowTotal =
    paymentMode === 'delivery_only' ? selectedEffectiveDelivery : fullPaymentTotal;
  const dueOnDeliveryTotal = paymentMode === 'delivery_only' ? selectedSubtotal : 0;
  const selectedDiscountPct = selectedProduct ? getDiscountPercent(selectedProduct) : null;

  return (
    <div className="pb-24 space-y-4 px-4 pt-3 max-w-6xl mx-auto">
      {/* Top Segmented Control — Regular users only see Shop & My Orders; V-Badge Verified users unlock Seller Hub */}
      <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`flex-1 min-h-[42px] py-2 px-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'catalog'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.products.productsTab} ({visibleProducts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`flex-1 min-h-[42px] py-2 px-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'orders'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Package className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{t.products.myPlansTab} ({userOrders.length})</span>
        </button>

        {isVerifiedSeller && (
          <button
            type="button"
            onClick={() => setActiveTab('seller')}
            className={`flex-1 min-h-[42px] py-2 px-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              activeTab === 'seller'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.products.sellerHubTab}</span>
            {pendingSellerOrdersCount > 0 && (
              <span
                className={`text-[10px] font-black tabular-nums ${
                  activeTab === 'seller' ? 'text-slate-950' : 'text-amber-400'
                }`}
              >
                ({pendingSellerOrdersCount})
              </span>
            )}
          </button>
        )}
      </div>

      {activeTab === 'catalog' ? (
        <div className="space-y-3.5">
          {/* Daraz-style Search bar with Visual Camera Search button */}
          <div className="relative flex items-center">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.products.searchPlaceholder}
              className={`w-full min-h-[44px] bg-slate-900 border border-slate-800 rounded-xl pl-9 ${
                searchQuery ? 'pr-20' : 'pr-12'
              } py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-11 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
                aria-label="Clear product search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setVisualSearchError(null);
                setIsVisualSearchOpen(true);
              }}
              aria-label={t.products.visualSearchTitle}
              title={t.products.visualSearchTitle}
              className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                visualSearchResult
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-slate-800/90 hover:bg-slate-700 text-amber-400 border border-slate-700/80'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          {/* Active Visual Search Banner */}
          {visualSearchResult && (
            <div className="rounded-2xl bg-slate-900 border border-amber-500/35 p-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={visualSearchResult.previewUrl}
                  alt={visualSearchResult.detectedProduct}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold text-amber-300 truncate">
                    {visualSearchResult.detectedProduct}
                  </div>
                  <div className="text-[10px] text-slate-300 line-clamp-1">
                    {visualSearchResult.matchedProductIds.length > 0
                      ? `${t.products.visualFoundLabel} (${filteredProducts.length})`
                      : t.products.visualNotFoundTitle}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setVisualSearchError(null);
                    setIsVisualSearchOpen(true);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 text-[10px] font-bold"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisualSearchResult(null);
                    setVisualSearchPreview(null);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t.products.clearVisualFilter}</span>
                </button>
              </div>
            </div>
          )}

          {/* Categories bar */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`text-xs font-semibold px-3.5 min-h-[38px] rounded-lg shrink-0 transition-all whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-slate-800 text-amber-400 border border-amber-500/40'
                    : 'bg-slate-900/70 text-slate-400 border border-slate-800 hover:text-white'
                }`}
              >
                {cat === 'All' ? t.products.allCategory : cat}
              </button>
            ))}
          </div>

          {/* Daraz-style E-Commerce Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {filteredProducts.map((product) => {
              const deliveryCost = getProductDeliveryCharge(product);
              const discountPct = getDiscountPercent(product);
              const resolvedSrc = resolveProductImage(product.image);
              const isBroken = Boolean(failedImages[product.id]);
              const commentsForItem = productComments.filter((c) => c.productId === product.id);
              const avgRating =
                commentsForItem.length > 0
                  ? (
                      commentsForItem.reduce((sum, c) => sum + (c.rating || 5), 0) /
                      commentsForItem.length
                    ).toFixed(1)
                  : null;
              const optionsCount = Array.isArray(product.customOptions)
                ? product.customOptions.length
                : 0;
              const isOwnProduct = Boolean(
                currentUser && product.sellerId && product.sellerId === currentUser.id
              );

              return (
                <div
                  key={product.id}
                  onClick={() => openProductModal(product, 'details')}
                  className="rounded-2xl bg-slate-900 border border-slate-800 hover:border-amber-500/40 overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer group"
                >
                  <div>
                    {/* Product Image */}
                    <div className="relative aspect-[4/3] w-full bg-slate-950 overflow-hidden">
                      {!isBroken ? (
                        <img
                          src={resolvedSrc}
                          alt={product.title}
                          referrerPolicy="no-referrer"
                          onError={() => markImageFailed(product.id)}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 p-3 text-center">
                          <ShoppingBag className="w-7 h-7 text-slate-600 mb-1" />
                          <span className="text-[11px] text-slate-400 line-clamp-2 font-medium">
                            {product.title}
                          </span>
                        </div>
                      )}
                      {(getProductGalleryImages(product).length > 1 || product.video) && (
                        <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-950/80 text-[10px] font-semibold text-slate-100 flex items-center gap-1.5 tabular-nums">
                          {product.video && <Play className="w-2.5 h-2.5 text-sky-400 fill-sky-400" />}
                          {getProductGalleryImages(product).length > 1 && (
                            <span>{getProductGalleryImages(product).length} photos</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 sm:p-3 space-y-1.5">
                      {/* Title */}
                      <h3 className="text-xs sm:text-sm font-semibold text-white group-hover:text-amber-300 transition-colors leading-snug line-clamp-2 min-h-[2.4em]">
                        {product.title}
                      </h3>

                      {/* Price & Discount */}
                      <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
                        <span className="text-sm sm:text-base font-black text-amber-400">
                          ${product.price.toFixed(2)}
                        </span>
                        {discountPct && product.originalPrice && (
                          <>
                            <span className="text-[11px] text-slate-500 line-through">
                              ${product.originalPrice.toFixed(2)}
                            </span>
                            <span className="text-[10px] font-bold text-orange-400">
                              -{discountPct}%
                            </span>
                          </>
                        )}
                      </div>

                      {/* Unboxed Metadata: Rating / Stock / Verified Seller */}
                      <div className="flex items-center gap-1 text-[11px] text-slate-400 truncate tabular-nums">
                        {avgRating ? (
                          <span className="inline-flex items-center gap-0.5 text-amber-300 font-semibold shrink-0">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            <span>{avgRating}</span>
                            <span className="text-slate-500">({commentsForItem.length})</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 truncate">{product.category}</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className={product.stock > 0 ? 'text-slate-400' : 'text-rose-400'}>
                          {product.stock > 0
                            ? `${product.stock} ${t.products.leftStock}`
                            : t.products.outOfStock}
                        </span>
                      </div>

                      {product.sellerId && (
                        <div className="flex items-center gap-1 text-[10px] text-sky-400 truncate">
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          <span className="truncate font-semibold">
                            {product.sellerName || t.products.soldByLabel}
                          </span>
                        </div>
                      )}

                      {/* Delivery Fee & Custom Options summary */}
                      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-300 pt-0.5 tabular-nums">
                        <span className="flex items-center gap-1 truncate">
                          <Truck className="w-3 h-3 text-sky-400 shrink-0" />
                          <span className="truncate">
                            {deliveryCost === 0
                              ? t.products.freeDelivery
                              : `${t.products.deliveryChargeShort}: $${deliveryCost.toFixed(2)}`}
                          </span>
                        </span>
                        {optionsCount > 0 && (
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {optionsCount} {tr('opts', 'অপশন')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Footer */}
                  <div className="px-2.5 pb-2.5 sm:px-3 sm:pb-3 pt-1">
                    <button
                      type="button"
                      disabled={product.stock <= 0 || isOwnProduct}
                      onClick={(e) => {
                        e.stopPropagation();
                        openProductModal(product, isOwnProduct ? 'details' : 'checkout');
                      }}
                      className="w-full min-h-[40px] sm:min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <span>
                        {isOwnProduct
                          ? t.products.ownProductLabel
                          : product.stock > 0
                          ? t.products.buyNow
                          : t.products.outOfStock}
                      </span>
                      {!isOwnProduct && product.stock > 0 && <ArrowRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredProducts.length === 0 && (
            <div className="text-center py-10 bg-slate-900/60 rounded-2xl border border-slate-800 p-6 space-y-3">
              {visualSearchResult ? (
                <>
                  <img
                    src={visualSearchResult.previewUrl}
                    alt={visualSearchResult.detectedProduct}
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-700 mx-auto"
                  />
                  <div className="space-y-1">
                    <h4 className="text-sm font-extrabold text-white">
                      {t.products.visualNotFoundTitle}
                    </h4>
                    <p className="text-xs text-slate-400 max-w-xs mx-auto">
                      {visualSearchResult.matchSummary || t.products.visualNotFoundDesc}
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setVisualSearchError(null);
                        setIsVisualSearchOpen(true);
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{t.products.tryAnotherPhoto}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVisualSearchResult(null);
                        setVisualSearchPreview(null);
                      }}
                      className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
                    >
                      {t.products.browseProducts}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Layers className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                  <h4 className="text-sm font-bold text-slate-300">{t.products.noProductsFound}</h4>
                  <p className="text-xs text-slate-500 mt-1">{t.products.noProductsHint}</p>
                </>
              )}
            </div>
          )}
        </div>
      ) : activeTab === 'orders' ? (
        /* MY E-COMMERCE ORDERS TAB */
        <div className="space-y-3">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-slate-400 block">{t.products.totalSpentLabel}</span>
              <span className="text-lg font-black text-amber-400 tabular-nums">
                ${totalOrderValue.toFixed(2)} USDT
              </span>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">{t.products.totalOrders}</span>
              <span className="text-sm font-bold text-white tabular-nums">{userOrders.length}</span>
            </div>
          </div>

          {userOrders.length > 0 ? (
            userOrders.map((order) => {
              const isDeliveryOnly = order.paymentMode === 'delivery_only';
              const qty = order.quantity && order.quantity > 0 ? order.quantity : 1;
              const paidAmt = order.paidAmount ?? order.productPrice;
              const deliveryFee = order.deliveryCharge ?? 0;
              const dueCod = order.dueOnDelivery ?? 0;
              const optionEntries = order.selectedOptions
                ? Object.entries(order.selectedOptions)
                : [];
              const isProcessing = order.status === 'processing';
              const isCancelled = order.status === 'cancelled';

              return (
                <div
                  key={order.id}
                  className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 tabular-nums flex-wrap">
                        <span className="font-mono">#{order.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(order.createdAt).toLocaleDateString()}</span>
                        <span aria-hidden="true">·</span>
                        {isProcessing ? (
                          <span className="text-amber-400 font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {t.products.orderPendingStatus}
                          </span>
                        ) : isCancelled ? (
                          <span className="text-rose-400 font-semibold inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" />
                            {t.products.orderCancelledStatus}
                          </span>
                        ) : (
                          <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" />
                            {t.products.orderConfirmedStatus}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-white leading-snug mt-1">
                        {order.productTitle}
                        <span className="text-amber-400 font-extrabold ml-1.5 tabular-nums">
                          ×{qty}
                        </span>
                      </h4>
                      {order.sellerName && (
                        <div className="text-[11px] text-sky-400 flex items-center gap-1 mt-0.5 font-medium">
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          <span>
                            {t.products.soldByLabel}: {order.sellerName}
                          </span>
                        </div>
                      )}
                      {optionEntries.length > 0 && (
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                          {optionEntries.map(([k, v]) => (
                            <span key={k}>
                              {k}: <strong className="text-slate-200">{v}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <span
                        className={`text-xs font-black block ${
                          isCancelled ? 'text-slate-400 line-through' : 'text-amber-400'
                        }`}
                      >
                        ${paidAmt.toFixed(2)} {tr('Paid', 'পরিশোধিত')}
                      </span>
                      <span
                        className={`text-[10px] font-semibold block mt-0.5 ${
                          isCancelled
                            ? 'text-rose-400'
                            : isDeliveryOnly
                            ? 'text-sky-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {isCancelled
                          ? tr('Refunded', 'ফেরত হয়েছে')
                          : isDeliveryOnly
                          ? `${t.products.dueOnDeliveryLabel}: $${dueCod.toFixed(2)}`
                          : t.products.fullPaymentOption}
                      </span>
                    </div>
                  </div>

                  {isProcessing && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-300 leading-snug">
                      {order.sellerId
                        ? t.products.escrowHeldNotice
                        : tr(
                            'Order received and pending admin confirmation.',
                            'আপনার অর্ডারটি গ্রহণ করা হয়েছে এবং অ্যাডমিন কনফার্মেশনের জন্য অপেক্ষমান আছে।'
                          )}
                    </div>
                  )}
                  {isCancelled && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-[11px] text-rose-300 leading-snug">
                      {order.sellerId
                        ? t.products.escrowRefundedNotice
                        : tr(
                            'Order cancelled by admin and paid amount refunded to your wallet.',
                            'অ্যাডমিন অর্ডারটি ক্যান্সেল করেছেন এবং পেমেন্ট আপনার ওয়ালেটে ফেরত দেওয়া হয়েছে।'
                          )}
                    </div>
                  )}

                  {/* Order Financial Summary */}
                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-800/80 text-[11px] tabular-nums">
                    <div>
                      <span className="text-slate-400 block text-[10px]">{t.products.subtotalLabel}</span>
                      <span className="font-bold text-white">${order.productPrice.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">
                        {t.products.deliveryChargeLabel}
                      </span>
                      <span className="font-bold text-sky-400">${deliveryFee.toFixed(2)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 block text-[10px]">
                        {dueCod > 0 ? t.products.dueOnDeliveryLabel : t.products.payableNowLabel}
                      </span>
                      <span className="font-bold text-amber-400">
                        ${(dueCod > 0 ? dueCod : paidAmt).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Shipping recipient details */}
                  {order.shippingInfo && (
                    <div className="pt-2.5 border-t border-slate-800/80 text-[11px] space-y-1 text-slate-300">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white flex items-center gap-1.5 truncate">
                          <UserIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          {order.shippingInfo.fullName}
                        </span>
                        <span className="font-mono text-slate-400 flex items-center gap-1 shrink-0">
                          <Phone className="w-3 h-3 text-slate-500" />
                          {order.shippingInfo.phone}
                        </span>
                      </div>
                      <div className="text-slate-400 flex items-start gap-1.5 leading-snug">
                        <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                        <span>
                          {order.shippingInfo.address}, {order.shippingInfo.city}
                          {order.shippingInfo.postalCode ? ` (${order.shippingInfo.postalCode})` : ''}
                        </span>
                      </div>
                      {order.shippingInfo.note && (
                        <div className="text-[11px] text-slate-400 italic pl-5">
                          “{order.shippingInfo.note}”
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 bg-slate-900/50 rounded-2xl border border-slate-800 p-6 space-y-2.5">
              <Package className="w-10 h-10 text-slate-600 mx-auto" />
              <h4 className="text-sm font-bold text-slate-300">{t.products.noOrdersTitle}</h4>
              <p className="text-xs text-slate-400">{t.products.noOrdersDesc}</p>
              <button
                type="button"
                onClick={() => setActiveTab('catalog')}
                className="mt-2 px-5 min-h-[44px] bg-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-md"
              >
                {t.products.browseProducts}
              </button>
            </div>
          )}
        </div>
      ) : isVerifiedSeller ? (
        /* V-BADGE VERIFIED SELLER HUB — STRICTLY VISIBLE TO VERIFIED ACCOUNTS ONLY */
        <div className="space-y-3.5">
          {/* Seller Metrics & Sell Product CTA */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-sky-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-white truncate">
                    {currentUser?.name} — {t.products.sellerHubTab}
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">
                    {tr('Direct seller orders & instant escrow payout', 'সরাসরি সেলার অর্ডার ও ব্যালেন্স সেটেলমেন্ট')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={openAddSellerProduct}
                className="min-h-[44px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap shadow-md shadow-amber-500/20"
              >
                <Plus className="w-4 h-4" />
                <span>{t.products.addSellerProduct}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-800 tabular-nums">
              <div>
                <span className="text-[10px] text-slate-400 block">{t.products.sellerRevenueLabel}</span>
                <span className="text-sm font-black text-emerald-400">${totalSellerRevenue.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">{t.products.pendingOrdersLabel}</span>
                <span className="text-sm font-black text-amber-400">{pendingSellerOrdersCount}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">{t.products.listedProductsLabel}</span>
                <span className="text-sm font-black text-white">{sellerProducts.length}</span>
              </div>
            </div>
          </div>

          {/* Seller Sub-Tabs: Incoming Orders vs My Listed Products */}
          <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800 gap-1">
            <button
              type="button"
              onClick={() => setSellerSubTab('orders')}
              className={`flex-1 min-h-[40px] rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                sellerSubTab === 'orders'
                  ? 'bg-slate-800 text-amber-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>{t.products.sellerOrdersSubTab} ({sellerOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSellerSubTab('products')}
              className={`flex-1 min-h-[40px] rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                sellerSubTab === 'products'
                  ? 'bg-slate-800 text-amber-400'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              <span>{t.products.sellerProductsSubTab} ({sellerProducts.length})</span>
            </button>
          </div>

          {sellerSubTab === 'orders' ? (
            sellerOrders.length > 0 ? (
              <div className="space-y-3.5">
                {sellerOrders.map((order) => {
                  const bdtRate = Math.max(1, Number(settings?.bdtExchangeRate || 120));
                  const qty = order.quantity && order.quantity > 0 ? order.quantity : 1;
                  const subtotalUsd = Number((order.productPrice ?? 0).toFixed(2));
                  const deliveryUsd = Number((order.deliveryCharge ?? 0).toFixed(2));
                  const paidAmt = Number((order.paidAmount ?? subtotalUsd).toFixed(2));
                  const dueCod = Number((order.dueOnDelivery ?? 0).toFixed(2));
                  const isDeliveryOnly = order.paymentMode === 'delivery_only';
                  const subtotalBdt = Number((subtotalUsd * bdtRate).toFixed(0));
                  const deliveryBdt = Number((deliveryUsd * bdtRate).toFixed(0));
                  const paidBdt = Number((paidAmt * bdtRate).toFixed(0));
                  const dueCodBdt = Number((dueCod * bdtRate).toFixed(0));

                  const optionEntries = order.selectedOptions
                    ? Object.entries(order.selectedOptions)
                    : [];
                  const optionsSummary = optionEntries.map(([k, v]) => `${k}: ${v}`).join(', ');
                  const isPending = order.status === 'processing';
                  const isCancelled = order.status === 'cancelled';
                  const isConfirming = orderActionConfirm?.orderId === order.id;
                  const isBusy = processingOrderId === order.id;

                  const matchedProd = products.find((p) => p.id === order.productId);
                  const rawImg = order.productImage || matchedProd?.image || '';
                  const resolvedImg = rawImg ? resolveProductImage(rawImg) : '';
                  const hasImg = Boolean(resolvedImg && !failedSellerImgIds[order.id]);

                  const customerName = order.shippingInfo?.fullName || '';
                  const customerPhone = order.shippingInfo?.phone || '';
                  const customerCity = order.shippingInfo?.city || '';
                  const customerPostal = order.shippingInfo?.postalCode || '';
                  const customerAddress = order.shippingInfo?.address || '';
                  const customerNote = order.shippingInfo?.note || '';
                  const customerEmail = order.userEmail || '';

                  const orderedItemText = `${order.productTitle} ×${qty}${
                    optionsSummary ? ` (${optionsSummary})` : ''
                  }`;

                  const fullCopyText = [
                    `Order ID: ${order.id}`,
                    `Date: ${new Date(order.createdAt).toLocaleString()}`,
                    `Status: ${order.status.toUpperCase()}`,
                    `Product: ${orderedItemText}`,
                    `Payment Mode: ${
                      isDeliveryOnly
                        ? 'Delivery Charge Paid Only (COD)'
                        : 'Full Payment Paid (Product + Delivery)'
                    }`,
                    `Product Subtotal: $${subtotalUsd.toFixed(2)} (৳${subtotalBdt.toLocaleString()})`,
                    `Delivery Charge: ${
                      deliveryUsd > 0
                        ? `$${deliveryUsd.toFixed(2)} (৳${deliveryBdt.toLocaleString()})`
                        : 'FREE ($0.00)'
                    }`,
                    `Paid Now: $${paidAmt.toFixed(2)} (৳${paidBdt.toLocaleString()})`,
                    `Remaining COD Due: ${
                      isDeliveryOnly
                        ? `$${dueCod.toFixed(2)} (৳${dueCodBdt.toLocaleString()})`
                        : '$0.00 (Paid in Full)'
                    }`,
                    `Customer Name: ${customerName || 'N/A'}`,
                    `Phone: ${customerPhone || 'N/A'}`,
                    `Email: ${customerEmail || 'N/A'}`,
                    `Buyer User ID: ${order.userId}`,
                    `City: ${customerCity || 'N/A'}`,
                    customerPostal ? `Postal Code: ${customerPostal}` : '',
                    `Full Address: ${customerAddress || 'N/A'}`,
                    customerNote ? `Delivery Note: ${customerNote}` : ''
                  ]
                    .filter(Boolean)
                    .join('\n');

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3"
                    >
                      {/* Top Header with Clickable Product Thumbnail */}
                      <div className="flex items-start gap-3">
                        {hasImg ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewSellerOrderImg({
                                image: resolvedImg,
                                title: order.productTitle,
                                orderId: order.id
                              })
                            }
                            className="group relative w-16 h-16 rounded-xl overflow-hidden bg-slate-950 border border-slate-700 shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
                            title={tr('Tap to enlarge product image', 'বড় করে দেখতে ট্যাপ করুন')}
                          >
                            <img
                              src={resolvedImg}
                              alt={order.productTitle}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedSellerImgIds((prev) => ({ ...prev, [order.id]: true }))
                              }
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-slate-950/80 text-white flex items-center justify-center">
                              <ZoomIn className="w-3 h-3" />
                            </span>
                          </button>
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                            <Package className="w-6 h-6" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap tabular-nums">
                            <span className="font-mono text-cyan-400">#{order.id}</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(order.createdAt).toLocaleDateString()}</span>
                            <span aria-hidden="true">·</span>
                            {isPending ? (
                              <span className="text-amber-400 font-semibold inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {tr('Pending Action', 'অপেক্ষমান')}
                              </span>
                            ) : isCancelled ? (
                              <span className="text-rose-400 font-semibold inline-flex items-center gap-1">
                                <XCircle className="w-3 h-3" />
                                {t.products.orderCancelledStatus}
                              </span>
                            ) : (
                              <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                                <CheckCircle className="w-3 h-3" />
                                {t.products.orderConfirmedStatus}
                              </span>
                            )}
                          </div>

                          <div className="flex items-start justify-between gap-2 mt-1">
                            <h4 className="text-sm font-bold text-white leading-snug">
                              {order.productTitle}
                              <span className="text-amber-400 font-extrabold ml-1.5 tabular-nums">
                                ×{qty}
                              </span>
                            </h4>

                            <div className="text-right shrink-0 tabular-nums">
                              <span className="text-[10px] text-slate-400 block">
                                {t.products.collectAmountLabel}
                              </span>
                              <span
                                className={`text-sm font-black block ${
                                  isCancelled ? 'text-slate-500 line-through' : 'text-emerald-400'
                                }`}
                              >
                                +${paidAmt.toFixed(2)}
                              </span>
                              <span className="text-[10px] text-cyan-300 font-bold block">
                                ৳{paidBdt.toLocaleString()}
                              </span>
                            </div>
                          </div>

                          {optionEntries.length > 0 && (
                            <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                              {optionEntries.map(([k, v]) => (
                                <span key={k}>
                                  {k}: <strong className="text-slate-200">{v}</strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Itemized Payment & Delivery Charge Breakdown */}
                      <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
                          <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>
                              {isDeliveryOnly
                                ? tr('Delivery Charge Paid Only (COD)', 'শুধু ডেলিভারি চার্জ পেমেন্ট (COD)')
                                : tr('Full Payment (Product + Delivery)', 'সম্পূর্ণ পেমেন্ট সম্পন্ন')}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                              isDeliveryOnly
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {isDeliveryOnly ? tr('COD Order', 'ক্যাশ অন ডেলিভারি') : tr('Full Paid', 'ফুল পেইড')}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                          <div className="bg-slate-900/80 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                            <span className="text-[10px] text-slate-400 block">
                              {tr('Product Price', 'প্রোডাক্ট মূল্য')}
                            </span>
                            <span className="font-bold text-white">
                              ${subtotalUsd.toFixed(2)}{' '}
                              <span className="text-slate-400 font-normal">
                                (৳{subtotalBdt.toLocaleString()})
                              </span>
                            </span>
                          </div>

                          <div className="bg-slate-900/80 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                            <span className="text-[10px] text-slate-400 block">
                              {tr('Delivery Charge', 'ডেলিভারি চার্জ')}
                            </span>
                            {deliveryUsd > 0 ? (
                              <span className="font-bold text-amber-300">
                                ${deliveryUsd.toFixed(2)}{' '}
                                <span className="text-slate-400 font-normal">
                                  (৳{deliveryBdt.toLocaleString()})
                                </span>
                              </span>
                            ) : (
                              <span className="font-bold text-emerald-400">
                                {tr('Free ($0.00)', 'ফ্রি ($0.00)')}
                              </span>
                            )}
                          </div>

                          <div className="bg-slate-900/80 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                            <span className="text-[10px] text-slate-400 block">
                              {tr('Paid Now', 'জমা হয়েছে')}
                            </span>
                            <span className="font-extrabold text-emerald-400">
                              ${paidAmt.toFixed(2)}{' '}
                              <span className="text-cyan-300 font-semibold">
                                (৳{paidBdt.toLocaleString()})
                              </span>
                            </span>
                          </div>

                          <div className="bg-slate-900/80 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                            <span className="text-[10px] text-slate-400 block">
                              {tr('COD Due on Delivery', 'ডেলিভারিতে বাকি')}
                            </span>
                            {isDeliveryOnly && dueCod > 0 ? (
                              <span className="font-extrabold text-sky-400">
                                ${dueCod.toFixed(2)}{' '}
                                <span className="text-sky-300 font-semibold">
                                  (৳{dueCodBdt.toLocaleString()})
                                </span>
                              </span>
                            ) : (
                              <span className="font-bold text-slate-400">
                                {tr('$0.00 (Cleared)', '$0.00 (পরিশোধিত)')}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Customer & Delivery Copy Details */}
                      <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80">
                          <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                            <UserIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{tr('Customer & Delivery Info', 'গ্রাহকের তথ্য ও ঠিকানা')}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopySellerField(
                                `${order.id}-all`,
                                fullCopyText,
                                tr('Full order details', 'সম্পূর্ণ অর্ডার তথ্য')
                              )
                            }
                            className={`min-h-[36px] shrink-0 whitespace-nowrap px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-colors ${
                              copiedSellerField === `${order.id}-all`
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                            }`}
                          >
                            {copiedSellerField === `${order.id}-all` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedSellerField === `${order.id}-all`
                                ? tr('Copied All', 'সব কপি হয়েছে')
                                : tr('Copy All', 'সব কপি করুন')}
                            </span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                          {/* Customer Name */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                {tr('Customer Name', 'গ্রাহকের নাম')}
                              </span>
                              <span className="font-bold text-white block truncate select-all">
                                {customerName || tr('Not provided', 'দেওয়া হয়নি')}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerName}
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-name`,
                                  customerName,
                                  tr('Customer Name', 'গ্রাহকের নাম')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors disabled:opacity-40 ${
                                copiedSellerField === `${order.id}-name`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-name` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-name`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Phone Number */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center gap-1">
                                <Phone className="w-2.5 h-2.5 text-emerald-400" />
                                <span>{tr('Phone Number', 'মোবাইল নাম্বার')}</span>
                              </span>
                              <span className="font-mono font-bold text-emerald-400 block truncate select-all">
                                {customerPhone || tr('Not provided', 'দেওয়া হয়নি')}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerPhone}
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-phone`,
                                  customerPhone,
                                  tr('Phone Number', 'মোবাইল নাম্বার')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors disabled:opacity-40 ${
                                copiedSellerField === `${order.id}-phone`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-phone` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-phone`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* City / District */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                {tr('City / District', 'শহর / জেলা')}
                              </span>
                              <span className="font-semibold text-slate-200 block truncate select-all">
                                {customerCity || tr('Not provided', 'দেওয়া হয়নি')}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerCity}
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-city`,
                                  customerCity,
                                  tr('City', 'শহর')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors disabled:opacity-40 ${
                                copiedSellerField === `${order.id}-city`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-city` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-city`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Postal Code (if provided) */}
                          {customerPostal && (
                            <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                  {tr('Postal Code', 'পোস্টাল কোড')}
                                </span>
                                <span className="font-mono font-bold text-slate-200 block truncate select-all">
                                  {customerPostal}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopySellerField(
                                    `${order.id}-postal`,
                                    customerPostal,
                                    tr('Postal Code', 'পোস্টাল কোড')
                                  )
                                }
                                className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors ${
                                  copiedSellerField === `${order.id}-postal`
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                }`}
                              >
                                {copiedSellerField === `${order.id}-postal` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>
                                  {copiedSellerField === `${order.id}-postal`
                                    ? tr('Copied', 'কপি')
                                    : tr('Copy', 'কপি')}
                                </span>
                              </button>
                            </div>
                          )}

                          {/* Customer Email */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center gap-1">
                                <Mail className="w-2.5 h-2.5 text-cyan-400" />
                                <span>{tr('Customer Email', 'ইমেইল')}</span>
                              </span>
                              <span className="text-slate-200 block truncate select-all">
                                {customerEmail || tr('Not provided', 'দেওয়া হয়নি')}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerEmail}
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-email`,
                                  customerEmail,
                                  tr('Customer Email', 'ইমেইল')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors disabled:opacity-40 ${
                                copiedSellerField === `${order.id}-email`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-email` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-email`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Buyer User ID */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                {tr('Buyer User ID', 'ক্রেতার আইডি')}
                              </span>
                              <span className="font-mono font-bold text-amber-400 block truncate select-all">
                                {order.userId}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-uid`,
                                  order.userId,
                                  tr('Buyer User ID', 'ক্রেতার আইডি')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors ${
                                copiedSellerField === `${order.id}-uid`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-uid` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-uid`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Order ID */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                {tr('Order ID', 'অর্ডার আইডি')}
                              </span>
                              <span className="font-mono font-bold text-cyan-400 block truncate select-all">
                                {order.id}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-orderId`,
                                  order.id,
                                  tr('Order ID', 'অর্ডার আইডি')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors ${
                                copiedSellerField === `${order.id}-orderId`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-orderId` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-orderId`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Ordered Item */}
                          <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase block">
                                {tr('Ordered Item', 'অর্ডারকৃত প্রোডাক্ট')}
                              </span>
                              <span className="text-slate-200 block truncate select-all">
                                {orderedItemText}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-item`,
                                  orderedItemText,
                                  tr('Ordered Item', 'অর্ডারকৃত প্রোডাক্ট')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors ${
                                copiedSellerField === `${order.id}-item`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-item` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-item`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Full Address */}
                          <div className="sm:col-span-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center gap-1">
                                <MapPin className="w-2.5 h-2.5 text-cyan-400" />
                                <span>{tr('Full Address', 'সম্পূর্ণ ঠিকানা')}</span>
                              </span>
                              <span className="text-slate-200 block break-words select-all leading-snug">
                                {customerAddress || tr('Not provided', 'দেওয়া হয়নি')}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={!customerAddress}
                              onClick={() =>
                                void handleCopySellerField(
                                  `${order.id}-address`,
                                  customerAddress,
                                  tr('Delivery Address', 'ডেলিভারি ঠিকানা')
                                )
                              }
                              className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors disabled:opacity-40 ${
                                copiedSellerField === `${order.id}-address`
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                              }`}
                            >
                              {copiedSellerField === `${order.id}-address` ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedSellerField === `${order.id}-address`
                                  ? tr('Copied', 'কপি')
                                  : tr('Copy', 'কপি')}
                              </span>
                            </button>
                          </div>

                          {/* Delivery Note */}
                          {customerNote && (
                            <div className="sm:col-span-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[9px] font-bold text-slate-500 uppercase flex items-center gap-1">
                                  <FileText className="w-2.5 h-2.5 text-amber-400" />
                                  <span>{tr('Delivery Note', 'ডেলিভারি নোট')}</span>
                                </span>
                                <span className="text-amber-300 block break-words select-all leading-snug">
                                  {customerNote}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopySellerField(
                                    `${order.id}-note`,
                                    customerNote,
                                    tr('Delivery Note', 'ডেলিভারি নোট')
                                  )
                                }
                                className={`min-h-[32px] shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border transition-colors ${
                                  copiedSellerField === `${order.id}-note`
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                }`}
                              >
                                {copiedSellerField === `${order.id}-note` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>
                                  {copiedSellerField === `${order.id}-note`
                                    ? tr('Copied', 'কপি')
                                    : tr('Copy', 'কপি')}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Seller Action Buttons (Pending Orders Only) */}
                      {isPending && (
                        isConfirming && orderActionConfirm ? (
                          <div className="rounded-xl bg-slate-950 border border-slate-700 p-3 space-y-2.5">
                            <p className="text-xs font-semibold text-white">
                              {orderActionConfirm.action === 'complete'
                                ? t.products.confirmSuccessQuestion
                                : t.products.confirmCancelQuestion}
                            </p>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setOrderActionConfirm(null)}
                                className="flex-1 min-h-[44px] rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                              >
                                {t.products.cancel}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleConfirmOrderAction(order.id, orderActionConfirm.action)
                                }
                                className={`flex-1 min-h-[44px] rounded-xl text-xs font-extrabold ${
                                  orderActionConfirm.action === 'complete'
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                                }`}
                              >
                                {isBusy
                                  ? tr('Processing...', 'প্রসেস হচ্ছে...')
                                  : orderActionConfirm.action === 'complete'
                                  ? tr(`Confirm +$${paidAmt.toFixed(2)}`, `নিশ্চিত +$${paidAmt.toFixed(2)}`)
                                  : tr('Confirm Refund', 'রিফান্ড নিশ্চিত')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setOrderActionConfirm({ orderId: order.id, action: 'cancel' })
                              }
                              className="flex-1 min-h-[44px] rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <XCircle className="w-4 h-4 shrink-0" />
                              <span>{t.products.cancelRefundBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setOrderActionConfirm({ orderId: order.id, action: 'complete' })
                              }
                              className="flex-1 min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-emerald-500/20"
                            >
                              <CheckCircle className="w-4 h-4 shrink-0" />
                              <span>{t.products.markSuccessBtn} (+${paidAmt.toFixed(2)})</span>
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-12 bg-slate-900/50 rounded-2xl border border-slate-800 p-6 space-y-2.5">
                <Package className="w-10 h-10 text-slate-600 mx-auto" />
                <h4 className="text-sm font-bold text-slate-300">{t.products.noSellerOrdersTitle}</h4>
                <p className="text-xs text-slate-400 leading-relaxed">{t.products.noSellerOrdersDesc}</p>
              </div>
            )
          ) : sellerProducts.length > 0 ? (
            <div className="space-y-3">
              {sellerProducts.map((sp) => {
                const effDelivery = getProductDeliveryCharge(sp);
                const isDelConfirm = deleteSellerConfirmId === sp.id;
                return (
                  <div
                    key={sp.id}
                    className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3"
                  >
                    <div className="flex gap-3">
                      <img
                        src={resolveProductImage(sp.image)}
                        alt={sp.title}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover bg-slate-950 shrink-0 border border-slate-800"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                            {sp.title}
                          </h4>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              sp.isAvailable === false ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {sp.isAvailable === false
                              ? tr('Hidden', 'লুকানো')
                              : tr('Active', 'সক্রিয়')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs tabular-nums flex-wrap">
                          <span className="font-black text-amber-400">${sp.price.toFixed(2)}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-[11px] text-slate-400">
                            {tr('Stock', 'স্টক')}: <strong className="text-white">{sp.stock}</strong>
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-[11px] text-sky-400">
                            {t.products.deliveryChargeShort}: ${effDelivery.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isDelConfirm ? (
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => setDeleteSellerConfirmId(null)}
                          className="flex-1 min-h-[42px] rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                        >
                          {t.products.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteSellerProduct(sp.id);
                            setDeleteSellerConfirmId(null);
                          }}
                          className="flex-1 min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                        >
                          {tr('Confirm Delete', 'মুছে ফেলুন')}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            void saveSellerProduct({
                              id: sp.id,
                              isAvailable: sp.isAvailable === false ? true : false
                            })
                          }
                          className="flex-1 min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                        >
                          {sp.isAvailable === false ? (
                            <>
                              <Eye className="w-3.5 h-3.5 text-emerald-400" />
                              <span>{tr('Show', 'প্রকাশ করুন')}</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                              <span>{tr('Hide', 'লুকান')}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditSellerProduct(sp)}
                          className="flex-1 min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{tr('Edit', 'এডিট')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteSellerConfirmId(sp.id)}
                          aria-label="Delete product"
                          className="min-h-[42px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-12 bg-slate-900/50 rounded-2xl border border-slate-800 p-6 space-y-2.5">
              <Store className="w-10 h-10 text-slate-600 mx-auto" />
              <h4 className="text-sm font-bold text-slate-300">{t.products.noSellerProductsTitle}</h4>
              <p className="text-xs text-slate-400 leading-relaxed">{t.products.noSellerProductsDesc}</p>
              <button
                type="button"
                onClick={openAddSellerProduct}
                className="mt-2 px-5 min-h-[44px] bg-amber-500 text-slate-950 font-extrabold text-xs rounded-xl shadow-md inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{t.products.addSellerProduct}</span>
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* DARAZ-STYLE PRODUCT DETAILS, OPTIONS, REVIEWS & CHECKOUT MODAL */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 p-safe">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
            {/* Daraz-Style Interactive Multi-Photo & Video Gallery */}
            {(() => {
              const galleryImgs = getProductGalleryImages(selectedProduct);
              const slides: Array<{ type: 'image' | 'video'; url: string }> = galleryImgs.map((raw) => ({
                type: 'image',
                url: resolveProductImage(raw)
              }));
              const resolvedVideo = selectedProduct.video
                ? resolveProductMediaUrl(selectedProduct.video)
                : '';
              if (resolvedVideo) {
                slides.push({ type: 'video', url: resolvedVideo });
              }
              if (slides.length === 0) {
                slides.push({ type: 'image', url: resolveProductImage(selectedProduct.image) });
              }
              const safeIdx = Math.max(0, Math.min(activeMediaIndex, slides.length - 1));
              const activeSlide = slides[safeIdx];
              const slideErrorKey = `${selectedProduct.id}-${safeIdx}`;

              return (
                <>
                  <div className="relative h-56 sm:h-64 w-full bg-slate-950 shrink-0 overflow-hidden">
                    {activeSlide.type === 'video' ? (
                      <video
                        key={activeSlide.url}
                        src={activeSlide.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : !failedImages[slideErrorKey] ? (
                      <img
                        src={activeSlide.url}
                        alt={selectedProduct.title}
                        referrerPolicy="no-referrer"
                        onError={() => markImageFailed(slideErrorKey)}
                        className="w-full h-full object-contain bg-slate-950"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 p-4 text-center">
                        <ShoppingBag className="w-10 h-10 text-slate-600 mb-1.5" />
                        <span className="text-xs text-slate-400 font-semibold">
                          {selectedProduct.title}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedProduct(null)}
                      className="absolute top-3 right-3 w-10 h-10 rounded-full bg-slate-950/85 text-white flex items-center justify-center hover:bg-slate-900 border border-slate-700 z-10"
                      aria-label="Close modal"
                    >
                      <X className="w-4 h-4" />
                    </button>

                    {slides.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveMediaIndex((prev) => (prev - 1 + slides.length) % slides.length)
                          }
                          aria-label="Previous media"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white flex items-center justify-center border border-slate-700/80"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveMediaIndex((prev) => (prev + 1) % slides.length)}
                          aria-label="Next media"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white flex items-center justify-center border border-slate-700/80"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                        <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded bg-slate-950/85 text-[11px] font-bold text-slate-200 tabular-nums">
                          {safeIdx + 1} / {slides.length}
                        </span>
                      </>
                    )}
                  </div>

                  {slides.length > 1 && (
                    <div className="px-3 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
                      {slides.map((slide, idx) => {
                        const isSelected = idx === safeIdx;
                        return (
                          <button
                            key={`${slide.type}-${idx}`}
                            type="button"
                            onClick={() => setActiveMediaIndex(idx)}
                            className={`relative w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                              isSelected
                                ? 'border-amber-400 ring-1 ring-amber-400/50'
                                : 'border-slate-800 opacity-75 hover:opacity-100'
                            }`}
                          >
                            {slide.type === 'video' ? (
                              <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center gap-0.5 text-sky-400">
                                <Video className="w-4 h-4" />
                                <span className="text-[9px] font-bold uppercase text-slate-200">
                                  Video
                                </span>
                              </div>
                            ) : (
                              <img
                                src={slide.url}
                                alt={`${selectedProduct.title} ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}

            {/* Modal Tabs */}
            <div className="px-4 pt-3 pb-2 bg-slate-900 border-b border-slate-800 shrink-0">
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalTab('details')}
                  className={`flex-1 min-h-[40px] text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    modalTab === 'details'
                      ? 'bg-slate-800 text-amber-400'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>
                    {t.products.detailsReviewsTab} ({selectedProductComments.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!checkoutAttemptKeyRef.current) {
                      checkoutAttemptKeyRef.current = createCheckoutAttemptKey();
                    }
                    setModalTab('checkout');
                  }}
                  className={`flex-1 min-h-[40px] text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    modalTab === 'checkout'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{t.products.checkoutTab}</span>
                </button>
              </div>
            </div>

            {/* Scrollable Modal Content */}
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {modalTab === 'details' ? (
                <>
                  {/* Product Header & Pricing */}
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums flex-wrap">
                      <span className="font-semibold text-amber-400">{selectedProduct.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selectedProduct.stock > 0
                          ? `${selectedProduct.stock} ${t.products.inStock}`
                          : t.products.outOfStock}
                      </span>
                      {selectedProduct.sellerId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-sky-400 font-semibold">
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            {selectedProduct.sellerName || t.products.soldByLabel}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-base font-extrabold text-white mt-0.5 leading-snug">
                      {selectedProduct.title}
                    </h3>

                    <div className="flex items-baseline gap-2 mt-2 flex-wrap tabular-nums">
                      <span className="text-xl font-black text-amber-400">
                        ${selectedProduct.price.toFixed(2)} USDT
                      </span>
                      {selectedDiscountPct && selectedProduct.originalPrice && (
                        <>
                          <span className="text-xs text-slate-500 line-through">
                            ${selectedProduct.originalPrice.toFixed(2)}
                          </span>
                          <span className="text-xs font-bold text-orange-400">
                            -{selectedDiscountPct}% {t.products.offLabel}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Transparent Delivery Info Row */}
                    <div className="mt-2.5 pt-2.5 border-t border-slate-800 flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-300 flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>{t.products.deliveryChargeLabel}</span>
                      </span>
                      <span className="font-bold text-white">
                        {selectedEffectiveDelivery === 0
                          ? t.products.freeDelivery
                          : `$${selectedEffectiveDelivery.toFixed(2)} USDT`}
                      </span>
                    </div>
                  </div>

                  {/* Custom Selectable Options (Color, Size, Strap, Edition, etc.) */}
                  {Array.isArray(selectedProduct.customOptions) &&
                    selectedProduct.customOptions.length > 0 && (
                      <div className="space-y-3 pt-3 border-t border-slate-800">
                        <span className="text-xs font-extrabold text-white block">
                          {t.products.customOptionsTitle}
                        </span>
                        {selectedProduct.customOptions.map((group) => (
                          <div key={group.name} className="space-y-1.5">
                            <div className="text-[11px] text-slate-400 flex items-center justify-between">
                              <span>{group.name}</span>
                              <span className="text-slate-200 font-semibold">
                                {selectedOptions[group.name] || group.values[0]}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {group.values.map((val) => {
                                const isActive =
                                  (selectedOptions[group.name] || group.values[0]) === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() => handleSelectOption(group.name, val)}
                                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                                      isActive
                                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                                    }`}
                                  >
                                    {val}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* Quantity Stepper */}
                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-white block">
                        {t.products.quantityLabel}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {t.products.subtotalLabel}: ${selectedSubtotal.toFixed(2)} USDT
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-1">
                      <button
                        type="button"
                        disabled={quantity <= 1}
                        onClick={() => updateQuantity(-1)}
                        aria-label="Decrease quantity"
                        className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-xs font-extrabold text-white tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={quantity >= Math.min(20, selectedProduct.stock)}
                        onClick={() => updateQuantity(1)}
                        aria-label="Increase quantity"
                        className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Description & Features */}
                  <div className="pt-3 border-t border-slate-800 space-y-2.5">
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {selectedProduct.description}
                    </p>

                    {selectedProduct.features && selectedProduct.features.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-400 block">
                          {t.products.features}
                        </span>
                        {selectedProduct.features.map((feature, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 text-xs text-slate-200">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{feature}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Customer Ratings & Comments */}
                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <MessageSquare className="w-4 h-4 text-amber-400" />
                        <span>{t.products.commentsTitle}</span>
                      </h4>
                      <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                        {selectedProductComments.length} {t.products.reviewsLabel}
                      </span>
                    </div>

                    {currentUser ? (
                      <form
                        onSubmit={handleSubmitComment}
                        className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-400">
                            {t.products.ratingLabel}
                          </span>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setCommentRating(star)}
                                aria-label={`${star} stars`}
                                className="p-1.5 rounded hover:bg-slate-800 transition-colors"
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    star <= commentRating
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-slate-600'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          maxLength={500}
                          value={commentText}
                          onChange={(e) => {
                            setCommentText(e.target.value);
                            if (commentError) setCommentError('');
                          }}
                          placeholder={t.products.writeCommentPlaceholder}
                          className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
                        />

                        {commentError && (
                          <p className="text-[11px] text-rose-400 font-medium">{commentError}</p>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={isSubmittingComment}
                            className="px-4 min-h-[40px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition-all"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {isSubmittingComment
                                ? t.products.submittingComment
                                : t.products.submitComment}
                            </span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsAuthModalOpen(true)}
                        className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-800 hover:border-amber-500/40 text-xs font-semibold text-amber-400 transition-colors px-3"
                      >
                        {t.products.signInToComment}
                      </button>
                    )}

                    {/* Reviews Feed */}
                    {selectedProductComments.length > 0 ? (
                      <div className="space-y-2.5">
                        {selectedProductComments.map((c) => (
                          <div
                            key={c.id}
                            className="rounded-xl bg-slate-950/75 border border-slate-800/80 p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {c.userAvatar ? (
                                  <img
                                    src={c.userAvatar}
                                    alt={c.userName}
                                    referrerPolicy="no-referrer"
                                    className="w-7 h-7 rounded-full object-cover border border-slate-700 shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center justify-center shrink-0">
                                    {c.userName?.charAt(0)?.toUpperCase() || 'U'}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1">
                                    <span className="text-xs font-bold text-white truncate">
                                      {c.userName}
                                    </span>
                                    {c.isVerified && (
                                      <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                    )}
                                  </div>
                                  <span className="text-[10px] text-slate-500 block">
                                    {new Date(c.createdAt).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`w-3 h-3 ${
                                      s <= (c.rating || 5)
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-slate-700'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>

                            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                              {c.comment}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-slate-950/60 border border-slate-800/70 p-4 text-center text-xs text-slate-400">
                        {t.products.noCommentsYet}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* DARAZ-STYLE CHECKOUT & SHIPPING FORM */
                <form id="product-checkout-form" onSubmit={handlePurchase} className="space-y-4">
                  {checkoutError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-rose-950/90 border border-rose-500/60 px-3 py-2.5 text-xs text-rose-100 font-semibold flex items-start gap-2 shadow-lg"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{checkoutError}</span>
                    </div>
                  )}

                  {/* Compact Order Item + Editable Quantity & Options */}
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-white truncate">
                          {selectedProduct.title}
                        </h4>
                        <span className="text-[11px] text-amber-400 font-bold tabular-nums">
                          ${selectedProduct.price.toFixed(2)} × {quantity} = ${selectedSubtotal.toFixed(2)} USDT
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg p-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={quantity <= 1}
                          onClick={() => updateQuantity(-1)}
                          aria-label="Decrease quantity"
                          className="w-8 h-8 rounded-md hover:bg-slate-800 disabled:opacity-40 text-white flex items-center justify-center"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-bold text-white tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          disabled={quantity >= Math.min(20, selectedProduct.stock)}
                          onClick={() => updateQuantity(1)}
                          aria-label="Increase quantity"
                          className="w-8 h-8 rounded-md hover:bg-slate-800 disabled:opacity-40 text-white flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {Array.isArray(selectedProduct.customOptions) &&
                      selectedProduct.customOptions.length > 0 && (
                        <div className="pt-2 border-t border-slate-800/80 space-y-2">
                          {selectedProduct.customOptions.map((group) => (
                            <div key={group.name} className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] text-slate-400 mr-1">{group.name}:</span>
                              {group.values.map((val) => {
                                const isActive =
                                  (selectedOptions[group.name] || group.values[0]) === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() => handleSelectOption(group.name, val)}
                                    className={`px-2.5 min-h-[30px] rounded-md text-[11px] font-semibold border transition-colors ${
                                      isActive
                                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                                    }`}
                                  >
                                    {val}
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      )}
                  </div>

                  {/* Payment Options: Full Payment vs Delivery Charge Only (COD) */}
                  <div className="space-y-2">
                    <span className="text-xs font-extrabold text-white block">
                      {t.products.paymentOptionLabel}
                    </span>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMode('full');
                          setCheckoutError('');
                        }}
                        className={`w-full min-h-[54px] text-left rounded-xl p-3 border transition-all flex items-center justify-between gap-2 ${
                          paymentMode === 'full'
                            ? 'bg-amber-500/10 border-amber-500 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold flex items-center gap-1.5">
                            <Wallet className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{t.products.fullPaymentOption}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                            {t.products.fullPaymentDesc}
                          </p>
                        </div>
                        <span className="text-xs font-black text-amber-400 tabular-nums shrink-0">
                          ${fullPaymentTotal.toFixed(2)} USDT
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMode('delivery_only');
                          setCheckoutError('');
                        }}
                        className={`w-full min-h-[54px] text-left rounded-xl p-3 border transition-all flex items-center justify-between gap-2 ${
                          paymentMode === 'delivery_only'
                            ? 'bg-sky-500/10 border-sky-500 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span>{t.products.deliveryChargeOnlyOption}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                            {t.products.deliveryChargeOnlyDesc}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-black text-sky-400 tabular-nums block">
                            ${selectedEffectiveDelivery.toFixed(2)} USDT
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums block">
                            +{selectedSubtotal.toFixed(2)} COD
                          </span>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Delivery & Contact Form */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    <span className="text-xs font-extrabold text-white block">
                      {t.products.deliveryInfoTitle}
                    </span>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                        {t.products.fullNameLabel} *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={shippingFullName}
                        onChange={(e) => {
                          setShippingFullName(e.target.value);
                          if (checkoutError) setCheckoutError('');
                        }}
                        placeholder={t.products.fullNamePlaceholder}
                        className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                          {t.products.mobileNumberLabel} *
                        </label>
                        <input
                          type="tel"
                          required
                          maxLength={25}
                          value={shippingPhone}
                          onChange={(e) => {
                            setShippingPhone(e.target.value);
                            if (checkoutError) setCheckoutError('');
                          }}
                          placeholder={t.products.mobileNumberPlaceholder}
                          className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                          {t.products.cityLabel} *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={80}
                          value={shippingCity}
                          onChange={(e) => {
                            setShippingCity(e.target.value);
                            if (checkoutError) setCheckoutError('');
                          }}
                          placeholder={t.products.cityPlaceholder}
                          className="w-full min-h-[44px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                        {t.products.addressLabel} *
                      </label>
                      <textarea
                        rows={2}
                        required
                        maxLength={240}
                        value={shippingAddress}
                        onChange={(e) => {
                          setShippingAddress(e.target.value);
                          if (checkoutError) setCheckoutError('');
                        }}
                        placeholder={t.products.addressPlaceholder}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                          {t.products.postalCodeOptional}
                        </label>
                        <input
                          type="text"
                          maxLength={20}
                          value={shippingPostalCode}
                          onChange={(e) => setShippingPostalCode(e.target.value)}
                          placeholder={t.products.postalCodePlaceholder}
                          className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                          {t.products.deliveryNoteOptional}
                        </label>
                        <input
                          type="text"
                          maxLength={160}
                          value={shippingNote}
                          onChange={(e) => setShippingNote(e.target.value)}
                          placeholder={t.products.deliveryNotePlaceholder}
                          className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Itemized Summary */}
                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-1.5 text-xs tabular-nums">
                    <div className="flex items-center justify-between text-slate-400">
                      <span>
                        {t.products.productPriceLabel} ({quantity} × ${selectedProduct.price.toFixed(2)})
                      </span>
                      <span className="text-white font-semibold">
                        ${selectedSubtotal.toFixed(2)} USDT
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-400">
                      <span>{t.products.deliveryChargeLabel}</span>
                      <span className="text-white font-semibold">
                        ${selectedEffectiveDelivery.toFixed(2)} USDT
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between font-extrabold">
                      <span className="text-white">{t.products.payableNowLabel}</span>
                      <span className="text-amber-400 text-sm">
                        ${payableNowTotal.toFixed(2)} USDT
                      </span>
                    </div>
                    {dueOnDeliveryTotal > 0 && (
                      <div className="flex items-center justify-between text-sky-400 font-semibold">
                        <span>{t.products.dueOnDeliveryLabel}</span>
                        <span>${dueOnDeliveryTotal.toFixed(2)} USDT</span>
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between">
                      <span className="text-slate-400">{t.products.yourUsdtBalance}</span>
                      <span
                        className={`font-bold ${
                          currentUser && currentUser.balance >= payableNowTotal
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        ${currentUser ? currentUser.balance.toFixed(2) : '0.00'} USDT
                      </span>
                    </div>
                  </div>
                </form>
              )}
            </div>

            {/* Sticky Modal Action Bar */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/60 shrink-0 flex gap-2">
              {modalTab === 'details' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedProduct(null)}
                    className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors"
                  >
                    {t.products.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={
                      !selectedProduct.isAvailable ||
                      selectedProduct.stock <= 0 ||
                      Boolean(currentUser && selectedProduct.sellerId && selectedProduct.sellerId === currentUser.id)
                    }
                    onClick={() => {
                      if (!checkoutAttemptKeyRef.current) {
                        checkoutAttemptKeyRef.current = createCheckoutAttemptKey();
                      }
                      setModalTab('checkout');
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5"
                  >
                    <span>
                      {currentUser && selectedProduct.sellerId && selectedProduct.sellerId === currentUser.id
                        ? t.products.ownProductLabel
                        : t.products.proceedToCheckout}
                    </span>
                    {!(currentUser && selectedProduct.sellerId && selectedProduct.sellerId === currentUser.id) && (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setModalTab('details')}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors flex items-center justify-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{tr('Back', 'পিছনে')}</span>
                  </button>
                  <button
                    type="submit"
                    form="product-checkout-form"
                    disabled={
                      isBuying ||
                      !selectedProduct.isAvailable ||
                      selectedProduct.stock <= 0 ||
                      Boolean(currentUser && selectedProduct.sellerId && selectedProduct.sellerId === currentUser.id)
                    }
                    className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5"
                  >
                    {isBuying ? (
                      <span>{t.products.ordering}</span>
                    ) : (
                      <>
                        <span>
                          {t.products.confirmOrder} (${payableNowTotal.toFixed(2)})
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VERIFIED SELLER ADD / EDIT PRODUCT MODAL (STRICTLY GATED ON isVerifiedSeller) */}
      {isVerifiedSeller && editingSellerProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 p-safe">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 shrink-0">
              <h3 className="text-sm font-black text-white flex items-center gap-1.5">
                <Store className="w-4 h-4 text-amber-400" />
                <span>
                  {editingSellerProduct.id
                    ? t.products.editSellerProduct
                    : t.products.addSellerProduct}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingSellerProduct(null)}
                className="w-9 h-9 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              id="seller-product-form"
              onSubmit={handleSaveSellerProduct}
              className="p-4 space-y-3 overflow-y-auto flex-1 text-xs"
            >
              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {tr('Product Title', 'পণ্যের নাম')} *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={editingSellerProduct.title || ''}
                  onChange={(e) =>
                    setEditingSellerProduct({ ...editingSellerProduct, title: e.target.value })
                  }
                  placeholder={tr('e.g. Wireless Earbuds Pro', 'যেমন: ওয়্যারলেস ইয়ারবাডস প্রো')}
                  className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {tr('Price (USDT)', 'দাম (USDT)')} *
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.01"
                    required
                    value={editingSellerProduct.price ?? ''}
                    onChange={(e) =>
                      setEditingSellerProduct({
                        ...editingSellerProduct,
                        price: parseFloat(e.target.value) || 0
                      })
                    }
                    className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs font-bold text-amber-400 tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {tr('MRP (Opt)', 'পূর্বমূল্য')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={sellerOriginalPriceInput}
                    onChange={(e) => setSellerOriginalPriceInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {tr('Delivery ($)', 'ডেলিভারি ($)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={sellerDeliveryChargeInput}
                    onChange={(e) => setSellerDeliveryChargeInput(e.target.value)}
                    placeholder={`$${globalDeliveryCharge.toFixed(1)}`}
                    className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs font-bold text-sky-400 tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {tr('Category', 'ক্যাটাগরি')} *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={editingSellerProduct.category || ''}
                    onChange={(e) =>
                      setEditingSellerProduct({ ...editingSellerProduct, category: e.target.value })
                    }
                    placeholder="Electronics"
                    className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 block mb-1">
                    {tr('Stock Qty', 'স্টক সংখ্যা')} *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editingSellerProduct.stock ?? 0}
                    onChange={(e) =>
                      setEditingSellerProduct({
                        ...editingSellerProduct,
                        stock: parseInt(e.target.value) || 0
                      })
                    }
                    className="w-full min-h-[42px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Image URL / Upload / Studio Preset */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-400">
                    {tr('Product Photo (Preset, URL, or Gallery)', 'পণ্যের ছবি')}
                  </label>
                  <label className="text-[11px] font-bold text-amber-400 cursor-pointer hover:underline">
                    <span>{tr('Upload Photo', 'ছবি আপলোড')}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSellerPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={editingSellerProduct.image || ''}
                  onChange={(e) =>
                    setEditingSellerProduct({ ...editingSellerProduct, image: e.target.value })
                  }
                  placeholder="https://... or choose preset below"
                  className="w-full min-h-[40px] bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
                <div className="flex gap-1.5 overflow-x-auto pt-1">
                  {PRODUCT_IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() =>
                        setEditingSellerProduct({ ...editingSellerProduct, image: preset.key })
                      }
                      className={`shrink-0 rounded-lg border p-1 flex items-center gap-1.5 text-[10px] transition-colors ${
                        editingSellerProduct.image === preset.key
                          ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <img
                        src={preset.preview}
                        alt={preset.label}
                        className="w-6 h-6 rounded object-cover"
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Selectable Options Builder */}
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                    <span>{tr('Custom Options (Color, Size)', 'কাস্টম অপশন (রঙ, সাইজ)')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (sellerCustomOptionsDraft.length < 6) {
                        setSellerCustomOptionsDraft((prev) => [...prev, { name: '', valuesText: '' }]);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-[10px] flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{tr('Add', 'যোগ করুন')}</span>
                  </button>
                </div>

                {sellerCustomOptionsDraft.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) =>
                        setSellerCustomOptionsDraft((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                        )
                      }
                      placeholder={tr('Option', 'অপশন')}
                      className="col-span-4 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      value={row.valuesText}
                      onChange={(e) =>
                        setSellerCustomOptionsDraft((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, valuesText: e.target.value } : r))
                        )
                      }
                      placeholder={tr('Values (comma)', 'মান (কমা দিয়ে)')}
                      className="col-span-7 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSellerCustomOptionsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 p-1.5 rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center"
                      aria-label="Remove option"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {tr('Description', 'পণ্যের বিবরণ')} *
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={1200}
                  value={editingSellerProduct.description || ''}
                  onChange={(e) =>
                    setEditingSellerProduct({ ...editingSellerProduct, description: e.target.value })
                  }
                  placeholder={tr('Describe quality, warranty, or delivery...', 'পণ্যের মান ও ডেলিভারি বিবরণ লিখুন...')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 block mb-1">
                  {tr('Key Highlights (one per line)', 'বিশেষ বৈশিষ্ট্য (প্রতি লাইনে একটি)')}
                </label>
                <textarea
                  rows={2}
                  value={sellerFeaturesInput}
                  onChange={(e) => setSellerFeaturesInput(e.target.value)}
                  placeholder={tr('Fast Delivery\nOriginal Quality', 'দ্রুত ডেলিভারি\nঅরিজিনাল কোয়ালিটি')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>
            </form>

            <div className="p-4 border-t border-slate-800 bg-slate-950/60 shrink-0 flex gap-2">
              <button
                type="button"
                onClick={() => setEditingSellerProduct(null)}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
              >
                {t.products.cancel}
              </button>
              <button
                type="submit"
                form="seller-product-form"
                disabled={isSavingSellerProduct}
                className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold shadow-md shadow-amber-500/20"
              >
                {isSavingSellerProduct
                  ? tr('Publishing...', 'সেভ হচ্ছে...')
                  : tr('Publish to Shop', 'শপে প্রকাশ করুন')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* DARAZ-STYLE VISUAL PRODUCT SEARCH MODAL (Camera / Gallery Upload) */}
      {isVisualSearchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 pt-safe px-safe"
          onClick={() => !isVisualSearching && setIsVisualSearchOpen(false)}
        >
          <div
            className="bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-md p-5 space-y-4 shadow-2xl pb-safe sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">{t.products.visualSearchTitle}</h3>
                  <p className="text-[11px] text-slate-400">{t.products.visualSearchSubtitle}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isVisualSearching}
                onClick={() => setIsVisualSearchOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center disabled:opacity-50"
                aria-label="Close visual search"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Hidden File Inputs for Camera & Gallery */}
            <input
              ref={visualCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleVisualFilePicked}
              className="hidden"
            />
            <input
              ref={visualGalleryInputRef}
              type="file"
              accept="image/*"
              onChange={handleVisualFilePicked}
              className="hidden"
            />

            {visualSearchPreview && (
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[4/3] max-h-52 mx-auto flex items-center justify-center">
                <img
                  src={visualSearchPreview}
                  alt="Product search preview"
                  className="w-full h-full object-contain"
                />
                {isVisualSearching && (
                  <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-amber-400 p-4 text-center">
                    <Loader2 className="w-7 h-7 animate-spin" />
                    <span className="text-xs font-bold text-white">{t.products.visualSearching}</span>
                  </div>
                )}
              </div>
            )}

            {!visualSearchPreview && isVisualSearching && (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-amber-400">
                <Loader2 className="w-7 h-7 animate-spin" />
                <span className="text-xs font-bold text-white">{t.products.visualSearching}</span>
              </div>
            )}

            {visualSearchError && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{visualSearchError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isVisualSearching}
                onClick={() => visualCameraInputRef.current?.click()}
                className="min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-md shadow-amber-500/20"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>{t.products.takePhotoBtn}</span>
              </button>

              <button
                type="button"
                disabled={isVisualSearching}
                onClick={() => visualGalleryInputRef.current?.click()}
                className="min-h-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white border border-slate-700 font-extrabold text-xs flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{t.products.uploadPhotoBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Seller Order Product Image Lightbox */}
      {previewSellerOrderImg && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewSellerOrderImg(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {previewSellerOrderImg.title}
                </div>
                <div className="text-[10px] font-mono text-cyan-400">
                  #{previewSellerOrderImg.orderId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSellerOrderImg(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
                aria-label="Close product preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 p-3 flex items-center justify-center">
              <img
                src={previewSellerOrderImg.image}
                alt={previewSellerOrderImg.title}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
