// Offline birthplace list: every Tamil Nadu and Kerala district headquarters, Puducherry,
// major Indian cities and common diaspora cities. Coordinates to ~0.01° (a 1 km error
// shifts the ascendant by seconds of time). Set GOOGLE_MAPS_API_KEY to search any place.
import { config } from "./config.ts";

type P = [name: string, district: string, state: string, country: string, lat: number, lon: number, tz?: string];
const IN = "Asia/Kolkata";
const RAW: P[] = [
  // Tamil Nadu (38 districts)
  ["Ariyalur", "Ariyalur", "Tamil Nadu", "IN", 11.14, 79.08], ["Chengalpattu", "Chengalpattu", "Tamil Nadu", "IN", 12.69, 79.98],
  ["Chennai", "Chennai", "Tamil Nadu", "IN", 13.08, 80.27], ["Coimbatore", "Coimbatore", "Tamil Nadu", "IN", 11.02, 76.96],
  ["Cuddalore", "Cuddalore", "Tamil Nadu", "IN", 11.75, 79.75], ["Dharmapuri", "Dharmapuri", "Tamil Nadu", "IN", 12.13, 78.16],
  ["Dindigul", "Dindigul", "Tamil Nadu", "IN", 10.36, 77.98], ["Erode", "Erode", "Tamil Nadu", "IN", 11.34, 77.72],
  ["Kallakurichi", "Kallakurichi", "Tamil Nadu", "IN", 11.74, 78.96], ["Kancheepuram", "Kancheepuram", "Tamil Nadu", "IN", 12.83, 79.70],
  ["Nagercoil", "Kanniyakumari", "Tamil Nadu", "IN", 8.18, 77.41], ["Kanniyakumari", "Kanniyakumari", "Tamil Nadu", "IN", 8.08, 77.54],
  ["Karur", "Karur", "Tamil Nadu", "IN", 10.96, 78.08], ["Krishnagiri", "Krishnagiri", "Tamil Nadu", "IN", 12.52, 78.21],
  ["Hosur", "Krishnagiri", "Tamil Nadu", "IN", 12.74, 77.83], ["Madurai", "Madurai", "Tamil Nadu", "IN", 9.93, 78.12],
  ["Mayiladuthurai", "Mayiladuthurai", "Tamil Nadu", "IN", 11.10, 79.65], ["Nagapattinam", "Nagapattinam", "Tamil Nadu", "IN", 10.77, 79.84],
  ["Namakkal", "Namakkal", "Tamil Nadu", "IN", 11.22, 78.17], ["Ooty (Udhagamandalam)", "Nilgiris", "Tamil Nadu", "IN", 11.41, 76.70],
  ["Perambalur", "Perambalur", "Tamil Nadu", "IN", 11.23, 78.88], ["Pudukkottai", "Pudukkottai", "Tamil Nadu", "IN", 10.38, 78.82],
  ["Ramanathapuram", "Ramanathapuram", "Tamil Nadu", "IN", 9.37, 78.83], ["Rameswaram", "Ramanathapuram", "Tamil Nadu", "IN", 9.29, 79.31],
  ["Ranipet", "Ranipet", "Tamil Nadu", "IN", 12.93, 79.33], ["Salem", "Salem", "Tamil Nadu", "IN", 11.66, 78.15],
  ["Sivaganga", "Sivaganga", "Tamil Nadu", "IN", 9.85, 78.48], ["Karaikudi", "Sivaganga", "Tamil Nadu", "IN", 10.07, 78.78],
  ["Tenkasi", "Tenkasi", "Tamil Nadu", "IN", 8.96, 77.30], ["Thanjavur", "Thanjavur", "Tamil Nadu", "IN", 10.79, 79.14],
  ["Kumbakonam", "Thanjavur", "Tamil Nadu", "IN", 10.96, 79.38], ["Theni", "Theni", "Tamil Nadu", "IN", 10.01, 77.48],
  ["Thoothukudi", "Thoothukudi", "Tamil Nadu", "IN", 8.76, 78.13], ["Tiruchirappalli", "Tiruchirappalli", "Tamil Nadu", "IN", 10.79, 78.70],
  ["Tirunelveli", "Tirunelveli", "Tamil Nadu", "IN", 8.71, 77.76], ["Tirupathur", "Tirupathur", "Tamil Nadu", "IN", 12.50, 78.57],
  ["Tiruppur", "Tiruppur", "Tamil Nadu", "IN", 11.11, 77.34], ["Tiruvallur", "Tiruvallur", "Tamil Nadu", "IN", 13.14, 79.91],
  ["Tiruvannamalai", "Tiruvannamalai", "Tamil Nadu", "IN", 12.23, 79.07], ["Tiruvarur", "Tiruvarur", "Tamil Nadu", "IN", 10.77, 79.64],
  ["Vellore", "Vellore", "Tamil Nadu", "IN", 12.92, 79.13], ["Viluppuram", "Viluppuram", "Tamil Nadu", "IN", 11.94, 79.49],
  ["Virudhunagar", "Virudhunagar", "Tamil Nadu", "IN", 9.58, 77.96], ["Sivakasi", "Virudhunagar", "Tamil Nadu", "IN", 9.45, 77.80],
  ["Pollachi", "Coimbatore", "Tamil Nadu", "IN", 10.66, 77.01],
  // Kerala (14 districts)
  ["Thiruvananthapuram", "Thiruvananthapuram", "Kerala", "IN", 8.52, 76.94], ["Kollam", "Kollam", "Kerala", "IN", 8.89, 76.61],
  ["Pathanamthitta", "Pathanamthitta", "Kerala", "IN", 9.26, 76.79], ["Alappuzha", "Alappuzha", "Kerala", "IN", 9.50, 76.34],
  ["Kottayam", "Kottayam", "Kerala", "IN", 9.59, 76.52], ["Painavu", "Idukki", "Kerala", "IN", 9.85, 76.97],
  ["Thodupuzha", "Idukki", "Kerala", "IN", 9.90, 76.72], ["Kochi (Ernakulam)", "Ernakulam", "Kerala", "IN", 9.98, 76.28],
  ["Thrissur", "Thrissur", "Kerala", "IN", 10.53, 76.21], ["Guruvayur", "Thrissur", "Kerala", "IN", 10.59, 76.04],
  ["Palakkad", "Palakkad", "Kerala", "IN", 10.78, 76.65], ["Malappuram", "Malappuram", "Kerala", "IN", 11.07, 76.07],
  ["Kozhikode", "Kozhikode", "Kerala", "IN", 11.26, 75.78], ["Kalpetta", "Wayanad", "Kerala", "IN", 11.61, 76.08],
  ["Kannur", "Kannur", "Kerala", "IN", 11.87, 75.37], ["Kasaragod", "Kasaragod", "Kerala", "IN", 12.50, 74.99],
  // Puducherry
  ["Puducherry", "Puducherry", "Puducherry", "IN", 11.94, 79.81], ["Karaikal", "Karaikal", "Puducherry", "IN", 10.92, 79.84],
  // Other Indian cities
  ["Bengaluru", "Bengaluru Urban", "Karnataka", "IN", 12.97, 77.59], ["Mysuru", "Mysuru", "Karnataka", "IN", 12.30, 76.64],
  ["Mangaluru", "Dakshina Kannada", "Karnataka", "IN", 12.91, 74.86], ["Hyderabad", "Hyderabad", "Telangana", "IN", 17.39, 78.49],
  ["Visakhapatnam", "Visakhapatnam", "Andhra Pradesh", "IN", 17.69, 83.22], ["Vijayawada", "NTR", "Andhra Pradesh", "IN", 16.51, 80.65],
  ["Tirupati", "Tirupati", "Andhra Pradesh", "IN", 13.63, 79.42], ["Nellore", "Nellore", "Andhra Pradesh", "IN", 14.44, 79.99],
  ["Mumbai", "Mumbai", "Maharashtra", "IN", 19.08, 72.88], ["Pune", "Pune", "Maharashtra", "IN", 18.52, 73.86],
  ["Nagpur", "Nagpur", "Maharashtra", "IN", 21.15, 79.09], ["New Delhi", "New Delhi", "Delhi", "IN", 28.61, 77.21],
  ["Kolkata", "Kolkata", "West Bengal", "IN", 22.57, 88.36], ["Ahmedabad", "Ahmedabad", "Gujarat", "IN", 23.02, 72.57],
  ["Jaipur", "Jaipur", "Rajasthan", "IN", 26.91, 75.79], ["Lucknow", "Lucknow", "Uttar Pradesh", "IN", 26.85, 80.95],
  ["Varanasi", "Varanasi", "Uttar Pradesh", "IN", 25.32, 82.97], ["Bhopal", "Bhopal", "Madhya Pradesh", "IN", 23.26, 77.41],
  ["Chandigarh", "Chandigarh", "Chandigarh", "IN", 30.73, 76.78], ["Patna", "Patna", "Bihar", "IN", 25.59, 85.14],
  ["Bhubaneswar", "Khordha", "Odisha", "IN", 20.30, 85.82], ["Guwahati", "Kamrup Metropolitan", "Assam", "IN", 26.14, 91.74],
  ["Panaji", "North Goa", "Goa", "IN", 15.50, 73.83],
  // Diaspora
  ["Colombo", "Colombo", "Western Province", "LK", 6.93, 79.86, "Asia/Colombo"], ["Jaffna", "Jaffna", "Northern Province", "LK", 9.66, 80.01, "Asia/Colombo"],
  ["Singapore", "Singapore", "Singapore", "SG", 1.35, 103.82, "Asia/Singapore"], ["Kuala Lumpur", "Kuala Lumpur", "Federal Territory", "MY", 3.14, 101.69, "Asia/Kuala_Lumpur"],
  ["Dubai", "Dubai", "Dubai", "AE", 25.20, 55.27, "Asia/Dubai"], ["Abu Dhabi", "Abu Dhabi", "Abu Dhabi", "AE", 24.45, 54.38, "Asia/Dubai"],
  ["Doha", "Doha", "Doha", "QA", 25.29, 51.53, "Asia/Qatar"], ["Muscat", "Muscat", "Muscat", "OM", 23.59, 58.41, "Asia/Muscat"],
  ["Riyadh", "Riyadh", "Riyadh", "SA", 24.71, 46.68, "Asia/Riyadh"], ["Kuwait City", "Al Asimah", "Al Asimah", "KW", 29.38, 47.99, "Asia/Kuwait"],
  ["London", "Greater London", "England", "GB", 51.51, -0.13, "Europe/London"], ["New York", "New York", "New York", "US", 40.71, -74.01, "America/New_York"],
  ["Edison", "Middlesex", "New Jersey", "US", 40.52, -74.41, "America/New_York"], ["Chicago", "Cook", "Illinois", "US", 41.88, -87.63, "America/Chicago"],
  ["Houston", "Harris", "Texas", "US", 29.76, -95.37, "America/Chicago"], ["Dallas", "Dallas", "Texas", "US", 32.78, -96.80, "America/Chicago"],
  ["San Jose", "Santa Clara", "California", "US", 37.34, -121.89, "America/Los_Angeles"], ["Seattle", "King", "Washington", "US", 47.61, -122.33, "America/Los_Angeles"],
  ["Toronto", "Toronto", "Ontario", "CA", 43.65, -79.38, "America/Toronto"], ["Sydney", "Sydney", "New South Wales", "AU", -33.87, 151.21, "Australia/Sydney"],
  ["Melbourne", "Melbourne", "Victoria", "AU", -37.81, 144.96, "Australia/Melbourne"], ["Auckland", "Auckland", "Auckland", "NZ", -36.85, 174.76, "Pacific/Auckland"],
];

export interface Place { name: string; district: string; state: string; country: string; latitude: number; longitude: number; timezone: string; source: string }
export const PLACES: Place[] = RAW.map(([name, district, state, country, latitude, longitude, tz]) => ({ name, district, state, country, latitude, longitude, timezone: tz ?? IN, source: "saptara-offline" }));

export async function searchPlaces(q: string): Promise<Place[]> {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  const local = PLACES.filter((p) => p.name.toLowerCase().includes(s) || p.district.toLowerCase().includes(s))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(s)) - Number(!b.name.toLowerCase().startsWith(s))).slice(0, 12);
  if (local.length || !config.googleMapsKey) return local;
  // Optional: Google Geocoding for anything not in the offline list (timezone defaults by country).
  const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&key=${config.googleMapsKey}`, { signal: AbortSignal.timeout(8000) });
  const j: any = await res.json();
  return (j.results ?? []).slice(0, 5).map((r: any) => {
    const comp = (t: string) => r.address_components.find((c: any) => c.types.includes(t));
    const country = comp("country")?.short_name ?? "IN";
    return { name: r.formatted_address, district: comp("administrative_area_level_3")?.long_name ?? comp("administrative_area_level_2")?.long_name ?? "", state: comp("administrative_area_level_1")?.long_name ?? "",
      country, latitude: r.geometry.location.lat, longitude: r.geometry.location.lng, timezone: country === "IN" ? IN : "UTC", source: "google" };
  });
}

/** Closest town in the offline list (for labelling "times for your location"); null if none within maxKm. */
export function nearestPlace(lat: number, lon: number, maxKm = 60): Place | null {
  let best: Place | null = null, bestKm = Infinity;
  const rad = Math.PI / 180;
  for (const p of PLACES) {
    const dLat = (p.latitude - lat) * rad, dLon = (p.longitude - lon) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(p.latitude * rad) * Math.sin(dLon / 2) ** 2;
    const km = 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (km < bestKm) { bestKm = km; best = p; }
  }
  return bestKm <= maxKm ? best : null;
}
export function validTimeZone(tz: string): boolean {
  if (!/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
}
