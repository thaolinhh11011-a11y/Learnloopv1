import { LearnLoopStore } from '../../types/learnloop';
import { createDemoSeed } from '../../data/demoSeed';

const DEMO_STORAGE_KEY = 'learnloop_demo_store_v2';

export function loadDemoStore(): LearnLoopStore {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) {
      const seed = createDemoSeed();
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as LearnLoopStore;
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.questions)) {
      const seed = createDemoSeed();
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return parsed;
  } catch {
    return createDemoSeed();
  }
}

export function saveDemoStore(store: LearnLoopStore): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('Không thể lưu dữ liệu minh họa vào localStorage:', err);
  }
}

export function resetDemoStore(): LearnLoopStore {
  const seed = createDemoSeed();
  saveDemoStore(seed);
  return seed;
}
