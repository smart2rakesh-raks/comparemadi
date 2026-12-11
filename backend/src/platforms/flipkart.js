import axios from 'axios';
import { writeFileSync } from 'fs';
import { createStealthPage, humanDelay } from '../browser.js';
import {
  FLIPKART_RAW_COOKIE as CONFIG_COOKIE,
  FLIPKART_API_CONFIG as CONFIG_API,
} from '../config/cookies.js';

const FLIPKART_URL = 'https://www.flipkart.com';
const FLIPKART_SEARCH_URL = `${FLIPKART_URL}/search`;

// Use GROCERY marketplace (Flipkart Minutes / Supermart)
function buildFlipkartSearchUrl(query, marketplace = 'GROCERY') {
  const params = new URLSearchParams({
    q: query,
    as: 'on',
    'as-show': 'on',
    marketplace,
  });
  return `${FLIPKART_SEARCH_URL}?${params}`;
}

// Rome API for Flipkart page fetch (works without cookies for regular search)
const ROME_API = 'https://2.rome.api.flipkart.com/api/4/page/fetch';

// Use config if set
const FLIPKART_RAW_COOKIE =
  typeof CONFIG_COOKIE === 'string' && CONFIG_COOKIE.length > 0 ? CONFIG_COOKIE : '';
const FLIPKART_API_CONFIG = CONFIG_API || {};

/**
 * Parse products from Flipkart's __INITIAL_STATE__ or API response.
 * Flipkart embeds product data inside nested widget/slot structures.
 */
function parseFlipkartResponse(data, query) {
  const products = [];
  const seen = new Set();

  function walk(obj, depth) {
    if (!obj || depth > 12) return;

    // Check if this object looks like a product
    if (typeof obj === 'object' && !Array.isArray(obj)) {
      const hasProduct = obj.productId || obj.listingId
        || (obj.title && (obj.sellingPrice != null || obj.price != null || obj.finalPrice != null));
      if (hasProduct) {
        const product = extractProduct(obj);
        if (product && !seen.has(product.id)) {
          seen.add(product.id);
          products.push(product);
        }
        return;
      }

      // Check for productInfo wrapper
      if (obj.productInfo) {
        walk(obj.productInfo, depth + 1);
        return;
      }
    }

    // Recurse into known container keys
    if (typeof obj === 'object' && !Array.isArray(obj)) {
      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (Array.isArray(val)) {
          val.forEach(item => walk(item, depth + 1));
        } else if (val && typeof val === 'object') {
          walk(val, depth + 1);
        }
      }
    }

    if (Array.isArray(obj)) {
      obj.forEach(item => walk(item, depth + 1));
    }
  }

  try { walk(data, 0); } catch (e) { console.log('[Flipkart] Parse error:', e.message); }
  return products;
}

/**
 * Extract a normalized product from a Flipkart product object.
 */
function extractProduct(obj) {
  if (!obj) return null;

  const p = obj.productInfo || obj;
  const id = p.productId || p.product_id || p.id || p.listingId;
  const name = p.title || p.product_title || p.name || p.displayName;
  if (!name) return null;

  let price = 0;
  let mrp = 0;
  const rawPrice = p.sellingPrice ?? p.finalPrice ?? p.price ?? p.offerPrice;
  const rawMrp = p.mrp ?? p.originalPrice ?? p.maxPrice;
  if (rawPrice != null) price = parseFloat(String(rawPrice).replace(/[^0-9.]/g, '')) || 0;
  if (rawMrp != null) mrp = parseFloat(String(rawMrp).replace(/[^0-9.]/g, '')) || 0;
  if (price === 0 && mrp > 0) price = mrp;
  if (mrp === 0 && price > 0) mrp = price;
  if (price === 0) return null;

  const image = p.imageUrl || p.image_url || p.image || (p.images && p.images[0]) || '';
  const productUrl = p.productUrl || p.product_url || p.url || p.link;
  const url = productUrl
    ? (productUrl.startsWith('http') ? productUrl : `${FLIPKART_URL}${productUrl.startsWith('/') ? '' : '/'}${productUrl}`)
    : `${FLIPKART_SEARCH_URL}?q=${encodeURIComponent(name)}`;

  return {
    id: `flipkart-${id || Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    price,
    originalPrice: mrp,
    quantity: p.quantity || p.unit || '',
    image,
    inStock: p.inStock !== false && p.in_stock !== false,
    url,
  };
}

/**
 * Try Rome API directly (works for regular Flipkart, not grocery without location)
 */
async function tryRomeApiApproach(query, location) {
  try {
    console.log('[Flipkart] Trying Rome API approach...');
    const response = await axios({
      method: 'POST',
      url: ROME_API,
      headers: {
        'content-type': 'application/json',
        'x-user-agent': 'Mozilla/5.0 FKUA/website/42/website/Desktop',
        'origin': FLIPKART_URL,
        'referer': `${FLIPKART_URL}/`,
      },
      data: { pageUri: `/search?q=${encodeURIComponent(query)}&marketplace=GROCERY` },
      timeout: 15000,
    });

    const products = parseFlipkartResponse(response.data, query);
    if (products.length > 0) {
      console.log(`[Flipkart] Rome API returned ${products.length} products`);
      return products;
    }
  } catch (error) {
    console.log('[Flipkart] Rome API error:', error.response?.status || error.message);
  }
  return null;
}

/**
 * Strategy: Use stealth browser to visit flipkart.com, establish session,
 * then navigate to GROCERY search and intercept the page/fetch API response.
 *
 * Steps:
 *   1. Visit flipkart.com homepage (gets session cookies, location prompt)
 *   2. Close login popup if present
 *   3. Navigate to the grocery search URL
 *   4. Intercept the API response that loads product data
 *   5. Fallback: parse __INITIAL_STATE__ from the page HTML
 *   6. Fallback: DOM scraping
 */
async function tryBrowserApproach(query, location) {
  let page = null;
  let capturedProducts = [];

  try {
    page = await createStealthPage();

    // Block heavy assets
    await page.setRequestInterception(true);
    page.on('request', req => {
      const type = req.resourceType();
      if (['image', 'font', 'media'].includes(type)) {
        req.abort();
      } else {
        req.continue();
      }
    });

    // Intercept API responses that contain product data
    page.on('response', async response => {
      const url = response.url();
      // Flipkart uses rome API or /api/4/page/fetch for page data
      if (url.includes('/api/4/page/fetch') || url.includes('rome.api.flipkart.com')
          || url.includes('/api/') && url.includes('page')) {
        try {
          const text = await response.text();
          if (text && text.length > 500 && (text.includes('"title"') || text.includes('"productId"'))) {
            const data = JSON.parse(text);
            const prods = parseFlipkartResponse(data, query);
            if (prods.length > 0) {
              console.log(`[Flipkart] Intercepted ${prods.length} products from API`);
              capturedProducts.push(...prods);
            }
          }
        } catch (e) { /* ignore parse errors */ }
      }
    });

    // Step 1: Visit Flipkart homepage to get session
    console.log('[Flipkart] Step 1: Visiting flipkart.com for session...');
    await page.goto(FLIPKART_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await humanDelay(2000, 3000);

    // Close login popup if present
    try {
      const closeBtn = await page.$('button._2KpZ6l._2doB2z, [class*="close"], button[class*="dismiss"]');
      if (closeBtn) {
        await closeBtn.click();
        await humanDelay(500, 1000);
        console.log('[Flipkart] Closed login popup');
      }
    } catch (e) {}

    // Step 2: Navigate to grocery search
    const searchUrl = buildFlipkartSearchUrl(query, 'GROCERY');
    console.log(`[Flipkart] Step 2: Loading grocery search: ${searchUrl}`);
    await page.goto(searchUrl, { waitUntil: 'networkidle2', timeout: 45000 });
    await humanDelay(3000, 5000);

    // Check intercepted products
    if (capturedProducts.length > 0) {
      console.log(`[Flipkart] Got ${capturedProducts.length} products via network interception`);
      const seen = new Set();
      return capturedProducts.filter(p => {
        if (seen.has(p.name + p.price)) return false;
        seen.add(p.name + p.price);
        return true;
      });
    }

    // Step 3: Try extracting __INITIAL_STATE__ from the page
    console.log('[Flipkart] No API products intercepted, trying __INITIAL_STATE__...');
    const initialStateProducts = await page.evaluate(() => {
      try {
        const state = window.__INITIAL_STATE__;
        if (!state) return [];
        return JSON.stringify(state);
      } catch (e) { return ''; }
    });

    if (initialStateProducts && initialStateProducts.length > 100) {
      try {
        const stateData = JSON.parse(initialStateProducts);
        const prods = parseFlipkartResponse(stateData, query);
        if (prods.length > 0) {
          console.log(`[Flipkart] __INITIAL_STATE__ yielded ${prods.length} products`);
          return prods;
        }
      } catch (e) {}
    }

    // Step 4: Try regular (non-GROCERY) search if grocery returned nothing
    console.log('[Flipkart] Trying non-grocery search...');
    const regularUrl = buildFlipkartSearchUrl(query, 'FLIPKART');
    await page.goto(regularUrl, { waitUntil: 'networkidle2', timeout: 30000 });
    await humanDelay(3000, 4000);

    if (capturedProducts.length > 0) {
      const seen = new Set();
      return capturedProducts.filter(p => {
        if (seen.has(p.name + p.price)) return false;
        seen.add(p.name + p.price);
        return true;
      });
    }

    // Step 5: Final fallback — DOM scraping with [data-id] product cards
    console.log('[Flipkart] Trying DOM scraping...');
    try {
      await page.screenshot({ path: '/tmp/flipkart-search.png', fullPage: false });
      const html = await page.content();
      writeFileSync('/tmp/flipkart-page.html', html);
      console.log('[Flipkart] Debug files saved');
    } catch (e) {}

    // Scroll to load more products
    await page.evaluate(() => window.scrollBy(0, 800));
    await humanDelay(2000, 3000);

    const domProducts = await page.evaluate((baseUrl) => {
      const items = [];
      const seen = new Set();

      // Flipkart uses [data-id] on product card containers
      const cards = document.querySelectorAll('[data-id]');

      cards.forEach((card, idx) => {
        try {
          const text = card.textContent || '';

          // Skip tiny cards (ads, banners)
          if (text.length < 20) return;

          // Extract name from a[title] attribute (most reliable)
          let name = '';
          const titleEl = card.querySelector('a[title]');
          if (titleEl) {
            name = titleEl.getAttribute('title') || titleEl.textContent?.trim() || '';
          }
          if (!name || name.length < 4) {
            // Fallback: find the longest link text that's not a price
            const links = card.querySelectorAll('a');
            for (const link of links) {
              const t = link.textContent?.trim() || '';
              if (t.length > name.length && !t.includes('₹') && t.length < 200
                  && !/^(Add|Buy|Cart)/i.test(t)) {
                name = t;
              }
            }
          }
          if (!name || name.length < 4) return;

          // Dedup by name
          const nameKey = name.toLowerCase().replace(/\s+/g, '').substring(0, 50);
          if (seen.has(nameKey)) return;
          seen.add(nameKey);

          // Extract prices — find ₹ symbols near reasonable values
          const priceMatches = text.match(/₹\s*([\d,]+)/g) || [];
          const allPrices = priceMatches
            .map(p => parseInt(p.replace(/[₹\s,]/g, ''), 10))
            .filter(p => p > 0 && p < 50000);

          if (allPrices.length === 0) return;

          // Selling price = smallest, MRP = second value (if reasonable)
          const sellingPrice = Math.min(...allPrices);
          // MRP should be within 3x of selling price (avoid capturing product IDs)
          const mrpCandidates = allPrices.filter(p => p >= sellingPrice && p <= sellingPrice * 3);
          const mrp = mrpCandidates.length > 1 ? Math.max(...mrpCandidates) : sellingPrice;

          // Extract quantity
          const qtyMatch = text.match(/(\d+(?:\.\d+)?\s*(?:ml|l|ltr|litre|g|gm|kg|pcs|pack|packets?))\b/i);
          const quantity = qtyMatch ? qtyMatch[1].trim() : '';

          // Image
          const img = card.querySelector('img');
          const image = img?.src || '';

          // URL
          const link = card.querySelector('a[href*="/p/"]') || card.querySelector('a[href]');
          const href = link?.href || '';
          const url = href.startsWith('http') ? href : (href ? `${baseUrl}${href.startsWith('/') ? '' : '/'}${href}` : '');

          // Skip "Currently unavailable" as a name
          if (name.toLowerCase().includes('currently unavailable')) return;

          items.push({
            id: `flipkart-${idx}-${Date.now()}`,
            name: name.replace(/\s+/g, ' ').trim(),
            price: sellingPrice,
            originalPrice: mrp,
            quantity,
            image: image.startsWith('http') ? image : '',
            inStock: !text.toLowerCase().includes('currently unavailable'),
            url: url || `${baseUrl}/search`,
          });
        } catch (e) {}
      });

      return items.slice(0, 25);
    }, FLIPKART_URL);

    return domProducts;

  } catch (error) {
    console.error('[Flipkart] Browser error:', error.message);
    return [];
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/**
 * Search Flipkart (Rome API → browser with interception → DOM scraping)
 */
export async function searchFlipkart(query, location) {
  console.log('[Flipkart] Searching for:', query, 'Pincode:', location?.pincode);

  // Try Rome API first (fast, no browser needed)
  let list = await tryRomeApiApproach(query, location);

  // Fall back to browser approach with network interception
  if (!list || list.length === 0) {
    console.log('[Flipkart] Trying browser approach...');
    list = await tryBrowserApproach(query, location);
  }
  list = list || [];

  console.log('[Flipkart] Found', list.length, 'products');

  return list.map(p => ({
    id: p.id,
    name: p.name,
    price: p.price,
    originalPrice: p.originalPrice,
    discount:
      p.originalPrice > p.price
        ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
        : null,
    quantity: p.quantity,
    image: p.image,
    inStock: p.inStock,
    platform: 'Flipkart',
    platformLogo: '/logos/flipkart.png',
    deliveryTime: '10-15 mins',
    url: p.url,
  }));
}
