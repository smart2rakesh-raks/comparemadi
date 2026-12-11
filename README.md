# CompareMadi - Grocery Price Comparison

Compare grocery prices across multiple Indian quick-commerce platforms like Blinkit, Zepto, Swiggy Instamart, BigBasket, and more.

![CompareMadi Screenshot](https://via.placeholder.com/800x400?text=CompareMadi+Grocery+Comparison)

## Features

- 🔍 **Multi-platform Search**: Search products across 4+ grocery platforms simultaneously
- 💰 **Price Comparison**: Find the best prices instantly
- 🏷️ **Discount Tracking**: See discounts and savings at a glance
- 📍 **Location-based**: Get accurate prices for your area
- ⚡ **Real-time Results**: WebSocket support for live updates
- 📱 **Responsive Design**: Works on desktop and mobile

## Supported Platforms

| Platform | Delivery Time | Status |
|----------|--------------|--------|
| Blinkit | 10-15 mins | ✅ Supported |
| Zepto | 10 mins | ✅ Supported |
| Swiggy Instamart | 15-30 mins | ✅ Supported |
| BigBasket | 10-20 mins | ✅ Supported |

## Tech Stack

### Backend
- Node.js + Express
- WebSocket for real-time updates
- Axios for HTTP requests

### Frontend
- React 18 + TypeScript
- Vite for build tooling
- Tailwind CSS for styling
- Lucide React for icons

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn

### Installation

1. **Clone the repository**
   ```bash
   cd comparemadi
   ```

2. **Install dependencies**
   ```bash
   # Install root dependencies
   npm install
   
   # Install backend dependencies
   cd backend && npm install
   
   # Install frontend dependencies
   cd ../frontend && npm install
   ```

3. **Configure environment (optional)**
   ```bash
   cp backend/.env.example backend/.env
   # Edit .env with your location coordinates
   ```

4. **Start the development servers**
   
   In one terminal:
   ```bash
   cd backend && npm run dev
   ```
   
   In another terminal:
   ```bash
   cd frontend && npm run dev
   ```

5. **Open the app**
   
   Visit http://localhost:5173 in your browser

## How It Works

### Data Collection

The app fetches product data from grocery platforms using their internal APIs. Since these platforms don't have public APIs, the approach involves:

1. **API Discovery**: The platform APIs are discovered by inspecting network requests in browser DevTools
2. **Request Replication**: The backend replicates these requests with appropriate headers
3. **Data Normalization**: Results are normalized to a common format for comparison

### Getting Real Data (Advanced)

For real data, you'll need to capture API requests from the actual websites:

1. Open a platform website (e.g., blinkit.com)
2. Open Chrome DevTools → Network tab
3. Search for a product
4. Find the search/listing API request
5. Copy the request headers (especially cookies, auth tokens)
6. Update the platform file in `backend/src/platforms/`

**Important**: The internal APIs may require:
- Session cookies
- Location/store IDs
- Authentication tokens

These need to be captured from a browser session and may expire.

## Project Structure

```
comparemadi/
├── backend/
│   ├── src/
│   │   ├── server.js          # Express server + WebSocket
│   │   └── platforms/
│   │       ├── blinkit.js     # Blinkit API integration
│   │       ├── zepto.js       # Zepto API integration
│   │       ├── instamart.js   # Swiggy Instamart integration
│   │       └── bigbasket.js   # BigBasket integration
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.tsx            # Main React component
│   │   ├── types.ts           # TypeScript types
│   │   └── index.css          # Tailwind styles
│   └── package.json
└── README.md
```

## API Endpoints

### REST API

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| POST | `/api/search` | Search products |
| GET | `/api/platforms` | List platforms |

### WebSocket

Connect to `ws://localhost:5000` for real-time search results.

**Messages:**
- `{ type: 'search', query: 'milk', location: {...} }` - Start search
- `{ type: 'results', platform: 'Blinkit', products: [...] }` - Receive results

## Adding New Platforms

1. Create a new file in `backend/src/platforms/`
2. Export a `searchPlatformName(query, location)` function
3. Import and add to the platforms array in `server.js`

Example:
```javascript
// backend/src/platforms/newplatform.js
export async function searchNewPlatform(query, location) {
  // Fetch and return products
  return products.map(p => ({
    id: p.id,
    name: p.name,
    price: p.price,
    // ... normalize to common format
  }));
}
```

## Legal Disclaimer

⚠️ **This project is for educational purposes only.**

- Scraping may violate the terms of service of these platforms
- Use responsibly and at your own risk
- Not affiliated with any grocery platforms
- Prices shown may not reflect actual current prices

## Contributing

Contributions are welcome! Please feel free to submit issues and pull requests.

## License

MIT License - See LICENSE file for details
