import type { MapCollider, MapLandmark, SpeedBreakerDef, SurfaceType } from '../types';

export const WORLD_HALF_EXTENT = 740;
export const PLAYABLE_RADIUS = 680;

// Kalyan Circle & Ghanta Ghar (Clock Tower) center
export const ROUNDABOUT_CENTER_X = 0;
export const ROUNDABOUT_CENTER_Z = 0;
export const ROUNDABOUT_INNER_RADIUS = 13.5;
export const ROUNDABOUT_OUTER_RADIUS = 28.5;

// Piprali Circle Roundabout (North of Coaching Hub, gateway to Nawalgarh Road)
export const PIPRALI_CIRCLE_POS = { x: 0, z: -212 };
export const PIPRALI_INNER_RADIUS = 10.5;
export const PIPRALI_OUTER_RADIUS = 22.5;

// Full Sikar regional anchors
export const RAILWAY_Z = 212;
export const RAILWAY_HALF_SPAN = 420;
export const SABZI_MANDI_POS = { x: -24, z: 98 };
export const BAGIYA_HOTEL_POS = { x: 38, z: -296 };
export const KATRATHAL_POS = { x: 0, z: -372 };
export const UNIVERSITY_GATE_POS = { x: 34, z: -428 };
export const UNIVERSITY_MAIN_POS = { x: 96, z: -428 };
export const KUDAN_POS = { x: -195, z: -542 };
export const HOME_VILLAGE_NAME = '[YOUR VILLAGE NAME]';
export const HOME_VILLAGE_POS = { x: -195, z: -372 };

export interface PetrolPumpDef {
  id: string;
  x: number;
  z: number;
  brand: 'IndianOil' | 'Bharat Petroleum';
  accentColor: number;
  rotationY: number;
}

export const PETROL_PUMPS: PetrolPumpDef[] = [
  { id: 'pump-nawalgarh-1', x: -22, z: -264, brand: 'IndianOil', accentColor: 0xf97316, rotationY: Math.PI / 2 },
  { id: 'pump-nawalgarh-2', x: -22, z: -496, brand: 'Bharat Petroleum', accentColor: 0x16a34a, rotationY: Math.PI / 2 },
  { id: 'pump-nh52', x: 82, z: -22, brand: 'IndianOil', accentColor: 0xf97316, rotationY: 0 },
];

// Major road segments (axis-aligned rectangles for crisp SDF & collision-free driving)
export interface RoadSegment {
  id: string;
  name: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  surface: 'asphalt' | 'dirt';
  orientation: 'ns' | 'ew';
  hasDivider: boolean;
}

export const ROAD_SEGMENTS: RoadSegment[] = [
  // Piprali Road (North - Coaching Hub: PCP, Prince Eduhub, GCI, BVN)
  {
    id: 'piprali-road',
    name: 'Piprali Road',
    xMin: -9.5,
    xMax: 9.5,
    zMin: -194,
    zMax: -24,
    surface: 'asphalt',
    orientation: 'ns',
    hasDivider: true,
  },
  // Station Road & Old Market (South)
  {
    id: 'station-road',
    name: 'Station Road',
    xMin: -8.5,
    xMax: 8.5,
    zMin: 24,
    zMax: 185,
    surface: 'asphalt',
    orientation: 'ns',
    hasDivider: false,
  },
  // NH-52 Highway Stretch (East - High Speed Corridor)
  {
    id: 'nh52-east',
    name: 'NH-52 Jaipur Hwy',
    xMin: 24,
    xMax: 345,
    zMin: -11.5,
    zMax: 11.5,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: true,
  },
  // Fatehpur Link Road (West Paved)
  {
    id: 'fatehpur-west',
    name: 'Fatehpur Road',
    xMin: -120,
    xMax: -24,
    zMin: -8.5,
    zMax: 8.5,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Harsh Nath Desert Off-road Trail (West Extended)
  {
    id: 'harsh-nath-trail',
    name: 'Harsh Nath Trail',
    xMin: -310,
    xMax: -116,
    zMin: -9.5,
    zMax: 9.5,
    surface: 'dirt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Outer North Connector (Piprali Circle -> Jaipur Bypass East)
  {
    id: 'ring-north-e',
    name: 'Piprali Bypass',
    xMin: 18,
    xMax: 215,
    zMin: -220,
    zMax: -204,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Outer East Connector (Piprali Bypass -> NH-52 -> Station Bypass)
  {
    id: 'ring-east',
    name: 'Jaipur Bypass',
    xMin: 199,
    xMax: 215,
    zMin: -220,
    zMax: 185,
    surface: 'asphalt',
    orientation: 'ns',
    hasDivider: false,
  },
  // Outer South Connector (Station Road -> Jaipur Bypass)
  {
    id: 'ring-south-e',
    name: 'Salasar Link',
    xMin: -8.5,
    xMax: 215,
    zMin: 169,
    zMax: 185,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Desert Off-road North-West Loop
  {
    id: 'desert-loop-nw',
    name: 'Shekhawati Dunes',
    xMin: -135,
    xMax: -119,
    zMin: -220,
    zMax: 185,
    surface: 'dirt',
    orientation: 'ns',
    hasDivider: false,
  },
  // Desert Connect North (Piprali Circle -> Dunes West)
  {
    id: 'desert-north',
    name: 'Fatehpur Dunes',
    xMin: -135,
    xMax: -18,
    zMin: -220,
    zMax: -204,
    surface: 'dirt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Desert Connect South
  {
    id: 'desert-south',
    name: 'Dune Track',
    xMin: -135,
    xMax: -8,
    zMin: 169,
    zMax: 185,
    surface: 'dirt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Nawalgarh Road Corridor - Divided highway north from Piprali Circle through Katrathal toward Kudan/Nawalgarh
  {
    id: 'katrathal-road',
    name: 'Nawalgarh Road',
    xMin: -9.5,
    xMax: 9.5,
    zMin: -610,
    zMax: -230,
    surface: 'asphalt',
    orientation: 'ns',
    hasDivider: true,
  },
  // Shekhawati University Campus Approach Road
  {
    id: 'university-spur',
    name: 'University Road',
    xMin: 9,
    xMax: 78,
    zMin: -435,
    zMax: -421,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Katrathal Town Cross Street / Market Square
  {
    id: 'katrathal-market',
    name: 'Katrathal Chowk',
    xMin: -54,
    xMax: 54,
    zMin: -379,
    zMax: -365,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Sikar Gramin / Home Village connecting link road (Katrathal Chowk West -> [YOUR VILLAGE NAME])
  {
    id: 'village-link-road',
    name: 'Village Link Road',
    xMin: -245,
    xMax: -54,
    zMin: -378.5,
    zMax: -365.5,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Dusty rural farm track looping south of Home Village
  {
    id: 'village-farm-track',
    name: 'Sikar Gramin Track',
    xMin: -228,
    xMax: -216,
    zMin: -430,
    zMax: -315,
    surface: 'dirt',
    orientation: 'ns',
    hasDivider: false,
  },
  // Kudan Village Highway Link Road (west off Nawalgarh Road)
  {
    id: 'kudan-road',
    name: 'Kudan Road',
    xMin: -236,
    xMax: -9,
    zMin: -549,
    zMax: -535,
    surface: 'asphalt',
    orientation: 'ew',
    hasDivider: false,
  },
  // Kudan Village Chowk Cross Lane
  {
    id: 'kudan-chowk',
    name: 'Kudan Chowk',
    xMin: -201,
    xMax: -189,
    zMin: -582,
    zMax: -502,
    surface: 'dirt',
    orientation: 'ns',
    hasDivider: false,
  },
  // Sabzi Mandi Open Courtyard off Station Road
  {
    id: 'sabzi-mandi-plaza',
    name: 'Sabzi Mandi',
    xMin: -40,
    xMax: -8.5,
    zMin: 64,
    zMax: 132,
    surface: 'asphalt',
    orientation: 'ns',
    hasDivider: false,
  },
  // Station Road Extension across Sikar Junction Railway Level Crossing
  {
    id: 'station-junction-ext',
    name: 'Sikar Junction Crossing',
    xMin: -8.5,
    xMax: 8.5,
    zMin: 185,
    zMax: 256,
    surface: 'asphalt',
    orientation: 'ns',
    hasDivider: false,
  },
];

export const SPEED_BREAKERS: SpeedBreakerDef[] = [
  { id: 'sb-pip-1', x: 0, z: -72, width: 17.5, depth: 2.2, height: 0.16, axis: 'z' },
  { id: 'sb-pip-2', x: 0, z: -162, width: 17.5, depth: 2.2, height: 0.16, axis: 'z' },
  { id: 'sb-naw-1', x: 0, z: -338, width: 17.5, depth: 2.2, height: 0.16, axis: 'z' },
  { id: 'sb-sta-1', x: 0, z: 68, width: 15.8, depth: 2.2, height: 0.18, axis: 'z' },
  { id: 'sb-sta-2', x: 0, z: 128, width: 15.8, depth: 2.2, height: 0.18, axis: 'z' },
  { id: 'sb-fat-1', x: -64, z: 0, width: 15.8, depth: 2.2, height: 0.16, axis: 'x' },
];

export const MAP_LANDMARKS: MapLandmark[] = [
  { id: 'ghanta-ghar', name: 'Kalyan Circle · Ghanta Ghar', shortName: 'Ghanta Ghar', x: 0, z: 0, color: '#f59e0b' },
  { id: 'piprali', name: 'Piprali Road Coaching Hub', shortName: 'PCP / GCI', x: 0, z: -120, color: '#38bdf8' },
  { id: 'piprali-circle', name: 'Piprali Circle Roundabout', shortName: 'Piprali Cir.', x: 0, z: -212, color: '#0ea5e9' },
  { id: 'bagiya-hotel', name: 'Bagiya Hotel · Nawalgarh Rd', shortName: 'Bagiya Hotel', x: 38, z: -296, color: '#fb923c' },
  { id: 'katrathal', name: 'Katrathal (Karathal) Chowk', shortName: 'Katrathal', x: 0, z: -372, color: '#f97316' },
  { id: 'shekhawati-uni', name: 'Shekhawati University', shortName: 'University', x: 74, z: -428, color: '#06b6d4' },
  { id: 'kudan', name: 'Kudan Village', shortName: 'Kudan', x: -195, z: -542, color: '#a3e635' },
  { id: 'home-village', name: `${HOME_VILLAGE_NAME}, Sikar Gramin`, shortName: 'Village', x: -195, z: -372, color: '#4ade80' },
  { id: 'station', name: 'Station Road Old Market', shortName: 'Station Rd', x: 0, z: 112, color: '#fb7185' },
  { id: 'sabzi-mandi', name: 'Sabzi Mandi Vegetable Market', shortName: 'Mandi', x: -24, z: 98, color: '#22c55e' },
  { id: 'sikar-junction', name: 'Sikar Junction Railway', shortName: 'Junction', x: 0, z: 212, color: '#a78bfa' },
  { id: 'nh52', name: 'NH-52 Jaipur Highway', shortName: 'NH-52', x: 175, z: 0, color: '#34d399' },
  { id: 'dhaba', name: 'Shekhawati Highway Dhaba', shortName: 'Dhaba', x: 265, z: -22, color: '#fbbf24' },
  { id: 'harsh-nath', name: 'Harsh Nath Desert Trail', shortName: 'Harsh Nath', x: -215, z: 0, color: '#d97706' },
];

export interface BuildingDef {
  id: string;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  style: 'coaching' | 'haveli' | 'shop' | 'dhaba' | 'apartment';
  color: string;
  accentColor: string;
  hoardingTitle?: string;
  hoardingSub?: string;
  rotationY?: number;
}

export const CITY_BUILDINGS: BuildingDef[] = [
  // Piprali Road West Side (Sikar Coaching Hub: PCP & Prince Eduhub)
  { id: 'coach-w1', x: -26, z: -56, w: 18, h: 16, d: 24, style: 'coaching', color: '#ede7dc', accentColor: '#2563eb', hoardingTitle: 'SIKAR ACADEMY', hoardingSub: 'IIT-JEE · NEET' },
  { id: 'coach-pcp', x: -28, z: -96, w: 22, h: 24, d: 28, style: 'coaching', color: '#f4efe6', accentColor: '#dc2626', hoardingTitle: 'PCP SIKAR', hoardingSub: 'PRINCE CAREER PIONEER' },
  { id: 'coach-prince', x: -28, z: -144, w: 22, h: 22, d: 28, style: 'coaching', color: '#eef3f8', accentColor: '#1d4ed8', hoardingTitle: 'PRINCE EDUHUB', hoardingSub: 'PRINCE SCHOOL · PIPRALI' },
  { id: 'coach-w4', x: -27, z: -176, w: 16, h: 13, d: 18, style: 'apartment', color: '#e4ddd2', accentColor: '#d97706' },

  // Piprali Road East Side (Sikar Coaching Hub: Gurukripa GCI & BVN School)
  { id: 'coach-e1', x: 27, z: -58, w: 19, h: 20, d: 24, style: 'coaching', color: '#f0e9df', accentColor: '#ea580c', hoardingTitle: 'RAJASTHAN CAREER', hoardingSub: 'NEET · JEE' },
  { id: 'coach-gci', x: 28, z: -98, w: 22, h: 23, d: 26, style: 'coaching', color: '#eaf1f8', accentColor: '#0284c7', hoardingTitle: 'GURUKRIPA (GCI)', hoardingSub: 'CAREER INSTITUTE · SIKAR' },
  { id: 'coach-bvn', x: 28, z: -146, w: 22, h: 19, d: 26, style: 'coaching', color: '#f6f0e4', accentColor: '#0f766e', hoardingTitle: 'BVN SCHOOL', hoardingSub: 'PIPRALI ROAD · SIKAR' },
  { id: 'coach-e4', x: 27, z: -177, w: 16, h: 12, d: 18, style: 'shop', color: '#ead8c0', accentColor: '#b45309' },

  // Station Road West Side (shifted behind Sabzi Mandi courtyard so vegetable stalls sit openly along the market)
  { id: 'hav-w1', x: -22, z: 48, w: 15, h: 11, d: 20, style: 'haveli', color: '#d99e75', accentColor: '#9a3412' },
  { id: 'hav-w2', x: -51, z: 76, w: 14, h: 9.5, d: 18, style: 'shop', color: '#e3c099', accentColor: '#b45309', hoardingTitle: 'SABZI MANDI', hoardingSub: 'FRESH PRODUCE' },
  { id: 'hav-w3', x: -52, z: 104, w: 16, h: 13, d: 22, style: 'haveli', color: '#cf8e67', accentColor: '#7c2d12' },
  { id: 'hav-w4', x: -51, z: 136, w: 15, h: 8.5, d: 22, style: 'shop', color: '#dfc6a4', accentColor: '#0f766e', hoardingTitle: 'SIKAR SWEETS', hoardingSub: 'OLD MARKET' },

  // Station Road East Side (Shekhawati Havelis & Old Market)
  { id: 'hav-e1', x: 22, z: 48, w: 15, h: 12, d: 20, style: 'haveli', color: '#d7a278', accentColor: '#9a3412' },
  { id: 'hav-e2', x: 22, z: 78, w: 15, h: 9, d: 20, style: 'shop', color: '#e8cfa6', accentColor: '#be123c', hoardingTitle: 'SHREE CHAI', hoardingSub: 'STATION MARKET' },
  { id: 'hav-e3', x: 23, z: 110, w: 16, h: 14, d: 24, style: 'haveli', color: '#d4946a', accentColor: '#7c2d12' },
  { id: 'hav-e4', x: 22, z: 142, w: 15, h: 9.5, d: 18, style: 'shop', color: '#e0c8a8', accentColor: '#1d4ed8', hoardingTitle: 'KISAN MOTORS', hoardingSub: 'SERVICE & TYRES' },

  // Corner anchors around Kalyan Circle (outside outer radius 28.5!)
  { id: 'kc-ne', x: 35, z: -28, w: 14, h: 12, d: 14, style: 'haveli', color: '#d99e75', accentColor: '#9a3412' },
  { id: 'kc-nw', x: -35, z: -28, w: 14, h: 11, d: 14, style: 'haveli', color: '#e0a97f', accentColor: '#92400e' },
  { id: 'kc-se', x: 35, z: 28, w: 14, h: 11, d: 14, style: 'haveli', color: '#cf8e67', accentColor: '#7c2d12' },
  { id: 'kc-sw', x: -35, z: 28, w: 14, h: 12, d: 14, style: 'haveli', color: '#d89b72', accentColor: '#9a3412' },

  // NH-52 Highway Roadside Dhabas & Commercial
  { id: 'nh-n1', x: 82, z: -34, w: 16, h: 6.5, d: 9, style: 'shop', color: '#e5d3b8', accentColor: '#15803d', hoardingTitle: 'SHREE RAM FUEL', hoardingSub: 'NH-52 HIGHWAY' },
  { id: 'nh-s1', x: 118, z: 27, w: 22, h: 8, d: 14, style: 'dhaba', color: '#d9a773', accentColor: '#ea580c', hoardingTitle: 'SHEKHAWATI DHABA', hoardingSub: 'DAL BATI · CHAI' },
  { id: 'nh-n2', x: 158, z: -28, w: 20, h: 12, d: 16, style: 'apartment', color: '#eae2d6', accentColor: '#0284c7' },
  { id: 'nh-n3', x: 268, z: -28, w: 24, h: 8, d: 16, style: 'dhaba', color: '#d8a26a', accentColor: '#dc2626', hoardingTitle: 'RAJPUTANA DHABA', hoardingSub: 'OPEN 24 HRS' },
  { id: 'nh-s2', x: 280, z: 28, w: 18, h: 10, d: 14, style: 'shop', color: '#e8d7c0', accentColor: '#d97706', hoardingTitle: 'SIKAR PLAZA', hoardingSub: 'JAIPUR ROAD' },

  // Fatehpur Road West edge shops
  { id: 'fat-n1', x: -72, z: -22, w: 16, h: 10, d: 14, style: 'haveli', color: '#d6996e', accentColor: '#7c2d12' },
  { id: 'fat-s1', x: -82, z: 22, w: 16, h: 8, d: 12, style: 'dhaba', color: '#dfc29d', accentColor: '#b45309', hoardingTitle: 'FATEHPUR CHAI', hoardingSub: 'NH-52 LINK' },

  // Nawalgarh Road Corridor: Bagiya Hotel, Petrol Pump Offices & Dhabas
  { id: 'pump-n1-office', x: -34, z: -264, w: 9, h: 5.5, d: 12, style: 'shop', color: '#f1ede6', accentColor: '#ea580c' },
  { id: 'bagiya-hotel', x: 42, z: -296, w: 22, h: 12, d: 30, style: 'haveli', color: '#f1dcc0', accentColor: '#c2410c', hoardingTitle: 'BAGIYA HOTEL', hoardingSub: 'RESORT · NAWALGARH RD' },
  { id: 'kat-w1', x: -26, z: -316, w: 18, h: 8.5, d: 20, style: 'dhaba', color: '#e7d0b0', accentColor: '#c2410c', hoardingTitle: 'SHEKHAWATI RASOI', hoardingSub: 'NAWALGARH HIGHWAY' },
  { id: 'kat-e2', x: 26, z: -334, w: 18, h: 11, d: 18, style: 'apartment', color: '#e9e1d5', accentColor: '#0284c7' },

  // Katrathal (Karathal) Town Market
  { id: 'kat-w2', x: -28, z: -396, w: 20, h: 10, d: 16, style: 'shop', color: '#ead8be', accentColor: '#15803d', hoardingTitle: 'KATRATHAL BAZAAR', hoardingSub: 'BUS STAND' },
  { id: 'kat-w4', x: -26, z: -446, w: 18, h: 13, d: 22, style: 'coaching', color: '#f0ebe2', accentColor: '#0284c7', hoardingTitle: 'UNI HOSTEL HUB', hoardingSub: 'KATRATHAL' },
  { id: 'pump-n2-office', x: -34, z: -496, w: 9, h: 5.5, d: 12, style: 'shop', color: '#eef4ef', accentColor: '#16a34a' },
  { id: 'naw-n-dhaba', x: 26, z: -504, w: 20, h: 8, d: 18, style: 'dhaba', color: '#dfba8d', accentColor: '#dc2626', hoardingTitle: 'NAWALGARH DHABA', hoardingSub: 'FAMILY RESTAURANT' },

  // Pandit Deendayal Upadhyaya Shekhawati University Campus (East of Nawalgarh Road)
  { id: 'uni-admin', x: 98, z: -428, w: 24, h: 16, d: 44, style: 'haveli', color: '#edd4b2', accentColor: '#9a3412', hoardingTitle: 'SHEKHAWATI UNI', hoardingSub: 'ADMIN BLOCK' },
  { id: 'uni-north', x: 76, z: -468, w: 42, h: 14, d: 18, style: 'coaching', color: '#f4efe6', accentColor: '#0f766e', hoardingTitle: 'SCIENCE & LAW', hoardingSub: 'ACADEMIC BLOCK' },
  { id: 'uni-south', x: 76, z: -392, w: 40, h: 12, d: 16, style: 'coaching', color: '#efe9df', accentColor: '#1d4ed8', hoardingTitle: 'CENTRAL LIBRARY', hoardingSub: 'PDU UNIVERSITY' },

  // Kudan Village Local Shops near Chowk
  { id: 'kudan-shop-1', x: -168, z: -562, w: 14, h: 6.5, d: 12, style: 'shop', color: '#ead2b0', accentColor: '#15803d', hoardingTitle: 'KUDAN BAZAAR', hoardingSub: 'SIKAR GRAMIN' },
  { id: 'kudan-shop-2', x: -214, z: -522, w: 13, h: 6, d: 11, style: 'dhaba', color: '#e2bd91', accentColor: '#ea580c', hoardingTitle: 'KUDAN CHAI', hoardingSub: 'BUS STAND' },

  // Home Village Local Landmark Shop
  { id: 'village-chaupal', x: -176, z: -392, w: 14, h: 6.5, d: 12, style: 'haveli', color: '#e5b98e', accentColor: '#b45309', hoardingTitle: 'GRAM CHAUPAL', hoardingSub: 'SIKAR GRAMIN' },
];

// Build collision list from Ghanta Ghar + Piprali Circle pedestals + all buildings
export const MAP_COLLIDERS: MapCollider[] = [
  {
    x: ROUNDABOUT_CENTER_X,
    z: ROUNDABOUT_CENTER_Z,
    halfW: 11.5,
    halfD: 11.5,
    radius: 12.2,
    kind: 'monument',
  },
  {
    x: PIPRALI_CIRCLE_POS.x,
    z: PIPRALI_CIRCLE_POS.z,
    halfW: 9,
    halfD: 9,
    radius: 9.8,
    kind: 'monument',
  },
  ...CITY_BUILDINGS.map((b) => ({
    x: b.x,
    z: b.z,
    halfW: b.w * 0.5,
    halfD: b.d * 0.5,
    kind: 'building' as const,
  })),
];

export interface SignboardDef {
  x: number;
  z: number;
  rotationY: number;
  lines: string[];
  kind: 'gantry' | 'pole';
}

export const HIGHWAY_SIGNS: SignboardDef[] = [
  // Kalyan Circle North Gantry
  { x: 0, z: -34, rotationY: 0, lines: ['↑ PIPRALI CIRCLE · PCP · GCI', '← FATEHPUR   NH-52 JAIPUR →'], kind: 'gantry' },
  // Piprali Circle Approach Gantry
  { x: 0, z: -188, rotationY: 0, lines: ['↑ NAWALGARH RD · KATRATHAL 8 KM', '← KUDAN 14 KM   JAIPUR BYPASS →'], kind: 'gantry' },
  // Katrathal Junction Direction Gantry (user-specified directional board!)
  { x: 0, z: -356, rotationY: 0, lines: ['↑ KATRATHAL 8 KM  |  ← KUDAN 14 KM', '→ PIPRALI CIRCLE  |  ↓ NAWALGARH RD'], kind: 'gantry' },
  // Nawalgarh Road North / Kudan Turn Gantry
  { x: 0, z: -524, rotationY: 0, lines: ['↑ NAWALGARH · 24 KM', '← KUDAN 14 KM   ↓ SIKAR CITY'], kind: 'gantry' },
  // NH-52 East Highway Gantries
  { x: 56, z: 0, rotationY: Math.PI / 2, lines: ['JAIPUR NH-52  114 KM', '↑ SALASAR / RING ROAD'], kind: 'gantry' },
  { x: 180, z: 0, rotationY: Math.PI / 2, lines: ['← SIKAR CITY   JAIPUR →', 'NH-52 EXPRESSWAY'], kind: 'gantry' },
  // Roadside Pole Signs
  { x: -38, z: -10.5, rotationY: -Math.PI / 2, lines: ['FATEHPUR  52 KM', 'HARSH NATH HILLS ↑'], kind: 'pole' },
  { x: 11, z: 36, rotationY: Math.PI, lines: ['STATION RD · MANDI', 'SIKAR JUNCTION · 1 KM'], kind: 'pole' },
  { x: 12, z: -292, rotationY: 0, lines: ['BAGIYA HOTEL · RESORT →', 'NAWALGARH ROAD'], kind: 'pole' },
  { x: 12, z: -414, rotationY: 0, lines: ['SHEKHAWATI UNIVERSITY →', 'KATRATHAL · 1 KM'], kind: 'pole' },
  { x: -64, z: -362, rotationY: -Math.PI / 2, lines: [`← ${HOME_VILLAGE_NAME}`, 'SIKAR GRAMIN · 2 KM'], kind: 'pole' },
  { x: 130, z: -13, rotationY: Math.PI / 2, lines: ['SIKAR', 'WELCOME TO SHEKHAWATI'], kind: 'pole' },
];

export function getSurfaceAt(x: number, z: number): SurfaceType {
  // Check speed breakers first
  for (let i = 0; i < SPEED_BREAKERS.length; i++) {
    const sb = SPEED_BREAKERS[i];
    const hw = sb.axis === 'z' ? sb.width * 0.5 : sb.depth * 0.5;
    const hd = sb.axis === 'z' ? sb.depth * 0.5 : sb.width * 0.5;
    if (Math.abs(x - sb.x) <= hw && Math.abs(z - sb.z) <= hd) {
      return 'speed_breaker';
    }
  }

  // Kalyan Circle roundabout plaza / asphalt ring
  const distSq = x * x + z * z;
  if (distSq <= ROUNDABOUT_INNER_RADIUS * ROUNDABOUT_INNER_RADIUS) {
    return 'plaza';
  }
  if (distSq <= ROUNDABOUT_OUTER_RADIUS * ROUNDABOUT_OUTER_RADIUS) {
    return 'asphalt';
  }

  // Piprali Circle roundabout plaza / asphalt ring
  const pdx = x - PIPRALI_CIRCLE_POS.x;
  const pdz = z - PIPRALI_CIRCLE_POS.z;
  const pDistSq = pdx * pdx + pdz * pdz;
  if (pDistSq <= PIPRALI_INNER_RADIUS * PIPRALI_INNER_RADIUS) {
    return 'plaza';
  }
  if (pDistSq <= PIPRALI_OUTER_RADIUS * PIPRALI_OUTER_RADIUS) {
    return 'asphalt';
  }

  // Check road segments (prefer asphalt over dirt if overlapping)
  let onDirt = false;
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const r = ROAD_SEGMENTS[i];
    if (x >= r.xMin && x <= r.xMax && z >= r.zMin && z <= r.zMax) {
      if (r.surface === 'asphalt') return 'asphalt';
      onDirt = true;
    }
  }
  return onDirt ? 'dirt' : 'offroad';
}

export function getZoneNameAt(x: number, z: number): string {
  const dist = Math.hypot(x, z);
  if (dist < 38) return 'Kalyan Circle · Ghanta Ghar';
  const pDist = Math.hypot(x - PIPRALI_CIRCLE_POS.x, z - PIPRALI_CIRCLE_POS.z);
  if (pDist < 30) return 'Piprali Circle';
  if (x > 16 && z < -380 && z > -480) return 'Shekhawati University · Katrathal';
  if (x > 10 && x < 68 && z >= -322 && z <= -270) return 'Bagiya Hotel · Nawalgarh Rd';
  if (x <= -125 && z <= -495 && z >= -590) return 'Kudan Village';
  if (x <= -120 && z <= -310 && z >= -435) return `${HOME_VILLAGE_NAME} · Sikar Gramin`;
  if (z <= -336 && z >= -410 && Math.abs(x) < 62) return 'Katrathal (Karathal) Town';
  if (z < -230 && Math.abs(x) < 48) return 'Nawalgarh Road';
  if (z < -26 && z > -190 && Math.abs(x) < 42) return 'Piprali Road · Coaching Hub';
  if (x < -10 && x > -46 && z >= 62 && z <= 134) return 'Sabzi Mandi · Station Rd';
  if (Math.abs(z - RAILWAY_Z) < 22 && Math.abs(x) < 120) return 'Sikar Junction Railway';
  if (z > 26 && z < 168 && Math.abs(x) < 42) return 'Station Road · Market';
  if (x > 26 && Math.abs(z) < 42) return 'NH-52 Jaipur Hwy';
  if (x < -118 && Math.abs(z) < 40) return 'Harsh Nath Trail';
  if (x < -26 && Math.abs(z) < 40) return 'Fatehpur Road';
  if (z < -185 && z > -230) return 'Piprali Bypass';
  if (z > 158 && z <= 190) return 'Salasar Link';
  if (x > 185) return 'Jaipur Bypass';
  return 'Shekhawati Outskirts';
}

/**
 * Deterministic terrain & road surface elevation.
 * Keeps all city roads flat at y = 0 for crisp tire contact, raises speed breakers smoothly,
 * and adds rolling Rajasthan sand dunes beyond the road corridors.
 */
export function getGroundHeightAt(x: number, z: number): number {
  // Smooth speed breaker bumps
  for (let i = 0; i < SPEED_BREAKERS.length; i++) {
    const sb = SPEED_BREAKERS[i];
    const dx = x - sb.x;
    const dz = z - sb.z;
    const along = sb.axis === 'z' ? dz : dx;
    const across = sb.axis === 'z' ? dx : dz;
    const halfD = sb.depth * 0.5;
    if (Math.abs(across) <= sb.width * 0.5 && Math.abs(along) <= halfD) {
      const t = along / halfD; // -1..1
      return sb.height * Math.cos(t * Math.PI * 0.5);
    }
  }

  // Flat inside city footprint, roundabouts, Bagiya Hotel lawn, University, Kudan & Home Village
  const dist = Math.hypot(x, z);
  if (dist <= 32) return 0;
  if (Math.hypot(x - PIPRALI_CIRCLE_POS.x, z - PIPRALI_CIRCLE_POS.z) <= 28) return 0;
  if (Math.abs(z - RAILWAY_Z) <= 14 && Math.abs(x) <= RAILWAY_HALF_SPAN + 20) return 0;
  if (x >= 10 && x <= 125 && z >= -480 && z <= -380) return 0;
  if (x >= 10 && x <= 62 && z >= -322 && z <= -270) return 0;
  if (x >= -248 && x <= -125 && z >= -590 && z <= -496) return 0;
  if (x >= -270 && x <= -125 && z >= -435 && z <= -310) return 0;

  // Check if near any road corridor so dunes blend gently away from asphalt
  let minRoadDist = 999;
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const r = ROAD_SEGMENTS[i];
    const cx = Math.max(r.xMin - 4, Math.min(x, r.xMax + 4));
    const cz = Math.max(r.zMin - 4, Math.min(z, r.zMax + 4));
    const d = Math.hypot(x - cx, z - cz);
    if (d < minRoadDist) minRoadDist = d;
  }

  // Also keep space around buildings flat
  for (let i = 0; i < CITY_BUILDINGS.length; i++) {
    const b = CITY_BUILDINGS[i];
    const cx = Math.max(b.x - b.w * 0.65, Math.min(x, b.x + b.w * 0.65));
    const cz = Math.max(b.z - b.d * 0.65, Math.min(z, b.z + b.d * 0.65));
    const d = Math.hypot(x - cx, z - cz);
    if (d < minRoadDist) minRoadDist = d;
  }

  if (minRoadDist <= 8) return 0;

  const blend = Math.min(1, (minRoadDist - 8) / 28);
  const smoothBlend = blend * blend * (3 - 2 * blend);

  // Natural rolling Rajasthan desert dunes
  const dune1 = Math.sin(x * 0.016 + z * 0.011) * Math.cos(z * 0.014 - x * 0.009);
  const dune2 = Math.sin(x * 0.038 - z * 0.029) * 0.45;
  const h = (dune1 * 2.4 + dune2 * 1.1 + 1.2) * smoothBlend;
  return Math.max(0, Math.min(5.5, h));
}

/**
 * Push a circular footprint (vehicle or pedestrian) out of colliders and playable boundary.
 */
export function resolveWorldCollision(
  x: number,
  z: number,
  radius: number,
): { x: number; z: number; hit: boolean; nx: number; nz: number } {
  let outX = x;
  let outZ = z;
  let hit = false;
  let nx = 0;
  let nz = 0;

  for (let i = 0; i < MAP_COLLIDERS.length; i++) {
    const c = MAP_COLLIDERS[i];
    if (c.radius !== undefined) {
      const dx = outX - c.x;
      const dz = outZ - c.z;
      const dist = Math.hypot(dx, dz);
      const minDist = c.radius + radius;
      if (dist < minDist) {
        const inv = dist > 0.0001 ? 1 / dist : 1;
        const lnx = dist > 0.0001 ? dx * inv : 0;
        const lnz = dist > 0.0001 ? dz * inv : 1;
        outX = c.x + lnx * minDist;
        outZ = c.z + lnz * minDist;
        hit = true;
        nx = lnx;
        nz = lnz;
      }
    } else {
      const closestX = Math.max(c.x - c.halfW, Math.min(outX, c.x + c.halfW));
      const closestZ = Math.max(c.z - c.halfD, Math.min(outZ, c.z + c.halfD));
      const dx = outX - closestX;
      const dz = outZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const lnx = dx / dist;
          const lnz = dz / dist;
          outX = closestX + lnx * radius;
          outZ = closestZ + lnz * radius;
          nx = lnx;
          nz = lnz;
        } else {
          const penX = c.halfW + radius - Math.abs(outX - c.x);
          const penZ = c.halfD + radius - Math.abs(outZ - c.z);
          if (penX < penZ) {
            const s = outX >= c.x ? 1 : -1;
            outX = c.x + s * (c.halfW + radius);
            nx = s;
            nz = 0;
          } else {
            const s = outZ >= c.z ? 1 : -1;
            outZ = c.z + s * (c.halfD + radius);
            nx = 0;
            nz = s;
          }
        }
        hit = true;
      }
    }
  }

  const rDist = Math.hypot(outX, outZ);
  if (rDist > PLAYABLE_RADIUS) {
    const lnx = -outX / rDist;
    const lnz = -outZ / rDist;
    outX = (outX / rDist) * PLAYABLE_RADIUS;
    outZ = (outZ / rDist) * PLAYABLE_RADIUS;
    hit = true;
    nx = lnx;
    nz = lnz;
  }

  return { x: outX, z: outZ, hit, nx, nz };
}
