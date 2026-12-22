/**
 * Plan My Day Service — Itinerary Generation & Saved Plans Persistence
 * TENZAL Luxury Resort
 *
 * Uses live PostgreSQL `destinations` and `food_items` data to generate
 * tailored Haputale highland itineraries honoring time, budget (LKR),
 * interests, travel mode, and traveller count.
 */

const db = require('../config/db');
const DestinationModel = require('../src/models/destination.model');
const FoodItemModel = require('../src/models/foodItem.model');
const { AppError } = require('../middleware/errorHandler');

const TRAVEL_MODE_COST_PER_STOP_LKR = {
  'tuk-tuk': 1800,
  tuktuk: 1800,
  'private car': 4500,
  car: 4500,
  van: 5500,
  walking: 0,
  walk: 0,
  train: 600,
  scooter: 1400,
};

const INTEREST_CATEGORY_MAP = {
  nature: ['nature', 'waterfalls', 'viewpoints'],
  waterfalls: ['waterfalls', 'nature'],
  viewpoints: ['viewpoints', 'nature'],
  heritage: ['heritage', 'tea estates'],
  culture: ['heritage', 'tea estates'],
  tea: ['tea estates', 'viewpoints'],
  adventure: ['waterfalls', 'nature', 'viewpoints'],
  relaxation: ['heritage', 'viewpoints', 'tea estates'],
  food: ['tea estates', 'heritage', 'viewpoints'],
  photography: ['viewpoints', 'waterfalls', 'nature'],
};

function resolveStopCount(availableTime) {
  const lower = String(availableTime || '').toLowerCase();
  if (lower.includes('2') || lower.includes('short') || lower.includes('quick') || lower.includes('morning')) {
    return 2;
  }
  if (lower.includes('half') || lower.includes('4')) {
    return 2;
  }
  if (lower.includes('multi') || lower.includes('2 day') || lower.includes('weekend')) {
    return 4;
  }
  return 3; // Full day default
}

function getTransportUnitCost(travelMode) {
  const key = String(travelMode || 'Tuk-Tuk').trim().toLowerCase();
  for (const [k, cost] of Object.entries(TRAVEL_MODE_COST_PER_STOP_LKR)) {
    if (key.includes(k)) return cost;
  }
  return 2000;
}

/**
 * Generate a personalized day itinerary using live destinations & food catalog.
 */
async function generatePlan({
  availableTime = 'Full Day',
  budgetLkr = 25000,
  interests = [],
  travelMode = 'Tuk-Tuk',
  travellersCount = 2,
}) {
  const safeTravellers = Math.max(1, Math.min(20, Number(travellersCount) || 1));
  const safeBudget = Math.max(1000, Number(budgetLkr) || 25000);
  const cleanInterests = Array.isArray(interests)
    ? interests.map((i) => String(i).trim()).filter(Boolean)
    : [];

  let destinations = [];
  let foodItems = [];
  if (!db.isMemoryMode()) {
    try {
      destinations = await DestinationModel.findAll({ includeInactive: false });
      foodItems = await FoodItemModel.findAll({ available: 'true' });
    } catch {
      destinations = [];
      foodItems = [];
    }
  }

  // Score destinations by matching user interests
  const preferredCategories = new Set();
  for (const interest of cleanInterests) {
    const key = interest.toLowerCase();
    for (const [ik, cats] of Object.entries(INTEREST_CATEGORY_MAP)) {
      if (key.includes(ik)) {
        cats.forEach((c) => preferredCategories.add(c));
      }
    }
  }

  const scored = destinations.map((d) => {
    const catLower = String(d.category_name || '').toLowerCase();
    const textBlob = `${d.name} ${d.location} ${d.description} ${catLower}`.toLowerCase();
    let score = 1;
    if (preferredCategories.has(catLower)) score += 5;
    for (const interest of cleanInterests) {
      if (textBlob.includes(interest.toLowerCase())) score += 3;
    }
    return { dest: d, score };
  });

  scored.sort((a, b) => b.score - a.score || a.dest.destination_id - b.dest.destination_id);

  const desiredStops = Math.min(resolveStopCount(availableTime), Math.max(1, scored.length));
  const selectedDestinations = scored.slice(0, desiredStops).map((s) => s.dest);

  const transportPerStop = getTransportUnitCost(travelMode);
  const timeSlots = ['08:00 AM', '11:00 AM', '02:30 PM', '05:00 PM'];
  const itinerary = [];
  let estimatedTotal = 0;

  selectedDestinations.forEach((dest, idx) => {
    const entryFeePerPerson = dest.category_name === 'Heritage' || dest.category_name === 'Tea Estates' ? 1000 : 500;
    const stopTransport = transportPerStop;
    const stopCost = stopTransport + entryFeePerPerson * safeTravellers;
    estimatedTotal += stopCost;

    itinerary.push({
      step: idx + 1,
      type: 'destination',
      time: timeSlots[idx] || '04:00 PM',
      destination_id: dest.destination_id,
      title: dest.name,
      category: dest.category_name,
      location: dest.location,
      description: dest.description,
      image_url: dest.image_url,
      latitude: dest.latitude,
      longitude: dest.longitude,
      estimated_cost_lkr: stopCost,
    });
  });

  // Add curated resort dining recommendation from live food_items if budget allows or Food interest chosen
  const wantsFood = cleanInterests.some((i) => i.toLowerCase().includes('food') || i.toLowerCase().includes('tea'));
  if (foodItems.length > 0 && (wantsFood || desiredStops >= 2)) {
    const affordable = foodItems
      .filter((f) => Number(f.price) * safeTravellers <= Math.max(4000, safeBudget - estimatedTotal))
      .sort((a, b) => Number(a.price) - Number(b.price));
    const pick = affordable[0] || foodItems[0];
    const mealCost = Math.round(Number(pick.price) * safeTravellers);
    estimatedTotal += mealCost;

    itinerary.push({
      step: itinerary.length + 1,
      type: 'dining',
      time: '01:00 PM',
      item_id: pick.item_id,
      title: `Highland Dining: ${pick.name}`,
      category: pick.category_name || 'Dining',
      location: 'TENZAL Luxury Resort, Haputale',
      description: pick.subtitle || pick.description,
      image_url: pick.image_url,
      latitude: 6.7679,
      longitude: 80.9593,
      estimated_cost_lkr: mealCost,
    });
  }

  const titleInterestPart = cleanInterests.length > 0 ? cleanInterests.slice(0, 2).join(' & ') : 'Haputale Discovery';
  const title = `${availableTime} · ${titleInterestPart}`.slice(0, 150);
  const normalizedDuration = String(availableTime).trim();

  return {
    title,
    duration: normalizedDuration,
    available_time: normalizedDuration,
    budget_lkr: safeBudget,
    interests: cleanInterests,
    travel_mode: String(travelMode).trim(),
    travellers: safeTravellers,
    travellers_count: safeTravellers,
    estimated_total_lkr: estimatedTotal,
    within_budget: estimatedTotal <= safeBudget,
    stop_count: itinerary.length,
    stops: itinerary,
    itinerary,
  };
}

function formatSavedPlanRow(row) {
  if (!row) return null;
  const stops = Array.isArray(row.itinerary) ? row.itinerary : [];
  return {
    ...row,
    duration: row.available_time,
    travellers: row.travellers_count,
    stops,
    itinerary: stops,
  };
}

async function getSavedPlans(userId) {
  const { rows } = await db.query(
    `SELECT *
     FROM saved_plans
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC;`,
    [Number(userId)]
  );
  return rows.map(formatSavedPlanRow);
}

async function savePlan(userId, planData) {
  const {
    title,
    available_time,
    duration,
    budget_lkr,
    interests = [],
    travel_mode,
    travellers_count,
    travellers,
    itinerary,
    stops,
    estimated_total_lkr = 0,
  } = planData;

  const resolvedDuration = available_time || duration || 'Full Day';
  const resolvedTravellers = travellers_count !== undefined ? travellers_count : (travellers !== undefined ? travellers : 1);
  const resolvedItinerary = Array.isArray(itinerary) ? itinerary : (Array.isArray(stops) ? stops : []);

  const { rows } = await db.query(
    `INSERT INTO saved_plans (
       user_id, title, available_time, budget_lkr, interests,
       travel_mode, travellers_count, itinerary, estimated_total_lkr
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
     RETURNING *;`,
    [
      Number(userId),
      String(title).trim().slice(0, 150),
      String(resolvedDuration).trim().slice(0, 50),
      Math.max(1, Math.round(Number(budget_lkr))),
      Array.isArray(interests) ? interests.map((s) => String(s).trim()).filter(Boolean) : [],
      String(travel_mode).trim().slice(0, 50),
      Math.max(1, Math.min(20, Number(resolvedTravellers) || 1)),
      JSON.stringify(resolvedItinerary),
      Math.max(0, Math.round(Number(estimated_total_lkr) || 0)),
    ]
  );

  return formatSavedPlanRow(rows[0]);
}

async function deleteSavedPlan(userId, planId) {
  const { rows } = await db.query(
    'DELETE FROM saved_plans WHERE id = $1 AND user_id = $2 RETURNING id;',
    [Number(planId), Number(userId)]
  );
  if (!rows || rows.length === 0) {
    throw new AppError('Saved plan not found.', 404);
  }
  return { deleted: true, id: rows[0].id };
}

module.exports = {
  generatePlan,
  getSavedPlans,
  savePlan,
  deleteSavedPlan,
};
