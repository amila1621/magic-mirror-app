import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '../../utils/storage';

// Maps wardrobe item IDs to device-local image paths.
// Images are never uploaded — they stay on the device.
const useWardrobeImageStore = create(
  persist(
    (set, get) => ({
      // { [itemId: string]: localImagePath }
      images: {},
      // [{ ts: number, path: string }] — last 50 outfit photos, newest first
      timestampedImages: [],

      saveImages: (itemIds, localPath, ts) => {
        if (!localPath) return;
        const now = ts || Date.now();
        // ID mapping
        if (itemIds?.length) {
          const mapping = {};
          itemIds.forEach(id => { mapping[String(id)] = localPath; });
          set(state => ({ images: { ...state.images, ...mapping } }));
        }
        // Timestamp mapping — always store so quick-score analyses are covered too
        set(state => ({
          timestampedImages: [
            { ts: now, path: localPath },
            ...state.timestampedImages.filter(e => e.path !== localPath),
          ].slice(0, 50),
        }));
      },

      getImageByTs: (targetTs, toleranceMs = 5 * 60 * 1000) => {
        const list = get().timestampedImages;
        if (!list.length) return null;
        const closest = list.reduce((best, cur) =>
          Math.abs(cur.ts - targetTs) < Math.abs(best.ts - targetTs) ? cur : best
        );
        return Math.abs(closest.ts - targetTs) <= toleranceMs ? closest.path : null;
      },

      getImage: (itemId) => {
        return get().images[String(itemId)] || null;
      },

      removeImage: (itemId) => {
        set(state => {
          const next = { ...state.images };
          delete next[String(itemId)];
          return { images: next };
        });
      },

      clearAll: () => set({ images: {}, timestampedImages: [] }),
    }),
    {
      name: 'wardrobe-images',
      storage: zustandStorage,
    }
  )
);

export default useWardrobeImageStore;
