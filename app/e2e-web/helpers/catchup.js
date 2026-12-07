// CATCHUP-14 (docs/product/SPEC-CATCHUP.md, DEC-95): a fresh demo visit opens the catch-up sheet over the Gallery.
// Specs that are about something else get this `test`: it taps "Skip these" for them, so their assertions stay as
// they were. Two nets: page.goto / page.reload on the Gallery wait for the sheet and skip it, and a locator handler
// skips it whenever it later blocks a click (switching to Grandma Jo, Start over). A spec about the sheet itself
// opts out with test.use({ catchUpSheet: true }) and gets the sheet untouched.
const base = require('../../../e2e/node_modules/@playwright/test');

const SHEET = '[data-testid="catch-up-sheet"]';
// A real pointer click (CATCHUP-21: the sheet sits above the floating tab bar, so Skip these is tappable).
const skipButton = (page) => page.locator(SHEET).getByRole('button', { name: /^Skip these/ });
// A short wait, and a sheet that closes by itself before the tap (its posts all gone, CATCHUP-12) is fine: there is nothing left to skip.
const skip = (page) => skipButton(page).click({ timeout: 3000 }).catch(() => undefined);

// After a Gallery load: wait until either the sheet or the Gallery's photos are there, then skip the sheet if present.
async function skipCatchUpSheet(page) {
  const settled = await page
    .waitForFunction(
      (sel) => !!document.querySelector(sel) || !!document.querySelector('[data-testid^="gallery-tile-"]'),
      SHEET,
      { timeout: 10_000 },
    )
    .then(() => true, () => false);
  if (!settled) return;
  // The sheet is decided one render after the photos land, so give it a beat before concluding there is none.
  const shown = await page.locator(SHEET).waitFor({ state: 'visible', timeout: 1_500 }).then(() => true, () => false);
  if (shown) {
    await skip(page);
    await page.locator(SHEET).waitFor({ state: 'detached', timeout: 10_000 });
  }
}

const isGallery = (url) => url === '/' || url === '';

const test = base.test.extend({
  catchUpSheet: [false, { option: true }],
  page: async ({ page, catchUpSheet }, provide) => {
    if (!catchUpSheet) {
      const goto = page.goto.bind(page);
      const reload = page.reload.bind(page);
      page.goto = async (url, opts) => {
        const res = await goto(url, opts);
        if (isGallery(url)) await skipCatchUpSheet(page);
        return res;
      };
      page.reload = async (opts) => {
        const res = await reload(opts);
        await skipCatchUpSheet(page);
        return res;
      };
      await page.addLocatorHandler(page.locator(SHEET), () => skip(page));
    }
    await provide(page);
  },
});

module.exports = { test, expect: base.expect, skipCatchUpSheet };
