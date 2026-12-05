export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  password?: string;
  address?: string;
  createdAt: any;
}

export interface ProductSpecItem {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  name: string;
  name_bn?: string;
  category: string;
  category_bn?: string;
  subcategory?: string;
  subcategory_bn?: string;
  short_description?: string;
  short_description_bn?: string;
  description: string;
  description_bn?: string;
  specs?: ProductSpecItem[];
  warranty?: string;
  warranty_bn?: string;
  price: number;
  discount_price?: number;
  stock?: number;
  inStock?: boolean;
  in_stock?: boolean;
  reserved_qty?: number;
  available_qty?: number;
  low_stock_threshold?: number;
  is_low_stock?: boolean;
  unit: string;
  unit_bn?: string;
  unitValue?: string;
  brand: string;
  brand_bn?: string;
  sku: string;
  barcode?: string;
  tags: string[];
  delivery_weight?: number;
  image: string; // primary image
  images: string[]; // gallery images
  rating: number;
  featured: boolean;
  best_seller: boolean;
  flash_sale: boolean;
  trending: boolean;
  isNew?: boolean; // New Arrival
  claimedPercent?: number;
  status: 'Active' | 'Inactive' | 'Out of Stock' | 'Draft';
  enabled?: boolean;
  discount?: number; // percentage
  reviewsCount?: number;
  badge?: string;
  created_at: any;
  updated_at: any;
  // Compatibility with old code
  originalPrice?: number;
  dietary?: string[];
}

export interface CartItem extends Product {
  quantity: number;
}

export interface SubcategoryBrandItem {
  id: string;
  slug: string;
  name: string;
  name_bn?: string;
  logo?: string;
  color?: string;
  order: number;
  enabled: boolean;
}

export interface SubcategoryItem {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  name_bn?: string;
  order: number;
  enabled: boolean;
  brands: SubcategoryBrandItem[];
}

export interface Category {
  id: string;
  slug?: string;
  name: string;
  name_bn?: string;
  image: string;
  cloudinary_public_id?: string | null;
  itemCount: number;
  subcategories?: string[];
  subcategoryItems?: SubcategoryItem[];
  bgColor?: string;
  textColor?: string;
  order?: number;
  enabled?: boolean;
}

export interface Brand {
  id: string;
  slug?: string;
  name: string;
  name_bn?: string;
  tagline?: string;
  tagline_bn?: string;
  category?: string;
  popularItem?: string;
  popularItem_bn?: string;
  logo: string;
  color?: string;
  order?: number;
  enabled?: boolean;
  subcategoryIds?: string[];
}

export interface Testimonial {
  id: string;
  name: string;
  location: string;
  role: string;
  avatar: string;
  rating: number;
  date: string;
  service: string;
  reviewEn: string;
  reviewBn: string;
  order?: number;
  enabled?: boolean;
}

export interface NavMenuItem {
  id: string;
  label: string;
  label_bn: string;
  action: 'home' | 'all-products' | 'daily-deals' | 'new-arrivals' | 'flash-sale' | 'about-us' | 'contact-us' | 'scroll-brands';
  icon?: string;
  enabled: boolean;
  order: number;
}

export interface CategoryNavConfig {
  showInNav?: boolean;
  icon?: string;
}


export interface TrustPillar {
  id: string;
  icon: string;
  title: string;
  title_bn: string;
  desc: string;
  desc_bn: string;
}

export interface PolicyItem {
  title: string;
  title_bn: string;
  body: string;
  body_bn: string;
}

export interface FlashDealsConfig {
  enabled: boolean;
  badgeText: string;
  badgeText_bn: string;
  liveBadge: string;
  title: string;
  title_bn: string;
  endTimestamp?: string; // ISO date string for live synced countdown
  fallbackHours?: number;
}

export interface WhatsAppBannerConfig {
  enabled: boolean;
  badgeText: string;
  badgeText_bn: string;
  title: string;
  title_bn: string;
  description: string;
  description_bn: string;
  phone: string;
  buttonText: string;
  buttonText_bn: string;
}


export interface TestimonialsHeaderConfig {
  enabled: boolean;
  badgeText: string;
  badgeText_bn: string;
  title: string;
  title_bn: string;
  subtitle: string;
  subtitle_bn: string;
  aggregateScore: string;
  totalReviewsLabel: string;
  totalReviewsLabel_bn: string;
}

export interface AboutPageConfig {
  badgeText: string;
  badgeText_bn: string;
  heroTitle: string;
  heroTitle_bn: string;
  heroSubtitle: string;
  heroSubtitle_bn: string;
  ctaText: string;
  ctaText_bn: string;
  storyBadge: string;
  storyBadge_bn: string;
  storyTitle: string;
  storyTitle_bn: string;
  storyPara1: string;
  storyPara1_bn: string;
  storyPara2: string;
  storyPara2_bn: string;
  pillars: TrustPillar[];
}

export interface ContactPageConfig {
  badgeText: string;
  badgeText_bn: string;
  heroTitle: string;
  heroTitle_bn: string;
  heroSubtitle: string;
  heroSubtitle_bn: string;
  addressTitle: string;
  addressTitle_bn: string;
  addressNote: string;
  addressNote_bn: string;
  salesPhone: string;
  salesLabel: string;
  labPhone: string;
  labLabel: string;
  carePhone: string;
  careLabel: string;
  whatsappPhone: string;
  hoursMain: string;
  hoursMain_bn: string;
  hoursNote: string;
  hoursNote_bn: string;
}

export interface SiteConfig {
  id?: string;
  siteName: string;
  siteName_bn?: string;
  subtitle?: string;
  subtitle_bn?: string;
  address: string;
  address_bn: string;
  topBarAddress: string;
  topBarAddress_bn: string;
  topBar: {
    freeShippingLimit: number;
    phone: string;
    whatsapp: string;
    bkashNumber: string;
    nagadNumber: string;
    trackOrderUrl: string;
  };
  bkashNumber?: string;
  nagadNumber?: string;
  paymentSettings?: {
    bkashNumber?: string;
    nagadNumber?: string;
    bkashType?: string;
    nagadType?: string;
    bkashInstructions?: string;
    nagadInstructions?: string;
    updatedAt?: string;
  };
  navigation?: {
    items: NavMenuItem[];
    categorySettings?: Record<string, CategoryNavConfig>;
  };
  flashDealsConfig?: FlashDealsConfig;
  testimonialsConfig?: TestimonialsHeaderConfig;
  whatsappBanner?: WhatsAppBannerConfig;
  whyChooseUs?: TrustPillar[];
  aboutPage?: AboutPageConfig;
  contactPage?: ContactPageConfig;
  filterFeatures?: string[];
  footer: {
    description: string;
    description_bn: string;
    phone: string;
    email: string;
    copyrightText?: string;
    socials: {
      facebook: string;
      youtube: string;
      twitter: string;
      instagram?: string;
    };
    policies?: {
      privacy: PolicyItem;
      terms: PolicyItem;
      warranty: PolicyItem;
    };
  };
  openingNotice?: any;
}

export type PaymentMethodCode = 'COD' | 'MANUAL_BANK' | 'bKash' | 'Nagad' | 'SSLCommerz';

export type PaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'PAID'
  | 'FAILED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

export type PaymentMethodMode = 'offline' | 'manual' | 'gateway_disconnected' | 'gateway_live';

export interface PaymentMethodConfig {
  code: PaymentMethodCode;
  name: string;
  name_bn?: string | null;
  description?: string | null;
  enabled: boolean;
  mode: PaymentMethodMode;
  instructions?: string | null;
  account_details_json: Record<string, any> | null;
  display_order: number;
  gateway_connected: boolean;
}

export interface PaymentRecord {
  id: string;
  order_id: string;
  order_number?: string;
  order_status?: string;
  order_total?: number;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  user_id?: string | null;
  method: PaymentMethodCode;
  status: PaymentStatus;
  amount: number;
  refunded_amount: number;
  refundable_amount: number;
  currency: string;
  provider: string;
  gateway_connected: boolean;
  sender_number?: string | null;
  bank_name?: string | null;
  sender_account?: string | null;
  trx_id?: string | null;
  transaction_id?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
  rejection_reason?: string | null;
  failure_reason?: string | null;
  notes?: string | null;
  has_proof: boolean;
  proof_filename?: string | null;
  proof_mime?: string | null;
  proof_size?: number | null;
  proof_uploaded_at?: string | null;
  idempotency_key?: string | null;
  raw_response?: Record<string, any> | null;
  created_at: string;
  updated_at?: string;
}

export interface PaymentKpis {
  totalPayments: number;
  totalVolume: number;
  paidPayments: number;
  netPaidVolume: number;
  pendingPayments: number;
  pendingVolume: number;
  failedPayments: number;
  refundedCount: number;
  refundedVolume: number;
}

export interface PaymentTransactionRecord {
  id: string;
  payment_id: string;
  order_id: string;
  provider: string;
  type: string;
  status: string;
  amount: number;
  currency: string;
  external_trx_id?: string | null;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface PaymentRefundRecord {
  id: string;
  payment_id: string;
  order_id: string;
  amount: number;
  currency: string;
  reason: string;
  status: string;
  refund_reference?: string | null;
  processed_by?: string | null;
  processed_at?: string | null;
  created_at: string;
}

export interface PaymentAuditLogRecord {
  id: string;
  payment_id?: string | null;
  order_id?: string | null;
  order_number?: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
  actor_role: string;
  action: string;
  previous_status?: string | null;
  new_status?: string | null;
  reason?: string | null;
  metadata_json?: any;
  ip_address?: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  orderNumber?: string;
  userId?: string;
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    postalCode: string;
  };
  items: CartItem[];
  subTotal?: number;
  total: number;
  status: 'Pending' | 'Confirmed' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';
  paymentId?: string;
  paymentMethod: PaymentMethodCode;
  paymentStatus?: PaymentStatus | string;
  paymentDetails?: {
    senderNumber?: string;
    transactionId?: string;
    bankName?: string;
    senderAccount?: string;
    hasProof?: boolean;
  };
  shippingAddress: string;
  shippingArea: string;
  deliveryStatus: 'Pending' | 'Confirmed' | 'Packed' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
  estimatedDeliveryDate?: any;
  deliveryFee: number;
  createdAt: any;
  updatedAt: any;
}

export interface WhatsAppSettings {
  id: string;
  whatsapp_number: string;
  default_message: string;
  tooltip_text: string;
  button_status: boolean;
  button_position: 'bottom-right' | 'bottom-left';
  updated_at: any;
}

export interface LogoSettings {
  id: string;
  logo_url: string;
  mobile_logo_url?: string;
  favicon_url?: string;
  site_name?: string;
  logo_status?: 'enabled' | 'disabled';
  office_address?: string;
  phone_number?: string;
  support_email?: string;
  address?: string;
  phone?: string;
  email?: string;
  updated_at: any;
}

export type BannerPosition = 'main_slider' | 'side_top' | 'side_bottom';

export interface HeroSlide {
  id: string;
  badgeText?: string;
  badgeText_bn?: string;
  title?: string;
  title_bn?: string;
  subtitle?: string;
  subtitle_bn?: string;
  discountText?: string;
  discountText_bn?: string;
  buttonText?: string;
  buttonText_bn?: string;
  image?: string;
  image_url?: string;
  cloudinaryPublicId?: string | null;
  cloudinary_public_id?: string | null;
  position?: BannerPosition;
  categoryId?: string | null;
  destinationUrl?: string | null;
  destination_url?: string | null;
  openInNewTab?: boolean;
  open_in_new_tab?: boolean | number;
  enabled?: boolean;
  order?: number;
  createdAt?: string;
  updatedAt?: string;
}
