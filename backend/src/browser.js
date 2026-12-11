import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { existsSync } from 'fs';

// Add stealth plugin
puppeteer.use(StealthPlugin());

let browser = null;
let browserLaunchPromise = null;

/**
 * Find Chrome path
 */
function findChromePath() {
  const paths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
  ];
  
  for (const p of paths) {
    if (existsSync(p)) return p;
  }
  return null;
}

/**
 * Get shared browser instance (singleton)
 */
export async function getBrowser() {
  // If already launching, wait for it
  if (browserLaunchPromise) {
    return browserLaunchPromise;
  }
  
  // If browser exists and connected, return it
  if (browser && browser.isConnected()) {
    return browser;
  }
  
  // Launch new browser
  browserLaunchPromise = (async () => {
    const chromePath = findChromePath();
    
    console.log(`[Browser] Launching stealth browser...`);
    
    browser = await puppeteer.launch({
      headless: 'new',
      executablePath: chromePath || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-web-security',
        '--disable-features=IsolateOrigins,site-per-process',
        '--disable-blink-features=AutomationControlled',
        '--disable-infobars',
        '--window-size=1920,1080',
      ],
      ignoreDefaultArgs: ['--enable-automation'],
    });
    
    console.log('[Browser] Stealth browser ready');
    browserLaunchPromise = null;
    return browser;
  })();
  
  return browserLaunchPromise;
}

/**
 * Create a stealth page
 */
export async function createStealthPage() {
  const b = await getBrowser();
  const page = await b.newPage();
  
  await page.setViewport({ width: 1920, height: 1080 });
  
  await page.setUserAgent(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  );
  
  await page.setExtraHTTPHeaders({
    'Accept-Language': 'en-US,en;q=0.9',
  });
  
  // Anti-detection
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    window.chrome = { runtime: {} };
  });
  
  return page;
}

/**
 * Human-like delay
 */
export function humanDelay(min = 500, max = 2000) {
  return new Promise(resolve => 
    setTimeout(resolve, Math.floor(Math.random() * (max - min + 1)) + min)
  );
}

/**
 * Close browser
 */
export async function closeBrowser() {
  if (browser) {
    try { await browser.close(); } catch (e) {}
    browser = null;
  }
}

export const createPage = createStealthPage;
