const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('календарь открывает задания по местному времени и работает на узком экране', { timeout: 30000 }, async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'advent-calendar-'));
  const child = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let socket;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await wait(100);
    assert.ok(fs.existsSync(portFile), 'Chrome не запустился');
    let port;
    for (let i = 0; i < 100 && !port; i++) { try { port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]; } catch (error) { if (error.code !== 'EBUSY') throw error; } if (!port) await wait(100); }
    assert.ok(port, 'Порт Chrome недоступен');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let id = 0; const pending = new Map(); const externalRequests = [];
    socket.onmessage = event => { const m = JSON.parse(event.data); if (m.method === "Network.requestWillBeSent" && /^https?:/.test(m.params.request.url)) externalRequests.push(m.params.request.url); if (pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); socket.send(JSON.stringify({ id: n, method, params })); });
    const run = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
    await send('Page.enable'); await send('Network.enable');
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.clock = new Date(2026, 10, 30, 12).getTime(); Date.now = () => window.clock; const realInterval = window.setInterval; window.setInterval = (fn, ms) => { window.tick = fn; window.intervalLength = ms; return realInterval(fn, ms); };` });
    await send('Page.navigate', { url: pathToFileURL(path.resolve(__dirname, '../index.html')).href });
    for (let i = 0; i < 100 && !(await run("document.querySelectorAll('.day').length === 31")); i++) await wait(100);
    assert.equal(await run("document.querySelectorAll('.day').length"), 31);
    assert.equal(await run("document.querySelectorAll('[data-available=true]').length"), 0);
    assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'));
    for (const [width, height] of [[320, 640], [360, 660], [390, 700]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
      const fits = await run(`(() => { const days = [...document.querySelectorAll('.day')]; return days.every(button => { const r = button.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.height >= 44; }); })()`);
      assert.ok(fits, `Все дни должны помещаться на экране ${width}×${height}`);
      for (const time of [0, 4500, 9000, 14000]) {
        const overflow = await run(`(() => { for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = ${time}; } const root = document.scrollingElement; return { horizontal: root.scrollWidth - innerWidth, vertical: root.scrollHeight - innerHeight }; })()`);
        assert.ok(overflow.horizontal <= 1 && overflow.vertical <= 1, `Прокрутка ${JSON.stringify(overflow)} на экране ${width}×${height}, время ${time}`);
      }
      await run("document.getAnimations().forEach(animation => animation.play())");
      await run("document.querySelector('[data-day=\"1\"]').click()");
      assert.equal(await run("document.querySelector('#card').open"), true, `Карточка должна открываться на экране ${width}×${height}`);
      await run("document.querySelector('#close').click()");
      assert.equal(await run("document.querySelector('#card').open"), false);
      const layout = await run(`(() => { const hero = document.querySelector('.hero').getBoundingClientRect(); const counter = document.querySelector('#counter').getBoundingClientRect(); const legend = document.querySelector('.legend').getBoundingClientRect(); const days = [...document.querySelectorAll('.day')].map(b => b.getBoundingClientRect()); const rows = [...new Set(days.map(r => Math.round(r.top)))]; const gaps = rows.slice(1).map((top, i) => top - rows[i]); return { below: counter.top >= hero.bottom - 1 && legend.top >= counter.bottom - 1, balanced: gaps.length === 4 && Math.max(...gaps) - Math.min(...gaps) <= 2 }; })()`);
      assert.ok(layout.below && layout.balanced, `Счётчик и сетка должны располагаться ниже обложки равномерно на ${width}×${height}`);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    assert.equal(await run("getComputedStyle(document.querySelector('.day')).gridColumnStart"), '2');
    assert.equal(await run("getComputedStyle(document.querySelector('.calendar')).gridTemplateColumns.split(' ').length"), 7);
    assert.ok(await run("[...document.querySelectorAll('.day')].every(button => button.getBoundingClientRect().height >= 44)"));
    assert.equal(await run("[...document.querySelectorAll('.day')].every(button => button.getAttribute('aria-label'))"), true);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    assert.equal(await run("getComputedStyle(document.querySelector('.chimney-smoke i')).animationName"), 'none');
    assert.equal(await run("getComputedStyle(document.querySelector('.snow')).animationName"), 'none');
    await send('Emulation.setEmulatedMedia', { features: [] });
    await run("document.querySelector('[data-day=\"1\"]').focus()");
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.equal(await run("document.querySelector('#card').contains(document.activeElement)"), true);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await run("document.querySelector('#card').open"), false);
    assert.equal(await run("document.activeElement.dataset.day"), '1');
    const click = day => run(`document.querySelector('[data-day="${day}"]').click()`);
    const close = () => run("document.querySelector('#close').click()");
    await click(1); assert.equal(await run("document.querySelector('#card').open"), true);
    assert.match(await run("document.querySelector('#card-content').textContent"), /7:00/); assert.equal(await run("document.querySelector('#card-illustration').hidden"), true); await close();
    await run('clock = new Date(2026, 11, 15, 6, 59, 59).getTime(); tick()');
    assert.equal(await run("document.querySelector('[data-day=\"15\"]').dataset.available"), 'false');
    await run('clock = new Date(2026, 11, 15, 7).getTime(); tick()');
    assert.ok(await run('intervalLength <= 60000'));
    assert.equal(await run("document.querySelector('[data-day=\"15\"]').dataset.available"), 'true');
    await click(1); assert.equal(await run("document.querySelector('#card-content').textContent"), 'Наряди ёлочку.'); await close();
    await click(16); assert.match(await run("document.querySelector('#card-content').textContent"), /7:00/); await close();
    await run('clock = new Date(2027, 0, 1).getTime(); document.dispatchEvent(new Event("visibilitychange"))');
    assert.equal(await run("document.querySelectorAll('[data-available=true]').length"), 31);
    const tz = fs.readFileSync(path.resolve(__dirname, '../tz.md'), 'utf8');
    const taskSection = tz.split('## Задания')[1].split('## Приёмка')[0];
    const expected = [...taskSection.matchAll(/^\d+\. (.+)$/gm)].map(m => m[1].trim());
    assert.equal(expected.length, 31);
    for (let day = 1; day <= 31; day++) {
      await click(day);
      assert.equal(await run("document.querySelector('#card-content').textContent"), expected[day - 1]);
      assert.equal(await run("document.querySelector('#card-illustration').hidden"), false);
      assert.ok(await run("getComputedStyle(document.querySelector('#card-illustration')).backgroundImage.startsWith('url')"), `Нет изображения для дня ${day}`);
      assert.equal(await run("!document.querySelector('#adult').hidden"), [2, 4, 5, 8, 19, 30].includes(day));
      await close();
    }
    const checkImages = async width => {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 1, mobile: true });
      for (let day = 1; day <= 31; day++) {
        await click(day);
        const result = await send('Runtime.evaluate', {
          awaitPromise: true, returnByValue: true,
          expression: `(async () => {
            const el = document.querySelector('#card-illustration');
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const card = document.querySelector('#card').getBoundingClientRect();
            const src = style.backgroundImage.slice(5, -2);
            const img = new Image(); img.src = src; await img.decode();
            const size = style.backgroundSize;
            let ratioError = 0;
            if (size !== 'contain') {
              const [sx, sy] = size.split(' ').map(parseFloat);
              ratioError = Math.abs((rect.width * sx / (rect.height * sy)) / (img.naturalWidth / img.naturalHeight) - 1);
            }
            return { ratioError, fits: rect.width > 0 && rect.height > 0 && rect.left >= card.left - 1 && rect.right <= card.right + 1 && card.right <= innerWidth + 1 };
          })()`
        });
        assert.ok(!result.exceptionDetails, `Не удалось проверить изображение дня ${day}`);
        assert.ok(result.result.value.fits, `Изображение дня ${day} выходит за карточку при ширине ${width}`);
        assert.ok(result.result.value.ratioError < 0.025, `Изображение дня ${day} растянуто при ширине ${width}`);
        await close();
      }
    };
    for (const width of [320, 390, 768]) await checkImages(width);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await click(15); await run('clock = new Date(2026, 10, 30).getTime(); tick()');
    assert.match(await run("document.querySelector('#card-content').textContent"), /7:00/);
    await close();
    await run('clock = new Date(2027, 0, 1).getTime(); tick()');
    await click(15);
    await run("document.querySelector('#done').click()");
    assert.equal(await run("document.querySelector('#done').getAttribute('aria-pressed')"), 'true');
    assert.match(await run("document.querySelector('#counter').textContent"), /1 из 31/);
    await run('clock = new Date(2026, 10, 30).getTime(); tick()');
    assert.equal(await run("document.querySelector('[data-day=\"15\"]').dataset.state"), 'closed');
    assert.equal(await run("document.querySelector('#done').hidden"), true);
    assert.match(await run("document.querySelector('#counter').textContent"), /1 из 31/);
    await run('clock = new Date(2027, 0, 1).getTime(); tick()');
    await close(); await click(15);
    assert.equal(await run("document.querySelector('[data-day=\"15\"]').dataset.state"), 'done');
    await send('Page.reload');
    for (let i = 0; i < 100 && !(await run("document.querySelectorAll('.day').length === 31")); i++) await wait(100);
    await run('clock = new Date(2027, 0, 1).getTime(); tick()');
    assert.equal(await run("document.querySelector('[data-day=\"15\"]').dataset.state"), 'done');
    assert.match(await run("document.querySelector('#counter').textContent"), /1 из 31/);
    await click(15); await run("document.querySelector('#done').click()");
    assert.equal(await run("document.querySelector('#done').getAttribute('aria-pressed')"), 'false');
    assert.match(await run("document.querySelector('#counter').textContent"), /0 из 31/);
    await close();
    await run("Storage.prototype.setItem = () => { throw new Error('blocked') }");
    await click(15); await run("document.querySelector('#done').click()");
    assert.equal(await run("document.querySelector('#storage-warning').hidden"), false);
    assert.match(await run("document.querySelector('#counter').textContent"), /1 из 31/);
    await send('Page.navigate', { url: pathToFileURL(path.resolve(__dirname, '../proverka-kartochek.html')).href });
    for (let i = 0; i < 100 && (await run("document.querySelectorAll('.preview-grid dialog').length")) < 31; i++) await wait(100);
    assert.equal(await run("document.querySelectorAll('.preview-grid dialog').length"), 31);
    assert.ok(await run("[...document.querySelectorAll('.preview-grid .card-illustration')].every(el => !el.hidden && getComputedStyle(el).backgroundImage.startsWith('url'))"));
    assert.deepEqual(externalRequests, []);
    await send('Browser.close').catch(() => {});
  } finally {
    if (socket) socket.close();
    if (child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});














