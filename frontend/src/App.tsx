import { useState, useCallback, useEffect, useMemo } from 'react';
import { Search, MapPin, Loader2, ShoppingBag, X, Navigation } from 'lucide-react';
import { Product, SearchResults } from './types';

const API_BASE = 'http://localhost:5000';

// Platform configurations with colors, logos, and short names
const PLATFORM_CONFIG: Record<string, { name: string; shortName: string; color: string; bgColor: string; logo: string }> = {
  blinkit: { name: 'Blinkit', shortName: 'blinkit', color: '#F8CB46', bgColor: '#FFFBEB', logo: 'https://cdn.grofers.com/cdn-cgi/image/f=auto,fit=scale-down,q=70,metadata=none,w=180/assets/web/blinkit-logo-icon.svg' },
  zepto: { name: 'Zepto', shortName: 'Zepto', color: '#8B5CF6', bgColor: '#F5F0FF', logo: '' },
  instamart: { name: 'Instamart', shortName: 'Swiggy', color: '#FC8019', bgColor: '#FFF7ED', logo: '' },
  bigbasket: { name: 'BigBasket', shortName: 'BB', color: '#84C225', bgColor: '#F0FDF4', logo: '' },
  dmart: { name: 'DMart', shortName: 'Dmart', color: '#E31837', bgColor: '#FEF2F2', logo: '' },
  jiomart: { name: 'JioMart', shortName: 'JioMart', color: '#0078AD', bgColor: '#EFF6FF', logo: '' },
  amazon: { name: 'Amazon Fresh', shortName: 'Amazon', color: '#FF9900', bgColor: '#FFFBEB', logo: '' },
  flipkart: { name: 'Flipkart Minutes', shortName: 'Flipkart', color: '#2874F0', bgColor: '#EFF6FF', logo: '' },
};

interface LocationData {
  pincode: string;
  city?: string;
  area?: string;
}

// Known brands for extraction
const KNOWN_BRANDS = [
  'Amul', 'Mother Dairy', 'Nandini', 'Heritage', 'Britannia', 'Parle', 
  'Nestle', 'Cadbury', 'Maggi', 'Tata', 'Fortune', 'Aashirvaad', 
  'Haldiram', 'MTR', 'ITC', 'Dabur', 'Patanjali', 'Kissan', 'Saffola',
  'Sid\'s Farm', 'Country Delight', 'Milky Mist', 'Tirumala', 'Vijaya',
  'Akshayakalpa', 'Gokul', 'Govind', 'Arokya', 'Aavin', 'Verka',
];

// ─── Product grouping helpers ───

function extractBrand(name: string): string {
  const lowerName = name.toLowerCase();
  for (const brand of KNOWN_BRANDS) {
    if (lowerName.includes(brand.toLowerCase())) {
      return brand;
    }
  }
  const firstWord = name.split(/\s+/)[0];
  if (firstWord && firstWord.length > 2) {
    return firstWord.charAt(0).toUpperCase() + firstWord.slice(1).toLowerCase();
  }
  return 'Other';
}

/** Extract raw quantity string from product */
function extractQuantity(product: Product): string {
  if (product.quantity) return product.quantity;
  const patterns = [
    /(\d+(?:\.\d+)?\s*(?:ml|mL|ML))/i,
    /(\d+(?:\.\d+)?\s*(?:l|L|ltr|Ltr|LTR|litre|liter|Litre|Liter))\b/i,
    /(\d+(?:\.\d+)?\s*(?:g|G|gm|Gm|GM|gram|Gram))\b/i,
    /(\d+(?:\.\d+)?\s*(?:kg|Kg|KG|kgs|Kgs))\b/i,
    /(\d+(?:\.\d+)?\s*(?:pcs|Pcs|PCS|pack|Pack|pieces|Pieces))/i,
    /(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(ml|g|gm|l)/i,
  ];
  for (const pattern of patterns) {
    const match = product.name.match(pattern);
    if (match) {
      if (match[2] && match[3]) {
        return `${parseFloat(match[1]) * parseFloat(match[2])}${match[3]}`;
      }
      return match[1];
    }
  }
  return '';
}

/** Normalize quantity to standard ml or g number */
function normalizeQuantityMl(qty: string): number {
  if (!qty) return 0;
  const s = qty.replace(/\s+/g, '').toLowerCase();
  let m = s.match(/^(\d+(?:\.\d+)?)(l|ltr|litre|liter)$/);
  if (m) return Math.round(parseFloat(m[1]) * 1000);
  m = s.match(/^(\d+(?:\.\d+)?)(ml)$/);
  if (m) return Math.round(parseFloat(m[1]));
  m = s.match(/^(\d+(?:\.\d+)?)(kg|kgs)$/);
  if (m) return Math.round(parseFloat(m[1]) * 1000);
  m = s.match(/^(\d+(?:\.\d+)?)(g|gm|gram)$/);
  if (m) return Math.round(parseFloat(m[1]));
  return 0;
}

/** Format ml number into readable string: 500 → "500 ml", 1000 → "1 L" */
function formatMl(ml: number): string {
  if (ml >= 1000 && ml % 1000 === 0) return `${ml / 1000} L`;
  if (ml >= 1000 && ml % 100 === 0) return `${(ml / 1000).toFixed(1)} L`;
  return `${ml} ml`;
}

/** Format g number into readable string: 500 → "500 g", 1000 → "1 Kg" */
function formatG(g: number): string {
  if (g >= 1000 && g % 1000 === 0) return `${g / 1000} Kg`;
  if (g >= 1000) return `${(g / 1000).toFixed(1)} Kg`;
  return `${g} g`;
}

/** Detect if quantity is weight-based */
function isWeight(qty: string): boolean {
  return /\b(g|gm|gram|kg|kgs)\b/i.test(qty);
}

/**
 * Build a PRODUCT-TYPE key (without quantity) so all sizes group together.
 * "Nandini Toned Milk"       → "nandini|milk,toned"
 * "Nandini Pasteurised Toned Milk" → "nandini|milk,toned"
 * "Nandini Goodlife Toned Milk"    → "nandini|goodlife,milk,toned"
 */
function buildProductTypeKey(product: Product): string {
  const brand = extractBrand(product.name).toLowerCase();

  let words = product.name
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/pasteurised/g, 'pasteurized')
    .replace(/standardised/g, 'standardized')
    .replace(/homogenised/g, 'homogenized')
    .replace(/good\s*life/g, 'goodlife')
    // Remove brand
    .replace(new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '')
    // Remove quantity strings
    .replace(/\b\d+(?:\.\d+)?\s*(?:ml|l|ltr|litre|liter|g|gm|kg|kgs|pcs|pack|pieces)\b/gi, '')
    // Remove packaging / filler words
    .replace(/\b(uht|tetra|pack|pouch|fino|bottle|carton|sachet|sachets|liquid|pasteurized|standardized|homogenized|fresh|cow|cows?|browell|of|brick|days?\s*shelf\s*life|plain|protein|rich|high|brik|treated|pet|special|nutritious|healthy|classic|taste)\b/g, '')
    .replace(/\b\d+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length > 1);

  // Normalize variants
  words = words.map(w => {
    if (w === 'goodlife' || w === 'good') return 'goodlife';
    if (w === 'life') return '';
    if (w === 'skimmed' || w === 'skim') return 'slim';
    if (w === 'slim') return 'slim';
    if (w === 'buttermilk' || w === 'butter') return 'buttermilk';
    return w;
  }).filter(Boolean);

  const uniqueWords = [...new Set(words)].sort().join(',');
  return `${brand}|${uniqueWords}`;
}

/** A quantity variant within a product group */
interface QuantityVariant {
  label: string;       // "500 ml" or "1 L"
  normMl: number;      // normalized value in ml or g
  products: Product[]; // products from different platforms at this qty
  bestPrice: Product;
}

interface ProductGroup {
  id: string;
  name: string;
  brand: string;
  quantity: string;
  variants: QuantityVariant[];  // different sizes (500ml, 1L, 2L)
  products: Product[];          // all products across all sizes (for sorting)
  bestPrice: Product;
  image: string;
}

function groupProducts(results: SearchResults | null, searchQuery?: string): ProductGroup[] {
  if (!results) return [];

  // 1. Collect all products with platform label
  const allProducts: Product[] = [];
  Object.entries(results).forEach(([platform, products]) => {
    if (Array.isArray(products)) {
      products.forEach(p => {
        allProducts.push({ ...p, platform: PLATFORM_CONFIG[platform]?.name || platform });
      });
    }
  });
  if (allProducts.length === 0) return [];

  // 2. Group by product type (brand + keywords, NO quantity)
  const typeGroups: Map<string, Product[]> = new Map();
  allProducts.forEach(product => {
    const key = buildProductTypeKey(product);
    if (!typeGroups.has(key)) typeGroups.set(key, []);
    typeGroups.get(key)!.push(product);
  });

  // 3. Within each type group, split by normalized quantity → variants
  const productGroups: ProductGroup[] = [];

  typeGroups.forEach((products) => {
    // Sub-group by normalized quantity
    const qtyMap: Map<number, Product[]> = new Map();
    products.forEach(p => {
      const normQty = normalizeQuantityMl(extractQuantity(p));
      if (!qtyMap.has(normQty)) qtyMap.set(normQty, []);
      qtyMap.get(normQty)!.push(p);
    });

    // Build variants sorted by quantity
    const variants: QuantityVariant[] = [];
    const sortedQtys = [...qtyMap.keys()].sort((a, b) => a - b);

    // Detect if weight-based
    const sampleQty = extractQuantity(products[0]);
    const weightBased = isWeight(sampleQty);

    for (const normMl of sortedQtys) {
      const prods = qtyMap.get(normMl)!;
      // Deduplicate: keep only cheapest per platform
      const byPlatform: Map<string, Product> = new Map();
      prods.forEach(p => {
        const existing = byPlatform.get(p.platform);
        if (!existing || p.price < existing.price) {
          byPlatform.set(p.platform, p);
        }
      });
      const dedupedProds = [...byPlatform.values()];
      const best = dedupedProds.reduce((a, b) => a.price < b.price ? a : b);
      const label = normMl > 0
        ? (weightBased ? formatG(normMl) : formatMl(normMl))
        : extractQuantity(prods[0]) || '';
      variants.push({ label, normMl, products: dedupedProds, bestPrice: best });
    }

    // Pick representative product (longest name from biggest variant group)
    const allProds = variants.flatMap(v => v.products);
    const rep = allProds.reduce((a, b) => a.name.length > b.name.length ? a : b);
    const bestPrice = allProds.reduce((a, b) => a.price < b.price ? a : b);
    const withImage = allProds.find(p => p.image) || rep;

    // Default quantity = variant with most platforms
    const defaultVariant = variants.reduce((a, b) => {
      const aPlatforms = new Set(a.products.map(p => p.platform)).size;
      const bPlatforms = new Set(b.products.map(p => p.platform)).size;
      return bPlatforms > aPlatforms ? b : a;
    });

    productGroups.push({
      id: buildProductTypeKey(rep),
      name: rep.name,
      brand: extractBrand(rep.name),
      quantity: defaultVariant.label,
      variants,
      products: allProds,
      bestPrice,
      image: withImage.image || '',
    });
  });

  // 4. Sort: search relevance first, then platforms, then price
  const queryLower = (searchQuery || '').toLowerCase().trim();
  const queryWords = queryLower.split(/\s+/).filter(w => w.length > 1);

  function relevanceScore(group: ProductGroup): number {
    // Check all product names in the group (not just representative)
    const allNames = group.products.map(p => p.name.toLowerCase());
    const groupName = group.name.toLowerCase();
    let score = 0;

    // Exact query match in any product name → highest score
    if (allNames.some(n => n.includes(queryLower))) score += 200;
    else if (groupName.includes(queryLower)) score += 150;

    // Each query word present in group name
    for (const w of queryWords) {
      if (groupName.includes(w)) score += 10;
    }
    // Brand match
    if (queryWords.some(w => group.brand.toLowerCase().includes(w))) score += 20;
    // More platforms = more relevant
    const platformCount = new Set(group.products.map(p => p.platform)).size;
    score += platformCount * 5;
    return score;
  }

  return productGroups.sort((a, b) => {
    // Search relevance first
    const aRelevance = relevanceScore(a);
    const bRelevance = relevanceScore(b);
    if (bRelevance !== aRelevance) return bRelevance - aRelevance;
    // Then most platforms
    const aPlatforms = new Set(a.products.map(p => p.platform)).size;
    const bPlatforms = new Set(b.products.map(p => p.platform)).size;
    if (bPlatforms !== aPlatforms) return bPlatforms - aPlatforms;
    return a.bestPrice.price - b.bestPrice.price;
  });
}

function App() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [location, setLocation] = useState<LocationData | null>(null);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(Object.keys(PLATFORM_CONFIG));

  useEffect(() => {
    const savedLocation = localStorage.getItem('deliveryLocation');
    if (savedLocation) {
      setLocation(JSON.parse(savedLocation));
    } else {
      setShowLocationModal(true);
    }
  }, []);

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return;
    if (!location) {
      setShowLocationModal(true);
      return;
    }
    
    setLoading(true);
    setError(null);
    
    try {
      const response = await fetch(`${API_BASE}/api/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          query, 
          location: { pincode: location.pincode, city: location.city }
        }),
      });
      
      if (!response.ok) throw new Error('Failed to search');
      const data = await response.json();
      setResults(data);
      
      if (Object.values(data).every((arr: unknown) => (arr as Product[]).length === 0)) {
        setError('No products found. Try a different search term.');
      }
    } catch (err) {
      console.error('Search error:', err);
      setError('Could not connect to server. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [query, location]);

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch();
  };

  const handleLocationSave = (loc: LocationData) => {
    setLocation(loc);
    localStorage.setItem('deliveryLocation', JSON.stringify(loc));
    setShowLocationModal(false);
  };

  const togglePlatform = (platform: string) => {
    setSelectedPlatforms(prev => 
      prev.includes(platform) ? prev.filter(p => p !== platform) : [...prev, platform]
    );
  };

  const productGroups = useMemo(() => groupProducts(results, query), [results, query]);

  const filteredGroups = useMemo(() => {
    const isPlatformSelected = (p: Product) => {
      const platformKey = Object.entries(PLATFORM_CONFIG).find(
        ([, config]) => config.name === p.platform
      )?.[0];
      return platformKey && selectedPlatforms.includes(platformKey);
    };

    return productGroups.map(group => {
      // Filter variants and their products by selected platforms
      const filteredVariants = group.variants
        .map(variant => ({
          ...variant,
          products: variant.products.filter(isPlatformSelected),
          bestPrice: variant.products.filter(isPlatformSelected).reduce(
            (best, p) => (!best || p.price < best.price ? p : best),
            null as Product | null
          )!,
        }))
        .filter(variant => variant.products.length > 0 && variant.bestPrice);

      return {
        ...group,
        variants: filteredVariants,
        products: group.products.filter(isPlatformSelected),
      };
    }).filter(group => group.products.length > 0);
  }, [productGroups, selectedPlatforms]);

  if (!location && !showLocationModal) {
    setShowLocationModal(true);
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto">
          {/* Top Bar */}
          <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100">
            <div className="flex items-center gap-8">
              {/* Logo */}
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5 text-white" />
                </div>
                <span className="text-xl font-bold text-indigo-600">comparemadi</span>
              </div>
              
              {/* Nav Links */}
              <nav className="hidden lg:flex items-center gap-6 text-sm">
                <a href="#" className="text-gray-600 hover:text-indigo-600">Hot Deals</a>
                <a href="#" className="text-gray-600 hover:text-indigo-600">Price Alert</a>
                <a href="#" className="text-indigo-600 font-medium flex items-center gap-1">
                  Grocery Comparison
                  <span className="text-[10px] bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded">beta</span>
                </a>
              </nav>
            </div>

            <div className="flex items-center gap-4">
              {/* Location */}
              <button 
                onClick={() => setShowLocationModal(true)}
                className="flex items-center gap-2 text-sm"
              >
                <MapPin className="w-4 h-4 text-gray-400" />
                <div className="text-left hidden sm:block">
                  <div className="text-[10px] text-gray-400">Deliver To</div>
                  <div className="text-gray-700 font-medium">
                    {location ? `${location.pincode}${location.area ? `, ${location.area}` : ''}` : 'Set Location'}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <div className="px-4 py-3">
            <div className="max-w-3xl mx-auto flex items-center gap-3">
              <div className="flex-1 flex items-center bg-gray-100 rounded-lg border border-gray-200 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100">
                <Search className="w-5 h-5 text-gray-400 ml-4" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Search for milk, bread, rice, eggs..."
                  className="flex-1 px-3 py-3 bg-transparent text-gray-700 placeholder:text-gray-400 focus:outline-none"
                />
              </div>
              <button
                onClick={handleSearch}
                disabled={loading || !query.trim()}
                className="px-8 py-3 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Search'}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Platform Filter */}
      <div className="bg-white border-b border-gray-200 sticky top-[105px] z-40">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {Object.entries(PLATFORM_CONFIG).map(([key, platform]) => (
              <button
                key={key}
                onClick={() => togglePlatform(key)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full border transition-all whitespace-nowrap ${
                  selectedPlatforms.includes(key)
                    ? 'bg-white border-gray-300 shadow-sm'
                    : 'bg-gray-100 border-transparent opacity-50'
                }`}
              >
                <div 
                  className="w-6 h-6 rounded-full flex items-center justify-center text-white text-xs font-bold"
                  style={{ backgroundColor: platform.color }}
                >
                  {platform.shortName.charAt(0)}
                </div>
                <span className="text-sm font-medium text-gray-700">{platform.shortName}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {/* Loading */}
        {loading && (
          <div className="bg-white rounded-lg p-4 mb-6 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            <span className="text-gray-600">
              Searching "<strong>{query}</strong>" across {selectedPlatforms.length} stores...
            </span>
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
            {error}
          </div>
        )}

        {/* Results Header */}
        {results && !loading && filteredGroups.length > 0 && (
          <div className="mb-4 text-gray-600">
            Showing results for "<strong className="text-gray-900">{query}</strong>"
          </div>
        )}

        {/* Product Results */}
        {results && !loading && (
          <div className="space-y-4">
            {filteredGroups.map(group => (
              <ProductRow key={group.id} group={group} />
            ))}
          </div>
        )}

        {/* No Results */}
        {results && !loading && filteredGroups.length === 0 && (
          <div className="text-center py-16 bg-white rounded-lg">
            <Search className="w-16 h-16 text-gray-200 mx-auto mb-4" />
            <p className="text-gray-500 text-lg">No products found</p>
            <p className="text-gray-400 text-sm mt-1">Try a different search or enable more platforms</p>
          </div>
        )}

        {/* Initial State */}
        {!results && !loading && (
          <div className="text-center py-12">
            <h2 className="text-2xl font-semibold text-gray-800 mb-2">Compare Grocery Prices</h2>
            <p className="text-gray-500 mb-8">Search for any product to compare prices across platforms</p>
            
            <div className="flex flex-wrap justify-center gap-2 max-w-xl mx-auto">
              {['Milk', 'Bread', 'Rice', 'Eggs', 'Atta', 'Oil', 'Curd', 'Paneer', 'Butter', 'Sugar'].map(term => (
                <button
                  key={term}
                  onClick={() => setQuery(term)}
                  className="px-4 py-2 bg-white border border-gray-200 rounded-full text-sm text-gray-600 hover:border-indigo-400 hover:text-indigo-600 transition-all"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Location Modal */}
      {showLocationModal && (
        <LocationModal 
          currentLocation={location}
          onClose={() => location && setShowLocationModal(false)}
          onSave={handleLocationSave}
        />
      )}
    </div>
  );
}

// Format quantity for display
// Clean product name for display: only strip trailing quantity + packaging
function cleanProductName(name: string): string {
  return name
    // Remove trailing quantity like ", 500ml", "- 1L", ", 500ml Pack", ", 1 Ltr. Tetra Pack."
    .replace(/[,\-]\s*\d+(?:\.\d+)?\s*(?:ml|l|ltr|litre|liter|g|gm|kg|pcs?|pack|pieces)\.?\s*(?:pack|pouch|bottle|carton|tetra\s*pack|sachet)?\.?\s*$/gi, '')
    // Remove standalone quantity at end like "500 ml", "500Ml"
    .replace(/\s+\d+(?:\.\d+)?\s*(?:ml|l|ltr|litre|liter|g|gm|kg)\.?\s*(?:pouch|bottle|pack|carton|tetra\s*pack|fino\s*pouch|sachet)?\.?\s*$/gi, '')
    // Remove parenthetical packaging like "(Tetra Pack)", "(Pouch)", "(PET Bottle)", "(Fino Pouch)"
    .replace(/\s*\((?:Tetra\s*(?:Pack|Pak)?|Pouch(?:\s*Brik)?|PET\s*Bottle|Fino\s*(?:Pouch)?|Carton|Sachet|Bottle)\)\s*/gi, '')
    // Remove packaging words at end
    .replace(/\s*(?:fino pouch|pouch|sachet|carton)\s*$/gi, '')
    // Remove "Liquid" at end
    .replace(/\s*,?\s*Liquid\s*$/gi, '')
    // Remove "Tetra Pack" anywhere
    .replace(/\s*Tetra\s*Pack\.?\s*/gi, ' ')
    // Remove filler words from display
    .replace(/\b(?:UHT|Treated|Cow(?:'s)?|Pasteurised|Pasteurized|Homogenised|Homogenized|Standardized|Standardised|Browell)\b/gi, '')
    // Remove trailing commas, periods, dashes, hyphens, pipes
    .replace(/[,.\-–—|]+\s*$/g, '')
    // Collapse multiple spaces
    .replace(/\s+/g, ' ')
    .trim();
}

// Platform Logo Component
function PlatformLogo({ platform, size = 'md' }: { platform: string; size?: 'sm' | 'md' | 'lg' }) {
  const config = PLATFORM_CONFIG[platform];
  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-14 h-14 text-base'
  };

  // Custom styled logos for each platform
  const renderLogo = () => {
    switch (platform) {
      case 'blinkit':
        return (
          <div className={`${sizeClasses[size]} rounded-full bg-[#F8CB46] flex items-center justify-center`}>
            <span className="font-black text-black" style={{ fontSize: size === 'lg' ? '20px' : size === 'md' ? '16px' : '12px' }}>blinkit</span>
          </div>
        );
      case 'zepto':
        return (
          <div className={`${sizeClasses[size]} rounded-full bg-[#8B5CF6] flex items-center justify-center`}>
            <span className="font-bold text-white" style={{ fontSize: size === 'lg' ? '12px' : '9px' }}>Z</span>
          </div>
        );
      case 'bigbasket':
        return (
          <div className={`${sizeClasses[size]} rounded-full bg-[#84C225] flex items-center justify-center`}>
            <div className="text-white font-bold flex flex-col items-center leading-none" style={{ fontSize: size === 'lg' ? '10px' : '7px' }}>
              <span>b</span>
              <span>b</span>
            </div>
          </div>
        );
      case 'instamart':
        return (
          <div className={`${sizeClasses[size]} rounded-full bg-[#FC8019] flex items-center justify-center`}>
            <svg viewBox="0 0 24 24" className={size === 'lg' ? 'w-7 h-7' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4'} fill="white">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/>
            </svg>
          </div>
        );
      case 'flipkart':
        return (
          <div className={`${sizeClasses[size]} rounded-full bg-[#2874F0] flex items-center justify-center p-1`}>
            <div className="text-white font-bold text-center leading-tight" style={{ fontSize: size === 'lg' ? '7px' : '5px' }}>
              <div>Flipkart</div>
              <div className="text-yellow-300" style={{ fontSize: size === 'lg' ? '5px' : '4px' }}>MINUTES</div>
            </div>
          </div>
        );
      case 'amazon':
        return (
          <div className={`${sizeClasses[size]} rounded-full bg-white border-2 border-gray-200 flex items-center justify-center p-1`}>
            <div className="text-center leading-tight">
              <div className="text-[#FF9900] font-bold" style={{ fontSize: size === 'lg' ? '6px' : '5px' }}>amazon</div>
              <div className="text-[#00A8E1] font-semibold" style={{ fontSize: size === 'lg' ? '7px' : '5px' }}>now</div>
            </div>
          </div>
        );
      default:
        return (
          <div 
            className={`${sizeClasses[size]} rounded-full flex items-center justify-center text-white font-bold`}
            style={{ backgroundColor: config?.color || '#666' }}
          >
            {config?.shortName?.charAt(0) || 'P'}
          </div>
        );
    }
  };

  return renderLogo();
}

// Calculate price per unit helper (used by ProductRow)
function calculatePricePerUnit(price: number, qty: string, productName?: string): string {
  let qtyToUse = qty;
  if (!qty && productName) {
    qtyToUse = productName;
  }
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(ml|mL|ML)/i,
    /(\d+(?:\.\d+)?)\s*(l|L|ltr|Ltr|LTR|litre|liter|Litre|Liter)\b/i,
    /(\d+(?:\.\d+)?)\s*(g|G|gm|Gm|GM|gram|Gram)\b/i,
    /(\d+(?:\.\d+)?)\s*(kg|Kg|KG|kgs|Kgs)\b/i,
  ];
  let value = 0;
  let unit = '';
  for (const pattern of patterns) {
    const match = qtyToUse.match(pattern);
    if (match) { value = parseFloat(match[1]); unit = match[2].toLowerCase(); break; }
  }
  if (value === 0 || !unit) return '';
  const isLiquid = ['l', 'ltr', 'litre', 'liter', 'ml'].includes(unit);
  const isSolid = ['kg', 'g', 'gm', 'gram'].includes(unit);
  if (!isLiquid && !isSolid) return '';
  if (['l', 'ltr', 'litre', 'liter'].includes(unit)) value *= 1000;
  if (['kg', 'kgs'].includes(unit)) value *= 1000;

  // Show per-ml / per-g for small quantities
  const smallUnit = isLiquid ? 'ml' : 'g';
  const pricePerSmall = price / value;
  return `₹${pricePerSmall.toFixed(2)}/${smallUnit}`;
}

// Get platform key from display name
function getPlatformKey(platformName: string): string {
  return Object.entries(PLATFORM_CONFIG).find(
    ([, config]) => config.name === platformName
  )?.[0] || 'amazon';
}

// Product Row Component – Buy Hatkae-style layout with quantity tabs
interface ProductRowProps {
  group: ProductGroup;
}

function ProductRow({ group }: ProductRowProps) {
  const { name, brand, variants } = group;

  // Default to the variant with most platforms (best for comparison)
  const defaultIdx = variants.reduce((bestIdx, v, i, arr) => {
    const bestPlatforms = new Set(arr[bestIdx].products.map(p => p.platform)).size;
    const thisPlatforms = new Set(v.products.map(p => p.platform)).size;
    return thisPlatforms > bestPlatforms ? i : bestIdx;
  }, 0);

  const [selectedVariantIdx, setSelectedVariantIdx] = useState(defaultIdx);
  // Clamp index to valid range (variants can change due to platform filtering)
  const safeIdx = Math.min(selectedVariantIdx, variants.length - 1);
  const activeVariant = variants[safeIdx] || variants[0];
  const sortedProducts = [...activeVariant.products].sort((a, b) => a.price - b.price);

  const cleanName = cleanProductName(name);

  // Pick best image: prefer from the active variant, fall back to any variant
  const bestImage = (() => {
    const fromActive = activeVariant.products.find(p => p.image)?.image;
    if (fromActive) return fromActive;
    for (const v of variants) {
      const img = v.products.find(p => p.image)?.image;
      if (img) return img;
    }
    return '';
  })();

  // Find the "LOWEST per unit" tab index (best value)
  const lowestPerUnitIdx = variants.length > 1
    ? variants.reduce((bestIdx, v, i, arr) => {
        const bestPPU = arr[bestIdx].bestPrice.price / (arr[bestIdx].normMl || 1);
        const thisPPU = v.bestPrice.price / (v.normMl || 1);
        return thisPPU < bestPPU ? i : bestIdx;
      }, 0)
    : -1;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row gap-5">
        {/* ── Left: Product Image ── */}
        <div className="flex-shrink-0 flex items-start justify-center">
          <div className="w-28 h-28 sm:w-36 sm:h-36 bg-gray-50 rounded-xl flex items-center justify-center overflow-hidden">
            {bestImage ? (
              <img
                src={bestImage}
                alt={name}
                className="w-full h-full object-contain"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <ShoppingBag className="w-12 h-12 text-gray-300" />
            )}
          </div>
        </div>

        {/* ── Right: Details + Quantity Tabs + Platform Cards ── */}
        <div className="flex-1 min-w-0">
          {/* Brand */}
          <p className="text-xs text-gray-400 mb-0.5">{brand}</p>

          {/* Product Name */}
          <h3 className="font-bold text-gray-900 text-base sm:text-lg leading-snug mb-2">
            {cleanName || name}
          </h3>

          {/* ── Quantity Tabs (like Buy Hatkae) ── */}
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            {variants.map((variant, idx) => {
              const isActive = idx === safeIdx;
              const isLowestTab = idx === lowestPerUnitIdx;

              return (
                <button
                  key={`${variant.normMl}-${idx}`}
                  onClick={() => setSelectedVariantIdx(idx)}
                  className={`relative inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white border-2 border-blue-600 shadow-sm'
                      : 'bg-white text-gray-600 border-2 border-gray-200 hover:border-blue-300 hover:text-blue-600'
                  }`}
                >
                  {variant.label || 'N/A'}
                  {isLowestTab && (
                    <span className={`absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 text-white text-[8px] font-bold rounded-full leading-none whitespace-nowrap ${
                      isActive ? 'bg-green-500' : 'bg-green-500'
                    }`}>
                      LOWEST
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ── Platform Price Cards for selected quantity ── */}
          <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1">
            {sortedProducts.map((product, index) => {
              const platformKey = getPlatformKey(product.platform);
              const isBest = index === 0 && sortedProducts.length > 1;
              const pricePerUnit = calculatePricePerUnit(
                product.price,
                activeVariant.label || product.quantity || '',
                product.name
              );

              return (
                <div
                  key={`${product.id}-${index}`}
                  onClick={() => window.open(product.url, '_blank')}
                  title={product.name}
                  className={`relative flex-shrink-0 w-[110px] flex flex-col items-center text-center rounded-xl cursor-pointer transition-all border-2 py-3 px-2 hover:shadow-md ${
                    isBest
                      ? 'border-green-400 bg-green-50/60'
                      : 'border-gray-200 bg-gray-50/50 hover:border-gray-300'
                  }`}
                >
                  {/* LOWEST badge */}
                  {isBest && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-green-500 text-white text-[9px] font-bold rounded-full uppercase tracking-wide shadow-sm whitespace-nowrap">
                      Lowest
                    </span>
                  )}

                  {/* Platform Logo */}
                  <div className="mb-2">
                    <PlatformLogo platform={platformKey} size="lg" />
                  </div>

                  {/* Price */}
                  <div className={`text-lg font-bold leading-none ${isBest ? 'text-green-600' : 'text-gray-900'}`}>
                    Rs. {product.price}
                  </div>

                  {/* Price per unit */}
                  {pricePerUnit && (
                    <div className="text-[11px] text-gray-400 mt-1">{pricePerUnit}</div>
                  )}

                  {/* Delivery time */}
                  <div className="text-[11px] text-gray-400 mt-1">
                    {product.deliveryTime || '10 mins'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// Location Modal
interface LocationModalProps {
  currentLocation: LocationData | null;
  onClose: () => void;
  onSave: (location: LocationData) => void;
}

function LocationModal({ currentLocation, onClose, onSave }: LocationModalProps) {
  const [pincode, setPincode] = useState(currentLocation?.pincode || '');
  const [error, setError] = useState('');
  const [detecting, setDetecting] = useState(false);

  const validatePincode = (pin: string) => /^[1-9][0-9]{5}$/.test(pin);

  const handleSubmit = () => {
    if (!validatePincode(pincode)) {
      setError('Please enter a valid 6-digit pincode');
      return;
    }
    onSave({ pincode, city: getCityFromPincode(pincode) });
  };

  const getCityFromPincode = (pin: string): string => {
    const prefix = pin.substring(0, 2);
    const cityMap: Record<string, string> = {
      '56': 'Bangalore', '57': 'Bangalore',
      '40': 'Mumbai', '41': 'Pune',
      '11': 'Delhi', '12': 'Gurgaon',
      '50': 'Hyderabad', '51': 'Hyderabad',
      '60': 'Chennai', '62': 'Chennai',
      '70': 'Kolkata', '71': 'Kolkata',
    };
    return cityMap[prefix] || 'India';
  };

  const detectLocation = () => {
    setDetecting(true);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const response = await fetch(
              `https://nominatim.openstreetmap.org/reverse?lat=${position.coords.latitude}&lon=${position.coords.longitude}&format=json`
            );
            const data = await response.json();
            const detectedPincode = data.address?.postcode || '';
            if (detectedPincode) setPincode(detectedPincode);
          } catch {
            setError('Could not detect location');
          }
          setDetecting(false);
        },
        () => {
          setError('Location access denied');
          setDetecting(false);
        }
      );
    }
  };

  const popularPincodes = [
    { pin: '560001', city: 'Bangalore' },
    { pin: '400001', city: 'Mumbai' },
    { pin: '110001', city: 'Delhi' },
    { pin: '500001', city: 'Hyderabad' },
    { pin: '600001', city: 'Chennai' },
    { pin: '411001', city: 'Pune' },
  ];

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <MapPin className="w-6 h-6 text-indigo-600" />
            <h3 className="text-xl font-semibold text-gray-800">Delivery Location</h3>
          </div>
          {currentLocation && (
            <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full">
              <X className="w-5 h-5 text-gray-500" />
            </button>
          )}
        </div>

        <p className="text-sm text-gray-600 mb-4">
          Enter your pincode for accurate prices and availability
        </p>

        <div className="relative mb-4">
          <input
            type="text"
            value={pincode}
            onChange={(e) => {
              setPincode(e.target.value.replace(/\D/g, '').slice(0, 6));
              setError('');
            }}
            placeholder="Enter 6-digit pincode"
            className="w-full px-4 py-3 text-lg border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-center tracking-widest font-mono"
            maxLength={6}
          />
        </div>

        {error && <p className="text-red-500 text-sm mb-4 text-center">{error}</p>}

        <button
          onClick={detectLocation}
          disabled={detecting}
          className="w-full mb-4 py-3 border border-indigo-200 bg-indigo-50 text-indigo-700 rounded-xl font-medium hover:bg-indigo-100 transition-colors flex items-center justify-center gap-2"
        >
          {detecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
          Detect My Location
        </button>

        <p className="text-xs text-gray-500 mb-2">Popular Cities:</p>
        <div className="grid grid-cols-3 gap-2 mb-6">
          {popularPincodes.map(({ pin, city }) => (
            <button
              key={pin}
              onClick={() => setPincode(pin)}
              className={`px-3 py-2 text-sm rounded-lg border transition-all ${
                pincode === pin
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                  : 'border-gray-200 text-gray-600 hover:border-indigo-300'
              }`}
            >
              {city}
            </button>
          ))}
        </div>

        <button
          onClick={handleSubmit}
          disabled={pincode.length !== 6}
          className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
        >
          Confirm Location
        </button>
      </div>
    </div>
  );
}

export default App;
