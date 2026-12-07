const $ = (id) => document.getElementById(id);
let tab;
let host = '';

async function render() {
  const { enabled = true, sites = {} } = await chrome.storage.sync.get(['enabled', 'sites']);
  $('enabled').checked = enabled;
  $('siteRow').hidden = !host;
  const exempt = HoldStill.isExempt(host, sites);
  $('site').checked = !exempt;
  $('site').disabled = !enabled;
  $('siteLabel').textContent = `Freeze on ${host}`;
  $('page').hidden = !host || !enabled || exempt;

  const entries = Object.entries(sites).sort(([a], [b]) => a.localeCompare(b));
  $('list').replaceChildren(...entries.map(([domain, off]) => {
    const row = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = `${domain}: ${off ? 'never freeze' : 'freeze'}`;
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => {
      delete sites[domain];
      chrome.storage.sync.set({ sites }).then(render);
    });
    row.append(text, remove);
    return row;
  }));
  if (!entries.length) $('list').textContent = 'None yet.';
}

$('enabled').addEventListener('change', (e) => chrome.storage.sync.set({ enabled: e.target.checked }).then(render));

$('site').addEventListener('change', async (e) => {
  const { sites = {} } = await chrome.storage.sync.get('sites');
  const exempt = !e.target.checked;
  delete sites[host];
  // Store an entry only when it differs from what would happen without one.
  if (HoldStill.isExempt(host, sites) !== exempt) sites[host] = exempt;
  await chrome.storage.sync.set({ sites });
  render();
});

$('page').addEventListener('click', () => {
  chrome.tabs.sendMessage(tab.id, { type: 'unfreezePage' }).catch(() => {});
  $('status').textContent = 'Unfrozen until you reload.';
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const url = new URL(tab.url);
    if (/^https?:$/.test(url.protocol)) host = url.hostname;
  } catch {}
  if (!host) $('status').textContent = 'This page cannot be changed by extensions.';
  render();
})();
