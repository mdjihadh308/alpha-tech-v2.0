import React, { createContext, useContext, useState, useEffect } from 'react';

type Language = 'en' | 'bn';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const translations: Record<string, Record<Language, string>> = {
  // Common
  'search_placeholder': { en: 'Search for laptops, components, accessories...', bn: 'ল্যাপটপ, কম্পোনেন্ট, এক্সেসরিজ খুঁজুন...' },
  'categories': { en: 'Categories', bn: 'ক্যাটাগরি' },
  'all_categories': { en: 'All Departments', bn: 'সকল বিভাগ' },
  'home': { en: 'Home', bn: 'হোম' },
  'my_orders': { en: 'My Orders', bn: 'আমার অর্ডার' },
  'profile': { en: 'Profile', bn: 'প্রোফাইল' },
  'cart': { en: 'Cart', bn: 'কার্ট' },
  'wishlist': { en: 'Wishlist', bn: 'উইশলিস্ট' },
  'my_wishlist': { en: 'My Wishlist', bn: 'আমার উইশলিস্ট' },
  'checkout': { en: 'Checkout', bn: 'চেকআউট' },
  'buy_now': { en: 'Buy Now', bn: 'কিনুন' },
  'add_to_cart': { en: 'Add to Cart', bn: 'কার্টে যোগ করুন' },
  'add': { en: 'Add', bn: 'যোগ করুন' },
  'view_details': { en: 'View Details', bn: 'বিস্তারিত দেখুন' },
  'browse_all': { en: 'Browse All Products', bn: 'সব পণ্য দেখুন' },
  'search': { en: 'Search', bn: 'খুঁজুন' },
  'all': { en: 'All', bn: 'সব' },
  'popular': { en: 'Popular', bn: 'জনপ্রিয়' },
  'new': { en: 'New', bn: 'নতুন' },
  'featured': { en: 'Featured', bn: 'সেরা' },
  'products_title': { en: 'Products', bn: 'পণ্য' },
  
  // Header / TopBar
  'free_shipping': { en: 'Free Shipping', bn: 'ফ্রি শিপিং' },
  'track_order': { en: 'Track Order', bn: 'ট্র্যাক অর্ডার' },
  'login': { en: 'Sign In', bn: 'সাইন ইন' },
  'logout': { en: 'Logout', bn: 'লগআউট' },
  'store_locator': { en: 'Store Locator', bn: 'স্টোর লোকেশন' },
  'your_account': { en: 'Your Account', bn: 'আপনার অ্যাকাউন্ট' },
  
  // Auth Modal
  'welcome_back': { en: 'Welcome Back', bn: 'স্বাগতম' },
  'create_account': { en: 'Create Account', bn: 'নিবন্ধন করুন' },
  'full_name': { en: 'Full Name', bn: 'পূর্ণ নাম' },
  'phone_number': { en: 'Phone Number', bn: 'ফোন নম্বর' },
  'address': { en: 'Shipping Address', bn: 'ঠিকানা' },
  'password': { en: 'Password', bn: 'পাসওয়ার্ড' },
  'forgot_password': { en: 'Forgot Password?', bn: 'পাসওয়ার্ড ভুলে গেছেন?' },
  'or': { en: 'OR', bn: 'অথবা' },
  'sign_up': { en: 'Sign Up', bn: 'নিবন্ধন করুন' },
  'log_in': { en: 'Log In', bn: 'লগইন করুন' },
  'google_login': { en: 'Continue with Google', bn: 'গুগল দিয়ে লগইন করুন' },
  'phone_error': { en: 'Invalid Bangladeshi phone number (01XXXXXXXXX)', bn: 'সঠিক বাংলাদেশি ফোন নম্বর দিন (01XXXXXXXXX)' },
  
  // Footer
  'quick_links': { en: 'Quick Links', bn: 'দ্রুত লিঙ্ক' },
  'support_center': { en: 'Support Center', bn: 'সহায়তা কেন্দ্র' },
  'contact_direct': { en: 'Contact Direct', bn: 'যোগাযোগ' },
  'newsletter_title': { en: 'Elite Newsletter', bn: 'সবার আগে অফার পেতে' },
  'subscribe': { en: 'Subscribe', bn: 'সাবস্ক্রাইব' },
  'email_address': { en: 'Email address', bn: 'ইমেইল ঠিকানা' },
  'built_for_elite': { en: 'Built for the Elite Lifestyle.', bn: 'এলিট লাইফস্টাইলের জন্য তৈরি।' },
  'footer_description_default': { 
    en: 'Your premier tech hub in Dhaka for authentic electronics, computer hardware components, and certified chip-level repair solutions.',
    bn: 'ঢাকায় আসল কম্পিউটার হার্ডওয়্যার, গেমিং সামগ্রী এবং চিপ-লেভেল মাদারবোর্ড ও আইসি মেরামতের বিশ্বস্ত প্রতিষ্ঠান।'
  },
  'about_story': { en: 'About Our Story', bn: 'আমাদের গল্প' },
  'contact_support': { en: 'Contact Support', bn: 'সহায়তা করুন' },
  'weekly_deals': { en: 'Weekly Special Deals', bn: 'সাপ্তাহিক স্পেশাল অফার' },
  'customer_account': { en: 'Customer Account', bn: 'কাস্টমার অ্যাকাউন্ট' },
  'shipping_info': { en: 'Shipping Information', bn: 'শিপিং তথ্য' },
  'privacy_cookies': { en: 'Privacy & Cookies', bn: 'প্রাইভেসি ও কুকিজ' },
  'terms_service': { en: 'Terms of Service', bn: 'সার্ভিস শর্তাবলী' },
  'help_faqs': { en: 'Help & Support FAQs', bn: 'সাহায্য ও সাপোর্ট' },
  'return_policy': { en: 'Easy Return Policy', bn: 'রিটার্ন পলিসি' },

  // Navigation
  'all_departments': { en: 'All Departments', bn: 'সব বিভাগ' },
  'back_to_home': { en: 'Back to Home', bn: 'হোমে ফিরে যান' },
  'browse_categories': { en: 'Browse Categories', bn: 'ক্যাটাগরি দেখুন' },
  'daily_deals': { en: 'Daily Deals', bn: 'আজকের অফার' },
  'new_arrivals': { en: 'New Arrivals', bn: 'নতুন পণ্য' },
  'flash_sale': { en: 'Flash Sale', bn: 'ফ্ল্যাশ সেল' },
  'popular_brands': { en: 'Popular Brands', bn: 'জনপ্রিয় ব্র্যান্ড' },
  'sustainability': { en: 'Warranty & Policy', bn: 'ওয়ারেন্টি পলিসি' },
  'recipes': { en: 'Hardware Lab', bn: 'হার্ডওয়্যার ল্যাব' },
  'view_all': { en: 'View All', bn: 'সব দেখুন' },
  'items': { en: 'Items', bn: 'টি পণ্য' },
  'items_in_cart': { en: 'Items in cart', bn: 'টি পণ্য কার্টে আছে' },
  'browse_all_products': { en: 'Browse All Products', bn: 'সব পণ্য দেখুন' },
  'no_products_found': { en: 'No products found', bn: 'কোনো পণ্য পাওয়া যায়নি' },
  'search_criteria_empty': { en: "We couldn't find any tech products matching your search criteria. Try a different brand or category.", bn: 'আপনার খোঁজা অনুযায়ী কোনো প্রযুক্তি পণ্য পাওয়া যায়নি। অন্য নাম বা ক্যাটাগরি দিয়ে চেষ্টা করুন।' },
  
  // Profile / Orders Page
  'access_restricted': { en: 'Access Restricted', bn: 'প্রবেশাধিকার সংরক্ষিত' },
  'login_required_profile': { en: 'Please login to manage your profile and view orders.', bn: 'আপনার প্রোফাইল পরিচালনা করতে এবং অর্ডার দেখতে লগইন করুন।' },
  'loading_profile': { en: 'Loading Profile...', bn: 'প্রোফাইল লোড হচ্ছে...' },
  'last_active': { en: 'Last Active:', bn: 'সর্বশেষ সক্রিয়:' },
  'account': { en: 'Account', bn: 'অ্যাকাউন্ট' },
  'minimal_profile': { en: 'Minimal Profile', bn: 'সংক্ষিপ্ত প্রোফাইল' },
  'essential_details': { en: 'We only store your essential delivery details', bn: 'আমরা শুধুমাত্র আপনার প্রয়োজনীয় ডেলিভারি তথ্য সংরক্ষণ করি' },
  'edit_profile': { en: 'Edit Profile', bn: 'প্রোফাইল এডিট' },
  'cancel': { en: 'Cancel', bn: 'বাতিল' },
  'save_changes': { en: 'Save Changes', bn: 'পরিবর্তন সংরক্ষণ করুন' },
  'account_safety_policy': { en: 'Account Safety Policy', bn: 'অ্যাকাউন্ট নিরাপত্তা নীতিমালা' },
  'safety_policy_desc': { en: 'To maintain data privacy and security, accounts inactive for more than 3 months are automatically scheduled for deletion. Please sign in regularly to keep your account active.', bn: 'তথ্য সুরক্ষা এবং নিরাপত্তার স্বার্থে, ৩ মাসের বেশি নিষ্ক্রিয় অ্যাকাউন্টগুলো স্বয়ংক্রিয়ভাবে মুছে ফেলা হয়। আপনার অ্যাকাউন্ট সক্রিয় রাখতে নিয়মিত লগইন করুন।' },
  'change_password': { en: 'Change Password', bn: 'পাসওয়ার্ড পরিবর্তন' },
  'email_sent': { en: 'Email Sent', bn: 'ইমেইল পাঠানো হয়েছে' },
  'order_history': { en: 'Order History', bn: 'অর্ডারের ইতিহাস' },
  'track_purchases': { en: 'Track your recent purchases', bn: 'আপনার সাম্প্রতিক কেনাকাটা ট্র্যাক করুন' },
  'total_orders': { en: 'Total Orders', bn: 'মোট অর্ডার' },
  'no_orders_yet': { en: 'No orders yet', bn: 'এখনো কোনো অর্ডার নেই' },
  'no_orders_desc': { en: "Your past orders will appear here once you've made a purchase.", bn: 'আপনার কেনাকাটা সম্পূর্ণ হলে এখানে অর্ডার হিস্ট্রি দেখতে পাবেন।' },
  'placed_on': { en: 'Placed on', bn: 'অর্ডার করার সময়' },
  'total_amount': { en: 'Total Amount', bn: 'মোট টাকা' },
  'account_info': { en: 'Account Info', bn: 'অ্যাকাউন্ট তথ্য' },
  'created': { en: 'Created:', bn: 'তৈরি হয়েছে:' },
  'source': { en: 'Source:', bn: 'মাধ্যম:' },
  
  // CartDrawer
  'shopping_cart': { en: 'Shopping Cart', bn: 'শপিং কার্ট' },
  'cart_empty': { en: 'Your cart is empty', bn: 'আপনার কার্ট খালি' },
  'cart_empty_desc': { en: "Looks like you haven't added any tech products or accessories to your cart yet.", bn: 'মনে হচ্ছে আপনি এখন পর্যন্ত কোনো টেক পণ্য বা গ্যাজেট কার্টে যোগ করেননি।' },
  'start_shopping': { en: 'Start Shopping', bn: 'কেনাকাটা শুরু করুন' },
  'subtotal': { en: 'Subtotal', bn: 'সাবটোটাল' },
  'shipping': { en: 'Shipping', bn: 'শিপিং' },
  'free': { en: 'FREE', bn: 'ফ্রি' },
  'proceed_checkout': { en: 'Proceed to Checkout', bn: 'চেকআউট করুন' },
  
  // Checkout
  'customer_info': { en: 'Customer Information', bn: 'গ্রাহকের তথ্য' },
  'first_name': { en: 'First Name', bn: 'প্রথম নাম' },
  'last_name': { en: 'Last Name', bn: 'শেষ নাম' },
  'shipping_address': { en: 'Shipping Address', bn: 'শিপিং ঠিকানা' },
  'street_address': { en: 'Street Address', bn: 'রাস্তার ঠিকানা' },
  'city': { en: 'City', bn: 'শহর' },
  'postal_code': { en: 'Postal Code', bn: 'পোস্টাল কোড' },
  'delivery_area': { en: 'Delivery Area', bn: 'ডেলিভারি এলাকা' },
  'select_area': { en: 'Select an area', bn: 'এলাকা নির্বাচন করুন' },
  'estimated_delivery': { en: 'Estimated delivery', bn: 'আনুমানিক ডেলিভারি' },
  'payment_method': { en: 'Payment Method', bn: 'পেমেন্ট পদ্ধতি' },
  'order_summary': { en: 'Order Summary', bn: 'অর্ডারের সারসংক্ষেপ' },
  'place_order': { en: 'Place Order', bn: 'অর্ডার করুন' },
  'secure_checkout': { en: 'Secure Checkout Guaranteed', bn: 'নিরাপদ চেকআউট গ্যারান্টিযুক্ত' },
  'back_to_shopping': { en: 'Back to Shopping', bn: 'কেনাকাটায় ফিরে যান' },
  'cod': { en: 'Cash on Delivery', bn: 'ক্যাশ অন ডেলিভারি' },
  'payment_instr': { en: 'Please send the total order amount to our personal {method} number below.', bn: 'অনুগ্রহ করে নিচের আমাদের ব্যক্তিগত {method} নম্বরে মোট টাকা পাঠিয়ে দিন।' },
  'transaction_id': { en: 'Transaction ID', bn: 'ট্রানজ্যাকশন আইডি' },
  'copy': { en: 'Copy', bn: 'কপি' },
  
  // OrderConfirmation
  'order_confirmed': { en: 'Order Confirmed!', bn: 'অর্ডার নিশ্চিত করা হয়েছে!' },
  'order_success_desc': { en: 'Your order #{id} has been placed successfully and is being prepared for shipment.', bn: 'আপনার অর্ডার #{id} সফলভাবে সম্পন্ন হয়েছে এবং শিপমেন্টের জন্য প্রস্তুত করা হচ্ছে।' },
  'track_order_confirmed': { en: 'Track My Order', bn: 'অর্ডার ট্র্যাক করুন' },
  'continue_shopping': { en: 'Continue Shopping', bn: 'কেনাকাটা চালিয়ে যান' },
  'processing': { en: 'Processing', bn: 'প্রসেসিং হচ্ছে' },
  'delivered': { en: 'Delivered', bn: 'ডেলিভার করা হয়েছে' },
  'core_overview': { en: 'Core Overview', bn: 'মূল সারসংক্ষেপ' },
  'catalog': { en: 'Catalog', bn: 'ক্যাটালগ' },
  'offers_coupons': { en: 'Offers & Coupons', bn: 'অফার ও কুপন' },
  'orders_users': { en: 'Orders & Users', bn: 'অর্ডার ও ব্যবহারকারী' },
  'delivery_management': { en: 'Shipping / Delivery Areas', bn: 'শিপিং ও ডেলিভারি এলাকা' },
  'store_settings': { en: 'Store Settings', bn: 'স্টোর সেটিংস' },
  'whatsapp_tunnel': { en: 'WhatsApp Tunnel', bn: 'হোয়াটসঅ্যাপ টানেল' },
  'hero_slider': { en: 'Hero Slider', bn: 'হিরো স্লাইডার' },
  'dashboard_overview': { en: 'Dashboard Overview', bn: 'ড্যাশবোর্ড ওভারভিউ' },
  'manage_orders': { en: 'Manage Orders', bn: 'অর্ডার ম্যানেজ করুন' },
  'total_revenue': { en: 'Total Revenue', bn: 'মোট আয়' },
  'live_inventory': { en: 'Live Inventory', bn: 'লাইভ ইনভেন্টরি' },
  'active_users': { en: 'Active Users', bn: 'সক্রিয় ব্যবহারকারী' },
  'sales_performance': { en: 'Sales Performance', bn: 'বিক্রয় কর্মক্ষমতা' },
  'sales_trend': { en: 'Sales Trend', bn: 'বিক্রয় ট্রেন্ড' },
  'stock_alerts': { en: 'Stock Alerts', bn: 'স্টক অ্যালার্ট' },
  'full_inventory_control': { en: 'Full Inventory Control', bn: 'সম্পূর্ণ ইনভেন্টরি কন্ট্রোল' },
  'recent_transactions': { en: 'Recent Transactions', bn: 'সাম্প্রতিক লেনদেন' },
  'delivery_optimized': { en: 'Delivery Optimized', bn: 'ডেলিভারি অপ্টিমাইজড' },
  'operations_map': { en: 'Operations Map', bn: 'অপারেশন ম্যাপ' },
  'critical': { en: 'Critical', bn: 'সতর্কতা' },
  'left': { en: 'left', bn: 'বাকি' },
  'restock': { en: 'Restock', bn: 'স্টক বাড়ান' },
  'management': { en: 'Management', bn: 'ম্যানেজমেন্ট' },
  'configure_system': { en: 'Configure and deploy system assets', bn: 'সিস্টেম অ্যাসেট কনফিগার এবং ডিপ্লয় করুন' },
  'new_entry': { en: 'New Entry', bn: 'নতুন এন্ট্রি' },
  'no_asset': { en: 'NO ASSET', bn: 'কোনো অ্যাসেট নেই' },
  'priority_index': { en: 'Priority Index', bn: 'অগ্রাধিকার সূচক' },
  'deactivate': { en: 'Deactivate', bn: 'নিষ্ক্রিয় করুন' },
  'activate': { en: 'Activate', bn: 'সক্রিয় করুন' },
  'modify': { en: 'Modify', bn: 'পরিবর্তন করুন' },
  'initialize': { en: 'Initialize', bn: 'নতুন' },
  'update_db_params': { en: 'Update database parameters', bn: 'ডেটাবেস প্যারামিটার আপডেট করুন' },
  'commit_changes': { en: 'Commit Changes', bn: 'পরিবর্তনগুলো সেভ করুন' },
  'category_architecture': { en: 'Category Architecture', bn: 'বিভাগ কাঠামো' },
  'structure_departments': { en: 'Structure your store departments', bn: 'আপনার স্টোরের বিভাগগুলো সাজান' },
  'add_category': { en: 'Add Category', bn: 'বিভাগ যোগ করুন' },
  'registered_items': { en: 'Registered Items', bn: 'নিবন্ধিত পণ্য' },
  'product_management': { en: 'Product Management', bn: 'পণ্য ম্যানেজমেন্ট' },
  'sku_intelligence': { en: 'Global SKU Intelligence & Catalog Control', bn: 'গ্লোবাল পণ্য ইন্টেলিজেন্স ও ক্যাটালগ কন্ট্রোল' },
  'deploy_new_sku': { en: 'Deploy New SKU', bn: 'নতুন পণ্য যোগ করুন' },
  'search_sku': { en: 'Search SKU, Brand or Name...', bn: 'SKU, ব্র্যান্ড বা নাম দিয়ে খুঁজুন...' },
  'system_state': { en: 'System State', bn: 'সিস্টেম স্টেট' },
  'operational': { en: 'Operational', bn: 'সক্রিয়' },
  'offline': { en: 'Offline', bn: 'নিষ্ক্রিয়' },
  'critical_inventory': { en: 'Critical Inventory', bn: 'স্টক শেষ' },
  'skus_selected': { en: 'SKUs Selected', bn: 'টি পণ্য নির্বাচিত' },
  'batch_operations': { en: 'Synchronized Batch Operations', bn: 'সিঙ্ক্রোনাইজড ব্যাচ অপারেশন' },
  'update_status': { en: 'Update Status', bn: 'স্ট্যাটাস আপডেট করুন' },
  'delete_selected': { en: 'Delete Selected', bn: 'নির্বাচিতগুলো মুছুন' },
  'asset_details': { en: 'Asset Details', bn: 'পণ্যের বিবরণ' },
  'valuation': { en: 'Valuation', bn: 'মূল্য' },
  'engagement': { en: 'Engagement', bn: 'এনগেজমেন্ট' },
  'modify_sku': { en: 'Modify SKU', bn: 'পণ্য পরিবর্তন করুন' },
  'new_product_deployment': { en: 'New Product Deployment', bn: 'নতুন পণ্য যোগ করুন' },
  'environment_production': { en: 'Environment: Production Database', bn: 'এনভায়রনমেন্ট: প্রোডাকশন ডেটাবেস' },
  'formal_designation_en': { en: 'Formal Designation (English)', bn: 'আনুষ্ঠানিক নাম (ইংরেজি)' },
  'formal_designation_bn': { en: 'Formal Designation (Bengali)', bn: 'আনুষ্ঠানিক নাম (বাংলা)' },
  'description_en': { en: 'Product Description (English)', bn: 'পণ্যের বিবরণ (ইংরেজি)' },
  'description_bn': { en: 'Product Description (Bengali)', bn: 'পণ্যের বিবরণ (বাংলা)' },
  'pricing_inventory_logic': { en: 'Pricing & Inventory Logic', bn: 'মূল্য এবং ইনভেন্টরি লজিক' },
  'customer_price': { en: 'Customer Price (৳)', bn: 'বিক্রয় মূল্য (৳)' },
  'strike_price': { en: 'Strike Price (৳)', bn: 'বই মূল্য (৳)' },
  'discount_percent': { en: 'Discount %', bn: 'ছাড় %' },
  'measurement_unit': { en: 'Measurement Unit', bn: 'পরিমাপের একক' },
  'measurement_units': { en: 'Measurement Units', bn: 'পরিমাপের একক সমূহ' },
  'add_unit': { en: 'Add Unit', bn: 'একক যোগ করুন' },
  'unit_name': { en: 'Unit Name', bn: 'এককের নাম' },
  'unit': { en: 'Unit', bn: 'একক' },
  'volume_pack_size': { en: 'Volume / Pack Size', bn: 'পরিমাণ / প্যাক সাইজ' },
  'inventory_level': { en: 'Inventory Level', bn: 'ইনভেন্টরি লেভেল' },
  'metadata_tags': { en: 'Metadata Tags (Comma separated)', bn: 'মেটাডেটা ট্যাগ (কমা দিয়ে আলাদা করুন)' },
  'primary_asset': { en: 'Primary Asset (Image URL)', bn: 'প্রাথমিক অ্যাসেট (ছবি ইউআরএল)' },
  'marketing_flags': { en: 'Marketing Flags', bn: 'মার্কেটিং ফ্ল্যাগ' },
  'featured_placement': { en: 'Featured Placement', bn: 'ফিচারড প্লেসমেন্ট' },
  'algorithm_best_seller': { en: 'Algorithm Best Seller', bn: 'বেস্ট সেলার' },
  'flash_sale_node': { en: 'Flash Sale Node', bn: 'ফ্ল্যাশ সেল নোড' },
  'market_trending': { en: 'Market Trending', bn: 'মার্কেট ট্রেন্ডিং' },
  'gallery_assets': { en: 'Gallery Assets (One per line)', bn: 'গ্যালারি অ্যাসেট (প্রতি লাইনে একটি)' },
  'update_global_sku': { en: 'Update Global SKU', bn: 'গ্লোবাল SKU আপডেট করুন' },
  'deploy_to_production': { en: 'Deploy To Production', bn: 'প্রোডাকশনে ডিপ্লয় করুন' },
  'terminate_process': { en: 'Terminate Process', bn: 'প্রসেস শেষ করুন' },
  'order_fulfillment': { en: 'Order Fulfillment', bn: 'অর্ডার ফুলফিলমেন্ট' },
  'realtime_logistics': { en: 'Real-time Logistics & Processing control', bn: 'রিয়েল-টাইম লজিস্টিক ও প্রসেসিং কন্ট্রোল' },
  'order_hash': { en: 'Order Hash', bn: 'অর্ডার আইডি' },
  'client_profile': { en: 'Client Profile', bn: 'ক্লায়েন্ট প্রোফাইল' },
  'revenue_flow': { en: 'Revenue Flow', bn: 'আয়' },
  'fulfillment_stage': { en: 'Fulfillment stage', bn: 'ধাপ' },
  'user_directory': { en: 'User Directory', bn: 'ইউজার ডিরেক্টরি' },
  'commercial_intelligence': { en: 'Identity Management & Commercial Intelligence', bn: 'পরিচয় ম্যানেজমেন্ট ও বাণিজ্যিক ইন্টেলিজেন্স' },
  'global_citizens': { en: 'Global Citizens', bn: 'জন গ্রাহক' },
  'lifetime_ops': { en: 'Lifetime Ops', bn: 'মোট অর্ডার' },
  'gross_yield': { en: 'Gross Yield', bn: 'মোট খরচ' },
  'commercial_record_archives': { en: 'Commercial Record Archives', bn: 'বাণিজ্যিক রেকর্ড আর্কাইভস' },
  'system_intelligence': { en: 'System Intelligence', bn: 'সিস্টেম ইন্টেলিজেন্স' },
  'incentive_engine': { en: 'Incentive Engine', bn: 'ইনসেন্টিভ ইঞ্জিন' },
  'new_campaign': { en: 'New Campaign', bn: 'নতুন ক্যাম্পেইন' },
  'system_normal': { en: 'Welcome back, Admin. System operation is normal.', bn: 'স্বাগতম, অ্যাডমিন। সিস্টেম স্বাভাবিকভাবে কাজ করছে।' },
  'mon': { en: 'Mon', bn: 'সোম' },
  'tue': { en: 'Tue', bn: 'মঙ্গল' },
  'wed': { en: 'Wed', bn: 'বুধ' },
  'thu': { en: 'Thu', bn: 'বৃহস্পতি' },
  'fri': { en: 'Fri', bn: 'শুক্র' },
  'sat': { en: 'Sat', bn: 'শনি' },
  'sun': { en: 'Sun', bn: 'রবি' },
  'confirm_delete': { en: 'Are you sure you want to permanently delete this item?', bn: 'আপনি কি নিশ্চিত যে আপনি এই আইটেমটি স্থায়ীভাবে মুছে ফেলতে চান?' },
  'system_synchronized': { en: 'Global environment parameters successfully deployed.', bn: 'গ্লোবাল এনভায়রনমেন্ট প্যারামিটার সফলভাবে আপডেট করা হয়েছে।' },
  'whatsapp_sync_success': { en: 'Communication protocol synchronized successfully.', bn: 'কমিউনিকেশন প্রোটোকল সফলভাবে সিঙ্ক্রোনাইজ করা হয়েছে।' },
  'brand_sync_success': { en: 'Brand identity successfully deployed.', bn: 'ব্র্যান্ড আইডেন্টিটি সফলভাবে আপডেট করা হয়েছে।' },
  'awaiting_assets': { en: 'Awaiting Asset', bn: 'অ্যাসেটের জন্য অপেক্ষায়' },
  'visual_assets_offline': { en: 'Visual Assets Offline', bn: 'ভিজ্যুয়াল অ্যাসেট অফলাইন' },
  'generic_promotion': { en: 'Generic Promotion', bn: 'সাধারণ প্রোমোশন' },
  'benefit': { en: 'Benefit', bn: 'সুবিধা' },
  'requirement': { en: 'Requirement', bn: 'শর্ত' },
  'off': { en: 'OFF', bn: 'ছাড়' },
  'transit_fee': { en: 'Transit Fee', bn: 'ডেলিভারি চার্জ' },
  'latency': { en: 'Latency', bn: 'সময়' },
  
  // Filters
  'filters': { en: 'Filters', bn: 'ফিল্টার' },
  'reset_all': { en: 'Reset All', bn: 'সব রিসেট করুন' },
  'department': { en: 'Department', bn: 'বিভাগ' },
  'brand': { en: 'Brand', bn: 'ব্র্যান্ড' },
  'price_range': { en: 'Price Range', bn: 'মূল্যের পরিসীমা' },
  'min': { en: 'Min', bn: 'সর্বনিম্ন' },
  'max': { en: 'Max', bn: 'সর্বোচ্চ' },
  'dietary': { en: 'Features & Specs', bn: 'ফিচার্স ও স্পেক্স' },
  'priority_shipping': { en: 'Priority Courier', bn: 'অগ্রাধিকার কুরিয়ার' },
  'fastest_delivery': { en: 'Express Delivery in Dhaka', bn: 'ঢাকায় দ্রুততম ডেলিভারি' },
  'delivery_promise': { en: 'Same-day dispatch in Dhaka and nationwide courier delivery with warranty.', bn: 'ঢাকা সিটিতে সেম-ডে ডেলিভারি এবং সমগ্র বাংলাদেশে নিরাপদ কুরিয়ার সুবিধা।' },
  'learn_more': { en: 'Learn More', bn: 'আরও জানুন' },

  // Additional UI & Admin keys
  'admin_panel': { en: 'Admin', bn: 'অ্যাডমিন' },
  'login_required': { en: 'Please sign in to proceed with checkout.', bn: 'চেকআউট করতে অনুগ্রহ করে সাইন ইন করুন।' },
  'dashboard': { en: 'Dashboard', bn: 'ড্যাশবোর্ড' },
  'analytics': { en: 'Analytics', bn: 'অ্যানালিটিক্স' },
  'products': { en: 'Products', bn: 'পণ্যসমূহ' },
  'orders': { en: 'Orders', bn: 'অর্ডারসমূহ' },
  'customers': { en: 'Customers', bn: 'গ্রাহক' },
  'settings': { en: 'Settings', bn: 'সেটিংস' },
  'branding': { en: 'Branding', bn: 'ব্র্যান্ডিং' },
  'inventory': { en: 'Inventory', bn: 'ইনভেন্টরি' },
  'status': { en: 'Status', bn: 'অবস্থা' },
  'actions': { en: 'Actions', bn: 'কার্যক্রম' },
  'logistics_network': { en: 'Logistics Network', bn: 'লজিস্টিক নেটওয়ার্ক' },
  'system_environment': { en: 'System Environment', bn: 'সিস্টেম এনভায়রনমেন্ট' },
  'visual_identity': { en: 'Visual Identity', bn: 'ভিজ্যুয়াল আইডেন্টিটি' },
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('site_language');
    return (saved as Language) || 'en';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('site_language', lang);
    document.documentElement.lang = lang;
  };

  const t = (key: string): string => {
    if (!translations[key]) return key;
    return translations[key][language] || key;
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
