"use client";

import { Clock, Flame, ShieldCheck, Star, Plus } from "lucide-react";
import type { DishCard as DishCardType } from "@/lib/genie-agent";

const CUISINE_GRADIENTS: Record<string, string> = {
  "South Indian": "from-amber-500/20 via-orange-500/10 to-zinc-900",
  "North Indian": "from-rose-500/20 via-orange-500/10 to-zinc-900",
  Biryani: "from-yellow-500/20 via-amber-500/10 to-zinc-900",
  Chinese: "from-red-500/20 via-rose-500/10 to-zinc-900",
  Desserts: "from-pink-500/20 via-purple-500/10 to-zinc-900",
  Healthy: "from-emerald-500/20 via-teal-500/10 to-zinc-900",
  Seafood: "from-cyan-500/20 via-blue-500/10 to-zinc-900",
  "Street Food": "from-orange-500/20 via-yellow-500/10 to-zinc-900",
};

export function DishCard({
  dish,
  onAdd,
}: {
  dish: DishCardType;
  onAdd: (dishId: string) => void;
}) {
  const grad = CUISINE_GRADIENTS[dish.cuisine] || "from-orange-500/20 to-zinc-900";
  const vegBadgeColor =
    dish.vegType === "veg"
      ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
      : dish.vegType === "egg"
        ? "border-amber-500/40 text-amber-400 bg-amber-500/10"
        : "border-rose-500/40 text-rose-400 bg-rose-500/10";

  return (
    <div className="group rounded-xl border border-zinc-800 bg-surface overflow-hidden hover:border-zinc-700 transition-all">
      <div className={`h-20 bg-gradient-to-br ${grad} p-3 flex items-start justify-between`}>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${vegBadgeColor}`}>
            {dish.vegType}
          </span>
          {dish.jainFriendly && (
            <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border border-teal-500/40 text-teal-300 bg-teal-500/10">
              Jain
            </span>
          )}
          {dish.isSafeForUser && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="w-3 h-3" /> Safe
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 bg-black/40 px-2 py-0.5 rounded-full">
          <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {dish.rating.toFixed(1)}
        </span>
      </div>

      <div className="p-3.5 space-y-2.5">
        <div>
          <p className="text-[11px] text-zinc-400 truncate">
            {dish.restaurantName} • {dish.cuisine}
          </p>
          <h4 className="text-sm font-semibold text-zinc-100 truncate mt-0.5">{dish.name}</h4>
        </div>

        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-zinc-500" /> {dish.etaMinutes}m
          </span>
          <span className="inline-flex items-center gap-0.5">
            {Array.from({ length: dish.spiceLevel }).map((_, idx) => (
              <Flame key={idx} className="w-3 h-3 text-orange-400 fill-orange-400/40" />
            ))}
          </span>
        </div>

        <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
          <span className="text-base font-bold text-zinc-100">₹{dish.price}</span>
          <button
            onClick={() => onAdd(dish.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-accent hover:bg-accent-hover text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </div>
    </div>
  );
}
