const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const page = pathToFileURL(path.resolve(__dirname, '../proverka-telefona/index.html')).href;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function browser(profile, target = page, selector = '#result[data-state]', setup = '') {
  const portFile = path.join(profile, 'DevToolsActivePort');
  fs.rmSync(portFile, { force: true });
  const child = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await wait(100);
  if (!fs.existsSync(portFile)) { child.kill(); throw new Error('Chrome не запустился'); }
  let port;
    for (let i = 0; i < 100 && !port; i++) { try { port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]; } catch (error) { if (error.code !== 'EBUSY') throw error; } if (!port) await wait(100); }
    assert.ok(port, 'Порт Chrome недоступен');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const pending = new Map();
  socket.onmessage = event => { const message = JSON.parse(event.data); if (pending.has(message.id)) { const { resolve, reject } = pending.get(message.id); pending.delete(message.id); message.error ? reject(new Error(message.error.message)) : resolve(message.result); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const requestId = ++id; pending.set(requestId, { resolve, reject }); socket.send(JSON.stringify({ id: requestId, method, params })); });
  await send('Network.enable');
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.enable');
  if (setup) await send('Page.addScriptToEvaluateOnNewDocument', { source: setup });
  await send('Page.navigate', { url: target });
  async function evaluate(expression) { return (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value; }
  for (let i = 0; i < 100; i++) { if (await evaluate(`document.readyState === "complete" && !!document.querySelector(${JSON.stringify(selector)})`)) break; await wait(100); }
  return { evaluate, close: async () => { await send('Browser.close').catch(() => {}); await new Promise(resolve => child.once('exit', resolve)); } };
}

test('локальный файл сохраняет отметку без сети после перезапуска браузера', { timeout: 30000 }, async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'advent-probe-'));
  let session;
  try {
    session = await browser(profile);
    assert.equal(await session.evaluate("document.querySelector('#result').dataset.state"), 'empty');
    await session.evaluate("document.querySelector('#save').click()");
    assert.equal(await session.evaluate("document.querySelector('#result').dataset.state"), 'saved');
    await session.close(); session = null;
    session = await browser(profile);
    assert.equal(await session.evaluate("document.querySelector('#result').dataset.state"), 'saved');
  } finally {
    if (session) await session.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});



test('прогресс календаря восстанавливается после полного перезапуска Chrome без сети', { timeout: 30000 }, async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'advent-reopen-'));
  const calendar = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
  const setup = 'Date.now = () => new Date(2027, 0, 1).getTime()';
  let session;
  try {
    session = await browser(profile, calendar, '.day', setup);
    await session.evaluate("document.querySelector('[data-day=\"1\"]').click()");
    await session.evaluate("document.querySelector('#done').click()");
    assert.equal(await session.evaluate("document.querySelector('[data-day=\"1\"]').dataset.state"), 'done');
    await session.close(); session = null;
    session = await browser(profile, calendar, '.day', setup);
    assert.equal(await session.evaluate("document.querySelector('[data-day=\"1\"]').dataset.state"), 'done');
    assert.match(await session.evaluate("document.querySelector('#counter').textContent"), /1 из 31/);
    await session.evaluate("document.querySelector('[data-day=\"1\"]').click()");
    assert.equal(await session.evaluate("document.querySelector('#done').getAttribute('aria-pressed')"), 'true');
  } finally {
    if (session) await session.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
