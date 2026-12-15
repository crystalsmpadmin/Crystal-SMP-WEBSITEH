import type { ReactNode } from "react";
import type { ItemView } from "../services/profile-shop.ts";

/** A badge pill (bought or earned). The colour and symbol come from the database / the achievements list and are only ever shown as text. */
export function BadgePill({ icon, color, name, locked, title }: { icon: string; color: string; name: string; locked?: boolean; title?: string }) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#a1a1aa";
  return <span className={`pe-badge${locked ? " pe-locked" : ""}`} style={{ ["--bc" as string]: safe }} title={title ?? name}><span className="pe-ico" aria-hidden="true">{icon}</span>{name}</span>;
}

export const ShopBadge = ({ item }: { item: Pick<ItemView, "icon" | "color" | "name" | "description"> }) => <BadgePill icon={item.icon ?? "★"} color={item.color ?? "#a1a1aa"} name={item.name} title={item.description || item.name} />;

const NAME_OK = /^[a-z]+$/;
/** The display name, with the equipped name effect (if any). */
export function FxName({ text, effect, className = "" }: { text: string; effect: string | null; className?: string }) {
  return <span className={`${effect && NAME_OK.test(effect) ? `pe-name-${effect} ` : ""}${className}`}>{text}</span>;
}

/** The animated layer over a banner. The parent must be position: relative. */
export function BannerFx({ effect }: { effect: string | null }) {
  if (!effect || !NAME_OK.test(effect)) return null;
  return <div className={`pe-fx pe-banner-${effect}`} aria-hidden="true" />;
}

/** The ring around an avatar. */
export function FrameWrap({ effect, children }: { effect: string | null; children: ReactNode }) {
  if (!effect || !NAME_OK.test(effect)) return <>{children}</>;
  return <span className={`pe-frame pe-frame-${effect}`}>{children}</span>;
}
