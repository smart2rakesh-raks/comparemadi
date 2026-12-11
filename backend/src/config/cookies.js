/**
 * Platform Cookies & API Configuration
 * 
 * HOW TO GET COOKIES:
 * 1. Open the platform website in Chrome (e.g., blinkit.com)
 * 2. Login or set your delivery location
 * 3. Open DevTools (F12) → Network tab
 * 4. Search for any product
 * 5. Click on an API request → Headers tab
 * 6. Copy the required values
 */

// ═══════════════════════════════════════════════════════════════
// BLINKIT API HEADERS (Required for API access)
// ═══════════════════════════════════════════════════════════════
export const BLINKIT_API_CONFIG = {
  auth_key: 'c761ec3633c22afad934fb17a66385c1c06c5472b4898b866b7306186d0bb477',
  device_id: 'd17bc276eac5b982',
  session_uuid: '9207fae1-7484-4bc5-9af7-0dea1b4b8291',
  lat: '12.9342565',
  lon: '77.6043993',
  app_version: '1010101010',
  web_app_version: '1008010016',
  rn_bundle_version: '1009003012',
};

// Blinkit cookies
export const BLINKIT_RAW_COOKIE = '_gcl_au=1.1.1284918905.1767154159; ext_name=ojplmecpdpgccookcobabopnaifgidhf; _fbp=fb.1.1767154159805.984810607917038805; gr_1_deviceId=e34a27ea-2d20-4614-9614-465f822ccf0b; _ga_K8QWRE7TPK=GS2.1.s1769822044$o1$g1$t1769822090$j14$l0$h0; gr_1_lat=12.9342565; gr_1_lon=77.6043993; gr_1_locality=Bengaluru; gr_1_landmark=undefined; _gcl_aw=GCL.1769822398.Cj0KCQiAyvHLBhDlARIsAHxl6xoi9LKosAUzSecwKfOWmKlnRJqr6lotnJSAs4PEBimxlFWNRO9GkdwaAkYsEALw_wcB; _gcl_gs=2.1.k1$i1769822397$u260607710; _gac_UA-85989319-1=1.1769822398.Cj0KCQiAyvHLBhDlARIsAHxl6xoi9LKosAUzSecwKfOWmKlnRJqr6lotnJSAs4PEBimxlFWNRO9GkdwaAkYsEALw_wcB; _clck=17m4kvz%5E2%5Eg36%5E0%5E2222; _ga_LSGY0HJ4LD=GS2.1.s1769875434$o2$g0$t1769875434$j60$l0$h0';

// BLINKIT COOKIES (Alternative method)
export const BLINKIT_COOKIES = {
  // Paste your cookies here as key-value pairs
  // Example:
  // 'gr_1_deviceId': 'your-device-id',
  // 'gr_1_lat': '12.9716',
  // 'gr_1_lon': '77.5946',
  // '_session_id': 'your-session-id',
};

// Get cookie string for Blinkit
export function getBlinkitCookieString() {
  return Object.entries(BLINKIT_COOKIES)
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');
}

// ZEPTO COOKIES
// Go to https://www.zeptonow.com, set location, then copy cookies
export const ZEPTO_COOKIES = {
  // Paste your cookies here
  // Example:
  // 'deviceId': 'your-device-id',
  // 'storeId': 'your-store-id',
  // 'latitude': '12.9716',
  // 'longitude': '77.5946',
};

export function getZeptoCookieString() {
  return Object.entries(ZEPTO_COOKIES)
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');
}

// INSTAMART (SWIGGY) COOKIES
// Go to https://www.swiggy.com/instamart, set location, then copy cookies
export const INSTAMART_COOKIES = {
  // Paste your cookies here
  // Example:
  // '_sid': 'your-session-id',
  // 'lat': '12.9716',
  // 'lng': '77.5946',
  // 'addressId': 'your-address-id',
};

export function getInstamartCookieString() {
  return Object.entries(INSTAMART_COOKIES)
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');
}

/**
 * EASY METHOD - Paste raw cookie string directly
 * 
 * How to get:
 * 1. Open DevTools (F12) → Network tab
 * 2. Search for any product
 * 3. Click on any API request
 * 4. Find "Cookie" in Request Headers
 * 5. Copy the entire value and paste below
 */

export const ZEPTO_RAW_COOKIE = 'device_id=a205317d-374f-4fc1-8397-a35f734e1e1b; marketplace=SUPER_SAVER; ext_name=ojplmecpdpgccookcobabopnaifgidhf; pwa=false; _gcl_au=1.1.471352724.1766923875; _ga=GA1.1.1945522311.1766923875; _fbp=fb.1.1766923875849.505231911208015367; isAuth=true; user_id=36d42ff0-6b62-427d-be2c-d19c33ead754; unique_browser_id=8870397375291730; session_id=73d822bc-945c-4660-8496-c4136e15c89a; session_count=8; accessToken=eyJhbGciOiJIUzUxMiJ9.eyJ2ZXJzaW9uIjoxLCJzdWIiOiIzNmQ0MmZmMC02YjYyLTQyN2QtYmUyYy1kMTljMzNlYWQ3NTQiLCJpYXQiOjE3NzAxNzQ0MDYsImV4cCI6MTc3MDE3ODAwNn0.oWl3knqygGbzg0EskzSpOsPI4i4LqogHxmEjC-gG_zKukUhvvJNsf0tuX4Z9qnKtgoJTQhOWUS7JEIzx_Ruinw; refreshToken=d002b7ac-06c0-4c26-a12e-199c56eecb1a; zeptoPassDetails=false; mp_dcc8757645c1c32f4481b555710c7039_mixpanel=%7B%22distinct_id%22%3A%2236d42ff0-6b62-427d-be2c-d19c33ead754%22%2C%22%24device_id%22%3A%229e5b83a4-68d5-44f1-9552-c0cdc59bc582%22%2C%22%24initial_referrer%22%3A%22%24direct%22%2C%22%24initial_referring_domain%22%3A%22%24direct%22%2C%22__mps%22%3A%7B%7D%2C%22__mpso%22%3A%7B%7D%2C%22__mpus%22%3A%7B%7D%2C%22__mpa%22%3A%7B%7D%2C%22__mpu%22%3A%7B%7D%2C%22__mpr%22%3A%5B%5D%2C%22__mpap%22%3A%5B%5D%2C%22%24user_id%22%3A%2236d42ff0-6b62-427d-be2c-d19c33ead754%22%7D; _ga_52LKG2B3L1=GS2.1.s1770174408$o5$g0$t1770174410$j58$l0$h313544090; csrfSecret=YjjYCU4ta4A; XSRF-TOKEN=V-ZSsdxgN7YQ4K3-QHpBz%3AUakOLmPHZbf7MteMbNJsCYWVE3E.mlm3AwwdptKZCf%2FXs9GJ1iQeC0Ssuk%2F5YgXL27ktQds; serviceability=%7B%22timeSaved%22%3A1770174411156%7D';
// ⬆️ YOUR ZEPTO COOKIES (from document.cookie in console)
// 
// HOW TO GET:
// 1. Go to https://www.zeptonow.com
// 2. Login with your phone number
// 3. Set your delivery location
// 4. Press F12 → Console → type: document.cookie → Enter
// 5. Copy the entire string and paste between the quotes above
//
// Example: 'deviceId=abc123; storeId=store123; accessToken=xyz...'

// ═══════════════════════════════════════════════════════════════
// FLIPKART (flipkart.com) – API approach
// ═══════════════════════════════════════════════════════════════
// 1. Open https://www.flipkart.com/search?q=milk
// 2. DevTools → Network → XHR/Fetch
// 3. Find the request that returns product list JSON (not nr-data.net, not analytics)
// 4. Copy as cURL: set apiUrl below (and method/body if POST), paste Cookie header in FLIPKART_RAW_COOKIE
export const FLIPKART_API_CONFIG = {
  apiUrl: '', // e.g. 'https://www.flipkart.com/api/...' or full URL with query param placeholder
  method: 'GET', // or 'POST'
  contentType: 'application/json',
  extraHeaders: {}, // any extra headers from your curl
  bodyTemplate: null, // or (query, location) => ({ query, ... }) for POST
};
export const FLIPKART_RAW_COOKIE = '';

// Paste Cookie header from: swiggy.com/instamart → search → Network → search/v2 → Request Headers → Cookie
export const INSTAMART_RAW_COOKIE = '_ga_YD063E4XCC=GS2.2.s1760626019$o4$g1$t1760626050$j29$l0$h0; _ga_76P34S6XQ2=GS2.1.s1760626018$o4$g1$t1760626104$j60$l0$h0; _ga_LK8E6WBG6G=GS2.1.s1760626019$o4$g1$t1760626104$j60$l0$h0; ext_name=ojplmecpdpgccookcobabopnaifgidhf; _gcl_au=1.1.2118067621.1767154149; _fbp=fb.1.1767154148988.563935261401315635; moe_uuid=42d37202-7601-4f50-9109-4f182a93ecd3; __SW=vkwKhedl-bsUdhAH5dX2bVDohvQDuEU5; _device_id=d1e0d8b3-a28b-c235-0a9e-daa008b69dd7; _session_tid=fe5f32e38f9f2a9394eff7050f9ba6a1986793a4ebcdafa49dfab0fcc85a7cb84924e22e18958f5702db8a31c59bef1c9710b6bb5331348d38208268b781eb762d2e214120006dfef6c8defd76f681be605c87fc6467dc906a760db2646532f0eac065dac4cc85b84df7c54383f39d06; _ga_YE38MFJRBZ=GS2.1.s1767154163$o1$g1$t1767154709$j60$l0$h0; _ga_34JYJ0BCRN=GS2.1.s1767154163$o1$g1$t1767154709$j60$l0$h0; deviceId=s%3Ad1e0d8b3-a28b-c235-0a9e-daa008b69dd7.6ct7L3ulYTXd4qL4lkO%2Bawzc9QC4K14NAWfoa9RSSY0; platform=web; subplatform=dweb; statusBarHeight=0; bottomOffset=0; genieTrackOn=false; ally-on=false; isNative=false; strId=; openIMHP=false; lat=s%3A12.9267951.WSRupjS%2BH5rH95k3c7LHgydS8MbTnZGqy%2BdgHomXfBo; lng=s%3A77.60970809999999.LlIP9pcX%2B9EOay7fjr6xR7UVshDBiqNCv%2FiQpfW%2Fqh0; address=s%3ATavarekere%2C%20Brindavan%20Nagar%2C%20S.G.%20Palya%2C%20Bengaluru.meHuby%2FrRK8y%2BXuYPp%2FXoHnYBGOF01aXrY486QEFvKk; addressId=s%3A328122946.vprYtiHq28T0cpRrlHtqqpZ3WZETk8mu59PVBgGesbA; LocSrc=s%3AswgyUL.Dzm1rLPIhJmB3Tl2Xs6141hVZS0ofGP7LGmLXgQOA7Y; userLocation=%7B%22address%22%3A%22Tavarekere%2C%20Brindavan%20Nagar%2C%20S.G.%20Palya%2C%20Bengaluru%2C%20Karnataka%20560029%2C%20India%22%2C%22lat%22%3A12.9267951%2C%22lng%22%3A77.60970809999999%2C%22id%22%3A%22328122946%22%2C%22annotation%22%3A%22%22%2C%22name%22%3A%22%22%7D; webBottomBarHeight=0; versionCode=1200; _ga=GA1.1.2083883944.1753149789; sid=s%3Apjvd78d0-142a-4e04-aa64-8f015e8bad92.iAFQxsxbsbUPuXAjtCJYY1wdS2zijBdL9opOfMONQVY; tid=s%3A8a22937b-878a-45dc-b64d-b7bb4f5cfe02.ks2WhP5ifl3UJfA1tv5X5WHu2rx2YxjR5iDeqShGm6s; aws-waf-token=29510548-8b35-4537-8e7f-66f2f8675cb5:HgoAp6NhrgffAAAA:uo2QpW2lb7LHqNzr+42MWbBRCCa77jiOmyP7IP/TkGbN7KnGM/e6Qye409fYYkaPxa1GC4cmIh/Wi0QvoXGejj3fK2bnrXh7I0q4tCs8j5wOHiXWsrCnMUhLz9OUwviRioFJ++nhTb4KmJRHP/4EBcFAihQHkuMKp87gaOSpqfttHAkUz8rwdqIBTUQJOyJXfEUZCyrRfozCb4y2UvqHiXczzy8xZW3rm7W2RW304534l/c/ZslfALBw2pGEDOD+NPcqPdxwgJoq0A==; imOrderAttribution={%22entryId%22:%22Milk%22%2C%22entryName%22:%22instamartOpenSearch%22}; _ga_8N8XRG907L=GS2.1.s1770386876$o5$g1$t1770386889$j47$l0$h0; _ga_VEG1HFE5VZ=GS2.1.s1770386876$o5$g1$t1770386889$j47$l0$h0; _ga_0XZC5MS97H=GS2.1.s1770386876$o5$g1$t1770386889$j47$l0$h0';

// ═══════════════════════════════════════════════════════════════
// BIGBASKET API (listing-svc/v2/products)
// ═══════════════════════════════════════════════════════════════
/** bucket_id from the listing URL (e.g. from /ps/?q=milk - check network tab) */
export const BIGBASKET_API_CONFIG = {
  bucket_id: 64,
  common_client_static_version: '101',
};

/**
 * Paste raw Cookie header from a BigBasket API request.
 * DevTools → Network → listing-svc/v2/products → Request Headers → Cookie
 */
export const BIGBASKET_RAW_COOKIE = '';

// ═══════════════════════════════════════════════════════════════
// DMART (dmart.in) COOKIES
// ═══════════════════════════════════════════════════════════════
/**
 * Paste raw Cookie header from a DMart search request.
 * DevTools → Network → search?searchTerm=... → Request Headers → Cookie
 * Must include guest (preferredPIN, preferredStore) and recentUserPincodeSearch2 for location.
 */
export const DMART_RAW_COOKIE =
  '_ga=GA1.1.1260229301.1766924731; ext_name=ojplmecpdpgccookcobabopnaifgidhf; d_info="w-20260206_164708"; reqId="MmZkMTZkMDAtYmU3My00ODc1LWFlODYtMmVmMzI0YTM5NjA4fHxTLTIwMjYwMjA2XzE2NDcwOHx8LTEwMDI="; guest={"preferredPIN":"560029","preferredStore":"10677","preferredCity":"Bengaluru","preferredArea":"Taverekere","isLoggedIn":false,"isPinSet":"true","lat":"12.9342565","long":"77.6043993","formattedAddress":"560029, Bengaluru, Karnataka, India","areaLocationId":""}; recentUserPincodeSearch2=[{"uniqueId":"ChIJw0uIR6wVrjsR7kd9e4HwWRE","pincode":"560029","apiMode":"GA","primaryText":"560029","secondaryText":"Bengaluru, Karnataka, India","area":"Taverekere","showView":"false","lat":"12.9342565","long":"77.6043993","newFormattedString":"560029, Bengaluru, Karnataka, India","formattedAddress":"560029, Bengaluru, Karnataka, India","areaLocationId":"","storeId":"10677"}]; _ga_3TR7GSPBGF=GS2.1.s1770386787$o2$g1$t1770386814$j33$l0$h0; _ga_L6YRQ0GLEF=GS2.1.s1770386788$o2$g1$t1770386814$j34$l0$h0';
