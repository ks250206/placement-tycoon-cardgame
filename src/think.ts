import type { Action, PlayerView } from "./model.ts";
import { cpuAction } from "./cpu.ts";

// Asks the worker for a CPU's action. Without a worker (or if it fails to start) the page
// thinks for itself; the action is the same either way, as the CPUs decide deterministically.
let worker: Worker | null | undefined;
let next = 0;
const waiting = new Map<number, (action: Action | undefined) => void>();

function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./cpu-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; action: Action | undefined }>) => {
      waiting.get(e.data.id)?.(e.data.action);
      waiting.delete(e.data.id);
    };
    worker.onerror = () => {
      // Answer whatever was waiting on the page itself, and stop using the worker.
      worker?.terminate();
      worker = null;
      for (const resolve of waiting.values()) resolve(undefined);
      waiting.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
}

export function think(view: PlayerView): Promise<Action | undefined> {
  const w = start();
  if (!w) return Promise.resolve(cpuAction(view));
  return new Promise((resolve) => {
    const id = next++;
    waiting.set(id, (action) => resolve(action ?? cpuAction(view)));
    w.postMessage({ id, view });
  });
}
