export interface Product {
  id: string;
  name: string;
  price: number;
  originalPrice: number;
  discount: number | null;
  quantity: string;
  image: string;
  inStock: boolean;
  platform: string;
  platformLogo: string;
  deliveryTime: string;
  url: string;
  brand?: string;
}

export interface Location {
  lat: number;
  lng: number;
  address?: string;
}

export interface SearchResults {
  blinkit: Product[];
  zepto: Product[];
  instamart: Product[];
  bigbasket: Product[];
  jiomart: Product[];
  dmart: Product[];
  amazon: Product[];
  flipkart: Product[];
}

export interface Platform {
  id: string;
  name: string;
  logo: string;
  color: string;
  deliveryTime: string;
}

export const PLATFORMS: Platform[] = [
  { id: 'blinkit', name: 'Blinkit', logo: '/logos/blinkit.png', color: '#F8CB46', deliveryTime: '10-15 mins' },
  { id: 'zepto', name: 'Zepto', logo: '/logos/zepto.png', color: '#8025FB', deliveryTime: '10 mins' },
  { id: 'instamart', name: 'Swiggy Instamart', logo: '/logos/instamart.png', color: '#FC8019', deliveryTime: '15-30 mins' },
  { id: 'bigbasket', name: 'BigBasket', logo: '/logos/bigbasket.png', color: '#84C225', deliveryTime: '10-20 mins' },
  { id: 'dmart', name: 'DMart', logo: '/logos/dmart.png', color: '#E31837', deliveryTime: '1-2 days' },
  { id: 'jiomart', name: 'JioMart', logo: '/logos/jiomart.png', color: '#0078AD', deliveryTime: '2-4 hours' },
  { id: 'flipkart', name: 'Flipkart Minutes', logo: '/logos/flipkart.png', color: '#2874F0', deliveryTime: '10-15 mins' },
  { id: 'amazon', name: 'Amazon Fresh', logo: '/logos/amazon.png', color: '#FF9900', deliveryTime: '2-4 hours' },
];
