import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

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

function resolveDatasetDir(): string {
  const candidates = [
    path.resolve(process.cwd(), '1797832421911-twiggy_genie_v1/twiggy_genie_v1'),
    path.resolve(process.cwd(), 'data/twiggy_genie_v1'),
    path.resolve(process.cwd(), 'dataset'),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'restaurants.json')) &&
      fs.existsSync(path.join(dir, 'dishes.json'))
    ) {
      return dir;
    }
  }
  throw new Error(
    `Dataset not found. Checked: ${candidates.join(', ')}`
  );
}

export async function seedDatabase(): Promise<{ restaurants: number; dishes: number }> {
  const datasetDir = resolveDatasetDir();
  const restaurantsRaw: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf8')
  );
  const dishesRaw: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf8')
  );

  console.log(
    `Seeding ${restaurantsRaw.length} restaurants and ${dishesRaw.length} dishes from ${datasetDir}...`
  );

  for (const r of restaurantsRaw) {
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
        isOpen: Boolean(r.is_open),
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
        isOpen: Boolean(r.is_open),
        priceBand: r.price_band,
      },
    });
  }

  // Batch dish upserts inside chunks for speed and transaction safety
  const chunkSize = 100;
  for (let i = 0; i < dishesRaw.length; i += chunkSize) {
    const chunk = dishesRaw.slice(i, i + chunkSize);
    await prisma.$transaction(
      chunk.map((d) =>
        prisma.dish.upsert({
          where: { id: d.id },
          update: {
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: Boolean(d.jain_friendly),
            spiceLevel: d.spice_level,
            allergens: JSON.stringify(Array.isArray(d.allergens) ? d.allergens : []),
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            isAvailable: true,
          },
          create: {
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: Boolean(d.jain_friendly),
            spiceLevel: d.spice_level,
            allergens: JSON.stringify(Array.isArray(d.allergens) ? d.allergens : []),
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            isAvailable: true,
          },
        })
      )
    );
  }

  const restaurants = await prisma.restaurant.count();
  const dishes = await prisma.dish.count();
  console.log(`Seed complete: ${restaurants} restaurants, ${dishes} dishes.`);
  return { restaurants, dishes };
}

// Run when invoked directly
const isMain = process.argv[1]?.includes('seed');
if (isMain) {
  seedDatabase()
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

