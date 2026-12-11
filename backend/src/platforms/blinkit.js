import axios from 'axios';
import { writeFileSync } from 'fs';
import { createStealthPage, humanDelay } from '../browser.js';
import { BLINKIT_API_CONFIG, BLINKIT_RAW_COOKIE } from '../config/cookies.js';

const BLINKIT_URL = 'https://blinkit.com';
const BLINKIT_API = 'https://blinkit.com/v1/layout/search';

/**
 * Helper to create URL slug from product name
 */
function createSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 50);
}

/**
 * Try API approach using the layout/search endpoint
 */
async function tryApiApproach(query, location) {
  // Check if API is configured
  if (!BLINKIT_API_CONFIG?.auth_key || !BLINKIT_API_CONFIG?.device_id) {
    console.log('[Blinkit] API not configured, skipping API approach');
    return null;
  }

  const lat = BLINKIT_API_CONFIG.lat || '12.9342565';
  const lon = BLINKIT_API_CONFIG.lon || '77.6043993';
  
  try {
    console.log('[Blinkit] Trying API approach...');
    
    const response = await axios({
      method: 'POST',
      url: `${BLINKIT_API}?q=${encodeURIComponent(query)}&search_type=auto_suggest`,
      headers: {
        'accept': '*/*',
        'accept-language': 'en-US,en-IN;q=0.9,en-GB;q=0.8,en;q=0.7',
        'access_token': 'null',
        'app_client': 'consumer_web',
        'app_version': BLINKIT_API_CONFIG.app_version || '1010101010',
        'auth_key': BLINKIT_API_CONFIG.auth_key,
        'content-type': 'application/json',
        'device_id': BLINKIT_API_CONFIG.device_id,
        'lat': lat,
        'lon': lon,
        'origin': 'https://blinkit.com',
        'referer': `https://blinkit.com/s/?q=${encodeURIComponent(query)}`,
        'rn_bundle_version': BLINKIT_API_CONFIG.rn_bundle_version || '1009003012',
        'session_uuid': BLINKIT_API_CONFIG.session_uuid || '',
        'web_app_version': BLINKIT_API_CONFIG.web_app_version || '1008010016',
        'sec-ch-ua': '"Chromium";v="142", "Google Chrome";v="142", "Not_A Brand";v="99"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"macOS"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
        'Cookie': BLINKIT_RAW_COOKIE || '',
      },
      data: {
        applied_filters: null,
        monet_assets: [{ name: 'ads_vertical_banner', processed: 0, total: 0 }],
        postback_meta: {
          processedGroupIds: [],
          pageMeta: { scrollMeta: [{ entitiesCount: 0 }] }
        },
        previous_search_query: query,
        processed_rails: {},
        similar_entities: null,
        sort: '',
        vertical_cards_processed: 0,
      },
      timeout: 15000,
    });

    // Parse the response - Blinkit returns a complex layout structure
    const products = parseBlinkitResponse(response.data);
    
    if (products.length > 0) {
      console.log(`[Blinkit] API returned ${products.length} products`);
      return products;
    }
  } catch (error) {
    console.log('[Blinkit] API error:', error.response?.status || error.message);
    if (error.response?.data) {
      console.log('[Blinkit] API response:', JSON.stringify(error.response.data).substring(0, 200));
    }
  }
  
  return null;
}

/**
 * Parse Blinkit's layout response to extract products
 */
function parseBlinkitResponse(data) {
  const products = [];
  
  try {
    // Blinkit returns nested widgets/objects structure
    const findProducts = (obj) => {
      if (!obj) return;
      
      // Check if this is a product object
      if (obj.product_id || obj.group_id) {
        const product = extractProduct(obj);
        if (product) products.push(product);
        return;
      }
      
      // Check common product array locations
      if (obj.products && Array.isArray(obj.products)) {
        obj.products.forEach(p => {
          const product = extractProduct(p);
          if (product) products.push(product);
        });
      }
      
      if (obj.objects && Array.isArray(obj.objects)) {
        obj.objects.forEach(o => findProducts(o));
      }
      
      if (obj.data && typeof obj.data === 'object') {
        findProducts(obj.data);
      }
      
      if (obj.widgets && Array.isArray(obj.widgets)) {
        obj.widgets.forEach(w => findProducts(w));
      }
      
      if (obj.snippet && typeof obj.snippet === 'object') {
        findProducts(obj.snippet);
      }
      
      // Recurse into arrays
      if (Array.isArray(obj)) {
        obj.forEach(item => findProducts(item));
      }
    };
    
    findProducts(data);
  } catch (e) {
    console.log('[Blinkit] Parse error:', e.message);
  }
  
  return products;
}

/**
 * Extract product data from Blinkit's product object
 */
function extractProduct(obj) {
  if (!obj) return null;
  
  const id = obj.product_id || obj.group_id || obj.id;
  // Prefer full product title: use longest of name/product_name/display_name/group_name
  const nameCandidates = [obj.name, obj.product_name, obj.display_name, obj.group_name].filter(Boolean);
  const name = nameCandidates.length
    ? nameCandidates.reduce((a, b) => (String(b).length > String(a).length ? b : a))
    : null;
  
  if (!name || !id) return null;
  
  // Price extraction - Blinkit uses different field names
  let price = 0;
  let mrp = 0;
  
  if (obj.price) {
    price = parseFloat(obj.price);
  } else if (obj.offer_price) {
    price = parseFloat(obj.offer_price);
  } else if (obj.selling_price) {
    price = parseFloat(obj.selling_price);
  }
  
  if (obj.mrp) {
    mrp = parseFloat(obj.mrp);
  } else if (obj.actual_price) {
    mrp = parseFloat(obj.actual_price);
  } else if (obj.max_price) {
    mrp = parseFloat(obj.max_price);
  }
  
  if (price === 0 && mrp > 0) price = mrp;
  if (mrp === 0 && price > 0) mrp = price;
  if (price === 0) return null;
  
  // Image
  const image = obj.image_url || obj.product_image_url || obj.thumbnail || 
                (obj.images && obj.images[0]) || '';
  
  // Quantity/Unit
  const quantity = obj.unit || obj.pack_desc || obj.packaging || obj.quantity || '';
  
  // URL - format is /prn/{slug}/prid/{id}
  const productSlug = obj.slug || obj.product_slug || createSlug(name);
  const url = obj.web_url || obj.deep_link || 
              `${BLINKIT_URL}/prn/${productSlug}/prid/${id}`;
  
  // Stock
  const inStock = obj.in_stock !== false && obj.inventory !== 0 && obj.is_available !== false;
  
  return {
    id: `blinkit-${id}`,
    name,
    price,
    originalPrice: mrp,
    quantity,
    image,
    inStock,
    url,
  };
}

/**
 * Browser-based scraping with API interception
 */
async function tryBrowserApproach(query, location) {
  let page = null;
  let capturedProducts = [];
  
  try {
    page = await createStealthPage();
    
    // Set cookies for location
    await page.setCookie(
      { name: 'gr_1_lat', value: BLINKIT_API_CONFIG.lat || '12.9342565', domain: '.blinkit.com' },
      { name: 'gr_1_lon', value: BLINKIT_API_CONFIG.lon || '77.6043993', domain: '.blinkit.com' },
      { name: 'gr_1_locality', value: 'Bengaluru', domain: '.blinkit.com' },
    );
    
    // Enable request interception
    await page.setRequestInterception(true);
    
    page.on('request', request => {
      request.continue();
    });
    
    // Capture API responses
    page.on('response', async response => {
      const url = response.url();
      if (url.includes('/v1/layout') || url.includes('/layout/search') || url.includes('search/products')) {
        try {
          const text = await response.text();
          if (text.startsWith('{')) {
            const data = JSON.parse(text);
            const products = parseBlinkitResponse(data);
            if (products.length > 0) {
              console.log(`[Blinkit] Intercepted ${products.length} products`);
              capturedProducts.push(...products);
            }
          }
        } catch (e) {
          // Not JSON or parse error
        }
      }
    });
    
    // First go to homepage to pass Cloudflare
    console.log(`[Blinkit] Loading homepage first...`);
    await page.goto(BLINKIT_URL, { 
      waitUntil: 'domcontentloaded',
      timeout: 30000 
    });
    
    // Wait for Cloudflare challenge to complete
    await humanDelay(3000, 4000);
    
    // Check if we're past Cloudflare
    const isCloudflare = await page.evaluate(() => {
      return document.title.includes('Cloudflare') || document.body.textContent.includes('Checking your browser');
    });
    
    if (isCloudflare) {
      console.log('[Blinkit] Waiting for Cloudflare challenge...');
      await humanDelay(5000, 7000);
    }
    
    // Now navigate to search
    const searchUrl = `${BLINKIT_URL}/s/?q=${encodeURIComponent(query)}`;
    console.log(`[Blinkit] Loading search: ${searchUrl}`);
    
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle0',
      timeout: 45000 
    });
    
    // Wait for products to load
    await humanDelay(4000, 5000);
    
    // Scroll to trigger lazy loading
    await page.evaluate(() => window.scrollBy(0, 500));
    await humanDelay(2000, 3000);
    
    // Return captured products if any
    if (capturedProducts.length > 0) {
      // Deduplicate
      const seen = new Set();
      const unique = capturedProducts.filter(p => {
        if (seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
      });
      console.log(`[Blinkit] Returning ${unique.length} intercepted products`);
      return unique;
    }
    
    // Fallback: parse DOM
    console.log('[Blinkit] No API data captured, parsing DOM...');
    
    // Save screenshot and HTML for debugging
    try {
      await page.screenshot({ path: '/tmp/blinkit-search.png', fullPage: false });
      console.log('[Blinkit] Screenshot saved to /tmp/blinkit-search.png');
      
      const html = await page.content();
      writeFileSync('/tmp/blinkit-page.html', html);
      console.log('[Blinkit] HTML saved to /tmp/blinkit-page.html');
      
      // Debug: count elements
      const debug = await page.evaluate(() => {
        const addBtns = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().toUpperCase() === 'ADD');
        const imgs = document.querySelectorAll('img');
        const prices = document.body.innerHTML.match(/₹\d+/g) || [];
        return {
          addButtons: addBtns.length,
          images: imgs.length,
          pricesFound: prices.length,
          samplePrices: prices.slice(0, 5),
          title: document.title,
        };
      });
      console.log('[Blinkit] Page debug:', JSON.stringify(debug));
    } catch (e) {
      console.log('[Blinkit] Debug error:', e.message);
    }
    
    const products = await page.evaluate((baseUrl, searchQuery) => {
      const items = [];
      const seen = new Set();
      
      // Helper to create URL slug from name
      const createSlug = (name) => {
        return name
          .toLowerCase()
          .replace(/[^a-z0-9\s-]/g, '')
          .replace(/\s+/g, '-')
          .replace(/-+/g, '-')
          .substring(0, 50);
      };
      
      // Blinkit uses divs with numeric IDs for product cards
      // Look for divs with role="button" and specific classes
      const productCards = document.querySelectorAll('div[role="button"][class*="tw-relative tw-flex tw-h-full tw-flex-col"]');
      
      productCards.forEach((card, idx) => {
        try {
          // Get product ID from the element
          const productId = card.id || `${idx}`;
          if (seen.has(productId)) return;
          seen.add(productId);
          
          // Find product name - tw-text-300 tw-font-semibold tw-line-clamp-2
          const nameEl = card.querySelector('.tw-text-300.tw-font-semibold.tw-line-clamp-2, [class*="tw-line-clamp-2"]');
          const name = nameEl?.textContent?.trim() || '';
          if (!name || name.length < 3) return;
          
          // Find quantity - tw-text-200 tw-font-medium tw-line-clamp-1
          const qtyEl = card.querySelector('.tw-text-200.tw-font-medium.tw-line-clamp-1');
          const quantity = qtyEl?.textContent?.trim().replace(/[^\d\smlgkgLtr.x]/gi, '').trim() || '';
          
          // Find price - tw-text-200 tw-font-semibold (not line-through)
          const priceEl = card.querySelector('.tw-text-200.tw-font-semibold:not(.tw-line-through)');
          const priceText = priceEl?.textContent || '';
          const priceMatch = priceText.match(/₹(\d+)/);
          const price = priceMatch ? parseInt(priceMatch[1], 10) : 0;
          if (price === 0) return;
          
          // Find MRP (strikethrough price)
          const mrpEl = card.querySelector('.tw-line-through');
          const mrpText = mrpEl?.textContent || '';
          const mrpMatch = mrpText.match(/₹(\d+)/);
          const mrp = mrpMatch ? parseInt(mrpMatch[1], 10) : price;
          
          // Find image
          const imgEl = card.querySelector('img[src*="cdn.grofers.com"], img[src*="cdn-cgi"]');
          const image = imgEl?.src || '';
          
          // Build URL with proper format: /prn/{slug}/prid/{id}
          const slug = createSlug(name);
          const url = `${baseUrl}/prn/${slug}/prid/${productId}`;
          
          items.push({
            id: `blinkit-${productId}`,
            name,
            price,
            originalPrice: mrp >= price ? mrp : price,
            quantity,
            image,
            inStock: true,
            url,
          });
        } catch (e) {}
      });
      
      return items;
    }, BLINKIT_URL, query);
    
    return products;
    
  } catch (error) {
    console.error('[Blinkit] Browser error:', error.message);
    return [];
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
  }
}

/**
 * Main search function
 */
export async function searchBlinkit(query, location) {
  console.log(`[Blinkit] Searching for: ${query}, Pincode: ${location?.pincode}`);
  
  // Try API first (faster)
  let products = await tryApiApproach(query, location);
  
  // Fall back to browser if API fails
  if (!products || products.length === 0) {
    console.log('[Blinkit] Trying browser approach...');
    products = await tryBrowserApproach(query, location);
  }
  
  console.log(`[Blinkit] Found ${products?.length || 0} products`);
  
  return (products || []).map(p => ({
    id: p.id,
    name: p.name,
    price: p.price,
    originalPrice: p.originalPrice,
    discount: p.originalPrice > p.price 
      ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) 
      : null,
    quantity: p.quantity,
    image: p.image,
    inStock: p.inStock,
    platform: 'Blinkit',
    platformLogo: '/logos/blinkit.png',
    deliveryTime: '10-15 mins',
    url: p.url,
  }));
}
