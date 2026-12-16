// Checks the sound mixer is heard: a 20 ms tick must play near the level of the same tick padded with silence.
// Each voice once started at gain 0 and was raised by the scheduler, so a clip that short ended unheard (#889).
// The level is read off an analyser on the page's output while PLAY MIX runs.
//
//   node $KIT/mixsound.js SHORT.built.html PADDED.built.html
const { chromium } = require('playwright');
const path = require('path');

async function level(browser, file) {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.__peak = 0;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && !this.__tapped) {
        this.__tapped = true;
        const an = this.context.createAnalyser(), buf = new Float32Array(2048);
        an.fftSize = 2048; connect.call(this, an);
        let n = 0;
        const read = () => { an.getFloatTimeDomainData(buf); for (const x of buf) window.__peak = Math.max(window.__peak, Math.abs(x)); if (++n < 400) setTimeout(read, 10); };
        read();
      }
      return connect.call(this, to, ...rest);
    };
  });
  await page.goto('file://' + path.resolve(file));
  await page.waitForTimeout(800);
  await page.click('.mx-tp .mx-play');
  await page.waitForTimeout(2500);
  const peak = await page.evaluate(() => window.__peak);
  await page.close();
  return peak;
}

(async () => {
  const [short, padded] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const a = await level(browser, short), b = await level(browser, padded);
    const line = `short clip peak ${a.toFixed(4)}, padded ${b.toFixed(4)}`;
    if (!(b > 0.01)) { console.log(`${line}: the padded clip was not heard either`); process.exitCode = 1; }
    else if (a < b * 0.5) { console.log(`${line}: the short clip plays too quietly`); process.exitCode = 1; }
    else console.log(`${line}\nno errors`);
  } finally { await browser.close(); }
})();
