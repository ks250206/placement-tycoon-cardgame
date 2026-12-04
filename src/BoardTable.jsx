import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { controls, effectHints, phases, turnName, sameSet } from "./board/presentation.js";

const empty = [];
export default function BoardTable({
  game,
  options,
  choose,
  fast,
  toggleFast,
  save,
  restart,
  onPause,
  onReady,
}) {
  const host = useRef(null),
    renderer = useRef(null),
    drag = useRef(null),
    dragged = useRef(false);
  const [status, setStatus] = useState("loading"),
    [targets, setTargets] = useState([]),
    [reading, setReading] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [flat, setFlat] = useState(false),
    [zoom, setZoom] = useState(false),
    [group, setGroup] = useState(0);
  const [page, setPage] = useState(null),
    [index, setIndex] = useState(0);
  const [selection, setSelection] = useState(null),
    [giftState, setGiftState] = useState(null),
    [inspected, setInspected] = useState(null);
  const selected = selection?.game === game ? selection.ids : empty,
    gift = giftState === game;
  const model = useMemo(
    () => ({
      flat,
      zoom,
      group,
      page,
      index,
      fast,
      selected,
      gift,
      inspected,
      options,
      buttons: controls(game, options, selected, gift),
      effects: effectHints(game, options, selected),
      gifts: gift ? options.filter((a) => a.gift && sameSet(a.ids, selected)) : empty,
    }),
    [game, options, flat, zoom, group, page, index, fast, selected, gift, inspected],
  );
  useEffect(() => {
    let live = true;
    import("./tableau.js")
      .then(({ mountTableau }) => {
        if (!live) return;
        renderer.current = mountTableau(host.current, (hits, description) => {
          setTargets(hits);
          setReading(description);
        });
        setStatus("ready");
        onReady(true);
      })
      .catch((e) => {
        if (live) {
          console.warn("3D盤面を起動できません", e);
          setStatus("fallback");
          onReady(false);
        }
      });
    return () => {
      live = false;
      renderer.current?.destroy();
      renderer.current = null;
    };
  }, [onReady, attempt]);
  useLayoutEffect(() => {
    if (status !== "ready") return;
    try {
      renderer.current.update(game, model);
    } catch (e) {
      console.error("3D盤面を描画できません", e);
      renderer.current.destroy();
      renderer.current = null;
      setStatus("fallback");
      onReady(false);
    }
  }, [game, model, status, onReady]);
  function open(value) {
    setPage(value);
    setIndex(0);
    onPause(Boolean(value));
  }
  useEffect(() => {
    if (!page) return;
    const key = (e) => {
      if (e.key === "Escape") {
        setPage(null);
        setIndex(0);
        onPause(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [page, onPause]);
  function activate(cmd) {
    if (!cmd || dragged.current) return;
    if ("group" in cmd) {
      setGroup(cmd.group);
      return;
    }
    if (cmd.pick) {
      const ids = selected.includes(cmd.pick)
        ? selected.filter((id) => id !== cmd.pick)
        : game.phase === "scout"
          ? [cmd.pick]
          : [...selected, cmd.pick];
      setSelection({ game, ids });
      return;
    }
    switch (cmd.ui) {
      case "menu":
        open(cmd.page);
        break;
      case "index":
        setIndex(cmd.index);
        break;
      case "close":
        open(null);
        break;
      case "fast":
        toggleFast();
        break;
      case "flat":
        setFlat(!flat);
        open(null);
        break;
      case "zoom":
        setZoom(!zoom);
        open(null);
        break;
      case "clear":
        setSelection(null);
        break;
      case "gift":
        setGiftState(game);
        break;
      case "cancelGift":
        setGiftState(null);
        break;
      case "inspect":
        setInspected(inspected === cmd.id ? null : cmd.id);
        break;
      case "save":
        save();
        break;
      case "restart":
        open(null);
        setSelection(null);
        setInspected(null);
        setGroup(0);
        restart();
        break;
      default:
        setInspected(null);
        choose(cmd);
    }
  }
  function pointerDown(e) {
    dragged.current = false;
    if (!zoom || page || e.target.closest("button[data-front]")) return;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      originX: e.clientX,
      originY: e.clientY,
      id: e.pointerId,
    };
  }
  function pointerMove(e) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!dragged.current && Math.hypot(e.clientX - d.originX, e.clientY - d.originY) < 6) return;
    dragged.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    renderer.current?.pan(e.clientX - d.x, e.clientY - d.y);
    d.x = e.clientX;
    d.y = e.clientY;
  }
  return (
    <main
      className="game"
      aria-label="Placement Tycoon ゲーム卓"
      data-phase={game.phase}
      data-turn={game.active}
      onPointerDownCapture={pointerDown}
      onPointerMoveCapture={pointerMove}
      onPointerUpCapture={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <div className="surface" ref={host} />
      {status === "ready" && (
        <div
          className="inputs"
          role={page ? "dialog" : "group"}
          aria-modal={page ? true : undefined}
          aria-describedby={page ? "folio-copy" : undefined}
          aria-label={page ? "卓メニュー" : "ゲーム操作"}
        >
          {targets.map((t) => (
            <button
              key={t.card ?? t.label}
              className="hit"
              style={t.style}
              data-front={t.board ? undefined : ""}
              disabled={t.disabled}
              aria-label={t.label}
              aria-pressed={t.pressed}
              onClick={() => activate(t.command)}
              onKeyDown={() => {
                dragged.current = false;
              }}
              onFocus={(e) => {
                if (e.target.matches(":focus-visible")) renderer.current?.focus(t.label, true);
              }}
              onBlur={() => renderer.current?.focus(null)}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") renderer.current?.focus(t.label);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") renderer.current?.focus(null);
              }}
            />
          ))}
        </div>
      )}
      <span className="sr" role="status" aria-live="polite">
        ラウンド{game.round}、{phases[game.phase][1]}、{turnName(game)}
        {game.phase === "match" &&
          "、場札 " + (game.match.top?.cards.map((c) => c.id).join("、") || "なし")}
      </span>
      <span className="sr" id="folio-copy">
        {reading}
      </span>
      {status === "loading" && <div className="notice">3Dのゲーム卓を準備中…</div>}
      {status === "fallback" && (
        <section className="fallback" role="alert">
          <p>3Dのゲーム卓を開けませんでした。WebGL対応ブラウザで開くか、再度お試しください。</p>
          <button
            onClick={() => {
              setStatus("loading");
              setAttempt((n) => n + 1);
            }}
          >
            3D表示を再試行
          </button>
        </section>
      )}
    </main>
  );
}
