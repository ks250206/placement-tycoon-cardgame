import type { Action, Difficulty, GameState } from "./model.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { newGame, actions, playerView, transition } from "./game.ts";
import { think } from "./think.ts";
import BoardTable from "./BoardTable.tsx";
import "@fontsource/cinzel/latin-400.css";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/cinzel/latin-900.css";
import "./style.css";

function App() {
  const [game, setGame] = useState<GameState | null>(null),
    [fast, setFast] = useState(() => {
      try {
        return localStorage.getItem("placement-tycoon:fast") === "on";
      } catch {
        return false;
      }
    });
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    try {
      return localStorage.getItem("placement-tycoon:difficulty") === "strong" ? "strong" : "normal";
    } catch {
      return "normal";
    }
  });
  const [history, setHistory] = useState<Action[]>([]),
    [paused, setPaused] = useState(false),
    [ready, setReady] = useState(false);
  const view = useMemo(() => game && playerView(game, 0), [game]);
  const options = useMemo(() => (view?.active === 0 ? actions(view) : []), [view]);
  const phaseSince = useRef({ key: "", time: 0 });
  useEffect(() => {
    if (!ready || !game) return;
    const key = game.round + "/" + game.phase;
    if (phaseSince.current.key !== key) phaseSince.current = { key, time: performance.now() };
    if (paused || game.active === 0 || game.phase === "finished") return;
    const hold = (fast ? 420 : 1450) - (performance.now() - phaseSince.current.time);
    const delay = Math.max(hold, fast ? 65 : game.phase === "match" ? 920 : 630);
    // The CPU thinks during the pause before its move, and moves once both are over.
    const begun = performance.now();
    let live = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    void think(playerView(game, game.active)).then((action) => {
      if (!live) return;
      timer = setTimeout(
        () => setGame((current) => (current === game ? transition(current, action) : current)),
        Math.max(0, delay - (performance.now() - begun)),
      );
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [game, paused, fast, ready]);
  function choose(a: Action) {
    if (!game) return;
    const next = transition(game, a, 0);
    if (next !== game) {
      setHistory((h) => [...h, a]);
      setGame(next);
    }
  }
  function save() {
    if (!game) return;
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify({
            version: 8,
            seed: game.seed,
            difficulty: game.difficulty,
            actions: history,
          }),
        ],
        { type: "application/json" },
      ),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "placement-tycoon-replay.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <BoardTable
      game={view}
      options={options}
      choose={choose}
      fast={fast}
      difficulty={difficulty}
      toggleDifficulty={() =>
        setDifficulty((d) => {
          const next = d === "strong" ? "normal" : "strong";
          try {
            localStorage.setItem("placement-tycoon:difficulty", next);
          } catch {
            // The choice still applies to this visit.
          }
          return next;
        })
      }
      toggleFast={() =>
        setFast((f) => {
          try {
            localStorage.setItem("placement-tycoon:fast", f ? "off" : "on");
          } catch {
            // The toggle still applies to this visit.
          }
          return !f;
        })
      }
      save={save}
      start={() => {
        setPaused(false);
        setHistory([]);
        setGame(newGame(undefined, { difficulty }));
      }}
      quit={() => {
        setPaused(false);
        setHistory([]);
        setGame(null);
      }}
      onReady={setReady}
      onPause={setPaused}
    />
  );
}
const root = document.getElementById("root");
if (!root) throw Error("ゲームの表示先がありません");
createRoot(root).render(<App />);
