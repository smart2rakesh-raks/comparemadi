import { createPage } from '../browser.js';

const AMAZON_URL = 'https://www.amazon.in';
const AMAZON_FRESH_BRAND_ID = 'ctnow';

/**
 * Search products on Amazon Fresh (quick delivery grocery)
 */
export async function searchAmazon(query, location) {
  let page = null;
  
  try {
    console.log(`[Amazon Fresh] Searching for: ${query}, Pincode: ${location?.pincode}`);
    page = await createPage();
    
    // First set the pincode/location by visiting the Amazon Fresh storefront
    const storefrontUrl = `${AMAZON_URL}/alm/storefront?almBrandId=${AMAZON_FRESH_BRAND_ID}`;
    
    await page.goto(storefrontUrl, { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Try setting pincode on the storefront first for accurate delivery info
    if (location?.pincode) {
      try {
        const deliveryBtn = await page.$('#nav-global-location-popover-link, [data-nav-role="location"], #glow-ingress-block');
        if (deliveryBtn) {
          await deliveryBtn.click();
          await new Promise(resolve => setTimeout(resolve, 1500));
          
          const input = await page.$('input[name="zip"], input[data-action="GLUXPostalCodeAction"], #GLUXZipUpdateInput');
          if (input) {
            await input.click({ clickCount: 3 }); // select existing text
            await input.type(location.pincode);
            await new Promise(resolve => setTimeout(resolve, 500));
            
            const applyBtn = await page.$('#GLUXZipUpdate, [data-action="GLUXPostalCodeAction"] .a-button-input, input[aria-labelledby="GLUXZipUpdate-announce"]');
            if (applyBtn) await applyBtn.click();
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            // Click "Done" or close button if it appears
            const doneBtn = await page.$('.a-popover-footer #GLUXConfirmClose, [name="glowDoneButton"]');
            if (doneBtn) await doneBtn.click();
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
      } catch (e) {
        console.log('[Amazon Fresh] Pincode setting skipped:', e.message);
      }
    }
    
    // Now search within Amazon Fresh store
    const searchUrl = `${AMAZON_URL}/s?k=${encodeURIComponent(query)}&i=nowstore&almBrandId=${AMAZON_FRESH_BRAND_ID}`;
    
    await page.goto(searchUrl, { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    // Extract delivery time from page (Amazon Fresh shows delivery slots)
    const deliveryInfo = await page.evaluate(() => {
      const deliveryTexts = [];
      
      // Look for delivery time indicators on the page
      const selectors = [
        '[class*="delivery"]', '[class*="slot"]', '[class*="fresh"]',
        '.a-color-success', '.a-text-bold',
      ];
      
      for (const sel of selectors) {
        document.querySelectorAll(sel).forEach(el => {
          const t = (el.textContent || '').trim();
          if (t && (
            /\d+\s*min/i.test(t) || 
            /\d+\s*hour/i.test(t) ||
            /today/i.test(t) ||
            /tomorrow/i.test(t) ||
            /fastest/i.test(t) ||
            /free delivery/i.test(t)
          )) {
            deliveryTexts.push(t.replace(/\s+/g, ' ').substring(0, 100));
          }
        });
      }
      
      return deliveryTexts.slice(0, 5);
    }).catch(() => []);
    
    console.log(`[Amazon Fresh] Delivery info found:`, deliveryInfo);
    
    // Extract products
    const products = await page.evaluate((baseUrl, searchQuery) => {
      const items = [];
      const seen = new Set();
      
      // Amazon product selectors
      const productElements = document.querySelectorAll(
        '[data-component-type="s-search-result"], .s-result-item, [data-asin]'
      );
      
      let elements = Array.from(productElements).filter(el => el.getAttribute('data-asin'));
      
      if (elements.length === 0) {
        elements = Array.from(document.querySelectorAll('div')).filter(el => {
          const text = el.textContent || '';
          const rect = el.getBoundingClientRect();
          return /₹\s*\d+/.test(text) && rect.height > 150 && rect.height < 600;
        });
      }
      
      elements.slice(0, 25).forEach((el, idx) => {
        try {
          const text = el.textContent || '';
          const asin = el.getAttribute('data-asin') || '';
          
          const textKey = asin || text.substring(0, 30).replace(/\s/g, '');
          if (seen.has(textKey)) return;
          seen.add(textKey);
          
          // Extract prices
          const priceEl = el.querySelector('.a-price-whole, [class*="price"] .a-offscreen');
          let price = 0;
          if (priceEl) {
            const priceText = priceEl.textContent || '';
            price = parseFloat(priceText.replace(/[₹,\s]/g, ''));
          }
          
          if (!price) {
            const prices = (text.match(/₹\s*([\d,]+(?:\.\d{2})?)/g) || [])
              .map(p => parseFloat(p.replace(/[₹\s,]/g, '')))
              .filter(p => p > 0 && p < 50000);
            price = prices.length > 0 ? Math.min(...prices) : 0;
          }
          
          if (!price) return;
          
          // Original price
          const mrpEl = el.querySelector('.a-text-price .a-offscreen, [data-a-strike="true"]');
          let originalPrice = price;
          if (mrpEl) {
            const mrpText = mrpEl.textContent || '';
            const mrp = parseFloat(mrpText.replace(/[₹,\s]/g, ''));
            if (mrp > price) originalPrice = mrp;
          }
          
          // Product name: collect all candidate names and pick the longest descriptive one
          const nameCandidates = [];

          // 1. h2 full text
          const h2 = el.querySelector('h2');
          if (h2) {
            const t = (h2.textContent || '').trim().replace(/\s+/g, ' ');
            if (t.length >= 3) nameCandidates.push(t);
          }

          // 2. Link inside h2 – aria-label or title (Amazon often puts full name here)
          const h2Link = el.querySelector('h2 a');
          if (h2Link) {
            const aria = (h2Link.getAttribute('aria-label') || '').trim();
            if (aria.length > 5) nameCandidates.push(aria);
            const title = (h2Link.getAttribute('title') || '').trim();
            if (title.length > 5) nameCandidates.push(title);
          }

          // 3. Any link with /dp/ – aria-label or title
          const dpLink = el.querySelector('a[href*="/dp/"]');
          if (dpLink) {
            const aria = (dpLink.getAttribute('aria-label') || '').trim();
            if (aria.length > 5) nameCandidates.push(aria);
            const title = (dpLink.getAttribute('title') || '').trim();
            if (title.length > 5) nameCandidates.push(title);
          }

          // 4. Image alt text (Amazon puts full product name in alt)
          const img2 = el.querySelector('img.s-image, img[data-image-latency]');
          if (img2) {
            const alt = (img2.getAttribute('alt') || '').trim();
            if (alt.length > 5) nameCandidates.push(alt);
          }

          // 5. Dedicated name classes
          const nameEl = el.querySelector('.a-size-base-plus, .a-size-medium, .a-text-normal');
          if (nameEl) {
            const t = (nameEl.textContent || '').trim();
            if (t.length > 5) nameCandidates.push(t);
          }

          // Pick the longest candidate as the most descriptive product name
          const name = nameCandidates.length
            ? nameCandidates.reduce((a, b) => (b.length > a.length ? b : a))
            : '';
          if (!name || name.length < 5) return;
          
          // Product URL
          const link = el.querySelector('a.a-link-normal[href*="/dp/"], h2 a');
          let productUrl = link?.href || '';
          if (!productUrl && asin) {
            productUrl = `${baseUrl}/dp/${asin}`;
          }
          
          // Quantity from name - try multiple patterns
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
            const qtyMatch = name.match(pattern);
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
          
          // Image
          const img = el.querySelector('img.s-image, img[data-image-latency]');
          const image = img?.src || '';
          
          // Delivery time from individual product card
          let deliveryTime = '';
          const deliveryEl = el.querySelector('[class*="delivery"], .a-color-success, [class*="slot"]');
          if (deliveryEl) {
            const dt = (deliveryEl.textContent || '').trim();
            if (/\d/.test(dt) && (
              /min/i.test(dt) || /hour/i.test(dt) || /today/i.test(dt) || /tomorrow/i.test(dt) || /AM|PM/i.test(dt)
            )) {
              deliveryTime = dt.replace(/\s+/g, ' ').substring(0, 60);
            }
          }
          
          items.push({
            id: `amazon-fresh-${asin || idx}-${Date.now()}`,
            name: name.replace(/\s+/g, ' ').trim().substring(0, 150),
            price,
            originalPrice,
            quantity,
            image,
            inStock: !text.toLowerCase().includes('currently unavailable'),
            productUrl: productUrl || `${baseUrl}/s?k=${encodeURIComponent(searchQuery)}&almBrandId=ctnow`,
            deliveryTime,
          });
        } catch (e) {}
      });
      
      return items.slice(0, 20);
    }, AMAZON_URL, query);
    
    console.log(`[Amazon Fresh] Found ${products.length} products`);
    
    // Determine best delivery time from page-level info or per-product info
    let pageDeliveryTime = '15 mins';
    if (deliveryInfo.length > 0) {
      // Use the first meaningful delivery time found on the page
      const minMatch = deliveryInfo.find(d => /\d+\s*min/i.test(d));
      if (minMatch) {
        const m = minMatch.match(/(\d+)\s*min/i);
        if (m) pageDeliveryTime = `${m[1]} mins`;
      }
    }
    
    return products.map(p => ({
      ...p,
      discount: p.originalPrice > p.price 
        ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) 
        : null,
      platform: 'Amazon Fresh',
      platformLogo: '/logos/amazon.png',
      deliveryTime: p.deliveryTime || pageDeliveryTime,
      url: p.productUrl,
    }));
    
  } catch (error) {
    console.error('[Amazon] Error:', error.message);
    return [];
  } finally {
    if (page) {
      await page.close().catch(() => {});
    }
  }
}
