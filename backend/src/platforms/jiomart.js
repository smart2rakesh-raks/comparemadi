import { createPage } from '../browser.js';

const JIOMART_URL = 'https://www.jiomart.com';
// Canonical search URL for product details: jiomart.com/search/{query}
const JIOMART_SEARCH_PATH = '/search';

/**
 * Search products on JioMart
 */
export async function searchJiomart(query, location) {
  let page = null;
  
  try {
    console.log(`[JioMart] Searching for: ${query}, Pincode: ${location?.pincode}`);
    page = await createPage();
    
    // JioMart search URL: jiomart.com/search/milk
    const searchUrl = `${JIOMART_URL}${JIOMART_SEARCH_PATH}/${encodeURIComponent(query)}`;
    
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    
    // Wait for products to load
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    // Try to set pincode if provided
    if (location?.pincode) {
      try {
        const pincodeBtn = await page.$('[class*="pincode"], [class*="location"]');
        if (pincodeBtn) {
          await pincodeBtn.click();
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          const input = await page.$('input[placeholder*="pincode"], input[type="text"]');
          if (input) {
            await input.type(location.pincode);
            await page.keyboard.press('Enter');
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
        }
      } catch (e) {}
    }
    
    // Extract products
    const products = await page.evaluate((baseUrl, searchQuery) => {
      const items = [];
      const seen = new Set();
      
      // JioMart product selectors
      const productElements = document.querySelectorAll(
        '[class*="product-card"], [class*="ProductCard"], [data-qa="product"], a[href*="/p/"]'
      );
      
      // Fallback
      let elements = Array.from(productElements);
      if (elements.length === 0) {
        elements = Array.from(document.querySelectorAll('div, li, a')).filter(el => {
          const text = el.textContent || '';
          const rect = el.getBoundingClientRect();
          return /₹\s*\d+/.test(text) && rect.height > 100 && rect.height < 500 && rect.width > 100;
        });
      }
      
      elements.slice(0, 30).forEach((el, idx) => {
        try {
          const text = el.textContent || '';
          
          const textKey = text.substring(0, 30).replace(/\s/g, '');
          if (seen.has(textKey)) return;
          seen.add(textKey);
          
          // Extract prices
          const prices = (text.match(/₹\s*(\d+(?:\.\d{2})?)/g) || [])
            .map(p => parseFloat(p.replace(/[₹\s,]/g, '')))
            .filter(p => p > 0 && p < 50000);
          
          if (prices.length === 0) return;
          
          const price = Math.min(...prices);
          const originalPrice = prices.length > 1 ? Math.max(...prices) : price;
          
          // Extract name: prefer full product title (longest valid text), not brand only
          let name = '';
          const nameEl = el.querySelector('[class*="name"], [class*="Name"], [class*="title"], h3, h4');
          if (nameEl) {
            name = (nameEl.textContent || '').trim().replace(/\s+/g, ' ');
          }
          if (!name || name.includes('₹')) {
            const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 3 && l.length < 150);
            const valid = lines.filter(l => !l.includes('₹') && !/^\d/.test(l));
            name = valid.length ? valid.reduce((a, b) => (b.length > a.length ? b : a)) : '';
          }
          name = name.replace(/Add to Cart|ADD|Out of Stock/gi, '').trim();
          if (!name || name.length < 3) return;
          
          // Get product URL
          const link = el.querySelector('a[href*="/p/"]') || el.closest('a[href*="/p/"]');
          let productUrl = link?.href || '';
          if (!productUrl.startsWith('http') && productUrl) {
            productUrl = baseUrl + productUrl;
          }
          
          // Quantity
          const qtyMatch = text.match(/(\d+(?:\.\d+)?\s*(?:g|gm|kg|ml|l|L|pcs?|pack|Kg|ML|Ltr|unit))/i);
          const quantity = qtyMatch ? qtyMatch[1] : '';
          
          // Image
          const img = el.querySelector('img');
          const image = img?.src || '';
          
          items.push({
            id: `jiomart-${idx}-${Date.now()}`,
            name: name.replace(/\s+/g, ' ').trim(),
            price,
            originalPrice,
            quantity,
            image: image.startsWith('http') ? image : '',
            inStock: !text.toLowerCase().includes('out of stock'),
            productUrl: productUrl || `${baseUrl}/search/${encodeURIComponent(searchQuery)}`,
          });
        } catch (e) {}
      });
      
      return items.slice(0, 20);
    }, JIOMART_URL, query);
    
    console.log(`[JioMart] Found ${products.length} products`);
    
    return products.map(p => ({
      ...p,
      discount: p.originalPrice > p.price 
        ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) 
        : null,
      platform: 'JioMart',
      platformLogo: '/logos/jiomart.png',
      deliveryTime: '2-4 hours',
      url: p.productUrl,
    }));
    
  } catch (error) {
    console.error('[JioMart] Error:', error.message);
    return [];
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
  }
}
