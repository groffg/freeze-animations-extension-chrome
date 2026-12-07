const $ = (id) => document.getElementById(id);
let tab;
let host = '';

// The two independent settings: [global key, per-site key, global checkbox, site checkbox, name]
const KINDS = [
  ['enabled', 'sites', 'enabled', 'site', 'animations'],
  ['videoEnabled', 'videoSites', 'videoEnabled', 'videoSite', 'videos']
];

async function render() {
  const stored = await chrome.storage.sync.get(KINDS.flatMap(([a, b]) => [a, b]));
  $('siteRows').hidden = !host;
  $('host').textContent = host;
  let anyActive = false;
  const rows = [];
  for (const [flag, key, globalBox, siteBox, name] of KINDS) {
    const enabled = stored[flag] ?? true;
    const sites = stored[key] ?? {};
    const exempt = HoldStill.isExempt(host, sites);
    $(globalBox).checked = enabled;
    $(siteBox).checked = !exempt;
    $(siteBox).disabled = !enabled;
    anyActive ||= enabled && !exempt;
    for (const [domain, off] of Object.entries(sites).sort(([a], [b]) => a.localeCompare(b))) {
      const row = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = `${domain}: ${off ? 'never freeze' : 'freeze'} ${name}`;
      const remove = document.createElement('button');
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => {
        delete sites[domain];
        chrome.storage.sync.set({ [key]: sites }).then(render);
      });
      row.append(text, remove);
      rows.push(row);
    }
  }
  $('page').hidden = !host || !anyActive;
  $('list').replaceChildren(...rows);
  if (!rows.length) $('list').textContent = 'None yet.';
}

for (const [flag, key, globalBox, siteBox] of KINDS) {
  $(globalBox).addEventListener('change', (e) => chrome.storage.sync.set({ [flag]: e.target.checked }).then(render));
  $(siteBox).addEventListener('change', async (e) => {
    const { [key]: sites = {} } = await chrome.storage.sync.get(key);
    const exempt = !e.target.checked;
    delete sites[host];
    // Store an entry only when it differs from what would happen without one.
    if (HoldStill.isExempt(host, sites) !== exempt) sites[host] = exempt;
    await chrome.storage.sync.set({ [key]: sites });
    render();
  });
}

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
