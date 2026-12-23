// Usage: node scripts/check-installed-app.cjs <path to installed exe> <first|again>
// Runs against a throwaway Windows profile only: it creates an account and a bill.
const fs = require('fs')
const os = require('os')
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
      await openTab('New Bill')
      await field('Customer name *').fill('Install check')
      await field('Mobile / WhatsApp').fill('9000000000')
      await page.locator('.bill-line-row select').selectOption({ index: 1 })
      await page.click('.bill-add-item')
      await page.click('.generate-bill')
      await page.waitForTimeout(1500)
    }
    const invoices = await read('ske-invoices')
    check('bill is saved', invoices.length === 1 && /^SKE-\d\d-\d\d-0001$/.test(invoices[0].number))

    await openTab('GST & Stock Reports')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    await page.waitForSelector('.report-save-status', { timeout: 60000 })
    const reports = path.join(os.homedir(), 'Documents', 'Shree Krishna Enterprise', 'Bills', 'Reports')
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
