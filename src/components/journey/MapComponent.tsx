'use client';

import React, { useEffect, useRef, useState } from 'react';
import L, { LatLngExpression, LatLngBounds, LatLng } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { NearbyPlace } from '@/types';
import {
  CATEGORY_META,
  formatDistance,
  getPlaceAddress,
  getPlaceBadges,
  getPlaceSubtitle,
  getPlaceTitle,
} from './PlacesPanel';

import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import iconUrl from 'leaflet/dist/images/marker-icon.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';

const resolveImgSrc = (img: string | { src: string }) =>
  typeof img === 'string' ? img : img.src;

if (typeof window !== 'undefined') {
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: resolveImgSrc(iconRetinaUrl),
    iconUrl: resolveImgSrc(iconUrl),
    shadowUrl: resolveImgSrc(shadowUrl),
  });
}

// Crisp small white SVG glyphs matching each category (Google Maps style)
const CATEGORY_GLYPHS: Record<string, string> = {
  restaurant: `<path d="M7 2v8M5 2v5a2 2 0 0 0 4 0V2M7 10v10M16 2c-1.5 0-2.5 2-2.5 5v4H16v9" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  hotel: `<path d="M3 18v-8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8M3 14h18M7 11v-1a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  theatre: `<path d="M12 2l2.6 5.3L20.5 8l-4.2 4.1 1 5.9L12 15.2 6.7 18l1-5.9L3.5 8l5.9-.7L12 2z" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" fill="none"/>`,
  museum: `<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  station: `<rect x="5" y="3" width="14" height="14" rx="2" stroke="#fff" stroke-width="1.7" fill="none"/><path d="M5 11h14M8 20l2-3M16 20l-2-3" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/>`,
  pharmacy: `<path d="M12 5v14M5 12h14" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
  atm: `<path d="M12 4v16M15.5 7.5c0-1.4-1.6-2.5-3.5-2.5s-3.5 1.1-3.5 2.5S10 10 12 10s3.5 1.1 3.5 2.5S13.9 15 12 15s-3.5-1.1-3.5-2.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" fill="none"/>`,
  hospital: `<path d="M12 5v14M5 12h14" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
  fuel: `<path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M3 20h13M14 9h2a2 2 0 0 1 2 2v5a1 1 0 0 0 2 0V8l-2-2" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createCategoryIcon(
  category: string | null,
  label: string,
  showLabel: boolean,
  isSelected: boolean
) {
  const color = (category && CATEGORY_META[category]?.color) || '#3F51B5';
  const glyph =
    (category && CATEGORY_GLYPHS[category]) ||
    `<circle cx="12" cy="12" r="4" fill="#fff"/>`;

  const labelHtml = showLabel
    ? `<span class="journey-poi-label">${escapeHtml(label)}</span>`
    : '';

  return L.divIcon({
    className: '',
    html: `<div class="journey-poi-marker${isSelected ? ' is-selected' : ''}">
      <div class="journey-poi-dot" style="background:${color}">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24">${glyph}</svg>
      </div>
      ${labelHtml}
    </div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

function buildPopupElement(
  place: NearbyPlace,
  category: string | null,
  onNavigate?: (place: NearbyPlace) => void
): HTMLElement {
  const accentColor = (category && CATEGORY_META[category]?.color) || '#3F51B5';
  const title = getPlaceTitle(place);
  const subtitle = getPlaceSubtitle(place);
  const distance = formatDistance(place.distanceKm);
  const address = getPlaceAddress(place);
  const hours = place.tags?.opening_hours;
  const phone = place.tags?.phone || place.tags?.['contact:phone'];
  const website = place.tags?.website || place.tags?.['contact:website'];
  const badges = getPlaceBadges(place);

  const root = document.createElement('div');
  root.style.minWidth = '210px';
  root.style.maxWidth = '260px';

  const heading = document.createElement('div');
  heading.textContent = title;
  heading.style.fontWeight = '700';
  heading.style.fontSize = '14px';
  heading.style.color = '#111827';
  heading.style.lineHeight = '1.3';
  root.appendChild(heading);

  const metaLine = [subtitle, distance ? `${distance} away` : ''].filter(Boolean).join(' · ');
  if (metaLine) {
    const meta = document.createElement('div');
    meta.textContent = metaLine;
    meta.style.fontSize = '12px';
    meta.style.color = '#4b5563';
    meta.style.marginTop = '2px';
    meta.style.textTransform = 'capitalize';
    root.appendChild(meta);
  }

  if (address) {
    const addrEl = document.createElement('div');
    addrEl.textContent = address;
    addrEl.style.fontSize = '11px';
    addrEl.style.color = '#6b7280';
    addrEl.style.marginTop = '4px';
    root.appendChild(addrEl);
  }

  if (hours) {
    const hrsEl = document.createElement('div');
    hrsEl.textContent = `Hours: ${hours}`;
    hrsEl.style.fontSize = '11px';
    hrsEl.style.color = '#059669';
    hrsEl.style.fontWeight = '500';
    hrsEl.style.marginTop = '4px';
    root.appendChild(hrsEl);
  }

  if (badges.length > 0) {
    const badgeRow = document.createElement('div');
    badgeRow.style.display = 'flex';
    badgeRow.style.flexWrap = 'wrap';
    badgeRow.style.gap = '4px';
    badgeRow.style.marginTop = '6px';
    badges.slice(0, 4).forEach((b) => {
      const chip = document.createElement('span');
      chip.textContent = `✓ ${b}`;
      chip.style.fontSize = '10px';
      chip.style.color = '#047857';
      chip.style.background = '#ecfdf5';
      chip.style.padding = '1px 6px';
      chip.style.borderRadius = '9999px';
      badgeRow.appendChild(chip);
    });
    root.appendChild(badgeRow);
  }

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '6px';
  actions.style.marginTop = '10px';
  actions.style.alignItems = 'center';

  if (onNavigate) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Directions';
    btn.style.background = accentColor;
    btn.style.color = '#ffffff';
    btn.style.border = 'none';
    btn.style.borderRadius = '6px';
    btn.style.padding = '5px 10px';
    btn.style.fontSize = '12px';
    btn.style.fontWeight = '600';
    btn.style.cursor = 'pointer';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onNavigate(place);
    });
    actions.appendChild(btn);
  }

  if (phone) {
    const link = document.createElement('a');
    link.href = `tel:${phone}`;
    link.textContent = 'Call';
    link.style.fontSize = '12px';
    link.style.fontWeight = '500';
    link.style.color = '#1d4ed8';
    link.style.padding = '4px 8px';
    link.style.border = '1px solid #d1d5db';
    link.style.borderRadius = '6px';
    link.style.textDecoration = 'none';
    actions.appendChild(link);
  }

  if (website && /^https?:\/\//i.test(website)) {
    const link = document.createElement('a');
    link.href = website;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Website';
    link.style.fontSize = '12px';
    link.style.fontWeight = '500';
    link.style.color = '#1d4ed8';
    link.style.padding = '4px 8px';
    link.style.border = '1px solid #d1d5db';
    link.style.borderRadius = '6px';
    link.style.textDecoration = 'none';
    actions.appendChild(link);
  }

  if (actions.childNodes.length > 0) {
    root.appendChild(actions);
  }

  return root;
}

type MapComponentProps = {
  route: LatLngExpression[] | null;
  initialCenter: LatLng | null;
  places: NearbyPlace[];
  activeCategory?: string | null;
  selectedPlaceId?: number | null;
  onSelectPlace?: (place: NearbyPlace) => void;
  onNavigateToPlace?: (place: NearbyPlace) => void;
  onCenterChange?: (center: { lat: number; lng: number }) => void;
};

export default function MapComponent({
  route,
  initialCenter,
  places,
  activeCategory = null,
  selectedPlaceId = null,
  onSelectPlace,
  onNavigateToPlace,
  onCenterChange,
}: MapComponentProps) {
  const mapRef = React.useRef<HTMLDivElement>(null);
  const mapInstance = React.useRef<L.Map | null>(null);
  const routePolyline = React.useRef<L.Polyline | null>(null);
  const routeMarkersLayer = React.useRef<L.LayerGroup | null>(null);
  const placesLayer = React.useRef<L.LayerGroup | null>(null);
  const markersById = React.useRef<Map<number, L.Marker>>(new Map());
  const onCenterChangeRef = useRef(onCenterChange);
  const onSelectPlaceRef = useRef(onSelectPlace);
  const onNavigateRef = useRef(onNavigateToPlace);
  const [zoom, setZoom] = useState(13);

  useEffect(() => {
    onCenterChangeRef.current = onCenterChange;
    onSelectPlaceRef.current = onSelectPlace;
    onNavigateRef.current = onNavigateToPlace;
  }, [onCenterChange, onSelectPlace, onNavigateToPlace]);

  useEffect(() => {
    if (mapRef.current && !mapInstance.current) {
      mapInstance.current = L.map(mapRef.current, {
        center: initialCenter || [20.5937, 78.9629],
        zoom: initialCenter ? 13 : 5,
        zoomControl: false,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapInstance.current);

      L.control.zoom({ position: 'bottomright' }).addTo(mapInstance.current);

      routeMarkersLayer.current = L.layerGroup().addTo(mapInstance.current);
      placesLayer.current = L.layerGroup().addTo(mapInstance.current);

      const center = mapInstance.current.getCenter();
      setZoom(mapInstance.current.getZoom());
      onCenterChangeRef.current?.({ lat: center.lat, lng: center.lng });

      mapInstance.current.on('moveend zoomend', () => {
        if (!mapInstance.current) return;
        const c = mapInstance.current.getCenter();
        setZoom(mapInstance.current.getZoom());
        onCenterChangeRef.current?.({ lat: c.lat, lng: c.lng });
      });
    }
  }, []);

  useEffect(() => {
    if (mapInstance.current && initialCenter) {
      mapInstance.current.flyTo(initialCenter, 13);
    }
  }, [initialCenter]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    if (routePolyline.current) {
      routePolyline.current.remove();
      routePolyline.current = null;
    }
    routeMarkersLayer.current?.clearLayers();

    if (route && route.length > 0) {
      routePolyline.current = new L.Polyline(route, {
        color: '#3F51B5',
        weight: 5,
        opacity: 0.9,
      }).addTo(map);

      // Start (user location) green dot & destination red pin
      const startPt = route[0] as [number, number];
      const endPt = route[route.length - 1] as [number, number];
      if (routeMarkersLayer.current) {
        L.circleMarker(startPt, {
          radius: 8,
          fillColor: '#16A34A',
          color: '#FFFFFF',
          weight: 3,
          fillOpacity: 1,
        })
          .bindTooltip('Start (Your location)', { direction: 'top' })
          .addTo(routeMarkersLayer.current);

        L.marker(endPt, {
          icon: L.divIcon({
            className: '',
            html: `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="36" viewBox="0 0 24 30" fill="none">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 8.5 12 18 12 18s12-9.5 12-18C24 5.37 18.63 0 12 0z" fill="#DC2626" stroke="#ffffff" stroke-width="1.5"/>
              <circle cx="12" cy="11" r="4.5" fill="#ffffff"/>
            </svg>`,
            iconSize: [28, 36],
            iconAnchor: [14, 36],
          }),
        })
          .bindTooltip('Destination', { direction: 'top', offset: [0, -30] })
          .addTo(routeMarkersLayer.current);
      }

      const bounds = new LatLngBounds(route as [number, number][]);
      const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
      map.flyToBounds(bounds, {
        paddingTopLeft: isDesktop ? [390, 140] : [50, 130],
        paddingBottomRight: [60, 120],
        maxZoom: 16,
      });
    }
  }, [route]);

  // Fit bounds once whenever a fresh list of places arrives
  useEffect(() => {
    if (!mapInstance.current || !places || places.length === 0) return;
    const validPoints = places
      .filter((p) => p.lat && p.lon)
      .slice(0, 40) // focus view on closest 40 so markers look crisp like Google Maps
      .map((p) => [p.lat, p.lon] as [number, number]);

    if (validPoints.length > 0) {
      const bounds = new LatLngBounds(validPoints);
      const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
      mapInstance.current.flyToBounds(bounds, {
        paddingTopLeft: isDesktop ? [390, 150] : [40, 140],
        paddingBottomRight: [50, 120],
        maxZoom: 15,
      });
    }
  }, [places]);

  // Render category-colored round markers + inline labels (like Google Maps)
  useEffect(() => {
    const layer = placesLayer.current;
    if (!layer) return;

    layer.clearLayers();
    markersById.current.clear();

    if (!places || places.length === 0) return;

    // Show labels on closest places, or more labels as user zooms in
    const labelLimit = zoom >= 16 ? 80 : zoom >= 15 ? 35 : zoom >= 14 ? 18 : 8;

    places.forEach((place, idx) => {
      if (!place.lat || !place.lon) return;

      const title = getPlaceTitle(place);
      const isSelected = selectedPlaceId === place.id;
      const showLabel = isSelected || idx < labelLimit;

      const marker = L.marker([place.lat, place.lon], {
        icon: createCategoryIcon(activeCategory, title, showLabel, isSelected),
        zIndexOffset: isSelected ? 1000 : showLabel ? 200 - idx : 0,
      });

      marker.bindPopup(() =>
        buildPopupElement(place, activeCategory, (p) => onNavigateRef.current?.(p))
      );

      marker.on('click', () => {
        onSelectPlaceRef.current?.(place);
      });

      layer.addLayer(marker);
      markersById.current.set(place.id, marker);
    });
  }, [places, activeCategory, selectedPlaceId, zoom]);

  // Pan & open popup when a place is selected from the side list
  useEffect(() => {
    if (!selectedPlaceId || !mapInstance.current) return;
    const marker = markersById.current.get(selectedPlaceId);
    if (marker) {
      const latLng = marker.getLatLng();
      mapInstance.current.panTo(latLng, { animate: true });
      marker.openPopup();
    }
  }, [selectedPlaceId]);

  return <div ref={mapRef} className="w-full h-full z-0" />;
}
