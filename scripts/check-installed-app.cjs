// Usage: node scripts/check-installed-app.cjs <path to installed exe> <first|again>
// Runs against a throwaway Windows profile only: it creates an account and a bill.
const fs = require('fs')
const path = require('path')
const { _electron } = require('playwright-core')

const [executablePath, run] = process.argv.slice(2)

function check(name, passed) {
  if (!passed) throw new Error(`FAIL ${name}`)
  console.log(`PASS ${name}`)
}

async function main() {
  const app = await _electron.launch({ executablePath, timeout: 60000 })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(20000)
    const field = (label) => page.locator('label', { hasText: label }).locator('input,select,textarea').first()
    const openTab = (name) => page.locator('.application-tab', { hasText: new RegExp(`^${name}$`) }).click()
    const read = (key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name) || '[]'), key)

    await page.fill('#username', 'installcheck')
    await page.fill('#password', 'install-check-1')
    await page.click('.login-button')
    await page.waitForSelector('.application-tabs')
    check('login', true)
    console.log('app version', await app.evaluate(({ app: electronApp }) => electronApp.getVersion()))

    if (run === 'first') {
      await openTab('Settings')
      await field('Seller GSTIN').fill('33ABCDE1234F1Z5')
      await field('Address').fill('Test address')
      await page.getByRole('button', { name: 'Save Settings' }).click()
      await openTab('Suppliers')
      await openTab('Purchases')
      await page.locator('.purchase-panel select').first().selectOption({ index: 1 })
      await field('Supplier invoice number').fill('CHECK-1')
      await field('Product name').fill('Check item')
      await field('Qty / number').fill('10')
      await field('Purchase rate').fill('50')
      await field('Selling price').fill('100')
      await page.click('.purchase-save')
      await page.waitForTimeout(500)
      await openTab('New Bill')
      await field('Customer name *').fill('Install check')
      await field('Mobile / WhatsApp').fill('9000000000')
      await page.locator('.bill-line-row select').selectOption({ index: 1 })
      await page.click('.bill-add-item')
      await page.click('.generate-bill')
      await page.waitForTimeout(1500)
    }
    const invoices = await read('ske-invoices')
    check('stock is reduced', (await read('ske-products')).find((product) => product.name === 'Check item')?.stock === 9)
    check('bill is saved', invoices.length === 1 && /^SKE-\d\d-\d\d-0001$/.test(invoices[0].number))

    await openTab('GST & Stock Reports')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    await page.waitForSelector('.report-save-status', { timeout: 60000 })
    const reports = path.join(await app.evaluate(({ app: electronApp }) => electronApp.getPath('documents')), 'Shree Krishna Enterprise', 'Bills', 'Reports')
    const files = fs.readdirSync(reports)
    check('report PDF and CSV are saved', files.some((name) => name.endsWith('.pdf')) && files.some((name) => name.endsWith('.csv')))
    await page.waitForTimeout(1500)
  } finally {
    await app.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
