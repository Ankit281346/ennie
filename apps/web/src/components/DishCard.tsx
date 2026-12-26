"use client";

import { Clock, Flame, ShieldCheck, Star, Plus } from "lucide-react";
import type { DishCard as DishCardType } from "@/lib/genie-agent";

const CUISINE_GRADIENTS: Record<string, string> = {
  "South Indian": "from-amber-500/20 via-orange-500/10 to-surface",
  "North Indian": "from-rose-500/20 via-orange-500/10 to-surface",
  Biryani: "from-yellow-500/20 via-amber-500/10 to-surface",
  Chinese: "from-red-500/20 via-rose-500/10 to-surface",
  Desserts: "from-pink-500/20 via-purple-500/10 to-surface",
  Healthy: "from-emerald-500/20 via-teal-500/10 to-surface",
  Seafood: "from-cyan-500/20 via-blue-500/10 to-surface",
  "Street Food": "from-orange-500/20 via-yellow-500/10 to-surface",
};

export function DishCard({
  dish,
  onAdd,
}: {
  dish: DishCardType;
  onAdd: (dishId: string) => void;
}) {
  const grad = CUISINE_GRADIENTS[dish.cuisine] || "from-emerald-500/15 to-surface";
  const vegBadgeColor =
    dish.vegType === "veg"
      ? "bg-safe-bg text-safe-fg border-safe/30"
      : dish.vegType === "egg"
        ? "border-amber-500/40 text-amber-400 bg-amber-500/15"
        : "bg-danger-bg text-danger-fg border-danger/30";

  return (
    <article className="group rounded-md border border-surfaceBorder bg-surface overflow-hidden hover:border-mutedFg/50 transition-all flex flex-col justify-between h-full shadow-sm">
      <div>
        <div className={`h-20 bg-gradient-to-br ${grad} p-3 flex items-start justify-between border-b border-surfaceBorder/70`}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${vegBadgeColor}`}>
              {dish.vegType}
            </span>
            {dish.jainFriendly && (
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border border-teal-500/40 text-teal-400 bg-teal-500/15">
                Jain
              </span>
            )}
            {dish.isSafeForUser && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-safe-bg text-safe-fg">
                <ShieldCheck className="w-3 h-3" /> Safe
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono font-medium text-amber-400 bg-black/45 px-2 py-0.5 rounded-full tabular-nums">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {dish.rating.toFixed(1)}
          </span>
        </div>

        <div className="p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-headline text-sm font-semibold text-foreground truncate">
                {dish.name}
              </h4>
              <p className="text-[11px] text-mutedFg truncate mt-0.5">
                {dish.restaurantName} · {dish.cuisine}
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-foreground tabular-nums shrink-0">
              ₹{dish.price}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-mutedFg">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5" /> {dish.etaMinutes} min
            </span>
            <span className="inline-flex items-center gap-0.5" title={`Spice level ${dish.spiceLevel}/5`}>
              {dish.spiceLevel === 0 ? (
                <span className="text-[10px] text-mutedFg">No spice</span>
              ) : (
                Array.from({ length: dish.spiceLevel }).map((_, idx) => (
                  <Flame key={idx} className="w-3 h-3 text-orange-400 fill-orange-400/40" />
                ))
              )}
            </span>
          </div>
        </div>
      </div>

      <footer className="px-3.5 py-2.5 border-t border-surfaceBorder bg-surfaceLow/60 flex items-center justify-between gap-2">
        <span className="text-[11px] text-mutedFg truncate">
          {dish.allergens.length > 0 ? `Contains: ${dish.allergens.join(", ")}` : "Allergen-clean"}
        </span>
        <button
          type="button"
          onClick={() => onAdd(dish.id)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-xs font-semibold bg-accent hover:bg-accent-hover text-white transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </footer>
    </article>
  );
}
