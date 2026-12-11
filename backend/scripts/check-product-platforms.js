#!/usr/bin/env node
/**
 * Check if a product (e.g. "Nandini milk") exists on each platform's website.
 * Uses the same search logic as the API (Puppeteer).
 * Run from repo root: node backend/scripts/check-product-platforms.js
 */

import { searchBlinkit } from '../src/platforms/blinkit.js';
import { searchZepto } from '../src/platforms/zepto.js';
import { searchInstamart } from '../src/platforms/instamart.js';
import { searchBigBasket } from '../src/platforms/bigbasket.js';
import { searchJiomart } from '../src/platforms/jiomart.js';
import { searchDmart } from '../src/platforms/dmart.js';
import { searchAmazon } from '../src/platforms/amazon.js';
import { closeBrowser } from '../src/browser.js';

const QUERY = 'Nandini milk';

const defaultLocation = {
  pincode: '560001',
  city: 'Bangalore',
  lat: 12.9716,
  lng: 77.5946,
};

/** Direct search URLs for manual verification on each website */
export const PLATFORM_SEARCH_URLS = {
  Blinkit: 'https://blinkit.com/s/?q=Nandini+milk',
  Zepto: 'https://www.zepto.com/search?query=Nandini+milk',
  'Swiggy Instamart': 'https://www.swiggy.com/instamart/search?query=Nandini+milk',
  BigBasket: 'https://www.bigbasket.com/ps/?q=Nandini+milk',
  JioMart: 'https://www.jiomart.com/search/Nandini%20milk',
  DMart: 'https://www.dmart.in/search?searchTerm=Nandini+milk',
  Amazon: 'https://www.amazon.in/s?k=Nandini+milk&i=nowstore',
};

function isNandiniMilk(product) {
  const name = (product.name || '').toLowerCase();
  const hasNandini = name.includes('nandini');
  const isMilkOrDairy =
    name.includes('milk') ||
    name.includes('toned') ||
    name.includes('fresh milk') ||
    name.includes('goodlife') ||
    name.includes('slim') ||
    name.includes('skimmed') ||
    name.includes('cow') ||
    name.includes('curd') ||
    name.includes('butter');
  return hasNandini && isMilkOrDairy;
}

const platforms = [
  { name: 'Blinkit', fn: searchBlinkit },
  { name: 'Zepto', fn: searchZepto },
  { name: 'Swiggy Instamart', fn: searchInstamart },
  { name: 'BigBasket', fn: searchBigBasket },
  { name: 'JioMart', fn: searchJiomart },
  { name: 'DMart', fn: searchDmart },
  { name: 'Amazon', fn: searchAmazon },
];

async function main() {
  console.log(`\n🔍 Checking "${QUERY}" on each platform's website...\n`);

  const results = [];

  for (const platform of platforms) {
    try {
      process.stdout.write(`  Checking ${platform.name}... `);
      const products = await platform.fn(QUERY, defaultLocation);
      const nandiniMilk = Array.isArray(products) ? products.filter(isNandiniMilk) : [];
      const hasIt = nandiniMilk.length > 0;
      const count = nandiniMilk.length;
      results.push({
        platform: platform.name,
        hasIt,
        count,
        sample: nandiniMilk[0]?.name || (products?.[0]?.name ?? '—'),
        products: nandiniMilk,
      });
      console.log(hasIt ? `✅ Yes (${count} Nandini milk/dairy)` : '❌ No');
    } catch (err) {
      results.push({
        platform: platform.name,
        hasIt: false,
        count: 0,
        sample: `Error: ${err.message}`,
        products: [],
      });
      console.log(`❌ Error: ${err.message}`);
    }
  }

  await closeBrowser();

  console.log('\n' + '—'.repeat(60));
  console.log('SUMMARY: Nandini milk on each website\n');
  console.log('Platform           | Has it? | Count | Product name (full title)');
  console.log('—'.repeat(60));
  for (const r of results) {
    const has = r.hasIt ? 'Yes' : 'No';
    const name = (r.sample || '—').replace(/\s+/g, ' ').trim();
    console.log(`${r.platform.padEnd(18)} | ${has.padEnd(6)} | ${String(r.count).padStart(5)} | ${name}`);
  }
  console.log('\nFull product names per platform (first 3 each):');
  for (const r of results) {
    if (!r.products || r.products.length === 0) continue;
    console.log(`\n  ${r.platform}:`);
    r.products.slice(0, 3).forEach((p, i) => {
      console.log(`    ${i + 1}. ${(p.name || '').replace(/\s+/g, ' ').trim()}`);
    });
  }
  console.log('\nDirect links to verify on each website:\n');
  for (const [name, url] of Object.entries(PLATFORM_SEARCH_URLS)) {
    console.log(`  ${name}: ${url}`);
  }
  console.log('');
}

main().catch((err) => {
  console.error(err);
  closeBrowser().then(() => process.exit(1));
});
