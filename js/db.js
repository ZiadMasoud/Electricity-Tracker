/* ============================================================
   Electricity Tracker — IndexedDB Database Module
   Handles persistent storage of devices, tiers, and settings
   ============================================================ */

const DB_NAME = 'ElectricityTrackerDB';
const DB_VERSION = 1;
const STORE_NAME = 'appData';

let db = null;

/* ── Default Data ──────────────────────────────────────── */
const DEFAULT_DEVICES = [
  { id: 1, name: 'Refrigerator',    watts: 150,  hours: 24, cat: 'kitchen'       },
  { id: 2, name: 'Air conditioner', watts: 1800, hours: 8,  cat: 'cooling'       },
  { id: 3, name: 'Washing machine', watts: 500,  hours: 1,  cat: 'laundry'       },
  { id: 4, name: 'LED lights',      watts: 60,   hours: 6,  cat: 'lighting'      },
  { id: 5, name: 'TV',              watts: 120,  hours: 4,  cat: 'entertainment' },
];

const DEFAULT_TIERS = [
  { id: 1, label: 'Sector 1', min: 0,    max: 50,   price: 36,  locked: false },
  { id: 2, label: 'Sector 2', min: 51,   max: 100,  price: 46,  locked: false },
  { id: 3, label: 'Sector 3', min: 101,  max: 200,  price: 62,  locked: false },
  { id: 4, label: 'Sector 4', min: 201,  max: 350,  price: 80,  locked: false },
  { id: 5, label: 'Sector 5', min: 351,  max: 650,  price: 112, locked: false },
  { id: 6, label: 'Sector 6', min: 651, max: 1000, price: 140, locked: false },
  { id: 7, label: 'Sector 7', min: 1001, max: Infinity, price: 160, locked: false },
];

const DEFAULT_SETTINGS = {
  sector: 'residential_tiered',
  periodDays: 30,
  flatRate: 140,
  nextId: 6,
  currentPage: 1,
};

/* ── Database Initialization ──────────────────────────── */
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
  });
}

/* ── Data Operations ──────────────────────────────────── */
function saveData(key, data) {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject(new Error('Database not initialized'));
      return;
    }

    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.put(data, key);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function loadData(key) {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject(new Error('Database not initialized'));
      return;
    }

    const transaction = db.transaction([STORE_NAME], 'readonly');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(key);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function deleteData(key) {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject(new Error('Database not initialized'));
      return;
    }

    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(key);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function clearAllData() {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject(new Error('Database not initialized'));
      return;
    }

    const transaction = db.transaction([STORE_NAME], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/* ── App-specific Functions ───────────────────────────── */
async function saveAppState(devices, tiers, settings) {
  try {
    await Promise.all([
      saveData('devices', devices),
      saveData('tiers', tiers),
      saveData('settings', settings),
    ]);
    return true;
  } catch (error) {
    console.error('Error saving app state:', error);
    return false;
  }
}

async function loadAppState() {
  try {
    const [devices, tiers, settings] = await Promise.all([
      loadData('devices'),
      loadData('tiers'),
      loadData('settings'),
    ]);

    return {
      devices: devices || null,
      tiers: tiers || null,
      settings: settings || null,
    };
  } catch (error) {
    console.error('Error loading app state:', error);
    return { devices: null, tiers: null, settings: null };
  }
}

async function resetToDefaults() {
  try {
    await clearAllData();
    return {
      devices: JSON.parse(JSON.stringify(DEFAULT_DEVICES)),
      tiers: JSON.parse(JSON.stringify(DEFAULT_TIERS)),
      settings: { ...DEFAULT_SETTINGS },
    };
  } catch (error) {
    console.error('Error resetting data:', error);
    return null;
  }
}

function getDefaultData() {
  return {
    devices: JSON.parse(JSON.stringify(DEFAULT_DEVICES)),
    tiers: JSON.parse(JSON.stringify(DEFAULT_TIERS)),
    settings: { ...DEFAULT_SETTINGS },
  };
}

/* ── Export ────────────────────────────────────────────── */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    initDB,
    saveData,
    loadData,
    deleteData,
    clearAllData,
    saveAppState,
    loadAppState,
    resetToDefaults,
    getDefaultData,
    DEFAULT_DEVICES,
    DEFAULT_TIERS,
    DEFAULT_SETTINGS,
  };
}
