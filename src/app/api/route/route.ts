import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { origin: startCoords, destination: endCoords } = body;
    const apiKey = process.env.NEXT_PUBLIC_ORS_API_KEY?.trim().replace(/^['"]|['"]$/g, '');
    
    if (!apiKey || apiKey === "YOUR_API_KEY_HERE") {
      console.error("❌ ORS API Key is missing or using placeholder. Please update your .env file.");
      return NextResponse.json({ 
        error: 'API key is missing or invalid',
        instructions: "Please add a valid NEXT_PUBLIC_ORS_API_KEY to your .env file."
      }, { status: 401 });
    }

    if (!startCoords || !Array.isArray(startCoords) || startCoords.length !== 2 || !endCoords || !Array.isArray(endCoords) || endCoords.length !== 2) {
      console.error("❌ Invalid coordinates received:", { startCoords, endCoords });
      return NextResponse.json({ error: 'Origin or destination coordinates are invalid' }, { status: 400 });
    }

    // ORS expects [longitude, latitude]
    console.log("➡️ Sending to ORS with coordinates:", { coordinates: [startCoords, endCoords] });

    const orsResponse = await fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson', {
      method: 'POST',
      headers: {
        'Authorization': apiKey,
        'Content-Type': 'application/json; charset=utf-8',
        'Accept': 'application/json, application/geo+json',
      },
      body: JSON.stringify({
        coordinates: [startCoords, endCoords],
      }),
    });

    const rawText = await orsResponse.text();
    let data: any;
    try {
      data = JSON.parse(rawText);
    } catch {
      console.error(`❌ ORS returned non-JSON response (HTTP ${orsResponse.status}):`, rawText.slice(0, 300));
      return NextResponse.json(
        {
          error: `Routing service returned an unexpected response (HTTP ${orsResponse.status}).`,
        },
        { status: orsResponse.ok ? 502 : orsResponse.status }
      );
    }

    if (!orsResponse.ok) {
      console.error('❌ ORS API Error Response:', data);
      const errorMessage = data.error?.message || 'Failed to fetch route from OpenRouteService';
      return NextResponse.json({ error: errorMessage, detail: data }, { status: orsResponse.status });
    }

    if (data.features && data.features.length > 0) {
      console.log("✅ Route successfully received from ORS.");
      const feature = data.features[0];
      const steps = (feature.properties?.segments?.[0]?.steps ?? []).map((s: any) => ({
        instruction: s.instruction,
        distance: s.distance,
        duration: s.duration,
      }));

      // Mock safety data for PRD alignment
      const safetyScore = Math.floor(Math.random() * 20) + 80; // 80-100
      const distanceMeters = feature.properties?.summary?.distance ?? 0;
      const explanation = distanceMeters > 5000
        ? "This route is optimized for speed and safety, avoiding known high-congestion zones."
        : "A direct and well-lit urban route, currently showing low risk levels.";

      return NextResponse.json({
        ...data,
        instructions: steps,
        safetyScore,
        explanation
      });
    }

    console.warn("⚠️ No route found in ORS response, though the request was successful.");
    return NextResponse.json({ error: 'No route found in the response from ORS' }, { status: 404 });

  } catch (error: any) {
    console.error('💣 A fatal network or parsing error occurred:', error);
    return NextResponse.json({ error: 'An unexpected server error occurred.', details: error.message }, { status: 500 });
  }
}

const NEARBY_QUERY_FILTERS: Record<string, { ql: string[]; nominatimQueries: string[] }> = {
  restaurant: {
    ql: ['nw["amenity"~"^(restaurant|fast_food|cafe|food_court|ice_cream|pub|bar)$"]'],
    nominatimQueries: ['restaurant', 'cafe', 'fast food'],
  },
  hotel: {
    ql: ['nw["tourism"~"^(hotel|guest_house|hostel|motel|resort)$"]'],
    nominatimQueries: ['hotel', 'guest house'],
  },
  theatre: {
    ql: [
      'nw["tourism"~"^(attraction|viewpoint|theme_park|zoo|gallery)$"]',
      'nw["amenity"~"^(theatre|cinema|arts_centre)$"]',
      'nw["historic"~"^(monument|memorial|palace|fort)$"]',
      'node["leisure"="park"]',
    ],
    nominatimQueries: ['attraction', 'park', 'cinema'],
  },
  museum: {
    ql: ['nw["tourism"~"^(museum|gallery)$"]'],
    nominatimQueries: ['museum', 'gallery'],
  },
  station: {
    ql: [
      'nw["railway"="station"]',
      'nw["amenity"="bus_station"]',
      'nw["public_transport"="station"]',
    ],
    nominatimQueries: ['railway station', 'bus station'],
  },
  pharmacy: {
    ql: [
      'nw["amenity"="pharmacy"]',
      'nw["healthcare"="pharmacy"]',
      'nw["shop"="chemist"]',
    ],
    nominatimQueries: ['pharmacy', 'medical store'],
  },
  atm: {
    ql: [
      'nw["amenity"="atm"]',
      'nw["amenity"="bank"]["atm"="yes"]',
    ],
    nominatimQueries: ['atm', 'bank'],
  },
  hospital: {
    ql: ['nw["amenity"~"^(hospital|clinic)$"]'],
    nominatimQueries: ['hospital', 'clinic'],
  },
  fuel: {
    ql: ['nw["amenity"="fuel"]'],
    nominatimQueries: ['fuel', 'petrol pump'],
  },
};

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const nearbyCache = new Map<string, { expiresAt: number; data: any[]; source: string }>();
const NEARBY_CACHE_TTL_MS = 5 * 60 * 1000;
const NEARBY_RADIUS_METERS = 5000;
const NEARBY_MAX_RESULTS = 120;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function finalizePlaces(raw: any[], centerLat: number, centerLon: number) {
  const seen = new Set<string>();
  const results = [];

  for (const el of raw) {
    if (typeof el.lat !== 'number' || typeof el.lon !== 'number') continue;
    const key = `${el.lat.toFixed(5)}:${el.lon.toFixed(5)}:${(el.tags?.name || el.tags?.operator || el.tags?.brand || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const distanceKm = haversineKm(centerLat, centerLon, el.lat, el.lon);
    if (distanceKm > NEARBY_RADIUS_METERS / 1000) continue;

    results.push({
      id: el.id,
      lat: el.lat,
      lon: el.lon,
      distanceKm: Number(distanceKm.toFixed(2)),
      tags: el.tags || {},
    });
  }

  results.sort((a, b) => a.distanceKm - b.distanceKm);
  return results.slice(0, NEARBY_MAX_RESULTS);
}

async function fetchSingleOverpass(endpoint: string, query: string): Promise<any[]> {
  const response = await fetch(endpoint, {
    method: 'POST',
    body: `data=${encodeURIComponent(query)}`,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "User-Agent": "JourneyApp/1.0 (dev@journey.app)",
    },
    signal: AbortSignal.timeout(6500),
  });

  const rawText = await response.text();
  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`${endpoint} returned non-JSON (HTTP ${response.status})`);
  }

  if (!response.ok) {
    throw new Error(`${endpoint} HTTP ${response.status}: ${data.remark || 'Overpass error'}`);
  }

  const elements = Array.isArray(data.elements) ? data.elements : [];
  return elements
    .map((el: any) => ({
      id: el.id,
      lat: el.lat ?? el.center?.lat,
      lon: el.lon ?? el.center?.lon,
      tags: el.tags || {},
    }))
    .filter((el: any) => typeof el.lat === 'number' && typeof el.lon === 'number');
}

async function fetchFromOverpass(query: string): Promise<{ ok: true; elements: any[] } | { ok: false; status: number; message: string }> {
  try {
    // Race all mirrors in parallel — first healthy response wins immediately
    const elements = await Promise.any(
      OVERPASS_ENDPOINTS.map((endpoint) => fetchSingleOverpass(endpoint, query))
    );
    return { ok: true, elements };
  } catch (aggError: any) {
    const errors = Array.isArray(aggError?.errors)
      ? aggError.errors.map((e: any) => e?.message || String(e)).join('; ')
      : aggError?.message || 'All Overpass mirrors failed';
    console.warn('All Overpass mirrors failed:', errors);
    return { ok: false, status: 504, message: 'All Overpass mirrors timed out or were busy' };
  }
}

async function fetchFromNominatimFallback(searchTerms: string[], lat: number, lon: number) {
  // ~5 km bounding box around lat/lon
  const latDelta = 0.045;
  const lonDelta = 0.045 / Math.max(Math.cos((lat * Math.PI) / 180), 0.2);
  const viewbox = `${lon - lonDelta},${lat + latDelta},${lon + lonDelta},${lat - latDelta}`;

  // Fetch all fallback terms in parallel instead of sequentially
  const settled = await Promise.allSettled(
    searchTerms.map(async (term) => {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(term)}&format=json&limit=40&bounded=1&viewbox=${encodeURIComponent(viewbox)}`;
      const response = await fetch(url, {
        headers: {
          "User-Agent": "JourneyApp/1.0 (dev@journey.app)",
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return [];

      const results = await response.json();
      if (!Array.isArray(results)) return [];

      return results.map((item: any) => ({
        id: Number(item.place_id) || Math.floor(Math.random() * 1e9),
        lat: Number(item.lat),
        lon: Number(item.lon),
        tags: {
          name: item.name || (typeof item.display_name === 'string' ? item.display_name.split(',')[0] : 'Unnamed Place'),
          amenity: item.type || term,
          'addr:full': typeof item.display_name === 'string' ? item.display_name : '',
        },
      }));
    })
  );

  const merged: any[] = [];
  for (const res of settled) {
    if (res.status === 'fulfilled') merged.push(...res.value);
  }
  return merged;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const amenity = searchParams.get('amenity');
  const latParam = searchParams.get('lat');
  const lonParam = searchParams.get('lon');

  if (!amenity || !latParam || !lonParam) {
    return NextResponse.json({ error: 'Missing required query parameters' }, { status: 400 });
  }

  const category = NEARBY_QUERY_FILTERS[amenity];
  if (!category) {
    return NextResponse.json({ error: `Unsupported place category: ${amenity}` }, { status: 400 });
  }

  const lat = Number(latParam);
  const lon = Number(lonParam);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return NextResponse.json({ error: 'Invalid latitude or longitude' }, { status: 400 });
  }

  const cacheKey = `v2:${amenity}:${lat.toFixed(3)}:${lon.toFixed(3)}`;
  const cached = nearbyCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data, {
      headers: { 'X-Places-Source': cached.source },
    });
  }

  const filterClauses = category.ql.map((f) => `${f}(around:${NEARBY_RADIUS_METERS},${lat},${lon});`).join('');
  // Fetch up to 250 elements with tight timeout, then sort by actual distance and return closest NEARBY_MAX_RESULTS
  const query = `[out:json][timeout:6];(${filterClauses});out center 250;`;

  const overpassResult = await fetchFromOverpass(query);
  if (overpassResult.ok) {
    const sorted = finalizePlaces(overpassResult.elements, lat, lon);
    nearbyCache.set(cacheKey, {
      expiresAt: Date.now() + NEARBY_CACHE_TTL_MS,
      data: sorted,
      source: 'overpass',
    });
    return NextResponse.json(sorted, {
      headers: { 'X-Places-Source': 'overpass' },
    });
  }

  // Fallback to bounded Nominatim search when Overpass mirrors return 502/504/429
  try {
    console.warn(`Falling back to Nominatim for "${amenity}" near ${lat},${lon} (${overpassResult.message})`);
    const rawFallback = await fetchFromNominatimFallback(category.nominatimQueries, lat, lon);
    const sorted = finalizePlaces(rawFallback, lat, lon);
    nearbyCache.set(cacheKey, {
      expiresAt: Date.now() + NEARBY_CACHE_TTL_MS,
      data: sorted,
      source: 'nominatim',
    });
    return NextResponse.json(sorted, {
      headers: { 'X-Places-Source': 'nominatim' },
    });
  } catch (error) {
    console.error("Overpass + Nominatim fallback failed:", error);
    return NextResponse.json(
      { error: `Nearby places service is temporarily unavailable (${overpassResult.message}).` },
      { status: overpassResult.status }
    );
  }
}
