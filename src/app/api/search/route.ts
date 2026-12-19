// /src/app/api/search/route.ts

import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q')?.trim();
  const latParam = searchParams.get('lat');
  const lonParam = searchParams.get('lon');

  if (!query) {
    return NextResponse.json({ error: 'Missing search query' }, { status: 400 });
  }

  const headers = {
    'User-Agent': 'JourneyApp/1.0 (dev@journey.app)', // Nominatim requires a User-Agent
  };

  // Optional local viewbox bias (~50 km around user/map center) without excluding the rest of India
  let viewboxParams = '';
  if (latParam && lonParam) {
    const lat = Number(latParam);
    const lon = Number(lonParam);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      const dLat = 0.45;
      const dLon = 0.45 / Math.max(Math.cos((lat * Math.PI) / 180), 0.2);
      viewboxParams = `&viewbox=${encodeURIComponent(`${lon - dLon},${lat + dLat},${lon + dLon},${lat - dLat}`)}&bounded=0`;
    }
  }

  try {
    // 1. Prioritize Indian locations first (countrycodes=in)
    const indiaUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=6&countrycodes=in${viewboxParams}`;
    const indiaRes = await fetch(indiaUrl, { headers });

    if (!indiaRes.ok) {
      const errorText = await indiaRes.text();
      console.error('Nominatim search API error (IN):', errorText);
      return NextResponse.json({ error: 'Failed to fetch suggestions from Nominatim' }, { status: indiaRes.status });
    }

    const indiaData = await indiaRes.json();
    if (Array.isArray(indiaData) && indiaData.length > 0) {
      return NextResponse.json(indiaData);
    }

    // 2. Fallback to global search only if no match exists in India
    const globalUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=6`;
    const globalRes = await fetch(globalUrl, { headers });
    if (!globalRes.ok) {
      const errorText = await globalRes.text();
      console.error('Nominatim search API error (global):', errorText);
      return NextResponse.json({ error: 'Failed to fetch suggestions from Nominatim' }, { status: globalRes.status });
    }

    const globalData = await globalRes.json();
    return NextResponse.json(globalData);
  } catch (err) {
    console.error('Search geocoding failed:', err);
    return NextResponse.json({ error: 'Failed to fetch suggestions' }, { status: 500 });
  }
}
