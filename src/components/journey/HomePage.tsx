
'use client';

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { SidePanel } from './SidePanel';
import { SosButton } from './SosButton';
import { MusicPlayer } from './MusicPlayer';
import { Header } from './Header';
import { LoginDialog } from './LoginDialog';
import { PlacesPanel, getPlaceTitle } from './PlacesPanel';
import { useToast } from "@/hooks/use-toast";
import type { RouteInfo, NearbyPlace, LatLngExpression, LatLng } from '@/types';
import { onAuthStateChanged, User } from "firebase/auth";
import { auth } from '@/lib/firebase';


const MapComponent = dynamic(() => import('@/components/journey/MapComponent'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-muted animate-pulse" />,
});

export function HomePage({ apiKey }: { apiKey: string }) {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [route, setRoute] = useState<LatLngExpression[] | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [originInput, setOriginInput] = useState("");
  const [destinationInput, setDestinationInput] = useState("");

  const [originCoords, setOriginCoords] = useState<[number, number] | null>(null);
  const [destinationCoords, setDestinationCoords] = useState<[number, number] | null>(null);

  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);
  const [isSearchingNearby, setIsSearchingNearby] = useState(false);
  const nearbyAbortRef = useRef<AbortController | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState(false);

  const { toast } = useToast();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);


  const runRouteSearch = async (origin: [number, number], destination: [number, number]) => {
    setIsLoading(true);
    setRoute(null);
    setRouteInfo(null);

    try {
      const response = await fetch('/api/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin, destination }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Could not find a route.');
      }

      if (data.features && data.features.length > 0) {
        const currentRoute = data.features[0];
        const routeCoordinates = currentRoute.geometry.coordinates.map(
          (coord: number[]) => [coord[1], coord[0]] as LatLngExpression
        );
        setRoute(routeCoordinates);

        const { summary } = currentRoute.properties;
        setRouteInfo({
          distance: (summary.distance / 1000).toFixed(1),
          duration: (summary.duration / 60).toFixed(0),
          steps: data.instructions,
          safetyScore: data.safetyScore,
          explanation: data.explanation
        });
        if (!isPanelOpen) setIsPanelOpen(true);
      } else {
        throw new Error(data.error?.message || 'Could not find a route.');
      }
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Route Search Failed',
        description: error.message || 'Could not find a route between the specified locations. Please try again.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearchSubmit = async () => {
    if (!user) {
      setIsLoginDialogOpen(true);
      return;
    }

    if (!originCoords || !destinationCoords) {
      toast({
        variant: 'destructive',
        title: 'Missing information',
        description: 'Please select a valid origin and destination from the suggestions.',
      });
      return;
    }

    setNearbyPlaces([]);
    setActiveCategory(null);
    setSelectedPlaceId(null);
    await runRouteSearch(originCoords, destinationCoords);
  };

  const resolveCurrentLocation = async (): Promise<[number, number] | null> => {
    if (userLocation) {
      return [userLocation.lng, userLocation.lat];
    }
    if (!navigator.geolocation) return null;

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          const L = (await import('leaflet')).default;
          const location = L.latLng(latitude, longitude);
          setUserLocation(location);
          resolve([longitude, latitude]);
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  };

  const handleNavigateToPlace = async (place: NearbyPlace) => {
    if (!user) {
      setIsLoginDialogOpen(true);
      return;
    }

    const current = await resolveCurrentLocation();
    const orig: [number, number] | null = current ?? originCoords;

    if (!orig) {
      toast({
        variant: 'destructive',
        title: 'Location Unavailable',
        description: 'Enable location services or choose an origin to get directions.',
      });
      return;
    }

    if (current) {
      setOriginCoords(current);
      if (!originInput) {
        setOriginInput(`${current[1].toFixed(5)}, ${current[0].toFixed(5)}`);
      }
      toast({
        title: 'Routing from your current location',
        description: `To ${getPlaceTitle(place)}`,
      });
    } else if (originCoords) {
      toast({
        title: 'Using selected origin',
        description: `GPS unavailable; routing from ${originInput.split(',')[0] || 'origin'} to ${getPlaceTitle(place)}.`,
      });
    }

    const dest: [number, number] = [place.lon, place.lat];
    setDestinationInput(getPlaceTitle(place));
    setDestinationCoords(dest);
    setSelectedPlaceId(place.id);
    await runRouteSearch(orig, dest);
  };

  const handleSearchAroundPlace = async (place: NearbyPlace) => {
    const category = activeCategory || 'restaurant';
    setIsSearchingNearby(true);
    setSelectedPlaceId(null);
    setNearbyPlaces([]);
    try {
      const response = await fetch(
        `/api/route?amenity=${encodeURIComponent(category)}&lat=${place.lat}&lon=${place.lon}`
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to fetch nearby places.');
      setNearbyPlaces(Array.isArray(data) ? data : []);
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Search Failed', description: error.message });
    } finally {
      setIsSearchingNearby(false);
    }
  };

  useEffect(() => {
    const getUserLocation = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (position) => {
            const { latitude, longitude } = position.coords;

            const L = (await import('leaflet')).default;
            const location = L.latLng(latitude, longitude);
            setUserLocation(location);
            setOriginCoords([longitude, latitude]);

            try {
              const response = await fetch(`/api/reverse?lat=${latitude}&lon=${longitude}`);

              if (!response.ok) {
                const errorText = await response.text();
                console.error("Reverse geocoding failed with:", errorText);
                throw new Error("Reverse geocoding failed");
              }

              const data = await response.json();
              if (data.display_name) {
                setOriginInput(data.display_name);
              } else {
                setOriginInput(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
              }
            } catch (error) {
              console.error("Error fetching address:", error);
              setOriginInput(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            }
          },
          (error) => {
            console.error("Geolocation error:", error);
            toast({
              variant: "destructive",
              title: "Geolocation Error",
              description: "Could not get your location. Please enable location services.",
            });
          }
        );
      } else {
        toast({
          variant: "destructive",
          title: "Geolocation Error",
          description: "Geolocation is not supported by your browser.",
        });
      }
    }
    getUserLocation();
  }, [toast]);

  const handleClearRoute = () => {
    setRoute(null);
    setRouteInfo(null);
    setNearbyPlaces([]);
  };

  const handleSearchNearby = async (amenity: string) => {
    // Prefer selected origin (e.g., Mysuru) -> GPS location -> destination -> current map center
    const target = originCoords
      ? { lat: originCoords[1], lng: originCoords[0], label: originInput || 'selected origin' }
      : userLocation
        ? { lat: userLocation.lat, lng: userLocation.lng, label: 'your location' }
        : destinationCoords
          ? { lat: destinationCoords[1], lng: destinationCoords[0], label: destinationInput || 'destination' }
          : mapCenter
            ? { lat: mapCenter.lat, lng: mapCenter.lng, label: 'the current map view' }
            : null;

    if (!target) {
      toast({
        variant: "destructive",
        title: "Location Unknown",
        description: "Please enable location services, pick an origin, or pan the map to search nearby.",
      });
      return;
    }

    nearbyAbortRef.current?.abort();
    const controller = new AbortController();
    nearbyAbortRef.current = controller;

    setIsSearchingNearby(true);
    setActiveCategory(amenity);
    setSelectedPlaceId(null);
    setNearbyPlaces([]);

    try {
      const response = await fetch(`/api/route?amenity=${encodeURIComponent(amenity)}&lat=${target.lat}&lon=${target.lng}`, {
        signal: controller.signal,
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch nearby places.');
      }

      const results = Array.isArray(data) ? data : [];
      setNearbyPlaces(results);

      if (results.length === 0) {
        toast({
          title: "No Places Found",
          description: `No matching places found within 5 km of ${target.label.split(',')[0]}.`,
        });
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') return;
      toast({
        variant: 'destructive',
        title: 'Search Failed',
        description: error.message,
      });
      setActiveCategory(null);
    } finally {
      if (nearbyAbortRef.current === controller) {
        setIsSearchingNearby(false);
      }
    }
  };


  if (!apiKey) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background p-4">
        <div className="text-center p-8 border rounded-lg shadow-lg bg-card max-w-md">
          <h2 className="text-2xl font-bold text-primary mb-2">Welcome to Journey</h2>
          <p className="text-muted-foreground mb-4">
            To get started, please add your OpenRouteService API Key to your local environment file.
          </p>
          <div className="bg-secondary p-3 rounded-md text-sm text-left">
            <p className="font-semibold">1. Create a file named <code className="font-mono">.env.local</code></p>
            <p className="mt-2">2. Add the following line to it:</p>
            <code className="block bg-background p-2 rounded-md mt-2 text-sm text-primary font-mono">
              NEXT_PUBLIC_ORS_API_KEY=YOUR_API_KEY
            </code>
            <p className="mt-2 text-xs text-muted-foreground">
              Get a free key from <a href="https://openrouteservice.org/dev/#/signup" target="_blank" rel="noopener noreferrer" className="underline">openrouteservice.org</a>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh w-screen overflow-hidden relative bg-background">
      <MapComponent
        route={route}
        initialCenter={userLocation}
        places={nearbyPlaces}
        activeCategory={activeCategory}
        selectedPlaceId={selectedPlaceId}
        onSelectPlace={(place) => setSelectedPlaceId(place.id)}
        onNavigateToPlace={handleNavigateToPlace}
        onCenterChange={setMapCenter}
      />

      <Header
        onMenuClick={() => setIsPanelOpen(true)}
        onSearchSubmit={handleSearchSubmit}
        onSearchNearby={handleSearchNearby}
        activeCategory={activeCategory}
        isSearchingNearby={isSearchingNearby}
        searchCenter={userLocation ? { lat: userLocation.lat, lng: userLocation.lng } : mapCenter}
        originInput={originInput}
        setOriginInput={setOriginInput}
        setOriginCoords={setOriginCoords}
        destinationInput={destinationInput}
        setDestinationInput={setDestinationInput}
        setDestinationCoords={setDestinationCoords}
        isAuthenticated={!!user}
        onLoginClick={() => setIsLoginDialogOpen(true)}
      />

      <PlacesPanel
        places={nearbyPlaces}
        activeCategory={activeCategory}
        isLoading={isSearchingNearby}
        isRouting={isLoading}
        selectedPlaceId={selectedPlaceId}
        onSelectPlace={(place) => setSelectedPlaceId(place ? place.id : null)}
        onNavigateToPlace={handleNavigateToPlace}
        onSearchAroundPlace={handleSearchAroundPlace}
        onClose={() => {
          setNearbyPlaces([]);
          setActiveCategory(null);
          setSelectedPlaceId(null);
        }}
      />

      <SidePanel
        isOpen={isPanelOpen}
        setIsOpen={setIsPanelOpen}
        routeInfo={routeInfo}
        clearRoute={handleClearRoute}
      />

      <LoginDialog
        isOpen={isLoginDialogOpen}
        setIsOpen={setIsLoginDialogOpen}
      />

      <SosButton />
      <MusicPlayer />
    </div>
  );
}
