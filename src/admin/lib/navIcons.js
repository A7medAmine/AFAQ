import {
  ArrowLeftRight, BellRing, Boxes, Brain, Building2, Calendar, CircuitBoard, Clapperboard,
  ClipboardCheck, ClipboardList, Crown, Frame, Gauge, GraduationCap, HeartHandshake, IdCard,
  Images, Inbox, Link2, ListChecks, Mail, Megaphone, Network, QrCode, ScrollText, Send,
  Shield, SlidersHorizontal, Trophy, UserCheck, Vote, Wallet,
} from 'lucide-react'

export const NAV_ICONS = {
  ArrowLeftRight,
  BellRing,
  Boxes,
  Brain,
  Building2,
  Calendar,
  CircuitBoard,
  Clapperboard,
  ClipboardCheck,
  ClipboardList,
  Crown,
  Frame,
  Gauge,
  GraduationCap,
  HeartHandshake,
  IdCard,
  Images,
  Inbox,
  Link2,
  ListChecks,
  Mail,
  Megaphone,
  Network,
  QrCode,
  ScrollText,
  Send,
  Shield,
  SlidersHorizontal,
  Trophy,
  UserCheck,
  Vote,
  Wallet,
}

export function navIconFor(name) {
  return NAV_ICONS[name] || Gauge
}
