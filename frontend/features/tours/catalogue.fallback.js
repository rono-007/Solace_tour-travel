export const tourTypes = [
  {
    slug: "domestic",
    label: "Domestic Tours",
    caption: "Closer to home",
    icon: "compass",
  },
  {
    slug: "international",
    label: "International Tours",
    caption: "Across borders",
    icon: "globe",
  },
  {
    slug: "honeymoon",
    label: "Honeymoon Packages",
    caption: "Time for two",
    icon: "heart",
  },
  {
    slug: "group",
    label: "Group Tours",
    caption: "Better together",
    icon: "users",
  },
  {
    slug: "family",
    label: "Family Tours",
    caption: "Comfortable multi-generation pacing",
    icon: "users",
  },
];

export const destinations = [
  {
    slug: "bali",
    name: "Bali",
    summary: "Quiet mornings above the rice terraces.",
    description:
      "Explore temple courtyards, rice terraces and coastal villages at a relaxed pace.",
    coverImage: { url: "/assets/place-0.webp", alt: "Rice terraces in Bali" },
  },
  {
    slug: "sikkim",
    name: "Sikkim",
    summary: "Monastery courtyards and high mountain roads.",
    description:
      "Discover mountain views and monastery towns, with time to adjust to the altitude.",
    coverImage: {
      url: "/assets/place-1.webp",
      alt: "Monastery with Himalayan mountains in Sikkim",
    },
  },
  {
    slug: "europe",
    name: "Europe",
    summary: "An afternoon along the Thames.",
    description:
      "Combine city walks, cultural landmarks and unhurried afternoons across selected European cities.",
    coverImage: {
      url: "/assets/place-2.webp",
      alt: "London and the River Thames",
    },
  },
  {
    slug: "maldives",
    name: "Maldives",
    summary: "Walk from the palms into the lagoon.",
    description:
      "Make time for lagoon swims, island walks and slow mornings by the sea.",
    coverImage: {
      url: "/assets/place-3.webp",
      alt: "Tropical island and lagoon in the Maldives",
    },
  },
];

const drafts = [
  [
    "bali",
    "bali-discovery-5-days",
    "Bali Discovery",
    "terracotta",
    ["international", "family", "honeymoon", "group"],
    "private",
    [
      "Arrive in Bali",
      "Ubud and the rice terraces",
      "Temples and village walks",
      "Time by the coast",
      "Departure",
    ],
  ],
  [
    "sikkim",
    "sikkim-mountain-escape-5-days",
    "Sikkim Mountain Escape",
    "alpine",
    ["domestic", "group"],
    "private",
    [
      "Arrive in Gangtok",
      "Monasteries and local markets",
      "A mountain day trip",
      "An unhurried day in town",
      "Departure",
    ],
  ],
  [
    "europe",
    "europe-highlights-7-days",
    "Europe Highlights",
    "heritage",
    ["international", "group"],
    "shared",
    [
      "Arrive in London",
      "Explore London",
      "Travel to Paris",
      "Paris landmarks",
      "Neighbourhood walks",
      "A day at your pace",
      "Departure",
    ],
  ],
  [
    "europe",
    "grand-europe-12-days",
    "Grand Europe",
    "solace",
    ["international", "group"],
    "shared",
    [
      "Arrive in London",
      "London landmarks",
      "London at your pace",
      "Travel to Paris",
      "Explore Paris",
      "Museums and gardens",
      "Travel to Switzerland",
      "Lakeside walks",
      "Mountain scenery",
      "Travel to Milan",
      "Explore Milan",
      "Departure",
    ],
  ],
  [
    "maldives",
    "maldives-lagoon-4-days",
    "Maldives Lagoon Escape",
    "lagoon",
    ["international", "honeymoon"],
    "private",
    [
      "Arrive on the island",
      "Lagoon and beach time",
      "A day at your pace",
      "Departure",
    ],
  ],
];

const dayDescriptions = {
  "Ubud and the rice terraces":
    "Spend the day around Ubud, combining a terrace walk with time for local craft shops and a relaxed lunch.",
  "Temples and village walks":
    "Choose a temple visit and a village walk, allowing time for local customs and travel between stops.",
  "Time by the coast":
    "Head towards the coast for beach time and a sunset walk.",
  "Monasteries and local markets":
    "Explore a monastery courtyard and browse Gangtok’s markets at a comfortable pace.",
  "A mountain day trip":
    "Discuss a suitable mountain excursion with your planner. Access may depend on permits, weather and altitude.",
  "An unhurried day in town":
    "Leave space for a café stop, local food and places you would like to revisit.",
  "Explore London":
    "Combine a Thames-side walk with your preferred museums or neighbourhoods.",
  "London landmarks":
    "Build a day around Westminster and the South Bank, with breaks between sightseeing stops.",
  "London at your pace":
    "Choose a museum, a park or a neighbourhood market for a flexible day in the city.",
  "Travel to Paris":
    "Allow time for the journey to Paris, check-in and an evening walk near your accommodation.",
  "Paris landmarks":
    "Plan visits around the Seine and your chosen landmarks, allowing for entry reservations.",
  "Explore Paris":
    "Spend the day exploring Paris, choosing a manageable mix of landmarks and neighbourhood walks.",
  "Neighbourhood walks":
    "Explore local streets, cafés and small shops with time to stop along the way.",
  "Museums and gardens":
    "Choose a museum and a garden visit, checking opening days and ticket requirements.",
  "Travel to Switzerland":
    "Set aside the day for travel and settling into your chosen Swiss base.",
  "Lakeside walks":
    "Enjoy a lakeside promenade and nearby town, with time for a relaxed lunch.",
  "Mountain scenery":
    "Discuss a scenic rail or mountain excursion suited to the season and local conditions.",
  "Travel to Milan":
    "Allow time for the journey to Milan and a short introductory walk after arrival.",
  "Explore Milan":
    "Plan time around the historic centre, with optional galleries and neighbourhood stops.",
  "Lagoon and beach time":
    "Enjoy the beach and lagoon at your own pace. Ask about locally available water activities.",
  "A day at your pace":
    "Keep the day flexible for rest, independent exploring or an optional activity agreed with your planner.",
};

export const plans = drafts.map(
  ([destination, slug, title, themeKey, types, format, days]) => {
    const place = destinations.find((item) => item.slug === destination);
    return {
      id: slug,
      slug,
      destination,
      title,
      themeKey,
      types,
      format,
      days: days.length,
      nights: days.length - 1,
      minTravellers: 1,
      maxTravellers: 50,
      minDepartureTravellers: 2,
      travellerRules: {
        adultsMin: 1,
        childrenAllowed: true,
        infantsAllowed: true,
        countChildrenTowardOccupancy: true,
        countInfantsTowardOccupancy: false,
      },
      summary: place.summary,
      description: place.description,
      coverImage: place.coverImage,
      sample: true,
      canonicalPath: `/tours/${types[0]}/${destination}/${slug}`,
      itinerary: days.map((title, index) => ({
        day: index + 1,
        title,
        description:
          index === 0
            ? "Allow time for arrival, transfers and settling in. Confirm transport and check-in arrangements with Solace."
            : index === days.length - 1
              ? "Leave time for check-out and your onward journey. Confirm departure arrangements when planning your trip."
              : dayDescriptions[title],
      })),
      inclusions: [
        "Suggested daily itinerary",
        "Accommodation and transfer preferences to discuss",
      ],
      exclusions: [
        "Prices, reservations and availability require confirmation",
        "Flights, visas, insurance and activity charges require a separate quote",
      ],
    };
  },
);
