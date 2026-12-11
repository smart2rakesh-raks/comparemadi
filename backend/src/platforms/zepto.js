import { writeFileSync } from 'fs';
import { createStealthPage, humanDelay } from '../browser.js';
import { ZEPTO_RAW_COOKIE } from '../config/cookies.js';

const ZEPTO_WEB = 'https://www.zeptonow.com';

/**
 * Parse raw cookie string into cookie objects for Puppeteer
 */
function parseCookies(rawCookie, domain) {
  if (!rawCookie) return [];
  
  return rawCookie.split(';').map(pair => {
    const [name, ...valueParts] = pair.trim().split('=');
    return {
      name: name.trim(),
      value: valueParts.join('=').trim(),
      domain: domain,
      path: '/',
    };
  }).filter(c => c.name && c.value);
}

/**
 * Search Zepto with browser automation
 */
export async function searchZepto(query, location) {
  let page = null;
  
  try {
    console.log(`[Zepto] Searching for: ${query}, Pincode: ${location?.pincode}`);
    page = await createStealthPage();
    
    // Set cookies if available
    if (ZEPTO_RAW_COOKIE) {
      console.log('[Zepto] Setting session cookies');
      const cookies = parseCookies(ZEPTO_RAW_COOKIE, '.zeptonow.com');
      if (cookies.length > 0) {
        await page.setCookie(...cookies);
      }
    }
    
    // Go to homepage first to set location
    console.log('[Zepto] Loading homepage...');
    await page.goto(ZEPTO_WEB, { 
      waitUntil: 'domcontentloaded',
      timeout: 30000 
    });
    
    await humanDelay(3000, 4000);
    
    // Try to handle location popup
    try {
      // Look for location/address button or input
      const locationSelectors = [
        'button[class*="location"]',
        'div[class*="location"]',
        'button:has-text("Deliver")',
        'button:has-text("Select")',
        'input[placeholder*="location"]',
        'input[placeholder*="area"]',
        'input[placeholder*="address"]',
      ];
      
      for (const selector of locationSelectors) {
        const el = await page.$(selector);
        if (el) {
          console.log(`[Zepto] Found location element: ${selector}`);
          await el.click().catch(() => {});
          await humanDelay(1000, 1500);
          break;
        }
      }
      
      // Try to enter pincode
      if (location?.pincode) {
        const inputSelectors = [
          'input[placeholder*="Search"]',
          'input[placeholder*="location"]',
          'input[placeholder*="area"]',
          'input[type="text"]:not([readonly])',
        ];
        
        for (const selector of inputSelectors) {
          const input = await page.$(selector);
          if (input) {
            await input.click();
            await humanDelay(300, 500);
            await input.type(location.pincode, { delay: 80 });
            await humanDelay(2000, 2500);
            
            // Click first suggestion
            const suggestion = await page.$('[class*="suggestion"] div, [class*="dropdown"] div, [class*="result"] div');
            if (suggestion) {
              await suggestion.click();
              await humanDelay(1500, 2000);
            } else {
              await page.keyboard.press('Enter');
              await humanDelay(1500, 2000);
            }
            break;
          }
        }
      }
    } catch (e) {
      console.log('[Zepto] Location setup skipped:', e.message);
    }
    
    // Go to search page
    const searchUrl = `${ZEPTO_WEB}/search?query=${encodeURIComponent(query)}`;
    console.log(`[Zepto] Loading search: ${searchUrl}`);
    
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle2',
      timeout: 45000 
    });
    
    // Wait longer for products to render
    await humanDelay(6000, 7000);
    
    // Scroll to load more
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => window.scrollBy(0, 400));
      await humanDelay(1200, 1800);
    }
    
    // Debug: save screenshot
    try {
      await page.screenshot({ path: '/tmp/zepto-search.png', fullPage: true });
    } catch (e) {}
    
    // Debug: log page info
    const pageDebug = await page.evaluate(() => {
      const divCount = document.querySelectorAll('div').length;
      const imgCount = document.querySelectorAll('img').length;
      const hasRupee = /₹\d+/.test(document.body.innerText);
      return { divCount, imgCount, hasRupee };
    });
    console.log(`[Zepto] Page debug - divs: ${pageDebug.divCount}, imgs: ${pageDebug.imgCount}, hasPrice: ${pageDebug.hasRupee}`);
    
    // Extract products
    const products = await page.evaluate((baseUrl, searchQuery) => {
      const items = [];
      const seen = new Set();
      
      // Find product cards
      const allDivs = Array.from(document.querySelectorAll('div'));
      
      const productCards = allDivs.filter(div => {
        const text = div.innerText || '';
        const rect = div.getBoundingClientRect();
        
        // Must have rupee price >= ₹10
        if (!/₹[1-9]\d+/.test(text)) return false;
        
        // Must have ADD button
        if (!/\bADD\b/i.test(text)) return false;
        
        // Must have image
        if (!div.querySelector('img')) return false;
        
        // Reasonable card size
        if (rect.width < 120 || rect.width > 350) return false;
        if (rect.height < 180 || rect.height > 550) return false;
        
        // Visible
        if (rect.top < 0 || rect.top > 4000) return false;
        
        // Not too much text
        if (text.length > 600) return false;
        
        return true;
      });
      
      productCards.forEach((card, idx) => {
        try {
          const text = card.innerText || '';
          
          // Skip duplicates
          const key = text.substring(0, 80).replace(/\s+/g, '').toLowerCase();
          if (seen.has(key)) return;
          seen.add(key);
          
          // Extract prices (only >= 10 to filter discount %)
          const allPrices = [];
          const priceRegex = /₹(\d+)/g;
          let match;
          while ((match = priceRegex.exec(text)) !== null) {
            const p = parseInt(match[1], 10);
            if (p >= 10 && p < 10000) {
              allPrices.push(p);
            }
          }
          
          if (allPrices.length === 0) return;
          
          // First price is selling price, find MRP if exists
          const price = allPrices[0];
          let mrp = price;
          if (allPrices.length > 1) {
            const higherPrices = allPrices.filter(p => p > price);
            if (higherPrices.length > 0) {
              mrp = Math.min(...higherPrices);
            }
          }
          
          // Extract product name: prefer longest valid line (full product title, not brand only)
          const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 3);
          const skipLine = (line) =>
            /^₹/.test(line) || /^\d+$/.test(line) || /^ADD$/i.test(line) ||
            /^\d+\s*%\s*OFF$/i.test(line) || /^★/.test(line) ||
            /^\d+\s*(g|kg|ml|l|pack|pc|min|mins)$/i.test(line) ||
            /^Premium$/i.test(line) || /^Full Cream$/i.test(line) ||
            /^\d+\.\d+\s*\(/.test(line) || /^1\s*pack/.test(line);
          const validNames = lines.filter(l => l.length > 5 && l.length < 120 && !skipLine(l));
          const name = validNames.length ? validNames.reduce((a, b) => (b.length > a.length ? b : a)) : '';
          if (!name || name.length < 4) return;
          
          // Extract quantity - try multiple patterns
          let quantity = '';
          const qtyPatterns = [
            /(\d+(?:\.\d+)?\s*(?:ml|mL|ML))\b/i,
            /(\d+(?:\.\d+)?\s*(?:l|L|ltr|Ltr|LTR|litre|liter|Litre|Liter))\b/i,
            /(\d+(?:\.\d+)?\s*(?:g|G|gm|Gm|GM|gram|Gram))\b/i,
            /(\d+(?:\.\d+)?\s*(?:kg|Kg|KG|kgs|Kgs))\b/i,
            /(\d+\s*(?:pack|Pack|pc|pcs|Pcs|PCS|pieces|Pieces|count|Count))/i,
            /(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(ml|g|gm|l)/i,
          ];
          for (const pattern of qtyPatterns) {
            const qtyMatch = text.match(pattern);
            if (qtyMatch) {
              if (qtyMatch[2] && qtyMatch[3]) {
                const total = parseFloat(qtyMatch[1]) * parseFloat(qtyMatch[2]);
                quantity = `${total}${qtyMatch[3]}`;
              } else {
                quantity = qtyMatch[1];
              }
              break;
            }
          }
          
          // Get image
          const img = card.querySelector('img');
          let image = img?.src || '';
          if (image.startsWith('data:')) image = '';
          
          // Get URL
          const link = card.querySelector('a') || card.closest('a');
          let productUrl = link?.href || '';
          if (!productUrl || !productUrl.includes('/pn/')) {
            productUrl = `${baseUrl}/search?query=${encodeURIComponent(searchQuery)}`;
          }
          
          items.push({
            id: `zepto-${idx}-${Date.now()}`,
            name: name.trim(),
            price,
            originalPrice: mrp,
            quantity,
            image,
            inStock: !/out of stock/i.test(text),
            url: productUrl,
          });
        } catch (e) {}
      });
      
      return items.slice(0, 25);
    }, ZEPTO_WEB, query);
    
    console.log(`[Zepto] Found ${products.length} products`);
    
    // Log first few for debugging
    products.slice(0, 3).forEach(p => {
      console.log(`[Zepto]   - ${p.name.substring(0, 30)}... ₹${p.price} (MRP: ₹${p.originalPrice})`);
    });
    
    return products.map(p => ({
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
      platform: 'Zepto',
      platformLogo: '/logos/zepto.png',
      deliveryTime: '10 mins',
      url: p.url,
    }));
    
  } catch (error) {
    console.error('[Zepto] Error:', error.message);
    return [];
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
  }
}
