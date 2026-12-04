import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { resolveProductImage } from '../../utils/productImages';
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
  Plus
} from 'lucide-react';
import { Product, OrderPaymentMode } from '../../types';

export const MobileProducts: React.FC = () => {
  const {
    products,
    userOrders,
    productComments,
    settings,
    currentUser,
    buyProduct,
    addProductComment,
    fetchProductComments,
    setIsAuthModalOpen,
    t,
    tr
  } = useApp();

  const [activeTab, setActiveTab] = useState<'catalog' | 'orders'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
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

  // Review / comment state
  const [commentText, setCommentText] = useState('');
  const [commentRating, setCommentRating] = useState(5);
  const [commentError, setCommentError] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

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

  const filteredProducts = visibleProducts.filter((p) => {
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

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
    if (!selectedProduct) return;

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

    setCheckoutError('');
    setIsBuying(true);
    const res = await buyProduct(selectedProduct.id, {
      paymentMode,
      quantity,
      selectedOptions,
      shippingInfo: {
        fullName: cleanName,
        phone: cleanPhone,
        city: cleanCity,
        address: cleanAddress,
        ...(shippingPostalCode.trim() ? { postalCode: shippingPostalCode.trim() } : {}),
        ...(shippingNote.trim() ? { note: shippingNote.trim() } : {})
      }
    });
    setIsBuying(false);

    if (res.success) {
      setSelectedProduct(null);
      setActiveTab('orders');
    } else if (res.error) {
      setCheckoutError(res.error);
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

  const totalOrderValue = userOrders.reduce(
    (sum, o) => sum + Number(o.productPrice || 0) + Number(o.deliveryCharge || 0),
    0
  );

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
      {/* Top Segmented Control */}
      <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`flex-1 min-h-[42px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'catalog'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>{t.products.productsTab} ({visibleProducts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`flex-1 min-h-[42px] py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeTab === 'orders'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>{t.products.myPlansTab} ({userOrders.length})</span>
        </button>
      </div>

      {activeTab === 'catalog' ? (
        <div className="space-y-3.5">
          {/* Search bar */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.products.searchPlaceholder}
              className="w-full min-h-[44px] bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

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

                      {/* Unboxed Metadata: Category / Rating / Stock */}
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
                      disabled={product.stock <= 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        openProductModal(product, 'checkout');
                      }}
                      className="w-full min-h-[40px] sm:min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <span>{product.stock > 0 ? t.products.buyNow : t.products.outOfStock}</span>
                      {product.stock > 0 && <ArrowRight className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredProducts.length === 0 && (
            <div className="text-center py-12 bg-slate-900/50 rounded-2xl border border-slate-800 p-6">
              <Layers className="w-10 h-10 text-slate-600 mx-auto mb-2" />
              <h4 className="text-sm font-bold text-slate-300">{t.products.noProductsFound}</h4>
              <p className="text-xs text-slate-500 mt-1">{t.products.noProductsHint}</p>
            </div>
          )}
        </div>
      ) : (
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
                        <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" />
                          {t.products.orderConfirmedStatus}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white leading-snug mt-1">
                        {order.productTitle}
                        <span className="text-amber-400 font-extrabold ml-1.5 tabular-nums">
                          ×{qty}
                        </span>
                      </h4>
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
                      <span className="text-xs font-black text-amber-400 block">
                        ${paidAmt.toFixed(2)} {tr('Paid', 'পরিশোধিত')}
                      </span>
                      <span
                        className={`text-[10px] font-semibold block mt-0.5 ${
                          isDeliveryOnly ? 'text-sky-400' : 'text-emerald-400'
                        }`}
                      >
                        {isDeliveryOnly
                          ? `${t.products.dueOnDeliveryLabel}: $${dueCod.toFixed(2)}`
                          : t.products.fullPaymentOption}
                      </span>
                    </div>
                  </div>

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
      )}

      {/* DARAZ-STYLE PRODUCT DETAILS, OPTIONS, REVIEWS & CHECKOUT MODAL */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 p-safe">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
            {/* Hero Product Image */}
            <div className="relative h-44 w-full bg-slate-950 shrink-0 overflow-hidden">
              {!failedImages[selectedProduct.id] ? (
                <img
                  src={resolveProductImage(selectedProduct.image)}
                  alt={selectedProduct.title}
                  referrerPolicy="no-referrer"
                  onError={() => markImageFailed(selectedProduct.id)}
                  className="w-full h-full object-cover"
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
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-slate-950/85 text-white flex items-center justify-center hover:bg-slate-900 border border-slate-700"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                  onClick={() => setModalTab('checkout')}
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
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                      <span className="font-semibold text-amber-400">{selectedProduct.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {selectedProduct.stock > 0
                          ? `${selectedProduct.stock} ${t.products.inStock}`
                          : t.products.outOfStock}
                      </span>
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

                  {checkoutError && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300 font-medium">
                      {checkoutError}
                    </div>
                  )}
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
                    disabled={!selectedProduct.isAvailable || selectedProduct.stock <= 0}
                    onClick={() => setModalTab('checkout')}
                    className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5"
                  >
                    <span>{t.products.proceedToCheckout}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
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
                    disabled={isBuying || !selectedProduct.isAvailable || selectedProduct.stock <= 0}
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
    </div>
  );
};
