// Recognize hiring locations, not headquarters. Keep aliases next to the name
// visitors see in the city filter. Unrecognized localities still qualify when
// the source explicitly supplies India as the country.
const cityNames = [
  "Ahmedabad",
  "Bengaluru",
  "Bhubaneswar",
  "Chandigarh",
  "Chennai",
  "Coimbatore",
  "Delhi",
  "Gurugram",
  "Hyderabad",
  "Indore",
  "Jaipur",
  "Kochi",
  "Kolkata",
  "Lucknow",
  "Mumbai",
  "Mysuru",
  "Nagpur",
  "New Delhi",
  "Noida",
  "Pune",
  "Thiruvananthapuram",
  "Vadodara",
  "Visakhapatnam",
];
const cityByAlias = new Map(
  cityNames.map((name) => [name.toLowerCase(), name]),
);
cityByAlias.set("bangalore", "Bengaluru");
cityByAlias.set("gurgaon", "Gurugram");
cityByAlias.set("mysore", "Mysuru");
const cityPattern = new RegExp(
  `\\b(${[...cityByAlias.keys()].sort((a, b) => b.length - a.length).join("|")})\\b`,
  "gi",
);

// A mention in an exclusion or an ambiguous foreign address isn't evidence.
const excluded =
  /\b(?:except|excluding|outside(?: of)?|not (?:in|including))\s+India\b|\bHyderabad,\s*(?:Sindh|Pakistan)\b/i;
export function isIndianPlace(place) {
  return place.code === "IN" && !excluded.test(place.original);
}

export function indianLocations(labels, primaryCountry = "", primaryCity = "") {
  const result = [];
  const originals = [...new Set(labels.filter(Boolean))];
  if (!originals.length && primaryCountry)
    originals.push(primaryCity || primaryCountry);

  for (const [index, original] of originals.entries()) {
    // Lever's country applies to its primary address, not all alternatives.
    const country = index === 0 ? primaryCountry.trim() : "";
    if (country && !/^(?:IN|IND|India)$/i.test(country)) continue;
    if (excluded.test(original)) continue;
    const cities = new Set(
      [...original.matchAll(cityPattern)].map((m) =>
        cityByAlias.get(m[0].toLowerCase()),
      ),
    );
    if (!country && !/\bIndia\b/i.test(original) && !cities.size) continue;
    if (!cities.size) {
      const locality = index === 0 ? primaryCity : "";
      cities.add(cityByAlias.get(locality.toLowerCase()) || locality);
    }
    for (const city of cities) {
      result.push({
        original,
        city,
        country: "India",
        code: "IN",
        region: "Asia-Pacific",
      });
    }
  }
  return result;
}

export function locationLabel(places) {
  const cities = new Set(places.map((p) => p.city).filter(Boolean));
  return [...cities, "India"].join(", ");
}
