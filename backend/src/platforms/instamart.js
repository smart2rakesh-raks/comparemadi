import axios from 'axios';
import { writeFileSync } from 'fs';
import { createStealthPage, humanDelay } from '../browser.js';
import { INSTAMART_RAW_COOKIE as CONFIG_COOKIE } from '../config/cookies.js';

const SWIGGY_URL = 'https://www.swiggy.com';
const INSTAMART_URL = `${SWIGGY_URL}/instamart`;
const INSTAMART_API = `${SWIGGY_URL}/api/instamart/search/v2`;

// Instamart location config (Bangalore)
const INSTAMART_CONFIG = {
  lat: '12.9267951',
  lng: '77.60970809999999',
};

// Use cookie from config if set
const INSTAMART_RAW_COOKIE =
  typeof CONFIG_COOKIE === 'string' && CONFIG_COOKIE.length > 0
    ? CONFIG_COOKIE
    : '';

/**
 * Parse Instamart API response — recursively find product objects
 */
function parseInstamartResponse(data, query) {
  const products = [];
  const seenIds = new Set();

  function walk(obj) {
    if (!obj || typeof obj !== 'object') return;

    // Leaf: looks like a product
    if (obj.product_id || (obj.id && obj.display_name)) {
      const p = extractProduct(obj);
      if (p && !seenIds.has(p.id)) {
        seenIds.add(p.id);
        products.push(p);
      }
      return;
    }

    // Swiggy nests products inside widgets/data/cards/items/products
    for (const key of ['widgets', 'data', 'cards', 'items', 'products', 'product_list']) {
      const child = obj[key];
      if (Array.isArray(child)) {
        child.forEach(c => walk(c));
      } else if (child && typeof child === 'object') {
        walk(child);
      }
    }

    if (Array.isArray(obj)) {
      obj.forEach(item => walk(item));
    }
  }

  try { walk(data); } catch (e) { console.log('[Instamart] Parse error:', e.message); }
  return products;
}

/**
 * Extract a product from a Swiggy Instamart object
 */
function extractProduct(obj) {
  if (!obj) return null;

  const id = obj.product_id || obj.id || obj.item_id;
  const name = obj.display_name || obj.name || obj.product_name;
  if (!name) return null;

  // Prices
  let price = 0;
  let mrp = 0;

  if (obj.variations && Array.isArray(obj.variations) && obj.variations.length > 0) {
    const v = obj.variations[0];
    price = parseFloat(v.price?.offer_price ?? v.offer_price ?? v.price ?? 0);
    mrp = parseFloat(v.price?.mrp ?? v.mrp ?? price);
  }
  if (!price && obj.price != null) price = parseFloat(obj.price);
  if (!price && obj.offer_price != null) price = parseFloat(obj.offer_price);
  if (!price && obj.selling_price != null) price = parseFloat(obj.selling_price);
  if (obj.mrp != null) mrp = parseFloat(obj.mrp);
  if (obj.max_price != null && !mrp) mrp = parseFloat(obj.max_price);
  if (price === 0 && mrp > 0) price = mrp;
  if (mrp === 0 && price > 0) mrp = price;
  if (price === 0) return null;

  const image = obj.image_url || obj.image || obj.product_image
    || (obj.images && obj.images[0]) || '';

  const quantity = obj.quantity || obj.unit || obj.pack_size
    || obj.weight || (obj.variations?.[0]?.quantity) || '';

  const slug = obj.slug || '';
  const url = slug ? `${INSTAMART_URL}/item/${slug}` : `${INSTAMART_URL}/search`;

  return {
    id: `instamart-${id || Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    price,
    originalPrice: mrp,
    quantity: String(quantity),
    image,
    inStock: obj.in_stock !== false,
    url,
  };
}

/**
 * Try direct API call with configured cookie
 */
async function tryApiApproach(query, location) {
  if (!INSTAMART_RAW_COOKIE) {
    console.log('[Instamart] No cookie configured, skipping API approach');
    return null;
  }

  try {
    console.log('[Instamart] Trying direct API approach...');

    const params = new URLSearchParams({
      offset: '0',
      ageConsent: 'false',
      layoutId: '4987',
      voiceSearchTrackingId: '',
      storeId: '1393564',
      primaryStoreId: '1393564',
      secondaryStoreId: '1396284',
    });

    const response = await axios({
      method: 'POST',
      url: `${INSTAMART_API}?${params}`,
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'origin': SWIGGY_URL,
        'referer': `${INSTAMART_URL}/search?custom_back=true&query=${encodeURIComponent(query)}`,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Cookie': INSTAMART_RAW_COOKIE,
      },
      data: {
        facets: [],
        sortAttribute: '',
        query,
        search_results_offset: '0',
        page_type: 'INSTAMART_SEARCH_PAGE',
        is_pre_search_tag: false,
      },
      timeout: 15000,
      validateStatus: s => s < 400,
    });

    if (!response.data || typeof response.data !== 'object') return null;
    const products = parseInstamartResponse(response.data, query);
    if (products.length > 0) {
      console.log(`[Instamart] Direct API returned ${products.length} products`);
      return products;
    }
  } catch (error) {
    console.log('[Instamart] Direct API error:', error.response?.status || error.message);
  }
  return null;
}

/**
 * Strategy: Use stealth browser to establish a fresh Swiggy session,
 * then intercept the search API response that the React app makes.
 * Steps:
 *   1. Visit swiggy.com homepage (establishes WAF token + session cookies)
 *   2. Set location cookies
 *   3. Navigate to Instamart search URL
 *   4. Capture the search/v2 API response via network interception
 *   5. Fallback: try to make API call with browser-obtained cookies
 */
async function tryBrowserApproach(query, location) {
  let page = null;
  let capturedProducts = [];

  try {
    page = await createStealthPage();

    // Set location cookies before navigating
    const cookies = [
      { name: 'lat', value: INSTAMART_CONFIG.lat, domain: '.swiggy.com', path: '/' },
      { name: 'lng', value: INSTAMART_CONFIG.lng, domain: '.swiggy.com', path: '/' },
      { name: 'address', value: 'Bengaluru', domain: '.swiggy.com', path: '/' },
      { name: 'isNative', value: 'false', domain: '.swiggy.com', path: '/' },
      { name: 'platform', value: 'web', domain: '.swiggy.com', path: '/' },
      { name: 'subplatform', value: 'dweb', domain: '.swiggy.com', path: '/' },
    ];
    await page.setCookie(...cookies);

    // Enable request interception to capture API responses
    await page.setRequestInterception(true);
    page.on('request', req => {
      // Block heavy assets to speed up loading
      const type = req.resourceType();
      if (['image', 'font', 'media', 'stylesheet'].includes(type)) {
        req.abort();
      } else {
        req.continue();
      }
    });

    // Listen for the search API response
    page.on('response', async response => {
      const url = response.url();
      if (url.includes('/api/instamart/search') || url.includes('search/v2')) {
        try {
          const text = await response.text();
          if (text && text.startsWith('{')) {
            const data = JSON.parse(text);
            const prods = parseInstamartResponse(data, query);
            if (prods.length > 0) {
              console.log(`[Instamart] Intercepted ${prods.length} products from API`);
              capturedProducts.push(...prods);
            }
          }
        } catch (e) { /* ignore parse errors */ }
      }
    });

    // Step 1: Visit Swiggy homepage to establish session + WAF
    console.log('[Instamart] Step 1: Visiting swiggy.com to get session...');
    await page.goto(SWIGGY_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await humanDelay(3000, 4000);

    // Step 2: Now navigate to Instamart search
    const searchUrl = `${INSTAMART_URL}/search?custom_back=true&query=${encodeURIComponent(query)}`;
    console.log(`[Instamart] Step 2: Loading search: ${searchUrl}`);
    await page.goto(searchUrl, { waitUntil: 'networkidle2', timeout: 30000 });
    await humanDelay(4000, 6000);

    // Check if we captured products from network interception
    if (capturedProducts.length > 0) {
      console.log(`[Instamart] Got ${capturedProducts.length} products via network interception`);
      const seen = new Set();
      return capturedProducts.filter(p => {
        if (seen.has(p.name + p.price)) return false;
        seen.add(p.name + p.price);
        return true;
      });
    }

    // Step 3: Fallback — extract fresh cookies and make API call directly
    console.log('[Instamart] No products intercepted, trying cookie-forwarded API...');
    const browserCookies = await page.cookies();
    const cookieStr = browserCookies.map(c => `${c.name}=${c.value}`).join('; ');

    if (cookieStr.length > 50) {
      console.log(`[Instamart] Got ${browserCookies.length} fresh cookies, making API call...`);

      // Find storeId/layoutId from any intercepted request or use defaults
      const params = new URLSearchParams({
        offset: '0',
        ageConsent: 'false',
        layoutId: '4987',
        voiceSearchTrackingId: '',
        storeId: '1393564',
        primaryStoreId: '1393564',
        secondaryStoreId: '1396284',
      });

      try {
        const resp = await axios({
          method: 'POST',
          url: `${INSTAMART_API}?${params}`,
          headers: {
            'accept': '*/*',
            'content-type': 'application/json',
            'origin': SWIGGY_URL,
            'referer': searchUrl,
            'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Cookie': cookieStr,
          },
          data: {
            facets: [],
            sortAttribute: '',
            query,
            search_results_offset: '0',
            page_type: 'INSTAMART_SEARCH_PAGE',
            is_pre_search_tag: false,
          },
          timeout: 15000,
          validateStatus: s => s < 400,
        });

        if (resp.data && typeof resp.data === 'object') {
          const prods = parseInstamartResponse(resp.data, query);
          if (prods.length > 0) {
            console.log(`[Instamart] Cookie-forwarded API returned ${prods.length} products`);
            return prods;
          }
        }
      } catch (e) {
        console.log('[Instamart] Cookie-forwarded API failed:', e.response?.status || e.message);
      }
    }

    // Step 4: Final fallback — parse DOM
    console.log('[Instamart] Trying DOM extraction...');
    try {
      await page.screenshot({ path: '/tmp/instamart-search.png', fullPage: false });
      const html = await page.content();
      writeFileSync('/tmp/instamart-page.html', html);
      console.log('[Instamart] Debug files saved');
    } catch (e) {}

    await page.evaluate(() => window.scrollBy(0, 500));
    await humanDelay(1500, 2000);

    const domProducts = await page.evaluate((baseUrl) => {
      const items = [];
      const seen = new Set();

      const productCards = document.querySelectorAll(
        '[class*="ProductCard"], [class*="product-card"], [data-testid*="product"], [class*="itemContainer"]'
      );

      productCards.forEach((card, idx) => {
        try {
          const text = card.textContent || '';
          const key = text.substring(0, 50).replace(/\s+/g, '');
          if (seen.has(key)) return;
          seen.add(key);

          const priceMatches = text.match(/₹(\d+)/g) || [];
          const prices = priceMatches
            .map(p => parseInt(p.replace('₹', ''), 10))
            .filter(p => p >= 10 && p < 10000);
          if (prices.length === 0) return;

          const price = prices[0];
          const mrp = prices.length > 1 ? prices[1] : price;

          const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 3 && l.length < 120);
          const validNames = lines.filter(l =>
            !l.includes('₹') && !/^\d+/.test(l) && !/^Add$/i.test(l) && l.length > 5
          );
          const name = validNames.length ? validNames.reduce((a, b) => b.length > a.length ? b : a) : '';
          if (!name || name.length < 4) return;

          const qtyMatch = text.match(/(\d+(?:\.\d+)?\s*(?:ml|l|g|kg|pcs|pack))/i);
          const quantity = qtyMatch ? qtyMatch[1] : '';

          const img = card.querySelector('img');
          const image = img?.src || '';
          const link = card.querySelector('a') || card.closest('a');
          const url = link?.href || `${baseUrl}/search`;

          items.push({
            id: `instamart-${idx}-${Date.now()}`,
            name,
            price,
            originalPrice: mrp >= price ? mrp : price,
            quantity,
            image: image.startsWith('http') ? image : '',
            inStock: true,
            url,
          });
        } catch (e) {}
      });

      return items.slice(0, 25);
    }, INSTAMART_URL);

    return domProducts;

  } catch (error) {
    console.error('[Instamart] Browser error:', error.message);
    return [];
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/**
 * Main search function
 */
export async function searchInstamart(query, location) {
  console.log(`[Instamart] Searching for: ${query}, Pincode: ${location?.pincode}`);

  // Try direct API first (fast if cookie is still fresh)
  let products = await tryApiApproach(query, location);

  // Fall back to browser approach (gets fresh cookies)
  if (!products || products.length === 0) {
    console.log('[Instamart] Trying browser approach...');
    products = await tryBrowserApproach(query, location);
  }

  console.log(`[Instamart] Found ${products?.length || 0} products`);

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
    platform: 'Swiggy Instamart',
    platformLogo: '/logos/instamart.png',
    deliveryTime: '15-30 mins',
    url: p.url,
  }));
}
