export type StoreCategory = 'food' | 'retail' | 'auto' | 'transit' | 'entertainment';

export interface StoreItem {
  id: string;
  name: string;
  price: number;
  desc: string;
  lifeDelta?: number;
  respectDelta?: number;
  demeritDelta?: number;
  boostSec?: number;
}

export interface TorontoStorefront {
  id: string;
  name: string;
  shortLabel: string;
  category: StoreCategory;
  x: number;
  z: number;
  yaw: number;
  color: string;
  accent: string;
  street: string;
  tagline: string;
  items: StoreItem[];
  gigPayout?: number;
  gigLabel?: string;
}

/**
 * Interactive ground-floor venues across downtown Toronto.
 * Positioned along real major streets/plazas so players can pull up or walk in.
 */
export const TORONTO_STOREFRONTS: TorontoStorefront[] = [
  {
    id: 'tim-bremner',
    name: 'Tim Hortons',
    shortLabel: 'TIM HORTONS',
    category: 'food',
    x: -42,
    z: 108,
    yaw: 0,
    color: '#c8102e',
    accent: '#fef2f2',
    street: 'Bremner Blvd',
    tagline: 'Always fresh coffee & Timbits steps from the CN Tower.',
    items: [
      { id: 'dd', name: 'Double-Double (L)', price: 3, desc: '+18 HP · Quick energy boost', lifeDelta: 18, boostSec: 12 },
      { id: 'timbits', name: '20-Pack Timbits', price: 8, desc: '+35 HP · +4 Respect with locals', lifeDelta: 35, respectDelta: 4 },
      { id: 'iced', name: 'Iced Capp', price: 5, desc: '+22 HP · Turbo coffee rush', lifeDelta: 22, boostSec: 18 },
    ],
    gigLabel: 'Coffee Run to King & Bay',
    gigPayout: 45,
  },
  {
    id: 'walmart-spadina',
    name: 'Walmart Supercentre',
    shortLabel: 'WALMART',
    category: 'retail',
    x: -475,
    z: 65,
    yaw: 0.28,
    color: '#0071ce',
    accent: '#ffc220',
    street: 'Spadina Ave',
    tagline: 'Downtown grocery, tech, snacks & everyday essentials.',
    items: [
      { id: 'water', name: '24-Pack Bottled Water', price: 7, desc: '+30 HP hydration stock', lifeDelta: 30 },
      { id: 'dashcam', name: '4K Dashcam Kit', price: 65, desc: '-2 Demerit Pts (clean dispute)', demeritDelta: -2, respectDelta: 5 },
      { id: 'fit', name: 'OVO-Style Hoodie', price: 55, desc: '+15 Respect around the 6ix', respectDelta: 15 },
    ],
    gigLabel: 'Grocery Drop-off to Harbourfront',
    gigPayout: 75,
  },
  {
    id: 'ikea-downtown',
    name: 'IKEA Downtown',
    shortLabel: 'IKEA',
    category: 'retail',
    x: 265,
    z: -115,
    yaw: -0.3,
    color: '#0051ba',
    accent: '#ffda1a',
    street: 'Yonge / Gerrard',
    tagline: 'Swedish flat-packs & iconic downtown meatball bistro.',
    items: [
      { id: 'meatballs', name: 'Swedish Meatballs', price: 11, desc: '+45 HP · Full comfort meal', lifeDelta: 45 },
      { id: 'hotdog', name: '$1.50 Bistro Hot Dog', price: 2, desc: '+12 HP instant snack', lifeDelta: 12 },
      { id: 'blahaj', name: 'Giant Shark Plush', price: 29, desc: '+10 Respect passenger drip', respectDelta: 10 },
    ],
    gigLabel: 'Flat-Pack Delivery to Bremner Condo',
    gigPayout: 95,
  },
  {
    id: 'osmows-front',
    name: "Osmow's Shawarma",
    shortLabel: "OSMOW'S",
    category: 'food',
    x: 118,
    z: -48,
    yaw: -0.3,
    color: '#b91c1c',
    accent: '#fbbf24',
    street: 'Front St W',
    tagline: 'Chicken on the rocks with extra garlic sauce.',
    items: [
      { id: 'rocks', name: 'Chicken on the Rocks', price: 15, desc: '+55 HP · Extra spicy', lifeDelta: 55, respectDelta: 3 },
      { id: 'wrap', name: 'Beef Shawarma Wrap', price: 11, desc: '+40 HP · Late night staple', lifeDelta: 40 },
    ],
    gigLabel: 'Late-Night Shawarma Delivery',
    gigPayout: 55,
  },
  {
    id: 'canadian-tire',
    name: 'Canadian Tire Auto',
    shortLabel: 'CANADIAN TIRE',
    category: 'auto',
    x: -315,
    z: -80,
    yaw: 0.15,
    color: '#c41230',
    accent: '#f8fafc',
    street: 'Front / Spadina',
    tagline: 'Full tune-up, car wash, tires & windshield washer fluid.',
    items: [
      { id: 'wash', name: 'Touchless Car Wash', price: 18, desc: '+8 Respect · Showroom shine', respectDelta: 8 },
      { id: 'tune', name: 'Full Service & Fix', price: 85, desc: '+100 HP · -3 Demerit Pts', lifeDelta: 100, demeritDelta: -3 },
      { id: 'fluid', name: 'Winter Washer Fluid', price: 9, desc: '+5 Respect Toronto ready', respectDelta: 5 },
    ],
    gigLabel: 'Auto Parts Run to Yorkville',
    gigPayout: 80,
  },
  {
    id: 'union-hall',
    name: 'Union Station Food Hall',
    shortLabel: 'UNION STATION',
    category: 'transit',
    x: 120,
    z: 66,
    yaw: 0,
    color: '#0f172a',
    accent: '#84cc16',
    street: 'Front St W',
    tagline: 'GO Transit hub · UP Express · Downtown eateries.',
    items: [
      { id: 'presto', name: 'PRESTO Fare Top-Up', price: 20, desc: '+10 Respect transit commuter', respectDelta: 10 },
      { id: 'ramen', name: 'Kinton Ramen Bowl', price: 19, desc: '+60 HP steaming broth', lifeDelta: 60 },
      { id: 'espresso', name: 'Pilot Espresso', price: 5, desc: '+20 HP · +15s speed rush', lifeDelta: 20, boostSec: 15 },
    ],
    gigLabel: 'GO Passenger Pickup Fare',
    gigPayout: 65,
  },
  {
    id: 'shoppers-king',
    name: 'Shoppers Drug Mart',
    shortLabel: 'SHOPPERS',
    category: 'retail',
    x: -120,
    z: -145,
    yaw: -0.3,
    color: '#da291c',
    accent: '#f8fafc',
    street: 'King St W',
    tagline: '24/7 pharmacy, first aid & snacks.',
    items: [
      { id: 'med', name: 'First-Aid Recovery Kit', price: 25, desc: '+100 HP full restore', lifeDelta: 100 },
      { id: 'energy', name: 'Energy Drink 2-Pack', price: 7, desc: '+20 HP · 18s boost', lifeDelta: 20, boostSec: 18 },
    ],
  },
  {
    id: 'nofrills-queen',
    name: 'No Frills Market',
    shortLabel: 'NO FRILLS',
    category: 'retail',
    x: 345,
    z: -12,
    yaw: -0.3,
    color: '#facc15',
    accent: '#18181b',
    street: 'Lower Sherbourne / Front',
    tagline: "Won't be beat on downtown groceries.",
    items: [
      { id: 'apple', name: 'Ontario Honeycrisp Bag', price: 6, desc: '+28 HP fresh crunch', lifeDelta: 28 },
      { id: 'sushi', name: 'Fresh Bento Box', price: 12, desc: '+42 HP quick lunch', lifeDelta: 42 },
    ],
    gigLabel: 'Produce Courier to St. Lawrence',
    gigPayout: 60,
  },
  {
    id: 'pizza-nova',
    name: 'Pizza Nova',
    shortLabel: 'PIZZA NOVA',
    category: 'food',
    x: -230,
    z: 18,
    yaw: -0.3,
    color: '#00843d',
    accent: '#ed1c24',
    street: 'Front St W',
    tagline: 'Classic Toronto slice & dipping sauce since 1963.',
    items: [
      { id: 'slice', name: 'Pepperoni Slice + Pop', price: 7, desc: '+30 HP hot slice', lifeDelta: 30 },
      { id: 'box', name: 'Party Size Pizza', price: 28, desc: '+80 HP · +6 Respect', lifeDelta: 80, respectDelta: 6 },
    ],
    gigLabel: 'Hot Pizza Delivery to Rogers Centre',
    gigPayout: 50,
  },
  {
    id: 'lcbo-queens',
    name: 'LCBO Harbourfront',
    shortLabel: 'LCBO',
    category: 'retail',
    x: 245,
    z: 185,
    yaw: 0,
    color: '#1e293b',
    accent: '#e5a00d',
    street: 'Queens Quay W',
    tagline: 'Waterfront flagship market & gift shop.',
    items: [
      { id: 'gift', name: 'Host Gift Basket', price: 32, desc: '+14 Respect downtown social', respectDelta: 14 },
      { id: 'soda', name: 'Craft Ginger Beer', price: 6, desc: '+20 HP crisp refresher', lifeDelta: 20 },
    ],
  },
  {
    id: 'scotiabank-merch',
    name: 'Real Sports Apparel',
    shortLabel: 'REAL SPORTS',
    category: 'entertainment',
    x: 34,
    z: 112,
    yaw: 0,
    color: '#b91c1c',
    accent: '#f8fafc',
    street: 'Bremner Blvd',
    tagline: 'Official Raptors & Leafs gear outside Scotiabank Arena.',
    items: [
      { id: 'cap', name: 'Raptors Courtside Cap', price: 38, desc: '+12 Respect game-day look', respectDelta: 12 },
      { id: 'jersey', name: 'Authentic Home Jersey', price: 145, desc: '+30 Respect VIP status', respectDelta: 30 },
    ],
  },
  {
    id: 'stackt-market',
    name: 'Stackt Shipping Market',
    shortLabel: 'STACKT MARKET',
    category: 'entertainment',
    x: -555,
    z: 18,
    yaw: 0.25,
    color: '#0f766e',
    accent: '#fef3c7',
    street: 'Bathurst / Front',
    tagline: 'Pop-up boutiques, street tacos & patios in shipping containers.',
    items: [
      { id: 'taco', name: 'Birria Taco Trio', price: 14, desc: '+48 HP · +5 Respect', lifeDelta: 48, respectDelta: 5 },
      { id: 'matcha', name: 'Iced Matcha Latte', price: 6, desc: '+20 HP · +10s boost', lifeDelta: 20, boostSec: 10 },
    ],
    gigLabel: 'Pop-Up Cargo Run to King West',
    gigPayout: 70,
  },
  {
    id: 'cactus-club',
    name: 'Cactus Club Cafe',
    shortLabel: 'CACTUS CLUB',
    category: 'food',
    x: 52,
    z: -215,
    yaw: -0.3,
    color: '#18181b',
    accent: '#e5a00d',
    street: 'King / Bay',
    tagline: 'Financial District flagship lounge & rooftop patio.',
    items: [
      { id: 'burger', name: 'Feenie Burger', price: 24, desc: '+70 HP · +8 Respect', lifeDelta: 70, respectDelta: 8 },
      { id: 'pasta', name: 'Butternut Squash Ravioli', price: 27, desc: '+75 HP gourmet dinner', lifeDelta: 75 },
    ],
    gigLabel: 'VIP Dinner Run to Financial District',
    gigPayout: 85,
  },
  {
    id: 'ripleys-desk',
    name: "Ripley's Aquarium",
    shortLabel: 'AQUARIUM',
    category: 'entertainment',
    x: -118,
    z: 112,
    yaw: 0,
    color: '#0284c7',
    accent: '#e0f2fe',
    street: 'Bremner Blvd',
    tagline: "Canada's largest indoor aquarium right beside the CN Tower.",
    items: [
      { id: 'ticket', name: 'Timed Entry Pass', price: 42, desc: '+18 Respect & full chill HP', lifeDelta: 100, respectDelta: 18 },
      { id: 'plush', name: 'Manta Ray Souvenir', price: 18, desc: '+6 Respect', respectDelta: 6 },
    ],
  },
];

export interface ActiveGig {
  id: string;
  label: string;
  fromName: string;
  targetX: number;
  targetZ: number;
  targetName: string;
  payout: number;
}

export const GIG_DESTINATIONS: Array<{ name: string; x: number; z: number }> = [
  { name: 'CN Tower Plaza', x: -165, z: 122 },
  { name: 'Union Station Drop-Off', x: 118, z: 62 },
  { name: 'Nathan Phillips Square', x: -15, z: -168 },
  { name: 'Harbourfront Centre', x: 180, z: 205 },
  { name: 'Spadina & King West', x: -495, z: -90 },
  { name: 'Gooderham Flatiron', x: 165, z: -48 },
  { name: 'CIBC Square Bay St', x: 185, z: 105 },
  { name: 'Scotiabank Arena Gate', x: 68, z: 132 },
];

export function pickGigForStore(store: TorontoStorefront, seed: number): ActiveGig | null {
  if (!store.gigLabel || !store.gigPayout) return null;
  const farOptions = GIG_DESTINATIONS.filter((d) => Math.hypot(d.x - store.x, d.z - store.z) > 120);
  const dest = farOptions[Math.abs(seed) % Math.max(1, farOptions.length)] ?? GIG_DESTINATIONS[0];
  return {
    id: `${store.id}-${seed}`,
    label: store.gigLabel,
    fromName: store.name,
    targetX: dest.x,
    targetZ: dest.z,
    targetName: dest.name,
    payout: store.gigPayout,
  };
}
