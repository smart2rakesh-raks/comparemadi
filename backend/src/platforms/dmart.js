import axios from 'axios';
import { createStealthPage, humanDelay } from '../browser.js';
import { DMART_RAW_COOKIE } from '../config/cookies.js';

const DMART_URL = 'https://www.dmart.in';

/** Next.js RSC request headers (from dmart.in search) */
const RSC_HEADERS = {
  accept: '*/*',
  'accept-language': 'en-US,en-IN;q=0.9,en-GB;q=0.8,en;q=0.7,hi;q=0.6',
  dnt: '1',
  'next-router-state-tree':
    '%5B%22%22%2C%7B%22children%22%3A%5B%22__PAGE__%22%2C%7B%7D%2Cnull%2Cnull%5D%7D%2Cnull%2Cnull%2Ctrue%5D',
  'next-url': '/',
  priority: 'u=1, i',
  rsc: '1',
  'sec-ch-ua': '"Chromium";v="142", "Google Chrome";v="142", "Not_A Brand";v="99"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"macOS"',
  'sec-fetch-dest': 'empty',
  'sec-fetch-mode': 'cors',
  'sec-fetch-site': 'same-origin',
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
};

/**
 * Try to fetch DMart search via RSC endpoint (no browser)
 */
async function tryRscApproach(query) {
  if (!DMART_RAW_COOKIE) {
    console.log('[DMart] No cookie configured, skipping RSC approach');
    return null;
  }

  const url = `${DMART_URL}/search?searchTerm=${encodeURIComponent(query)}&_rsc=8kzk2`;
  try {
    console.log('[DMart] Trying RSC request...');
    const response = await axios({
      method: 'GET',
      url,
      headers: {
        ...RSC_HEADERS,
        Cookie: DMART_RAW_COOKIE,
      },
      timeout: 15000,
      responseType: 'text',
      validateStatus: () => true,
    });

    if (response.status !== 200) {
      console.log('[DMart] RSC status:', response.status);
      return null;
    }

    const text = response.data;
    const products = parseDmartResponse(text);
    if (products.length > 0) {
      console.log(`[DMart] RSC parsed ${products.length} products`);
      return products;
    }
  } catch (err) {
    console.log('[DMart] RSC error:', err.response?.status ?? err.message);
  }
  return null;
}

/**
 * Parse DMart RSC or HTML response into product list.
 * Handles: RSC payload lines, __NEXT_DATA__, and inline JSON product arrays.
 */
function parseDmartResponse(text) {
  const products = [];
  const seen = new Set();

  // 1) Try __NEXT_DATA__ (Next.js JSON in HTML)
  const nextDataMatch = text.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (nextDataMatch) {
    try {
      const data = JSON.parse(nextDataMatch[1]);
      extractFromNextData(data, products, seen);
    } catch (e) {
      // ignore
    }
  }

  // 2) RSC payload: look for JSON-like chunks (product names, prices, "id", "slug")
  if (products.length === 0) {
    extractFromRscText(text, products, seen);
  }

  // 3) Loose regex fallback: "name":"...","price":... or "sellingPrice":...
  if (products.length === 0) {
    const priceNameRegex =
      /"(?:name|productName|title)"\s*:\s*"([^"]+)"[\s\S]*?"(?:price|sellingPrice|offerPrice|mrp)"\s*:\s*(\d+(?:\.\d+)?)/gi;
    let m;
    while ((m = priceNameRegex.exec(text)) !== null) {
      const name = m[1].replace(/\\"/g, '"').trim();
      const price = parseFloat(m[2]);
      if (name.length > 2 && price > 0 && price < 100000) {
        const key = `${name}-${price}`;
        if (!seen.has(key)) {
          seen.add(key);
          products.push({
            id: `dmart-${products.length}-${Date.now()}`,
            name,
            price,
            originalPrice: price,
            quantity: '',
            image: '',
            inStock: true,
            url: `${DMART_URL}/search?searchTerm=${encodeURIComponent(name)}`,
          });
        }
      }
    }
  }

  return products.slice(0, 25);
}

function extractFromNextData(obj, products, seen) {
  if (!obj) return;
  if (Array.isArray(obj)) {
    obj.forEach((item) => extractFromNextData(item, products, seen));
    return;
  }
  if (typeof obj !== 'object') return;

  // Product-like object
  const name =
    obj.name ?? obj.productName ?? obj.title ?? obj.displayName ?? '';
  const price =
    parseFloat(obj.price) ||
    parseFloat(obj.sellingPrice) ||
    parseFloat(obj.offerPrice) ||
    parseFloat(obj.mrp) ||
    0;
  if (name && price > 0) {
    const id = obj.id ?? obj.productId ?? obj.sku ?? `dmart-${products.length}`;
    const key = `${id}-${name}-${price}`;
    if (!seen.has(key)) {
      seen.add(key);
      products.push({
        id: `dmart-${String(id)}`,
        name: String(name).trim(),
        price,
        originalPrice: parseFloat(obj.mrp) || parseFloat(obj.originalPrice) || price,
        quantity: obj.unit ?? obj.quantity ?? obj.pack ?? '',
        image: obj.image ?? obj.imageUrl ?? obj.thumbnail ?? '',
        inStock: obj.inStock !== false,
        url:
          obj.url ??
          obj.slug
            ? `${DMART_URL}/product/${obj.slug}`
            : `${DMART_URL}/search?searchTerm=${encodeURIComponent(name)}`,
      });
    }
  }

  for (const v of Object.values(obj)) {
    extractFromNextData(v, products, seen);
  }
}

function extractFromRscText(text, products, seen) {
  // RSC often has escaped JSON in lines; look for "name":"... and "price": or "sellingPrice":
  const combinedRegex =
    /"(?:name|productName|title)"\s*:\s*"((?:[^"\\]|\\.)*)"[\s\S]*?"(?:sellingPrice|price|offerPrice|mrp)"\s*:\s*(\d+(?:\.\d+)?)/gi;
  let m;
  while ((m = combinedRegex.exec(text)) !== null) {
    const name = m[1].replace(/\\"/g, '"').trim();
    const price = parseFloat(m[2]) || 0;
    if (name.length > 2 && price > 0 && price < 100000) {
      const key = `${name}-${price}`;
      if (!seen.has(key)) {
        seen.add(key);
        products.push({
          id: `dmart-${products.length}-${Date.now()}`,
          name,
          price,
          originalPrice: price,
          quantity: '',
          image: '',
          inStock: true,
          url: `${DMART_URL}/search?searchTerm=${encodeURIComponent(name)}`,
        });
      }
    }
  }
}

/**
 * Parse raw cookie string into cookie objects for Puppeteer
 */
function parseCookies(rawCookie, domain) {
  if (!rawCookie) return [];
  return rawCookie
    .split(';')
    .map((pair) => {
      const [name, ...valueParts] = pair.trim().split('=');
      return {
        name: name.trim(),
        value: valueParts.join('=').trim(),
        domain,
        path: '/',
      };
    })
    .filter((c) => c.name && c.value);
}

/**
 * Browser fallback: load search page with cookies and scrape DOM
 */
async function tryBrowserApproach(query, location) {
  let page = null;
  try {
    page = await createStealthPage();

    if (DMART_RAW_COOKIE) {
      const cookies = parseCookies(DMART_RAW_COOKIE, '.dmart.in');
      if (cookies.length) await page.setCookie(...cookies);
    }

    const searchUrl = `${DMART_URL}/search?searchTerm=${encodeURIComponent(query)}`;
    console.log('[DMart] Loading search in browser:', searchUrl);
    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000,
    });
    await humanDelay(3000, 4000);

    const products = await page.evaluate((baseUrl, searchQuery) => {
      const items = [];
      const seen = new Set();

      const cards = document.querySelectorAll(
        '[class*="product"], [class*="Product"], [class*="card"], a[href*="/product/"], [data-testid*="product"]'
      );
      let elements = Array.from(cards);
      if (elements.length === 0) {
        elements = Array.from(document.querySelectorAll('div, li')).filter(
          (el) => {
            const text = el.textContent || '';
            const rect = el.getBoundingClientRect();
            return /₹\s*\d+/.test(text) && rect.height > 80 && rect.height < 600;
          }
        );
      }

      elements.slice(0, 30).forEach((el, idx) => {
        try {
          const text = el.textContent || '';
          const key = text.substring(0, 40).replace(/\s/g, '');
          if (seen.has(key)) return;
          seen.add(key);

          const prices = (text.match(/₹\s*(\d+(?:\.\d{2})?)/g) || [])
            .map((p) => parseFloat(p.replace(/[₹\s,]/g, '')))
            .filter((p) => p > 0 && p < 50000);
          if (prices.length === 0) return;

          const price = Math.min(...prices);
          const originalPrice = prices.length > 1 ? Math.max(...prices) : price;

          let name = '';
          const nameEl = el.querySelector(
            '[class*="name"], [class*="Name"], [class*="title"], h3, h4, h5'
          );
          if (nameEl) name = (nameEl.textContent || '').trim().replace(/\s+/g, ' ');
          if (!name || name.includes('₹')) {
            const lines = text
              .split('\n')
              .map((l) => l.trim())
              .filter((l) => l.length > 3 && l.length < 150);
            const valid = lines.filter((l) => !l.includes('₹') && !/^\d/.test(l));
            name = valid.length ? valid.reduce((a, b) => (b.length > a.length ? b : a)) : '';
          }
          name = name.replace(/Add|ADD|Out of Stock/gi, '').trim();
          if (!name || name.length < 3) return;

          const link =
            el.querySelector('a[href*="/product/"]') ||
            el.closest('a[href*="/product/"]');
          let productUrl = link?.href || '';
          if (productUrl && !productUrl.startsWith('http'))
            productUrl = baseUrl + productUrl;
          if (!productUrl)
            productUrl = `${baseUrl}/search?searchTerm=${encodeURIComponent(searchQuery)}`;

          const qtyMatch = text.match(
            /(\d+(?:\.\d+)?\s*(?:g|gm|kg|ml|l|L|pcs?|pack|Kg|ML|Ltr))/i
          );
          const quantity = qtyMatch ? qtyMatch[1] : '';
          const img = el.querySelector('img');
          const image = img?.src && img.src.startsWith('http') ? img.src : '';

          items.push({
            id: `dmart-${idx}-${Date.now()}`,
            name: name.replace(/\s+/g, ' ').trim(),
            price,
            originalPrice,
            quantity,
            image,
            inStock: !text.toLowerCase().includes('out of stock'),
            url: productUrl,
          });
        } catch (e) {}
      });
      return items.slice(0, 20);
    }, DMART_URL, query);

    console.log('[DMart] Browser found', products.length, 'products');
    return products;
  } catch (err) {
    console.error('[DMart] Browser error:', err.message);
    return [];
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/**
 * Search products on DMart Ready
 */
export async function searchDmart(query, location) {
  console.log(`[DMart] Searching for: ${query}, Pincode: ${location?.pincode}`);

  let products = await tryRscApproach(query);
  if (!products || products.length === 0) {
    console.log('[DMart] Falling back to browser...');
    products = await tryBrowserApproach(query, location);
  }

  console.log(`[DMart] Found ${products?.length ?? 0} products`);

  return (products || []).map((p) => ({
    id: p.id,
    name: p.name,
    price: p.price,
    originalPrice: p.originalPrice,
    discount:
      p.originalPrice > p.price
        ? Math.round(
            ((p.originalPrice - p.price) / p.originalPrice) * 100
          )
        : null,
    quantity: p.quantity,
    image: p.image,
    inStock: p.inStock,
    platform: 'DMart',
    platformLogo: '/logos/dmart.png',
    deliveryTime: 'Same Day',
    url: p.url,
  }));
}
