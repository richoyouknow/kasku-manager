"use client";

import {
  Banknote,
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Ellipsis,
  Film,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Plane,
  PlusCircle,
  Receipt,
  Scale,
  Shield,
  ShoppingBag,
  Smartphone,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  car: Car,
  "shopping-bag": ShoppingBag,
  receipt: Receipt,
  smartphone: Smartphone,
  "heart-pulse": HeartPulse,
  film: Film,
  "graduation-cap": GraduationCap,
  "hand-heart": HandHeart,
  landmark: Landmark,
  scale: Scale,
  ellipsis: Ellipsis,
  briefcase: Briefcase,
  gift: Gift,
  laptop: Laptop,
  "trending-up": TrendingUp,
  tag: Tag,
  "plus-circle": PlusCircle,
  wallet: Wallet,
  home: Home,
  coffee: Coffee,
  wrench: Wrench,
  plane: Plane,
  shield: Shield,
};

export const CATEGORY_ICON_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "utensils", label: "Makan" },
  { key: "coffee", label: "Kopi" },
  { key: "car", label: "Transport" },
  { key: "shopping-bag", label: "Belanja" },
  { key: "receipt", label: "Tagihan" },
  { key: "smartphone", label: "Pulsa" },
  { key: "home", label: "Rumah" },
  { key: "heart-pulse", label: "Kesehatan" },
  { key: "film", label: "Hiburan" },
  { key: "graduation-cap", label: "Pendidikan" },
  { key: "hand-heart", label: "Donasi" },
  { key: "landmark", label: "Bank / Admin" },
  { key: "briefcase", label: "Gaji" },
  { key: "gift", label: "Bonus" },
  { key: "laptop", label: "Usaha" },
  { key: "trending-up", label: "Investasi" },
  { key: "tag", label: "Promo" },
  { key: "plane", label: "Perjalanan" },
  { key: "wrench", label: "Perbaikan" },
  { key: "shield", label: "Asuransi" },
  { key: "scale", label: "Penyesuaian" },
  { key: "wallet", label: "Dompet" },
  { key: "plus-circle", label: "Pemasukan" },
  { key: "ellipsis", label: "Lainnya" },
];

export const CATEGORY_COLOR_SWATCHES = [
  "#0F5C44",
  "#1B6B4F",
  "#1E6B7B",
  "#1D5B8C",
  "#2E5A88",
  "#5B4B8A",
  "#7A4E9D",
  "#A63A50",
  "#B83B2E",
  "#9A6312",
  "#4E5A56",
  "#374151",
];

export function CategoryIcon({
  name,
  className = "h-4 w-4",
}: {
  name?: string | null;
  className?: string;
}) {
  const Icon = (name && CATEGORY_ICON_MAP[name]) || Wallet;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}

export function WalletTypeIcon({
  type,
  className = "h-4 w-4",
}: {
  type: string;
  className?: string;
}) {
  if (type === "cash") {
    return <Banknote className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (type === "bank") {
    return <Landmark className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (type === "ewallet") {
    return <Smartphone className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
  return <CreditCard className={className} strokeWidth={1.75} aria-hidden="true" />;
}
