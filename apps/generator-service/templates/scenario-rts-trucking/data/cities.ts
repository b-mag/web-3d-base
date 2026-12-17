/** Major US freight cities (approximate centres). Depots are the fictional carrier's terminals. */
export interface City {
  name: string;
  state: string;
  lon: number;
  lat: number;
  depot?: boolean;
}

export const CITIES: City[] = [
  { name: 'Dallas', state: 'TX', lon: -96.8, lat: 32.78, depot: true },
  { name: 'Houston', state: 'TX', lon: -95.37, lat: 29.76 },
  { name: 'San Antonio', state: 'TX', lon: -98.49, lat: 29.42 },
  { name: 'El Paso', state: 'TX', lon: -106.49, lat: 31.76 },
  { name: 'Amarillo', state: 'TX', lon: -101.83, lat: 35.22 },
  { name: 'Oklahoma City', state: 'OK', lon: -97.52, lat: 35.47 },
  { name: 'Atlanta', state: 'GA', lon: -84.39, lat: 33.75, depot: true },
  { name: 'Jacksonville', state: 'FL', lon: -81.66, lat: 30.33 },
  { name: 'Orlando', state: 'FL', lon: -81.38, lat: 28.54 },
  { name: 'Miami', state: 'FL', lon: -80.19, lat: 25.76 },
  { name: 'Charlotte', state: 'NC', lon: -80.84, lat: 35.23 },
  { name: 'Nashville', state: 'TN', lon: -86.78, lat: 36.16 },
  { name: 'Memphis', state: 'TN', lon: -90.05, lat: 35.15, depot: true },
  { name: 'Birmingham', state: 'AL', lon: -86.8, lat: 33.52 },
  { name: 'New Orleans', state: 'LA', lon: -90.07, lat: 29.95 },
  { name: 'Chicago', state: 'IL', lon: -87.63, lat: 41.88, depot: true },
  { name: 'Indianapolis', state: 'IN', lon: -86.16, lat: 39.77 },
  { name: 'Columbus', state: 'OH', lon: -82.99, lat: 39.96, depot: true },
  { name: 'Cleveland', state: 'OH', lon: -81.69, lat: 41.5 },
  { name: 'Detroit', state: 'MI', lon: -83.05, lat: 42.33 },
  { name: 'St. Louis', state: 'MO', lon: -90.2, lat: 38.63 },
  { name: 'Kansas City', state: 'MO', lon: -94.58, lat: 39.1, depot: true },
  { name: 'Minneapolis', state: 'MN', lon: -93.27, lat: 44.98 },
  { name: 'Omaha', state: 'NE', lon: -95.93, lat: 41.26 },
  { name: 'Denver', state: 'CO', lon: -104.99, lat: 39.74, depot: true },
  { name: 'Salt Lake City', state: 'UT', lon: -111.89, lat: 40.76 },
  { name: 'Albuquerque', state: 'NM', lon: -106.65, lat: 35.08 },
  { name: 'Phoenix', state: 'AZ', lon: -112.07, lat: 33.45 },
  { name: 'Las Vegas', state: 'NV', lon: -115.14, lat: 36.17 },
  { name: 'Los Angeles', state: 'CA', lon: -118.24, lat: 34.05, depot: true },
  { name: 'San Diego', state: 'CA', lon: -117.16, lat: 32.72 },
  { name: 'Sacramento', state: 'CA', lon: -121.49, lat: 38.58 },
  { name: 'Portland', state: 'OR', lon: -122.68, lat: 45.52 },
  { name: 'Seattle', state: 'WA', lon: -122.33, lat: 47.61, depot: true },
  { name: 'Boise', state: 'ID', lon: -116.2, lat: 43.62 },
  { name: 'Pittsburgh', state: 'PA', lon: -79.99, lat: 40.44 },
  { name: 'Philadelphia', state: 'PA', lon: -75.17, lat: 39.95 },
  { name: 'Newark', state: 'NJ', lon: -74.17, lat: 40.74, depot: true },
  { name: 'Baltimore', state: 'MD', lon: -76.61, lat: 39.29 },
  { name: 'Richmond', state: 'VA', lon: -77.44, lat: 37.54 },
  { name: 'Boston', state: 'MA', lon: -71.06, lat: 42.36 },
  { name: 'Buffalo', state: 'NY', lon: -78.88, lat: 42.89 },
];
