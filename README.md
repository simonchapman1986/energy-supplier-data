# Energy Tariff Scraper

A standalone Node.js script that extracts existing energy supply details from The Energy Shop comparison website (https://compare.theenergyshop.com/).

## What It Does

This script automates the process of retrieving your current energy supply information by:
1. Entering a UK postcode
2. Selecting a property by number/flat/name (not array index)
3. Stopping at the **"Confirm your energy"** page
4. Extracting all displayed energy supply details into structured JSON

## Important Notes

- The script extracts data from the **"Confirm your energy"** page only
- This page appears as the **2nd screen** after address selection (if the property has data)
- If you see "Who is your current supplier?" instead, it means the property doesn't have energy data or is B2B
- The script does NOT continue through the full comparison flow

## Installation

```bash
npm install
```

This installs Puppeteer (the only dependency).

## Usage

### Basic Usage

```bash
node scrape-energy-tariffs.js "<postcode>" "<property>"
```

**Examples:**

```bash
# Select by property number
node scrape-energy-tariffs.js "ME6 5SG" "3"

# Select by flat number
node scrape-energy-tariffs.js "SW19 8YA" "FLAT 2"

# Select by apartment name/number
node scrape-energy-tariffs.js "M1 1AE" "APARTMENT 1"

# Select by property name
node scrape-energy-tariffs.js "E1 6AN" "ROSE COTTAGE"
```

### Show Browser Window

```bash
node scrape-energy-tariffs.js "ME6 5SG" "3" --no-headless
```

Useful for debugging or seeing what's happening.

### Custom Timeout

```bash
node scrape-energy-tariffs.js "ME6 5SG" "3" --timeout=60000
```

## Output

### Successful Extraction (Property Has Data)

```json
{
  "pageType": "CONFIRM_ENERGY",
  "timestamp": "2026-02-06T09:34:54.496Z",
  "supplier": "",
  "fuel": "Gas & Electricity",
  "tariff": "So Flex",
  "paymentMethod": "Monthly Direct Debit",
  "meterType": "Smart Meter",
  "electricityUsage": "2,163 kWh",
  "gasUsage": "8,492 kWh",
  "allDetails": {
    "Fuel": "Gas & Electricity",
    "Tariff": "So Flex",
    "Payment Method": "Monthly Direct Debit",
    "Meter Type": "Smart Meter",
    "Electricity Usage": "2,163 kWh",
    "Gas Usage": "8,492 kWh"
  }
}
```

### No Data Available (B2B or New Property)

```json
{
  "pageType": "NO_DATA",
  "error": "Property does not have energy data or is B2B",
  "message": "The address you selected does not have existing energy supply data in the system."
}
```

## Data Fields

When successful, the script extracts:

| Field | Description | Example |
|-------|-------------|---------|
| `fuel` | Type of energy supply | "Gas & Electricity", "Gas", "Electricity" |
| `tariff` | Current tariff name | "So Flex", "Standard Variable" |
| `paymentMethod` | How you pay | "Monthly Direct Debit", "Quarterly" |
| `meterType` | Type of meter | "Smart Meter", "Standard" |
| `electricityUsage` | Annual electricity consumption | "2,163 kWh" |
| `gasUsage` | Annual gas consumption | "8,492 kWh" |
| `allDetails` | All extracted key-value pairs | Object with all fields |

## Screenshots

The script automatically saves screenshots:
- `confirm-energy-page.png` - The "Confirm your energy" page (successful extraction)
- `no-data-page.png` - When property has no data
- `error-screenshot.png` - When an error occurs

## Command Line Options

| Option | Description | Default |
|--------|-------------|---------|
| `--headless` | Run browser in headless mode | `true` |
| `--no-headless` | Show browser window | - |
| `--timeout=N` | Set timeout in milliseconds | `30000` |
| `--help`, `-h` | Show help message | - |

## Using as a Module

You can import and use the scraper in your own Node.js code:

```javascript
const { EnergyScraper } = require('./scrape-energy-tariffs');

async function getEnergyData() {
  const scraper = new EnergyScraper({
    headless: true,
    timeout: 30000
  });

  try {
    // Get data for a specific property
    const data = await scraper.scrape('ME6 5SG', '3');

    if (data.pageType === 'CONFIRM_ENERGY') {
      console.log('Tariff:', data.tariff);
      console.log('Electricity:', data.electricityUsage);
      console.log('Gas:', data.gasUsage);
    } else {
      console.log('No data available:', data.message);
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
}

getEnergyData();
```

## How It Works

1. **Navigate** to The Energy Shop website
2. **Submit** the postcode you provide
3. **Open** the address dropdown
4. **Search** for addresses matching your property identifier
5. **Select** the matching address (by property number/flat/name)
6. **Click** Continue
7. **Detect** if we landed on "Confirm your energy" page or "No data" page
8. **Extract** all energy supply details from the page
9. **Return** structured JSON data

## Address Selection

The script matches addresses by looking for your property identifier at the start of the address string:

- `"3"` matches → `"3 BOOTH CLOSE SNODLAND"`
- `"FLAT 2"` matches → `"FLAT 2 123 HIGH STREET LONDON"`
- `"APARTMENT 1"` matches → `"APARTMENT 1 113 NEWTON STREET MANCHESTER"`

The matching is case-insensitive and flexible.

## Troubleshooting

### "No address found matching: X"

The script couldn't find an address starting with your property identifier. Run with `--no-headless` to see available addresses, or check the error message which lists all available addresses.

### "Property does not have energy data"

This is normal for:
- Business properties (B2B)
- New build properties
- Properties without previous energy accounts
- Properties where data isn't available in the system

### Timeout Errors

If the site is slow, increase the timeout:

```bash
node scrape-energy-tariffs.js "ME6 5SG" "3" --timeout=60000
```

### Browser Won't Start

Puppeteer needs Chromium. If it fails to launch, you may need to install system dependencies. On Linux:

```bash
sudo apt-get install -y chromium-browser
```

## Requirements

- Node.js >= 18.0.0
- Internet connection
- ~200MB disk space (for Puppeteer/Chromium)

## Limitations

- Only works with UK postcodes
- Only extracts data from the "Confirm your energy" page
- Does not proceed through the full comparison flow
- Does not extract comparison results or tariff offers
- Requires property to have existing energy data in the system

## Legal & Ethics

- This script is for personal use and educational purposes
- Respect The Energy Shop's terms of service
- Do not use for automated bulk scraping or commercial purposes
- Add delays between requests if making multiple queries
- The website structure may change, requiring script updates

## Contributing

The script uses:
- **Puppeteer** for browser automation
- **CSS selectors** for element location
- **Angular Material** detection for dropdowns
- **Text parsing** for data extraction

If the website structure changes, you may need to update the selectors in the script.

## License

MIT
