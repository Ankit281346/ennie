"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Users,
  ShieldCheck,
  Plus,
  Trash2,
  Clock,
  Sparkles,
  ArrowLeft,
  Star,
  Flame,
  CheckCircle2,
} from "lucide-react";
import { getDishImagePath } from "@/components/DishCard";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

interface GroupItem {
  id: string;
  participantName: string;
  dishId: string;
  dishName: string;
  vegType: string;
  spiceLevel: number;
  allergens: string[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

interface GroupRestaurant {
  id: string;
  name: string;
  cuisine: string;
  rating?: number;
  priceBand?: number;
  isOpen?: boolean;
}

interface GroupData {
  code: string;
  title: string;
  city: string;
  status: string;
  hostFirstName: string;
  hostDiet: string;
  hostAllergens: string[];
  restaurant: GroupRestaurant | null;
  items: GroupItem[];
  participants: string[];
  subtotal: number;
  etaMinutes: number;
  availableRestaurants: GroupRestaurant[];
}

interface GroupDish {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  rating: number;
  etaMinutes: number;
}

export default function SharedGroupOrderPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code || "");

  const [group, setGroup] = useState<GroupData | null>(null);
  const [selectedRestId, setSelectedRestId] = useState<string>("");
  const [menuRest, setMenuRest] = useState<GroupRestaurant | null>(null);
  const [dishes, setDishes] = useState<GroupDish[]>([]);
  const [participantName, setParticipantName] = useState("Friend");
  const [friendAllergens, setFriendAllergens] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadGroup = useCallback(async () => {
    if (!code) return;
    try {
      const res = await fetch(`${API_URL}/api/group-orders/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Group order not found.");
        return;
      }
      setGroup(data);
      const lockedOrFirst =
        data.restaurant?.id || data.availableRestaurants?.[0]?.id || "";
      setSelectedRestId((prev) => prev || lockedOrFirst);
    } catch {
      setErrorMsg("Could not load shared group order.");
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    loadGroup();
    const timer = setInterval(loadGroup, 3000);
    return () => clearInterval(timer);
  }, [loadGroup]);

  useEffect(() => {
    if (!code || !selectedRestId) return;
    fetch(
      `${API_URL}/api/group-orders/${encodeURIComponent(code)}/restaurants/${encodeURIComponent(selectedRestId)}/menu`
    )
      .then(async (res) => {
        const data = await res.json();
        if (res.ok) {
          setMenuRest(data.restaurant);
          setDishes(data.dishes || []);
        }
      })
      .catch(() => {});
  }, [code, selectedRestId]);

  const handleAdd = async (dishId: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const allergens = friendAllergens
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(
        `${API_URL}/api/group-orders/${encodeURIComponent(code)}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participantName: participantName.trim() || "Friend",
            dishId,
            quantity: 1,
            allergens,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || "Could not add dish.");
        return;
      }
      setGroup(data);
      setStatusMsg(`Added dish for ${participantName.trim() || "Friend"}!`);
    } catch {
      setErrorMsg("Network error adding dish.");
    }
  };

  const handleRemove = async (itemId: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(
        `${API_URL}/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setGroup(await res.json());
      }
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-mutedFg text-sm">
        Loading shared group order…
      </div>
    );
  }

  if (!group) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-foreground p-6 gap-4">
        <p className="text-sm text-danger-fg bg-danger-bg px-4 py-2 rounded-sm">
          {errorMsg || "Group order not found."}
        </p>
        <Link href="/" className="text-xs text-accent hover:underline flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Twiggy Genie
        </Link>
      </div>
    );
  }

  const activeRestId = group.restaurant?.id || selectedRestId;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="h-14 px-4 sm:px-6 border-b border-surfaceBorder bg-surface flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-8 h-8 rounded-md bg-accent text-[#241912] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h1 className="font-headline text-sm sm:text-base font-bold truncate">
              {group.title} · <span className="font-mono text-accent">{group.code}</span>
            </h1>
            <p className="text-[11px] text-mutedFg truncate">
              Host: {group.hostFirstName} ({group.city}) · Guardrails enforced
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-safe-bg text-safe-fg text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            {group.hostDiet.toUpperCase()}
            {group.hostAllergens.length > 0 ? ` · NO ${group.hostAllergens.join(", ")}` : ""}
          </span>
          <Link
            href="/"
            className="text-xs font-medium px-3 py-1.5 rounded-sm border border-surfaceBorder bg-surfaceLow hover:bg-surfaceHover"
          >
            Host App
          </Link>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6">
        <div className="space-y-4">
          {/* Friend Details + Restaurant Picker */}
          <div className="rounded-md border border-surfaceBorder bg-surface p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-mutedFg uppercase mb-1">
                Your Name
              </label>
              <input
                type="text"
                value={participantName}
                onChange={(e) => setParticipantName(e.target.value)}
                placeholder="e.g. Riya"
                className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-mutedFg uppercase mb-1">
                Extra Allergens (optional)
              </label>
              <input
                type="text"
                value={friendAllergens}
                onChange={(e) => setFriendAllergens(e.target.value)}
                placeholder="e.g. dairy, gluten"
                className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-xs text-foreground"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-mutedFg uppercase mb-1">
                Restaurant {group.restaurant && group.items.length > 0 ? "(Locked to Group)" : ""}
              </label>
              <select
                value={activeRestId}
                disabled={Boolean(group.restaurant && group.items.length > 0)}
                onChange={(e) => setSelectedRestId(e.target.value)}
                className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-xs text-foreground disabled:opacity-70"
              >
                {group.availableRestaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.cuisine} · {r.rating}★)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-sm bg-danger-bg text-danger-fg px-3 py-2 text-xs font-medium">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-sm bg-safe-bg text-safe-fg px-3 py-2 text-xs font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> {statusMsg}
            </div>
          )}

          {/* Menu Grid */}
          <div>
            <h2 className="font-headline text-sm font-semibold mb-3">
              {menuRest ? `${menuRest.name} · Safe Menu (${dishes.length} dishes)` : "Select a restaurant"}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {dishes.slice(0, 16).map((d) => {
                const imgPath = getDishImagePath(d.name);
                return (
                  <article
                    key={d.id}
                    className="rounded-md border border-surfaceBorder bg-surface overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {imgPath && (
                        <img
                          src={imgPath}
                          alt={d.name}
                          loading="lazy"
                          className="w-full h-32 object-cover border-b border-surfaceBorder"
                        />
                      )}
                      <div className="p-3 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-headline text-sm font-semibold">{d.name}</h3>
                          <span className="font-mono text-sm font-semibold tabular-nums">
                            ₹{d.price}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-mutedFg">
                          <span className="inline-flex items-center gap-0.5">
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                            {d.rating}
                          </span>
                          <span>· {d.etaMinutes} min</span>
                          <span className="inline-flex items-center gap-0.5">
                            {Array.from({ length: d.spiceLevel }).map((_, idx) => (
                              <Flame key={idx} className="w-3 h-3 text-orange-500" />
                            ))}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="px-3 py-2 border-t border-surfaceBorder bg-surfaceLow flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleAdd(d.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm bg-accent hover:bg-accent-hover text-[#241912] text-xs font-semibold transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add to Group
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Shared Basket */}
        <aside className="rounded-md border border-surfaceBorder bg-surfaceLow p-4 h-fit space-y-4">
          <div className="flex items-center justify-between border-b border-surfaceBorder pb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-accent" />
              <h2 className="font-headline text-sm font-bold">Shared Basket</h2>
            </div>
            <span className="font-mono text-xs text-mutedFg">
              {group.participants.length} friend{group.participants.length === 1 ? "" : "s"}
            </span>
          </div>

          {group.restaurant && (
            <div className="rounded-sm border border-surfaceBorder bg-surface p-2.5 text-xs">
              <p className="font-semibold">{group.restaurant.name}</p>
              <p className="text-[11px] text-mutedFg flex items-center gap-1 mt-0.5">
                <Clock className="w-3 h-3 text-safe" /> Est. {group.etaMinutes} min · {group.city}
              </p>
            </div>
          )}

          {group.items.length === 0 ? (
            <p className="text-xs text-mutedFg py-6 text-center">
              No items added yet. Pick any dish on the left to add it to {group.hostFirstName}&apos;s group basket.
            </p>
          ) : (
            <div className="space-y-2">
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-sm border border-surfaceBorder bg-surface p-2.5 text-xs flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="inline-block px-1.5 py-0.5 rounded-full bg-safe-bg text-safe-fg text-[10px] font-semibold mb-1">
                      {item.participantName}
                    </span>
                    <p className="font-medium truncate">
                      {item.quantity}× {item.dishName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-semibold tabular-nums">₹{item.lineTotal}</span>
                    <button
                      type="button"
                      onClick={() => handleRemove(item.id)}
                      title="Remove item"
                      className="text-mutedFg hover:text-danger"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-surfaceBorder pt-3 flex items-center justify-between text-xs font-bold">
            <span>Group Subtotal</span>
            <span className="font-mono tabular-nums">₹{group.subtotal}</span>
          </div>

          <p className="text-[11px] text-mutedFg">
            Once everyone adds their dishes, {group.hostFirstName} clicks <strong>Sync Group to Cart</strong> in the main Genie app to preview GST/delivery and confirm checkout.
          </p>
        </aside>
      </div>
    </div>
  );
}
