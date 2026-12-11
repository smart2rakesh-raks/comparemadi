import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import dotenv from 'dotenv';

import { searchBlinkit } from './platforms/blinkit.js';
import { searchZepto } from './platforms/zepto.js';
import { searchInstamart } from './platforms/instamart.js';
import { searchBigBasket } from './platforms/bigbasket.js';
import { searchJiomart } from './platforms/jiomart.js';
import { searchDmart } from './platforms/dmart.js';
import { searchAmazon } from './platforms/amazon.js';
import { searchFlipkart } from './platforms/flipkart.js';
import { closeBrowser } from './browser.js';

dotenv.config();

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await closeBrowser();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await closeBrowser();
  process.exit(0);
});

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

// Middleware
app.use(cors());
app.use(express.json());

// Store for location data per session
const locationStore = new Map();

// WebSocket connection handling for real-time search results
wss.on('connection', (ws) => {
  console.log('Client connected');
  
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'search') {
        const { query, location } = data;
        
        // Send searching status
        ws.send(JSON.stringify({ type: 'status', message: 'Searching across platforms...' }));
        
        // Search all platforms in parallel
        const platforms = [
          { name: 'Blinkit', fn: searchBlinkit },
          { name: 'Zepto', fn: searchZepto },
          { name: 'Instamart', fn: searchInstamart },
          { name: 'BigBasket', fn: searchBigBasket },
          { name: 'Flipkart', fn: searchFlipkart },
          { name: 'Amazon Fresh', fn: searchAmazon },
        ];
        
        for (const platform of platforms) {
          try {
            ws.send(JSON.stringify({ 
              type: 'status', 
              message: `Searching ${platform.name}...` 
            }));
            
            const results = await platform.fn(query, location);
            
            ws.send(JSON.stringify({
              type: 'results',
              platform: platform.name,
              products: results,
            }));
          } catch (error) {
            console.error(`Error searching ${platform.name}:`, error.message);
            ws.send(JSON.stringify({
              type: 'error',
              platform: platform.name,
              message: error.message,
            }));
          }
        }
        
        ws.send(JSON.stringify({ type: 'complete' }));
      }
      
      if (data.type === 'setLocation') {
        locationStore.set(ws, data.location);
        ws.send(JSON.stringify({ type: 'locationSet', location: data.location }));
      }
    } catch (error) {
      console.error('WebSocket error:', error);
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid message format' }));
    }
  });
  
  ws.on('close', () => {
    locationStore.delete(ws);
    console.log('Client disconnected');
  });
});

// REST API endpoints
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Grocery comparison API is running' });
});

// Search endpoint (REST alternative to WebSocket)
app.post('/api/search', async (req, res) => {
  const { query, location } = req.body;
  
  if (!query) {
    return res.status(400).json({ error: 'Search query is required' });
  }
  
  const defaultLocation = {
    pincode: '560001',
    city: 'Bangalore',
    lat: parseFloat(process.env.DEFAULT_LAT) || 12.9716,
    lng: parseFloat(process.env.DEFAULT_LNG) || 77.5946,
  };
  
  const searchLocation = { ...defaultLocation, ...location };
  
  console.log(`\n🔍 Search: "${query}" | Pincode: ${searchLocation.pincode} | City: ${searchLocation.city}`);
  
  try {
    const [blinkitResults, zeptoResults, instamartResults, bigbasketResults, jiomartResults, dmartResults, amazonResults, flipkartResults] = await Promise.allSettled([
      searchBlinkit(query, searchLocation),
      searchZepto(query, searchLocation),
      searchInstamart(query, searchLocation),
      searchBigBasket(query, searchLocation),
      searchJiomart(query, searchLocation),
      searchDmart(query, searchLocation),
      searchAmazon(query, searchLocation),
      searchFlipkart(query, searchLocation),
    ]);
    
    const results = {
      blinkit: blinkitResults.status === 'fulfilled' ? blinkitResults.value : [],
      zepto: zeptoResults.status === 'fulfilled' ? zeptoResults.value : [],
      instamart: instamartResults.status === 'fulfilled' ? instamartResults.value : [],
      bigbasket: bigbasketResults.status === 'fulfilled' ? bigbasketResults.value : [],
      jiomart: jiomartResults.status === 'fulfilled' ? jiomartResults.value : [],
      dmart: dmartResults.status === 'fulfilled' ? dmartResults.value : [],
      amazon: amazonResults.status === 'fulfilled' ? amazonResults.value : [],
      flipkart: flipkartResults.status === 'fulfilled' ? flipkartResults.value : [],
    };
    
    res.json(results);
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Failed to search products' });
  }
});

// ─── Admin: Refresh platform cookies ───────────────────────────────
// POST /api/admin/refresh-cookies { platform: 'instamart'|'flipkart', cookie: '...' }
app.post('/api/admin/refresh-cookies', async (req, res) => {
  const { platform, cookie } = req.body;
  if (!platform || !cookie) {
    return res.status(400).json({ error: 'platform and cookie are required' });
  }

  try {
    const { writeFileSync, readFileSync } = await import('fs');
    const cookiePath = new URL('./config/cookies.js', import.meta.url).pathname;
    let content = readFileSync(cookiePath, 'utf-8');

    if (platform === 'instamart') {
      content = content.replace(
        /export const INSTAMART_RAW_COOKIE\s*=\s*['"`][\s\S]*?['"`];/,
        `export const INSTAMART_RAW_COOKIE = '${cookie.replace(/'/g, "\\'")}';`
      );
    } else if (platform === 'flipkart') {
      content = content.replace(
        /export const FLIPKART_RAW_COOKIE\s*=\s*['"`][\s\S]*?['"`];/,
        `export const FLIPKART_RAW_COOKIE = '${cookie.replace(/'/g, "\\'")}';`
      );
    } else {
      return res.status(400).json({ error: 'Unsupported platform. Use: instamart, flipkart' });
    }

    writeFileSync(cookiePath, content);
    console.log(`🍪 ${platform} cookie updated (${cookie.length} chars). Restart server to take effect.`);
    res.json({ success: true, message: `${platform} cookie updated. Restart server to apply.` });
  } catch (error) {
    console.error('Cookie update error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get supported platforms
app.get('/api/platforms', (req, res) => {
  res.json({
    platforms: [
      { id: 'blinkit', name: 'Blinkit', logo: '/logos/blinkit.png', deliveryTime: '10-15 mins' },
      { id: 'zepto', name: 'Zepto', logo: '/logos/zepto.png', deliveryTime: '10 mins' },
      { id: 'instamart', name: 'Swiggy Instamart', logo: '/logos/instamart.png', deliveryTime: '15-30 mins' },
      { id: 'bigbasket', name: 'BigBasket', logo: '/logos/bigbasket.png', deliveryTime: '10-20 mins' },
      { id: 'flipkart', name: 'Flipkart Minutes', logo: '/logos/flipkart.png', deliveryTime: '10-15 mins' },
      { id: 'amazon', name: 'Amazon Fresh', logo: '/logos/amazon.png', deliveryTime: '10-15 mins' },
    ],
  });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📡 WebSocket server ready`);
});
