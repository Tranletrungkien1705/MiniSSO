import React from 'react'
import {
  Truck, Car, Gauge, Wrench, Smartphone, Warehouse, Stamp, Tags, ScanLine, ReceiptText,
  Landmark, ScrollText, Headset, HeartHandshake, Waypoints, Fingerprint, Globe2, Compass,
  Calculator, Store, Umbrella, HandCoins, CarFront, CalendarDays, Cog, BadgeCheck, WalletCards,
  Tag, Scale, PenTool, Bell, Megaphone, Users, MapPin, ClipboardList, KeyRound, Navigation,
  LifeBuoy, Terminal, Layers3, BotMessageSquare
} from 'lucide-react'

// Symbols describe the job, not a host or a permission. Unknown DB entries stay neutral.
const MARKS = new Map(Object.entries({
  dropshipopsvn: Truck, minidms: Car, minihtc: Gauge, miniservice: Wrench, minimobile: Smartphone,
  miniwms: Warehouse, ministamp: Stamp, minipim: Tags, minitrace: ScanLine, qinvoicelite: ReceiptText,
  minitvan: Landmark, minicontract: ScrollText, minicskh: Headset, miniloyalty: HeartHandshake,
  minigate: Waypoints, minisso: Fingerprint, macroflowatlas: Globe2, personalopshub: Compass,
  miniaccounting: Calculator, minishowroom: Store, miniinsurance: Umbrella, minisales: HandCoins,
  minivehicle: CarFront, minibooking: CalendarDays, miniparts: Cog, miniorigin: BadgeCheck,
  minipay: WalletCards, minipricing: Tag, minireconcile: Scale, minisign: PenTool, mininotify: Bell,
  minipromo: Megaphone, minihr: Users, minigeo: MapPin, miniform: ClipboardList, minirbac: KeyRound,
  miniveloca: Navigation, minihcc: LifeBuoy, minidevhub: Terminal, minicopilothub: BotMessageSquare
}))

export function PortalAppGlyph({ slug, fallback = Layers3, size = 31 }) {
  const Glyph = MARKS.get(String(slug ?? '').trim().toLowerCase()) || fallback
  return <span className="vp-card-ico" aria-hidden="true"><Glyph size={size} strokeWidth={1.65} /></span>
}