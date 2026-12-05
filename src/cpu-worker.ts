// Thinks for the CPUs away from the page, so a strong CPU looking ahead does not stall the
// table's animation. Each request carries the CPU's view and gets back its action.
import type { Action, PlayerView } from "./model.ts";
import { cpuAction } from "./cpu.ts";

self.onmessage = (e: MessageEvent<{ id: number; view: PlayerView }>) => {
  const action: Action | undefined = cpuAction(e.data.view);
  self.postMessage({ id: e.data.id, action });
};
