import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma } from "./index.js";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDataset() {
  const datasetDir = resolve(process.cwd(), "../../dataset/twiggy_genie_v1");
  const restaurantsPath = resolve(datasetDir, "restaurants.json");
  const dishesPath = resolve(datasetDir, "dishes.json");

  const restaurants: RawRestaurant[] = JSON.parse(readFileSync(restaurantsPath, "utf8"));
  const dishes: RawDish[] = JSON.parse(readFileSync(dishesPath, "utf8"));

  const [existingRestaurants, existingDishes] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
  ]);
  const forceSeed = process.argv.includes("--force");

  if (!forceSeed && existingRestaurants >= restaurants.length && existingDishes >= dishes.length) {
    console.log(`Catalog already seeded (${existingRestaurants} restaurants, ${existingDishes} dishes); skipping bulk upserts.`);
  } else {
    console.log(`Seeding ${restaurants.length} restaurants and ${dishes.length} dishes...`);

    for (const r of restaurants) {
      await prisma.restaurant.upsert({
        where: { id: r.id },
        update: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
        create: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
      });
    }

    // Batch upsert dishes in chunks of 250
    const chunkSize = 250;
    for (let i = 0; i < dishes.length; i += chunkSize) {
      const chunk = dishes.slice(i, i + chunkSize);
      await prisma.$transaction(
        chunk.map((d) =>
          prisma.dish.upsert({
            where: { id: d.id },
            update: {
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: d.allergens ?? [],
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
            create: {
              id: d.id,
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: d.allergens ?? [],
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
          })
        )
      );
    }
  }

  const hashDemoPassword = (password: string) => {
    const salt = randomBytes(16).toString("hex");
    return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
  };

  const demoAccounts = [
    {
      email: "veg-demo@twiggy-genie.local",
      name: "Meera Kapoor (Veg Demo)",
      diet: "veg" as const,
      allergens: ["peanut"],
      city: "Bengaluru",
      street: "Indiranagar 100ft Road, Bengaluru",
      lat: 12.9716,
      lng: 77.6412,
      defaultBudget: 500,
    },
    {
      email: "egg-demo@twiggy-genie.local",
      name: "Rohan Verma (Eggetarian Demo)",
      diet: "egg" as const,
      allergens: ["shellfish"],
      city: "Mumbai",
      street: "Bandra West, Mumbai",
      lat: 19.0596,
      lng: 72.8295,
      defaultBudget: 800,
    },
  ];

  for (const demo of demoAccounts) {
    const existing = await prisma.user.findUnique({ where: { email: demo.email } });
    if (!existing) {
      await prisma.user.create({
        data: {
          email: demo.email,
          passwordHash: hashDemoPassword("demo1234"),
          name: demo.name,
          diet: demo.diet,
          allergens: demo.allergens,
          foodPreferences: [],
          defaultBudget: demo.defaultBudget,
          addresses: {
            create: {
              label: "Home",
              city: demo.city,
              street: demo.street,
              lat: demo.lat,
              lng: demo.lng,
              isDefault: true,
            },
          },
          cart: { create: {} },
        },
      });
    }
  }

  const rCount = await prisma.restaurant.count();
  const dCount = await prisma.dish.count();
  console.log(`Seed complete: ${rCount} restaurants, ${dCount} dishes, 2 demo logins.`);
}

const isDirectRun =
  process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js");

if (isDirectRun) {
  seedDataset()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      console.error(err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
