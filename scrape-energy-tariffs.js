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
      console.error('Clicked continue button, waiting for next page...');
      await this.wait(6000); // Wait longer for page to load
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

  async checkForTariffDetails() {
    console.error('Checking for tariff details link/button...');

    // Look for "Update details", "View details", "Tariff details" etc
    const detailsClicked = await this.page.evaluate(() => {
      const allElements = Array.from(document.querySelectorAll('button, a, [role="button"]'));
      const detailsElement = allElements.find(el => {
        const text = el.textContent.toLowerCase();
        return text.includes('update details') ||
               text.includes('view details') ||
               text.includes('tariff details') ||
               text.includes('more info');
      });

      if (detailsElement) {
        detailsElement.click();
        return true;
      }
      return false;
    });

    if (detailsClicked) {
      console.error('Clicked details button, waiting for rates to appear...');
      await this.wait(2000);
      await this.page.screenshot({ path: 'tariff-details-expanded.png', fullPage: true });
      return true;
    }

    return false;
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
        electricityUnitRate: '',
        electricityStandingCharge: '',
        gasUnitRate: '',
        gasStandingCharge: ''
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

      // Try to find div/row pairs in the HTML structure (more reliable than text parsing)
      const rows = Array.from(mainContent.querySelectorAll('div, tr, li, dl'));
      rows.forEach(row => {
        const children = Array.from(row.children);
        if (children.length === 2) {
          const label = children[0].textContent.trim();
          const value = children[1].textContent.trim();

          // Only extract if both are short strings (avoid capturing large blocks)
          if (label && value && label !== value && label.length < 100 && value.length < 100) {
            const labelLower = label.toLowerCase();

            if (labelLower.includes('fuel') && !result.fuel) {
              result.fuel = value;
            } else if (labelLower.includes('tariff') && !result.tariff) {
              result.tariff = value;
            } else if (labelLower.includes('payment') && !result.paymentMethod) {
              result.paymentMethod = value;
            } else if (labelLower.includes('meter') && !result.meterType) {
              result.meterType = value;
            } else if (labelLower.includes('electric') && labelLower.includes('usage')) {
              result.electricityUsage = value;
            } else if (labelLower.includes('gas') && labelLower.includes('usage')) {
              result.gasUsage = value;
            } else if (labelLower.includes('electric') && labelLower.includes('unit')) {
              result.electricityUnitRate = value;
            } else if (labelLower.includes('electric') && labelLower.includes('standing')) {
              result.electricityStandingCharge = value;
            } else if (labelLower.includes('gas') && labelLower.includes('unit')) {
              result.gasUnitRate = value;
            } else if (labelLower.includes('gas') && labelLower.includes('standing')) {
              result.gasStandingCharge = value;
            }
          }
        }
      });

      // Also try to find rates in the full text using patterns
      const fullText = document.body.textContent;
      if (!result.electricityUnitRate) {
        const match = fullText.match(/electricity.*?unit.*?([\d.]+)\s*p/i);
        if (match) result.electricityUnitRate = `${match[1]}p/kWh`;
      }
      if (!result.gasUnitRate) {
        const match = fullText.match(/gas.*?unit.*?([\d.]+)\s*p/i);
        if (match) result.gasUnitRate = `${match[1]}p/kWh`;
      }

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

  async continueToComparison() {
    console.error('Clicking "Compare Now" to see tariff comparison...');

    // Click the "Compare Now" button
    const buttonClicked = await this.page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const compareBtn = buttons.find(btn =>
        btn.textContent.includes('Compare Now') ||
        btn.textContent.includes('Compare')
      );
      if (compareBtn) {
        compareBtn.click();
        return true;
      }
      return false;
    });

    if (!buttonClicked) {
      throw new Error('Could not find "Compare Now" button');
    }

    console.error('Waiting for comparison results to load...');
    await this.wait(3000);

    // Wait for actual tariff cards to appear
    try {
      await this.page.waitForSelector('img[src*="suppliers"]', { timeout: 10000 });
      console.error('Supplier logos detected, page loaded');
    } catch (e) {
      console.error('Warning: Supplier logos not detected, page may not have loaded fully');
    }

    // Scroll down to trigger any lazy-loaded content
    console.error('Scrolling to load all tariffs...');
    await this.page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight / 2);
    });
    await this.wait(2000);

    await this.page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });
    await this.wait(2000);

    // Take screenshot of comparison page
    await this.page.screenshot({
      path: 'comparison-results.png',
      fullPage: true
    });

    return await this.extractComparisonResults();
  }

  async extractComparisonResults() {
    console.error('Extracting tariff comparison results...');

    const data = await this.page.evaluate(() => {
      const result = {
        pageType: 'COMPARISON_RESULTS',
        timestamp: new Date().toISOString(),
        tariffs: [],
        debug: {
          supplierImgCount: 0,
          matCardCount: 0,
          cardElementCount: 0,
          tariffCardCount: 0
        }
      };

      const mainContent = document.querySelector('main, .main-content, [role="main"]') || document.body;

      // Debug: Try multiple selector strategies
      const supplierImgs = Array.from(document.querySelectorAll('img[src*="suppliers"]'));
      result.debug.supplierImgCount = supplierImgs.length;

      const matCards = Array.from(document.querySelectorAll('mat-card'));
      result.debug.matCardCount = matCards.length;

      const allCards = Array.from(document.querySelectorAll('[class*="card"]'));
      result.debug.cardElementCount = allCards.length;

      // Strategy: Filter the "card" elements to ones that contain a supplier logo
      const tariffCards = allCards.filter(card => {
        const hasSupplierLogo = card.querySelector('img[src*="suppliers"]');
        const text = card.textContent || '';
        const hasPrice = text.includes('£');
        const hasContent = text.length > 100;
        return hasSupplierLogo && hasPrice && hasContent;
      });

      result.debug.tariffCardCount = tariffCards.length;

      // If still no results, try even broader search
      if (tariffCards.length === 0) {
        // Try any div that contains a supplier logo
        const allDivs = Array.from(document.querySelectorAll('div'));
        supplierImgs.forEach(img => {
          const containingDiv = allDivs.find(div => div.contains(img) && div.textContent.includes('£'));
          if (containingDiv && !tariffCards.includes(containingDiv)) {
            tariffCards.push(containingDiv);
          }
        });
        result.debug.tariffCardCount = tariffCards.length;
        result.debug.usedFallback = true;
      }

      tariffCards.forEach((card, index) => {
        const tariff = {
          position: index + 1,
          supplier: '',
          supplierLogo: '',
          tariffName: '',
          monthlyCost: '',
          annualCost: '',
          electricityUnitRate: '',
          electricityStandingCharge: '',
          gasUnitRate: '',
          gasStandingCharge: '',
          contractLength: '',
          exitFees: ''
        };

        // Extract supplier from logo
        const supplierImg = card.querySelector('img[src*="suppliers"]');
        if (supplierImg) {
          tariff.supplierLogo = supplierImg.src;
          const urlParts = supplierImg.src.split('/');
          const filename = urlParts[urlParts.length - 1];
          const nameWithoutExt = filename.replace(/\.png$/i, '');
          tariff.supplier = decodeURIComponent(nameWithoutExt);
        }

        // Get all text from card for parsing
        const fullText = card.textContent;

        // Split into lines and clean
        const lines = fullText.split('\n').map(l => l.trim()).filter(l => l.length > 0);

        // Debug: Store first card's lines for inspection
        if (index === 0) {
          result.debug.firstCardLines = lines.slice(0, 50);
        }

        // Extract tariff name - it's usually at the start before "tariff for" or "Early exit"
        const tariffNameMatch = fullText.match(/^([^£]+?)(?:tariff for|Early exit)/);
        if (tariffNameMatch) {
          tariff.tariffName = tariffNameMatch[1].trim().replace(/–.*$/, '').trim();
        }

        // Extract costs - look for £ followed by digits
        const allPrices = fullText.match(/£\s*([\d,]+\.?\d*)/g);
        if (allPrices && allPrices.length > 0) {
          // First significant price is usually monthly
          for (const price of allPrices) {
            const amount = price.match(/£\s*([\d,]+\.?\d*)/)[1];
            const numericAmount = parseFloat(amount.replace(/,/g, ''));

            // Monthly cost is typically £50-£300
            if (!tariff.monthlyCost && numericAmount > 50 && numericAmount < 500) {
              tariff.monthlyCost = `£${amount}`;
            }
            // Annual cost is typically £600-£3000
            else if (!tariff.annualCost && numericAmount > 500 && numericAmount < 5000) {
              tariff.annualCost = `£${amount}`;
            }
          }
        }

        // Extract rates from the pattern: "Day5.24p25.41pNight... Per day34.52p50.56p"
        // Pattern is: Day [gas rate]p [elec rate]p
        const dayRateMatch = fullText.match(/Day([\d.]+)p([\d.]+)p/);
        if (dayRateMatch) {
          tariff.gasUnitRate = `${dayRateMatch[1]}p/kWh`;
          tariff.electricityUnitRate = `${dayRateMatch[2]}p/kWh`;
        }

        // Extract standing charges: "Per day34.52p50.56p"
        // Pattern is: Per day [gas standing]p [elec standing]p
        const standingMatch = fullText.match(/Per day([\d.]+)p([\d.]+)p/);
        if (standingMatch) {
          tariff.gasStandingCharge = `${standingMatch[1]}p/day`;
          tariff.electricityStandingCharge = `${standingMatch[2]}p/day`;
        }

        // Alternative pattern if rates are shown differently
        // Sometimes it's "Electricity unit rate: X.XXp" format
        if (!tariff.electricityUnitRate) {
          const elecUnitMatch = fullText.match(/Electricity.*?unit.*?([\d.]+)\s*p/i);
          if (elecUnitMatch) tariff.electricityUnitRate = `${elecUnitMatch[1]}p/kWh`;
        }
        if (!tariff.gasUnitRate) {
          const gasUnitMatch = fullText.match(/Gas.*?unit.*?([\d.]+)\s*p/i);
          if (gasUnitMatch) tariff.gasUnitRate = `${gasUnitMatch[1]}p/kWh`;
        }
        if (!tariff.electricityStandingCharge) {
          const elecStandingMatch = fullText.match(/Electricity.*?standing.*?([\d.]+)\s*p/i);
          if (elecStandingMatch) tariff.electricityStandingCharge = `${elecStandingMatch[1]}p/day`;
        }
        if (!tariff.gasStandingCharge) {
          const gasStandingMatch = fullText.match(/Gas.*?standing.*?([\d.]+)\s*p/i);
          if (gasStandingMatch) tariff.gasStandingCharge = `${gasStandingMatch[1]}p/day`;
        }

        // Extract contract length
        const contractMatch = fullText.match(/(\d+)\s*(month|year)s?\s*(?:contract|fix|term)/i);
        if (contractMatch) {
          tariff.contractLength = contractMatch[1] + ' ' + contractMatch[2];
        }

        // Extract exit fees
        if (fullText.match(/no\s*exit\s*fee/i)) {
          tariff.exitFees = 'None';
        } else {
          const feeMatch = fullText.match(/exit\s*fee[s]?:?\s*£?([\d,]+)/i);
          if (feeMatch) {
            tariff.exitFees = `£${feeMatch[1]}`;
          }
        }

        // Only add if we have meaningful data
        if (tariff.supplier && (tariff.monthlyCost || tariff.electricityUnitRate)) {
          result.tariffs.push(tariff);
        }
      });

      return result;
    });

    console.error(`Extracted ${data.tariffs.length} tariffs from comparison results`);

    // Clean up debug info
    delete data.debug;

    return data;
  }

  getOfgemPriceCapRates() {
    // Current Ofgem price cap rates (Jan-Mar 2026) for typical dual fuel household
    // So Flex and other variable tariffs follow these rates
    return {
      period: 'January - March 2026',
      electricityUnitRate: '27.69p/kWh',
      electricityStandingCharge: '54.75p/day',
      gasUnitRate: '5.9p/kWh',
      gasStandingCharge: '35.1p/day',
      source: 'Ofgem Price Cap',
      note: 'Rates are GB average for customers paying by Direct Debit. Regional variations apply.'
    };
  }

  async scrape(postcode, propertyIdentifier, options = {}) {
    const includeComparison = options.includeComparison !== false;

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
        const currentEnergyData = await this.extractConfirmEnergyData();

        // Check if current tariff is a variable tariff
        const tariffLower = currentEnergyData.tariff.toLowerCase();
        const isVariableTariff = tariffLower.includes('flex') ||
                                 tariffLower.includes('flexible') ||
                                 tariffLower.includes('variable') ||
                                 tariffLower.includes('tracker') ||
                                 tariffLower.includes('standard');

        if (!currentEnergyData.electricityUnitRate) {
          if (isVariableTariff) {
            // Apply price cap rates for variable tariffs
            console.error(`${currentEnergyData.tariff} is a variable tariff - using Ofgem price cap rates`);
            const priceCapRates = this.getOfgemPriceCapRates();
            currentEnergyData.electricityUnitRate = priceCapRates.electricityUnitRate;
            currentEnergyData.electricityStandingCharge = priceCapRates.electricityStandingCharge;
            currentEnergyData.gasUnitRate = priceCapRates.gasUnitRate;
            currentEnergyData.gasStandingCharge = priceCapRates.gasStandingCharge;
            currentEnergyData.ratesSource = `${priceCapRates.source} (${priceCapRates.period})`;
          } else if (includeComparison) {
            // For fixed tariffs, try comparison
            console.error('Checking comparison for fixed tariff rates...');
            const comparisonData = await this.continueToComparison();

            // Try to find matching tariff
            const currentTariffName = currentEnergyData.tariff.toLowerCase();
            const currentSupplier = currentEnergyData.supplier.toLowerCase();

            const matchingTariff = comparisonData.tariffs.find(t => {
              const supplierMatch = t.supplier.toLowerCase().replace(/[^a-z]/g, '') ===
                                   currentSupplier.replace(/[^a-z]/g, '');
              const tariffWords = currentTariffName.split(/\s+/).filter(w => w.length > 3);
              const nameMatch = tariffWords.some(word =>
                t.tariffName.toLowerCase().includes(word)
              );
              return supplierMatch && nameMatch;
            });

            if (matchingTariff) {
              console.error(`Found matching tariff: ${matchingTariff.tariffName}`);
              currentEnergyData.electricityUnitRate = matchingTariff.electricityUnitRate;
              currentEnergyData.electricityStandingCharge = matchingTariff.electricityStandingCharge;
              currentEnergyData.gasUnitRate = matchingTariff.gasUnitRate;
              currentEnergyData.gasStandingCharge = matchingTariff.gasStandingCharge;
              currentEnergyData.annualCost = matchingTariff.annualCost;
              currentEnergyData.ratesSource = 'Comparison results';
            } else {
              console.error(`Current tariff not found in comparison`);
              currentEnergyData.warning = `Rates for ${currentEnergyData.tariff} not available`;
            }
          }
        }

        // Remove pageType from output
        delete currentEnergyData.pageType;

        return currentEnergyData;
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
  --compare       Continue to comparison results to get tariff rates and costs
  --no-compare    Stop at "Confirm your energy" page only (default)
  --help, -h      Show this help message

Examples:
  # Get current energy supply details only
  node scrape-energy-tariffs.js "ME6 5SG" "3"

  # Get current supply + comparison results with rates
  node scrape-energy-tariffs.js "ME6 5SG" "3" --compare

  # Show browser window while scraping
  node scrape-energy-tariffs.js "M1 1AE" "APARTMENT 1" --no-headless --compare

Note: The script stops at the "Confirm your energy" page by default.
      Use --compare to continue through to get tariff rates and savings.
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

  const scraperOptions = {
    headless: !args.includes('--no-headless'),
    timeout: parseInt(args.find(arg => arg.startsWith('--timeout='))?.split('=')[1]) || 30000
  };

  const scrapeOptions = {
    includeComparison: args.includes('--compare')
  };

  const scraper = new EnergyScraper(scraperOptions);

  try {
    const data = await scraper.scrape(postcode, property, scrapeOptions);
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
