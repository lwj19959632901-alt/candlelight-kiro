const KEY_HISTORY = 'candlelight.sessions.v1';
const KEY_MUTE = 'candlelight.muted.v1';
const CAPACITY = 50;

export function createStorage({ storage = globalThis.localStorage, now = Date.now } = {}) {
  const records = loadHistory();
  let muted = loadMuted();

  function loadHistory() {
    try {
      const raw = storage.getItem(KEY_HISTORY);
      const parsed = parseHistory(raw);
      return Array.isArray(parsed) ? parsed.slice() : [];
    } catch (e) {
      console.warn('Failed to load history:', e);
      return [];
    }
  }

  function saveRecord(record) {
    try {
      const updated = appendRecord(records, record, CAPACITY);
      records.length = 0;
      records.push(...updated);
      const json = serializeHistory(records);
      storage.setItem(KEY_HISTORY, json);
    } catch (e) {
      console.warn('Failed to save history:', e);
    }
  }

  function listRecords() {
    return records.slice();
  }

  function loadMuted() {
    try {
      const raw = storage.getItem(KEY_MUTE);
      return parseMuted(raw);
    } catch (e) {
      console.warn('Failed to load mute setting:', e);
      return false;
    }
  }

  function saveMuted(value) {
    try {
      const json = JSON.stringify(value);
      storage.setItem(KEY_MUTE, json);
      muted = value;
    } catch (e) {
      console.warn('Failed to save mute setting:', e);
    }
  }

  return { loadHistory, saveRecord, history: listRecords, listRecords, loadMuted, saveMuted };
}

export function parseHistory(raw) {
  if (raw === null) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidRecord);
  } catch (e) {
    return [];
  }
}

export function isValidRecord(item) {
  if (typeof item !== 'object' || item === null) {
    return false;
  }
  return typeof item.id === 'string' &&
    typeof item.startedAt === 'number' && isFinite(item.startedAt) &&
    typeof item.endedAt === 'number' && isFinite(item.endedAt) &&
    typeof item.durationSec === 'number' && isFinite(item.durationSec) &&
    typeof item.focusedSec === 'number' && isFinite(item.focusedSec) &&
    (item.status === 'completed' || item.status === 'abandoned');
}

export function appendRecord(list, record, cap = CAPACITY) {
  const result = [...list, record];
  while (result.length > cap) {
    result.shift();
  }
  return result;
}

export function serializeHistory(list) {
  return JSON.stringify(list);
}

export function parseMuted(raw) {
  if (raw === null) {
    return false;
  }
  try {
    const parsed = JSON.parse(raw);
    return parsed === true;
  } catch (e) {
    return false;
  }
}
