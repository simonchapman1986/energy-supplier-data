#!/usr/bin/env node

/**
 * Energy Tariff Scraper for The Energy Shop
 *
 * Extracts current energy supply details from the "Confirm your energy" page
 */

const puppeteer = require('puppeteer');

class EnergyScraper {
  constructor(options = {}) {
    this.headless = options.headless !== false;
    this.timeout = options.timeout || 30000;
    this.browser = null;
    this.page = null;
  }

  async wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async initialize() {
    this.browser = await puppeteer.launch({
      headless: this.headless,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    this.page = await this.browser.newPage();
    await this.page.setViewport({ width: 1280, height: 800 });
  }

  async navigateToSite() {
    console.error('Navigating to The Energy Shop...');
    await this.page.goto('https://compare.theenergyshop.com/', {
      waitUntil: 'domcontentloaded',
      timeout: this.timeout
    });

    await this.wait(3000);
    console.error('Page loaded successfully');
  }

  async submitPostcode(postcode) {
    console.error(`Submitting postcode: ${postcode}`);

    const inputSelectors = [
      'input[placeholder*="postcode" i]',
      'input[placeholder*="Post code" i]',
      'input[type="text"]'
    ];

    let postcodeInput = null;
    for (const selector of inputSelectors) {
      try {
        await this.page.waitForSelector(selector, { timeout: 5000 });
        postcodeInput = await this.page.$(selector);
        if (postcodeInput) {
          console.error(`Found input using selector: ${selector}`);
          break;
        }
      } catch (e) {
        console.error(`Selector ${selector} not found, trying next...`);
      }
    }

    if (!postcodeInput) {
      throw new Error('Could not find postcode input field');
    }

    await postcodeInput.click({ clickCount: 3 });
    await postcodeInput.press('Backspace');
    await this.wait(500);
    await postcodeInput.type(postcode, { delay: 100 });

    const buttonClicked = await this.page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const targetButton = buttons.find(btn =>
        btn.textContent.includes('Find Address')
      );
      if (targetButton) {
        targetButton.click();
        return true;
      }
      return false;
    });

    if (!buttonClicked) {
      await postcodeInput.press('Enter');
    }

    console.error('Waiting for address list...');
    await this.wait(3000);
  }

  async getAddressList() {
    // Wait for dropdown to appear
    await this.wait(1000);

    // Find and click the dropdown trigger to open it
    const dropdownClicked = await this.page.evaluate(() => {
      // Try mat-select or other Angular Material selectors
      const matSelect = document.querySelector('mat-select');
      if (matSelect) {
        matSelect.click();
        return true;
      }

      // Try finding by text content
      const triggers = Array.from(document.querySelectorAll('div, button, [class*="select"]'));
      for (const trigger of triggers) {
        const text = trigger.textContent;
        if (text.includes('Select your address')) {
          trigger.click();
          return true;
        }
      }

      // Try native select
      const select = document.querySelector('select');
      if (select) {
        select.focus();
        return true;
      }

      return false;
    });

    console.error(dropdownClicked ? 'Clicked dropdown to open it' : 'Could not find dropdown trigger');

    // Wait for options to populate
    await this.wait(1500);

    // Get all addresses - they should now be in the DOM
    const addresses = await this.page.evaluate(() => {
      const options = Array.from(document.querySelectorAll('mat-option, option, [role="option"]'));
      return options.map((opt, idx) => ({
        index: idx,
        text: opt.textContent.trim(),
        value: opt.value || ''
      })).filter(addr => addr.text && addr.text.length > 5 && !addr.text.includes('Select'));
    });

    console.error(`Found ${addresses.length} addresses`);
    return addresses;
  }

  async selectAddressByProperty(propertyIdentifier) {
    console.error(`Looking for property: ${propertyIdentifier}`);

    const addresses = await this.getAddressList();

    // Find matching address
    const match = addresses.find(addr => {
      const text = addr.text.toUpperCase();
      const id = propertyIdentifier.toString().toUpperCase();

      // Check if it starts with the property identifier
      if (text.startsWith(id + ' ') || text.startsWith(id + ',')) {
        return true;
      }

      // Check if property name is in the address
      if (text.includes(id)) {
        return true;
      }

      return false;
    });

    if (!match) {
      console.error('No matching address found. Available addresses:');
      addresses.forEach(addr => console.error(`  - ${addr.text}`));
      throw new Error(`No address found matching: ${propertyIdentifier}`);
    }

    console.error(`Selecting: ${match.text}`);

    // Click the matching address
    await this.page.evaluate((index) => {
      const options = Array.from(document.querySelectorAll('mat-option, [role="option"]'));
      if (options[index]) {
        options[index].click();
      }
    }, match.index);

    await this.wait(1000);

    // Click Continue button
    const buttonClicked = await this.page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const continueBtn = buttons.find(btn => btn.textContent.includes('Continue'));
      if (continueBtn) {
        continueBtn.click();
        return true;
      }
      return false;
    });

    if (buttonClicked) {
      console.error('Clicked continue button');
      await this.wait(3000);
    }
  }

  async detectPageType() {
    const pageType = await this.page.evaluate(() => {
      const bodyText = document.body.textContent;

      if (bodyText.includes('Confirm your energy') || bodyText.includes('confirm your energy')) {
        return 'CONFIRM_ENERGY';
      }

      if (bodyText.includes('Who is your current supplier')) {
        return 'NO_DATA';
      }

      if (bodyText.includes('What are you looking to compare')) {
        return 'NO_DATA';
      }

      return 'UNKNOWN';
    });

    return pageType;
  }

  async extractConfirmEnergyData() {
    console.error('Extracting data from Confirm Your Energy page...');

    await this.page.screenshot({
      path: 'confirm-energy-page.png',
      fullPage: true
    });

    const data = await this.page.evaluate(() => {
      const result = {
        pageType: 'CONFIRM_ENERGY',
        timestamp: new Date().toISOString(),
        supplier: '',
        supplierLogo: '',
        fuel: '',
        tariff: '',
        paymentMethod: '',
        meterType: '',
        electricityUsage: '',
        gasUsage: '',
        allDetails: {}
      };

      // Extract supplier from the logo image URL
      const mainContent = document.querySelector('main, .main-content, form, [role="main"]') || document.body;

      // Find supplier logo - it's in the suppliers directory
      const images = Array.from(mainContent.querySelectorAll('img'));
      for (const img of images) {
        const src = img.src || '';

        // Look for supplier logo in the suppliers directory
        if (src.includes('/suppliers/')) {
          result.supplierLogo = src;

          // Extract supplier name from the filename
          // Example: https://compare.theenergyshop.com/assets/images/suppliers/100/So%20Energy.png
          // Extract: "So Energy"
          const urlParts = src.split('/');
          const filename = urlParts[urlParts.length - 1]; // "So%20Energy.png"
          const nameWithoutExt = filename.split('.')[0]; // "So%20Energy"
          result.supplier = decodeURIComponent(nameWithoutExt); // "So Energy"
          break;
        }
      }

      // Fallback: if no supplier logo found, try to find it from text patterns
      if (!result.supplier) {
        const fullText = document.body.textContent;
        const supplierPatterns = [
          'SO ENERGY', 'So Energy', 'British Gas', 'E.ON Next', 'E.ON', 'EDF Energy', 'EDF',
          'OVO Energy', 'OVO', 'Octopus Energy', 'Scottish Power', 'ScottishPower',
          'Shell Energy', 'Bulb', 'Utilita', 'Utility Warehouse'
        ];

        for (const pattern of supplierPatterns) {
          if (fullText.includes(pattern)) {
            result.supplier = pattern;
            break;
          }
        }
      }

      // Extract all text pairs from the page (label: value structure)
      const allText = mainContent.textContent;

      // Parse the structured data by looking at the text content
      const lines = allText.split('\n').map(l => l.trim()).filter(l => l);

      for (let i = 0; i < lines.length - 1; i++) {
        const current = lines[i];
        const next = lines[i + 1];

        // Match patterns
        if (current.toLowerCase().includes('fuel')) {
          result.fuel = next;
          result.allDetails['Fuel'] = next;
        } else if (current.toLowerCase().includes('default tariff') || current.toLowerCase() === 'tariff') {
          result.tariff = next;
          result.allDetails['Tariff'] = next;
        } else if (current.toLowerCase().includes('payment method')) {
          result.paymentMethod = next;
          result.allDetails['Payment Method'] = next;
        } else if (current.toLowerCase().includes('meter type')) {
          result.meterType = next;
          result.allDetails['Meter Type'] = next;
        } else if (current.toLowerCase().includes('electric usage')) {
          result.electricityUsage = next;
          result.allDetails['Electricity Usage'] = next;
        } else if (current.toLowerCase().includes('gas usage')) {
          result.gasUsage = next;
          result.allDetails['Gas Usage'] = next;
        }
      }

      // Alternative: Try to find div/span pairs in the HTML structure
      const rows = Array.from(mainContent.querySelectorAll('div, tr, li'));
      rows.forEach(row => {
        const children = Array.from(row.children);
        if (children.length === 2) {
          const label = children[0].textContent.trim();
          const value = children[1].textContent.trim();

          if (label && value && label !== value) {
            const labelLower = label.toLowerCase();

            if (labelLower.includes('fuel')) {
              result.fuel = value;
              result.allDetails['Fuel'] = value;
            } else if (labelLower.includes('tariff')) {
              result.tariff = value;
              result.allDetails['Tariff'] = value;
            } else if (labelLower.includes('payment')) {
              result.paymentMethod = value;
              result.allDetails['Payment Method'] = value;
            } else if (labelLower.includes('meter')) {
              result.meterType = value;
              result.allDetails['Meter Type'] = value;
            } else if (labelLower.includes('electric')) {
              result.electricityUsage = value;
              result.allDetails['Electricity Usage'] = value;
            } else if (labelLower.includes('gas')) {
              result.gasUsage = value;
              result.allDetails['Gas Usage'] = value;
            } else {
              result.allDetails[label] = value;
            }
          }
        }
      });

      return result;
    });

    console.error('Data extracted successfully');
    return data;
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
    }
  }

  async scrape(postcode, propertyIdentifier) {
    try {
      await this.initialize();
      await this.navigateToSite();
      await this.submitPostcode(postcode);

      if (propertyIdentifier) {
        await this.selectAddressByProperty(propertyIdentifier);
      } else {
        // If no property specified, list available addresses
        const addresses = await this.getAddressList();
        console.error('\nAvailable addresses:');
        addresses.forEach(addr => console.error(`  ${addr.index}: ${addr.text}`));
        throw new Error('Please specify a property identifier to select an address');
      }

      // Detect what page we landed on
      const pageType = await this.detectPageType();
      console.error(`Detected page type: ${pageType}`);

      if (pageType === 'CONFIRM_ENERGY') {
        return await this.extractConfirmEnergyData();
      } else if (pageType === 'NO_DATA') {
        await this.page.screenshot({
          path: 'no-data-page.png',
          fullPage: true
        });
        return {
          pageType: 'NO_DATA',
          error: 'Property does not have energy data or is B2B',
          message: 'The address you selected does not have existing energy supply data in the system.'
        };
      } else {
        await this.page.screenshot({
          path: 'unknown-page.png',
          fullPage: true
        });
        return {
          pageType: 'UNKNOWN',
          error: 'Unexpected page encountered',
          message: 'The page structure was not recognized. Check the screenshot.'
        };
      }
    } catch (error) {
      console.error('Error during scraping:', error.message);

      if (this.page) {
        await this.page.screenshot({
          path: 'error-screenshot.png',
          fullPage: true
        });
        console.error('Error screenshot saved');
      }

      throw error;
    } finally {
      await this.close();
    }
  }
}

// CLI Interface
async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(`
Usage: node scrape-energy-tariffs.js <postcode> <property> [options]

Arguments:
  postcode        UK postcode to search (e.g., "SW1A 1AA")
  property        Property number, flat number, or property name (e.g., "1", "FLAT 2", "APARTMENT 1")

Options:
  --headless      Run in headless mode (default)
  --no-headless   Show browser window
  --timeout=N     Set timeout in milliseconds (default: 30000)
  --help, -h      Show this help message

Examples:
  node scrape-energy-tariffs.js "M1 1AE" "APARTMENT 1"
  node scrape-energy-tariffs.js "SW19 8YA" "123" --no-headless
  node scrape-energy-tariffs.js "E1 6AN" "FLAT 5B"

Note: The script will stop at the "Confirm your energy" page which shows
      existing energy supply details. If you see "Who is your current supplier?"
      instead, it means the property doesn't have energy data or is B2B.
`);
    process.exit(0);
  }

  const postcode = args[0];
  const property = args[1];

  if (!property) {
    console.error('Error: Property identifier is required');
    console.error('Usage: node scrape-energy-tariffs.js <postcode> <property>');
    process.exit(1);
  }

  const options = {
    headless: !args.includes('--no-headless'),
    timeout: parseInt(args.find(arg => arg.startsWith('--timeout='))?.split('=')[1]) || 30000
  };

  const scraper = new EnergyScraper(options);

  try {
    const data = await scraper.scrape(postcode, property);
    console.log(JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('Fatal error:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { EnergyScraper };
