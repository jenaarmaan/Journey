'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Navigation,
  Phone,
  Globe,
  Clock,
  MapPin,
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Check,
  ArrowLeft,
  Share2,
  Compass,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { NearbyPlace } from '@/types';

export const CATEGORY_META: Record<string, { label: string; color: string }> = {
  restaurant: { label: 'Restaurants', color: '#EA580C' },
  hotel: { label: 'Hotels', color: '#7C3AED' },
  theatre: { label: 'Things to do', color: '#0D9488' },
  museum: { label: 'Museums', color: '#4F46E5' },
  station: { label: 'Transit', color: '#2563EB' },
  pharmacy: { label: 'Pharmacies', color: '#16A34A' },
  atm: { label: 'ATMs', color: '#334155' },
  hospital: { label: 'Hospitals', color: '#DC2626' },
  fuel: { label: 'Fuel', color: '#D97706' },
};

export function getPlaceTitle(place: NearbyPlace): string {
  return (
    place.tags?.name ||
    place.tags?.operator ||
    place.tags?.brand ||
    (place.tags?.amenity ? place.tags.amenity.replace(/_/g, ' ') : 'Unnamed Place')
  );
}

export function getPlaceSubtitle(place: NearbyPlace): string {
  const parts = [
    place.tags?.cuisine,
    place.tags?.amenity || place.tags?.tourism || place.tags?.railway || place.tags?.shop || place.tags?.historic,
  ].filter(Boolean) as string[];
  // Avoid repeating the same word if subtitle equals title
  const raw = parts[0] || '';
  return raw.replace(/[_;]/g, ', ').replace(/\s+/g, ' ').trim();
}

export function getPlaceAddress(place: NearbyPlace): string {
  const t = place.tags || {};
  if (t['addr:full']) {
    const parts = t['addr:full'].split(',').map((s) => s.trim());
    return parts.slice(1, 4).join(', ');
  }
  const parts = [
    [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '),
    t['addr:suburb'] || t['addr:neighbourhood'],
    t['addr:city'],
  ].filter(Boolean);
  return parts.join(', ');
}

export function getPlaceBadges(place: NearbyPlace): string[] {
  const t = place.tags || {};
  const badges: string[] = [];
  if (t.takeaway === 'yes') badges.push('Takeaway');
  if (t.delivery === 'yes') badges.push('Delivery');
  if (t.outdoor_seating === 'yes') badges.push('Outdoor');
  if (t['diet:vegetarian'] === 'only') badges.push('Pure Veg');
  else if (t['diet:vegetarian'] === 'yes') badges.push('Veg options');
  if (t.wheelchair === 'yes') badges.push('Wheelchair');
  if (t.wifi === 'yes' || t.internet_access === 'wlan') badges.push('Wi-Fi');
  if (t.drive_through === 'yes') badges.push('Drive-thru');
  if (t.opening_hours === '24/7') badges.push('Open 24/7');
  return badges;
}

export function formatDistance(distanceKm?: number): string {
  if (distanceKm === undefined) return '';
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m`;
  return `${distanceKm.toFixed(1)} km`;
}

type PlacesPanelProps = {
  places: NearbyPlace[];
  activeCategory: string | null;
  isLoading: boolean;
  isRouting?: boolean;
  selectedPlaceId: number | null;
  onSelectPlace: (place: NearbyPlace | null) => void;
  onNavigateToPlace: (place: NearbyPlace) => void;
  onSearchAroundPlace?: (place: NearbyPlace) => void;
  onClose: () => void;
};

export function PlacesPanel({
  places,
  activeCategory,
  isLoading,
  isRouting = false,
  selectedPlaceId,
  onSelectPlace,
  onNavigateToPlace,
  onSearchAroundPlace,
  onClose,
}: PlacesPanelProps) {
  const { toast } = useToast();
  const [filterText, setFilterText] = useState('');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const itemRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    setFilterText('');
    setIsCollapsed(false);
  }, [activeCategory]);

  useEffect(() => {
    if (selectedPlaceId != null) {
      setIsCollapsed(false);
    }
  }, [selectedPlaceId]);

  const selectedPlace = useMemo(
    () => (selectedPlaceId != null ? places.find((p) => p.id === selectedPlaceId) ?? null : null),
    [places, selectedPlaceId]
  );

  const handleSharePlace = async (place: NearbyPlace) => {
    const title = getPlaceTitle(place);
    const url = `https://www.google.com/maps?q=${place.lat},${place.lon}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(`${title} - ${url}`);
        toast({ title: 'Link copied', description: `${title} location link copied to clipboard.` });
      }
    } catch {
      // User cancelled share dialog
    }
  };

  const filteredPlaces = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return places;
    return places.filter((p) => {
      const hay = [
        getPlaceTitle(p),
        getPlaceSubtitle(p),
        getPlaceAddress(p),
        p.tags?.brand,
        p.tags?.operator,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [places, filterText]);

  const meta = activeCategory ? CATEGORY_META[activeCategory] : null;
  const accentColor = meta?.color || '#3F51B5';
  const showPanel = isLoading || places.length > 0;

  if (!showPanel) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ x: -380, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: -380, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 28 }}
        className="absolute top-[116px] md:top-[132px] left-2 md:left-4 bottom-24 z-10 flex items-start pointer-events-none"
      >
        {!isCollapsed && (
          <div className="pointer-events-auto w-[calc(100vw-4rem)] max-w-[350px] h-full bg-card/95 backdrop-blur-md border border-border/80 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            {/* Panel header */}
            <div className="p-3 border-b border-border/60 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {selectedPlace ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={() => onSelectPlace(null)}
                      aria-label="Back to results"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </Button>
                  ) : (
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: accentColor }}
                    />
                  )}
                  <h2 className="font-semibold text-sm truncate">
                    {selectedPlace ? getPlaceTitle(selectedPlace) : meta?.label || 'Nearby Places'}
                  </h2>
                  {!selectedPlace && !isLoading && (
                    <span className="text-xs text-muted-foreground shrink-0">
                      ({filteredPlaces.length})
                    </span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={onClose}
                  aria-label="Close results"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {!selectedPlace && places.length > 0 && (
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Filter by name, cuisine, area..."
                    className="h-8 pl-8 text-xs bg-background/80"
                  />
                </div>
              )}
            </div>

            {/* Panel body */}
            {isLoading ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground p-6">
                <Loader2 className="h-6 w-6 animate-spin" style={{ color: accentColor }} />
                <span>Searching nearby {meta?.label.toLowerCase() || 'places'}...</span>
              </div>
            ) : selectedPlace ? (
              <ScrollArea className="flex-1">
                {(() => {
                  const title = getPlaceTitle(selectedPlace);
                  const subtitle = getPlaceSubtitle(selectedPlace);
                  const address = getPlaceAddress(selectedPlace);
                  const distance = formatDistance(selectedPlace.distanceKm);
                  const badges = getPlaceBadges(selectedPlace);
                  const phone = selectedPlace.tags?.phone || selectedPlace.tags?.['contact:phone'];
                  const website = selectedPlace.tags?.website || selectedPlace.tags?.['contact:website'];
                  const hours = selectedPlace.tags?.opening_hours;

                  return (
                    <div className="p-4 space-y-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xl font-bold leading-tight">{title}</h3>
                          <span
                            className="h-3 w-3 rounded-full mt-2 shrink-0"
                            style={{ backgroundColor: accentColor }}
                          />
                        </div>
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground mt-1 flex-wrap">
                          {subtitle && <span className="capitalize">{subtitle}</span>}
                          {subtitle && distance && <span>·</span>}
                          {distance && (
                            <span className="text-foreground/90 font-medium">{distance} away</span>
                          )}
                        </div>
                      </div>

                      {/* Primary action row (Google Maps style) */}
                      <div className="flex items-start justify-around gap-2 py-2 border-y border-border/60">
                        <button
                          type="button"
                          disabled={isRouting}
                          onClick={() => onNavigateToPlace(selectedPlace)}
                          className="flex flex-col items-center gap-1.5 group disabled:opacity-60"
                        >
                          <span
                            className="h-11 w-11 rounded-full flex items-center justify-center text-white shadow-md group-hover:brightness-110 transition"
                            style={{ backgroundColor: accentColor }}
                          >
                            {isRouting ? (
                              <Loader2 className="h-5 w-5 animate-spin" />
                            ) : (
                              <Navigation className="h-5 w-5" />
                            )}
                          </span>
                          <span className="text-xs font-medium">Directions</span>
                        </button>

                        {onSearchAroundPlace && (
                          <button
                            type="button"
                            onClick={() => onSearchAroundPlace(selectedPlace)}
                            className="flex flex-col items-center gap-1.5 group"
                          >
                            <span className="h-11 w-11 rounded-full border border-border flex items-center justify-center group-hover:bg-accent transition">
                              <Compass className="h-5 w-5" />
                            </span>
                            <span className="text-xs text-muted-foreground group-hover:text-foreground">
                              Nearby
                            </span>
                          </button>
                        )}

                        {phone && (
                          <a
                            href={`tel:${phone}`}
                            className="flex flex-col items-center gap-1.5 group"
                          >
                            <span className="h-11 w-11 rounded-full border border-border flex items-center justify-center group-hover:bg-accent transition">
                              <Phone className="h-5 w-5" />
                            </span>
                            <span className="text-xs text-muted-foreground group-hover:text-foreground">
                              Call
                            </span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => handleSharePlace(selectedPlace)}
                          className="flex flex-col items-center gap-1.5 group"
                        >
                          <span className="h-11 w-11 rounded-full border border-border flex items-center justify-center group-hover:bg-accent transition">
                            <Share2 className="h-5 w-5" />
                          </span>
                          <span className="text-xs text-muted-foreground group-hover:text-foreground">
                            Share
                          </span>
                        </button>
                      </div>

                      {/* Full-width primary Directions CTA */}
                      <Button
                        className="w-full text-white"
                        style={{ backgroundColor: accentColor }}
                        disabled={isRouting}
                        onClick={() => onNavigateToPlace(selectedPlace)}
                      >
                        {isRouting ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Navigation className="h-4 w-4 mr-2" />
                        )}
                        Directions from current location
                      </Button>

                      {/* Details list */}
                      <div className="space-y-3 text-sm pt-1">
                        {address && (
                          <div className="flex items-start gap-3">
                            <MapPin className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
                            <span className="leading-snug">{address}</span>
                          </div>
                        )}

                        {hours && (
                          <div className="flex items-start gap-3">
                            <Clock className="h-4 w-4 mt-0.5 text-emerald-400 shrink-0" />
                            <span className="text-emerald-400 font-medium">{hours}</span>
                          </div>
                        )}

                        {phone && (
                          <div className="flex items-center gap-3">
                            <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                            <a href={`tel:${phone}`} className="hover:underline">
                              {phone}
                            </a>
                          </div>
                        )}

                        {website && /^https?:\/\//i.test(website) && (
                          <div className="flex items-center gap-3 min-w-0">
                            <Globe className="h-4 w-4 text-muted-foreground shrink-0" />
                            <a
                              href={website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-400 hover:underline truncate"
                            >
                              {website}
                            </a>
                          </div>
                        )}

                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5 shrink-0 opacity-60" />
                          <span className="font-mono">
                            {selectedPlace.lat.toFixed(5)}, {selectedPlace.lon.toFixed(5)}
                          </span>
                        </div>
                      </div>

                      {badges.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-border/60">
                          {badges.map((b) => (
                            <span
                              key={b}
                              className="inline-flex items-center gap-1 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full"
                            >
                              <Check className="h-3 w-3" />
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </ScrollArea>
            ) : (
              <ScrollArea className="flex-1">
                <div className="divide-y divide-border/60">
                  {filteredPlaces.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center p-6">
                      No places match &ldquo;{filterText}&rdquo;.
                    </p>
                  ) : (
                    filteredPlaces.map((place) => {
                      const title = getPlaceTitle(place);
                      const subtitle = getPlaceSubtitle(place);
                      const address = getPlaceAddress(place);
                      const distance = formatDistance(place.distanceKm);
                      const badges = getPlaceBadges(place);
                      const phone = place.tags?.phone || place.tags?.['contact:phone'];
                      const website = place.tags?.website || place.tags?.['contact:website'];
                      const hours = place.tags?.opening_hours;
                      const isSelected = selectedPlaceId === place.id;

                      return (
                        <div
                          key={place.id}
                          ref={(el) => {
                            itemRefs.current[place.id] = el;
                          }}
                          onClick={() => onSelectPlace(place)}
                          className={`p-3 cursor-pointer transition-colors hover:bg-accent/60 ${
                            isSelected ? 'bg-accent/90 ring-1 ring-inset ring-border' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h3 className="font-semibold text-sm leading-snug line-clamp-1">
                                {title}
                              </h3>
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5 flex-wrap">
                                {subtitle && (
                                  <span className="capitalize">{subtitle}</span>
                                )}
                                {subtitle && distance && <span>·</span>}
                                {distance && (
                                  <span className="font-medium text-foreground/80">
                                    {distance}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span
                              className="h-2.5 w-2.5 rounded-full mt-1.5 shrink-0"
                              style={{ backgroundColor: accentColor }}
                            />
                          </div>

                          {address && (
                            <p className="flex items-start gap-1 text-xs text-muted-foreground mt-1.5 line-clamp-1">
                              <MapPin className="h-3 w-3 mt-0.5 shrink-0" />
                              <span>{address}</span>
                            </p>
                          )}

                          {hours && (
                            <p className="flex items-center gap-1 text-xs text-emerald-400 mt-1 line-clamp-1">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>{hours}</span>
                            </p>
                          )}

                          {badges.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {badges.slice(0, 4).map((b) => (
                                <span
                                  key={b}
                                  className="inline-flex items-center gap-0.5 text-[11px] text-emerald-400/90"
                                >
                                  <Check className="h-3 w-3" />
                                  {b}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 mt-2.5">
                            <Button
                              size="sm"
                              className="h-7 px-2.5 text-xs text-white"
                              style={{ backgroundColor: accentColor }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigateToPlace(place);
                              }}
                            >
                              <Navigation className="h-3 w-3 mr-1" />
                              Directions
                            </Button>

                            {phone && (
                              <Button
                                asChild
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <a href={`tel:${phone}`}>
                                  <Phone className="h-3 w-3 mr-1" />
                                  Call
                                </a>
                              </Button>
                            )}

                            {website && /^https?:\/\//i.test(website) && (
                              <Button
                                asChild
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <a href={website} target="_blank" rel="noopener noreferrer">
                                  <Globe className="h-3 w-3 mr-1" />
                                  Site
                                </a>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            )}

            <div className="px-3 py-1.5 border-t border-border/60 text-[10px] text-muted-foreground bg-background/50 shrink-0">
              Data from OpenStreetMap · Ratings &amp; photos require Google Places API
            </div>
          </div>
        )}

        {/* Collapse / expand handle like Google Maps */}
        <button
          type="button"
          onClick={() => setIsCollapsed((c) => !c)}
          aria-label={isCollapsed ? 'Show results panel' : 'Hide results panel'}
          className="pointer-events-auto mt-3 ml-1 h-10 w-6 rounded-r-lg bg-card/95 border border-border/80 shadow-lg flex items-center justify-center hover:bg-accent transition-colors"
        >
          {isCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
