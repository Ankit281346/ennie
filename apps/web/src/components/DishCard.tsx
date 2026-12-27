"use client";

import { Clock, Flame, ShieldCheck, Star, Plus, Check } from "lucide-react";
import type { DishCard as DishCardType } from "@/lib/genie-agent";

const CUISINE_PALETTES: Record<string, { bg: string; bowl: string; accent: string; garnish: string }> = {
  "South Indian": { bg: "#FEF3C7", bowl: "#93000B", accent: "#D97706", garnish: "#1F6C3A" },
  "North Indian": { bg: "#FFEDD5", bowl: "#7C2D12", accent: "#EA580C", garnish: "#15803D" },
  Biryani: { bg: "#FEF9C3", bowl: "#B45309", accent: "#DC2626", garnish: "#166534" },
  Chinese: { bg: "#FEE2E2", bowl: "#991B1B", accent: "#F59E0B", garnish: "#15803D" },
  Desserts: { bg: "#FCE7F3", bowl: "#831843", accent: "#EC4899", garnish: "#93000B" },
  Healthy: { bg: "#DCFCE7", bowl: "#14532D", accent: "#22C55E", garnish: "#F59E0B" },
  Seafood: { bg: "#E0F2FE", bowl: "#0C4A6E", accent: "#0284C7", garnish: "#1F6C3A" },
  "Street Food": { bg: "#FFEDD5", bowl: "#9A3412", accent: "#EAB308", garnish: "#1F6C3A" },
};

const KNOWN_DISH_SLUGS = new Set([
  "aloo-paratha", "bhel-puri", "butter-chicken", "chettinad-chicken",
  "chicken-kathi-roll", "chilli-paneer", "chocolate-brownie", "chole-bhature",
  "crab-masala", "dabeli", "dal-makhani", "egg-biryani", "egg-fried-rice",
  "fish-fry", "fruit-custard", "grilled-chicken-bowl", "gulab-jamun",
  "hyderabadi-chicken-biryani", "idli-sambar", "jeera-rice", "kadai-paneer",
  "kung-pao-chicken", "lemon-rice", "masala-dosa", "medu-vada",
  "millet-khichdi", "mutton-biryani", "mysore-masala-dosa", "paneer-biryani",
  "paneer-butter-masala", "paneer-tikka-salad", "pani-puri", "pav-bhaji",
  "peanut-chikki", "prawn-curry", "quinoa-salad", "rasmalai", "rava-upma",
  "rogan-josh", "schezwan-fried-rice", "sprouts-chaat", "vada-pav",
  "veg-dum-biryani", "veg-hakka-noodles", "veg-manchurian", "veg-thali",
  "veg-thali-coastal",
]);

export function getDishImagePath(name: string): string | null {
  const base = name.startsWith("Veg Thali (Coastal)")
    ? "Veg Thali (Coastal)"
    : name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return KNOWN_DISH_SLUGS.has(slug) ? `/dishes/${slug}.jpg` : null;
}

function DishIllustration({ cuisine, name }: { cuisine: string; name: string }) {
  const pal = CUISINE_PALETTES[cuisine] || {
    bg: "#EAEFEB",
    bowl: "#1F6C3A",
    accent: "#93000B",
    garnish: "#D97706",
  };
  return (
    <div
      className="relative w-full h-36 border-b border-surfaceBorder overflow-hidden flex items-center justify-center"
      style={{ backgroundColor: pal.bg }}
      aria-label={`${name} illustration`}
    >
      <svg viewBox="0 0 320 144" className="w-full h-full">
        <defs>
          <radialGradient id={`g-${cuisine.replace(/\s+/g, "")}`} cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor={pal.bg} stopOpacity="0.1" />
          </radialGradient>
        </defs>
        <rect width="320" height="144" fill={`url(#g-${cuisine.replace(/\s+/g, "")})`} />
        {/* Tablecloth mat lines */}
        <circle cx="160" cy="74" r="56" fill="#FFFFFF" stroke="#DFE4E0" strokeWidth="2" />
        <circle cx="160" cy="74" r="46" fill={pal.bowl} opacity="0.92" />
        <circle cx="160" cy="74" r="38" fill={pal.accent} opacity="0.85" />
        {/* Culinary toppings / Rice / Herbs */}
        <circle cx="146" cy="64" r="9" fill="#FFFBEB" opacity="0.9" />
        <circle cx="174" cy="78" r="10" fill="#FFFBEB" opacity="0.85" />
        <circle cx="158" cy="84" r="7" fill={pal.garnish} />
        <ellipse cx="166" cy="62" rx="7" ry="4" fill={pal.garnish} transform="rotate(-25 166 62)" />
        <ellipse cx="144" cy="80" rx="6" ry="3.5" fill={pal.garnish} transform="rotate(20 144 80)" />
        {/* Steam */}
        <path d="M138 24 Q142 15 137 8" stroke="#8F6F6C" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.45" />
        <path d="M160 20 Q165 11 160 4" stroke="#8F6F6C" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.45" />
        <path d="M182 24 Q186 15 181 8" stroke="#8F6F6C" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.45" />
      </svg>
    </div>
  );
}

export function DishCard({
  dish,
  onAdd,
  inCartQty = 0,
}: {
  dish: DishCardType;
  onAdd: (dishId: string) => void;
  inCartQty?: number;
}) {
  const vegBadgeColor =
    dish.vegType === "veg"
      ? "bg-safe-bg text-safe-fg"
      : dish.vegType === "egg"
        ? "bg-amber-100 text-amber-800"
        : "bg-danger-bg text-danger-fg";

  return (
    <article
      className={`bg-background rounded-lg overflow-hidden flex flex-col justify-between h-full transition-colors ${
        inCartQty > 0
          ? "border-2 border-accent"
          : "border border-surfaceBorder hover:border-accent/60"
      }`}
    >
      <div>
        <div className="relative">
          {getDishImagePath(dish.name) ? (
            <img
              src={getDishImagePath(dish.name)!}
              alt={dish.name}
              loading="lazy"
              className="w-full h-36 object-cover border-b border-surfaceBorder bg-surfaceContainerLow"
            />
          ) : (
            <DishIllustration cuisine={dish.cuisine} name={dish.name} />
          )}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
            <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${vegBadgeColor}`}>
              {dish.vegType}
            </span>
            {dish.jainFriendly && (
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-safe-bg text-safe-fg">
                Jain
              </span>
            )}
          </div>
          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 text-xs font-mono font-semibold text-amber-900 bg-white/90 border border-surfaceBorder px-2 py-0.5 rounded-full tabular-nums">
            <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> {dish.rating.toFixed(1)}
          </span>
        </div>

        <div className="p-4 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-headline text-[15px] font-semibold text-foreground leading-snug">
                {dish.name}
              </h4>
              <p className="text-[12px] text-mutedFg tabular-nums mt-0.5">
                {dish.restaurantName} · {dish.etaMinutes} min
              </p>
            </div>
            <span className="font-body text-[15px] font-semibold text-foreground tabular-nums shrink-0">
              ₹{dish.price}
            </span>
          </div>

          <p className="text-[12px] text-mutedFg">
            {dish.cuisine} · Spice {dish.spiceLevel}/5 ·{" "}
            {dish.allergens.length > 0 ? `Contains ${dish.allergens.join(", ")}` : "Verified allergen-free."}
          </p>
        </div>
      </div>

      <footer className="px-4 py-2.5 border-t border-surfaceBorder bg-surfaceLow flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {inCartQty > 0 ? (
            <span className="text-[12px] font-semibold text-safe">In cart ({inCartQty})</span>
          ) : dish.isSafeForUser ? (
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-safe">
              <ShieldCheck className="w-3.5 h-3.5" /> Safe
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-danger">
              <Clock className="w-3.5 h-3.5" /> Restricted
            </span>
          )}
          <span className="inline-flex items-center gap-0.5">
            {Array.from({ length: dish.spiceLevel }).map((_, idx) => (
              <Flame key={idx} className="w-3 h-3 text-orange-500 fill-orange-400/50" />
            ))}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onAdd(dish.id)}
          className={`inline-flex items-center gap-1 px-3 py-1 rounded text-[12px] font-semibold transition-colors ${
            inCartQty > 0
              ? "bg-surfaceContainer text-foreground border border-surfaceBorder hover:bg-surfaceHover"
              : "bg-accent hover:bg-accent-hover text-[#241912]"
          }`}
        >
          {inCartQty > 0 ? (
            <>
              <Check className="w-3.5 h-3.5 text-safe" /> Added
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" /> Add
            </>
          )}
        </button>
      </footer>
    </article>
  );
}
