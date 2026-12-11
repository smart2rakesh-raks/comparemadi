import axios from 'axios';
import { writeFileSync } from 'fs';
import { createStealthPage, humanDelay } from '../browser.js';
import { BIGBASKET_API_CONFIG, BIGBASKET_RAW_COOKIE } from '../config/cookies.js';

const BIGBASKET_URL = 'https://www.bigbasket.com';
const BIGBASKET_API = 'https://www.bigbasket.com/listing-svc/v2/products';

/**
 * Slugify query for API (e.g. "Full Cream Milk" -> "full-cream-milk")
 */
function slugify(query) {
  return query
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 80) || 'products';
}

/**
 * Try BigBasket listing-svc/v2/products API
 */
async function tryApiApproach(query, location) {
  if (!BIGBASKET_RAW_COOKIE || BIGBASKET_RAW_COOKIE.length < 50) {
    console.log('[BigBasket] API cookie not set, skipping API approach');
    return null;
  }

  const slug = slugify(query);
  const bucketId = BIGBASKET_API_CONFIG?.bucket_id ?? 64;
  const version = BIGBASKET_API_CONFIG?.common_client_static_version ?? '101';

  try {
    console.log('[BigBasket] Trying API approach...');

    const response = await axios({
      method: 'GET',
      url: BIGBASKET_API,
      params: {
        type: 'ps',
        slug,
        page: 1,
        bucket_id: bucketId,
      },
      headers: {
        'accept': '*/*',
        'accept-language': 'en-US,en-IN;q=0.9,en-GB;q=0.8,en;q=0.7,hi;q=0.6',
        'common-client-static-version': version,
        'content-type': 'application/json',
        'Cookie': BIGBASKET_RAW_COOKIE,
        'dnt': '1',
        'osmos-enabled': 'true',
        'priority': 'u=1, i',
        'sec-ch-ua': '"Chromium";v="142", "Google Chrome";v="142", "Not_A Brand";v="99"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"macOS"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
        'x-channel': 'BB-WEB',
        'x-entry-context': 'bbnow',
        'x-entry-context-id': '10',
        'x-integrated-fc-door-visible': 'false',
        'x-tracker': '38ea2d52-bda8-4724-8933-cd7971cc149b',
      },
      timeout: 15000,
    });

    const products = parseBigBasketResponse(response.data);
    if (products.length > 0) {
      console.log(`[BigBasket] API returned ${products.length} products`);
      return products;
    }
  } catch (error) {
    console.log('[BigBasket] API error:', error.response?.status ?? error.message);
    if (error.response?.data) {
      const preview = JSON.stringify(error.response.data).substring(0, 200);
      console.log('[BigBasket] API response:', preview);
    }
  }

  return null;
}

/**
 * Recursively find and extract product objects from BigBasket API response
 */
function parseBigBasketResponse(data) {
  const products = [];

  function findProducts(obj) {
    if (!obj) return;

    if (obj.id != null && (obj.name || obj.product_name || obj.title)) {
      const p = extractProduct(obj);
      if (p) products.push(p);
      return;
    }

    if (Array.isArray(obj)) {
      obj.forEach(item => findProducts(item));
      return;
    }

    if (typeof obj !== 'object') return;

    const keys = ['products', 'product_list', 'data', 'results', 'items', 'list', 'response', 'payload'];
    for (const key of keys) {
      const val = obj[key];
      if (Array.isArray(val)) {
        val.forEach(item => findProducts(item));
      } else if (val && typeof val === 'object') {
        findProducts(val);
      }
    }

    Object.values(obj).forEach(val => {
      if (val && typeof val === 'object' && !Array.isArray(val) && (val.id != null || val.product_id != null)) {
        findProducts(val);
      }
    });
  }

  try {
    findProducts(data);
  } catch (e) {
    console.log('[BigBasket] Parse error:', e.message);
  }

  return products;
}

/**
 * Map BigBasket product object to our format
 */
function extractProduct(obj) {
  if (!obj) return null;

  const id = obj.id ?? obj.product_id ?? obj.sku_id;
  const name = obj.name ?? obj.product_name ?? obj.title ?? obj.display_name ?? obj.p_desc;

  if (!name || (id == null && !name)) return null;

  let price = 0;
  let mrp = 0;
  const priceFields = ['selling_price', 'sp', 'price', 'offer_price', 'sale_price'];
  const mrpFields = ['mrp', 'actual_price', 'list_price', 'max_price', 'original_price'];

  for (const f of priceFields) {
    if (obj[f] != null) {
      price = parseFloat(obj[f]);
      break;
    }
  }
  for (const f of mrpFields) {
    if (obj[f] != null) {
      mrp = parseFloat(obj[f]);
      break;
    }
  }

  if (price === 0 && mrp > 0) price = mrp;
  if (mrp === 0 && price > 0) mrp = price;
  if (price === 0) return null;

  const image =
    obj.image_url ??
    obj.img_url ??
    obj.images?.[0] ??
    (Array.isArray(obj.images) ? obj.images[0] : null) ??
    obj.thumbnail ??
    '';

  const quantity =
    obj.quantity ??
    obj.unit ??
    obj.pack_desc ??
    obj.weight ??
    obj.size ??
    '';

  const productSlug = obj.slug ?? obj.url ?? slugify(name);
  const path = obj.web_url ?? obj.deep_link ?? obj.url ?? obj.p_url;
  const url = path && path.startsWith('http')
    ? path
    : path && path.startsWith('/')
      ? `${BIGBASKET_URL}${path}`
      : `${BIGBASKET_URL}/pd/${productSlug}/`;

  const inStock =
    obj.in_stock !== false &&
    obj.is_available !== false &&
    obj.out_of_stock !== true;

  return {
    id: `bigbasket-${id ?? name.substring(0, 20).replace(/\s/g, '-')}`,
    name: String(name).trim(),
    price,
    originalPrice: mrp,
    quantity: String(quantity).trim(),
    image: typeof image === 'string' ? image : (image?.url ?? image?.src ?? ''),
    inStock,
    url,
  };
}

/**
 * Browser fallback: load search page and scrape DOM
 */
async function tryBrowserApproach(query, location) {
  let page = null;

  try {
    page = await createStealthPage();

    const searchUrl = `${BIGBASKET_URL}/ps/?q=${encodeURIComponent(query)}&nc=as`;
    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });

    await humanDelay(4000, 5000);

    // Scroll to trigger lazy loading
    await page.evaluate(() => window.scrollBy(0, 800));
    await humanDelay(2000, 3000);

    const products = await page.evaluate((baseUrl, searchQuery) => {
      const items = [];
      const seen = new Set();

      // BigBasket product links always contain "/pd/" in the href
      const pdLinks = document.querySelectorAll('a[href*="/pd/"]');
      
      pdLinks.forEach((link, idx) => {
        try {
          // Use the parent container that holds the full card
          const card = link.closest('li') || link.closest('div') || link;
          const text = (card.textContent || '').replace(/\s+/g, ' ').trim();
          const href = link.href || '';

          // Deduplicate by href
          if (seen.has(href)) return;
          seen.add(href);

          // Extract price: ₹<number>
          const prices = (text.match(/₹\s*(\d+(?:\.\d{2})?)/g) || [])
            .map((p) => parseFloat(p.replace(/[₹\s]/g, '')))
            .filter((p) => p > 0 && p < 10000);
          if (prices.length === 0) return;

          const price = Math.min(...prices);
          const originalPrice = prices.length > 1 ? Math.max(...prices) : price;

          // Product name: BigBasket text is like "10 minsNandiniPasteurised Toned Milk500 ml - Pouch₹24Add"
          // Strategy: strip everything after ₹, strip delivery time, strip "Add" etc.
          let cleanText = text
            .replace(/₹.*$/g, '')         // Remove everything from ₹ onwards
            .replace(/\d+\s*mins?\s*/gi, '')  // Remove "10 mins" anywhere
            .replace(/\d+(?:\.\d+)?\s*Ratings?\s*/gi, '') // Remove "43626 Ratings" or "4.1 Ratings"
            .replace(/\d+%\s*OFF\s*/gi, '')    // Remove "3% OFF"
            .replace(/Har Din Sasta!?\s*/gi, '') // Remove promotional text
            .replace(/Add\s*$/gi, '')
            .replace(/\s+/g, ' ')
            .trim();
          
          // Fix concatenated brand+name (e.g. "NandiniPasteurised" → "Nandini Pasteurised")
          cleanText = cleanText.replace(/([a-z])([A-Z])/g, '$1 $2');
          // Fix "A+Slim" → "A+ Slim"
          cleanText = cleanText.replace(/([+])([A-Z])/g, '$1 $2');
          // Fix concatenated name+quantity (e.g. "Lassi180 ml" → "Lassi 180 ml")
          cleanText = cleanText.replace(/([a-zA-Z])(\d+\s*(?:ml|l|g|gm|kg|kgs|ltr|litre))/gi, '$1 $2');

          // Extract quantity: patterns like "500 ml - Pouch", "1 L - Carton", "200 g"
          const qtyMatch = cleanText.match(/(\d+(?:\.\d+)?\s*(?:ml|l|g|gm|kg|kgs|ltr|litre|pcs?|pack)\s*(?:-\s*[\w\s]+)?)/i);
          const quantity = qtyMatch 
            ? qtyMatch[1].replace(/\s*-\s*[\w\s]+$/i, '').trim()  // Remove "- PET Bottle" suffix
            : '';

          // Product name: strip quantity and packaging from end
          let name = cleanText
            .replace(/\d+(?:\.\d+)?\s*(?:ml|l|g|gm|kg|kgs|ltr|litre|pcs?|pack)\s*(?:-\s*(?:Pouch|Carton|Bottle|Pack|Tetra|Bag|Box|Sachet|PET\s*\w*)\s*)?$/i, '')
            .replace(/\s+/g, ' ')
            .trim();

          if (!name || name.length < 3) return;

          // Extract image
          const img = card.querySelector('img');
          const image = img?.src || '';

          items.push({
            id: `bigbasket-${idx}-${Date.now()}`,
            name,
            price,
            originalPrice,
            quantity,
            image: image && image.startsWith('http') ? image : '',
            inStock: !text.toLowerCase().includes('out of stock'),
            url: href || `${baseUrl}/ps/?q=${encodeURIComponent(searchQuery)}`,
          });
        } catch (e) {}
      });

      return items.slice(0, 20);
    }, BIGBASKET_URL, query);

    console.log(`[BigBasket] Browser found ${products.length} products`);
    return products;
  } catch (error) {
    console.error('[BigBasket] Browser error:', error.message);
    return [];
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/**
 * Search products on BigBasket (API first, then browser)
 */
export async function searchBigBasket(query, location) {
  console.log(`[BigBasket] Searching for: ${query}, Pincode: ${location?.pincode}`);

  let products = await tryApiApproach(query, location);

  if (!products || products.length === 0) {
    console.log('[BigBasket] Trying browser approach...');
    products = await tryBrowserApproach(query, location);
  }

  console.log(`[BigBasket] Found ${products?.length ?? 0} products`);

  return (products ?? []).map((p) => ({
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
    platform: 'BigBasket',
    platformLogo: '/logos/bigbasket.png',
    deliveryTime: '10-20 mins',
    url: p.url,
  }));
}
