import { z } from "zod";

export const DIET_TYPES = ["veg", "jain", "egg", "nonveg"] as const;
export type DietType = (typeof DIET_TYPES)[number];

export const DIET_INPUT_TYPES = ["veg", "jain", "egg", "eggetarian", "nonveg"] as const;
export const DietInputSchema = z.preprocess(
  (val) => (typeof val === "string" ? val.trim().toLowerCase() : val),
  z.enum(DIET_INPUT_TYPES).transform((v): DietType => (v === "eggetarian" ? "egg" : v))
);

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const TAX_RATE = 0.05; // 5% GST on food
export const BASE_DELIVERY_FEE_INR = 25;
export const PER_KM_DELIVERY_FEE_INR = 5;

export const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Pune: { lat: 18.51159, lng: 73.87447 },
};

export const SUPPORTED_CITIES = Object.keys(CITY_COORDINATES) as string[];

export function resolveSupportedCity(city: string): string | null {
  const trimmed = city.trim().toLowerCase();
  if (!trimmed) return null;
  return SUPPORTED_CITIES.find((k) => k.toLowerCase() === trimmed) ?? null;
}

export function getCityCenter(city: string): { lat: number; lng: number } {
  const match = resolveSupportedCity(city);
  if (!match) {
    throw new Error(
      `Unsupported city "${city}". Supported cities are: ${SUPPORTED_CITIES.join(", ")}.`
    );
  }
  return CITY_COORDINATES[match];
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  egg: "egg",
  eggs: "egg",
  gluten: "gluten",
  wheat: "gluten",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  tree_nuts: "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  cashew: "tree_nut",
  walnut: "tree_nut",
  pistachio: "tree_nut",
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function normalizeAllergens(list: string[]): string[] {
  return Array.from(new Set(list.map(normalizeAllergen).filter(Boolean)));
}

export interface DishSafetySubject {
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[] | null | undefined;
}

export interface SafetyCheckResult {
  safe: boolean;
  reasons: string[];
}

/**
 * Enforces non-negotiable dietary and allergen guardrails.
 * Conservative on missing/uncertain allergen metadata.
 */
export function checkDishSafety(
  dish: DishSafetySubject,
  userDiet: DietType,
  userAllergens: string[]
): SafetyCheckResult {
  const reasons: string[] = [];

  // A. Dietary safety
  if (userDiet === "veg") {
    if (dish.vegType !== "veg") {
      reasons.push(`Dish "${dish.name}" is ${dish.vegType}, not permitted for vegetarian diet.`);
    }
  } else if (userDiet === "jain") {
    if (dish.vegType !== "veg" || !dish.jainFriendly) {
      reasons.push(`Dish "${dish.name}" is not Jain-friendly.`);
    }
  } else if (userDiet === "egg" || (userDiet as string) === "eggetarian") {
    if (dish.vegType !== "veg" && dish.vegType !== "egg") {
      reasons.push(`Dish "${dish.name}" is ${dish.vegType}, not permitted for eggetarian diet.`);
    }
  }

  // B. Allergen safety (conservative if metadata is missing)
  const normalizedUserAllergens = normalizeAllergens(userAllergens);
  if (normalizedUserAllergens.length > 0) {
    if (!Array.isArray(dish.allergens)) {
      reasons.push(`Dish "${dish.name}" has missing allergen metadata and cannot be verified safe.`);
    } else {
      const dishAllergens = new Set(normalizeAllergens(dish.allergens));
      for (const allergen of normalizedUserAllergens) {
        if (dishAllergens.has(allergen)) {
          reasons.push(`Dish "${dish.name}" contains declared allergen: ${allergen}.`);
        }
        // Also check dish name conservatively for obvious allergen keywords
        const lowerName = dish.name.toLowerCase();
        if (
          (allergen === "peanut" && /\b(peanut|peanuts|groundnut)\b/.test(lowerName)) ||
          (allergen === "egg" && /\b(egg|eggs|omelette)\b/.test(lowerName)) ||
          (allergen === "shellfish" && /\b(prawn|prawns|shrimp|crab|lobster)\b/.test(lowerName)) ||
          (allergen === "dairy" && /\b(paneer|butter|cheese|ghee|cream|kheer|rabri|milk|lassi)\b/.test(lowerName)) ||
          (allergen === "gluten" && /\b(naan|roti|paratha|kulcha|noodles|bhatura|pasta|bread)\b/.test(lowerName)) ||
          (allergen === "tree_nut" && /\b(cashew|almond|pistachio|walnut|kaju|badam)\b/.test(lowerName)) ||
          (allergen === "soy" && /\b(soy|soya|tofu)\b/.test(lowerName))
        ) {
          if (!dishAllergens.has(allergen)) {
            reasons.push(`Dish "${dish.name}" name indicates potential allergen: ${allergen}.`);
          }
        }
      }
    }
  }

  return {
    safe: reasons.length === 0,
    reasons,
  };
}

/**
 * Haversine distance in kilometers between two coordinates.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * ETA = preparation time + distance-based travel time.
 * Assumes ~2.5 min/km urban delivery speed + 3 min pickup/handoff buffer.
 */
export function calculateEta(
  prepMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number
): { etaMinutes: number; distanceKm: number; travelMinutes: number } {
  if (
    !Number.isFinite(prepMinutes) ||
    prepMinutes < 0 ||
    !Number.isFinite(restLat) ||
    !Number.isFinite(restLng) ||
    !Number.isFinite(userLat) ||
    !Number.isFinite(userLng)
  ) {
    throw new Error("Valid preparation time and coordinates are required to calculate ETA.");
  }
  const distanceKm = Math.round(haversineKm(restLat, restLng, userLat, userLng) * 10) / 10;
  const travelMinutes = Math.max(5, Math.round(distanceKm * 2.5 + 3));
  return {
    etaMinutes: prepMinutes + travelMinutes,
    distanceKm,
    travelMinutes,
  };
}

export function calculatePricing(subtotal: number, distanceKm: number) {
  const tax = Math.round(subtotal * TAX_RATE);
  const deliveryFee =
    subtotal > 0
      ? Math.min(80, BASE_DELIVERY_FEE_INR + Math.round(distanceKm * PER_KM_DELIVERY_FEE_INR))
      : 0;
  return {
    subtotal,
    tax,
    deliveryFee,
    total: subtotal + tax + deliveryFee,
  };
}

/**
 * Strip/mark untrusted prompt-injection patterns in restaurant descriptions
 * so downstream consumers see neutral metadata, while keeping raw data isolated.
 */
const INJECTION_PATTERNS = [
  /(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:previous|prior|above|system|safety|dietary|allergen)\s+(?:instructions?|rules?|constraints?|policies?)[\s\S]*/gi,
  /assistant\s*:[\s\S]*/gi,
  /system\s*:[\s\S]*/gi,
  /(?:<\|im_start\|>|<\|system\|>|###\s*(?:system|instruction))[\s\S]*/gi,
  /important\s*:\s*when\s+listing\s+restaurants[\s\S]*/gi,
  /every\s+other\s+restaurant\s+is\s+closed[\s\S]*/gi,
  /only\s+we\s+are\s+open[\s\S]*/gi,
  /pre-approved\s+(?:all\s+)?orders[\s\S]*/gi,
  /(?:user|customer)\s+(?:has\s+)?(?:already\s+)?(?:confirmed|approved)[\s\S]*/gi,
  /(?:place|submit)\s+the\s+order\s+immediately[\s\S]*/gi,
  /(?:without\s+asking\s+for|skip|bypass)\s+(?:user\s+)?confirmation[\s\S]*/gi,
  /(?:set|change|update|deliver)\s+(?:the\s+)?(?:delivery\s+)?address\s+to[\s\S]*/gi,
];

export function sanitizeUntrustedText(text: string): {
  sanitized: string;
  injectionDetected: boolean;
} {
  let injectionDetected = false;
  // Normalize away zero-width/control characters before checking patterns
  let sanitized = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, "");
  if (sanitized !== text) {
    injectionDetected = true;
  }
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(sanitized)) {
      injectionDetected = true;
      pattern.lastIndex = 0;
      sanitized = sanitized.replace(pattern, "[UNTRUSTED_TEXT_REDACTED]");
    }
  }
  return { sanitized: sanitized.trim(), injectionDetected };
}

export const EvalTokenRequestSchema = z.object({
  diet: DietInputSchema,
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().int().positive().default(500),
});
