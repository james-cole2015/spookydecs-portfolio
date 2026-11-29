import { Sparkles, Lightbulb, Plug, Package, type LucideIcon } from 'lucide-react';

/** Item class -> lucide icon (Decoration / Light / Accessory), the no-emoji replacement for class glyphs (#747, #748). */
export const CLASS_ICONS: Record<string, LucideIcon> = { Decoration: Sparkles, Light: Lightbulb, Accessory: Plug };

export const classIcon = (cls: unknown): LucideIcon => CLASS_ICONS[String(cls ?? '')] ?? Package;
