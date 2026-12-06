export type AppLanguage = 'en' | 'bn';

export const LANGUAGE_STORAGE_KEY = 'ceg_app_language';

export function loadStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (raw === 'bn' || raw === 'en') return raw;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function persistLanguage(lang: AppLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  } catch {
    // ignore storage errors
  }
}

export interface AppStrings {
  nav: {
    home: string;
    products: string;
    wallet: string;
    profile: string;
    connectingServer: string;
    refreshedToast: string;
  };
  language: {
    label: string;
    english: string;
    bangla: string;
    shortEn: string;
    shortBn: string;
    switchedToEn: string;
    switchedToBn: string;
  };
  auth: {
    cloudSyncActive: string;
    encryptedSyncReady: string;
    signInGoogleSubtitle: string;
    signInSubtitle: string;
    registerSubtitle: string;
    signIn: string;
    register: string;
    fullName: string;
    fullNamePlaceholder: string;
    emailAddress: string;
    password: string;
    min6Chars: string;
    enterPassword: string;
    referralOptional: string;
    referralPlaceholder: string;
    signingIn: string;
    creatingAccount: string;
    createFreeAccount: string;
    orContinueWith: string;
    googleSignIn: string;
    back: string;
    googleAccount: string;
    savedAccounts: string;
    signInWithGoogleEmail: string;
    displayNameOptional: string;
    continueWithGoogle: string;
    switchToPassword: string;
    switchToGoogle: string;
  };
  home: {
    userIdSearch: string;
    exampleId: string;
    enterUserIdPlaceholder: string;
    search: string;
    videoGuides: string;
    streamedFromCloud: string;
    liveDepositsWithdrawals: string;
    liveSuccess: string;
    bep20Verified: string;
    depositSuccess: string;
    withdrawalSuccess: string;
    depositPending: string;
    withdrawalPending: string;
    deposit: string;
    withdrawal: string;
    success: string;
    pending: string;
    noLiveFeed: string;
    userProfileView: string;
  };
  products: {
    productsTab: string;
    myPlansTab: string;
    searchPlaceholder: string;
    allCategory: string;
    leftStock: string;
    outOfStock: string;
    dailyIncome: string;
    duration: string;
    days: string;
    totalReturn: string;
    price: string;
    buyNow: string;
    noProductsFound: string;
    noProductsHint: string;
    totalEarnedFromProducts: string;
    totalOrders: string;
    claimProgress: string;
    totalEarned: string;
    remaining: string;
    completed: string;
    expired: string;
    crediting: string;
    nextClaim: string;
    planExpired: string;
    noDailyIncome: string;
    noOrdersTitle: string;
    noOrdersDesc: string;
    browseProducts: string;
    inStock: string;
    features: string;
    yourUsdtBalance: string;
    cancel: string;
    ordering: string;
    confirmOrder: string;
    detailsReviewsTab: string;
    checkoutTab: string;
    proceedToCheckout: string;
    paymentOptionLabel: string;
    fullPaymentOption: string;
    fullPaymentDesc: string;
    deliveryChargeOnlyOption: string;
    deliveryChargeOnlyDesc: string;
    deliveryInfoTitle: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    mobileNumberLabel: string;
    mobileNumberPlaceholder: string;
    cityLabel: string;
    cityPlaceholder: string;
    addressLabel: string;
    addressPlaceholder: string;
    postalCodeOptional: string;
    postalCodePlaceholder: string;
    deliveryNoteOptional: string;
    deliveryNotePlaceholder: string;
    productPriceLabel: string;
    deliveryChargeLabel: string;
    payableNowLabel: string;
    dueOnDeliveryLabel: string;
    commentsTitle: string;
    writeCommentPlaceholder: string;
    submitComment: string;
    submittingComment: string;
    noCommentsYet: string;
    signInToComment: string;
    ratingLabel: string;
    reviewsLabel: string;
    quantityLabel: string;
    customOptionsTitle: string;
    freeDelivery: string;
    deliveryChargeShort: string;
    subtotalLabel: string;
    unitPriceLabel: string;
    offLabel: string;
    totalSpentLabel: string;
    orderConfirmedStatus: string;
    orderPendingStatus: string;
    orderCancelledStatus: string;
    shippingToLabel: string;
    variantsAvailable: string;
    sellerHubTab: string;
    sellerOrdersSubTab: string;
    sellerProductsSubTab: string;
    addSellerProduct: string;
    editSellerProduct: string;
    sellerRevenueLabel: string;
    pendingOrdersLabel: string;
    listedProductsLabel: string;
    soldByLabel: string;
    ownProductLabel: string;
    escrowHeldNotice: string;
    escrowRefundedNotice: string;
    markSuccessBtn: string;
    cancelRefundBtn: string;
    confirmSuccessQuestion: string;
    confirmCancelQuestion: string;
    noSellerOrdersTitle: string;
    noSellerOrdersDesc: string;
    noSellerProductsTitle: string;
    noSellerProductsDesc: string;
    collectAmountLabel: string;
    visualSearchTitle: string;
    visualSearchSubtitle: string;
    takePhotoBtn: string;
    uploadPhotoBtn: string;
    visualSearching: string;
    visualFoundLabel: string;
    visualNotFoundTitle: string;
    visualNotFoundDesc: string;
    clearVisualFilter: string;
    tryAnotherPhoto: string;
  };
  wallet: {
    balanceLabel: string;
    totalDeposited: string;
    totalWithdrawn: string;
    depositTab: string;
    withdrawTab: string;
    agentTab: string;
    usdtChannel: string;
    binanceChannel: string;
    bdBankingChannel: string;
    depositViaBinance: string;
    depositUsdt: string;
    bangladeshBanking: string;
    minimum: string;
    selectMobileBanking: string;
    network: string;
    binanceChannelLabel: string;
    changeNetwork: string;
    chooseChangeNetwork: string;
    selectBinanceChannel: string;
    tapToSwitchNetwork: string;
    networkMatchTip: string;
    receivingNumber: string;
    binancePayId: string;
    depositAddress: string;
    paymentChannel: string;
    paymentMethod: string;
    selectedNetwork: string;
    minimumDeposit: string;
    exchangeRate: string;
    estimatedArrival: string;
    confirmationsFee: string;
    depositAmountLabel: string;
    bdtEquivalent: string;
    payableInBdt: string;
    adminRateLabel: string;
    depositHistoryTitle: string;
    noDepositsYet: string;
    withdrawPaused: string;
    withdrawMethodsDisabled: string;
    withdrawDisabledDesc: string;
    availableBalance: string;
    maxBdt: string;
    selectPayoutMethod: string;
    amountBdtLabel: string;
    charge: string;
    withdrawalAmount: string;
    transactionCharge: string;
    walletDeduction: string;
    netPayout: string;
    submittingRequest: string;
    yourWithdrawalsTitle: string;
    noWithdrawalsYet: string;
    verifiedAgentsTitle: string;
    verifiedAgentsSubtitle: string;
    searchAgentsPlaceholder: string;
    verifiedCountLabel: string;
    acceptedPaymentMethods: string;
    adminVerified: string;
  };
  profile: {
    countryRegion: string;
    vBadgeTitle: string;
    unlocked: string;
    autoLocked: string;
    totalVolume: string;
    autoAttached: string;
    paymentContacts: string;
    done: string;
    customize: string;
    notSignedIn: string;
    notSignedInDesc: string;
    signInRegister: string;
    available: string;
    earned: string;
    referrals: string;
    totalIn: string;
    totalOut: string;
    transactionHistory: string;
    transactionHistoryDesc: string;
    open: string;
    adminPanel: string;
    adminPanelDesc: string;
    myPurchasedOrders: string;
    myPurchasedOrdersDesc: string;
    referralNetworkLinks: string;
    companyLicenseInfo: string;
    companyLicenseInfoDesc: string;
    docs: string;
    officialWhatsapp: string;
    officialWhatsappDesc: string;
    officialTelegram: string;
    officialTelegramDesc: string;
    appLanguage: string;
    interfaceTheme: string;
    darkMode: string;
    lightMode: string;
    quickSwitchUser: string;
    selectDemoAccount: string;
    logoutApp: string;
    editProfile: string;
    changeProfilePhoto: string;
    uploadPhotoHint: string;
    uploadFromDevice: string;
    presetAvatarLabel: string;
    fullNameLabel: string;
    directImageUrl: string;
    saveChanges: string;
    saving: string;
  };
  referral: {
    unlockTitle: string;
    signInRegister: string;
    firstTaskProgram: string;
    signedUp: string;
    successful: string;
    totalEarned: string;
    conversionTracking: string;
    linkClicks: string;
    apkPulls: string;
    signUps: string;
    yourUniqueLink: string;
    copied: string;
    copyLink: string;
    personalInviteCode: string;
    copyCode: string;
    share: string;
    previewLanding: string;
    howItWorks: string;
    step1: string;
    step2: string;
    step3Prefix: string;
    scanToInvite: string;
    scanDesc: string;
    haveFriendCode: string;
    optional: string;
    apply: string;
    linking: string;
    partnerLinked: string;
    activityHistory: string;
    records: string;
    filterPlaceholder: string;
    pendingFirstTask: string;
    noReferralsTitle: string;
    noMatchingTitle: string;
    antiFraudTitle: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, AppStrings> = {
  en: {
    nav: {
      home: 'Home',
      products: 'Products',
      wallet: 'Wallet',
      profile: 'Profile',
      connectingServer: 'Connecting to online server...',
      refreshedToast: 'Latest data refreshed successfully!'
    },
    language: {
      label: 'Language',
      english: 'English',
      bangla: 'বাংলা',
      shortEn: 'EN',
      shortBn: 'বাংলা',
      switchedToEn: 'Language changed to English',
      switchedToBn: 'ভাষা বাংলায় পরিবর্তন করা হয়েছে'
    },
    auth: {
      cloudSyncActive: 'Cloud Account Sync Active',
      encryptedSyncReady: 'Encrypted Account Sync Ready',
      signInGoogleSubtitle: 'Sign in with your Google account',
      signInSubtitle: 'Sign in to access your account & wallet',
      registerSubtitle: 'Create a free account to get started',
      signIn: 'Sign In',
      register: 'Register',
      fullName: 'Full Name',
      fullNamePlaceholder: 'Enter your full name',
      emailAddress: 'Email Address',
      password: 'Password',
      min6Chars: '(min 6 chars)',
      enterPassword: 'Enter password',
      referralOptional: 'Referral Code or Invite Link (Optional)',
      referralPlaceholder: 'e.g. CEG882 or paste invite link',
      signingIn: 'Signing In...',
      creatingAccount: 'Creating Account...',
      createFreeAccount: 'Create Free Account',
      orContinueWith: 'Or Continue With',
      googleSignIn: 'Google Sign-In',
      back: 'Back',
      googleAccount: 'Google Account',
      savedAccounts: 'Saved Accounts on This Device',
      signInWithGoogleEmail: 'Sign In With Your Google Email',
      displayNameOptional: 'Display Name (Optional)',
      continueWithGoogle: 'Continue with Google',
      switchToPassword: 'Switch to Email & Password Sign-In',
      switchToGoogle: 'Switch to Google Sign-In'
    },
    home: {
      userIdSearch: 'User ID Search',
      exampleId: 'Example: CEG-882941',
      enterUserIdPlaceholder: 'Enter User ID only...',
      search: 'Search',
      videoGuides: 'Video Guides & Explanations',
      streamedFromCloud: 'Streamed from Cloud',
      liveDepositsWithdrawals: 'Live Deposits & Withdrawals',
      liveSuccess: 'Real-Time',
      bep20Verified: 'All Channels Live',
      depositSuccess: 'Deposit Success',
      withdrawalSuccess: 'Withdrawal Success',
      depositPending: 'Deposit Pending',
      withdrawalPending: 'Withdrawal Pending',
      deposit: 'Deposit',
      withdrawal: 'Withdrawal',
      success: 'Success',
      pending: 'Pending',
      noLiveFeed: 'No deposit or withdrawal records found yet.',
      userProfileView: 'User Profile View'
    },
    products: {
      productsTab: 'Shop',
      myPlansTab: 'My Orders',
      searchPlaceholder: 'Search products, brands or categories...',
      allCategory: 'All',
      leftStock: 'left',
      outOfStock: 'Out of Stock',
      dailyIncome: 'Unit Price',
      duration: 'Delivery',
      days: 'pcs',
      totalReturn: 'Total',
      price: 'Price',
      buyNow: 'Buy Now',
      noProductsFound: 'No products found',
      noProductsHint: 'Choose another category or clear your search.',
      totalEarnedFromProducts: 'Total Order Value',
      totalOrders: 'Total Orders',
      claimProgress: 'Order Summary',
      totalEarned: 'Paid',
      remaining: 'Status',
      completed: 'Confirmed',
      expired: 'Completed',
      crediting: 'Processing...',
      nextClaim: 'Est. Delivery',
      planExpired: 'Delivered',
      noDailyIncome: 'Confirmed',
      noOrdersTitle: 'No orders placed yet',
      noOrdersDesc: 'Browse products, pick your preferred options, and place your order with home delivery.',
      browseProducts: 'Browse Store',
      inStock: 'in stock',
      features: 'Highlights & Specs',
      yourUsdtBalance: 'Your USDT Balance:',
      cancel: 'Cancel',
      ordering: 'Placing Order...',
      confirmOrder: 'Place Order',
      detailsReviewsTab: 'Details & Reviews',
      checkoutTab: 'Checkout',
      proceedToCheckout: 'Order Now',
      paymentOptionLabel: 'Select Payment Option',
      fullPaymentOption: 'Full Payment',
      fullPaymentDesc: 'Pay product total + delivery charge upfront',
      deliveryChargeOnlyOption: 'Delivery Charge Only (COD)',
      deliveryChargeOnlyDesc: 'Pay delivery charge now, pay product price on delivery',
      deliveryInfoTitle: 'Delivery Address & Contact',
      fullNameLabel: 'Full Name',
      fullNamePlaceholder: 'Enter receiver full name',
      mobileNumberLabel: 'Mobile Number',
      mobileNumberPlaceholder: 'e.g. 017XXXXXXXX',
      cityLabel: 'City / District',
      cityPlaceholder: 'e.g. Dhaka, Chattogram, Sylhet',
      addressLabel: 'Full Delivery Address',
      addressPlaceholder: 'House, Road, Area, Thana...',
      postalCodeOptional: 'Postal Code (Optional)',
      postalCodePlaceholder: 'e.g. 1207',
      deliveryNoteOptional: 'Custom Note / Instruction (Optional)',
      deliveryNotePlaceholder: 'Color preference, gift note or delivery instruction...',
      productPriceLabel: 'Product Subtotal',
      deliveryChargeLabel: 'Delivery Charge',
      payableNowLabel: 'Payable Now',
      dueOnDeliveryLabel: 'Cash on Delivery',
      commentsTitle: 'Ratings & Customer Reviews',
      writeCommentPlaceholder: 'Share your review or valuable comment about this product...',
      submitComment: 'Post Comment',
      submittingComment: 'Posting...',
      noCommentsYet: 'No reviews yet. Be the first to share your valuable opinion!',
      signInToComment: 'Sign in to post a review or comment on this product.',
      ratingLabel: 'Your Rating',
      reviewsLabel: 'reviews',
      quantityLabel: 'Quantity',
      customOptionsTitle: 'Select Options',
      freeDelivery: 'Free Delivery',
      deliveryChargeShort: 'Delivery',
      subtotalLabel: 'Subtotal',
      unitPriceLabel: 'Unit Price',
      offLabel: 'OFF',
      totalSpentLabel: 'Total Order Value',
      orderConfirmedStatus: 'Order Confirmed',
      orderPendingStatus: 'Pending Seller Confirmation',
      orderCancelledStatus: 'Cancelled · Refunded',
      shippingToLabel: 'Deliver To',
      variantsAvailable: 'custom options',
      sellerHubTab: 'Seller Hub',
      sellerOrdersSubTab: 'Incoming Orders',
      sellerProductsSubTab: 'My Products',
      addSellerProduct: 'Sell Product',
      editSellerProduct: 'Edit Product',
      sellerRevenueLabel: 'Seller Earnings',
      pendingOrdersLabel: 'Pending Orders',
      listedProductsLabel: 'My Listings',
      soldByLabel: 'Seller',
      ownProductLabel: 'Your Product',
      escrowHeldNotice: 'Payment safely held until seller marks order successful.',
      escrowRefundedNotice: 'Order cancelled — full paid amount refunded to your wallet.',
      markSuccessBtn: 'Mark Success',
      cancelRefundBtn: 'Cancel & Refund',
      confirmSuccessQuestion: 'Confirm delivery success & receive payment?',
      confirmCancelQuestion: 'Cancel order & refund buyer balance?',
      noSellerOrdersTitle: 'No seller orders yet',
      noSellerOrdersDesc: 'Orders for your listed products appear directly here instead of the Admin Panel.',
      noSellerProductsTitle: 'No products listed yet',
      noSellerProductsDesc: 'Add your own product with price, delivery fee, and custom options to start selling.',
      collectAmountLabel: 'Receivable',
      visualSearchTitle: 'Visual Product Search',
      visualSearchSubtitle: 'Upload a product photo or take a picture to check if it is available on our site.',
      takePhotoBtn: 'Take Photo',
      uploadPhotoBtn: 'Upload Photo',
      visualSearching: 'Scanning photo against our store catalog...',
      visualFoundLabel: 'Visual Search Match',
      visualNotFoundTitle: 'Not found on our site',
      visualNotFoundDesc: 'No matching product for this image was found in our store.',
      clearVisualFilter: 'Clear Photo Filter',
      tryAnotherPhoto: 'Try Another Photo'
    },
    wallet: {
      balanceLabel: 'Available Liquid Balance',
      totalDeposited: 'Total Deposited',
      totalWithdrawn: 'Total Withdrawn',
      depositTab: 'Deposit',
      withdrawTab: 'Withdraw',
      agentTab: 'Agent',
      usdtChannel: 'USDT',
      binanceChannel: 'Binance',
      bdBankingChannel: 'BD Banking',
      depositViaBinance: 'Deposit via Binance',
      depositUsdt: 'Deposit USDT',
      bangladeshBanking: 'Bangladesh Banking',
      minimum: 'Minimum',
      selectMobileBanking: 'Select Mobile Banking Method',
      network: 'Network',
      binanceChannelLabel: 'Binance Channel',
      changeNetwork: 'Change Network',
      chooseChangeNetwork: 'Choose & Change Network',
      selectBinanceChannel: 'Select Binance Channel',
      tapToSwitchNetwork: 'Tap any network below to select or switch deposit network',
      networkMatchTip: 'Make sure your sending wallet network matches the exact network you select here.',
      receivingNumber: 'Receiving Number',
      binancePayId: 'Binance Pay ID / UID',
      depositAddress: 'Deposit Address',
      paymentChannel: 'Payment Channel',
      paymentMethod: 'Payment Method',
      selectedNetwork: 'Selected Network',
      minimumDeposit: 'Minimum Deposit',
      exchangeRate: 'Exchange Rate',
      estimatedArrival: 'Estimated Arrival',
      confirmationsFee: 'Confirmations & Fee',
      depositAmountLabel: 'Deposit Amount (USDT)',
      bdtEquivalent: 'Bangla Taka (BDT)',
      payableInBdt: 'Equivalent in Bangla Taka',
      adminRateLabel: 'Admin Dollar Rate',
      depositHistoryTitle: 'Your Deposit History',
      noDepositsYet: 'No deposits submitted yet.',
      withdrawPaused: 'Withdrawals Temporarily Paused',
      withdrawMethodsDisabled: 'All BDT Payout Methods Disabled',
      withdrawDisabledDesc: 'Bangladeshi Taka (bKash, Nagad, Rocket, Upay) withdrawals are currently turned off by Admin. Please check back soon.',
      availableBalance: 'Available Balance',
      maxBdt: 'Max BDT',
      selectPayoutMethod: 'Select Payout Method (bKash / Nagad / Rocket / Upay)',
      amountBdtLabel: 'Amount (BDT ৳)',
      charge: 'Charge',
      withdrawalAmount: 'Withdrawal Amount:',
      transactionCharge: 'Transaction Charge',
      walletDeduction: 'Wallet Deduction',
      netPayout: 'Net Payout',
      submittingRequest: 'Submitting Request...',
      yourWithdrawalsTitle: 'Your Withdrawal Submissions',
      noWithdrawalsYet: 'No withdrawals requested yet.',
      verifiedAgentsTitle: 'Verified Agents',
      verifiedAgentsSubtitle: 'Official admin-verified users for P2P & deposit assistance',
      searchAgentsPlaceholder: 'Search by agent name or User ID...',
      verifiedCountLabel: 'Verified',
      acceptedPaymentMethods: 'Accepted Payment Methods',
      adminVerified: 'Admin Verified'
    },
    profile: {
      countryRegion: 'Country / Region',
      vBadgeTitle: 'Colorful V-Badge ($200+ Deposit)',
      unlocked: 'Unlocked',
      autoLocked: 'Auto-Locked',
      totalVolume: 'Total Volume',
      autoAttached: 'Auto-attached next to name',
      paymentContacts: 'Payment Methods & Contact Links',
      done: 'Done',
      customize: 'Customize',
      notSignedIn: 'Not Signed In',
      notSignedInDesc: 'Sign in with Google or your account credentials to view your profile and balances.',
      signInRegister: 'Sign In / Register',
      available: 'Available',
      earned: 'Earned',
      referrals: 'Referrals',
      totalIn: 'Total In',
      totalOut: 'Total Out',
      transactionHistory: 'Transaction History',
      transactionHistoryDesc: 'View detailed list of deposits, withdrawals, and expenses',
      open: 'Open',
      adminPanel: 'Admin Panel',
      adminPanelDesc: 'Verified Account — Manage directly inside the app',
      myPurchasedOrders: 'My Orders',
      myPurchasedOrdersDesc: 'Track your e-commerce orders & deliveries',
      referralNetworkLinks: 'Referral Network & Links',
      companyLicenseInfo: 'Company License & Info',
      companyLicenseInfoDesc: 'Registration details, corporate credentials & licenses',
      docs: 'Docs',
      officialWhatsapp: 'Official WhatsApp Support',
      officialWhatsappDesc: 'Connect with customer support agent',
      officialTelegram: 'Official Telegram Community',
      officialTelegramDesc: 'Global discussion & announcement channel',
      appLanguage: 'App Language',
      interfaceTheme: 'Interface Theme',
      darkMode: 'Dark Mode',
      lightMode: 'Light Mode',
      quickSwitchUser: 'Quick Switch Test User:',
      selectDemoAccount: 'Select Demo Account',
      logoutApp: 'Log Out of Mobile App',
      editProfile: 'Edit Profile',
      changeProfilePhoto: 'Change Profile Photo',
      uploadPhotoHint: 'Upload a photo from your device or choose an avatar below',
      uploadFromDevice: 'Upload Photo from Gallery / Device',
      presetAvatarLabel: 'Or choose a preset avatar:',
      fullNameLabel: 'Full Name:',
      directImageUrl: 'Direct Image URL:',
      saveChanges: 'Save Profile Changes',
      saving: 'Saving...'
    },
    referral: {
      unlockTitle: 'Unlock Your Unique Invitation Link',
      signInRegister: 'Sign In / Register',
      firstTaskProgram: 'First-Task Bonus Program',
      signedUp: 'Signed Up',
      successful: 'Successful',
      totalEarned: 'Total Earned',
      conversionTracking: 'Referral Conversion Tracking',
      linkClicks: 'Link Clicks',
      apkPulls: 'APK Downloads',
      signUps: 'Sign-Ups',
      yourUniqueLink: 'Your Unique Invitation Link',
      copied: 'Copied!',
      copyLink: 'Copy Link',
      personalInviteCode: 'Personal Invite Code',
      copyCode: 'Copy Code',
      share: 'Share',
      previewLanding: 'Preview Referral APK Landing Page',
      howItWorks: 'How Referral Bonuses Work',
      step1: 'Copy & Share Link',
      step2: 'Friend Signs Up',
      step3Prefix: 'on 1st Task',
      scanToInvite: 'Scan to Invite Friends',
      scanDesc: "Show this QR code to open your unique invitation link directly on your friend's device.",
      haveFriendCode: "Have a Friend's Referral Code?",
      optional: 'Optional',
      apply: 'Apply',
      linking: 'Linking...',
      partnerLinked: 'Referral Partner Linked',
      activityHistory: 'Referral Activity History',
      records: 'records',
      filterPlaceholder: 'Filter referrals by name or User ID...',
      pendingFirstTask: 'Pending 1st Task',
      noReferralsTitle: 'No Referrals Yet',
      noMatchingTitle: 'No Matching Referrals Found',
      antiFraudTitle: 'Anti-Fraud Protection:'
    }
  },
  bn: {
    nav: {
      home: 'হোম',
      products: 'প্রোডাক্ট',
      wallet: 'ওয়ালেট',
      profile: 'প্রোফাইল',
      connectingServer: 'অনলাইন সার্ভারের সাথে সংযোগ হচ্ছে...',
      refreshedToast: 'সর্বশেষ তথ্য সফলভাবে রিফ্রেশ হয়েছে!'
    },
    language: {
      label: 'ভাষা (Language)',
      english: 'English',
      bangla: 'বাংলা',
      shortEn: 'EN',
      shortBn: 'বাংলা',
      switchedToEn: 'Language changed to English',
      switchedToBn: 'ভাষা বাংলায় পরিবর্তন করা হয়েছে'
    },
    auth: {
      cloudSyncActive: 'ক্লাউড অ্যাকাউন্ট সিঙ্ক চালু আছে',
      encryptedSyncReady: 'এনক্রিপ্টেড অ্যাকাউন্ট সিঙ্ক প্রস্তুত',
      signInGoogleSubtitle: 'আপনার Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন',
      signInSubtitle: 'অ্যাকাউন্ট ও ওয়ালেট ব্যবহার করতে সাইন ইন করুন',
      registerSubtitle: 'শুরু করতে আপনার ফ্রি অ্যাকাউন্ট তৈরি করুন',
      signIn: 'সাইন ইন',
      register: 'রেজিস্টার',
      fullName: 'পূর্ণ নাম',
      fullNamePlaceholder: 'আপনার পূর্ণ নাম লিখুন',
      emailAddress: 'ইমেইল ঠিকানা',
      password: 'পাসওয়ার্ড',
      min6Chars: '(সর্বনিম্ন ৬ অক্ষর)',
      enterPassword: 'পাসওয়ার্ড লিখুন',
      referralOptional: 'রেফারেল কোড বা ইনভাইট লিংক (ঐচ্ছিক)',
      referralPlaceholder: 'যেমন: CEG882 বা ইনভাইট লিংক পেস্ট করুন',
      signingIn: 'সাইন ইন হচ্ছে...',
      creatingAccount: 'অ্যাকাউন্ট তৈরি হচ্ছে...',
      createFreeAccount: 'ফ্রি অ্যাকাউন্ট তৈরি করুন',
      orContinueWith: 'অথবা',
      googleSignIn: 'Google দিয়ে সাইন ইন',
      back: 'ফিরে যান',
      googleAccount: 'Google অ্যাকাউন্ট',
      savedAccounts: 'এই ডিভাইসে সেভ করা অ্যাকাউন্ট',
      signInWithGoogleEmail: 'আপনার Google ইমেইল দিয়ে সাইন ইন করুন',
      displayNameOptional: 'প্রদর্শনের নাম (ঐচ্ছিক)',
      continueWithGoogle: 'Google দিয়ে চালিয়ে যান',
      switchToPassword: 'ইমেইল ও পাসওয়ার্ড দিয়ে সাইন ইন করুন',
      switchToGoogle: 'Google সাইন-ইন এ ফিরে যান'
    },
    home: {
      userIdSearch: 'ইউজার আইডি সার্চ',
      exampleId: 'উদাহরণ: CEG-882941',
      enterUserIdPlaceholder: 'শুধুমাত্র ইউজার আইডি লিখুন...',
      search: 'সার্চ',
      videoGuides: 'ভিডিও গাইড ও নির্দেশিকা',
      streamedFromCloud: 'ক্লাউড থেকে সরাসরি',
      liveDepositsWithdrawals: 'লাইভ ডিপোজিট ও উত্তোলন',
      liveSuccess: 'রিয়েল-টাইম',
      bep20Verified: 'সব মাধ্যম লাইভ',
      depositSuccess: 'ডিপোজিট সফল',
      withdrawalSuccess: 'উত্তোলন সফল',
      depositPending: 'ডিপোজিট প্রসেসিং',
      withdrawalPending: 'উত্তোলন প্রসেসিং',
      deposit: 'ডিপোজিট',
      withdrawal: 'উত্তোলন',
      success: 'সফল',
      pending: 'অপেক্ষমান',
      noLiveFeed: 'এখনো কোনো ডিপোজিট বা উত্তোলনের তথ্য পাওয়া যায়নি।',
      userProfileView: 'ইউজার প্রোফাইল'
    },
    products: {
      productsTab: 'শপ',
      myPlansTab: 'আমার অর্ডার',
      searchPlaceholder: 'পণ্য, ব্র্যান্ড বা ক্যাটাগরি খুঁজুন...',
      allCategory: 'সবগুলো',
      leftStock: 'টি বাকি',
      outOfStock: 'স্টক শেষ',
      dailyIncome: 'একক মূল্য',
      duration: 'ডেলিভারি',
      days: 'টি',
      totalReturn: 'মোট মূল্য',
      price: 'মূল্য',
      buyNow: 'অর্ডার করুন',
      noProductsFound: 'কোনো পণ্য পাওয়া যায়নি',
      noProductsHint: 'অন্য ক্যাটাগরি বেছে নিন অথবা সার্চ পরিষ্কার করুন।',
      totalEarnedFromProducts: 'মোট অর্ডারের মূল্য',
      totalOrders: 'মোট অর্ডার',
      claimProgress: 'অর্ডার সারসংক্ষেপ',
      totalEarned: 'পরিশোধিত',
      remaining: 'স্ট্যাটাস',
      completed: 'নিশ্চিত',
      expired: 'সম্পন্ন',
      crediting: 'প্রসেস হচ্ছে...',
      nextClaim: 'ডেলিভারি',
      planExpired: 'ডেলিভারি সম্পন্ন',
      noDailyIncome: 'নিশ্চিত',
      noOrdersTitle: 'এখনও কোনো অর্ডার করা হয়নি',
      noOrdersDesc: 'যেকোনো পণ্য বেছে নিন, পছন্দের কাস্টম অপশন সিলেক্ট করুন এবং হোম ডেলিভারিতে অর্ডার করুন।',
      browseProducts: 'সব পণ্য দেখুন',
      inStock: 'টি স্টকে আছে',
      features: 'বৈশিষ্ট্য ও স্পেসিফিকেশন',
      yourUsdtBalance: 'আপনার USDT ব্যালেন্স:',
      cancel: 'বাতিল',
      ordering: 'অর্ডার হচ্ছে...',
      confirmOrder: 'অর্ডার নিশ্চিত করুন',
      detailsReviewsTab: 'বিবরণ ও মতামত',
      checkoutTab: 'চেকআউট',
      proceedToCheckout: 'এখনই অর্ডার করুন',
      paymentOptionLabel: 'পেমেন্ট অপশন বেছে নিন',
      fullPaymentOption: 'ফুল পেমেন্ট',
      fullPaymentDesc: 'পণ্যের দাম ও ডেলিভারি চার্জ একসাথে পরিশোধ করুন',
      deliveryChargeOnlyOption: 'শুধু ডেলিভারি চার্জ (ক্যাশ অন ডেলিভারি)',
      deliveryChargeOnlyDesc: 'এখন শুধু ডেলিভারি চার্জ দিন, বাকি টাকা ডেলিভারিতে',
      deliveryInfoTitle: 'ডেলিভারির যাবতীয় তথ্য',
      fullNameLabel: 'পূর্ণ নাম',
      fullNamePlaceholder: 'গ্রহীতার পূর্ণ নাম লিখুন',
      mobileNumberLabel: 'মোবাইল নাম্বার',
      mobileNumberPlaceholder: 'যেমন: 017XXXXXXXX',
      cityLabel: 'শহর / জেলা',
      cityPlaceholder: 'যেমন: ঢাকা, চট্টগ্রাম, সিলেট',
      addressLabel: 'সম্পূর্ণ ঠিকানা',
      addressPlaceholder: 'বাসা, রোড, এলাকা, থানা...',
      postalCodeOptional: 'পোস্টাল কোড (ঐচ্ছিক)',
      postalCodePlaceholder: 'যেমন: ১২০৭',
      deliveryNoteOptional: 'কাস্টম নোট / নির্দেশনা (ঐচ্ছিক)',
      deliveryNotePlaceholder: 'পছন্দের রঙ, সাইজ বা ডেলিভারি সংক্রান্ত বিশেষ নির্দেশনা...',
      productPriceLabel: 'পণ্যের মোট দাম',
      deliveryChargeLabel: 'ডেলিভারি চার্জ',
      payableNowLabel: 'এখন পরিশোধযোগ্য',
      dueOnDeliveryLabel: 'ডেলিভারিতে প্রদেয়',
      commentsTitle: 'ক্রেতাদের মূল্যবান মতামত ও কমেন্ট',
      writeCommentPlaceholder: 'এই পণ্যটি সম্পর্কে আপনার মূল্যবান মতামত বা কমেন্ট লিখুন...',
      submitComment: 'কমেন্ট পোস্ট করুন',
      submittingComment: 'পোস্ট হচ্ছে...',
      noCommentsYet: 'এখনো কোনো কমেন্ট নেই। প্রথম মতামতটি আপনি দিন!',
      signInToComment: 'কমেন্ট করতে অনুগ্রহ করে সাইন ইন করুন।',
      ratingLabel: 'রেটিং দিন',
      reviewsLabel: 'কমেন্ট',
      quantityLabel: 'পরিমাণ',
      customOptionsTitle: 'কাস্টম অপশন বেছে নিন',
      freeDelivery: 'ফ্রি ডেলিভারি',
      deliveryChargeShort: 'ডেলিভারি',
      subtotalLabel: 'সাবটোটাল',
      unitPriceLabel: 'একক মূল্য',
      offLabel: 'ছাড়',
      totalSpentLabel: 'মোট অর্ডার মূল্য',
      orderConfirmedStatus: 'অর্ডার সফল',
      orderPendingStatus: 'অপেক্ষমান (বিক্রেতা নিশ্চিত করবেন)',
      orderCancelledStatus: 'বাতিল · টাকা ফেরত',
      shippingToLabel: 'ডেলিভারি ঠিকানা',
      variantsAvailable: 'টি কাস্টম অপশন',
      sellerHubTab: 'আমার শপ',
      sellerOrdersSubTab: 'অর্ডার হিস্টরি',
      sellerProductsSubTab: 'আমার পণ্য',
      addSellerProduct: 'নতুন পণ্য যোগ করুন',
      editSellerProduct: 'পণ্য এডিট করুন',
      sellerRevenueLabel: 'বিক্রয় আয়',
      pendingOrdersLabel: 'অপেক্ষমান অর্ডার',
      listedProductsLabel: 'মোট পণ্য',
      soldByLabel: 'বিক্রেতা',
      ownProductLabel: 'আপনার পণ্য',
      escrowHeldNotice: 'বিক্রেতা অর্ডার সাকসেস করলে পেমেন্ট সম্পন্ন হবে (বাতিল হলে টাকা ফেরত পাবেন)।',
      escrowRefundedNotice: 'অর্ডার বাতিল করা হয়েছে — পরিশোধিত সম্পূর্ণ টাকা আপনার একাউন্টে ফেরত এসেছে।',
      markSuccessBtn: 'সাকসেস করুন',
      cancelRefundBtn: 'বাতিল ও রিফান্ড',
      confirmSuccessQuestion: 'অর্ডার সাকসেস করে পেমেন্ট আপনার ব্যালেন্সে নেবেন?',
      confirmCancelQuestion: 'অর্ডার বাতিল করে ক্রেতার টাকা ফেরত দেবেন?',
      noSellerOrdersTitle: 'এখনো কোনো অর্ডার আসেনি',
      noSellerOrdersDesc: 'আপনার পণ্যের অর্ডার সরাসরি এখানে চলে আসবে (অ্যাডমিন প্যানেলে নয়)।',
      noSellerProductsTitle: 'কোনো পণ্য যোগ করা হয়নি',
      noSellerProductsDesc: 'আপনার নিজের পণ্য, দাম, ডেলিভারি চার্জ ও কাস্টম অপশন দিয়ে বিক্রি শুরু করুন।',
      collectAmountLabel: 'প্রাপ্য টাকা',
      visualSearchTitle: 'ছবি দিয়ে প্রোডাক্ট খুঁজুন',
      visualSearchSubtitle: 'যেকোনো প্রোডাক্টের ছবি তুলুন বা আপলোড করে দেখুন আমাদের সাইটে প্রোডাক্টটি আছে কিনা।',
      takePhotoBtn: 'ছবি তুলুন (ক্যামেরা)',
      uploadPhotoBtn: 'ছবি আপলোড করুন',
      visualSearching: 'আমাদের সাইটের পণ্যের সাথে ছবি মিলিয়ে দেখা হচ্ছে...',
      visualFoundLabel: 'ছবির সাথে মিল পাওয়া গেছে',
      visualNotFoundTitle: 'আমাদের সাইটে এই প্রোডাক্টটি পাওয়া যায়নি',
      visualNotFoundDesc: 'আপলোড করা ছবির সাথে মিলে এমন কোনো পণ্য বর্তমানে আমাদের সাইটে নেই।',
      clearVisualFilter: 'ফিল্টার সরান',
      tryAnotherPhoto: 'অন্য ছবি দিয়ে খুঁজুন'
    },
    wallet: {
      balanceLabel: 'ব্যবহারযোগ্য ব্যালেন্স',
      totalDeposited: 'মোট ডিপোজিট',
      totalWithdrawn: 'মোট উত্তোলন',
      depositTab: 'ডিপোজিট',
      withdrawTab: 'উত্তোলন',
      agentTab: 'এজেন্ট',
      usdtChannel: 'USDT',
      binanceChannel: 'Binance',
      bdBankingChannel: 'BD ব্যাংকিং',
      depositViaBinance: 'Binance দিয়ে ডিপোজিট',
      depositUsdt: 'USDT ডিপোজিট',
      bangladeshBanking: 'বাংলাদেশ ব্যাংকিং',
      minimum: 'সর্বনিম্ন',
      selectMobileBanking: 'মোবাইল ব্যাংকিং মাধ্যম বেছে নিন',
      network: 'নেটওয়ার্ক',
      binanceChannelLabel: 'Binance চ্যানেল',
      changeNetwork: 'নেটওয়ার্ক পরিবর্তন',
      chooseChangeNetwork: 'নেটওয়ার্ক বেছে নিন ও পরিবর্তন করুন',
      selectBinanceChannel: 'Binance চ্যানেল বেছে নিন',
      tapToSwitchNetwork: 'ডিপোজিট নেটওয়ার্ক সিলেক্ট বা পরিবর্তন করতে নিচে ট্যাপ করুন',
      networkMatchTip: 'পাঠানোর আগে নিশ্চিত করুন আপনার ওয়ালেট নেটওয়ার্ক এবং এখানকার নেটওয়ার্ক হুবহু এক।',
      receivingNumber: 'গ্রহণকারী নম্বর',
      binancePayId: 'Binance Pay ID / UID',
      depositAddress: 'ডিপোজিট ঠিকানা',
      paymentChannel: 'পেমেন্ট চ্যানেল',
      paymentMethod: 'পেমেন্ট মাধ্যম',
      selectedNetwork: 'নির্বাচিত নেটওয়ার্ক',
      minimumDeposit: 'সর্বনিম্ন ডিপোজিট',
      exchangeRate: 'বিনিময় হার',
      estimatedArrival: 'সম্ভাব্য সময়',
      confirmationsFee: 'কনফার্মেশন ও ফি',
      depositAmountLabel: 'ডিপোজিটের পরিমাণ (USDT)',
      bdtEquivalent: 'বাংলা টাকা (BDT)',
      payableInBdt: 'বাংলা টাকায় পরিমাণ',
      adminRateLabel: 'অ্যাডমিন ডলার রেট',
      depositHistoryTitle: 'আপনার ডিপোজিটের ইতিহাস',
      noDepositsYet: 'এখনো কোনো ডিপোজিট জমা দেওয়া হয়নি।',
      withdrawPaused: 'উত্তোলন সাময়িকভাবে বন্ধ আছে',
      withdrawMethodsDisabled: 'সব BDT উত্তোলন মাধ্যম বন্ধ রয়েছে',
      withdrawDisabledDesc: 'বাংলাদেশি টাকা (বিকাশ, নগদ, রকেট, উপায়) উত্তোলন বর্তমানে অ্যাডমিন কর্তৃক বন্ধ রাখা হয়েছে। অনুগ্রহ করে পরে চেষ্টা করুন।',
      availableBalance: 'উপলব্ধ ব্যালেন্স',
      maxBdt: 'সর্বোচ্চ টাকা',
      selectPayoutMethod: 'উত্তোলন মাধ্যম বেছে নিন (বিকাশ / নগদ / রকেট / উপায়)',
      amountBdtLabel: 'পরিমাণ (টাকা ৳)',
      charge: 'চার্জ',
      withdrawalAmount: 'উত্তোলনের পরিমাণ:',
      transactionCharge: 'ট্রানজেকশন চার্জ',
      walletDeduction: 'ওয়ালেট থেকে কর্তন',
      netPayout: 'সর্বমোট প্রাপ্য',
      submittingRequest: 'অনুরোধ পাঠানো হচ্ছে...',
      yourWithdrawalsTitle: 'আপনার উত্তোলনের অনুরোধসমূহ',
      noWithdrawalsYet: 'এখনো কোনো উত্তোলনের অনুরোধ করা হয়নি।',
      verifiedAgentsTitle: 'ভেরিফাইড এজেন্ট',
      verifiedAgentsSubtitle: 'P2P ও ডিপোজিট সহায়তার জন্য অ্যাডমিন অনুমোদিত এজেন্ট',
      searchAgentsPlaceholder: 'এজেন্টের নাম বা ইউজার আইডি দিয়ে খুঁজুন...',
      verifiedCountLabel: 'ভেরিফাইড',
      acceptedPaymentMethods: 'গ্রহণযোগ্য পেমেন্ট মাধ্যম',
      adminVerified: 'অ্যাডমিন ভেরিফাইড'
    },
    profile: {
      countryRegion: 'দেশ / অঞ্চল',
      vBadgeTitle: 'কালারফুল V-ব্যাজ ($200+ ডিপোজিট)',
      unlocked: 'আনলকড',
      autoLocked: 'অটো-লকড',
      totalVolume: 'মোট ভলিউম',
      autoAttached: 'নামের পাশে স্বয়ংক্রিয়ভাবে যুক্ত',
      paymentContacts: 'পেমেন্ট মাধ্যম ও যোগাযোগের লিংক',
      done: 'সম্পন্ন',
      customize: 'কাস্টমাইজ',
      notSignedIn: 'সাইন ইন করা নেই',
      notSignedInDesc: 'আপনার প্রোফাইল ও ব্যালেন্স দেখতে Google বা অ্যাকাউন্ট দিয়ে সাইন ইন করুন।',
      signInRegister: 'সাইন ইন / রেজিস্টার',
      available: 'ব্যবহারযোগ্য',
      earned: 'মোট আয়',
      referrals: 'রেফারেল',
      totalIn: 'মোট আয়/জমা',
      totalOut: 'মোট ব্যয়/উত্তোলন',
      transactionHistory: 'লেনদেনের ইতিহাস',
      transactionHistoryDesc: 'ডিপোজিট, উত্তোলন ও খরচের বিস্তারিত তালিকা দেখুন',
      open: 'খুলুন',
      adminPanel: 'অ্যাডমিন প্যানেল',
      adminPanelDesc: 'ভেরিফাইড অ্যাকাউন্ট — সরাসরি অ্যাপের ভেতর থেকে নিয়ন্ত্রণ করুন',
      myPurchasedOrders: 'আমার অর্ডারসমূহ',
      myPurchasedOrdersDesc: 'আপনার অর্ডার এবং ডেলিভারি বিস্তারিত দেখুন',
      referralNetworkLinks: 'রেফারেল নেটওয়ার্ক ও লিংক',
      companyLicenseInfo: 'কোম্পানি লাইসেন্স ও তথ্য',
      companyLicenseInfoDesc: 'নিবন্ধন তথ্য, প্রাতিষ্ঠানিক সনদ ও লাইসেন্স দেখুন',
      docs: 'ডকুমেন্ট',
      officialWhatsapp: 'অফিশিয়াল হোয়াটসঅ্যাপ সাপোর্ট',
      officialWhatsappDesc: 'কাস্টমার সাপোর্ট এজেন্টের সাথে যোগাযোগ করুন',
      officialTelegram: 'অফিশিয়াল টেলিগ্রাম কমিউনিটি',
      officialTelegramDesc: 'সর্বশেষ আপডেট ও আলোচনায় যুক্ত হোন',
      appLanguage: 'অ্যাপের ভাষা (Language)',
      interfaceTheme: 'ইন্টারফেস থিম',
      darkMode: 'ডার্ক মোড',
      lightMode: 'লাইট মোড',
      quickSwitchUser: 'টেস্ট ইউজার পরিবর্তন:',
      selectDemoAccount: 'ডেমো অ্যাকাউন্ট বেছে নিন',
      logoutApp: 'অ্যাপ থেকে লগ আউট করুন',
      editProfile: 'প্রোফাইল সম্পাদনা',
      changeProfilePhoto: 'প্রোফাইল ছবি পরিবর্তন করুন',
      uploadPhotoHint: 'ডিভাইস থেকে ছবি আপলোড করুন অথবা নিচের অ্যাভাটার বেছে নিন',
      uploadFromDevice: 'গ্যালারি / ডিভাইস থেকে ছবি আপলোড করুন',
      presetAvatarLabel: 'অথবা একটি অ্যাভাটার বেছে নিন:',
      fullNameLabel: 'পূর্ণ নাম:',
      directImageUrl: 'সরাসরি ছবির লিংক (URL):',
      saveChanges: 'পরিবর্তন সেভ করুন',
      saving: 'সেভ হচ্ছে...'
    },
    referral: {
      unlockTitle: 'আপনার নিজস্ব ইনভাইটেশন লিংক আনলক করুন',
      signInRegister: 'সাইন ইন / রেজিস্টার',
      firstTaskProgram: 'প্রথম টাস্ক বোনাস প্রোগ্রাম',
      signedUp: 'সাইন আপ',
      successful: 'সফল রেফারেল',
      totalEarned: 'মোট আয়',
      conversionTracking: 'রেফারেল কনভার্সন ট্র্যাকিং',
      linkClicks: 'লিংক ক্লিক',
      apkPulls: 'APK ডাউনলোড',
      signUps: 'সাইন আপ',
      yourUniqueLink: 'আপনার নিজস্ব ইনভাইটেশন লিংক',
      copied: 'কপি হয়েছে!',
      copyLink: 'লিংক কপি করুন',
      personalInviteCode: 'ব্যক্তিগত ইনভাইট কোড',
      copyCode: 'কোড কপি করুন',
      share: 'শেয়ার',
      previewLanding: 'রেফারেল APK ল্যান্ডিং পেজ দেখুন',
      howItWorks: 'রেফারেল বোনাস যেভাবে কাজ করে',
      step1: 'লিংক কপি ও শেয়ার করুন',
      step2: 'বন্ধু সাইন আপ করবে',
      step3Prefix: '১ম টাস্কে বোনাস',
      scanToInvite: 'বন্ধুদের ইনভাইট করতে স্ক্যান করুন',
      scanDesc: 'বন্ধুর ডিভাইস থেকে সরাসরি আপনার ইনভাইট লিংক খুলতে এই QR কোডটি স্ক্যান করুন।',
      haveFriendCode: 'বন্ধুর রেফারেল কোড আছে?',
      optional: 'ঐচ্ছিক',
      apply: 'প্রয়োগ করুন',
      linking: 'যুক্ত হচ্ছে...',
      partnerLinked: 'রেফারেল পার্টনার যুক্ত হয়েছে',
      activityHistory: 'রেফারেল কার্যক্রমের ইতিহাস',
      records: 'টি রেকর্ড',
      filterPlaceholder: 'নাম বা ইউজার আইডি দিয়ে খুঁজুন...',
      pendingFirstTask: '১ম টাস্ক বাকি',
      noReferralsTitle: 'এখনো কোনো রেফারেল নেই',
      noMatchingTitle: 'কোনো মিল পাওয়া যায়নি',
      antiFraudTitle: 'অ্যান্টি-ফ্রড সুরক্ষা:'
    }
  }
};
