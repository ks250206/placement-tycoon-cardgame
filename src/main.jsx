import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { newGame, actions, playerView, cpuAction, transition } from "./game.js";
import BoardTable from "./BoardTable.jsx";
import "./style.css";

function App() {
  const [game, setGame] = useState(() => newGame()),
    [fast, setFast] = useState(false);
  const [history, setHistory] = useState([]),
    [paused, setPaused] = useState(false),
    [ready, setReady] = useState(false);
  const view = useMemo(() => playerView(game, 0), [game]);
  const options = useMemo(() => (game.active === 0 ? actions(view) : []), [game, view]);
  const phaseSince = useRef({ key: null, time: 0 });
  useEffect(() => {
    if (!ready) return;
    const key = game.round + "/" + game.phase;
    if (phaseSince.current.key !== key) phaseSince.current = { key, time: performance.now() };
    if (paused || game.active === 0 || game.phase === "finished") return;
    const hold = (fast ? 420 : 1450) - (performance.now() - phaseSince.current.time);
    const delay = Math.max(hold, fast ? 65 : game.phase === "match" ? 920 : 630);
    const timer = setTimeout(
      () =>
        setGame((current) =>
          current === game
            ? transition(current, cpuAction(playerView(current, current.active)))
            : current,
        ),
      delay,
    );
    return () => clearTimeout(timer);
  }, [game, paused, fast, ready]);
  function choose(a) {
    const next = transition(game, a, 0);
    if (next !== game) {
      setHistory((h) => [...h, a]);
      setGame(next);
    }
  }
  function save() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 1, seed: game.seed, actions: history })], {
        type: "application/json",
      }),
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
      toggleFast={() => setFast((f) => !f)}
      save={save}
      restart={() => {
        setHistory([]);
        setGame(newGame());
      }}
      onReady={setReady}
      onPause={setPaused}
    />
  );
}
createRoot(document.getElementById("root")).render(<App />);
