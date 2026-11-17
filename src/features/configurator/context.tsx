"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import type { Layer, MockupConfig } from "@/lib/schemas/mockup-config";
import { createConfiguratorStore, type ConfiguratorInit, type ConfiguratorStore } from "./store";

const ConfiguratorContext = createContext<ConfiguratorStore | null>(null);

export function ConfiguratorProvider({ init, children }: { init: ConfiguratorInit; children: ReactNode }) {
  // Une instance par page produit (pas de store global partagé entre produits).
  const [store] = useState(() => createConfiguratorStore(init));
  return <ConfiguratorContext.Provider value={store}>{children}</ConfiguratorContext.Provider>;
}

export function useConfiguratorStore(): ConfiguratorStore {
  const store = useContext(ConfiguratorContext);
  if (!store) throw new Error("useConfigurator doit être utilisé dans <ConfiguratorProvider>");
  return store;
}

type State = ReturnType<ConfiguratorStore["getState"]>;

export function useConfigurator<T>(selector: (s: State) => T): T {
  return useStore(useConfiguratorStore(), selector);
}

/**
 * Geste continu (glisser, redimensionner, pivoter) : une seule entrée d'historique pour tout le geste.
 * Au début, on mémorise le calque et on suspend l'historique ; à la fin, on remet l'état de départ
 * (toujours suspendu), on reprend l'historique, puis on applique l'état final : zundo enregistre départ → arrivée.
 */
export function useGesture() {
  const store = useConfiguratorStore();
  return {
    begin(id: string) {
      const layer = findLayerIn(store.getState().config, id);
      if (!layer) return;
      gestureStart.set(id, layer);
      store.temporal.getState().pause();
    },
    end(id: string) {
      const start = gestureStart.get(id);
      gestureStart.delete(id);
      const temporal = store.temporal.getState();
      const final = findLayerIn(store.getState().config, id);
      if (!start || !final || start === final) {
        temporal.resume();
        return;
      }
      store.getState().updateLayer(id, start);
      temporal.resume();
      store.getState().updateLayer(id, final);
    },
  };
}

const gestureStart = new Map<string, Layer>();

function findLayerIn(config: MockupConfig, id: string): Layer | undefined {
  for (const design of Object.values(config.zones)) {
    const l = design.layers.find((x) => x.id === id);
    if (l) return l;
  }
  return undefined;
}

/** Annuler / rétablir (historique zundo). */
export function useHistory() {
  const store = useConfiguratorStore();
  const temporal = useStore(store.temporal, (t) => t);
  return {
    undo: () => temporal.undo(),
    redo: () => temporal.redo(),
    canUndo: temporal.pastStates.length > 0,
    canRedo: temporal.futureStates.length > 0,
  };
}
