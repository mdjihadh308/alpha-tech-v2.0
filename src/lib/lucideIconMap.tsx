import {
  Award,
  BadgeCheck,
  Cable,
  Camera,
  Cpu,
  CreditCard,
  Gamepad2,
  HardDrive,
  Headphones,
  Headset,
  Home,
  Keyboard,
  Laptop,
  Layers,
  Link2,
  Monitor,
  MonitorSmartphone,
  Package,
  Router,
  ShieldCheck,
  Smartphone,
  Store,
  Tag,
  Truck,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';

export const NAV_ICON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'None (No Icon)' },
  { value: 'monitor', label: 'Monitor / Computer' },
  { value: 'laptop', label: 'Laptop' },
  { value: 'cpu', label: 'CPU / Electronics' },
  { value: 'smartphone', label: 'Mobile / Phone' },
  { value: 'cable', label: 'Cables / Mobile Accessories' },
  { value: 'wifi', label: 'Wi-Fi / Networking' },
  { value: 'router', label: 'Router' },
  { value: 'camera', label: 'Camera / CCTV' },
  { value: 'hard-drive', label: 'Storage / SSD' },
  { value: 'headphones', label: 'Headphones / Audio' },
  { value: 'gamepad', label: 'Gaming' },
  { value: 'keyboard', label: 'Peripherals / Keyboard' },
  { value: 'package', label: 'Accessories / Package' },
  { value: 'layers', label: 'Hardware Layers' },
  { value: 'tag', label: 'Tag / Deals' },
  { value: 'home', label: 'Home' },
  { value: 'storefront', label: 'Shop / Store' },
  { value: 'bolt', label: 'Flash / Bolt' },
];

interface DynamicLucideIconProps {
  name?: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export function DynamicLucideIcon({
  name,
  size = 20,
  strokeWidth = 2,
  className = '',
}: DynamicLucideIconProps) {
  const normalized = (name || '').trim().toLowerCase();
  if (!normalized || normalized === 'none') {
    return null;
  }

  switch (normalized) {
    case 'monitor':
    case 'computer':
    case 'desktop':
      return <Monitor size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'laptop':
      return <Laptop size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'devices':
    case 'laptop_chromebook':
    case 'phonelink_setup':
      return <MonitorSmartphone size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'smartphone':
    case 'mobile':
    case 'phone':
      return <Smartphone size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'cable':
    case 'usb':
      return <Cable size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'wifi':
    case 'networking':
      return <Wifi size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'router':
      return <Router size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'camera':
    case 'cctv':
      return <Camera size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'hard-drive':
    case 'storage':
    case 'ssd':
      return <HardDrive size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'headphones':
    case 'audio':
      return <Headphones size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'gamepad':
    case 'gamepad-2':
    case 'gaming':
      return <Gamepad2 size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'keyboard':
    case 'peripherals':
      return <Keyboard size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'package':
    case 'accessories':
      return <Package size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'tag':
      return <Tag size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'verified':
    case 'verified_user':
      return <BadgeCheck size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'local_shipping':
    case 'shipping':
    case 'truck':
      return <Truck size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'support_agent':
    case 'headset':
      return <Headset size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'security':
    case 'shield':
      return <ShieldCheck size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'engineering':
    case 'build':
    case 'wrench':
    case 'handyman':
    case 'hardware':
    case 'electrical_services':
      return <Wrench size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'developer_board':
    case 'memory':
    case 'cpu':
    case 'electronics':
      return <Cpu size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'payments':
    case 'credit_card':
      return <CreditCard size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'bolt':
    case 'flash_on':
    case 'speed':
      return <Zap size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'workspace_premium':
    case 'award':
      return <Award size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'home':
      return <Home size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    case 'storefront':
    case 'store':
      return <Store size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
    default:
      return <Link2 size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
  }
}
