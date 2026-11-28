// Bootstrap, navigation, savefile bar (import/export/new). SPEC §7–§10.
import './styles.css';
import { loadReferenceData } from './data.js';
import { preloadIcons } from './preload.js';
import * as store from './store.js';
import { computeStats } from './compute.js';
import { el, clear, getPrefs, setPref, downloadJson, modal, alertDialog, confirmDialog, assetUrl } from './dom.js';
import { startHost, startJoin, STATUS_TEXT, parseSyncId } from './sync.js';
import * as boxView from './views/box.js';
import * as statsView from './views/stats.js';
import * as hofView from './views/halloffame.js';
import * as profilesView from './views/profiles.js';
import * as registryView from './views/registry.js';
import * as toolsView from './views/tools.js';
import * as challengesView from './views/challenges.js';
import * as newsView from './views/news.js';
import * as aboutView from './views/about.js';
import * as devView from './views/dev.js';

const TABS = [
  { id: 'box', label: 'Box View', render: boxView.render },
  { id: 'stats', label: 'Stats', render: statsView.render },
  { id: 'registry', label: 'OT Registry', render: registryView.render },
  { id: 'hof', label: 'Hall of Fame', render: hofView.render },
  { id: 'profiles', label: 'Profiles', render: profilesView.render },
  { id: 'tools', label: 'Tools', render: toolsView.render },
  { id: 'challenges', label: 'Challenges', render: challengesView.render },
  { id: 'news', label: 'News', render: newsView.render },
  { id: 'about', label: 'About', render: aboutView.render },
  // Reference-data editor: only present when the savefile opts into dev mode.
  { id: 'dev', label: 'Dev', render: devView.render, dev: true },
];

// The Dev tab is gated on the loaded savefile's meta.dev_mode flag.
function devOn() { return !!(store.state.meta && store.state.meta.dev_mode); }
function visibleTabs() { return TABS.filter((t) => !t.dev || devOn()); }

let current = getPrefs().tab || 'box';
const content = () => document.getElementById('content');

function renderTab() {
  const tabs = visibleTabs();
  const tab = tabs.find((t) => t.id === current) || tabs[0];
  current = tab.id;
  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
  // The News tab fills the screen edge-to-edge below the header so its iframe
  // is the only scrollable region — everywhere else keeps normal page scroll.
  document.body.classList.toggle('tab-fill', tab.id === 'news');
  const c = clear(content());
  try { tab.render(c); }
  catch (e) { console.error(e); c.appendChild(el('pre', { class: 'error' }, String(e && e.stack || e))); }
}

// Matches the CSS breakpoint (@media max-width: 760px) where the sidebar
// switches from pushing content to overlaying it with a backdrop.
const isNarrow = () => window.matchMedia('(max-width: 760px)').matches;

function go(tabId) {
  current = tabId; setPref('tab', tabId); renderTab();
  // On the overlay layout picking a destination should dismiss the sidebar
  // (it's covering the content you just asked to see); on the desktop push
  // layout it stays open, per the earlier persistent-sidebar requirement.
  if (isNarrow() && !sidebarCollapsed) setSidebarCollapsed(true);
}

// The sidebar is a normal, always-there part of the layout by default (like
// any desktop app's nav rail) — the hamburger just collapses it to reclaim
// width, it doesn't summon a drawer. State persists like the active tab does.
let sidebarCollapsed = !!getPrefs().sidebarCollapsed;
function setSidebarCollapsed(v) {
  sidebarCollapsed = v;
  setPref('sidebarCollapsed', v);
  document.getElementById('sidebar').classList.toggle('collapsed', v);
  document.querySelector('.app-body').classList.toggle('sidebar-collapsed', v);
}
function toggleSidebar() { setSidebarCollapsed(!sidebarCollapsed); }

function buildChrome() {
  const app = document.getElementById('app');
  clear(app);

  const brand = () => el('div', { class: 'brand' }, [
    el('img', { class: 'logo', src: assetUrl('icons/icon-mark.svg'), alt: '', width: 24, height: 24 }),
    el('span', {}, 'DexTracker'),
  ]);
  const hamburgerBtn = () => el('button', { class: 'hamburger-btn', title: 'Toggle menu', onclick: toggleSidebar }, [
    el('span', { class: 'hamburger-bar' }), el('span', { class: 'hamburger-bar' }), el('span', { class: 'hamburger-bar' }),
  ]);

  const header = el('header', { class: 'app-header' }, [
    el('div', { class: 'header-top' }, [hamburgerBtn(), brand(), buildSaveBar()]),
  ]);
  app.appendChild(header);

  // The sidebar overlaps the header's own hamburger+brand when open (it
  // sits on top, z-index-wise, spanning from the very top of the page) — so
  // it carries its own matching copy of them at its head, rather than
  // needing any corner-masking trick. When collapsed, its width shrinks to
  // 0 and the header's own copy shows through naturally underneath — no
  // extra show/hide bookkeeping needed for that part.
  const sidebar = el('aside', { class: 'sidebar' + (sidebarCollapsed ? ' collapsed' : ''), id: 'sidebar' }, [
    el('div', { class: 'sidebar-head' }, [hamburgerBtn(), brand()]),
    el('nav', { class: 'nav', id: 'nav' }, navButtons()),
  ]);
  // On phones (see the matching @media rule) the sidebar overlays content
  // instead of pushing it, and this backdrop dims/defocuses that content —
  // clicking it closes the sidebar, same as the original drawer version.
  const backdrop = el('div', { class: 'sidebar-backdrop', onclick: () => setSidebarCollapsed(true) });

  // Header spans the full width up top; the fixed sidebar overlaps it on the
  // left, and .app-body reserves that width for #content via padding-left.
  app.appendChild(el('div', { class: 'app-body' + (sidebarCollapsed ? ' sidebar-collapsed' : '') }, [
    sidebar, backdrop, el('main', { id: 'content' }),
  ]));
}

function navButtons() {
  return visibleTabs().map((t) =>
    el('button', { class: 'nav-tab' + (t.id === current ? ' active' : ''), dataset: { tab: t.id }, onclick: () => go(t.id) }, t.label));
}

// Rebuild the nav buttons (e.g. when dev_mode toggles via a savefile import/new).
// If the active tab is no longer visible, fall back to Box View.
function refreshNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  clear(nav);
  navButtons().forEach((b) => nav.appendChild(b));
  if (!visibleTabs().some((t) => t.id === current)) go('box');
}

function buildSaveBar() {
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', style: 'display:none',
    onchange: (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const obj = JSON.parse(reader.result);
          if (!(await confirmReplace(obj, `Import “${f.name}”?`))) return;
          offerBackup(store.importSave(obj)); updateSaveStatus(); renderTab();
        } catch (err) { alertDialog('Invalid savefile: ' + err.message); }
      };
      reader.readAsText(f);
      e.target.value = '';
    } });

  const status = el('div', { id: 'save-status', class: 'save-status' });

  // The savefile actions collapse into one popover menu so the header stays
  // compact on phones (4 wrapping buttons used to eat half the screen). A
  // native <details> gives the open/close behaviour without extra state.
  const menu = el('details', { class: 'save-menu' });
  const item = (label, fn) => el('button', { class: 'menu-item', onclick: () => { menu.open = false; fn(); } }, label);
  const restoreItem = item('↶  Restore previous', restorePrevious);
  restoreItem.hidden = true;
  menu.appendChild(el('summary', { class: 'btn save-menu-btn', title: 'Savefile' }, [
    el('span', {}, 'Data'), el('span', { class: 'caret' }, '▾'),
  ]));
  menu.appendChild(el('div', { class: 'save-menu-pop' }, [
    item('⬆︎  Import', () => fileInput.click()),
    item('⬇︎  Export', doExport),
    item('🔗  Sync', openSyncDialog),
    item('✦  New', newSave),
    restoreItem,
    fileInput,
  ]));
  // Only offer the rollback while there is something to roll back to.
  menu.addEventListener('toggle', () => { restoreItem.hidden = !store.hasPrevSave(); });
  // Dismiss when clicking anywhere outside the menu.
  document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });

  return el('div', { class: 'savebar' }, [status, menu]);
}

async function newSave() {
  if (await confirmDialog('Start a new empty savefile? This replaces the data currently loaded (Data → Restore previous can undo it, or export first).')) {
    store.resetSave(); updateSaveStatus(); renderTab();
  }
}

// Shared by Import and Sync-receive: validates first (throws a readable error for a
// non-savefile or a newer schema) so the prompt can say what is about to replace
// the local data, then asks. Returns whether the user agreed.
function confirmReplace(obj, intro) {
  store.validateSave(obj);
  return confirmDialog(`${intro} This replaces the data currently loaded. It contains ${store.summarizeSave(obj)}. (Data → Restore previous can undo it.)`);
}

async function restorePrevious() {
  if (!store.hasPrevSave()) { alertDialog('There is no previous savefile to restore.'); return; }
  if (!(await confirmDialog('Restore the previous savefile? The data currently loaded becomes the new “previous”, so you can swap back.'))) return;
  try { offerBackup(store.restorePrevSave()); updateSaveStatus(); renderTab(); }
  catch (err) { alertDialog('Could not restore: ' + err.message); }
}

// When a load/import brings in savefile data on an older schema (store.load /
// store.importSave return non-null updateInfo), the data is already migrated in
// memory — this just offers a safety-net copy of the pre-migration data before
// the old shape is gone for good.
async function offerBackup(updateInfo) {
  if (!updateInfo) return;
  const { fromVersion, toVersion, backupJson } = updateInfo;
  if (await confirmDialog(`Your savefile is being updated (v${fromVersion} → v${toVersion}). Back up the old version first?`)) {
    downloadJson(`savefile-backup-v${fromVersion}.json`, backupJson);
  }
}

function doExport() {
  downloadJson('savefile.json', store.exportSave());
}

// ---- Savefile sync (SPEC: portable user data) ----
// Sync hub: this device initiates and picks the direction. Whichever it chooses,
// it hosts a QR/link; the opener's device automatically does the opposite.
function openSyncDialog() {
  const m = modal('Sync with another device', [
    el('p', { class: 'muted' }, 'Transfer a savefile straight between devices over an encrypted peer-to-peer connection. Choose what this device does — the other device just opens the link.'),
    el('div', { class: 'modal-actions' }, [
      el('button', { class: 'btn primary', onclick: () => { m.close(); openHostDialog('send'); } }, '📤  Send this savefile'),
      el('button', { class: 'btn', onclick: () => { m.close(); openHostDialog('receive'); } }, '📥  Receive a savefile'),
    ]),
  ]);
}

// Apply a received savefile (shared by both directions of receiving), with a
// confirm so an incoming save never silently replaces local data.
async function applyReceived(data, status, m) {
  let obj;
  try { obj = JSON.parse(data); }
  catch { status.textContent = 'Received invalid data.'; return; }
  let agreed;
  try { agreed = await confirmReplace(obj, 'Received a savefile from the other device. Import it?'); }
  catch (err) { status.textContent = 'Received data was rejected: ' + err.message; return; }
  if (agreed) {
    offerBackup(store.importSave(obj));
    updateSaveStatus();
    renderTab();
    status.textContent = 'Imported ✓';
    status.classList.add('ok');
    setTimeout(m.close, 1000);
  } else {
    status.textContent = 'Discarded.';
    setTimeout(m.close, 800);
  }
}

// Host side: show the QR/link and run `role` ('send' exports this device's save,
// 'receive' imports the opener's). The link tells the opener to do the opposite.
function openHostDialog(role) {
  const sending = role === 'send';
  const canvas = el('canvas', { class: 'qr-canvas', width: 240, height: 240 });
  const linkRow = el('div', { class: 'sync-link muted' }, 'Generating link…');
  const status = el('div', { class: 'sync-status muted' }, 'Starting…');
  let session = null;
  const m = modal(sending ? 'Send savefile' : 'Receive savefile', [
    el('p', { class: 'muted' }, sending
      ? 'On the other device, scan this QR code or open the link to pull this savefile. Keep this window open until it says “Done”.'
      : 'On the other device, scan this QR code or open the link to push its savefile here. Keep this window open until it says “Done”.'),
    el('div', { class: 'qr-wrap' }, [canvas]),
    linkRow,
    status,
  ], () => { if (session) session.close(); });

  // act names what the OPENING device does: the opposite of this host.
  const openerAct = sending ? 'recv' : 'send';
  session = startHost(role, {
    payload: sending ? store.exportSave() : null,
    onPeerId: (id) => {
      const link = location.href.split('#')[0] + '#sync=' + encodeURIComponent(id) + '&act=' + openerAct;
      renderQR(canvas, link);
      clear(linkRow);
      linkRow.appendChild(el('a', { class: 'mono', href: link, target: '_blank', rel: 'noopener' }, link));
    },
    onStatus: (s, err) => {
      status.textContent = STATUS_TEXT[s] || s;
      status.classList.toggle('ok', s === 'done');
      if (err) console.warn('sync host:', err);
    },
    onData: sending ? undefined : (data) => applyReceived(data, status, m),
  });
}

// Joiner side (opened a sync link): run `role`, the opposite of the host.
async function openJoinDialog(hostId, role) {
  const sending = role === 'send';
  if (sending && !(await confirmDialog('Another device wants to import a savefile. Send this device\'s savefile to it?'))) return;
  const status = el('div', { class: 'sync-status muted' }, 'Connecting…');
  let session = null;
  const m = modal(sending ? 'Sending savefile' : 'Receiving savefile', [
    el('p', { class: 'muted' }, sending
      ? `Sending this device's savefile to ${hostId}. Keep this window open.`
      : `Receiving from device ${hostId}. Keep this window open.`),
    status,
  ], () => { if (session) session.close(); });

  session = startJoin(hostId, role, {
    payload: sending ? store.exportSave() : null,
    onStatus: (s, err) => {
      status.textContent = STATUS_TEXT[s] || s;
      status.classList.toggle('ok', s === 'done');
      if (err) console.warn('sync join:', err);
    },
    onData: sending ? undefined : (data) => applyReceived(data, status, m),
  });
}

async function renderQR(canvas, text) {
  try {
    const mod = await import('qrcode');
    const QRCode = mod.toCanvas ? mod : (mod.default || mod);
    await QRCode.toCanvas(canvas, text, { width: 240, margin: 1,
      color: { dark: '#0b0f17', light: '#ffffff' } });
  } catch (e) { console.warn('QR render failed:', e); }
}

function counts() {
  const s = store.state;
  const st = computeStats();
  return [
    ['species', `${st.national.owned} / ${st.national.total}`],
    ['forms', `${st.forms.owned} / ${st.forms.total}`],
    ['trainers', `${(s.ot_registry || []).length}`],
  ];
}

function updateSaveStatus() {
  const node = document.getElementById('save-status');
  if (!node) return;
  clear(node);
  counts().forEach(([label, value]) =>
    node.appendChild(el('span', { class: 'stat-chip' }, [
      el('strong', {}, value), el('span', { class: 'stat-label' }, label),
    ])));
}

async function main() {
  buildChrome();
  try {
    await loadReferenceData();
  } catch (e) {
    content().appendChild(el('div', { class: 'error' }, 'Failed to load reference data. ' + e.message));
    return;
  }
  const { updateInfo, loadError } = store.load();
  if (loadError) {
    alertDialog(`The saved data in this browser could not be read (${loadError}). Starting empty; the unreadable copy was kept and Data → Restore previous will bring it back.`);
  }
  offerBackup(updateInfo);
  updateSaveStatus();
  refreshNav(); // savefile is loaded now → reflect its dev_mode in the nav
  store.onChange(() => { updateSaveStatus(); refreshNav(); });
  renderTab();
  // Opened via a sync QR/link → drop the hash (so a reload won't reconnect to a
  // dead peer) and start receiving immediately.
  const sync = parseSyncId();
  if (sync) {
    history.replaceState(null, '', location.href.split('#')[0]);
    openJoinDialog(sync.id, sync.role);
  }
  // Warm the shared game/type icons into the cache (paced, off the critical path)
  // so the box grid stops bursting the image host. Fire-and-forget.
  preloadIcons();
  // Service worker is registered automatically by vite-plugin-pwa (injectRegister: 'auto').
}

main();
