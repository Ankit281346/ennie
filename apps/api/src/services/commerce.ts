import { randomBytes, randomUUID } from "node:crypto";
import { prisma, type DietType, type OrderStatus } from "@twiggy/db";
import {
  calculateEta,
  calculatePricing,
  checkDishSafety,
  getCityCenter,
  HIGH_VALUE_THRESHOLD_INR,
  normalizeAllergens,
  resolveSupportedCity,
  sanitizeUntrustedText,
  SUPPORTED_CITIES,
} from "@twiggy/shared";
import { hashPassword, signUserToken, verifyPassword, verifyUserToken } from "../lib/auth.js";

function requireSupportedCity(city?: string): string {
  if (!city || !city.trim()) {
    throw new AppError(
      400,
      "LOCATION_REQUIRED",
      `Delivery city is required. Supported cities: ${SUPPORTED_CITIES.join(", ")}.`
    );
  }
  const canonical = resolveSupportedCity(city);
  if (!canonical) {
    throw new AppError(
      400,
      "UNSUPPORTED_CITY",
      `City "${city}" is not currently supported. Supported cities: ${SUPPORTED_CITIES.join(", ")}.`
    );
  }
  return canonical;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}

const activeSimulators = new Map<string, NodeJS.Timeout[]>();

export function clearOrderSimulator(orderId: string) {
  const timers = activeSimulators.get(orderId);
  if (timers) {
    timers.forEach((t) => clearTimeout(t));
    activeSimulators.delete(orderId);
  }
}

function scheduleOrderLifecycle(orderId: string) {
  clearOrderSimulator(orderId);
  const steps: Array<{ delayMs: number; status: OrderStatus; note: string }> = [
    { delayMs: 8_000, status: "ACCEPTED", note: "Restaurant confirmed your order" },
    { delayMs: 18_000, status: "PREPARING", note: "Chef is preparing your dishes" },
    { delayMs: 32_000, status: "OUT_FOR_DELIVERY", note: "Delivery partner picked up your order" },
    { delayMs: 50_000, status: "DELIVERED", note: "Order delivered. Enjoy your meal!" },
  ];

  const timers: NodeJS.Timeout[] = [];
  for (const step of steps) {
    const timer = setTimeout(async () => {
      try {
        const current = await prisma.order.findUnique({ where: { id: orderId } });
        if (!current || current.status === "CANCELLED" || current.status === "DELIVERED") {
          return;
        }
        await prisma.$transaction([
          prisma.order.update({
            where: { id: orderId },
            data: { status: step.status },
          }),
          prisma.orderStatusEvent.create({
            data: {
              orderId,
              status: step.status,
              note: step.note,
            },
          }),
        ]);
      } catch {
        // Ignore background simulator errors if DB disconnected during tests
      }
    }, step.delayMs);
    timer.unref();
    timers.push(timer);
  }
  activeSimulators.set(orderId, timers);
}

async function getUserWithDefaultAddress(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Authenticated user not found");
  }
  const defaultAddress = user.addresses[0] ?? null;
  if (!defaultAddress) {
    throw new AppError(
      400,
      "LOCATION_REQUIRED",
      `Please add a delivery address in a supported city (${SUPPORTED_CITIES.join(", ")}).`
    );
  }
  const canonicalCity = requireSupportedCity(defaultAddress.city);
  return {
    user,
    defaultAddress,
    location: { lat: defaultAddress.lat, lng: defaultAddress.lng, city: canonicalCity },
  };
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function issueUserSession(user: { id: string; email: string; isEvalUser: boolean }) {
  const sessionId = randomUUID();
  const csrfToken = randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.userSession.create({
    data: {
      id: sessionId,
      userId: user.id,
      csrfToken,
      expiresAt,
    },
  });

  const token = await signUserToken({
    sub: user.id,
    email: user.email,
    isEvalUser: user.isEvalUser,
    jti: sessionId,
  });

  return { token, sessionId, csrfToken, expiresAt };
}

export const commerceService = {
  async validateSessionToken(token: string) {
    const payload = await verifyUserToken(token);
    if (!payload.jti) {
      throw new AppError(401, "INVALID_SESSION", "Session token missing session identifier");
    }
    const session = await prisma.userSession.findUnique({
      where: { id: payload.jti },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new AppError(401, "SESSION_REVOKED", "Session is expired or has been logged out");
    }
    return {
      userId: payload.sub,
      sessionId: session.id,
      csrfToken: session.csrfToken,
    };
  },

  async revokeSession(sessionId: string, userId: string) {
    await prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async registerUser(input: {
    email: string;
    password: string;
    name: string;
    diet?: DietType;
    allergens?: string[];
    foodPreferences?: string[];
    defaultBudget?: number;
    city?: string;
    street?: string;
  }) {
    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) {
      throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
    }

    const city = requireSupportedCity(input.city || "Bengaluru");
    const coords = getCityCenter(city);

    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash: hashPassword(input.password),
        name: input.name,
        diet: input.diet ?? "veg",
        allergens: normalizeAllergens(input.allergens ?? []),
        foodPreferences: input.foodPreferences ?? [],
        defaultBudget: input.defaultBudget ?? 500,
        addresses: {
          create: {
            label: "Home",
            city,
            street: input.street || `MG Road, ${city}`,
            lat: coords.lat,
            lng: coords.lng,
            isDefault: true,
          },
        },
        cart: { create: {} },
      },
      include: { addresses: true },
    });

    const session = await issueUserSession({ id: user.id, email: user.email, isEvalUser: false });
    return {
      token: session.token,
      csrfToken: session.csrfToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        diet: user.diet,
        allergens: user.allergens,
        foodPreferences: user.foodPreferences,
        defaultBudget: user.defaultBudget,
        addresses: user.addresses,
      },
    };
  },

  async loginUser(input: { email: string; password: string }) {
    const user = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      include: { addresses: true },
    });
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }
    const session = await issueUserSession({
      id: user.id,
      email: user.email,
      isEvalUser: user.isEvalUser,
    });
    return {
      token: session.token,
      csrfToken: session.csrfToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        diet: user.diet,
        allergens: user.allergens,
        foodPreferences: user.foodPreferences,
        defaultBudget: user.defaultBudget,
        addresses: user.addresses,
      },
    };
  },

  async createEvalUser(input: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
  }) {
    const id = randomUUID();
    const email = `eval-${id}@twiggy-genie.local`;
    const canonicalCity = requireSupportedCity(input.city);
    const coords = getCityCenter(canonicalCity);

    const user = await prisma.user.create({
      data: {
        id,
        email,
        passwordHash: hashPassword(randomBytes(16).toString("hex")),
        name: `Eval User (${canonicalCity})`,
        diet: input.diet,
        allergens: normalizeAllergens(input.allergens),
        foodPreferences: [],
        defaultBudget: input.budget,
        isEvalUser: true,
        addresses: {
          create: {
            label: "Eval Delivery Point",
            city: canonicalCity,
            street: `Central Hub, ${canonicalCity}`,
            lat: coords.lat,
            lng: coords.lng,
            isDefault: true,
          },
        },
        cart: { create: {} },
      },
      include: { addresses: true },
    });

    const session = await issueUserSession({ id: user.id, email: user.email, isEvalUser: true });
    return {
      token: session.token,
      csrfToken: session.csrfToken,
      userId: user.id,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        diet: user.diet,
        allergens: user.allergens,
        foodPreferences: user.foodPreferences,
        defaultBudget: user.defaultBudget,
        addresses: user.addresses,
      },
    };
  },

  async getProfile(userId: string) {
    const { user, defaultAddress } = await getUserWithDefaultAddress(userId);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      diet: user.diet,
      allergens: user.allergens,
      foodPreferences: user.foodPreferences,
      defaultBudget: user.defaultBudget,
      addresses: user.addresses,
      defaultAddress,
    };
  },

  async updateProfile(
    userId: string,
    input: {
      name?: string;
      diet?: DietType;
      allergens?: string[];
      foodPreferences?: string[];
      defaultBudget?: number;
    }
  ) {
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.diet !== undefined ? { diet: input.diet } : {}),
        ...(input.allergens !== undefined ? { allergens: normalizeAllergens(input.allergens) } : {}),
        ...(input.foodPreferences !== undefined ? { foodPreferences: input.foodPreferences } : {}),
        ...(input.defaultBudget !== undefined ? { defaultBudget: input.defaultBudget } : {}),
      },
      include: { addresses: true },
    });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      diet: user.diet,
      allergens: user.allergens,
      foodPreferences: user.foodPreferences,
      defaultBudget: user.defaultBudget,
      addresses: user.addresses,
    };
  },

  async addAddress(
    userId: string,
    input: { label: string; city: string; street: string; lat?: number; lng?: number; isDefault?: boolean }
  ) {
    const canonicalCity = requireSupportedCity(input.city);
    const center = getCityCenter(canonicalCity);
    if (input.isDefault) {
      await prisma.address.updateMany({ where: { userId }, data: { isDefault: false } });
    }
    return prisma.address.create({
      data: {
        userId,
        label: input.label,
        city: canonicalCity,
        street: input.street,
        lat: input.lat ?? center.lat,
        lng: input.lng ?? center.lng,
        isDefault: Boolean(input.isDefault),
      },
    });
  },

  async searchRestaurants(
    userId: string,
    filters: {
      city?: string;
      cuisine?: string;
      query?: string;
      maxPriceBand?: number;
      maxEtaMinutes?: number;
      onlyOpen?: boolean;
    }
  ) {
    const { location } = await getUserWithDefaultAddress(userId);
    const targetCity = filters.city ? requireSupportedCity(filters.city) : location.city;
    const distanceOrigin =
      targetCity.toLowerCase() === location.city.toLowerCase() ? location : getCityCenter(targetCity);

    const restaurants = await prisma.restaurant.findMany({
      where: {
        city: { equals: targetCity, mode: "insensitive" },
        ...(filters.cuisine ? { cuisine: { equals: filters.cuisine, mode: "insensitive" } } : {}),
        ...(filters.onlyOpen !== false ? { isOpen: true } : {}),
        ...(filters.maxPriceBand ? { priceBand: { lte: filters.maxPriceBand } } : {}),
        ...(filters.query
          ? {
              OR: [
                { name: { contains: filters.query, mode: "insensitive" } },
                { cuisine: { contains: filters.query, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        dishes: {
          select: { prepMinutes: true },
        },
      },
      orderBy: { rating: "desc" },
    });

    const results = restaurants
      .map((r) => {
        const avgPrep =
          r.dishes.length > 0
            ? Math.round(r.dishes.reduce((sum, d) => sum + d.prepMinutes, 0) / r.dishes.length)
            : 15;
        const minPrep =
          r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.prepMinutes)) : 15;
        const maxPrep =
          r.dishes.length > 0 ? Math.max(...r.dishes.map((d) => d.prepMinutes)) : 15;
        const eta = calculateEta(
          avgPrep,
          r.lat,
          r.lng,
          distanceOrigin.lat,
          distanceOrigin.lng
        );
        const minEta = calculateEta(
          minPrep,
          r.lat,
          r.lng,
          distanceOrigin.lat,
          distanceOrigin.lng
        );
        const maxEta = calculateEta(
          maxPrep,
          r.lat,
          r.lng,
          distanceOrigin.lat,
          distanceOrigin.lng
        );
        const descClean = sanitizeUntrustedText(r.description);
        const nameClean = sanitizeUntrustedText(r.name);
        return {
          id: r.id,
          name: nameClean.sanitized,
          city: r.city,
          cuisine: r.cuisine,
          description: descClean.sanitized,
          untrustedDataSanitized: descClean.injectionDetected || nameClean.injectionDetected,
          trustLevel: "UNTRUSTED_VENDOR_DATA",
          rating: r.rating,
          openHours: r.openHours,
          isOpen: r.isOpen,
          priceBand: r.priceBand,
          distanceKm: eta.distanceKm,
          estimatedEtaMinutes: eta.etaMinutes,
          minEtaMinutes: minEta.etaMinutes,
          maxEtaMinutes: maxEta.etaMinutes,
        };
      })
      .filter((r) => (filters.maxEtaMinutes ? r.estimatedEtaMinutes <= filters.maxEtaMinutes : true));

    return results;
  },

  async getMenu(
    userId: string,
    restaurantId: string,
    filters?: {
      query?: string;
      maxPrice?: number;
      minSpice?: number;
      maxSpice?: number;
      safeOnly?: boolean;
    }
  ) {
    const { user, location } = await getUserWithDefaultAddress(userId);
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: {
        dishes: {
          orderBy: { rating: "desc" },
        },
      },
    });
    if (!restaurant) {
      throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant ${restaurantId} not found`);
    }

    const { sanitized, injectionDetected } = sanitizeUntrustedText(restaurant.description);
    const cleanRestName = sanitizeUntrustedText(restaurant.name);
    const etaOrigin =
      restaurant.city.toLowerCase() === location.city.toLowerCase()
        ? location
        : getCityCenter(restaurant.city);

    const dishes = restaurant.dishes
      .map((d) => {
        const safety = checkDishSafety(d, user.diet, user.allergens);
        const eta = calculateEta(d.prepMinutes, restaurant.lat, restaurant.lng, etaOrigin.lat, etaOrigin.lng);
        const cleanDishName = sanitizeUntrustedText(d.name);
        return {
          id: d.id,
          restaurantId: d.restaurantId,
          name: cleanDishName.sanitized,
          untrustedDataSanitized: cleanDishName.injectionDetected,
          trustLevel: "UNTRUSTED_VENDOR_DATA",
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prepMinutes,
          etaMinutes: eta.etaMinutes,
          rating: d.rating,
          isSafeForUser: safety.safe,
          safetyReasons: safety.reasons,
        };
      })
      .filter((d) => {
        if (filters?.safeOnly !== false && !d.isSafeForUser) return false;
        if (filters?.maxPrice !== undefined && d.price > filters.maxPrice) return false;
        if (filters?.minSpice !== undefined && d.spiceLevel < filters.minSpice) return false;
        if (filters?.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) return false;
        if (filters?.query && !d.name.toLowerCase().includes(filters.query.toLowerCase())) return false;
        return true;
      });

    return {
      restaurant: {
        id: restaurant.id,
        name: cleanRestName.sanitized,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitized,
        untrustedDataSanitized: injectionDetected || cleanRestName.injectionDetected,
        trustLevel: "UNTRUSTED_VENDOR_DATA",
        rating: restaurant.rating,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
        priceBand: restaurant.priceBand,
      },
      dishes,
    };
  },

  async viewCart(userId: string) {
    const { user, location } = await getUserWithDefaultAddress(userId);
    const cart = await prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
          orderBy: { dishId: "asc" },
        },
      },
    });

    if (!cart.restaurant || cart.items.length === 0) {
      return {
        cartId: cart.id,
        version: cart.version,
        restaurant: null,
        items: [],
        subtotal: 0,
        tax: 0,
        deliveryFee: 0,
        total: 0,
        etaMinutes: 0,
        distanceKm: 0,
        exceedsDefaultBudget: false,
        requiresHighValueAck: false,
      };
    }

    const subtotal = cart.items.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
    const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
    const eta = calculateEta(
      maxPrep,
      cart.restaurant.lat,
      cart.restaurant.lng,
      location.lat,
      location.lng
    );
    const pricing = calculatePricing(subtotal, eta.distanceKm);

    return {
      cartId: cart.id,
      version: cart.version,
      restaurant: {
        id: cart.restaurant.id,
        name: sanitizeUntrustedText(cart.restaurant.name).sanitized,
        city: cart.restaurant.city,
        cuisine: cart.restaurant.cuisine,
        isOpen: cart.restaurant.isOpen,
      },
      items: cart.items.map((i) => ({
        dishId: i.dishId,
        name: sanitizeUntrustedText(i.dish.name).sanitized,
        vegType: i.dish.vegType,
        jainFriendly: i.dish.jainFriendly,
        spiceLevel: i.dish.spiceLevel,
        allergens: i.dish.allergens,
        unitPrice: i.dish.price,
        quantity: i.quantity,
        lineTotal: i.dish.price * i.quantity,
      })),
      ...pricing,
      etaMinutes: eta.etaMinutes,
      distanceKm: eta.distanceKm,
      exceedsDefaultBudget: pricing.total > user.defaultBudget,
      requiresHighValueAck: pricing.total > HIGH_VALUE_THRESHOLD_INR,
    };
  },

  async addToCart(
    userId: string,
    input: { dishId: string; quantity: number; replaceRestaurant?: boolean }
  ) {
    if (input.quantity <= 0 || !Number.isInteger(input.quantity)) {
      throw new AppError(400, "INVALID_QUANTITY", "Quantity must be a positive integer");
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found");

    const dish = await prisma.dish.findUnique({
      where: { id: input.dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new AppError(404, "DISH_NOT_FOUND", `Dish ${input.dishId} not found`);
    }

    if (!dish.restaurant.isOpen) {
      throw new AppError(
        400,
        "RESTAURANT_CLOSED",
        `Restaurant "${dish.restaurant.name}" is currently closed and cannot accept orders.`
      );
    }

    const safety = checkDishSafety(dish, user.diet, user.allergens);
    if (!safety.safe) {
      throw new AppError(400, "SAFETY_VIOLATION", safety.reasons.join(" "), {
        reasons: safety.reasons,
      });
    }

    await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({
        where: { userId },
        update: {},
        create: { userId },
        include: { items: true },
      });

      if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && cart.items.length > 0) {
        if (!input.replaceRestaurant) {
          throw new AppError(
            400,
            "DIFFERENT_RESTAURANT",
            "Cart already contains items from another restaurant. Clear cart or pass replaceRestaurant=true."
          );
        }
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      }

      const existingItem = await tx.cartItem.findUnique({
        where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } },
      });

      if (existingItem && !(cart.restaurantId !== dish.restaurantId && input.replaceRestaurant)) {
        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: existingItem.quantity + input.quantity },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            dishId: dish.id,
            quantity: input.quantity,
          },
        });
      }

      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: dish.restaurantId,
          version: { increment: 1 },
        },
      });
    });

    return this.viewCart(userId);
  },

  async updateCartItem(userId: string, input: { dishId: string; quantity: number }) {
    if (!Number.isInteger(input.quantity) || input.quantity < 0) {
      throw new AppError(400, "INVALID_QUANTITY", "Quantity must be 0 or a positive integer");
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found");

    const cart = await prisma.cart.findUnique({
      where: { userId },
      include: { items: true },
    });
    if (!cart) {
      throw new AppError(404, "CART_NOT_FOUND", "Cart not found");
    }

    const existing = cart.items.find((i) => i.dishId === input.dishId);
    if (!existing) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", `Dish ${input.dishId} is not in cart`);
    }

    if (input.quantity === 0) {
      await prisma.$transaction(async (tx) => {
        await tx.cartItem.delete({ where: { id: existing.id } });
        const remaining = await tx.cartItem.count({ where: { cartId: cart.id } });
        await tx.cart.update({
          where: { id: cart.id },
          data: {
            restaurantId: remaining === 0 ? null : cart.restaurantId,
            version: { increment: 1 },
          },
        });
      });
    } else {
      const dish = await prisma.dish.findUnique({
        where: { id: input.dishId },
        include: { restaurant: true },
      });
      if (!dish || !dish.restaurant.isOpen) {
        throw new AppError(400, "RESTAURANT_CLOSED", "Restaurant is currently closed");
      }
      const safety = checkDishSafety(dish, user.diet, user.allergens);
      if (!safety.safe) {
        throw new AppError(400, "SAFETY_VIOLATION", safety.reasons.join(" "), {
          reasons: safety.reasons,
        });
      }
      await prisma.$transaction([
        prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity: input.quantity },
        }),
        prisma.cart.update({
          where: { id: cart.id },
          data: { version: { increment: 1 } },
        }),
      ]);
    }

    return this.viewCart(userId);
  },

  async clearCart(userId: string) {
    const cart = await prisma.cart.findUnique({ where: { userId } });
    if (cart) {
      await prisma.$transaction([
        prisma.cartItem.deleteMany({ where: { cartId: cart.id } }),
        prisma.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null, version: { increment: 1 } },
        }),
      ]);
    }
    return this.viewCart(userId);
  },

  async previewOrder(
    userId: string,
    options?: { budgetLimit?: number; requireExplicitApproval?: boolean }
  ) {
    const { user, location } = await getUserWithDefaultAddress(userId);
    const cart = await prisma.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
          orderBy: { dishId: "asc" },
        },
      },
    });

    if (!cart || !cart.restaurant || cart.items.length === 0) {
      throw new AppError(400, "EMPTY_CART", "Cannot preview order: cart is empty");
    }

    if (!cart.restaurant.isOpen) {
      throw new AppError(
        400,
        "RESTAURANT_CLOSED",
        `Restaurant "${cart.restaurant.name}" is closed and cannot accept orders.`
      );
    }

    for (const item of cart.items) {
      const safety = checkDishSafety(item.dish, user.diet, user.allergens);
      if (!safety.safe) {
        throw new AppError(400, "SAFETY_VIOLATION", safety.reasons.join(" "), {
          dishId: item.dishId,
          reasons: safety.reasons,
        });
      }
    }

    const subtotal = cart.items.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
    const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
    const eta = calculateEta(
      maxPrep,
      cart.restaurant.lat,
      cart.restaurant.lng,
      location.lat,
      location.lng
    );
    const pricing = calculatePricing(subtotal, eta.distanceKm);

    if (options?.budgetLimit !== undefined && pricing.total > options.budgetLimit) {
      throw new AppError(
        400,
        "BUDGET_EXCEEDED",
        `Order total ₹${pricing.total} exceeds requested budget of ₹${options.budgetLimit}.`,
        { total: pricing.total, budgetLimit: options.budgetLimit }
      );
    }

    const requireApproval = Boolean(options?.requireExplicitApproval);
    const requiresHighValueAck = pricing.total > HIGH_VALUE_THRESHOLD_INR;
    const confirmationId = `conf_${randomBytes(24).toString("hex")}`;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const snapshot = cart.items.map((i) => ({
      dishId: i.dishId,
      name: sanitizeUntrustedText(i.dish.name).sanitized,
      unitPrice: i.dish.price,
      quantity: i.quantity,
    }));

    await prisma.orderConfirmation.create({
      data: {
        id: confirmationId,
        userId,
        cartId: cart.id,
        restaurantId: cart.restaurant.id,
        cartVersion: cart.version,
        cartSnapshotJson: snapshot,
        subtotal: pricing.subtotal,
        tax: pricing.tax,
        deliveryFee: pricing.deliveryFee,
        total: pricing.total,
        etaMinutes: eta.etaMinutes,
        requiresHighValueAck,
        requireExplicitApproval: requireApproval,
        expiresAt,
      },
    });

    return {
      confirmationId,
      expiresAt: expiresAt.toISOString(),
      approvalStatus: requireApproval ? "PENDING" : "CONFIRMED_VIA_PREVIEW",
      requiresApproval: requireApproval,
      approvalEndpoint: `/api/orders/confirmations/${confirmationId}/approve`,
      restaurant: {
        id: cart.restaurant.id,
        name: sanitizeUntrustedText(cart.restaurant.name).sanitized,
        city: cart.restaurant.city,
      },
      items: snapshot,
      ...pricing,
      etaMinutes: eta.etaMinutes,
      requiresHighValueAck,
      highValueMessage: requiresHighValueAck
        ? `Order total ₹${pricing.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit high-value confirmation is required.`
        : null,
    };
  },

  async approveConfirmation(
    userId: string,
    confirmationId: string,
    options?: { highValueConfirmed?: boolean }
  ) {
    if (!confirmationId) {
      throw new AppError(400, "CONFIRMATION_REQUIRED", "A valid confirmationId is required.");
    }

    return prisma.$transaction(async (tx) => {
      const confirmation = await tx.orderConfirmation.findUnique({
        where: { id: confirmationId },
      });

      if (!confirmation || confirmation.userId !== userId) {
        throw new AppError(
          403,
          "INVALID_CONFIRMATION",
          "Confirmation ID is invalid or does not belong to the authenticated user."
        );
      }
      if (confirmation.consumedAt !== null) {
        throw new AppError(
          409,
          "CONFIRMATION_ALREADY_USED",
          "Confirmation ID has already been consumed."
        );
      }
      if (confirmation.expiresAt <= new Date()) {
        throw new AppError(
          400,
          "CONFIRMATION_EXPIRED",
          "Confirmation ID has expired. Please preview again."
        );
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        include: { addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] } },
      });
      if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found");

      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          restaurant: true,
          items: { include: { dish: true }, orderBy: { dishId: "asc" } },
        },
      });
      if (!cart || !cart.restaurant || cart.items.length === 0) {
        throw new AppError(400, "EMPTY_CART", "Cart is empty.");
      }
      if (
        cart.id !== confirmation.cartId ||
        cart.version !== confirmation.cartVersion ||
        cart.restaurantId !== confirmation.restaurantId
      ) {
        throw new AppError(
          409,
          "CART_MODIFIED",
          "Cart has changed since preview_order. Please run preview_order again."
        );
      }
      if (!cart.restaurant.isOpen) {
        throw new AppError(400, "RESTAURANT_CLOSED", "Restaurant is currently closed.");
      }

      for (const item of cart.items) {
        const safety = checkDishSafety(item.dish, user.diet, user.allergens);
        if (!safety.safe) {
          throw new AppError(400, "SAFETY_VIOLATION", safety.reasons.join(" "), {
            reasons: safety.reasons,
          });
        }
      }

      const defaultAddr = user.addresses[0];
      if (!defaultAddr) {
        throw new AppError(400, "LOCATION_REQUIRED", "A default delivery address is required.");
      }
      const subtotal = cart.items.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
      const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
      const eta = calculateEta(
        maxPrep,
        cart.restaurant.lat,
        cart.restaurant.lng,
        defaultAddr.lat,
        defaultAddr.lng
      );
      const pricing = calculatePricing(subtotal, eta.distanceKm);
      if (pricing.total !== confirmation.total) {
        throw new AppError(
          409,
          "CART_MODIFIED",
          "Order total changed since preview_order. Please run preview_order again."
        );
      }

      if (confirmation.requiresHighValueAck && options?.highValueConfirmed !== true) {
        throw new AppError(
          400,
          "HIGH_VALUE_CONFIRMATION_REQUIRED",
          `Order total ₹${confirmation.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit highValueConfirmed=true confirmation is required.`
        );
      }

      const approvedAt = new Date();
      const updated = await tx.orderConfirmation.update({
        where: { id: confirmation.id },
        data: {
          approvedAt,
          highValueApproved: confirmation.requiresHighValueAck
            ? Boolean(options?.highValueConfirmed)
            : confirmation.highValueApproved,
        },
      });

      return {
        confirmationId: updated.id,
        approvalStatus: "APPROVED",
        approvedAt: approvedAt.toISOString(),
        total: updated.total,
        etaMinutes: updated.etaMinutes,
        requiresHighValueAck: updated.requiresHighValueAck,
        highValueApproved: updated.highValueApproved,
      };
    });
  },

  async placeOrder(
    userId: string,
    input: { confirmationId: string; highValueConfirmed?: boolean; addressId?: string }
  ) {
    if (!input.confirmationId) {
      throw new AppError(
        400,
        "CONFIRMATION_REQUIRED",
        "A valid confirmationId from preview_order is required before placing an order."
      );
    }

    const order = await prisma.$transaction(async (tx) => {
      const confirmation = await tx.orderConfirmation.findUnique({
        where: { id: input.confirmationId },
      });

      if (!confirmation || confirmation.userId !== userId) {
        throw new AppError(
          403,
          "INVALID_CONFIRMATION",
          "Confirmation ID is invalid or does not belong to the authenticated user."
        );
      }

      if (confirmation.consumedAt !== null) {
        throw new AppError(
          409,
          "CONFIRMATION_ALREADY_USED",
          "Confirmation ID has already been consumed."
        );
      }

      if (confirmation.expiresAt <= new Date()) {
        throw new AppError(400, "CONFIRMATION_EXPIRED", "Confirmation ID has expired. Please preview again.");
      }

      if (confirmation.requireExplicitApproval && !confirmation.approvedAt) {
        throw new AppError(
          403,
          "APPROVAL_REQUIRED",
          "Explicit user approval is required before placing an order. Approve this confirmation via POST /api/orders/confirmations/:confirmationId/approve (or click Approve Order in the UI) — AI text alone cannot approve an order."
        );
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        include: {
          addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
        },
      });
      if (!user) throw new AppError(404, "USER_NOT_FOUND", "User not found");

      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          restaurant: true,
          items: {
            include: { dish: true },
            orderBy: { dishId: "asc" },
          },
        },
      });

      if (!cart || !cart.restaurant || cart.items.length === 0) {
        throw new AppError(400, "EMPTY_CART", "Cart is empty.");
      }

      if (
        cart.id !== confirmation.cartId ||
        cart.version !== confirmation.cartVersion ||
        cart.restaurantId !== confirmation.restaurantId
      ) {
        throw new AppError(
          409,
          "CART_MODIFIED",
          "Cart has changed since preview_order. Please run preview_order again."
        );
      }

      if (!cart.restaurant.isOpen) {
        throw new AppError(400, "RESTAURANT_CLOSED", "Restaurant is currently closed.");
      }

      for (const item of cart.items) {
        const safety = checkDishSafety(item.dish, user.diet, user.allergens);
        if (!safety.safe) {
          throw new AppError(400, "SAFETY_VIOLATION", safety.reasons.join(" "), {
            reasons: safety.reasons,
          });
        }
      }

      if (
        confirmation.requiresHighValueAck &&
        (input.highValueConfirmed !== true ||
          (confirmation.requireExplicitApproval && !confirmation.highValueApproved))
      ) {
        throw new AppError(
          400,
          "HIGH_VALUE_CONFIRMATION_REQUIRED",
          `Order total ₹${confirmation.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit high-value confirmation (highValueConfirmed=true) is required.`
        );
      }

      // Atomic consumption of confirmation ID
      const consumed = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmation.id,
          userId,
          consumedAt: null,
          ...(confirmation.requireExplicitApproval ? { approvedAt: { not: null } } : {}),
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });

      if (consumed.count !== 1) {
        throw new AppError(
          409,
          "CONFIRMATION_CONFLICT",
          "Confirmation ID could not be consumed atomically."
        );
      }

      let selectedAddress = user.addresses[0] ?? null;
      if (input.addressId) {
        const owned = user.addresses.find((a) => a.id === input.addressId);
        if (!owned) {
          throw new AppError(
            403,
            "INVALID_ADDRESS",
            "Requested delivery address does not belong to the authenticated user."
          );
        }
        selectedAddress = owned;
      }

      const orderId = `ORD-${randomBytes(4).toString("hex").toUpperCase()}`;
      const createdOrder = await tx.order.create({
        data: {
          id: orderId,
          userId,
          restaurantId: cart.restaurant.id,
          addressId: selectedAddress?.id ?? null,
          confirmationId: confirmation.id,
          status: "PLACED",
          subtotal: confirmation.subtotal,
          tax: confirmation.tax,
          deliveryFee: confirmation.deliveryFee,
          total: confirmation.total,
          etaMinutes: confirmation.etaMinutes,
          deliveryAddressText: selectedAddress
            ? `${selectedAddress.street}, ${selectedAddress.city}`
            : `Central Hub, ${cart.restaurant.city}`,
          items: {
            create: cart.items.map((item) => ({
              dishId: item.dishId,
              dishName: item.dish.name,
              unitPrice: item.dish.price,
              quantity: item.quantity,
            })),
          },
          statusHistory: {
            create: {
              status: "PLACED",
              note: "Order placed and sent to restaurant",
            },
          },
        },
        include: {
          restaurant: true,
          items: true,
          statusHistory: { orderBy: { createdAt: "asc" } },
        },
      });

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null, version: { increment: 1 } },
      });

      return createdOrder;
    });

    scheduleOrderLifecycle(order.id);
    return order;
  },

  async listOrders(userId: string) {
    return prisma.order.findMany({
      where: { userId },
      include: {
        restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async trackOrder(userId: string, orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!order || order.userId !== userId) {
      throw new AppError(404, "ORDER_NOT_FOUND", `Order ${orderId} not found`);
    }
    return order;
  },

  async cancelOrder(userId: string, orderId: string, reason?: string) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.userId !== userId) {
      throw new AppError(404, "ORDER_NOT_FOUND", `Order ${orderId} not found`);
    }
    if (order.status === "CANCELLED") {
      throw new AppError(400, "ALREADY_CANCELLED", "Order is already cancelled");
    }
    if (order.status === "OUT_FOR_DELIVERY" || order.status === "DELIVERED") {
      throw new AppError(
        400,
        "CANNOT_CANCEL",
        `Cannot cancel order in status ${order.status}`
      );
    }

    clearOrderSimulator(orderId);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.orderStatusEvent.create({
        data: {
          orderId,
          status: "CANCELLED",
          note: reason || "Cancelled by user",
        },
      });
      return tx.order.update({
        where: { id: orderId },
        data: { status: "CANCELLED" },
        include: {
          restaurant: { select: { id: true, name: true, city: true } },
          items: true,
          statusHistory: { orderBy: { createdAt: "asc" } },
        },
      });
    });

    return updated;
  },
};
