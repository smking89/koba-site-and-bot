// Play regions shown during onboarding and on the player profile.
export const PLAY_REGIONS = Object.freeze([
  {
    id: "na",
    name: "North America",
    code: "NA",
    hubs: "New York · Miami · Los Angeles",
    note: "US East and West coast hubs for low-latency NA play.",
  },
  {
    id: "eu",
    name: "Europe",
    code: "EU / UK",
    hubs: "Frankfurt · London",
    note: "Central and Western European locations.",
  },
  {
    id: "oce",
    name: "Oceania / Australia",
    code: "OCE / AU",
    hubs: "Sydney",
    note: "Australia and nearby Pacific players.",
  },
  {
    id: "asia-sa",
    name: "Asia & South America",
    code: "ASIA · SA",
    hubs: "Singapore · São Paulo",
    note: "Regional hubs across Asia and South America.",
  },
]);

export const regionById = (id) => PLAY_REGIONS.find((region) => region.id === id) ?? null;
export const regionLabel = (id) => regionById(id)?.name ?? "Not set";
export const regionCode = (id) => regionById(id)?.code ?? "—";
