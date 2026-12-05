// Pure Node-compatible seed dataset mirroring src/lib/techData.ts & src/lib/seed.ts
// Preserves original deterministic IDs, SKUs, prices, specs, and bilingual copy.

export interface SeedCategory {
  id: string;
  slug: string;
  name: string;
  name_bn: string;
  image: string;
  itemCount: number;
  subcategories: string[];
  bgColor: string;
  textColor: string;
  order: number;
  enabled: boolean;
}

export interface SeedBrand {
  id: string;
  slug: string;
  name: string;
  name_bn: string;
  tagline: string;
  tagline_bn?: string;
  category: string;
  popularItem: string;
  popularItem_bn?: string;
  logo: string;
  color: string;
  order: number;
  enabled: boolean;
}

export interface SeedProduct {
  id: string;
  slug: string;
  name: string;
  name_bn: string;
  category: string;
  subcategory: string;
  brand: string;
  short_description: string;
  description: string;
  warranty: string;
  warranty_bn: string;
  specs?: { label: string; value: string }[];
  price: number;
  discount_price?: number;
  originalPrice?: number;
  stock: number;
  unit: string;
  unit_bn: string;
  sku: string;
  barcode?: string;
  tags: string[];
  delivery_weight?: number;
  image: string;
  images: string[];
  rating: number;
  reviewsCount: number;
  badge?: string;
  featured: boolean;
  best_seller: boolean;
  flash_sale: boolean;
  trending: boolean;
  isNew?: boolean;
  claimedPercent?: number;
  status: 'Active' | 'Inactive' | 'Out of Stock' | 'Draft';
  enabled: boolean;
}

export const slugify = (text: string): string =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const SEED_ROLES: { id: string; name: 'customer' | 'manager' | 'admin' | 'super_admin'; description: string }[] = [
  { id: 'role-customer', name: 'customer', description: 'Standard storefront customer account' },
  { id: 'role-manager', name: 'manager', description: 'Operations manager for products, orders, and inventory' },
  { id: 'role-admin', name: 'admin', description: 'Store catalog, order, customer, and manager administrator' },
  { id: 'role-super-admin', name: 'super_admin', description: 'Full system administrator with role and staff management' }
];

export const SEED_CATEGORIES: SeedCategory[] = [
  {
    id: 'cat-comp-components',
    slug: 'computer-components',
    name: 'Computer Components',
    name_bn: 'কম্পিউটার কম্পোনেন্ট',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBJOOCJ_guYS98ECvBuDIcmqcbbV3EbCdzf7fQmdoKMRyZxEEnEcplzE9lVVDgR-f-bzpStr6wqa4SEaWRivNGhrJY7BzCsohh2p54C0iZK7Zjxxberh_tdW4VDeE8lPT25hRatMO39oBRSnTuNBWQfWX5CWEZhmg4HZ0YNhePVIWNbFQTEaKQv0HZDjbXUse_OnTEm5QC6QEIVW3yey9UxhtOj4xDglAHQXKEduq_9gMnWmDduO5qT',
    itemCount: 48,
    subcategories: ['Laptops', 'Processors', 'Graphics Cards', 'RAM & Memory', 'Motherboards', 'Power Supplies'],
    bgColor: '#0F172A',
    textColor: '#ffffff',
    order: 1,
    enabled: true
  },
  {
    id: 'cat-comp-accessories',
    slug: 'computer-accessories',
    name: 'Computer Accessories',
    name_bn: 'কম্পিউটার এক্সেসরিজ',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAe4vOEEYfxoMxBXih7G99pHrup2gBXKF0YL7WmQ9WXJlsnvzZ3VxASL0Vg1L28OS_BFwQKqXDNN88UeOj7wEuHus4VctaIRMntJQc7OTfGivSS-j2CgGB1KJ0HItFhxhJCwQvJIODVsCrwIx2qyJ3wLHwASGyncAC0oaz9jEpPl7oVSJjxPVlhOdj88P72Hy8jmsYBK2jz6HJaZ4WazIt5fvMABziG3YayclKCjZk3O7wIFZBABmV1',
    itemCount: 65,
    subcategories: ['Gaming Mice', 'Keyboards', 'USB Hubs & Cables', 'Cooling Pads', 'Webcams'],
    bgColor: '#2563EB',
    textColor: '#ffffff',
    order: 2,
    enabled: true
  },
  {
    id: 'cat-mobile-accessories',
    slug: 'mobile-accessories',
    name: 'Mobile Accessories',
    name_bn: 'মোবাইল এক্সেসরিজ',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBGWK5s8bTfGnUJDtS6wBW2T5Z8hjkNxb3Kl1lirnS54V-dwvPuyMrelMqATSt-UWXVdToKKaMQ2JN6dt-leX2okVdHhSSKp0tNsScCuH7yJPq27F4Mv5E1-VpEpKT7RJyKbBRgU0xa7_1k4e4JL6jeHMx4F92TviWOJJlqm-a7l2wQZZxDFtxJLJuxHNj5LpcHhwnr68mgBindVatPSOU6HQYjZr0rJ76c-XirlEip1SS3umYJ98Jn',
    itemCount: 82,
    subcategories: ['Fast Chargers', 'Power Banks', 'Data Cables', 'Phone Holders'],
    bgColor: '#1E3A8A',
    textColor: '#ffffff',
    order: 3,
    enabled: true
  },
  {
    id: 'cat-routers-networking',
    slug: 'routers-networking',
    name: 'Routers & Networking',
    name_bn: 'রাউটার ও নেটওয়ার্কিং',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCfDOjWvz47Zazlj-Sn9rsqc5R-W2bV0eTbd0eHY2Tn-3mE4hIcC-areTwiFxs-PT1vKlSptT7BDeodfqRUZO1NGzGD2KyTHhQW8_CHr9397CVf03mYkAfOzVGcyg2-bpzsl8zxjdIp1Ti7407RJDK0M8u7XRf3llnCbygMk9tDj-L9ctbmyjCupFQsLzaQaveDnCc7RbbbbVQFrKwKKxZm_o0m6XLnmUTrX2D17vE58YSOWLdWcU1E',
    itemCount: 34,
    subcategories: ['Wi-Fi 6 Routers', 'Mesh Systems', 'Network Switches', 'LAN Adapters'],
    bgColor: '#0369A1',
    textColor: '#ffffff',
    order: 4,
    enabled: true
  },
  {
    id: 'cat-cctv-security',
    slug: 'cctv-security',
    name: 'CCTV & Security',
    name_bn: 'সিসিটিভি ও সিকিউরিটি',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBwcBSEXmSdKswx5sH2_FCactO2KGKqo9q2ak9_Yj8OVVNtzhUmHk4JgGvQ1GIuWC-ZoYaCgJK9gcK2f1EJgz0VPr75Um8qbntb92_5uPLNwgl5i5gO6sAeS6Em1Eks7yWkt6gBt7q6WZiKsGBTr4zwzdQb8HaHdibAGuPe0MAaKzAtGjoqFGeOcEhxI6A76KbGx4OXQuVcEVD9YVsy0GLgOwldIUC_HuBAExkyQQ-4VFmtOJDyKzku',
    itemCount: 29,
    subcategories: ['IP Cameras', 'NVR / DVR Systems', 'Smart Wi-Fi Cameras', 'Access Control'],
    bgColor: '#1E293B',
    textColor: '#ffffff',
    order: 5,
    enabled: true
  },
  {
    id: 'cat-storage-devices',
    slug: 'storage-devices',
    name: 'Storage Devices',
    name_bn: 'স্টোরেজ ডিভাইস',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAx3CGjQbrDedwd40mUKHFu6mxxBWYtDJJWkt94_OWHXjkZ2T3KhMxdPjt9frRzzSk8aKf_HPjXLYFEXBtCf_evJHeT8rgEdo-H5siRd6Y__FgMoTVYMG9GJnCzmYDQNvFQfqoZqVkClQ2nXPSyvmKoWNPc8bu1cRPWjFHn9jWUcwQl-Ni9s7zVg89PRBJeQJjJPsOkvjfvMnM-HEwfVtsD8iDJfny5wMxAtP7QrywD2NjAzmjs1Ghz',
    itemCount: 42,
    subcategories: ['NVMe SSDs', 'SATA SSDs', 'HDDs', 'External Portable Drives', 'Memory Cards'],
    bgColor: '#1D4ED8',
    textColor: '#ffffff',
    order: 6,
    enabled: true
  },
  {
    id: 'cat-audio-accessories',
    slug: 'audio-accessories',
    name: 'Audio Accessories',
    name_bn: 'অডিও এক্সেসরিজ',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBCLXEsnSHZ1fxvZmHHN1ReU3pDQuzlHKlrg1VD7SLSiR9TU_QvREa1gbilc7Y9p33LF3oOLKN1GKDctq5RlmExwLG6UCLWqUL-dZb8iGKAI7Fo94knuwv9JlrxV_NB6u-KwIxT3uCSeevBNcjqMYvUf_nnseu52acyhQ0thhRhZjc-pqBTFQe5wJO2BPDG1Fk8Bw6h2bHXpD_4IUV6GMq_CCczMXbEQfC4rgIXegC24kum14zeyp3m',
    itemCount: 56,
    subcategories: ['Headsets', 'TWS Earbuds', 'Desktop Speakers', 'Studio Microphones'],
    bgColor: '#0284C7',
    textColor: '#ffffff',
    order: 7,
    enabled: true
  },
  {
    id: 'cat-gaming-accessories',
    slug: 'gaming-accessories',
    name: 'Gaming Accessories',
    name_bn: 'গেমিং এক্সেসরিজ',
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC-7cDPVs5ipi3uvT9l2vXh2GX5jd0QfOu_fZAvbZXuqn82Y5wgsrEgzY-TJ9gyvh_zm5WDtnpLB9rUjWOgdRYQFCqFjC0w6geSWG3abwhuhLL2JdZ49p5ZG3gbPeFW3-rxR8NdkXsyR5W8I6WzDykU2tbg1j50qEanYv7f3ytqg277UhWUx_wiZlCuoEgRHcq0fNIL8SQM0PnVwvkQNrDgIzV5tn6JN2wcOAwaiVuegDFzmJj2XxmP',
    itemCount: 38,
    subcategories: ['Keyboards', 'Gaming Controllers', 'RGB Mousepads', 'Capture Cards'],
    bgColor: '#0F172A',
    textColor: '#ffffff',
    order: 8,
    enabled: true
  }
];

export const SEED_BRANDS: SeedBrand[] = [
  { id: 'brand-asus', slug: 'asus', name: 'ASUS', name_bn: 'আসুস', tagline: 'In Search of Incredible', tagline_bn: 'অবিশ্বাস্য প্রযুক্তির সন্ধানে', category: 'Motherboards & Laptops', popularItem: 'ROG & TUF Gaming', popularItem_bn: 'ROG ও TUF গেমিং', logo: 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&q=80&w=240', color: '#00539B', order: 1, enabled: true },
  { id: 'brand-intel', slug: 'intel', name: 'Intel', name_bn: 'ইন্টেল', tagline: 'Do Something Wonderful', category: 'Core i5 / i7 / i9 Processors', popularItem: '13th & 14th Gen', popularItem_bn: '১৩শ ও ১৪শ জেন', logo: 'https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?auto=format&fit=crop&q=80&w=240', color: '#0071C5', order: 2, enabled: true },
  { id: 'brand-amd', slug: 'amd', name: 'AMD', name_bn: 'এএমডি', tagline: 'Together We Advance', category: 'Ryzen CPUs & Radeon GPUs', popularItem: 'Ryzen 7000 & 9000', popularItem_bn: 'রাইজেন ৭০০০ ও ৯০০০', logo: 'https://images.unsplash.com/photo-1555680202-c86f0e12f086?auto=format&fit=crop&q=80&w=240', color: '#ED1C24', order: 3, enabled: true },
  { id: 'brand-corsair', slug: 'corsair', name: 'Corsair', name_bn: 'করসায়ার', tagline: 'Game Without Compromise', category: 'DDR5 RAM, PSUs & Coolers', popularItem: 'Vengeance & Dominator', popularItem_bn: 'ভেঞ্জেন্স ও ডমিনেটর', logo: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80&w=240', color: '#F4D03F', order: 4, enabled: true },
  { id: 'brand-gigabyte', slug: 'gigabyte', name: 'Gigabyte', name_bn: 'গিগাবাইট', tagline: 'Upgrade Your Life', category: 'AORUS Boards & RTX GPUs', popularItem: 'Eagle & Gaming OC', popularItem_bn: 'ঈগল ও গেমিং ওসি', logo: 'https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&q=80&w=240', color: '#FF6A00', order: 5, enabled: true },
  { id: 'brand-samsung', slug: 'samsung', name: 'Samsung', name_bn: 'স্যামসাং', tagline: 'Inspire the World', category: '990 PRO NVMe SSDs', popularItem: 'PCIe 4.0 Super Storage', popularItem_bn: 'PCIe ৪.০ সুপার স্টোরেজ', logo: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&q=80&w=240', color: '#1428A0', order: 6, enabled: true },
  { id: 'brand-logitech', slug: 'logitech', name: 'Logitech', name_bn: 'লজিটেক', tagline: 'Defy Logic', category: 'G-Series Peripherals', popularItem: 'G502 & Pro X Wireless', popularItem_bn: 'জি৫০২ ও প্রো এক্স', logo: 'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?auto=format&fit=crop&q=80&w=240', color: '#00B8FC', order: 7, enabled: true },
  { id: 'brand-tplink', slug: 'tp-link', name: 'TP-Link', name_bn: 'টিপি-লিংক', tagline: 'Reliably Smart', category: 'Wi-Fi 6 Routers & Mesh', popularItem: 'Archer & Deco Mesh', popularItem_bn: 'আর্চার ও ডেকো মেশ', logo: 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?auto=format&fit=crop&q=80&w=240', color: '#4ACBD6', order: 8, enabled: true },
  { id: 'brand-havit', slug: 'havit', name: 'Havit', name_bn: 'হ্যাভিট', tagline: 'Have Fun With Tech', category: 'Audio & Gaming Gear', popularItem: 'H2002d Headsets', popularItem_bn: 'গেমিং হেডসেট', logo: 'https://images.unsplash.com/photo-1599669454699-248893623440?auto=format&fit=crop&q=80&w=240', color: '#2563EB', order: 9, enabled: true },
  { id: 'brand-anker', slug: 'anker', name: 'Anker', name_bn: 'অ্যাংকার', tagline: 'Charge Fast, Live More', category: 'GaN Chargers & Soundcore', popularItem: '65W GaN II Chargers', popularItem_bn: '৬৫ ওয়াট ফাস্ট চার্জার', logo: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&q=80&w=240', color: '#00A7E1', order: 10, enabled: true },
  { id: 'brand-hikvision', slug: 'hikvision', name: 'Hikvision', name_bn: 'হিকভিশন', tagline: 'See Far, Go Further', category: 'ColorVu & IP Security', popularItem: 'Smart Hybrid Cameras', popularItem_bn: 'স্মার্ট আইপি ক্যামেরা', logo: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&q=80&w=240', color: '#E11D48', order: 11, enabled: true },
  { id: 'brand-redragon', slug: 'redragon', name: 'Redragon', name_bn: 'রেড্রাগন', tagline: 'Born for Gaming', category: 'Mechanical Keyboards', popularItem: 'K552 Kumara RGB', popularItem_bn: 'কুমারা আরজিবি কিবোর্ড', logo: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&q=80&w=240', color: '#DC2626', order: 12, enabled: true },
  { id: 'brand-xiaomi', slug: 'xiaomi', name: 'Xiaomi', name_bn: 'শাওমি', tagline: 'Innovation for Everyone', category: 'Power Banks & Smart Home', popularItem: '20,000mAh Fast Charge', popularItem_bn: 'ফাস্ট চার্জ পাওয়ার ব্যাংক', logo: 'https://images.unsplash.com/photo-1609592426868-80e9a7e6b05f?auto=format&fit=crop&q=80&w=240', color: '#FF6900', order: 13, enabled: true },
  { id: 'brand-wd', slug: 'western-digital', name: 'Western Digital', name_bn: 'ওয়েস্টার্ন ডিজিটাল', tagline: 'Data Makes Possible', category: 'WD Blue & Black Drives', popularItem: '7200RPM Desktop HDD', popularItem_bn: 'WD ব্লু হার্ডডিস্ক', logo: 'https://images.unsplash.com/photo-1597852074816-d933c4d2b988?auto=format&fit=crop&q=80&w=240', color: '#0F172A', order: 14, enabled: true }
];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    id: 'prod-tech-1',
    slug: 'asus-vivobook-15-core-i5-12th-gen',
    name: 'Asus Vivobook 15 Core i5 12th Gen (8GB/512GB SSD)',
    name_bn: 'আসুস ভিভোবুক ১৫ কোর আই৫ ১২শ জেন ল্যাপটপ',
    category: 'Computer Components',
    subcategory: 'Laptops',
    brand: 'ASUS',
    short_description: 'Intel Core i5-1235U, 8GB DDR4 RAM, 512GB NVMe SSD, 15.6" FHD Display, Fingerprint reader, Windows 11.',
    description: 'The ASUS Vivobook 15 is your everyday laptop that delivers powerful performance and immersive visuals. With its 12th Gen Intel Core i5 processor, 512GB ultra-fast PCIe NVMe SSD, and eye-care certified display, it gives you the speed and comfort you need for work, programming, and entertainment.',
    warranty: '2 Years Official Asus Bangladesh Warranty',
    warranty_bn: '২ বছরের অফিসিয়াল আসুস ওয়ারেন্টি',
    specs: [
      { label: 'Processor', value: 'Intel Core i5-1235U (10 Cores, up to 4.4 GHz)' },
      { label: 'Memory', value: '8GB DDR4 3200MHz (Expandable)' },
      { label: 'Storage', value: '512GB M.2 NVMe PCIe 3.0 SSD' },
      { label: 'Display', value: '15.6-inch FHD (1920 x 1080) Anti-glare' }
    ],
    price: 68500,
    originalPrice: 72000,
    stock: 12,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'ASUS-VB15-I5-12',
    barcode: '4711081820123',
    tags: ['laptop', 'asus', 'core i5', 'ssd', 'intel', 'featured', 'official warranty'],
    delivery_weight: 1.7,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCQOsHQCoWTVh8nI7nu6sgsRzT28pNhvz9pOWgz6t5J5sRgyCRZeU2qzsInY3RtiHGZMnyI9isbRrOsC1OZTQ3F7sn_YCaMEID_oF98BLSNvBZS2Q-3nT-53Q5-lEzVQOBjy1EKyEmd9WO4At4MZdzgc-lNjgZMQtfqTDLOW3QaWI6AUfoWPDu0inWSMTPfBkuFWDWvnoMOyP7_p3nvFQsBw0IWbffJpzyFIhzf15tfQbKzDnm70Z1R',
    images: [
      'https://lh3.googleusercontent.com/aida-public/AB6AXuCQOsHQCoWTVh8nI7nu6sgsRzT28pNhvz9pOWgz6t5J5sRgyCRZeU2qzsInY3RtiHGZMnyI9isbRrOsC1OZTQ3F7sn_YCaMEID_oF98BLSNvBZS2Q-3nT-53Q5-lEzVQOBjy1EKyEmd9WO4At4MZdzgc-lNjgZMQtfqTDLOW3QaWI6AUfoWPDu0inWSMTPfBkuFWDWvnoMOyP7_p3nvFQsBw0IWbffJpzyFIhzf15tfQbKzDnm70Z1R',
      'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?auto=format&fit=crop&q=80&w=800'
    ],
    rating: 5.0,
    reviewsCount: 42,
    badge: 'Featured',
    featured: true,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-2',
    slug: 'logitech-g502-hero-gaming-mouse',
    name: 'Logitech G502 HERO High Performance Gaming Mouse',
    name_bn: 'লজিটেক জি৫০২ হিরো হাই পারফরম্যান্স গেমিং মাউস',
    category: 'Computer Accessories',
    subcategory: 'Gaming Mice',
    brand: 'Logitech',
    short_description: 'HERO 25K Sensor, 25,600 DPI, 11 Programmable Buttons, LIGHTSYNC RGB, Adjustable Weights.',
    description: 'Logitech G502 HERO features an advanced optical sensor for maximum tracking accuracy, customizable RGB lighting, custom game profiles, from 200 up to 25,600 DPI, and repositionable weights for personalized feel and balance.',
    warranty: '2 Years Official Logitech Replacement Warranty',
    warranty_bn: '২ বছরের অফিসিয়াল লজিটেক ওয়ারেন্টি',
    specs: [
      { label: 'Sensor', value: 'HERO 25K Optical (100 – 25,600 DPI)' },
      { label: 'Buttons', value: '11 Programmable Mechanical Switches' },
      { label: 'Lighting', value: 'LIGHTSYNC RGB Customizable' },
      { label: 'Weight System', value: '5x 3.6g Tunable Weights Included' }
    ],
    price: 4250,
    originalPrice: 4800,
    stock: 25,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'LOGI-G502-HERO',
    barcode: '097855142833',
    tags: ['mouse', 'logitech', 'gaming', 'gaming grade', 'rgb', 'rgb lighting', 'hero', 'new', 'official warranty'],
    delivery_weight: 0.25,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBOFtv-ZQF2r_5X56WsPpLAuMBJE-2RJ-_D7NVVQaaVwkwjHxIcf4cS0ZFdL5IL4JTcL54pKS4IIwB5VEuNHWw5iP_tH5d4FJBDn7uiViq7o-uC_TKWH8Z41lpcXKHOKc6X3WsmxiFMQQibUBJkDy4FvyFlSqwGO5tupEQtt6N0M-sNVOQhVGYvx8fafIMxVjX7LAIH84vY8VzU3daGYXZ0oUX2fQ--VqXsXevq2qKHuCi01dinW8xW',
    images: ['https://lh3.googleusercontent.com/aida-public/AB6AXuBOFtv-ZQF2r_5X56WsPpLAuMBJE-2RJ-_D7NVVQaaVwkwjHxIcf4cS0ZFdL5IL4JTcL54pKS4IIwB5VEuNHWw5iP_tH5d4FJBDn7uiViq7o-uC_TKWH8Z41lpcXKHOKc6X3WsmxiFMQQibUBJkDy4FvyFlSqwGO5tupEQtt6N0M-sNVOQhVGYvx8fafIMxVjX7LAIH84vY8VzU3daGYXZ0oUX2fQ--VqXsXevq2qKHuCi01dinW8xW'],
    rating: 4.9,
    reviewsCount: 88,
    badge: 'New',
    featured: true,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: true,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-3',
    slug: 'havit-h2002d-pro-gaming-headset',
    name: 'Havit H2002d Pro Over-Ear Noise-Cancel Headset',
    name_bn: 'হ্যাভিট এইচ২০০২ডি প্রো নয়েজ ক্যানসেলিং গেমিং হেডসেট',
    category: 'Audio Accessories',
    subcategory: 'Headsets',
    brand: 'Havit',
    short_description: '53mm Large Driver, Detachable Noise Cancelling Mic, 3.5mm Jack with Splitter, Memory Foam Pads.',
    description: 'Havit H2002d Pro gaming headset comes with clear sound transmission, comfortable memory foam earmuffs for long gaming sessions, solid metal frame, and multi-platform compatibility for PC, PS5, Xbox, and smartphone.',
    warranty: '1 Year Official Replacement Warranty',
    warranty_bn: '১ বছরের অফিসিয়াল রিপ্লেসমেন্ট ওয়ারেন্টি',
    price: 2850,
    originalPrice: 3300,
    stock: 18,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'HAVIT-H2002D-PRO',
    barcode: '693911903421',
    tags: ['headset', 'audio', 'gaming', 'gaming grade', 'havit', 'headphones', 'noise cancelling', 'official warranty'],
    delivery_weight: 0.45,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAyzKqyNUhhP7lZ1ATww7f02uSTIwDUQKyoFbw_WfhNcuwNpUTaUYydAxmNPCt1v4su7dKf8T0VCQGkGhknc5gfxZSDmhbXhtxrH8Zthruvb8MNJNpdgSbqS2Zoa-8YKiCIAefqsk-rXfiCNVOpdnzqZLTMkwphqQJCkvsfh6VNN59WBurY7HU5cdu72a1QSqJdpbDD9x_01oHX21YtuGzsXTF5aHzQy2C5vNbcZRtm9DeV711HMjC-',
    images: ['https://lh3.googleusercontent.com/aida-public/AB6AXuAyzKqyNUhhP7lZ1ATww7f02uSTIwDUQKyoFbw_WfhNcuwNpUTaUYydAxmNPCt1v4su7dKf8T0VCQGkGhknc5gfxZSDmhbXhtxrH8Zthruvb8MNJNpdgSbqS2Zoa-8YKiCIAefqsk-rXfiCNVOpdnzqZLTMkwphqQJCkvsfh6VNN59WBurY7HU5cdu72a1QSqJdpbDD9x_01oHX21YtuGzsXTF5aHzQy2C5vNbcZRtm9DeV711HMjC-'],
    rating: 4.8,
    reviewsCount: 31,
    badge: 'Featured',
    featured: true,
    best_seller: false,
    flash_sale: false,
    trending: true,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-4',
    slug: 'tp-link-archer-ax73-wifi-6-router',
    name: 'TP-Link Archer AX73 Dual-Band Wi-Fi 6 Gigabit Router',
    name_bn: 'টিপি-লিংক আর্চার এএক্স৭৩ ওয়াই-ফাই ৬ গিগাবিট রাউটার',
    category: 'Routers & Networking',
    subcategory: 'Wi-Fi 6 Routers',
    brand: 'TP-Link',
    short_description: '5400 Mbps Wi-Fi 6 Speed, 6x High-Gain Antennas, USB 3.0 Port, OneMesh Support, HomeShield.',
    description: 'Equipped with the top structure of 4T4R and HE160 on the 5 GHz band to enable 4.8 Gbps ultra-fast connection. TP-Link Archer AX73 features 6 antennas and Beamforming for expansive coverage and simultaneous 8K video streaming.',
    warranty: '1 Year Official TP-Link Bangladesh Warranty',
    warranty_bn: '১ বছরের অফিসিয়াল টিপি-লিংক ওয়ারেন্টি',
    price: 8900,
    originalPrice: 9800,
    stock: 14,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'TPL-ARCH-AX73',
    barcode: '693536401032',
    tags: ['router', 'wifi6', 'wi-fi 6', 'wireless', 'tplink', 'networking', 'gigabit', 'official warranty'],
    delivery_weight: 0.9,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDAZ264ERjbRqXWAaqV6NlCcHOg1AQybKkzpsZVqZNx6PyV1r5cXakr5ZFE9J0md-w8nS7yf63KFBtEBM3gzvILB4VdO9u7OOjB06OxzU68-IvT41PuCmI0AhwFqXEmXCg3oXEi5CtBcUBFZeYS1hNLYpmNjDc1PdB8gKqQDR-ZYf1K_jHCMv0QpQuxIw3aM3_H-QY0cTIjX9azyQuY7D7s2lcA5VosnvaxF-RrQlVSPK77Iri3jmJ-',
    images: ['https://lh3.googleusercontent.com/aida-public/AB6AXuDAZ264ERjbRqXWAaqV6NlCcHOg1AQybKkzpsZVqZNx6PyV1r5cXakr5ZFE9J0md-w8nS7yf63KFBtEBM3gzvILB4VdO9u7OOjB06OxzU68-IvT41PuCmI0AhwFqXEmXCg3oXEi5CtBcUBFZeYS1hNLYpmNjDc1PdB8gKqQDR-ZYf1K_jHCMv0QpQuxIw3aM3_H-QY0cTIjX9azyQuY7D7s2lcA5VosnvaxF-RrQlVSPK77Iri3jmJ-'],
    rating: 4.8,
    reviewsCount: 54,
    badge: 'New',
    featured: true,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: true,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-5',
    slug: 'samsung-980-pro-1tb-nvme-ssd',
    name: 'Samsung 980 Pro 1TB PCIe 4.0 NVMe M.2 Solid State Drive',
    name_bn: 'স্যামসাং ৯৮০ প্রো ১টিবি পিআইসিই ৪.০ এনভিএমই এসএসডি',
    category: 'Storage Devices',
    subcategory: 'NVMe SSDs',
    brand: 'Samsung',
    short_description: 'Read speeds up to 7,000 MB/s, Write speeds up to 5,000 MB/s, Nickel coating & thermal control.',
    description: 'Next-level SSD performance: Unleash the power of the Samsung 980 PRO PCIe 4.0 NVMe SSD for your computing. Built for hardcore gamers and tech-savvy pros, it offers top-tier bandwidth and throughput for heavy-duty applications in gaming, graphics, data analytics, and more.',
    warranty: '5 Years Official Samsung SSD Warranty',
    warranty_bn: '৫ বছরের অফিসিয়াল স্যামসাং এসএসডি ওয়ারেন্টি',
    price: 12200,
    originalPrice: 13500,
    stock: 20,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'SAM-980PRO-1TB',
    barcode: '880609056382',
    tags: ['ssd', 'samsung', 'nvme', 'm2', 'storage', 'gen4', 'official warranty'],
    delivery_weight: 0.1,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDJQsahAQuYGnlurTDAMO8MUr3PjMIAayBx460DIivh7WxTbrD3Uo7oFOI0Po8W1XrO7ajogRjxNhL6Uz9_g5waGRNrnQWudZHmUyTDxqNmFvmDbxBKSsvm1tbmIbcYgp6ylQbNaUnDmgM0UmSsgzFMcGnP3JDzj3q2qucRT0vXtm59mkw_adbFw0Eyhew1xZqo91AqitCWTmo0qQFWOWnCJZOPXoQGyiYzF5pR5Wid9EzMilA907nm',
    images: ['https://lh3.googleusercontent.com/aida-public/AB6AXuDJQsahAQuYGnlurTDAMO8MUr3PjMIAayBx460DIivh7WxTbrD3Uo7oFOI0Po8W1XrO7ajogRjxNhL6Uz9_g5waGRNrnQWudZHmUyTDxqNmFvmDbxBKSsvm1tbmIbcYgp6ylQbNaUnDmgM0UmSsgzFMcGnP3JDzj3q2qucRT0vXtm59mkw_adbFw0Eyhew1xZqo91AqitCWTmo0qQFWOWnCJZOPXoQGyiYzF5pR5Wid9EzMilA907nm'],
    rating: 5.0,
    reviewsCount: 76,
    badge: 'Featured',
    featured: true,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-6',
    slug: 'anker-65w-gan-fast-charger',
    name: 'Anker 65W GaN Fast Charger with Dual Type-C & USB Ports',
    name_bn: 'অ্যাংকার ৬৫ ওয়াট জিএএন ফাস্ট চার্জার ডাবল টাইপ-সি পোর্টসহ',
    category: 'Mobile Accessories',
    subcategory: 'Fast Chargers',
    brand: 'Anker',
    short_description: 'GaN II Technology, 65W High-Speed Output, PowerIQ 3.0, Foldable Prongs, Compact Size.',
    description: 'Charge your phone, tablet, and USB-C notebook from a single charger. Powered by GaN II technology with a 53% reduction in size compared to an original 61W MacBook charger, while staying cooler and charging faster.',
    warranty: '18 Months Official Anker Warranty',
    warranty_bn: '১৮ মাসের অফিসিয়াল অ্যাংকার ওয়ারেন্টি',
    price: 3450,
    originalPrice: 3950,
    stock: 30,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'ANK-65W-GAN2',
    barcode: '194644068521',
    tags: ['anker', 'charger', 'fast charging', 'gan', 'type c', 'official warranty'],
    delivery_weight: 0.18,
    image: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAnzHZcmcdBbRRz6XUl6eg7WzXUE_FEMubxISe27ngRUFaVM3SKjm8xVtu8js0LnohClOedhUmIawEZY9LdgJMS3nMFKcAHfwmQjLMlc3WMQKI4a8wmgVrEAi06RE6w_Ma7H1TDcX18E_Yl3h2p2sjUNJyPuUeyDuGd1Mr9_5iYDcyRcCQSKawPE0mNEnO0c-QOMrMbrc0nz7zzpI_EOlWDvF4XhYKoFZwyo6CqmuTabcrV-4vrSUqa',
    images: ['https://lh3.googleusercontent.com/aida-public/AB6AXuAnzHZcmcdBbRRz6XUl6eg7WzXUE_FEMubxISe27ngRUFaVM3SKjm8xVtu8js0LnohClOedhUmIawEZY9LdgJMS3nMFKcAHfwmQjLMlc3WMQKI4a8wmgVrEAi06RE6w_Ma7H1TDcX18E_Yl3h2p2sjUNJyPuUeyDuGd1Mr9_5iYDcyRcCQSKawPE0mNEnO0c-QOMrMbrc0nz7zzpI_EOlWDvF4XhYKoFZwyo6CqmuTabcrV-4vrSUqa'],
    rating: 4.9,
    reviewsCount: 49,
    badge: 'New',
    featured: true,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: true,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-7',
    slug: 'gigabyte-rtx-4060-eagle-oc-8gb',
    name: 'Gigabyte GeForce RTX 4060 Eagle OC 8GB Graphics Card',
    name_bn: 'গিগাবাইট জিফোর্স আরটিএক্স ৪০৬০ ঈগল ৮জিবি গ্রাফিক্স কার্ড',
    category: 'Computer Components',
    subcategory: 'Graphics Cards',
    brand: 'Gigabyte',
    short_description: 'NVIDIA Ada Lovelace Architecture, 8GB GDDR6, WINDFORCE Cooling, Dual BIOS.',
    description: 'Game, stream, and create. The GeForce RTX 4060 lets you take on the latest games and apps with the ultra-efficient NVIDIA Ada Lovelace architecture. Experience AI-accelerated gaming with DLSS 3 and ray tracing.',
    warranty: '3 Years Official Gigabyte Warranty',
    warranty_bn: '৩ বছরের অফিসিয়াল গিগাবাইট ওয়ারেন্টি',
    price: 38500,
    originalPrice: 41000,
    stock: 8,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'GIGA-RTX4060-EAGLE',
    barcode: '4719331313621',
    tags: ['gpu', 'rtx 4060', 'nvidia', 'graphics card', 'gigabyte', 'gaming grade', 'official warranty'],
    delivery_weight: 1.2,
    image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80&w=600'],
    rating: 4.9,
    reviewsCount: 38,
    badge: 'New',
    featured: true,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: true,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-8',
    slug: 'amd-ryzen-5-7600x-processor',
    name: 'AMD Ryzen 5 7600X Desktop Processor (AM5, 6-Core 12-Thread)',
    name_bn: 'এএমডি রাইজেন ৫ ৭৬০০এক্স ডেস্কটপ প্রসেসর',
    category: 'Computer Components',
    subcategory: 'Processors',
    brand: 'AMD',
    short_description: 'Up to 5.3 GHz Max Boost, 38MB Cache, PCIe 5.0, DDR5 support, Integrated AMD Radeon Graphics.',
    description: 'The AMD Ryzen 5 7600X processor is built to power you through the most demanding games and multi-threaded creative workflows. Built on the AM5 platform with cutting-edge Zen 4 architecture.',
    warranty: '3 Years Official AMD Bangladesh Warranty',
    warranty_bn: '৩ বছরের অফিসিয়াল এএমডি ওয়ারেন্টি',
    price: 24500,
    originalPrice: 26000,
    stock: 15,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'AMD-RYZEN-7600X',
    barcode: '730143314442',
    tags: ['cpu', 'processor', 'amd', 'ryzen 5', 'am5', 'gaming grade', 'official warranty'],
    delivery_weight: 0.3,
    image: 'https://images.unsplash.com/photo-1555680202-c86f0e12f086?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1555680202-c86f0e12f086?auto=format&fit=crop&q=80&w=600'],
    rating: 4.9,
    reviewsCount: 29,
    badge: 'Best Seller',
    featured: false,
    best_seller: true,
    flash_sale: false,
    trending: true,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-9',
    slug: 'hikvision-2mp-smart-hybrid-ip-camera',
    name: 'Hikvision 2MP Smart Hybrid Light IP Dome Camera',
    name_bn: 'হিকভিশন ২ মেগাপিক্সেল স্মার্ট হাইব্রিড লাইট আইপি ক্যামেরা',
    category: 'CCTV & Security',
    subcategory: 'IP Cameras',
    brand: 'Hikvision',
    short_description: 'Full Color 24/7 Night Vision, Built-in Mic, PoE Support, IP67 Weatherproof, Motion Detection.',
    description: 'Hikvision Smart Hybrid Light with ColorVu technology gives you crystal clear 1080p full-color surveillance day and night. Features smart human and vehicle target classification with deep learning algorithms.',
    warranty: '1 Year Official Hikvision Distributor Warranty',
    warranty_bn: '১ বছরের অফিসিয়াল হিকভিশন ওয়ারেন্টি',
    price: 3200,
    originalPrice: 3700,
    stock: 45,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'HIK-2MP-HYBRID',
    barcode: '694126402488',
    tags: ['cctv', 'camera', 'security', 'hikvision', 'ip camera', 'official warranty'],
    delivery_weight: 0.6,
    image: 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&q=80&w=600'],
    rating: 4.8,
    reviewsCount: 52,
    badge: 'Security',
    featured: false,
    best_seller: true,
    flash_sale: false,
    trending: false,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-10',
    slug: 'redragon-k552-kumara-rgb-keyboard',
    name: 'Redragon K552 Kumara RGB Mechanical Gaming Keyboard',
    name_bn: 'রেড্রাগন কে৫৫২ কুমারা আরজিবি মেকানিকাল কিবোর্ড',
    category: 'Gaming Accessories',
    subcategory: 'Keyboards',
    brand: 'Redragon',
    short_description: 'Custom Dustproof Mechanical Blue Switches, 18 RGB Lighting Modes, Metal Construction, Anti-Ghosting.',
    description: 'The Redragon K552 Kumara is a compact 87-key tenkeyless mechanical keyboard built for heavy typing and esports. Featuring clicky tactile feedback, gold-plated USB connector, and solid metal base plate.',
    warranty: '1 Year Official Redragon Warranty',
    warranty_bn: '১ বছরের অফিসিয়াল রেড্রাগন ওয়ারেন্টি',
    price: 3100,
    originalPrice: 3600,
    stock: 22,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'RED-K552-RGB',
    barcode: '695037678312',
    tags: ['keyboard', 'mechanical', 'gaming', 'gaming grade', 'rgb', 'rgb lighting', 'redragon', 'official warranty'],
    delivery_weight: 0.85,
    image: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&q=80&w=600'],
    rating: 4.7,
    reviewsCount: 65,
    badge: 'Hot Deal',
    featured: false,
    best_seller: false,
    flash_sale: true,
    trending: true,
    isNew: false,
    claimedPercent: 72,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-11',
    slug: 'xiaomi-20000mah-22w-power-bank',
    name: 'Xiaomi 20,000mAh 22.5W Two-Way Fast Charge Power Bank',
    name_bn: 'শাওমি ২০,০০০ এমএএইচ ২২.৫ ওয়াট ফাস্ট চার্জিং পাওয়ার ব্যাংক',
    category: 'Mobile Accessories',
    subcategory: 'Power Banks',
    brand: 'Xiaomi',
    short_description: 'Triple Output Ports (2x USB-A + 1x Type-C), 22.5W Max Fast Charging, Multi-Protection Safety.',
    description: 'Massive 20,000mAh capacity suitable for air travel, compatible with mainstream smartphones, tablets, and smart devices. Features smart 9-layer circuit protection for worry-free everyday charging.',
    warranty: '6 Months Official Replacement Warranty',
    warranty_bn: '৬ মাসের অফিসিয়াল রিপ্লেসমেন্ট ওয়ারেন্টি',
    price: 2450,
    originalPrice: 2850,
    stock: 35,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'MI-PB-20000-22W',
    barcode: '693417774123',
    tags: ['powerbank', 'xiaomi', 'fast charging', 'battery', 'type c', 'official warranty'],
    delivery_weight: 0.45,
    image: 'https://images.unsplash.com/photo-1609592426868-80e9a7e6b05f?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1609592426868-80e9a7e6b05f?auto=format&fit=crop&q=80&w=600'],
    rating: 4.8,
    reviewsCount: 92,
    badge: 'Popular',
    featured: false,
    best_seller: true,
    flash_sale: false,
    trending: false,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'prod-tech-12',
    slug: 'wd-blue-2tb-7200rpm-desktop-hdd',
    name: 'Western Digital WD Blue 2TB 3.5" 7200RPM Desktop Hard Drive',
    name_bn: 'ওয়েস্টার্ন ডিজিটাল ডব্লিউডি ব্লু ২টিবি ডেস্কটপ হার্ডডিস্ক',
    category: 'Storage Devices',
    subcategory: 'HDDs',
    brand: 'Western Digital',
    short_description: 'SATA 6 Gb/s, 256MB Cache, NoTouch Ramp Load technology, Acronis True Image support.',
    description: 'Boost your PC storage with WD Blue drives, the brand designed specifically for desktop and all-in-one PCs with a variety of storage capacities. Tested and certified for dependable daily computing storage.',
    warranty: '2 Years Official WD Bangladesh Warranty',
    warranty_bn: '২ বছরের অফিসিয়াল ডব্লিউডি ওয়ারেন্টি',
    price: 6400,
    originalPrice: 7000,
    stock: 25,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'WD-BLUE-2TB-HDD',
    barcode: '718037887232',
    tags: ['hdd', 'hard drive', 'wd', 'storage', 'western digital', 'official warranty'],
    delivery_weight: 0.55,
    image: 'https://images.unsplash.com/photo-1597852074816-d933c4d2b988?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1597852074816-d933c4d2b988?auto=format&fit=crop&q=80&w=600'],
    rating: 4.7,
    reviewsCount: 40,
    badge: 'Reliable',
    featured: false,
    best_seller: false,
    flash_sale: false,
    trending: false,
    isNew: false,
    status: 'Active',
    enabled: true
  },
  {
    id: 'deal-gpu-4070',
    slug: 'asus-dual-rtx-4070-super-oc-12gb',
    name: 'ASUS Dual GeForce RTX 4070 SUPER OC Edition 12GB GDDR6X',
    name_bn: 'আসুস ডুয়াল জিফোর্স আরটিএক্স ৪০৭০ সুপার ওসি ১২জিবি গ্রাফিক্স কার্ড',
    category: 'Computer Components',
    subcategory: 'Graphics Cards',
    brand: 'ASUS',
    price: 79500,
    originalPrice: 88000,
    short_description: '12GB GDDR6X Memory, DLSS 3.5 Support, Axial-tech Dual Fans, 2550 MHz Boost Clock.',
    description: 'ASUS Dual GeForce RTX 4070 SUPER OC Edition combines dynamic thermal performance with broad compatibility. Dual Axial-tech fans, 0dB technology, and Auto-Extreme precision manufacturing ensure ultra-reliable 1440p & 4K gaming.',
    warranty: '3 Years Official ASUS Bangladesh Warranty',
    warranty_bn: '৩ বছরের অফিসিয়াল আসুস ওয়ারেন্টি',
    image: 'https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1587202372634-32705e3bf49c?auto=format&fit=crop&q=80&w=600'],
    rating: 4.95,
    reviewsCount: 38,
    isNew: true,
    badge: 'Deal of the Day',
    stock: 5,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'GPU-RTX4070S-ASUS',
    tags: ['GPU', 'RTX 4070', 'NVIDIA', 'Gaming', 'Gaming Grade', 'Official Warranty'],
    featured: true,
    best_seller: true,
    flash_sale: true,
    trending: true,
    status: 'Active',
    enabled: true,
    claimedPercent: 84
  },
  {
    id: 'deal-cpu-7800x3d',
    slug: 'amd-ryzen-7-7800x3d-gaming-processor',
    name: 'AMD Ryzen 7 7800X3D 8-Core 16-Thread Gaming Processor',
    name_bn: 'এএমডি রাইজেন ৭ ৭৮০০এক্স৩ডি ৮-কোর গেমিং প্রসেসর (৩ডি ভি-ক্যাশ)',
    category: 'Computer Components',
    subcategory: 'Processors',
    brand: 'AMD',
    price: 49500,
    originalPrice: 56000,
    short_description: '8 Cores 16 Threads, 104MB Total Cache, 3D V-Cache Tech, 5.0 GHz Max Boost, AM5 Socket.',
    description: 'The world’s fastest gaming processor powered by AMD 3D V-Cache technology with a massive 96MB L3 cache for unmatched frame rates and zero-stutter esports performance.',
    warranty: '3 Years Official AMD Bangladesh Warranty',
    warranty_bn: '৩ বছরের অফিসিয়াল এএমডি ওয়ারেন্টি',
    image: 'https://images.unsplash.com/photo-1555680202-c86f0e12f086?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1555680202-c86f0e12f086?auto=format&fit=crop&q=80&w=600'],
    rating: 5.0,
    reviewsCount: 52,
    badge: 'Best Gaming CPU',
    stock: 4,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'CPU-RYZEN-7800X3D',
    tags: ['CPU', 'Ryzen 7', 'AMD', 'Gaming', 'Gaming Grade', 'Official Warranty'],
    featured: true,
    best_seller: true,
    flash_sale: true,
    trending: true,
    status: 'Active',
    enabled: true,
    claimedPercent: 91
  },
  {
    id: 'deal-ssd-990pro',
    slug: 'samsung-990-pro-2tb-nvme-ssd',
    name: 'Samsung 990 PRO 2TB PCIe Gen4 NVMe M.2 Internal SSD',
    name_bn: 'স্যামসাং ৯৯০ প্রো ২ টিবি জেন৪ এনভিএমই এম.২ এসএসডি',
    category: 'Storage Devices',
    subcategory: 'NVMe SSDs',
    brand: 'Samsung',
    price: 21500,
    originalPrice: 25000,
    short_description: '7,450 MB/s Sequential Read, 6,900 MB/s Write, Nickel-Coated Controller, Magician Software.',
    description: 'Reach near-max PCIe 4.0 performance with blistering 7,450 MB/s sequential read speeds, dynamic thermal guard protection, and flagship power efficiency for 4K video editing & PS5/PC gaming.',
    warranty: '5 Years Official Samsung SSD Warranty',
    warranty_bn: '৫ বছরের অফিসিয়াল স্যামসাং এসএসডি ওয়ারেন্টি',
    image: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&q=80&w=600'],
    rating: 4.9,
    reviewsCount: 44,
    badge: 'Lightning 7450MB/s',
    stock: 8,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'SSD-SAMS-990PRO-2TB',
    tags: ['SSD', 'NVMe', 'Samsung', 'Storage', 'Official Warranty'],
    featured: true,
    best_seller: true,
    flash_sale: true,
    trending: true,
    status: 'Active',
    enabled: true,
    claimedPercent: 76
  },
  {
    id: 'deal-ram-corsair-d5',
    slug: 'corsair-vengeance-rgb-32gb-ddr5-6000',
    name: 'Corsair Vengeance RGB 32GB (2x16GB) DDR5 6000MHz CL30',
    name_bn: 'করসায়ার ভেঞ্জেন্স আরজিবি ৩২জিবি ডিডিআর৫ ৬০০০মেগাহার্টজ র্যাম',
    category: 'Computer Components',
    subcategory: 'RAM & Memory',
    brand: 'Corsair',
    price: 14800,
    originalPrice: 17500,
    short_description: '32GB Dual-Channel DDR5, 6000MT/s CL30, Ten-Zone RGB, Intel XMP & AMD EXPO Certified.',
    description: 'Dynamic ten-zone RGB lighting, onboard voltage regulation, custom performance PCB, and tight CL30 timings tailored for modern Intel & AMD Ryzen 7000/9000 platforms.',
    warranty: 'Lifetime Official Distributor Warranty',
    warranty_bn: 'লাইফটাইম অফিসিয়াল ডিস্ট্রিবিউটর ওয়ারেন্টি',
    image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80&w=600',
    images: ['https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&q=80&w=600'],
    rating: 4.88,
    reviewsCount: 29,
    badge: 'Intel XMP / AMD EXPO',
    stock: 10,
    unit: 'pcs',
    unit_bn: 'টি',
    sku: 'RAM-CORSAIR-DDR5-32GB',
    tags: ['RAM', 'DDR5', 'Corsair', 'RGB', 'RGB Lighting', 'Official Warranty'],
    featured: true,
    best_seller: true,
    flash_sale: true,
    trending: true,
    status: 'Active',
    enabled: true,
    claimedPercent: 68
  }
];

export const SEED_TESTIMONIALS = [
  {
    id: 'rev-1',
    name: 'Tanvir Hossain',
    location: 'Bashundhara R/A, Dhaka',
    role: 'Full-Stack Software Engineer',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=150',
    rating: 5,
    date: '2 days ago',
    service: 'Custom Gaming Rig (Ryzen 7 7800X3D + RTX 4080)',
    reviewEn: 'Purchased my full custom workstation from Alpha Tech. Cable management was exceptionally clean, thermal paste application was perfect, and all parts came with official Bangladesh warranties.',
    reviewBn: 'আলফা টেক থেকে সম্পূর্ণ কাস্টম পিসি বিল্ড করিয়েছি। কেবল ম্যানেজমেন্ট চমৎকার, থার্মাল পেস্ট নিখুঁত এবং সব পার্টসের আসল অফিসিয়াল ওয়ারেন্টি পেয়েছি।',
    order: 1,
    enabled: true
  },
  {
    id: 'rev-2',
    name: 'Dr. Shahriar Rahman',
    location: 'Gulshan 2, Dhaka',
    role: 'Medical Imaging Specialist',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=150',
    rating: 5,
    date: '1 week ago',
    service: 'MacBook Pro M2 Logic Board Micro-Soldering',
    reviewEn: 'My MacBook suffered liquid damage and refused to turn on. Other shops in Elephant Road said the motherboard was dead. Eng. Shamir at 100 Feet Madani Ave diagnosed the shorted capacitor and fixed it in 24 hours!',
    reviewBn: 'আমার ম্যাকবুকে পানি পড়ে ডেড হয়ে গিয়েছিল। অন্য সার্ভিস সেন্টারে মাদারবোর্ড ফেলে দিতে বলেছিল। আলফা টেকের ইঞ্জিনিয়ার মাত্র ২৪ ঘণ্টায় শর্ট ক্যাপাসিটর মেরামত করে সম্পূর্ণ চালু করে দিয়েছেন!',
    order: 2,
    enabled: true
  },
  {
    id: 'rev-3',
    name: 'Nusrat Jahan',
    location: 'Baridhara, Dhaka',
    role: 'Graphic Designer & Video Creator',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=150',
    rating: 5,
    date: '3 weeks ago',
    service: 'Original Dell 4K IPS Panel Replacement',
    reviewEn: 'Prompt same-day screen replacement with 100% genuine Dell IPS panel. Color accuracy is razor sharp and pricing was far more reasonable than corporate chain centers.',
    reviewBn: 'একই দিনে অরিজিনাল ডেল আইপিএস ডিসপ্লে রিপ্লেস করে দিয়েছে। কালার অ্যাকুরেসি নিখুঁত এবং কর্পোরেট শো-রুমের চেয়ে অনেক সাশ্রয়ী মূল্যে কাজ হয়েছে।',
    order: 3,
    enabled: true
  }
];

export const SEED_HERO_SLIDES = [
  {
    id: 'slide-default-1',
    badgeText: 'Engineering Lab @ 100 Feet Madani Ave',
    badgeText_bn: '১০০ ফিট মাদানী অ্যাভিনিউ ইঞ্জিনিয়ারিং ল্যাব',
    title: 'Custom Workstations & Gaming Rigs',
    title_bn: 'কাস্টম ওয়ার্কস্টেশন ও গেমিং পিসি',
    subtitle: 'Computer | Laptop | Mobile Accessories | Chip-Level Repair Service',
    subtitle_bn: 'কম্পিউটার | ল্যাপটপ | মোবাইল এক্সেসরিজ | চিপ-লেভেল সার্ভিসিং',
    discountText: 'Up to 18% Off Flash Tech',
    discountText_bn: 'ফ্ল্যাশ সেলে ১৮% পর্যন্ত ছাড়',
    buttonText: 'Shop Hardware',
    buttonText_bn: 'কেনাকাটা করুন',
    image: '/banners/hero-workstation.jpg',
    image_url: '/banners/hero-workstation.jpg',
    position: 'main_slider' as const,
    categoryId: null as string | null,
    destination_url: '/all-products',
    open_in_new_tab: false,
    enabled: true,
    order: 1,
    display_order: 1,
  },
  {
    id: 'slide-default-2',
    badgeText: 'NVIDIA RTX & Ryzen Series',
    badgeText_bn: 'এনভিডিয়া RTX ও রাইজেন সিরিজ',
    title: 'Next-Gen Graphics & Components',
    title_bn: 'নেক্সট-জেন গ্রাফিক্স ও কম্পোনেন্টস',
    subtitle: 'Official Warranty GPUs, DDR5 Memory & Gen4 NVMe Storage',
    subtitle_bn: 'অফিসিয়াল ওয়ারেন্টি সহ গ্রাফিক্স কার্ড, DDR5 র‍্যাম ও এসএসডি',
    discountText: 'Flash Deal Active',
    discountText_bn: 'ফ্ল্যাশ ডিল চলছে',
    buttonText: 'View Daily Deals',
    buttonText_bn: 'ডিলস দেখুন',
    image: '/banners/hero-rtx-gpu.jpg',
    image_url: '/banners/hero-rtx-gpu.jpg',
    position: 'main_slider' as const,
    categoryId: 'cat-comp-components',
    destination_url: '/daily-deals',
    open_in_new_tab: false,
    enabled: true,
    order: 2,
    display_order: 2,
  },
  {
    id: 'slide-side-top-1',
    badgeText: 'Esports Gear',
    badgeText_bn: 'গেমিং গিয়ার',
    title: 'Pro Gaming Peripherals',
    title_bn: 'প্রো গেমিং পেরিফেরালস',
    subtitle: 'Mechanical Keyboards & Mice',
    subtitle_bn: 'মেকানিক্যাল কিবোর্ড ও মাউস',
    discountText: 'Up to 15% Off',
    discountText_bn: '১৫% পর্যন্ত ছাড়',
    buttonText: 'Explore Gear',
    buttonText_bn: 'দেখুন',
    image: '/banners/side-mechanical-gear.jpg',
    image_url: '/banners/side-mechanical-gear.jpg',
    position: 'side_top' as const,
    categoryId: 'cat-comp-accessories',
    destination_url: '/category/Computer%20Accessories',
    open_in_new_tab: false,
    enabled: true,
    order: 1,
    display_order: 1,
  },
  {
    id: 'slide-side-bottom-1',
    badgeText: 'Same-Day Service',
    badgeText_bn: 'দ্রুত সার্ভিস',
    title: 'Chip-Level Repair Lab',
    title_bn: 'চিপ-লেভেল রিপেয়ার ল্যাব',
    subtitle: 'Motherboard, IC & Display Diagnostics',
    subtitle_bn: 'মাদারবোর্ড ও আইসি সার্ভিসিং',
    discountText: 'Free Checkup',
    discountText_bn: 'ফ্রি চেকআপ',
    buttonText: 'Contact Lab',
    buttonText_bn: 'যোগাযোগ করুন',
    image: '/banners/side-repair-lab.jpg',
    image_url: '/banners/side-repair-lab.jpg',
    position: 'side_bottom' as const,
    categoryId: null as string | null,
    destination_url: '/contact-us',
    open_in_new_tab: false,
    enabled: true,
    order: 1,
    display_order: 1,
  },
];

export const SEED_REPAIR_SERVICES = [
  {
    id: 'srv-comp-servicing',
    name: 'Computer & Laptop Servicing',
    name_bn: 'কম্পিউটার ও ল্যাপটপ সার্ভিসিং',
    description: 'Arctic MX-4 thermal paste replacement, dust cleaning, motherboard diagnostics, and clean Windows installation.',
    description_bn: 'আর্কটিক এমএক্স-৪ থার্মাল পেস্ট রিপ্লেসমেন্ট, ফ্যান ও কুলিং ডাস্ট ক্লিনিং, মাদারবোর্ড ডায়াগনসিস এবং ফ্রেশ উইন্ডোজ ইনস্টলেশন।',
    image: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=700&q=80',
    icon: 'laptop_chromebook',
    estimatedTime: '2 to 4 Hours',
    estimatedTime_bn: '২ থেকে ৪ ঘণ্টা',
    badge: 'Same Day',
    badgeColor: '#2563EB',
    startingPrice: 800
  },
  {
    id: 'srv-display-replace',
    name: 'Mobile Display Replacement',
    name_bn: 'মোবাইল ডিসপ্লে রিপ্লেসমেন্ট',
    description: 'Original AMOLED & OLED screen swaps with touch digitizer calibration for iPhone, Samsung, Xiaomi & OnePlus.',
    description_bn: 'আইফোন, স্যামসাং, শাওমি ও ওয়ানপ্লাসের জন্য অরিজিনাল অ্যামোলেড এবং ওলেড ডিসপ্লে ও টাচ ডিজিটাইজার ক্যালিব্রেশন।',
    image: 'https://images.unsplash.com/photo-1588508065123-287b28e013da?auto=format&fit=crop&w=700&q=80',
    icon: 'phonelink_setup',
    estimatedTime: 'Same-Day 1 Hour',
    estimatedTime_bn: 'একই দিনে ১ ঘণ্টা',
    badge: 'Express',
    badgeColor: '#00C853',
    startingPrice: 1500
  },
  {
    id: 'srv-battery-replace',
    name: 'Battery Replacement',
    name_bn: 'ব্যাটারি রিপ্লেসমেন্ট',
    description: '100% genuine high-cycle OEM laptop batteries and smartphone batteries with factory safety sensor calibration.',
    description_bn: '১০০% জেনুইন অরিজিনাল ল্যাপটপ ব্যাটারি এবং স্মার্টফোন ব্যাটারি ইনস্টলেশন এবং ফ্যাক্টরি সেফটি সেন্সর টেস্টিং।',
    image: 'https://images.unsplash.com/photo-1609743522653-52354461eb27?auto=format&fit=crop&w=700&q=80',
    icon: 'battery_charging_full',
    estimatedTime: '45 Minutes',
    estimatedTime_bn: '৪৫ মিনিট',
    badge: 'Quick Swap',
    badgeColor: '#00C853',
    startingPrice: 1200
  },
  {
    id: 'srv-charging-port',
    name: 'Charging Port & Power IC Repair',
    name_bn: 'চার্জিং পোর্ট ও পাওয়ার আইসি রিপেয়ার',
    description: 'Microsoldering for loose Type-C connectors, damaged laptop DC-in power jacks, and burned power delivery lines.',
    description_bn: 'টাইপ-সি চার্জিং পোর্ট মাইক্রোসোল্ডারিং, ল্যাপটপ ডিসি পাওয়ার জ্যাক প্রতিস্থাপন এবং পাওয়ার ডিস্ট্রিবিউশন লাইন মেরামত।',
    image: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=700&q=80',
    icon: 'electrical_services',
    estimatedTime: '2 to 6 Hours',
    estimatedTime_bn: '২ থেকে ৬ ঘণ্টা',
    badge: 'Lab Tested',
    badgeColor: '#2563EB',
    startingPrice: 1000
  },
  {
    id: 'srv-motherboard-repair',
    name: 'Motherboard Repair',
    name_bn: 'মাদারবোর্ড রিপেয়ার ও ট্র্যাক পুনর্নির্মাণ',
    description: 'Multi-layer PCB trace reconstruction, liquid corrosion ultrasonic cleaning, short-circuit isolation, and MOSFET renewal.',
    description_bn: 'মাল্টি-লেয়ার পিসিবি ট্র্যাকিং পুনর্নির্মাণ, আল্ট্রাসনিক ওয়াটার ড্যামেজ ক্লিনিং, শর্ট সার্কিট আইসোলেশন ও মসফেট প্রতিস্থাপন।',
    image: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=700&q=80',
    icon: 'developer_board',
    estimatedTime: '24 to 48 Hours',
    estimatedTime_bn: '২৪ থেকে ৪৮ ঘণ্টা',
    badge: 'Micro-Trace',
    badgeColor: '#2563EB',
    startingPrice: 2000
  },
  {
    id: 'srv-ic-reballing',
    name: 'IC Repair & IC Reballing',
    name_bn: 'আইসি রিপেয়ার ও বিজিএ রিবলিং',
    description: 'High-precision BGA reballing stations for power management ICs, audio chips, Wi-Fi basebands, and dedicated GPU reflow.',
    description_bn: 'পাওয়ার ম্যানেজমেন্ট আইসি, অডিও চিপ, ওয়াই-ফাই বেসব্যান্ড এবং জিপিইউ রিফ্লোর জন্য হাই-প্রিসিশন বিজিএ রিবলিং স্টেশন সার্ভিস।',
    image: 'https://images.unsplash.com/photo-1563770660941-20978e870e26?auto=format&fit=crop&w=700&q=80',
    icon: 'hardware',
    estimatedTime: '1 to 2 Days',
    estimatedTime_bn: '১ থেকে ২ দিন',
    badge: 'BGA Station',
    badgeColor: '#7C3AED',
    startingPrice: 2500
  }
];

export const SEED_DELIVERY_AREAS = [
  { id: 'area-dhaka-inside', name: 'Inside Dhaka Metro (Vatara, Gulshan, Banani, Uttara, Mirpur)', name_bn: 'ঢাকা মেট্রো (ভাটারা, গুলশান, বনানী, উত্তরা, মিরপুর)', shippingCharge: 60, estimatedDays: 'Same Day / 24h', estimatedDays_bn: 'একই দিন / ২৪ ঘণ্টা', active: true },
  { id: 'area-dhaka-sub', name: 'Dhaka Suburbs (Savar, Gazipur, Keraniganj, Narayanganj)', name_bn: 'ঢাকা পার্শ্ববর্তী এলাকা (সাভার, গাজীপুর, কেরানীগঞ্জ, নারায়ণগঞ্জ)', shippingCharge: 100, estimatedDays: '24-48 Hours', estimatedDays_bn: '২৪-৪৮ ঘণ্টা', active: true },
  { id: 'area-nationwide', name: 'Outside Dhaka (All 64 Districts Courier)', name_bn: 'ঢাকার বাইরে (সারা বাংলাদেশ ৬৪ জেলা কুরিয়ার)', shippingCharge: 130, estimatedDays: '2-3 Days', estimatedDays_bn: '২-৩ দিন', active: true }
];

export const SEED_UNITS = [
  { id: 'unit-pcs', name: 'pcs', name_bn: 'টি', enabled: true, order: 1 },
  { id: 'unit-box', name: 'box', name_bn: 'বক্স', enabled: true, order: 2 },
  { id: 'unit-set', name: 'set', name_bn: 'সেট', enabled: true, order: 3 },
  { id: 'unit-unit', name: 'unit', name_bn: 'ইউনিট', enabled: true, order: 4 }
];

export const SEED_COUPONS = [
  { id: 'coupon-alpha100', code: 'ALPHA100', description: 'Flat ৳100 off on tech accessories over ৳1,500', discountType: 'fixed' as const, discountValue: 100, minAmount: 1500, maxDiscountAmount: null as number | null, usageLimit: 500, validFrom: '2025-01-01 00:00:00', validUntil: '2027-12-31 23:59:59', expiry: '2027-12-31 23:59:59', enabled: true },
  { id: 'coupon-pcbuild', code: 'PCBUILD500', description: '৳500 instant discount on PC components above ৳20,000', discountType: 'fixed' as const, discountValue: 500, minAmount: 20000, maxDiscountAmount: null as number | null, usageLimit: 200, validFrom: '2025-01-01 00:00:00', validUntil: '2027-12-31 23:59:59', expiry: '2027-12-31 23:59:59', enabled: true }
];

export const SEED_SITE_SETTINGS: Record<string, any> = {
  global: {
    siteName: 'Alpha Tech',
    siteName_bn: 'আলফা টেক',
    subtitle: 'Premium Tech & Hardware Lab',
    subtitle_bn: 'প্রিমিয়াম টেক ও হার্ডওয়্যার ল্যাব',
    address: 'Khandakar Shamir Uddin Market, Shop No 08, 100 Feet Madani Avenue Road, Natun Bazar, Vatara, Dhaka.',
    address_bn: 'খান্দকার ছামির উদ্দিন মার্কেট, দোকান নং ০৮, ১০০ ফিট মাদানী অ্যাভিনিউ রোড, নতুন বাজার, ভাটারা, ঢাকা।',
    topBarAddress: 'Notun Bazar, Dhaka',
    topBarAddress_bn: 'নতুন বাজার, ঢাকা',
    topBar: {
      freeShippingLimit: 0,
      phone: '01996321472',
      whatsapp: '01996321472',
      bkashNumber: '01996321472',
      nagadNumber: '01996321472',
      trackOrderUrl: '#'
    },
    navigation: {
      items: [
        { id: 'nav-home', label: 'Home', label_bn: 'হোম', action: 'home', icon: 'home', enabled: true, order: 1 },
        { id: 'nav-shop', label: 'Shop', label_bn: 'শপ', action: 'all-products', icon: 'storefront', enabled: true, order: 2 },
        { id: 'nav-deals', label: 'Flash Sale', label_bn: 'ফ্ল্যাশ সেল', action: 'flash-sale', icon: 'bolt', enabled: true, order: 3 },
        { id: 'nav-about', label: 'About Us', label_bn: 'আমাদের সম্পর্কে', action: 'about-us', icon: 'info', enabled: true, order: 4 },
        { id: 'nav-contact', label: 'Contact', label_bn: 'যোগাযোগ', action: 'contact-us', icon: 'support_agent', enabled: true, order: 5 }
      ],
      categorySettings: {}
    },
    flashDealsConfig: {
      enabled: true,
      badgeText: 'Limited Time Hardware Offers',
      badgeText_bn: 'সীমিত সময়ের মেগা অফার',
      liveBadge: 'LIVE',
      title: 'Flash Tech Deals',
      title_bn: 'ফ্ল্যাশ টেক ডিলস ও ছাড়',
      fallbackHours: 8
    },
    testimonialsConfig: {
      enabled: true,
      badgeText: 'Verified Client Feedback',
      badgeText_bn: 'যাচাইকৃত গ্রাহকদের রিভিউ',
      title: 'Trusted by 5,000+ Customers',
      title_bn: '৫,০০০+ সন্তুষ্ট গ্রাহকের আস্থা',
      subtitle: 'Real stories from engineers, creators, gamers, and businesses in Dhaka.',
      subtitle_bn: 'ঢাকা ও আশেপাশের ডেভেলপার, গেমার ও পেশাদারদের বাস্তব অভিজ্ঞতা।',
      aggregateScore: '4.9 / 5.0',
      totalReviewsLabel: '680+ Reviews',
      totalReviewsLabel_bn: '৬৮০+ রিভিউ'
    },
    whatsappBanner: {
      enabled: true,
      badgeText: 'Instant WhatsApp Support Line',
      badgeText_bn: 'তাত্ক্ষণিক হোয়াটসঅ্যাপ হেল্পলাইন',
      title: 'Have a Damaged Device or Need Quick Price Quote?',
      title_bn: 'ডিভাইসে সমস্যা বা তাৎক্ষণিক পণ্যের দাম জানতে চান?',
      description: 'Message our certified engineering team with photos or specs for prompt advice & genuine part replacement.',
      description_bn: 'ছবি বা স্পেক্স পাঠিয়ে আমাদের সার্টিফায়েড ইঞ্জিনিয়ারিং টিমের সাথে কথা বলুন আসল পার্টস ও সাশ্রয়ী মূল্যে মেরামতের জন্য।',
      phone: '01996321472',
      buttonText: 'Chat on WhatsApp',
      buttonText_bn: 'হোয়াটসঅ্যাপে চ্যাট করুন'
    },
    whyChooseUs: [
      {
        id: 'pillar-genuine',
        icon: 'verified',
        title: '100% Genuine Tech',
        title_bn: '১০০% আসল গ্যাজেট',
        desc: 'Official authentic products directly sourced with official Bangladesh warranties.',
        desc_bn: 'সরাসরি অফিসিয়াল ব্র্যান্ড ওয়্যারেন্টিসহ জেনুইন অথেন্টিক প্রোডাক্ট।'
      },
      {
        id: 'pillar-lab',
        icon: 'engineering',
        title: 'Certified Chip Lab',
        title_bn: 'সার্টিফায়েড চিপ ল্যাব',
        desc: 'Over a decade of motherboards, IC microsoldering & laptop engineering.',
        desc_bn: 'এক দশকেরও বেশি মাদারবোর্ড, আইসি মাইক্রোসোল্ডারিং ও ল্যাপটপ ইঞ্জিনিয়ারিং অভিজ্ঞতা।'
      },
      {
        id: 'pillar-fast',
        icon: 'speed',
        title: 'Fast Turnaround',
        title_bn: 'দ্রুততম ডেলিভারি ও সার্ভিস',
        desc: 'Express 1-hour mobile screens and same-day laptop servicing in Dhaka.',
        desc_bn: 'ঢাকায় ১ ঘণ্টার মোবাইল স্ক্রিন সোয়াপ এবং সেম-ডে ল্যাপটপ সার্ভিস।'
      },
      {
        id: 'pillar-warranty',
        icon: 'verified_user',
        title: 'Service Warranty',
        title_bn: 'সার্ভিস ওয়্যারেন্টি',
        desc: 'Peace of mind guaranteed with transparent pricing and warranty on repaired parts.',
        desc_bn: 'প্রতিটি মেরামতে স্বচ্ছ রেট ও প্রতিস্থাপিত পার্টসের নিশ্চিত ওয়্যারেন্টি সুবিধা।'
      }
    ],
    aboutPage: {
      badgeText: 'About Alpha Tech',
      badgeText_bn: 'আলফা টেক সম্পর্কে',
      heroTitle: 'Dhaka’s Leading Tech Store & Hardware Repair Center',
      heroTitle_bn: 'ঢাকার শীর্ষ প্রযুক্তি পণ্য ও হার্ডওয়্যার ল্যাব',
      heroSubtitle: 'Founded with a dedication to delivering 100% genuine computer hardware, high-performance gaming rigs, enterprise networking devices, and precision chip-level motherboard repair in Bangladesh.',
      heroSubtitle_bn: 'বাংলাদেশে খাঁটি কম্পিউটার পার্টস, গেমিং সামগ্রী, নেটওয়ার্কিং ডিভাইস এবং চিপ-লেভেল মাদারবোর্ড সার্ভিসিং সেবা প্রদানের নির্ভরযোগ্য ও অভিজ্ঞ প্রতিষ্ঠান।',
      ctaText: 'Explore Hardware Catalog',
      ctaText_bn: 'পণ্য তালিকা দেখুন',
      storyBadge: 'Our Mission & Journey',
      storyBadge_bn: 'আমাদের মিশন ও পথচলা',
      storyTitle: 'Empowering Dhaka with Dependable Technology Solutions',
      storyTitle_bn: 'নিখুঁত প্রযুক্তি ও হার্ডওয়্যার সেবায় আপনার পাশে',
      storyPara1: 'Alpha Tech is established in Natun Bazar, Vatara, 100 Feet Madani Avenue to serve customers with trustworthy hardware sales and authentic technology products. In a market where buyers often face counterfeit peripherals or unreliable sellers, we provide complete transparency: clear specifications, verifiable serial numbers, official distributor invoices, and genuine warranties.',
      storyPara1_bn: 'আলফা টেক ঢাকার নতুন বাজার, ভাটারা, ১০০ ফিট মাদানী এভিনিউ রোডে অবস্থিত। আসল পণ্য ও মানসম্মত কম্পিউটার ও প্রযুক্তি সামগ্রী নিশ্চিত করতে আমরা সবসময় প্রতিশ্রুতিবদ্ধ।',
      storyPara2: 'Whether you are building an ultra-fast liquid-cooled gaming PC, setting up office enterprise Wi-Fi 6 networking, or need an urgent laptop motherboard IC replacement, our expert team is ready to serve you.',
      storyPara2_bn: 'গেমিং পিসি বিল্ড, অফিস নেটওয়ার্কিং সেটআপ অথবা ল্যাপটপের জরুরি মাদারবোর্ড মেরামত—সবকিছুতেই আমাদের অভিজ্ঞ টিম আপনাকে সর্বোচ্চ সেবা দেবে।',
      pillars: [
        {
          id: 'about-p1',
          icon: 'shield',
          title: '100% Authentic Tech',
          title_bn: '১০০% খাঁটি পণ্য',
          desc: 'We strictly source from authorized distributors with genuine manufacturer warranties. No refurbished or counterfeit components.',
          desc_bn: 'আমরা সরাসরি অনুমোদিত ডিস্ট্রিবিউটর থেকে অফিসিয়াল ওয়ারেন্টিযুক্ত আসল পণ্য সংগ্রহ করি। কোনো রিফার্বিশড বা নকল পার্টস নেই।'
        },
        {
          id: 'about-p2',
          icon: 'cpu',
          title: 'Certified Engineering Lab',
          title_bn: 'সার্টিফায়েড ইঞ্জিনিয়ারিং ল্যাব',
          desc: 'Equipped with digital microscopes, BGA reballing stations, oscilloscope analyzers, and ultrasonic cleaners for micro-soldering.',
          desc_bn: 'ডিজিটাল মাইক্রোস্কোপ, বিজিএ রিবলিং স্টেশন এবং অসিলোস্কোপ ডায়াগনস্টিক টুলের সমন্বয়ে আধুনিক হার্ডওয়্যার ল্যাব।'
        },
        {
          id: 'about-p3',
          icon: 'award',
          title: 'Customer Trust & Warranty',
          title_bn: 'গ্রাহক আস্থা ও সার্ভিস সাপোর্ট',
          desc: 'Over a decade of trusted experience with prompt post-sale service, warranty fulfillment, and responsive WhatsApp hotline support.',
          desc_bn: '১০ বছরেরও বেশি সময়ের অভিজ্ঞতা, বিক্রয়োত্তর সেবা এবং সরাসরি হোয়াটসঅ্যাপের মাধ্যমে প্রযুক্তিগত পরামর্শের নিশ্চয়তা।'
        }
      ]
    },
    contactPage: {
      badgeText: 'Direct Customer & Technical Helpline',
      badgeText_bn: 'সরাসরি কাস্টমার ও টেকনিক্যাল হেল্পলাইন',
      heroTitle: 'Contact Alpha Tech',
      heroTitle_bn: 'যোগাযোগ ও সাপোর্ট',
      heroSubtitle: 'Have questions about hardware specs, laptop repair estimates, or bulk quotations? Reach out to our engineering lab team directly via phone, WhatsApp, or in person.',
      heroSubtitle_bn: 'প্রযুক্তি পণ্যের দাম, কম্পিউটার পার্টস বা মাদারবোর্ড সার্ভিসিং বিষয়ে যে কোনো তথ্যের জন্য সরাসরি কল করুন অথবা হোয়াটসঅ্যাপে মেসেজ দিন।',
      addressTitle: 'Physical Store & Repair Lab',
      addressTitle_bn: 'শোরুম ও সার্ভিসিং ল্যাব',
      addressNote: 'Near 100 Feet Natun Bazar Bridge',
      addressNote_bn: '১০০ ফিট নতুন বাজার ব্রিজ সংলগ্ন',
      salesPhone: '01996321472',
      salesLabel: 'Sales & Inquiries',
      labPhone: '01996321472',
      labLabel: 'Technical Lab',
      carePhone: '01996321472',
      careLabel: 'Customer Care',
      whatsappPhone: '01996321472',
      hoursMain: '10:00 AM - 10:00 PM',
      hoursMain_bn: 'সকাল ১০:০০ - রাত ১০:০০',
      hoursNote: 'Friday open after Juma prayers.',
      hoursNote_bn: 'শুক্রবার জুমার নামাজের পর শোরুম খোলা থাকে।'
    },
    filterFeatures: [
      'Official Warranty',
      'RGB Lighting',
      'Wi-Fi 6',
      'Fast Charging',
      'Wireless',
      'Noise Cancelling',
      'Gaming Grade'
    ],
    footer: {
      description: 'Your premier tech hub in Dhaka for authentic electronics, computer hardware components, and certified chip-level repair solutions.',
      description_bn: 'ঢাকায় আসল কম্পিউটার হার্ডওয়্যার, গেমিং সামগ্রী এবং চিপ-লেভেল মাদারবোর্ড ও আইসি মেরামতের বিশ্বস্ত প্রতিষ্ঠান।',
      phone: '01996321472',
      email: 'alphatechaaj@gmail.com',
      socials: { facebook: '#', youtube: '#', twitter: '#', instagram: '#' },
      policies: {
        privacy: {
          title: 'Privacy Policy',
          title_bn: 'গোপনীয়তা নীতি',
          body: 'Alpha Tech collects only essential order, warranty, and delivery details (name, phone number, shipping address) needed to fulfill purchases and official brand warranty claims. We never sell or share customer data with third parties.',
          body_bn: 'আলফা টেক শুধুমাত্র আপনার অর্ডার ডেলিভারি ও অফিসিয়াল ওয়ারেন্টি সেবার জন্য প্রয়োজনীয় তথ্য সংরক্ষণ করে। আমরা কখনোই গ্রাহকের তথ্য তৃতীয় পক্ষের সাথে শেয়ার করি না।'
        },
        terms: {
          title: 'Terms of Service',
          title_bn: 'সার্ভিস শর্তাবলী',
          body: 'All hardware prices are listed in BDT and include applicable VAT where stated. Orders are confirmed after inventory verification, and same-day Dhaka delivery applies to orders confirmed before 4:00 PM.',
          body_bn: 'সব পণ্যের মূল্য বাংলাদেশি টাকায় প্রদর্শিত। স্টক যাচাই সাপেক্ষে অর্ডার কনফার্ম করা হয় এবং বিকাল ৪টার আগের ঢাকা অর্ডার একই দিনে ডেলিভারি করা হয়।'
        },
        warranty: {
          title: 'Warranty & Replacement Policy',
          title_bn: 'ওয়ারেন্টি ও রিপ্লেসমেন্ট নীতি',
          body: 'Every product includes its official distributor warranty (1–3 years depending on hardware category) plus a 7-day replacement guarantee for verified factory defects when packaging and serial numbers remain intact.',
          body_bn: 'প্রতিটি পণ্যে ১–৩ বছরের অফিসিয়াল ব্র্যান্ড ওয়ারেন্টি এবং ফ্যাক্টরি ত্রুটির ক্ষেত্রে অক্ষত বক্স ও সিরিয়াল সহ ৭ দিনের রিপ্লেসমেন্ট গ্যারান্টি রয়েছে।'
        }
      }
    }
  },
  logo_settings: {
    site_name: 'Alpha Tech',
    logo_url: '',
    mobile_logo_url: '',
    favicon_url: '/favicon.jpg',
    phone_number: '01996321472',
    office_address: 'Khandokar Samiruddin Market, Madani Avenue, 100 Feet, Vatara, Dhaka-1212',
    support_email: 'alphatechaaj@gmail.com',
    bkash_number: '01996321472',
    nagad_number: '01996321472',
    logo_status: 'enabled'
  },
  whatsapp_settings: {
    whatsapp_number: '8801996321472',
    default_message: 'Hello! I am reaching out regarding tech hardware or products at Alpha Tech.',
    tooltip_text: 'Need Tech Advice or Hardware Repair? Chat with us!',
    button_status: true,
    button_position: 'bottom-right'
  },
  repair_services: {
    items: SEED_REPAIR_SERVICES
  }
};

export interface SeedDemoCustomer {
  id: string;
  name: string;
  email: string;
  phone: string;
  password: string;
  provider: 'local' | 'phone' | 'google';
  status: 'active' | 'inactive' | 'blocked';
  emailVerified: boolean;
}

export interface SeedDemoAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  streetAddress: string;
  city: string;
  postalCode: string;
  deliveryAreaId: string;
  isDefault: boolean;
}

export interface SeedDemoOrderItem {
  id: string;
  productId: string;
  quantity: number;
}

export interface SeedDemoOrder {
  id: string;
  orderNumber: string;
  userId: string;
  addressId: string;
  deliveryAreaId: string;
  shippingArea: string;
  shippingName: string;
  shippingEmail: string;
  shippingPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  couponId: string | null;
  couponCode: string | null;
  discountAmount: number;
  deliveryFee: number;
  status: 'Pending' | 'Confirmed' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';
  deliveryStatus: 'Pending' | 'Confirmed' | 'Packed' | 'Shipped' | 'Out for Delivery' | 'Delivered' | 'Cancelled';
  paymentMethod: 'COD' | 'MANUAL_BANK' | 'bKash' | 'Nagad' | 'SSLCommerz';
  paymentStatus: 'PENDING' | 'PROCESSING' | 'PAID' | 'FAILED' | 'CANCELLED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
  paymentId: string;
  senderNumber: string | null;
  transactionId: string | null;
  paymentNotes: string | null;
  items: SeedDemoOrderItem[];
}

export interface SeedPaymentMethod {
  code: 'COD' | 'MANUAL_BANK' | 'bKash' | 'Nagad' | 'SSLCommerz';
  name: string;
  name_bn: string;
  description: string;
  enabled: boolean;
  mode: 'offline' | 'manual' | 'gateway_disconnected' | 'gateway_live';
  instructions: string;
  accountDetails: Record<string, any>;
  displayOrder: number;
}

export const SEED_PAYMENT_METHODS: SeedPaymentMethod[] = [
  {
    code: 'COD',
    name: 'Cash on Delivery',
    name_bn: 'ক্যাশ অন ডেলিভারি',
    description: 'Pay with cash upon receiving your order from our courier.',
    enabled: true,
    mode: 'offline',
    instructions: 'Pay the exact invoice amount in cash to the delivery rider upon arrival.',
    accountDetails: { settlementType: 'courier_cash' },
    displayOrder: 1,
  },
  {
    code: 'MANUAL_BANK',
    name: 'Manual Bank Transfer',
    name_bn: 'ম্যানুয়াল ব্যাংক ট্রান্সফার',
    description: 'Transfer directly to our corporate bank account and upload your deposit slip or receipt for admin verification.',
    enabled: true,
    mode: 'manual',
    instructions: 'Transfer the exact order total to the bank account below, enter your reference ID, and upload transfer proof.',
    accountDetails: {
      bankName: 'Dutch-Bangla Bank PLC',
      accountName: 'Alpha Tech Hardware',
      accountNumber: '101-110-0048291',
      branchName: 'Gulshan Avenue Branch',
      routingNumber: '090261724',
    },
    displayOrder: 2,
  },
  {
    code: 'bKash',
    name: 'bKash',
    name_bn: 'বিকাশ',
    description: 'Pay via bKash mobile wallet. Automated gateway API not yet connected; payments remain PENDING until verified.',
    enabled: true,
    mode: 'gateway_disconnected',
    instructions: 'Automated bKash API is not connected yet. Orders stay PENDING until verified.',
    accountDetails: { accountNumber: '01996321472', accountType: 'Personal / Send Money' },
    displayOrder: 3,
  },
  {
    code: 'Nagad',
    name: 'Nagad',
    name_bn: 'নগদ',
    description: 'Pay via Nagad mobile wallet. Automated gateway API not yet connected; payments remain PENDING until verified.',
    enabled: true,
    mode: 'gateway_disconnected',
    instructions: 'Automated Nagad API is not connected yet. Orders stay PENDING until verified.',
    accountDetails: { accountNumber: '01996321472', accountType: 'Personal / Send Money' },
    displayOrder: 4,
  },
  {
    code: 'SSLCommerz',
    name: 'SSLCommerz (Cards / MFS / NetBanking)',
    name_bn: 'এসএসএলকমার্জ (কার্ড / ব্যাংকিং)',
    description: 'Online card & multi-channel checkout via SSLCommerz. Gateway API not connected yet.',
    enabled: true,
    mode: 'gateway_disconnected',
    instructions: 'SSLCommerz gateway API is not connected yet. Payment remains PENDING until gateway integration or admin review.',
    accountDetails: { supportedChannels: ['VISA', 'Mastercard', 'Amex', 'DBBL Nexus', 'Internet Banking'] },
    displayOrder: 5,
  },
];

export interface SeedDemoReview {
  id: string;
  productId: string;
  userId: string | null;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status: 'published' | 'pending' | 'hidden';
}

export const SEED_DEMO_CUSTOMERS: SeedDemoCustomer[] = [
  {
    id: 'usr_demo_customer_1',
    name: 'Tariqul Islam',
    email: 'customer@alphatech.com.bd',
    phone: '01711223344',
    password: 'Customer123!',
    provider: 'local',
    status: 'active',
    emailVerified: true,
  },
];

export const SEED_DEMO_ADDRESSES: SeedDemoAddress[] = [
  {
    id: 'addr-demo-home',
    userId: 'usr_demo_customer_1',
    label: 'Home',
    recipientName: 'Tariqul Islam',
    phone: '01711223344',
    streetAddress: 'House 24, Road 7, Block D, Bashundhara R/A',
    city: 'Dhaka',
    postalCode: '1229',
    deliveryAreaId: 'area-dhaka-inside',
    isDefault: true,
  },
  {
    id: 'addr-demo-office',
    userId: 'usr_demo_customer_1',
    label: 'Office',
    recipientName: 'Tariqul Islam',
    phone: '01711223344',
    streetAddress: 'Suite 402, Tech Tower, Gazipur Chowrasta',
    city: 'Gazipur',
    postalCode: '1700',
    deliveryAreaId: 'area-dhaka-sub',
    isDefault: false,
  },
];

export const SEED_DEMO_ORDERS: SeedDemoOrder[] = [
  {
    id: 'ord-demo-1001',
    orderNumber: 'ORD-AT-2026-1001',
    userId: 'usr_demo_customer_1',
    addressId: 'addr-demo-home',
    deliveryAreaId: 'area-dhaka-inside',
    shippingArea: 'Inside Dhaka Metro (Vatara, Gulshan, Banani, Uttara, Mirpur)',
    shippingName: 'Tariqul Islam',
    shippingEmail: 'customer@alphatech.com.bd',
    shippingPhone: '01711223344',
    shippingAddress: 'House 24, Road 7, Block D, Bashundhara R/A',
    shippingCity: 'Dhaka',
    shippingPostalCode: '1229',
    couponId: 'coupon-alpha100',
    couponCode: 'ALPHA100',
    discountAmount: 100,
    deliveryFee: 60,
    status: 'Delivered',
    deliveryStatus: 'Delivered',
    paymentMethod: 'COD',
    paymentStatus: 'PAID',
    paymentId: 'pay-demo-1001',
    senderNumber: null,
    transactionId: null,
    paymentNotes: 'Cash on delivery collected in Bashundhara R/A',
    items: [
      { id: 'oi-demo-1001-1', productId: 'prod-tech-2', quantity: 1 },
      { id: 'oi-demo-1001-2', productId: 'prod-tech-6', quantity: 1 },
    ],
  },
  {
    id: 'ord-demo-1002',
    orderNumber: 'ORD-AT-2026-1002',
    userId: 'usr_demo_customer_1',
    addressId: 'addr-demo-home',
    deliveryAreaId: 'area-dhaka-inside',
    shippingArea: 'Inside Dhaka Metro (Vatara, Gulshan, Banani, Uttara, Mirpur)',
    shippingName: 'Tariqul Islam',
    shippingEmail: 'customer@alphatech.com.bd',
    shippingPhone: '01711223344',
    shippingAddress: 'House 24, Road 7, Block D, Bashundhara R/A',
    shippingCity: 'Dhaka',
    shippingPostalCode: '1229',
    couponId: null,
    couponCode: null,
    discountAmount: 0,
    deliveryFee: 60,
    status: 'Pending',
    deliveryStatus: 'Pending',
    paymentMethod: 'bKash',
    paymentStatus: 'PENDING',
    paymentId: 'pay-demo-1002',
    senderNumber: '01711223344',
    transactionId: 'BKS9X72DEMO1',
    paymentNotes: 'Awaiting admin bKash transaction verification',
    items: [
      { id: 'oi-demo-1002-1', productId: 'prod-tech-4', quantity: 1 },
    ],
  },
];

export const SEED_DEMO_REVIEWS: SeedDemoReview[] = [
  {
    id: 'rev-demo-1',
    productId: 'prod-tech-2',
    userId: 'usr_demo_customer_1',
    authorName: 'Tariqul Islam',
    rating: 5,
    title: 'Precision sensor and authentic Logitech seal',
    comment: 'Arrived in Bashundhara the same evening. Original sealed box with Logitech BD warranty sticker and razor-sharp HERO 25K tracking.',
    verifiedPurchase: true,
    status: 'published',
  },
  {
    id: 'rev-demo-2',
    productId: 'prod-tech-6',
    userId: 'usr_demo_customer_1',
    authorName: 'Tariqul Islam',
    rating: 5,
    title: 'Fast GaN charging without overheating',
    comment: 'Powers my ultrabook and smartphone simultaneously with zero coil whine. Verified authentic Anker unit.',
    verifiedPurchase: true,
    status: 'published',
  },
  {
    id: 'rev-demo-3',
    productId: 'prod-tech-1',
    userId: null,
    authorName: 'Mahmudul Hasan',
    rating: 5,
    title: 'Great value Core i5 12th Gen daily driver',
    comment: 'Alpha Tech upgraded the RAM before dispatch and included the official ASUS warranty card.',
    verifiedPurchase: true,
    status: 'published',
  },
];

export const SEED_DEMO_CART_ITEMS: { userId: string; items: { id: string; productId: string; quantity: number }[] }[] = [
  {
    userId: 'usr_demo_customer_1',
    items: [
      { id: 'ci-demo-1', productId: 'prod-tech-5', quantity: 1 },
      { id: 'ci-demo-2', productId: 'prod-tech-3', quantity: 1 },
    ],
  },
];

export const SEED_DEMO_WISHLIST_ITEMS: { userId: string; items: { id: string; productId: string }[] }[] = [
  {
    userId: 'usr_demo_customer_1',
    items: [
      { id: 'wi-demo-1', productId: 'prod-tech-1' },
      { id: 'wi-demo-2', productId: 'prod-tech-7' },
    ],
  },
];

export interface SeedSubcategoryBrandMap {
  categorySlug: string;
  subcategoryName: string;
  brandSlugs: string[];
}

export const SEED_SUBCATEGORY_BRANDS: SeedSubcategoryBrandMap[] = [
  { categorySlug: 'computer-components', subcategoryName: 'Laptops', brandSlugs: ['asus', 'xiaomi'] },
  { categorySlug: 'computer-components', subcategoryName: 'Processors', brandSlugs: ['intel', 'amd'] },
  { categorySlug: 'computer-components', subcategoryName: 'Graphics Cards', brandSlugs: ['asus', 'gigabyte', 'amd'] },
  { categorySlug: 'computer-components', subcategoryName: 'RAM & Memory', brandSlugs: ['corsair'] },
  { categorySlug: 'computer-components', subcategoryName: 'Motherboards', brandSlugs: ['asus', 'gigabyte'] },
  { categorySlug: 'computer-components', subcategoryName: 'Power Supplies', brandSlugs: ['corsair', 'gigabyte'] },
  { categorySlug: 'computer-accessories', subcategoryName: 'Gaming Mice', brandSlugs: ['logitech', 'redragon', 'havit'] },
  { categorySlug: 'computer-accessories', subcategoryName: 'Keyboards', brandSlugs: ['redragon', 'logitech', 'corsair', 'havit'] },
  { categorySlug: 'computer-accessories', subcategoryName: 'USB Hubs & Cables', brandSlugs: ['anker', 'xiaomi'] },
  { categorySlug: 'computer-accessories', subcategoryName: 'Cooling Pads', brandSlugs: ['havit', 'redragon'] },
  { categorySlug: 'computer-accessories', subcategoryName: 'Webcams', brandSlugs: ['logitech', 'hikvision'] },
  { categorySlug: 'mobile-accessories', subcategoryName: 'Fast Chargers', brandSlugs: ['anker', 'xiaomi', 'samsung'] },
  { categorySlug: 'mobile-accessories', subcategoryName: 'Power Banks', brandSlugs: ['xiaomi', 'anker', 'samsung'] },
  { categorySlug: 'mobile-accessories', subcategoryName: 'Data Cables', brandSlugs: ['anker', 'xiaomi'] },
  { categorySlug: 'mobile-accessories', subcategoryName: 'Phone Holders', brandSlugs: ['xiaomi', 'anker'] },
  { categorySlug: 'routers-networking', subcategoryName: 'Wi-Fi 6 Routers', brandSlugs: ['tp-link', 'asus', 'xiaomi'] },
  { categorySlug: 'routers-networking', subcategoryName: 'Mesh Systems', brandSlugs: ['tp-link', 'asus'] },
  { categorySlug: 'routers-networking', subcategoryName: 'Network Switches', brandSlugs: ['tp-link', 'hikvision'] },
  { categorySlug: 'routers-networking', subcategoryName: 'LAN Adapters', brandSlugs: ['tp-link', 'anker'] },
  { categorySlug: 'cctv-security', subcategoryName: 'IP Cameras', brandSlugs: ['hikvision', 'tp-link', 'xiaomi'] },
  { categorySlug: 'cctv-security', subcategoryName: 'NVR / DVR Systems', brandSlugs: ['hikvision'] },
  { categorySlug: 'cctv-security', subcategoryName: 'Smart Wi-Fi Cameras', brandSlugs: ['hikvision', 'xiaomi', 'tp-link'] },
  { categorySlug: 'cctv-security', subcategoryName: 'Access Control', brandSlugs: ['hikvision'] },
  { categorySlug: 'storage-devices', subcategoryName: 'NVMe SSDs', brandSlugs: ['samsung', 'western-digital', 'corsair', 'gigabyte'] },
  { categorySlug: 'storage-devices', subcategoryName: 'SATA SSDs', brandSlugs: ['samsung', 'western-digital'] },
  { categorySlug: 'storage-devices', subcategoryName: 'HDDs', brandSlugs: ['western-digital'] },
  { categorySlug: 'storage-devices', subcategoryName: 'External Portable Drives', brandSlugs: ['western-digital', 'samsung'] },
  { categorySlug: 'storage-devices', subcategoryName: 'Memory Cards', brandSlugs: ['samsung', 'western-digital'] },
  { categorySlug: 'audio-accessories', subcategoryName: 'Headsets', brandSlugs: ['havit', 'logitech', 'corsair', 'redragon'] },
  { categorySlug: 'audio-accessories', subcategoryName: 'TWS Earbuds', brandSlugs: ['anker', 'xiaomi', 'samsung'] },
  { categorySlug: 'audio-accessories', subcategoryName: 'Desktop Speakers', brandSlugs: ['logitech', 'havit', 'redragon'] },
  { categorySlug: 'audio-accessories', subcategoryName: 'Studio Microphones', brandSlugs: ['havit', 'logitech', 'redragon'] },
  { categorySlug: 'gaming-accessories', subcategoryName: 'Keyboards', brandSlugs: ['redragon', 'corsair', 'logitech', 'havit'] },
  { categorySlug: 'gaming-accessories', subcategoryName: 'Gaming Controllers', brandSlugs: ['logitech', 'redragon', 'havit'] },
  { categorySlug: 'gaming-accessories', subcategoryName: 'RGB Mousepads', brandSlugs: ['redragon', 'corsair', 'havit'] },
  { categorySlug: 'gaming-accessories', subcategoryName: 'Capture Cards', brandSlugs: ['asus', 'corsair'] },
];


