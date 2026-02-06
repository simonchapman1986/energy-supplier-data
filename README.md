# Energy Tariff Scraper

A standalone Node.js script that automates scraping energy tariff comparison data from The Energy Shop website (https://compare.theenergyshop.com/).

## Features

- 📬 Submit postcodes to the comparison form
- 🏠 Select specific addresses from the results
- 💰 Extract tariff details, prices, and savings
- ⚡ Extract supplier information
- 📊 Export structured JSON data
- 📸 Automatic screenshots for debugging
- 🎯 Both CLI and module usage supported

## Installation

```bash
npm install
```

This will install Puppeteer and all necessary dependencies.

## Usage

### Basic Usage

```bash
node scrape-energy-tariffs.js "SW1A 1AA"
```

### Select a Specific Address

```bash
node scrape-energy-tariffs.js "SW1A 1AA" 1
```

(The second argument is the address index, starting from 0)

### Show Browser Window (Non-Headless)

```bash
node scrape-energy-tariffs.js "SW1A 1AA" 0 --no-headless
```

### Custom Timeout

```bash
node scrape-energy-tariffs.js "M1 1AE" 0 --timeout=60000
```

### Using npm scripts

```bash
npm start "YOUR_POSTCODE"
npm test  # Runs with a test postcode in visible browser mode
```

## Output

The script outputs a JSON object to stdout with the following structure:

```json
{
  "timestamp": "2026-02-06T...",
  "tariffs": [
    {
      "supplier": "British Gas",
      "tariffName": "Fixed Energy 24",
      "price": "£1,234.56",
      "savings": "£123",
      "contractDuration": "24 months"
    }
  ],
  "suppliers": ["British Gas", "EDF", "E.ON"],
  "usageDetails": {
    "Annual electricity usage": "2900 kWh",
    "Annual gas usage": "12000 kWh"
  },
  "metadata": {
    "pageTitle": "Compare Energy Tariffs",
    "url": "https://compare.theenergyshop.com/..."
  },
  "detailedPageData": {
    "forms": [],
    "tables": [],
    "lists": [],
    "cards": [],
    "prices": []
  }
}
```

## Output Files

- `energy-tariffs-screenshot.png` - Screenshot of the results page
- `error-screenshot.png` - Screenshot if an error occurs (for debugging)

## Using as a Module

You can also import and use the scraper in your own Node.js code:

```javascript
const { EnergyScraper } = require('./scrape-energy-tariffs');

async function myFunction() {
  const scraper = new EnergyScraper({
    headless: true,
    timeout: 30000
  });

  try {
    const data = await scraper.scrape('SW1A 1AA', 0);
    console.log(data);
  } catch (error) {
    console.error('Scraping failed:', error);
  }
}

myFunction();
```

## Options

### Constructor Options

- `headless` (boolean) - Run browser in headless mode (default: true)
- `timeout` (number) - Timeout for operations in milliseconds (default: 30000)

### CLI Options

- `--headless` - Run in headless mode (default)
- `--no-headless` - Show browser window
- `--timeout=N` - Set timeout in milliseconds
- `--help`, `-h` - Show help message

## Troubleshooting

### Selector Issues

The script uses multiple selector strategies to find elements. If the website structure changes, you may need to:

1. Run with `--no-headless` to see what's happening
2. Check the error screenshots
3. Update the selectors in the script

### Timeout Errors

If the site is slow to load, increase the timeout:

```bash
node scrape-energy-tariffs.js "SW1A 1AA" 0 --timeout=60000
```

### No Data Extracted

The script takes screenshots when it runs. Check:
- `energy-tariffs-screenshot.png` - See what page was captured
- `error-screenshot.png` - If an error occurred

## Requirements

- Node.js >= 18.0.0
- Internet connection

## Notes

- This script is for educational and personal use
- Respect the website's terms of service and robots.txt
- The website structure may change, requiring script updates
- Rate limiting: Add delays if making multiple requests

## License

MIT
