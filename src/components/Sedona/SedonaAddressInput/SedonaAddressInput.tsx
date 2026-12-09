/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

// The guest's Sedona address, searched with Google Places. The flat rate
// covers Sedona and the Village of Oak Creek, so a pick further away than
// that is refused with a message to call.

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "@/lib/googleMaps";

export type SedonaPlace = {
  address: string;
  placeId: string | null;
  lat: number;
  lng: number;
};

// Uptown Sedona. The Village of Oak Creek is about 7 miles south.
const SEDONA = { lat: 34.8697, lng: -111.761 };
const MAX_MILES = 15;

/** Straight-line miles between two points. */
export function milesBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  const R = 3958.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function isInSedonaArea(p: { lat: number; lng: number }) {
  return milesBetween(SEDONA, p) <= MAX_MILES;
}

export default function SedonaAddressInput({
  value,
  onChange,
  onError,
}: {
  value: SedonaPlace | null;
  onChange: (place: SedonaPlace | null) => void;
  onError: (message: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState(value?.address ?? "");
  // Latest callbacks, for the Places listener set up once.
  const handlers = useRef({ onChange, onError });
  useEffect(() => {
    handlers.current = { onChange, onError };
  }, [onChange, onError]);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY;
    if (!key) return;
    let cancelled = false;

    (async () => {
      try {
        await loadGoogleMaps(key);
        const google = (window as any).google;
        const el = inputRef.current;
        if (cancelled || !google?.maps?.places || !el) return;

        const ac = new google.maps.places.Autocomplete(el, {
          fields: ["place_id", "formatted_address", "geometry", "name"],
          componentRestrictions: { country: "us" },
          bounds: {
            north: SEDONA.lat + 0.25,
            south: SEDONA.lat - 0.25,
            east: SEDONA.lng + 0.25,
            west: SEDONA.lng - 0.25,
          },
        });

        ac.addListener("place_changed", () => {
          const place = ac.getPlace();
          const loc = place?.geometry?.location;
          if (!loc || !place?.formatted_address) {
            handlers.current.onChange(null);
            handlers.current.onError(
              "Pick your Sedona address from the suggestions.",
            );
            return;
          }
          const picked: SedonaPlace = {
            address: place.formatted_address,
            placeId: place.place_id ?? null,
            lat: loc.lat(),
            lng: loc.lng(),
          };
          setText(picked.address);
          if (!isInSedonaArea(picked)) {
            handlers.current.onChange(null);
            handlers.current.onError(
              "This flat rate covers homes in Sedona and the Village of Oak Creek. For anywhere else, call (480) 300-6003 for a quote.",
            );
            return;
          }
          handlers.current.onChange(picked);
        });
      } catch {
        // Places didn't load. The field still shows; the form asks for a
        // picked address before going on.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <input
      ref={inputRef}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        // Typing again means the earlier pick no longer matches.
        if (value) onChange(null);
      }}
      onKeyDown={(e) => {
        // Enter picks a suggestion; it shouldn't do anything else here.
        if (e.key === "Enter") e.preventDefault();
      }}
      className='input subheading'
      placeholder='Start typing your Sedona address'
      autoComplete='off'
      aria-label='Your Sedona address'
    />
  );
}
