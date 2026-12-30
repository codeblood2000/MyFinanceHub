import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  Settings,
  Tags,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
}

export const navItems: NavItem[] = [
  { path: "/", label: "Dashboard", icon: LayoutDashboard },
  { path: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { path: "/reports", label: "Reports", icon: BarChart3 },
  { path: "/accounts", label: "Accounts", icon: Wallet },
  { path: "/categories", label: "Categories & Tags", icon: Tags },
  { path: "/settings", label: "Settings", icon: Settings },
];
