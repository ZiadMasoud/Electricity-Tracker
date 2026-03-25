/* ============================================================
   Egyptian Electricity Cost Tracker — app.js
   ============================================================ */

/* ── Tab Switching ───────────────────────────────────── */
function switchTab(tabName) {
  // Update tab buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    if (btn.dataset.tab === tabName) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // Update tab content
  document.querySelectorAll('.tab-content').forEach(content => {
    if (content.id === 'tab-' + tabName) {
      content.classList.add('active');
    } else {
      content.classList.remove('active');
    }
  });

  // Re-render charts if switching to home tab (they need visible container)
  if (tabName === 'home') {
    const sector = getSector();
    if (devices.length > 0) {
      const totalKwh = devices.reduce((s, d) => s + kwhForDevice(d), 0);
      renderCharts(totalKwh);
    }
  }
}

/* ── Egyptian residential tariff tiers (piasters/kWh) ─── */
/* 100 piasters = 1 EGP                                    */
const TIERS_DEFAULT = [
  { id: 1, label: 'Sector 1', min: 0,    max: 50,   price: 36,  locked: false },
  { id: 2, label: 'Sector 2', min: 51,   max: 100,  price: 46,  locked: false },
  { id: 3, label: 'Sector 3', min: 101,  max: 200,  price: 62,  locked: false },
  { id: 4, label: 'Sector 4', min: 201,  max: 350,  price: 80,  locked: false },
  { id: 5, label: 'Sector 5', min: 351,  max: 650,  price: 112, locked: false },
  { id: 6, label: 'Sector 6', min: 651, max: 1000, price: 140, locked: false },
  { id: 7, label: 'Sector 7', min: 1001, max: Infinity, price: 160, locked: false },
];

/* ── Sector configs for non-residential modes ─────────── */
const SECTOR_CONFIGS = {
  residential_tiered: {
    label: 'Residential (tiered)',
    hint: 'Progressive tariff — price depends on total monthly consumption bracket.',
    mode: 'tiered',
  },
  commercial: {
    label: 'Commercial',
    hint: 'Flat commercial rate. Adjust the rate field for your contract.',
    mode: 'flat',
    defaultRate: 160,
  },
  industrial_low: {
    label: 'Industrial (low voltage)',
    hint: 'Flat industrial low-voltage rate.',
    mode: 'flat',
    defaultRate: 120,
  },
  industrial_med: {
    label: 'Industrial (medium voltage)',
    hint: 'Flat industrial medium-voltage rate.',
    mode: 'flat',
    defaultRate: 95,
  },
  government: {
    label: 'Government / public services',
    hint: 'Government sector subsidised rate.',
    mode: 'flat',
    defaultRate: 80,
  },
  agriculture: {
    label: 'Agriculture',
    hint: 'Agricultural activities rate.',
    mode: 'flat',
    defaultRate: 55,
  },
  custom: {
    label: 'Custom flat rate',
    hint: 'Enter any flat rate in the field below.',
    mode: 'flat',
    defaultRate: 140,
  },
};

/* ── Category colours ─────────────────────────────────── */
const CAT_COLORS = {
  cooling:       '#4f9cf0',
  heating:       '#e05050',
  kitchen:       '#f0a030',
  lighting:      '#e8c840',
  entertainment: '#a070e8',
  laundry:       '#2ec4b6',
  other:         '#6a7080',
};

/* ── State ────────────────────────────────────────────── */
let devices = [];
let tiers = [];
let nextId = 6;
let barChartInst = null;
let pieChartInst = null;

/* ── Pagination State ─────────────────────────────────── */
let currentPage = 1;
const DEVICES_PER_PAGE = 4;
let editingDeviceId = null;

/* ── Helpers ──────────────────────────────────────────── */
function getDays()     { return parseFloat(document.getElementById('periodDays').value) || 30; }
function getSector()   { return document.getElementById('sectorSelect').value; }
function getFlatRate() { return parseFloat(document.getElementById('flatRateInput').value) || 0; }

function kwhForDevice(d) {
  return (d.watts / 1000) * d.hours * getDays();
}

/* Tiered cost calculation for the TOTAL consumption (progressive) */
function calcTieredCost(totalKwh) {
  let remaining = totalKwh;
  let totalCostEGP = 0;
  const breakdown = [];

  for (const tier of tiers) {
    if (remaining <= 0) break;

    const rangeSize = tier.max === Infinity ? remaining : (tier.max - tier.min + 1);
    const consumed = Math.min(remaining, rangeSize);
    if (consumed <= 0) continue;

    const costEGP = consumed * tier.price / 100;
    totalCostEGP += costEGP;
    breakdown.push({ tier, consumed, costEGP });
    remaining -= consumed;
  }

  return { cost: totalCostEGP, breakdown };
}

function calcFlatCost(totalKwh, pricePerKwh) {
  /* pricePerKwh in piasters */
  return totalKwh * pricePerKwh / 100;
}

function getActiveTier(totalKwh) {
  for (const tier of tiers) {
    const maxVal = tier.max === Infinity ? Infinity : tier.max;
    if (totalKwh >= tier.min && totalKwh <= maxVal) return tier;
  }
  return null;
}

/* ── Render tier table ────────────────────────────────── */
function renderTierTable(activeTierId) {
  const tbody = document.getElementById('tierBody');
  tbody.innerHTML = '';

  tiers.forEach(tier => {
    const tr = document.createElement('tr');
    if (tier.id === activeTierId) tr.classList.add('active-tier');

    const maxLabel = tier.max === Infinity ? '1001+' : tier.max;
    const rangeLabel = `${tier.min} – ${maxLabel}`;
    const badgeClass = `t${tier.id}`;

    const activeMarker = tier.id === activeTierId
      ? `<svg viewBox="0 0 8 8" width="8" height="8" style="margin-right:6px;"><circle cx="4" cy="4" r="4" fill="var(--accent)"/></svg>`
      : '';

    let priceCell;
    if (tier.locked) {
      priceCell = `
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="number" class="tier-price-input" value="${tier.price}" disabled />
          <span style="font-size:0.72rem;color:var(--red);font-family:var(--font-mono)">pt</span>
        </div>`;
    } else {
      priceCell = `
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="number" class="tier-price-input" value="${tier.price}" min="0" step="1"
            onchange="updateTierPrice(${tier.id}, this.value)" />
          <span style="font-size:0.72rem;color:var(--text-2);font-family:var(--font-mono)">pt</span>
        </div>`;
    }

    const noteCell = tier.id === 7
      ? `<span style="font-size:0.72rem;color:var(--text-3)">Above cap</span>`
      : `<span style="font-size:0.72rem;color:var(--text-3)">Progressive</span>`;

    tr.innerHTML = `
      <td>${activeMarker}<span class="tier-badge ${badgeClass}">${tier.label}</span></td>
      <td style="font-family:var(--font-mono);font-size:0.82rem;">${rangeLabel} kWh</td>
      <td>${priceCell}</td>
      <td>${noteCell}</td>
    `;
    tbody.appendChild(tr);
  });
}

/* ── Render device table ──────────────────────────────── */
function renderDeviceTable(totalKwh, costPerDeviceMap) {
  const tbody = document.getElementById('deviceBody');
  const paginationEl = document.getElementById('devicePagination');
  const pageInfoEl = document.getElementById('pageInfo');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');

  if (devices.length === 0) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="8">No devices added yet — add your first device above.</td></tr>';
    document.getElementById('deviceCount').textContent = '— 0 devices';
    paginationEl.style.display = 'none';
    return;
  }

  const totalPages = Math.ceil(devices.length / DEVICES_PER_PAGE);
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  document.getElementById('deviceCount').textContent = `— ${devices.length} device${devices.length !== 1 ? 's' : ''}`;

  // Show pagination if more than 4 devices
  if (devices.length > DEVICES_PER_PAGE) {
    paginationEl.style.display = 'flex';
    pageInfoEl.textContent = `${currentPage} / ${totalPages}`;
    prevBtn.disabled = currentPage === 1;
    nextBtn.disabled = currentPage === totalPages;
  } else {
    paginationEl.style.display = 'none';
  }

  tbody.innerHTML = '';
  const sector = getSector();
  const sectorCfg = SECTOR_CONFIGS[sector];

  // Get devices for current page
  const startIdx = (currentPage - 1) * DEVICES_PER_PAGE;
  const endIdx = startIdx + DEVICES_PER_PAGE;
  const pageDevices = devices.slice(startIdx, endIdx);

  pageDevices.forEach(d => {
    const kwh = kwhForDevice(d);
    const share = totalKwh > 0 ? (kwh / totalKwh * 100) : 0;
    const cost = costPerDeviceMap[d.id] !== undefined ? costPerDeviceMap[d.id] : 0;
    const col = CAT_COLORS[d.cat] || CAT_COLORS.other;

    const tr = document.createElement('tr');
    
    if (editingDeviceId === d.id) {
      // Edit mode
      tr.innerHTML = `
        <td><input type="text" id="edit-name-${d.id}" class="txt-input" value="${d.name}" style="width:100%;font-size:0.85rem;padding:6px 8px;"></td>
        <td>
          <select id="edit-cat-${d.id}" class="cfg-select" style="font-size:0.85rem;padding:6px 8px;">
            ${Object.keys(CAT_COLORS).map(cat => `<option value="${cat}" ${cat === d.cat ? 'selected' : ''}>${cat}</option>`).join('')}
          </select>
        </td>
        <td><input type="number" id="edit-watts-${d.id}" class="txt-input" value="${d.watts}" min="0" step="1" style="width:70px;font-size:0.85rem;padding:6px 8px;"></td>
        <td><input type="number" id="edit-hours-${d.id}" class="txt-input" value="${d.hours}" min="0" max="24" step="0.5" style="width:60px;font-size:0.85rem;padding:6px 8px;"></td>
        <td style="font-family:var(--font-mono)">${kwh.toFixed(2)}</td>
        <td style="font-family:var(--font-mono)">EGP ${cost.toFixed(2)}</td>
        <td>
          <div class="share-bar-wrap">
            <div class="share-bar-track">
              <div class="share-bar-fill" style="width:${Math.min(100,share).toFixed(1)}%;background:${col}"></div>
            </div>
            <span class="share-pct">${share.toFixed(1)}%</span>
          </div>
        </td>
        <td>
          <div class="action-btns">
            <button class="edit-btn" onclick="saveDevice(${d.id})" title="Save">✓</button>
            <button class="del-btn" onclick="cancelEdit()" title="Cancel">×</button>
          </div>
        </td>
      `;
    } else {
      // View mode
      tr.innerHTML = `
        <td style="font-weight:500">${d.name}</td>
        <td><span class="cat-badge" style="background:${col}22;color:${col}">${d.cat}</span></td>
        <td style="font-family:var(--font-mono)">${d.watts}</td>
        <td style="font-family:var(--font-mono)">${d.hours}</td>
        <td style="font-family:var(--font-mono)">${kwh.toFixed(2)}</td>
        <td style="font-family:var(--font-mono)">EGP ${cost.toFixed(2)}</td>
        <td>
          <div class="share-bar-wrap">
            <div class="share-bar-track">
              <div class="share-bar-fill" style="width:${Math.min(100,share).toFixed(1)}%;background:${col}"></div>
            </div>
            <span class="share-pct">${share.toFixed(1)}%</span>
          </div>
        </td>
        <td>
          <div class="action-btns">
            <button class="edit-btn" onclick="editDevice(${d.id})" title="Edit">✎</button>
            <button class="del-btn" onclick="removeDevice(${d.id})" title="Remove">×</button>
          </div>
        </td>
      `;
    }
    tbody.appendChild(tr);
  });
}

/* ── Render tier breakdown ────────────────────────────── */
function renderTierBreakdown(totalKwh, breakdown, activeTier) {
  const el = document.getElementById('tierBreakdown');
  const panel = document.getElementById('tierBreakdownPanel');
  const sector = getSector();

  if (sector !== 'residential_tiered' || devices.length === 0) {
    panel.style.display = 'none';
    return;
  }
  panel.style.display = '';

  if (totalKwh === 0) {
    el.innerHTML = '<div class="br-empty">Add devices to see tier breakdown.</div>';
    return;
  }

  if (!breakdown || breakdown.length === 0) {
    el.innerHTML = '<div class="br-empty">No breakdown available.</div>';
    return;
  }

  el.innerHTML = breakdown.map(row => {
    const isActive = activeTier && activeTier.id === row.tier.id;
    const maxLabel = row.tier.max === Infinity ? '1001+' : row.tier.max;
    return `
      <div class="breakdown-row ${isActive ? 'active-br' : ''}">
        <div class="br-label"><span class="tier-badge t${row.tier.id}">${row.tier.label}</span></div>
        <div class="br-range">${row.tier.min} – ${maxLabel} kWh</div>
        <div class="br-kwh" style="font-family:var(--font-mono)">${row.consumed.toFixed(2)} kWh @ ${row.tier.price} pt</div>
        <div class="br-cost">EGP ${row.costEGP.toFixed(2)}</div>
      </div>
    `;
  }).join('');
}

/* ── Charts ───────────────────────────────────────────── */
function renderCharts(totalKwh) {
  const sorted = [...devices].sort((a, b) => kwhForDevice(b) - kwhForDevice(a));

  /* --- Bar chart --- */
  if (barChartInst) barChartInst.destroy();
  const barCtx = document.getElementById('barChart').getContext('2d');
  const barColors = sorted.map(d => CAT_COLORS[d.cat] || CAT_COLORS.other);

  barChartInst = new Chart(barCtx, {
    type: 'bar',
    data: {
      labels: sorted.map(d => d.name),
      datasets: [{
        data: sorted.map(d => parseFloat(kwhForDevice(d).toFixed(2))),
        backgroundColor: barColors.map(c => c + 'cc'),
        borderRadius: 4,
        borderSkipped: false,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.parsed.y.toFixed(2)} kWh`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: '#6a7080', font: { size: 11, family: 'Sora, sans-serif' }, autoSkip: false, maxRotation: 30 },
          grid: { display: false },
          border: { color: 'rgba(255,255,255,0.08)' }
        },
        y: {
          ticks: { color: '#6a7080', font: { size: 11, family: 'DM Mono, monospace' } },
          grid: { color: 'rgba(255,255,255,0.05)' },
          border: { display: false },
          title: { display: true, text: 'kWh', color: '#6a7080', font: { size: 11 } }
        }
      }
    }
  });

  /* --- Pie chart --- */
  const catMap = {};
  devices.forEach(d => {
    catMap[d.cat] = (catMap[d.cat] || 0) + kwhForDevice(d);
  });
  const catKeys = Object.keys(catMap);
  const catVals = catKeys.map(k => parseFloat(catMap[k].toFixed(2)));

  if (pieChartInst) pieChartInst.destroy();
  const pieCtx = document.getElementById('pieChart').getContext('2d');
  pieChartInst = new Chart(pieCtx, {
    type: 'doughnut',
    data: {
      labels: catKeys,
      datasets: [{
        data: catVals,
        backgroundColor: catKeys.map(k => CAT_COLORS[k] || CAT_COLORS.other),
        borderWidth: 0,
        hoverOffset: 6,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.parsed.toFixed(2)} kWh  (${totalKwh > 0 ? (ctx.parsed / totalKwh * 100).toFixed(1) : 0}%)`
          }
        }
      }
    }
  });

  /* Custom legend */
  const legend = document.getElementById('pieLegend');
  legend.innerHTML = catKeys.map((k, i) => {
    const pct = totalKwh > 0 ? (catVals[i] / totalKwh * 100).toFixed(1) : '0.0';
    return `
      <div class="legend-item">
        <div class="legend-swatch" style="background:${CAT_COLORS[k] || CAT_COLORS.other}"></div>
        <span>${k}</span>
        <span class="legend-val">${pct}%</span>
      </div>
    `;
  }).join('');
}

/* ── Main render ──────────────────────────────────────── */
function render() {
  const days = getDays();
  const sector = getSector();
  const sectorCfg = SECTOR_CONFIGS[sector];

  /* Update sector badge and tier panel visibility */
  document.getElementById('sectorBadge').textContent = sectorCfg.label;
  document.getElementById('sectorHint').textContent = sectorCfg.hint;

  const isTiered = sectorCfg.mode === 'tiered';
  document.getElementById('tierPanel').style.display = isTiered ? '' : 'none';
  document.getElementById('flatRateBlock').style.display = isTiered ? 'none' : '';

  /* If not tiered, auto-fill flat rate from config defaults */
  if (!isTiered && sectorCfg.defaultRate) {
    const inp = document.getElementById('flatRateInput');
    if (!inp.dataset.userEdited) {
      inp.value = sectorCfg.defaultRate;
    }
  }

  /* Total kWh */
  const totalKwh = devices.reduce((s, d) => s + kwhForDevice(d), 0);
  const daily = totalKwh / (days || 30);

  /* Cost calculation */
  let totalCostEGP = 0;
  let breakdown = [];
  let activeTier = null;
  let effectiveRate = '—';

  if (isTiered) {
    activeTier = getActiveTier(totalKwh);
    const result = calcTieredCost(totalKwh);
    totalCostEGP = result.cost;
    breakdown = result.breakdown;

    if (activeTier) {
      effectiveRate = `${activeTier.price} pt/kWh`;
    }
  } else {
    const flatRate = getFlatRate();
    totalCostEGP = calcFlatCost(totalKwh, flatRate);
    effectiveRate = `${flatRate} pt/kWh`;
  }

  /* Cost per device (proportional to kWh share) */
  const costPerDeviceMap = {};
  devices.forEach(d => {
    const kwh = kwhForDevice(d);
    const share = totalKwh > 0 ? kwh / totalKwh : 0;
    costPerDeviceMap[d.id] = share * totalCostEGP;
  });

  /* Update metrics */
  document.getElementById('mKwh').textContent = totalKwh.toFixed(2);
  document.getElementById('mDaily').innerHTML = `${daily.toFixed(2)} <span class="mc-unit">kWh</span>`;
  document.getElementById('mCost').textContent = `EGP ${totalCostEGP.toFixed(2)}`;
  document.getElementById('mCostSub').textContent = `over ${days} day${days !== 1 ? 's' : ''}`;
  document.getElementById('mCount').textContent = devices.length;
  document.getElementById('mRate').textContent = effectiveRate;

  if (isTiered && activeTier) {
    document.getElementById('mTier').textContent = activeTier.label;
  } else if (!isTiered) {
    document.getElementById('mTier').textContent = 'Flat rate';
  } else {
    document.getElementById('mTier').textContent = '—';
  }

  /* Render sub-components */
  if (isTiered) {
    renderTierTable(activeTier ? activeTier.id : null);
  }
  renderDeviceTable(totalKwh, costPerDeviceMap);
  renderTierBreakdown(totalKwh, breakdown, activeTier);
  renderCharts(totalKwh);
}

/* ── Tier price update ────────────────────────────────── */
function updateTierPrice(tierId, value) {
  const tier = tiers.find(t => t.id === tierId);
  if (tier && !tier.locked) {
    tier.price = parseFloat(value) || 0;
    render();
    saveToDB();
  }
}

/* ── Add / remove devices ─────────────────────────────── */
function addDevice() {
  const name  = document.getElementById('devName').value.trim();
  const watts = parseFloat(document.getElementById('devWatts').value);
  const hours = parseFloat(document.getElementById('devHours').value);
  const cat   = document.getElementById('devCat').value;

  if (!name || isNaN(watts) || watts <= 0 || isNaN(hours) || hours <= 0) {
    /* Visual shake feedback */
    const btn = document.getElementById('addBtn');
    btn.style.background = 'var(--red)';
    btn.textContent = 'Fill all fields';
    setTimeout(() => {
      btn.style.background = '';
      btn.textContent = '+ Add device';
    }, 1400);
    return;
  }

  devices.push({ id: nextId++, name, watts, hours, cat });
  document.getElementById('devName').value  = '';
  document.getElementById('devWatts').value = '';
  document.getElementById('devHours').value = '';
  render();
  saveToDB();
}

function removeDevice(id) {
  devices = devices.filter(d => d.id !== id);
  // Reset to first page if current page would be empty
  const totalPages = Math.ceil(devices.length / DEVICES_PER_PAGE);
  if (currentPage > totalPages && totalPages > 0) {
    currentPage = totalPages;
  }
  editingDeviceId = null;
  render();
  saveToDB();
}

/* ── Edit device ──────────────────────────────────────── */
function editDevice(id) {
  editingDeviceId = id;
  render();
}

function cancelEdit() {
  editingDeviceId = null;
  render();
}

function saveDevice(id) {
  const name = document.getElementById(`edit-name-${id}`).value.trim();
  const watts = parseFloat(document.getElementById(`edit-watts-${id}`).value);
  const hours = parseFloat(document.getElementById(`edit-hours-${id}`).value);
  const cat = document.getElementById(`edit-cat-${id}`).value;

  if (!name || isNaN(watts) || watts <= 0 || isNaN(hours) || hours <= 0) {
    return;
  }

  const device = devices.find(d => d.id === id);
  if (device) {
    device.name = name;
    device.watts = watts;
    device.hours = hours;
    device.cat = cat;
  }

  editingDeviceId = null;
  render();
  saveToDB();
}

/* ── Pagination ───────────────────────────────────────── */
function changePage(direction) {
  const totalPages = Math.ceil(devices.length / DEVICES_PER_PAGE);
  currentPage += direction;
  if (currentPage < 1) currentPage = 1;
  if (currentPage > totalPages) currentPage = totalPages;
  render();
}

/* ── Database Persistence ─────────────────────────────── */
async function saveToDB() {
  const settings = {
    sector: getSector(),
    periodDays: getDays(),
    flatRate: getFlatRate(),
    nextId: nextId,
    currentPage: currentPage,
  };
  await saveAppState(devices, tiers, settings);
}

async function loadFromDB() {
  const data = await loadAppState();

  if (data.devices) {
    devices = data.devices;
  } else {
    const defaults = getDefaultData();
    devices = defaults.devices;
  }

  if (data.tiers) {
    tiers = data.tiers;
  } else {
    const defaults = getDefaultData();
    tiers = defaults.tiers;
  }

  if (data.settings) {
    document.getElementById('sectorSelect').value = data.settings.sector || 'residential_tiered';
    document.getElementById('periodDays').value = data.settings.periodDays || 30;
    document.getElementById('flatRateInput').value = data.settings.flatRate || 140;
    nextId = data.settings.nextId || 6;
    currentPage = data.settings.currentPage || 1;
  } else {
    const defaults = getDefaultData();
    document.getElementById('sectorSelect').value = defaults.settings.sector;
    document.getElementById('periodDays').value = defaults.settings.periodDays;
    document.getElementById('flatRateInput').value = defaults.settings.flatRate;
    nextId = defaults.settings.nextId;
    currentPage = defaults.settings.currentPage;
  }
}

/* ── Reset to Defaults ──────────────────────────────── */
async function resetToDefaultsData() {
  const confirmed = confirm('Are you sure you want to reset to defaults? This will restore sample devices and default settings. This action cannot be undone.');
  if (!confirmed) return;

  let defaults = await resetToDefaults();
  if (!defaults) {
    defaults = getDefaultData();
  }

  devices = defaults.devices;
  tiers = defaults.tiers;
  nextId = defaults.settings.nextId;
  currentPage = defaults.settings.currentPage;

  document.getElementById('sectorSelect').value = defaults.settings.sector;
  document.getElementById('periodDays').value = defaults.settings.periodDays;
  document.getElementById('flatRateInput').value = defaults.settings.flatRate;
  document.getElementById('flatRateInput').dataset.userEdited = '';

  editingDeviceId = null;
  render();
  alert('All data has been reset to defaults.');
}

/* ── Clear All Data ──────────────────────────────────── */
async function clearAllDataLocal() {
  const confirmed = confirm('Are you sure you want to clear all data? This will remove all devices but keep your current settings. This action cannot be undone.');
  if (!confirmed) return;

  const currentSector = getSector();
  const currentDays = getDays();
  const currentFlatRate = getFlatRate();

  devices = [];
  const defaults = getDefaultData();
  tiers = defaults.tiers;
  nextId = 1;
  currentPage = 1;

  document.getElementById('sectorSelect').value = currentSector;
  document.getElementById('periodDays').value = currentDays;
  document.getElementById('flatRateInput').value = currentFlatRate;

  try {
    await clearAllData();
  } catch (e) {
    console.log('DB clear failed, continuing with local reset');
  }

  await saveToDB();

  editingDeviceId = null;
  render();
  alert('All devices have been cleared. Settings preserved.');
}

/* ── Event listeners ──────────────────────────────────── */
document.getElementById('periodDays').addEventListener('input', () => {
  render();
  saveToDB();
});
document.getElementById('sectorSelect').addEventListener('change', function() {
  document.getElementById('flatRateInput').dataset.userEdited = '';
  render();
  saveToDB();
});
document.getElementById('flatRateInput').addEventListener('input', function() {
  this.dataset.userEdited = '1';
  render();
  saveToDB();
});

/* Enter key submits add form */
['devName','devWatts','devHours'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') addDevice();
  });
});

/* ── Init ─────────────────────────────────────────────── */
async function init() {
  await initDB();
  await loadFromDB();
  render();
}

init();
