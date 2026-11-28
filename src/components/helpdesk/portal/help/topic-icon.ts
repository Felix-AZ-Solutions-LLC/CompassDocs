// The Help Center's topic icons (1.23.0, the front door): a topic (a
// category) stores a lucide icon *name* from TOPIC_ICON_NAMES
// (lib/helpdesk/help-front-shared); this maps it to the icon, falling back
// to BookOpen. Never an emoji (a space's emoji is never used in the portal).
// Server-safe: the home, a category's banner and the settings page share it.

import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Briefcase,
  Bug,
  Calendar,
  ChartColumn,
  Cloud,
  CreditCard,
  Database,
  Download,
  FileText,
  Globe,
  GraduationCap,
  KeyRound,
  Laptop,
  LifeBuoy,
  Lock,
  Mail,
  MessageCircle,
  Monitor,
  Phone,
  Plug,
  Printer,
  Rocket,
  Server,
  Settings,
  Shield,
  Smartphone,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import type { TOPIC_ICON_NAMES } from "@/lib/helpdesk/help-front-shared";

export const TOPIC_ICONS: Record<(typeof TOPIC_ICON_NAMES)[number], LucideIcon> = {
  "book-open": BookOpen,
  rocket: Rocket,
  download: Download,
  "key-round": KeyRound,
  "life-buoy": LifeBuoy,
  wallet: Wallet,
  server: Server,
  globe: Globe,
  mail: Mail,
  shield: Shield,
  settings: Settings,
  users: Users,
  "credit-card": CreditCard,
  laptop: Laptop,
  monitor: Monitor,
  wrench: Wrench,
  bug: Bug,
  "file-text": FileText,
  lock: Lock,
  cloud: Cloud,
  database: Database,
  phone: Phone,
  "message-circle": MessageCircle,
  "graduation-cap": GraduationCap,
  briefcase: Briefcase,
  calendar: Calendar,
  "chart-column": ChartColumn,
  plug: Plug,
  smartphone: Smartphone,
  printer: Printer,
};

export function topicIcon(name: string | null | undefined): LucideIcon {
  return (TOPIC_ICONS as Record<string, LucideIcon>)[name ?? ""] ?? BookOpen;
}
