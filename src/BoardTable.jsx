import React, { useEffect, useRef, useState } from "react";
import { skills } from "./economy.js";
const stages = ["カード確保", "手札配布", "戦略配置", "大富豪・精算"];
const stageFor = {
  market: 0,
  contract: 0,
  dealt: 1,
  scout: 1,
  strategy: 2,
  equip: 2,
  match: 3,
  settlement: 3,
  finished: 3,
};
export default function BoardTable({ game, options, label, choose, fast, toggleFast }) {
  const host = useRef(null),
    renderer = useRef(null),
    scroll = useRef(null);
  const [status, setStatus] = useState("loading"),
    [targets, setTargets] = useState([]),
    [flat, setFlat] = useState(false),
    [zoom, setZoom] = useState(false),
    [group, setGroup] = useState(0);
  const [selection, setSelection] = useState({ game: null, ids: [] });
  const selected = selection.game === game ? selection.ids : empty;
  const phase = game.phase,
    stage = stageFor[phase];
  const legal = options.filter(
    (a) =>
      a.type === "play" &&
      a.ids.length === selected.length &&
      a.ids.every((id) => selected.includes(id)),
  );
  useEffect(() => {
    let active = true;
    import("./tableau.js")
      .then(({ mountTableau }) => {
        if (active) {
          renderer.current = mountTableau(host.current, setTargets);
          setStatus("ready");
        }
      })
      .catch((error) => {
        if (active) {
          console.warn("3D盤面の初期化に失敗しました", error);
          setStatus("fallback");
        }
      });
    return () => {
      active = false;
      renderer.current?.destroy();
      renderer.current = null;
    };
  }, []);
  useEffect(() => {
    if (status !== "ready") return;
    try {
      renderer.current.update(game, group, selected, flat);
    } catch (error) {
      console.warn("3D盤面の描画に失敗しました", error);
      setStatus("fallback");
    }
  }, [game, group, selected, flat, status]);
  useEffect(() => {
    const node = scroll.current;
    if (node) node.scrollLeft = (node.scrollWidth - node.clientWidth) / 2;
  }, [zoom, status]);
  function handle(cmd) {
    if ("group" in cmd) setGroup(cmd.group);
    else if (cmd.pick)
      setSelection({
        game,
        ids: selected.includes(cmd.pick)
          ? selected.filter((id) => id !== cmd.pick)
          : phase === "scout"
            ? [cmd.pick]
            : [...selected, cmd.pick],
      });
    else choose(cmd);
  }
  const fallback = status === "fallback";
  const equipment =
    phase === "equip"
      ? options.find(
          (a) => a.ids.length === selected.length && a.ids.every((id) => selected.includes(id)),
        )
      : null;
  const next =
    phase === "market"
      ? { type: "pass", label: "確保を終えて配布へ" }
      : phase === "strategy"
        ? { type: "pass", label: "戦略配置を終える" }
        : equipment
          ? { ...equipment, label: selected.length ? "装備を確定" : "装備なしで進む" }
          : phase === "scout"
            ? { type: "pass", label: "交換を見送る" }
            : phase === "contract"
              ? { type: "contract", id: null, label: "契約しない" }
              : options.find((a) => a.type === "continue");
  return (
    <section className="game-table" data-turn={game.active} aria-label="ゲーム卓">
      <div className="phase-banner">
        <div>
          <small>
            ROUND {String(game.round).padStart(2, "0")} / {game.rounds}
          </small>
          <h1>{label}</h1>
        </div>
        <ol aria-label="ラウンドの進行">
          {stages.map((name, i) => (
            <li key={name} aria-current={i === stage ? "step" : undefined}>
              <span>{["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"][i]}</span>
              {name}
            </li>
          ))}
        </ol>
      </div>
      <div className={"table-scroll " + (zoom ? "zoomed" : "")} ref={scroll} hidden={fallback}>
        <div className="table-stage">
          <div className="table-canvas" ref={host} />
          <div className="table-targets">
            {targets.map((t) => (
              <button
                key={t.label}
                className="table-target"
                style={t.style}
                disabled={t.disabled || game.active !== 0}
                aria-label={t.label}
                title={t.label}
                onClick={() => handle(t.command)}
              />
            ))}
          </div>
          {status === "loading" && <span className="board-loading">ゲーム卓を準備中…</span>}
        </div>
      </div>
      {fallback && (
        <p className="fallback-notice">
          立体表示を利用できないため、下の操作パネルで進めてください。
        </p>
      )}
      <div className="table-toolbar">
        <div className="bankroll">
          <span className="seat-chip">P1</span>
          <strong>あなた</strong>
          <span>
            所持金 <b>{game.players[0].gold} G</b>
          </span>
          <span>
            ワーカー <b>{game.players[0].workers} 人</b>
          </span>
        </div>
        {!fallback && (
          <div className="view-tools">
            <button aria-pressed={fast} onClick={toggleFast}>
              CPU早送り {fast ? "ON" : "OFF"}
            </button>
            <button aria-pressed={flat} onClick={() => setFlat(!flat)}>
              {flat ? "斜め視点へ" : "真上から見る"}
            </button>
            <button aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
              {zoom ? "全景に戻す" : "盤面を拡大"}
            </button>
          </div>
        )}
        {game.active !== 0 && (
          <span className="turn-notice" role="status">
            {game.players[game.active].name} の手番
          </span>
        )}
        {next && game.active === 0 && (
          <button className="table-primary" onClick={() => choose(next)}>
            {next.label}　→
          </button>
        )}
      </div>
      {phase === "match" && game.active === 0 && (
        <div className="move-controls">
          <span>{selected.length ? selected.join("　") : "手札のカードを選択"}</span>
          {legal.map((a) => (
            <button
              className="table-primary"
              key={a.gift ?? a.skill ?? "play"}
              onClick={() => choose(a)}
            >
              {a.skill ? skills[a.skill] + (a.gift ? "・" + a.gift + "を渡す" : "") : "場に出す"}
            </button>
          ))}
          {selected.length > 0 && !legal.length && <small>この組み合わせでは出せません</small>}
          {selected.length > 0 && (
            <button onClick={() => setSelection({ game, ids: [] })}>選択解除</button>
          )}
          {options.some((a) => a.type === "pass") && (
            <button onClick={() => choose({ type: "pass" })}>パス</button>
          )}
        </div>
      )}
    </section>
  );
}
const empty = [];
